-- Só para os testes: os cenários antigos criam o login direto em auth.users e contam com ele
-- ligado à ficha. Em produção quem liga é a função de servidor (ligar_login_colaborador); o banco
-- não liga mais pelo e-mail. Estes gatilhos fazem o papel da função nos cenários antigos e são
-- REMOVIDOS no começo de casos/zzz...z_acesso_login.sql, que testa o banco como ele é.
--
-- Ordem: os casos rodam em ordem alfabética do nome. Todo caso que conta com a ligação automática
-- precisa ordenar ANTES do acesso_login; o que ordenar depois liga o login com
-- ligar_login_colaborador, como em produção.
create or replace function harness.ligar_login_novo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $f$
begin
  if not exists (select 1 from public.plataforma_admins p where p.auth_user_id = new.id) then
    update public.colaboradores c set auth_user_id = new.id
     where c.auth_user_id is null and lower(c.email) = lower(new.email);
  end if;
  return new;
end;
$f$;

create or replace function harness.ligar_ficha_nova()
returns trigger
language plpgsql
security definer
set search_path = ''
as $f$
begin
  select u.id into new.auth_user_id
    from auth.users u
   where lower(u.email) = lower(new.email)
     and not exists (select 1 from public.colaboradores c where c.auth_user_id = u.id and c.id <> new.id)
     and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = u.id)
   limit 1;
  return new;
end;
$f$;

create trigger trg_harness_ligar_login after insert on auth.users
  for each row execute function harness.ligar_login_novo();
-- "trg_w": depois da guarda (trg_g), como o gatilho de vínculo
create trigger trg_w_harness_ligar before insert on public.colaboradores
  for each row execute function harness.ligar_ficha_nova();
