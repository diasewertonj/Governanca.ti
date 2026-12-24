-- Anexo do chamado e imagem do material no Storage (20270142000000)
-- A4-02 (quem vê o chamado abre o anexo) e A4-R1 (imagem só de material visível)
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'
\set admin2 '{"sub":"00000000-0000-0000-0000-000000000021","email":"admin@y.test","role":"authenticated"}'
\set colab2 '{"sub":"00000000-0000-0000-0000-000000000022","email":"colab@y.test","role":"authenticated"}'

-- Dados fixos (como postgres; o último anexo de tkt-arq-1 simula um caminho alheio
-- gravado antes do gatilho)
begin;
select set_config('app.empresa', 'emp-0001', true);
insert into storage.objects (bucket_id, name) values
  ('documentos', 'emp-0001/usuarios/00000000-0000-0000-0000-000000000003/arq-abertura.pdf'),
  ('documentos', 'emp-0001/usuarios/00000000-0000-0000-0000-000000000003/arq-resposta.pdf'),
  ('documentos', 'emp-0001/usuarios/00000000-0000-0000-0000-000000000003/arq-interno.pdf'),
  ('documentos', 'emp-0001/usuarios/00000000-0000-0000-0000-000000000003/arq-alheio.pdf'),
  ('documentos', 'emp-0001/usuarios/00000000-0000-0000-0000-000000000005/arq-rh.pdf'),
  ('documentos', 'emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-publica.png'),
  ('documentos', 'emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-so-ti.png'),
  ('documentos', 'emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-rascunho.png'),
  ('documentos', 'emp-0001/materiais/00000000-0000-0000-0000-000000000002/arq-minha.png');
insert into public.chamados (id, empresa_id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
  solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, anexos) values
  ('tkt-arq-1', 'emp-0001', 'x', 't', 'd', 'suporte', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI',
   '[{"id":"a1","caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000003/arq-abertura.pdf"},
     {"id":"a2","caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000005/arq-rh.pdf"}]'),
  ('tkt-arq-2', 'emp-0001', 'x', 't', 'd', 'suporte', 'c', 'media', 'aberto', 'emp-outro', 'Outro', 'outro@x.test', 'A', 'TI',
   '[{"id":"a3","caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000003/arq-alheio.pdf"}]');
insert into public.chamado_mensagens (id, empresa_id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna, anexos) values
  ('m-arq-1', 'emp-0001', 'tkt-arq-1', 'emp-sup', 'Sup', 'ti_suporte', 'segue', false,
   '[{"id":"a4","caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000003/arq-resposta.pdf"}]'),
  ('m-arq-2', 'emp-0001', 'tkt-arq-1', 'emp-sup', 'Sup', 'ti_suporte', 'nota', true,
   '[{"id":"a5","caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000003/arq-interno.pdf"}]');
insert into public.materiais_apoio (id, empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo) values
  ('mat-arq-pub', 'emp-0001', 'Publicado', 'Geral', '00000000-0000-0000-0000-000000000003', true, 'empresa',
   '{"type":"doc","content":[{"type":"image","attrs":{"caminho":"emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-publica.png"}}]}'),
  ('mat-arq-ti', 'emp-0001', 'Só T.I.', 'Geral', '00000000-0000-0000-0000-000000000003', true, 'ti',
   '{"type":"doc","content":[{"type":"image","attrs":{"caminho":"emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-so-ti.png"}}]}'),
  ('mat-arq-ras', 'emp-0001', 'Rascunho', 'Geral', '00000000-0000-0000-0000-000000000003', false, 'empresa',
   '{"type":"doc","content":[{"type":"image","attrs":{"caminho":"emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-rascunho.png"}}]}');
commit;

-- Anexo do chamado ---------------------------------------------------------------
select harness.rodar('arquivos', 'AR1 solicitante abre o que a T.I. anexou (abertura e resposta); nota, chamado alheio e caminho forjado, não', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from storage.objects where name like '%/arq-abertura.pdf' or name like '%/arq-resposta.pdf'$s$, 2);
    perform harness.espera($s$select 1 from storage.objects where name like '%/arq-interno.pdf' or name like '%/arq-alheio.pdf' or name like '%/arq-rh.pdf'$s$, 0);
  end $x$$q$);
select harness.rodar('arquivos', 'AR2 RH (não vê o chamado de suporte) não abre os anexos dele', 'ok', :'rh', 'authenticated',
  $q$select harness.espera($s$select 1 from storage.objects where name like '%/usuarios/00000000-0000-0000-0000-000000000003/arq-%'$s$, 0)$q$);
select harness.rodar('arquivos', 'AR3 outra empresa (T.I. e colaborador) não lê anexo nem imagem', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from storage.objects where name like '%/arq-%'$s$, 0);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000022","email":"colab@y.test","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from storage.objects where name like '%/arq-%'$s$, 0);
  end $x$$q$);
