-- A5-03 e A5-04: o vínculo login x cadastro só nasce por ação autorizada (função de servidor).
-- Roda por último e tira os gatilhos de teste (apoio/04_ligacao_como_ti.sql): daqui em diante o
-- banco é o de produção. Cada cenário é desfeito no fim.
drop trigger trg_harness_ligar_login on auth.users;
drop trigger trg_w_harness_ligar on public.colaboradores;

\set u1 '00000000-0000-0000-0000-0000000000a1'
\set u2 '00000000-0000-0000-0000-0000000000a2'

-- Ficha nova sem login (p_emp nulo = emp-0001)
create function harness.ficha(p_id text, p_email text, p_emp text default 'emp-0001', p_papel text default 'colaborador') returns void
language plpgsql as $f$
begin
  perform set_config('app.empresa', p_emp, true);
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
  values (p_id, p_id, 'Ficha ' || p_id, p_email, 'Analista',
          (select d.id from public.departamentos d where d.empresa_id = p_emp order by d.id limit 1),
          'ativo', p_papel, '2026-01-01', p_emp);
  perform set_config('app.empresa', '', true);
end $f$;
-- Segunda conta, sem parentesco com a principal (como um teste grátis)
create function harness.outra_conta() returns jsonb
language plpgsql as $f$
begin
  return public.cadastrar_conta_site('Outra Conta', 'resp@outra.test', 'Outra SA', null, null, 'hash-acesso', 'profissional', 14, '1.0');
end $f$;

select harness.rodar('acesso_login', 'AL01 o Auth não liga mais cadastros (sem gatilho em auth.users)', 'ok', null, null,
  $q$select harness.espera($s$select 1 from pg_trigger t where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal$s$, 0)$q$);

select harness.rodar('acesso_login', 'AL02 login criado fora da T.I. não é ligado nem ganha perfil', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.ficha('al-rh', 'futuro.rh@x.test', 'emp-0001', 'rh');
    insert into auth.users (id, email) values (%1$L, 'futuro.rh@x.test');
    perform harness.espera($s$select 1 from public.colaboradores where id = 'al-rh' and auth_user_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.vinculos where auth_user_id = %1$L$s$, 0);
  end $x$$q$, :'u1'));

select harness.rodar('acesso_login', 'AL03 cadastro novo não pega login que já existia com o e-mail', 'ok', null, null,
  format($q$do $x$ begin
    insert into auth.users (id, email) values (%1$L, 'antes@x.test');
    perform harness.ficha('al-antes', 'antes@x.test', 'emp-0001', 'ti_admin');
    perform harness.espera($s$select 1 from public.colaboradores where id = 'al-antes' and auth_user_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.vinculos where auth_user_id = %1$L$s$, 0);
  end $x$$q$, :'u1'));

select harness.rodar('acesso_login', 'AL04 trocar o e-mail do próprio login não liga a outro cadastro', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.ficha('al-alvo', 'alvo@x.test', 'emp-0001', 'ti_admin');
    insert into auth.users (id, email) values (%1$L, 'solto@x.test');
    update auth.users set email = 'alvo@x.test' where id = %1$L;
    perform harness.espera($s$select 1 from public.colaboradores where id = 'al-alvo' and auth_user_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.vinculos where auth_user_id = %1$L$s$, 0);
  end $x$$q$, :'u1'));

select harness.rodar('acesso_login', 'AL05 trocar o e-mail da ficha solta o login antigo e não pega o de outra pessoa', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.ficha('al-muda', 'muda@x.test');
    insert into auth.users (id, email) values (%1$L, 'muda@x.test'), (%2$L, 'alheio@x.test');
    perform public.ligar_login_colaborador('al-muda', %1$L);
    update public.colaboradores set email = 'alheio@x.test' where id = 'al-muda';
    perform harness.espera($s$select 1 from public.colaboradores where id = 'al-muda' and auth_user_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.vinculos where auth_user_id = %2$L$s$, 0);
  end $x$$q$, :'u1', :'u2'));

