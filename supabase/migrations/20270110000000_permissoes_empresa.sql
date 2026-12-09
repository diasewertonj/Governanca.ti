-- 09/12 · Permissões por empresa (sem DROP de dados, reexecutável).
-- 1) Quem vem da empresa principal (ficha externa sem login próprio, login de outra empresa da conta)
--    tem o perfil definido só pela principal: a gerenciada não muda o papel dessa ficha.
--    A exceção é dar_acesso_empresa (chamada por conceder_acesso), que liga um sinal local da transação.
-- 2) conceder_acesso e remover_acesso só a partir da empresa principal da conta.

-- 1) Guarda dos cadastros: igual à de 20270107 + a regra do perfil definido pela principal ---------
create or replace function public.guard_colaborador_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_admin  boolean;
  v_nivel  integer;
begin
  if v_claims is null or coalesce(v_claims ->> 'role', '') = 'service_role' then
    return new;
  end if;

  if auth.uid() is null then
    raise exception 'Requisição sem login não pode alterar colaboradores'
      using errcode = '42501';
  end if;

  v_admin := coalesce(public.meu_papel() = 'ti_admin', false) or public.meu_nivel() = 5;
  v_nivel := public.meu_nivel();

  if tg_op = 'INSERT' then
    if new.auth_user_id is not null then
      raise exception 'auth_user_id é definido pelo banco' using errcode = '42501';
    end if;
    if new.role is distinct from 'colaborador' and not v_admin then
      raise exception 'Apenas ti_admin pode criar colaborador com papel "%"', new.role
        using errcode = '42501';
    end if;
    if new.role is distinct from 'colaborador' and public.nivel_papel(new.role) >= v_nivel then
      raise exception 'Só o dono da conta cria alguém com perfil igual ou acima do seu.' using errcode = '42501';
    end if;
  else
    if new.auth_user_id is distinct from old.auth_user_id
       and not (v_admin and new.auth_user_id is null) then
      raise exception 'auth_user_id é definido pelo banco' using errcode = '42501';
    end if;
    -- 09/12: perfil de quem vem de outra empresa da conta só muda pela principal (conceder_acesso)
    if new.role is distinct from old.role
       and old.tipo_vinculo = 'externo' and old.auth_user_id is null
       and public.login_da_pessoa(old.id) is not null
       and coalesce(current_setting('app.acesso_pela_conta', true), '') <> 'on' then
      raise exception 'O perfil desta pessoa é definido pela empresa principal.' using errcode = '42501';
    end if;
    if new.role is distinct from old.role and not v_admin then
      raise exception 'Apenas ti_admin pode alterar papéis de acesso' using errcode = '42501';
    end if;
    if lower(new.email) is distinct from lower(old.email)
       and old.role <> 'colaborador' and not v_admin then
      raise exception 'Apenas ti_admin pode alterar o e-mail de perfis de gestão'
        using errcode = '42501';
    end if;
    -- Hierarquia: perfil e login só de quem está abaixo
    if (new.role is distinct from old.role or new.auth_user_id is distinct from old.auth_user_id)
       and public.nivel_do_cadastro(old.id) >= v_nivel then
      raise exception 'Só quem está acima desta pessoa muda o perfil ou o login dela.' using errcode = '42501';
    end if;
    -- Desligar ou reativar administrador (ou o dono): só quem está acima (o RH segue desligando os demais)
    if new.status is distinct from old.status and public.nivel_do_cadastro(old.id) >= 4
       and public.nivel_do_cadastro(old.id) >= v_nivel then
      raise exception 'Só o dono da conta desliga ou reativa um administrador.' using errcode = '42501';
    end if;
    if new.role is distinct from old.role and public.nivel_papel(new.role) >= v_nivel then
      raise exception 'Só o dono da conta dá um perfil igual ou acima do seu.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- Acesso a outra empresa: igual à de 20270107, com o sinal ligado só durante a troca do papel -----
