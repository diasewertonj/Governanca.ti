\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'

-- 23/12 · Pedido de compra de software/licença (migration 20270139). Dados desfeitos no fim.
insert into public.fornecedores (id, nome) values ('cl-forn', 'Revenda de software');
insert into public.licencas_software (id, nome, fornecedor, data_renovacao, assentos_totais, valor_mensal, forma_cobranca,
                                      tipo_cobranca, preco_por_assento, valor_assento, dia_vencimento, colaboradores_ids) values
  ('cl-assento', 'Por assento', 'MS', '2027-01-10', 4, 100, 'propria', 'mensal', true, 25, 10, '[]'),
  ('cl-fechada', 'Fechada', 'MS', '2027-01-28', 4, 40, 'propria', 'mensal', false, null, 28, '[]');

insert into public.pedidos_compra (id, titulo, categoria, area, solicitante_id) values
  ('cl-pa', 'Assentos por assento', 'software', 'TI', 'emp-sup'),
  ('cl-pf', 'Assentos valor fechado', 'software', 'TI', 'emp-sup'),
  ('cl-pn', 'Licença nova mensal', 'software', 'TI', 'emp-sup'),
  ('cl-po', 'Pedido antigo sem cobrança', 'software', 'TI', 'emp-sup'),
  ('cl-pd', 'Rascunho', 'software', 'TI', 'emp-sup'),
  ('cl-px', 'Com licença de outra empresa', 'software', 'TI', 'emp-sup');
update public.pedidos_compra set colaborador_destino_id = 'emp-colab' where id = 'cl-pn';
insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem, licenca_id,
                                 licenca_cobranca, licenca_preco_assento, licenca_renovacao_auto) values
  ('cl-ia', 'cl-pa', 'licenca', 'Por assento', 2, 25, 1, 'cl-assento', null, null, null),
  ('cl-if', 'cl-pf', 'licenca', 'Fechada', 2, 10, 1, 'cl-fechada', null, null, null),
  ('cl-in', 'cl-pn', 'licenca', 'Figma Professional', 3, 30, 1, null, 'mensal', true, true),
  ('cl-io', 'cl-po', 'licenca', 'Adobe Acrobat Pro (assento anual)', 2, 600, 1, null, null, null, null),
  ('cl-is', 'cl-po', 'servico', 'Instalação', 1, 50, 2, null, null, null, null),
  ('cl-id', 'cl-pd', 'licenca', 'Rascunho', 1, 10, 1, null, null, null, null);
select set_config('app.operacao_pedido', 'sim', false);
update public.pedidos_compra
   set status = 'comprado', fornecedor_id = 'cl-forn', data_compra = '2026-12-01', vencimento = '2026-12-10', numero_nf = 'NF-55'
 where id in ('cl-pa', 'cl-pf', 'cl-pn', 'cl-po', 'cl-px');
select set_config('app.operacao_pedido', '', false);
-- Licença de OUTRA empresa (achado D); com 2 empresas, o que segue diz a empresa
insert into public.empresas (id, conta_id, nome) select 'emp-cl9', conta_id, 'Empresa licença' from public.empresas where id = 'emp-0001';
begin;
select set_config('app.empresa', 'emp-cl9', true);
insert into public.licencas_software (id, nome, fornecedor, data_renovacao, assentos_totais, valor_mensal, forma_cobranca)
  values ('cl-outra', 'De outra empresa', 'MS', '2027-01-01', 5, 0, 'sem_custo');
commit;
-- Item que aponta para a licença de outra empresa (só dá para gravar sem os gatilhos)
set session_replication_role = replica;
insert into public.pedido_itens (id, empresa_id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem, licenca_id)
  values ('cl-ix', 'emp-0001', 'cl-px', 'licenca', 'De outra empresa', 1, 10, 1, 'cl-outra');
set session_replication_role = origin;

-- Licença existente ---------------------------------------------------------------------------------
select harness.rodar('compra_licenca', 'CL1 existente por assento: soma assentos e o valor acompanha (automático)', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cl-pa');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'cl-assento' and assentos_totais = 6 and valor_mensal = 150$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'cl-ia' and quantidade_recebida = 2 and licenca_cobranca = 'mensal' and licenca_preco_assento$s$, 1);
  end $x$$q$);
