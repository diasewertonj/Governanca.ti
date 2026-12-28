set local lock_timeout = '3s';
-- Acesso ao Nexus: o vínculo login x cadastro só nasce por ação autorizada (A5-03 e A5-04).
-- Sem DROP de dados, reexecutável.
-- A linha acima limita a espera por trava. Rode o arquivo inteiro de uma vez (SQL Editor): se
-- der "lock timeout", NADA é aplicado; é só rodar de novo.
--
-- Antes, qualquer login criado (ou com o e-mail trocado) no Auth era ligado pelo e-mail a
-- todo cadastro sem login, de qualquer conta. Agora quem liga é só a função de servidor
-- (criar-acesso-nexus e cadastrar-conta, com a chave de serviço), e apenas na ficha pedida.
-- Junto com este SQL, publique as funções criar-acesso-nexus e cadastrar-conta.
--
-- ATENÇÃO, scripts e cargas: quem cria login direto em auth.users precisa ligá-lo à ficha com
--   select public.ligar_login_colaborador('<id da ficha>', '<uid do login>');
-- O banco não liga mais pelo e-mail.
--
-- TABELA NOVA em migration posterior: termine a migration com  select public.aplicar_senha_em_dia();
--
-- EMERGÊNCIA (ninguém consegue usar o sistema por causa deste bloqueio). No SQL Editor:
--   create or replace function public.acesso_bloqueado() returns boolean
--     language sql stable security definer set search_path = '' as $$ select false $$;
--   Isso desliga TODA a exigência de troca da senha provisória: reaplique este arquivo depois.
--   Se a API de dados continuar recusando tudo, tire também o pre-request:
--   alter role authenticator reset pgrst.db_pre_request;
--   notify pgrst, 'reload config';

-- 1) O Auth deixa de ligar cadastros ----------------------------------------------------------
--    O gatilho trg_vincular_auth_colaborador está em auth.users, tabela do Supabase (dono:
--    supabase_auth_admin). Em vez de removê-lo, a função dele passa a não fazer nada.
create or replace function public.vincular_auth_colaborador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  return new;
end;
$$;
revoke all on function public.vincular_auth_colaborador() from public, anon, authenticated;

-- 2) O cadastro também não busca login pelo e-mail. Trocar o e-mail da ficha solta o login que
--    ficou com o e-mail antigo, mas nunca pega o login de outra pessoa. O vínculo antigo sai
--    junto pelo gatilho de sincronização recriado no item 5.
create or replace function public.vincular_colaborador_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.auth_user_id is not null
       and new.auth_user_id is not distinct from old.auth_user_id
       and lower(new.email) is distinct from lower(old.email)
       and not exists (select 1 from auth.users u
                        where u.id = old.auth_user_id and lower(u.email) = lower(new.email)) then
      new.auth_user_id := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.vincular_colaborador_auth() from public, anon, authenticated;

-- 3) Situação do login com o e-mail da ficha (só a função de servidor) -------------------------
--    'deste': o login já entra por esta ficha; 'orfao': não entra em lugar nenhum;
--    'outro': é o login de outra ficha, empresa, conta ou da plataforma. Sem linha: não há login.
create or replace function public.login_da_ficha(p_colaborador text)
returns table (uid uuid, situacao text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id,
         case
           when c.auth_user_id = u.id
             or exists (select 1 from public.vinculos v where v.auth_user_id = u.id and v.colaborador_id = c.id)
             then 'deste'
           when not exists (select 1 from public.colaboradores o where o.auth_user_id = u.id)
            and not exists (select 1 from public.vinculos v where v.auth_user_id = u.id)
            and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = u.id)
            and not exists (select 1 from public.conta_admins a where a.auth_user_id = u.id)
             then 'orfao'
           else 'outro'
         end
    from public.colaboradores c
    join auth.users u on lower(u.email) = lower(c.email)
   where c.id = p_colaborador
   limit 1
$$;
revoke all on function public.login_da_ficha(text) from public, anon, authenticated;
grant execute on function public.login_da_ficha(text) to service_role;

