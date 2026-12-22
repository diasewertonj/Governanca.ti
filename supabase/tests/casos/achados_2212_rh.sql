\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

-- Achados do teste "como usuário" (22/12) — RH: admissão e desligamento (20270135000000_achados_usuario_rh.sql)
-- 10 recolhido volta ao setor/estoque da T.I. · 13 entregue herda o setor da pessoa
-- 12/42 RH edita (campos seguros) e cancela com motivo · 16 destino coerente por tipo de passo
--
-- Cada cenário monta os próprios dados como dono do banco (harness.r2212_base) e depois age
-- com o login do papel ("set local role authenticated"); tudo é desfeito no fim do cenário.

create or replace function harness.r2212_base() returns void language plpgsql as $f$
begin
  insert into public.departamentos (id, nome, codigo, empresa_id) values ('dep-r22-com', 'Comercial R22', 'R22COM', 'emp-0001');
  -- Setor da T.I. (se a base já tiver um com código TI, o índice único segura e vale o existente)
  insert into public.departamentos (id, nome, codigo, empresa_id) values ('dep-r22-ti', 'T.I.', 'TI', 'emp-0001') on conflict do nothing;
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id) values
    ('emp-r22-sai',  'MR22S', 'Pessoa Sai R22',  'r22sai@x.test',  'Vendedor', 'dep-r22-com', 'ativo', 'colaborador', '2026-01-01', 'emp-0001'),
    ('emp-r22-novo', 'MR22N', 'Pessoa Nova R22', 'r22novo@x.test', 'Vendedora', 'dep-r22-com', 'ativo', 'colaborador', '2026-12-01', 'emp-0001');
  insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, custodiante_id, setor_id, empresa_id) values
    ('ast-r22-sai', 'R22-NB-1', 'Notebook R22', 'hardware', 'Dell', 'X', 'R22SN1', 'em_uso', 'Comercial R22', 'emp-r22-sai', 'dep-r22-com', 'emp-0001'),
    ('ast-r22-nb',  'R22-NB-2', 'Notebook R22', 'hardware', 'Dell', 'X', 'R22SN2', 'disponivel', 'Estoque de T.I.', null, null, 'emp-0001');
  insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, empresa_id) values
    ('hc-r22', 'ast-r22-sai', 'emp-r22-sai', 'Pessoa Sai R22', '2026-01-02', 'emp-0001');

  insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
    solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, colaborador_id, offboarding, onboarding, empresa_id) values
    ('tkt-r22-off', '#R22-1', 'Offboarding & Desligamento: Pessoa Sai R22', 'Desligamento de Pessoa Sai R22 · Vendedor. Último dia: 30/12/2026.',
     'offboarding', 'Offboarding', 'alta', 'aberto', 'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH', 'emp-r22-sai',
     '{"colaboradorId":"emp-r22-sai","dataDesligamento":"2026-12-30","redirecionarEmail":true,"redirecionarEmailParaId":"emp-sup","transferirDrive":false,"recolhimentoInstrucoes":"Na recepção","checklist":[]}',
     null, 'emp-0001'),
    ('tkt-r22-onb', '#R22-2', 'Admissão & Kit de Entrada: Pessoa Nova R22 (Vendedora)', 'Admissão', 'onboarding', 'Onboarding', 'alta', 'em_andamento',
     'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH', 'emp-r22-novo', null,
     '{"nomeColaborador":"Pessoa Nova R22","emailColaborador":"r22novo@x.test","cargo":"Vendedora","setorId":"dep-r22-com","dataAdmissao":"2026-12-01","papelAcessoSugerido":"colaborador","tipoComputador":"","perifericos":["Notebook"],"acessosSoftwares":[],"selecaoDefinida":true}',
     'emp-0001'),
    ('tkt-r22-onb2', '#R22-3', 'Admissão & Kit de Entrada: Futura R22 (Analista)', 'Admissão', 'onboarding', 'Onboarding', 'alta', 'aberto',
     'emp-rh', 'RH', 'rh@x.test', 'RH', 'RH', null, null,
     '{"nomeColaborador":"Futura R22","emailColaborador":"futura@x.test","cargo":"Analista","setorId":"dep-r22-com","dataAdmissao":"2027-01-04","papelAcessoSugerido":"colaborador","tipoComputador":"","perifericos":[],"acessosSoftwares":["Slack"],"selecaoDefinida":true}',
     'emp-0001');
  insert into public.processo_itens (id, chamado_id, tipo, titulo, ativo_id, ordem, empresa_id) values
    ('i-r22-dev',  'tkt-r22-off', 'devolver_equipamento', 'Notebook R22', 'ast-r22-sai', 1, 'emp-0001'),
    ('i-r22-mail', 'tkt-r22-off', 'email', 'Caixa de e-mail (Microsoft 365)', null, 2, 'emp-0001'),
    ('i-r22-drv',  'tkt-r22-off', 'dados_drive', 'Arquivos do OneDrive', null, 3, 'emp-0001'),
    ('i-r22-eqp',  'tkt-r22-onb', 'equipamento', 'Notebook', null, 1, 'emp-0001');
