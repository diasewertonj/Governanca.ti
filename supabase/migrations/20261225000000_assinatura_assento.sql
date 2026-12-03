-- =============================================================================
-- Fase 13.5 — Assinatura por assento, com pagamento registrado à mão
-- -----------------------------------------------------------------------------
-- 1. Preço por assento: cada plano tem preço por assento/mês, mínimo de assentos cobrados
--    e uma faixa opcional de desconto por volume. Assento = pessoa gerenciada: colaborador
--    não desligado, não externo, somando todas as empresas ativas da conta.
--    Os limites antigos (empresas, usuários, ativos) deixam de bloquear; as colunas ficam.
-- 2. Ciclo de vida calculado pelas datas (sem rotina diária para mudar a situação):
--    teste → teste_vencido (só leitura) | ativa até pago_ate → em_atraso (1 a 7 dias, grava)
--    → atraso_so_leitura (8 a 29 dias) → suspensa (30 dias ou mais, sem acesso) | cancelada.
--    Suspender guarda a situação anterior: reativar volta a ela (teste continua teste).
-- 3. Ponto de entrada único do pagamento: registrar_pagamento_conta(...). O painel chama
--    plataforma_registrar_pagamento; o webhook do Asaas, no futuro, chama a mesma função
--    com p_origem = 'asaas' e p_referencia = id do pagamento (não duplica).
-- 4. Pedidos do cliente ("Quero assinar" e "Pedir cancelamento") e exportação dos dados.
-- 5. Gancho de e-mail: avisos_assinatura guarda os avisos devidos (enviado_em fica vazio
--    até existir SMTP próprio).
-- Reexecutável; sem DROP de tabela ou coluna (só de funções que mudaram de assinatura).
-- =============================================================================

-- 1) Planos por assento ------------------------------------------------------------------
alter table public.planos add column if not exists preco_assento   numeric(12, 2) not null default 0;
alter table public.planos add column if not exists minimo_assentos integer not null default 1;
alter table public.planos add column if not exists volume_a_partir integer;
alter table public.planos add column if not exists volume_desconto numeric(5, 2);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'planos_assento_check') then
    alter table public.planos add constraint planos_assento_check check (
      preco_assento >= 0 and minimo_assentos >= 1
      and (volume_a_partir is null or volume_a_partir > 1)
      and (volume_desconto is null or (volume_desconto > 0 and volume_desconto < 100))
      and ((volume_a_partir is null) = (volume_desconto is null)));
  end if;
end $$;

-- 2) Conta: pago até, desconto, situação antes da suspensão ------------------------------
alter table public.contas add column if not exists pago_ate        date;
alter table public.contas add column if not exists desconto_pct    numeric(5, 2) not null default 0;
alter table public.contas add column if not exists situacao_antes  text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contas_desconto_check') then
    alter table public.contas add constraint contas_desconto_check check (desconto_pct >= 0 and desconto_pct <= 100);
  end if;
end $$;

-- 3) Pagamentos, pedidos e avisos ----------------------------------------------------------
create table if not exists public.pagamentos_conta (
  id                 bigserial primary key,
  conta_id           text not null references public.contas(id),
  valor              numeric(12, 2) not null check (valor > 0),
  forma              text not null check (forma in ('pix', 'boleto', 'cartao', 'transferencia')),
  periodo_de         date not null,
  periodo_ate        date not null,
  observacao         text,
  origem             text not null default 'manual' check (origem in ('manual', 'asaas')),
  -- id do pagamento no gateway: o mesmo aviso do webhook não registra duas vezes
  referencia_externa text,
  registrado_por     uuid,
  criado_em          timestamptz not null default now(),
  check (periodo_ate >= periodo_de)
);
create unique index if not exists uq_pagamentos_conta_referencia on public.pagamentos_conta (origem, referencia_externa)
  where referencia_externa is not null;
create index if not exists idx_pagamentos_conta on public.pagamentos_conta (conta_id, periodo_ate desc);
alter table public.pagamentos_conta enable row level security;
revoke all on public.pagamentos_conta from anon, authenticated;

create table if not exists public.pedidos_assinatura (
  id           bigserial primary key,
  conta_id     text not null references public.contas(id),
  tipo         text not null check (tipo in ('assinar', 'cancelar')),
  observacao   text,
  pedido_por   uuid,
  criado_em    timestamptz not null default now(),
  atendido_em  timestamptz,
  atendido_por uuid
);
create unique index if not exists uq_pedidos_assinatura_aberto on public.pedidos_assinatura (conta_id, tipo) where atendido_em is null;
alter table public.pedidos_assinatura enable row level security;
revoke all on public.pedidos_assinatura from anon, authenticated;

create table if not exists public.avisos_assinatura (
  id            bigserial primary key,
  conta_id      text not null references public.contas(id),
  tipo          text not null check (tipo in ('teste_3_dias', 'teste_1_dia', 'teste_ultimo_dia', 'teste_vencido',
                                              'em_atraso', 'atraso_so_leitura', 'suspensa')),
  referencia    date not null,
  destinatarios text[] not null default '{}',
  criado_em     timestamptz not null default now(),
  -- preenchido pela futura função de envio (precisa de SMTP próprio)
  enviado_em    timestamptz,
  unique (conta_id, tipo, referencia)
);
alter table public.avisos_assinatura enable row level security;
revoke all on public.avisos_assinatura from anon, authenticated;

