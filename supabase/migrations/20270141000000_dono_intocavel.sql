-- A5-01 · O responsável pela conta é intocável (sem DROP de dados, reexecutável).
-- 1) limpar_base e iniciar_uso_real: só o responsável; preservam responsáveis e prestadores externos.
-- 2) Nenhum login de responsável, da plataforma ou com vínculo em outra empresa é apagado.
-- 3) DELETE em colaboradores: nunca o responsável; os demais, só quem está acima.
-- 4) Só o responsável troca o próprio e-mail de cadastro.

-- Quem nenhuma limpeza apaga: responsável pela conta e perfil externo (acesso vindo de fora)
create or replace function public.preservar_na_limpeza(p_colaborador text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.colaboradores c
     where c.id = p_colaborador
       and (coalesce(c.tipo_vinculo, 'colaborador') = 'externo'
            or public.eh_dono_da_empresa(public.login_da_pessoa(c.id), c.empresa_id)))
$$;
revoke all on function public.preservar_na_limpeza(text) from public, anon, authenticated;

-- DELETE direto em colaboradores: mesma hierarquia da guarda de alteração ---------------------
create or replace function public.guardar_exclusao_colaborador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
begin
  if v_claims is null or coalesce(v_claims ->> 'role', '') = 'service_role' then
    return old;
  end if;
  if auth.uid() is null then
    raise exception 'Requisição sem login não pode apagar colaboradores' using errcode = '42501';
  end if;
  if public.eh_dono_da_empresa(public.login_da_pessoa(old.id), old.empresa_id) then
    raise exception 'O cadastro do responsável pela conta não pode ser apagado.' using errcode = '42501';
  end if;
  if public.nivel_do_cadastro(old.id) >= public.meu_nivel() then
    raise exception 'Só quem está acima desta pessoa pode apagar o cadastro dela.' using errcode = '42501';
  end if;
  return old;
end;
$$;
revoke all on function public.guardar_exclusao_colaborador() from public, anon, authenticated;

drop trigger if exists trg_guardar_exclusao_colaborador on public.colaboradores;
create trigger trg_guardar_exclusao_colaborador
  before delete on public.colaboradores
  for each row execute function public.guardar_exclusao_colaborador();

-- E-mail do responsável: trocar o e-mail religa o login do cadastro (trg_vincular_colaborador_auth),
-- então só o próprio responsável (ou o sistema) troca
create or replace function public.guardar_email_do_responsavel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_dono   uuid;
begin
  if v_claims is null or coalesce(v_claims ->> 'role', '') = 'service_role' then
    return new;
  end if;
  if lower(new.email) is distinct from lower(old.email) then
    v_dono := public.login_da_pessoa(old.id);
    if public.eh_dono_da_empresa(v_dono, old.empresa_id) and v_dono is distinct from auth.uid() then
      raise exception 'O e-mail do responsável pela conta não é alterado por outra pessoa.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guardar_email_do_responsavel() from public, anon, authenticated;

drop trigger if exists trg_guardar_email_do_responsavel on public.colaboradores;
create trigger trg_guardar_email_do_responsavel
  before update of email on public.colaboradores
  for each row execute function public.guardar_email_do_responsavel();

