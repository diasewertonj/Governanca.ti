\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set gestor '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

-- Achados do teste "como usuário" · Compras (22/12). emp-colab pede; emp-rh é o
-- gestor dele; emp-sup vira Compras nos testes de NF. Dados desfeitos no fim.
--  pu-1: em cotação, cotação pronta (opção da equipe, com fornecedor)
--  pu-2: em cotação, ninguém cotou (quem pediu ainda edita)
--  pu-3: comprado, sem NF (corrigir/anexar depois)
--  pu-4: aprovado (registrar a compra com a NF na pasta da empresa)
update public.colaboradores set gestor_id = 'emp-rh' where id = 'emp-colab';
select set_config('app.operacao_pedido', 'sim', false);
select set_config('request.jwt.claims', :'admin', false);
insert into public.fornecedores (id, empresa_id, nome)
  select 'pu-forn', c.empresa_id, 'Fornecedor Achados' from public.colaboradores c where c.id = 'emp-colab';
insert into public.pedidos_compra (id, empresa_id, titulo, justificativa, categoria, area, status, tipo_pedido, solicitante_id)
  select v.id, c.empresa_id, v.titulo, 'Para trabalhar', 'hardware', 'TI', v.status, 'ti', 'emp-colab'
    from public.colaboradores c,
         (values ('pu-1', 'Mouse', 'em_cotacao'), ('pu-2', 'Teclado', 'em_cotacao'),
                 ('pu-3', 'Monitor', 'comprado'), ('pu-4', 'Headset', 'aprovado')) as v(id, titulo, status)
   where c.id = 'emp-colab';
insert into public.pedido_itens (id, empresa_id, pedido_id, tipo, descricao, categoria_ativo, quantidade, ordem, valor_unitario)
  select p.id || '-i1', p.empresa_id, p.id, 'equipamento', p.titulo, 'periferico', 1, 1, 100
    from public.pedidos_compra p where p.id in ('pu-1', 'pu-2', 'pu-3', 'pu-4');
insert into public.pedido_cotacoes (id, empresa_id, pedido_id, item_id, fornecedor_id, marca, modelo, valor, vencedora)
  select 'pu-1-c1', empresa_id, 'pu-1', 'pu-1-i1', 'pu-forn', 'Logi', 'M90', 100, false from public.pedidos_compra where id = 'pu-1';
select set_config('app.operacao_pedido', '', false);
select set_config('request.jwt.claims', '', false);

-- 2/41 · gestor: vê o fornecedor, devolve e recusa ---------------------------------
select harness.rodar('achados_2212_compras', 'CU1 gestor vê o nome do fornecedor da opção', 'ok', :'gestor', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.pedidos_visiveis() p, jsonb_array_elements(p.itens) i, jsonb_array_elements(i -> 'opcoes') o
                              where p.id = 'pu-1' and o ->> 'fornecedor_nome' = 'Fornecedor Achados' and o ->> 'fornecedor_id' = 'pu-forn'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_compras', 'CU2 gestor devolve para ajuste (volta à cotação)', 'ok', :'gestor', 'authenticated',
  $q$do $x$ begin
    perform public.mudar_status_pedido('pu-1', 'devolver', 'Troque por um modelo sem fio');
    perform harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'pu-1' and status = 'em_cotacao'
                              and cotacao_reaberta and motivo = 'Troque por um modelo sem fio'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_compras', 'CU3 gestor recusa (encerra com o motivo)', 'ok', :'gestor', 'authenticated',
  $q$do $x$ begin
    perform public.mudar_status_pedido('pu-1', 'recusar', 'Fora do orçamento do setor');
    perform harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'pu-1' and status = 'cancelado'
                              and motivo = 'Recusado na aprovação: Fora do orçamento do setor'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_compras', 'CU4 recusar exige motivo', 'erro: Explique por que o pedido foi recusado', :'gestor', 'authenticated',
  $q$select public.mudar_status_pedido('pu-1', 'recusar', 'x')$q$);
select harness.rodar('achados_2212_compras', 'CU5 quem pediu não recusa o próprio pedido', 'bloqueado', :'colab', 'authenticated',
  $q$select public.mudar_status_pedido('pu-1', 'recusar', 'Não quero mais')$q$);
select harness.rodar('achados_2212_compras', 'CU6 gestor não devolve pedido sem cotação pronta', 'bloqueado', :'gestor', 'authenticated',
  $q$select public.mudar_status_pedido('pu-2', 'devolver', 'Ainda nem foi cotado')$q$);
select harness.rodar('achados_2212_compras', 'CU7 gestor não cancela (recusa)', 'bloqueado', :'gestor', 'authenticated',
  $q$select public.mudar_status_pedido('pu-1', 'cancelar', 'Cancelando pelo gestor')$q$);
