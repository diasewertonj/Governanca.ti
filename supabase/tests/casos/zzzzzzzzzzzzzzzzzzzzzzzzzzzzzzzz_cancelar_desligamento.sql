\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'

-- A1-02 · Cancelar desligamento com reversão (20270146000000_cancelar_desligamento.sql)
create or replace function harness.cd_base() returns void language plpgsql as $f$
begin
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id) values
    ('emp-cd-sai', 'MCDS', 'Pessoa Sai CD', 'cdsai@x.test', 'Vendedor', 'dep-1', 'ativo', 'colaborador', '2026-01-01', 'emp-0001');
  insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
    solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, colaborador_id, offboarding, empresa_id) values
    ('tkt-cd', '#CD-1', 'Desligamento CD', 'd', 'offboarding', 'Offboarding', 'alta', 'em_andamento', 'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH',
     'emp-cd-sai', '{"colaboradorId":"emp-cd-sai","checklist":[]}', 'emp-0001');
  insert into public.colaborador_recursos (id, colaborador_id, tipo, nome, identificador, empresa_id) values
    ('rec-cd', 'emp-cd-sai', 'conta', 'Slack', 'cdsai', 'emp-0001');
  insert into public.processo_itens (id, chamado_id, tipo, titulo, recurso_id, ordem, empresa_id) values
    ('i-cd-blq',  'tkt-cd', 'tarefa', 'Bloquear acessos', null, 1, 'emp-0001'),
    ('i-cd-mail', 'tkt-cd', 'email', 'Caixa de e-mail', null, 2, 'emp-0001'),
    ('i-cd-drv',  'tkt-cd', 'dados_drive', 'Arquivos da pessoa (nuvem)', null, 3, 'emp-0001'),
    ('i-cd-cta',  'tkt-cd', 'encerrar_recurso', 'Slack', 'rec-cd', 4, 'emp-0001');
end $f$;
grant execute on all functions in schema harness to anon, authenticated, service_role;

select harness.rodar('cancelar-desligamento', 'D1 RH não cancela depois de "Bloquear acessos"',
  'erro: A T.I. já fez passos que mudam cadastro, acesso ou inventário (Bloquear acessos). Peça o cancelamento à T.I. pela conversa: ela reverte esses passos.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-blq', 'feito');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}', true);
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou', true);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D2 RH não cancela depois do e-mail encaminhado (nem por cancelar_chamado)', 'bloqueado', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-mail', 'feito', null, '{"destino":"redirecionar","destino_colaborador_id":"emp-sup"}');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}', true);
    perform public.cancelar_chamado('tkt-cd', 'engano', 'Pessoa ficou');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D3 T.I. sem ciência: arquivos passados pedem confirmação',
  'erro: Estes passos já foram feitos e precisam ser revertidos: Arquivos da pessoa (nuvem). Confirme que vai revertê-los para cancelar.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-drv', 'feito', null, '{"destino":"transferir","destino_colaborador_id":"emp-sup"}');
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D4 lembrete diz o que desfazer e vence hoje; agendamento do passo é cancelado', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-blq', 'feito');
    perform public.registrar_item_processo('i-cd-mail', 'feito', null, '{"destino":"redirecionar","destino_colaborador_id":"emp-sup","lembrete_em":"2027-06-01"}');
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou', true);
    reset role;
    perform harness.espera($s$select 1 from public.lembretes l where l.chamado_id = 'tkt-cd' and l.status = 'aberto' and l.vence_em = current_date
      and l.descricao like '%Bloquear acessos (desbloquear a entrada no Microsoft 365 / Google Workspace)%'
      and l.descricao like '%Caixa de e-mail (tirar o encaminhamento para %'$s$, 1);
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-cd' and item_id = 'i-cd-mail' and status = 'cancelado'$s$, 1);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D5 T.I. reverte no processo cancelado; a conta volta e o lembrete se conclui', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-blq', 'feito');
    perform public.registrar_item_processo('i-cd-cta', 'feito', null, '{"destino":"suspender"}');
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou', true);
    perform public.desfazer_item_processo('i-cd-cta', 'Conta reativada');
    reset role;
    perform harness.espera($s$select 1 from public.colaborador_recursos where id = 'rec-cd' and status = 'ativo'$s$, 1);
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-cd' and status = 'aberto'$s$, 1);
    set local role authenticated;
    perform public.desfazer_item_processo('i-cd-blq', 'Desbloqueado no M365');
    reset role;
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-cd' and status = 'feito'$s$, 1);
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-cd' and status = 'cancelado'$s$, 1);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D6 RH não reverte passo do processo cancelado', 'bloqueado', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-blq', 'feito');
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou', true);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}', true);
    perform public.desfazer_item_processo('i-cd-blq', 'Tentativa do RH');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D7 pessoa já desligada depois: não devolve conta pelo processo cancelado',
  'erro: A pessoa já está desligada: não há o que devolver a ela.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-cta', 'feito', null, '{"destino":"suspender"}');
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou', true);
    reset role;
    update public.colaboradores set status = 'desligado' where id = 'emp-cd-sai';
    set local role authenticated;
    perform public.desfazer_item_processo('i-cd-cta', 'Reativar a conta');
  end $x$$q$);