-- 4) Ligar um login a UMA ficha (só a função de servidor, depois de conferir quem pediu) --------
create or replace function public.ligar_login_colaborador(p_colaborador text, p_uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.colaboradores%rowtype;
begin
  select * into v_c from public.colaboradores c where c.id = p_colaborador for update;
  if not found then
    raise exception 'Pessoa não encontrada.' using errcode = '22023';
  end if;
  if v_c.status = 'desligado' then
    raise exception 'Colaborador desligado não recebe acesso.' using errcode = '22023';
  end if;
  if v_c.auth_user_id = p_uid then
    return;
  end if;
  if v_c.auth_user_id is not null then
    raise exception 'Este colaborador já tem acesso.' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_uid and lower(u.email) = lower(v_c.email)) then
    raise exception 'O login não é do e-mail deste cadastro.' using errcode = '22023';
  end if;
  if exists (select 1 from public.plataforma_admins p where p.auth_user_id = p_uid)
     or exists (select 1 from public.conta_admins a where a.auth_user_id = p_uid)
     or exists (select 1 from public.colaboradores o where o.auth_user_id = p_uid)
     or exists (select 1 from public.vinculos v where v.auth_user_id = p_uid and v.colaborador_id is distinct from v_c.id) then
    raise exception 'Este e-mail já é o login de outra pessoa no Nexus.' using errcode = '22023';
  end if;

  -- A ficha serve de acesso a quem vem de outra empresa da conta: não troca de dono por aqui
  if exists (select 1 from public.vinculos v
              join public.colaboradores m on m.auth_user_id = v.auth_user_id and m.id <> v_c.id
             where v.colaborador_id = v_c.id and v.auth_user_id <> p_uid) then
    raise exception 'Esta ficha é o acesso de outra pessoa vindo de outra empresa da conta. Retire esse acesso na empresa principal antes.' using errcode = '22023';
  end if;
  -- Sobra de um login anterior desta ficha (e-mail trocado): sai
  delete from public.vinculos v where v.colaborador_id = v_c.id and v.auth_user_id <> p_uid;

  update public.colaboradores set auth_user_id = p_uid where id = v_c.id;
end;
$$;
revoke all on function public.ligar_login_colaborador(text, uuid) from public, anon, authenticated;
grant execute on function public.ligar_login_colaborador(text, uuid) to service_role;

-- Antes de apagar o login de um cadastro que falhou: ele não pode ser de mais ninguém
create or replace function public.login_novo_do_cadastro(p_uid uuid, p_colaborador text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.plataforma_admins p where p.auth_user_id = p_uid)
     and not exists (select 1 from public.conta_admins a where a.auth_user_id = p_uid)
     and not exists (select 1 from public.colaboradores c where c.auth_user_id = p_uid and c.id <> p_colaborador)
     and not exists (select 1 from public.vinculos v where v.auth_user_id = p_uid and v.colaborador_id is distinct from p_colaborador)
$$;
revoke all on function public.login_novo_do_cadastro(uuid, text) from public, anon, authenticated;
grant execute on function public.login_novo_do_cadastro(uuid, text) to service_role;

-- 5) Vínculo sempre igual ao cadastro, também quando quem muda o login é outro gatilho ----------
--    "after update of auth_user_id" não dispara quando é o BEFORE (item 2) que solta o login:
--    o WHEN compara a linha final.
drop trigger if exists trg_sincronizar_vinculo on public.colaboradores;
drop trigger if exists trg_sincronizar_vinculo_upd on public.colaboradores;
create trigger trg_sincronizar_vinculo after insert on public.colaboradores
  for each row execute function public.sincronizar_vinculo();
create trigger trg_sincronizar_vinculo_upd after update on public.colaboradores
  for each row when (old.auth_user_id is distinct from new.auth_user_id
                     or old.role is distinct from new.role
                     or old.empresa_id is distinct from new.empresa_id)
  execute function public.sincronizar_vinculo();