select harness.rodar('achados_2212_compras', 'CU8 o suporte da T.I. não recusa na aprovação', 'bloqueado', :'sup', 'authenticated',
  $q$select public.mudar_status_pedido('pu-1', 'recusar', 'Fora do orçamento')$q$);

-- 20 · cotação concluída com data e quem ---------------------------------------------
select harness.rodar('achados_2212_compras', 'CU9 quem cota registra a cotação concluída', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_cotacao_concluida('pu-1');
    perform harness.espera($s$select 1 from public.pedido_eventos where pedido_id = 'pu-1' and campo = 'cotacao' and por is not null$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_compras', 'CU10 sem opção em todo item não conclui', 'erro: Inclua ao menos uma opção de compra em cada item antes de concluir a cotação', :'sup', 'authenticated',
  $q$select public.registrar_cotacao_concluida('pu-2')$q$);
select harness.rodar('achados_2212_compras', 'CU11 quem pediu não conclui a cotação', 'bloqueado', :'colab', 'authenticated',
  $q$select public.registrar_cotacao_concluida('pu-1')$q$);

-- 23 · quem pediu edita enquanto ninguém cotou ---------------------------------------
select harness.rodar('achados_2212_compras', 'CU12 quem pediu edita o pedido ainda não cotado', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'pu-2' and editavel_solicitante$s$, 1);
    perform public.editar_pedido_solicitante('pu-2',
      '{"titulo":"Teclado ABNT2","justificativa":"Para trabalhar melhor","area":"TI"}'::jsonb,
      '[{"id":"pu-2-i1","descricao":"Teclado ABNT2","quantidade":2,"tipo":"equipamento","categoria_ativo":"periferico"},
        {"descricao":"Mouse pad","quantidade":1,"tipo":"equipamento","categoria_ativo":"periferico","link":"https://loja.test/pad"}]'::jsonb);
    perform harness.espera($s$select 1 from public.pedidos_visiveis() p where p.id = 'pu-2' and p.titulo = 'Teclado ABNT2'
                              and jsonb_array_length(p.itens) = 2 and (p.itens -> 0 ->> 'quantidade')::int = 2$s$, 1);
    -- o link indicado no item novo vira a 1ª opção (sugestão de quem pediu): continua editável
    perform harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'pu-2' and editavel_solicitante$s$, 1);
    perform harness.espera($s$select 1 from public.pedidos_visiveis() p, jsonb_array_elements(p.eventos) e where p.id = 'pu-2' and e ->> 'motivo' like 'Pedido editado por quem pediu%'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_compras', 'CU13 cotado pela T.I., quem pediu não edita mais', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'pu-1' and not editavel_solicitante$s$, 1);
    begin
      perform public.editar_pedido_solicitante('pu-1', '{"titulo":"Mouse","justificativa":"Para trabalhar"}'::jsonb,
                                               '[{"id":"pu-1-i1","descricao":"Mouse","quantidade":3}]'::jsonb);
      raise exception 'editou um pedido já cotado';
    exception when sqlstate '23514' then
      if sqlerrm not like '%já está sendo cotado%' then raise; end if;
    end;
  end $x$$q$);
select harness.rodar('achados_2212_compras', 'CU14 outra pessoa não edita o pedido de quem pediu', 'bloqueado', :'gestor', 'authenticated',
  $q$select public.editar_pedido_solicitante('pu-2', '{"titulo":"Teclado","justificativa":"Para trabalhar"}'::jsonb,
                                             '[{"id":"pu-2-i1","descricao":"Teclado","quantidade":5}]'::jsonb)$q$);
select harness.rodar('achados_2212_compras', 'CU15 edição valida a quantidade', 'erro: Quantidade inválida em "Teclado"', :'colab', 'authenticated',
  $q$select public.editar_pedido_solicitante('pu-2', '{"titulo":"Teclado","justificativa":"Para trabalhar"}'::jsonb,
                                             '[{"id":"pu-2-i1","descricao":"Teclado","quantidade":0}]'::jsonb)$q$);

-- 21/44 · NF na pasta da empresa, anexar/corrigir depois -------------------------------
update public.colaboradores set role = 'compras' where id = 'emp-sup';
select harness.rodar('achados_2212_compras', 'CU16 Compras anexa a NF depois da compra', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.corrigir_nf_pedido('pu-3', jsonb_build_object('numero_nf', '123',
      'nf_arquivo', public.empresa_atual() || '/pedidos/pu-3/nf.pdf'));
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pu-3' and numero_nf = '123'
                              and nf_arquivo = public.empresa_atual() || '/pedidos/pu-3/nf.pdf'$s$, 1);
    perform harness.espera($s$select 1 from public.pedido_eventos where pedido_id = 'pu-3' and campo = 'nf'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_compras', 'CU17 NF de outro pedido é recusada', 'erro: Arquivo da NF inválido', :'sup', 'authenticated',
  $q$select public.corrigir_nf_pedido('pu-3', jsonb_build_object('nf_arquivo', public.empresa_atual() || '/pedidos/pu-1/nf.pdf'))$q$);
