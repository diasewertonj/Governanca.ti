-- =============================================================================
-- Revisão área 3 · valores da compra e estorno (A3-03/04/06/08/10/R1).
--  1) colunas novas: total fechado do item (100 ÷ 3) e o que valia antes da compra;
--     gravadas só pelas funções do pedido.
--  2) custo do item com frete e desconto rateados (mesma conta de custoCompra.ts).
--  3) pedidos_visiveis, registrar_compra_pedido e receber_pedido (base: 20270139).
--  4) estornar_compra_pedido: desfaz uma compra ainda sem recebimento.
-- Reexecutável e sem DROP de dados.
-- =============================================================================

-- 1) Colunas --------------------------------------------------------------------
alter table public.pedido_itens
  add column if not exists valor_total_pago numeric check (valor_total_pago is null or valor_total_pago > 0),
  add column if not exists valor_unitario_antes_compra numeric;
alter table public.pedidos_compra
  add column if not exists fornecedor_antes_compra text;
-- Custo unitário desta compra no estoque, sem arredondar (ex.: 101,12 ÷ 5 = 20,224); só alarga o tipo
alter table public.estoque_itens alter column valor_unitario type numeric;

create or replace function public.proteger_total_pago_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.operacao_pedido', true), '') <> 'sim' then
    if tg_op = 'UPDATE' then
      new.valor_total_pago := old.valor_total_pago;
      new.valor_unitario_antes_compra := old.valor_unitario_antes_compra;
    else
      new.valor_total_pago := null;
      new.valor_unitario_antes_compra := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_total_pago_item() from public, anon, authenticated;
create or replace trigger trg_pedido_itens_total_pago
  before insert or update on public.pedido_itens
  for each row execute function public.proteger_total_pago_item();

create or replace function public.proteger_fornecedor_antes_compra()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.operacao_pedido', true), '') <> 'sim' then
    if tg_op = 'UPDATE' then
      new.fornecedor_antes_compra := old.fornecedor_antes_compra;
    else
      new.fornecedor_antes_compra := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_fornecedor_antes_compra() from public, anon, authenticated;
create or replace trigger trg_pedidos_fornecedor_antes
  before insert or update on public.pedidos_compra
  for each row execute function public.proteger_fornecedor_antes_compra();

-- 2) Custo do item ---------------------------------------------------------------
-- Divide p_total (centavos) na proporção dos pesos; as sobras vão para os maiores restos.
create or replace function public.ratear_centavos(p_total numeric, p_pesos numeric[])
returns numeric[]
language sql
immutable
set search_path = ''
as $$
  with t as (select u.n, u.w, sum(u.w) over () as s from unnest(p_pesos) with ordinality u(w, n)),
  x as (select n, s, case when s > 0 then div(p_total * w, s) else 0 end as parte,
               case when s > 0 then mod(p_total * w, s) else 0 end as resto from t),
  o as (select n, s, parte, row_number() over (order by resto desc, n) as ord, p_total - sum(parte) over () as sobra from x)
  select coalesce(array_agg(parte + case when s > 0 and ord <= sobra then 1 else 0 end order by n), '{}') from o
$$;
revoke all on function public.ratear_centavos(numeric, numeric[]) from public, anon, authenticated;