-- 6) Senha provisória: a troca obrigatória é garantida pelo banco -------------------------------
--    O aviso mora em app_metadata (só o servidor altera): precisa_trocar_senha e
--    senha_provisoria_ate. O banco lê a linha atual de auth.users (não o token, que pode ser
--    anterior à redefinição) e também recusa token de sessão já encerrada.
create or replace function public.acesso_bloqueado()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    exists (select 1 from auth.users u
             where u.id = auth.uid() and u.raw_app_meta_data ->> 'precisa_trocar_senha' = 'true')
    or (nullif(auth.jwt() ->> 'session_id', '') is not null
        and not exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid))
  )
$$;
revoke all on function public.acesso_bloqueado() from public;
grant execute on function public.acesso_bloqueado() to anon, authenticated, service_role;

-- A troca da senha tira o aviso. Vencida a validade, o aviso fica: só uma senha provisória nova.
create or replace function public.senha_trocada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.raw_app_meta_data ->> 'precisa_trocar_senha' = 'true'
     and coalesce(case when old.raw_app_meta_data ->> 'senha_provisoria_ate' ~ '^\d{4}-\d{2}-\d{2}'
                         then (old.raw_app_meta_data ->> 'senha_provisoria_ate')::timestamptz end > now(), true) then
    new.raw_app_meta_data :=
      (coalesce(new.raw_app_meta_data, '{}'::jsonb) - 'senha_provisoria_ate') || '{"precisa_trocar_senha": false}'::jsonb;
  end if;
  return new;
end;
$$;
revoke all on function public.senha_trocada() from public, anon, authenticated;
create or replace trigger trg_senha_trocada before update on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function public.senha_trocada();

-- Quem já estava com a troca pendente (aviso antigo, só em user_metadata) entra na regra nova
update auth.users u
   set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
       || jsonb_build_object('precisa_trocar_senha', true, 'senha_provisoria_ate', now() + interval '72 hours')
 where u.raw_user_meta_data ->> 'precisa_trocar_senha' = 'true'
   and not coalesce(u.raw_app_meta_data, '{}'::jsonb) ? 'precisa_trocar_senha'
   and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = u.id);

-- Encerrar as sessões ao redefinir a senha (só a função de servidor)
create or replace function public.encerrar_sessoes(p_uid uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.sessions where user_id = p_uid
$$;
revoke all on function public.encerrar_sessoes(uuid) from public, anon, authenticated;
grant execute on function public.encerrar_sessoes(uuid) to service_role;

-- Provisória vencida não pode deixar a pessoa sem saída: a cada 10 minutos a senha vira aleatória,
-- o aviso sai e as sessões caem. "Esqueci minha senha" e "Nova senha" voltam a funcionar.
create or replace function public.expirar_senhas_provisorias()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  with vencidas as (
    update auth.users u
       set encrypted_password = extensions.crypt(gen_random_uuid()::text || gen_random_uuid()::text, extensions.gen_salt('bf', 10)),
           raw_app_meta_data = (u.raw_app_meta_data - 'senha_provisoria_ate')
             || '{"precisa_trocar_senha": false, "provisoria_vencida": true}'::jsonb
     where u.raw_app_meta_data ->> 'precisa_trocar_senha' = 'true'
       and case when u.raw_app_meta_data ->> 'senha_provisoria_ate' ~ '^\d{4}-\d{2}-\d{2}'
                         then (u.raw_app_meta_data ->> 'senha_provisoria_ate')::timestamptz end <= now()
       and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = u.id)
    returning u.id)
  select coalesce(array_agg(id), '{}') into v_ids from vencidas;
  delete from auth.sessions where user_id = any (v_ids);
  return cardinality(v_ids);
end;
$$;
revoke all on function public.expirar_senhas_provisorias() from public, anon, authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $c$select cron.schedule('expirar-senhas-provisorias', '*/10 * * * *', 'select public.expirar_senhas_provisorias()')$c$;
  else
    raise notice 'pg_cron desligado: senha provisória vencida segue bloqueada até alguém rodar expirar_senhas_provisorias()';
  end if;
end $$;

