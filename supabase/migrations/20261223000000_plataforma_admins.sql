-- =============================================================================
-- Correção 13.4b — Administradores do cliente por empresa e saída do login da plataforma
-- -----------------------------------------------------------------------------
-- 1. Responsável pela conta (conta_admins): o login da plataforma deixa de ser responsável
--    assim que a conta tem outro responsável (sem esperar sair da última empresa); a conta
--    nunca fica sem responsável. O 2º administrador criado pelo painel não vira responsável
--    sozinho (só quando a conta não tem nenhum).
-- 2. Saída do login da plataforma de uma empresa: o cadastro antigo dele vira colaborador
--    sem login (histórico mantido) e some da lista de administradores.
-- 3. plataforma_assumir_empresa: escolher quem assume uma empresa (alguém da conta ou pessoa
--    nova) — papel de Administrador da T.I. nela e, se a conta ficaria sem, responsável.
-- 4. Ficha da conta: administradores agrupados por empresa; e-mail de login da plataforma
--    nunca aparece nem recebe "Criar acesso".
-- 5. Ajuste do que já existe: cadastros antigos do login da plataforma sem login deixam de ser
--    Administrador da T.I.; login da plataforma sai da responsabilidade de contas que já têm
--    outro responsável.
-- Reexecutável; sem DROP.
-- =============================================================================

-- 1) Apoio -------------------------------------------------------------------------------
create or replace function public.email_da_plataforma(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.plataforma_admins p join auth.users u on u.id = p.auth_user_id
                  where lower(u.email) = lower(btrim(coalesce(p_email, ''))))
$$;
revoke execute on function public.email_da_plataforma(text) from public, anon, authenticated;

-- Responsáveis "de verdade" (sem contar logins da plataforma)
create or replace function public.responsaveis_da_conta(p_conta text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.conta_admins a
   where a.conta_id = p_conta
     and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = a.auth_user_id)
$$;
revoke execute on function public.responsaveis_da_conta(text) from public, anon, authenticated;