-- 4) Situação calculada ----------------------------------------------------------------------
create or replace function public.situacao_efetiva(p_situacao text, p_teste_ate date, p_pago_ate date)
returns text
language sql
stable
set search_path = ''
as $$
  select case
           when p_situacao = 'teste' and p_teste_ate is not null and p_teste_ate < current_date then 'teste_vencido'
           when p_situacao = 'ativa' and p_pago_ate is not null and p_pago_ate < current_date then
             case when current_date - p_pago_ate >= 30 then 'suspensa'
                  when current_date - p_pago_ate > 7 then 'atraso_so_leitura'
                  else 'em_atraso' end
           else p_situacao
         end
$$;
grant execute on function public.situacao_efetiva(text, date, date) to authenticated, service_role;

create or replace function public.situacao_da_conta(p_conta text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) from public.contas c where c.id = p_conta
$$;
revoke execute on function public.situacao_da_conta(text) from public, anon;
grant execute on function public.situacao_da_conta(text) to authenticated, service_role;

-- Grava: em teste no prazo, ativa e em atraso até 7 dias
create or replace function public.conta_pode_gravar(p_empresa text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) in ('ativa', 'teste', 'em_atraso')
                     from public.empresas e join public.contas c on c.id = e.conta_id
                    where e.id = p_empresa), true)
$$;
revoke execute on function public.conta_pode_gravar(text) from public, anon;
grant execute on function public.conta_pode_gravar(text) to authenticated, service_role;

-- Entra no sistema: tudo menos suspensa (inclusive por 30 dias de atraso) e cancelada
create or replace function public.conta_tem_acesso(p_situacao text, p_teste_ate date, p_pago_ate date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.situacao_efetiva(p_situacao, p_teste_ate, p_pago_ate) not in ('suspensa', 'cancelada')
$$;
grant execute on function public.conta_tem_acesso(text, date, date) to authenticated, service_role;

-- Mensagem conforme o motivo do só leitura (conta da empresa atual)
create or replace function public.mensagem_so_leitura()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text;
begin
  select public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) into v
    from public.empresas e join public.contas c on c.id = e.conta_id
   where e.id = public.empresa_atual();
  if v = 'atraso_so_leitura' then
    return 'O pagamento da assinatura está atrasado há mais de 7 dias: o sistema está só para leitura. O responsável pela conta regulariza em Administração › Minha assinatura.';
  end if;
  return 'O teste grátis terminou: o sistema está só para leitura. O responsável pela conta assina em Administração › Minha assinatura.';
end;
$$;
grant execute on function public.mensagem_so_leitura() to authenticated, service_role;

-- Empresa atual: só de conta com acesso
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

create or replace function public.minhas_empresas()
returns table (id text, nome text, papel text, atual boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.nome,
         case when x.colaborador_id is null then x.papel else c.role end,
         e.id = public.empresa_atual()
    from public.vinculos x
    join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
    join public.contas ct on ct.id = e.conta_id and public.conta_tem_acesso(ct.situacao, ct.teste_ate, ct.pago_ate)
    left join public.colaboradores c on c.id = x.colaborador_id
   where x.auth_user_id = auth.uid()
     and (x.colaborador_id is null or c.status <> 'desligado')
   order by e.nome
$$;
revoke execute on function public.minhas_empresas() from public, anon;
grant execute on function public.minhas_empresas() to authenticated;

create or replace function public.trocar_empresa(p_empresa text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Faça login para trocar de empresa.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vinculos x
                   join public.empresas e on e.id = x.empresa_id and e.situacao = 'ativa'
                   join public.contas ct on ct.id = e.conta_id and public.conta_tem_acesso(ct.situacao, ct.teste_ate, ct.pago_ate)
                   left join public.colaboradores c on c.id = x.colaborador_id
                  where x.auth_user_id = v_uid and x.empresa_id = p_empresa
                    and (x.colaborador_id is null or c.status <> 'desligado')) then
    raise exception 'Você não tem acesso a esta empresa.' using errcode = '42501';
  end if;
  insert into public.sessao_empresa (auth_user_id, empresa_id, atualizada_em)
  values (v_uid, p_empresa, now())
  on conflict (auth_user_id) do update set empresa_id = excluded.empresa_id, atualizada_em = now();
  return p_empresa;
end;
$$;
revoke execute on function public.trocar_empresa(text) from public, anon;
grant execute on function public.trocar_empresa(text) to authenticated;

-- 5) Limites antigos deixam de bloquear (a cobrança é por assento) -------------------------
create or replace function public.exigir_limite(p_conta text, p_recurso text, p_mais integer default 1)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_recurso not in ('empresas', 'usuarios', 'ativos') then
    raise exception 'Recurso de limite desconhecido.' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.exigir_limite(text, text, integer) from public, anon, authenticated;

