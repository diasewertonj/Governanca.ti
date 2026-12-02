-- =============================================================================
-- Fase 13.4b — Login só da plataforma e gestão dos assinantes
-- -----------------------------------------------------------------------------
-- 1. Login da plataforma sem empresa: quem está em plataforma_admins não ganha acesso
--    novo a nenhuma empresa, e o login pelo e-mail não o liga a cadastro de colaborador.
--    plataforma_sair_da_empresa tira o login da plataforma de UMA empresa, só se ela
--    ficar com outro Administrador de T.I. com login (nada em massa).
-- 2. Cadastro do assinante: domínio (sugerido pelo e-mail, exceto provedores públicos),
--    contato financeiro e origem comercial; contas parecidas (mesmo domínio ou CNPJ).
-- 3. Domínio sugerido também nas Configurações da 1ª empresa (o administrador confirma).
-- 4. Administradores do cliente pelo painel: incluir/tirar da administração da conta,
--    trocar e-mail (com a função de servidor), situação do login (bloqueado).
-- 5. Trilha da plataforma (plataforma_eventos): conta criada, plano, situação, teste,
--    empresas, administradores e ações de login, com quem fez e quando.
-- Reexecutável; sem DROP de tabela ou coluna (só de funções que mudaram de assinatura).
-- =============================================================================

-- 1) Colunas novas ---------------------------------------------------------------------
alter table public.contas add column if not exists dominio             text;
alter table public.contas add column if not exists financeiro_nome     text;
alter table public.contas add column if not exists financeiro_email    text;
alter table public.contas add column if not exists financeiro_telefone text;
alter table public.contas add column if not exists origem_comercial    text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contas_origem_comercial_check') then
    alter table public.contas add constraint contas_origem_comercial_check
      check (origem_comercial is null or origem_comercial in ('indicacao', 'site', 'comercial', 'parceiro', 'outro'));
  end if;
end $$;
create index if not exists idx_contas_dominio on public.contas (lower(dominio));

-- Domínio sugerido pelo sistema fica "a confirmar" até o administrador salvar as Configurações
alter table public.configuracoes_empresa add column if not exists dominios_confirmados boolean not null default true;
grant select (dominios_confirmados), insert (dominios_confirmados), update (dominios_confirmados)
  on public.configuracoes_empresa to authenticated;