select harness.rodar('compra_licenca', 'CL2 existente valor fechado: sem o novo valor é recusado', 'erro: Informe o novo valor de "Fechada" com os 6 assentos', :'sup', 'authenticated',
  $q$select public.receber_pedido('cl-pf')$q$);
select harness.rodar('compra_licenca', 'CL3 existente valor fechado: grava o novo valor; o mês corrente fica com o valor antigo', 'ok', :'sup', 'authenticated',
  $q$do $x$
  declare v_mes date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  begin
    perform public.receber_pedido('cl-pf', '{"licencas":[{"item_id":"cl-if","valor_total":60}]}');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'cl-fechada' and assentos_totais = 6 and valor_mensal = 60$s$, 1);
    if not exists (select 1 from public.faturas where licenca_id = 'cl-fechada' and competencia = v_mes and valor = 40 and origem_geracao = 'automatica') then
      raise exception 'a fatura do mês corrente devia ficar com o valor antigo (40)';
    end if;
    if exists (select 1 from public.faturas where licenca_id = 'cl-fechada' and competencia > v_mes and valor <> 60) then
      raise exception 'as faturas dos próximos meses deviam ter o valor novo (60)';
    end if;
  end $x$$q$);

-- Licença nova --------------------------------------------------------------------------------------
select harness.rodar('compra_licenca', 'CL4 nova mensal: cria a licença com cobrança, valor, fornecedor, setor, pedido e o assento de quem pediu', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cl-pn', '{"licencas":[{"item_id":"cl-in","atribuir":"emp-colab"}]}');
    perform harness.espera($s$select 1 from public.licencas_software l join public.pedido_itens i on i.licenca_id = l.id and i.id = 'cl-in'
      where l.nome = 'Figma Professional' and l.assentos_totais = 3 and l.valor_mensal = 90 and l.preco_por_assento and l.valor_assento = 30
        and l.tipo_cobranca = 'mensal' and l.forma_cobranca = 'propria' and l.data_renovacao = '2027-01-10' and l.dia_vencimento = 10
        and l.renovacao_automatica and l.fornecedor_id = 'cl-forn' and l.fornecedor = 'Revenda de software' and l.pedido_id = 'cl-pn'
        and l.departamento_id = 'dep-1' and l.categoria_despesa = 'software' and l.status = 'ativa'
        and l.colaboradores_ids ? 'emp-colab' and l.observacoes like 'Comprada no pedido % (NF NF-55)%'$s$, 1);
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'cl-pn' and status = 'recebido'$s$, 1);
  end $x$$q$);
select harness.rodar('compra_licenca', 'CL5 pedido antigo sem cobrança: a licença nova pede a cobrança', 'erro: Informe como "Adobe Acrobat Pro (assento anual)" é cobrada (mensal, anual ou pagamento único)', :'sup', 'authenticated',
  $q$select public.receber_pedido('cl-po')$q$);
select harness.rodar('compra_licenca', 'CL6 pedido antigo: anual com valor fechado informado no recebimento', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cl-po', '{"licencas":[{"item_id":"cl-io","cobranca":"anual","preco_assento":false,"valor_total":1200,"renovacao_auto":false}]}');
    perform harness.espera($s$select 1 from public.licencas_software l join public.pedido_itens i on i.licenca_id = l.id and i.id = 'cl-io'
      where l.assentos_totais = 2 and l.valor_mensal = 1200 and not l.preco_por_assento and l.valor_assento is null
        and l.tipo_cobranca = 'anual' and l.data_renovacao = '2027-12-10' and not l.renovacao_automatica$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'cl-io' and licenca_cobranca = 'anual' and not licenca_preco_assento and not licenca_renovacao_auto$s$, 1);
  end $x$$q$);
