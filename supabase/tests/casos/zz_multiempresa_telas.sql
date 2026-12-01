\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab1 '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup1 '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set admin2 '{"sub":"00000000-0000-0000-0000-000000000021","email":"admin@y.test","role":"authenticated"}'

-- Fase 13.2 · várias empresas na tela. Roda depois de zz_multiempresa (a emp-0002 é da conta-0002).
-- Cada cenário é desfeito no fim: quem precisa de uma empresa nova cria a sua (emp-0003).

-- Empresas da conta ----------------------------------------------------------------------
select harness.rodar('multiempresa_telas', 'MT01 nova empresa nasce com setores, catálogo, prazos e quem criou como admin', 'ok', :'admin1', 'authenticated',
  $q$do $x$ declare v text; n_cat bigint; v_sla jsonb; v_termo text; begin
    select count(*) into n_cat from public.catalogo_itens where ativo;
    select sla, texto_termo_entrega into v_sla, v_termo from public.configuracoes_empresa;
    v := public.criar_empresa('Cliente Teste', '12.345.678/0001-90', null, 'Cliente Teste Ltda', 'Rua A', 'São Paulo/SP', '01000-000');
    if v <> 'emp-0003' then raise exception 'id inesperado: %', v; end if;
    perform public.trocar_empresa(v);
    if public.empresa_atual() is distinct from v or public.meu_papel() is distinct from 'ti_admin'
       or public.meu_colaborador_id() is null then
      raise exception 'não entrou na empresa nova como admin';
    end if;
    perform harness.espera($s$select 1 from public.departamentos where ativo$s$, 6);
    perform harness.espera($s$select 1 from public.catalogo_itens$s$, n_cat::int);
    perform harness.espera($s$select 1 from public.configuracoes_empresa where nome_fantasia = 'Cliente Teste'
      and razao_social = 'Cliente Teste Ltda' and cnpj = '12.345.678/0001-90' and cidade_uf = 'São Paulo/SP'$s$, 1);
    if (select sla from public.configuracoes_empresa) is distinct from v_sla
       or (select texto_termo_entrega from public.configuracoes_empresa) is distinct from v_termo then
      raise exception 'prazos ou termos não vieram da empresa de origem';
    end if;
    perform harness.espera($s$select 1 from public.colaboradores$s$, 1);
    perform harness.espera($s$select 1 from public.ativos$s$, 0);
    perform harness.espera($s$select 1 from public.chamados$s$, 0);
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT02 colaborador comum não cria empresa', 'bloqueado', :'colab1', 'authenticated',
  $q$select public.criar_empresa('X')$q$);
select harness.rodar('multiempresa_telas', 'MT03 suporte de T.I. não cria empresa', 'bloqueado', :'sup1', 'authenticated',
  $q$select public.criar_empresa('X')$q$);
select harness.rodar('multiempresa_telas', 'MT04 administrador de empresa cliente (sem ser da conta) não cria empresa', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.criar_empresa('X')$q$);
select harness.rodar('multiempresa_telas', 'MT05 nova empresa exige nome', 'erro: Informe o nome da empresa.', :'admin1', 'authenticated',
  $q$select public.criar_empresa('  ')$q$);
select harness.rodar('multiempresa_telas', 'MT06 lista as empresas só da própria conta', 'ok', :'admin1', 'authenticated',
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Lista');
    perform harness.espera($s$select 1 from public.listar_empresas_conta()$s$, 2);
    perform harness.espera($s$select 1 from public.listar_empresas_conta() where id = 'emp-0002'$s$, 0);
    perform harness.espera($s$select 1 from public.listar_empresas_conta() where id = 'emp-0001' and atual and tenho_acesso$s$, 1);
    perform harness.espera($s$select 1 from public.listar_empresas_conta() where nome = 'Cliente Lista' and pessoas = 1 and acessos = 1$s$, 1);
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT07 colaborador comum não lista as empresas da conta', 'bloqueado', :'colab1', 'authenticated',
  $q$select * from public.listar_empresas_conta()$q$);
select harness.rodar('multiempresa_telas', 'MT08 editar empresa troca nome, CNPJ e logo', 'ok', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Antigo');
    perform public.editar_empresa(v, 'Cliente Novo', '11.111.111/0001-11', 'https://x.test/logo.png');
    if (select nome from public.empresas where id = v) <> 'Cliente Novo' then raise exception 'nome não mudou'; end if;
    perform harness.espera(format($s$select 1 from public.configuracoes_empresa where empresa_id = %L and nome_fantasia = 'Cliente Novo'
      and cnpj = '11.111.111/0001-11' and logo_url = 'https://x.test/logo.png'$s$, v), 1);
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT09 não edita empresa de outra conta', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.editar_empresa('emp-0002', 'Invadida')$q$);
select harness.rodar('multiempresa_telas', 'MT10 nome fantasia das Configurações renomeia a empresa', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    update public.configuracoes_empresa set nome_fantasia = 'Prestadora X' where empresa_id = 'emp-0001';
    perform harness.espera($s$select 1 from public.empresas where id = 'emp-0001' and nome = 'Prestadora X'$s$, 1);
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT11 desativar: some do seletor e não deixa entrar', 'ok', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Inativo');
    perform public.conceder_acesso('emp-sup', v, 'ti_suporte');
    perform public.definir_situacao_empresa(v, false);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.minhas_empresas()$s$, 1);
    begin
      perform public.trocar_empresa(v);
      raise exception 'entrou em empresa desativada';
    exception when insufficient_privilege then null;
    end;
    if public.empresa_atual() is distinct from 'emp-0001' then raise exception 'empresa atual errada'; end if;
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT12 não desativa a empresa em uso', 'erro: Troque para outra empresa antes de desativar esta.', :'admin1', 'authenticated',
  $q$select public.definir_situacao_empresa('emp-0001', false)$q$);