end $f$;

-- Setor de T.I. pela regra do banco (o sup lê departamentos)
create or replace function harness.r2212_eh_ti(p_setor text) returns boolean language sql as $f$
  select exists (select 1 from public.departamentos d where d.id = p_setor
                   and (upper(btrim(d.codigo)) in ('TI', 'T.I.') or upper(regexp_replace(d.nome, '[^[:alpha:]]', '', 'g')) = 'TI'
                        or d.nome ilike 'tecnologia%'))
$f$;
grant execute on all functions in schema harness to anon, authenticated, service_role;

-- 10 · recolhido volta ao estoque da T.I. ------------------------------------------------------------
select harness.rodar('achados-2212-rh', 'R1 devolução no desligamento: setor da T.I. e local "Estoque de T.I." (não fica no Comercial)', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-r22-dev', 'feito', null, '{"condicao":"bom"}');
    reset role;
    perform harness.espera($s$select 1 from public.ativos a where a.id = 'ast-r22-sai' and a.status = 'disponivel'
      and a.custodiante_id is null and a.localizacao_fisica = 'Estoque de T.I.' and harness.r2212_eh_ti(a.setor_id)$s$, 1);
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'R2 devolução com avaria: vai para manutenção, também no estoque da T.I.', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-r22-dev', 'feito', null, '{"condicao":"avaria"}');
    reset role;
    perform harness.espera($s$select 1 from public.ativos a where a.id = 'ast-r22-sai' and a.status = 'manutencao'
      and a.localizacao_fisica = 'Estoque de T.I.' and harness.r2212_eh_ti(a.setor_id)$s$, 1);
  end $x$$q$);

-- 13 · entregue herda o setor da pessoa ----------------------------------------------------------------
select harness.rodar('achados-2212-rh', 'R3 equipamento entregue pelo checklist herda o setor (e o local) da pessoa', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-r22-eqp', 'feito', null, '{"ativo_id":"ast-r22-nb"}');
    reset role;
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-r22-nb' and custodiante_id = 'emp-r22-novo'
      and setor_id = 'dep-r22-com' and localizacao_fisica = 'Comercial R22' and local_id is null$s$, 1);
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'R4 entrega desfeita: o equipamento volta ao setor/estoque da T.I.', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-r22-eqp', 'feito', null, '{"ativo_id":"ast-r22-nb"}');
    perform public.desfazer_item_processo('i-r22-eqp', 'Entregue por engano (teste)');
    reset role;
    perform harness.espera($s$select 1 from public.ativos a where a.id = 'ast-r22-nb' and a.custodiante_id is null
      and a.localizacao_fisica = 'Estoque de T.I.' and harness.r2212_eh_ti(a.setor_id)$s$, 1);
  end $x$$q$);

