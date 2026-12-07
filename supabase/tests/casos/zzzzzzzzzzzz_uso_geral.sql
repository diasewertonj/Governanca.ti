\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'

-- 07/12 · Equipamento de uso geral (sala, rack, recepção): fica num local, nunca com uma pessoa.
-- Dados fixos (como postgres, na empresa 1); removidos no fim.
begin;
select set_config('app.empresa', 'emp-0001', true);
insert into public.unidades (id, nome, empresa_id) values ('ug-uni', 'Unidade UG', 'emp-0001');
insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, uso_geral, unidade_id, fiscal, empresa_id) values
  ('ug-a1', '#UG1', 'Projetor sala 2', 'periferico', 'Epson', 'E20', 'UGSN1', 'em_uso', 'Sala de reunião 2', true, 'ug-uni', '{"valorCompra": 3890}', 'emp-0001'),
  ('ug-a2', '#UG2', 'Switch do rack', 'telefonia', 'Ubiquiti', 'USW', 'UGSN2', 'em_uso', 'Rack do CPD', true, null, '{}', 'emp-0001');
commit;

select harness.rodar('uso_geral', 'UG01 T.I. cadastra equipamento de uso geral sem pessoa, com unidade', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, uso_geral, unidade_id)
    values ('ug-a3', '#UG3', 'TV sala 2', 'periferico', 'LG', '55', 'UGSN3', 'em_uso', 'Sala de reunião 2', true, 'ug-uni');
    perform harness.espera($s$select 1 from public.ativos where id = 'ug-a3' and uso_geral and custodiante_id is null$s$, 1);
  end $x$$q$);
select harness.rodar('uso_geral', 'UG02 não entrega equipamento de uso geral a uma pessoa',
  'erro: O equipamento #UG2 é de uso geral e não fica com uma pessoa. Devolva ao estoque ou mude para "Uma pessoa" antes de entregar', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.ativos set status = 'disponivel' where id = 'ug-a2';
    perform public.transferir_custodia('ug-a2', 'emp-colab');
  end $x$$q$);
select harness.rodar('uso_geral', 'UG03 não marca como uso geral o que está com uma pessoa',
  'erro: O equipamento #P1 é de uso geral e não fica com uma pessoa. Devolva ao estoque ou mude para "Uma pessoa" antes de entregar', :'sup', 'authenticated',
  $q$update public.ativos set uso_geral = true where id = 'ast-1'$q$);
select harness.rodar('uso_geral', 'UG04 unidade precisa existir na empresa', 'erro: Unidade não encontrada nesta empresa', :'sup', 'authenticated',
  $q$update public.ativos set unidade_id = 'ug-uni-fantasma' where id = 'ug-a2'$q$);
select harness.rodar('uso_geral', 'UG05 fim da manutenção: o de uso geral volta a operar (em uso)', 'ok', :'sup', 'authenticated',
  $q$do $x$ declare v text; begin
    v := public.abrir_manutencao('ug-a2', '{"descricao": "Portas sem link"}');
    perform harness.espera($s$select 1 from public.ativos where id = 'ug-a2' and status = 'manutencao'$s$, 1);
    perform public.encerrar_manutencao(v, 'concluida');
    perform harness.espera($s$select 1 from public.ativos where id = 'ug-a2' and status = 'em_uso' and custodiante_id is null$s$, 1);
  end $x$$q$);
select harness.rodar('uso_geral', 'UG06 colaborador vê os de uso geral (para abrir chamado), sem valores', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.ativos_visiveis() where id = 'ug-a1' and fiscal = '{}'::jsonb$s$, 1);
    perform harness.espera($s$select 1 from public.ativos_visiveis() where id = 'ast-1'$s$, 1);
  end $x$$q$);
select harness.rodar('uso_geral', 'UG07 colaborador abre chamado ligado ao projetor da sala', 'ok', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
       solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, ativo_id)
     values ('ug-tkt', '#CH-UG', 'Projetor não liga', 'Sala 2', 'suporte', 'Hardware / Equipamento', 'media', 'aberto', 'emp-colab',
       'Colab', 'colab@x.test', 'Analista', 'TI', 'ug-a1')$q$);
select harness.rodar('uso_geral', 'UG08 colaborador não altera equipamento de uso geral (nenhuma linha muda)', 'ok', :'colab', 'authenticated',
  $q$select harness.afeta($s$update public.ativos set localizacao_fisica = 'Minha mesa' where id = 'ug-a1'$s$, 0)$q$);

-- Limpeza
begin;
select set_config('app.empresa', 'emp-0001', true);
delete from public.chamado_eventos where chamado_id = 'ug-tkt';
delete from public.chamados where id = 'ug-tkt';
delete from public.manutencoes where ativo_id like 'ug-%';
select set_config('app.operacao_baixa', 'sim', false);
delete from public.ativos where id like 'ug-%';
select set_config('app.operacao_baixa', '', false);
delete from public.unidades where id = 'ug-uni';
commit;
