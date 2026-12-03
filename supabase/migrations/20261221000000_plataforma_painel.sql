-- =============================================================================
-- Fase 13.4 — Painel da plataforma (só o dono), planos, limites e cadastro pelo site
-- -----------------------------------------------------------------------------
-- 1. planos: nome, preço mensal e limites (empresas, usuários com login, ativos);
--    nulo = ilimitado. Essencial, Profissional, Prestadora (MSP) e Interno (a conta da
--    plataforma, fora da venda).
-- 2. contas: situação teste/ativa/suspensa/cancelada, fim do teste, motivo, cadastro do
--    cliente (responsável, e-mail, telefone, CNPJ), origem e anotações internas.
-- 3. Situação da conta:
--    - suspensa ou cancelada: ninguém da conta entra (empresa_atual() fica vazia e as
--      regras de isolamento escondem tudo); nada é apagado;
--    - teste vencido: só leitura (a guarda de linha e o modo sistema recusam gravar).
-- 4. Limites do plano conferidos pelo banco (empresas ativas, usuários com login, ativos),
--    com mensagem clara ("Seu plano Essencial permite 1 empresa...").
-- 5. Funções da plataforma (security definer; só plataforma_admins): resumo, contas,
--    ficha da conta, criar conta/empresa/administrador, mudar plano, prorrogar teste,
--    suspender/reativar/cancelar, salvar cadastro e planos. O dono vê números e o
--    cadastro das contas, nunca os dados internos (pessoas, chamados, contratos).
-- 6. Cadastro pelo site (chamado só pela função de servidor cadastrar-conta, com a chave
--    de serviço): conta em teste de 14 dias, empresa, administrador; limite por endereço.
-- 7. contatos_site: "converter em conta" guarda a conta criada.
-- Reexecutável; sem DROP de tabela ou coluna.
-- =============================================================================

-- 1) Planos ----------------------------------------------------------------------------
create table if not exists public.planos (
  id              text primary key,
  nome            text not null,
  preco_mensal    numeric(12, 2) not null default 0 check (preco_mensal >= 0),
  limite_empresas integer check (limite_empresas is null or limite_empresas > 0),
  limite_usuarios integer check (limite_usuarios is null or limite_usuarios > 0),
  limite_ativos   integer check (limite_ativos is null or limite_ativos > 0),
  -- oferecido para contas novas (o Interno não é)
  ativo           boolean not null default true,
  ordem           integer not null default 0,
  atualizado_em   timestamptz not null default now()
);
insert into public.planos (id, nome, preco_mensal, limite_empresas, limite_usuarios, limite_ativos, ativo, ordem) values
  ('essencial', 'Essencial', 0, 1, 10, 300, true, 10),
  ('profissional', 'Profissional', 0, 3, 30, 1500, true, 20),
  ('prestadora', 'Prestadora (MSP)', 0, null, null, null, true, 30),
  ('interno', 'Interno (plataforma)', 0, null, null, null, false, 99)
on conflict (id) do nothing;

alter table public.planos enable row level security;
revoke all on public.planos from anon, authenticated;
grant select on public.planos to authenticated;
drop policy if exists planos_ler on public.planos;
create policy planos_ler on public.planos for select to authenticated using (true);

