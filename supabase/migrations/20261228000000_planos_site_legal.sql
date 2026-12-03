-- =============================================================================
-- Seção 47 — Planos na landing, preço travado na assinatura, limite de empresas por plano,
-- aceite dos Termos de uso e dados do fornecedor para as páginas legais
-- -----------------------------------------------------------------------------
-- 1. planos: descrição, lista "o que inclui", destaque ("Mais escolhido") e "no site".
--    planos_site() (anon) devolve só os campos públicos dos planos à venda e no site.
--    Preço 0 = sem preço definido (a landing mostra "Sob consulta").
-- 2. Preço travado: a conta guarda preço por assento e mínimo do momento em que vira ativa
--    (primeiro pagamento). Reajuste do plano vale só para novas assinaturas; o dono reajusta
--    uma conta à mão (plataforma_definir_preco_conta). Mudar de plano trava no preço do novo.
-- 3. Limite de empresas: planos.limite_empresas volta a valer (Essencial = 1, Profissional sem
--    limite). O mínimo de pessoas continua no cálculo da cobrança (valor_da_conta).
-- 4. Aceite: cadastro do teste grátis e "Quero assinar" exigem a versão dos termos aceita;
--    a trilha fica em aceites_termos e a última versão na conta.
-- 5. plataforma_config: razão social, CNPJ, endereço, encarregado e suporte do Nexus, lidos
--    pelas páginas legais (fornecedor_publico, anon) e editados no painel.
-- 6. Travas da revisão de usabilidade: RH vê só os próprios pedidos de compra; consultor externo
--    pede só para si ou para o estoque; conta interna fora dos totais do painel da plataforma.
-- Reexecutável; sem DROP de tabela ou coluna (só de funções que mudaram de assinatura).
-- Junto com este SQL, publique de novo a função de servidor cadastrar-conta.
-- =============================================================================

-- 1) Planos no site ---------------------------------------------------------------------------
alter table public.planos add column if not exists descricao text;
alter table public.planos add column if not exists inclui    text[] not null default '{}';
alter table public.planos add column if not exists destaque  boolean not null default false;
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'planos' and column_name = 'visivel_site') then
    alter table public.planos add column visivel_site boolean not null default false;
    -- Primeira vez: o modelo B aprovado (o dono muda depois em Plataforma › Planos)
    update public.planos
       set visivel_site = true, limite_empresas = 1, destaque = false,
           descricao = 'Para a empresa que cuida da própria T.I.',
           inclui = array['1 empresa', 'Todo o sistema: inventário, licenças, contratos, chamados, admissão e desligamento',
                          'Custos da T.I. e relatórios', 'Suporte por e-mail']
     where id = 'essencial';
    update public.planos
       set visivel_site = true, limite_empresas = null, destaque = true,
           descricao = 'Para grupos e para quem cuida da T.I. de várias empresas.',
           inclui = array['Tudo do Essencial', 'Várias empresas na mesma conta', 'Implantação assistida', 'Suporte prioritário']
     where id = 'profissional';
  end if;
end $$;

