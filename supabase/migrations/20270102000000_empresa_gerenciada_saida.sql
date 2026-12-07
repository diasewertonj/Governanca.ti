-- =============================================================================
-- 07/12 · Empresa gerenciada: responsável pela conta só da principal, desativar pela
-- plataforma e separar em conta própria
-- -----------------------------------------------------------------------------
-- 1. Responsável pela conta é sempre um Administrador da T.I. da empresa principal (a MSP):
--    quem é só da empresa gerenciada (o cliente da MSP) não manda na conta inteira.
-- 2. A empresa principal não se desativa (ela é a conta: use Suspender/Cancelar a conta).
-- 3. plataforma_definir_situacao_empresa: a plataforma desativa/reativa uma gerenciada
--    (ex.: saiu do contrato da MSP), com motivo na trilha.
-- 4. plataforma_separar_empresa: a gerenciada sai da MSP e vira conta própria, cliente direto
--    da plataforma. Corta os acessos da MSP a ela (e dela à MSP); o histórico fica.
-- 5. "Tornar principal" sai da tela: a função antiga fica, sem permissão de uso.
-- Reexecutável; sem DROP.
-- =============================================================================

-- 1) Responsável só da principal ------------------------------------------------------------
create or replace function public.admin_da_principal(p_conta text, p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.vinculos v
      join public.empresas e on e.id = v.empresa_id and e.conta_id = p_conta and e.principal
      left join public.colaboradores c on c.id = v.colaborador_id
     where v.auth_user_id = p_uid
       and (case when v.colaborador_id is null then v.papel else c.role end) = 'ti_admin'
       and (v.colaborador_id is null or c.status <> 'desligado'))
$$;
revoke execute on function public.admin_da_principal(text, uuid) from public, anon, authenticated;

-- Responsável automático (conta sem nenhum): só quem administra a principal
create or replace function public.responsavel_se_faltar(p_conta text, p_uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_uid is not null and public.responsaveis_da_conta(p_conta) = 0
     and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = p_uid)
     and public.admin_da_principal(p_conta, p_uid) then
    insert into public.conta_admins (conta_id, auth_user_id) values (p_conta, p_uid) on conflict do nothing;
  end if;
  perform public.ajustar_responsaveis_conta(p_conta);
end;
$$;
revoke execute on function public.responsavel_se_faltar(text, uuid) from public, anon, authenticated;

-- Pela plataforma
create or replace function public.plataforma_definir_admin_conta(p_colaborador text, p_admin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid;
  v_conta text;
begin
  perform public.exigir_plataforma();
  select coalesce(c.auth_user_id, (select x.auth_user_id from public.vinculos x where x.colaborador_id = c.id limit 1)), e.conta_id
    into v_uid, v_conta
    from public.colaboradores c join public.empresas e on e.id = c.empresa_id
   where c.id = p_colaborador and c.role = 'ti_admin' and c.status <> 'desligado';
  if v_conta is null then
    raise exception 'Só um Administrador de T.I. ativo pode administrar a conta.' using errcode = '22023';
  end if;
  if v_uid is null then
    raise exception 'Esta pessoa ainda não tem login. Crie o login dela primeiro.' using errcode = '22023';
  end if;
  if exists (select 1 from public.plataforma_admins p where p.auth_user_id = v_uid) then
    raise exception 'O login da plataforma não é responsável por contas de clientes.' using errcode = '22023';
  end if;
  if p_admin then
    if not public.admin_da_principal(v_conta, v_uid) then
      raise exception 'Só um Administrador da T.I. da empresa principal pode ser responsável pela conta.' using errcode = '22023';
    end if;
    insert into public.conta_admins (conta_id, auth_user_id) values (v_conta, v_uid) on conflict do nothing;
    perform public.ajustar_responsaveis_conta(v_conta);
  else
    if not exists (select 1 from public.conta_admins a where a.conta_id = v_conta and a.auth_user_id <> v_uid
                     and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = a.auth_user_id)) then
      raise exception 'A conta precisa de pelo menos um responsável. Inclua outro antes de tirar este.' using errcode = '22023';
    end if;
    delete from public.conta_admins where conta_id = v_conta and auth_user_id = v_uid;
  end if;
end;
$$;
revoke execute on function public.plataforma_definir_admin_conta(text, boolean) from public, anon;
grant execute on function public.plataforma_definir_admin_conta(text, boolean) to authenticated;

