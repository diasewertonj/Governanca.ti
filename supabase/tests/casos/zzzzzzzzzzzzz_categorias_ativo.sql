\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'

-- 07/12 · Categorias novas: rede, audiovisual e impressao (e a reclassificação pelo tipo)
select harness.rodar('categorias', 'CA01 T.I. cadastra switch na categoria rede', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, uso_geral, custom_fields)
    values ('ca-a1', '#CA1', 'Switch 24 portas', 'rede', 'Ubiquiti', 'USW-24', 'CASN1', 'em_uso', 'Rack', true,
            '{"tipoEquipamento": "Switch", "portas": "24", "poe": "Sim"}');
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, uso_geral)
    values ('ca-a2', '#CA2', 'Projetor sala 1', 'audiovisual', 'Epson', 'E20', 'CASN2', 'em_uso', 'Sala 1', true),
           ('ca-a3', '#CA3', 'Impressora recepção', 'impressao', 'HP', 'M428', 'CASN3', 'em_uso', 'Recepção', true);
    perform harness.espera($s$select 1 from public.ativos where id like 'ca-a%' and categoria in ('rede', 'audiovisual', 'impressao')$s$, 3);
  end $x$$q$);
select harness.rodar('categorias', 'CA02 categoria fora da lista é recusada',
  'erro: new row for relation "ativos" violates check constraint "ativos_categoria_check"', :'sup', 'authenticated',
  $q$insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica)
     values ('ca-a9', '#CA9', 'Cadeira', 'mobilia', 'X', 'Y', 'CASN9', 'disponivel', 'Estoque')$q$);
select harness.rodar('categorias', 'CA03 reclassificação: Infraestrutura (rede, impressão e salas) sai da telefonia/periférico; celular e monitor ficam', 'ok', null, null,
  $q$do $x$ begin
    perform harness.espera($s$select 1 where public.categoria_ativo_sugerida('telefonia', 'Access point', 'AP Ubiquiti') = 'rede'
      and public.categoria_ativo_sugerida('periferico', 'Nobreak', 'Nobreak SMS') = 'rede'
      and public.categoria_ativo_sugerida('periferico', null, 'Impressora Brother') = 'rede'
      and public.categoria_ativo_sugerida('periferico', 'TV', 'TV LG 55') = 'rede'
      and public.categoria_ativo_sugerida('audiovisual', 'TV', 'TV LG 55') = 'rede'
      and public.categoria_ativo_sugerida('periferico', 'Câmera IP', 'Câmera Intelbras') = 'rede'
      and public.categoria_ativo_sugerida('telefonia', 'Smartphone', 'Galaxy A35') is null
      and public.categoria_ativo_sugerida('telefonia', 'Telefone IP', 'Yealink') is null
      and public.categoria_ativo_sugerida('periferico', 'Monitor', 'Monitor LG') is null
      and public.categoria_ativo_sugerida('hardware', 'Servidor', 'Servidor Dell') is null$s$, 1);
  end $x$$q$);
select harness.rodar('categorias', 'CA04 item de pedido aceita as categorias novas', 'ok', null, null,
  $q$do $x$ begin
    perform harness.espera($s$select 1 from pg_constraint where conname = 'pedido_itens_categoria_ativo_check'
      and pg_get_constraintdef(oid) like '%rede%' and pg_get_constraintdef(oid) like '%audiovisual%' and pg_get_constraintdef(oid) like '%impressao%'$s$, 1);
  end $x$$q$);
