\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

-- Achados de admissão/desligamento (20270130000002_achados_processos.sql)
-- 4: ordem segura no banco (destino da caixa/arquivos antes de encerrar a conta e liberar a licença)
-- 8: primeiro passo da T.I. atribui o técnico e tira de "Aguardando a T.I."

-- Depois da multiempresa, a carga sem login precisa da empresa da sessão
select set_config('app.empresa', 'emp-0001', false);
insert into public.licencas_software (id, nome, fornecedor, data_renovacao, empresa_id)
  select 'lic-ach365', 'Microsoft 365 Business Standard', 'MS', data_renovacao, empresa_id from public.licencas_software where id = 'lic-1';
insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao) values
  ('emp-achsai', 'MACH', 'Pessoa que sai', 'achsai@x.test', 'Analista', 'dep-1', 'ativo', 'colaborador', '2026-01-01');
insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
  solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, colaborador_id, offboarding) values
  ('tkt-ach', 'x', 'Desligamento Achados', 'd', 'offboarding', 'Offboarding', 'alta', 'aberto', 'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH',
   'emp-achsai', '{"colaboradorId":"emp-achsai","checklist":[]}');
insert into public.colaborador_recursos (id, colaborador_id, tipo, nome, identificador) values
  ('rec-ach365', 'emp-achsai', 'conta', 'Microsoft 365', 'outro@x.test');
insert into public.processo_itens (id, chamado_id, tipo, titulo, recurso_id, licenca_id, ordem) values
  ('a-mail',  'tkt-ach', 'email',            'Caixa de e-mail (Microsoft 365)', null, null, 1),
  ('a-drive', 'tkt-ach', 'dados_drive',      'Arquivos do OneDrive',            null, null, 2),
  ('a-conta', 'tkt-ach', 'encerrar_recurso', 'Microsoft 365',                   'rec-ach365', null, 3),
  ('a-lic',   'tkt-ach', 'liberar_licenca',  'Licença da conta',                null, 'lic-ach365', 4),
  ('a-gdrv',  'tkt-ach', 'dados_drive',      'Dados do Meu Drive',              null, null, 5),
  ('a-tar',   'tkt-ach', 'tarefa',           'Recolher crachá',                 null, null, 6);
select set_config('app.empresa', '', false);

-- 4 · Ordem segura -------------------------------------------------------------------------------
select harness.rodar('achados-proc', 'P1 encerrar a conta com caixa e arquivos pendentes é recusado (diz quais passos faltam)',
  'erro: Antes de encerrar a conta do Microsoft 365, resolva "Caixa de e-mail (Microsoft 365)" e "Arquivos do OneDrive": marque como feito ou "não se aplica" (agendar não libera). Depois do encerramento não dá mais para redirecionar nem transferir.',
  :'sup', 'authenticated',
  $q$select public.registrar_item_processo('a-conta', 'feito', null, '{"destino":"suspender"}')$q$);

select harness.rodar('achados-proc', 'P2 liberar a licença (plataforma pela licença ligada) com a caixa pendente é recusado',
  'erro: Antes de liberar a licença do Microsoft 365, resolva "Caixa de e-mail (Microsoft 365)": marque como feito ou "não se aplica" (agendar não libera). Depois do encerramento não dá mais para redirecionar nem transferir.',
  :'sup', 'authenticated',
  $q$do $x$ begin
    perform harness.assentos('lic-ach365', 5);
    perform public.alocar_licenca('lic-ach365', 'emp-achsai');
    perform public.registrar_item_processo('a-drive', 'nao_se_aplica', 'Sem arquivos');
    perform public.registrar_item_processo('a-lic', 'feito', null);
  end $x$$q$);

select harness.rodar('achados-proc', 'P3 caixa AGENDADA continua travando o encerramento', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('a-mail', 'pendente', 'Aguardando o gestor', '{"lembrete_em":"2027-01-10"}');
    perform public.registrar_item_processo('a-drive', 'feito', null, '{"destino":"transferir","destino_colaborador_id":"emp-sup"}');
    begin
      perform public.registrar_item_processo('a-conta', 'feito', null, '{"destino":"suspender"}');
      raise exception 'encerrou com a caixa agendada';
    exception when check_violation then
      if sqlerrm not like 'Antes de encerrar a conta do Microsoft 365, resolva "Caixa de e-mail (Microsoft 365)":%' then raise; end if;
    end;
    perform harness.espera($s$select 1 from public.colaborador_recursos where id = 'rec-ach365' and status = 'ativo'$s$, 1);
  end $x$$q$);