-- Seletor e troca de empresa ---------------------------------------------------------------
select harness.rodar('multiempresa_telas', 'MT13 troca para empresa com vínculo e volta', 'ok', :'admin1', 'authenticated',
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Troca');
    perform harness.espera($s$select 1 from public.minhas_empresas()$s$, 2);
    perform harness.espera($s$select 1 from public.minhas_empresas() where atual and id = 'emp-0001'$s$, 1);
    perform public.trocar_empresa(v);
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-1'$s$, 0);
    perform harness.espera($s$select 1 from public.minhas_empresas() where atual and nome = 'Cliente Troca'$s$, 1);
    perform public.trocar_empresa('emp-0001');
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-1'$s$, 1);
    if public.meu_colaborador_id() is distinct from 'emp-admin' then raise exception 'voltou com outro cadastro'; end if;
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT14 não troca para empresa sem vínculo', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.trocar_empresa('emp-0002')$q$);
select harness.rodar('multiempresa_telas', 'MT15 não troca para empresa inexistente', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.trocar_empresa('emp-9999')$q$);
select harness.rodar('multiempresa_telas', 'MT16 sem empresa escolhida, entra na empresa do próprio cadastro', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform public.criar_empresa('Cliente Padrão');
    if public.empresa_atual() is distinct from 'emp-0001' then raise exception 'empresa atual: %', public.empresa_atual(); end if;
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT17 sem login não troca de empresa', 'bloqueado', null, 'anon',
  $q$select public.trocar_empresa('emp-0001')$q$);

-- Acesso de pessoas a outras empresas ---------------------------------------------------------
select harness.rodar('multiempresa_telas', 'MT18 conceder acesso: a pessoa entra na outra empresa com o papel dado', 'ok', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Acesso');
    perform public.conceder_acesso('emp-sup', v, 'ti_suporte');
    perform harness.espera(format($s$select 1 from public.acessos_da_pessoa('emp-sup') where empresa_id = %L and papel = 'ti_suporte' and not propria$s$, v), 1);
    perform harness.espera($s$select 1 from public.acessos_da_pessoa('emp-sup') where empresa_id = 'emp-0001' and propria$s$, 1);
    -- o login continua no cadastro de origem; o perfil da outra empresa fica sem login
    if (select auth_user_id from public.colaboradores where id = 'emp-sup') is distinct from '00000000-0000-0000-0000-000000000003'::uuid then
      raise exception 'perfil roubou o login';
    end if;
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.minhas_empresas()$s$, 2);
    perform public.trocar_empresa(v);
    if public.empresa_atual() is distinct from v or public.meu_papel() is distinct from 'ti_suporte'
       or public.meu_colaborador_id() is null or public.meu_colaborador_id() = 'emp-sup' then
      raise exception 'acesso errado na empresa nova';
    end if;
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT19 conceder de novo só troca o papel', 'ok', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Papel');
    perform public.conceder_acesso('emp-sup', v, 'ti_suporte');
    perform public.conceder_acesso('emp-sup', v, 'ti_admin');
    perform harness.espera(format($s$select 1 from public.colaboradores where empresa_id = %L and lower(email) = 'sup@x.test' and role = 'ti_admin'$s$, v), 1);
    perform harness.espera(format($s$select 1 from public.vinculos where empresa_id = %L$s$, v), 2);
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT20 remover acesso: a pessoa não entra mais', 'ok', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Remover');
    perform public.conceder_acesso('emp-sup', v, 'ti_suporte');
    perform public.remover_acesso('emp-sup', v);
    perform harness.espera(format($s$select 1 from public.acessos_da_pessoa('emp-sup') where empresa_id = %L$s$, v), 0);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    begin
      perform public.trocar_empresa(v);
      raise exception 'entrou depois de removido';
    exception when insufficient_privilege then null;
    end;
    if public.empresa_atual() is distinct from 'emp-0001' then raise exception 'empresa atual errada'; end if;
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT21 não remove o acesso da empresa do próprio cadastro',
  'erro: Esta é a empresa da própria pessoa: o acesso dela aqui é pelo cadastro.', :'admin1', 'authenticated',
  $q$select public.remover_acesso('emp-sup', 'emp-0001')$q$);
select harness.rodar('multiempresa_telas', 'MT22 suporte de T.I. não concede acesso', 'bloqueado', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Sup');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    perform public.conceder_acesso('emp-colab', v, 'ti_admin');
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT23 não concede acesso a empresa de outra conta', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.conceder_acesso('emp-sup', 'emp-0002', 'ti_suporte')$q$);
select harness.rodar('multiempresa_telas', 'MT24 pessoa sem login não recebe acesso', 'erro: Esta pessoa ainda não tem login. Crie o acesso dela primeiro.', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Sem Login');
    perform public.conceder_acesso('emp-outro', v, 'colaborador');
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT25 papel inválido é recusado', 'erro: Papel inválido.', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Papel Inválido');
    perform public.conceder_acesso('emp-sup', v, 'dono');
  end $x$$q$);
select harness.rodar('multiempresa_telas', 'MT26 funções internas fechadas para o app', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.dar_acesso_empresa('00000000-0000-0000-0000-000000000003', 'emp-0001', 'ti_admin')$q$);
select harness.rodar('multiempresa_telas', 'MT27 modo de sistema fechado para o app', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.modo_sistema_entrar('emp-0002')$q$);