select harness.rodar('acesso_login', 'AL06 a função de servidor liga só a ficha pedida; o mesmo e-mail em outra conta não trava', 'ok', null, null,
  format($q$do $x$ declare v jsonb; begin
    v := harness.outra_conta();
    perform harness.ficha('al-a', 'maria@x.test');
    perform harness.ficha('al-b', 'maria@x.test', v ->> 'empresa_id');
    insert into auth.users (id, email) values (%1$L, 'Maria@x.test');
    set local role service_role;
    perform public.ligar_login_colaborador('al-a', %1$L);
    reset role;
    perform harness.espera($s$select 1 from public.colaboradores where id = 'al-a' and auth_user_id = %1$L$s$, 1);
    perform harness.espera($s$select 1 from public.colaboradores where id = 'al-b' and auth_user_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.vinculos where auth_user_id = %1$L and colaborador_id = 'al-a'$s$, 1);
    perform harness.espera($s$select 1 from public.login_da_ficha('al-a') where situacao = 'deste'$s$, 1);
    perform harness.espera($s$select 1 from public.login_da_ficha('al-b') where situacao = 'outro'$s$, 1);
  end $x$$q$, :'u1'));

select harness.rodar('acesso_login', 'AL07 login de outra pessoa é recusado com mensagem clara',
  'erro: Este e-mail já é o login de outra pessoa no Nexus.', null, null,
  format($q$do $x$ declare v jsonb; begin
    v := harness.outra_conta();
    perform harness.ficha('al-a', 'maria@x.test');
    perform harness.ficha('al-b', 'maria@x.test', v ->> 'empresa_id');
    insert into auth.users (id, email) values (%1$L, 'maria@x.test');
    perform public.ligar_login_colaborador('al-a', %1$L);
    perform public.ligar_login_colaborador('al-b', %1$L);
  end $x$$q$, :'u1'));

select harness.rodar('acesso_login', 'AL08 login solto aparece como órfão (a função de servidor apaga e recria)', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.ficha('al-orfao', 'orfao@x.test');
    insert into auth.users (id, email) values (%1$L, 'orfao@x.test');
    perform harness.espera($s$select 1 from public.login_da_ficha('al-orfao') where situacao = 'orfao' and uid = %1$L$s$, 1);
  end $x$$q$, :'u1'));

select harness.rodar('acesso_login', 'AL09 não liga login de outro e-mail', 'erro: O login não é do e-mail deste cadastro.', null, null,
  format($q$do $x$ begin
    perform harness.ficha('al-c', 'c@x.test');
    insert into auth.users (id, email) values (%1$L, 'outra.coisa@x.test');
    perform public.ligar_login_colaborador('al-c', %1$L);
  end $x$$q$, :'u1'));

select harness.rodar('acesso_login', 'AL10 administrador de T.I. não chama a ligação pelo navegador', 'bloqueado',
  '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', 'authenticated',
  format($q$select public.ligar_login_colaborador('emp-outro', %L)$q$, :'u1'));

select harness.rodar('acesso_login', 'AL11 sem login não consulta o login de uma ficha', 'bloqueado', null, 'anon',
  $q$select * from public.login_da_ficha('emp-outro')$q$);

select harness.rodar('acesso_login', 'AL12 cadastro de conta nova: a função liga o convidado e ele administra a conta', 'ok', null, null,
  format($q$do $x$ declare v jsonb; begin
    set local role service_role;
    v := harness.outra_conta();
    reset role;
    insert into auth.users (id, email) values (%1$L, 'resp@outra.test');
    set local role service_role;
    perform public.ligar_login_colaborador(v ->> 'colaborador_id', %1$L);
    perform public.registrar_admin_conta(v ->> 'colaborador_id');
    reset role;
    perform harness.espera(format($s$select 1 from public.conta_admins where conta_id = %%L and auth_user_id = %1$L$s$, v ->> 'conta_id'), 1);
    perform harness.espera($s$select 1 from public.vinculos where auth_user_id = %1$L and papel = 'ti_admin'$s$, 1);
  end $x$$q$, :'u1'));