-- Com outro responsável, o login da plataforma sai da responsabilidade da conta
create or replace function public.ajustar_responsaveis_conta(p_conta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.responsaveis_da_conta(p_conta) > 0 then
    delete from public.conta_admins a
     where a.conta_id = p_conta
       and exists (select 1 from public.plataforma_admins p where p.auth_user_id = a.auth_user_id);
  end if;
end;
$$;
revoke execute on function public.ajustar_responsaveis_conta(text) from public, anon, authenticated;

-- Responsável só se a conta não tiver nenhum
create or replace function public.responsavel_se_faltar(p_conta text, p_uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_uid is not null and public.responsaveis_da_conta(p_conta) = 0
     and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = p_uid) then
    insert into public.conta_admins (conta_id, auth_user_id) values (p_conta, p_uid) on conflict do nothing;
  end if;
  perform public.ajustar_responsaveis_conta(p_conta);
end;
$$;
revoke execute on function public.responsavel_se_faltar(text, uuid) from public, anon, authenticated;

-- 2) Login novo criado pela função de servidor -------------------------------------------------
create or replace function public.registrar_admin_conta(p_colaborador text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid;
  v_emp   text;
  v_conta text;
  v_papel text;
begin
  select c.auth_user_id, c.empresa_id, c.role into v_uid, v_emp, v_papel
    from public.colaboradores c where c.id = p_colaborador;
  if v_uid is null then
    raise exception 'Esta pessoa ainda não tem login.' using errcode = '22023';
  end if;
  if v_papel is distinct from 'ti_admin' then
    raise exception 'Só um administrador de T.I. pode administrar a conta.' using errcode = '22023';
  end if;
  select e.conta_id into v_conta from public.empresas e where e.id = v_emp;
  insert into public.vinculos (auth_user_id, empresa_id, papel, colaborador_id)
  values (v_uid, v_emp, 'ti_admin', p_colaborador)
  on conflict (auth_user_id, empresa_id) do nothing;
  perform public.responsavel_se_faltar(v_conta, v_uid);
end;
$$;
revoke execute on function public.registrar_admin_conta(text) from public, anon, authenticated;
grant execute on function public.registrar_admin_conta(text) to service_role;

-- 3) Saída do login da plataforma -------------------------------------------------------------
create or replace function public.plataforma_sair_da_empresa(p_empresa text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_conta text;
  v_colab text;
  v_modo  jsonb;
begin
  perform public.exigir_plataforma();
  select e.conta_id into v_conta from public.empresas e where e.id = p_empresa;
  if v_conta is null or not exists (select 1 from public.vinculos x where x.auth_user_id = v_uid and x.empresa_id = p_empresa) then
    raise exception 'Este login não opera esta empresa.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.vinculos y
                   left join public.colaboradores c on c.id = y.colaborador_id
                  where y.empresa_id = p_empresa and y.auth_user_id <> v_uid
                    and case when y.colaborador_id is null then y.papel else c.role end = 'ti_admin'
                    and (y.colaborador_id is null or c.status <> 'desligado')) then
    raise exception 'Esta empresa ficaria sem administrador. Antes, use "Escolher quem assume" na ficha da conta.'
      using errcode = '22023';
  end if;

  select c.id into v_colab from public.colaboradores c where c.auth_user_id = v_uid and c.empresa_id = p_empresa;
  v_modo := public.modo_sistema_entrar(p_empresa);
  -- o cadastro antigo fica (histórico de chamados e termos): sem login e sem papel de administrador
  update public.colaboradores set auth_user_id = null, role = 'colaborador'
   where empresa_id = p_empresa
     and (id = v_colab or (auth_user_id is null and role = 'ti_admin' and public.email_da_plataforma(email)));
  perform public.modo_sistema_sair(v_modo);
  delete from public.vinculos where auth_user_id = v_uid and empresa_id = p_empresa;
  delete from public.sessao_empresa where auth_user_id = v_uid and empresa_id = p_empresa;

  -- Responsável pela conta: se faltar, quem administra esta empresa assume; o login da plataforma sai
  if public.responsaveis_da_conta(v_conta) = 0 then
    insert into public.conta_admins (conta_id, auth_user_id)
    select distinct v_conta, y.auth_user_id
      from public.vinculos y
      left join public.colaboradores c on c.id = y.colaborador_id
     where y.empresa_id = p_empresa
       and case when y.colaborador_id is null then y.papel else c.role end = 'ti_admin'
       and (y.colaborador_id is null or c.status <> 'desligado')
    on conflict do nothing;
  end if;
  perform public.ajustar_responsaveis_conta(v_conta);
  perform public.registrar_evento_plataforma(v_conta, 'plataforma_saiu_da_empresa', jsonb_build_object('empresa', p_empresa));
end;
$$;
revoke execute on function public.plataforma_sair_da_empresa(text) from public, anon;
grant execute on function public.plataforma_sair_da_empresa(text) to authenticated;

