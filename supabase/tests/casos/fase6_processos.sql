\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'
\set anon '{"role":"anon"}'

-- Dados fixos da Fase 6 (como postgres)
insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica) values
  ('ast-9', '#P9', 'Notebook estoque', 'hardware', 'M', 'X', 'SN9', 'disponivel', 'estoque'),
  ('ast-t1', '#0101', 'Teclado USB', 'periferico', 'L', 'K120', 'SNT1', 'disponivel', 'estoque'),
  ('ast-m1', '#0102', 'Mouse USB', 'periferico', 'L', 'M90', 'SNM1', 'disponivel', 'estoque');
insert into public.estoque_itens (id, nome, tipo, quantidade) values ('est-mouse', 'Mouse USB', 'mouse', 5);
insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
  solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome) values
  ('tkt-onb', 'x', 'Admissão Nova', 'd', 'onboarding', 'Onboarding', 'alta', 'aberto', 'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH');
insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
  solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, colaborador_id, offboarding) values
  ('tkt-off6', 'x', 'Desligamento Outro', 'd', 'offboarding', 'Offboarding', 'critica', 'aberto', 'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH',
   'emp-outro', '{"colaboradorId":"emp-outro","checklist":[]}');
insert into public.colaborador_recursos (id, colaborador_id, tipo, nome, identificador) values
  ('rec-1', 'emp-outro', 'conta', 'Google Workspace', 'outro@x.test'),
  ('rec-2', 'emp-outro', 'acessorio', 'Fone de ouvido', null);
insert into public.processo_itens (id, chamado_id, tipo, titulo, ordem) values
  ('i-cad', 'tkt-onb', 'cadastro', 'Cadastrar colaborador', 1),
  ('i-conta', 'tkt-onb', 'conta', 'Google Workspace', 2),
  ('i-equip', 'tkt-onb', 'equipamento', 'Notebook', 3),
  ('i-tarefa', 'tkt-onb', 'tarefa', 'Configurar impressora', 4),
  ('i-termo', 'tkt-onb', 'termo', 'Termo de entrega', 5);
insert into public.processo_itens (id, chamado_id, tipo, titulo, recurso_id, ativo_id, licenca_id, ordem) values
  ('o-conta', 'tkt-off6', 'encerrar_recurso', 'Google Workspace', 'rec-1', null, null, 1),
  ('o-fone', 'tkt-off6', 'encerrar_recurso', 'Fone de ouvido', 'rec-2', null, null, 2),
  ('o-equip', 'tkt-off6', 'devolver_equipamento', 'Notebook outro', null, 'ast-2', null, 3),
  ('o-drive', 'tkt-off6', 'dados_drive', 'Dados do Meu Drive', null, null, null, 4);

-- Catálogo e leitura
select harness.rodar('fase6', 'K1 catálogo inicial com sugestões (M365, Google, Slack, kit)', 'ok', null, null,
  $q$do $x$ begin perform harness.espera($s$select 1 from public.catalogo_itens where sugerido_onboarding and ativo$s$, 6);
    perform harness.espera($s$select 1 from public.catalogo_itens where nome in ('Microsoft 365','Google Workspace','Slack')$s$, 3); end $x$$q$);
select harness.rodar('fase6', 'K2 colaborador lê catálogo mas não altera', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin perform harness.espera($s$select 1 from public.catalogo_itens where ativo$s$, 10);
    perform harness.afeta($s$update public.catalogo_itens set nome = 'x'$s$, 0); end $x$$q$);
select harness.rodar('fase6', 'K3 RH acompanha o checklist, colaborador não vê', 'ok', :'rh', 'authenticated',
  $q$do $x$ begin perform harness.espera($s$select 1 from public.processo_itens$s$, 9);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.processo_itens$s$, 0); end $x$$q$);
select harness.rodar('fase6', 'K4 RH não marca item', 'bloqueado', :'rh', 'authenticated',
  $q$select public.registrar_item_processo('i-tarefa', 'feito', 'x')$q$);
select harness.rodar('fase6', 'K5 anônimo não lê nada', 'bloqueado', :'anon', 'anon',
  $q$select * from public.processo_itens$q$);

-- Onboarding
select harness.rodar('fase6', 'N1 passo antes do cadastro é recusado', 'erro: Faça primeiro o passo "Cadastrar colaborador"', :'sup', 'authenticated',
  $q$select public.registrar_item_processo('i-conta', 'feito', null, '{"identificador":"nova@x.test"}')$q$);
