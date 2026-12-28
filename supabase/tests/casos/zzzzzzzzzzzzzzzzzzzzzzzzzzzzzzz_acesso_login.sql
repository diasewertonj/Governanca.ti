-- A5-03 e A5-04: o vínculo login x cadastro só nasce por ação autorizada (função de servidor).
-- Roda por último e tira os gatilhos de teste (apoio/04_ligacao_como_ti.sql): daqui em diante o
-- banco é o de produção. Cada cenário é desfeito no fim, e os gatilhos voltam na última linha.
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

select harness.rodar('acesso_login', 'AL01 o Auth não liga mais cadastros (o gatilho antigo ficou vazio)', 'ok', null, null,
  $q$do $x$ begin
    perform harness.espera($s$select 1 from pg_trigger t where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal
       and t.tgname not in ('trg_senha_trocada', 'trg_vincular_auth_colaborador')$s$, 0);
    perform harness.espera($s$select 1 from pg_proc where oid = 'public.vincular_auth_colaborador()'::regprocedure
       and prosrc ilike '%colaboradores%'$s$, 0);
  end $x$$q$);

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
    perform harness.espera($s$select 1 from public.vinculos where auth_user_id = %1$L$s$, 0);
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

\set adm1 '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}'

select harness.rodar('acesso_login', 'AL13 ficha que é o acesso de outra pessoa não troca de dono',
  'erro: Esta ficha é o acesso de outra pessoa vindo de outra empresa da conta. Retire esse acesso na empresa principal antes.', null, null,
  format($q$do $x$ declare v jsonb; begin
    v := harness.outra_conta();
    perform harness.ficha('al-origem', 'origem@x.test');
    perform harness.ficha('al-destino', 'destino@x.test', v ->> 'empresa_id');
    insert into auth.users (id, email) values (%1$L, 'origem@x.test'), (%2$L, 'destino@x.test');
    perform public.ligar_login_colaborador('al-origem', %1$L);
    insert into public.vinculos (auth_user_id, empresa_id, papel, colaborador_id)
    values (%1$L, v ->> 'empresa_id', 'colaborador', 'al-destino');
    perform public.ligar_login_colaborador('al-destino', %2$L);
  end $x$$q$, :'u1', :'u2'));

select harness.rodar('acesso_login', 'AL14 login de responsável por conta não é ligado a ficha',
  'erro: Este e-mail já é o login de outra pessoa no Nexus.', null, null,
  format($q$do $x$ begin
    perform harness.ficha('al-resp', 'resp.solto@x.test');
    insert into auth.users (id, email) values (%1$L, 'resp.solto@x.test');
    insert into public.conta_admins (conta_id, auth_user_id)
    select e.conta_id, %1$L from public.empresas e where e.id = 'emp-0001';
    perform public.ligar_login_colaborador('al-resp', %1$L);
  end $x$$q$, :'u1'));

-- Administrador de T.I. com senha provisória (p_validade = prazo a partir de agora)
create function harness.provisoria(p_uid uuid, p_validade interval) returns void
language plpgsql as $f$
begin
  perform harness.ficha('al-prov', 'prov@x.test', 'emp-0001', 'ti_admin');
  insert into auth.users (id, email, encrypted_password) values (p_uid, 'prov@x.test', 'hash-provisorio');
  perform public.ligar_login_colaborador('al-prov', p_uid);
  update auth.users set raw_app_meta_data =
    jsonb_build_object('precisa_trocar_senha', true, 'senha_provisoria_ate', now() + p_validade) where id = p_uid;
end $f$;

