-- =============================================================================
-- Fase 13.1 (a) — Fundação multiempresa: estrutura, funções centrais e preenchimento
-- -----------------------------------------------------------------------------
-- Modelo: plataforma (dono) → conta (assinante) → empresas atendidas.
-- Banco único: toda tabela de negócio ganha empresa_id (exceto contatos_site, que é
-- da plataforma). Os dados de hoje viram a empresa nº 1 (emp-0001) da conta nº 1.
--
-- 1. Tabelas novas: contas, empresas, vinculos, sessao_empresa, plataforma_admins, contadores
-- 2. empresa_atual(), meu_papel()/meu_colaborador_id() pelo vínculo, exigir_mesma_empresa()
-- 3. empresa_id not null default empresa_atual() + índice nas 44 tabelas
-- 4. Vínculos dos logins atuais (e sincronização automática a partir do cadastro)
--
-- Ordem: este arquivo, depois 20261217000100 (RLS) e 20261217000200 (funções).
-- Reexecutável; não apaga tabelas nem colunas.
-- =============================================================================

-- 1) Tabelas novas ------------------------------------------------------------
create table if not exists public.contas (
  id        text primary key,
  nome      text not null,
  plano     text not null default 'interno',
  situacao  text not null default 'ativa' check (situacao in ('ativa', 'suspensa', 'cancelada')),
  criada_em timestamptz not null default now()
);

create table if not exists public.empresas (
  id        text primary key,
  conta_id  text not null references public.contas(id),
  nome      text not null,
  situacao  text not null default 'ativa' check (situacao in ('ativa', 'suspensa', 'cancelada')),
  criada_em timestamptz not null default now()
);
create index if not exists idx_empresas_conta on public.empresas (conta_id);

-- Quem acessa qual empresa e com que papel. Com colaborador, o papel vale o do cadastro
-- (colaboradores.role, como hoje); sem colaborador (técnico da prestadora, 13.2), vale "papel".
create table if not exists public.vinculos (
  auth_user_id   uuid not null references auth.users(id) on delete cascade,
  empresa_id     text not null references public.empresas(id),
  papel          text not null,
  colaborador_id text references public.colaboradores(id) on delete cascade,
  criado_em      timestamptz not null default now(),
  primary key (auth_user_id, empresa_id)
);
create index if not exists idx_vinculos_empresa on public.vinculos (empresa_id);
create index if not exists idx_vinculos_colaborador on public.vinculos (colaborador_id);

-- Empresa ativa de cada login (o seletor da 13.2 grava aqui)
create table if not exists public.sessao_empresa (
  auth_user_id  uuid primary key references auth.users(id) on delete cascade,
  empresa_id    text not null references public.empresas(id),
  atualizada_em timestamptz not null default now()
);

-- Administradores da plataforma (o dono): painel da 13.3 e contatos do site
create table if not exists public.plataforma_admins (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  criado_em    timestamptz not null default now()
);

-- Numeração por empresa (chamado, termo, pedido)
create table if not exists public.contadores (
  empresa_id text not null references public.empresas(id),
  tipo       text not null,
  valor      bigint not null default 0,
  primary key (empresa_id, tipo)
);

alter table public.contas            enable row level security;
alter table public.empresas          enable row level security;
alter table public.vinculos          enable row level security;
alter table public.sessao_empresa    enable row level security;
alter table public.plataforma_admins enable row level security;
alter table public.contadores        enable row level security;

-- O Supabase concede tudo a anon/authenticated em tabela nova: aqui só o necessário
revoke all on public.contas, public.empresas, public.vinculos, public.sessao_empresa,
              public.plataforma_admins, public.contadores from anon, authenticated;
grant select on public.contas, public.empresas, public.vinculos, public.plataforma_admins to authenticated;
grant select, insert, update on public.sessao_empresa to authenticated;