-- Custo de cada item em centavos: total pago + frete (só no que é físico) - desconto.
-- Só as funções do pedido chamam (sem grant para authenticated).
create or replace function public.custo_itens_pedido(p_pedido text)
returns table (item_id text, centavos numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids    text[];
  v_base   numeric[];
  v_fisico numeric[];
  v_frete  numeric[];
  v_desc   numeric[];
  v_f      numeric;
  v_d      numeric;
begin
  select round(coalesce(p.compra_frete, 0) * 100), round(coalesce(p.compra_desconto, 0) * 100)
    into v_f, v_d from public.pedidos_compra p where p.id = p_pedido;
  select array_agg(i.id order by i.ordem, i.id),
         array_agg(b.base order by i.ordem, i.id),
         array_agg(case when i.tipo in ('equipamento', 'acessorio') then b.base else 0 end order by i.ordem, i.id)
    into v_ids, v_base, v_fisico
    from public.pedido_itens i
   cross join lateral (select round(coalesce(i.valor_total_pago,
           public.fator_item_pedido(i.tipo, i.quantidade, i.licenca_preco_assento, i.licenca_cobranca) * coalesce(i.valor_unitario, 0)) * 100) as base) b
   where i.pedido_id = p_pedido;
  if v_ids is null then
    return;
  end if;
  v_frete := public.ratear_centavos(v_f, case when (select sum(x) from unnest(v_fisico) x) > 0 then v_fisico else v_base end);
  select array_agg(v_base[n] + v_frete[n] order by n) into v_base from generate_subscripts(v_ids, 1) n;
  v_desc := public.ratear_centavos(v_d, v_base);
  return query select v_ids[n], v_base[n] - v_desc[n] from generate_subscripts(v_ids, 1) n;
end;
$$;
revoke all on function public.custo_itens_pedido(text) from public, anon, authenticated;

-- 3a) Quem vê o pedido pela função: o gestor vê também o total fechado do item -----
-- Base: 20270139000000_compra_licenca.sql (cópia fiel).
create or replace function public.pedidos_visiveis()
returns table (
  id text, codigo text, titulo text, justificativa text, categoria text, area text, status text, tipo_pedido text,
  solicitante_id text, solicitante_nome text, gestor_id text, gestor_nome text, aprovado_gestor_por text, aprovado_gestor_em timestamptz,
  aprovador_id text, aprovador_nome text, aprovacao_forma text, aprovacao_obs text, aprovado_por text, aprovado_em timestamptz,
  loja_compra text, link_compra text,
  colaborador_destino_id text, destino_nome text, chamado_id text, processo_item_id text,
  necessario_em date, motivo text, criado_em timestamptz, atualizado_em timestamptz, itens jsonb, eventos jsonb,
  cotacao_reaberta boolean, editavel_solicitante boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.codigo, p.titulo, p.justificativa, p.categoria, p.area, p.status, p.tipo_pedido,
         p.solicitante_id, s.nome, p.gestor_id, g.nome, p.aprovado_gestor_por, p.aprovado_gestor_em,
         p.aprovador_id, p.aprovador_nome, p.aprovacao_forma, p.aprovacao_obs, p.aprovado_por, p.aprovado_em,
         p.loja_compra, p.link_compra,
         p.colaborador_destino_id, d.nome, p.chamado_id, p.processo_item_id,
         p.necessario_em, p.motivo, p.criado_em, p.atualizado_em,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'id', i.id, 'tipo', i.tipo, 'descricao', i.descricao, 'categoria_ativo', i.categoria_ativo,
                     'especificacao', i.especificacao, 'quantidade', i.quantidade, 'marca', i.marca, 'modelo', i.modelo,
                     'link', i.link, 'imagem_url', i.imagem_url,
                     'licenca_id', i.licenca_id, 'licenca_cobranca', i.licenca_cobranca,
                     'licenca_preco_assento', i.licenca_preco_assento, 'licenca_renovacao_auto', i.licenca_renovacao_auto,
                     'quantidade_recebida', i.quantidade_recebida,
                     -- 23/12: quem pediu vê "Aguardando aprovação" sem ler as opções da T.I. (só se há opção, sem preço)
                     'tem_opcao', exists (select 1 from public.pedido_cotacoes oc where oc.item_id = i.id),
                     'valor_referencia', case when p.solicitante_id = public.meu_colaborador_id()
                                                or p.gestor_id = public.meu_colaborador_id() then i.valor_referencia end,
                     'valor_unitario', case when p.gestor_id = public.meu_colaborador_id() then i.valor_unitario end,
                     'valor_total_pago', case when p.gestor_id = public.meu_colaborador_id() then i.valor_total_pago end,
                     'opcoes', coalesce((select jsonb_agg(jsonb_build_object(
                                 'id', o.id, 'item_id', o.item_id, 'link', o.link, 'loja', o.loja, 'marca', o.marca,
                                 'modelo', o.modelo, 'descricao', o.descricao, 'imagem_url', o.imagem_url, 'vencedora', o.vencedora,
                                 'fornecedor_id', o.fornecedor_id, 'fornecedor_nome', f.nome, 'criado_por', o.criado_por,
                                 'valor', case when o.criado_por = public.meu_colaborador_id()
                                                 or p.gestor_id = public.meu_colaborador_id() then o.valor end) order by o.criado_em)
                                from public.pedido_cotacoes o
                                left join public.fornecedores f on f.id = o.fornecedor_id
                               where o.item_id = i.id
                                 and (o.criado_por = p.solicitante_id or o.vencedora
                                      or p.gestor_id = public.meu_colaborador_id())), '[]'::jsonb))
                     order by i.ordem)
                     from public.pedido_itens i where i.pedido_id = p.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('de', e.de, 'para', e.para, 'motivo', e.motivo, 'por', e.por, 'campo', e.campo,
                                                       'por_nome', (select c.nome from public.colaboradores c where c.id = e.por), 'em', e.em) order by e.em)
                     from public.pedido_eventos e where e.pedido_id = p.id), '[]'::jsonb),
         p.cotacao_reaberta,
         p.solicitante_id = public.meu_colaborador_id() and public.pedido_editavel_solicitante(p.id)
    from public.pedidos_compra p
    left join public.colaboradores s on s.id = p.solicitante_id
    left join public.colaboradores g on g.id = p.gestor_id
    left join public.colaboradores d on d.id = p.colaborador_destino_id
   where public.posso_ver_pedido(p.id)
   order by p.criado_em desc;
$$;
revoke all on function public.pedidos_visiveis() from public, anon;
grant execute on function public.pedidos_visiveis() to authenticated;

-- 3b) Registro da compra ----------------------------------------------------------
-- Base: 20270139000000_compra_licenca.sql (cópia fiel, mais o total do item e o "antes da compra").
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
  -- B5: o que valia antes da compra, para o "Desfazer compra" devolver (0 = não havia valor)
  update public.pedido_itens set valor_unitario_antes_compra = coalesce(valor_unitario, 0) where pedido_id = p_pedido;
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
     set status = 'comprado', fornecedor_antes_compra = coalesce(fornecedor_id, ''), fornecedor_id = v_fornecedor, loja_compra = v_loja, link_compra = v_link,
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