select harness.rodar('acesso_login', 'AL15 com a troca pendente nada lê nem grava; trocada a senha, libera', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.provisoria(%1$L, interval '72 hours');
    perform set_config('request.jwt.claims', %2$L, true);
    set local role authenticated;
    if public.meu_papel() is not null or public.empresa_atual() is not null or public.meu_colaborador_id() is not null then
      raise exception 'liberado com senha provisória';
    end if;
    perform harness.espera($s$select 1 from public.colaboradores$s$, 0);
    perform harness.espera($s$select 1 from public.vinculos$s$, 0);
    perform harness.afeta($s$update public.colaboradores set telefone = 'x'$s$, 0);
    begin
      perform public.conferir_acesso_liberado();
      raise exception 'pre-request liberou';
    exception when insufficient_privilege then null;
    end;
    reset role;
    update auth.users set encrypted_password = 'hash-novo' where id = %1$L;
    set local role authenticated;
    perform public.conferir_acesso_liberado();
    if public.meu_papel() is distinct from 'ti_admin' then raise exception 'não liberou depois da troca'; end if;
    reset role;
    perform harness.espera($s$select 1 from auth.users where id = %1$L and raw_app_meta_data ->> 'precisa_trocar_senha' = 'false'
      and not raw_app_meta_data ? 'senha_provisoria_ate'$s$, 1);
  end $x$$q$, :'u1', :'adm1'));

select harness.rodar('acesso_login', 'AL16 senha provisória vencida segue bloqueada mesmo trocando a senha', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.provisoria(%1$L, interval '-1 minute');
    update auth.users set encrypted_password = 'hash-novo' where id = %1$L;
    perform set_config('request.jwt.claims', %2$L, true);
    set local role authenticated;
    if public.meu_papel() is not null then raise exception 'vencida liberou'; end if;
    perform harness.espera($s$select 1 from public.colaboradores$s$, 0);
    reset role;
  end $x$$q$, :'u1', :'adm1'));

select harness.rodar('acesso_login', 'AL17 encerrar sessões derruba também o token já emitido', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.ficha('al-sessao', 'sessao@x.test', 'emp-0001', 'ti_admin');
    insert into auth.users (id, email) values (%1$L, 'sessao@x.test');
    perform public.ligar_login_colaborador('al-sessao', %1$L);
    insert into auth.sessions (id, user_id) values ('00000000-0000-0000-0000-0000000000f1', %1$L);
    perform set_config('request.jwt.claims', %2$L, true);
    if public.meu_papel() is distinct from 'ti_admin' then raise exception 'sessão válida recusada'; end if;
    set local role service_role;
    perform public.encerrar_sessoes(%1$L);
    reset role;
    perform harness.espera($s$select 1 from auth.sessions where user_id = %1$L$s$, 0);
    if public.meu_papel() is not null then raise exception 'sessão encerrada segue valendo'; end if;
  end $x$$q$, :'u1',
    '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","session_id":"00000000-0000-0000-0000-0000000000f1"}'));

select harness.rodar('acesso_login', 'AL18 só a função de servidor encerra sessões', 'bloqueado',
  '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', 'authenticated',
  format($q$select public.encerrar_sessoes(%L)$q$, :'u1'));

select harness.rodar('acesso_login', 'AL19 login novo só com e-mail de um domínio da empresa', 'ok', null, null,
  $q$do $x$ begin
    perform harness.ficha('al-dentro', 'dentro@empresa.test');
    perform harness.ficha('al-fora', 'fora@empresa.test.outro.test');
    update public.configuracoes_empresa set dominios_email = '{}' where empresa_id = 'emp-0001';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    if public.motivo_sem_senha('al-fora', 'criar') is not null then raise exception 'sem domínio deveria liberar'; end if;
    perform set_config('request.jwt.claims', '', true);
    update public.configuracoes_empresa set dominios_email = array['@Empresa.test'] where empresa_id = 'emp-0001';
    perform harness.espera($s$select 1 from public.configuracoes_empresa where empresa_id = 'emp-0001'$s$, 1);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    if public.motivo_sem_senha('al-dentro', 'criar') is not null then raise exception 'recusou o domínio certo'; end if;
    if public.motivo_sem_senha('al-fora', 'criar') is distinct from 'Use um e-mail do domínio da empresa: @empresa.test' then
      raise exception 'aceitou domínio de fora: %', public.motivo_sem_senha('al-fora', 'criar');
    end if;
    if public.motivo_sem_senha('al-fora', 'redefinir') is not null then raise exception 'redefinir não muda'; end if;
  end $x$$q$);

