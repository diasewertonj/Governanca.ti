-- =============================================================================
-- Fechamento de Custos da T.I. (A3-01 / A3-02): o resumo que Compras lê passa a
-- dizer o que a tela precisa para contar cada cobrança uma vez só:
--   anual           cobrança anual (entra no mês dela, pelo valor cheio)
--   mes_cobranca    mês da renovação (licença) ou do aniversário (contrato)
--   inicio_cobranca 1ª cobrança própria da licença comprada por pedido (o 1º
--                   período foi pago no pedido; mesma regra de
--                   gerar_faturas_previstas_empresa, 20270139)
-- Base: 20270126000000_recorrente_licenca_coberta.sql. O retorno ganha colunas,
-- por isso a função é recriada. Reexecutável; sem DROP de dados.
-- =============================================================================

drop function if exists public.recorrente_resumo();

create function public.recorrente_resumo()
 returns table(origem text, id text, nome text, fornecedor_id text, tipo text, categoria_despesa text, centro_custo text, departamento_id text, mensal numeric, fim date, renova boolean, reajuste_mes integer, recorrente boolean, anual boolean, mes_cobranca integer, inicio_cobranca date)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
    raise exception 'Sem acesso' using errcode = '42501';
  end if;
  return query
    select 'contrato'::text, c.id, coalesce(nullif(btrim(c.numero), ''), c.descricao)::text, c.fornecedor_id, c.tipo::text,
           c.categoria_despesa::text, c.centro_custo::text, c.departamento_id,
           (case c.periodicidade::text when 'anual' then c.valor::numeric / 12 when 'unico' then 0::numeric else c.valor::numeric end),
           c.fim::date, (c.fim is null or coalesce(c.renovacao_automatica, false)), c.reajuste_mes::integer,
           (c.status::text <> 'encerrado' and c.inicio <= current_date and (c.fim is null or c.fim >= current_date)),
           coalesce(c.periodicidade::text = 'anual', false),
           (case when c.periodicidade::text = 'anual' then extract(month from c.inicio)::integer end),
           null::date
      from public.contratos c where c.empresa_id = (select public.empresa_atual())
    union all
    select 'licenca'::text, l.id, l.nome::text, l.fornecedor_id, null::text,
           l.categoria_despesa::text, l.centro_custo::text, l.departamento_id,
           (case when l.tipo_cobranca::text = 'anual' then l.valor_mensal::numeric / 12 else l.valor_mensal::numeric end),
           l.data_renovacao::date, coalesce(l.renovacao_automatica, true), null::integer,
           (l.status::text <> 'inativa' and l.forma_cobranca::text = 'propria'
            -- Coberta por contrato vigente: conta no contrato, não de novo na licença.
            and not exists (
              select 1
                from public.contrato_itens ci
                join public.contratos cc on cc.id = ci.contrato_id
               where ci.licenca_id = l.id
                 and cc.empresa_id = l.empresa_id
                 and cc.status::text <> 'encerrado'
                 and cc.inicio <= current_date
                 and (cc.fim is null or cc.fim >= current_date)
            )),
           coalesce(l.tipo_cobranca::text = 'anual', false),
           (case when l.tipo_cobranca::text = 'anual' then extract(month from l.data_renovacao)::integer end),
           (select date_trunc('month', p.vencimento
                     + case when l.tipo_cobranca::text = 'anual' then interval '1 year' else interval '1 month' end)::date
              from public.pedidos_compra p
             where p.id = l.pedido_id and p.empresa_id = l.empresa_id)
      from public.licencas_software l where l.empresa_id = (select public.empresa_atual())
    union all
    select 'linha'::text, ln.id, ln.numero::text, null::text, null::text,
           'telefonia'::text, ln.centro_custo::text, ln.departamento_id,
           ln.valor_mensal::numeric, null::date, true, null::integer, true,
           false, null::integer, null::date
      from public.linhas_telefonicas ln
     where ln.empresa_id = (select public.empresa_atual()) and ln.status::text = 'ativa' and ln.contrato_id is null and coalesce(ln.valor_mensal, 0) > 0;
end;
$function$;
revoke all on function public.recorrente_resumo() from public, anon;
grant execute on function public.recorrente_resumo() to authenticated;