-- 16 · destino coerente por tipo de passo ----------------------------------------------------------------
select harness.rodar('achados-2212-rh', 'R5 arquivos não aceitam "suspender"',
  'erro: Destino "suspender" não vale para os arquivos. Escolha uma das opções da tela.', :'sup', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-r22-drv', 'feito', null, '{"destino":"suspender"}');
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'R6 caixa encaminhada exige quem recebe',
  'erro: Escolha quem recebe (Caixa de e-mail (Microsoft 365)).', :'sup', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-r22-mail', 'feito', null, '{"destino":"redirecionar"}');
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'R7 caixa: encaminhar, resposta automática e compartilhada; arquivos: arquivar', 'ok', :'sup', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-r22-mail', 'feito', null, '{"destino":"redirecionar","destino_colaborador_id":"emp-sup"}');
    perform public.registrar_item_processo('i-r22-drv', 'feito', 'Cópia no cofre', '{"destino":"arquivar"}');
    reset role;
    perform harness.espera($s$select 1 from public.processo_itens where id = 'i-r22-mail' and destino = 'redirecionar' and destino_colaborador_id = 'emp-sup'$s$, 1);
    perform harness.espera($s$select 1 from public.processo_itens where id = 'i-r22-drv' and destino = 'arquivar'$s$, 1);
    update public.processo_itens set destino = 'resposta_automatica', destino_colaborador_id = null where id = 'i-r22-mail';
    update public.processo_itens set destino = 'compartilhada', destino_colaborador_id = 'emp-sup' where id = 'i-r22-mail';
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'R8 conta não aceita destino de caixa ("resposta automática")',
  'erro: Destino "resposta_automatica" não vale para a conta. Escolha uma das opções da tela.', :'sup', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    insert into public.colaborador_recursos (id, colaborador_id, tipo, nome, identificador, empresa_id)
      values ('rec-r22', 'emp-r22-sai', 'conta', 'Slack', 'r22sai', 'emp-0001');
    insert into public.processo_itens (id, chamado_id, tipo, titulo, recurso_id, ordem, empresa_id)
      values ('i-r22-conta', 'tkt-r22-off', 'encerrar_recurso', 'Slack', 'rec-r22', 4, 'emp-0001');
    set local role authenticated;
    perform public.registrar_item_processo('i-r22-conta', 'feito', null, '{"destino":"resposta_automatica"}');
  end $x$$q$);

