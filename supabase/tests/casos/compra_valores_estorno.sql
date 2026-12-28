\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'

\set compras '{"sub":"00000000-0000-0000-0000-000000000081","email":"cv-compras@x.test","role":"authenticated"}'

-- Revisão área 3 · valores da compra e estorno (migration 20270147). Dados desfeitos no fim.
insert into public.fornecedores (id, nome) values ('cv-forn', 'Revenda'), ('cv-forn2', 'Outra revenda');
insert into public.licencas_software (id, nome, fornecedor, data_renovacao, assentos_totais, valor_mensal, forma_cobranca,
                                      tipo_cobranca, preco_por_assento, valor_assento, dia_vencimento, colaboradores_ids) values
  ('cv-plano', 'Plano fechado', 'MS', '2027-01-28', 5, 1000, 'propria', 'mensal', false, null, 28, '[]');
insert into public.licencas_software (id, nome, fornecedor, data_renovacao, assentos_totais, valor_mensal, forma_cobranca,
                                      tipo_cobranca, preco_por_assento, valor_assento, dia_vencimento, colaboradores_ids) values
  ('cv-assento', 'Três assentos por 100', 'MS', '2027-01-28', 3, 100, 'propria', 'mensal', true, 33.33, 28, '[]');
insert into public.pedidos_compra (id, titulo, categoria, area, solicitante_id) values
  ('cv-pm', 'Mais três assentos', 'software', 'TI', 'emp-sup'),
  ('cv-pt', 'Três visitas por 100', 'software', 'TI', 'emp-sup'),
  ('cv-pk', 'Dez kits', 'hardware', 'TI', 'emp-sup'),
  ('cv-pf', 'Plano em duas entregas', 'software', 'TI', 'emp-sup'),
  ('cv-pr', 'Rascunho', 'software', 'TI', 'emp-sup');
insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem) values ('cv-ir', 'cv-pr', 'servico', 'Rascunho', 1, 10, 1);
insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem, licenca_id, licenca_cobranca, licenca_preco_assento) values
  ('cv-it', 'cv-pt', 'servico', 'Visitas', 3, 40, 1, null, null, null),
  ('cv-ik', 'cv-pk', 'equipamento', 'Kit teclado e mouse', 10, 200, 1, null, null, null),
  ('cv-if', 'cv-pf', 'licenca', 'Plano fechado', 5, 300, 1, 'cv-plano', 'mensal', false),
  ('cv-im', 'cv-pm', 'licenca', 'Três assentos por 100', 3, 33.33, 1, 'cv-assento', 'mensal', true);
insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao)
  values ('cv-emp-compras', 'CV81', 'Compras CV', 'cv-compras@x.test', 'Comprador', 'dep-1', 'ativo', 'compras', '2026-01-01');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000081', 'cv-compras@x.test');
insert into public.pedidos_compra (id, titulo, categoria, area, solicitante_id) values
  ('cv-pb', 'Sem opção, estimado 50', 'software', 'TI', 'emp-sup'),
  ('cv-pn', 'Frete e desconto', 'hardware', 'TI', 'emp-sup'),
  ('cv-pa', 'Acessório com frete', 'hardware', 'TI', 'emp-sup'),
  ('cv-pl', 'Licença em duas entregas', 'software', 'TI', 'emp-sup');
insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem, licenca_cobranca, licenca_preco_assento) values
  ('cv-ib', 'cv-pb', 'servico', 'Consultoria', 1, 50, 1, null, null),
  ('cv-in', 'cv-pn', 'equipamento', 'Notebook', 2, 1001.28, 1, null, null),
  ('cv-ia', 'cv-pa', 'acessorio', 'Cabo HDMI', 5, 20, 1, null, null),
  ('cv-il', 'cv-pl', 'licenca', 'Editor CV', 3, 33.33, 1, 'mensal', true);