-- Empresa nova continua recusada em conta só leitura
create or replace function public.limite_empresas_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.situacao = 'ativa' and (tg_op = 'INSERT' or old.situacao is distinct from 'ativa') then
    if auth.uid() is not null and not public.sou_plataforma()
       and exists (select 1 from public.contas c where c.id = new.conta_id
                    and public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) not in ('ativa', 'teste', 'em_atraso')) then
      raise exception '%', public.mensagem_so_leitura();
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
begin
  perform public.exigir_plataforma();
  select * into v_p from public.planos p where p.id = p_plano;
  if not found or (not v_p.ativo and p_plano <> 'interno') then
    raise exception 'Escolha um plano à venda.' using errcode = '22023';
  end if;
  update public.contas set plano = p_plano where id = p_conta;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.plataforma_mudar_plano(text, text) from public, anon;
grant execute on function public.plataforma_mudar_plano(text, text) to authenticated;

-- 6) Assentos e valor estimado -----------------------------------------------------------------
-- Pessoa gerenciada: colaborador não desligado, não externo; o perfil de acesso pela conta
-- (matrícula EXT-) é a mesma pessoa de outra empresa e não conta de novo
create or replace function public.assentos_por_empresa(p_conta text)
returns table (empresa_id text, empresa_nome text, assentos bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.nome,
         (select count(*) from public.colaboradores c
           where c.empresa_id = e.id and c.status <> 'desligado'
             and coalesce(c.tipo_vinculo, 'colaborador') <> 'externo'
             and coalesce(c.matricula, '') not like 'EXT-%')
    from public.empresas e
   where e.conta_id = p_conta and e.situacao = 'ativa'
   order by e.nome
$$;
revoke execute on function public.assentos_por_empresa(text) from public, anon, authenticated;
grant execute on function public.assentos_por_empresa(text) to service_role;

create or replace function public.assentos_da_conta(p_conta text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(a.assentos), 0)::bigint from public.assentos_por_empresa(p_conta) a
$$;
revoke execute on function public.assentos_da_conta(text) from public, anon, authenticated;
grant execute on function public.assentos_da_conta(text) to service_role;

-- valor = máximo(assentos, mínimo) × preço da faixa (com o desconto por volume) − desconto da conta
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
  v_vol      numeric := 0;
  v_faixa    numeric;
  v_valor    numeric;
begin
  select * into v_c from public.contas c where c.id = p_conta;
  if not found then
    return null;
  end if;
  select * into v_p from public.planos p where p.id = v_c.plano;
  v_assentos := public.assentos_da_conta(p_conta);
  v_cobrados := greatest(v_assentos, coalesce(v_p.minimo_assentos, 1));
  if v_p.volume_a_partir is not null and v_cobrados >= v_p.volume_a_partir then
    v_vol := v_p.volume_desconto;
  end if;
  v_faixa := round(coalesce(v_p.preco_assento, 0) * (1 - v_vol / 100), 2);
  v_valor := case when v_c.origem = 'interno' then 0
                  else round(v_cobrados * v_faixa * (1 - coalesce(v_c.desconto_pct, 0) / 100), 2) end;
  return jsonb_build_object(
    'assentos', v_assentos, 'minimo', coalesce(v_p.minimo_assentos, 1), 'cobrados', v_cobrados,
    'preco_assento', coalesce(v_p.preco_assento, 0), 'desconto_volume', v_vol, 'preco_faixa', v_faixa,
    'desconto_conta', coalesce(v_c.desconto_pct, 0), 'valor', v_valor);
end;
$$;
revoke execute on function public.valor_da_conta(text) from public, anon, authenticated;
grant execute on function public.valor_da_conta(text) to service_role;

-- 7) Situação da conta para o próprio usuário (faixa no topo) ----------------------------------
drop function if exists public.minha_conta();
create or replace function public.minha_conta()
returns table (conta_id text, conta_nome text, plano text, plano_nome text, situacao text, teste_ate date,
               dias_restantes integer, motivo text, pago_ate date, dias_atraso integer, sou_responsavel boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.nome, c.plano, p.nome,
         public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate), c.teste_ate,
         case when c.situacao = 'teste' and c.teste_ate is not null then (c.teste_ate - current_date) end,
         case when c.situacao in ('suspensa', 'cancelada') then c.motivo
              when public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) = 'suspensa' then 'pagamento atrasado há 30 dias ou mais'
         end,
         c.pago_ate,
         case when c.situacao = 'ativa' and c.pago_ate < current_date then (current_date - c.pago_ate) end,
         exists (select 1 from public.conta_admins a where a.conta_id = c.id and a.auth_user_id = auth.uid())
    from public.vinculos x
    join public.empresas e on e.id = x.empresa_id
    join public.contas c on c.id = e.conta_id
    left join public.planos p on p.id = c.plano
    left join public.colaboradores co on co.id = x.colaborador_id
    left join public.sessao_empresa s on s.auth_user_id = x.auth_user_id
   where x.auth_user_id = auth.uid()
   order by (s.empresa_id = x.empresa_id) desc nulls last, (co.auth_user_id = x.auth_user_id) desc nulls last, e.id
   limit 1
$$;
revoke execute on function public.minha_conta() from public, anon;
grant execute on function public.minha_conta() to authenticated;

