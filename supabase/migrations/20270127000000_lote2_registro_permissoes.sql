-- =============================================================================
-- Lote 2 · Frente B — registro de quem mudou perfil/permissões (18/12/2026)
-- -----------------------------------------------------------------------------
-- Problema: mudar o perfil de acesso (ficha, Pessoas e acessos, boas-vindas),
-- a permissão numa empresa da conta ou quem é responsável pela conta não
-- deixava registro de quem mudou. cadastro_eventos já é o histórico de
-- alterações (quem, quando, antes → depois), mas colaboradores/vinculos/
-- conta_admins não tinham gatilho.
--
-- Correção: gatilhos que gravam em cadastro_eventos com entidade
-- 'colaboradores' e registro = a pessoa afetada (é o que a ficha lê):
--   * colaboradores.role muda            → antes/depois {role}
--   * vínculo com empresa nasce/morre ou muda de papel sem passar pelo
--     cadastro (conceder/remover acesso) → {papel_empresa, empresa}
--   * conta_admins entra/sai             → {responsavel_conta}
-- "por" é o cadastro de quem fez na empresa do evento; quando quem fez não
-- tem cadastro naquela empresa (responsável na principal mexendo na
-- gerenciada), "por" é o cadastro dele na empresa atual e o nome vai em
-- autor_nome, para a ficha da outra empresa mostrar quem foi.
-- Fora de sessão (migration/rotina), "por" fica null (foi o sistema).
--
-- Sem duplicar: mudar o role de quem tem login sincroniza vinculos.papel na
-- mesma transação (sincronizar_vinculo); o evento do cadastro já conta a
-- mudança, então o gatilho de vinculos ignora papel igual já registrado
-- nesta transação (now() é o instante da transação).
--
-- O front NÃO depende desta migration: salvar/confirmação funcionam antes;
-- sem ela, só falta o registro. Reexecutável: só recria função e gatilhos,
-- nenhum dado é tocado. Conferir a ordem ao integrar com as outras frentes
-- do Lote 2 (timestamp pode precisar de ajuste se outra migration entrar).
-- =============================================================================

create or replace function public.registrar_mudanca_permissao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa  text;
  v_registro text;
  v_antes    jsonb;
  v_depois   jsonb;
  v_acao     text := 'alterado';
  v_por      text;
  v_autor    text;
  v_autor_uid uuid;
  v_modo     jsonb;