-- 2) Domínio a partir do e-mail ----------------------------------------------------------
create or replace function public.dominio_publico(p_dominio text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(coalesce(p_dominio, '')) = any (array[
    'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.com.br', 'outlook.com', 'outlook.com.br', 'live.com',
    'live.com.br', 'msn.com', 'yahoo.com', 'yahoo.com.br', 'ymail.com', 'rocketmail.com', 'icloud.com', 'me.com',
    'mac.com', 'aol.com', 'uol.com.br', 'bol.com.br', 'terra.com.br', 'ig.com.br', 'globo.com', 'globomail.com',
    'r7.com', 'zipmail.com.br', 'oi.com.br', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.net', 'mail.com',
    'yandex.com', 'zoho.com', 'tutanota.com'])
$$;

-- "ana@empresa.com.br" → "empresa.com.br"; provedor público ou inválido → nulo
create or replace function public.dominio_do_email(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when d is null or d = '' or d !~ '^[a-z0-9.-]+\.[a-z]{2,}$' or public.dominio_publico(d) then null
           else d
         end
    from (select lower(btrim(split_part(coalesce(p_email, ''), '@', 2))) as d) x
$$;

-- Sugere o domínio nas Configurações da empresa (a confirmar), se ainda não houver nenhum
create or replace function public.sugerir_dominio_empresa(p_empresa text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dom  text := public.dominio_do_email(p_email);
  v_modo jsonb;
begin
  if v_dom is null then
    return;
  end if;
  v_modo := public.modo_sistema_entrar(p_empresa);
  update public.configuracoes_empresa
     set dominios_email = array[v_dom], dominios_confirmados = false
   where empresa_id = p_empresa and coalesce(cardinality(dominios_email), 0) = 0;
  perform public.modo_sistema_sair(v_modo);
end;
$$;
revoke execute on function public.sugerir_dominio_empresa(text, text) from public, anon, authenticated;

-- 3) Trilha da plataforma ----------------------------------------------------------------
create table if not exists public.plataforma_eventos (
  id        bigserial primary key,
  conta_id  text references public.contas(id),
  acao      text not null,
  detalhe   jsonb not null default '{}'::jsonb,
  por       uuid,
  criado_em timestamptz not null default now()
);
create index if not exists idx_plataforma_eventos_conta on public.plataforma_eventos (conta_id, criado_em desc);
alter table public.plataforma_eventos enable row level security;
revoke all on public.plataforma_eventos from anon, authenticated;

create or replace function public.registrar_evento_plataforma(p_conta text, p_acao text, p_detalhe jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.plataforma_eventos (conta_id, acao, detalhe, por)
  values (p_conta, p_acao, coalesce(p_detalhe, '{}'::jsonb), auth.uid())
$$;
revoke execute on function public.registrar_evento_plataforma(text, text, jsonb) from public, anon, authenticated;

-- Ações de login feitas pela função de servidor (link de senha, bloqueio) entram pela plataforma
create or replace function public.plataforma_registrar_evento(p_conta text, p_acao text, p_detalhe jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  if p_acao not in ('login_criado', 'senha_provisoria', 'link_senha_enviado', 'login_bloqueado', 'login_desbloqueado', 'email_trocado') then
    raise exception 'Ação desconhecida.' using errcode = '22023';
  end if;
  perform public.registrar_evento_plataforma(p_conta, p_acao, p_detalhe);
end;
$$;
revoke execute on function public.plataforma_registrar_evento(text, text, jsonb) from public, anon;
grant execute on function public.plataforma_registrar_evento(text, text, jsonb) to authenticated;

-- Gatilhos: conta criada, plano, situação e teste; empresa criada; administrador da conta
create or replace function public.trilha_contas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.registrar_evento_plataforma(new.id, 'conta_criada',
      jsonb_build_object('plano', new.plano, 'situacao', new.situacao, 'origem', new.origem));
    return null;
  end if;
  if new.plano is distinct from old.plano then
    perform public.registrar_evento_plataforma(new.id, 'plano_mudou', jsonb_build_object('de', old.plano, 'para', new.plano));
  end if;
  if new.situacao is distinct from old.situacao then
    perform public.registrar_evento_plataforma(new.id, 'situacao_mudou',
      jsonb_build_object('de', old.situacao, 'para', new.situacao, 'motivo', new.motivo));
  end if;
  if new.teste_ate is distinct from old.teste_ate and new.situacao = 'teste' and old.situacao = 'teste' then
    perform public.registrar_evento_plataforma(new.id, 'teste_prorrogado', jsonb_build_object('de', old.teste_ate, 'ate', new.teste_ate));
  end if;
  return null;
end;
$$;
revoke all on function public.trilha_contas() from public, anon, authenticated;
drop trigger if exists trg_trilha_contas on public.contas;
create trigger trg_trilha_contas after insert or update of plano, situacao, teste_ate on public.contas
  for each row execute function public.trilha_contas();

create or replace function public.trilha_empresas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.registrar_evento_plataforma(new.conta_id, 'empresa_criada', jsonb_build_object('empresa', new.id, 'nome', new.nome));
  return null;
end;
$$;
revoke all on function public.trilha_empresas() from public, anon, authenticated;
drop trigger if exists trg_trilha_empresas on public.empresas;
create trigger trg_trilha_empresas after insert on public.empresas
  for each row execute function public.trilha_empresas();

create or replace function public.trilha_conta_admins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_uid   uuid;
  v_mail  text;
begin
  if tg_op = 'DELETE' then
    v_conta := old.conta_id; v_uid := old.auth_user_id;
  else
    v_conta := new.conta_id; v_uid := new.auth_user_id;
  end if;
  select u.email into v_mail from auth.users u where u.id = v_uid;
  perform public.registrar_evento_plataforma(v_conta,
    case when tg_op = 'DELETE' then 'admin_conta_removido' else 'admin_conta_incluido' end,
    jsonb_build_object('email', v_mail));
  return null;
end;
$$;
revoke all on function public.trilha_conta_admins() from public, anon, authenticated;
drop trigger if exists trg_trilha_conta_admins on public.conta_admins;
create trigger trg_trilha_conta_admins after insert or delete on public.conta_admins
  for each row execute function public.trilha_conta_admins();

-- 4) Login da plataforma sem empresa -------------------------------------------------------
-- Acesso NOVO de um login da plataforma a uma empresa é recusado (o que já existe continua
-- até o dono tirar, empresa por empresa, com plataforma_sair_da_empresa)
create or replace function public.plataforma_sem_empresa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.plataforma_admins p where p.auth_user_id = new.auth_user_id)
     and not exists (select 1 from public.vinculos x where x.auth_user_id = new.auth_user_id and x.empresa_id = new.empresa_id) then
    raise exception 'O login da plataforma não entra em empresas. Para operar uma empresa, use outro login.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.plataforma_sem_empresa() from public, anon, authenticated;
drop trigger if exists aa_plataforma_sem_empresa on public.vinculos;
create trigger aa_plataforma_sem_empresa before insert on public.vinculos
  for each row execute function public.plataforma_sem_empresa();

create or replace function public.plataforma_admin_sem_vinculo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.plataforma_admins p where p.auth_user_id = new.auth_user_id)
     and exists (select 1 from public.vinculos x where x.auth_user_id = new.auth_user_id) then
    raise exception 'Este login opera uma empresa. O login da plataforma precisa ser separado, sem empresa.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.plataforma_admin_sem_vinculo() from public, anon, authenticated;
drop trigger if exists aa_plataforma_admin_sem_vinculo on public.plataforma_admins;
create trigger aa_plataforma_admin_sem_vinculo before insert on public.plataforma_admins
  for each row execute function public.plataforma_admin_sem_vinculo();

-- O login pelo e-mail não liga o login da plataforma a cadastro de colaborador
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
       and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = u.id)
     limit 1;
  end if;
  return new;
