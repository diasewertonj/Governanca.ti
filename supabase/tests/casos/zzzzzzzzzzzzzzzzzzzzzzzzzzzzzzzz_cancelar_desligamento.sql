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

select harness.rodar('cancelar-desligamento', 'D2 RH não cancela depois do e-mail encaminhado',
  'erro: A T.I. já fez passos que mudam cadastro, acesso ou inventário (Caixa de e-mail). Peça o cancelamento à T.I. pela conversa: ela reverte esses passos.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-mail', 'feito', null, '{"destino":"redirecionar","destino_colaborador_id":"emp-sup"}');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}', true);
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou');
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

-- Revisão do PR #230 -------------------------------------------------------------------------------
-- Desligamento com equipamento, licença e linha; admissão com cadastro e acesso.
create or replace function harness.cd_extra() returns void language plpgsql as $f$
begin
  perform harness.cd_base();
  insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, custodiante_id, empresa_id) values
    ('ast-cd', 'CD-NB-1', 'Notebook CD', 'hardware', 'Dell', 'X', 'CDSN1', 'em_uso', 'Comercial', 'emp-cd-sai', 'emp-0001');
  insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, empresa_id) values
    ('hc-cd', 'ast-cd', 'emp-cd-sai', 'Pessoa Sai CD', '2026-01-02', 'emp-0001');
  insert into public.licencas_software (id, nome, fornecedor, assentos_totais, colaboradores_ids, data_renovacao, empresa_id) values
    ('lic-cd', 'Licença CD', 'X', 5, '["emp-cd-sai"]', '2027-12-31', 'emp-0001');
  insert into public.linhas_telefonicas (id, numero, valor_mensal, dia_vencimento, colaborador_id, empresa_id) values
    ('lin-cd', '(11) 95555-0146', 50, 5, 'emp-cd-sai', 'emp-0001');
  insert into public.processo_itens (id, chamado_id, tipo, titulo, ativo_id, licenca_id, linha_id, ordem, empresa_id) values
    ('i-cd-eqp', 'tkt-cd', 'devolver_equipamento', 'Notebook CD', 'ast-cd', null, null, 5, 'emp-0001'),
    ('i-cd-lic', 'tkt-cd', 'liberar_licenca', 'Licença CD', null, 'lic-cd', null, 6, 'emp-0001'),
    ('i-cd-lin', 'tkt-cd', 'liberar_linha', 'Linha CD', null, null, 'lin-cd', 7, 'emp-0001');
end $f$;
-- T.I. conclui os três passos e cancela
create or replace function harness.cd_feitos() returns void language plpgsql as $f$
begin
  perform public.registrar_item_processo('i-cd-eqp', 'feito', null, '{"condicao":"bom"}');
  perform public.registrar_item_processo('i-cd-lic', 'feito');
  update public.linhas_telefonicas set colaborador_id = null where id = 'lin-cd';
  perform public.registrar_item_processo('i-cd-lin', 'feito');
  perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou', true);
end $f$;
create or replace function harness.cd_admissao() returns void language plpgsql as $f$
begin
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000cd', 'cdnovo@x.test');
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id) values
    ('emp-cd-novo', 'MCDN', 'Pessoa Nova CD', 'cdnovo@x.test', 'Vendedor', 'dep-1', 'ativo', 'colaborador', '2026-12-01', 'emp-0001');
  insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
    solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, colaborador_id, onboarding, empresa_id) values
    ('tkt-cd-adm', '#CD-2', 'Admissão CD', 'd', 'onboarding', 'Onboarding', 'alta', 'em_andamento', 'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH',
     'emp-cd-novo', '{"nomeColaborador":"Pessoa Nova CD"}', 'emp-0001');
  insert into public.processo_itens (id, chamado_id, tipo, titulo, status, ordem, empresa_id) values
    ('i-cd-cad', 'tkt-cd-adm', 'cadastro', 'Cadastrar colaborador', 'feito', 1, 'emp-0001'),
    ('i-cd-log', 'tkt-cd-adm', 'acesso_nexus', 'Login no Nexus', 'feito', 2, 'emp-0001');
end $f$;
grant execute on all functions in schema harness to anon, authenticated, service_role;