-- 3c) Recebimento -----------------------------------------------------------------
-- Base: 20270139000000_compra_licenca.sql (cópia fiel; muda o valor padrão do patrimônio,
-- o valor do estoque e o total da licença por assento criada pelo pedido).
create or replace function public.receber_pedido(p_pedido text, p_dados jsonb default '{}'::jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p      public.pedidos_compra%rowtype;
  v_i      public.pedido_itens%rowtype;
  v_ativos jsonb := coalesce(p_dados -> 'ativos', '[]'::jsonb);
  v_criar  jsonb := coalesce(p_dados -> 'criar_estoque', '[]'::jsonb);
  v_itens_rec jsonb := p_dados -> 'itens_recebimento';
  v_licencas jsonb := coalesce(p_dados -> 'licencas', '[]'::jsonb);
  v_parcial boolean;
  v_ent    jsonb;
  v_a      jsonb;
  v_n      integer;
  v_criados integer := 0;
  v_local  text := coalesce(nullif(btrim(coalesce(p_dados ->> 'localizacao', '')), ''), 'Estoque de T.I.');
  v_forn   text;
  v_papel  text := coalesce(public.meu_papel(), '');
  v_est    text;
  v_kit    boolean;
  v_pecas  integer;
  v_pecas_unidade integer;
  v_restante integer;
  v_qtd_entrega integer;
  v_divergencia text;
  v_nome   text;
  v_tag    text;
  v_tipo   text;
  v_serie  text;
  v_nf     text;
  v_chave  text;
  v_data   date;
  v_gar    date;
  v_valor  numeric;
  v_so     text;
  v_cf     jsonb;
  v_data_receb date;
  v_data_informada boolean := nullif(btrim(coalesce(p_dados ->> 'data_recebimento', '')), '') is not null;
  v_obs_rec text := nullif(btrim(coalesce(p_dados ->> 'observacao', '')), '');
  v_anexo  text := nullif(btrim(coalesce(p_dados ->> 'anexo', '')), '');
  v_destino text;
  v_destino_nome text;
  v_ativo_id text;
  v_dup    text;
  v_resumo text[] := '{}';
  v_algo   boolean := false;
  v_completo boolean;
  v_motivo_evento text;
  -- Licença
  v_lic    jsonb;
  v_l      public.licencas_software%rowtype;
  v_cob    text;
  v_por_assento boolean;
  v_renova boolean;
  v_total_lic numeric;
  v_unit_lic  numeric;
  v_renovacao date;
  v_atribuir text;
  v_lic_id text;
  v_novos  integer;
  v_novo_valor numeric;
  v_dep    text;
  v_desde  date;
  -- Custo do item em centavos (com frete e desconto rateados) e peças do item inteiro
  v_custo  numeric;
  v_pecas_total integer;
begin
  -- Fase 13.1 (multiempresa): a checagem de empresa roda quando já estiver no banco
  if to_regprocedure('public.exigir_mesma_empresa(regclass,text)') is not null then
    execute 'select public.exigir_mesma_empresa($1::regclass, $2)' using 'public.pedidos_compra', p_pedido;
  end if;
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  if not (v_papel in ('ti_admin', 'ti_suporte') or (v_papel = 'compras' and v_p.tipo_pedido = 'outros')) then
    raise exception 'Só a T.I. registra o recebimento' using errcode = '42501';
  end if;
  if v_p.status <> 'comprado' then
    raise exception 'Só um pedido comprado pode ser recebido' using errcode = '23514';
  end if;

  -- Dados fiscais conferidos no recebimento (o que não vier fica como no registro da compra)
  v_nf := coalesce(nullif(btrim(coalesce(p_dados ->> 'numero_nf', '')), ''), v_p.numero_nf);
  v_chave := coalesce(nullif(regexp_replace(coalesce(p_dados ->> 'nf_chave', ''), '\D', '', 'g'), ''), v_p.nf_chave);
  if v_chave is not null and length(v_chave) <> 44 then
    raise exception 'A chave da NF-e tem 44 dígitos' using errcode = '23514';
  end if;
  begin
    v_data := coalesce(nullif(btrim(coalesce(p_dados ->> 'data_compra', '')), '')::date, v_p.data_compra);
  exception when others then
    raise exception 'Data da compra inválida' using errcode = '23514';
  end;
  select nome into v_forn from public.fornecedores where id = v_p.fornecedor_id;
  v_forn := coalesce(nullif(btrim(coalesce(p_dados ->> 'fornecedor', '')), ''), v_forn, v_p.loja_compra);

  -- Data, observação e anexo desta entrega
  begin
    v_data_receb := coalesce(nullif(btrim(coalesce(p_dados ->> 'data_recebimento', '')), '')::date,
                             (now() at time zone 'America/Sao_Paulo')::date);
  exception when others then
    raise exception 'Data do recebimento inválida' using errcode = '23514';
  end;
  if v_data_receb > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do recebimento não pode ser futura' using errcode = '23514';
  end if;
  if v_anexo is not null and not public.arquivo_do_pedido(v_anexo, p_pedido) then
    raise exception 'Anexo do recebimento inválido' using errcode = '23514';
  end if;

  -- Itens desta entrega (lista ausente/vazia = recebe tudo o que falta)
  if v_itens_rec is not null and jsonb_typeof(v_itens_rec) <> 'array' then
    raise exception 'Itens do recebimento inválidos' using errcode = '23514';
  end if;
  v_parcial := v_itens_rec is not null and jsonb_array_length(v_itens_rec) > 0;
  if v_parcial then
    if exists (select 1 from jsonb_array_elements(v_itens_rec) e
                group by e ->> 'item_id' having count(*) > 1) then
      raise exception 'Item repetido no recebimento' using errcode = '23514';
    end if;
    if exists (select 1 from jsonb_array_elements(v_itens_rec) e
                where not exists (select 1 from public.pedido_itens i
                                   where i.id = e ->> 'item_id' and i.pedido_id = p_pedido)) then
      raise exception 'Item do recebimento não é deste pedido' using errcode = '23514';
    end if;
  end if;

  -- Dados das licenças: só de itens de licença deste pedido, um por item
  if jsonb_typeof(v_licencas) <> 'array' then
    raise exception 'Dados das licenças inválidos' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(v_licencas) e
              where not exists (select 1 from public.pedido_itens i
                                 where i.id = e ->> 'item_id' and i.pedido_id = p_pedido and i.tipo = 'licenca')) then
    raise exception 'Dados de licença para item que não é licença deste pedido' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(v_licencas) e group by e ->> 'item_id' having count(*) > 1) then
    raise exception 'Licença repetida no recebimento' using errcode = '23514';
  end if;

  -- Ativos enviados: só de itens de equipamento deste pedido, sem patrimônio
  -- (nem série preenchida) duplicado na entrega ou já existente no inventário
  if jsonb_typeof(v_ativos) <> 'array' then
    raise exception 'Ativos do recebimento inválidos' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(v_ativos) e
              where not exists (select 1 from public.pedido_itens i
                                 where i.id = e ->> 'item_id' and i.pedido_id = p_pedido
                                   and i.tipo = 'equipamento')) then
    raise exception 'Ativo informado para item que não é equipamento deste pedido' using errcode = '23514';
  end if;
  select btrim(e ->> 'tag') into v_dup
    from jsonb_array_elements(v_ativos) e
   where coalesce(btrim(e ->> 'tag'), '') <> ''
   group by btrim(e ->> 'tag') having count(*) > 1
   limit 1;
  if v_dup is not null then
    raise exception 'Patrimônio duplicado nesta entrega: %', v_dup using errcode = '23514';
  end if;
  select btrim(e ->> 'tag') into v_dup
    from jsonb_array_elements(v_ativos) e
    join public.ativos a on a.tag = btrim(e ->> 'tag') and a.empresa_id = v_p.empresa_id
   limit 1;
  if v_dup is not null then
    raise exception 'O patrimônio % já existe no inventário', v_dup using errcode = '23514';
  end if;
  select btrim(e ->> 'serial_number') into v_dup
    from jsonb_array_elements(v_ativos) e
   where coalesce(btrim(e ->> 'serial_number'), '') <> ''
   group by btrim(e ->> 'serial_number') having count(*) > 1
   limit 1;
  if v_dup is not null then
    raise exception 'Número de série duplicado nesta entrega: %', v_dup using errcode = '23514';
  end if;
  select btrim(e ->> 'serial_number') into v_dup
    from jsonb_array_elements(v_ativos) e
    join public.ativos a on a.serial_number = btrim(e ->> 'serial_number')
                         and a.empresa_id = v_p.empresa_id
   where coalesce(btrim(e ->> 'serial_number'), '') <> ''
   limit 1;
  if v_dup is not null then
    raise exception 'O número de série % já existe no inventário', v_dup using errcode = '23514';
  end if;

  perform set_config('app.operacao_pedido', 'sim', true);
  for v_i in select * from public.pedido_itens where pedido_id = p_pedido order by ordem loop
    v_restante := greatest(v_i.quantidade - coalesce(v_i.quantidade_recebida, 0), 0);
    v_ent := null;
    if v_parcial then
      select e into v_ent from jsonb_array_elements(v_itens_rec) e where e ->> 'item_id' = v_i.id;
    end if;
    if not v_parcial then
      v_qtd_entrega := v_restante;
    elsif v_ent is null then
      v_qtd_entrega := 0;
    elsif nullif(btrim(coalesce(v_ent ->> 'quantidade', '')), '') is null then
      v_qtd_entrega := v_restante;
    elsif btrim(v_ent ->> 'quantidade') !~ '^[0-9]+$' then
      raise exception 'Quantidade recebida inválida em "%"', v_i.descricao using errcode = '23514';
    else
      v_qtd_entrega := btrim(v_ent ->> 'quantidade')::integer;
    end if;
    if v_qtd_entrega < 0 or v_qtd_entrega > v_restante then
      raise exception 'Quantidade recebida de "%" maior que o que falta (% de %)',
        v_i.descricao, v_restante, v_i.quantidade using errcode = '23514';
    end if;
    -- Divergência/observação do item: ficam no item (sem apagar a anterior
    -- quando nada é informado nesta entrega) e entram no evento.
    v_divergencia := nullif(concat_ws(' — ',
                        nullif(btrim(coalesce(v_ent ->> 'divergencia', '')), ''),
                        nullif(btrim(coalesce(v_ent ->> 'observacao', '')), '')), '');
    if v_qtd_entrega > 0 or v_divergencia is not null then
      v_algo := true;
      v_resumo := v_resumo || (v_i.descricao || ': ' || (coalesce(v_i.quantidade_recebida, 0) + v_qtd_entrega)
                               || ' de ' || v_i.quantidade || ' recebido(s)'
                               || coalesce(' — divergência: ' || v_divergencia, ''));
    end if;

    select c.centavos into v_custo from public.custo_itens_pedido(p_pedido) c where c.item_id = v_i.id;
    if v_i.tipo = 'equipamento' then
      v_kit := v_i.descricao ~* '\mkit\M' and v_i.descricao ~* 'teclado' and v_i.descricao ~* 'mouse';
      v_pecas_unidade := case when v_kit then 2 else 1 end;
      v_pecas := v_qtd_entrega * v_pecas_unidade;
      v_pecas_total := v_i.quantidade * v_pecas_unidade;
      if (select count(*) from jsonb_array_elements(v_ativos) e where e ->> 'item_id' = v_i.id) <> v_pecas then
        raise exception 'Informe o patrimônio de cada unidade de "%" (% patrimônio(s))', v_i.descricao, v_pecas using errcode = '23514';
      end if;
      -- Numeração contínua entre entregas (a série A-PREENCHER não colide)
      v_n := coalesce(v_i.quantidade_recebida, 0) * v_pecas_unidade;
      for v_a in select value from jsonb_array_elements(v_ativos) where value ->> 'item_id' = v_i.id loop
        v_n := v_n + 1;
        v_tag := btrim(coalesce(v_a ->> 'tag', ''));
        if length(v_tag) = 0 then
          raise exception 'Informe o patrimônio de "%"', v_i.descricao using errcode = '23514';
        end if;
        v_nome := coalesce(nullif(btrim(coalesce(v_a ->> 'nome', '')), ''), v_i.descricao);
        v_tipo := nullif(btrim(coalesce(v_a ->> 'tipo_equipamento', '')), '');
        v_serie := nullif(btrim(coalesce(v_a ->> 'serial_number', '')), '');
        -- Periférico simples sem série fica NULL (não inventa 'S/N-...');
        -- A-PREENCHER só onde a série é obrigatória e não veio.
        if v_serie is null
           and coalesce(v_i.categoria_ativo, 'hardware') <> 'periferico'
           and v_nome !~* 'mouse|teclado|fone|headset|webcam' then
          v_serie := 'A-PREENCHER-' || v_p.codigo || '-' || v_i.ordem || '-' || v_n;
        end if;
        begin
          v_gar := nullif(btrim(coalesce(v_a ->> 'data_garantia', '')), '')::date;
        exception when others then
          raise exception 'Garantia inválida em "%"', v_nome using errcode = '23514';
        end;
        if v_gar is not null and v_data is not null and v_gar < v_data then
          raise exception 'A garantia de "%" termina antes da data da compra', v_nome using errcode = '23514';
        end if;
        begin
          -- Sem valor informado: a parte desta peça no custo do item (sobra nas primeiras peças)
          v_valor := coalesce(nullif(btrim(coalesce(v_a ->> 'valor_compra', '')), '')::numeric,
                              round((div(v_custo, v_pecas_total) + case when v_n - 1 < mod(v_custo, v_pecas_total) then 1 else 0 end) / 100, 2), 0);
        exception when others then
          raise exception 'Valor pago inválido em "%"', v_nome using errcode = '23514';
        end;
        if v_valor < 0 then
          raise exception 'Valor pago inválido em "%"', v_nome using errcode = '23514';
        end if;
        v_so := nullif(btrim(coalesce(v_a ->> 'sistema_operacional', '')), '');
        -- Configuração: só texto, nas chaves do cadastro de ativo; o tipo vem por último
        select coalesce(jsonb_object_agg(k, btrim(v)), '{}'::jsonb) into v_cf
          from jsonb_each_text(case when jsonb_typeof(v_a -> 'custom_fields') = 'object' then v_a -> 'custom_fields' else '{}'::jsonb end) as c(k, v)
         where length(btrim(coalesce(v, ''))) > 0 and length(k) between 1 and 60;
        if v_tipo is not null then
          v_cf := v_cf || jsonb_build_object('tipoEquipamento', v_tipo);
        end if;
        -- Destino da unidade: nasce em uso, com custódia registrada
        v_destino := nullif(btrim(coalesce(v_a ->> 'colaborador_id', '')), '');
        v_destino_nome := null;
        if v_destino is not null then
          select nome into v_destino_nome from public.colaboradores
           where id = v_destino and empresa_id = v_p.empresa_id and status <> 'desligado';
          if v_destino_nome is null then
            raise exception 'Colaborador de destino de "%" não encontrado ou desligado', v_nome using errcode = '23514';
          end if;
        end if;
        v_ativo_id := 'ast-' || gen_random_uuid()::text;
        insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica,
                                   custodiante_id, data_entrega_atual,
                                   fiscal, fornecedor_id, pedido_id, observacoes, custom_fields, sistema_operacional)
        values (v_ativo_id, v_tag, v_nome,
                coalesce(v_i.categoria_ativo, 'hardware'),
                coalesce(nullif(btrim(coalesce(v_a ->> 'marca', '')), ''), nullif(btrim(coalesce(v_i.marca, '')), ''), 'A definir'),
                coalesce(nullif(btrim(coalesce(v_a ->> 'modelo', '')), ''), nullif(btrim(coalesce(v_i.modelo, '')), ''), 'A definir'),
                v_serie,
                case when v_destino is not null then 'em_uso' else 'disponivel' end,
                -- Entregue ao colaborador: o local é o setor dele (não o estoque)
                case when v_destino is not null
                     then coalesce((select d.nome from public.colaboradores c
                                     left join public.departamentos d on d.id = c.setor_id
                                     where c.id = v_destino), v_destino_nome, v_local)
                     else v_local end,
                v_destino, case when v_destino is not null then v_data_receb end,
                jsonb_build_object('numeroNF', coalesce(v_nf, ''), 'chaveAcesso44', coalesce(v_chave, ''),
                                   'valorCompra', v_valor, 'fornecedor', coalesce(v_forn, ''),
                                   'dataAquisicao', coalesce(v_data::text, ''), 'dataGarantia', coalesce(v_gar::text, '')),
                v_p.fornecedor_id, p_pedido,
                nullif(concat_ws(E'\n',
                  case when v_i.especificacao is not null then 'Especificação do pedido: ' || v_i.especificacao end,
                  case when v_i.link is not null then 'Produto: ' || v_i.link end,
                  case when v_kit then 'Kit teclado + mouse do pedido ' || v_p.codigo end), ''),
                v_cf, v_so);
        if v_destino is not null then
          insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, observacoes)
          values ('cust-' || gen_random_uuid()::text, v_ativo_id, v_destino, v_destino_nome, v_data_receb,
                  'Recebido do pedido ' || v_p.codigo || ' e entregue na conferência do recebimento');
        end if;
        v_criados := v_criados + 1;
      end loop;
    elsif v_i.tipo = 'acessorio' and v_qtd_entrega > 0 then
      v_est := v_i.estoque_item_id;
      -- Achado D: item de estoque de outra empresa nunca recebe entrada
      if v_est is not null and not exists (select 1 from public.estoque_itens where id = v_est and empresa_id = v_p.empresa_id) then
        raise exception 'Item de estoque de "%" não encontrado nesta empresa', v_i.descricao using errcode = '42501';
      end if;
      -- Sem item de estoque ligado: cria com os dados da opção aprovada (quando pedido)
      if v_est is null and exists (select 1 from jsonb_array_elements_text(v_criar) x where x = v_i.id) then
        insert into public.estoque_itens (nome, tipo, marca, modelo, valor_unitario, localizacao, fornecedor_id)
        values (v_i.descricao, 'outro', v_i.marca, v_i.modelo,
                case when v_i.valor_unitario is not null then round(v_custo / (100 * v_i.quantidade), 6) end, v_local, v_p.fornecedor_id)
        returning id into v_est;
        update public.pedido_itens set estoque_item_id = v_est where id = v_i.id;
      end if;
      if v_est is not null then
        insert into public.estoque_movimentos (item_id, tipo, quantidade, motivo, criado_por)
        values (v_est, 'entrada', v_qtd_entrega, 'Recebido do pedido ' || v_p.codigo, public.meu_colaborador_id());
        if v_i.valor_unitario is not null then
          update public.estoque_itens set valor_unitario = round(v_custo / (100 * v_i.quantidade), 6) where id = v_est;
        end if;
      end if;
    elsif v_i.tipo = 'licenca' and v_qtd_entrega > 0 then
      -- Dados desta licença (do recebimento; o que não vier sai do item da cotação)
      select e into v_lic from jsonb_array_elements(v_licencas) e where e ->> 'item_id' = v_i.id;
      v_lic := coalesce(v_lic, '{}'::jsonb);
      v_cob := coalesce(nullif(btrim(coalesce(v_lic ->> 'cobranca', '')), ''), v_i.licenca_cobranca);
      if v_cob is not null and v_cob not in ('mensal', 'anual', 'unico') then
        raise exception 'Cobrança inválida em "%"', v_i.descricao using errcode = '23514';
      end if;
      begin
        v_por_assento := coalesce(nullif(btrim(coalesce(v_lic ->> 'preco_assento', '')), '')::boolean, v_i.licenca_preco_assento);
        v_renova := coalesce(nullif(btrim(coalesce(v_lic ->> 'renovacao_auto', '')), '')::boolean, v_i.licenca_renovacao_auto, true);
        v_total_lic := nullif(btrim(coalesce(v_lic ->> 'valor_total', '')), '')::numeric;
        v_unit_lic := coalesce(nullif(btrim(coalesce(v_lic ->> 'valor_unitario', '')), '')::numeric, v_i.valor_unitario);
        v_renovacao := nullif(btrim(coalesce(v_lic ->> 'renovacao', '')), '')::date;
      exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then
        raise exception 'Dados da licença inválidos em "%"', v_i.descricao using errcode = '23514';
      end;
      if (v_total_lic is not null and v_total_lic < 0) or (v_unit_lic is not null and v_unit_lic < 0) then
        raise exception 'Valor da licença inválido em "%"', v_i.descricao using errcode = '23514';
      end if;
      v_atribuir := nullif(btrim(coalesce(v_lic ->> 'atribuir', '')), '');
      if v_atribuir is not null and not exists (select 1 from public.colaboradores
                                                 where id = v_atribuir and empresa_id = v_p.empresa_id and status <> 'desligado') then
        raise exception 'Colaborador para o assento de "%" não encontrado ou desligado', v_i.descricao using errcode = '23514';
      end if;

      if v_i.licenca_id is not null then
        -- Licença existente (achado D: sempre da empresa do pedido)
        select * into v_l from public.licencas_software
         where id = v_i.licenca_id and empresa_id = v_p.empresa_id for update;
        if not found then
          raise exception 'A licença de "%" não foi encontrada nesta empresa', v_i.descricao using errcode = '42501';
        end if;
        if coalesce(v_l.status, 'ativa') = 'inativa' then
          raise exception 'A licença "%" está inativa. Reative-a antes de receber os assentos', v_l.nome using errcode = '23514';
        end if;
        v_novos := v_l.assentos_totais + v_qtd_entrega;
        v_novo_valor := v_l.valor_mensal;
        if coalesce(v_l.forma_cobranca, 'propria') = 'propria' then
          if v_l.preco_por_assento and v_l.valor_assento is not null then
            -- Preço por assento: o total acompanha os assentos
            v_novo_valor := round(v_l.valor_assento * v_novos, 2);
            -- Comprado pelo preço da licença: vale o total pago, sem perder centavos (100 em 3, não 99,99)
            if v_l.valor_assento = v_i.valor_unitario then
              if v_l.pedido_id = p_pedido and v_i.valor_total_pago is not null and v_novos = v_i.quantidade then
                v_novo_valor := v_i.valor_total_pago;
              elsif abs(coalesce(v_l.valor_mensal, 0) - v_l.valor_assento * v_l.assentos_totais) <= 0.005 * v_l.assentos_totais then
                -- Valor anterior + a parte desta entrega no total do item
                v_total_lic := coalesce(v_i.valor_total_pago, round(v_i.valor_unitario * v_i.quantidade, 2));
                v_novo_valor := coalesce(v_l.valor_mensal, 0)
                  + round(v_total_lic * (coalesce(v_i.quantidade_recebida, 0) + v_qtd_entrega) / v_i.quantidade, 2)
                  - round(v_total_lic * coalesce(v_i.quantidade_recebida, 0) / v_i.quantidade, 2);
              end if;
            end if;
          elsif v_total_lic is not null then
            v_novo_valor := v_total_lic;
          elsif coalesce(v_l.valor_mensal, 0) > 0 and v_l.pedido_id is distinct from p_pedido then
            -- Valor fechado: quem recebe informa o novo valor (o preço do plano pode ter mudado)
            raise exception 'Informe o novo valor de "%" com os % assentos', v_l.nome, v_novos using errcode = '23514';
          end if;
          if v_novo_valor is null or v_novo_valor < 0 then
            raise exception 'Valor da licença inválido em "%"', v_i.descricao using errcode = '23514';
          end if;
        end if;
        if v_novo_valor is distinct from v_l.valor_mensal then
          -- As previstas pendentes são geradas antes, com o valor antigo
          perform public.gerar_faturas_previstas_empresa(null);
          -- A compra paga o 1º período dos assentos novos (fatura que vence em v_p.vencimento):
          -- as faturas da licença até o mês desse vencimento ficam com o valor anterior
          v_desde := (date_trunc('month', coalesce(v_p.vencimento, (now() at time zone 'America/Sao_Paulo')::date)) + interval '1 month')::date;
          update public.licencas_software
             set assentos_totais = v_novos, valor_mensal = v_novo_valor,
                 valor_anterior = v_l.valor_mensal, valor_novo_desde = v_desde
           where id = v_l.id;
          -- O gatilho de valor (20270133) atualiza as previstas futuras; as cobertas pela compra voltam ao valor anterior
          update public.faturas f
             set valor = v_l.valor_mensal
           where f.licenca_id = v_l.id and f.origem_geracao = 'automatica' and f.status = 'a_pagar'
             and f.competencia < v_desde and coalesce(f.moeda, 'BRL') = 'BRL';
        else
          update public.licencas_software set assentos_totais = v_novos where id = v_l.id;
        end if;
        v_lic_id := v_l.id;
        v_cob := coalesce(v_cob, case when coalesce(v_l.forma_cobranca, 'propria') <> 'propria' then null else coalesce(v_l.tipo_cobranca, 'mensal') end);
        v_por_assento := coalesce(v_por_assento, v_l.preco_por_assento);
      else
        -- Licença nova: criada aqui, com o que foi cotado e comprado
        if v_cob is null then
          raise exception 'Informe como "%" é cobrada (mensal, anual ou pagamento único)', v_i.descricao using errcode = '23514';
        end if;
        v_por_assento := coalesce(v_por_assento, true);
        if v_cob <> 'unico' then
          -- Por assento: preço × assentos; valor fechado: o valor do plano (não multiplica)
          v_total_lic := coalesce(v_total_lic,
            case when not v_por_assento then v_unit_lic
                 when v_qtd_entrega = v_i.quantidade and v_unit_lic = v_i.valor_unitario
                   then coalesce(v_i.valor_total_pago, round(v_unit_lic * v_qtd_entrega, 2))
                 else round(v_unit_lic * v_qtd_entrega, 2) end);
          if v_total_lic is null or v_total_lic <= 0 then
            raise exception 'Informe o valor de "%"', v_i.descricao using errcode = '23514';
          end if;
          if v_p.vencimento is null and v_renovacao is null then
            raise exception 'Informe a renovação de "%"', v_i.descricao using errcode = '23514';
          end if;
          v_renovacao := coalesce(v_renovacao,
            (v_p.vencimento + case when v_cob = 'anual' then interval '1 year' else interval '1 month' end)::date);
        end if;
        select id into v_dep from public.departamentos
         where empresa_id = v_p.empresa_id and lower(btrim(nome)) = lower(btrim(v_p.area)) limit 1;
        v_lic_id := 'lic-' || gen_random_uuid()::text;
        insert into public.licencas_software (id, empresa_id, nome, fornecedor, fornecedor_id, fabricante, assentos_totais,
                                              colaboradores_ids, valor_mensal, tipo_cobranca, forma_cobranca,
                                              preco_por_assento, valor_assento, data_renovacao, dia_vencimento,
                                              renovacao_automatica, categoria_despesa, departamento_id, forma_pagamento,
                                              observacoes, pedido_id, status)
        values (v_lic_id, v_p.empresa_id, btrim(v_i.descricao), coalesce(v_forn, ''), v_p.fornecedor_id,
                nullif(btrim(coalesce(v_i.marca, '')), ''), v_qtd_entrega, '[]'::jsonb,
                case when v_cob = 'unico' then 0 else v_total_lic end,
                case when v_cob = 'anual' then 'anual' else 'mensal' end,
                case when v_cob = 'unico' then 'sem_custo' else 'propria' end,
                v_cob <> 'unico' and v_por_assento,
                case when v_cob <> 'unico' and v_por_assento then round(v_total_lic / v_qtd_entrega, 2) end,
                case when v_cob = 'unico' then null else v_renovacao end,
                case when v_cob = 'unico' then 10
                     else least(greatest(extract(day from coalesce(v_p.vencimento, v_renovacao))::integer, 1), 31) end,
                v_cob <> 'unico' and v_renova,
                'software', v_dep, v_p.forma_pagamento,
                'Comprada no pedido ' || v_p.codigo
                  || case when v_nf is not null then ' (NF ' || v_nf || ')' else '' end
                  || case when v_cob = 'unico' then ' · pagamento único: o custo está no gasto do pedido' else '' end,
                p_pedido, 'ativa');
        update public.pedido_itens set licenca_id = v_lic_id where id = v_i.id;
      end if;

      -- Assento para quem está em "Para quem" (se ainda não tem e há assento livre)
      if v_atribuir is not null then
        update public.licencas_software l
           set colaboradores_ids = coalesce(l.colaboradores_ids, '[]'::jsonb) || to_jsonb(v_atribuir)
         where l.id = v_lic_id
           and not coalesce(l.colaboradores_ids, '[]'::jsonb) ? v_atribuir
           and jsonb_array_length(coalesce(l.colaboradores_ids, '[]'::jsonb)) < l.assentos_totais;
      end if;

      update public.pedido_itens
         set licenca_cobranca = v_cob, licenca_preco_assento = v_por_assento, licenca_renovacao_auto = v_renova
       where id = v_i.id;
    end if;

    update public.pedido_itens
       set quantidade_recebida = coalesce(quantidade_recebida, 0) + v_qtd_entrega,
           divergencia = coalesce(v_divergencia, divergencia)
     where id = v_i.id;
  end loop;

  v_completo := not exists (select 1 from public.pedido_itens
                             where pedido_id = p_pedido and coalesce(quantidade_recebida, 0) < quantidade);
  if not v_algo and not v_completo then
    raise exception 'Informe o que foi recebido nesta entrega' using errcode = '23514';
  end if;
  v_motivo_evento := (case when v_completo then 'Recebimento concluído' else 'Recebimento parcial' end)
    || ' em ' || to_char(v_data_receb, 'DD/MM/YYYY')
    || coalesce(': ' || nullif(array_to_string(v_resumo, '; '), ''), '')
    || coalesce(' — ' || v_obs_rec, '');

  perform set_config('app.motivo_pedido', v_motivo_evento, true);
  update public.pedidos_compra
     set status = case when v_completo then 'recebido' else 'comprado' end,
         recebido_por = public.meu_colaborador_id(),
         recebido_em = case when v_data_informada
                            then (v_data_receb::timestamp + interval '12 hours') at time zone 'America/Sao_Paulo'
                            else now() end,
         numero_nf = v_nf, nf_chave = v_chave, data_compra = v_data,
         recebimento_obs = coalesce(v_obs_rec, recebimento_obs),
         recebimento_anexo = coalesce(v_anexo, recebimento_anexo)
   where id = p_pedido;
  -- Parcial: o status não muda, o gatilho de evento não dispara — registra à mão.
  -- Completo: o gatilho registra comprado -> recebido com o mesmo motivo.
  if not v_completo then
    insert into public.pedido_eventos (pedido_id, de, para, motivo, por)
    values (p_pedido, 'comprado', 'comprado', v_motivo_evento, public.meu_colaborador_id());
  end if;
  perform set_config('app.operacao_pedido', '', true);
  perform set_config('app.motivo_pedido', '', true);
  return v_criados;
