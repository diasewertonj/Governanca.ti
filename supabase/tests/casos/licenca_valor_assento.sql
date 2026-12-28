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

-- V3 em diante: a preparação (dono do banco) roda dentro do próprio cenário e é desfeita junto com ele.
-- Depois dela o cenário segue como o administrador (papel authenticated).
create function pg_temp.como_admin() returns void language sql as $f$
  select set_config('app.operacao_pedido', '', true),
         set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}', true);
$f$;

-- Licença por assento ou fechada + pedido de +p_qtd assentos já comprado, com vencimento em p_dias
create function pg_temp.compra(p_id text, p_por_assento boolean, p_moeda text, p_dias integer, p_qtd integer default 3) returns void language plpgsql as $f$
begin
  perform set_config('app.empresa', 'emp-0001', true);
  insert into public.fornecedores (id, nome) values ('va-forn-' || p_id, 'Revenda ' || p_id);
  insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, tipo_cobranca, preco_por_assento, valor_assento, moeda, valor_moeda, data_renovacao, dia_vencimento)
    values ('lic-' || p_id, 'Assento ' || p_id, 'MS', 10, 1000, 'propria', 'mensal', p_por_assento, case when p_por_assento then 100 end,
            p_moeda, case when p_moeda <> 'BRL' then 200 end, current_date + 400, 1);
  insert into public.pedidos_compra (id, titulo, categoria, area, solicitante_id) values ('pc-' || p_id, 'Mais 3 assentos', 'software', 'TI', 'emp-sup');
  insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem, licenca_id)
    values ('pi-' || p_id, 'pc-' || p_id, 'licenca', 'Mais assentos', p_qtd, 100, 1, 'lic-' || p_id);
  perform set_config('app.operacao_pedido', 'sim', true);
  update public.pedidos_compra set status = 'comprado', fornecedor_id = 'va-forn-' || p_id, data_compra = current_date, vencimento = current_date + p_dias, numero_nf = 'NF-' || p_id where id = 'pc-' || p_id;
  if p_moeda <> 'BRL' then
    update public.configuracoes_empresa set premissas_financeiras = jsonb_set(coalesce(premissas_financeiras, '{}'::jsonb), '{cambio}', '{"USD": 6}'::jsonb)
     where empresa_id = 'emp-0001';
  end if;
end $f$;

select harness.rodar('valor_assento', 'V3 renovar e receber +3 assentos: total = preço novo x assentos', 'ok', '', null,
  $q$do $d$
  begin
    perform pg_temp.compra('va-c', true, 'BRL', 10);
    perform pg_temp.como_admin();
    set local role authenticated;
    update public.licencas_software set valor_mensal = 1200 where id = 'lic-va-c';
    perform public.receber_pedido('pc-va-c');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-c' and assentos_totais = 13 and valor_assento = 120 and valor_mensal = 1560$s$, 1);
  end $d$$q$);
select harness.rodar('valor_assento', 'V4 por assento em moeda estrangeira: assento em reais acertado e fatura = valor na moeda x câmbio', 'ok', '', null,
  $q$do $d$
  declare v numeric;
  begin
    update public.configuracoes_empresa set premissas_financeiras = jsonb_set(coalesce(premissas_financeiras, '{}'::jsonb), '{cambio}', '{"USD": 6}'::jsonb)
     where empresa_id = 'emp-0001';
    perform pg_temp.como_admin();
    set local role authenticated;
    insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, tipo_cobranca, preco_por_assento, valor_assento, moeda, valor_moeda, data_renovacao, dia_vencimento, empresa_id)
    values ('lic-va-m', 'Assento em dólar', 'MS', 10, 1000, 'propria', 'mensal', true, 100, 'USD', 200, current_date + 400, 1, public.empresa_atual());
    update public.licencas_software set valor_mensal = 1200, valor_moeda = 240 where id = 'lic-va-m';
    perform public.gerar_faturas_previstas(null);
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-m' and valor_assento = 120$s$, 1);
    select valor into v from public.faturas where licenca_id = 'lic-va-m' and competencia = date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
    if v is distinct from 1440 then raise exception 'fatura: % (esperado 1440)', v; end if;
  end $d$$q$);

