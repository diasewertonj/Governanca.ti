-- 21/12: abertura de chamado, autor da conversa e solução anterior (20270131000000)
\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

-- 1. Chamado forjado ao abrir
select harness.rodar('chamados_seg', 'A1 colaborador abre chamado comum; nome, data e situação vêm do banco', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, data_criacao, data_atualizacao)
    values ('tkt-seg-1', '', 'Mouse', 'Falhando', 'suporte', 'c', 'media', 'aberto', 'emp-colab',
      'Ana Admin', 'admin@x.test', 'Diretora', 'Diretoria', '2020-01-01', '2020-01-01');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-seg-1' and status = 'aberto'
      and solicitante_nome = 'Colab' and solicitante_email = 'colab@x.test' and solicitante_cargo = 'Analista'
      and data_criacao > now() - interval '1 minute' and codigo like '#CH-%'$s$, 1);
  end $x$$q$);
select harness.rodar('chamados_seg', 'A2 colaborador não abre chamado já resolvido pela T.I.', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome,
      resolucao_causa, resolucao_solucao, resolucao_tipo, resolvido_por, tecnico_responsavel_id)
    values ('tkt-seg-2', '', 'x', 'y', 'suporte', 'c', 'media', 'resolvido', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI',
      'uso', 'Resolvido sem a T.I.', 'definitiva', 'emp-sup', 'emp-sup')$q$);
select harness.rodar('chamados_seg', 'A3 colaborador não abre com técnico definido', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, tecnico_responsavel_id, tecnico_responsavel_nome)
    values ('tkt-seg-3', '', 'x', 'y', 'suporte', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI', 'emp-sup', 'Sup')$q$);
select harness.rodar('chamados_seg', 'A4 colaborador não abre "em andamento"', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome)
    values ('tkt-seg-4', '', 'x', 'y', 'suporte', 'c', 'media', 'em_andamento', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI')$q$);
select harness.rodar('chamados_seg', 'A5 colaborador não abre com 1ª resposta, avaliação ou reabertura', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, primeira_resposta_em, avaliacao, reaberturas)
    values ('tkt-seg-5', '', 'x', 'y', 'suporte', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI', now(), 5, 2)$q$);
select harness.rodar('chamados_seg', 'A6 colaborador não liga equipamento de outra pessoa', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, ativo_id)
    values ('tkt-seg-6', '', 'x', 'y', 'suporte', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI', 'ast-2')$q$);
select harness.rodar('chamados_seg', 'A7 colaborador liga o próprio equipamento', 'ok', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, ativo_id)
    values ('tkt-seg-7', '', 'x', 'y', 'suporte', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI', 'ast-1')$q$);
select harness.rodar('chamados_seg', 'A8 T.I. registra em nome de outra pessoa, já com técnico', 'ok', :'sup', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, tecnico_responsavel_id, tecnico_responsavel_nome)
    values ('tkt-seg-8', '', 'x', 'y', 'suporte', 'c', 'media', 'em_andamento', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI', 'emp-sup', 'Sup')$q$);

-- 2. Admissão/desligamento forjados
select harness.rodar('chamados_seg', 'B1 colaborador não abre desligamento', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome)
    values ('tkt-seg-b1', '', 'x', 'y', 'offboarding', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI')$q$);
select harness.rodar('chamados_seg', 'B2 colaborador não abre admissão', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome)
    values ('tkt-seg-b2', '', 'x', 'y', 'onboarding', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI')$q$);
select harness.rodar('chamados_seg', 'B3 colaborador não põe dados de desligamento num chamado comum', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, colaborador_id, offboarding)
    values ('tkt-seg-b3', '', 'x', 'y', 'suporte', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI',
      'emp-outro', '{"colaboradorId":"emp-outro"}')$q$);
select harness.rodar('chamados_seg', 'B4 RH abre desligamento pela tela', 'ok', :'rh', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, colaborador_id, offboarding)
    values ('tkt-seg-b4', '', 'Desligamento', 'y', 'offboarding', 'Offboarding de Colaborador', 'alta', 'aberto', 'emp-rh',
      'RH', 'rh@x.test', 'RH', 'RH', 'emp-admin', '{"colaboradorId":"emp-admin","checklist":[]}')$q$);
select harness.rodar('chamados_seg', 'B5 RH abre admissão pela tela', 'ok', :'rh', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, onboarding)
    values ('tkt-seg-b5', '', 'Admissão', 'y', 'onboarding', 'Onboarding de Colaborador', 'alta', 'aberto', 'emp-rh',
      'RH', 'rh@x.test', 'RH', 'RH', '{"nomeColaborador":"Nova"}')$q$);
select harness.rodar('chamados_seg', 'B6 RH não abre desligamento já resolvido', 'bloqueado', :'rh', 'authenticated',
  $q$insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, colaborador_id)
    values ('tkt-seg-b6', '', 'x', 'y', 'offboarding', 'c', 'alta', 'resolvido', 'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH', 'emp-outro')$q$);

-- 3. Autor da conversa
select harness.rodar('chamados_seg', 'C1 colaborador não se passa pela T.I. na conversa (nome e papel vêm do login)', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna, data_envio)
    values ('m-seg-1', 'tkt-1', 'emp-colab', 'Admin', 'ti_admin', 'Pode desconsiderar', false, '2020-01-01');
    perform harness.espera($s$select 1 from public.chamado_mensagens where id = 'm-seg-1'
      and autor_nome = 'Colab' and autor_papel = 'colaborador' and data_envio > now() - interval '1 minute'$s$, 1);
  end $x$$q$);
select harness.rodar('chamados_seg', 'C2 autor_id de outra pessoa continua recusado', 'bloqueado', :'colab', 'authenticated',
  $q$insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
    values ('m-seg-2', 'tkt-1', 'emp-sup', 'Sup', 'ti_suporte', 'oi', false)$q$);
select harness.rodar('chamados_seg', 'C3 T.I. escreve com o próprio nome e papel', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
    values ('m-seg-3', 'tkt-1', 'emp-sup', 'Outro nome', 'colaborador', 'Verificando', true);
    perform harness.espera($s$select 1 from public.chamado_mensagens where id = 'm-seg-3'
      and autor_nome = 'Sup' and autor_papel = 'ti_suporte'$s$, 1);
  end $x$$q$);

-- 4. Solução anterior guardada ao reabrir
select harness.rodar('chamados_seg', 'D1 reabrir guarda a solução que falhou', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    perform public.resolver_chamado('tkt-1', 'hardware', 'Troquei o mouse por um novo', 'definitiva');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    perform public.reabrir_chamado('tkt-1', 'O novo também falha');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and resolucao_solucao is null
      and solucao_anterior ->> 'solucao' = 'Troquei o mouse por um novo' and solucao_anterior ->> 'causa' = 'hardware'
      and solucao_anterior ->> 'resolvido_por' = 'emp-sup' and solucao_anterior ->> 'resolvido_em' is not null$s$, 1);
  end $x$$q$);