create or replace function public.dar_acesso_empresa(p_uid uuid, p_empresa text, p_papel text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     public.colaboradores%rowtype;
  v_outro  public.colaboradores%rowtype;
  v_perfil text;
  v_setor  text;
  v_modo   jsonb;
begin
  if p_papel is null or p_papel not in ('ti_admin', 'ti_suporte', 'rh', 'compras', 'colaborador') then
    raise exception 'Papel inválido.' using errcode = '22023';
  end if;
  select * into v_eu from public.colaboradores c where c.auth_user_id = p_uid;
  if not found then
    raise exception 'Esta pessoa ainda não tem login. Crie o acesso dela primeiro.' using errcode = '22023';
  end if;
  if v_eu.empresa_id = p_empresa then
    raise exception 'Esta já é a empresa da pessoa: o papel dela aqui é o do cadastro.' using errcode = '22023';
  end if;

  v_modo := public.modo_sistema_entrar(p_empresa);
  select * into v_outro from public.colaboradores c
   where c.empresa_id = p_empresa and lower(c.email) = lower(v_eu.email)
   limit 1;
  if found then
    if v_outro.auth_user_id is not null and v_outro.auth_user_id <> p_uid then
      raise exception 'Já existe outra pessoa com este e-mail nesta empresa.' using errcode = '22023';
    end if;
    if v_outro.status = 'desligado' then
      raise exception 'O cadastro desta pessoa nesta empresa está desligado. Reative-o antes.' using errcode = '22023';
    end if;
    v_perfil := v_outro.id;
    perform set_config('app.acesso_pela_conta', 'on', true);
    update public.colaboradores set role = p_papel where id = v_perfil and role is distinct from p_papel;
    perform set_config('app.acesso_pela_conta', 'off', true);
  else
    select d.id into v_setor from public.departamentos d
     where d.empresa_id = p_empresa and d.ativo
     order by (d.codigo = 'TI') desc, d.nome
     limit 1;
    if v_setor is null then
      raise exception 'Cadastre um setor nesta empresa antes de dar acesso.' using errcode = '22023';
    end if;
    v_perfil := 'emp-' || substr(md5(random()::text || clock_timestamp()::text || p_uid::text), 1, 12);
    insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, tipo_vinculo)
    values (v_perfil, 'EXT-' || upper(substr(md5(v_perfil), 1, 6)), v_eu.nome, v_eu.email,
            coalesce(nullif(v_eu.cargo, ''), 'Acesso pela conta'), v_setor, 'ativo', p_papel, current_date, 'externo');
  end if;
  insert into public.vinculos (auth_user_id, empresa_id, papel, colaborador_id)
  values (p_uid, p_empresa, p_papel, v_perfil)
  on conflict (auth_user_id, empresa_id) do update set papel = excluded.papel, colaborador_id = excluded.colaborador_id;
  perform public.modo_sistema_sair(v_modo);
  return v_perfil;
end;
$$;
revoke execute on function public.dar_acesso_empresa(uuid, text, text) from public, anon, authenticated;

-- 2) Só a empresa principal dá as permissões ------------------------------------------------------
create or replace function public.exigir_empresa_principal()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.empresas e where e.id = public.empresa_atual() and e.principal) then
    raise exception 'As permissões por empresa são dadas na empresa principal.' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.exigir_empresa_principal() from public, anon, authenticated;

create or replace function public.conceder_acesso(p_colaborador text, p_empresa text, p_papel text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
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
  -- O responsável entra em qualquer empresa da conta por conta própria (Minha conta › Empresas);
  -- a permissão dos outros só é dada na principal
  if v_uid <> auth.uid() then
    perform public.exigir_empresa_principal();
  end if;
  if v_uid <> auth.uid() and public.eh_dono_da_empresa(v_uid, p_empresa) then
    raise exception 'O acesso do dono da conta não é alterado por outra pessoa.' using errcode = '42501';
  end if;
  perform public.dar_acesso_empresa(v_uid, p_empresa, p_papel);
end;
$$;
revoke execute on function public.conceder_acesso(text, text, text) from public, anon;
grant execute on function public.conceder_acesso(text, text, text) to authenticated;

create or replace function public.remover_acesso(p_colaborador text, p_empresa text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid;
  v_prop boolean;
begin
  perform public.exigir_empresa_da_conta(p_empresa);
  if not exists (select 1 from public.colaboradores c where c.id = p_colaborador and c.empresa_id = public.empresa_atual()) then
    raise exception 'Pessoa não encontrada.' using errcode = '22023';
  end if;
  v_uid := public.login_da_pessoa(p_colaborador);
  if v_uid is distinct from auth.uid() then
    perform public.exigir_empresa_principal();
  end if;
  if v_uid is not null and v_uid <> auth.uid() and public.eh_dono_da_empresa(v_uid, p_empresa) then
    raise exception 'O acesso do dono da conta não é removido por outra pessoa.' using errcode = '42501';
  end if;
  select c.auth_user_id is not null into v_prop
    from public.vinculos x left join public.colaboradores c on c.id = x.colaborador_id
   where x.auth_user_id = v_uid and x.empresa_id = p_empresa;
  if not found then
    raise exception 'Esta pessoa não tem acesso a esta empresa.' using errcode = '22023';
  end if;
  if v_prop then
    raise exception 'Esta é a empresa da própria pessoa: o acesso dela aqui é pelo cadastro.' using errcode = '22023';
  end if;
  if v_uid = auth.uid() and p_empresa = public.empresa_atual() then
    raise exception 'Troque para outra empresa antes de remover o seu acesso a esta.' using errcode = '22023';
  end if;
  delete from public.vinculos where auth_user_id = v_uid and empresa_id = p_empresa;
  delete from public.sessao_empresa where auth_user_id = v_uid and empresa_id = p_empresa;
end;
$$;
revoke execute on function public.remover_acesso(text, text) from public, anon;
grant execute on function public.remover_acesso(text, text) to authenticated;
