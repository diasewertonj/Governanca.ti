\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

-- Dados do arquivo (desfeitos no fim). Um rascunho do colaborador e um material publicado pela T.I.
insert into public.materiais_apoio (id, empresa_id, titulo, categoria, autor_id, publicado) values
  ('mat-colab', (select id from public.empresas limit 1), 'Rascunho do colab', 'Geral', '00000000-0000-0000-0000-000000000002', false),
  ('mat-admin', (select id from public.empresas limit 1), 'Publicado pela T.I.', 'Geral', '00000000-0000-0000-0000-000000000001', true);

-- Leitura: rascunho só para o autor e a T.I.; publicado para todos da empresa
select harness.rodar('materiais', 'M1 autor vê o próprio rascunho', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-colab'$s$, 1);
  end $x$$q$);
select harness.rodar('materiais', 'M2 colaborador não vê rascunho de outra pessoa', 'ok', :'rh', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-colab'$s$, 0);
  end $x$$q$);
select harness.rodar('materiais', 'M3 colaborador vê material publicado', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-admin'$s$, 1);
  end $x$$q$);

-- Gravação: autor e T.I. editam; quem não é autor nem T.I. não altera
select harness.rodar('materiais', 'M4 autor edita o próprio material', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    update public.materiais_apoio set titulo = 'Novo título' where id = 'mat-colab';
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-colab' and titulo = 'Novo título'$s$, 1);
  end $x$$q$);
select harness.rodar('materiais', 'M5 suporte da T.I. edita material de outra pessoa', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.materiais_apoio set titulo = 'Ajustado pela T.I.' where id = 'mat-colab';
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-colab' and titulo = 'Ajustado pela T.I.'$s$, 1);
  end $x$$q$);
select harness.rodar('materiais', 'M6 RH não edita material de outra pessoa (nada muda)', 'ok', :'rh', 'authenticated',
  $q$do $x$ begin
    update public.materiais_apoio set titulo = 'Invadido' where id = 'mat-admin';
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-admin' and titulo = 'Publicado pela T.I.'$s$, 1);
  end $x$$q$);

-- Inserir: o autor tem que ser quem está logado
select harness.rodar('materiais', 'M7 não grava material em nome de outra pessoa', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id)
     values (public.empresa_atual(), 'Falso', 'Geral', '00000000-0000-0000-0000-000000000001')$q$);

-- Limpeza
delete from public.materiais_vinculos where material_id in ('mat-colab', 'mat-admin');
delete from public.materiais_apoio where id in ('mat-colab', 'mat-admin');