end;
$$;
revoke all on function public.receber_pedido(text, jsonb) from public, anon;
grant execute on function public.receber_pedido(text, jsonb) to authenticated;

-- 4) Desfazer a compra (A3-06) ----------------------------------------------------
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
  -- recebido_em: entrega só com divergência também é prova de recebimento
  if v_p.recebido_em is not null
     or exists (select 1 from public.pedido_itens where pedido_id = p_pedido and coalesce(quantidade_recebida, 0) > 0) then
    raise exception 'Já houve recebimento neste pedido: a compra não pode ser desfeita' using errcode = '23514';
  end if;
  if length(v_motivo) < 5 or length(v_motivo) > 300 then
    raise exception 'Explique por que a compra está sendo desfeita (de 5 a 300 caracteres)' using errcode = '23514';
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

  perform set_config('app.operacao_pedido', 'sim', true);
  perform set_config('app.motivo_pedido', 'Compra desfeita: ' || v_motivo, true);
  -- Unitário e fornecedor voltam ao que valia antes da compra (compra anterior à coluna: ficam como estão)
  update public.pedido_itens
     set valor_unitario = case when valor_unitario_antes_compra is null then valor_unitario
                               else nullif(valor_unitario_antes_compra, 0) end,
         valor_unitario_antes_compra = null,
         valor_total_pago = null
   where pedido_id = p_pedido;
  update public.pedidos_compra
     set status = p_destino,
         motivo = case when p_destino = 'cancelado' then v_motivo end,
         fornecedor_id = case when fornecedor_antes_compra is null then fornecedor_id
                              else (select f.id from public.fornecedores f where f.id = fornecedor_antes_compra) end,
         fornecedor_antes_compra = null,
         loja_compra = null, link_compra = null,
         data_compra = null, vencimento = null, numero_nf = null, nf_chave = null, nf_arquivo = null,
         fornecedor_troca_motivo = null, forma_pagamento = null, valor_final = null, fatura_id = null,
         compra_frete = null, compra_desconto = null, compra_parcelas = null
   where id = p_pedido;
  perform set_config('app.operacao_pedido', '', true);
  perform set_config('app.motivo_pedido', '', true);
end;
$$;
revoke all on function public.estornar_compra_pedido(text, text, text) from public, anon;
grant execute on function public.estornar_compra_pedido(text, text, text) to authenticated;
