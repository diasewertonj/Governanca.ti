\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab1 '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup1 '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'

-- Fase 13.3 · Equipe e acessos. Roda depois de zz_multiempresa_telas; cada cenário é desfeito no fim.

select harness.rodar('equipe_acessos', 'EA01 lista a equipe com a empresa do próprio cadastro e o administrador da conta', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.equipe_da_conta() where colaborador_id = 'emp-admin' and empresa_id = 'emp-0001' and propria and admin_conta and papel = 'ti_admin'$s$, 1);
    perform harness.espera($s$select 1 from public.equipe_da_conta() where colaborador_id = 'emp-sup' and not admin_conta$s$, 1);
    -- pessoa sem login não aparece
    perform harness.espera($s$select 1 from public.equipe_da_conta() where colaborador_id = 'emp-outro'$s$, 0);
  end $x$$q$);
select harness.rodar('equipe_acessos', 'EA02 mostra o acesso dado a outra empresa com o papel dela', 'ok', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Equipe');
    perform public.conceder_acesso('emp-sup', v, 'ti_suporte');
    perform harness.espera($s$select 1 from public.equipe_da_conta() where colaborador_id = 'emp-sup'$s$, 2);
    perform harness.espera(format($s$select 1 from public.equipe_da_conta() where colaborador_id = 'emp-sup' and empresa_id = %L
      and empresa_nome = 'Cliente Equipe' and papel = 'ti_suporte' and not propria$s$, v), 1);
  end $x$$q$);
select harness.rodar('equipe_acessos', 'EA03 colaborador comum não vê a equipe', 'bloqueado', :'colab1', 'authenticated',
  $q$select * from public.equipe_da_conta()$q$);
select harness.rodar('equipe_acessos', 'EA04 suporte de T.I. não vê a equipe', 'bloqueado', :'sup1', 'authenticated',
  $q$select * from public.equipe_da_conta()$q$);
select harness.rodar('equipe_acessos', 'EA05 incluir e tirar administrador da conta', 'ok', :'admin1', null,
  $q$do $x$ begin
    update public.colaboradores set role = 'ti_admin' where id = 'emp-sup';
    perform public.definir_admin_conta('emp-sup', true);
    perform public.definir_admin_conta('emp-sup', true);
    perform harness.espera($s$select 1 from public.equipe_da_conta() where colaborador_id = 'emp-sup' and admin_conta$s$, 1);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    if not public.sou_admin_conta() then raise exception 'não virou administrador da conta'; end if;
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    perform public.definir_admin_conta('emp-sup', false);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    if public.sou_admin_conta() then raise exception 'continuou administrador da conta'; end if;
  end $x$$q$);
select harness.rodar('equipe_acessos', 'EA06 só administrador de T.I. vira administrador da conta',
  'erro: Só um administrador de T.I. pode administrar a conta.', :'admin1', 'authenticated',
  $q$select public.definir_admin_conta('emp-sup', true)$q$);
select harness.rodar('equipe_acessos', 'EA07 ninguém tira a si mesmo da administração da conta',
  'erro: Você não pode tirar a si mesmo. Peça a outro administrador da conta.', :'admin1', 'authenticated',
  $q$select public.definir_admin_conta('emp-admin', false)$q$);
select harness.rodar('equipe_acessos', 'EA08 pessoa sem login não vira administrador da conta',
  'erro: Esta pessoa ainda não tem login. Crie o acesso dela primeiro.', :'admin1', 'authenticated',
  $q$select public.definir_admin_conta('emp-outro', true)$q$);
select harness.rodar('equipe_acessos', 'EA09 suporte de T.I. não muda os administradores da conta', 'bloqueado', :'sup1', 'authenticated',
  $q$select public.definir_admin_conta('emp-admin', false)$q$);
select harness.rodar('equipe_acessos', 'EA10 colaborador comum não se promove', 'bloqueado', :'colab1', 'authenticated',
  $q$select public.definir_admin_conta('emp-colab', true)$q$);