select harness.rodar('cancelar-desligamento', 'D8 RH ainda cancela quando não há passo feito', 'ok', :'rh', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D9 T.I. pelo cancelar_chamado com passo feito pede ciência',
  'erro: Estes passos já foram feitos e precisam ser revertidos: Bloquear acessos. Confirme que vai revertê-los para cancelar.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-blq', 'feito');
    perform public.cancelar_chamado('tkt-cd', 'engano', 'Pessoa ficou');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D10 conta que mudou na ficha depois não é reativada',
  'erro: Este item já mudou na ficha da pessoa depois deste processo: ajuste por lá.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-cta', 'feito', null, '{"destino":"suspender"}');
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou', true);
    reset role;
    update public.colaborador_recursos set status = 'excluido', chamado_encerramento = null where id = 'rec-cd';
    set local role authenticated;
    perform public.desfazer_item_processo('i-cd-cta', 'Reativar a conta');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D11 passo pendente ou "não se aplica" não se reverte', 'ok', :'sup', null,
  $q$do $x$ declare v text; begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-drv', 'nao_se_aplica', 'Sem arquivos');
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou');
    foreach v in array array['i-cd-blq', 'i-cd-drv'] loop
      begin
        perform public.desfazer_item_processo(v, 'Tentativa de reverter');
        raise exception 'reverteu %', v;
      exception when check_violation then
        if sqlerrm not in ('Este passo ainda está pendente.', 'O processo foi cancelado: só dá para reverter passos feitos.') then raise; end if;
      end;
    end loop;
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D12 equipamento, licença e linha voltam à pessoa', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_extra();
    set local role authenticated;
    perform harness.cd_feitos();
    perform public.desfazer_item_processo('i-cd-eqp', 'Entregue de volta');
    perform public.desfazer_item_processo('i-cd-lic', 'Licença devolvida');
    perform public.desfazer_item_processo('i-cd-lin', 'Linha devolvida');
    reset role;
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-cd' and custodiante_id = 'emp-cd-sai'$s$, 1);
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-cd' and colaboradores_ids ? 'emp-cd-sai'$s$, 1);
    perform harness.espera($s$select 1 from public.linhas_telefonicas where id = 'lin-cd' and colaborador_id = 'emp-cd-sai'$s$, 1);
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-cd' and status = 'feito'$s$, 1);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D13 o que passou por outra pessoa não é devolvido; "já ajustei" fecha sem mexer', 'ok', :'sup', null,
  $q$do $x$ declare v record; begin
    perform harness.cd_extra();
    set local role authenticated;
    perform harness.cd_feitos();
    reset role;
    insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, data_devolucao, empresa_id)
      values ('hc-cd-2', 'ast-cd', 'emp-sup', 'Sup', current_date, current_date, 'emp-0001');
    insert into public.licenca_atribuicoes (licenca_id, colaborador_id, inicio, fim)
      values ('lic-cd', 'emp-cd-sai', now() + interval '1 hour', now() + interval '2 hours');
    insert into public.linha_atribuicoes (linha_id, colaborador_id, inicio, fim)
      values ('lin-cd', 'emp-sup', now() + interval '1 hour', now() + interval '2 hours');
    set local role authenticated;
    for v in select * from (values
        ('i-cd-eqp', 'O equipamento passou por outra pessoa depois deste processo: ajuste pela ficha do ativo.'),
        ('i-cd-lic', 'A licença desta pessoa mudou depois deste processo: ajuste pela ficha do software.'),
        ('i-cd-lin', 'A linha passou por outra pessoa depois deste processo: ajuste pela ficha da linha.')) t(item, msg) loop
      begin
        perform public.desfazer_item_processo(v.item, 'Devolver à pessoa');
        raise exception 'devolveu %', v.item;
      exception when check_violation then
        if sqlerrm <> v.msg then raise; end if;
      end;
      perform public.desfazer_item_processo(v.item, 'Resolvido na ficha', '{"ja_ajustado":"true"}');
    end loop;
    reset role;
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-cd' and custodiante_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.processo_itens where chamado_id = 'tkt-cd' and observacao like 'Não devolvido (%): Resolvido na ficha'$s$, 3);
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-cd' and status = 'feito'$s$, 1);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D14 processo posterior da pessoa impede devolver',
  'erro: Há outro processo desta pessoa depois deste: ajuste pela ficha.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_extra();
    set local role authenticated;
    perform harness.cd_feitos();
    reset role;
    insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, colaborador_id, offboarding, empresa_id, data_criacao) values
      ('tkt-cd-2', '#CD-3', 'Outro', 'd', 'offboarding', 'Offboarding', 'alta', 'aberto', 'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH',
       'emp-cd-sai', '{"colaboradorId":"emp-cd-sai","checklist":[]}', 'emp-0001', now() + interval '1 hour');
    set local role authenticated;
    perform public.desfazer_item_processo('i-cd-eqp', 'Devolver à pessoa');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D15 pessoa desligada depois: "já ajustei" conclui o lembrete', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-cta', 'feito', null, '{"destino":"suspender"}');
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou', true);
    reset role;
    update public.colaboradores set status = 'desligado' where id = 'emp-cd-sai';
    set local role authenticated;
    perform public.desfazer_item_processo('i-cd-cta', 'Pessoa saiu depois', '{"ja_ajustado":"true"}');
    reset role;
    perform harness.espera($s$select 1 from public.colaborador_recursos where id = 'rec-cd' and status = 'suspenso'$s$, 1);
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-cd' and status = 'feito'$s$, 1);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D16 "já ajustei" não fecha o que ainda dá para reverter',
  'erro: Este passo ainda pode ser revertido: use "Reverter".', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_extra();
    set local role authenticated;
    perform harness.cd_feitos();
    perform public.desfazer_item_processo('i-cd-eqp', 'Sem devolver', '{"ja_ajustado":"true"}');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D17 passo de outra empresa é recusado', 'bloqueado', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_base();
    insert into public.contas (id, nome) values ('conta-cd', 'Conta CD');
    insert into public.empresas (id, conta_id, nome) values ('emp-cd2', 'conta-cd', 'Outra');
    update public.processo_itens set empresa_id = 'emp-cd2' where id = 'i-cd-blq';
    set local role authenticated;
    perform public.desfazer_item_processo('i-cd-blq', 'Outra empresa');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D18 admissão cancelada: acesso ativo e cadastro ativo não revertem', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_admissao();
    set local role authenticated;
    perform public.cancelar_processo('tkt-cd-adm', 'engano', 'Desistiu', true);
    begin
      perform public.desfazer_item_processo('i-cd-log', 'Declarar bloqueado');
      raise exception 'reverteu o acesso ativo';
    exception when check_violation then
      if sqlerrm not like 'O login no Nexus ainda está ativo%' then raise; end if;
    end;
    perform public.desfazer_item_processo('i-cd-log', 'Cadastro inativado', '{"inativar":"true"}');
    perform public.desfazer_item_processo('i-cd-cad', 'Cadastro inativado');
    reset role;
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-cd-novo' and status = 'desligado'$s$, 1);
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-cd-adm' and colaborador_id = 'emp-cd-novo'$s$, 1);
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-cd-adm' and status = 'feito'$s$, 1);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D19 cadastro ativo não se declara inativado',
  'erro: O cadastro ainda está ativo: use "Inativar cadastro".', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_admissao();
    delete from public.processo_itens where id = 'i-cd-log';
    set local role authenticated;
    perform public.cancelar_processo('tkt-cd-adm', 'engano', 'Desistiu', true);
    perform public.desfazer_item_processo('i-cd-cad', 'Declarar inativo');
  end $x$$q$);