drop function if exists public.planos_site();
create or replace function public.planos_site()
returns table (id text, nome text, descricao text, preco_assento numeric, minimo_assentos integer,
               limite_empresas integer, inclui text[], destaque boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nome, p.descricao, nullif(p.preco_assento, 0), p.minimo_assentos, p.limite_empresas, p.inclui, p.destaque
    from public.planos p
   where p.ativo and p.visivel_site and p.id <> 'interno'
   order by p.ordem, p.nome
$$;
revoke execute on function public.planos_site() from public;
grant execute on function public.planos_site() to anon, authenticated, service_role;

create or replace function public.plataforma_salvar_plano_site(
  p_id text, p_descricao text, p_inclui text[], p_visivel boolean, p_destaque boolean, p_limite_empresas integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  if p_id = 'interno' then
    raise exception 'O plano Interno é da conta da plataforma e não muda.' using errcode = '22023';
  end if;
  if p_limite_empresas is not null and p_limite_empresas < 1 then
    raise exception 'O limite de empresas é pelo menos 1 (vazio = sem limite).' using errcode = '22023';
  end if;
  update public.planos
     set descricao = nullif(left(btrim(coalesce(p_descricao, '')), 200), ''),
         inclui = coalesce((select array_agg(left(btrim(x), 120)) from unnest(p_inclui) x where nullif(btrim(x), '') is not null), '{}'),
         visivel_site = coalesce(p_visivel, false),
         destaque = coalesce(p_destaque, false),
         limite_empresas = p_limite_empresas,
         atualizado_em = now()
   where id = p_id;
  if not found then
    raise exception 'Plano não encontrado.' using errcode = '22023';
  end if;
  -- Um só destaque no site
  if coalesce(p_destaque, false) then
    update public.planos set destaque = false where id <> p_id and destaque;
  end if;
end;
$$;
revoke execute on function public.plataforma_salvar_plano_site(text, text, text[], boolean, boolean, integer) from public, anon;
grant execute on function public.plataforma_salvar_plano_site(text, text, text[], boolean, boolean, integer) to authenticated;

-- 2) Preço travado na conta ---------------------------------------------------------------------
alter table public.contas add column if not exists preco_contratado  numeric(12, 2);
alter table public.contas add column if not exists minimo_contratado integer;
alter table public.contas add column if not exists contratado_em     timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contas_contratado_check') then
    alter table public.contas add constraint contas_contratado_check check (
      (preco_contratado is null or preco_contratado >= 0) and (minimo_contratado is null or minimo_contratado >= 1));
  end if;
end $$;

-- Ao virar ativa (pagamento registrado ou conta criada já ativa), guarda o preço do plano.
-- Plano sem preço (0) não trava: a conta segue o plano até o preço ser definido.
create or replace function public.travar_preco_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.planos%rowtype;
begin
  if new.situacao = 'ativa' and new.origem <> 'interno' and new.preco_contratado is null
     and (tg_op = 'INSERT' or old.situacao is distinct from 'ativa' or old.pago_ate is distinct from new.pago_ate) then
    select * into v_p from public.planos p where p.id = new.plano;
    if found and v_p.preco_assento > 0 then
      new.preco_contratado := v_p.preco_assento;
      new.minimo_contratado := v_p.minimo_assentos;
      new.contratado_em := now();
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.travar_preco_conta() from public, anon, authenticated;
drop trigger if exists ab_travar_preco_conta on public.contas;
create trigger ab_travar_preco_conta before insert or update of situacao, pago_ate on public.contas
  for each row execute function public.travar_preco_conta();

-- Contas que já assinaram: travam no preço de hoje (se o plano já tem preço)
update public.contas c
   set preco_contratado = p.preco_assento, minimo_contratado = p.minimo_assentos, contratado_em = now()
  from public.planos p
 where p.id = c.plano and c.situacao = 'ativa' and c.origem <> 'interno'
   and c.preco_contratado is null and p.preco_assento > 0;

-- valor = máximo(assentos, mínimo) × preço da faixa − desconto da conta; preço e mínimo da conta
-- (travados na assinatura) valem sobre os do plano
create or replace function public.valor_da_conta(p_conta text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c        public.contas%rowtype;
  v_p        public.planos%rowtype;
  v_assentos bigint;
  v_cobrados bigint;
  v_minimo   integer;
  v_preco    numeric;
  v_vol      numeric := 0;
  v_faixa    numeric;
  v_valor    numeric;
begin
  select * into v_c from public.contas c where c.id = p_conta;
  if not found then
    return null;
  end if;
  select * into v_p from public.planos p where p.id = v_c.plano;
  v_minimo := coalesce(v_c.minimo_contratado, v_p.minimo_assentos, 1);
  v_preco := coalesce(v_c.preco_contratado, v_p.preco_assento, 0);
  v_assentos := public.assentos_da_conta(p_conta);
  v_cobrados := greatest(v_assentos, v_minimo);
  if v_p.volume_a_partir is not null and v_cobrados >= v_p.volume_a_partir then
    v_vol := v_p.volume_desconto;
  end if;
  v_faixa := round(v_preco * (1 - v_vol / 100), 2);
  v_valor := case when v_c.origem = 'interno' then 0
                  else round(v_cobrados * v_faixa * (1 - coalesce(v_c.desconto_pct, 0) / 100), 2) end;
  return jsonb_build_object(
    'assentos', v_assentos, 'minimo', v_minimo, 'cobrados', v_cobrados,
    'preco_assento', v_preco, 'desconto_volume', v_vol, 'preco_faixa', v_faixa,
    'desconto_conta', coalesce(v_c.desconto_pct, 0), 'valor', v_valor,
    'preco_travado', v_c.preco_contratado is not null, 'contratado_em', v_c.contratado_em,
    'preco_plano', coalesce(v_p.preco_assento, 0), 'minimo_plano', coalesce(v_p.minimo_assentos, 1));
end;
$$;
revoke execute on function public.valor_da_conta(text) from public, anon, authenticated;
grant execute on function public.valor_da_conta(text) to service_role;

-- Reajuste manual de uma conta (vazio nos dois = volta a seguir o plano)
create or replace function public.plataforma_definir_preco_conta(p_conta text, p_preco numeric, p_minimo integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb;
begin
  perform public.exigir_plataforma();
  if (p_preco is null) <> (p_minimo is null) then
    raise exception 'Informe o preço por assento e o mínimo de pessoas (ou deixe os dois vazios para seguir o plano).' using errcode = '22023';
  end if;
  if p_preco is not null and (p_preco < 0 or p_minimo < 1) then
    raise exception 'Preço não pode ser negativo e o mínimo é pelo menos 1 pessoa.' using errcode = '22023';
  end if;
  select jsonb_build_object('preco', c.preco_contratado, 'minimo', c.minimo_contratado) into v_antes
    from public.contas c where c.id = p_conta;
  if v_antes is null then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  update public.contas
     set preco_contratado = round(p_preco, 2), minimo_contratado = p_minimo,
         contratado_em = case when p_preco is null then null else now() end
   where id = p_conta;
  perform public.registrar_evento_plataforma(p_conta, 'preco_conta_mudou',
    jsonb_build_object('de', v_antes, 'para', jsonb_build_object('preco', round(p_preco, 2), 'minimo', p_minimo)));
end;
$$;
revoke execute on function public.plataforma_definir_preco_conta(text, numeric, integer) from public, anon;
grant execute on function public.plataforma_definir_preco_conta(text, numeric, integer) to authenticated;

-- 3) Limite de empresas por plano ------------------------------------------------------------------
create or replace function public.limite_empresas_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lim   integer;
  v_nome  text;
begin
  if new.situacao = 'ativa' and (tg_op = 'INSERT' or old.situacao is distinct from 'ativa') then
    if auth.uid() is not null and not public.sou_plataforma()
       and exists (select 1 from public.contas c where c.id = new.conta_id
                    and public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) not in ('ativa', 'teste', 'em_atraso')) then
      raise exception '%', public.mensagem_so_leitura();
    end if;
    select p.limite_empresas, p.nome into v_lim, v_nome
      from public.contas c join public.planos p on p.id = c.plano where c.id = new.conta_id;
    if v_lim is not null and (select count(*) from public.empresas e
                                where e.conta_id = new.conta_id and e.situacao = 'ativa'
                                  and e.id is distinct from new.id) >= v_lim then
      raise exception 'O plano % permite % %. Para mais empresas na mesma conta, mude para o plano Profissional.',
        v_nome, v_lim, case when v_lim = 1 then 'empresa' else 'empresas' end using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.limite_empresas_conta() from public, anon, authenticated;

create or replace function public.plataforma_mudar_plano(p_conta text, p_plano text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.planos%rowtype;
  v_n bigint;
begin
  perform public.exigir_plataforma();
  select * into v_p from public.planos p where p.id = p_plano;
  if not found or (not v_p.ativo and p_plano <> 'interno') then
    raise exception 'Escolha um plano à venda.' using errcode = '22023';
  end if;
  select count(*) into v_n from public.empresas e where e.conta_id = p_conta and e.situacao = 'ativa';
  if v_p.limite_empresas is not null and v_n > v_p.limite_empresas then
    raise exception 'A conta tem % empresas ativas; o plano % permite %.', v_n, v_p.nome, v_p.limite_empresas using errcode = '23514';
  end if;
  -- Conta que já assinou passa ao preço de hoje do plano novo
  update public.contas
     set plano = p_plano,
         preco_contratado = case when preco_contratado is not null and v_p.preco_assento > 0 then v_p.preco_assento
                                 when preco_contratado is not null then null end,
         minimo_contratado = case when preco_contratado is not null and v_p.preco_assento > 0 then v_p.minimo_assentos end,
         contratado_em = case when preco_contratado is not null and v_p.preco_assento > 0 then now() end
   where id = p_conta;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.plataforma_mudar_plano(text, text) from public, anon;
grant execute on function public.plataforma_mudar_plano(text, text) to authenticated;

-- 4) Aceite dos termos ------------------------------------------------------------------------------
alter table public.contas add column if not exists termos_versao     text;
alter table public.contas add column if not exists termos_aceitos_em timestamptz;

create table if not exists public.aceites_termos (
  id           bigserial primary key,
  conta_id     text not null references public.contas(id),
  auth_user_id uuid,
  email        text,
  contexto     text not null check (contexto in ('cadastro_site', 'assinar')),
  versao       text not null,
  aceito_em    timestamptz not null default now()
);
create index if not exists idx_aceites_termos_conta on public.aceites_termos (conta_id, aceito_em desc);
alter table public.aceites_termos enable row level security;
revoke all on public.aceites_termos from anon, authenticated;

create or replace function public.registrar_aceite(p_conta text, p_contexto text, p_versao text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(p_versao), '') is null or char_length(btrim(p_versao)) > 20 then
    raise exception 'Aceite os Termos de uso e a Política de privacidade para continuar.' using errcode = '22023';
  end if;
  insert into public.aceites_termos (conta_id, auth_user_id, email, contexto, versao)
  values (p_conta, auth.uid(), nullif(lower(btrim(coalesce(p_email, ''))), ''), p_contexto, btrim(p_versao));
  update public.contas set termos_versao = btrim(p_versao), termos_aceitos_em = now() where id = p_conta;
end;
$$;
revoke execute on function public.registrar_aceite(text, text, text, text) from public, anon, authenticated;

drop function if exists public.cadastrar_conta_site(text, text, text, text, text, text, text, integer);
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

-- "Quero assinar" pede o aceite dos termos (e o plano escolhido, se mudar)
drop function if exists public.pedir_assinatura(text, text);
create or replace function public.pedir_assinatura(p_tipo text, p_observacao text default null, p_termos text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text := public.exigir_responsavel();
  v_id    bigint;
  v_sit   text := public.situacao_da_conta(v_conta);
begin
  if p_tipo not in ('assinar', 'cancelar') then
    raise exception 'Pedido desconhecido.' using errcode = '22023';
  end if;
  if p_tipo = 'cancelar' and char_length(coalesce(btrim(p_observacao), '')) < 3 then
    raise exception 'Conte o motivo do cancelamento.' using errcode = '22023';
  end if;
  if p_tipo = 'assinar' and nullif(btrim(p_termos), '') is null then
    raise exception 'Aceite os Termos de uso e a Política de privacidade para assinar.' using errcode = '22023';
  end if;
  if v_sit = 'cancelada' then
    raise exception 'A conta já está cancelada. Fale com o suporte do Nexus para voltar.' using errcode = '22023';
  end if;
  select pd.id into v_id from public.pedidos_assinatura pd
   where pd.conta_id = v_conta and pd.tipo = p_tipo and pd.atendido_em is null;
  if v_id is not null then
    return v_id;
  end if;
  if p_tipo = 'assinar' then
    perform public.registrar_aceite(v_conta, 'assinar', p_termos,
      (select u.email from auth.users u where u.id = auth.uid()));
  end if;
  insert into public.pedidos_assinatura (conta_id, tipo, observacao, pedido_por)
  values (v_conta, p_tipo, nullif(left(btrim(coalesce(p_observacao, '')), 500), ''), auth.uid())
  returning id into v_id;
  perform public.registrar_evento_plataforma(v_conta, case when p_tipo = 'assinar' then 'pedido_assinar' else 'pedido_cancelar' end,
    jsonb_build_object('pedido', v_id, 'observacao', nullif(btrim(coalesce(p_observacao, '')), ''),
                       'termos', case when p_tipo = 'assinar' then btrim(p_termos) end));
  return v_id;
end;
$$;
revoke execute on function public.pedir_assinatura(text, text, text) from public, anon;
grant execute on function public.pedir_assinatura(text, text, text) to authenticated;

-- Minha assinatura: também os planos do site (para comparar) e o aceite
create or replace function public.minha_assinatura()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conta text := public.exigir_responsavel();
  v       jsonb;
begin
  select jsonb_build_object(
           'conta_id', c.id, 'conta_nome', c.nome, 'plano', c.plano, 'plano_nome', p.nome,
           'situacao', public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate),
           'teste_ate', c.teste_ate,
           'dias_restantes', case when c.situacao = 'teste' and c.teste_ate is not null then c.teste_ate - current_date end,
           'pago_ate', c.pago_ate,
           'dias_atraso', case when c.situacao = 'ativa' and c.pago_ate < current_date then current_date - c.pago_ate end,
           'motivo', case when c.situacao in ('suspensa', 'cancelada') then c.motivo end,
           'exclusao_prevista', case when c.situacao = 'cancelada' then (c.situacao_em + interval '90 days')::date end,
           'termos_versao', c.termos_versao, 'termos_aceitos_em', c.termos_aceitos_em)
    into v
    from public.contas c left join public.planos p on p.id = c.plano
   where c.id = v_conta;
  return v || jsonb_build_object(
    'valor', public.valor_da_conta(v_conta),
    'planos', coalesce((select jsonb_agg(to_jsonb(ps)) from public.planos_site() ps), '[]'::jsonb),
    'empresas', coalesce((select jsonb_agg(jsonb_build_object('id', a.empresa_id, 'nome', a.empresa_nome, 'assentos', a.assentos))
                            from public.assentos_por_empresa(v_conta) a), '[]'::jsonb),
    'pagamentos', coalesce((select jsonb_agg(to_jsonb(x) order by x.periodo_ate desc) from (
        select pg.id, pg.valor, pg.forma, pg.periodo_de, pg.periodo_ate, pg.criado_em
          from public.pagamentos_conta pg where pg.conta_id = v_conta) x), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(to_jsonb(x) order by x.criado_em desc) from (
        select pd.id, pd.tipo, pd.observacao, pd.criado_em, pd.atendido_em
          from public.pedidos_assinatura pd where pd.conta_id = v_conta
         order by pd.criado_em desc limit 10) x), '[]'::jsonb));