-- 7) Bloqueado = sem empresa, sem papel (a partir das definições mais recentes) -----------------
create or replace function public.empresa_atual()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v     text := nullif(current_setting('app.empresa', true), '');
begin
  if v_uid is not null and public.acesso_bloqueado() then
    return null;
  end if;
  if v is not null then
    if v_uid is null or exists (select 1 from public.vinculos x
                                  join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
                                  join public.contas ct on ct.id = e.conta_id
                                   and public.conta_tem_acesso(ct.situacao, ct.teste_ate, ct.pago_ate)
                                 where x.auth_user_id = v_uid and x.empresa_id = v) then
      return v;
    end if;
  end if;
  if v_uid is not null then
    v := null;
    select s.empresa_id into v
      from public.sessao_empresa s
      join public.vinculos x on x.auth_user_id = s.auth_user_id and x.empresa_id = s.empresa_id
      join public.empresas e on e.id = s.empresa_id and e.situacao = 'ativa'
      join public.contas ct on ct.id = e.conta_id and public.conta_tem_acesso(ct.situacao, ct.teste_ate, ct.pago_ate)
     where s.auth_user_id = v_uid;
    if v is null then
      select x.empresa_id into v
        from public.vinculos x
        join public.colaboradores c on c.id = x.colaborador_id and c.auth_user_id = v_uid
        join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
        join public.contas ct on ct.id = e.conta_id and public.conta_tem_acesso(ct.situacao, ct.teste_ate, ct.pago_ate)
       where x.auth_user_id = v_uid
       limit 1;
    end if;
    if v is null then
      select min(x.empresa_id) into v
        from public.vinculos x
        join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
        join public.contas ct on ct.id = e.conta_id and public.conta_tem_acesso(ct.situacao, ct.teste_ate, ct.pago_ate)
       where x.auth_user_id = v_uid
      having count(*) = 1;
    end if;
    return v;
  end if;
  select min(e.id) into v from public.empresas e having count(*) = 1;
  return v;
end;
$$;
grant execute on function public.empresa_atual() to anon, authenticated, service_role;

create or replace function public.sou_plataforma()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (select 1 from public.plataforma_admins p where p.auth_user_id = auth.uid())
     and not public.acesso_bloqueado()
$$;

-- 8) Os outros caminhos até os dados -------------------------------------------------------------
-- 8a) API de dados (REST e RPC): recusa antes de qualquer consulta, inclusive funções que
--     conferem só o auth.uid(). Ver supabase.com/docs/guides/api/securing-your-api (pre-request).
create or replace function public.conferir_acesso_liberado()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.acesso_bloqueado() then
    raise exception 'Troque a senha provisória ou entre de novo para continuar.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.conferir_acesso_liberado() from public;
grant execute on function public.conferir_acesso_liberado() to anon, authenticated, service_role;

-- Autoteste ANTES de registrar: um erro aqui derrubaria a API inteira. Só então o pre-request
-- entra (ALTER ROLE ... SET mexe apenas neste parâmetro; os demais do authenticator ficam).
do $$
declare
  v_claims text := current_setting('request.jwt.claims', true);
  v_atual  text;
  v_recusou boolean := false;
  v_eu     text := current_user; -- volta a ele (e não ao usuário da conexão) depois de testar os papéis
  v_sid    uuid;
  v_uid    uuid;
begin
  -- Caminho normal: a sessão real de um login sem troca pendente tem de passar. Sem sessão, segue.
  select s.id, s.user_id into v_sid, v_uid
    from auth.sessions s join auth.users u on u.id = s.user_id
   where coalesce(u.raw_app_meta_data ->> 'precisa_trocar_senha', '') <> 'true'
   limit 1;
  if v_sid is not null then
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', v_uid, 'session_id', v_sid, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.conferir_acesso_liberado();
    execute format('set local role %I', v_eu);
  end if;

  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  perform public.conferir_acesso_liberado();
  set local role service_role;
  perform public.conferir_acesso_liberado();
  set local role authenticated;
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-0000-0000-00000000dead","session_id":"00000000-0000-0000-0000-00000000dead","role":"authenticated"}', true);
  begin
    perform public.conferir_acesso_liberado();
  exception when insufficient_privilege then
    if sqlerrm not like 'Troque a senha provisória%' then
      raise;
    end if;
    v_recusou := true;
  end;
  execute format('set local role %I', v_eu);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  if not v_recusou then
    raise exception 'Autoteste: sessão inexistente foi aceita; o pre-request não foi registrado.';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    return;
  end if;
  select split_part(c, '=', 2) into v_atual
    from pg_db_role_setting s, unnest(s.setconfig) c
   where s.setrole = 'authenticator'::regrole and c like 'pgrst.db_pre_request=%'
   limit 1;
  if coalesce(v_atual, '') not in ('', 'public.conferir_acesso_liberado') then
    raise exception 'Já existe outra função pre-request (%): junte as duas antes de aplicar.', v_atual;
  end if;
  alter role authenticator set pgrst.db_pre_request = 'public.conferir_acesso_liberado';