begin
  if tg_table_name = 'colaboradores' then
    if new.role is not distinct from old.role then
      return null;
    end if;
    v_empresa := new.empresa_id;
    v_registro := new.id;
    v_antes := jsonb_build_object('role', old.role);
    v_depois := jsonb_build_object('role', new.role);
  elsif tg_table_name = 'vinculos' then
    if tg_op = 'UPDATE' and new.papel is not distinct from old.papel then
      return null;
    end if;
    v_empresa := coalesce(new.empresa_id, old.empresa_id);
    v_registro := coalesce(new.colaborador_id, old.colaborador_id,
                           coalesce(new.auth_user_id, old.auth_user_id)::text);
    -- Já registrado pelo gatilho do cadastro nesta transação (sincronização)
    if tg_op <> 'DELETE' and exists (
      select 1 from public.cadastro_eventos ev
       where ev.entidade = 'colaboradores' and ev.registro = v_registro
         and ev.em = now() and ev.depois ->> 'role' = new.papel
    ) then
      return null;
    end if;
    v_antes := case when tg_op = 'INSERT' then jsonb_build_object('papel_empresa', null)
                    else jsonb_build_object('papel_empresa', old.papel) end;
    v_depois := case when tg_op = 'DELETE' then jsonb_build_object('papel_empresa', null)
                     else jsonb_build_object('papel_empresa', new.papel) end;
    v_antes := v_antes || jsonb_build_object('empresa', (select e.nome from public.empresas e where e.id = v_empresa));
    v_depois := v_depois || jsonb_build_object('empresa', (select e.nome from public.empresas e where e.id = v_empresa));
  elsif tg_table_name = 'conta_admins' then
    v_empresa := coalesce(
      (select e.id from public.empresas e
        where e.conta_id = coalesce(new.conta_id, old.conta_id) and e.id = public.empresa_atual()),
      (select e.id from public.empresas e
        where e.conta_id = coalesce(new.conta_id, old.conta_id)
        order by e.principal desc, e.nome limit 1));
    select v.colaborador_id into v_registro
      from public.vinculos v
     where v.auth_user_id = coalesce(new.auth_user_id, old.auth_user_id)
       and v.empresa_id = v_empresa;
    v_registro := coalesce(v_registro, coalesce(new.auth_user_id, old.auth_user_id)::text);
    v_antes := jsonb_build_object('responsavel_conta', tg_op = 'DELETE');
    v_depois := jsonb_build_object('responsavel_conta', tg_op = 'INSERT');
  else
    return null;
  end if;

  -- Empresa sendo excluída (cascata apaga vínculos): sem empresa, sem evento
  if v_empresa is null or v_registro is null
     or not exists (select 1 from public.empresas e where e.id = v_empresa) then
    return null;
  end if;

  -- Quem fez: conceder_acesso entra em modo sistema (limpa os claims) antes de
  -- mexer na outra empresa, então guarda o autor em app.autor_permissao.
  v_autor_uid := coalesce(nullif(current_setting('app.autor_permissao', true), '')::uuid, auth.uid());
  select v.colaborador_id into v_por
    from public.vinculos v
   where v.auth_user_id = v_autor_uid and v.empresa_id = v_empresa;
  if v_por is null and v_autor_uid is not null then
    select v.colaborador_id into v_por
      from public.vinculos v
     where v.auth_user_id = v_autor_uid and v.empresa_id = public.empresa_atual();
  end if;
  v_por := coalesce(v_por, public.meu_colaborador_id());
  select c.nome into v_autor
    from public.colaboradores c
   where c.auth_user_id = v_autor_uid
   order by (c.id = v_por) desc
   limit 1;
  if v_autor is not null then
    v_depois := v_depois || jsonb_build_object('autor_nome', v_autor);
  end if;

  -- O evento é da empresa do registro, que pode não ser a empresa atual de
  -- quem fez (principal mexendo na gerenciada): a guarda de linha recusaria o
  -- insert. Grava em modo sistema só para o evento e restaura a sessão —
  -- auditoria não pode barrar a mudança nem depender do plano da conta.
  if public.empresa_atual() is distinct from v_empresa then
    v_modo := jsonb_build_object(
      'claims', current_setting('request.jwt.claims', true),
      'claim', current_setting('request.jwt.claim', true),
      'sub', current_setting('request.jwt.claim.sub', true),
      'empresa', current_setting('app.empresa', true));
    perform set_config('request.jwt.claims', '', true);
    perform set_config('request.jwt.claim', '', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('app.empresa', v_empresa, true);
  end if;
  insert into public.cadastro_eventos (empresa_id, entidade, registro, acao, antes, depois, por)
  values (v_empresa, 'colaboradores', v_registro, v_acao, v_antes, v_depois, v_por);
  if v_modo is not null then
    perform set_config('request.jwt.claims', coalesce(v_modo ->> 'claims', ''), true);
    perform set_config('request.jwt.claim', coalesce(v_modo ->> 'claim', ''), true);
    perform set_config('request.jwt.claim.sub', coalesce(v_modo ->> 'sub', ''), true);
    perform set_config('app.empresa', coalesce(v_modo ->> 'empresa', ''), true);
  end if;
  return null;
end;
$$;
revoke all on function public.registrar_mudanca_permissao() from public, anon, authenticated;

drop trigger if exists trg_colaboradores_registro_permissao on public.colaboradores;
create trigger trg_colaboradores_registro_permissao
  after update of role on public.colaboradores
  for each row execute function public.registrar_mudanca_permissao();

drop trigger if exists trg_vinculos_registro_permissao on public.vinculos;
create trigger trg_vinculos_registro_permissao
  after insert or update of papel or delete on public.vinculos
  for each row execute function public.registrar_mudanca_permissao();

drop trigger if exists trg_conta_admins_registro_permissao on public.conta_admins;
create trigger trg_conta_admins_registro_permissao
  after insert or delete on public.conta_admins
  for each row execute function public.registrar_mudanca_permissao();

-- conceder_acesso igual à de 20270110000000, guardando quem chamou para o
-- registro (dar_acesso_empresa entra em modo sistema e limpa os claims).
create or replace function public.conceder_acesso(p_colaborador text, p_empresa text, p_papel text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  perform set_config('app.autor_permissao', coalesce(auth.uid()::text, ''), true);
  perform public.exigir_empresa_da_conta(p_empresa);
  if not exists (select 1 from public.empresas e where e.id = p_empresa and e.situacao = 'ativa') then
    raise exception 'Esta empresa está desativada.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.colaboradores c where c.id = p_colaborador and c.empresa_id = public.empresa_atual()) then
    raise exception 'Pessoa não encontrada.' using errcode = '22023';
  end if;
  v_uid := public.login_da_pessoa(p_colaborador);
  if v_uid is null then
    raise exception 'Esta pessoa ainda não tem login. Crie o acesso dela primeiro.' using errcode = '22023';
  end if;
  if v_uid <> auth.uid() then
    perform public.exigir_empresa_principal();
  end if;
  if v_uid <> auth.uid() and public.eh_dono_da_empresa(v_uid, p_empresa) then
    raise exception 'O acesso do dono da conta não é alterado por outra pessoa.' using errcode = '42501';
  end if;
  perform public.dar_acesso_empresa(v_uid, p_empresa, p_papel);
  perform set_config('app.autor_permissao', '', true);
end;
$$;
revoke execute on function public.conceder_acesso(text, text, text) from public, anon;
grant execute on function public.conceder_acesso(text, text, text) to authenticated;