-- Conta nº 1 e empresa nº 1 (o nome vem das Configurações)
insert into public.contas (id, nome) values ('conta-0001', 'Conta principal') on conflict (id) do nothing;
insert into public.empresas (id, conta_id, nome)
values ('emp-0001', 'conta-0001',
        coalesce((select nullif(btrim(coalesce(nullif(btrim(c.nome_fantasia), ''), c.razao_social)), '')
                    from public.configuracoes_empresa c order by c.id limit 1), 'Empresa principal'))
on conflict (id) do nothing;

-- 2) Funções centrais ---------------------------------------------------------
-- Empresa em que a requisição está:
--   1º app.empresa (rotinas do sistema; para um login, só se ele tiver vínculo com ela);
--   2º a empresa ativa do login (sessao_empresa, se ainda houver vínculo);
--   3º a única empresa do login;
--   sem login: a única empresa do banco (deixa de valer quando houver duas).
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
    if v_uid is null or exists (select 1 from public.vinculos x where x.auth_user_id = v_uid and x.empresa_id = v) then
      return v;
    end if;
  end if;
  if v_uid is not null then
    select s.empresa_id into v
      from public.sessao_empresa s
      join public.vinculos x on x.auth_user_id = s.auth_user_id and x.empresa_id = s.empresa_id
     where s.auth_user_id = v_uid;
    if v is null then
      select min(x.empresa_id) into v from public.vinculos x where x.auth_user_id = v_uid having count(*) = 1;
    end if;
    return v;
  end if;
  select min(e.id) into v from public.empresas e having count(*) = 1;
  return v;
end;
$$;

-- Papel e colaborador do login NA EMPRESA ATUAL (mesmo resultado de hoje com uma empresa)
create or replace function public.meu_papel()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when v.colaborador_id is null then v.papel else c.role end
    from public.vinculos v
    left join public.colaboradores c on c.id = v.colaborador_id
   where v.auth_user_id = auth.uid()
     and v.empresa_id = public.empresa_atual()
     and (v.colaborador_id is null or c.status <> 'desligado')
$$;

create or replace function public.meu_colaborador_id()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
    from public.vinculos v
    join public.colaboradores c on c.id = v.colaborador_id
   where v.auth_user_id = auth.uid()
     and v.empresa_id = public.empresa_atual()
     and c.status <> 'desligado'
$$;

-- Dono da plataforma
create or replace function public.sou_plataforma()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (select 1 from public.plataforma_admins p where p.auth_user_id = auth.uid())
$$;

-- Guarda das funções do servidor: recusa um registro que existe em OUTRA empresa.
-- Registro inexistente segue (a função dá o próprio "não encontrado"). Sem empresa atual
-- (login sem vínculo), segue: meu_papel() é nulo e a função recusa pelo papel.
create or replace function public.exigir_mesma_empresa(p_tabela regclass, p_id text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_atual text := public.empresa_atual();
  v_dono  text;
begin
  if p_tabela is null or p_id is null or v_atual is null then
    return;
  end if;
  execute format('select empresa_id from %s where id::text = $1', p_tabela) into v_dono using p_id;
  if v_dono is not null and v_dono <> v_atual then
    raise exception 'Registro de outra empresa.' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.exigir_mesma_empresa(regclass, text) from public, anon, authenticated;
-- empresa_atual() também para anon: a regra de empresa vale na tela de login (configurações)
grant execute on function public.empresa_atual() to anon, authenticated, service_role;
revoke execute on function public.meu_papel() from public, anon;
revoke execute on function public.meu_colaborador_id() from public, anon;
revoke execute on function public.sou_plataforma() from public, anon;
grant execute on function public.meu_papel() to authenticated, service_role;
grant execute on function public.meu_colaborador_id() to authenticated, service_role;
grant execute on function public.sou_plataforma() to authenticated, service_role;

-- 3) empresa_id em todas as tabelas de negócio --------------------------------
-- "add column ... default 'emp-0001'" preenche as linhas atuais sem disparar triggers;
-- depois o padrão vira empresa_atual(), então telas e funções que gravam não mudam.
do $$
declare t text;
begin
  foreach t in array array[
    'ativo_anexos','ativo_baixas','ativos','ativos_segredos','cadastro_eventos','catalogo_itens',
    'chamado_eventos','chamado_mensagens','chamados','colaborador_recursos','colaboradores',
    'configuracoes_empresa','contrato_anexos','contrato_itens','contratos','departamentos',
    'estoque_itens','estoque_movimentos','faturas','fornecedores','historico_custodia',
    'imobilizado_fechamentos','inventario_itens','inventarios_fisicos','lembretes',
    'licenca_atribuicoes','licenca_eventos','licencas_segredos','licencas_software',
    'linha_atribuicoes','linhas_telefonicas','manutencoes','orcamentos','pedido_cotacoes',
    'pedido_eventos','pedido_itens','pedido_mensagens','pedidos_compra','processo_eventos',
    'processo_itens','rateios','recebimentos','termos_responsabilidade','unidades'] loop
    execute format('alter table public.%I add column if not exists empresa_id text not null default %L references public.empresas(id)',
                   t, 'emp-0001');
    execute format('alter table public.%I alter column empresa_id set default public.empresa_atual()', t);
    execute format('create index if not exists %I on public.%I (empresa_id)', 'idx_' || t || '_empresa', t);
  end loop;
