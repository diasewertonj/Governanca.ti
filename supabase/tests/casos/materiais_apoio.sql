\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

-- Dados do arquivo (desfeitos no fim). Um rascunho do colaborador e um material publicado pela T.I.
insert into public.materiais_apoio (id, empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo) values
  ('mat-colab', (select id from public.empresas limit 1), 'Rascunho do colab', 'Geral', '00000000-0000-0000-0000-000000000002', false, 'empresa',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"rascunho"}]}]}'::jsonb),
  ('mat-admin', (select id from public.empresas limit 1), 'Publicado pela T.I.', 'Geral', '00000000-0000-0000-0000-000000000001', true, 'empresa',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"para a empresa"}]}]}'::jsonb),
  ('mat-ti', (select id from public.empresas limit 1), 'Senha de administrador', 'Acesso e senhas', '00000000-0000-0000-0000-000000000001', true, 'ti',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"só T.I."}]}]}'::jsonb),
  ('mat-colab-ti', (select id from public.empresas limit 1), 'Artigo do colab só T.I.', 'Sistemas', '00000000-0000-0000-0000-000000000002', true, 'ti',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"autor mantém acesso"}]}]}'::jsonb);
insert into public.materiais_vinculos (id, material_id, empresa_id, tipo, alvo_id, rotulo, exibicao) values
  ('vinc-empresa', 'mat-admin', (select id from public.empresas limit 1), 'equipamento', 'ast-1', '#P1 · Notebook colab', 'pilula'),
  ('vinc-ti', 'mat-ti', (select id from public.empresas limit 1), 'equipamento', 'ast-1', '#P1 · Notebook colab', 'pilula'),
  ('vinc-rascunho', 'mat-colab', (select id from public.empresas limit 1), 'colaborador', 'emp-colab', 'Colab', 'pilula');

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

-- Lote 2 · audiência: publicado 'empresa' alcança todos; 'ti' só T.I. (e o autor)
select harness.rodar('materiais', 'M8 colaborador e RH não veem publicado só T.I.', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-ti'$s$, 0);
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-admin'$s$, 1);
  end $x$$q$);
select harness.rodar('materiais', 'M9 RH não vê publicado só T.I. nem rascunho alheio', 'ok', :'rh', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id in ('mat-ti', 'mat-colab-ti', 'mat-colab')$s$, 0);
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-admin'$s$, 1);
  end $x$$q$);
select harness.rodar('materiais', 'M10 suporte da T.I. vê publicado só T.I. e rascunho', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id in ('mat-ti', 'mat-colab-ti', 'mat-colab')$s$, 3);
  end $x$$q$);
select harness.rodar('materiais', 'M11 autor mantém acesso ao próprio só T.I.', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-colab-ti'$s$, 1);
  end $x$$q$);

-- Vínculo segue a leitura do artigo (ficha não fura audiência nem rascunho)
select harness.rodar('materiais', 'M12 vínculo de artigo só T.I./rascunho alheio não vaza para RH', 'ok', :'rh', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_vinculos where id in ('vinc-ti', 'vinc-rascunho')$s$, 0);
    perform harness.espera($s$select 1 from public.materiais_vinculos where id = 'vinc-empresa'$s$, 1);
  end $x$$q$);
select harness.rodar('materiais', 'M13 T.I. vê vínculos de todos os artigos da empresa', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_vinculos where id in ('vinc-empresa', 'vinc-ti', 'vinc-rascunho')$s$, 3);
  end $x$$q$);

-- Publicar vazio bloqueado no banco; rascunho vazio e categoria antiga, não
-- Trigger/check não são insufficient_privilege: o harness registra 'erro: <mensagem>'
select harness.rodar('materiais', 'M14 não publica material vazio (insert)',
  'erro: Não dá para publicar um material vazio. Escreva o passo a passo ou salve como rascunho.', :'admin', 'authenticated',
  $q$insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado)
     values (public.empresa_atual(), 'Vazio', 'Procedimentos', '00000000-0000-0000-0000-000000000001', true)$q$);
select harness.rodar('materiais', 'M15 audiência fora da lista é bloqueada',
  'erro: new row for relation "materiais_apoio" violates check constraint "materiais_apoio_audiencia_check"', :'admin', 'authenticated',
  $q$insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo)
     values (public.empresa_atual(), 'X', 'Procedimentos', '00000000-0000-0000-0000-000000000001', true, 'todos',
             '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'::jsonb)$q$);
select harness.rodar('materiais', 'M16 categoria antiga continua legível e editável', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    update public.materiais_apoio set titulo = 'Publicado pela T.I. (revisado)' where id = 'mat-admin';
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mat-admin' and categoria = 'Geral'$s$, 1);
  end $x$$q$);

-- Limpeza
delete from public.materiais_vinculos where material_id in ('mat-colab', 'mat-admin', 'mat-ti', 'mat-colab-ti');
delete from public.materiais_apoio where id in ('mat-colab', 'mat-admin', 'mat-ti', 'mat-colab-ti');