-- Pelo próprio responsável (Pessoas e acessos › Responsáveis pela conta)
create or replace function public.definir_admin_conta(p_colaborador text, p_admin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta   text;
  v_empresa text := public.empresa_atual();
  v_uid     uuid;
  v_papel   text;
begin
  select e.conta_id into v_conta from public.empresas e where e.id = v_empresa;
  if not public.sou_admin_conta(v_conta) then
    raise exception 'Só o administrador da conta muda quem administra a conta.' using errcode = '42501';
  end if;
  select c.role into v_papel from public.colaboradores c
   where c.id = p_colaborador and c.empresa_id = v_empresa and c.status <> 'desligado';
  if not found then
    raise exception 'Pessoa não encontrada.' using errcode = '22023';
  end if;
  v_uid := public.login_da_pessoa(p_colaborador);
  if v_uid is null then
    raise exception 'Esta pessoa ainda não tem login. Crie o acesso dela primeiro.' using errcode = '22023';
  end if;
  if p_admin then
    if v_papel is distinct from 'ti_admin' then
      raise exception 'Só um administrador de T.I. pode administrar a conta.' using errcode = '22023';
    end if;
    if not public.admin_da_principal(v_conta, v_uid) then
      raise exception 'Só um Administrador da T.I. da empresa principal pode ser responsável pela conta.' using errcode = '22023';
    end if;
    insert into public.conta_admins (conta_id, auth_user_id) values (v_conta, v_uid) on conflict do nothing;
  else
    if v_uid = auth.uid() then
      raise exception 'Você não pode tirar a si mesmo. Peça a outro administrador da conta.' using errcode = '22023';
    end if;
    delete from public.conta_admins where conta_id = v_conta and auth_user_id = v_uid;
  end if;
end;
$$;
revoke execute on function public.definir_admin_conta(text, boolean) from public, anon;
grant execute on function public.definir_admin_conta(text, boolean) to authenticated;

-- 2) A principal não se desativa --------------------------------------------------------------
create or replace function public.definir_situacao_empresa(p_empresa text, p_ativa boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text := public.exigir_empresa_da_conta(p_empresa);
begin
  if p_ativa then
    update public.empresas set situacao = 'ativa' where id = p_empresa;
    return;
  end if;
  if p_empresa = public.empresa_atual() then
    raise exception 'Troque para outra empresa antes de desativar esta.' using errcode = '22023';
  end if;
  if exists (select 1 from public.empresas e where e.id = p_empresa and e.principal) then
    raise exception 'A empresa principal não se desativa: ela é a conta.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.empresas e where e.conta_id = v_conta and e.situacao = 'ativa' and e.id <> p_empresa) then
    raise exception 'A conta precisa de pelo menos uma empresa ativa.' using errcode = '22023';
  end if;
  update public.empresas set situacao = 'suspensa' where id = p_empresa;
  delete from public.sessao_empresa where empresa_id = p_empresa;
end;
$$;
revoke execute on function public.definir_situacao_empresa(text, boolean) from public, anon;
grant execute on function public.definir_situacao_empresa(text, boolean) to authenticated;

-- 3) Desativar/reativar gerenciada pela plataforma ------------------------------------------------
create or replace function public.plataforma_definir_situacao_empresa(p_empresa text, p_ativa boolean, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.empresas%rowtype;
begin
  perform public.exigir_plataforma();
  select * into v_e from public.empresas e where e.id = p_empresa;
  if not found then
    raise exception 'Empresa não encontrada.' using errcode = '22023';
  end if;
  if v_e.principal then
    raise exception 'A empresa principal não se desativa: ela é a conta. Use Suspender ou Cancelar a conta.' using errcode = '22023';
  end if;
  if p_ativa then
    update public.empresas set situacao = 'ativa' where id = p_empresa;
  else
    update public.empresas set situacao = 'suspensa' where id = p_empresa;
    delete from public.sessao_empresa where empresa_id = p_empresa;
  end if;
  perform public.registrar_evento_plataforma(v_e.conta_id, case when p_ativa then 'empresa_reativada' else 'empresa_desativada' end,
    jsonb_build_object('empresa', p_empresa, 'nome', v_e.nome, 'motivo', nullif(btrim(p_motivo), '')));
end;
$$;
revoke execute on function public.plataforma_definir_situacao_empresa(text, boolean, text) from public, anon;
grant execute on function public.plataforma_definir_situacao_empresa(text, boolean, text) to authenticated;

-- 4) Separar em conta própria -----------------------------------------------------------------
create or replace function public.plataforma_separar_empresa(
  p_empresa text, p_plano text default null, p_teste boolean default true, p_dias integer default 14, p_motivo text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e      public.empresas%rowtype;
  v_origem public.contas%rowtype;
  v_nova   text;
  v_modo   jsonb;
  v_proprios uuid[];
  v_fora     uuid[];
  v_perfis   text[];
begin
  perform public.exigir_plataforma();
  select * into v_e from public.empresas e where e.id = p_empresa for update;
  if not found then
    raise exception 'Empresa não encontrada.' using errcode = '22023';
  end if;
  if v_e.principal then
    raise exception 'A empresa principal já é a conta. Só uma empresa gerenciada se separa.' using errcode = '22023';
  end if;
  select * into v_origem from public.contas c where c.id = v_e.conta_id;

  -- Mesmo plano da origem; se ele não estiver à venda (ex.: conta interna), o plano à venda mais barato
  v_nova := public.nova_conta(v_e.nome,
    coalesce(nullif(btrim(p_plano), ''),
             (select p.id from public.planos p where p.id = v_origem.plano and p.ativo),
             (select p.id from public.planos p where p.ativo order by p.preco_assento, p.id limit 1)),
    coalesce(p_teste, true),
                              p_dias, 'painel', null, null, null, null);

  -- Pessoas da própria empresa (cadastro com login nela) e acessos de fora (MSP e outras empresas da conta)
  select coalesce(array_agg(distinct c.auth_user_id), '{}') into v_proprios
    from public.colaboradores c where c.empresa_id = p_empresa and c.auth_user_id is not null;
  select coalesce(array_agg(distinct v.auth_user_id), '{}'), coalesce(array_agg(v.colaborador_id) filter (where v.colaborador_id is not null), '{}')
    into v_fora, v_perfis
    from public.vinculos v where v.empresa_id = p_empresa and not (v.auth_user_id = any (v_proprios));

  -- MSP perde o acesso: o perfil de acesso dela na empresa fica (histórico), sem papel de gestão
  delete from public.vinculos v where v.empresa_id = p_empresa and v.auth_user_id = any (v_fora);
  delete from public.sessao_empresa s where s.empresa_id = p_empresa and s.auth_user_id = any (v_fora);
  v_modo := public.modo_sistema_entrar(p_empresa);
  update public.colaboradores c set role = 'colaborador'
   where c.empresa_id = p_empresa and c.auth_user_id is null and c.id = any (v_perfis);
  perform public.modo_sistema_sair(v_modo);

  -- Pessoas da empresa perdem o acesso às outras empresas da conta antiga
  delete from public.sessao_empresa s
   where s.auth_user_id = any (v_proprios)
     and s.empresa_id in (select x.id from public.empresas x where x.conta_id = v_e.conta_id and x.id <> p_empresa);
  delete from public.vinculos v
   where v.auth_user_id = any (v_proprios)
     and v.empresa_id in (select x.id from public.empresas x where x.conta_id = v_e.conta_id and x.id <> p_empresa);
  delete from public.conta_admins a where a.conta_id = v_e.conta_id and a.auth_user_id = any (v_proprios);
  -- A empresa muda de conta e vira a principal dela
  update public.empresas set conta_id = v_nova, principal = true, situacao = 'ativa' where id = p_empresa;

  -- Responsáveis da conta nova: os Administradores da T.I. da empresa com login
  insert into public.conta_admins (conta_id, auth_user_id)
  select distinct v_nova, c.auth_user_id from public.colaboradores c
   where c.empresa_id = p_empresa and c.auth_user_id is not null and c.role = 'ti_admin' and c.status <> 'desligado'
     and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = c.auth_user_id)
  on conflict do nothing;

  perform public.registrar_evento_plataforma(v_e.conta_id, 'empresa_separada',
    jsonb_build_object('empresa', p_empresa, 'nome', v_e.nome, 'nova_conta', v_nova, 'acessos_removidos', cardinality(v_fora),
                       'motivo', nullif(btrim(p_motivo), '')));
  perform public.registrar_evento_plataforma(v_nova, 'conta_de_separacao',
    jsonb_build_object('empresa', p_empresa, 'conta_origem', v_e.conta_id, 'nome_origem', v_origem.nome,
                       'motivo', nullif(btrim(p_motivo), '')));
  return v_nova;
end;
$$;
revoke execute on function public.plataforma_separar_empresa(text, text, boolean, integer, text) from public, anon;
grant execute on function public.plataforma_separar_empresa(text, text, boolean, integer, text) to authenticated;

-- 5) "Tornar principal" fora de uso -------------------------------------------------------------
revoke execute on function public.plataforma_definir_principal(text) from authenticated;