-- previa_uso_real: igual à de 20261217000200; as pessoas preservadas não entram no que "sai" ---
create or replace function public.previa_uso_real()
returns table(grupo text, item text, quantidade bigint)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if coalesce(public.meu_papel(), '') <> 'ti_admin' then
    raise exception 'Apenas o administrador da T.I. inicia o uso real.' using errcode = '42501';
  end if;
  return query
    select 'sai', 'Colaboradores (menos você)', (select count(*) from public.colaboradores c where c.empresa_id = (select public.empresa_atual()) and c.id is distinct from public.meu_colaborador_id() and not public.preservar_na_limpeza(c.id))
    union all select 'sai', 'Logins de acesso (menos o seu)', (select count(*) from public.colaboradores c where c.empresa_id = (select public.empresa_atual()) and c.auth_user_id is not null and c.id is distinct from public.meu_colaborador_id() and not public.preservar_na_limpeza(c.id))
    union all select 'sai', 'Equipamentos', (select count(*) from public.ativos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Baixas patrimoniais', (select count(*) from public.ativo_baixas where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Softwares e licenças', (select count(*) from public.licencas_software where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Linhas telefônicas', (select count(*) from public.linhas_telefonicas where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Acessórios em estoque', (select count(*) from public.estoque_itens where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Fornecedores', (select count(*) from public.fornecedores where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Contratos', (select count(*) from public.contratos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Faturas', (select count(*) from public.faturas where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Recebimentos', (select count(*) from public.recebimentos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Rateios entre áreas', (select count(*) from public.rateios where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Fechamentos de imobilizado', (select count(*) from public.imobilizado_fechamentos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Orçamento (linhas)', (select count(*) from public.orcamentos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Pedidos de compra', (select count(*) from public.pedidos_compra where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Chamados e processos', (select count(*) from public.chamados where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Termos de responsabilidade', (select count(*) from public.termos_responsabilidade where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Conferências de inventário', (select count(*) from public.inventarios_fisicos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Lembretes', (select count(*) from public.lembretes where empresa_id = (select public.empresa_atual()))
    union all select 'opcional', 'Departamentos', (select count(*) from public.departamentos where empresa_id = (select public.empresa_atual()))
    union all select 'opcional', 'Unidades', (select count(*) from public.unidades where empresa_id = (select public.empresa_atual()))
    union all select 'fica', 'Catálogo de processos (admissão e desligamento)', (select count(*) from public.catalogo_itens where empresa_id = (select public.empresa_atual()))
    union all select 'fica', 'Histórico de alterações', (select count(*) from public.cadastro_eventos where empresa_id = (select public.empresa_atual()));
end;
$function$;
revoke all on function public.previa_uso_real() from public, anon;
grant execute on function public.previa_uso_real() to authenticated;

-- limpar_base: igual à de 20261217000200; só o responsável, e preserva quem não pode sair -----
create or replace function public.limpar_base(p_confirmacao text, p_manter_email text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_eu text := public.meu_colaborador_id();
  v_n  int;
begin
  if coalesce(public.meu_papel(), '') <> 'ti_admin' or public.meu_nivel() < 5 or v_eu is null then
    raise exception 'Apenas o responsável pela conta limpa a base.' using errcode = '42501';
  end if;
  if p_confirmacao is distinct from 'APAGAR TUDO' then
    raise exception 'Confirmação inválida.' using errcode = '23514';
  end if;
  select count(*) into v_n from public.ativo_baixas where empresa_id = (select public.empresa_atual());
  if v_n > 0 then
    raise exception 'A base tem % baixa(s) patrimonial(is) registrada(s). Elas fazem parte do histórico e não podem ser apagadas; nada foi apagado', v_n
      using errcode = '23514';
  end if;

  -- Fase 11: conferências, pedidos (a fatura do pedido sai antes) e orçamento
  perform set_config('app.operacao_inventario', 'sim', true);
  perform set_config('app.operacao_pedido', 'sim', true);
  delete from public.inventario_itens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.inventarios_fisicos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.faturas where empresa_id = (select public.empresa_atual()) and pedido_id is not null;
  update public.ativos set pedido_id = null where empresa_id = (select public.empresa_atual()) and pedido_id is not null;
  delete from public.pedido_cotacoes where empresa_id = (select public.empresa_atual()) and true;
  delete from public.pedido_itens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.pedido_eventos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.pedidos_compra where empresa_id = (select public.empresa_atual()) and true;
  delete from public.orcamentos where empresa_id = (select public.empresa_atual()) and true;
  perform set_config('app.operacao_inventario', '', true);
  perform set_config('app.operacao_pedido', '', true);

  -- Seção 6/9: estoque, linhas e anexos de contrato (histórico antes do cadastro)
  delete from public.estoque_movimentos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.estoque_itens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.linha_atribuicoes where empresa_id = (select public.empresa_atual()) and true;
  update public.chamados set linha_id = null where empresa_id = (select public.empresa_atual()) and linha_id is not null;
  delete from public.lembretes where empresa_id = (select public.empresa_atual()) and true;
  delete from public.linhas_telefonicas where empresa_id = (select public.empresa_atual()) and true;
  delete from public.contrato_anexos where empresa_id = (select public.empresa_atual()) and true;

  delete from public.ativo_anexos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.manutencoes where empresa_id = (select public.empresa_atual()) and true;
  delete from public.faturas where empresa_id = (select public.empresa_atual()) and true;
  delete from public.contrato_itens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.contratos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.processo_itens where empresa_id = (select public.empresa_atual()) and true;    -- a auditoria grava eventos ao excluir
  delete from public.processo_eventos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.colaborador_recursos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.chamado_eventos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.chamado_mensagens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.termos_responsabilidade where empresa_id = (select public.empresa_atual()) and true;
  delete from public.chamados where empresa_id = (select public.empresa_atual()) and true;
  delete from public.historico_custodia where empresa_id = (select public.empresa_atual()) and true;
  delete from public.licenca_atribuicoes where empresa_id = (select public.empresa_atual()) and true;
  delete from public.ativos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.licencas_software where empresa_id = (select public.empresa_atual()) and true;
  delete from public.fornecedores where empresa_id = (select public.empresa_atual()) and true;

  -- Quem fica pode ter como gestor alguém que sai
  update public.colaboradores set gestor_id = null
   where empresa_id = (select public.empresa_atual()) and gestor_id is not null;
  delete from public.colaboradores c
   where c.empresa_id = (select public.empresa_atual()) and c.id is distinct from v_eu
     and lower(c.email) is distinct from lower(coalesce(p_manter_email, ''))
     and not public.preservar_na_limpeza(c.id);
end;
$function$;
revoke all on function public.limpar_base(text, text) from public, anon;
grant execute on function public.limpar_base(text, text) to authenticated;

-- iniciar_uso_real: igual à de 20261217000200; só o responsável, e poupa os logins protegidos --
create or replace function public.iniciar_uso_real(p_confirmacao text, p_apagar_estrutura boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_eu     text := public.meu_colaborador_id();
  v_nomes  text[];
  v_logins text[];
  v_antes  jsonb;
begin
  if coalesce(public.meu_papel(), '') <> 'ti_admin' or public.meu_nivel() < 5 or v_eu is null then
    raise exception 'Apenas o responsável pela conta inicia o uso real.' using errcode = '42501';
  end if;
  select array_remove(array[lower(btrim(coalesce(e.nome_fantasia, ''))), lower(btrim(coalesce(e.razao_social, '')))], '')
    into v_nomes from public.configuracoes_empresa e where e.empresa_id = (select public.empresa_atual()) limit 1;
  if coalesce(array_length(v_nomes, 1), 0) = 0 then
    raise exception 'Preencha o nome da empresa em Configurações antes de iniciar o uso real.' using errcode = '23514';
  end if;
  if lower(btrim(coalesce(p_confirmacao, ''))) <> all (v_nomes) then
    raise exception 'Confirmação inválida: digite o nome da empresa como está em Configurações.' using errcode = '23514';
  end if;

  select coalesce(jsonb_object_agg(x.item, x.quantidade), '{}'::jsonb) into v_antes from public.previa_uso_real() x where x.grupo <> 'fica';
  select coalesce(array_agg(c.auth_user_id::text), '{}') into v_logins
    from public.colaboradores c where c.empresa_id = (select public.empresa_atual()) and c.auth_user_id is not null and c.id is distinct from v_eu
      and not public.preservar_na_limpeza(c.id)
      and not exists (select 1 from public.vinculos x where x.auth_user_id = c.auth_user_id and x.empresa_id <> c.empresa_id)
      and not exists (select 1 from public.conta_admins a where a.auth_user_id = c.auth_user_id)
      and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = c.auth_user_id);

  -- O que a limpeza antiga deixava para trás
  perform set_config('app.uso_real', 'sim', true);
  delete from public.ativo_baixas where empresa_id = (select public.empresa_atual()) and true;
  delete from public.recebimentos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.rateios where empresa_id = (select public.empresa_atual()) and true;
  delete from public.imobilizado_fechamentos where empresa_id = (select public.empresa_atual()) and true;
  perform set_config('app.uso_real', '', true);

  -- O resto, pela limpeza já testada (mantém quem executa, responsáveis e externos)
  perform public.limpar_base('APAGAR TUDO', null);

  if p_apagar_estrutura then
    update public.colaboradores set setor_id = null where empresa_id = (select public.empresa_atual()) and setor_id is not null;
    delete from public.departamentos where empresa_id = (select public.empresa_atual()) and true;
    delete from public.unidades where empresa_id = (select public.empresa_atual()) and true;
  end if;

  insert into public.cadastro_eventos (entidade, registro, acao, antes, depois, por)
  values ('sistema', 'uso_real', 'alterado', v_antes,
          jsonb_build_object('iniciado_em', now(), 'estrutura_apagada', p_apagar_estrutura), v_eu);

  return jsonb_build_object('logins', to_jsonb(v_logins), 'empresa', public.empresa_atual());
end;
$function$;
revoke all on function public.iniciar_uso_real(text, boolean) from public, anon;
grant execute on function public.iniciar_uso_real(text, boolean) to authenticated;
