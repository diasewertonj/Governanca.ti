-- ==============================================================================
-- EMPRESA PRINCIPAL + RELATÓRIO DE CHAMADOS (07/12)
--  1. empresas.principal: uma por conta (a que gerencia as outras). Nasce na mais antiga
--     de cada conta; empresa nova de uma conta sem principal vira a principal.
--  2. empresas_principais(): ids das principais das contas do login (o dono da plataforma
--     recebe todas) — o seletor, Administração › Empresas e o painel mostram a árvore.
--  3. plataforma_definir_principal(): o dono da plataforma troca a principal da conta.
--  4. relatorio_chamados(inicio, fim): chamados abertos no período em todas as empresas em
--     que o login é da T.I. (admin ou suporte), com o prazo (SLA) e os eventos de status de
--     cada um para o cálculo do "no prazo".
--  5. plataforma_criar_empresa: os responsáveis pela conta já entram como administradores da
--     T.I. da empresa nova (antes ela nascia "sem administrador" e pedia "Escolher quem assume").
-- Reexecutável; não apaga dados.
-- ==============================================================================

-- 1 -------------------------------------------------------------------------------------------
alter table public.empresas add column if not exists principal boolean not null default false;

update public.empresas e
   set principal = true
 where e.id = (select x.id from public.empresas x where x.conta_id = e.conta_id order by x.criada_em, x.id limit 1)
   and not exists (select 1 from public.empresas y where y.conta_id = e.conta_id and y.principal);

create unique index if not exists uq_empresas_principal on public.empresas (conta_id) where principal;

create or replace function public.empresa_principal_padrao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.empresas e where e.conta_id = new.conta_id and e.principal and e.id <> new.id) then
    new.principal := true;
  elsif tg_op = 'INSERT' then
    new.principal := false;
  end if;
  return new;
end;
$$;
revoke execute on function public.empresa_principal_padrao() from public, anon, authenticated;
drop trigger if exists trg_empresa_principal on public.empresas;
create trigger trg_empresa_principal
  before insert on public.empresas
  for each row execute function public.empresa_principal_padrao();

-- 2 -------------------------------------------------------------------------------------------
create or replace function public.empresas_principais()
returns table (empresa_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
    from public.empresas e
   where e.principal
     and (public.sou_plataforma()
          or e.conta_id in (select x.conta_id
                              from public.vinculos v
                              join public.empresas x on x.id = v.empresa_id
                             where v.auth_user_id = auth.uid()));
$$;
revoke all on function public.empresas_principais() from public, anon;
grant execute on function public.empresas_principais() to authenticated;

-- 3 -------------------------------------------------------------------------------------------
create or replace function public.plataforma_definir_principal(p_empresa text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
begin
  perform public.exigir_plataforma();
  select e.conta_id into v_conta from public.empresas e where e.id = p_empresa and e.situacao = 'ativa';
  if v_conta is null then
    raise exception 'Empresa não encontrada ou desativada.' using errcode = '22023';
  end if;
  update public.empresas set principal = false where conta_id = v_conta and principal and id <> p_empresa;
  update public.empresas set principal = true where id = p_empresa;
  perform public.registrar_evento_plataforma(v_conta, 'empresa_principal',
    jsonb_build_object('empresa', p_empresa, 'nome', (select e.nome from public.empresas e where e.id = p_empresa)));
end;
$$;
revoke all on function public.plataforma_definir_principal(text) from public, anon;
grant execute on function public.plataforma_definir_principal(text) to authenticated;

-- 4 -------------------------------------------------------------------------------------------
create or replace function public.relatorio_chamados(p_inicio date, p_fim date)
returns table (
  id text, codigo text, titulo text, empresa_id text, empresa_nome text, tipo text, categoria text,
  prioridade text, status text, data_criacao timestamptz, primeira_resposta_em timestamptz,
  resolvido_em timestamptz, tecnico_nome text, tecnico_email text, avaliacao smallint, reaberturas integer,
  sla jsonb, eventos jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with minhas as (
    select e.id, e.nome
      from public.vinculos x
      join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
      join public.contas ct on ct.id = e.conta_id and public.conta_tem_acesso(ct.situacao, ct.teste_ate, ct.pago_ate)
      left join public.colaboradores c on c.id = x.colaborador_id
     where x.auth_user_id = auth.uid()
       and (x.colaborador_id is null or c.status <> 'desligado')
       and (case when x.colaborador_id is null then x.papel else c.role end) in ('ti_admin', 'ti_suporte')
  )
  select h.id, h.codigo, h.titulo, m.id, m.nome, h.tipo, h.categoria, h.prioridade, h.status, h.data_criacao,
         h.primeira_resposta_em, h.resolvido_em, h.tecnico_responsavel_nome, lower(t.email), h.avaliacao,
         coalesce(h.reaberturas, 0), cfg.sla,
         coalesce((select jsonb_agg(jsonb_build_object('tipo', v.tipo, 'de', v.de, 'para', v.para, 'criadoEm', v.criado_em)
                                    order by v.criado_em)
                     from public.chamado_eventos v
                    where v.chamado_id = h.id and v.tipo in ('status', 'resolvido', 'reaberto', 'cancelado')), '[]'::jsonb)
    from minhas m
    join public.chamados h on h.empresa_id = m.id
    left join public.colaboradores t on t.id = h.tecnico_responsavel_id
    left join lateral (select g.sla from public.configuracoes_empresa g where g.empresa_id = m.id limit 1) cfg on true
   where h.data_criacao >= p_inicio
     and h.data_criacao < p_fim + 1
   order by h.data_criacao desc
   limit 5000;
$$;
revoke all on function public.relatorio_chamados(date, date) from public, anon;
grant execute on function public.relatorio_chamados(date, date) to authenticated;

-- 5 -------------------------------------------------------------------------------------------
create or replace function public.plataforma_criar_empresa(p_conta text, p_nome text, p_cnpj text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text;
  r    record;
begin
  perform public.exigir_plataforma();
  v_id := public.criar_empresa_inicial(p_conta, p_nome, p_cnpj);
  for r in
    select a.auth_user_id
      from public.conta_admins a
     where a.conta_id = p_conta
       and exists (select 1 from public.colaboradores c where c.auth_user_id = a.auth_user_id and c.status <> 'desligado')
  loop
    perform public.dar_acesso_empresa(r.auth_user_id, v_id, 'ti_admin');
  end loop;
  return v_id;
end;
$$;
revoke execute on function public.plataforma_criar_empresa(text, text, text) from public, anon;
grant execute on function public.plataforma_criar_empresa(text, text, text) to authenticated;