select set_config('app.operacao_pedido', 'sim', false);
set session_replication_role = replica;
update public.pedidos_compra set status = 'aprovado' where id = 'cv-pb';
update public.pedidos_compra set status = 'comprado', data_compra = '2026-12-01', vencimento = '2026-12-10', compra_frete = 50, compra_desconto = 30 where id = 'cv-pn';
update public.pedidos_compra set status = 'comprado', data_compra = '2026-12-01', vencimento = '2026-12-10', compra_frete = 1.12 where id = 'cv-pa';
update public.pedidos_compra set status = 'comprado', fornecedor_id = 'cv-forn', data_compra = '2026-12-01', vencimento = '2026-12-10' where id = 'cv-pl';
update public.pedido_itens set valor_total_pago = 2002.55 where id = 'cv-in';
update public.pedido_itens set valor_total_pago = 100 where id in ('cv-il', 'cv-im');
update public.pedidos_compra set status = 'comprado', fornecedor_id = 'cv-forn', data_compra = '2026-12-01', vencimento = '2026-12-10' where id = 'cv-pm';
-- Gestor de quem pediu é o colaborador: vê o total fechado; no outro pedido ele só pediu
update public.pedidos_compra set gestor_id = 'emp-colab' where id = 'cv-pl';
update public.pedidos_compra set solicitante_id = 'emp-colab', gestor_id = null where id = 'cv-pn';
-- A outra empresa entra por último: com 2 empresas, gravação sem empresa definida falha
insert into public.empresas (id, conta_id, nome) select 'emp-cv9', conta_id, 'Empresa valores' from public.empresas where id = 'emp-0001';
insert into public.pedidos_compra (id, empresa_id, codigo, titulo, categoria, area, status, solicitante_id)
  values ('cv-p9', 'emp-cv9', 'PC-CV-9', 'De outra empresa', 'software', 'TI', 'comprado', 'emp-sup');
update public.pedidos_compra set status = 'aprovado', fornecedor_id = 'cv-forn' where id = 'cv-pt';
update public.pedidos_compra set status = 'comprado', fornecedor_id = 'cv-forn', data_compra = '2026-12-01', vencimento = '2026-12-10' where id in ('cv-pk', 'cv-pf');
insert into public.pedido_cotacoes (id, empresa_id, pedido_id, item_id, valor, criado_por, fornecedor_id, vencedora)
  values ('cv-op', 'emp-0001', 'cv-pt', 'cv-it', 40, 'emp-sup', 'cv-forn', true);
set session_replication_role = origin;
select set_config('app.operacao_pedido', '', false);

-- CV: registra a compra de cv-pt com 3 x 33,33 e o total informado, frete 10
create or replace function harness.cv_comprar(p_total text default '100') returns void language plpgsql as $f$
begin
  perform public.registrar_compra_pedido('cv-pt', jsonb_build_object('data_compra', '2026-12-01', 'vencimento', '2026-12-10',
    'fornecedor_id', 'cv-forn2', 'motivo_troca', 'preço menor', 'numero_nf', 'NF-1', 'frete', 10,
    'itens', jsonb_build_array(jsonb_build_object('id', 'cv-it', 'valor_unitario', 33.33, 'valor_total', p_total))));
end $f$;
grant execute on function harness.cv_comprar(text) to authenticated;

select harness.rodar('compra_valores', 'CV1 total do item: 100 em 3 unidades fica 100 (não 99,99)', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform harness.cv_comprar();
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'cv-it' and valor_unitario = 33.33 and valor_total_pago = 100$s$, 1);
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'cv-pt' and valor_final = 110$s$, 1);
    perform harness.espera($s$select 1 from public.faturas where pedido_id = 'cv-pt' and valor = 110$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV2 total do item que não confere com o unitário é recusado', 'erro: O total de "Visitas" não confere com o valor unitário', :'admin', 'authenticated',
  $q$select harness.cv_comprar('120')$q$);
select harness.rodar('compra_valores', 'CV3 total do item "NaN" é recusado', 'erro: O total de "Visitas" não confere com o valor unitário', :'admin', 'authenticated',
  $q$select harness.cv_comprar('NaN')$q$);
select harness.rodar('compra_valores', 'CV4 total do item não é gravado direto na tabela', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform harness.cv_comprar();
    begin
      update public.pedido_itens set valor_total_pago = 1 where id = 'cv-it';
    exception when others then null;
    end;
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'cv-it' and valor_total_pago = 100$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV5 desfazer a compra: volta para Aprovado, cancela o gasto, limpa a compra e dá para comprar de novo', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform harness.cv_comprar();
    perform public.estornar_compra_pedido('cv-pt', 'valor digitado errado');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'cv-pt' and status = 'aprovado' and valor_final is null and fatura_id is null
      and numero_nf is null and data_compra is null and vencimento is null and compra_frete is null and fornecedor_id = 'cv-forn'$s$, 1);
    perform harness.espera($s$select 1 from public.faturas where pedido_id = 'cv-pt' and status = 'cancelada'$s$, 1);
    perform harness.espera($s$select 1 from public.faturas where pedido_id = 'cv-pt' and status <> 'cancelada'$s$, 0);
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'cv-it' and valor_unitario = 40 and valor_total_pago is null$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_eventos where pedido_id = 'cv-pt' and de = 'comprado' and para = 'aprovado' and motivo = 'Compra desfeita: valor digitado errado'$s$, 1);
    perform harness.cv_comprar();
    perform harness.espera($s$select 1 from public.faturas where pedido_id = 'cv-pt' and status = 'a_pagar' and valor = 110$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV6 desfazer e cancelar o pedido, mesmo com o gasto já cancelado à mão', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform harness.cv_comprar();
    update public.faturas set status = 'cancelada' where pedido_id = 'cv-pt';
    perform public.estornar_compra_pedido('cv-pt', 'compra não vai acontecer', 'cancelado');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'cv-pt' and status = 'cancelado' and valor_final is null and motivo = 'compra não vai acontecer'$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV7 suporte da T.I. não desfaz compra', 'bloqueado', :'sup', 'authenticated',
  $q$select public.estornar_compra_pedido('cv-pk', 'não deveria')$q$);
