\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

-- Lote 2 · Frente A: auditoria de quem importou/cadastrou pessoa e equipamento
-- (cadastro_eventos, mesmo padrão das outras tabelas) e a base do cartão
-- Configuração inicial. Banco com mais de uma empresa nos cenários sem login.

select harness.rodar('lote2', 'I1 RH importa pessoa e o histórico guarda quem importou', 'ok', :'rh', 'authenticated',
  $q$do $x$ begin
    insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao)
      values ('emp-imp1', 'IMP1', 'Importada Um', 'imp1@x.test', 'Analista', 'dep-1', 'ativo', 'colaborador', '2026-01-01');
    -- O histórico é leitura só da T.I. (cadastro_eventos_ler): o RH importa,
    -- mas quem confere o registro é o suporte.
    perform harness.espera($s$select 1 from public.cadastro_eventos
      where entidade = 'colaboradores' and registro = 'emp-imp1'$s$, 0);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.cadastro_eventos
      where entidade = 'colaboradores' and registro = 'emp-imp1' and acao = 'criado'
        and empresa_id = 'emp-0001' and por = 'emp-rh'$s$, 1);
  end $x$$q$);

select harness.rodar('lote2', 'I2 suporte importa equipamento e o histórico guarda quem importou', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica)
      values ('ast-imp1', 'PAT-IMP1', 'Notebook importado', 'hardware', 'Dell', 'Latitude', 'SN-IMP1', 'disponivel', 'Estoque de T.I.');
    perform harness.espera($s$select 1 from public.cadastro_eventos
      where entidade = 'ativos' and registro = 'ast-imp1' and acao = 'criado'
        and empresa_id = 'emp-0001' and por = 'emp-sup'$s$, 1);
  end $x$$q$);

-- Sem login e com 2 empresas: o evento nasce com a empresa DO REGISTRO
-- (regressão do Lote 1 aplicada aos triggers novos)
select harness.rodar('lote2', 'I3 pessoa e equipamento sem login gravam a empresa do registro', 'ok', null, null,
  $q$do $x$ begin
    insert into public.contas (id, nome) values ('conta-l2', 'Conta L2');
    insert into public.empresas (id, conta_id, nome) values ('emp-l2', 'conta-l2', 'Empresa L2');
    perform set_config('app.empresa', '', true);
    perform set_config('request.jwt.claims', '', true);
    if public.empresa_atual() is not null then
      raise exception 'cenário inválido: empresa_atual deveria ser null com 2 empresas e sem login';
    end if;
    insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
      values ('emp-imp2', 'IMP2', 'Importada Dois', 'imp2@x.test', 'Analista', 'dep-1', 'ativo', 'colaborador', '2026-01-01', 'emp-0001');
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, empresa_id)
      values ('ast-imp2', 'PAT-IMP2', 'Monitor importado', 'periferico', 'LG', '24', 'SN-IMP2', 'disponivel', 'Estoque de T.I.', 'emp-0001');
    perform harness.espera($s$select 1 from public.cadastro_eventos
      where registro in ('emp-imp2', 'ast-imp2') and acao = 'criado'
        and empresa_id = 'emp-0001' and por is null$s$, 2);
  end $x$$q$);

select harness.rodar('lote2', 'I4 base da configuração inicial grava e lê como lista', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    update public.configuracoes_empresa set configuracao_inicial_base = '["dados","setores","termos"]'::jsonb;
    perform harness.espera($s$select 1 from public.configuracoes_empresa
      where configuracao_inicial_base = '["dados","setores","termos"]'::jsonb$s$, 1);
  end $x$$q$);

select harness.rodar('lote2', 'I5 base da configuração inicial recusa o que não é lista', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    begin
      update public.configuracoes_empresa set configuracao_inicial_base = '{"dados":true}'::jsonb;
      raise exception 'aceitou objeto onde devia ser lista';
    exception when check_violation then
      null; -- esperado
    end;
  end $x$$q$);