-- 8) Minha assinatura (só o responsável pela conta) ---------------------------------------------
-- Conta do responsável: a da empresa atual; sem empresa (conta suspensa), a que ele responde
create or replace function public.conta_do_responsavel()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_conta text;
begin
  if v_uid is null then
    return null;
  end if;
  select e.conta_id into v_conta from public.empresas e where e.id = public.empresa_atual();
  if v_conta is not null and exists (select 1 from public.conta_admins a where a.conta_id = v_conta and a.auth_user_id = v_uid) then
    return v_conta;
  end if;
  select a.conta_id into v_conta from public.conta_admins a where a.auth_user_id = v_uid order by a.conta_id limit 1;
  return v_conta;
end;
$$;
revoke execute on function public.conta_do_responsavel() from public, anon, authenticated;

create or replace function public.exigir_responsavel()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text := public.conta_do_responsavel();
begin
  if v is null then
    raise exception 'Só o responsável pela conta vê e altera a assinatura.' using errcode = '42501';
  end if;
  return v;
end;
$$;
revoke execute on function public.exigir_responsavel() from public, anon, authenticated;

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
           'exclusao_prevista', case when c.situacao = 'cancelada' then (c.situacao_em + interval '90 days')::date end)
    into v
    from public.contas c left join public.planos p on p.id = c.plano
   where c.id = v_conta;
  return v || jsonb_build_object(
    'valor', public.valor_da_conta(v_conta),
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

-- "Quero assinar" e "Pedir cancelamento": um pedido aberto de cada tipo por conta
create or replace function public.pedir_assinatura(p_tipo text, p_observacao text default null)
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
  if v_sit = 'cancelada' then
    raise exception 'A conta já está cancelada. Fale com o suporte do Nexus para voltar.' using errcode = '22023';
  end if;
  select pd.id into v_id from public.pedidos_assinatura pd
   where pd.conta_id = v_conta and pd.tipo = p_tipo and pd.atendido_em is null;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.pedidos_assinatura (conta_id, tipo, observacao, pedido_por)
  values (v_conta, p_tipo, nullif(left(btrim(coalesce(p_observacao, '')), 500), ''), auth.uid())
  returning id into v_id;
  perform public.registrar_evento_plataforma(v_conta, case when p_tipo = 'assinar' then 'pedido_assinar' else 'pedido_cancelar' end,
    jsonb_build_object('pedido', v_id, 'observacao', nullif(btrim(coalesce(p_observacao, '')), '')));
  return v_id;
end;
$$;
revoke execute on function public.pedir_assinatura(text, text) from public, anon;
grant execute on function public.pedir_assinatura(text, text) to authenticated;

-- Exportação: todas as tabelas com empresa_id, só das empresas da conta (JSON; o navegador
-- monta o ZIP com o JSON e um CSV por tabela)
create or replace function public.exportar_dados_conta()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conta    text := public.exigir_responsavel();
  v_empresas text[];
  v_tabelas  jsonb := '{}'::jsonb;
  v_linhas   jsonb;
  r          record;
begin
  select array_agg(e.id order by e.id) into v_empresas from public.empresas e where e.conta_id = v_conta;
  for r in
    select c.table_name
      from information_schema.columns c
      join pg_catalog.pg_tables t on t.schemaname = c.table_schema and t.tablename = c.table_name
     where c.table_schema = 'public' and c.column_name = 'empresa_id'
       and c.table_name not in ('sessao_empresa', 'vinculos')
     order by c.table_name
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t where t.empresa_id = any ($1)', r.table_name)
      into v_linhas using v_empresas;
    if jsonb_array_length(v_linhas) > 0 then
      v_tabelas := v_tabelas || jsonb_build_object(r.table_name, v_linhas);
    end if;
  end loop;
  return jsonb_build_object(
    'gerado_em', now(),
    'conta', (select jsonb_build_object('id', c.id, 'nome', c.nome, 'cnpj', c.cnpj) from public.contas c where c.id = v_conta),
    'empresas', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'situacao', e.situacao) order by e.id)
                            from public.empresas e where e.conta_id = v_conta), '[]'::jsonb),
    'tabelas', v_tabelas);
end;
$$;
revoke execute on function public.exportar_dados_conta() from public, anon;
grant execute on function public.exportar_dados_conta() to authenticated;