end $$;

-- Configurações: uma linha por empresa. A linha de hoje continua 'config_principal';
-- as novas ganham id próprio (o app grava por empresa_id, não mais pelo id fixo).
alter table public.configuracoes_empresa alter column id set default ('config_' || public.empresa_atual());

-- Tabelas com leitura por coluna (o app lê só as colunas liberadas)
grant select (empresa_id) on public.configuracoes_empresa to authenticated;
grant select (empresa_id) on public.contratos to authenticated;
grant select (empresa_id) on public.licencas_software to authenticated;
grant select (empresa_id) on public.ativos to authenticated;

-- 4) Vínculos ------------------------------------------------------------------
-- Mantém o vínculo igual ao cadastro: login ligado ao colaborador → vínculo na empresa dele.
create or replace function public.sincronizar_vinculo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.auth_user_id is not null
     and (new.auth_user_id is distinct from old.auth_user_id or new.empresa_id is distinct from old.empresa_id) then
    delete from public.vinculos
     where auth_user_id = old.auth_user_id and empresa_id = old.empresa_id and colaborador_id = old.id;
  end if;
  if new.auth_user_id is not null then
    insert into public.vinculos (auth_user_id, empresa_id, papel, colaborador_id)
    values (new.auth_user_id, new.empresa_id, new.role, new.id)
    on conflict (auth_user_id, empresa_id) do update
      set papel = excluded.papel, colaborador_id = excluded.colaborador_id;
  end if;
  return null;
end;
$$;
revoke execute on function public.sincronizar_vinculo() from public, anon, authenticated;

drop trigger if exists trg_sincronizar_vinculo on public.colaboradores;
create trigger trg_sincronizar_vinculo
  after insert or update of auth_user_id, role, empresa_id on public.colaboradores
  for each row execute function public.sincronizar_vinculo();

-- Logins atuais
insert into public.vinculos (auth_user_id, empresa_id, papel, colaborador_id)
select c.auth_user_id, c.empresa_id, c.role, c.id
  from public.colaboradores c
 where c.auth_user_id is not null
on conflict (auth_user_id, empresa_id) do update
  set papel = excluded.papel, colaborador_id = excluded.colaborador_id;

-- Plataforma: quem é administrador hoje continua vendo os contatos do site
insert into public.plataforma_admins (auth_user_id)
select c.auth_user_id
  from public.colaboradores c
 where c.auth_user_id is not null and c.role = 'ti_admin' and c.status <> 'desligado'
on conflict (auth_user_id) do nothing;
