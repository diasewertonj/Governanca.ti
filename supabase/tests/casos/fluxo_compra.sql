\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set compras '{"sub":"00000000-0000-0000-0000-000000000008","email":"compras-fc@x.test","role":"authenticated"}'

-- Dados do arquivo (desfeitos no fim). emp-colab é gestor de emp-outro (quem pede).
-- Itens de pedido já aprovado entram com app.operacao_pedido ligado (proteção de detalhe).
insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao)
  values ('emp-fc-compras', 'MFC9', 'Compras FC', 'compras-fc@x.test', 'Comprador', 'dep-1', 'ativo', 'compras', '2026-01-01');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000008', 'compras-fc@x.test'),
  ('00000000-0000-0000-0000-000000000009', 'outro@x.test');
update public.colaboradores set gestor_id = 'emp-colab' where id = 'emp-outro';
insert into public.fornecedores (id, nome) values ('for-fc1', 'Loja FC1');
insert into public.estoque_itens (id, nome, tipo, quantidade) values ('est-fc1', 'Cabo HDMI FC', 'cabo', 0);
select set_config('app.operacao_pedido', 'sim', false);
insert into public.pedidos_compra (id, titulo, justificativa, categoria, area, status, tipo_pedido, solicitante_id) values
  ('pfc-1', 'Notebooks', 'Equipe nova', 'hardware', 'TI', 'em_cotacao', 'ti', 'emp-outro'),
  ('pfc-2', 'Cadeira', 'Posto novo', 'hardware', 'TI', 'em_cotacao', 'ti', 'emp-outro'),
  ('pfc-3', 'Mouses', 'Reposição', 'hardware', 'TI', 'aprovado', 'ti', 'emp-outro'),
  ('pfc-6', 'Cabos', 'Reposição', 'hardware', 'TI', 'aprovado', 'ti', 'emp-outro');
insert into public.pedido_itens (id, pedido_id, tipo, descricao, categoria_ativo, quantidade, ordem, valor_unitario, estoque_item_id) values
  ('pfc-i1', 'pfc-1', 'equipamento', 'Notebook', 'hardware', 2, 1, null, null),
  ('pfc-i2', 'pfc-2', 'acessorio', 'Cadeira', null, 1, 1, null, null),
  ('pfc-i3', 'pfc-3', 'equipamento', 'Mouse sem fio', 'periferico', 2, 1, 100, null),
  ('pfc-i6', 'pfc-6', 'acessorio', 'Cabo HDMI', null, 4, 1, 25, 'est-fc1');
insert into public.pedido_cotacoes (id, pedido_id, item_id, fornecedor_id, marca, modelo, valor, vencedora) values
  ('pfc-c1', 'pfc-1', 'pfc-i1', 'for-fc1', 'MarcaA', 'A1', 3000, true),
  ('pfc-c2', 'pfc-1', 'pfc-i1', 'for-fc1', 'MarcaB', 'B2', 2800, false);
select set_config('app.operacao_pedido', '', false);

-- Quem pode aprovar ----------------------------------------------------------------------------
select harness.rodar('fluxo_compra', 'F1 pessoas_para_aprovacao só lista quem pode aprovar', 'ok', :'compras', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.pessoas_para_aprovacao() where id in ('emp-admin', 'emp-fc-compras', 'emp-colab')$s$, 3);
    perform harness.espera($s$select 1 from public.pessoas_para_aprovacao() where id in ('emp-sup', 'emp-outro', 'emp-rh')$s$, 0);
  end $x$$q$);
select harness.rodar('fluxo_compra', 'F2 aprovador que não pode aprovar é recusado', 'erro: Quem aprovou precisa ser o gestor de quem pediu, Compras ou o administrador da T.I.', :'admin', 'authenticated',
  $q$select public.aprovar_pedido('pfc-1', 'emp-sup', 'pessoalmente')$q$);
select harness.rodar('fluxo_compra', 'F3 troca a opção escolhida na aprovação', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.aprovar_pedido('pfc-1', 'emp-colab', 'email', null, '{"pfc-i1":"pfc-c2"}');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-1' and status = 'aprovado'
      and aprovador_id = 'emp-colab' and cotacao_reaberta = false$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'pfc-i1' and marca = 'MarcaB'
      and modelo = 'B2' and valor_unitario = 2800$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_cotacoes where id = 'pfc-c2' and vencedora$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_cotacoes where id = 'pfc-c1' and vencedora$s$, 0);
  end $x$$q$);
