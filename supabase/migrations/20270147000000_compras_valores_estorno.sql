-- =============================================================================
-- Revisão área 3 · valores da compra e estorno (A3-03/04/06/08/10/R1).
--  1) pedido_itens.valor_total_pago: total do item quando o unitário arredondado
--     não fecha (100 ÷ 3); gravado só pelas funções do pedido.
--  2) registrar_compra_pedido (base: 20270139) aceita e confere esse total.
--  3) estornar_compra_pedido: desfaz uma compra ainda sem recebimento.
-- Reexecutável e sem DROP de dados.
-- =============================================================================

-- 1) Total fechado do item -----------------------------------------------------
alter table public.pedido_itens
  add column if not exists valor_total_pago numeric check (valor_total_pago is null or valor_total_pago > 0);

create or replace function public.proteger_total_pago_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.operacao_pedido', true), '') <> 'sim' then
    if tg_op = 'UPDATE' then
      new.valor_total_pago := old.valor_total_pago;
    else
      new.valor_total_pago := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_total_pago_item() from public, anon, authenticated;
create or replace trigger trg_pedido_itens_total_pago
  before insert or update on public.pedido_itens
  for each row execute function public.proteger_total_pago_item();

-- 2) Registro da compra --------------------------------------------------------
-- Base: 20270139000000_compra_licenca.sql (cópia fiel, mudando só o total do item).
create or replace function public.registrar_compra_pedido(p_pedido text, p_dados jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p          public.pedidos_compra%rowtype;
  v_item       jsonb;
  v_subtotal   numeric;
  v_total      numeric;
  v_frete      numeric := 0;
  v_desconto   numeric := 0;
  v_parcelas   integer := 1;
  v_base       numeric;
  v_valor      numeric;
  v_venc_i     date;
  v_i          integer;
  v_data       date := nullif(p_dados ->> 'data_compra', '')::date;
  v_venc       date := nullif(p_dados ->> 'vencimento', '')::date;
  v_fornecedor text;
  v_loja       text := nullif(btrim(coalesce(p_dados ->> 'loja', '')), '');
  v_link       text := nullif(btrim(coalesce(p_dados ->> 'link', '')), '');
  v_motivo     text := nullif(btrim(coalesce(p_dados ->> 'motivo_troca', '')), '');
  v_chave      text := nullif(regexp_replace(coalesce(p_dados ->> 'nf_chave', ''), '\D', '', 'g'), '');
  v_arquivo    text := nullif(p_dados ->> 'nf_arquivo', '');
  v_fatura     text;
  v_fatura_i   text;
  v_trocou     boolean;
  v_it         public.pedido_itens%rowtype;
  v_fator      numeric;
  v_total_item numeric;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'compras') then
    raise exception 'Só Compras (ou o administrador da T.I.) registra a compra' using errcode = '42501';
  end if;
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  if v_p.status <> 'aprovado' then
    raise exception 'Só um pedido aprovado pode ser registrado como comprado' using errcode = '23514';
  end if;
  if v_data is null or v_venc is null then
    raise exception 'Informe a data da compra e o vencimento' using errcode = '23514';
  end if;
  if v_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data da compra não pode ser futura' using errcode = '23514';
  end if;
  if v_venc < v_data then
    raise exception 'O vencimento não pode ser antes da data da compra' using errcode = '23514';
  end if;
  v_fornecedor := coalesce(nullif(p_dados ->> 'fornecedor_id', ''), case when v_loja is null then v_p.fornecedor_id end);
  if v_fornecedor is null and v_loja is null then
    raise exception 'Informe o fornecedor ou a loja da compra' using errcode = '23514';
  end if;
  if v_link is not null and v_link !~* '^https?://' then
    raise exception 'O link da compra precisa começar com https://' using errcode = '23514';
  end if;
  v_trocou := exists (select 1 from public.pedido_cotacoes where pedido_id = p_pedido and vencedora and fornecedor_id is not null)
              and not exists (select 1 from public.pedido_cotacoes where pedido_id = p_pedido and vencedora and fornecedor_id = v_fornecedor);
  if v_trocou and coalesce(length(v_motivo), 0) < 5 then
    raise exception 'Explique por que a compra foi feita em outro fornecedor' using errcode = '23514';
  end if;
  if v_chave is not null and v_chave !~ '^[0-9]{44}$' then
    raise exception 'A chave da NF-e tem 44 dígitos' using errcode = '23514';
  end if;
  if v_arquivo is not null and not public.arquivo_do_pedido(v_arquivo, p_pedido) then
    raise exception 'Arquivo da NF inválido' using errcode = '23514';
  end if;
  -- Frete, desconto e parcelas (ausentes = 0, 0 e 1, como antes)
  begin
    v_frete := coalesce(nullif(btrim(coalesce(p_dados ->> 'frete', '')), '')::numeric, 0);
    v_desconto := coalesce(nullif(btrim(coalesce(p_dados ->> 'desconto', '')), '')::numeric, 0);
  exception when others then
    raise exception 'Frete ou desconto inválido' using errcode = '23514';
  end;
  if v_frete < 0 or v_desconto < 0 then
    raise exception 'Frete e desconto não podem ser negativos' using errcode = '23514';
  end if;
  if nullif(btrim(coalesce(p_dados ->> 'parcelas', '')), '') is not null then
    if btrim(p_dados ->> 'parcelas') !~ '^[0-9]+$' then
      raise exception 'Informe o número de parcelas (de 1 a 60)' using errcode = '23514';
    end if;
    v_parcelas := btrim(p_dados ->> 'parcelas')::integer;
  end if;
  if v_parcelas < 1 or v_parcelas > 60 then
    raise exception 'Informe o número de parcelas (de 1 a 60)' using errcode = '23514';
  end if;

  perform set_config('app.operacao_pedido', 'sim', true);
  -- A3-08: o total fechado de um item só vale se vier neste registro
  update public.pedido_itens set valor_total_pago = null where pedido_id = p_pedido and valor_total_pago is not null;
  for v_item in select value from jsonb_array_elements(coalesce(p_dados -> 'itens', '[]'::jsonb)) loop
    if coalesce(v_item ->> 'licenca_cobranca', '') <> '' and v_item ->> 'licenca_cobranca' not in ('mensal', 'anual', 'unico') then
      raise exception 'Cobrança da licença inválida' using errcode = '23514';
    end if;
    update public.pedido_itens
       set valor_unitario = nullif(v_item ->> 'valor_unitario', '')::numeric,
           -- Pedido antigo: a cobrança da licença é informada no registro da compra
           licenca_cobranca = case when tipo = 'licenca' then coalesce(nullif(v_item ->> 'licenca_cobranca', ''), licenca_cobranca) else licenca_cobranca end,
           licenca_preco_assento = case when tipo = 'licenca' and nullif(v_item ->> 'licenca_preco_assento', '') is not null
                                        then (v_item ->> 'licenca_preco_assento')::boolean else licenca_preco_assento end
     where id = v_item ->> 'id' and pedido_id = p_pedido;
  end loop;
  if exists (select 1 from public.pedido_itens where pedido_id = p_pedido and coalesce(valor_unitario, 0) <= 0) then
    raise exception 'Informe o valor pago de cada item (maior que zero)' using errcode = '23514';
  end if;
  if exists (select 1 from public.pedido_itens where pedido_id = p_pedido and tipo = 'licenca' and licenca_id is null and licenca_cobranca is null) then
    raise exception 'Informe como a licença nova é cobrada (mensal, anual ou pagamento único)' using errcode = '23514';
  end if;
  -- A3-08: total do item digitado (ex.: 100 em 3 unidades = 33,33 cada). Só a sobra do
  -- arredondamento do unitário é aceita; o resto é recusado.
  for v_item in select value from jsonb_array_elements(coalesce(p_dados -> 'itens', '[]'::jsonb)) loop
    continue when nullif(btrim(coalesce(v_item ->> 'valor_total', '')), '') is null;
    select * into v_it from public.pedido_itens where id = v_item ->> 'id' and pedido_id = p_pedido;
    continue when not found;
    begin
      v_total_item := (v_item ->> 'valor_total')::numeric;
    exception when others then
      raise exception 'Total do item inválido' using errcode = '23514';
    end;
    v_fator := public.fator_item_pedido(v_it.tipo, v_it.quantidade, v_it.licenca_preco_assento, v_it.licenca_cobranca);
    -- (escrito pela negativa: "NaN" também cai aqui)
    if not coalesce(v_total_item > 0 and v_total_item = round(v_total_item, 2)
                    and abs(v_total_item - v_fator * v_it.valor_unitario) <= v_fator * 0.005, false) then
      raise exception 'O total de "%" não confere com o valor unitário', v_it.descricao using errcode = '23514';
    end if;
    if v_total_item <> v_fator * v_it.valor_unitario then
      update public.pedido_itens set valor_total_pago = v_total_item where id = v_it.id;
    end if;
  end loop;
  select coalesce(sum(coalesce(valor_total_pago, public.fator_item_pedido(tipo, quantidade, licenca_preco_assento, licenca_cobranca) * valor_unitario)), 0)
    into v_subtotal from public.pedido_itens where pedido_id = p_pedido;
  if v_subtotal <= 0 then
    raise exception 'Informe o valor pago de cada item' using errcode = '23514';
  end if;
  if v_desconto > v_subtotal + v_frete then
    raise exception 'O desconto não pode ser maior que os itens mais o frete' using errcode = '23514';
  end if;
  v_total := round(v_subtotal + v_frete - v_desconto, 2);

  -- N faturas mensais a partir do vencimento informado; o resto dos centavos
  -- fica na última, para a soma fechar exatamente no total. Com parcelas, a
  -- competência de cada fatura é o mês do vencimento dela; à vista (1x),
  -- continua o mês da compra, como antes.
  v_base := trunc(v_total / v_parcelas, 2);
  for v_i in 1 .. v_parcelas loop
    v_fatura_i := gen_random_uuid()::text;
    if v_i = 1 then
      v_fatura := v_fatura_i;
    end if;
    v_valor := case when v_i < v_parcelas then v_base else v_total - v_base * (v_parcelas - 1) end;
    v_venc_i := (v_venc + make_interval(months => v_i - 1))::date;
    insert into public.faturas (id, pedido_id, competencia, valor, vencimento, status, numero_documento, forma_pagamento,
                                arquivo_caminho, observacoes)
    values (v_fatura_i, p_pedido,
            case when v_parcelas > 1 then date_trunc('month', v_venc_i)::date
                 else date_trunc('month', v_data)::date end,
            v_valor, v_venc_i, 'a_pagar',
            nullif(btrim(coalesce(p_dados ->> 'numero_nf', '')), ''), nullif(p_dados ->> 'forma_pagamento', ''),
            v_arquivo,
            'Pedido de compra ' || v_p.codigo
              || case when v_parcelas > 1 then ' · parcela ' || v_i || '/' || v_parcelas else '' end
              || coalesce(' · ' || v_loja, ''));
  end loop;

  update public.pedidos_compra
     set status = 'comprado', fornecedor_id = v_fornecedor, loja_compra = v_loja, link_compra = v_link,
         data_compra = v_data, vencimento = v_venc,
         numero_nf = nullif(btrim(coalesce(p_dados ->> 'numero_nf', '')), ''), nf_chave = v_chave, nf_arquivo = v_arquivo,
         fornecedor_troca_motivo = case when v_trocou then v_motivo end,
         forma_pagamento = nullif(p_dados ->> 'forma_pagamento', ''), valor_final = v_total, fatura_id = v_fatura,
         compra_frete = v_frete, compra_desconto = v_desconto, compra_parcelas = v_parcelas
   where id = p_pedido;
  perform set_config('app.operacao_pedido', '', true);
  return v_fatura;