select harness.rodar('compra_valores', 'CV8 colaborador não desfaz compra', 'bloqueado', :'colab', 'authenticated',
  $q$select public.estornar_compra_pedido('cv-pk', 'não deveria')$q$);
select harness.rodar('compra_valores', 'CV9 desfazer pede o motivo', 'erro: Explique por que a compra está sendo desfeita (de 5 a 300 caracteres)', :'admin', 'authenticated',
  $q$select public.estornar_compra_pedido('cv-pk', 'x')$q$);
select harness.rodar('compra_valores', 'CV10 depois de receber, a compra não é desfeita', 'erro: Já houve recebimento neste pedido: a compra não pode ser desfeita', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pf', '{"itens_recebimento":[{"item_id":"cv-if","quantidade":3}],"licencas":[{"item_id":"cv-if","valor_total":1300}]}');
    perform public.estornar_compra_pedido('cv-pf', 'tarde demais');
  end $x$$q$);
select harness.rodar('compra_valores', 'CV11 licença nova de 100 em 3 assentos, entregue em 2 + 1, fica 100 (não 99,99)', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pl', '{"itens_recebimento":[{"item_id":"cv-il","quantidade":2}],"licencas":[{"item_id":"cv-il","valor_total":66.66}]}');
    perform public.receber_pedido('cv-pl', '{"itens_recebimento":[{"item_id":"cv-il","quantidade":1}]}');
    perform harness.espera($s$select 1 from public.licencas_software where pedido_id = 'cv-pl' and assentos_totais = 3 and valor_mensal = 100$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV12 10 kits de 200 sem valor informado: 20 patrimônios de 100 somam 2.000', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pk', jsonb_build_object('ativos',
      (select jsonb_agg(jsonb_build_object('item_id', 'cv-ik', 'tag', 'CV-' || n, 'nome', 'Teclado ou mouse')) from generate_series(1, 20) n)));
    perform harness.espera($s$select 1 from public.ativos where pedido_id = 'cv-pk' and (fiscal ->> 'valorCompra')::numeric = 100$s$, 20);
    perform harness.espera($s$select 1 from (select sum((fiscal ->> 'valorCompra')::numeric) s from public.ativos where pedido_id = 'cv-pk') t where s = 2000$s$, 1);
  end $x$$q$);

select harness.rodar('compra_valores', 'CV13 total do item gravado por fora e ignorado mesmo com o pedido em aberto', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    update public.pedido_itens set valor_total_pago = 1 where id = 'cv-ir';
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'cv-ir' and valor_total_pago is null$s$, 1);
  end $x$$q$);

select harness.rodar('compra_valores', 'CV14 frete 50 e desconto 30 sem valor informado: 1.011,28 + 1.011,27', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pn', '{"ativos":[{"item_id":"cv-in","tag":"CV-N1","serial_number":"CVS1"},{"item_id":"cv-in","tag":"CV-N2","serial_number":"CVS2"}]}');
    perform harness.espera($s$select 1 from public.ativos where tag = 'CV-N1' and (fiscal ->> 'valorCompra')::numeric = 1011.28$s$, 1);
    perform harness.espera($s$select 1 from public.ativos where tag = 'CV-N2' and (fiscal ->> 'valorCompra')::numeric = 1011.27$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV15 acessório entra no estoque com o frete (20,224), na criação', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pa', '{"criar_estoque":["cv-ia"],"itens_recebimento":[{"item_id":"cv-ia","quantidade":2}]}');
    perform harness.espera($s$select 1 from public.estoque_itens where nome = 'Cabo HDMI' and valor_unitario = 20.224$s$, 1);
    -- 2ª entrega: atualiza o item já criado com o mesmo custo
    perform public.receber_pedido('cv-pa');
    perform harness.espera($s$select 1 from public.estoque_itens where nome = 'Cabo HDMI' and valor_unitario = 20.224$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV16 desfazer volta o valor de antes: estimado 50, comprado a 500, volta 50 e sem fornecedor', 'ok', :'compras', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_compra_pedido('cv-pb', '{"data_compra":"2026-12-01","vencimento":"2026-12-10","fornecedor_id":"cv-forn2","itens":[{"id":"cv-ib","valor_unitario":500}]}');
    perform public.estornar_compra_pedido('cv-pb', 'valor digitado errado');
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'cv-ib' and valor_unitario = 50 and valor_unitario_antes_compra is null$s$, 1);
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'cv-pb' and status = 'aprovado' and fornecedor_id is null$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV17 parcela paga: a compra não é desfeita', 'erro: Há gasto deste pedido marcado como pago: a T.I. precisa reabrir o pagamento antes', :'admin', 'authenticated',
  $q$do $x$ begin
    perform harness.cv_comprar();
    update public.faturas set status = 'paga', pago_em = '2026-12-10', valor_pago = valor where pedido_id = 'cv-pt';
    perform public.estornar_compra_pedido('cv-pt', 'já estava paga');
  end $x$$q$);
