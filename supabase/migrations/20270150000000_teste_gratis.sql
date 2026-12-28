-- Teste grátis (A5-05 e A5-07). Sem DROP de dados, reexecutável.
-- A função cadastrar-conta depende deste SQL e do segredo CADASTRO_SAL.

-- 1) Falha no cadastro pelo site devolve o e-mail (A5-05) --------------------------------------
--    A conta continua registrada como cancelada; só o e-mail da ficha sai de cena, para a pessoa
--    poder tentar de novo. Havendo login ligado à conta, ou p_liberar = false (o login convidado
--    não pôde ser apagado), a ficha não muda.
drop function if exists public.cancelar_cadastro_site(text, text);
create or replace function public.cancelar_cadastro_site(p_conta text, p_motivo text, p_liberar boolean default true)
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
  if coalesce(p_liberar, false)
     and not exists (select 1 from public.conta_admins a where a.conta_id = p_conta)
     and not exists (select 1 from public.empresas e join public.vinculos v on v.empresa_id = e.id where e.conta_id = p_conta)
     and not exists (select 1 from public.empresas e join public.colaboradores c on c.empresa_id = e.id
                      where e.conta_id = p_conta and c.auth_user_id is not null) then
    for v_emp in select e.id from public.empresas e where e.conta_id = p_conta loop
      v_modo := public.modo_sistema_entrar(v_emp);
      update public.colaboradores
         set email = 'cadastro-desfeito+' || gen_random_uuid() || '@nexus.invalid', auth_user_id = null
       where empresa_id = v_emp and email not like '%@nexus.invalid';
      perform public.modo_sistema_sair(v_modo);
    end loop;
  end if;
  update public.contas
     set situacao = 'cancelada', motivo = left(coalesce(p_motivo, 'Falha ao criar o login'), 300), situacao_em = now()
   where id = p_conta;
end;
$$;
revoke execute on function public.cancelar_cadastro_site(text, text, boolean) from public, anon, authenticated;
grant execute on function public.cancelar_cadastro_site(text, text, boolean) to service_role;

-- E-mails que já ficaram presos por convite não enviado. Se ainda existe login com o e-mail
-- (contas "Login não ligado"), nada muda aqui: o e-mail segue ocupado no Auth e quem resolve é o
-- caminho seguro de criar o acesso (ligar_login_colaborador).
do $$
declare
  r record;
begin
  for r in select c.id, c.motivo from public.contas c
            where c.origem = 'site' and c.situacao = 'cancelada'
              and (c.motivo like 'Convite não enviado%' or c.motivo like 'Login não ligado%')
              and exists (select 1 from public.empresas e join public.colaboradores p on p.empresa_id = e.id
                           where e.conta_id = c.id and p.email not like '%@nexus.invalid'
                             and not exists (select 1 from auth.users u where lower(u.email) = lower(p.email)))
  loop
    perform public.cancelar_cadastro_site(r.id, r.motivo);
  end loop;
end $$;