select harness.rodar('fase6', 'N2 onboarding completo: cadastro, conta, notebook, tarefa, quem/quando, auditoria', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-onb' and colaborador_id = 'emp-outro'$s$, 1);
    perform public.registrar_item_processo('i-conta', 'feito', 'criada', '{"identificador":"outro@x.test"}');
    perform harness.espera($s$select 1 from public.colaborador_recursos r join public.processo_itens i on i.recurso_id = r.id
      where i.id = 'i-conta' and r.identificador = 'outro@x.test' and r.status = 'ativo'$s$, 1);
    perform public.registrar_item_processo('i-equip', 'feito', null, '{"ativo_id":"ast-9"}');
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-9' and custodiante_id = 'emp-outro' and status = 'em_uso'$s$, 1);
    perform harness.espera($s$select 1 from public.historico_custodia where ativo_id = 'ast-9' and data_devolucao is null$s$, 1);
    perform public.registrar_item_processo('i-tarefa', 'feito', 'ok', '{"lembrete_em":"2026-12-01"}');
    perform harness.espera($s$select 1 from public.processo_itens where id = 'i-tarefa' and concluido_por = 'emp-sup' and concluido_em is not null$s$, 1);
    perform harness.espera($s$select 1 from public.lembretes where item_id = 'i-tarefa' and vence_em = '2026-12-01' and criado_por = 'emp-sup'$s$, 1);
    perform harness.espera($s$select 1 from public.processo_eventos where chamado_id = 'tkt-onb' and acao = 'status_feito'$s$, 4);
  end $x$$q$);