select harness.rodar('achados_2212_compras', 'CU18 chave da NF com 44 dígitos', 'erro: A chave da NF-e tem 44 dígitos', :'sup', 'authenticated',
  $q$select public.corrigir_nf_pedido('pu-3', '{"nf_chave":"123"}'::jsonb)$q$);
select harness.rodar('achados_2212_compras', 'CU19 quem pediu não mexe na NF', 'bloqueado', :'colab', 'authenticated',
  $q$select public.corrigir_nf_pedido('pu-3', '{"numero_nf":"999"}'::jsonb)$q$);
select harness.rodar('achados_2212_compras', 'CU20 NF só depois de comprado', 'erro: A NF é anexada depois de registrar a compra', :'sup', 'authenticated',
  $q$select public.corrigir_nf_pedido('pu-4', '{"numero_nf":"999"}'::jsonb)$q$);
select harness.rodar('achados_2212_compras', 'CU21 registrar a compra aceita a NF na pasta da empresa', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_compra_pedido('pu-4', jsonb_build_object(
      'data_compra', to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
      'vencimento', to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
      'loja', 'Loja Achados', 'numero_nf', '555',
      'nf_arquivo', public.empresa_atual() || '/pedidos/pu-4/nf.pdf',
      'itens', jsonb_build_array(jsonb_build_object('id', 'pu-4-i1', 'valor_unitario', 100))));
    perform harness.espera($s$select 1 from public.pedidos_compra where id = 'pu-4' and status = 'comprado'
                              and nf_arquivo = public.empresa_atual() || '/pedidos/pu-4/nf.pdf'$s$, 1);
  end $x$$q$);
update public.colaboradores set role = 'ti_suporte' where id = 'emp-sup';

-- 43 · anexo na conversa por quem pediu ----------------------------------------------
select harness.rodar('achados_2212_compras', 'CU22 quem pediu envia arquivo na pasta da conversa', 'ok', :'colab', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', public.empresa_atual() || '/pedidos/pu-2/conversa/00000000-0000-0000-0000-000000000002/foto.png')$q$);
select harness.rodar('achados_2212_compras', 'CU23 não envia na pasta de outro login', 'bloqueado', :'colab', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', public.empresa_atual() || '/pedidos/pu-2/conversa/00000000-0000-0000-0000-000000000005/foto.png')$q$);
select harness.rodar('achados_2212_compras', 'CU24 não envia em pedido que não vê', 'bloqueado', :'colab', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', public.empresa_atual() || '/pedidos/pu-x/conversa/00000000-0000-0000-0000-000000000002/foto.png')$q$);
select harness.rodar('achados_2212_compras', 'CU25 mensagem com anexo de quem pediu; o gestor abre', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    insert into storage.objects (bucket_id, name) values ('documentos', public.empresa_atual() || '/pedidos/pu-2/conversa/00000000-0000-0000-0000-000000000002/foto.png');
    insert into public.pedido_mensagens (pedido_id, texto, interna, anexo_caminho)
      values ('pu-2', 'Segue a foto do modelo', false, public.empresa_atual() || '/pedidos/pu-2/conversa/00000000-0000-0000-0000-000000000002/foto.png');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from storage.objects where name = public.empresa_atual() || '/pedidos/pu-2/conversa/00000000-0000-0000-0000-000000000002/foto.png'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_compras', 'CU26 anexo fora da pasta da conversa é recusado', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.pedido_mensagens (pedido_id, texto, interna, anexo_caminho)
     values ('pu-2', 'Arquivo', false, public.empresa_atual() || '/pedidos/pu-2/proposta.pdf')$q$);

-- Limpeza
select set_config('app.operacao_pedido', 'sim', false);
delete from public.faturas where pedido_id in ('pu-1', 'pu-2', 'pu-3', 'pu-4');
delete from public.pedido_mensagens where pedido_id in ('pu-1', 'pu-2', 'pu-3', 'pu-4');
delete from public.pedido_cotacoes where pedido_id in ('pu-1', 'pu-2', 'pu-3', 'pu-4');
delete from public.pedido_itens where pedido_id in ('pu-1', 'pu-2', 'pu-3', 'pu-4');
delete from public.pedido_eventos where pedido_id in ('pu-1', 'pu-2', 'pu-3', 'pu-4');
delete from public.pedidos_compra where id in ('pu-1', 'pu-2', 'pu-3', 'pu-4');
delete from public.fornecedores where id = 'pu-forn';
select set_config('app.operacao_pedido', '', false);
update public.colaboradores set gestor_id = null where id = 'emp-colab';
