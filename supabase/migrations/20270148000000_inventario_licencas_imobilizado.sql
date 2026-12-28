-- Revisão área 2 · A2-03: no preço por assento, o valor do assento acompanha o total.
-- Sem isso, mudar o total (renovação, importação, ajuste com valor próprio) deixava o preço velho,
-- e o recebimento de compra (valor_assento x assentos) derrubava o total de volta.
-- Só age quando o total mudou e quem gravou não informou um novo valor do assento.
-- Em outra moeda, o valor na moeda acompanha os assentos (inclusive nas faturas previstas).
-- Não altera dados existentes; reexecutável.

create or replace function public.acertar_valor_assento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.preco_por_assento
     and coalesce(new.forma_cobranca, 'propria') = 'propria'
     and coalesce(new.assentos_totais, 0) > 0
     and coalesce(new.valor_mensal, 0) > 0
     and new.valor_mensal is distinct from old.valor_mensal
     and new.valor_assento is not distinct from old.valor_assento then
    new.valor_assento := round(new.valor_mensal / new.assentos_totais, 2);
  end if;
  -- Outra moeda, por assento: o ajuste de assentos e o recebimento de compra mudam o total em reais;
  -- o valor na moeda (que gera as faturas) acompanha na mesma proporção, se não vier junto.
  -- No valor fechado ele não muda sozinho.
  if new.preco_por_assento
     and coalesce(new.forma_cobranca, 'propria') = 'propria'
     and coalesce(new.moeda, 'BRL') <> 'BRL'
     and new.moeda is not distinct from old.moeda
     and new.assentos_totais is distinct from old.assentos_totais
     and coalesce(old.assentos_totais, 0) > 0
     and coalesce(new.assentos_totais, 0) > 0
     and old.valor_moeda is not null
     and new.valor_moeda is not distinct from old.valor_moeda then
    new.valor_moeda := round(old.valor_moeda / old.assentos_totais * new.assentos_totais, 2);
  end if;
  -- Valor mudado fora do recebimento (renovação, edição, ajuste): o "valor anterior" da última compra
  -- deixa de valer quando os meses cobertos já passaram, quando o total novo não é maior que ele
  -- (cobraria mais que o preço atual) ou na renovação de licença anual (período novo). Fora disso ele
  -- fica, para os meses já pagos pela compra não serem cobrados de novo.
  if old.valor_novo_desde is not null
     and new.valor_mensal is distinct from old.valor_mensal
     and new.valor_anterior is not distinct from old.valor_anterior
     and new.valor_novo_desde is not distinct from old.valor_novo_desde
     and (old.valor_novo_desde <= date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date
          or new.valor_mensal <= old.valor_anterior
          or (new.tipo_cobranca::text = 'anual' and new.data_renovacao is distinct from old.data_renovacao)) then
    new.valor_anterior := null;
    new.valor_novo_desde := null;
  end if;
  return new;
end;
$$;
revoke all on function public.acertar_valor_assento() from public, anon, authenticated;

create or replace trigger trg_licenca_valor_assento
  before update on public.licencas_software
  for each row execute function public.acertar_valor_assento();

-- Faturas previstas acompanham o valor (definição de 20270133, com a exceção acima)
create or replace function public.atualizar_faturas_previstas_valor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cambio jsonb;
  v_valor  numeric;
  v_base   numeric;
  v_corte  date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
