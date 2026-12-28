-- Teste grátis (A5-05 e A5-07). Sem DROP de dados, reexecutável.
-- Rode ANTES de publicar a função cadastrar-conta (ela chama registrar_tentativa_cadastro).

-- 1) Falha no cadastro pelo site devolve o e-mail (A5-05) --------------------------------------
--    A conta continua registrada como cancelada; só o e-mail da ficha sai de cena, para a pessoa
--    poder tentar de novo. Havendo qualquer login ligado à conta, nada muda na ficha.
create or replace function public.cancelar_cadastro_site(p_conta text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp  text;
  v_modo jsonb;
begin
  if not exists (select 1 from public.contas c where c.id = p_conta and c.origem = 'site') then
    return;
  end if;
  if not exists (select 1 from public.conta_admins a where a.conta_id = p_conta)
     and not exists (select 1 from public.empresas e join public.vinculos v on v.empresa_id = e.id where e.conta_id = p_conta)
     and not exists (select 1 from public.empresas e join public.colaboradores c on c.empresa_id = e.id
                      where e.conta_id = p_conta and c.auth_user_id is not null) then
    for v_emp in select e.id from public.empresas e where e.conta_id = p_conta loop
      v_modo := public.modo_sistema_entrar(v_emp);
      update public.colaboradores set email = 'cadastro-desfeito+' || id || '@nexus.invalid'
       where empresa_id = v_emp and email not like '%@nexus.invalid';
      perform public.modo_sistema_sair(v_modo);
    end loop;
  end if;
  update public.contas
     set situacao = 'cancelada', motivo = left(coalesce(p_motivo, 'Falha ao criar o login'), 300), situacao_em = now()
   where id = p_conta;
end;
$$;
revoke execute on function public.cancelar_cadastro_site(text, text) from public, anon, authenticated;
grant execute on function public.cancelar_cadastro_site(text, text) to service_role;

-- E-mails que já ficaram presos por convite não enviado
do $$
declare
  r record;
begin
  for r in select c.id, c.motivo from public.contas c
            where c.origem = 'site' and c.situacao = 'cancelada'
              and (c.motivo like 'Convite não enviado%' or c.motivo like 'Login não ligado%')
              and exists (select 1 from public.empresas e join public.colaboradores p on p.empresa_id = e.id
                           where e.conta_id = c.id and p.email not like '%@nexus.invalid')
  loop
    perform public.cancelar_cadastro_site(r.id, r.motivo);
  end loop;
end $$;

-- 2) Toda tentativa conta, inclusive a que falha (A5-07) ----------------------------------------
--    Chamada à parte, antes do cadastro: o erro do cadastro não desfaz o registro.
create table if not exists public.tentativas_cadastro (
  id        bigserial primary key,
  ip_hash   text not null,
  email     text not null,
  criado_em timestamptz not null default now()
);
create index if not exists idx_tentativas_cadastro_ip on public.tentativas_cadastro (ip_hash, criado_em desc);
create index if not exists idx_tentativas_cadastro_email on public.tentativas_cadastro (email, criado_em desc);
create index if not exists idx_tentativas_cadastro_data on public.tentativas_cadastro (criado_em);
alter table public.tentativas_cadastro enable row level security;
revoke all on public.tentativas_cadastro from anon, authenticated;
revoke all on sequence public.tentativas_cadastro_id_seq from anon, authenticated;

-- Limites: 5 por endereço e 3 por e-mail em 24 h; 30 no total por hora. O limite de 3 contas
-- criadas por endereço em 24 h continua em cadastrar_conta_site.
create or replace function public.registrar_tentativa_cadastro(p_ip_hash text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if nullif(btrim(p_ip_hash), '') is null or v_email = '' then
    raise exception 'Endereço de origem ausente.' using errcode = '22023';
  end if;
  -- uma de cada vez: chamadas simultâneas não passam juntas pela contagem
  perform pg_advisory_xact_lock(hashtext('nexus_tentativa_cadastro'));
  delete from public.tentativas_cadastro t where t.criado_em < now() - interval '30 days';
  if (select count(*) from public.tentativas_cadastro t
       where t.ip_hash = p_ip_hash and t.criado_em > now() - interval '24 hours') >= 5
     or (select count(*) from public.tentativas_cadastro t
          where t.email = v_email and t.criado_em > now() - interval '24 hours') >= 3 then
    raise exception 'Muitas tentativas de cadastro. Tente de novo amanhã ou fale conosco pelo formulário.' using errcode = '54000';
  end if;
  if (select count(*) from public.tentativas_cadastro t where t.criado_em > now() - interval '1 hour') >= 30 then
    raise exception 'Muitos cadastros neste momento. Tente de novo mais tarde ou fale conosco pelo formulário.' using errcode = '54000';
  end if;
  insert into public.tentativas_cadastro (ip_hash, email) values (p_ip_hash, v_email);
end;
$$;
revoke execute on function public.registrar_tentativa_cadastro(text, text) from public, anon, authenticated;
grant execute on function public.registrar_tentativa_cadastro(text, text) to service_role;