end;
$$;
revoke all on function public.vincular_colaborador_auth() from public, anon, authenticated;

create or replace function public.vincular_auth_colaborador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.plataforma_admins p where p.auth_user_id = new.id) then
    return new;
  end if;
  update public.colaboradores c
     set auth_user_id = new.id
   where c.auth_user_id is null
     and lower(c.email) = lower(new.email);
  return new;
end;
$$;
revoke all on function public.vincular_auth_colaborador() from public, anon, authenticated;

-- Empresas em que o login da plataforma ainda opera (aviso no painel)
create or replace function public.plataforma_minhas_empresas()
returns table (empresa_id text, empresa_nome text, conta_id text, outro_admin boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return query
  select e.id, e.nome, e.conta_id,
         exists (select 1 from public.vinculos y
                   left join public.colaboradores c on c.id = y.colaborador_id
                  where y.empresa_id = e.id and y.auth_user_id <> auth.uid()
                    and case when y.colaborador_id is null then y.papel else c.role end = 'ti_admin'
                    and (y.colaborador_id is null or c.status <> 'desligado'))
    from public.vinculos x
    join public.empresas e on e.id = x.empresa_id
   where x.auth_user_id = auth.uid()
   order by e.nome;
end;
$$;
revoke execute on function public.plataforma_minhas_empresas() from public, anon;
grant execute on function public.plataforma_minhas_empresas() to authenticated;

-- Tira o login da plataforma de UMA empresa, se ela ficar com outro Administrador de T.I. com login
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
    raise exception 'Esta empresa ficaria sem administrador. Antes, promova alguém a Administrador da T.I. em Pessoas e acessos e crie o acesso dele.'
      using errcode = '22023';
  end if;

  select c.id into v_colab from public.colaboradores c where c.auth_user_id = v_uid and c.empresa_id = p_empresa;
  v_modo := public.modo_sistema_entrar(p_empresa);
  if v_colab is not null then
    -- o cadastro fica (histórico de chamados e termos), sem login
    update public.colaboradores set auth_user_id = null where id = v_colab;
  end if;
  perform public.modo_sistema_sair(v_modo);
  delete from public.vinculos where auth_user_id = v_uid and empresa_id = p_empresa;
  delete from public.sessao_empresa where auth_user_id = v_uid and empresa_id = p_empresa;

  -- Administração da conta: sai se não opera mais nenhuma empresa dela; a conta nunca fica sem
  if not exists (select 1 from public.vinculos x join public.empresas e on e.id = x.empresa_id and e.conta_id = v_conta
                  where x.auth_user_id = v_uid) then
    delete from public.conta_admins where conta_id = v_conta and auth_user_id = v_uid;
  end if;
  if not exists (select 1 from public.conta_admins a where a.conta_id = v_conta) then
    insert into public.conta_admins (conta_id, auth_user_id)
    select distinct v_conta, y.auth_user_id
      from public.vinculos y
      left join public.colaboradores c on c.id = y.colaborador_id
     where y.empresa_id = p_empresa
       and case when y.colaborador_id is null then y.papel else c.role end = 'ti_admin'
       and (y.colaborador_id is null or c.status <> 'desligado')
    on conflict do nothing;
  end if;
  perform public.registrar_evento_plataforma(v_conta, 'plataforma_saiu_da_empresa', jsonb_build_object('empresa', p_empresa));
end;
$$;
revoke execute on function public.plataforma_sair_da_empresa(text) from public, anon;
grant execute on function public.plataforma_sair_da_empresa(text) to authenticated;

-- 5) Conta: domínio na criação, cadastro completo ------------------------------------------
create or replace function public.nova_conta(
  p_nome text, p_plano text, p_teste boolean, p_dias integer, p_origem text,
  p_responsavel text, p_email text, p_telefone text, p_cnpj text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text;
begin
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome da conta.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.planos p where p.id = p_plano and p.ativo) then
    raise exception 'Escolha um plano à venda.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('nexus_nova_conta'));
  select 'conta-' || lpad((coalesce(max(substring(c.id from 7)::int), 0) + 1)::text, 4, '0') into v_id
    from public.contas c where c.id ~ '^conta-[0-9]+$';
  insert into public.contas (id, nome, plano, situacao, teste_ate, situacao_em, origem, responsavel, email, telefone, cnpj, dominio)
  values (v_id, btrim(p_nome), p_plano, case when p_teste then 'teste' else 'ativa' end,
          case when p_teste then current_date + greatest(coalesce(p_dias, 14), 1) end, now(), p_origem,
          nullif(btrim(p_responsavel), ''), nullif(lower(btrim(p_email)), ''), nullif(btrim(p_telefone), ''),
          nullif(btrim(p_cnpj), ''), public.dominio_do_email(p_email));
  return v_id;