begin
  select e.premissas_financeiras -> 'cambio' into v_cambio
    from public.configuracoes_empresa e where e.empresa_id = new.empresa_id limit 1;

  if tg_table_name = 'licencas_software' then
    if new.valor_mensal is not distinct from old.valor_mensal and new.valor_moeda is not distinct from old.valor_moeda then
      return null;
    end if;
    v_base := new.valor_mensal;
  else
    if new.valor is not distinct from old.valor and new.valor_moeda is not distinct from old.valor_moeda then
      return null;
    end if;
    v_base := new.valor;
  end if;

  v_valor := case when coalesce(new.moeda, 'BRL') <> 'BRL' and new.valor_moeda is not null and (v_cambio ->> new.moeda) is not null
                  then round(new.valor_moeda * (v_cambio ->> new.moeda)::numeric, 2) else v_base end;
  if v_valor is null or v_valor <= 0 then
    return null;
  end if;

  update public.faturas f
     set valor = v_valor,
         valor_moeda = case when coalesce(new.moeda, 'BRL') <> 'BRL' then new.valor_moeda else f.valor_moeda end
   where f.empresa_id = new.empresa_id
     and f.origem_geracao = 'automatica'
     and f.status = 'a_pagar'
     and f.competencia > v_corte
     -- Outra moeda: os meses cobertos por uma compra de assentos (antes de valor_novo_desde) ficam como
     -- estavam quando o recebimento muda o valor (em reais o próprio recebimento os repõe)
     and not (tg_table_name = 'licencas_software'
              and coalesce(to_jsonb(new) ->> 'moeda', 'BRL') <> 'BRL'
              and (to_jsonb(new) ->> 'valor_novo_desde') is not null
              and ((to_jsonb(new) ->> 'valor_novo_desde') is distinct from (to_jsonb(old) ->> 'valor_novo_desde')
                   or (to_jsonb(new) ->> 'valor_anterior') is distinct from (to_jsonb(old) ->> 'valor_anterior'))
              and f.competencia < (to_jsonb(new) ->> 'valor_novo_desde')::date)
     and f.valor is distinct from v_valor
     and ((tg_table_name = 'licencas_software' and f.licenca_id = new.id)
          or (tg_table_name = 'contratos' and f.contrato_id = new.id));
  return null;
end;
$$;
revoke all on function public.atualizar_faturas_previstas_valor() from public, anon, authenticated;

-- Outra moeda, por assento: mês coberto pela compra (antes de valor_novo_desde) que ainda não tinha
-- fatura nasce com o valor anterior, na mesma proporção dos reais (a geração só faz isso em reais)
create or replace function public.fatura_coberta_outra_moeda()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_fator numeric;
begin
  if new.origem_geracao = 'automatica' and new.licenca_id is not null and coalesce(new.moeda, 'BRL') <> 'BRL' then
    select l.valor_anterior / l.valor_mensal into v_fator
      from public.licencas_software l
     where l.id = new.licenca_id and l.preco_por_assento and coalesce(l.valor_mensal, 0) > 0
       and l.valor_anterior is not null and l.valor_novo_desde is not null and new.competencia < l.valor_novo_desde;
    if v_fator is not null then
      new.valor := round(new.valor * v_fator, 2);
      new.valor_moeda := round(new.valor_moeda * v_fator, 2);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.fatura_coberta_outra_moeda() from public, anon, authenticated;

create or replace trigger trg_fatura_coberta_outra_moeda
  before insert on public.faturas
  for each row execute function public.fatura_coberta_outra_moeda();

-- Custos da T.I. conta os meses cobertos como as faturas: outra moeda por assento também
-- (definição de 20270144, mesma assinatura)
create or replace function public.recorrente_cobranca()
 returns table(origem text, id text, anual boolean, mes_cobranca integer, inicio_cobranca date, valor_anterior numeric, valor_novo_desde date)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
    raise exception 'Sem acesso' using errcode = '42501';
  end if;
  return query
    select 'contrato'::text, c.id,
           coalesce(c.periodicidade::text = 'anual', false),
           (case when c.periodicidade::text = 'anual' then extract(month from c.inicio)::integer end),
           null::date, null::numeric, null::date
      from public.contratos c where c.empresa_id = (select public.empresa_atual())
    union all
    select 'licenca'::text, l.id,
           coalesce(l.tipo_cobranca::text = 'anual', false),
           (case when l.tipo_cobranca::text = 'anual' then extract(month from l.data_renovacao)::integer end),
           (select date_trunc('month', p.vencimento
                     + case when l.tipo_cobranca::text = 'anual' then interval '1 year' else interval '1 month' end)::date
              from public.pedidos_compra p
             where p.id = l.pedido_id and p.empresa_id = l.empresa_id),
           (case when coalesce(l.moeda, 'BRL') = 'BRL' or (l.preco_por_assento and coalesce(l.valor_mensal, 0) > 0)
                 then l.valor_anterior::numeric end),
           (case when coalesce(l.moeda, 'BRL') = 'BRL' or (l.preco_por_assento and coalesce(l.valor_mensal, 0) > 0)
                 then l.valor_novo_desde end)
      from public.licencas_software l where l.empresa_id = (select public.empresa_atual());
end;
$function$;
revoke all on function public.recorrente_cobranca() from public, anon;
grant execute on function public.recorrente_cobranca() to authenticated;