-- 9) Ponto de entrada único do pagamento (painel hoje; webhook do Asaas depois) ------------------
-- Ao registrar: a conta fica ativa até a maior data paga; pedidos "Quero assinar" abertos são
-- atendidos; a trilha guarda o pagamento. Com p_referencia repetida, devolve o já registrado.
create or replace function public.registrar_pagamento_conta(
  p_conta text, p_valor numeric, p_forma text, p_de date, p_ate date,
  p_observacao text default null, p_origem text default 'manual', p_referencia text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c  public.contas%rowtype;
  v_id bigint;
begin
  select * into v_c from public.contas c where c.id = p_conta for update;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  if v_c.origem = 'interno' then
    raise exception 'A conta da plataforma não recebe pagamento.' using errcode = '22023';
  end if;
  if nullif(btrim(p_referencia), '') is not null then
    select pg.id into v_id from public.pagamentos_conta pg
     where pg.origem = coalesce(p_origem, 'manual') and pg.referencia_externa = btrim(p_referencia);
    if v_id is not null then
      return v_id;
    end if;
  end if;
  if coalesce(p_valor, 0) <= 0 then
    raise exception 'Informe o valor pago.' using errcode = '22023';
  end if;
  if p_forma is null or p_forma not in ('pix', 'boleto', 'cartao', 'transferencia') then
    raise exception 'Escolha a forma de pagamento.' using errcode = '22023';
  end if;
  if p_de is null or p_ate is null or p_ate < p_de then
    raise exception 'Informe o período pago (de e até), com o fim depois do início.' using errcode = '22023';
  end if;
  if p_ate - p_de > 400 then
    raise exception 'O período pago passa de um ano. Registre um pagamento por período.' using errcode = '22023';
  end if;
  insert into public.pagamentos_conta (conta_id, valor, forma, periodo_de, periodo_ate, observacao, origem, referencia_externa, registrado_por)
  values (p_conta, round(p_valor, 2), p_forma, p_de, p_ate, nullif(btrim(coalesce(p_observacao, '')), ''),
          coalesce(p_origem, 'manual'), nullif(btrim(p_referencia), ''), auth.uid())
  returning id into v_id;
  update public.contas
     set situacao = 'ativa',
         pago_ate = greatest(coalesce(pago_ate, p_ate), p_ate),
         motivo = null,
         situacao_antes = null,
         situacao_em = case when situacao <> 'ativa' then now() else situacao_em end
   where id = p_conta;
  update public.pedidos_assinatura set atendido_em = now(), atendido_por = auth.uid()
   where conta_id = p_conta and tipo = 'assinar' and atendido_em is null;
  perform public.registrar_evento_plataforma(p_conta, 'pagamento_registrado',
    jsonb_build_object('pagamento', v_id, 'valor', round(p_valor, 2), 'forma', p_forma, 'de', p_de, 'ate', p_ate,
                       'origem', coalesce(p_origem, 'manual')));
  return v_id;
end;
$$;
revoke execute on function public.registrar_pagamento_conta(text, numeric, text, date, date, text, text, text) from public, anon, authenticated;
grant execute on function public.registrar_pagamento_conta(text, numeric, text, date, date, text, text, text) to service_role;

create or replace function public.plataforma_registrar_pagamento(
  p_conta text, p_valor numeric, p_forma text, p_de date, p_ate date, p_observacao text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return public.registrar_pagamento_conta(p_conta, p_valor, p_forma, p_de, p_ate, p_observacao, 'manual', null);
end;
$$;
revoke execute on function public.plataforma_registrar_pagamento(text, numeric, text, date, date, text) from public, anon;
grant execute on function public.plataforma_registrar_pagamento(text, numeric, text, date, date, text) to authenticated;

-- 10) Painel: desconto, pedidos, suspender e reativar ---------------------------------------------
create or replace function public.plataforma_definir_desconto(p_conta text, p_pct numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes numeric;
begin
  perform public.exigir_plataforma();
  if p_pct is null or p_pct < 0 or p_pct > 100 then
    raise exception 'Informe um desconto de 0 a 100%%.' using errcode = '22023';
  end if;
  select c.desconto_pct into v_antes from public.contas c where c.id = p_conta;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  update public.contas set desconto_pct = round(p_pct, 2) where id = p_conta;
  if v_antes is distinct from round(p_pct, 2) then
    perform public.registrar_evento_plataforma(p_conta, 'desconto_mudou', jsonb_build_object('de', v_antes, 'para', round(p_pct, 2)));
  end if;
end;
$$;
revoke execute on function public.plataforma_definir_desconto(text, numeric) from public, anon;
grant execute on function public.plataforma_definir_desconto(text, numeric) to authenticated;

create or replace function public.plataforma_atender_pedido(p_pedido bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_tipo  text;
begin
  perform public.exigir_plataforma();
  update public.pedidos_assinatura set atendido_em = now(), atendido_por = auth.uid()
   where id = p_pedido and atendido_em is null
  returning conta_id, tipo into v_conta, v_tipo;
  if v_conta is null then
    raise exception 'Pedido não encontrado ou já atendido.' using errcode = '22023';
  end if;
  perform public.registrar_evento_plataforma(v_conta, 'pedido_atendido', jsonb_build_object('pedido', p_pedido, 'tipo', v_tipo));
end;
$$;
revoke execute on function public.plataforma_atender_pedido(bigint) from public, anon;
grant execute on function public.plataforma_atender_pedido(bigint) to authenticated;

-- suspensa/cancelada guardam a situação anterior; "ativa" é reativar e volta a ela (teste continua
-- teste, com o mesmo prazo). Assinatura só passa a ativa com pagamento registrado.
create or replace function public.plataforma_definir_situacao(p_conta text, p_situacao text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.contas%rowtype;
begin
  perform public.exigir_plataforma();
  select * into v_c from public.contas c where c.id = p_conta for update;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  if p_situacao not in ('ativa', 'suspensa', 'cancelada') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  if p_situacao in ('suspensa', 'cancelada') then
    if v_c.origem = 'interno' then
      raise exception 'A conta da plataforma não pode ser suspensa nem cancelada.' using errcode = '22023';
    end if;
    if nullif(btrim(p_motivo), '') is null then
      raise exception 'Informe o motivo.' using errcode = '22023';
    end if;
    update public.contas
       set situacao = p_situacao,
           motivo = btrim(p_motivo),
           situacao_antes = case when v_c.situacao in ('teste', 'ativa') then v_c.situacao else v_c.situacao_antes end,
           situacao_em = now()
     where id = p_conta;
    if p_situacao = 'cancelada' then
      update public.pedidos_assinatura set atendido_em = now(), atendido_por = auth.uid()
       where conta_id = p_conta and atendido_em is null;
    end if;
    return;
  end if;
  if v_c.situacao not in ('suspensa', 'cancelada') then
    raise exception 'A conta não está suspensa nem cancelada. Para ativar a assinatura, registre o pagamento.' using errcode = '22023';
  end if;
  update public.contas
     set situacao = coalesce(v_c.situacao_antes,
                             case when v_c.teste_ate is not null and v_c.pago_ate is null then 'teste' else 'ativa' end),
         motivo = null,
         situacao_antes = null,
         situacao_em = now()
   where id = p_conta;
end;
$$;
revoke execute on function public.plataforma_definir_situacao(text, text, text) from public, anon;
grant execute on function public.plataforma_definir_situacao(text, text, text) to authenticated;

-- Planos por assento (o preço mensal fixo e os limites antigos ficam guardados, sem uso)
drop function if exists public.plataforma_salvar_plano(text, text, numeric, integer, integer, integer, boolean);
create or replace function public.plataforma_salvar_plano(
  p_id text, p_nome text, p_preco_assento numeric, p_minimo integer,
  p_volume_a_partir integer default null, p_volume_desconto numeric default null, p_ativo boolean default true)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := nullif(btrim(p_id), '');
begin
  perform public.exigir_plataforma();
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome do plano.' using errcode = '22023';
  end if;
  if coalesce(p_preco_assento, 0) < 0 then
    raise exception 'O preço por assento não pode ser negativo.' using errcode = '22023';
  end if;
  if coalesce(p_minimo, 1) < 1 then
    raise exception 'O mínimo de assentos é pelo menos 1.' using errcode = '22023';
  end if;
  if (p_volume_a_partir is null) <> (p_volume_desconto is null) then
    raise exception 'Para o desconto por volume, informe a partir de quantos assentos e o percentual.' using errcode = '22023';
  end if;
  if p_volume_a_partir is not null and (p_volume_a_partir < 2 or p_volume_desconto <= 0 or p_volume_desconto >= 100) then
    raise exception 'Desconto por volume: a partir de 2 assentos, com percentual entre 0 e 100.' using errcode = '22023';
  end if;
  if v_id is null then
    v_id := 'plano-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);
    insert into public.planos (id, nome, preco_assento, minimo_assentos, volume_a_partir, volume_desconto, ativo, ordem)
    values (v_id, btrim(p_nome), coalesce(p_preco_assento, 0), coalesce(p_minimo, 1), p_volume_a_partir, p_volume_desconto,
            coalesce(p_ativo, true), (select coalesce(max(ordem), 0) + 10 from public.planos where id <> 'interno'));
  else
    if v_id = 'interno' then
      raise exception 'O plano Interno é da conta da plataforma e não muda.' using errcode = '22023';
    end if;
    update public.planos
       set nome = btrim(p_nome), preco_assento = coalesce(p_preco_assento, 0), minimo_assentos = coalesce(p_minimo, 1),
           volume_a_partir = p_volume_a_partir, volume_desconto = p_volume_desconto, ativo = coalesce(p_ativo, true),
           atualizado_em = now()
     where id = v_id;
    if not found then
      raise exception 'Plano não encontrado.' using errcode = '22023';
    end if;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.plataforma_salvar_plano(text, text, numeric, integer, integer, numeric, boolean) from public, anon;
grant execute on function public.plataforma_salvar_plano(text, text, numeric, integer, integer, numeric, boolean) to authenticated;

-- 11) Visão geral, lista e ficha da conta -----------------------------------------------------------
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
  )
  select jsonb_build_object(
    'contas_teste', count(*) filter (where b.sit = 'teste'),
    'contas_teste_vencido', count(*) filter (where b.sit = 'teste_vencido'),
    'contas_ativas', count(*) filter (where b.sit = 'ativa' and b.origem <> 'interno'),
    'contas_em_atraso', count(*) filter (where b.sit = 'em_atraso'),
    'contas_atraso_so_leitura', count(*) filter (where b.sit = 'atraso_so_leitura'),
    'contas_suspensas', count(*) filter (where b.sit = 'suspensa'),
    'contas_canceladas', count(*) filter (where b.sit = 'cancelada'),
    'testes_vencendo', count(*) filter (where b.sit = 'teste' and b.teste_ate between current_date and current_date + 7),
    'receita_estimada', coalesce(sum((b.val ->> 'valor')::numeric) filter (where b.sit in ('ativa', 'em_atraso') and b.origem <> 'interno'), 0),
    'assentos_cobrados', coalesce(sum((b.val ->> 'cobrados')::bigint) filter (where b.sit in ('ativa', 'em_atraso') and b.origem <> 'interno'), 0),
    'receita_potencial', coalesce(sum((b.val ->> 'valor')::numeric) filter (where b.sit in ('teste', 'teste_vencido') and b.origem <> 'interno'), 0),
    'atrasadas', coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nome', b.nome, 'situacao', b.sit, 'pago_ate', b.pago_ate,
                                                       'dias_atraso', current_date - b.pago_ate, 'valor', b.val ->> 'valor')
                                    order by b.pago_ate) filter (where b.sit in ('em_atraso', 'atraso_so_leitura', 'suspensa') and b.pago_ate is not null), '[]'::jsonb),
    'ultimos_cadastros', coalesce((select jsonb_agg(u order by u.criada_em desc) from (
        select x.id, x.nome, x.origem, x.sit as situacao, x.criada_em from base x where x.origem <> 'interno'
         order by x.criada_em desc limit 5) u), '[]'::jsonb),
    'vencendo', coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nome', b.nome, 'teste_ate', b.teste_ate) order by b.teste_ate)
                         filter (where b.sit = 'teste' and b.teste_ate between current_date and current_date + 7), '[]'::jsonb))
    into v
    from base b;
  v := v || jsonb_build_object('receita_mensal', v -> 'receita_estimada');
  v := v || jsonb_build_object(
    'empresas', (select count(*) from public.empresas e where e.situacao = 'ativa'),
    'usuarios', (select count(distinct x.auth_user_id) from public.vinculos x),
    'ativos', (select count(*) from public.ativos a where a.status is distinct from 'descartado'),
    'contatos_pendentes', (select count(*) from public.contatos_site s where not s.atendido),
    'pedidos', coalesce((select jsonb_agg(x order by x.criado_em) from (
        select pd.id, pd.conta_id, c.nome as conta_nome, pd.tipo, pd.observacao, pd.criado_em,
               public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) as situacao,
               public.assentos_da_conta(c.id) as assentos,
               (public.valor_da_conta(c.id) ->> 'valor')::numeric as valor
          from public.pedidos_assinatura pd join public.contas c on c.id = pd.conta_id
         where pd.atendido_em is null) x), '[]'::jsonb));
  return v;