-- 12 · RH edita o pedido (campos seguros) --------------------------------------------------------------
select harness.rodar('achados-2212-rh', 'E1 RH altera último dia, tipo e observações do desligamento (vai para a conversa)', 'ok', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.editar_pedido_processo('tkt-r22-off',
      '{"dataDesligamento":"2027-01-08","tipoDesligamento":"pedido_demissao","observacoes":"Aviso cumprido","redirecionarEmailParaId":"emp-admin"}',
      'Data combinada com o gestor');
    reset role;
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-r22-off'
      and offboarding ->> 'dataDesligamento' = '2027-01-08' and offboarding ->> 'tipoDesligamento' = 'pedido_demissao'
      and offboarding ->> 'redirecionarEmailParaId' = 'emp-admin' and offboarding ->> 'colaboradorId' = 'emp-r22-sai'
      and descricao like '%Último dia: 08/01/2027.'$s$, 1);
    perform harness.espera($s$select 1 from public.chamado_mensagens where chamado_id = 'tkt-r22-off' and autor_id = 'emp-rh'
      and not eh_nota_interna and texto like 'Pedido alterado: %último dia%Motivo: Data combinada com o gestor'$s$, 1);
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'E2 checklist montado: ligar/desligar o redirecionamento não muda mais pelo pedido',
  'erro: A T.I. já usou redirecionar e-mails no checklist: isso não muda mais pelo pedido. Combine a mudança pela conversa do processo.', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.editar_pedido_processo('tkt-r22-off', '{"redirecionarEmail":false}');
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'E3 quem sai não muda pelo pedido',
  'erro: O campo "colaboradorId" não pode ser alterado no pedido.', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.editar_pedido_processo('tkt-r22-off', '{"colaboradorId":"emp-outro"}');
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'E4 último dia antes da admissão é recusado',
  'erro: O último dia não pode ser antes da admissão (01/01/2026).', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.editar_pedido_processo('tkt-r22-off', '{"dataDesligamento":"2025-12-01"}');
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'E5 tipo de desligamento fora da lista é recusado (também gravando direto)', 'ok', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    begin
      perform public.editar_pedido_processo('tkt-r22-off', '{"tipoDesligamento":"demitido"}');
      raise exception 'aceitou tipo inválido';
    exception when check_violation then
      if sqlerrm <> 'Tipo de desligamento inválido.' then raise; end if;
    end;
    reset role;
    begin
      update public.chamados set offboarding = offboarding || '{"tipoDesligamento":"demitido"}' where id = 'tkt-r22-off';
      raise exception 'gravou tipo inválido';
    exception when check_violation then
      if sqlerrm <> 'Tipo de desligamento inválido.' then raise; end if;
    end;
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'E6 admissão sem checklist: RH muda nome, cargo e kit (título acompanha)', 'ok', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.editar_pedido_processo('tkt-r22-onb2',
      '{"nomeColaborador":"Futura Silva R22","cargo":"Analista Sênior","perifericos":["Notebook","Mouse"],"acessosSoftwares":["Slack","Google Workspace"]}');
    reset role;
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-r22-onb2'
      and titulo = 'Admissão & Kit de Entrada: Futura Silva R22 (Analista Sênior)'
      and onboarding -> 'perifericos' = '["Notebook","Mouse"]'::jsonb
      and onboarding -> 'acessosSoftwares' = '["Slack","Google Workspace"]'::jsonb
      and onboarding ->> 'emailColaborador' = 'futura@x.test'$s$, 1);
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'E7 RH não sugere perfil da T.I.', 'erro: Acesso sugerido inválido.', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.editar_pedido_processo('tkt-r22-onb2', '{"papelAcessoSugerido":"ti_admin"}');
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'E8 admissão com cadastro feito e checklist montado: kit e cadastro travados; observações liberadas', 'ok', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    begin
      perform public.editar_pedido_processo('tkt-r22-onb', '{"perifericos":["Notebook","Monitor"],"cargo":"Gerente"}');
      raise exception 'alterou o kit depois do checklist';
    exception when check_violation then
      if sqlerrm not like 'A T.I. já usou % no checklist%' or sqlerrm not like '%kit%' or sqlerrm not like '%cargo%' then raise; end if;
    end;
    perform public.editar_pedido_processo('tkt-r22-onb', '{"observacoes":"Chega às 9h"}');
    reset role;
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-r22-onb' and onboarding ->> 'observacoes' = 'Chega às 9h'
      and onboarding -> 'perifericos' = '["Notebook"]'::jsonb$s$, 1);
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'E9 colaborador não altera pedido do RH', 'bloqueado', :'colab', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.editar_pedido_processo('tkt-r22-onb2', '{"observacoes":"x"}');
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'E10 processo cancelado não se altera mais',
  'erro: Processo encerrado: o pedido não pode mais ser alterado.', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.cancelar_processo('tkt-r22-onb2', 'engano', 'Candidata desistiu');
    perform public.editar_pedido_processo('tkt-r22-onb2', '{"observacoes":"x"}');
  end $x$$q$);

-- 42 · RH cancela com motivo ----------------------------------------------------------------------------
select harness.rodar('achados-2212-rh', 'C1 RH cancela admissão sem passos feitos; o motivo vai para a conversa', 'ok', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.cancelar_processo('tkt-r22-onb2', 'engano', 'Candidata desistiu da vaga');
    reset role;
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-r22-onb2' and status = 'cancelado'
      and cancelado_por = 'emp-rh' and cancelamento_detalhe = 'Candidata desistiu da vaga'$s$, 1);
    perform harness.espera($s$select 1 from public.chamado_mensagens where chamado_id = 'tkt-r22-onb2' and not eh_nota_interna
      and texto = 'Processo cancelado pelo RH: Candidata desistiu da vaga'$s$, 1);
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'C2 RH não cancela depois que a T.I. recolheu o equipamento (a T.I. reverte e cancela)',
  'erro: A T.I. já fez passos que mudam cadastro, acesso ou inventário (Notebook R22). Peça o cancelamento à T.I. pela conversa: ela reverte esses passos.', :'sup', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.registrar_item_processo('i-r22-dev', 'feito', null, '{"condicao":"bom"}');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}', true);
    perform public.cancelar_processo('tkt-r22-off', 'engano', 'Pessoa ficou', true);
  end $x$$q$);

select harness.rodar('achados-2212-rh', 'C3 RH cancela sem descrever o motivo é recusado',
  'erro: Para cancelar uma admissão ou um desligamento, descreva o motivo.', :'rh', null,
  $q$do $x$ begin
    perform harness.r2212_base();
    set local role authenticated;
    perform public.cancelar_processo('tkt-r22-onb2', 'engano', '  ');
  end $x$$q$);