-- 2) Contas ------------------------------------------------------------------------------
alter table public.contas add column if not exists teste_ate     date;
alter table public.contas add column if not exists motivo        text;
alter table public.contas add column if not exists situacao_em   timestamptz;
alter table public.contas add column if not exists responsavel   text;
alter table public.contas add column if not exists email         text;
alter table public.contas add column if not exists telefone      text;
alter table public.contas add column if not exists cnpj          text;
alter table public.contas add column if not exists anotacoes     text;
alter table public.contas add column if not exists origem        text not null default 'painel';

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'contas_situacao_check'
               and pg_get_constraintdef(oid) not like '%teste%') then
    alter table public.contas drop constraint contas_situacao_check;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contas_situacao_check') then
    alter table public.contas add constraint contas_situacao_check
      check (situacao in ('teste', 'ativa', 'suspensa', 'cancelada'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contas_origem_check') then
    alter table public.contas add constraint contas_origem_check check (origem in ('interno', 'painel', 'site'));
  end if;
  -- Conta sem plano conhecido fica no Interno (hoje: a conta-0001)
  update public.contas set plano = 'interno' where plano is null or plano not in (select id from public.planos);
  if not exists (select 1 from pg_constraint where conname = 'contas_plano_fk') then
    alter table public.contas add constraint contas_plano_fk foreign key (plano) references public.planos(id);
  end if;
end $$;
-- A conta da plataforma (a dos administradores da plataforma) é a interna
update public.contas c set origem = 'interno'
 where c.origem <> 'interno' and c.plano = 'interno'
   and exists (select 1 from public.empresas e join public.vinculos x on x.empresa_id = e.id
                 join public.plataforma_admins p on p.auth_user_id = x.auth_user_id
                where e.conta_id = c.id);

-- 3) Contatos do site: conta criada a partir do contato -----------------------------------
alter table public.contatos_site add column if not exists conta_id text references public.contas(id);
drop policy if exists contatos_site_plataforma on public.contatos_site;
create policy contatos_site_plataforma on public.contatos_site for select to authenticated using (public.sou_plataforma());
drop policy if exists contatos_site_plataforma_gravar on public.contatos_site;
create policy contatos_site_plataforma_gravar on public.contatos_site for update to authenticated
  using (public.sou_plataforma()) with check (public.sou_plataforma());
drop policy if exists contatos_site_plataforma_apagar on public.contatos_site;
create policy contatos_site_plataforma_apagar on public.contatos_site for delete to authenticated using (public.sou_plataforma());

-- Tentativas de cadastro pelo site (limite por endereço; o IP fica só como resumo)
create table if not exists public.cadastros_site (
  id        bigserial primary key,
  ip_hash   text not null,
  email     text not null,
  conta_id  text references public.contas(id),
  criado_em timestamptz not null default now()
);
create index if not exists idx_cadastros_site_ip on public.cadastros_site (ip_hash, criado_em desc);
alter table public.cadastros_site enable row level security;
revoke all on public.cadastros_site from anon, authenticated;

-- 4) Situação da conta ---------------------------------------------------------------------
-- 'teste_vencido' quando o teste passou da data; senão a própria situação
create or replace function public.situacao_efetiva(p_situacao text, p_teste_ate date)
returns text
language sql
stable
set search_path = ''
as $$
  select case when p_situacao = 'teste' and p_teste_ate is not null and p_teste_ate < current_date
              then 'teste_vencido' else p_situacao end
$$;
grant execute on function public.situacao_efetiva(text, date) to authenticated, service_role;

-- A conta da empresa pode gravar (ativa ou em teste dentro do prazo)
create or replace function public.conta_pode_gravar(p_empresa text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select public.situacao_efetiva(c.situacao, c.teste_ate) in ('ativa', 'teste')
                     from public.empresas e join public.contas c on c.id = e.conta_id
                    where e.id = p_empresa), true)
$$;
revoke execute on function public.conta_pode_gravar(text) from public, anon;
grant execute on function public.conta_pode_gravar(text) to authenticated, service_role;

create or replace function public.mensagem_so_leitura()
returns text
language sql
immutable
set search_path = ''
as $$
  select 'O teste grátis terminou: o sistema está só para leitura. Fale com o suporte do Nexus para assinar um plano.'::text
$$;

-- Empresa atual: só de conta ativa ou em teste (suspensa/cancelada = ninguém entra)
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
                                  join public.contas ct on ct.id = e.conta_id and ct.situacao in ('ativa', 'teste')
                                 where x.auth_user_id = v_uid and x.empresa_id = v) then
      return v;
    end if;
  end if;
  if v_uid is not null then
    v := null;
    -- 1º a empresa escolhida no seletor (se ainda houver vínculo e ela estiver ativa)
    select s.empresa_id into v
      from public.sessao_empresa s
      join public.vinculos x on x.auth_user_id = s.auth_user_id and x.empresa_id = s.empresa_id
      join public.empresas e on e.id = s.empresa_id and e.situacao = 'ativa'
      join public.contas ct on ct.id = e.conta_id and ct.situacao in ('ativa', 'teste')
     where s.auth_user_id = v_uid;
    -- 2º a empresa do próprio cadastro
    if v is null then
      select x.empresa_id into v
        from public.vinculos x
        join public.colaboradores c on c.id = x.colaborador_id and c.auth_user_id = v_uid
        join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
        join public.contas ct on ct.id = e.conta_id and ct.situacao in ('ativa', 'teste')
       where x.auth_user_id = v_uid
       limit 1;
    end if;
    -- 3º a única empresa ativa do login
    if v is null then
      select min(x.empresa_id) into v
        from public.vinculos x
        join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
        join public.contas ct on ct.id = e.conta_id and ct.situacao in ('ativa', 'teste')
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
    join public.contas ct on ct.id = e.conta_id and ct.situacao in ('ativa', 'teste')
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
                   join public.contas ct on ct.id = e.conta_id and ct.situacao in ('ativa', 'teste')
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