end;
$$;
revoke execute on function public.plataforma_resumo() from public, anon;
grant execute on function public.plataforma_resumo() to authenticated;

drop function if exists public.plataforma_contas();
create or replace function public.plataforma_contas()
returns table (id text, nome text, plano text, plano_nome text, situacao text, teste_ate date, pago_ate date, motivo text,
               origem text, responsavel text, email text, dominio text, criada_em timestamptz, ultimo_acesso timestamptz,
               empresas bigint, usuarios bigint, ativos bigint, assentos bigint, valor_estimado numeric, desconto_pct numeric,
               pedido text, parecidas bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_plataforma();
  return query
  select c.id, c.nome, c.plano, p.nome, public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate), c.teste_ate, c.pago_ate,
         c.motivo, c.origem, c.responsavel, c.email, c.dominio, c.criada_em,
         (select max(u.last_sign_in_at) from public.vinculos x
            join public.empresas e on e.id = x.empresa_id and e.conta_id = c.id
            join auth.users u on u.id = x.auth_user_id),
         uso.empresas, uso.usuarios, uso.ativos,
         public.assentos_da_conta(c.id),
         (public.valor_da_conta(c.id) ->> 'valor')::numeric,
         c.desconto_pct,
         (select string_agg(pd.tipo, ',' order by pd.tipo) from public.pedidos_assinatura pd
           where pd.conta_id = c.id and pd.atendido_em is null),
         case when c.origem = 'interno' then 0::bigint
              else (select count(*) from public.contas_parecidas(c.id, c.dominio, c.cnpj)) end
    from public.contas c
    left join public.planos p on p.id = c.plano
    cross join lateral public.uso_da_conta(c.id) uso
   order by c.origem = 'interno', c.criada_em desc;
