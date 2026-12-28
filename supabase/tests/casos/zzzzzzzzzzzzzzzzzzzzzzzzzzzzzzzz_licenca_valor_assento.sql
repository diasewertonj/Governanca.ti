\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'

-- A2-03: preço por assento acompanha o total; valor fechado não ganha preço por assento.
select harness.rodar('valor_assento', 'V1 renovar (novo total) atualiza o assento; o ajuste com valor próprio também', 'ok', :'admin', 'authenticated',
  $q$do $d$
  declare v numeric;
  begin
    insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, preco_por_assento, valor_assento, data_renovacao, empresa_id)
    values ('lic-va-t', 'Assento teste', 'MS', 10, 1000, 'propria', true, 100, current_date + 400, public.empresa_atual());
    update public.licencas_software set valor_mensal = 1200 where id = 'lic-va-t';
    select valor_assento into v from public.licencas_software where id = 'lic-va-t';
    if v is distinct from 120 then raise exception 'após renovar: % (esperado 120)', v; end if;
    perform public.ajustar_assentos_licenca('lic-va-t', 11, 1320, 'Mais um assento');
    select valor_assento into v from public.licencas_software where id = 'lic-va-t';
    if v is distinct from 120 then raise exception 'ajuste pelo preço: % (esperado 120)', v; end if;
    perform public.ajustar_assentos_licenca('lic-va-t', 12, 1500, 'Preço renegociado');
    select valor_assento into v from public.licencas_software where id = 'lic-va-t';
    if v is distinct from 125 then raise exception 'ajuste com outro total: % (esperado 125)', v; end if;
  end $d$$q$);

select harness.rodar('valor_assento', 'V2 valor do assento informado vale; valor fechado não muda', 'ok', :'admin', 'authenticated',
  $q$do $d$
  begin
    insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, preco_por_assento, valor_assento, data_renovacao, empresa_id)
    values ('lic-va-u', 'Assento informado', 'MS', 3, 300, 'propria', true, 100, current_date + 400, public.empresa_atual()),
           ('lic-va-f', 'Valor fechado', 'MS', 3, 300, 'propria', false, null, current_date + 400, public.empresa_atual());
    update public.licencas_software set valor_mensal = 1000, valor_assento = 333.33 where id = 'lic-va-u';
    update public.licencas_software set valor_mensal = 900 where id = 'lic-va-f';
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-u' and valor_assento = 333.33$s$, 1);
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-f' and valor_assento is null$s$, 1);
  end $d$$q$);

-- Renovar e depois receber uma compra de assentos: total = preço novo x assentos
begin;
select set_config('app.empresa', 'emp-0001', true);
insert into public.fornecedores (id, nome) values ('va-forn', 'Revenda do teste de assento');
insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, tipo_cobranca, preco_por_assento, valor_assento, data_renovacao, dia_vencimento)
  values ('lic-va-c', 'Assento com compra', 'MS', 10, 1000, 'propria', 'mensal', true, 100, current_date + 400, 1);
insert into public.pedidos_compra (id, titulo, categoria, area, solicitante_id) values ('va-pc', 'Mais 3 assentos', 'software', 'TI', 'emp-sup');
insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem, licenca_id)
  values ('va-pi', 'va-pc', 'licenca', 'Mais 3 assentos', 3, 120, 1, 'lic-va-c');
select set_config('app.operacao_pedido', 'sim', true);
update public.pedidos_compra set status = 'comprado', fornecedor_id = 'va-forn', data_compra = current_date, vencimento = current_date + 10, numero_nf = 'NF-VA' where id = 'va-pc';
select set_config('app.operacao_pedido', '', true);
-- Câmbio das premissas (quem grava é o dono do banco: a tabela não aceita escrita direta)
update public.configuracoes_empresa set premissas_financeiras = jsonb_set(coalesce(premissas_financeiras, '{}'::jsonb), '{cambio}', '{"USD": 6}'::jsonb)
 where empresa_id = 'emp-0001';
commit;

select harness.rodar('valor_assento', 'V3 renovar e receber +3 assentos: total = preço novo x assentos', 'ok', :'admin', 'authenticated',
  $q$do $d$
  begin
    update public.licencas_software set valor_mensal = 1200 where id = 'lic-va-c';
    perform public.receber_pedido('va-pc');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-c' and assentos_totais = 13 and valor_assento = 120 and valor_mensal = 1560$s$, 1);
  end $d$$q$);

