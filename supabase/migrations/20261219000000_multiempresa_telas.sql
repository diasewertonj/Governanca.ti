-- =============================================================================
-- Fase 13.2 — Várias empresas na tela: seletor, empresas da conta e acesso a outras empresas
-- -----------------------------------------------------------------------------
-- 1. conta_admins: quem administra a conta (cria e edita empresas, concede acesso).
--    Preenchida com os administradores de T.I. das contas que ainda não têm nenhum.
-- 2. empresa_atual(): ignora empresa desativada; sem empresa escolhida, cai na empresa
--    do próprio cadastro (antes: só quando havia uma única empresa).
-- 3. Perfil de acesso: quem recebe acesso a outra empresa ganha lá um cadastro próprio
--    (mesmo nome e e-mail, sem login), ligado pelo vínculo. Assim chamados, termos e
--    mensagens apontam para um colaborador real daquela empresa. O gatilho que liga o
--    login pelo e-mail deixa de ligar um login que já tem cadastro em outra empresa.
-- 4. Funções: trocar_empresa, minhas_empresas, listar_empresas_conta, criar_empresa,
--    editar_empresa, definir_situacao_empresa, acessos_da_pessoa, conceder_acesso,
--    remover_acesso (todas security definer com search_path = '').
-- 5. Nome da empresa acompanha o nome fantasia das Configurações.
-- Reexecutável; sem DROP de tabela ou coluna.
-- =============================================================================

-- 1) Administradores da conta ----------------------------------------------------
create table if not exists public.conta_admins (
  conta_id     text not null references public.contas(id),
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  criado_em    timestamptz not null default now(),
  primary key (conta_id, auth_user_id)
);
create index if not exists idx_conta_admins_usuario on public.conta_admins (auth_user_id);
alter table public.conta_admins enable row level security;
revoke all on public.conta_admins from anon, authenticated;
grant select on public.conta_admins to authenticated;
drop policy if exists conta_admins_ler on public.conta_admins;
create policy conta_admins_ler on public.conta_admins for select to authenticated
  using (auth_user_id = auth.uid());

-- Só contas sem administrador: rodar de novo não promove administradores de clientes
insert into public.conta_admins (conta_id, auth_user_id)
select distinct e.conta_id, v.auth_user_id
  from public.vinculos v
  join public.empresas e on e.id = v.empresa_id
  left join public.colaboradores c on c.id = v.colaborador_id
 where case when v.colaborador_id is null then v.papel else c.role end = 'ti_admin'
   and (v.colaborador_id is null or c.status <> 'desligado')
   and not exists (select 1 from public.conta_admins a where a.conta_id = e.conta_id)
on conflict do nothing;

-- 2) Empresa atual ----------------------------------------------------------------
create or replace function public.empresa_atual()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v     text := nullif(current_setting('app.empresa', true), '');
begin
  if v is not null then
    if v_uid is null or exists (select 1 from public.vinculos x
                                  join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
                                 where x.auth_user_id = v_uid and x.empresa_id = v) then
      return v;
    end if;
  end if;
  if v_uid is not null then
    -- 1º a empresa escolhida no seletor (se ainda houver vínculo e ela estiver ativa)
    select s.empresa_id into v
      from public.sessao_empresa s
      join public.vinculos x on x.auth_user_id = s.auth_user_id and x.empresa_id = s.empresa_id
      join public.empresas e on e.id = s.empresa_id and e.situacao = 'ativa'
     where s.auth_user_id = v_uid;
    -- 2º a empresa do próprio cadastro
    if v is null then
      select x.empresa_id into v
        from public.vinculos x
        join public.colaboradores c on c.id = x.colaborador_id and c.auth_user_id = v_uid
        join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
       where x.auth_user_id = v_uid
       limit 1;
    end if;
    -- 3º a única empresa ativa do login
    if v is null then
      select min(x.empresa_id) into v
        from public.vinculos x
        join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
       where x.auth_user_id = v_uid
      having count(*) = 1;
    end if;
    return v;
  end if;
  select min(e.id) into v from public.empresas e having count(*) = 1;
  return v;
