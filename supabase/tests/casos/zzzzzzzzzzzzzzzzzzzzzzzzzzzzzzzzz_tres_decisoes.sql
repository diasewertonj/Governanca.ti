\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

set session_replication_role = replica;
insert into public.materiais_apoio (id, empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo) values
  ('td-antigo', 'emp-0001', 'Já publicado pelo colab', 'Sistemas', '00000000-0000-0000-0000-000000000002', true, 'empresa', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'),
  ('td-enviado', 'emp-0001', 'Enviado pelo colab', 'Sistemas', '00000000-0000-0000-0000-000000000002', true, 'ti', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}');
insert into public.pedidos_compra (id, empresa_id, codigo, titulo, categoria, area, solicitante_id, gestor_id, status, valor_final, compra_frete, compra_desconto)
  values ('td-gestor', 'emp-0001', 'PC-TD-1', 'Com frete', 'hardware', 'TI', 'emp-sup', 'emp-colab', 'comprado', 220, 30, 10),
         ('td-pediu', 'emp-0001', 'PC-TD-2', 'Só pediu', 'hardware', 'TI', 'emp-colab', 'emp-sup', 'comprado', 220, 30, 10);
set session_replication_role = origin;

select harness.rodar('tres_decisoes', 'TD1 investimento e dia a dia na mesma categoria e setor', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    insert into public.orcamentos (ano, categoria, area, natureza, valor_anual) values (2031, 'hardware', 'TD', 'capex', 10), (2031, 'hardware', 'TD', 'opex', 20);
    perform harness.espera($s$select 1 from public.orcamentos where ano = 2031 and area = 'TD'$s$, 2);
  end $x$$q$);
select harness.rodar('tres_decisoes', 'TD2 o mesmo tipo não se repete, nem com linha antiga sem tipo', 'erro: duplicate key value violates unique constraint "uq_orcamento"', :'admin', 'authenticated',
  $q$do $x$ begin
    insert into public.orcamentos (ano, categoria, area, valor_anual) values (2032, 'hardware', 'TD', 10);
    insert into public.orcamentos (ano, categoria, area, natureza, valor_anual) values (2032, 'hardware', 'td ', 'capex', 20);
  end $x$$q$);

select harness.rodar('tres_decisoes', 'TD3 colaborador não publica para toda a empresa', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo)
     values (public.empresa_atual(), 'x', 'Sistemas', auth.uid(), true, 'empresa', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}')$q$);
select harness.rodar('tres_decisoes', 'TD4 nem liberando o que já enviou para a T.I.', 'bloqueado', :'colab', 'authenticated',
  $q$update public.materiais_apoio set audiencia = 'empresa' where id = 'td-enviado'$q$);
select harness.rodar('tres_decisoes', 'TD5 nem trocando o texto do que já está liberado', 'bloqueado', :'colab', 'authenticated',
  $q$update public.materiais_apoio set titulo = 'Trocado' where id = 'td-antigo'$q$);
select harness.rodar('tres_decisoes', 'TD6 colaborador envia para a T.I., rascunha e arquiva o próprio', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo)
    values (public.empresa_atual(), 'TD enviado', 'Sistemas', auth.uid(), true, 'ti', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'),
           (public.empresa_atual(), 'TD rascunho', 'Sistemas', auth.uid(), false, 'empresa', '{"type":"doc"}');
    update public.materiais_apoio set arquivado_em = now() where id = 'td-antigo';
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'td-antigo' and arquivado_em is not null$s$, 1);
  end $x$$q$);
select harness.rodar('tres_decisoes', 'TD7 a T.I. libera o enviado para a empresa', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.materiais_apoio set audiencia = 'empresa' where id = 'td-enviado';
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'td-enviado' and audiencia = 'empresa'$s$, 1);
  end $x$$q$);

select harness.rodar('tres_decisoes', 'TD8 o gestor vê o total com frete e desconto', 'ok', :'colab', 'authenticated',
  $q$select harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'td-gestor' and valor_final = 220 and compra_frete = 30 and compra_desconto = 10$s$, 1)$q$);
select harness.rodar('tres_decisoes', 'TD9 quem só pediu continua sem ver valores', 'ok', :'colab', 'authenticated',
  $q$select harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'td-pediu' and valor_final is null and compra_frete is null and compra_desconto is null$s$, 1)$q$);

set session_replication_role = replica;
delete from public.materiais_apoio where id in ('td-antigo', 'td-enviado');
delete from public.pedidos_compra where id in ('td-gestor', 'td-pediu');
set session_replication_role = origin;
