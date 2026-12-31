\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set dono '{"sub":"00000000-0000-0000-0000-000000000099","email":"dono@plataforma.test","role":"authenticated"}'
\set colab1 '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup1 '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set cli '{"sub":"00000000-0000-0000-0000-000000000091","email":"dono@cliente.test","role":"authenticated"}'

-- Fase 13.4 · Painel da plataforma. Roda por último; cada cenário é desfeito no fim.
-- dono (00..99) é o login só da plataforma (zy_plataforma_dono.sql). O "cliente" é criado dentro de cada
-- cenário: conta + empresa + administrador, com login 00..91 ligado pelo e-mail.

-- Prepara um cliente com login, como a função de servidor faz (cria o login e registra o admin)
create function harness.cliente(p_plano text default 'essencial', p_teste boolean default true) returns jsonb
language plpgsql as $f$
declare v jsonb;
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
  v := public.plataforma_criar_conta('Cliente Teste', p_plano, p_teste, 14, 'Cliente Teste Ltda', null, 'Dono Cliente', 'dono@cliente.test');
  perform set_config('request.jwt.claims', '', true);
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000091', 'dono@cliente.test');
  perform public.registrar_admin_conta(v ->> 'colaborador_id');
  return v;
end $f$;
grant execute on function harness.cliente(text, boolean) to anon, authenticated, service_role;

-- Só o dono usa o painel -------------------------------------------------------------------
select harness.rodar('plataforma', 'PL01 o dono vê o resumo e a lista de contas', 'ok', :'dono', 'authenticated',
  $q$do $x$ declare v jsonb; begin
    v := public.plataforma_resumo();
    if not (v ? 'empresas') then raise exception 'resumo vazio'; end if;
    perform harness.espera($s$select 1 from public.plataforma_contas() where id = 'conta-0001' and plano = 'interno' and origem = 'interno'$s$, 1);
  end $x$$q$);
select harness.rodar('plataforma', 'PL02 suporte de T.I. não usa o painel', 'bloqueado', :'sup1', 'authenticated',
  $q$select public.plataforma_resumo()$q$);
select harness.rodar('plataforma', 'PL03 colaborador não lista as contas', 'bloqueado', :'colab1', 'authenticated',
  $q$select * from public.plataforma_contas()$q$);
select harness.rodar('plataforma', 'PL04 administrador de um cliente não usa o painel', 'bloqueado', null, null,
  $q$do $x$ begin
    perform harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    set local role authenticated;
    perform public.plataforma_criar_conta('Invasor', 'prestadora');
  end $x$$q$);
select harness.rodar('plataforma', 'PL05 sem login não cria conta pelo painel', 'bloqueado', null, 'anon',
  $q$select public.plataforma_criar_conta('X', 'essencial')$q$);
select harness.rodar('plataforma', 'PL06 navegador não chama o cadastro do site direto', 'bloqueado', null, 'anon',
  $q$select public.cadastrar_conta_site('Robô', 'robo@x.test', 'Robô SA', null, null, 'ip')$q$);

-- Criar conta, empresa e administrador ------------------------------------------------------
select harness.rodar('plataforma', 'PL07 criar conta pelo painel: teste de 14 dias, empresa padrão e administrador', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.espera(format($s$select 1 from public.contas where id = %L and situacao = 'teste' and plano = 'profissional'
      and teste_ate = current_date + 14 and origem = 'painel' and responsavel = 'Dono Cliente'$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.departamentos where empresa_id = %L$s$, v ->> 'empresa_id'), 6);
    perform harness.espera(format($s$select 1 from public.configuracoes_empresa where empresa_id = %L and nome_fantasia = 'Cliente Teste Ltda'$s$, v ->> 'empresa_id'), 1);
    perform harness.espera(format($s$select 1 from public.colaboradores where id = %L and role = 'ti_admin'
      and auth_user_id = '00000000-0000-0000-0000-000000000091'$s$, v ->> 'colaborador_id'), 1);
    perform harness.espera(format($s$select 1 from public.conta_admins where conta_id = %L$s$, v ->> 'conta_id'), 1);
    -- o administrador do cliente entra na empresa dele e administra a conta
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    if public.empresa_atual() is distinct from (v ->> 'empresa_id') or public.meu_papel() <> 'ti_admin' or not public.sou_admin_conta() then
      raise exception 'cliente não entrou na própria empresa';
    end if;
    perform harness.espera($s$select 1 from public.minha_conta() where situacao = 'teste' and dias_restantes = 14$s$, 1);
  end $x$$q$);