-- Guarda de linha: além da empresa, conta em teste vencido só lê
create or replace function public.guardar_empresa_linha()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_emp text := public.empresa_atual();
begin
  -- Sistema sem empresa definida (SQL do dono com várias empresas, service_role): segue
  if v_emp is null and auth.uid() is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.empresa_id is distinct from v_emp then
    raise exception 'Registro de outra empresa.' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' and new.empresa_id is distinct from v_emp then
    raise exception 'Registro de outra empresa.' using errcode = '42501';
  end if;
  if auth.uid() is not null and not public.conta_pode_gravar(v_emp) then
    raise exception '%', public.mensagem_so_leitura();
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- Modo sistema (usado pelas funções administrativas): também recusa conta só leitura,
-- exceto para o dono da plataforma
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
  if auth.uid() is not null and not public.sou_plataforma() and not public.conta_pode_gravar(p_empresa) then
    raise exception '%', public.mensagem_so_leitura();
  end if;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.empresa', p_empresa, true);
  return v;
end;
$$;
revoke execute on function public.modo_sistema_entrar(text) from public, anon, authenticated;

-- 5) Limites do plano ---------------------------------------------------------------------
create or replace function public.uso_da_conta(p_conta text)
returns table (empresas bigint, usuarios bigint, ativos bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*) from public.empresas e where e.conta_id = p_conta and e.situacao = 'ativa'),
         (select count(distinct x.auth_user_id)
            from public.vinculos x
            join public.empresas e on e.id = x.empresa_id and e.conta_id = p_conta
            left join public.colaboradores c on c.id = x.colaborador_id
           where x.colaborador_id is null or c.status <> 'desligado'),
         (select count(*) from public.ativos a join public.empresas e on e.id = a.empresa_id and e.conta_id = p_conta
           where a.status is distinct from 'descartado')
$$;
revoke execute on function public.uso_da_conta(text) from public, anon, authenticated;

create or replace function public.numero_br(p bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(to_char(p, 'FM999,999,999,999'), ',', '.')
$$;

-- Recusa passar do limite: p_mais = quantos entram agora
create or replace function public.exigir_limite(p_conta text, p_recurso text, p_mais integer default 1)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_plano public.planos%rowtype;
  v_uso   record;
  v_lim   integer;
  v_atual bigint;
  v_texto text;
begin
  select p.* into v_plano from public.contas c join public.planos p on p.id = c.plano where c.id = p_conta;
  if not found then
    return;
  end if;
  select * into v_uso from public.uso_da_conta(p_conta);
  if p_recurso = 'empresas' then
    v_lim := v_plano.limite_empresas; v_atual := v_uso.empresas;
    v_texto := case when v_lim = 1 then '1 empresa' else public.numero_br(v_lim) || ' empresas' end;
  elsif p_recurso = 'usuarios' then
    v_lim := v_plano.limite_usuarios; v_atual := v_uso.usuarios;
    v_texto := case when v_lim = 1 then '1 usuário com login' else public.numero_br(v_lim) || ' usuários com login' end;
  elsif p_recurso = 'ativos' then
    v_lim := v_plano.limite_ativos; v_atual := v_uso.ativos;
    v_texto := case when v_lim = 1 then '1 ativo' else public.numero_br(v_lim) || ' ativos' end;
  else
    raise exception 'Recurso de limite desconhecido.' using errcode = '22023';
  end if;
  if v_lim is not null and v_atual + p_mais > v_lim then
    raise exception 'Seu plano % permite %. Fale com o suporte do Nexus para mudar de plano.', v_plano.nome, v_texto
      using errcode = '23514';
  end if;
end;
$$;
revoke execute on function public.exigir_limite(text, text, integer) from public, anon, authenticated;

-- Conferência antecipada pelo app/edge (ex.: antes de criar um login), na conta da empresa atual
create or replace function public.conferir_limite(p_recurso text, p_mais integer default 1)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conta text;
begin
  select e.conta_id into v_conta from public.empresas e where e.id = public.empresa_atual();
  if v_conta is not null then
    perform public.exigir_limite(v_conta, p_recurso, greatest(coalesce(p_mais, 1), 1));
  end if;
end;
$$;
revoke execute on function public.conferir_limite(text, integer) from public, anon;
grant execute on function public.conferir_limite(text, integer) to authenticated, service_role;

create or replace function public.limite_empresas_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.situacao = 'ativa' and (tg_op = 'INSERT' or old.situacao is distinct from 'ativa') then
    if auth.uid() is not null and not public.sou_plataforma()
       and exists (select 1 from public.contas c where c.id = new.conta_id
                    and public.situacao_efetiva(c.situacao, c.teste_ate) not in ('ativa', 'teste')) then
      raise exception '%', public.mensagem_so_leitura();
    end if;
    perform public.exigir_limite(new.conta_id, 'empresas', 1);
  end if;
  return new;
end;
$$;
revoke all on function public.limite_empresas_conta() from public, anon, authenticated;
drop trigger if exists ab_limite_empresas on public.empresas;
create trigger ab_limite_empresas before insert or update of situacao on public.empresas
  for each row execute function public.limite_empresas_conta();

create or replace function public.limite_usuarios_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
begin
  select e.conta_id into v_conta from public.empresas e where e.id = new.empresa_id;
  -- O mesmo login em outra empresa da conta já conta como usuário
  if v_conta is not null and not exists (
       select 1 from public.vinculos x join public.empresas e on e.id = x.empresa_id and e.conta_id = v_conta
        where x.auth_user_id = new.auth_user_id) then
    perform public.exigir_limite(v_conta, 'usuarios', 1);
  end if;
  return new;
end;
$$;
revoke all on function public.limite_usuarios_conta() from public, anon, authenticated;
drop trigger if exists ab_limite_usuarios on public.vinculos;
create trigger ab_limite_usuarios before insert on public.vinculos
  for each row execute function public.limite_usuarios_conta();

create or replace function public.limite_ativos_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
begin
  if new.status is distinct from 'descartado' then
    select e.conta_id into v_conta from public.empresas e where e.id = new.empresa_id;
    if v_conta is not null then
      perform public.exigir_limite(v_conta, 'ativos', 1);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.limite_ativos_conta() from public, anon, authenticated;
drop trigger if exists ab_limite_ativos on public.ativos;
create trigger ab_limite_ativos before insert on public.ativos
  for each row execute function public.limite_ativos_conta();

-- 6) Situação da conta para o próprio usuário (aviso na tela, mesmo com a conta suspensa) --
-- (13.5 mudou o retorno: ao reexecutar esta migration, a função volta à forma daqui e a 13.5 a refaz)
drop function if exists public.minha_conta();
create or replace function public.minha_conta()
returns table (conta_id text, conta_nome text, plano text, plano_nome text, situacao text, teste_ate date,
               dias_restantes integer, motivo text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.nome, c.plano, p.nome,
         public.situacao_efetiva(c.situacao, c.teste_ate), c.teste_ate,
         case when c.teste_ate is not null then (c.teste_ate - current_date) end,
         case when c.situacao in ('suspensa', 'cancelada') then c.motivo end
    from public.vinculos x
    join public.empresas e on e.id = x.empresa_id
    join public.contas c on c.id = e.conta_id
    left join public.planos p on p.id = c.plano
    left join public.colaboradores co on co.id = x.colaborador_id
    left join public.sessao_empresa s on s.auth_user_id = x.auth_user_id
   where x.auth_user_id = auth.uid()
   order by (s.empresa_id = x.empresa_id) desc nulls last, (co.auth_user_id = x.auth_user_id) desc nulls last, e.id
   limit 1
$$;
revoke execute on function public.minha_conta() from public, anon;
grant execute on function public.minha_conta() to authenticated;

-- 7) Funções da plataforma ------------------------------------------------------------------
create or replace function public.exigir_plataforma()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.sou_plataforma() then
    raise exception 'Só o dono da plataforma usa o painel.' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.exigir_plataforma() from public, anon, authenticated;

