-- =============================================================================
-- Fechamento de Custos da T.I. (A3-01 / A3-02): complemento do recorrente_resumo
-- (o que Compras lê), com o que a tela precisa para contar cada cobrança uma vez:
--   anual           cobrança anual (entra no mês dela, pelo valor cheio)
--   mes_cobranca    mês da renovação (licença) ou do aniversário (contrato)
--   inicio_cobranca 1ª cobrança própria da licença comprada por pedido (o 1º
--                   período foi pago no pedido; mesma regra de
--                   gerar_faturas_previstas_empresa, 20270139)
-- Função à parte: mudar o retorno de recorrente_resumo impediria reexecutar as
-- migrations antigas. Só leitura, sem valores nem dados de pagamento; mesma
-- checagem de papel e empresa. Reexecutável.
-- =============================================================================

create or replace function public.recorrente_cobranca()
 returns table(origem text, id text, anual boolean, mes_cobranca integer, inicio_cobranca date)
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
           null::date
      from public.contratos c where c.empresa_id = (select public.empresa_atual())
    union all
    select 'licenca'::text, l.id,
           coalesce(l.tipo_cobranca::text = 'anual', false),
           (case when l.tipo_cobranca::text = 'anual' then extract(month from l.data_renovacao)::integer end),
           (select date_trunc('month', p.vencimento
                     + case when l.tipo_cobranca::text = 'anual' then interval '1 year' else interval '1 month' end)::date
              from public.pedidos_compra p
             where p.id = l.pedido_id and p.empresa_id = l.empresa_id)
      from public.licencas_software l where l.empresa_id = (select public.empresa_atual());
end;
$function$;
revoke all on function public.recorrente_cobranca() from public, anon;
grant execute on function public.recorrente_cobranca() to authenticated;