end;
$$;
revoke all on function public.registrar_compra_pedido(text, jsonb) from public, anon;
grant execute on function public.registrar_compra_pedido(text, jsonb) to authenticated;

-- 3) Desfazer a compra (A3-06) -------------------------------------------------
-- Compras ou o admin da T.I., só sem nada recebido e sem parcela paga: os gastos
-- "a pagar" são cancelados (ficam no histórico), os dados da compra saem do pedido
-- e ele volta para Aprovado (comprar de novo) ou vira Cancelado.
create or replace function public.estornar_compra_pedido(p_pedido text, p_motivo text, p_destino text default 'aprovado')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p      public.pedidos_compra%rowtype;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_forn   text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'compras') then
    raise exception 'Só Compras (ou o administrador da T.I.) desfaz a compra' using errcode = '42501';
  end if;
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  if v_p.status <> 'comprado' then
    raise exception 'Só uma compra registrada e ainda não recebida pode ser desfeita' using errcode = '23514';
  end if;
  if exists (select 1 from public.pedido_itens where pedido_id = p_pedido and coalesce(quantidade_recebida, 0) > 0) then
    raise exception 'Já houve recebimento neste pedido: a compra não pode ser desfeita' using errcode = '23514';
  end if;
  if length(v_motivo) < 5 then
    raise exception 'Explique por que a compra está sendo desfeita' using errcode = '23514';
  end if;
  if coalesce(p_destino, '') not in ('aprovado', 'cancelado') then
    raise exception 'Escolha se o pedido volta para Aprovado ou é cancelado' using errcode = '23514';
  end if;
  perform 1 from public.faturas where pedido_id = p_pedido and empresa_id = v_p.empresa_id for update;
  if exists (select 1 from public.faturas where pedido_id = p_pedido and empresa_id = v_p.empresa_id and status = 'paga') then
    raise exception 'Há gasto deste pedido marcado como pago: a T.I. precisa reabrir o pagamento antes' using errcode = '23514';
  end if;

  update public.faturas
     set status = 'cancelada',
         observacoes = concat_ws(' · ', observacoes, 'Compra desfeita: ' || v_motivo)
   where pedido_id = p_pedido and empresa_id = v_p.empresa_id and status = 'a_pagar';

  -- Fornecedor e unitário voltam ao que foi aprovado (a opção escolhida ou a única)
  select c.fornecedor_id into v_forn from public.pedido_cotacoes c
   where c.pedido_id = p_pedido and c.vencedora and c.fornecedor_id is not null
   order by (c.item_id is null) desc, c.id
   limit 1;

  perform set_config('app.operacao_pedido', 'sim', true);
  perform set_config('app.motivo_pedido', 'Compra desfeita: ' || v_motivo, true);
  update public.pedido_itens i
     set valor_unitario = coalesce(
           (select c.valor from public.pedido_cotacoes c
             where c.pedido_id = p_pedido and c.item_id = i.id and c.vencedora and c.valor > 0 limit 1),
           (select min(c.valor) from public.pedido_cotacoes c
             where c.pedido_id = p_pedido and c.item_id = i.id having count(*) = 1 and min(c.valor) > 0),
           i.valor_unitario),
         valor_total_pago = null,
         divergencia = null
   where i.pedido_id = p_pedido;
  update public.pedidos_compra
     set status = p_destino,
         motivo = case when p_destino = 'cancelado' then v_motivo end,
         fornecedor_id = v_forn, loja_compra = null, link_compra = null,
         data_compra = null, vencimento = null, numero_nf = null, nf_chave = null, nf_arquivo = null,
         fornecedor_troca_motivo = null, forma_pagamento = null, valor_final = null, fatura_id = null,
         compra_frete = null, compra_desconto = null, compra_parcelas = null,
         recebimento_obs = null, recebimento_anexo = null
   where id = p_pedido;
  perform set_config('app.operacao_pedido', '', true);
  perform set_config('app.motivo_pedido', '', true);
end;
$$;
revoke all on function public.estornar_compra_pedido(text, text, text) from public, anon;
grant execute on function public.estornar_compra_pedido(text, text, text) to authenticated;