-- 2ª revisão do PR #230 ---------------------------------------------------------------------------
-- Admissão aberta DEPOIS de a pessoa já existir (processo com data posterior ao cadastro e ao login)
create or replace function harness.cd_ja_existia() returns void language plpgsql as $f$
begin
  perform harness.cd_admissao();
  update public.chamados set data_criacao = now() + interval '1 hour' where id = 'tkt-cd-adm';
end $f$;
grant execute on all functions in schema harness to anon, authenticated, service_role;

select harness.rodar('cancelar-desligamento', 'D20 quem já existia não é inativado pela admissão',
  'erro: Esta pessoa já existia antes desta admissão: o cadastro não é inativado por aqui. Se ela deve sair, abra um desligamento.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_ja_existia();
    set local role authenticated;
    perform public.cancelar_processo('tkt-cd-adm', 'engano', 'Desistiu', true);
    reset role;
    update public.processo_itens set status = 'feito' where id = 'i-cd-log';
    set local role authenticated;
    perform public.desfazer_item_processo('i-cd-log', 'Inativar quem já existia', '{"inativar":"true"}');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D21 cancelar admissão de quem já existia: cadastro e acesso ficam "Mantido", sem lembrete', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_ja_existia();
    set local role authenticated;
    perform public.cancelar_processo('tkt-cd-adm', 'engano', 'Desistiu', true);
    reset role;
    perform harness.espera($s$select 1 from public.processo_itens where chamado_id = 'tkt-cd-adm' and status = 'pendente' and observacao like 'Mantido:%'$s$, 2);
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-cd-adm'$s$, 0);
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-cd-novo' and status = 'ativo'$s$, 1);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D22 suporte não inativa um administrador ligado à admissão', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_admissao();
    perform set_config('request.jwt.claims', '', true);
    update public.colaboradores set role = 'ti_admin' where id = 'emp-cd-novo';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.cancelar_processo('tkt-cd-adm', 'engano', 'Desistiu', true);
    begin
      perform public.desfazer_item_processo('i-cd-log', 'Inativar administrador', '{"inativar":"true"}');
      raise exception 'inativou o administrador';
    exception when insufficient_privilege then
      if sqlerrm <> 'Só o dono da conta desliga ou reativa um administrador.' then raise; end if;
    end;
    reset role;
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-cd-novo' and status = 'ativo'$s$, 1);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D23 "já ajustei" e "inativar" não valem em processo aberto', 'ok', :'sup', null,
  $q$do $x$ declare v jsonb; begin
    perform harness.cd_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-blq', 'feito');
    foreach v in array array['{"ja_ajustado":"true"}'::jsonb, '{"inativar":"true"}'::jsonb] loop
      begin
        perform public.desfazer_item_processo('i-cd-blq', 'Processo aberto', v);
        raise exception 'aceitou %', v;
      exception when check_violation then
        if sqlerrm <> 'Isso só vale em processo cancelado.' then raise; end if;
      end;
    end loop;
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D24 licença apagada: "já ajustei" conclui o lembrete', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_extra();
    delete from public.processo_itens where id in ('i-cd-eqp', 'i-cd-lin');
    set local role authenticated;
    perform public.registrar_item_processo('i-cd-lic', 'feito');
    perform public.cancelar_processo('tkt-cd', 'engano', 'Pessoa ficou', true);
    reset role;
    delete from public.licenca_atribuicoes where licenca_id = 'lic-cd';
    delete from public.licencas_software where id = 'lic-cd';
    set local role authenticated;
    perform public.desfazer_item_processo('i-cd-lic', 'Licença encerrada', '{"ja_ajustado":"true"}');
    reset role;
    perform harness.espera($s$select 1 from public.lembretes where chamado_id = 'tkt-cd' and status = 'feito'$s$, 1);
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D25 inativar com conta ainda feita é recusado',
  'erro: Reverta antes os passos de contas, equipamentos, acessórios, licenças e linhas.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_admissao();
    insert into public.processo_itens (id, chamado_id, tipo, titulo, status, ordem, empresa_id)
      values ('i-cd-nova', 'tkt-cd-adm', 'conta', 'E-mail', 'feito', 3, 'emp-0001');
    set local role authenticated;
    perform public.cancelar_processo('tkt-cd-adm', 'engano', 'Desistiu', true);
    perform public.desfazer_item_processo('i-cd-log', 'Cedo demais', '{"inativar":"true"}');
  end $x$$q$);