end;
$$;
revoke execute on function public.nova_conta(text, text, boolean, integer, text, text, text, text, text) from public, anon, authenticated;

-- Contas parecidas: mesmo domínio ou mesmo CNPJ (só dígitos)
create or replace function public.contas_parecidas(p_conta text, p_dominio text, p_cnpj text)
returns table (id text, nome text, motivo text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.nome,
         case when nullif(lower(btrim(p_dominio)), '') = lower(c.dominio) then 'mesmo domínio' else 'mesmo CNPJ' end
    from public.contas c
   where c.id is distinct from p_conta
     and c.origem <> 'interno'
     and ((nullif(lower(btrim(p_dominio)), '') is not null and lower(c.dominio) = lower(btrim(p_dominio)))
          or (length(regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g')) = 14
              and regexp_replace(coalesce(c.cnpj, ''), '\D', '', 'g') = regexp_replace(p_cnpj, '\D', '', 'g')))
   order by c.criada_em
$$;
revoke execute on function public.contas_parecidas(text, text, text) from public, anon, authenticated;

create or replace function public.plataforma_contas_parecidas(p_email text, p_cnpj text default null)
returns table (id text, nome text, motivo text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return query select * from public.contas_parecidas(null, public.dominio_do_email(p_email), p_cnpj);
end;
$$;
revoke execute on function public.plataforma_contas_parecidas(text, text) from public, anon;
grant execute on function public.plataforma_contas_parecidas(text, text) to authenticated;

drop function if exists public.plataforma_criar_conta(text, text, boolean, integer, text, text, text, text, text, text);
create or replace function public.plataforma_criar_conta(
  p_nome text,
  p_plano text,
  p_teste boolean default true,
  p_dias integer default 14,
  p_empresa text default null,
  p_cnpj text default null,
  p_responsavel text default null,
  p_email text default null,
  p_telefone text default null,
  p_contato text default null,
  p_financeiro_nome text default null,
  p_financeiro_email text default null,
  p_financeiro_telefone text default null,
  p_origem_comercial text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_emp   text;
  v_admin text;
begin
  perform public.exigir_plataforma();
  v_conta := public.nova_conta(p_nome, p_plano, p_teste, p_dias, 'painel', p_responsavel, p_email, p_telefone, p_cnpj);
  update public.contas
     set financeiro_nome = nullif(btrim(p_financeiro_nome), ''),
         financeiro_email = nullif(lower(btrim(p_financeiro_email)), ''),
         financeiro_telefone = nullif(btrim(p_financeiro_telefone), ''),
         origem_comercial = coalesce(nullif(btrim(p_origem_comercial), ''), case when p_contato is not null then 'site' end)
   where id = v_conta;
  v_emp := public.criar_empresa_inicial(v_conta, coalesce(nullif(btrim(p_empresa), ''), p_nome), p_cnpj);
  perform public.sugerir_dominio_empresa(v_emp, p_email);
  if nullif(btrim(p_email), '') is not null and nullif(btrim(p_responsavel), '') is not null then
    v_admin := public.preparar_admin_empresa(v_emp, p_responsavel, p_email);
  end if;
  if p_contato is not null then
    update public.contatos_site set atendido = true, conta_id = v_conta where id = p_contato;
  end if;
  return jsonb_build_object('conta_id', v_conta, 'empresa_id', v_emp, 'colaborador_id', v_admin);
end;
$$;
revoke execute on function public.plataforma_criar_conta(text, text, boolean, integer, text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.plataforma_criar_conta(text, text, boolean, integer, text, text, text, text, text, text, text, text, text, text) to authenticated;

drop function if exists public.plataforma_salvar_conta(text, text, text, text, text, text, text);
create or replace function public.plataforma_salvar_conta(
  p_conta text, p_nome text, p_responsavel text, p_email text, p_telefone text, p_cnpj text, p_anotacoes text,
  p_dominio text default null, p_financeiro_nome text default null, p_financeiro_email text default null,
  p_financeiro_telefone text default null, p_origem_comercial text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dom text := nullif(lower(regexp_replace(btrim(coalesce(p_dominio, '')), '^@', '')), '');
begin
  perform public.exigir_plataforma();
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome da conta.' using errcode = '22023';
  end if;
  if v_dom is not null and (v_dom !~ '^[a-z0-9.-]+\.[a-z]{2,}$' or public.dominio_publico(v_dom)) then
    raise exception 'Domínio inválido ou de provedor público (gmail, hotmail, outlook…).' using errcode = '22023';
  end if;
  update public.contas
     set nome = btrim(p_nome), responsavel = nullif(btrim(p_responsavel), ''), email = nullif(lower(btrim(p_email)), ''),
         telefone = nullif(btrim(p_telefone), ''), cnpj = nullif(btrim(p_cnpj), ''), anotacoes = nullif(btrim(p_anotacoes), ''),
         dominio = v_dom,
         financeiro_nome = nullif(btrim(p_financeiro_nome), ''),
         financeiro_email = nullif(lower(btrim(p_financeiro_email)), ''),
         financeiro_telefone = nullif(btrim(p_financeiro_telefone), ''),
         origem_comercial = nullif(btrim(p_origem_comercial), '')
   where id = p_conta;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.plataforma_salvar_conta(text, text, text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.plataforma_salvar_conta(text, text, text, text, text, text, text, text, text, text, text, text) to authenticated;

-- Cadastro pelo site: também sugere o domínio nas Configurações
create or replace function public.cadastrar_conta_site(
  p_nome text, p_email text, p_empresa text, p_cnpj text, p_telefone text, p_ip_hash text,
  p_plano text default 'profissional', p_dias integer default 14)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_emp   text;
  v_admin text;
begin
  if nullif(btrim(p_ip_hash), '') is null then
    raise exception 'Endereço de origem ausente.' using errcode = '22023';
  end if;
  if nullif(btrim(p_nome), '') is null or char_length(btrim(p_nome)) < 2 then
    raise exception 'Informe seu nome.' using errcode = '22023';
  end if;
  if nullif(btrim(p_empresa), '') is null then
    raise exception 'Informe o nome da empresa.' using errcode = '22023';
  end if;
  if (select count(*) from public.cadastros_site s
       where s.ip_hash = p_ip_hash and s.criado_em > now() - interval '24 hours') >= 3 then
    raise exception 'Muitos cadastros a partir deste endereço. Tente de novo amanhã ou fale conosco pelo formulário.' using errcode = '54000';
  end if;
  insert into public.cadastros_site (ip_hash, email) values (p_ip_hash, lower(btrim(coalesce(p_email, ''))));
  perform public.exigir_email_livre(p_email);
  v_conta := public.nova_conta(p_empresa, p_plano, true, p_dias, 'site', p_nome, p_email, p_telefone, p_cnpj);
  update public.contas set origem_comercial = 'site' where id = v_conta;
  v_emp := public.criar_empresa_inicial(v_conta, p_empresa, p_cnpj);
  perform public.sugerir_dominio_empresa(v_emp, p_email);
  v_admin := public.preparar_admin_empresa(v_emp, p_nome, p_email);
  update public.cadastros_site set conta_id = v_conta
   where id = (select max(id) from public.cadastros_site where ip_hash = p_ip_hash);
  return jsonb_build_object('conta_id', v_conta, 'empresa_id', v_emp, 'colaborador_id', v_admin);
end;
$$;
revoke execute on function public.cadastrar_conta_site(text, text, text, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.cadastrar_conta_site(text, text, text, text, text, text, text, integer) to service_role;

-- 6) Lista e ficha da conta -----------------------------------------------------------------
drop function if exists public.plataforma_contas();
create or replace function public.plataforma_contas()
returns table (id text, nome text, plano text, plano_nome text, situacao text, teste_ate date, motivo text,
               origem text, responsavel text, email text, dominio text, criada_em timestamptz, ultimo_acesso timestamptz,
               empresas bigint, usuarios bigint, ativos bigint,
               limite_empresas integer, limite_usuarios integer, limite_ativos integer, parecidas bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return query
  select c.id, c.nome, c.plano, p.nome, public.situacao_efetiva(c.situacao, c.teste_ate), c.teste_ate, c.motivo,
         c.origem, c.responsavel, c.email, c.dominio, c.criada_em,
         (select max(u.last_sign_in_at) from public.vinculos x
            join public.empresas e on e.id = x.empresa_id and e.conta_id = c.id
            join auth.users u on u.id = x.auth_user_id),
         uso.empresas, uso.usuarios, uso.ativos,
         p.limite_empresas, p.limite_usuarios, p.limite_ativos,
         case when c.origem = 'interno' then 0::bigint
              else (select count(*) from public.contas_parecidas(c.id, c.dominio, c.cnpj)) end
    from public.contas c
    left join public.planos p on p.id = c.plano
    cross join lateral public.uso_da_conta(c.id) uso
   order by c.origem = 'interno', c.criada_em desc;
end;
$$;
revoke execute on function public.plataforma_contas() from public, anon;
grant execute on function public.plataforma_contas() to authenticated;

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
               (select count(*) from public.ativos a where a.empresa_id = e.id and a.status is distinct from 'descartado') as ativos
          from public.empresas e where e.conta_id = p_conta) x), '[]'::jsonb),
    -- Administradores de T.I. das empresas da conta (só nome, e-mail e situação do login)
    'administradores', coalesce((select jsonb_agg(x order by x.admin_conta desc, x.nome) from (
        select c.id as colaborador_id, c.nome, c.email, c.empresa_id, e.nome as empresa_nome,
               (c.auth_user_id is not null) as tem_login,
               u.last_sign_in_at as ultimo_acesso,
               coalesce(u.banned_until > now(), false) as bloqueado,
               exists (select 1 from public.conta_admins a where a.conta_id = p_conta and a.auth_user_id = c.auth_user_id) as admin_conta
          from public.colaboradores c
          join public.empresas e on e.id = c.empresa_id and e.conta_id = p_conta
          left join auth.users u on u.id = c.auth_user_id
         where c.role = 'ti_admin' and c.status <> 'desligado' and c.matricula not like 'EXT-%') x),
      '[]'::jsonb),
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

-- 7) Administradores do cliente pelo painel ------------------------------------------------
-- Administrador de T.I. de qualquer conta (inclusive a de teste), sem o login da plataforma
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
     and (c.auth_user_id is null or not exists (select 1 from public.plataforma_admins p where p.auth_user_id = c.auth_user_id));
end;
$$;
revoke execute on function public.plataforma_admin_pendente(text) from public, anon;
grant execute on function public.plataforma_admin_pendente(text) to authenticated;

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
  select c.auth_user_id, e.conta_id into v_uid, v_conta
    from public.colaboradores c join public.empresas e on e.id = c.empresa_id
   where c.id = p_colaborador and c.role = 'ti_admin' and c.status <> 'desligado';
  if v_conta is null then
    raise exception 'Só um Administrador de T.I. ativo pode administrar a conta.' using errcode = '22023';
  end if;
  if v_uid is null then
    raise exception 'Esta pessoa ainda não tem login. Crie o login dela primeiro.' using errcode = '22023';
  end if;
  if p_admin then
    insert into public.conta_admins (conta_id, auth_user_id) values (v_conta, v_uid) on conflict do nothing;
  else
    if not exists (select 1 from public.conta_admins a where a.conta_id = v_conta and a.auth_user_id <> v_uid) then
      raise exception 'A conta precisa de pelo menos um administrador. Inclua outro antes de tirar este.' using errcode = '22023';
    end if;
    delete from public.conta_admins where conta_id = v_conta and auth_user_id = v_uid;
  end if;
end;
$$;
revoke execute on function public.plataforma_definir_admin_conta(text, boolean) from public, anon;
grant execute on function public.plataforma_definir_admin_conta(text, boolean) to authenticated;

-- Troca de e-mail do login: a função de servidor confere antes, troca no Auth e grava aqui
create or replace function public.plataforma_conferir_email_admin(p_colaborador text, p_email text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conta text;
begin
  perform public.exigir_plataforma();
  select e.conta_id into v_conta
    from public.colaboradores c join public.empresas e on e.id = c.empresa_id
   where c.id = p_colaborador and c.role = 'ti_admin' and c.status <> 'desligado';
  if v_conta is null then
    raise exception 'Administrador do cliente não encontrado.' using errcode = '22023';
  end if;
  perform public.exigir_email_livre(p_email);
  return v_conta;
end;
$$;
revoke execute on function public.plataforma_conferir_email_admin(text, text) from public, anon;
grant execute on function public.plataforma_conferir_email_admin(text, text) to authenticated;

create or replace function public.plataforma_trocar_email_admin(p_colaborador text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp   text;
  v_conta text;
  v_velho text;
  v_modo  jsonb;
begin
  perform public.exigir_plataforma();
  select c.empresa_id, e.conta_id, c.email into v_emp, v_conta, v_velho
    from public.colaboradores c join public.empresas e on e.id = c.empresa_id
   where c.id = p_colaborador and c.role = 'ti_admin' and c.status <> 'desligado';
  if v_emp is null then
    raise exception 'Administrador do cliente não encontrado.' using errcode = '22023';
  end if;
  if nullif(btrim(p_email), '') is null or btrim(p_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Informe um e-mail válido.' using errcode = '22023';
  end if;
  v_modo := public.modo_sistema_entrar(v_emp);
  -- o login já está com o e-mail novo no Auth: o gatilho liga de novo o mesmo login
  update public.colaboradores set email = lower(btrim(p_email)) where id = p_colaborador;
  perform public.modo_sistema_sair(v_modo);
  perform public.registrar_evento_plataforma(v_conta, 'email_trocado', jsonb_build_object('de', v_velho, 'para', lower(btrim(p_email))));
end;
$$;
revoke execute on function public.plataforma_trocar_email_admin(text, text) from public, anon;
grant execute on function public.plataforma_trocar_email_admin(text, text) to authenticated;

-- Conta de um administrador (a função de servidor registra a ação na trilha certa)
create or replace function public.plataforma_conta_do_admin(p_colaborador text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text;
begin
  perform public.exigir_plataforma();
  select e.conta_id into v from public.colaboradores c join public.empresas e on e.id = c.empresa_id where c.id = p_colaborador;
  return v;
end;
$$;
revoke execute on function public.plataforma_conta_do_admin(text) from public, anon;
grant execute on function public.plataforma_conta_do_admin(text) to authenticated;
