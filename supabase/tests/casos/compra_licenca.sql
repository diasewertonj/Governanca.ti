\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'

-- 23/12 · Pedido de compra de software/licença (migration 20270139). Dados desfeitos no fim.
insert into public.fornecedores (id, nome) values ('cl-forn', 'Revenda de software');
insert into public.licencas_software (id, nome, fornecedor, data_renovacao, assentos_totais, valor_mensal, forma_cobranca,
                                      tipo_cobranca, preco_por_assento, valor_assento, dia_vencimento, colaboradores_ids) values
  ('cl-assento', 'Por assento', 'MS', '2027-01-10', 4, 100, 'propria', 'mensal', true, 25, 10, '[]'),
  ('cl-fechada', 'Fechada', 'MS', '2027-01-28', 4, 40, 'propria', 'mensal', false, null, 28, '[]'),
  ('cl-l9', 'Doze assentos', 'MS', '2027-01-10', 10, 125, 'propria', 'mensal', true, 12.5, 10, '[]');

insert into public.pedidos_compra (id, titulo, categoria, area, solicitante_id) values
  ('cl-pa', 'Assentos por assento', 'software', 'TI', 'emp-sup'),
  ('cl-pf', 'Assentos valor fechado', 'software', 'TI', 'emp-sup'),
  ('cl-pn', 'Licença nova mensal', 'software', 'TI', 'emp-colab'),
  ('cl-po', 'Pedido antigo sem cobrança', 'software', 'TI', 'emp-sup'),
  ('cl-pd', 'Rascunho', 'software', 'TI', 'emp-sup'),
  ('cl-px', 'Com licença de outra empresa', 'software', 'TI', 'emp-sup'),
  ('cl-p9', 'Mais 2 assentos (vence 10/01)', 'software', 'TI', 'emp-sup'),
  ('cl-pv', 'Plano fechado anual', 'software', 'TI', 'emp-sup'),
  ('cl-pw', 'Antigo aprovado sem cobrança', 'software', 'TI', 'emp-sup');
update public.pedidos_compra set colaborador_destino_id = 'emp-colab' where id = 'cl-pn';
insert into public.pedido_itens (id, pedido_id, tipo, descricao, quantidade, valor_unitario, ordem, licenca_id,
                                 licenca_cobranca, licenca_preco_assento, licenca_renovacao_auto) values
  ('cl-ia', 'cl-pa', 'licenca', 'Por assento', 2, 25, 1, 'cl-assento', null, null, null),
  ('cl-if', 'cl-pf', 'licenca', 'Fechada', 2, 10, 1, 'cl-fechada', null, null, null),
  ('cl-in', 'cl-pn', 'licenca', 'Figma Professional', 3, 30, 1, null, 'mensal', true, true),
  ('cl-io', 'cl-po', 'licenca', 'Adobe Acrobat Pro (assento anual)', 2, 600, 1, null, null, null, null),
  ('cl-is', 'cl-po', 'servico', 'Instalação', 1, 50, 2, null, null, null, null),
  ('cl-id', 'cl-pd', 'licenca', 'Rascunho', 1, 10, 1, null, null, null, null),
  ('cl-i9', 'cl-p9', 'licenca', 'Doze assentos', 2, 12.5, 1, 'cl-l9', 'mensal', true, true),
  ('cl-iv', 'cl-pv', 'licenca', 'Plano fechado', 5, 3000, 1, null, 'anual', false, true),
  ('cl-iw', 'cl-pw', 'licenca', 'Antigo sem cobrança', 3, 20, 1, null, null, null, null);
select set_config('app.operacao_pedido', 'sim', false);
update public.pedidos_compra
   set status = 'comprado', fornecedor_id = 'cl-forn', data_compra = '2026-12-01', vencimento = '2026-12-10', numero_nf = 'NF-55'
 where id in ('cl-pa', 'cl-pf', 'cl-pn', 'cl-po', 'cl-px');
