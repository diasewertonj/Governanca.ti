\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'

-- Revisão área 3 · valores da compra e estorno (migration 20270147). Dados desfeitos no fim.
insert into public.fornecedores (id, nome) values ('cv-forn', 'Revenda'), ('cv-forn2', 'Outra revenda');
insert into public.licencas_software (id, nome, fornecedor, data_renovacao, assentos_totais, valor_mensal, forma_cobranca,
                                      tipo_cobranca, preco_por_assento, valor_assento, dia_vencimento, colaboradores_ids) values
  ('cv-plano', 'Plano fechado', 'MS', '2027-01-28', 5, 1000, 'propria', 'mensal', false, null, 28, '[]');
insert into public.pedidos_compra (id, titulo, categoria, area, solicitante_id) values
  ('cv-pt', 'Três visitas por 100', 'software', 'TI', 'emp-sup'),
  ('cv-pk', 'Dez kits', 'hardware', 'TI', 'emp-sup'),
  ('cv-pf', 'Plano em duas entregas', 'software', 'TI', 'emp-sup'),
  ('cv-pr', 'Rascunho', 'software', 'TI', 'emp-sup');
insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem) values ('cv-ir', 'cv-pr', 'servico', 'Rascunho', 1, 10, 1);
insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem, licenca_id, licenca_cobranca, licenca_preco_assento) values
  ('cv-it', 'cv-pt', 'servico', 'Visitas', 3, 40, 1, null, null, null),
  ('cv-ik', 'cv-pk', 'equipamento', 'Kit teclado e mouse', 10, 200, 1, null, null, null),
  ('cv-if', 'cv-pf', 'licenca', 'Plano fechado', 5, 300, 1, 'cv-plano', 'mensal', false);
select set_config('app.operacao_pedido', 'sim', false);
set session_replication_role = replica;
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
select harness.rodar('compra_valores', 'CV9 desfazer pede o motivo', 'erro: Explique por que a compra está sendo desfeita', :'admin', 'authenticated',
  $q$select public.estornar_compra_pedido('cv-pk', 'x')$q$);
select harness.rodar('compra_valores', 'CV10 depois de receber, a compra não é desfeita', 'erro: Já houve recebimento neste pedido: a compra não pode ser desfeita', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pf', '{"itens_recebimento":[{"item_id":"cv-if","quantidade":3}],"licencas":[{"item_id":"cv-if","valor_total":1300}]}');
    perform public.estornar_compra_pedido('cv-pf', 'tarde demais');
  end $x$$q$);
select harness.rodar('compra_valores', 'CV11 plano 1.000 + 300 em duas entregas termina em 1.300 (não 1.600)', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pf', '{"itens_recebimento":[{"item_id":"cv-if","quantidade":3}],"licencas":[{"item_id":"cv-if","valor_total":1300}]}');
    perform public.receber_pedido('cv-pf', '{"itens_recebimento":[{"item_id":"cv-if","quantidade":2}],"licencas":[{"item_id":"cv-if","valor_total":1300}]}');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'cv-plano' and assentos_totais = 10 and valor_mensal = 1300$s$, 1);
  end $x$$q$);
select harness.rodar('compra_valores', 'CV12 10 kits de 200: 20 patrimônios de 100 somam 2.000 no inventário', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cv-pk', jsonb_build_object('ativos',
      (select jsonb_agg(jsonb_build_object('item_id', 'cv-ik', 'tag', 'CV-' || n, 'nome', 'Teclado ou mouse', 'valor_compra', 100)) from generate_series(1, 20) n)));
    perform harness.espera($s$select 1 from public.ativos where pedido_id = 'cv-pk'$s$, 20);
    perform harness.espera($s$select 1 from (select sum((fiscal ->> 'valorCompra')::numeric) s from public.ativos where pedido_id = 'cv-pk') t where s = 2000$s$, 1);
  end $x$$q$);

select harness.rodar('compra_valores', 'CV13 total do item gravado por fora e ignorado mesmo com o pedido em aberto', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    update public.pedido_itens set valor_total_pago = 1 where id = 'cv-ir';
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'cv-ir' and valor_total_pago is null$s$, 1);
  end $x$$q$);

-- Limpeza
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
