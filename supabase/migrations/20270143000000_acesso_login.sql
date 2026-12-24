-- Acesso ao Nexus: o vínculo login x cadastro só nasce por ação autorizada (A5-03 e A5-04).
-- Sem DROP de dados, reexecutável.
--
-- Antes, qualquer login criado (ou com o e-mail trocado) no Auth era ligado pelo e-mail a
-- todo cadastro sem login, de qualquer conta. Agora quem liga é só a função de servidor
-- (criar-acesso-nexus e cadastrar-conta, com a chave de serviço), e apenas na ficha pedida.
-- Junto com este SQL, publique as funções criar-acesso-nexus e cadastrar-conta.

-- 1) O Auth deixa de ligar cadastros ----------------------------------------------------------
drop trigger if exists trg_vincular_auth_colaborador on auth.users;
drop function if exists public.vincular_auth_colaborador();

-- 2) O cadastro também não busca login pelo e-mail. Trocar o e-mail da ficha continua soltando
--    o login que ficou com o e-mail antigo (como antes), mas nunca pega o login de outra pessoa.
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
     or exists (select 1 from public.colaboradores o where o.auth_user_id = p_uid)
     or exists (select 1 from public.vinculos v where v.auth_user_id = p_uid and v.colaborador_id is distinct from v_c.id) then
    raise exception 'Este e-mail já é o login de outra pessoa no Nexus.' using errcode = '22023';
  end if;

  -- Sobra de um login anterior desta ficha (e-mail trocado): sai. Quem entra em outra empresa fica.
  delete from public.vinculos v
   where v.colaborador_id = v_c.id and v.empresa_id = v_c.empresa_id and v.auth_user_id <> p_uid
     and not exists (select 1 from public.vinculos o where o.auth_user_id = v.auth_user_id and o.empresa_id <> v.empresa_id);

  update public.colaboradores set auth_user_id = p_uid where id = v_c.id;
end;
$$;
revoke all on function public.ligar_login_colaborador(text, uuid) from public, anon, authenticated;
grant execute on function public.ligar_login_colaborador(text, uuid) to service_role;