-- CL3 olha o mês atual e o seguinte: a compra vence neste mês, seja qual for
update public.pedidos_compra
   set data_compra = date_trunc('month', now() at time zone 'America/Sao_Paulo')::date,
       vencimento = date_trunc('month', now() at time zone 'America/Sao_Paulo')::date + 9
 where id = 'cl-pf';
update public.pedidos_compra
   set status = 'comprado', fornecedor_id = 'cl-forn', data_compra = '2026-12-15', vencimento = '2027-01-10'
 where id = 'cl-p9';
set session_replication_role = replica;
update public.pedidos_compra set status = 'aprovado' where id in ('cl-pv', 'cl-pw');
-- Opção da T.I. (99) no item de cl-pn: quem pediu só sabe que existe (tem_opcao), sem ler a opção
insert into public.pedido_cotacoes (id, empresa_id, pedido_id, item_id, valor, criado_por, fornecedor_id) values ('cl-op', 'emp-0001', 'cl-pn', 'cl-in', 99, 'emp-sup', 'cl-forn');
set session_replication_role = origin;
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
select harness.rodar('compra_licenca', 'CL3 existente valor fechado: grava o novo valor; até o mês do vencimento da compra fica o valor antigo', 'ok', :'sup', 'authenticated',
  $q$do $x$
  declare
    v_mes  date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
    v_prox date := (v_mes + interval '1 month')::date;
  begin
    perform public.receber_pedido('cl-pf', '{"licencas":[{"item_id":"cl-if","valor_total":60}]}');
    -- a compra vence no dia 10 deste mês: o valor novo vale a partir do mês que vem
    perform harness.espera(format($s$select 1 from public.licencas_software where id = 'cl-fechada' and assentos_totais = 6 and valor_mensal = 60
                               and valor_anterior = 40 and valor_novo_desde = %L$s$, v_prox), 1);
    if not exists (select 1 from public.faturas where licenca_id = 'cl-fechada' and competencia = v_mes and valor = 40 and origem_geracao = 'automatica') then
      raise exception 'a fatura do mês corrente devia ficar com o valor antigo (40)';
    end if;
    if exists (select 1 from public.faturas where licenca_id = 'cl-fechada' and competencia < v_prox and valor <> 40)
       or exists (select 1 from public.faturas where licenca_id = 'cl-fechada' and competencia >= v_prox and valor <> 60) then
      raise exception 'até este mês 40, a partir do próximo 60';
    end if;
  end $x$$q$);
select harness.rodar('compra_licenca', 'CL14 sem cobrar 2 vezes: compra de 2 assentos que vence 10/01 + fatura de janeiro da licença fica com o valor antigo', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    -- Janeiro já previsto (125 = 10 assentos) antes do recebimento
    perform public.gerar_faturas_previstas('2026-12-23');
    perform public.receber_pedido('cl-p9');
    perform harness.espera($s$select 1 from public.licencas_software where id = 'cl-l9' and assentos_totais = 12 and valor_mensal = 150 and valor_novo_desde = '2027-02-01'$s$, 1);
    -- A compra (R$ 25, vence 10/01) paga os 2 assentos de janeiro: a fatura de janeiro da licença continua 125
    perform harness.espera($s$select 1 from public.faturas where licenca_id = 'cl-l9' and competencia = '2027-01-01' and valor = 125 and status <> 'cancelada'$s$, 1);
    -- Fevereiro em diante: 12 assentos (150)
    perform public.gerar_faturas_previstas('2027-01-20');
    perform harness.espera($s$select 1 from public.faturas where licenca_id = 'cl-l9' and competencia = '2027-02-01' and valor = 150 and status <> 'cancelada'$s$, 1);
  end $x$$q$);