select harness.rodar('achados-proc', 'P4 marcar direto na tabela (cliente do banco) também é recusado', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    begin
      update public.processo_itens set status = 'feito' where id = 'a-conta';
      raise exception 'marcou direto na tabela';
    exception when check_violation then
      if sqlerrm not like 'Antes de encerrar a conta do Microsoft 365%' then raise; end if;
    end;
    perform harness.espera($s$select 1 from public.processo_itens where id = 'a-conta' and status = 'pendente'$s$, 1);
  end $x$$q$);

select harness.rodar('achados-proc', 'P5 destino resolvido (feito / não se aplica): encerra a conta e libera a licença; Google pendente não trava Microsoft', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform harness.assentos('lic-ach365', 5);
    perform public.alocar_licenca('lic-ach365', 'emp-achsai');
    perform public.registrar_item_processo('a-mail', 'feito', null, '{"destino":"transferir","destino_colaborador_id":"emp-sup"}');
    perform public.registrar_item_processo('a-drive', 'nao_se_aplica', 'Sem arquivos no OneDrive');
    perform public.registrar_item_processo('a-conta', 'feito', null, '{"destino":"suspender"}');
    perform public.registrar_item_processo('a-lic', 'feito', null);
    perform harness.espera($s$select 1 from public.colaborador_recursos where id = 'rec-ach365' and status = 'suspenso'$s$, 1);
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-ach365' and colaboradores_ids ? 'emp-achsai'$s$, 0);
    perform harness.espera($s$select 1 from public.processo_itens where id = 'a-gdrv' and status = 'pendente'$s$, 1);
  end $x$$q$);

select harness.rodar('achados-proc', 'P6 passo de outra plataforma (sem M365/Google) não é travado', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    insert into public.colaborador_recursos (id, colaborador_id, tipo, nome) values ('rec-ach-vpn', 'emp-achsai', 'conta', 'VPN');
    insert into public.processo_itens (id, chamado_id, tipo, titulo, recurso_id, ordem) values ('a-vpn', 'tkt-ach', 'encerrar_recurso', 'VPN', 'rec-ach-vpn', 7);
    perform public.registrar_item_processo('a-vpn', 'feito', null, '{"destino":"excluir"}');
    perform harness.espera($s$select 1 from public.processo_itens where id = 'a-vpn' and status = 'feito'$s$, 1);
  end $x$$q$);

-- 8 · Técnico do processo --------------------------------------------------------------------------
select harness.rodar('achados-proc', 'T1 primeiro passo da T.I. atribui o técnico e muda a situação para em andamento', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-ach' and status = 'aberto' and tecnico_responsavel_id is null$s$, 1);
    perform public.registrar_item_processo('a-tar', 'feito', null);
    perform harness.espera($s$select 1 from public.chamados c where c.id = 'tkt-ach' and c.status = 'em_andamento'
      and c.tecnico_responsavel_id = 'emp-sup'
      and c.tecnico_responsavel_nome = (select nome from public.colaboradores where id = 'emp-sup')$s$, 1);
  end $x$$q$);

select harness.rodar('achados-proc', 'T2 técnico já definido não é trocado por outro da T.I.', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.chamados set tecnico_responsavel_id = 'emp-admin', tecnico_responsavel_nome = 'Admin', status = 'em_andamento' where id = 'tkt-ach';
    perform public.registrar_item_processo('a-tar', 'feito', null);
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-ach' and tecnico_responsavel_id = 'emp-admin' and status = 'em_andamento'$s$, 1);
  end $x$$q$);

select harness.rodar('achados-proc', 'T3 RH lê o técnico atribuído no processo', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.registrar_item_processo('a-tar', 'feito', null);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-ach' and tecnico_responsavel_id = 'emp-sup'$s$, 1);
  end $x$$q$);