select harness.rodar('plataforma', 'PL08 ficha da conta: uso, limites e administradores, sem dados internos', 'ok', :'dono', null,
  $q$do $x$ declare v jsonb; f jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    f := public.plataforma_conta(v ->> 'conta_id');
    if (f ->> 'uso_empresas')::int <> 1 or (f ->> 'uso_usuarios')::int <> 1 or (f ->> 'limite_empresas')::int <> 1
       or jsonb_array_length(f -> 'empresas') <> 1 or jsonb_array_length(f -> 'empresas' -> 0 -> 'administradores') <> 1
       or f ? 'colaboradores' or f ? 'chamados' then
      raise exception 'ficha errada: %', f;
    end if;
  end $x$$q$);
select harness.rodar('plataforma', 'PL09 e-mail já em uso não vira administrador',
  'erro: Este e-mail já está em uso no Nexus. Entre com ele ou use outro e-mail.', :'dono', null,
  $q$select public.plataforma_criar_conta('Outro', 'essencial', true, 14, null, null, 'Fulano', 'colab@x.test')$q$);
select harness.rodar('plataforma', 'PL10 converter contato do site em conta marca o contato', 'ok', :'dono', null,
  $q$do $x$ declare v jsonb; begin
    insert into public.contatos_site (id, nome, email) values ('ct-1', 'Contato', 'contato@novo.test');
    v := public.plataforma_criar_conta('Novo', 'essencial', true, 14, null, null, null, null, null, 'ct-1');
    perform harness.espera(format($s$select 1 from public.contatos_site where id = 'ct-1' and atendido and conta_id = %L$s$, v ->> 'conta_id'), 1);
  end $x$$q$);

-- Limites (13.5: a cobrança é por assento; os limites antigos deixam de bloquear) ----------------
select harness.rodar('plataforma', 'PL11 Profissional não barra a 2ª empresa (o Essencial barra: seção 47, PS08)', 'ok', null, null,
  $q$do $x$ begin
    perform harness.cliente('profissional');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    perform public.criar_empresa('Segunda');
  end $x$$q$);
select harness.rodar('plataforma', 'PL12 limite antigo de ativos não barra mais o cadastro', 'ok', null, null,
  $q$do $x$ begin
    perform harness.cliente();
    update public.planos set limite_ativos = 1 where id = 'essencial';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    set local role authenticated;
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica)
      values ('ast-l1', '#L1', 'N1', 'hardware', 'M', 'X', 'SL1', 'disponivel', 'TI');
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica)
      values ('ast-l2', '#L2', 'N2', 'hardware', 'M', 'X', 'SL2', 'disponivel', 'TI');
  end $x$$q$);
select harness.rodar('plataforma', 'PL13 limite antigo de usuários não barra mais o login', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    update public.planos set limite_usuarios = 1 where id = 'essencial';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    perform public.conferir_limite('usuarios');
  end $x$$q$);
select harness.rodar('plataforma', 'PL14 muda de plano sem conferir os limites antigos de usuários e ativos', 'ok', :'dono', null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    update public.planos set limite_usuarios = 1, limite_ativos = 1 where id = 'prestadora';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_criar_empresa(v ->> 'conta_id', 'Filial');
    perform public.plataforma_mudar_plano(v ->> 'conta_id', 'prestadora');
  end $x$$q$);
select harness.rodar('plataforma', 'PL15 plano Prestadora não tem limite e a conta interna também não', 'ok', :'dono', null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('prestadora');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_criar_empresa(v ->> 'conta_id', 'Filial 1');
    perform public.plataforma_criar_empresa(v ->> 'conta_id', 'Filial 2');
    perform public.plataforma_criar_empresa(v ->> 'conta_id', 'Filial 3');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    perform public.criar_empresa('Mais uma da conta interna');
  end $x$$q$);