end;
$$;
revoke execute on function public.plataforma_contas() from public, anon;
grant execute on function public.plataforma_contas() to authenticated;

create or replace function public.plataforma_conta(p_conta text)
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
  select to_jsonb(c) || jsonb_build_object('situacao_efetiva', public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate),
                                           'plano_nome', p.nome, 'preco_assento', p.preco_assento,
                                           'minimo_assentos', p.minimo_assentos,
                                           'exclusao_prevista', case when c.situacao = 'cancelada' then (c.situacao_em + interval '90 days')::date end)
    into v
    from public.contas c left join public.planos p on p.id = c.plano
   where c.id = p_conta;
  if v is null then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  v := v || (select jsonb_build_object('uso_empresas', u.empresas, 'uso_usuarios', u.usuarios, 'uso_ativos', u.ativos)
               from public.uso_da_conta(p_conta) u);
  v := v || jsonb_build_object(
    'valor', public.valor_da_conta(p_conta),
    'empresas', coalesce((select jsonb_agg(x order by x.situacao <> 'ativa', x.nome) from (
        select e.id, e.nome, e.situacao, e.criada_em,
               (select count(distinct y.auth_user_id) from public.vinculos y where y.empresa_id = e.id) as usuarios,
               (select count(*) from public.ativos a where a.empresa_id = e.id and a.status is distinct from 'descartado') as ativos,
               coalesce((select ae.assentos from public.assentos_por_empresa(p_conta) ae where ae.empresa_id = e.id), 0) as assentos,
               coalesce((select jsonb_agg(ad order by ad.responsavel desc, ad.nome) from (
                   select c.id as colaborador_id, c.nome, c.email,
                          (l.uid is not null) as tem_login,
                          (c.matricula like 'EXT-%') as perfil_acesso,
                          u.last_sign_in_at as ultimo_acesso,
                          coalesce(u.banned_until > now(), false) as bloqueado,
                          exists (select 1 from public.conta_admins a where a.conta_id = p_conta and a.auth_user_id = l.uid) as responsavel
                     from public.colaboradores c
                     cross join lateral (select coalesce(c.auth_user_id,
                                (select x.auth_user_id from public.vinculos x where x.colaborador_id = c.id limit 1)) as uid) l
                     left join auth.users u on u.id = l.uid
                    where c.empresa_id = e.id and c.role = 'ti_admin' and c.status <> 'desligado'
                      and not public.email_da_plataforma(c.email)) ad), '[]'::jsonb) as administradores
          from public.empresas e where e.conta_id = p_conta) x), '[]'::jsonb),
    'pagamentos', coalesce((select jsonb_agg(to_jsonb(x) order by x.periodo_ate desc, x.id desc) from (
        select pg.id, pg.valor, pg.forma, pg.periodo_de, pg.periodo_ate, pg.observacao, pg.origem, pg.criado_em, u.email as por_email
          from public.pagamentos_conta pg left join auth.users u on u.id = pg.registrado_por
         where pg.conta_id = p_conta) x), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(to_jsonb(x) order by x.criado_em desc) from (
        select pd.id, pd.tipo, pd.observacao, pd.criado_em, pd.atendido_em
          from public.pedidos_assinatura pd where pd.conta_id = p_conta and pd.atendido_em is null) x), '[]'::jsonb),
    'parecidas', coalesce((select jsonb_agg(x) from public.contas_parecidas(p_conta,
        (select c.dominio from public.contas c where c.id = p_conta), (select c.cnpj from public.contas c where c.id = p_conta)) x), '[]'::jsonb),
    'eventos', coalesce((select jsonb_agg(x order by x.criado_em desc) from (
        select ev.acao, ev.detalhe, ev.criado_em, u.email as por_email
          from public.plataforma_eventos ev
          left join auth.users u on u.id = ev.por
         where ev.conta_id = p_conta
         order by ev.criado_em desc
         limit 40) x), '[]'::jsonb));
  return v;
