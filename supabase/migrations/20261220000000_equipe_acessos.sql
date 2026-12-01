-- =============================================================================
-- Fase 13.3 — Equipe e acessos (Administração › Empresas, só o administrador da conta)
-- -----------------------------------------------------------------------------
-- 1. equipe_da_conta(): de uma vez, as empresas da conta a que cada pessoa da empresa
--    atual tem acesso, com o papel em cada uma e se ela administra a conta.
-- 2. definir_admin_conta(): inclui ou tira um administrador da conta (conta_admins).
--    Só quem é administrador de T.I. na empresa atual pode virar administrador da conta;
--    ninguém tira a si mesmo (a conta nunca fica sem administrador).
-- Reexecutável; sem DROP de tabela ou coluna; não mexe em RLS.
-- =============================================================================

create or replace function public.equipe_da_conta()
returns table (colaborador_id text, empresa_id text, empresa_nome text, papel text, propria boolean, admin_conta boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conta   text;
  v_empresa text := public.empresa_atual();
begin
  select e.conta_id into v_conta from public.empresas e where e.id = v_empresa;
  if not public.sou_admin_conta(v_conta) then
    raise exception 'Só o administrador da conta vê a equipe e os acessos.' using errcode = '42501';
  end if;
  return query
  select c.id, e.id, e.nome,
         case when x.colaborador_id is null then x.papel else p.role end,
         p.auth_user_id is not null,
         exists (select 1 from public.conta_admins a where a.conta_id = v_conta and a.auth_user_id = l.uid)
    from public.colaboradores c
    cross join lateral (select public.login_da_pessoa(c.id) as uid) l
    join public.vinculos x on x.auth_user_id = l.uid
    join public.empresas e on e.id = x.empresa_id and e.conta_id = v_conta
    left join public.colaboradores p on p.id = x.colaborador_id
   where c.empresa_id = v_empresa
     and c.status <> 'desligado'
     and l.uid is not null
   order by c.nome, p.auth_user_id is null, e.nome;
end;
$$;
revoke execute on function public.equipe_da_conta() from public, anon;
grant execute on function public.equipe_da_conta() to authenticated;

create or replace function public.definir_admin_conta(p_colaborador text, p_admin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta   text;
  v_empresa text := public.empresa_atual();
  v_uid     uuid;
  v_papel   text;
begin
  select e.conta_id into v_conta from public.empresas e where e.id = v_empresa;
  if not public.sou_admin_conta(v_conta) then
    raise exception 'Só o administrador da conta muda quem administra a conta.' using errcode = '42501';
  end if;
  select c.role into v_papel from public.colaboradores c
   where c.id = p_colaborador and c.empresa_id = v_empresa and c.status <> 'desligado';
  if not found then
    raise exception 'Pessoa não encontrada.' using errcode = '22023';
  end if;
  v_uid := public.login_da_pessoa(p_colaborador);
  if v_uid is null then
    raise exception 'Esta pessoa ainda não tem login. Crie o acesso dela primeiro.' using errcode = '22023';
  end if;
  if p_admin then
    if v_papel is distinct from 'ti_admin' then
      raise exception 'Só um administrador de T.I. pode administrar a conta.' using errcode = '22023';
    end if;
    insert into public.conta_admins (conta_id, auth_user_id) values (v_conta, v_uid) on conflict do nothing;
  else
    if v_uid = auth.uid() then
      raise exception 'Você não pode tirar a si mesmo. Peça a outro administrador da conta.' using errcode = '22023';
    end if;
    delete from public.conta_admins where conta_id = v_conta and auth_user_id = v_uid;
  end if;
end;
$$;
revoke execute on function public.definir_admin_conta(text, boolean) from public, anon;
grant execute on function public.definir_admin_conta(text, boolean) to authenticated;