-- 2) Um cadastro por e-mail de cada vez (a partir da definição de 20261228000000) ---------------
create or replace function public.cadastrar_conta_site(
  p_nome text, p_email text, p_empresa text, p_cnpj text, p_telefone text, p_ip_hash text,
  p_plano text default 'profissional', p_dias integer default 14, p_termos text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_emp   text;
  v_admin text;
begin
  -- o mesmo e-mail em duas chamadas simultâneas: uma espera a outra e encontra o cadastro feito
  perform pg_advisory_xact_lock(hashtext(lower(btrim(coalesce(p_email, '')))));
  if nullif(btrim(p_ip_hash), '') is null then
    raise exception 'Endereço de origem ausente.' using errcode = '22023';
  end if;
  if nullif(btrim(p_termos), '') is null then
    raise exception 'Aceite os Termos de uso e a Política de privacidade para continuar.' using errcode = '22023';
  end if;
  if nullif(btrim(p_nome), '') is null or char_length(btrim(p_nome)) < 2 then
    raise exception 'Informe seu nome.' using errcode = '22023';
  end if;
  if nullif(btrim(p_empresa), '') is null then
    raise exception 'Informe o nome da empresa.' using errcode = '22023';
  end if;
  if (select count(*) from public.cadastros_site s
       where s.ip_hash = p_ip_hash and s.criado_em > now() - interval '24 hours') >= 3 then
    raise exception 'Muitos cadastros a partir deste endereço. Tente de novo amanhã ou fale conosco pelo formulário.' using errcode = '54000';
  end if;
  insert into public.cadastros_site (ip_hash, email) values (p_ip_hash, lower(btrim(coalesce(p_email, ''))));
  perform public.exigir_email_livre(p_email);
  v_conta := public.nova_conta(p_empresa, p_plano, true, p_dias, 'site', p_nome, p_email, p_telefone, p_cnpj);
  update public.contas set origem_comercial = 'site' where id = v_conta;
  perform public.registrar_aceite(v_conta, 'cadastro_site', p_termos, p_email);
  v_emp := public.criar_empresa_inicial(v_conta, p_empresa, p_cnpj);
  perform public.sugerir_dominio_empresa(v_emp, p_email);
  v_admin := public.preparar_admin_empresa(v_emp, p_nome, p_email);
  update public.cadastros_site set conta_id = v_conta
   where id = (select max(id) from public.cadastros_site where ip_hash = p_ip_hash);
  return jsonb_build_object('conta_id', v_conta, 'empresa_id', v_emp, 'colaborador_id', v_admin);
end;
$$;
revoke execute on function public.cadastrar_conta_site(text, text, text, text, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.cadastrar_conta_site(text, text, text, text, text, text, text, integer, text) to service_role;

-- 3) Toda tentativa conta, inclusive a que falha (A5-07) ----------------------------------------
--    Chamada à parte, antes do cadastro: o erro do cadastro não desfaz o registro. Só resumos
--    (com o sal CADASTRO_SAL), guardados por 2 dias.
create table if not exists public.tentativas_cadastro (
  id         bigserial primary key,
  ip_hash    text not null,
  email_hash text not null,
  criado_em  timestamptz not null default now()
);
create index if not exists idx_tentativas_cadastro_ip on public.tentativas_cadastro (ip_hash, criado_em desc);
create index if not exists idx_tentativas_cadastro_data on public.tentativas_cadastro (criado_em);
alter table public.tentativas_cadastro enable row level security;
revoke all on public.tentativas_cadastro from anon, authenticated;
revoke all on sequence public.tentativas_cadastro_id_seq from anon, authenticated;

-- Limites em 24 h: 5 tentativas por endereço e 3 pelo par e-mail + endereço (assim ninguém
-- bloqueia o e-mail de outra pessoa). Teto geral: 100 cadastros CRIADOS por hora; ao bater,
-- devolve 'teto' (sem erro, para o aviso à Plataforma ficar gravado). O limite de 3 contas
-- criadas por endereço em 24 h continua em cadastrar_conta_site.
create or replace function public.registrar_tentativa_cadastro(p_ip_hash text, p_email_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(p_ip_hash), '') is null or nullif(btrim(p_email_hash), '') is null then
    raise exception 'Endereço de origem ausente.' using errcode = '22023';
  end if;
  -- uma de cada vez: chamadas simultâneas não passam juntas pela contagem
  perform pg_advisory_xact_lock(hashtext('nexus_tentativa_cadastro'));
  delete from public.tentativas_cadastro t where t.criado_em < now() - interval '2 days';
  if (select count(*) from public.tentativas_cadastro t
       where t.ip_hash = p_ip_hash and t.criado_em > now() - interval '24 hours') >= 5
     or (select count(*) from public.tentativas_cadastro t
          where t.ip_hash = p_ip_hash and t.email_hash = p_email_hash and t.criado_em > now() - interval '24 hours') >= 3 then
    raise exception 'Muitas tentativas de cadastro. Tente de novo amanhã ou fale conosco pelo formulário.' using errcode = '54000';
  end if;
  if (select count(*) from public.cadastros_site s
       where s.conta_id is not null and s.criado_em > now() - interval '1 hour') >= 100 then
    if not exists (select 1 from public.plataforma_eventos ev
                    where ev.acao = 'teto_cadastro' and ev.criado_em > now() - interval '1 hour') then
      perform public.registrar_evento_plataforma(null, 'teto_cadastro', '{"limite_por_hora": 100}'::jsonb);
    end if;
    return 'teto';
  end if;
  insert into public.tentativas_cadastro (ip_hash, email_hash) values (p_ip_hash, p_email_hash);
  return 'ok';
end;
$$;
revoke execute on function public.registrar_tentativa_cadastro(text, text) from public, anon, authenticated;
grant execute on function public.registrar_tentativa_cadastro(text, text) to service_role;

-- Aviso no painel da plataforma
create or replace function public.plataforma_alerta_cadastro()
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return (select max(ev.criado_em) from public.plataforma_eventos ev
           where ev.acao = 'teto_cadastro' and ev.criado_em > now() - interval '24 hours');
end;
$$;
revoke execute on function public.plataforma_alerta_cadastro() from public, anon;
grant execute on function public.plataforma_alerta_cadastro() to authenticated;

-- Tabela nova: regra senha_em_dia (20270143000000)
select public.aplicar_senha_em_dia();