-- Empresa nova de uma conta (sem depender da empresa de quem chama): setores, catálogo e
-- configurações padrão; textos dos termos copiados da conta interna (modelo da plataforma).
create or replace function public.criar_empresa_inicial(p_conta text, p_nome text, p_cnpj text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id     text;
  v_modelo public.configuracoes_empresa%rowtype;
  v_modo   jsonb;
begin
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome da empresa.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.contas c where c.id = p_conta) then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('nexus_criar_empresa'));
  select 'emp-' || lpad((coalesce(max(substring(e.id from 5)::int), 0) + 1)::text, 4, '0') into v_id
    from public.empresas e where e.id ~ '^emp-[0-9]+$';
  insert into public.empresas (id, conta_id, nome) values (v_id, p_conta, btrim(p_nome));

  select cfg.* into v_modelo
    from public.configuracoes_empresa cfg
    join public.empresas e on e.id = cfg.empresa_id
    join public.contas c on c.id = e.conta_id and c.origem = 'interno'
   order by e.id
   limit 1;

  v_modo := public.modo_sistema_entrar(v_id);
  insert into public.departamentos (id, nome, codigo)
  select 'dep-' || substr(md5(random()::text || clock_timestamp()::text || s.codigo), 1, 12), s.nome, s.codigo
    from (values ('Tecnologia da Informação', 'TI'), ('Recursos Humanos', 'RH'), ('Financeiro & Controladoria', 'FIN'),
                 ('Comercial & Vendas', 'COM'), ('Operações e Logística', 'OPS'), ('Administrativo', 'ADM')) s(nome, codigo);
  insert into public.configuracoes_empresa (razao_social, nome_fantasia, cnpj, endereco, cidade_uf, cep, email_ti, telefone_ti,
    texto_termo_entrega, texto_termo_devolucao, campos_personalizados, doc_entrega, doc_devolucao, termo_exige, sla)
  values (btrim(p_nome), btrim(p_nome), coalesce(btrim(p_cnpj), ''), '', '', '', '', '',
          coalesce(v_modelo.texto_termo_entrega, ''), coalesce(v_modelo.texto_termo_devolucao, ''),
          coalesce(v_modelo.campos_personalizados, '[]'::jsonb), v_modelo.doc_entrega, v_modelo.doc_devolucao,
          v_modelo.termo_exige, v_modelo.sla);
  insert into public.catalogo_itens (tipo, nome, sugerido_onboarding, ordem) values
    ('conta', 'Microsoft 365', true, 10), ('conta', 'Google Workspace', true, 20),
    ('equipamento', 'Notebook', true, 10), ('equipamento', 'Monitor extra', false, 20),
    ('equipamento', 'Kit teclado e mouse', false, 60), ('acessorio', 'Suporte para notebook', true, 20);
  perform public.modo_sistema_sair(v_modo);
  return v_id;
