\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set dono '{"sub":"00000000-0000-0000-0000-000000000099","email":"dono@plataforma.test","role":"authenticated"}'
\set cli '{"sub":"00000000-0000-0000-0000-000000000091","email":"dono@cliente.test","role":"authenticated"}'

-- Fase 13.4b · login só da plataforma e gestão dos assinantes. Cada cenário é desfeito no fim.

-- Login da plataforma sem empresa ---------------------------------------------------------
select harness.rodar('plataforma_clientes', 'PC01 login da plataforma não ganha acesso a empresa',
  'erro: O login da plataforma não entra em empresas. Para operar uma empresa, use outro login.', null, null,
  $q$insert into public.vinculos (auth_user_id, empresa_id, papel) values ('00000000-0000-0000-0000-000000000099', 'emp-0001', 'ti_admin')$q$);
select harness.rodar('plataforma_clientes', 'PC02 login que opera empresa não vira login da plataforma',
  'erro: Este login opera uma empresa. O login da plataforma precisa ser separado, sem empresa.', null, null,
  $q$insert into public.plataforma_admins (auth_user_id) values ('00000000-0000-0000-0000-000000000003')$q$);
select harness.rodar('plataforma_clientes', 'PC03 login da plataforma não lê dado de empresa', 'ok', :'dono', 'authenticated',
  $q$do $x$ begin
    if public.empresa_atual() is not null then raise exception 'tem empresa'; end if;
    perform harness.espera($s$select 1 from public.colaboradores$s$, 0);
    perform harness.espera($s$select 1 from public.ativos$s$, 0);
    perform harness.espera($s$select 1 from public.chamados$s$, 0);
    perform harness.espera($s$select 1 from public.plataforma_minhas_empresas()$s$, 0);
  end $x$$q$);

-- Saída do login da plataforma de uma empresa (situação de hoje em produção) ----------------
create function harness.admin1_na_plataforma() returns void language plpgsql as $f$
begin
  alter table public.plataforma_admins disable trigger aa_plataforma_admin_sem_vinculo;
  insert into public.plataforma_admins (auth_user_id) values ('00000000-0000-0000-0000-000000000001');
  alter table public.plataforma_admins enable trigger aa_plataforma_admin_sem_vinculo;
end $f$;

select harness.rodar('plataforma_clientes', 'PC04 não sai da empresa se ela ficar sem administrador',
  'erro: Esta empresa ficaria sem administrador. Antes, promova alguém a Administrador da T.I. em Pessoas e acessos e crie o acesso dele.', null, null,
  $q$do $x$ begin
    perform harness.admin1_na_plataforma();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.plataforma_minhas_empresas() where empresa_id = 'emp-0001' and not outro_admin$s$, 1);
    perform public.plataforma_sair_da_empresa('emp-0001');
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC05 sai da empresa com outro administrador: sem login nela, conta passa ao outro', 'ok', null, null,
  $q$do $x$ begin
    perform harness.admin1_na_plataforma();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    update public.colaboradores set role = 'ti_admin' where id = 'emp-sup';
    perform public.plataforma_sair_da_empresa('emp-0001');
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-admin' and auth_user_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.vinculos where auth_user_id = '00000000-0000-0000-0000-000000000001'$s$, 0);
    perform harness.espera($s$select 1 from public.conta_admins where conta_id = 'conta-0001' and auth_user_id = '00000000-0000-0000-0000-000000000003'$s$, 1);
    perform harness.espera($s$select 1 from public.conta_admins where auth_user_id = '00000000-0000-0000-0000-000000000001'$s$, 0);
    perform harness.espera($s$select 1 from public.plataforma_eventos where conta_id = 'conta-0001' and acao = 'plataforma_saiu_da_empresa'$s$, 1);
    -- o login da plataforma não vê mais a empresa; o outro administrador continua
    if public.empresa_atual() is not null then raise exception 'ainda opera a empresa'; end if;
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    if public.empresa_atual() <> 'emp-0001' or public.meu_papel() <> 'ti_admin' or not public.sou_admin_conta() then
      raise exception 'o outro administrador perdeu o acesso';
    end if;
    -- mexer no e-mail do cadastro não religa o login da plataforma
    perform set_config('request.jwt.claims', '', true);
    perform set_config('app.empresa', 'emp-0001', true);
    update public.colaboradores set email = 'outro.admin@x.test' where id = 'emp-admin';
    update public.colaboradores set email = 'admin@x.test' where id = 'emp-admin';
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-admin' and auth_user_id is null$s$, 1);
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC06 quem não é da plataforma não usa a saída', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.plataforma_sair_da_empresa('emp-0001')$q$);