select harness.rodar('fluxo_compra', 'F3b opção escolhida de outro item é recusada', 'erro: A opção escolhida não é deste item do pedido', :'admin', 'authenticated',
  $q$select public.aprovar_pedido('pfc-1', 'emp-colab', 'email', null, '{"pfc-i2":"pfc-c2"}')$q$);

-- Devolver --------------------------------------------------------------------------------------
select harness.rodar('fluxo_compra', 'F4 devolver com cotação pronta reabre a cotação', 'ok', :'compras', 'authenticated',
  $q$do $x$ begin
    perform public.mudar_status_pedido('pfc-1', 'devolver', 'Trocar a opção escolhida');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-1' and status = 'em_cotacao'
      and cotacao_reaberta = true and motivo = 'Trocar a opção escolhida' and aprovador_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_eventos where pedido_id = 'pfc-1'
      and de = 'em_cotacao' and para = 'em_cotacao' and motivo = 'Trocar a opção escolhida'$s$, 1);
  end $x$$q$);
select harness.rodar('fluxo_compra', 'F4b salvar a cotação desliga cotacao_reaberta; ligar direto é recusado', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    begin
      update public.pedidos_compra set cotacao_reaberta = true where id = 'pfc-1';
      raise exception 'ligou cotacao_reaberta direto';
    exception when sqlstate '23514' then
      if sqlerrm not like '%gravados pelas ações%' then raise; end if;
    end;
    perform set_config('app.operacao_pedido', 'sim', true);
    update public.pedidos_compra set cotacao_reaberta = true where id = 'pfc-1';
    perform set_config('app.operacao_pedido', '', true);
    update public.pedidos_compra set cotacao_reaberta = false where id = 'pfc-1';
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-1' and cotacao_reaberta = false$s$, 1);
  end $x$$q$);
select harness.rodar('fluxo_compra', 'F5 devolver sem cotação vai para recusado; enviar limpa a reabertura', 'ok', :'compras', 'authenticated',
  $q$do $x$ begin
    perform public.mudar_status_pedido('pfc-2', 'devolver', 'Faltou justificativa melhor');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-2' and status = 'recusado'
      and cotacao_reaberta = false$s$, 1);
    perform set_config('app.operacao_pedido', 'sim', true);
    update public.pedidos_compra set cotacao_reaberta = true where id = 'pfc-2';
    perform set_config('app.operacao_pedido', '', true);
    perform public.mudar_status_pedido('pfc-2', 'enviar');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-2' and status = 'em_cotacao'
      and cotacao_reaberta = false$s$, 1);
  end $x$$q$);

-- Compra com frete, desconto e parcelas ----------------------------------------------------------
select harness.rodar('fluxo_compra', 'F6 compra com frete/desconto gera 3 parcelas somando o total', 'ok', :'compras', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_compra_pedido('pfc-3',
      '{"loja":"Loja FC","data_compra":"2026-11-10","vencimento":"2026-12-10","frete":30,"desconto":10,"parcelas":3,
        "itens":[{"id":"pfc-i3","valor_unitario":100}]}');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-3' and status = 'comprado'
      and valor_final = 220 and compra_frete = 30 and compra_desconto = 10 and compra_parcelas = 3$s$, 1);
    perform harness.espera($s$select 1 from public.faturas where pedido_id = 'pfc-3'$s$, 3);
    perform harness.espera($s$select 1 from public.faturas where pedido_id = 'pfc-3'
      group by pedido_id having sum(valor) = 220$s$, 1);
    perform harness.espera($s$select 1 from public.faturas where pedido_id = 'pfc-3' and valor = 73.33
      and vencimento in ('2026-12-10', '2027-01-10') and observacoes like '%parcela %/3%'$s$, 2);
    perform harness.espera($s$select 1 from public.faturas f join public.pedidos_compra p on p.fatura_id = f.id
      where p.id = 'pfc-3' and f.vencimento = '2026-12-10' and f.observacoes like '%parcela 1/3%'$s$, 1);
    perform harness.espera($s$select 1 from public.faturas where pedido_id = 'pfc-3' and valor = 73.34
      and vencimento = '2027-02-10' and observacoes like '%parcela 3/3%'$s$, 1);
  end $x$$q$);
