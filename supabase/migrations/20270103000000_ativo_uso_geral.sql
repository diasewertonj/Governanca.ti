-- =============================================================================
-- 07/12 · Equipamento de uso geral (infraestrutura e salas): fica num local, não com uma pessoa
-- -----------------------------------------------------------------------------
-- Exemplos: switch, roteador, impressora, projetor, TV e caixa de som da sala de reunião.
-- 1. ativos.uso_geral (padrão false = equipamento de pessoa, como hoje) e ativos.unidade_id
--    (unidade onde fica; o local continua em localizacao_fisica e o setor em setor_id).
-- 2. Equipamento de uso geral nunca tem custodiante (nenhum caminho entrega a uma pessoa) e
--    a unidade precisa ser da mesma empresa.
-- 3. encerrar_manutencao: o de uso geral volta para "em uso" (em operação), não para o estoque.
-- 4. ativos_visiveis: todos da empresa enxergam os de uso geral (sem valores, NF e fornecedor),
--    para abrir chamado do projetor ou da impressora.
-- Reexecutável; sem DROP.
-- =============================================================================

alter table public.ativos add column if not exists uso_geral boolean not null default false;
alter table public.ativos add column if not exists unidade_id text references public.unidades (id) on delete set null;
create index if not exists idx_ativos_uso_geral on public.ativos (empresa_id) where uso_geral;
create index if not exists idx_ativos_unidade on public.ativos (unidade_id) where unidade_id is not null;

-- 2) Regras do uso geral ---------------------------------------------------------------------
create or replace function public.proteger_ativo_uso_geral()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.uso_geral and new.custodiante_id is not null then
    raise exception 'O equipamento % é de uso geral e não fica com uma pessoa. Devolva ao estoque ou mude para "Uma pessoa" antes de entregar', new.tag
      using errcode = '23514';
  end if;
  if new.unidade_id is not null
     and (tg_op = 'INSERT' or new.unidade_id is distinct from old.unidade_id)
     and not exists (select 1 from public.unidades u where u.id = new.unidade_id and u.empresa_id = new.empresa_id) then
    raise exception 'Unidade não encontrada nesta empresa' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_ativo_uso_geral() from public, anon, authenticated;

drop trigger if exists trg_ativo_uso_geral on public.ativos;
create trigger trg_ativo_uso_geral
  before insert or update of uso_geral, custodiante_id, unidade_id on public.ativos
  for each row execute function public.proteger_ativo_uso_geral();

-- 3) Fim da manutenção: o de uso geral volta a operar ---------------------------------------
create or replace function public.encerrar_manutencao(p_manutencao text, p_status text, p_dados jsonb default '{}'::jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_m public.manutencoes%rowtype;
begin
  if auth.uid() is not null and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. registra manutenções' using errcode = '42501';
  end if;
  if p_status not in ('concluida', 'cancelada') then
    raise exception 'Situação inválida: %', p_status using errcode = '23514';
  end if;

  select * into v_m from public.manutencoes where id = p_manutencao for update;
  if not found then
    raise exception 'Manutenção não encontrada' using errcode = '23514';
  end if;
  if v_m.status <> 'em_andamento' then
    raise exception 'Esta manutenção já foi encerrada' using errcode = '23514';
  end if;

  update public.manutencoes
  set status        = p_status,
      concluida_em  = case when p_status = 'concluida'
                           then coalesce(nullif(p_dados ->> 'concluida_em', '')::date, current_date) end,
      custo         = coalesce(nullif(p_dados ->> 'custo', '')::numeric, custo),
      observacoes   = coalesce(nullif(btrim(coalesce(p_dados ->> 'observacoes', '')), ''), observacoes),
      encerrado_por = public.meu_colaborador_id(),
      encerrado_em  = now()
  where id = p_manutencao;

  -- Única saída de "em manutenção" quando há manutenção aberta (ver manter_status_manutencao)
  perform set_config('app.operacao_manutencao', 'sim', true);
  update public.ativos
  set status = case when custodiante_id is not null or uso_geral then 'em_uso' else 'disponivel' end
  where id = v_m.ativo_id and status = 'manutencao';
  perform set_config('app.operacao_manutencao', '', true);
end;
$$;
revoke all on function public.encerrar_manutencao(text, text, jsonb) from public, anon;
grant execute on function public.encerrar_manutencao(text, text, jsonb) to authenticated;

-- 4) Quem vê o quê: uso geral é da empresa toda (sem valores) -------------------------------
create or replace function public.ativos_visiveis()
returns setof public.ativos
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_papel text := public.meu_papel();
  v_eu    text := public.meu_colaborador_id();
  r       public.ativos;
begin
  if v_papel in ('ti_admin', 'ti_suporte') then
    return query select * from public.ativos where empresa_id = (select public.empresa_atual()) order by tag;
    return;
  end if;
  if v_papel is null or v_papel not in ('rh', 'colaborador', 'compras') then
    return;
  end if;
  for r in
    select * from public.ativos a
     where a.empresa_id = (select public.empresa_atual())
       and (v_papel = 'rh' or a.custodiante_id = v_eu or (a.uso_geral and a.status <> 'descartado'))
     order by a.tag
  loop
    r.fiscal := '{}'::jsonb;
    r.fornecedor_id := null;
    r.observacoes := null;
    return next r;
  end loop;
end;
$$;
revoke all on function public.ativos_visiveis() from public, anon;
grant execute on function public.ativos_visiveis() to authenticated;