-- Domínio -------------------------------------------------------------------------------------
select harness.rodar('plataforma_clientes', 'PC07 domínio sugerido pelo e-mail, a confirmar nas Configurações', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform harness.espera(format($s$select 1 from public.contas where id = %L and dominio = 'cliente.test'$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.configuracoes_empresa where empresa_id = %L
      and dominios_email = array['cliente.test'] and not dominios_confirmados$s$, v ->> 'empresa_id'), 1);
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC08 provedor público não vira domínio', 'ok', :'dono', null,
  $q$do $x$ declare v jsonb; begin
    v := public.plataforma_criar_conta('Gmail', 'essencial', true, 14, null, null, 'Fulano', 'fulano@gmail.com');
    perform harness.espera(format($s$select 1 from public.contas where id = %L and dominio is null$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.configuracoes_empresa where empresa_id = %L and cardinality(dominios_email) = 0$s$, v ->> 'empresa_id'), 1);
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC09 avisa conta parecida (mesmo domínio)', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.plataforma_contas_parecidas('outra.pessoa@cliente.test')$s$, 1);
    perform public.plataforma_criar_conta('Filial do cliente', 'essencial', true, 14, null, null, 'Beto', 'beto@cliente.test');
    perform harness.espera($s$select 1 from public.plataforma_contas() where dominio = 'cliente.test' and parecidas = 1$s$, 2);
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC10 domínio de provedor público é recusado no cadastro da conta',
  'erro: Domínio inválido ou de provedor público (gmail, hotmail, outlook…).', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_salvar_conta(v ->> 'conta_id', 'Cliente', null, null, null, null, null, 'hotmail.com');
  end $x$$q$);

-- Administradores do cliente ----------------------------------------------------------------
select harness.rodar('plataforma_clientes', 'PC11 não tira o único administrador da conta',
  'erro: A conta precisa de pelo menos um administrador. Inclua outro antes de tirar este.', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_definir_admin_conta(v ->> 'colaborador_id', false);
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC12 incluir outro administrador e tirar o primeiro; tudo na trilha', 'ok', null, null,
  $q$do $x$ declare v jsonb; c2 text; f jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    c2 := public.plataforma_criar_admin(v ->> 'empresa_id', 'Segunda Admin', 'segunda@cliente.test');
    perform set_config('request.jwt.claims', '', true);
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000093', 'segunda@cliente.test');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_definir_admin_conta(c2, true);
    perform public.plataforma_definir_admin_conta(v ->> 'colaborador_id', false);
    perform harness.espera(format($s$select 1 from public.conta_admins where conta_id = %L$s$, v ->> 'conta_id'), 1);
    f := public.plataforma_conta(v ->> 'conta_id');
    if jsonb_array_length(f -> 'administradores') <> 2 then raise exception 'administradores: %', f -> 'administradores'; end if;
    perform harness.espera(format($s$select 1 from public.plataforma_eventos where conta_id = %L and acao in
      ('conta_criada', 'empresa_criada', 'admin_conta_incluido', 'admin_conta_removido')$s$, v ->> 'conta_id'), 5);
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC13 trocar o e-mail do login mantém o mesmo login', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_conferir_email_admin(v ->> 'colaborador_id', 'novo@cliente.test');
    -- a função de servidor troca no Auth...
    update auth.users set email = 'novo@cliente.test' where id = '00000000-0000-0000-0000-000000000091';
    -- ...e grava no cadastro
    perform public.plataforma_trocar_email_admin(v ->> 'colaborador_id', 'novo@cliente.test');
    perform harness.espera(format($s$select 1 from public.colaboradores where id = %L and email = 'novo@cliente.test'
      and auth_user_id = '00000000-0000-0000-0000-000000000091'$s$, v ->> 'colaborador_id'), 1);
    perform harness.espera(format($s$select 1 from public.plataforma_eventos where conta_id = %L and acao = 'email_trocado'$s$, v ->> 'conta_id'), 1);
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC14 e-mail em uso não é aceito na troca',
  'erro: Este e-mail já está em uso no Nexus. Entre com ele ou use outro e-mail.', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_conferir_email_admin(v ->> 'colaborador_id', 'colab@x.test');
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC15 administrador do cliente não mexe em administradores pelo painel', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    set local role authenticated;
    perform public.plataforma_definir_admin_conta(v ->> 'colaborador_id', false);
  end $x$$q$);
select harness.rodar('plataforma_clientes', 'PC16 trilha aceita só ações de login conhecidas', 'erro: Ação desconhecida.', :'dono', 'authenticated',
  $q$select public.plataforma_registrar_evento('conta-0001', 'apagar_tudo', '{}')$q$);
select harness.rodar('plataforma_clientes', 'PC17 plano e situação entram na trilha', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_mudar_plano(v ->> 'conta_id', 'prestadora');
    perform public.plataforma_prorrogar_teste(v ->> 'conta_id', 7);
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'suspensa', 'Teste');
    perform harness.espera(format($s$select 1 from public.plataforma_eventos where conta_id = %L
      and acao in ('plano_mudou', 'teste_prorrogado', 'situacao_mudou') and por = '00000000-0000-0000-0000-000000000099'$s$, v ->> 'conta_id'), 3);
  end $x$$q$);