select harness.rodar('compra_licenca', 'CL15 sem cobrar 2 vezes: janeiro gerado só depois do recebimento também sai com o valor antigo', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.receber_pedido('cl-p9');
    perform public.gerar_faturas_previstas('2026-12-23');
    perform harness.espera($s$select 1 from public.faturas where licenca_id = 'cl-l9' and competencia = '2027-01-01' and valor = 125 and status <> 'cancelada'$s$, 1);
  end $x$$q$);

-- Valor fechado do plano (não multiplica pelos assentos) ------------------------------------------------
select harness.rodar('compra_licenca', 'CL16 valor fechado: compra de 5 assentos a R$ 3.000/ano gera gasto de 3.000 (não 15.000) e licença de 3.000', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_compra_pedido('cl-pv', '{"data_compra":"2026-12-01","vencimento":"2026-12-10","fornecedor_id":"cl-forn","itens":[{"id":"cl-iv","valor_unitario":3000}]}');
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'cl-pv' and status = 'comprado' and valor_final = 3000$s$, 1);
    perform harness.espera($s$select 1 from public.faturas where pedido_id = 'cl-pv' and valor = 3000$s$, 1);
    perform public.receber_pedido('cl-pv');
    perform harness.espera($s$select 1 from public.licencas_software where pedido_id = 'cl-pv' and assentos_totais = 5 and valor_mensal = 3000
                               and tipo_cobranca = 'anual' and not preco_por_assento and valor_assento is null$s$, 1);
  end $x$$q$);

-- Pedido antigo: cobrança no registro da compra --------------------------------------------------------
select harness.rodar('compra_licenca', 'CL17 registro da compra: licença nova sem cobrança é recusada', 'erro: Informe como a licença nova é cobrada (mensal, anual ou pagamento único)', :'admin', 'authenticated',
  $q$select public.registrar_compra_pedido('cl-pw', '{"data_compra":"2026-12-01","vencimento":"2026-12-10","fornecedor_id":"cl-forn","itens":[{"id":"cl-iw","valor_unitario":20}]}')$q$);
select harness.rodar('compra_licenca', 'CL18 registro da compra: a cobrança informada vai para o item (por assento: 3 × 20)', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_compra_pedido('cl-pw', '{"data_compra":"2026-12-01","vencimento":"2026-12-10","fornecedor_id":"cl-forn","itens":[{"id":"cl-iw","valor_unitario":20,"licenca_cobranca":"mensal","licenca_preco_assento":true}]}');
    perform harness.espera($s$select 1 from public.pedido_itens where id = 'cl-iw' and licenca_cobranca = 'mensal' and licenca_preco_assento$s$, 1);
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'cl-pw' and valor_final = 60$s$, 1);
  end $x$$q$);

-- Quem pediu (e o gestor) vê a cobrança da licença pela função ------------------------------------------
select harness.rodar('compra_licenca', 'CL19 pedidos_visiveis devolve a cobrança e a licença do item', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.pedidos_visiveis() v, jsonb_array_elements(v.itens) i
                               where v.id = 'cl-pn' and i ->> 'licenca_cobranca' = 'mensal' and (i ->> 'licenca_preco_assento')::boolean
                                 and (i ->> 'licenca_renovacao_auto')::boolean and i ? 'licenca_id'$s$, 1);
    -- tem_opcao: sabe que há opção sem ler a opção nem o preço
    perform harness.espera($s$select 1 from public.pedidos_visiveis() v, jsonb_array_elements(v.itens) i
                               where v.id = 'cl-pn' and (i ->> 'tem_opcao')::boolean and jsonb_array_length(i -> 'opcoes') = 0$s$, 1);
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
delete from public.pedido_cotacoes where id = 'cl-op';
delete from public.pedidos_compra where id like 'cl-%';
select set_config('app.operacao_pedido', '', false);
delete from public.licenca_eventos where licenca_id like 'cl-%';
delete from public.licencas_software where id like 'cl-%';
delete from public.fornecedores where id = 'cl-forn';
