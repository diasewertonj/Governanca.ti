-- Teste grátis: e-mail devolvido quando o cadastro falha (A5-05) e limite de tentativas (A5-07).
-- Cada cenário é desfeito no fim.
\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'

select harness.rodar('teste grátis', 'TG01 convite que falhou devolve o e-mail', 'ok', null, null,
  $q$do $x$ declare v jsonb; w jsonb; begin
    set local role service_role;
    v := public.cadastrar_conta_site('Lia Falha', 'lia@gratis.test', 'Lia SA', null, null, 'tg-1', 'profissional', 14, '1.0');
    perform public.cancelar_cadastro_site(v ->> 'conta_id', 'Convite não enviado: smtp');
    w := public.cadastrar_conta_site('Lia Falha', 'lia@gratis.test', 'Lia SA', null, null, 'tg-1', 'profissional', 14, '1.0');
    reset role;
    perform harness.espera(format($s$select 1 from public.contas where id = %L and situacao = 'cancelada'$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.colaboradores where id = %L and email like '%%@nexus.invalid'$s$, v ->> 'colaborador_id'), 1);
    perform harness.espera(format($s$select 1 from public.colaboradores where id = %L and email = 'lia@gratis.test'$s$, w ->> 'colaborador_id'), 1);
  end $x$$q$);

select harness.rodar('teste grátis', 'TG02 com login ligado a ficha não muda', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    set local role service_role;
    v := public.cadastrar_conta_site('Rui Login', 'rui@gratis.test', 'Rui SA', null, null, 'tg-2', 'profissional', 14, '1.0');
    reset role;
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000f02', 'rui@gratis.test');
    update public.colaboradores set auth_user_id = '00000000-0000-0000-0000-000000000f02' where id = v ->> 'colaborador_id';
    set local role service_role;
    perform public.cancelar_cadastro_site(v ->> 'conta_id', 'teste');
    reset role;
    perform harness.espera(format($s$select 1 from public.colaboradores where id = %L and email = 'rui@gratis.test'$s$, v ->> 'colaborador_id'), 1);
  end $x$$q$);

select harness.rodar('teste grátis', 'TG03 só desfaz conta criada pelo site', 'ok', null, null,
  $q$do $x$ begin
    set local role service_role;
    perform public.cancelar_cadastro_site('conta-0001', 'teste');
    reset role;
    perform harness.espera($s$select 1 from public.contas where id = 'conta-0001' and situacao <> 'cancelada'$s$, 1);
    perform harness.espera($s$select 1 from public.colaboradores where email like '%@nexus.invalid'$s$, 0);
  end $x$$q$);

select harness.rodar('teste grátis', 'TG04 quarta tentativa do mesmo e-mail é recusada, de qualquer endereço',
  'erro: Muitas tentativas de cadastro. Tente de novo amanhã ou fale conosco pelo formulário.', null, 'service_role',
  $q$do $x$ begin
    perform public.registrar_tentativa_cadastro('tg-e' || i, case when i = 2 then ' ALVO@gratis.test ' else 'alvo@gratis.test' end)
       from generate_series(1, 4) i;
  end $x$$q$);

select harness.rodar('teste grátis', 'TG05 sexta tentativa do mesmo endereço é recusada',
  'erro: Muitas tentativas de cadastro. Tente de novo amanhã ou fale conosco pelo formulário.', null, 'service_role',
  $q$do $x$ begin
    for i in 1..6 loop
      perform public.registrar_tentativa_cadastro('tg-ip', 'p' || i || '@gratis.test');
    end loop;
  end $x$$q$);

select harness.rodar('teste grátis', 'TG06 teto geral por hora',
  'erro: Muitos cadastros neste momento. Tente de novo mais tarde ou fale conosco pelo formulário.', null, 'service_role',
  $q$do $x$ begin
    for i in 1..31 loop
      perform public.registrar_tentativa_cadastro('tg-g' || i, 'g' || i || '@gratis.test');
    end loop;
  end $x$$q$);

select harness.rodar('teste grátis', 'TG07 tentativas antigas não contam', 'ok', null, null,
  $q$do $x$ begin
    insert into public.tentativas_cadastro (ip_hash, email, criado_em)
      select 'tg-v', 'velho@gratis.test', now() - interval '25 hours' from generate_series(1, 10);
    set local role service_role;
    perform public.registrar_tentativa_cadastro('tg-v', 'velho@gratis.test');
  end $x$$q$);

select harness.rodar('teste grátis', 'TG08 usuário logado não registra tentativa', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.registrar_tentativa_cadastro('x', 'x@x.test')$q$);
select harness.rodar('teste grátis', 'TG09 visitante não desfaz cadastro', 'bloqueado', null, 'anon',
  $q$select public.cancelar_cadastro_site('conta-0001', 'x')$q$);
select harness.rodar('teste grátis', 'TG10 usuário logado não lê as tentativas', 'bloqueado', :'admin1', 'authenticated',
  $q$select * from public.tentativas_cadastro$q$);