select harness.rodar('fluxo_compra', 'F6b desconto maior que itens + frete é recusado', 'erro: O desconto não pode ser maior que os itens mais o frete', :'compras', 'authenticated',
  $q$select public.registrar_compra_pedido('pfc-3',
    '{"loja":"Loja FC","data_compra":"2026-11-10","vencimento":"2026-12-10","frete":30,"desconto":999,"parcelas":1,
      "itens":[{"id":"pfc-i3","valor_unitario":100}]}')$q$);

-- Recebimento parcial, destino, série vazia -------------------------------------------------------
select harness.rodar('fluxo_compra', 'F7 recebimento parcial mantém comprado; o segundo completa', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform set_config('app.operacao_pedido', 'sim', true);
    update public.pedidos_compra set status = 'comprado' where id = 'pfc-3';
    perform set_config('app.operacao_pedido', '', true);
    perform public.receber_pedido('pfc-3',
      '{"data_recebimento":"2026-12-01","observacao":"Primeira entrega","anexo":"pedidos/pfc-3/nota.pdf",
        "itens_recebimento":[{"item_id":"pfc-i3","quantidade":1,"divergencia":"veio 1 de 2"}],
        "ativos":[{"item_id":"pfc-i3","tag":"FC-001","nome":"Mouse sem fio","colaborador_id":"emp-colab"}]}');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-3' and status = 'comprado'
      and recebido_por = 'emp-admin' and recebido_em is not null
      and recebimento_obs = 'Primeira entrega' and recebimento_anexo = 'pedidos/pfc-3/nota.pdf'$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'pfc-i3'
      and quantidade_recebida = 1 and divergencia = 'veio 1 de 2'$s$, 1);
    -- mouse sem série: serial NULL (não inventa S/N-); destino nasce em uso com custódia
    perform harness.espera($s$select 1 from public.ativos where tag = 'FC-001' and serial_number is null
      and status = 'em_uso' and custodiante_id = 'emp-colab' and data_entrega_atual = '2026-12-01'$s$, 1);
    perform harness.espera($s$select 1 from public.historico_custodia h join public.ativos a on a.id = h.ativo_id
      where a.tag = 'FC-001' and h.colaborador_id = 'emp-colab' and h.colaborador_nome = 'Colab'
        and h.data_entrega = '2026-12-01' and h.data_devolucao is null$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_eventos where pedido_id = 'pfc-3'
      and de = 'comprado' and para = 'comprado' and motivo like '%Recebimento parcial%'
        and motivo like '%veio 1 de 2%'$s$, 1);
    -- segunda entrega, sem itens_recebimento: recebe o que falta e conclui
    perform public.receber_pedido('pfc-3',
      '{"ativos":[{"item_id":"pfc-i3","tag":"FC-002","nome":"Mouse sem fio"}]}');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-3' and status = 'recebido'$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'pfc-i3' and quantidade_recebida = 2$s$, 1);
    perform harness.espera($s$select 1 from public.ativos where tag = 'FC-002' and serial_number is null
      and status = 'disponivel' and custodiante_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_eventos where pedido_id = 'pfc-3'
      and de = 'comprado' and para = 'recebido' and motivo like '%Recebimento concluído%'$s$, 1);
  end $x$$q$);
select harness.rodar('fluxo_compra', 'F8 patrimônio já existente é recusado', 'erro: O patrimônio #P1 já existe no inventário', :'admin', 'authenticated',
  $q$do $x$ begin
    perform set_config('app.operacao_pedido', 'sim', true);
    update public.pedidos_compra set status = 'comprado' where id = 'pfc-3';
    perform set_config('app.operacao_pedido', '', true);
    perform public.receber_pedido('pfc-3',
      '{"itens_recebimento":[{"item_id":"pfc-i3","quantidade":1}],
        "ativos":[{"item_id":"pfc-i3","tag":"#P1","nome":"Mouse sem fio"}]}');
  end $x$$q$);