-- 4) Escolher quem assume uma empresa -----------------------------------------------------------
-- Pessoas da conta que podem assumir: desta empresa (sem ser administrador ainda) ou com login
-- em outra empresa da conta (recebe acesso aqui). Nunca o login da plataforma.
create or replace function public.plataforma_candidatos_empresa(p_empresa text)
returns table (colaborador_id text, nome text, email text, empresa_nome text, desta_empresa boolean, tem_login boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conta text;
begin
  perform public.exigir_plataforma();
  select e.conta_id into v_conta from public.empresas e where e.id = p_empresa;
  if v_conta is null then
    raise exception 'Empresa não encontrada.' using errcode = '22023';
  end if;
  return query
  select c.id, c.nome, c.email, e.nome, c.empresa_id = p_empresa, c.auth_user_id is not null
    from public.colaboradores c
    join public.empresas e on e.id = c.empresa_id and e.conta_id = v_conta
   where c.status <> 'desligado'
     and c.matricula not like 'EXT-%'
     and not public.email_da_plataforma(c.email)
     and ((c.empresa_id = p_empresa and c.role <> 'ti_admin')
          or (c.empresa_id <> p_empresa and c.auth_user_id is not null
              and not exists (select 1 from public.vinculos x where x.auth_user_id = c.auth_user_id and x.empresa_id = p_empresa)))
   order by c.empresa_id = p_empresa desc, c.nome
   limit 300;
end;
$$;
revoke execute on function public.plataforma_candidatos_empresa(text) from public, anon;
grant execute on function public.plataforma_candidatos_empresa(text) to authenticated;

create or replace function public.plataforma_assumir_empresa(
  p_empresa text, p_colaborador text default null, p_nome text default null, p_email text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_c     public.colaboradores%rowtype;
  v_id    text;
  v_uid   uuid;
  v_modo  jsonb;
begin
  perform public.exigir_plataforma();
  select e.conta_id into v_conta from public.empresas e where e.id = p_empresa and e.situacao = 'ativa';
  if v_conta is null then
    raise exception 'Empresa não encontrada ou desativada.' using errcode = '22023';
  end if;

  if p_colaborador is not null then
    select c.* into v_c from public.colaboradores c
      join public.empresas e on e.id = c.empresa_id and e.conta_id = v_conta
     where c.id = p_colaborador and c.status <> 'desligado';
    if not found or public.email_da_plataforma(v_c.email) then
      raise exception 'Pessoa não encontrada nesta conta.' using errcode = '22023';
    end if;
    if v_c.empresa_id = p_empresa then
      v_modo := public.modo_sistema_entrar(p_empresa);
      update public.colaboradores set role = 'ti_admin' where id = v_c.id and role is distinct from 'ti_admin';
      perform public.modo_sistema_sair(v_modo);
      v_id := v_c.id;
      v_uid := v_c.auth_user_id;
    else
      if v_c.auth_user_id is null then
        raise exception 'Esta pessoa ainda não tem login. Escolha alguém desta empresa ou cadastre uma pessoa nova.' using errcode = '22023';
      end if;
      v_uid := v_c.auth_user_id;
      v_id := public.dar_acesso_empresa(v_uid, p_empresa, 'ti_admin');
    end if;
  else
    if nullif(btrim(p_nome), '') is null or nullif(btrim(p_email), '') is null then
      raise exception 'Escolha uma pessoa da conta ou informe nome e e-mail da pessoa nova.' using errcode = '22023';
    end if;
    v_id := public.preparar_admin_empresa(p_empresa, p_nome, p_email);
  end if;

  perform public.responsavel_se_faltar(v_conta, v_uid);
  perform public.registrar_evento_plataforma(v_conta, 'admin_empresa_definido',
    jsonb_build_object('empresa', p_empresa, 'colaborador', v_id,
                       'nome', (select c.nome from public.colaboradores c where c.id = v_id),
                       'email', (select c.email from public.colaboradores c where c.id = v_id)));
  return jsonb_build_object('colaborador_id', v_id, 'precisa_login', v_uid is null);
end;
$$;
revoke execute on function public.plataforma_assumir_empresa(text, text, text, text) from public, anon;
grant execute on function public.plataforma_assumir_empresa(text, text, text, text) to authenticated;

-- 5) Administradores e responsáveis pelo painel ----------------------------------------------------
create or replace function public.plataforma_admin_pendente(p_colaborador text)
returns table (id text, nome text, email text, auth_user_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return query
  select c.id, c.nome, c.email, c.auth_user_id
    from public.colaboradores c
   where c.id = p_colaborador and c.role = 'ti_admin' and c.status <> 'desligado'
     and c.matricula not like 'EXT-%'
     and not public.email_da_plataforma(c.email);
end;
$$;
revoke execute on function public.plataforma_admin_pendente(text) from public, anon;
grant execute on function public.plataforma_admin_pendente(text) to authenticated;

-- Responsável pela conta: aceita também quem administra pela conta (perfil de acesso)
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

-- 6) Ficha da conta: administradores dentro de cada empresa ---------------------------------------
create or replace function public.plataforma_conta(p_conta text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform public.exigir_plataforma();
  select to_jsonb(c) || jsonb_build_object('situacao_efetiva', public.situacao_efetiva(c.situacao, c.teste_ate),
                                           'plano_nome', p.nome, 'preco_mensal', p.preco_mensal,
                                           'limite_empresas', p.limite_empresas, 'limite_usuarios', p.limite_usuarios,
                                           'limite_ativos', p.limite_ativos)
    into v
    from public.contas c left join public.planos p on p.id = c.plano
   where c.id = p_conta;
  if v is null then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  v := v || (select jsonb_build_object('uso_empresas', u.empresas, 'uso_usuarios', u.usuarios, 'uso_ativos', u.ativos)
               from public.uso_da_conta(p_conta) u);
  v := v || jsonb_build_object(
    'empresas', coalesce((select jsonb_agg(x order by x.situacao <> 'ativa', x.nome) from (
        select e.id, e.nome, e.situacao, e.criada_em,
               (select count(distinct y.auth_user_id) from public.vinculos y where y.empresa_id = e.id) as usuarios,
               (select count(*) from public.ativos a where a.empresa_id = e.id and a.status is distinct from 'descartado') as ativos,
               coalesce((select jsonb_agg(ad order by ad.responsavel desc, ad.nome) from (
                   select c.id as colaborador_id, c.nome, c.email,
                          (l.uid is not null) as tem_login,
                          (c.matricula like 'EXT-%') as perfil_acesso,
                          u.last_sign_in_at as ultimo_acesso,
                          coalesce(u.banned_until > now(), false) as bloqueado,
                          exists (select 1 from public.conta_admins a where a.conta_id = p_conta and a.auth_user_id = l.uid) as responsavel
                     from public.colaboradores c
                     cross join lateral (select coalesce(c.auth_user_id,
                                (select x.auth_user_id from public.vinculos x where x.colaborador_id = c.id limit 1)) as uid) l
                     left join auth.users u on u.id = l.uid
                    where c.empresa_id = e.id and c.role = 'ti_admin' and c.status <> 'desligado'
                      and not public.email_da_plataforma(c.email)) ad), '[]'::jsonb) as administradores
          from public.empresas e where e.conta_id = p_conta) x), '[]'::jsonb),
    'parecidas', coalesce((select jsonb_agg(x) from public.contas_parecidas(p_conta,
        (select c.dominio from public.contas c where c.id = p_conta), (select c.cnpj from public.contas c where c.id = p_conta)) x), '[]'::jsonb),
    'eventos', coalesce((select jsonb_agg(x order by x.criado_em desc) from (
        select ev.acao, ev.detalhe, ev.criado_em, u.email as por_email
          from public.plataforma_eventos ev
          left join auth.users u on u.id = ev.por
         where ev.conta_id = p_conta
         order by ev.criado_em desc
         limit 40) x), '[]'::jsonb));
  return v;
end;
$$;
revoke execute on function public.plataforma_conta(text) from public, anon;
grant execute on function public.plataforma_conta(text) to authenticated;

-- 7) Ajuste do que já existe -------------------------------------------------------------------
-- Cadastro antigo do login da plataforma (sem login) deixa de ser Administrador da T.I.
do $$
declare
  r      record;
  v_modo jsonb;
begin
  for r in select c.id, c.empresa_id from public.colaboradores c
            where c.auth_user_id is null and c.role = 'ti_admin' and public.email_da_plataforma(c.email)
              and c.matricula not like 'EXT-%' loop
    v_modo := public.modo_sistema_entrar(r.empresa_id);
    update public.colaboradores set role = 'colaborador' where id = r.id;
    perform public.modo_sistema_sair(v_modo);
  end loop;
end $$;
-- Login da plataforma sai da responsabilidade das contas que já têm outro responsável
do $$
declare
  r record;
begin
  for r in select distinct a.conta_id from public.conta_admins a
             join public.plataforma_admins p on p.auth_user_id = a.auth_user_id loop
    perform public.ajustar_responsaveis_conta(r.conta_id);
  end loop;
end $$;