-- Situação da conta ---------------------------------------------------------------------------
select harness.rodar('plataforma', 'PL16 conta suspensa não acessa nada, mas vê o motivo', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'suspensa', 'Pagamento em atraso');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    set local role authenticated;
    if public.empresa_atual() is not null then raise exception 'entrou na empresa'; end if;
    perform harness.espera($s$select 1 from public.colaboradores$s$, 0);
    perform harness.espera($s$select 1 from public.departamentos$s$, 0);
    perform harness.espera($s$select 1 from public.minhas_empresas()$s$, 0);
    perform harness.espera($s$select 1 from public.minha_conta() where situacao = 'suspensa' and motivo = 'Pagamento em atraso'$s$, 1);
  end $x$$q$);
select harness.rodar('plataforma', 'PL17 conta suspensa não grava', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'suspensa', 'Pedido do cliente');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    set local role authenticated;
    insert into public.departamentos (id, nome, codigo, empresa_id) values ('dep-x', 'X', 'X', v ->> 'empresa_id');
  end $x$$q$);
select harness.rodar('plataforma', 'PL18 teste vencido lê mas não grava',
  'erro: O teste grátis terminou: o sistema está só para leitura. O responsável pela conta assina em Administração › Minha assinatura.', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    update public.contas set teste_ate = current_date - 1 where id = v ->> 'conta_id';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    set local role authenticated;
    perform harness.espera($s$select 1 from public.departamentos$s$, 6);
    perform harness.espera($s$select 1 from public.minha_conta() where situacao = 'teste_vencido'$s$, 1);
    insert into public.departamentos (id, nome, codigo) values ('dep-x', 'X', 'X');
  end $x$$q$);
select harness.rodar('plataforma', 'PL19 teste vencido não cria empresa nem dá acesso',
  'erro: O teste grátis terminou: o sistema está só para leitura. O responsável pela conta assina em Administração › Minha assinatura.', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('prestadora');
    update public.contas set teste_ate = current_date - 1 where id = v ->> 'conta_id';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    perform public.criar_empresa('Nova');
  end $x$$q$);
select harness.rodar('plataforma', 'PL20 prorrogar o teste e reativar devolvem a gravação (reativar volta ao teste)', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    update public.contas set teste_ate = current_date - 1 where id = v ->> 'conta_id';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    if public.plataforma_prorrogar_teste(v ->> 'conta_id', 7) <> current_date + 7 then raise exception 'prazo errado'; end if;
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'suspensa', 'Teste');
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'ativa');
    perform harness.espera(format($s$select 1 from public.contas where id = %L and situacao = 'teste' and motivo is null
      and teste_ate = current_date + 7$s$, v ->> 'conta_id'), 1);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    set local role authenticated;
    insert into public.departamentos (id, nome, codigo) values ('dep-x', 'X', 'X');
  end $x$$q$);
select harness.rodar('plataforma', 'PL21 suspender exige motivo', 'erro: Informe o motivo.', :'dono', null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'suspensa', ' ');
  end $x$$q$);
select harness.rodar('plataforma', 'PL22 a conta da plataforma não é suspensa',
  'erro: A conta da plataforma não pode ser suspensa nem cancelada.', :'dono', 'authenticated',
  $q$select public.plataforma_definir_situacao('conta-0001', 'suspensa', 'x')$q$);

-- Planos ----------------------------------------------------------------------------------------
select harness.rodar('plataforma', 'PL23 dono edita preço por assento e mínimo; plano novo aparece', 'ok', :'dono', 'authenticated',
  $q$do $x$ declare v text; begin
    perform public.plataforma_salvar_plano('essencial', 'Essencial', 12.90, 5, null, null, true);
    v := public.plataforma_salvar_plano(null, 'Empresarial', 9.90, 50, 200, 10, true);
    perform harness.espera($s$select 1 from public.planos where id = 'essencial' and preco_assento = 12.90 and minimo_assentos = 5$s$, 1);
    perform harness.espera(format($s$select 1 from public.planos where id = %L and volume_a_partir = 200 and volume_desconto = 10$s$, v), 1);
  end $x$$q$);