end;
$$;
revoke execute on function public.criar_empresa_inicial(text, text, text) from public, anon, authenticated;

-- E-mail livre para um login novo (nenhum login nem cadastro com ele no Nexus)
create or replace function public.exigir_email_livre(p_email text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(p_email), '') is null or btrim(p_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Informe um e-mail válido.' using errcode = '22023';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = lower(btrim(p_email)))
     or exists (select 1 from public.colaboradores c where lower(c.email) = lower(btrim(p_email))) then
    raise exception 'Este e-mail já está em uso no Nexus. Entre com ele ou use outro e-mail.' using errcode = '23505';
  end if;
end;
$$;
revoke execute on function public.exigir_email_livre(text) from public, anon, authenticated;

-- Cadastro do administrador do cliente (sem login; o login vem da função de servidor)
create or replace function public.preparar_admin_empresa(p_empresa text, p_nome text, p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_setor text;
  v_id    text;
  v_modo  jsonb;
begin
  select e.conta_id into v_conta from public.empresas e where e.id = p_empresa;
  if v_conta is null then
    raise exception 'Empresa não encontrada.' using errcode = '22023';
  end if;
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome do administrador.' using errcode = '22023';
  end if;
  perform public.exigir_email_livre(p_email);
  perform public.exigir_limite(v_conta, 'usuarios', 1);
  v_modo := public.modo_sistema_entrar(p_empresa);
  select d.id into v_setor from public.departamentos d
   where d.empresa_id = p_empresa and d.ativo
   order by (d.codigo = 'TI') desc, d.nome
   limit 1;
  v_id := 'emp-' || substr(md5(random()::text || clock_timestamp()::text || p_email), 1, 12);
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao)
  values (v_id, 'ADM-' || upper(substr(md5(v_id), 1, 6)), btrim(p_nome), lower(btrim(p_email)),
          'Administrador da conta', v_setor, 'ativo', 'ti_admin', current_date);
  perform public.modo_sistema_sair(v_modo);
  return v_id;
end;
$$;
revoke execute on function public.preparar_admin_empresa(text, text, text) from public, anon, authenticated;

-- Depois de criado o login (função de servidor): administrador da conta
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
  insert into public.conta_admins (conta_id, auth_user_id) values (v_conta, v_uid) on conflict do nothing;
end;
$$;
revoke execute on function public.registrar_admin_conta(text) from public, anon, authenticated;
grant execute on function public.registrar_admin_conta(text) to service_role;

-- Numeração das contas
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
  insert into public.contas (id, nome, plano, situacao, teste_ate, situacao_em, origem, responsavel, email, telefone, cnpj)
  values (v_id, btrim(p_nome), p_plano, case when p_teste then 'teste' else 'ativa' end,
          case when p_teste then current_date + greatest(coalesce(p_dias, 14), 1) end, now(), p_origem,
          nullif(btrim(p_responsavel), ''), nullif(lower(btrim(p_email)), ''), nullif(btrim(p_telefone), ''),
          nullif(btrim(p_cnpj), ''));
  return v_id;
end;
$$;
revoke execute on function public.nova_conta(text, text, boolean, integer, text, text, text, text, text) from public, anon, authenticated;

-- Visão geral (só números)
create or replace function public.plataforma_resumo()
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
  select jsonb_build_object(
    'contas_teste', count(*) filter (where public.situacao_efetiva(c.situacao, c.teste_ate) = 'teste'),
    'contas_teste_vencido', count(*) filter (where public.situacao_efetiva(c.situacao, c.teste_ate) = 'teste_vencido'),
    'contas_ativas', count(*) filter (where c.situacao = 'ativa' and c.origem <> 'interno'),
    'contas_suspensas', count(*) filter (where c.situacao = 'suspensa'),
    'contas_canceladas', count(*) filter (where c.situacao = 'cancelada'),
    'testes_vencendo', count(*) filter (where c.situacao = 'teste' and c.teste_ate between current_date and current_date + 7),
    'receita_mensal', coalesce(sum(p.preco_mensal) filter (where c.situacao = 'ativa' and c.origem <> 'interno'), 0))
    into v
    from public.contas c left join public.planos p on p.id = c.plano;
  v := v || jsonb_build_object(
    'empresas', (select count(*) from public.empresas e where e.situacao = 'ativa'),
    'usuarios', (select count(distinct x.auth_user_id) from public.vinculos x),
    'ativos', (select count(*) from public.ativos a where a.status is distinct from 'descartado'),
    'contatos_pendentes', (select count(*) from public.contatos_site s where not s.atendido),
    'ultimos_cadastros', coalesce((select jsonb_agg(u order by u.criada_em desc) from (
        select c.id, c.nome, c.origem, public.situacao_efetiva(c.situacao, c.teste_ate) as situacao, c.criada_em
          from public.contas c where c.origem <> 'interno' order by c.criada_em desc limit 5) u), '[]'::jsonb),
    'vencendo', coalesce((select jsonb_agg(u order by u.teste_ate) from (
        select c.id, c.nome, c.teste_ate from public.contas c
         where c.situacao = 'teste' and c.teste_ate between current_date and current_date + 7) u), '[]'::jsonb));
  return v;
end;
$$;
revoke execute on function public.plataforma_resumo() from public, anon;
grant execute on function public.plataforma_resumo() to authenticated;

-- (13.4b mudou o retorno: ao reexecutar esta migration, a função volta à forma daqui e a 13.4b a refaz)
drop function if exists public.plataforma_contas();
create or replace function public.plataforma_contas()
returns table (id text, nome text, plano text, plano_nome text, situacao text, teste_ate date, motivo text,
               origem text, responsavel text, email text, criada_em timestamptz, ultimo_acesso timestamptz,
               empresas bigint, usuarios bigint, ativos bigint,
               limite_empresas integer, limite_usuarios integer, limite_ativos integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return query
  select c.id, c.nome, c.plano, p.nome, public.situacao_efetiva(c.situacao, c.teste_ate), c.teste_ate, c.motivo,
         c.origem, c.responsavel, c.email, c.criada_em,
         (select max(u.last_sign_in_at) from public.vinculos x
            join public.empresas e on e.id = x.empresa_id and e.conta_id = c.id
            join auth.users u on u.id = x.auth_user_id),
         uso.empresas, uso.usuarios, uso.ativos,
         p.limite_empresas, p.limite_usuarios, p.limite_ativos
    from public.contas c
    left join public.planos p on p.id = c.plano
    cross join lateral public.uso_da_conta(c.id) uso
   order by c.origem = 'interno', c.criada_em desc;
end;
$$;
revoke execute on function public.plataforma_contas() from public, anon;
grant execute on function public.plataforma_contas() to authenticated;

-- Ficha da conta: cadastro, plano, uso, empresas e administradores (só nome, e-mail e acesso)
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
    'administradores', coalesce((select jsonb_agg(x order by x.nome) from (
        select c.id as colaborador_id, c.nome, c.email, c.empresa_id, (c.auth_user_id is not null) as tem_login,
               u.last_sign_in_at as ultimo_acesso,
               exists (select 1 from public.conta_admins a where a.conta_id = p_conta and a.auth_user_id = c.auth_user_id) as admin_conta
          from public.colaboradores c
          join public.empresas e on e.id = c.empresa_id and e.conta_id = p_conta
          left join auth.users u on u.id = c.auth_user_id
         where c.role = 'ti_admin' and c.status <> 'desligado'
           and (c.auth_user_id is null
                or exists (select 1 from public.conta_admins a where a.conta_id = p_conta and a.auth_user_id = c.auth_user_id))) x),
      '[]'::jsonb));
  return v;
end;
$$;
revoke execute on function public.plataforma_conta(text) from public, anon;
grant execute on function public.plataforma_conta(text) to authenticated;

-- Nova conta pelo painel (com a 1ª empresa e, se informado, o administrador sem login)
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
  p_contato text default null)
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
  v_emp := public.criar_empresa_inicial(v_conta, coalesce(nullif(btrim(p_empresa), ''), p_nome), p_cnpj);
  if nullif(btrim(p_email), '') is not null and nullif(btrim(p_responsavel), '') is not null then
    v_admin := public.preparar_admin_empresa(v_emp, p_responsavel, p_email);
  end if;
  if p_contato is not null then
    update public.contatos_site set atendido = true, conta_id = v_conta where id = p_contato;
  end if;
  return jsonb_build_object('conta_id', v_conta, 'empresa_id', v_emp, 'colaborador_id', v_admin);