select harness.rodar('valor_assento', 'V5 dólar por assento: ajustar +2 e receber +3 levam o valor na moeda junto; meses cobertos pela compra ficam como antes', 'ok', '', null,
  $q$do $d$
  declare
    v_prox date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date;
    v_desde date;
    v numeric; m numeric;
  begin
    perform pg_temp.compra('va-us', true, 'USD', 40);
    perform pg_temp.como_admin();
    set local role authenticated;
    perform public.ajustar_assentos_licenca('lic-va-us', 12, 1200, 'Mais dois assentos');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-us' and valor_moeda = 240 and valor_assento = 100$s$, 1);
    perform public.receber_pedido('pc-va-us');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-us' and assentos_totais = 15 and valor_mensal = 1500 and valor_moeda = 300$s$, 1);
    -- Custos da T.I. (recorrente_cobranca) usa o mesmo valor anterior das faturas
    perform harness.espera($s$select 1 from public.recorrente_cobranca() where origem = 'licenca' and id = 'lic-va-us' and valor_anterior = 1200 and valor_novo_desde is not null$s$, 1);
    select valor_novo_desde into v_desde from public.licencas_software where id = 'lic-va-us';
    perform public.gerar_faturas_previstas(v_prox);
    perform public.gerar_faturas_previstas(v_desde);
    select valor, valor_moeda into v, m from public.faturas where licenca_id = 'lic-va-us' and competencia = v_prox;
    if v is distinct from 1440 or m is distinct from 240 then raise exception 'mês coberto: % / % (esperado 1440 / 240)', v, m; end if;
    select valor, valor_moeda into v, m from public.faturas where licenca_id = 'lic-va-us' and competencia = v_desde;
    if v is distinct from 1800 or m is distinct from 300 then raise exception 'depois da compra: % / % (esperado 1800 / 300)', v, m; end if;
  end $d$$q$);

select harness.rodar('valor_assento', 'V6 dólar valor fechado: o valor na moeda não muda sozinho', 'ok', '', null,
  $q$do $d$
  begin
    perform pg_temp.compra('va-uf', false, 'USD', 40);
    perform pg_temp.como_admin();
    set local role authenticated;
    perform public.ajustar_assentos_licenca('lic-va-uf', 12, 1000, 'Mais dois assentos');
    perform public.receber_pedido('pc-va-uf', '{"licencas":[{"item_id":"pi-va-uf","valor_total":1300}]}');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-uf' and assentos_totais = 15 and valor_mensal = 1300 and valor_moeda = 200$s$, 1);
  end $d$$q$);

-- Fatura do mês coberto: valor, valor na moeda e o valor anterior da licença
create function pg_temp.coberta(p_lic text, p_anterior numeric, p_valor numeric, p_moeda numeric) returns void language plpgsql as $f$
declare
  v_comp date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date;
  a numeric; v numeric; m numeric;
begin
  select valor_anterior into a from public.licencas_software where id = p_lic;
  select valor, valor_moeda into v, m from public.faturas where licenca_id = p_lic and competencia = v_comp;
  if a is distinct from p_anterior or v is distinct from p_valor or m is distinct from p_moeda then
    raise exception '%: anterior %, fatura % / % (esperado %, % / %)', p_lic, a, v, m, p_anterior, p_valor, p_moeda;
  end if;
end $f$;