select harness.rodar('plataforma', 'PL24 administrador comum não muda planos', 'bloqueado', :'sup1', 'authenticated',
  $q$select public.plataforma_salvar_plano('essencial', 'Grátis', 0, 1, null, null, true)$q$);
select harness.rodar('plataforma', 'PL25 ninguém grava a tabela de planos direto', 'bloqueado', :'dono', 'authenticated',
  $q$update public.planos set preco_mensal = 0$q$);

-- Cadastro pelo site ---------------------------------------------------------------------------
select harness.rodar('plataforma', 'PL26 cadastro pelo site cria conta em teste, empresa e administrador', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    set local role service_role;
    v := public.cadastrar_conta_site('Maria Site', 'maria@site.test', 'Empresa do Site', '12.345.678/0001-90', '11 99999-0000', 'hash-1', 'profissional', 14, '1.0');
    reset role;
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000092', 'maria@site.test');
    set local role service_role;
    perform public.registrar_admin_conta(v ->> 'colaborador_id');
    reset role;
    perform harness.espera(format($s$select 1 from public.contas where id = %L and situacao = 'teste' and origem = 'site'
      and plano = 'profissional' and teste_ate = current_date + 14 and email = 'maria@site.test'$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.empresas where id = %L and nome = 'Empresa do Site'$s$, v ->> 'empresa_id'), 1);
    perform harness.espera(format($s$select 1 from public.vinculos where empresa_id = %L and papel = 'ti_admin'
      and auth_user_id = '00000000-0000-0000-0000-000000000092'$s$, v ->> 'empresa_id'), 1);
    perform harness.espera(format($s$select 1 from public.conta_admins where conta_id = %L$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.cadastros_site where conta_id = %L$s$, v ->> 'conta_id'), 1);
    -- a pessoa entra e enxerga só a empresa nova
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000092","role":"authenticated"}', true);
    set local role authenticated;
    perform harness.espera($s$select 1 from public.colaboradores$s$, 1);
    perform harness.espera($s$select 1 from public.ativos$s$, 0);
  end $x$$q$);
select harness.rodar('plataforma', 'PL27 limite de cadastros por endereço',
  'erro: Muitos cadastros a partir deste endereço. Tente de novo amanhã ou fale conosco pelo formulário.', null, 'service_role',
  $q$do $x$ begin
    perform public.cadastrar_conta_site('Ana', 'a1@site.test', 'A1', null, null, 'hash-2', 'profissional', 14, '1.0');
    perform public.cadastrar_conta_site('Ana', 'a2@site.test', 'A2', null, null, 'hash-2', 'profissional', 14, '1.0');
    perform public.cadastrar_conta_site('Ana', 'a3@site.test', 'A3', null, null, 'hash-2', 'profissional', 14, '1.0');
    perform public.cadastrar_conta_site('Ana', 'a4@site.test', 'A4', null, null, 'hash-2', 'profissional', 14, '1.0');
  end $x$$q$);
select harness.rodar('plataforma', 'PL28 cadastro pelo site recusa e-mail já usado',
  'erro: Este e-mail já está em uso no Nexus. Entre com ele ou use outro e-mail.', null, 'service_role',
  $q$select public.cadastrar_conta_site('Admin', 'ADMIN@x.test', 'Copia', null, null, 'hash-3', 'profissional', 14, '1.0')$q$);
select harness.rodar('plataforma', 'PL29 o cliente não vê as contas nem os planos de outros pela tabela', 'ok', null, null,
  $q$do $x$ begin
    perform harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    set local role authenticated;
    -- 31/12: nem a própria (tinha anotações internas e preço); ele recebe o que pode ver por minha_conta()
    perform harness.espera($s$select 1 from public.contas$s$, 0);
    if public.minha_conta() is null then raise exception 'minha_conta parou de responder'; end if;
    perform harness.espera($s$select 1 from public.empresas$s$, 1);
    perform harness.espera($s$select 1 from public.contatos_site$s$, 0);
  end $x$$q$);