end;
$$;
revoke execute on function public.plataforma_conta(text) from public, anon;
grant execute on function public.plataforma_conta(text) to authenticated;

-- 12) Gancho de e-mail: avisos devidos (sem envio até existir SMTP) ---------------------------------
create or replace function public.gerar_avisos_assinatura()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  with devidos as (
    select c.id as conta_id,
           case
             when s.sit = 'teste' and c.teste_ate - current_date = 3 then 'teste_3_dias'
             when s.sit = 'teste' and c.teste_ate - current_date = 1 then 'teste_1_dia'
             when s.sit = 'teste' and c.teste_ate = current_date then 'teste_ultimo_dia'
             when s.sit = 'teste_vencido' then 'teste_vencido'
             when s.sit in ('em_atraso', 'atraso_so_leitura', 'suspensa') and c.situacao = 'ativa' then s.sit
           end as tipo,
           case when s.sit like 'teste%' then c.teste_ate else c.pago_ate end as referencia
      from public.contas c
      cross join lateral (select public.situacao_efetiva(c.situacao, c.teste_ate, c.pago_ate) as sit) s
     where c.origem <> 'interno'
  )
  insert into public.avisos_assinatura (conta_id, tipo, referencia, destinatarios)
  select d.conta_id, d.tipo, d.referencia,
         coalesce((select array_agg(distinct lower(u.email)) from public.conta_admins a join auth.users u on u.id = a.auth_user_id
                    where a.conta_id = d.conta_id and u.email is not null), '{}')
    from devidos d
   where d.tipo is not null and d.referencia is not null
  on conflict (conta_id, tipo, referencia) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.gerar_avisos_assinatura() from public, anon, authenticated;
grant execute on function public.gerar_avisos_assinatura() to service_role;

do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron indisponível (%): os avisos por e-mail ficam para quando houver SMTP', sqlerrm;
    return;
  end;
  if exists (select 1 from cron.job where jobname = 'gerar-avisos-assinatura') then
    perform cron.unschedule('gerar-avisos-assinatura');
  end if;
  perform cron.schedule('gerar-avisos-assinatura', '0 9 * * *', 'select public.gerar_avisos_assinatura()');
end $$;