end $$;
notify pgrst, 'reload config';

-- 8b) Storage e Realtime não passam pelo pre-request: regra restritiva nas tabelas e nos arquivos.
--     Toda tabela criada depois precisa dela: a migration que a cria chama esta função no fim.
create or replace function public.aplicar_senha_em_dia()
returns void
language plpgsql
set search_path = ''
as $$
declare
  t record;
begin
  for t in
    select n.nspname as esquema, c.relname as tabela
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and c.relrowsecurity
       and (n.nspname = 'public' or (n.nspname = 'storage' and c.relname = 'objects'))
       and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'senha_em_dia')
  loop
    execute format('create policy senha_em_dia on %I.%I as restrictive for all to authenticated '
                   || 'using ((select not public.acesso_bloqueado())) with check ((select not public.acesso_bloqueado()))',
                   t.esquema, t.tabela);
  end loop;
end;
$$;
revoke all on function public.aplicar_senha_em_dia() from public, anon, authenticated, service_role;

-- 9) Login novo só com e-mail de um domínio da empresa (quando há domínio configurado) -----------
--    A partir da definição de 20270107000000. O painel da plataforma e o teste grátis não passam
--    por aqui.
create or replace function public.motivo_sem_senha(p_colaborador text, p_acao text default 'redefinir')
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c     public.colaboradores%rowtype;
  v_uid   uuid;
  v_nivel integer := public.meu_nivel();
  v_dom   text[];
begin
  if v_nivel < 5 and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    return 'Apenas a T.I. libera acesso ao sistema.';
  end if;
  select * into v_c from public.colaboradores c where c.id = p_colaborador and c.empresa_id = public.empresa_atual();
  if not found then
    return 'Pessoa não encontrada nesta empresa.';
  end if;
  v_uid := public.login_da_pessoa(p_colaborador);
  if v_uid is not null and public.eh_dono_da_empresa(v_uid, v_c.empresa_id) then
    return 'O dono da conta troca a própria senha pelo "Esqueci minha senha".';
  end if;
  if v_uid is not null and (select count(*) from public.vinculos x where x.auth_user_id = v_uid) > 1 then
    return 'Esta pessoa entra em mais de uma empresa: ela troca a senha pelo "Esqueci minha senha".';
  end if;
  if v_c.tipo_vinculo = 'externo' and v_c.auth_user_id is null and v_uid is not null then
    return 'O login desta pessoa é de outra empresa: ela troca a senha pelo "Esqueci minha senha".';
  end if;
  if public.nivel_do_cadastro(p_colaborador) >= v_nivel then
    return 'Só quem está acima desta pessoa gera a senha dela.';
  end if;
  if p_acao = 'criar' and v_nivel = 3 and v_c.role <> 'colaborador' then
    return 'O suporte cria acesso só com o perfil Colaborador. Peça ao administrador.';
  end if;
  if p_acao = 'criar' then
    select array_agg(q.d) into v_dom
      from (select lower(ltrim(btrim(x), '@')) as d
              from public.configuracoes_empresa g, unnest(g.dominios_email) x
             where g.empresa_id = v_c.empresa_id) q
     where q.d <> '';
    if v_dom is not null and not (lower(regexp_replace(btrim(v_c.email), '^.*@', '')) = any (v_dom)) then
      return 'Use um e-mail do domínio da empresa: @' || array_to_string(v_dom, ', @');
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function public.motivo_sem_senha(text, text) from public, anon;
grant execute on function public.motivo_sem_senha(text, text) to authenticated;

-- 10) No fim, com todas as tabelas já criadas
select public.aplicar_senha_em_dia();