select harness.rodar('valor_assento', 'V4 por assento em moeda estrangeira: assento em reais acertado e fatura = valor na moeda x câmbio', 'ok', :'admin', 'authenticated',
  $q$do $d$
  declare v numeric;
  begin
    insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, tipo_cobranca, preco_por_assento, valor_assento, moeda, valor_moeda, data_renovacao, dia_vencimento, empresa_id)
    values ('lic-va-m', 'Assento em dólar', 'MS', 10, 1000, 'propria', 'mensal', true, 100, 'USD', 200, current_date + 400, 1, public.empresa_atual());
    update public.licencas_software set valor_mensal = 1200, valor_moeda = 240 where id = 'lic-va-m';
    perform public.gerar_faturas_previstas(null);
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-m' and valor_assento = 120$s$, 1);
    select valor into v from public.faturas where licenca_id = 'lic-va-m' and competencia = date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
    if v is distinct from 1440 then raise exception 'fatura: % (esperado 1440)', v; end if;
  end $d$$q$);

-- Outra moeda: ajuste de assentos e recebimento de compra mudam os assentos e o valor em reais
begin;
select set_config('app.empresa', 'emp-0001', true);
insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, tipo_cobranca, preco_por_assento, valor_assento, moeda, valor_moeda, data_renovacao, dia_vencimento)
  values ('lic-va-us', 'Dólar por assento', 'MS', 10, 1000, 'propria', 'mensal', true, 100, 'USD', 200, current_date + 400, 1),
         ('lic-va-uf', 'Dólar valor fechado', 'MS', 10, 1000, 'propria', 'mensal', false, null, 'USD', 200, current_date + 400, 1);
insert into public.pedidos_compra (id, titulo, categoria, area, solicitante_id) values
  ('va-pus', 'Mais 3 em dólar', 'software', 'TI', 'emp-sup'), ('va-puf', 'Mais 3 no fechado', 'software', 'TI', 'emp-sup');
insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem, licenca_id) values
  ('va-ius', 'va-pus', 'licenca', 'Mais 3 em dólar', 3, 100, 1, 'lic-va-us'),
  ('va-iuf', 'va-puf', 'licenca', 'Mais 3 no fechado', 3, 100, 1, 'lic-va-uf');
select set_config('app.operacao_pedido', 'sim', true);
update public.pedidos_compra set status = 'comprado', fornecedor_id = 'va-forn', data_compra = current_date, vencimento = current_date + 40, numero_nf = 'NF-US' where id in ('va-pus', 'va-puf');
select set_config('app.operacao_pedido', '', true);
commit;

select harness.rodar('valor_assento', 'V5 dólar por assento: ajustar +2 e receber +3 levam o valor na moeda junto; meses cobertos pela compra ficam como antes', 'ok', :'admin', 'authenticated',
  $q$do $d$
  declare
    v_prox date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date;
    v_desde date;
    v numeric; m numeric;
  begin
    perform public.ajustar_assentos_licenca('lic-va-us', 12, 1200, 'Mais dois assentos');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-us' and valor_moeda = 240 and valor_assento = 100$s$, 1);
    perform public.receber_pedido('va-pus');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-us' and assentos_totais = 15 and valor_mensal = 1500 and valor_moeda = 300$s$, 1);
    select valor_novo_desde into v_desde from public.licencas_software where id = 'lic-va-us';
    perform public.gerar_faturas_previstas(v_prox);
    perform public.gerar_faturas_previstas(v_desde);
    select valor, valor_moeda into v, m from public.faturas where licenca_id = 'lic-va-us' and competencia = v_prox;
    if v is distinct from 1440 or m is distinct from 240 then raise exception 'mês coberto: % / % (esperado 1440 / 240)', v, m; end if;
    select valor, valor_moeda into v, m from public.faturas where licenca_id = 'lic-va-us' and competencia = v_desde;
    if v is distinct from 1800 or m is distinct from 300 then raise exception 'depois da compra: % / % (esperado 1800 / 300)', v, m; end if;
  end $d$$q$);

select harness.rodar('valor_assento', 'V6 dólar valor fechado: o valor na moeda não muda sozinho', 'ok', :'admin', 'authenticated',
  $q$do $d$
  begin
    perform public.ajustar_assentos_licenca('lic-va-uf', 12, 1000, 'Mais dois assentos');
    perform public.receber_pedido('va-puf', '{"licencas":[{"item_id":"va-iuf","valor_total":1300}]}');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-uf' and assentos_totais = 15 and valor_mensal = 1300 and valor_moeda = 200$s$, 1);
  end $d$$q$);