select harness.rodar('valor_assento', 'V7 ajuste depois da compra: a fatura coberta anda pela diferença, para mais e para menos (reais)', 'ok', '', null,
  $q$do $d$
  begin
    perform pg_temp.compra('va-7', true, 'BRL', 40, 5);
    perform pg_temp.como_admin();
    set local role authenticated;
    perform public.receber_pedido('pc-va-7');
    perform public.gerar_faturas_previstas((date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date);
    perform pg_temp.coberta('lic-va-7', 1000, 1000, null);
    perform public.ajustar_assentos_licenca('lic-va-7', 16, 1600, 'Mais um assento');
    perform pg_temp.coberta('lic-va-7', 1100, 1100, null);
    perform public.ajustar_assentos_licenca('lic-va-7', 8, 800, 'Menos assentos');
    perform pg_temp.coberta('lic-va-7', 300, 300, null);
  end $d$$q$);

select harness.rodar('valor_assento', 'V7b o mesmo em dólar por assento', 'ok', '', null,
  $q$do $d$
  begin
    perform pg_temp.compra('va-7u', true, 'USD', 40, 5);
    perform pg_temp.como_admin();
    set local role authenticated;
    perform public.receber_pedido('pc-va-7u');
    perform public.gerar_faturas_previstas((date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date);
    perform pg_temp.coberta('lic-va-7u', 1000, 1200, 200);
    perform public.ajustar_assentos_licenca('lic-va-7u', 16, 1600, 'Mais um assento');
    perform pg_temp.coberta('lic-va-7u', 1100, 1320, 220);
    perform public.ajustar_assentos_licenca('lic-va-7u', 8, 800, 'Menos assentos');
    perform pg_temp.coberta('lic-va-7u', 300, 360, 60);
  end $d$$q$);

select harness.rodar('valor_assento', 'V8 entrega em 2 vezes da mesma compra: o valor anterior não muda (reais e dólar)', 'ok', '', null,
  $q$do $d$
  declare x record;
  begin
    perform pg_temp.compra('va-8', true, 'BRL', 40, 5);
    perform pg_temp.compra('va-8u', true, 'USD', 40, 5);
    perform pg_temp.como_admin();
    set local role authenticated;
    for x in select * from (values ('va-8', 1000::numeric, null::numeric), ('va-8u', 1200, 200)) as c(id, valor, moeda) loop
      perform public.receber_pedido('pc-' || x.id, jsonb_build_object('itens_recebimento', jsonb_build_array(jsonb_build_object('item_id', 'pi-' || x.id, 'quantidade', 2))));
      perform public.gerar_faturas_previstas((date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date);
      perform pg_temp.coberta('lic-' || x.id, 1000, x.valor, x.moeda);
      perform public.receber_pedido('pc-' || x.id, jsonb_build_object('itens_recebimento', jsonb_build_array(jsonb_build_object('item_id', 'pi-' || x.id, 'quantidade', 3))));
      perform harness.espera(format('select 1 from public.licencas_software where id = %L and assentos_totais = 15 and valor_mensal = 1500', 'lic-' || x.id), 1);
      perform pg_temp.coberta('lic-' || x.id, 1000, x.valor, x.moeda);
    end loop;
  end $d$$q$);

select harness.rodar('valor_assento', 'V9 valor mudado fora do recebimento: o anterior anda junto e só sai quando já não vale', 'ok', '', null,
  $q$do $d$
  declare v_prox date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '2 month')::date;
  begin
    perform set_config('app.empresa', 'emp-0001', true);
    insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, tipo_cobranca, preco_por_assento, data_renovacao, dia_vencimento, valor_anterior, valor_novo_desde)
    values ('lic-va-1', 'Segue valendo', 'MS', 10, 1500, 'propria', 'mensal', false, current_date + 400, 1, 1000, v_prox),
           ('lic-va-2', 'Total caiu',   'MS', 10, 1500, 'propria', 'mensal', false, current_date + 400, 1, 1000, v_prox),
           ('lic-va-3', 'Meses passaram', 'MS', 10, 1500, 'propria', 'mensal', false, current_date + 400, 1, 1000, '2020-01-01'),
           ('lic-va-4', 'Anual renovada', 'MS', 10, 1500, 'propria', 'anual', false, current_date + 30, 1, 1000, v_prox),
           ('lic-va-5', 'Sem anterior', 'MS', 10, 1500, 'propria', 'mensal', false, current_date + 400, 1, null, v_prox);
    perform pg_temp.como_admin();
    set local role authenticated;
    perform public.gerar_faturas_previstas((date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date);
    update public.licencas_software set valor_mensal = 1600 where id in ('lic-va-1', 'lic-va-3', 'lic-va-5');
    -- Sem valor anterior: continua sem, e a fatura do mês coberto não é zerada
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-5' and valor_anterior is null$s$, 1);
    perform harness.espera($s$select 1 from public.faturas where licenca_id = 'lic-va-5' and competencia = (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date and valor = 1600$s$, 1);
    update public.licencas_software set valor_mensal = 900 where id = 'lic-va-2';
    update public.licencas_software set valor_mensal = 1600, data_renovacao = current_date + 395 where id = 'lic-va-4';
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-1' and valor_anterior = 1100 and valor_novo_desde is not null$s$, 1);
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-2' and valor_anterior = 400 and valor_novo_desde is not null$s$, 1);
    perform harness.espera($s$select 1 from public.licencas_software where id in ('lic-va-3', 'lic-va-4') and valor_anterior is null and valor_novo_desde is null$s$, 2);
  end $d$$q$);
