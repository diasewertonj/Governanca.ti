-- =============================================================================
-- 18/12 · Revisão do repasse do Lote 1 — recorrente de Compras sem dupla contagem
-- -----------------------------------------------------------------------------
-- Licença "cobrança própria" com item ligado em contrato vigente (qualquer tipo)
-- é faturada no contrato: no front (despesasRecorrentes) ela conta uma vez só,
-- em contratos. A RPC recorrente_resumo marcava a licença como recorrente sem
-- excluir a coberta, então para Compras o mesmo valor entrava duas vezes
-- (licença + contrato). Agora a RPC usa o mesmo critério do front e do livro.
-- Reexecutável; sem DROP de dados.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.recorrente_resumo()
 RETURNS TABLE(origem text, id text, nome text, fornecedor_id text, tipo text, categoria_despesa text, centro_custo text, departamento_id text, mensal numeric, fim date, renova boolean, reajuste_mes integer, recorrente boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
    raise exception 'Sem acesso' using errcode = '42501';
  end if;
  return query
    select 'contrato'::text, c.id, coalesce(nullif(btrim(c.numero), ''), c.descricao)::text, c.fornecedor_id, c.tipo::text,
           c.categoria_despesa::text, c.centro_custo::text, c.departamento_id,
           (case c.periodicidade::text when 'anual' then c.valor::numeric / 12 when 'unico' then 0::numeric else c.valor::numeric end),
           c.fim::date, (c.fim is null or coalesce(c.renovacao_automatica, false)), c.reajuste_mes::integer,
           (c.status::text <> 'encerrado' and c.inicio <= current_date and (c.fim is null or c.fim >= current_date))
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
            ))
      from public.licencas_software l where l.empresa_id = (select public.empresa_atual())
    union all
    select 'linha'::text, ln.id, ln.numero::text, null::text, null::text,
           'telefonia'::text, ln.centro_custo::text, ln.departamento_id,
           ln.valor_mensal::numeric, null::date, true, null::integer, true
      from public.linhas_telefonicas ln
     where ln.empresa_id = (select public.empresa_atual()) and ln.status::text = 'ativa' and ln.contrato_id is null and coalesce(ln.valor_mensal, 0) > 0;
end;
$function$;
