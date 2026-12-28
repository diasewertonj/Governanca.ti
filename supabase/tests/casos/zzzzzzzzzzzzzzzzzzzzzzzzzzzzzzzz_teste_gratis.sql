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
    perform harness.espera(format($s$select 1 from public.colaboradores where id = %L and email like '%%@nexus.invalid' and auth_user_id is null$s$, v ->> 'colaborador_id'), 1);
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
    perform harness.espera($s$select 1 from public.colaboradores c join public.empresas e on e.id = c.empresa_id
      where e.conta_id = 'conta-0001' and c.email like '%@nexus.invalid'$s$, 0);
  end $x$$q$);

select harness.rodar('teste grátis', 'TG04 quarta tentativa do mesmo e-mail no mesmo endereço é recusada',
  'erro: Muitas tentativas de cadastro. Tente de novo amanhã ou fale conosco pelo formulário.', null, 'service_role',
  $q$do $x$ begin
    for i in 1..4 loop
      perform public.registrar_tentativa_cadastro('tg-ip4', 'alvo');
    end loop;
  end $x$$q$);

select harness.rodar('teste grátis', 'TG05 sexta tentativa do mesmo endereço é recusada',
  'erro: Muitas tentativas de cadastro. Tente de novo amanhã ou fale conosco pelo formulário.', null, 'service_role',
  $q$do $x$ begin
    for i in 1..6 loop
      perform public.registrar_tentativa_cadastro('tg-ip', 'p' || i);
    end loop;
  end $x$$q$);

select harness.rodar('teste grátis', 'TG06 tentativas de um endereço não bloqueiam o e-mail nos outros', 'ok', null, 'service_role',
  $q$do $x$ begin
    for i in 1..6 loop
      if public.registrar_tentativa_cadastro('tg-o' || i, 'alvo') <> 'ok' then raise exception 'bloqueou'; end if;
    end loop;
  end $x$$q$);

select harness.rodar('teste grátis', 'TG07 teto conta só cadastros criados e avisa a plataforma', 'ok', null, null,
  $q$do $x$ declare r text; begin
    insert into public.cadastros_site (ip_hash, email) select 'tg-f', 'f@gratis.test' from generate_series(1, 200);
    set local role service_role;
    r := public.registrar_tentativa_cadastro('tg-t', 'a');
    reset role;
    if r <> 'ok' then raise exception 'falha contou no teto'; end if;
    insert into public.cadastros_site (ip_hash, email, conta_id) select 'tg-c', 'c@gratis.test', 'conta-0001' from generate_series(1, 100);
    set local role service_role;
    r := public.registrar_tentativa_cadastro('tg-t', 'b');
    r := public.registrar_tentativa_cadastro('tg-t', 'c');
    reset role;
    if r <> 'teto' then raise exception 'sem teto: %', r; end if;
    perform harness.espera($s$select 1 from public.plataforma_eventos where acao = 'teto_cadastro'$s$, 1);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    set local role authenticated;
    if public.plataforma_alerta_cadastro() is null then raise exception 'plataforma sem aviso'; end if;
  end $x$$q$);

select harness.rodar('teste grátis', 'TG08 tentativas saem depois de 2 dias', 'ok', null, null,
  $q$do $x$ begin
    insert into public.tentativas_cadastro (ip_hash, email_hash, criado_em)
      select 'tg-v', 'velho', now() - interval '3 days' from generate_series(1, 10);
    set local role service_role;
    perform public.registrar_tentativa_cadastro('tg-v', 'velho');
    reset role;
    perform harness.espera($s$select 1 from public.tentativas_cadastro where ip_hash = 'tg-v'$s$, 1);
  end $x$$q$);

select harness.rodar('teste grátis', 'TG09 login que não saiu: cancela sem liberar o e-mail', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    set local role service_role;
    v := public.cadastrar_conta_site('Ivo Preso', 'ivo@gratis.test', 'Ivo SA', null, null, 'tg-9', 'profissional', 14, '1.0');
    perform public.cancelar_cadastro_site(v ->> 'conta_id', 'Login não ligado: teste', false);
    reset role;
    perform harness.espera(format($s$select 1 from public.contas where id = %L and situacao = 'cancelada'$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.colaboradores where id = %L and email = 'ivo@gratis.test'$s$, v ->> 'colaborador_id'), 1);
  end $x$$q$);

select harness.rodar('teste grátis', 'TG10 usuário logado não vê o aviso do teto', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.plataforma_alerta_cadastro()$q$);
select harness.rodar('teste grátis', 'TG11 usuário logado não registra tentativa', 'bloqueado', :'admin1', 'authenticated',
  $q$select public.registrar_tentativa_cadastro('x', 'x')$q$);
select harness.rodar('teste grátis', 'TG12 visitante não desfaz cadastro', 'bloqueado', null, 'anon',
  $q$select public.cancelar_cadastro_site('conta-0001', 'x')$q$);
select harness.rodar('teste grátis', 'TG13 usuário logado não lê as tentativas', 'bloqueado', :'admin1', 'authenticated',
  $q$select * from public.tentativas_cadastro$q$);
