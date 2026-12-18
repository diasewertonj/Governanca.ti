\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab1 '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set admin2 '{"sub":"00000000-0000-0000-0000-000000000021","email":"admin@y.test","role":"authenticated"}'
\set colab2 '{"sub":"00000000-0000-0000-0000-000000000022","email":"colab@y.test","role":"authenticated"}'

-- Lote 2 · Material de apoio com DUAS empresas (roda depois de zz_multiempresa,
-- que cria a empresa 2): audiência não atravessa empresa, em nenhum sentido,
-- e o vínculo (ficha mostra artigos) também não.
insert into public.materiais_apoio (id, empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo) values
  ('mat-e1-empresa', 'emp-0001', 'Empresa 1 para todos', 'Procedimentos', '00000000-0000-0000-0000-000000000001', true, 'empresa',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"e1"}]}]}'::jsonb),
  ('mat-e1-ti', 'emp-0001', 'Empresa 1 só T.I.', 'Acesso e senhas', '00000000-0000-0000-0000-000000000001', true, 'ti',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"e1 ti"}]}]}'::jsonb),
  ('mat-e2-empresa', 'emp-0002', 'Empresa 2 para todos', 'Procedimentos', '00000000-0000-0000-0000-000000000021', true, 'empresa',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"e2"}]}]}'::jsonb),
  ('mat-e2-rascunho', 'emp-0002', 'Empresa 2 rascunho', 'Sistemas', '00000000-0000-0000-0000-000000000021', false, 'empresa',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"e2 rascunho"}]}]}'::jsonb);
insert into public.materiais_vinculos (id, material_id, empresa_id, tipo, alvo_id, rotulo, exibicao) values
  ('vinc-e1', 'mat-e1-empresa', 'emp-0001', 'equipamento', 'ast-1', '#P1 · Notebook colab', 'pilula'),
  ('vinc-e2', 'mat-e2-empresa', 'emp-0002', 'equipamento', 'ast-21', '#P1 · Notebook 2', 'pilula');

select harness.rodar('materiais-multiempresa', 'MM1 colaborador da 2 vê só o publicado da 2', 'ok', :'colab2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-e2-empresa'$s$, 1);
    perform harness.espera($s$select 1 from public.materiais_apoio where id in ('mat-e1-empresa', 'mat-e1-ti', 'mat-e2-rascunho')$s$, 0);
  end $x$$q$);
select harness.rodar('materiais-multiempresa', 'MM2 T.I. da 2 não lê artigo da 1 (nem o só T.I.)', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id in ('mat-e1-empresa', 'mat-e1-ti')$s$, 0);
    perform harness.espera($s$select 1 from public.materiais_apoio where id in ('mat-e2-empresa', 'mat-e2-rascunho')$s$, 2);
  end $x$$q$);
select harness.rodar('materiais-multiempresa', 'MM3 empresa 1 não lê artigo nem vínculo da 2', 'ok', :'colab1', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id like 'mat-e2-%'$s$, 0);
    perform harness.espera($s$select 1 from public.materiais_vinculos where id = 'vinc-e2'$s$, 0);
    perform harness.espera($s$select 1 from public.materiais_vinculos where id = 'vinc-e1'$s$, 1);
  end $x$$q$);
select harness.rodar('materiais-multiempresa', 'MM4 vínculo da ficha só mostra artigo da própria empresa', 'ok', :'colab2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_vinculos where tipo = 'equipamento' and alvo_id = 'ast-21'$s$, 1);
    perform harness.espera($s$select 1 from public.materiais_vinculos where tipo = 'equipamento' and alvo_id = 'ast-1'$s$, 0);
  end $x$$q$);
select harness.rodar('materiais-multiempresa', 'MM5 não grava artigo em outra empresa', 'bloqueado', :'admin2', 'authenticated',
  $q$insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, conteudo)
     values ('emp-0001', 'Invasão', 'Procedimentos', '00000000-0000-0000-0000-000000000021', true,
             '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'::jsonb)$q$);

-- Limpeza (não deixa artigo para os casos seguintes)
delete from public.materiais_vinculos where id in ('vinc-e1', 'vinc-e2');
delete from public.materiais_apoio where id in ('mat-e1-empresa', 'mat-e1-ti', 'mat-e2-empresa', 'mat-e2-rascunho');