end;
$$;
revoke execute on function public.minha_assinatura() from public, anon;
grant execute on function public.minha_assinatura() to authenticated;

-- 5) Dados do fornecedor (páginas legais) --------------------------------------------------------------
create table if not exists public.plataforma_config (
  id                 boolean primary key default true check (id),
  razao_social       text,
  nome_fantasia      text,
  cnpj               text,
  endereco           text,
  foro               text,
  encarregado_nome   text,
  encarregado_email  text,
  suporte_email      text,
  atualizado_em      timestamptz not null default now()
);
insert into public.plataforma_config (id) values (true) on conflict (id) do nothing;
alter table public.plataforma_config enable row level security;
revoke all on public.plataforma_config from anon, authenticated;

create or replace function public.fornecedor_publico()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('razao_social', c.razao_social, 'nome_fantasia', c.nome_fantasia, 'cnpj', c.cnpj,
                            'endereco', c.endereco, 'foro', c.foro, 'encarregado_nome', c.encarregado_nome,
                            'encarregado_email', c.encarregado_email, 'suporte_email', c.suporte_email)
    from public.plataforma_config c where c.id
$$;
revoke execute on function public.fornecedor_publico() from public;
grant execute on function public.fornecedor_publico() to anon, authenticated, service_role;

create or replace function public.plataforma_salvar_fornecedor(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t text := '';
begin
  perform public.exigir_plataforma();
  insert into public.plataforma_config (id) values (true) on conflict (id) do nothing;
  update public.plataforma_config
     set razao_social      = nullif(left(btrim(coalesce(p ->> 'razao_social', t)), 200), ''),
         nome_fantasia     = nullif(left(btrim(coalesce(p ->> 'nome_fantasia', t)), 120), ''),
         cnpj              = nullif(left(btrim(coalesce(p ->> 'cnpj', t)), 20), ''),
         endereco          = nullif(left(btrim(coalesce(p ->> 'endereco', t)), 300), ''),
         foro              = nullif(left(btrim(coalesce(p ->> 'foro', t)), 120), ''),
         encarregado_nome  = nullif(left(btrim(coalesce(p ->> 'encarregado_nome', t)), 120), ''),
         encarregado_email = nullif(lower(left(btrim(coalesce(p ->> 'encarregado_email', t)), 200)), ''),
         suporte_email     = nullif(lower(left(btrim(coalesce(p ->> 'suporte_email', t)), 200)), ''),
         atualizado_em     = now()
   where id;
  perform public.registrar_evento_plataforma(null, 'fornecedor_mudou', '{}'::jsonb);
end;
$$;
revoke execute on function public.plataforma_salvar_fornecedor(jsonb) from public, anon;
grant execute on function public.plataforma_salvar_fornecedor(jsonb) to authenticated;

-- 6) Travas no banco da revisão de usabilidade (antes só na tela) ------------------------------------
-- 6a. RH vê só os pedidos de compra que ele mesmo fez (ou que aprova como gestor), não mais os de admissão
create or replace function public.posso_ver_pedido(p_pedido text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pedidos_compra p
     where p.id = p_pedido and p.empresa_id = (select public.empresa_atual())
       and public.meu_colaborador_id() is not null
       and (p.solicitante_id = public.meu_colaborador_id()
            or (p.gestor_id = public.meu_colaborador_id() and p.status <> 'rascunho')
            or coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte', 'compras')));
$$;
revoke all on function public.posso_ver_pedido(text) from public, anon;
grant execute on function public.posso_ver_pedido(text) to authenticated;

-- 6b. Consultor externo pede só para si: pessoa de destino = ele mesmo ou ninguém (estoque)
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
     and exists (select 1 from public.colaboradores c where c.id = v_eu and c.tipo_vinculo = 'externo') then
    raise exception 'Consultor externo pede compra só para si mesmo ou para o estoque.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.externo_pede_para_si() from public, anon, authenticated;
drop trigger if exists ab_externo_pede_para_si on public.pedidos_compra;
create trigger ab_externo_pede_para_si before insert or update of colaborador_destino_id on public.pedidos_compra
  for each row execute function public.externo_pede_para_si();

-- 6c. Painel da plataforma: a conta interna (do próprio Nexus) fica fora de todos os totais
create or replace function public.plataforma_resumo()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform public.exigir_plataforma();
  with base as (
    select c.id, c.nome, c.origem, c.teste_ate, c.pago_ate, c.criada_em,
           public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) as sit,
           public.valor_da_conta(c.id) as val
      from public.contas c
     where c.origem <> 'interno'
  )
  select jsonb_build_object(
    'contas_teste', count(*) filter (where b.sit = 'teste'),
    'contas_teste_vencido', count(*) filter (where b.sit = 'teste_vencido'),
    'contas_ativas', count(*) filter (where b.sit = 'ativa'),
    'contas_em_atraso', count(*) filter (where b.sit = 'em_atraso'),
    'contas_atraso_so_leitura', count(*) filter (where b.sit = 'atraso_so_leitura'),
    'contas_suspensas', count(*) filter (where b.sit = 'suspensa'),
    'contas_canceladas', count(*) filter (where b.sit = 'cancelada'),
    'testes_vencendo', count(*) filter (where b.sit = 'teste' and b.teste_ate between current_date and current_date + 7),
    'receita_estimada', coalesce(sum((b.val ->> 'valor')::numeric) filter (where b.sit in ('ativa', 'em_atraso')), 0),
    'assentos_cobrados', coalesce(sum((b.val ->> 'cobrados')::bigint) filter (where b.sit in ('ativa', 'em_atraso')), 0),
    'receita_potencial', coalesce(sum((b.val ->> 'valor')::numeric) filter (where b.sit in ('teste', 'teste_vencido')), 0),
    'atrasadas', coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nome', b.nome, 'situacao', b.sit, 'pago_ate', b.pago_ate,
                                                       'dias_atraso', current_date - b.pago_ate, 'valor', b.val ->> 'valor')
                                    order by b.pago_ate) filter (where b.sit in ('em_atraso', 'atraso_so_leitura', 'suspensa') and b.pago_ate is not null), '[]'::jsonb),
    'ultimos_cadastros', coalesce((select jsonb_agg(u order by u.criada_em desc) from (
        select x.id, x.nome, x.origem, x.sit as situacao, x.criada_em from base x
         order by x.criada_em desc limit 5) u), '[]'::jsonb),
    'vencendo', coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nome', b.nome, 'teste_ate', b.teste_ate) order by b.teste_ate)
                         filter (where b.sit = 'teste' and b.teste_ate between current_date and current_date + 7), '[]'::jsonb))
    into v
    from base b;
  v := v || jsonb_build_object('receita_mensal', v -> 'receita_estimada');
  v := v || jsonb_build_object(
    'empresas', (select count(*) from public.empresas e join public.contas c on c.id = e.conta_id
                  where e.situacao = 'ativa' and c.origem <> 'interno'),
    'usuarios', (select count(distinct x.auth_user_id) from public.vinculos x
                   join public.empresas e on e.id = x.empresa_id join public.contas c on c.id = e.conta_id
                  where c.origem <> 'interno'),
    'ativos', (select count(*) from public.ativos a join public.empresas e on e.id = a.empresa_id join public.contas c on c.id = e.conta_id
                where a.status is distinct from 'descartado' and c.origem <> 'interno'),
    'contatos_pendentes', (select count(*) from public.contatos_site s where not s.atendido),
    'pedidos', coalesce((select jsonb_agg(x order by x.criado_em) from (
        select pd.id, pd.conta_id, c.nome as conta_nome, pd.tipo, pd.observacao, pd.criado_em,
               public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) as situacao,
               public.assentos_da_conta(c.id) as assentos,
               (public.valor_da_conta(c.id) ->> 'valor')::numeric as valor
          from public.pedidos_assinatura pd join public.contas c on c.id = pd.conta_id
         where pd.atendido_em is null and c.origem <> 'interno') x), '[]'::jsonb));
  return v;
end;
$$;
revoke execute on function public.plataforma_resumo() from public, anon;
grant execute on function public.plataforma_resumo() to authenticated;
