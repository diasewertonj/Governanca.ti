\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab1 '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set dono '{"sub":"00000000-0000-0000-0000-000000000099","email":"dono@plataforma.test","role":"authenticated"}'

-- 07/12 · Empresa gerenciada: responsável só da principal, desativar e separar em conta própria.
-- Cenário: admin1 (MSP, emp-0001 principal) cria uma gerenciada; a plataforma põe nela um
-- administrador do próprio cliente (com login). Cada cenário é desfeito no fim.

select harness.rodar('gerenciada', 'GS01 administrador só da gerenciada não vira responsável pela conta',
  'erro: Só um Administrador da T.I. da empresa principal pode ser responsável pela conta.', null, null,
  $q$do $x$ declare v text; r jsonb; begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    v := public.criar_empresa('Gerenciada GS');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    r := public.plataforma_assumir_empresa(v, null, 'Cliente GS', 'cliente@gs.test');
    perform set_config('request.jwt.claims', '', true);
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000095', 'cliente@gs.test');
    perform public.registrar_admin_conta(r ->> 'colaborador_id');
    perform harness.espera($s$select 1 from public.conta_admins where auth_user_id = '00000000-0000-0000-0000-000000000095'$s$, 0);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_definir_admin_conta(r ->> 'colaborador_id', true);
  end $x$$q$);
select harness.rodar('gerenciada', 'GS02 plataforma desativa e reativa a gerenciada, com motivo na trilha', 'ok', null, null,
  $q$do $x$ declare v text; begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    v := public.criar_empresa('Gerenciada GS');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    perform public.plataforma_definir_situacao_empresa(v, false, 'Saiu do contrato');
    perform harness.espera(format($s$select 1 from public.empresas where id = %L and situacao = 'suspensa'$s$, v), 1);
    perform harness.espera($s$select 1 from public.plataforma_eventos where acao = 'empresa_desativada' and detalhe ->> 'motivo' = 'Saiu do contrato'$s$, 1);
    perform public.plataforma_definir_situacao_empresa(v, true);
    perform harness.espera(format($s$select 1 from public.empresas where id = %L and situacao = 'ativa'$s$, v), 1);
  end $x$$q$);
select harness.rodar('gerenciada', 'GS03 plataforma não desativa a principal',
  'erro: A empresa principal não se desativa: ela é a conta. Use Suspender ou Cancelar a conta.', :'dono', null,
  $q$select public.plataforma_definir_situacao_empresa('emp-0001', false)$q$);
select harness.rodar('gerenciada', 'GS04 a MSP não desativa a própria principal',
  'erro: A empresa principal não se desativa: ela é a conta.', null, null,
  $q$do $x$ declare v text; begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    v := public.criar_empresa('Gerenciada GS');
    perform set_config('app.empresa', v, true);
    perform public.definir_situacao_empresa('emp-0001', false);
  end $x$$q$);
select harness.rodar('gerenciada', 'GS05 separar: a gerenciada vira conta própria, sem acesso da MSP', 'ok', null, null,
  $q$do $x$ declare v text; r jsonb; n text; begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    v := public.criar_empresa('Gerenciada GS');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    r := public.plataforma_assumir_empresa(v, null, 'Cliente GS', 'cliente@gs.test');
    perform set_config('request.jwt.claims', '', true);
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000095', 'cliente@gs.test');
    perform public.registrar_admin_conta(r ->> 'colaborador_id');
    perform public.dar_acesso_empresa('00000000-0000-0000-0000-000000000095', 'emp-0001', 'colaborador');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    n := public.plataforma_separar_empresa(v, null, true, 14, 'Contratou direto');
    perform harness.espera(format($s$select 1 from public.empresas where id = %L and conta_id = %L and principal$s$, v, n), 1);
    perform harness.espera(format($s$select 1 from public.contas where id = %L and situacao = 'teste'$s$, n), 1);
    -- a MSP não entra mais; o cliente só entra na empresa dele e é o responsável da conta nova
    perform harness.espera(format($s$select 1 from public.vinculos where empresa_id = %L and auth_user_id = '00000000-0000-0000-0000-000000000001'$s$, v), 0);
    perform harness.espera($s$select 1 from public.vinculos where auth_user_id = '00000000-0000-0000-0000-000000000095'$s$, 1);
    perform harness.espera(format($s$select 1 from public.conta_admins where conta_id = %L and auth_user_id = '00000000-0000-0000-0000-000000000095'$s$, n), 1);
    -- o perfil de acesso da MSP fica na empresa (histórico), sem papel de gestão
    perform harness.espera(format($s$select 1 from public.colaboradores where empresa_id = %L and lower(email) = 'admin@x.test' and role = 'colaborador'$s$, v), 1);
    perform harness.espera($s$select 1 from public.plataforma_eventos where acao = 'empresa_separada' and detalhe ->> 'motivo' = 'Contratou direto'$s$, 1);
    perform harness.espera($s$select 1 from public.plataforma_eventos where acao = 'conta_de_separacao'$s$, 1);
  end $x$$q$);
select harness.rodar('gerenciada', 'GS06 a principal não se separa',
  'erro: A empresa principal já é a conta. Só uma empresa gerenciada se separa.', :'dono', null,
  $q$select public.plataforma_separar_empresa('emp-0001')$q$);
select harness.rodar('gerenciada', 'GS07 colaborador não separa nem desativa empresa', 'bloqueado', :'colab1', 'authenticated',
  $q$select public.plataforma_separar_empresa('emp-0001')$q$);