select harness.rodar('acesso_login', 'AL20 pre-request registrado na API de dados', 'ok', null, null,
  $q$select harness.espera($s$select 1 from pg_db_role_setting s, unnest(s.setconfig) c
     where s.setrole = 'authenticator'::regrole and c = 'pgrst.db_pre_request=public.conferir_acesso_liberado'$s$, 1)$q$);

select harness.rodar('acesso_login', 'AL21 pre-request não atrapalha quem não tem login', 'ok', null, 'anon',
  $q$select public.conferir_acesso_liberado()$q$);
select harness.rodar('acesso_login', 'AL22 pre-request não atrapalha a função de servidor', 'ok', null, 'service_role',
  $q$select public.conferir_acesso_liberado()$q$);

select harness.rodar('acesso_login', 'AL23 provisória vencida: senha trocada por aleatória, aviso sai e sessões caem', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.provisoria(%1$L, interval '-1 minute');
    insert into auth.sessions (user_id) values (%1$L);
    if public.expirar_senhas_provisorias() <> 1 then raise exception 'não expirou'; end if;
    perform harness.espera($s$select 1 from auth.users where id = %1$L and encrypted_password like '$2%%'
      and raw_app_meta_data ->> 'precisa_trocar_senha' = 'false' and raw_app_meta_data ->> 'provisoria_vencida' = 'true'$s$, 1);
    perform harness.espera($s$select 1 from auth.sessions where user_id = %1$L$s$, 0);
  end $x$$q$, :'u1'));

select harness.rodar('acesso_login', 'AL24 provisória no prazo não é mexida', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.provisoria(%1$L, interval '1 hour');
    perform public.expirar_senhas_provisorias();
    perform harness.espera($s$select 1 from auth.users where id = %1$L and encrypted_password = 'hash-provisorio'
      and raw_app_meta_data ->> 'precisa_trocar_senha' = 'true'$s$, 1);
  end $x$$q$, :'u1'));

select harness.rodar('acesso_login', 'AL25 tabela nova recebe a regra senha_em_dia pela função', 'ok', null, null,
  $q$do $x$ begin
    create table public.al_nova (id int);
    alter table public.al_nova enable row level security;
    perform public.aplicar_senha_em_dia();
    perform harness.espera($s$select 1 from pg_policy where polrelid = 'public.al_nova'::regclass and polname = 'senha_em_dia'$s$, 1);
  end $x$$q$);

select harness.rodar('acesso_login', 'AL26 desfazer cadastro não considera novo o login de outra pessoa', 'ok', null, null,
  format($q$do $x$ begin
    perform harness.ficha('al-dona', 'dona@x.test');
    perform harness.ficha('al-nova', 'nova@x.test');
    insert into auth.users (id, email) values (%1$L, 'dona@x.test'), (%2$L, 'nova@x.test');
    perform public.ligar_login_colaborador('al-dona', %1$L);
    if public.login_novo_do_cadastro(%1$L, 'al-nova') then raise exception 'login de outra ficha passou'; end if;
    if not public.login_novo_do_cadastro(%2$L, 'al-nova') then raise exception 'login solto foi recusado'; end if;
    insert into public.conta_admins (conta_id, auth_user_id)
    select e.conta_id, %2$L from public.empresas e where e.id = 'emp-0001';
    if public.login_novo_do_cadastro(%2$L, 'al-nova') then raise exception 'responsável passou'; end if;
  end $x$$q$, :'u1', :'u2'));

-- Devolve os gatilhos de teste aos casos que rodam depois deste (mesmos de apoio/04_ligacao_como_ti.sql)
create trigger trg_harness_ligar_login after insert on auth.users
  for each row execute function harness.ligar_login_novo();
create trigger trg_w_harness_ligar before insert on public.colaboradores
  for each row execute function harness.ligar_ficha_nova();