select harness.rodar('fluxo_compra', 'F8b patrimônio duplicado na entrega é recusado', 'erro: Patrimônio duplicado nesta entrega: FC-DUP', :'admin', 'authenticated',
  $q$do $x$ begin
    perform set_config('app.operacao_pedido', 'sim', true);
    update public.pedidos_compra set status = 'comprado' where id = 'pfc-3';
    perform set_config('app.operacao_pedido', '', true);
    perform public.receber_pedido('pfc-3',
      '{"ativos":[{"item_id":"pfc-i3","tag":"FC-DUP","nome":"Mouse sem fio"},
                  {"item_id":"pfc-i3","tag":"FC-DUP","nome":"Mouse sem fio"}]}');
  end $x$$q$);
select harness.rodar('fluxo_compra', 'F9 notebook sem série continua A-PREENCHER', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform set_config('app.operacao_pedido', 'sim', true);
    update public.pedidos_compra set status = 'comprado' where id = 'pfc-1';
    perform set_config('app.operacao_pedido', '', true);
    perform public.receber_pedido('pfc-1',
      '{"itens_recebimento":[{"item_id":"pfc-i1","quantidade":1}],
        "ativos":[{"item_id":"pfc-i1","tag":"FC-NB1","nome":"Notebook"}]}');
    perform harness.espera($s$select 1 from public.ativos where tag = 'FC-NB1'
      and serial_number like 'A-PREENCHER-%'$s$, 1);
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-1' and status = 'comprado'$s$, 1);
  end $x$$q$);
select harness.rodar('fluxo_compra', 'F10 acessório parcial entra no estoque só na quantidade da entrega', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform set_config('app.operacao_pedido', 'sim', true);
    update public.pedidos_compra set status = 'comprado' where id = 'pfc-6';
    perform set_config('app.operacao_pedido', '', true);
    perform public.receber_pedido('pfc-6',
      '{"itens_recebimento":[{"item_id":"pfc-i6","quantidade":1,"observacao":"restante em trânsito"}]}');
    perform harness.espera($s$select 1 from public.estoque_itens where id = 'est-fc1' and quantidade = 1$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'pfc-i6'
      and quantidade_recebida = 1 and divergencia = 'restante em trânsito'$s$, 1);
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pfc-6' and status = 'comprado'$s$, 1);
  end $x$$q$);

-- Proteção das colunas novas -----------------------------------------------------------------------
select harness.rodar('fluxo_compra', 'F11 frete/parcelas/recebimento não se gravam direto', 'erro: Esses dados do pedido são gravados pelas ações (aprovar, comprar, receber)', :'admin', 'authenticated',
  $q$update public.pedidos_compra set compra_frete = 10 where id = 'pfc-1'$q$);
select harness.rodar('fluxo_compra', 'F11b quantidade recebida do item não se grava direto', 'erro: A quantidade recebida é gravada pelo recebimento', :'admin', 'authenticated',
  $q$update public.pedido_itens set quantidade_recebida = 1 where id = 'pfc-i1'$q$);

-- Limpeza
delete from public.historico_custodia where ativo_id in (select id from public.ativos where pedido_id like 'pfc-%');
delete from public.ativos where pedido_id like 'pfc-%';
delete from public.faturas where pedido_id like 'pfc-%';
delete from public.estoque_movimentos where item_id = 'est-fc1';
select set_config('app.operacao_pedido', 'sim', false);
delete from public.pedido_cotacoes where pedido_id like 'pfc-%';
delete from public.pedido_itens where pedido_id like 'pfc-%';
delete from public.pedido_eventos where pedido_id like 'pfc-%';
delete from public.pedidos_compra where id like 'pfc-%';
select set_config('app.operacao_pedido', '', false);
delete from public.estoque_itens where id = 'est-fc1';
delete from public.fornecedores where id = 'for-fc1';
update public.colaboradores set gestor_id = null where id = 'emp-outro';
update public.colaboradores set auth_user_id = null where id in ('emp-outro', 'emp-fc-compras');
delete from auth.users where id in ('00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000009');
delete from public.colaboradores where id = 'emp-fc-compras';