select harness.rodar('fase6', 'N3 conta sem login informado é recusada', 'erro: Informe o login, e-mail ou nome do grupo criado', :'sup', 'authenticated',
  $q$do $x$ begin perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-conta', 'feito', null, '{}'); end $x$$q$);
select harness.rodar('fase6', 'N4 notebook já em uso não pode ser entregue', 'erro: O ativo #P1 não está disponível no estoque', :'sup', 'authenticated',
  $q$do $x$ begin perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-equip', 'feito', null, '{"ativo_id":"ast-1"}'); end $x$$q$);
select harness.rodar('fase6', 'N5 "não se aplica" exige motivo', 'erro: Informe o motivo para marcar como "não se aplica"', :'sup', 'authenticated',
  $q$select public.registrar_item_processo('i-tarefa', 'nao_se_aplica', null)$q$);
select harness.rodar('fase6', 'N6 passo com efeito no inventário não reabre', 'erro: Este passo já alterou o inventário e não pode ser reaberto. Ajuste pela ficha do colaborador ou do ativo.', :'sup', 'authenticated',
  $q$do $x$ begin perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-cad', 'pendente', null); end $x$$q$);
select harness.rodar('fase6', 'N7 concluir com pendências é recusado', 'erro: Ainda há 4 passo(s) pendente(s). Conclua ou marque como "não se aplica" com o motivo.', :'sup', 'authenticated',
  $q$select public.concluir_processo('tkt-onb')$q$);
select harness.rodar('fase6', 'N8 concluir onboarding com termo pendente gera lembrete', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-conta', 'feito', null, '{"identificador":"outro@x.test"}');
    perform public.registrar_item_processo('i-equip', 'nao_se_aplica', 'usará equipamento próprio');
    perform public.registrar_item_processo('i-tarefa', 'feito', null);
    perform public.concluir_processo('tkt-onb');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-onb' and status = 'resolvido'$s$, 1);
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-onb' and titulo like 'Coletar assinatura do termo%'$s$, 1);
  end $x$$q$);

-- Desfazer a entrega do equipamento no checklist
select harness.rodar('fase6', 'D1 desfazer entrega: ativo volta ao estoque, custódia encerrada, termo não assinado cancelado, passo pendente', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-equip', 'feito', null, '{"ativo_id":"ast-9"}');
    update public.termos_responsabilidade set chamado_id = 'tkt-onb', ativo_ids = '["ast-9"]' where id = 'tr-2';
    perform public.desfazer_equipamento_processo('i-equip', 'Escolhi o notebook errado');
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-9' and custodiante_id is null and status = 'disponivel'$s$, 1);
    perform harness.espera($s$select 1 from public.historico_custodia where ativo_id = 'ast-9' and data_devolucao = current_date
      and motivo_devolucao like '%Escolhi o notebook errado'$s$, 1);
    perform harness.espera($s$select 1 from public.termos_responsabilidade where id = 'tr-2' and cancelado_em is not null$s$, 1);
    perform harness.espera($s$select 1 from public.processo_itens where id = 'i-equip' and status = 'pendente' and ativo_id is null
      and observacao = 'Desfeito: Escolhi o notebook errado'$s$, 1);
    perform public.registrar_item_processo('i-equip', 'feito', null, '{"ativo_id":"ast-9"}');
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-9' and custodiante_id = 'emp-outro'$s$, 1);
  end $x$$q$);
select harness.rodar('fase6', 'D2 termo já assinado com o equipamento bloqueia', 'erro: O termo #TR-2 já foi assinado com este equipamento: faça a devolução pela ficha do ativo.', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-equip', 'feito', null, '{"ativo_id":"ast-9"}');
    update public.termos_responsabilidade set chamado_id = 'tkt-onb', ativo_ids = '["ast-9"]', status_assinatura = 'assinado' where id = 'tr-2';
    perform public.desfazer_equipamento_processo('i-equip', 'Escolhi o notebook errado'); end $x$$q$);
select harness.rodar('fase6', 'D3 desfazer exige motivo', 'erro: Explique o motivo para desfazer o passo.', :'sup', 'authenticated',
  $q$select public.desfazer_item_processo('i-equip', ' ')$q$);
select harness.rodar('fase6', 'D4 passo ainda pendente não se desfaz', 'erro: Este passo ainda está pendente.', :'sup', 'authenticated',
  $q$select public.desfazer_item_processo('i-equip', 'Escolhi errado')$q$);
select harness.rodar('fase6', 'D5 RH não desfaz', 'bloqueado', :'rh', 'authenticated',
  $q$select public.desfazer_item_processo('i-equip', 'Escolhi errado')$q$);
select harness.rodar('fase6', 'D6 desfazer conta: sai da ficha, assento liberado, passo pendente sem login', 'ok', :'sup', 'authenticated',
  $q$do $x$ declare v_rec text; begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-conta', 'feito', null, '{"identificador":"errado@x.test"}');
    select recurso_id into v_rec from public.processo_itens where id = 'i-conta';
    perform harness.assentos('lic-1', 5);
    perform public.alocar_licenca('lic-1', 'emp-outro');
    perform public.desfazer_item_processo('i-conta', 'Login digitado errado', '{"liberar_licenca_id":"lic-1"}');
    perform harness.espera(format($s$select 1 from public.colaborador_recursos where id = %L$s$, v_rec), 0);
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-1' and colaboradores_ids ? 'emp-outro'$s$, 0);
    perform harness.espera($s$select 1 from public.processo_itens where id = 'i-conta' and status = 'pendente'
      and identificador is null and recurso_id is null and observacao = 'Desfeito: Login digitado errado'$s$, 1);
  end $x$$q$);
select harness.rodar('fase6', 'D7 cadastro com passos feitos não se desfaz', 'erro: Desfaça antes os passos que já usam esta pessoa (contas, equipamentos, acessórios, licenças, linhas e acesso).', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-conta', 'feito', null, '{"identificador":"outro@x.test"}');
    perform public.desfazer_item_processo('i-cad', 'Pessoa errada ligada'); end $x$$q$);
select harness.rodar('fase6', 'D8 desfazer cadastro solta a pessoa do processo; tarefa e "não se aplica" voltam a pendente', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-tarefa', 'feito', 'ok');
    perform public.desfazer_item_processo('i-tarefa', 'Ainda não foi feito');
    perform public.registrar_item_processo('i-equip', 'nao_se_aplica', 'traz o próprio');
    perform public.desfazer_item_processo('i-equip', 'Vai precisar sim');
    perform harness.espera($s$select 1 from public.processo_itens where id in ('i-tarefa', 'i-equip') and status = 'pendente'$s$, 2);
    perform public.desfazer_item_processo('i-cad', 'Pessoa errada ligada');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-onb' and colaborador_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-outro'$s$, 1);
  end $x$$q$);
select harness.rodar('fase6', 'D9 desfazer acessório devolve ao estoque e tira da ficha', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    insert into public.processo_itens (id, chamado_id, tipo, titulo, ordem) values ('i-mouse', 'tkt-onb', 'acessorio', 'Mouse', 9);
    insert into public.estoque_movimentos (item_id, tipo, quantidade, colaborador_id, chamado_id, motivo)
      values ('est-mouse', 'saida', 2, 'emp-outro', 'tkt-onb', 'Mouse');
    perform public.registrar_item_processo('i-mouse', 'feito', null, '{"identificador":"Mouse × 2"}');
    perform harness.espera($s$select 1 from public.estoque_itens where id = 'est-mouse' and quantidade = 3$s$, 1);
    perform public.desfazer_item_processo('i-mouse', 'Era teclado, não mouse');
    perform harness.espera($s$select 1 from public.estoque_itens where id = 'est-mouse' and quantidade = 5$s$, 1);
    perform harness.espera($s$select 1 from public.colaborador_recursos where colaborador_id = 'emp-outro' and tipo = 'acessorio' and nome = 'Mouse'$s$, 0);
  end $x$$q$);
select harness.rodar('fase6', 'C1 corrigir login: passo e ficha da pessoa', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-conta', 'feito', null, '{"identificador":"outr@x.test"}');
    perform public.corrigir_item_processo('i-conta', 'outro@x.test', 'login corrigido');
    perform harness.espera($s$select 1 from public.processo_itens i join public.colaborador_recursos r on r.id = i.recurso_id
      where i.id = 'i-conta' and i.identificador = 'outro@x.test' and r.identificador = 'outro@x.test' and i.status = 'feito'$s$, 1);
    perform harness.espera($s$select 1 from public.processo_eventos where item_id = 'i-conta' and acao = 'item_alterado'
      and detalhe->>'observacao' = 'login corrigido'$s$, 1);
  end $x$$q$);
select harness.rodar('fase6', 'C2 login só se corrige em conta ou grupo', 'erro: Só dá para corrigir o login ou e-mail de contas e grupos.', :'sup', 'authenticated',
  $q$do $x$ begin perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-tarefa', 'feito', 'ok');
    perform public.corrigir_item_processo('i-tarefa', 'x@x.test'); end $x$$q$);
select harness.rodar('fase6', 'C3 RH não corrige', 'bloqueado', :'rh', 'authenticated',
  $q$select public.corrigir_item_processo('i-conta', 'x@x.test')$q$);

-- Kit teclado + mouse (um passo, dois ativos)
select harness.rodar('fase6', 'E1 kit entrega teclado e mouse com tags próprias; desfazer devolve os dois', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    insert into public.processo_itens (id, chamado_id, tipo, titulo, ordem) values ('i-kit', 'tkt-onb', 'equipamento', 'Kit teclado e mouse', 9);
    perform public.registrar_item_processo('i-kit', 'feito', null, '{"ativo_id":"ast-t1","ativos_extras":["ast-m1"]}');
    perform harness.espera($s$select 1 from public.ativos where id in ('ast-t1', 'ast-m1') and custodiante_id = 'emp-outro' and status = 'em_uso'$s$, 2);
    perform harness.espera($s$select 1 from public.historico_custodia where ativo_id in ('ast-t1', 'ast-m1') and data_devolucao is null$s$, 2);
    perform harness.espera($s$select 1 from public.processo_itens where id = 'i-kit' and ativo_id = 'ast-t1'
      and ativos_extras = '["ast-m1"]'::jsonb and identificador = '#0101 + #0102'$s$, 1);
    perform public.desfazer_item_processo('i-kit', 'Kit trocado por um sem fio');
    perform harness.espera($s$select 1 from public.ativos where id in ('ast-t1', 'ast-m1') and custodiante_id is null and status = 'disponivel'$s$, 2);
    perform harness.espera($s$select 1 from public.processo_itens where id = 'i-kit' and status = 'pendente' and ativo_id is null and ativos_extras = '[]'::jsonb$s$, 1);
  end $x$$q$);
select harness.rodar('fase6', 'E2 a mesma peça duas vezes no kit é recusada', 'erro: O mesmo equipamento foi escolhido duas vezes', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-equip', 'feito', null, '{"ativo_id":"ast-t1","ativos_extras":["ast-t1"]}'); end $x$$q$);
select harness.rodar('fase6', 'E3 peça do kit indisponível recusa o passo inteiro', 'erro: O ativo #P1 não está disponível no estoque', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('i-cad', 'feito', null, '{"colaborador_id":"emp-outro"}');
    perform public.registrar_item_processo('i-equip', 'feito', null, '{"ativo_id":"ast-t1","ativos_extras":["ast-1"]}'); end $x$$q$);
select harness.rodar('fase6', 'E4 catálogo: fone, teclado e mouse com patrimônio; kit; fonte do notebook desativada', 'ok', null, null,
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.catalogo_itens where tipo = 'equipamento' and nome in ('Fone de ouvido', 'Teclado', 'Mouse', 'Kit teclado e mouse')$s$, 4);
    perform harness.espera($s$select 1 from public.catalogo_itens where tipo = 'acessorio' and ativo and nome in ('Fone de ouvido', 'Teclado', 'Mouse')$s$, 0);
    perform harness.espera($s$select 1 from public.catalogo_itens where nome = 'Fonte do notebook' and not ativo$s$, 1);
  end $x$$q$);

-- Offboarding
select harness.rodar('fase6', 'F1 conta sem destino é recusada', 'erro: Escolha o destino da conta (suspender, excluir, manter, transferir ou outro)', :'sup', 'authenticated',
  $q$select public.registrar_item_processo('o-conta', 'feito', null, '{}')$q$);
select harness.rodar('fase6', 'F2 concluir com itens ainda vinculados é recusado', 'erro: Ainda vinculado ao colaborador: 1 equipamento(s) sob custódia. Inclua esses itens no checklist.', :'sup', 'authenticated',
  $q$do $x$ begin
    -- Ordem segura: o destino do Drive antes de encerrar a conta Google
    perform public.registrar_item_processo('o-drive', 'feito', 'Drive para o líder', '{"destino_colaborador_id":"emp-sup","lembrete_em":"2026-12-15"}');
    perform public.registrar_item_processo('o-conta', 'feito', null, '{"destino":"suspender"}');
    perform public.registrar_item_processo('o-fone', 'feito', null, '{"condicao":"bom"}');
    perform public.registrar_item_processo('o-equip', 'nao_se_aplica', 'colaborador não devolveu ainda');
    perform public.concluir_processo('tkt-off6'); end $x$$q$);
select harness.rodar('fase6', 'F3 offboarding completo: conta suspensa, fone devolvido, notebook com avaria vai para manutenção, desligado', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('o-drive', 'feito', 'Drive para o líder', '{"destino_colaborador_id":"emp-sup"}');
    perform public.registrar_item_processo('o-conta', 'feito', 'suspensa no admin', '{"destino":"suspender","lembrete_em":"2026-12-10"}');
    perform public.registrar_item_processo('o-fone', 'feito', null, '{"condicao":"bom"}');
    perform public.registrar_item_processo('o-equip', 'feito', 'tela riscada', '{"condicao":"avaria"}');
    perform harness.espera($s$select 1 from public.colaborador_recursos where id = 'rec-1' and status = 'suspenso' and encerrado_por = 'emp-sup'$s$, 1);
    perform harness.espera($s$select 1 from public.colaborador_recursos where id = 'rec-2' and status = 'devolvido'$s$, 1);
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-2' and custodiante_id is null and status = 'manutencao'$s$, 1);
    perform harness.espera($s$select 1 from public.historico_custodia where id = 'h-2' and data_devolucao = current_date and motivo_devolucao like '%avaria%'$s$, 1);
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-off6' and vence_em = '2026-12-10'$s$, 1);
    insert into public.termos_responsabilidade (id, codigo, tipo, colaborador_id, colaborador_nome, colaborador_matricula,
      colaborador_cargo, colaborador_setor_nome, status_assinatura, responsavel_ti_id, responsavel_ti_nome, chamado_id, forma_assinatura)
    values ('tr-off6', '#TR-OFF6', 'devolucao', 'emp-outro', 'Outro', 'M6', 'A', 'TI', 'assinado', 'emp-sup', 'Sup', 'tkt-off6', 'documento');
    perform public.concluir_processo('tkt-off6');
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-outro' and status = 'desligado'$s$, 1);
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-off6' and status = 'resolvido'$s$, 1);
  end $x$$q$);
select harness.rodar('fase6', 'F6 concluir sem recibo gerado é recusado; passo concluído cancela o lembrete', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('o-drive', 'pendente', null, '{"lembrete_em":"2026-12-20"}');
    perform harness.espera($s$select 1 from public.lembretes where item_id = 'o-drive' and status = 'aberto'$s$, 1);
    perform public.registrar_item_processo('o-fone', 'feito', null, '{"condicao":"bom"}');
    perform public.registrar_item_processo('o-equip', 'feito', null, '{"condicao":"bom"}');
    perform public.registrar_item_processo('o-drive', 'feito', null, '{"destino_colaborador_id":"emp-sup"}');
    perform public.registrar_item_processo('o-conta', 'feito', null, '{"destino":"suspender"}');
    perform harness.espera($s$select 1 from public.lembretes where item_id = 'o-drive' and status = 'aberto'$s$, 0);
    begin
      perform public.concluir_processo('tkt-off6');
      raise exception 'concluiu sem recibo';
    exception when others then
      if sqlerrm not like 'O recibo de devolução ainda não foi gerado e assinado%' then raise; end if;
    end;
  end $x$$q$);
select harness.rodar('fase6', 'F5 desfazer no desligamento: conta volta ativa e notebook volta para a pessoa', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('o-drive', 'feito', null, '{"destino_colaborador_id":"emp-sup"}');
    perform public.registrar_item_processo('o-conta', 'feito', null, '{"destino":"suspender"}');
    perform public.registrar_item_processo('o-equip', 'feito', null, '{"condicao":"bom"}');
    perform public.desfazer_item_processo('o-conta', 'Conta ainda em uso pelo líder');
    perform public.desfazer_item_processo('o-equip', 'Notebook não foi devolvido ainda');
    perform harness.espera($s$select 1 from public.colaborador_recursos where id = 'rec-1' and status = 'ativo' and encerrado_em is null$s$, 1);
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-2' and custodiante_id = 'emp-outro' and status = 'em_uso'$s$, 1);
    perform harness.espera($s$select 1 from public.historico_custodia where id = 'h-2' and data_devolucao is null$s$, 1);
    perform harness.espera($s$select 1 from public.processo_itens where id in ('o-conta', 'o-equip') and status = 'pendente'
      and destino is null and condicao is null$s$, 2);
    perform harness.espera($s$select 1 from public.processo_itens where id = 'o-equip' and ativo_id = 'ast-2'$s$, 1);
  end $x$$q$);
select harness.rodar('fase6', 'F4 item de chamado encerrado não muda mais', 'erro: encerrado', :'sup', 'authenticated',
  $q$do $x$ begin perform public.cancelar_chamado('tkt-off6', 'engano', 'Aberto por engano');
    perform public.registrar_item_processo('o-drive', 'feito', null);
    exception when others then if sqlerrm like 'O chamado #CH-% já foi encerrado' then raise exception 'encerrado'; else raise; end if; end $x$$q$);

-- Termo: aceite eletrônico e dispensa
select harness.rodar('fase6', 'T1 colaborador e TI assinam: termo assinado eletronicamente com hash', 'ok', :'colab', 'authenticated',
  $q$do $x$ declare r jsonb; begin
    r := public.aceitar_termo('tr-1');
    if (r->>'colaborador')::boolean is not true or (r->>'assinado')::boolean then raise exception 'aceite colaborador %', r; end if;
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}', true);
    r := public.aceitar_termo('tr-1');
    if (r->>'assinado')::boolean is not true or length(r->>'hash') <> 64 then raise exception 'aceite TI %', r; end if;
    perform harness.espera($s$select 1 from public.termos_responsabilidade where id = 'tr-1' and forma_assinatura = 'eletronica'
      and aceite_colaborador_uid = '00000000-0000-0000-0000-000000000002' and aceite_ti_por = 'emp-sup'$s$, 1);
  end $x$$q$);
select harness.rodar('fase6', 'T2 outra pessoa não assina termo alheio', 'bloqueado', :'rh', 'authenticated',
  $q$select public.aceitar_termo('tr-1')$q$);
select harness.rodar('fase6', 'T3 aceitar duas vezes', 'erro: Você já aceitou este termo', :'colab', 'authenticated',
  $q$do $x$ begin perform public.aceitar_termo('tr-1'); perform public.aceitar_termo('tr-1'); end $x$$q$);
select harness.rodar('fase6', 'T4 colaborador não dispensa assinatura', 'bloqueado', :'colab', 'authenticated',
  $q$select public.dispensar_assinatura_termo('tr-1', 'x')$q$);
select harness.rodar('fase6', 'T5 TI dispensa com motivo', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin perform public.dispensar_assinatura_termo('tr-2', 'Colaborador não compareceu para assinar');
    perform harness.espera($s$select 1 from public.termos_responsabilidade where id = 'tr-2' and forma_assinatura = 'dispensada'$s$, 1);
  end $x$$q$);
select harness.rodar('fase6', 'T6 configuração traz o modelo RG.TI.002 da Qualidade', 'ok', null, null,
  $q$select harness.espera($s$select 1 from public.configuracoes_empresa where doc_devolucao->>'codigo' = 'RG.TI.002' and doc_devolucao->>'referencia' = 'POP.TI.013'$s$, 1)$q$);