select harness.rodar('compra_valores', 'CV18 pedido de outra empresa: não desfaz', 'bloqueado', :'admin', 'authenticated',
  $q$select public.estornar_compra_pedido('cv-p9', 'de outra empresa')$q$);
select harness.rodar('compra_valores', 'CV19 entrega só com divergência: a compra não é desfeita', 'erro: Já houve recebimento neste pedido: a compra não pode ser desfeita', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pk', '{"itens_recebimento":[{"item_id":"cv-ik","quantidade":0,"divergencia":"caixa vazia"}]}');
    perform public.estornar_compra_pedido('cv-pk', 'veio errado');
  end $x$$q$);
select harness.rodar('compra_valores', 'CV20 motivo com mais de 300 caracteres é recusado', 'erro: Explique por que a compra está sendo desfeita (de 5 a 300 caracteres)', :'admin', 'authenticated',
  $q$select public.estornar_compra_pedido('cv-pk', repeat('a', 301))$q$);
select harness.rodar('compra_valores', 'CV21 o gestor vê o total fechado do item (100)', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.pedidos_visiveis() v, jsonb_array_elements(v.itens) i
                               where v.id = 'cv-pl' and (i ->> 'valor_total_pago')::numeric = 100$s$, 1);
    perform harness.espera($s$select 1 from public.pedidos_visiveis() v, jsonb_array_elements(v.itens) i
                               where v.id = 'cv-pn' and i ->> 'valor_total_pago' is null$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV22 o custo dos itens não é chamado direto pelo usuário', 'bloqueado', :'admin', 'authenticated',
  $q$select * from public.custo_itens_pedido('cv-pn')$q$);

select harness.rodar('compra_valores', 'CV23 licença existente por assento: 100 + 100 = 200 (não 199,98), inclusive em duas entregas', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pm', '{"itens_recebimento":[{"item_id":"cv-im","quantidade":2}]}');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'cv-assento' and assentos_totais = 5 and valor_mensal = 166.67$s$, 1);
    perform public.receber_pedido('cv-pm', '{"itens_recebimento":[{"item_id":"cv-im","quantidade":1}]}');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'cv-assento' and assentos_totais = 6 and valor_mensal = 200$s$, 1);
  end $x$$q$);

-- Limpeza
set session_replication_role = replica;
delete from public.pedidos_compra where id = 'cv-p9';
delete from public.pedido_eventos where pedido_id = 'cv-p9';
do $$
declare t text;
begin
  for t in select c.table_name from information_schema.columns c
            join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
           where c.table_schema = 'public' and c.column_name = 'empresa_id' and c.table_name <> 'empresas' loop
    execute format('delete from public.%I where empresa_id = %L', t, 'emp-cv9');
  end loop;
end $$;
set session_replication_role = origin;
delete from public.empresas where id = 'emp-cv9';
drop function harness.cv_comprar(text);
select set_config('app.operacao_pedido', 'sim', false);
delete from public.pedido_cotacoes where pedido_id like 'cv-%';
delete from public.pedido_itens where pedido_id like 'cv-%';
delete from public.pedido_eventos where pedido_id like 'cv-%';
delete from public.pedidos_compra where id like 'cv-%';
select set_config('app.operacao_pedido', '', false);
delete from public.licenca_eventos where licenca_id like 'cv-%';
delete from public.licencas_software where id like 'cv-%';
delete from public.fornecedores where id like 'cv-%';
delete from auth.users where id = '00000000-0000-0000-0000-000000000081';
delete from public.colaboradores where id = 'cv-emp-compras';