-- 3ª revisão do PR #230 ---------------------------------------------------------------------------
select harness.rodar('cancelar-desligamento', 'D26 quem já existia e ganhou login agora: manda remover o acesso (sem "Inativar")',
  'erro: Esta pessoa já existia: remova o acesso dela em Pessoas e acessos e depois reverta.', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_ja_existia();
    update public.vinculos set criado_em = now() + interval '2 hours' where colaborador_id = 'emp-cd-novo';
    set local role authenticated;
    perform public.cancelar_processo('tkt-cd-adm', 'engano', 'Desistiu', true);
    perform public.desfazer_item_processo('i-cd-log', 'Declarar bloqueado');
  end $x$$q$);

select harness.rodar('cancelar-desligamento', 'D27 "já ajustei" não fecha licença que a pessoa ainda ocupa',
  'erro: A pessoa ainda ocupa o assento: use "Reverter".', :'sup', null,
  $q$do $x$ begin
    perform harness.cd_admissao();
    insert into public.licencas_software (id, nome, fornecedor, assentos_totais, colaboradores_ids, data_renovacao, empresa_id) values
      ('lic-cd-adm', 'Licença CD', 'X', 5, '["emp-cd-novo"]', '2027-12-31', 'emp-0001');
    insert into public.processo_itens (id, chamado_id, tipo, titulo, licenca_id, status, ordem, empresa_id)
      values ('i-cd-lica', 'tkt-cd-adm', 'licenca', 'Licença CD', 'lic-cd-adm', 'feito', 3, 'emp-0001');
    set local role authenticated;
    perform public.cancelar_processo('tkt-cd-adm', 'engano', 'Desistiu', true);
    perform public.desfazer_item_processo('i-cd-lica', 'Sem liberar', '{"ja_ajustado":"true"}');
  end $x$$q$);