select harness.rodar('compra_licenca', 'CL7 pagamento único: licença sem custo recorrente (o custo é o gasto do pedido)', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cl-po', '{"licencas":[{"item_id":"cl-io","cobranca":"unico"}]}');
    perform harness.espera($s$select 1 from public.licencas_software l join public.pedido_itens i on i.licenca_id = l.id and i.id = 'cl-io'
      where l.forma_cobranca = 'sem_custo' and l.valor_mensal = 0 and l.data_renovacao is null and not l.renovacao_automatica
        and l.observacoes like '%pagamento único%'$s$, 1);
  end $x$$q$);
select harness.rodar('compra_licenca', 'CL8 achado B: sem fatura automática da licença nova no mês pago pela compra', 'ok', :'admin', 'authenticated',
  $q$do $x$ declare v_lic text; begin
    perform public.receber_pedido('cl-pn');
    select licenca_id into v_lic from public.pedido_itens where id = 'cl-in';
    perform public.gerar_faturas_previstas('2026-12-05');
    if exists (select 1 from public.faturas where licenca_id = v_lic) then raise exception 'gerou fatura no mês já pago pela compra'; end if;
    perform public.gerar_faturas_previstas('2026-12-20');
    if (select count(*) from public.faturas where licenca_id = v_lic and competencia = '2027-01-01' and valor = 90) <> 1
       or exists (select 1 from public.faturas where licenca_id = v_lic and competencia < '2027-01-01') then
      raise exception 'a 1ª fatura própria devia ser a de janeiro';
    end if;
  end $x$$q$);

-- Validações e segurança ------------------------------------------------------------------------------
select harness.rodar('compra_licenca', 'CL9 achado D: item não aponta para licença de outra empresa', 'bloqueado', :'admin', 'authenticated',
  $q$update public.pedido_itens set licenca_id = 'cl-outra' where id = 'cl-id'$q$);
select harness.rodar('compra_licenca', 'CL10 achado D: recebimento não mexe em licença de outra empresa', 'bloqueado', :'sup', 'authenticated',
  $q$select public.receber_pedido('cl-px')$q$);
select harness.rodar('compra_licenca', 'CL11 dados de licença só para item de licença do pedido', 'erro: Dados de licença para item que não é licença deste pedido', :'sup', 'authenticated',
  $q$select public.receber_pedido('cl-po', '{"licencas":[{"item_id":"cl-is","cobranca":"mensal"}]}')$q$);
select harness.rodar('compra_licenca', 'CL12 colaborador não recebe pedido', 'bloqueado', :'colab', 'authenticated',
  $q$select public.receber_pedido('cl-pn', '{"licencas":[{"item_id":"cl-in"}]}')$q$);
select harness.rodar('compra_licenca', 'CL13 cobrança inválida é recusada', 'erro: Cobrança inválida em "Adobe Acrobat Pro (assento anual)"', :'sup', 'authenticated',
  $q$select public.receber_pedido('cl-po', '{"licencas":[{"item_id":"cl-io","cobranca":"semanal"}]}')$q$);

-- Limpeza (primeiro a outra empresa: com ela no banco, gatilhos sem empresa definida falham)
set session_replication_role = replica;
delete from public.pedido_itens where id = 'cl-ix';
delete from public.licenca_eventos where licenca_id = 'cl-outra';
delete from public.licencas_software where id = 'cl-outra';
do $$
declare t text;
begin
  for t in select c.table_name from information_schema.columns c
            join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
           where c.table_schema = 'public' and c.column_name = 'empresa_id' and c.table_name <> 'empresas' loop
    execute format('delete from public.%I where empresa_id = %L', t, 'emp-cl9');
  end loop;
end $$;
set session_replication_role = origin;
delete from public.empresas where id = 'emp-cl9';
select set_config('app.operacao_pedido', 'sim', false);
delete from public.pedido_itens where pedido_id like 'cl-%';
delete from public.pedido_eventos where pedido_id like 'cl-%';
delete from public.pedidos_compra where id like 'cl-%';
select set_config('app.operacao_pedido', '', false);
delete from public.licenca_eventos where licenca_id like 'cl-%';
delete from public.licencas_software where id like 'cl-%';
delete from public.fornecedores where id = 'cl-forn';