end;
$$;
grant execute on function public.empresa_atual() to anon, authenticated, service_role;

-- 3) Apoio interno ----------------------------------------------------------------
-- Administrador da conta (por padrão, a conta da empresa atual), com acesso ainda ativo nela
create or replace function public.sou_admin_conta(p_conta text default null)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_conta text := p_conta;
begin
  if v_uid is null then
    return false;
  end if;
  if v_conta is null then
    select e.conta_id into v_conta from public.empresas e where e.id = public.empresa_atual();
  end if;
  return v_conta is not null
     and exists (select 1 from public.conta_admins a where a.conta_id = v_conta and a.auth_user_id = v_uid)
     and exists (select 1 from public.vinculos x
                   join public.empresas e on e.id = x.empresa_id and e.conta_id = v_conta
                   left join public.colaboradores c on c.id = x.colaborador_id
                  where x.auth_user_id = v_uid and (x.colaborador_id is null or c.status <> 'desligado'));
end;
$$;
revoke execute on function public.sou_admin_conta(text) from public, anon;
grant execute on function public.sou_admin_conta(text) to authenticated, service_role;

-- Execução administrativa dentro de uma empresa (depois de conferidas as permissões):
-- as guardas de colaborador e de linha tratam como SQL do sistema. Volta ao normal em
-- modo_sistema_sair; numa falha a transação inteira é desfeita.
create or replace function public.modo_sistema_entrar(p_empresa text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v jsonb := jsonb_build_object(
    'claims', current_setting('request.jwt.claims', true),
    'claim', current_setting('request.jwt.claim', true),
    'sub', current_setting('request.jwt.claim.sub', true),
    'empresa', current_setting('app.empresa', true));
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.empresa', p_empresa, true);
  return v;
end;
$$;

create or replace function public.modo_sistema_sair(p jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform set_config('request.jwt.claims', coalesce(p ->> 'claims', ''), true);
  perform set_config('request.jwt.claim', coalesce(p ->> 'claim', ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(p ->> 'sub', ''), true);
  perform set_config('app.empresa', coalesce(p ->> 'empresa', ''), true);
end;
$$;
revoke execute on function public.modo_sistema_entrar(text) from public, anon, authenticated;
revoke execute on function public.modo_sistema_sair(jsonb) from public, anon, authenticated;

-- Login de uma pessoa: o do próprio cadastro ou, num perfil de acesso, o do vínculo
create or replace function public.login_da_pessoa(p_colaborador text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select c.auth_user_id from public.colaboradores c where c.id = p_colaborador),
    (select x.auth_user_id from public.vinculos x where x.colaborador_id = p_colaborador limit 1))
$$;
revoke execute on function public.login_da_pessoa(text) from public, anon, authenticated;

-- O login pelo e-mail não liga um login que já tem cadastro (o perfil de acesso em outra
-- empresa tem o mesmo e-mail e fica sem login próprio)
create or replace function public.vincular_colaborador_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or lower(new.email) is distinct from lower(old.email) then
    select u.id into new.auth_user_id
      from auth.users u
     where lower(u.email) = lower(new.email)
       and not exists (select 1 from public.colaboradores c where c.auth_user_id = u.id and c.id <> new.id)
     limit 1;
  end if;
  return new;
end;
$$;
revoke all on function public.vincular_colaborador_auth() from public, anon, authenticated;

-- Dá (ou atualiza) o acesso de um login a uma empresa, com o perfil de acesso dela.
-- Chamada só pelas funções abaixo, depois de conferidas as permissões.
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
    update public.colaboradores set role = p_papel where id = v_perfil and role is distinct from p_papel;
  else
    select d.id into v_setor from public.departamentos d
     where d.empresa_id = p_empresa and d.ativo
     order by (d.codigo = 'TI') desc, d.nome
     limit 1;
    if v_setor is null then
      raise exception 'Cadastre um setor nesta empresa antes de dar acesso.' using errcode = '22023';
    end if;
    v_perfil := 'emp-' || substr(md5(random()::text || clock_timestamp()::text || p_uid::text), 1, 12);
    insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao)
    values (v_perfil, 'EXT-' || upper(substr(md5(v_perfil), 1, 6)), v_eu.nome, v_eu.email,
            coalesce(nullif(v_eu.cargo, ''), 'Acesso pela conta'), v_setor, 'ativo', p_papel, current_date);
  end if;
  insert into public.vinculos (auth_user_id, empresa_id, papel, colaborador_id)
  values (p_uid, p_empresa, p_papel, v_perfil)
  on conflict (auth_user_id, empresa_id) do update set papel = excluded.papel, colaborador_id = excluded.colaborador_id;
  perform public.modo_sistema_sair(v_modo);
  return v_perfil;
end;
$$;
revoke execute on function public.dar_acesso_empresa(uuid, text, text) from public, anon, authenticated;

-- 4) Seletor de empresa --------------------------------------------------------------
create or replace function public.minhas_empresas()
returns table (id text, nome text, papel text, atual boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.nome,
         case when x.colaborador_id is null then x.papel else c.role end,
         e.id = public.empresa_atual()
    from public.vinculos x
    join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
    left join public.colaboradores c on c.id = x.colaborador_id
   where x.auth_user_id = auth.uid()
     and (x.colaborador_id is null or c.status <> 'desligado')
   order by e.nome
$$;
revoke execute on function public.minhas_empresas() from public, anon;
grant execute on function public.minhas_empresas() to authenticated;

create or replace function public.trocar_empresa(p_empresa text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Faça login para trocar de empresa.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vinculos x
                   join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
                   left join public.colaboradores c on c.id = x.colaborador_id
                  where x.auth_user_id = v_uid and x.empresa_id = p_empresa
                    and (x.colaborador_id is null or c.status <> 'desligado')) then
    raise exception 'Você não tem acesso a esta empresa.' using errcode = '42501';
  end if;
  insert into public.sessao_empresa (auth_user_id, empresa_id, atualizada_em)
  values (v_uid, p_empresa, now())
  on conflict (auth_user_id) do update set empresa_id = excluded.empresa_id, atualizada_em = now();
  return p_empresa;
end;
$$;
revoke execute on function public.trocar_empresa(text) from public, anon;
grant execute on function public.trocar_empresa(text) to authenticated;

-- 5) Empresas da conta ---------------------------------------------------------------
create or replace function public.listar_empresas_conta()
returns table (id text, nome text, razao_social text, cnpj text, logo_url text, situacao text,
               criada_em timestamptz, pessoas bigint, acessos bigint, tenho_acesso boolean, atual boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conta text;
begin
  select e.conta_id into v_conta from public.empresas e where e.id = public.empresa_atual();
  if not public.sou_admin_conta(v_conta) then
    raise exception 'Só o administrador da conta vê as empresas.' using errcode = '42501';
  end if;
  return query
  select e.id, e.nome, cfg.razao_social, cfg.cnpj, cfg.logo_url, e.situacao, e.criada_em,
         (select count(*) from public.colaboradores c where c.empresa_id = e.id and c.status <> 'desligado'),
         (select count(*) from public.vinculos x where x.empresa_id = e.id),
         exists (select 1 from public.vinculos x where x.empresa_id = e.id and x.auth_user_id = auth.uid()),
         e.id = public.empresa_atual()
    from public.empresas e
    left join public.configuracoes_empresa cfg on cfg.empresa_id = e.id
   where e.conta_id = v_conta
   order by e.situacao <> 'ativa', e.nome;
end;
$$;
revoke execute on function public.listar_empresas_conta() from public, anon;
grant execute on function public.listar_empresas_conta() to authenticated;

-- Nova empresa: nasce com setores padrão, catálogo e prazos da empresa atual, textos dos
-- termos e contato da T.I. da empresa atual; quem criou entra como administrador.
create or replace function public.criar_empresa(
  p_nome text,
  p_cnpj text default null,
  p_logo text default null,
  p_razao_social text default null,
  p_endereco text default null,
  p_cidade_uf text default null,
  p_cep text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_origem text := public.empresa_atual();
  v_conta  text;
  v_id     text;
  v_cfg    public.configuracoes_empresa%rowtype;
  v_modo   jsonb;
begin
  select e.conta_id into v_conta from public.empresas e where e.id = v_origem;
  if v_uid is null or not public.sou_admin_conta(v_conta) then
    raise exception 'Só o administrador da conta cria empresas.' using errcode = '42501';
  end if;
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome da empresa.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('nexus_criar_empresa'));
  select 'emp-' || lpad((coalesce(max(substring(e.id from 5)::int), 0) + 1)::text, 4, '0') into v_id
    from public.empresas e where e.id ~ '^emp-[0-9]+$';
  insert into public.empresas (id, conta_id, nome) values (v_id, v_conta, btrim(p_nome));
  select * into v_cfg from public.configuracoes_empresa c where c.empresa_id = v_origem limit 1;

  v_modo := public.modo_sistema_entrar(v_id);
  insert into public.departamentos (id, nome, codigo)
  select 'dep-' || substr(md5(random()::text || clock_timestamp()::text || s.codigo), 1, 12), s.nome, s.codigo
    from (values ('Tecnologia da Informação', 'TI'), ('Recursos Humanos', 'RH'), ('Financeiro & Controladoria', 'FIN'),
                 ('Comercial & Vendas', 'COM'), ('Operações e Logística', 'OPS'), ('Administrativo', 'ADM')) s(nome, codigo);

  insert into public.configuracoes_empresa (razao_social, nome_fantasia, cnpj, endereco, cidade_uf, cep, email_ti, telefone_ti,
    texto_termo_entrega, texto_termo_devolucao, campos_personalizados, doc_entrega, doc_devolucao, termo_exige, sla, logo_url)
  values (coalesce(nullif(btrim(p_razao_social), ''), btrim(p_nome)), btrim(p_nome), coalesce(btrim(p_cnpj), ''),
          coalesce(btrim(p_endereco), ''), coalesce(btrim(p_cidade_uf), ''), coalesce(btrim(p_cep), ''),
          coalesce(v_cfg.email_ti, ''), coalesce(v_cfg.telefone_ti, ''),
          coalesce(v_cfg.texto_termo_entrega, ''), coalesce(v_cfg.texto_termo_devolucao, ''),
          coalesce(v_cfg.campos_personalizados, '[]'::jsonb), v_cfg.doc_entrega, v_cfg.doc_devolucao, v_cfg.termo_exige, v_cfg.sla,
          nullif(p_logo, ''));

  insert into public.catalogo_itens (tipo, nome, descricao, sugerido_onboarding, ordem)
  select c.tipo, c.nome, c.descricao, c.sugerido_onboarding, c.ordem
    from public.catalogo_itens c where c.empresa_id = v_origem and c.ativo;
  if not found then
    insert into public.catalogo_itens (tipo, nome, sugerido_onboarding, ordem) values
      ('conta', 'Microsoft 365', true, 10), ('conta', 'Google Workspace', true, 20),
      ('equipamento', 'Notebook', true, 10), ('equipamento', 'Monitor extra', false, 20),
      ('equipamento', 'Kit teclado e mouse', false, 60), ('acessorio', 'Suporte para notebook', true, 20);
  end if;
  perform public.modo_sistema_sair(v_modo);

  perform public.dar_acesso_empresa(v_uid, v_id, 'ti_admin');
  return v_id;
end;
$$;
revoke execute on function public.criar_empresa(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.criar_empresa(text, text, text, text, text, text, text) to authenticated;

-- Empresa da mesma conta da atual, com quem chama administrador da conta
create or replace function public.exigir_empresa_da_conta(p_empresa text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conta text;
begin
  select e.conta_id into v_conta from public.empresas e where e.id = p_empresa;
  if v_conta is null then
    raise exception 'Empresa não encontrada.' using errcode = '22023';
  end if;
  if v_conta is distinct from (select e.conta_id from public.empresas e where e.id = public.empresa_atual())
     or not public.sou_admin_conta(v_conta) then
    raise exception 'Só o administrador da conta mexe nas empresas dela.' using errcode = '42501';
  end if;
  return v_conta;
end;
$$;
revoke execute on function public.exigir_empresa_da_conta(text) from public, anon, authenticated;

create or replace function public.editar_empresa(p_empresa text, p_nome text, p_cnpj text default null, p_logo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modo jsonb;
begin
  perform public.exigir_empresa_da_conta(p_empresa);
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome da empresa.' using errcode = '22023';
  end if;
  update public.empresas set nome = btrim(p_nome) where id = p_empresa;
  v_modo := public.modo_sistema_entrar(p_empresa);
  update public.configuracoes_empresa
     set nome_fantasia = btrim(p_nome), cnpj = coalesce(btrim(p_cnpj), ''), logo_url = nullif(p_logo, '')
   where empresa_id = p_empresa;
  perform public.modo_sistema_sair(v_modo);
end;
$$;
revoke execute on function public.editar_empresa(text, text, text, text) from public, anon;
grant execute on function public.editar_empresa(text, text, text, text) to authenticated;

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
  if not exists (select 1 from public.empresas e where e.conta_id = v_conta and e.situacao = 'ativa' and e.id <> p_empresa) then
    raise exception 'A conta precisa de pelo menos uma empresa ativa.' using errcode = '22023';
  end if;
  update public.empresas set situacao = 'suspensa' where id = p_empresa;
  delete from public.sessao_empresa where empresa_id = p_empresa;
end;
$$;
revoke execute on function public.definir_situacao_empresa(text, boolean) from public, anon;
grant execute on function public.definir_situacao_empresa(text, boolean) to authenticated;

-- 6) Acesso de pessoas a outras empresas --------------------------------------------------
-- Empresas da conta a que a pessoa (cadastro da empresa atual) tem acesso
create or replace function public.acessos_da_pessoa(p_colaborador text)
returns table (empresa_id text, empresa_nome text, papel text, propria boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_uid   uuid;
begin
  select e.conta_id into v_conta from public.empresas e where e.id = public.empresa_atual();
  if not public.sou_admin_conta(v_conta) then
    raise exception 'Só o administrador da conta vê os acessos a outras empresas.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.colaboradores c where c.id = p_colaborador and c.empresa_id = public.empresa_atual()) then
    raise exception 'Pessoa não encontrada.' using errcode = '22023';
  end if;
  v_uid := public.login_da_pessoa(p_colaborador);
  if v_uid is null then
    return;
  end if;
  return query
  select e.id, e.nome, case when x.colaborador_id is null then x.papel else c.role end, c.auth_user_id is not null
    from public.vinculos x
    join public.empresas e on e.id = x.empresa_id and e.conta_id = v_conta
    left join public.colaboradores c on c.id = x.colaborador_id
   where x.auth_user_id = v_uid
   order by c.auth_user_id is null, e.nome;
end;
$$;
revoke execute on function public.acessos_da_pessoa(text) from public, anon;
grant execute on function public.acessos_da_pessoa(text) to authenticated;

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
  perform public.dar_acesso_empresa(v_uid, p_empresa, p_papel);
end;
$$;
revoke execute on function public.conceder_acesso(text, text, text) from public, anon;
grant execute on function public.conceder_acesso(text, text, text) to authenticated;

-- Remove o vínculo; o perfil de acesso fica na empresa (histórico de chamados e termos)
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

-- 7) Nome da empresa acompanha o nome fantasia ---------------------------------------------
create or replace function public.sincronizar_nome_empresa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text := nullif(btrim(coalesce(nullif(btrim(new.nome_fantasia), ''), new.razao_social)), '');
begin
  if v_nome is not null then
    update public.empresas set nome = v_nome where id = new.empresa_id and nome is distinct from v_nome;
  end if;
  return null;
end;
$$;
revoke all on function public.sincronizar_nome_empresa() from public, anon, authenticated;
drop trigger if exists trg_sincronizar_nome_empresa on public.configuracoes_empresa;
create trigger trg_sincronizar_nome_empresa
  after insert or update of nome_fantasia, razao_social on public.configuracoes_empresa
  for each row execute function public.sincronizar_nome_empresa();