end;
$$;
revoke execute on function public.plataforma_criar_conta(text, text, boolean, integer, text, text, text, text, text, text) from public, anon;
grant execute on function public.plataforma_criar_conta(text, text, boolean, integer, text, text, text, text, text, text) to authenticated;

create or replace function public.plataforma_criar_empresa(p_conta text, p_nome text, p_cnpj text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return public.criar_empresa_inicial(p_conta, p_nome, p_cnpj);
end;
$$;
revoke execute on function public.plataforma_criar_empresa(text, text, text) from public, anon;
grant execute on function public.plataforma_criar_empresa(text, text, text) to authenticated;

create or replace function public.plataforma_criar_admin(p_empresa text, p_nome text, p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return public.preparar_admin_empresa(p_empresa, p_nome, p_email);
end;
$$;
revoke execute on function public.plataforma_criar_admin(text, text, text) from public, anon;
grant execute on function public.plataforma_criar_admin(text, text, text) to authenticated;

-- Administrador do cliente que a função de servidor pode receber login (sem login ou dele)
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
    join public.empresas e on e.id = c.empresa_id
    join public.contas ct on ct.id = e.conta_id and ct.origem <> 'interno'
   where c.id = p_colaborador and c.role = 'ti_admin' and c.status <> 'desligado'
     and (c.auth_user_id is null
          or exists (select 1 from public.conta_admins a where a.conta_id = e.conta_id and a.auth_user_id = c.auth_user_id));
end;
$$;
revoke execute on function public.plataforma_admin_pendente(text) from public, anon;
grant execute on function public.plataforma_admin_pendente(text) to authenticated;

create or replace function public.plataforma_mudar_plano(p_conta text, p_plano text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p   public.planos%rowtype;
  v_uso record;
begin
  perform public.exigir_plataforma();
  select * into v_p from public.planos p where p.id = p_plano;
  if not found or (not v_p.ativo and p_plano <> 'interno') then
    raise exception 'Escolha um plano à venda.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.contas c where c.id = p_conta) then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  select * into v_uso from public.uso_da_conta(p_conta);
  if v_p.limite_empresas is not null and v_uso.empresas > v_p.limite_empresas then
    raise exception 'A conta tem % empresas ativas; o plano % permite %.', v_uso.empresas, v_p.nome, v_p.limite_empresas using errcode = '23514';
  end if;
  if v_p.limite_usuarios is not null and v_uso.usuarios > v_p.limite_usuarios then
    raise exception 'A conta tem % usuários com login; o plano % permite %.', v_uso.usuarios, v_p.nome, v_p.limite_usuarios using errcode = '23514';
  end if;
  if v_p.limite_ativos is not null and v_uso.ativos > v_p.limite_ativos then
    raise exception 'A conta tem % ativos; o plano % permite %.', public.numero_br(v_uso.ativos), v_p.nome, public.numero_br(v_p.limite_ativos) using errcode = '23514';
  end if;
  update public.contas set plano = p_plano where id = p_conta;
end;
$$;
revoke execute on function public.plataforma_mudar_plano(text, text) from public, anon;
grant execute on function public.plataforma_mudar_plano(text, text) to authenticated;

create or replace function public.plataforma_prorrogar_teste(p_conta text, p_dias integer)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v date;
begin
  perform public.exigir_plataforma();
  if coalesce(p_dias, 0) < 1 or p_dias > 365 then
    raise exception 'Informe de 1 a 365 dias.' using errcode = '22023';
  end if;
  update public.contas
     set teste_ate = greatest(coalesce(teste_ate, current_date), current_date) + p_dias, situacao_em = now()
   where id = p_conta and situacao = 'teste'
  returning teste_ate into v;
  if v is null then
    raise exception 'Só uma conta em teste pode ter o teste prorrogado.' using errcode = '22023';
  end if;
  return v;
end;
$$;
revoke execute on function public.plataforma_prorrogar_teste(text, integer) from public, anon;
grant execute on function public.plataforma_prorrogar_teste(text, integer) to authenticated;

-- ativa (assinou ou reativada), suspensa (com motivo), cancelada (com motivo); nada é apagado
create or replace function public.plataforma_definir_situacao(p_conta text, p_situacao text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.contas%rowtype;
begin
  perform public.exigir_plataforma();
  select * into v_c from public.contas c where c.id = p_conta;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  if p_situacao not in ('ativa', 'suspensa', 'cancelada') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  if p_situacao in ('suspensa', 'cancelada') then
    if v_c.origem = 'interno' then
      raise exception 'A conta da plataforma não pode ser suspensa nem cancelada.' using errcode = '22023';
    end if;
    if nullif(btrim(p_motivo), '') is null then
      raise exception 'Informe o motivo.' using errcode = '22023';
    end if;
  end if;
  update public.contas
     set situacao = p_situacao,
         motivo = case when p_situacao = 'ativa' then null else btrim(p_motivo) end,
         teste_ate = case when p_situacao = 'ativa' then null else teste_ate end,
         situacao_em = now()
   where id = p_conta;
end;
$$;
revoke execute on function public.plataforma_definir_situacao(text, text, text) from public, anon;
grant execute on function public.plataforma_definir_situacao(text, text, text) to authenticated;

create or replace function public.plataforma_salvar_conta(
  p_conta text, p_nome text, p_responsavel text, p_email text, p_telefone text, p_cnpj text, p_anotacoes text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome da conta.' using errcode = '22023';
  end if;
  update public.contas
     set nome = btrim(p_nome), responsavel = nullif(btrim(p_responsavel), ''), email = nullif(lower(btrim(p_email)), ''),
         telefone = nullif(btrim(p_telefone), ''), cnpj = nullif(btrim(p_cnpj), ''), anotacoes = nullif(btrim(p_anotacoes), '')
   where id = p_conta;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.plataforma_salvar_conta(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.plataforma_salvar_conta(text, text, text, text, text, text, text) to authenticated;

-- Plano novo (p_id nulo) ou edição: preço e limites (nulo = ilimitado)
create or replace function public.plataforma_salvar_plano(
  p_id text, p_nome text, p_preco numeric, p_empresas integer, p_usuarios integer, p_ativos integer, p_ativo boolean default true)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := nullif(btrim(p_id), '');
begin
  perform public.exigir_plataforma();
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome do plano.' using errcode = '22023';
  end if;
  if coalesce(p_preco, 0) < 0 or coalesce(p_empresas, 1) < 1 or coalesce(p_usuarios, 1) < 1 or coalesce(p_ativos, 1) < 1 then
    raise exception 'Preço e limites não podem ser negativos (limite vazio = ilimitado).' using errcode = '22023';
  end if;
  if v_id is null then
    v_id := 'plano-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);
    insert into public.planos (id, nome, preco_mensal, limite_empresas, limite_usuarios, limite_ativos, ativo, ordem)
    values (v_id, btrim(p_nome), coalesce(p_preco, 0), p_empresas, p_usuarios, p_ativos, coalesce(p_ativo, true),
            (select coalesce(max(ordem), 0) + 10 from public.planos where id <> 'interno'));
  else
    if v_id = 'interno' then
      raise exception 'O plano Interno é da conta da plataforma e não muda.' using errcode = '22023';
    end if;
    update public.planos
       set nome = btrim(p_nome), preco_mensal = coalesce(p_preco, 0), limite_empresas = p_empresas,
           limite_usuarios = p_usuarios, limite_ativos = p_ativos, ativo = coalesce(p_ativo, true), atualizado_em = now()
     where id = v_id;
    if not found then
      raise exception 'Plano não encontrado.' using errcode = '22023';
    end if;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.plataforma_salvar_plano(text, text, numeric, integer, integer, integer, boolean) from public, anon;
grant execute on function public.plataforma_salvar_plano(text, text, numeric, integer, integer, integer, boolean) to authenticated;

-- 8) Cadastro pelo site (só a função de servidor, com a chave de serviço) -------------------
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
  v_emp := public.criar_empresa_inicial(v_conta, p_empresa, p_cnpj);
  v_admin := public.preparar_admin_empresa(v_emp, p_nome, p_email);
  update public.cadastros_site set conta_id = v_conta
   where id = (select max(id) from public.cadastros_site where ip_hash = p_ip_hash);
  return jsonb_build_object('conta_id', v_conta, 'empresa_id', v_emp, 'colaborador_id', v_admin);
end;
$$;
revoke execute on function public.cadastrar_conta_site(text, text, text, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.cadastrar_conta_site(text, text, text, text, text, text, text, integer) to service_role;

-- Falha ao criar o login depois do cadastro: a conta fica cancelada (nada é apagado)
create or replace function public.cancelar_cadastro_site(p_conta text, p_motivo text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.contas set situacao = 'cancelada', motivo = left(coalesce(p_motivo, 'Falha ao criar o login'), 300), situacao_em = now()
   where id = p_conta and origem = 'site'
$$;
revoke execute on function public.cancelar_cadastro_site(text, text) from public, anon, authenticated;
grant execute on function public.cancelar_cadastro_site(text, text) to service_role;
