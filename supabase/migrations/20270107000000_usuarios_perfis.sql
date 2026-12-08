-- 08/12 · Usuários e perfis (sem DROP de dados, reexecutável).
-- 1) Hierarquia: dono da conta (responsável) > ti_admin > ti_suporte > compras/rh > colaborador.
--    Ninguém muda o perfil, desliga, reativa ou tira o login de quem está no mesmo nível ou acima.
-- 2) Senha provisória: só de quem entra numa empresa só, não é dono e está abaixo de quem gera.
-- 3) Acesso a outra empresa da conta vira "externo" (prestador): sai da lista de colaboradores.
-- 4) Assento: pessoa da conta contada uma vez (login ou cadastro), externos fora.
-- 5) Usuários da empresa com marcas (dono, prestador e origem, quantas empresas) e o que pode ser feito.

-- 1) Hierarquia ---------------------------------------------------------------------------------
create or replace function public.nivel_papel(p_papel text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_papel
           when 'ti_admin' then 4
           when 'ti_suporte' then 3
           when 'compras' then 2
           when 'rh' then 2
           else 1
         end
$$;
grant execute on function public.nivel_papel(text) to authenticated;

-- Dono da conta = responsável (conta_admins) da conta da empresa
create or replace function public.eh_dono_da_empresa(p_uid uuid, p_empresa text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_uid is not null and exists (
    select 1 from public.conta_admins ca
      join public.empresas e on e.conta_id = ca.conta_id
     where e.id = p_empresa and ca.auth_user_id = p_uid)
$$;
revoke execute on function public.eh_dono_da_empresa(uuid, text) from public, anon, authenticated;

-- Nível de quem chama na empresa atual (dono = 5)
create or replace function public.meu_nivel()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.eh_dono_da_empresa(auth.uid(), public.empresa_atual()) then 5
              else public.nivel_papel(public.meu_papel()) end
$$;
revoke execute on function public.meu_nivel() from public, anon;
grant execute on function public.meu_nivel() to authenticated;

-- Nível de um cadastro (pelo papel; o login de dono da conta vale 5)
create or replace function public.nivel_do_cadastro(p_colaborador text, p_papel text default null)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.eh_dono_da_empresa(public.login_da_pessoa(c.id), c.empresa_id) then 5
              else public.nivel_papel(coalesce(p_papel, c.role)) end
    from public.colaboradores c where c.id = p_colaborador
$$;
revoke execute on function public.nivel_do_cadastro(text, text) from public, anon, authenticated;

-- Guarda dos cadastros: regras de antes + hierarquia
create or replace function public.guard_colaborador_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_admin  boolean;
  v_nivel  integer;
begin
  if v_claims is null or coalesce(v_claims ->> 'role', '') = 'service_role' then
    return new;
  end if;

  if auth.uid() is null then
    raise exception 'Requisição sem login não pode alterar colaboradores'
      using errcode = '42501';
  end if;

  v_admin := coalesce(public.meu_papel() = 'ti_admin', false) or public.meu_nivel() = 5;
  v_nivel := public.meu_nivel();

  if tg_op = 'INSERT' then
    if new.auth_user_id is not null then
      raise exception 'auth_user_id é definido pelo banco' using errcode = '42501';
    end if;
    if new.role is distinct from 'colaborador' and not v_admin then
      raise exception 'Apenas ti_admin pode criar colaborador com papel "%"', new.role
        using errcode = '42501';
    end if;
    if new.role is distinct from 'colaborador' and public.nivel_papel(new.role) >= v_nivel then
      raise exception 'Só o dono da conta cria alguém com perfil igual ou acima do seu.' using errcode = '42501';
    end if;
  else
    if new.auth_user_id is distinct from old.auth_user_id
       and not (v_admin and new.auth_user_id is null) then
      raise exception 'auth_user_id é definido pelo banco' using errcode = '42501';
    end if;
    if new.role is distinct from old.role and not v_admin then
      raise exception 'Apenas ti_admin pode alterar papéis de acesso' using errcode = '42501';
    end if;
    if lower(new.email) is distinct from lower(old.email)
       and old.role <> 'colaborador' and not v_admin then
      raise exception 'Apenas ti_admin pode alterar o e-mail de perfis de gestão'
        using errcode = '42501';
    end if;
    -- Hierarquia: perfil e login só de quem está abaixo
    if (new.role is distinct from old.role or new.auth_user_id is distinct from old.auth_user_id)
       and public.nivel_do_cadastro(old.id) >= v_nivel then
      raise exception 'Só quem está acima desta pessoa muda o perfil ou o login dela.' using errcode = '42501';
    end if;
    -- Desligar ou reativar administrador (ou o dono): só quem está acima (o RH segue desligando os demais)
    if new.status is distinct from old.status and public.nivel_do_cadastro(old.id) >= 4
       and public.nivel_do_cadastro(old.id) >= v_nivel then
      raise exception 'Só o dono da conta desliga ou reativa um administrador.' using errcode = '42501';
    end if;
    if new.role is distinct from old.role and public.nivel_papel(new.role) >= v_nivel then
      raise exception 'Só o dono da conta dá um perfil igual ou acima do seu.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- 2) Senha provisória: pode gerar? (null = pode; texto = motivo) --------------------------------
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
  return null;
end;
$$;
revoke execute on function public.motivo_sem_senha(text, text) from public, anon;
grant execute on function public.motivo_sem_senha(text, text) to authenticated;

-- 3) Acesso a outra empresa = prestador (externo) ------------------------------------------------
create or replace function public.dar_acesso_empresa(p_uid uuid, p_empresa text, p_papel text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     public.colaboradores%rowtype;
  v_outro  public.colaboradores%rowtype;
  v_perfil text;
  v_setor  text;
  v_modo   jsonb;
begin
  if p_papel is null or p_papel not in ('ti_admin', 'ti_suporte', 'rh', 'compras', 'colaborador') then
    raise exception 'Papel inválido.' using errcode = '22023';
  end if;
  select * into v_eu from public.colaboradores c where c.auth_user_id = p_uid;
  if not found then
    raise exception 'Esta pessoa ainda não tem login. Crie o acesso dela primeiro.' using errcode = '22023';
  end if;
  if v_eu.empresa_id = p_empresa then
    raise exception 'Esta já é a empresa da pessoa: o papel dela aqui é o do cadastro.' using errcode = '22023';
  end if;

  v_modo := public.modo_sistema_entrar(p_empresa);
  select * into v_outro from public.colaboradores c
   where c.empresa_id = p_empresa and lower(c.email) = lower(v_eu.email)
   limit 1;
  if found then
    if v_outro.auth_user_id is not null and v_outro.auth_user_id <> p_uid then
      raise exception 'Já existe outra pessoa com este e-mail nesta empresa.' using errcode = '22023';
    end if;
    if v_outro.status = 'desligado' then
      raise exception 'O cadastro desta pessoa nesta empresa está desligado. Reative-o antes.' using errcode = '22023';
    end if;
    v_perfil := v_outro.id;
    update public.colaboradores set role = p_papel where id = v_perfil and role is distinct from p_papel;
  else
    select d.id into v_setor from public.departamentos d
     where d.empresa_id = p_empresa and d.ativo
     order by (d.codigo = 'TI') desc, d.nome
     limit 1;
    if v_setor is null then
      raise exception 'Cadastre um setor nesta empresa antes de dar acesso.' using errcode = '22023';
    end if;
    v_perfil := 'emp-' || substr(md5(random()::text || clock_timestamp()::text || p_uid::text), 1, 12);
    -- 08/12: quem vem de outra empresa da conta é prestador (externo): fica em Usuários, não em Colaboradores
    insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, tipo_vinculo)
    values (v_perfil, 'EXT-' || upper(substr(md5(v_perfil), 1, 6)), v_eu.nome, v_eu.email,
            coalesce(nullif(v_eu.cargo, ''), 'Acesso pela conta'), v_setor, 'ativo', p_papel, current_date, 'externo');
  end if;
  insert into public.vinculos (auth_user_id, empresa_id, papel, colaborador_id)
  values (p_uid, p_empresa, p_papel, v_perfil)
  on conflict (auth_user_id, empresa_id) do update set papel = excluded.papel, colaborador_id = excluded.colaborador_id;
  perform public.modo_sistema_sair(v_modo);
  return v_perfil;
end;
$$;
revoke execute on function public.dar_acesso_empresa(uuid, text, text) from public, anon, authenticated;

-- Os perfis de acesso já criados (matrícula EXT-) passam a externo
update public.colaboradores set tipo_vinculo = 'externo'
 where coalesce(matricula, '') like 'EXT-%' and coalesce(tipo_vinculo, 'colaborador') <> 'externo';

-- O dono não perde nem muda o acesso por outra pessoa
create or replace function public.conceder_acesso(p_colaborador text, p_empresa text, p_papel text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  perform public.exigir_empresa_da_conta(p_empresa);
  if not exists (select 1 from public.empresas e where e.id = p_empresa and e.situacao = 'ativa') then
    raise exception 'Esta empresa está desativada.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.colaboradores c where c.id = p_colaborador and c.empresa_id = public.empresa_atual()) then
    raise exception 'Pessoa não encontrada.' using errcode = '22023';
  end if;
  v_uid := public.login_da_pessoa(p_colaborador);
  if v_uid is null then
    raise exception 'Esta pessoa ainda não tem login. Crie o acesso dela primeiro.' using errcode = '22023';
  end if;
  if v_uid <> auth.uid() and public.eh_dono_da_empresa(v_uid, p_empresa) then
    raise exception 'O acesso do dono da conta não é alterado por outra pessoa.' using errcode = '42501';
  end if;
  perform public.dar_acesso_empresa(v_uid, p_empresa, p_papel);
end;
$$;
revoke execute on function public.conceder_acesso(text, text, text) from public, anon;
grant execute on function public.conceder_acesso(text, text, text) to authenticated;

create or replace function public.remover_acesso(p_colaborador text, p_empresa text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid;
  v_prop boolean;
begin
  perform public.exigir_empresa_da_conta(p_empresa);
  if not exists (select 1 from public.colaboradores c where c.id = p_colaborador and c.empresa_id = public.empresa_atual()) then
    raise exception 'Pessoa não encontrada.' using errcode = '22023';
  end if;
  v_uid := public.login_da_pessoa(p_colaborador);
  if v_uid is not null and v_uid <> auth.uid() and public.eh_dono_da_empresa(v_uid, p_empresa) then
    raise exception 'O acesso do dono da conta não é removido por outra pessoa.' using errcode = '42501';
  end if;
  select c.auth_user_id is not null into v_prop
    from public.vinculos x left join public.colaboradores c on c.id = x.colaborador_id
   where x.auth_user_id = v_uid and x.empresa_id = p_empresa;
  if not found then
    raise exception 'Esta pessoa não tem acesso a esta empresa.' using errcode = '22023';
  end if;
  if v_prop then
    raise exception 'Esta é a empresa da própria pessoa: o acesso dela aqui é pelo cadastro.' using errcode = '22023';
  end if;
  if v_uid = auth.uid() and p_empresa = public.empresa_atual() then
    raise exception 'Troque para outra empresa antes de remover o seu acesso a esta.' using errcode = '22023';
  end if;
  delete from public.vinculos where auth_user_id = v_uid and empresa_id = p_empresa;
  delete from public.sessao_empresa where auth_user_id = v_uid and empresa_id = p_empresa;
end;
$$;
revoke execute on function public.remover_acesso(text, text) from public, anon;
grant execute on function public.remover_acesso(text, text) to authenticated;

-- Prestador com perfil de T.I. ou compras pede compra para outras pessoas; o externo comum, só para si
create or replace function public.externo_pede_para_si()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu text := public.meu_colaborador_id();
begin
  if auth.uid() is not null and v_eu is not null
     and new.colaborador_destino_id is not null and new.colaborador_destino_id <> v_eu
     and (tg_op = 'INSERT' or new.colaborador_destino_id is distinct from old.colaborador_destino_id)
     and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras')
     and exists (select 1 from public.colaboradores c where c.id = v_eu and c.tipo_vinculo = 'externo') then
    raise exception 'Consultor externo pede compra só para si mesmo ou para o estoque.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.externo_pede_para_si() from public, anon, authenticated;

-- 4) Assentos: externos fora; a mesma pessoa (login) em duas empresas conta uma vez, na primeira ---
create or replace function public.assentos_por_empresa(p_conta text)
returns table (empresa_id text, empresa_nome text, assentos bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with pessoas as (
    select e.id as empresa_id, c.id, public.login_da_pessoa(c.id) as uid
      from public.empresas e
      join public.colaboradores c on c.empresa_id = e.id
     where e.conta_id = p_conta and e.situacao = 'ativa'
       and c.status <> 'desligado'
       and coalesce(c.tipo_vinculo, 'colaborador') <> 'externo'
       and coalesce(c.matricula, '') not like 'EXT-%'
  ), unicas as (
    select p.empresa_id from pessoas p where p.uid is null
    union all
    select min(p.empresa_id) from pessoas p where p.uid is not null group by p.uid
  )
  select e.id, e.nome, (select count(*) from unicas u where u.empresa_id = e.id)
    from public.empresas e
   where e.conta_id = p_conta and e.situacao = 'ativa'
   order by e.nome
$$;
revoke execute on function public.assentos_por_empresa(text) from public, anon, authenticated;
grant execute on function public.assentos_por_empresa(text) to service_role;

-- 5) Usuários da empresa atual: marcas e o que quem chama pode fazer --------------------------
create or replace function public.usuarios_da_empresa()
returns table (
  colaborador_id text,
  eh_dono boolean,
  origem text,
  empresas integer,
  pode_alterar boolean,
  motivo_senha text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emp   text := public.empresa_atual();
  v_nivel integer := public.meu_nivel();
begin
  if v_nivel < 5 and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. vê os usuários da empresa.' using errcode = '42501';
  end if;
  return query
  with base as (
    select c.id, c.tipo_vinculo, public.login_da_pessoa(c.id) as uid
      from public.colaboradores c
     where c.empresa_id = v_emp
  )
  select b.id,
         public.eh_dono_da_empresa(b.uid, v_emp),
         case when b.tipo_vinculo = 'externo' and b.uid is not null then
           (select e.nome from public.colaboradores o join public.empresas e on e.id = o.empresa_id
             where o.auth_user_id = b.uid and o.empresa_id <> v_emp and coalesce(o.tipo_vinculo, 'colaborador') <> 'externo'
             union all
            select e.nome from public.vinculos x
              join public.colaboradores o on o.id = x.colaborador_id
              join public.empresas e on e.id = x.empresa_id
             where x.auth_user_id = b.uid and x.empresa_id <> v_emp and coalesce(o.tipo_vinculo, 'colaborador') <> 'externo'
             limit 1)
         end,
         (select count(*)::integer from public.vinculos x where x.auth_user_id = b.uid),
         public.nivel_do_cadastro(b.id) < v_nivel,
         case when b.uid is null then null else public.motivo_sem_senha(b.id, 'redefinir') end
    from base b;
end;
$$;
revoke execute on function public.usuarios_da_empresa() from public, anon;
grant execute on function public.usuarios_da_empresa() to authenticated;
