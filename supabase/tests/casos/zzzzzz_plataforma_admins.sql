\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set dono '{"sub":"00000000-0000-0000-0000-000000000099","email":"dono@plataforma.test","role":"authenticated"}'
\set cli '{"sub":"00000000-0000-0000-0000-000000000091","email":"dono@cliente.test","role":"authenticated"}'

-- Correção 13.4b · administradores por empresa e saída do login da plataforma.
-- Situação de produção: o login da plataforma (admin1 aqui) opera a emp-0001 e uma 2ª empresa
-- da mesma conta. Cada cenário é desfeito no fim.

select harness.rodar('plataforma_admins', 'PA01 ao sair de uma empresa deixa de ser responsável pela conta, mesmo operando outra', 'ok', null, null,
  $q$do $x$ declare v text; begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    v := public.criar_empresa('Segunda do dono');
    update public.colaboradores set role = 'ti_admin' where id = 'emp-sup';
    perform harness.admin1_na_plataforma();
    perform public.plataforma_sair_da_empresa('emp-0001');
    perform harness.espera($s$select 1 from public.conta_admins where conta_id = 'conta-0001' and auth_user_id = '00000000-0000-0000-0000-000000000001'$s$, 0);
    perform harness.espera($s$select 1 from public.conta_admins where conta_id = 'conta-0001' and auth_user_id = '00000000-0000-0000-0000-000000000003'$s$, 1);
    -- cadastro antigo: sem login e sem papel de administrador (histórico mantido)
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-admin' and auth_user_id is null and role = 'colaborador'$s$, 1);
    -- continua operando a 2ª empresa até escolher quem assume lá
    perform harness.espera(format($s$select 1 from public.vinculos where auth_user_id = '00000000-0000-0000-0000-000000000001' and empresa_id = %L$s$, v), 1);
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA02 ficha por empresa: empresa sem administrador aparece vazia e o login da plataforma não aparece', 'ok', null, null,
  $q$do $x$ declare v text; f jsonb; e jsonb; begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    v := public.criar_empresa('Segunda do dono');
    perform harness.admin1_na_plataforma();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    f := public.plataforma_conta('conta-0001');
    select x.value into e from jsonb_array_elements(f -> 'empresas') x where x.value ->> 'id' = v;
    if jsonb_array_length(e -> 'administradores') <> 0 then raise exception 'a 2ª empresa devia estar sem administrador: %', e; end if;
    if (f -> 'empresas')::text like '%admin@x.test%' then raise exception 'login da plataforma aparece na ficha'; end if;
    perform harness.espera($s$select 1 from public.plataforma_admin_pendente('emp-admin')$s$, 0);
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA03 escolher quem assume: pessoa da própria empresa vira administradora e pede login', 'ok', :'dono', null,
  $q$do $x$ declare r jsonb; begin
    r := public.plataforma_assumir_empresa('emp-0001', 'emp-outro');
    if r ->> 'colaborador_id' <> 'emp-outro' or not (r ->> 'precisa_login')::boolean then raise exception 'retorno: %', r; end if;
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-outro' and role = 'ti_admin'$s$, 1);
    perform harness.espera($s$select 1 from public.plataforma_eventos where acao = 'admin_empresa_definido'$s$, 1);
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA04 escolher quem assume: pessoa com login de outra empresa da conta recebe acesso e libera a saída', 'ok', null, null,
  $q$do $x$ declare v text; r jsonb; begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    v := public.criar_empresa('Segunda do dono');
    perform harness.admin1_na_plataforma();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform harness.espera(format($s$select 1 from public.plataforma_candidatos_empresa(%L) where colaborador_id = 'emp-sup' and tem_login$s$, v), 1);
    r := public.plataforma_assumir_empresa(v, 'emp-sup');
    if (r ->> 'precisa_login')::boolean then raise exception 'não devia pedir login'; end if;
    perform harness.espera(format($s$select 1 from public.vinculos where empresa_id = %L and auth_user_id = '00000000-0000-0000-0000-000000000003' and papel = 'ti_admin'$s$, v), 1);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    perform harness.espera(format($s$select 1 from public.plataforma_minhas_empresas() where empresa_id = %L and outro_admin$s$, v), 1);
    perform public.plataforma_sair_da_empresa(v);
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA05 escolher quem assume: pessoa nova é cadastrada como administradora', 'ok', null, null,
  $q$do $x$ declare v jsonb; r jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    r := public.plataforma_assumir_empresa(v ->> 'empresa_id', null, 'Nova Pessoa', 'nova@cliente.test');
    perform harness.espera(format($s$select 1 from public.colaboradores where id = %L and role = 'ti_admin' and email = 'nova@cliente.test'$s$, r ->> 'colaborador_id'), 1);
    if not (r ->> 'precisa_login')::boolean then raise exception 'devia pedir login'; end if;
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA06 2º administrador com login não vira responsável sozinho', 'ok', null, null,
  $q$do $x$ declare v jsonb; c2 text; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    c2 := public.plataforma_criar_admin(v ->> 'empresa_id', 'Segunda Admin', 'segunda@cliente.test');
    perform set_config('request.jwt.claims', '', true);
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000093', 'segunda@cliente.test');
    perform public.registrar_admin_conta(c2);
    perform harness.espera(format($s$select 1 from public.conta_admins where conta_id = %L$s$, v ->> 'conta_id'), 1);
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA07 pessoa de outra empresa sem login não assume',
  'erro: Esta pessoa ainda não tem login. Escolha alguém desta empresa ou cadastre uma pessoa nova.', null, null,
  $q$do $x$ declare v text; begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    v := public.criar_empresa('Segunda');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_assumir_empresa(v, 'emp-outro');
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA08 candidatos: não traz quem já administra nem o login da plataforma', 'ok', null, null,
  $q$do $x$ begin
    perform harness.admin1_na_plataforma();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.plataforma_candidatos_empresa('emp-0001') where colaborador_id in ('emp-colab', 'emp-outro')$s$, 2);
    perform harness.espera($s$select 1 from public.plataforma_candidatos_empresa('emp-0001') where colaborador_id = 'emp-admin'$s$, 0);
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA09 login da plataforma não vira responsável pela conta',
  'erro: O login da plataforma não é responsável por contas de clientes.', null, null,
  $q$do $x$ begin
    perform harness.admin1_na_plataforma();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_definir_admin_conta('emp-admin', true);
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA10 tornar outro responsável tira o login da plataforma da responsabilidade', 'ok', null, null,
  $q$do $x$ begin
    perform harness.admin1_na_plataforma();
    update public.colaboradores set role = 'ti_admin' where id = 'emp-sup';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_definir_admin_conta('emp-sup', true);
    perform harness.espera($s$select 1 from public.conta_admins where conta_id = 'conta-0001' and auth_user_id = '00000000-0000-0000-0000-000000000001'$s$, 0);
    perform harness.espera($s$select 1 from public.conta_admins where conta_id = 'conta-0001' and auth_user_id = '00000000-0000-0000-0000-000000000003'$s$, 1);
  end $x$$q$);
select harness.rodar('plataforma_admins', 'PA11 administrador do cliente não escolhe quem assume', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated"}', true);
    set local role authenticated;
    perform public.plataforma_assumir_empresa(v ->> 'empresa_id', null, 'X', 'x@cliente.test');
  end $x$$q$);