select harness.rodar('arquivos', 'AR4 colaborador não grava na conversa o caminho de arquivo alheio', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna, anexos)
     values ('m-arq-3', 'tkt-arq-1', 'emp-colab', 'Colab', 'colaborador', 'x', false,
       '[{"caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000003/arq-interno.pdf"}]')$q$);
select harness.rodar('arquivos', 'AR5 colaborador não abre chamado apontando para arquivo alheio', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
       solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, anexos)
     values ('tkt-arq-3', '', 'x', 'y', 'suporte', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI',
       '[{"caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000005/arq-rh.pdf"}]')$q$);
select harness.rodar('arquivos', 'AR6 colaborador anexa o próprio arquivo na conversa', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    insert into storage.objects (bucket_id, name) values ('documentos', 'emp-0001/usuarios/00000000-0000-0000-0000-000000000002/arq-meu.pdf');
    insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna, anexos)
    values ('m-arq-4', 'tkt-arq-1', 'emp-colab', 'Colab', 'colaborador', 'x', false,
      '[{"caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000002/arq-meu.pdf"}]');
  end $x$$q$);
select harness.rodar('arquivos', 'AR7 T.I. também só anexa arquivo da própria pasta', 'bloqueado', :'sup', 'authenticated',
  $q$update public.chamados set anexos = anexos || '[{"caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000002/outro.pdf"}]'::jsonb
     where id = 'tkt-arq-1'$q$);
select harness.rodar('arquivos', 'AR8 T.I. altera chamado que já tem anexo de outra pessoa', 'ok', :'sup', 'authenticated',
  $q$select harness.afeta($s$update public.chamados set prioridade = 'alta', anexos = anexos where id = 'tkt-arq-1'$s$, 1)$q$);
select harness.rodar('arquivos', 'AR9 empresa 2 não anexa arquivo da empresa 1', 'bloqueado', :'colab2', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
       solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, anexos)
     values ('tkt-arq-4', '', 'x', 'y', 'suporte', 'c', 'media', 'aberto', 'e2-colab', 'Colab 2', 'colab@y.test', 'A', 'TI',
       '[{"caminho":"emp-0001/usuarios/00000000-0000-0000-0000-000000000022/x.pdf"}]')$q$);

-- Imagem do material ---------------------------------------------------------------
select harness.rodar('arquivos', 'MT1 colaborador lê (e lista) só imagem de publicado para todos e a própria', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from storage.objects where name like '%/materiais/%/arq-publica.png' or name like '%/materiais/%/arq-minha.png'$s$, 2);
    perform harness.espera($s$select 1 from storage.objects where name like '%/materiais/%/arq-so-ti.png' or name like '%/materiais/%/arq-rascunho.png'$s$, 0);
  end $x$$q$);
select harness.rodar('arquivos', 'MT2 T.I. lê todas', 'ok', :'sup', 'authenticated',
  $q$select harness.espera($s$select 1 from storage.objects where name like '%/materiais/%/arq-%'$s$, 4)$q$);
select harness.rodar('arquivos', 'MT3 colaborador não põe imagem "só T.I." no próprio rascunho', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, conteudo)
     values (public.empresa_atual(), 'x', 'Geral', auth.uid(), false,
       '{"type":"doc","content":[{"type":"image","attrs":{"caminho":"emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-so-ti.png"}}]}')$q$);
select harness.rodar('arquivos', 'MT4 nem escondendo o caminho fora de um bloco de imagem', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, conteudo)
     values (public.empresa_atual(), 'x', 'Geral', auth.uid(), false,
       '{"type":"doc","x":{"caminho":"emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-rascunho.png"}}')$q$);
select harness.rodar('arquivos', 'MT5 colaborador usa a própria imagem e a de um material que vê', 'ok', :'colab', 'authenticated',
  $q$insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, conteudo)
     values (public.empresa_atual(), 'x', 'Geral', auth.uid(), false,
       '{"type":"doc","content":[{"type":"image","attrs":{"caminho":"emp-0001/materiais/00000000-0000-0000-0000-000000000002/arq-minha.png"}},
                                 {"type":"image","attrs":{"caminho":"emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-publica.png"}}]}')$q$);
select harness.rodar('arquivos', 'MT6 envio na própria pasta já pode ser lido', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    insert into storage.objects (bucket_id, name) values ('documentos', 'emp-0001/materiais/00000000-0000-0000-0000-000000000002/arq-nova.png');
    perform harness.espera($s$select 1 from storage.objects where name like '%/arq-nova.png'$s$, 1);
  end $x$$q$);
select harness.rodar('arquivos', 'MT7 não envia imagem para a pasta de outro login', 'bloqueado', :'colab', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', 'emp-0001/materiais/00000000-0000-0000-0000-000000000003/arq-x.png')$q$);

-- Limpeza
delete from public.materiais_apoio where id like 'mat-arq-%';
delete from public.chamado_mensagens where id like 'm-arq-%';
delete from public.chamado_eventos where chamado_id like 'tkt-arq-%';
delete from public.chamados where id like 'tkt-arq-%';
delete from storage.objects where name like '%/arq-%';
