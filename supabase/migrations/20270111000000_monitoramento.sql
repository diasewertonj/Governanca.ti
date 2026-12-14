-- =============================================================================
-- 14/12 · Monitoramento (MeshCentral) — "Mix A+B, caminho 3"
-- -----------------------------------------------------------------------------
-- O Nexus é a tela; o MeshCentral é o motor escondido. Um conector (pasta conector-meshcentral)
-- roda ao lado do MeshCentral e envia os dispositivos e as quedas/voltas dos agentes para a
-- função de servidor monitor-receber, que chama monitor_receber() com a chave da empresa.
--
-- 1. Tabelas (todas por empresa, com RLS; só a T.I. lê; gravação só pelas funções):
--    monitor_config (URL do MeshCentral, hash da chave do conector, regras com os padrões),
--    monitor_dispositivos (o que o agente vê + vínculo com a ficha + vigilância),
--    monitor_eventos (linha do tempo), monitor_alertas, monitor_silencios.
-- 2. Regras anti-falso positivo em monitor_avaliar(empresa, agora):
--    tolerância por vigilância (sempre ligado 10 min · expediente 30 min só no horário comercial ·
--    pessoal nunca, só "sem contato há 15 dias" e não com o responsável de férias/desligado),
--    queda geral do local (> 30% caiu junto = 1 alerta e suprime os individuais), um por vez,
--    instável (3 quedas em 1 h), silêncio por equipamento ou local, saúde com histerese
--    (disco 90%/85% em 2 leituras, antivírus 2 leituras, Windows > 45 dias), sem ficha (info).
--    Crítico abre chamado sozinho (se a configuração permitir); voltou ao normal = o alerta fecha
--    e o chamado ganha uma nota interna (não é encerrado sozinho).
-- 3. Agendamento: pg_cron a cada minuto, se a extensão estiver ligada. Sem pg_cron, o conector
--    manda uma "batida" por minuto e cada recebimento já roda a avaliação.
-- Reexecutável; sem DROP de dados.
-- =============================================================================

-- 1) Tabelas ---------------------------------------------------------------------------------------
create table if not exists public.monitor_config (
  empresa_id           text primary key default public.empresa_atual() references public.empresas (id),
  mesh_url             text check (mesh_url is null or mesh_url ~* '^https://[^[:space:]/]+'),
  chave_hash           text,
  chave_prefixo        text,
  chave_gerada_em      timestamptz,
  ultimo_recebimento   timestamptz,
  tol_sempre_min       integer not null default 10 check (tol_sempre_min between 1 and 1440),
  tol_expediente_min   integer not null default 30 check (tol_expediente_min between 1 and 1440),
  expediente_inicio    integer not null default 8 check (expediente_inicio between 0 and 23),
  expediente_fim       integer not null default 18 check (expediente_fim between 1 and 24),
  expediente_dias      integer[] not null default '{1,2,3,4,5}',
  fuso                 text not null default 'America/Sao_Paulo',
  sem_contato_dias     integer not null default 15 check (sem_contato_dias between 1 and 365),
  queda_pct            integer not null default 30 check (queda_pct between 1 and 100),
  queda_janela_min     integer not null default 10 check (queda_janela_min between 1 and 240),
  queda_espera_min     integer not null default 5 check (queda_espera_min between 0 and 240),
  instavel_quedas      integer not null default 3 check (instavel_quedas between 2 and 50),
  instavel_janela_min  integer not null default 60 check (instavel_janela_min between 5 and 1440),
  disco_abre_pct       integer not null default 90 check (disco_abre_pct between 50 and 100),
  disco_fecha_pct      integer not null default 85 check (disco_fecha_pct between 40 and 100),
  leituras_seguidas    integer not null default 2 check (leituras_seguidas between 1 and 10),
  windows_dias         integer not null default 45 check (windows_dias between 1 and 365),
  critico_abre_chamado boolean not null default true,
  atualizado_em        timestamptz not null default now(),
  constraint chk_monitor_expediente check (expediente_fim > expediente_inicio),
  constraint chk_monitor_disco check (disco_fecha_pct < disco_abre_pct),
  constraint chk_monitor_dias check (expediente_dias <@ array[1, 2, 3, 4, 5, 6, 7] and cardinality(expediente_dias) > 0)
);
create unique index if not exists uq_monitor_config_chave on public.monitor_config (chave_hash) where chave_hash is not null;

create table if not exists public.monitor_dispositivos (
  id                         text primary key default gen_random_uuid()::text,
  empresa_id                 text not null default public.empresa_atual() references public.empresas (id),
  node_id                    text not null check (btrim(node_id) <> '' and length(node_id) <= 200),
  nome                       text not null default '',
  hostname                   text,
  grupo                      text,
  ativo_id                   text references public.ativos (id) on delete set null,
  -- Vínculo feito/desfeito à mão: o automático (pelo nome da máquina) não mexe mais
  vinculo_manual             boolean not null default false,
  -- Vazio = sugerida pela categoria do equipamento (monitor_vigilancia_sugerida)
  vigilancia                 text check (vigilancia is null or vigilancia in ('sempre_ligado', 'expediente', 'pessoal')),
  so                         text,
  ip                         text,
  cpu                        text,
  ram_gb                     numeric(8,1),
  disco_pct                  numeric(5,1) check (disco_pct is null or disco_pct between 0 and 100),
  antivirus_ok               boolean,
  ultima_atualizacao_windows date,
  online                     boolean,
  ultimo_contato             timestamptz,
  offline_desde              timestamptz,
  ultimo_evento              text,
  -- Leituras seguidas (histerese): disco acima do limite e antivírus desligado
  disco_altas                integer not null default 0,
  av_desligado               integer not null default 0,
  criado_em                  timestamptz not null default now(),
  atualizado_em              timestamptz not null default now()
);
create unique index if not exists uq_monitor_disp_node on public.monitor_dispositivos (empresa_id, node_id);
create unique index if not exists uq_monitor_disp_ativo on public.monitor_dispositivos (ativo_id) where ativo_id is not null;

create table if not exists public.monitor_eventos (
  id             text primary key default gen_random_uuid()::text,
  empresa_id     text not null default public.empresa_atual() references public.empresas (id),
  dispositivo_id text references public.monitor_dispositivos (id) on delete cascade,
  local_id       text references public.locais (id) on delete set null,
  tipo           text not null,
  detalhe        text,
  -- Descartado pelas regras (reinício, fora do expediente, férias, silêncio, queda geral)
  ignorado       boolean not null default false,
  em             timestamptz not null default now()
);
create index if not exists idx_monitor_eventos_empresa on public.monitor_eventos (empresa_id, em desc);
create index if not exists idx_monitor_eventos_disp on public.monitor_eventos (dispositivo_id, em desc);

create table if not exists public.monitor_alertas (
  id                   text primary key default gen_random_uuid()::text,
  empresa_id           text not null default public.empresa_atual() references public.empresas (id),
  dispositivo_id       text references public.monitor_dispositivos (id) on delete cascade,
  local_id             text references public.locais (id) on delete cascade,
  tipo                 text not null check (tipo in ('offline', 'queda_geral', 'instavel', 'sem_contato', 'disco', 'antivirus', 'windows', 'sem_ficha')),
  gravidade            text not null check (gravidade in ('critico', 'atencao', 'info')),
  status               text not null default 'aberto' check (status in ('aberto', 'fechado', 'silenciado')),
  titulo               text not null,
  detalhe              text,
  ocorrencias          integer not null default 1,
  ultima_ocorrencia_em timestamptz,
  aberto_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  fechado_em           timestamptz,
  fechado_manual       boolean not null default false,
  fechado_por          text references public.colaboradores (id) on delete set null,
  chamado_id           text references public.chamados (id) on delete set null,
  constraint chk_monitor_alerta_alvo check (dispositivo_id is not null or local_id is not null)
);
-- Um por vez: um só alerta aberto (ou silenciado) do mesmo tipo no mesmo equipamento/local
create unique index if not exists uq_monitor_alerta_aberto
  on public.monitor_alertas (empresa_id, tipo, coalesce(dispositivo_id, ''), coalesce(local_id, ''))
  where status <> 'fechado';
create index if not exists idx_monitor_alertas_empresa on public.monitor_alertas (empresa_id, status, aberto_em desc);

create table if not exists public.monitor_silencios (
  id             text primary key default gen_random_uuid()::text,
  empresa_id     text not null default public.empresa_atual() references public.empresas (id),
  dispositivo_id text references public.monitor_dispositivos (id) on delete cascade,
  local_id       text references public.locais (id) on delete cascade,
  ate            timestamptz not null,
  motivo         text,
  criado_por     text references public.colaboradores (id) on delete set null,
  criado_em      timestamptz not null default now(),
  constraint chk_monitor_silencio_alvo check ((dispositivo_id is null) <> (local_id is null))
);
create index if not exists idx_monitor_silencios_empresa on public.monitor_silencios (empresa_id, ate);

-- 2) RLS: isolamento por empresa + só a T.I. lê; ninguém grava direto (só pelas funções) -------------
do $$
declare t text;
begin
  foreach t in array array['monitor_config', 'monitor_dispositivos', 'monitor_eventos', 'monitor_alertas', 'monitor_silencios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists empresa_isolamento on public.%I', t);
    execute format('create policy empresa_isolamento on public.%I as restrictive for all to public '
                   'using (empresa_id = (select public.empresa_atual())) '
                   'with check (empresa_id = (select public.empresa_atual()))', t);
    execute format('drop trigger if exists aa_guarda_empresa on public.%I', t);
    execute format('create trigger aa_guarda_empresa before insert or update or delete on public.%I '
                   'for each row execute function public.guardar_empresa_linha()', t);
  end loop;
  -- A configuração (com o hash da chave) não é lida direto: a tela usa monitor_painel()
  foreach t in array array['monitor_dispositivos', 'monitor_eventos', 'monitor_alertas', 'monitor_silencios'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists monitor_ti_ler on public.%I', t);
    execute format('create policy monitor_ti_ler on public.%I for select to authenticated '
                   'using (coalesce(public.meu_papel(), '''') in (''ti_admin'', ''ti_suporte''))', t);
  end loop;
end $$;

-- 3) Apoio ------------------------------------------------------------------------------------------
create or replace function public.monitor_ts(p text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  return nullif(btrim(coalesce(p, '')), '')::timestamptz;
exception when others then
  return null;
end;
$$;

create or replace function public.monitor_num(p text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  return nullif(btrim(coalesce(p, '')), '')::numeric;
exception when others then
  return null;
end;
$$;

create or replace function public.monitor_no_expediente(p_cfg public.monitor_config, p_ts timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select extract(isodow from (p_ts at time zone p_cfg.fuso))::int = any (p_cfg.expediente_dias)
     and extract(hour from (p_ts at time zone p_cfg.fuso))::int >= p_cfg.expediente_inicio
     and extract(hour from (p_ts at time zone p_cfg.fuso))::int < p_cfg.expediente_fim
$$;

create or replace function public.monitor_inicio_expediente(p_cfg public.monitor_config, p_ts timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (date_trunc('day', p_ts at time zone p_cfg.fuso) + make_interval(hours => p_cfg.expediente_inicio)) at time zone p_cfg.fuso
$$;

-- Vigilância sugerida pela categoria: servidor/rede/firewall/NAS = sempre ligado;
-- impressão, salas e uso geral = expediente; o resto (notebook/desktop de pessoa) = pessoal
create or replace function public.monitor_vigilancia_sugerida(p_ativo text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
             when a.categoria = 'rede' then 'sempre_ligado'
             when a.categoria = 'hardware'
                  and (coalesce(a.custom_fields ->> 'tipoEquipamento', '') in ('Servidor', 'Storage / NAS')
                       or a.nome ~* '(servidor|server|\mnas\M)') then 'sempre_ligado'
             when a.categoria in ('impressao', 'audiovisual') or coalesce(a.uso_geral, false) then 'expediente'
             else 'pessoal'
           end
      from public.ativos a where a.id = p_ativo), 'pessoal')
$$;

create or replace function public.monitor_exigir_ti(p_so_admin boolean default false)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_so_admin and coalesce(public.meu_papel(), '') <> 'ti_admin' then
    raise exception 'Só o administrador da T.I. mexe nas configurações do monitoramento' using errcode = '42501';
  end if;
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Só a T.I. usa o monitoramento' using errcode = '42501';
  end if;
end;
$$;

-- Configuração da empresa (cria com os padrões na 1ª vez)
create or replace function public.monitor_config_da(p_empresa text)
returns public.monitor_config
language plpgsql
security definer
set search_path = ''
as $$
declare v public.monitor_config;
begin
  select * into v from public.monitor_config where empresa_id = p_empresa;
  if not found then
    insert into public.monitor_config (empresa_id) values (p_empresa) on conflict (empresa_id) do nothing;
    select * into v from public.monitor_config where empresa_id = p_empresa;
  end if;
  return v;
end;
$$;

-- Evento descartado pelas regras: grava uma vez por episódio (não enche a linha do tempo)
create or replace function public.monitor_registrar_ignorado(p_empresa text, p_disp text, p_local text, p_tipo text,
                                                           p_detalhe text, p_desde timestamptz, p_agora timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.monitor_eventos e
                  where e.empresa_id = p_empresa and e.tipo = p_tipo
                    and e.dispositivo_id is not distinct from p_disp and e.local_id is not distinct from p_local
                    and e.em >= p_desde) then
    insert into public.monitor_eventos (empresa_id, dispositivo_id, local_id, tipo, detalhe, ignorado, em)
    values (p_empresa, p_disp, p_local, p_tipo, p_detalhe, true, p_agora);
  end if;
end;
$$;

-- Nota interna no chamado (o chamado não é encerrado sozinho)
create or replace function public.monitor_nota_chamado(p_chamado text, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c     public.chamados%rowtype;
  v_autor public.colaboradores%rowtype;
begin
  select * into v_c from public.chamados where id = p_chamado;
  if not found or v_c.status in ('resolvido', 'cancelado') then
    return;
  end if;
  select * into v_autor from public.colaboradores where id = coalesce(v_c.tecnico_responsavel_id, v_c.solicitante_id);
  if not found then
    return;
  end if;
  insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna, empresa_id)
  values ('msg-mon-' || replace(gen_random_uuid()::text, '-', ''), p_chamado, v_autor.id, 'Monitoramento',
          coalesce(v_autor.role, 'ti_admin'), p_texto, true, v_c.empresa_id);
end;
$$;

-- Abre o chamado do alerta na Central (com o equipamento) e liga os dois
create or replace function public.monitor_criar_chamado(p_alerta text, p_autor text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_al    public.monitor_alertas%rowtype;
  v_sol   public.colaboradores%rowtype;
  v_setor text;
  v_ativo text;
  v_local text;
  v_id    text;
begin
  select * into v_al from public.monitor_alertas where id = p_alerta for update;
  if not found then
    raise exception 'Alerta não encontrado' using errcode = 'P0002';
  end if;
  if v_al.chamado_id is not null
     and exists (select 1 from public.chamados c where c.id = v_al.chamado_id and c.status not in ('resolvido', 'cancelado')) then
    return v_al.chamado_id;
  end if;
  -- Quem abre: quem clicou; no automático, o administrador da T.I. (senão o suporte)
  select * into v_sol from public.colaboradores c
   where c.empresa_id = v_al.empresa_id and c.status = 'ativo'
     and ((p_autor is not null and c.id = p_autor) or (p_autor is null and c.role in ('ti_admin', 'ti_suporte')))
   order by (c.role = 'ti_admin') desc, c.nome
   limit 1;
  if not found then
    return null;
  end if;
  select d.nome into v_setor from public.departamentos d where d.id = v_sol.setor_id;
  select x.ativo_id into v_ativo from public.monitor_dispositivos x where x.id = v_al.dispositivo_id;
  select l.nome into v_local from public.locais l where l.id = v_al.local_id;
  v_id := 'tkt-mon-' || replace(gen_random_uuid()::text, '-', '');
  insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id, solicitante_nome,
                               solicitante_email, solicitante_cargo, solicitante_setor_nome, ativo_id, empresa_id)
  values (v_id, '', left('Alerta: ' || v_al.titulo, 150),
          concat_ws(E'\n', coalesce(v_al.detalhe, v_al.titulo), case when v_local is not null then 'Local: ' || v_local end,
                    'Aberto pelo monitoramento em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') || '.'),
          'suporte',
          case when v_al.tipo in ('queda_geral', 'instavel') then 'Rede / VPN / Wi-Fi' else 'Hardware / Equipamento' end,
          case v_al.gravidade when 'critico' then 'critica' when 'atencao' then 'alta' else 'media' end,
          'aberto', v_sol.id, v_sol.nome, coalesce(v_sol.email, ''), coalesce(v_sol.cargo, ''), coalesce(v_setor, ''), v_ativo,
          v_al.empresa_id);
  update public.monitor_alertas set chamado_id = v_id, atualizado_em = now() where id = p_alerta;
  insert into public.monitor_eventos (empresa_id, dispositivo_id, local_id, tipo, detalhe)
  values (v_al.empresa_id, v_al.dispositivo_id, v_al.local_id, 'chamado_aberto', 'Chamado aberto: ' || v_al.titulo);
  return v_id;
end;
$$;

-- 4) Conexão e leituras que chegam do conector ------------------------------------------------------
create or replace function public.monitor_mudar_conexao(p_cfg public.monitor_config, p_node text, p_online boolean,
                                                      p_em timestamptz, p_contato timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v     public.monitor_dispositivos%rowtype;
  v_vig text;
  v_tol integer;
  v_min integer;
begin
  select * into v from public.monitor_dispositivos where empresa_id = p_cfg.empresa_id and node_id = p_node for update;
  if not found then
    return;
  end if;
  v_vig := coalesce(v.vigilancia, public.monitor_vigilancia_sugerida(v.ativo_id));
  if p_online then
    if v.online is false then
      v_min := case when v.offline_desde is not null then greatest(0, floor(extract(epoch from (p_em - v.offline_desde)) / 60))::int end;
      insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe, em)
      values (p_cfg.empresa_id, v.id, 'ligou', case when v_min is not null then 'Voltou após ' || v_min || ' min' end, p_em);
      -- Tolerância: voltou antes do prazo (reinício, atualização) = só histórico
      if v.offline_desde is not null and v_vig <> 'pessoal' then
        v_tol := case v_vig when 'sempre_ligado' then p_cfg.tol_sempre_min else p_cfg.tol_expediente_min end;
        if p_em - v.offline_desde < make_interval(mins => v_tol)
           and not exists (select 1 from public.monitor_alertas x
                            where x.dispositivo_id = v.id and x.tipo = 'offline' and x.status <> 'fechado') then
          insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe, ignorado, em)
          values (p_cfg.empresa_id, v.id, 'reinicio_ignorado',
                  'Voltou em ' || v_min || ' min (tolerância de ' || v_tol || ' min)', true, p_em);
        end if;
      end if;
    end if;
    update public.monitor_dispositivos
       set online = true, offline_desde = null,
           ultimo_contato = greatest(coalesce(ultimo_contato, p_em), p_em),
           ultimo_evento = case when v.online is false then 'ligou' else ultimo_evento end,
           atualizado_em = now()
     where id = v.id;
  else
    if v.online is true then
      insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe, ignorado, em)
      values (p_cfg.empresa_id, v.id, 'desligou',
              case when v_vig = 'pessoal' then 'Pessoal: desligar não gera alerta'
                   when v_vig = 'expediente' and not public.monitor_no_expediente(p_cfg, p_em) then 'Fora do expediente' end,
              v_vig = 'pessoal' or (v_vig = 'expediente' and not public.monitor_no_expediente(p_cfg, p_em)), p_em);
      update public.monitor_dispositivos
         set online = false, offline_desde = p_em, ultimo_evento = 'desligou',
             ultimo_contato = greatest(coalesce(ultimo_contato, p_em), p_em), atualizado_em = now()
       where id = v.id;
    elsif v.online is null then
      update public.monitor_dispositivos
         set online = false, offline_desde = coalesce(p_contato, p_em), ultimo_contato = coalesce(p_contato, ultimo_contato),
             atualizado_em = now()
       where id = v.id;
    end if;
  end if;
end;
$$;

create or replace function public.monitor_gravar_dispositivo(p_cfg public.monitor_config, d jsonb, p_leitura boolean, p_agora timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_node  text := left(btrim(coalesce(d ->> 'node_id', '')), 200);
  v_nome  text := nullif(left(btrim(coalesce(d ->> 'nome', '')), 200), '');
  v_host  text := nullif(left(btrim(coalesce(d ->> 'hostname', '')), 200), '');
  v       public.monitor_dispositivos%rowtype;
  v_pct   numeric;
  v_av    boolean;
  v_win   date;
  v_ativo text;
  v_n     integer;
begin
  if v_node = '' then
    return;
  end if;
  insert into public.monitor_dispositivos (empresa_id, node_id, nome, hostname)
  values (p_cfg.empresa_id, v_node, coalesce(v_nome, v_host, v_node), v_host)
  on conflict (empresa_id, node_id) do nothing;

  update public.monitor_dispositivos
     set nome = coalesce(v_nome, nome),
         hostname = coalesce(v_host, hostname),
         grupo = coalesce(nullif(left(btrim(coalesce(d ->> 'grupo', '')), 120), ''), grupo),
         so = coalesce(nullif(left(btrim(coalesce(d ->> 'so', '')), 200), ''), so),
         ip = coalesce(nullif(left(btrim(coalesce(d ->> 'ip', '')), 100), ''), ip),
         cpu = coalesce(nullif(left(btrim(coalesce(d ->> 'cpu', '')), 200), ''), cpu),
         ram_gb = coalesce(public.monitor_num(d ->> 'ram_gb'), ram_gb),
         atualizado_em = p_agora
   where empresa_id = p_cfg.empresa_id and node_id = v_node
  returning * into v;

  -- Leituras (só no retrato de 5 em 5 min): seguidas acima do limite contam para abrir
  if p_leitura then
    v_pct := public.monitor_num(d ->> 'disco_pct');
    if v_pct is not null then
      v_pct := least(greatest(v_pct, 0), 100);
      update public.monitor_dispositivos
         set disco_pct = v_pct, disco_altas = case when v_pct >= p_cfg.disco_abre_pct then disco_altas + 1 else 0 end
       where id = v.id;
    end if;
    if jsonb_typeof(d -> 'antivirus_ok') = 'boolean' then
      v_av := (d ->> 'antivirus_ok')::boolean;
      update public.monitor_dispositivos
         set antivirus_ok = v_av, av_desligado = case when v_av then 0 else av_desligado + 1 end
       where id = v.id;
    end if;
    v_win := public.monitor_ts(d ->> 'ultima_atualizacao_windows')::date;
    if v_win is not null then
      update public.monitor_dispositivos set ultima_atualizacao_windows = v_win where id = v.id;
    end if;
  end if;

  -- Vínculo automático: nome da máquina da ficha = hostname (ou nome) do agente, sem ambiguidade
  if v.ativo_id is null and not v.vinculo_manual then
    select min(a.id), count(*) into v_ativo, v_n
      from public.ativos a
     where a.empresa_id = p_cfg.empresa_id and a.status <> 'descartado'
       and btrim(coalesce(a.custom_fields ->> 'nomeMaquina', '')) <> ''
       and lower(btrim(a.custom_fields ->> 'nomeMaquina')) in (lower(coalesce(v_host, '')), lower(coalesce(v_nome, '')))
       and not exists (select 1 from public.monitor_dispositivos x where x.ativo_id = a.id);
    if v_n = 1 then
      update public.monitor_dispositivos set ativo_id = v_ativo where id = v.id;
      insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe, em)
      values (p_cfg.empresa_id, v.id, 'vinculado', 'Vinculado à ficha pelo nome da máquina', p_agora);
    end if;
  end if;

  if jsonb_typeof(d -> 'online') = 'boolean' then
    perform public.monitor_mudar_conexao(p_cfg, v_node, (d ->> 'online')::boolean, p_agora,
                                         least(public.monitor_ts(d ->> 'ultimo_contato'), p_agora));
  end if;
end;
$$;

-- 5) As regras ----------------------------------------------------------------------------------------
create or replace function public.monitor_avaliar(p_empresa text, p_agora timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg      public.monitor_config;
  v_noexp    boolean;
  v_ini      timestamptz;
  v_cands    jsonb;
  rc         record;
  ra         record;
  v_al       public.monitor_alertas%rowtype;
  v_id       text;
  v_abertos  integer := 0;
  v_fechados integer := 0;
begin
  select * into v_cfg from public.monitor_config where empresa_id = p_empresa;
  if not found then
    return jsonb_build_object('abertos', 0, 'fechados', 0);
  end if;
  perform set_config('app.empresa', p_empresa, true);
  perform pg_advisory_xact_lock(hashtext('monitor:' || p_empresa));
  v_noexp := public.monitor_no_expediente(v_cfg, p_agora);
  v_ini := public.monitor_inicio_expediente(v_cfg, p_agora);

  with base as (
    select d.id, d.nome, d.online, d.offline_desde, d.ultimo_contato, d.disco_pct, d.disco_altas, d.antivirus_ok,
           d.av_desligado, d.ultima_atualizacao_windows, d.ativo_id, a.local_id,
           coalesce(a.tag || ' · ' || a.nome, nullif(d.nome, ''), d.node_id) as rotulo,
           coalesce(d.vigilancia, public.monitor_vigilancia_sugerida(d.ativo_id)) as vig,
           (pc.id is not null and pc.status <> 'ativo') as ausente,
           exists (select 1 from public.monitor_silencios s
                    where s.empresa_id = p_empresa and s.ate > p_agora
                      and (s.dispositivo_id = d.id or (a.local_id is not null and s.local_id = a.local_id))) as silenciado
      from public.monitor_dispositivos d
      left join public.ativos a on a.id = d.ativo_id
      left join public.colaboradores pc on pc.id = a.custodiante_id
     where d.empresa_id = p_empresa
  ),
  -- Queda geral: conta só quem deveria estar ligado agora (sempre ligado; expediente no horário)
  elig as (
    select b.* from base b
     where b.local_id is not null and (b.vig = 'sempre_ligado' or (b.vig = 'expediente' and v_noexp))
  ),
  por_local as (
    select e.local_id, count(*) as n,
           count(*) filter (where e.online is false) as n_off,
           max(e.offline_desde) filter (where e.online is false
                                          and e.offline_desde <= p_agora - make_interval(mins => v_cfg.queda_espera_min)) as tmax,
           min(e.offline_desde) filter (where e.online is false) as desde
      from elig e
     group by e.local_id
  ),
  queda as (
    select p.*,
           (select count(*) from elig e
             where e.local_id = p.local_id and e.online is false
               and e.offline_desde between p.tmax - make_interval(mins => v_cfg.queda_janela_min) and p.tmax) as k,
           exists (select 1 from public.monitor_silencios s
                    where s.empresa_id = p_empresa and s.local_id = p.local_id and s.ate > p_agora) as silenciado,
           exists (select 1 from public.monitor_alertas x
                    where x.empresa_id = p_empresa and x.local_id = p.local_id and x.tipo = 'queda_geral'
                      and x.status <> 'fechado') as ja_aberto
      from por_local p
  ),
  queda_c as (
    select q.*,
           (q.n >= 3 and q.k >= 2 and q.k * 100 > v_cfg.queda_pct * q.n) as abre,
           (q.n >= 3 and q.n_off * 100 > v_cfg.queda_pct * q.n) as mantem
      from queda q
  ),
  suprime as (select q.local_id from queda_c q where q.mantem and (q.abre or q.ja_aberto)),
  cand as (
    select 'offline'::text as tipo, b.id as dispositivo_id, null::text as local_id, 'critico'::text as gravidade,
           b.rotulo || ' offline' as titulo,
           'Sempre ligado · sem resposta desde ' || to_char(b.offline_desde at time zone v_cfg.fuso, 'DD/MM HH24:MI') as detalhe,
           b.offline_desde as desde,
           (p_agora - b.offline_desde >= make_interval(mins => v_cfg.tol_sempre_min)) as abre,
           true as mantem, b.silenciado,
           coalesce(b.local_id in (select s.local_id from suprime s), false) as suprimido
      from base b
     where b.vig = 'sempre_ligado' and b.online is false and b.offline_desde is not null
    union all
    select 'offline', b.id, null, 'atencao', b.rotulo || ' offline',
           'Expediente · sem resposta desde ' || to_char(b.offline_desde at time zone v_cfg.fuso, 'DD/MM HH24:MI'),
           b.offline_desde,
           (v_noexp and p_agora - greatest(b.offline_desde, v_ini) >= make_interval(mins => v_cfg.tol_expediente_min)),
           true, b.silenciado, coalesce(b.local_id in (select s.local_id from suprime s), false)
      from base b
     where b.vig = 'expediente' and b.online is false and b.offline_desde is not null
    union all
    select case when b.ausente then 'ausente' else 'sem_contato' end, b.id, null, 'atencao', b.rotulo || ' sem contato',
           'Sem contato há ' || floor(extract(epoch from (p_agora - coalesce(b.ultimo_contato, b.offline_desde))) / 86400)::int || ' dias',
           coalesce(b.ultimo_contato, b.offline_desde), not b.ausente, not b.ausente, b.silenciado, false
      from base b
     where b.vig = 'pessoal' and b.online is false
       and coalesce(b.ultimo_contato, b.offline_desde) < p_agora - make_interval(days => v_cfg.sem_contato_dias)
    union all
    select 'instavel', b.id, null, 'atencao', b.rotulo || ' com conexão instável',
           i.n || ' quedas em ' || v_cfg.instavel_janela_min || ' min', i.ultima, true, true, b.silenciado,
           coalesce(b.local_id in (select s.local_id from suprime s), false)
      from base b
      cross join lateral (select count(*) as n, max(ev.em) as ultima
                            from public.monitor_eventos ev
                           where ev.dispositivo_id = b.id and ev.tipo = 'desligou'
                             and ev.em > p_agora - make_interval(mins => v_cfg.instavel_janela_min) and ev.em <= p_agora) i
     where b.vig <> 'pessoal' and i.n >= v_cfg.instavel_quedas
    union all
    select 'disco', b.id, null, 'atencao', b.rotulo || ' com disco ' || round(b.disco_pct) || '%',
           'Disco com ' || round(b.disco_pct) || '% de uso', null::timestamptz,
           b.disco_altas >= v_cfg.leituras_seguidas, b.disco_pct >= v_cfg.disco_fecha_pct, b.silenciado, false
      from base b
     where b.disco_pct is not null and (b.disco_altas >= v_cfg.leituras_seguidas or b.disco_pct >= v_cfg.disco_fecha_pct)
    union all
    select 'antivirus', b.id, null, 'atencao', b.rotulo || ' com antivírus desligado', 'Antivírus desligado ou desatualizado',
           null, b.av_desligado >= v_cfg.leituras_seguidas, coalesce(b.antivirus_ok, true) is false, b.silenciado, false
      from base b
     where b.av_desligado > 0 or b.antivirus_ok is false
    union all
    select 'windows', b.id, null, 'atencao', b.rotulo || ' sem atualização do Windows',
           'Última atualização em ' || to_char(b.ultima_atualizacao_windows, 'DD/MM/YYYY'), null, true, true, b.silenciado, false
      from base b
     where b.ultima_atualizacao_windows < (p_agora at time zone v_cfg.fuso)::date - v_cfg.windows_dias
    union all
    select 'sem_ficha', b.id, null, 'info', b.rotulo || ' sem ficha no Nexus', 'Vincule a um equipamento', null, true, true, false, false
      from base b
     where b.ativo_id is null
    union all
    select 'queda_geral', null, q.local_id, 'atencao', 'Queda geral em ' || l.nome,
           q.n_off || ' de ' || q.n || ' equipamentos offline', null::timestamptz, q.abre, q.mantem, q.silenciado, false
      from queda_c q
      join public.locais l on l.id = q.local_id
     where q.abre or q.mantem
  )
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_cands from cand x;

  -- a) Voltou ao normal: fecha sozinho e avisa no chamado (sem encerrar)
  for ra in
    select x.* from public.monitor_alertas x
     where x.empresa_id = p_empresa and x.status <> 'fechado'
       and not exists (select 1 from jsonb_to_recordset(v_cands) as k(tipo text, dispositivo_id text, local_id text, mantem boolean)
                        where k.tipo = x.tipo and k.mantem
                          and k.dispositivo_id is not distinct from x.dispositivo_id
                          and k.local_id is not distinct from x.local_id)
  loop
    update public.monitor_alertas set status = 'fechado', fechado_em = p_agora, atualizado_em = p_agora where id = ra.id;
    insert into public.monitor_eventos (empresa_id, dispositivo_id, local_id, tipo, detalhe, em)
    values (p_empresa, ra.dispositivo_id, ra.local_id, 'alerta_fechado', ra.titulo || ': voltou ao normal', p_agora);
    if ra.chamado_id is not null then
      perform public.monitor_nota_chamado(ra.chamado_id,
        'Monitoramento: ' || ra.titulo || ' — voltou ao normal em '
        || to_char(p_agora at time zone v_cfg.fuso, 'DD/MM HH24:MI') || '. Confira e encerre o chamado se estiver tudo certo.');
    end if;
    v_fechados := v_fechados + 1;
  end loop;

  -- b) Responsável de férias, afastado ou desligado: "sem contato" não conta (fica no histórico)
  for rc in
    select * from jsonb_to_recordset(v_cands) as k(tipo text, dispositivo_id text, desde timestamptz) where k.tipo = 'ausente'
  loop
    perform public.monitor_registrar_ignorado(p_empresa, rc.dispositivo_id, null, 'ausente_ignorado',
      'Sem contato, mas o responsável está de férias, afastado ou desligado', p_agora - interval '1 day', p_agora);
  end loop;

  -- c) Abre (ou soma ocorrência no que já está aberto)
  for rc in
    select * from jsonb_to_recordset(v_cands)
             as k(tipo text, dispositivo_id text, local_id text, gravidade text, titulo text, detalhe text, desde timestamptz,
                  abre boolean, mantem boolean, silenciado boolean, suprimido boolean)
     where k.abre and k.tipo <> 'ausente'
  loop
    select * into v_al from public.monitor_alertas x
     where x.empresa_id = p_empresa and x.tipo = rc.tipo and x.status <> 'fechado'
       and x.dispositivo_id is not distinct from rc.dispositivo_id and x.local_id is not distinct from rc.local_id;
    if found then
      update public.monitor_alertas
         set ocorrencias = ocorrencias + case when rc.desde is not null and rc.desde > coalesce(v_al.ultima_ocorrencia_em, v_al.aberto_em)
                                              then 1 else 0 end,
             ultima_ocorrencia_em = greatest(coalesce(v_al.ultima_ocorrencia_em, v_al.aberto_em), rc.desde),
             titulo = rc.titulo, detalhe = rc.detalhe,
             status = case when rc.silenciado then 'silenciado' else 'aberto' end,
             atualizado_em = p_agora
       where id = v_al.id;
      continue;
    end if;
    if rc.suprimido then
      perform public.monitor_registrar_ignorado(p_empresa, rc.dispositivo_id, null, 'suprimido_queda',
        'Offline junto com o local (queda geral)', coalesce(rc.desde, p_agora - interval '1 day'), p_agora);
      continue;
    end if;
    if rc.silenciado then
      perform public.monitor_registrar_ignorado(p_empresa, rc.dispositivo_id, rc.local_id, 'silenciado',
        rc.titulo || ' (silenciado)', coalesce(rc.desde, p_agora - interval '1 day'), p_agora);
      continue;
    end if;
    -- Fechado à mão neste episódio: não reabre
    if exists (select 1 from public.monitor_alertas x
                where x.empresa_id = p_empresa and x.tipo = rc.tipo and x.status = 'fechado' and x.fechado_manual
                  and x.dispositivo_id is not distinct from rc.dispositivo_id and x.local_id is not distinct from rc.local_id
                  and x.fechado_em >= coalesce(rc.desde, p_agora - interval '1 day')) then
      continue;
    end if;
    -- Um por vez: voltou a ocorrer com o chamado do alerta anterior ainda aberto = reabre o mesmo alerta
    select x.* into v_al from public.monitor_alertas x
      join public.chamados ch on ch.id = x.chamado_id and ch.status not in ('resolvido', 'cancelado')
     where x.empresa_id = p_empresa and x.tipo = rc.tipo and x.status = 'fechado' and not x.fechado_manual
       and x.dispositivo_id is not distinct from rc.dispositivo_id and x.local_id is not distinct from rc.local_id
     order by x.fechado_em desc
     limit 1;
    if found then
      update public.monitor_alertas
         set status = 'aberto', fechado_em = null, ocorrencias = ocorrencias + 1, ultima_ocorrencia_em = rc.desde,
             titulo = rc.titulo, detalhe = rc.detalhe, atualizado_em = p_agora
       where id = v_al.id;
      insert into public.monitor_eventos (empresa_id, dispositivo_id, local_id, tipo, detalhe, em)
      values (p_empresa, rc.dispositivo_id, rc.local_id, 'alerta_aberto', rc.titulo || ' (voltou a ocorrer)', p_agora);
      perform public.monitor_nota_chamado(v_al.chamado_id,
        'Monitoramento: ' || rc.titulo || ' — voltou a ocorrer em ' || to_char(p_agora at time zone v_cfg.fuso, 'DD/MM HH24:MI') || '.');
      v_abertos := v_abertos + 1;
      continue;
    end if;
    insert into public.monitor_alertas (empresa_id, dispositivo_id, local_id, tipo, gravidade, titulo, detalhe,
                                        ultima_ocorrencia_em, aberto_em, atualizado_em)
    values (p_empresa, rc.dispositivo_id, rc.local_id, rc.tipo, rc.gravidade, rc.titulo, rc.detalhe, rc.desde, p_agora, p_agora)
    returning id into v_id;
    insert into public.monitor_eventos (empresa_id, dispositivo_id, local_id, tipo, detalhe, em)
    values (p_empresa, rc.dispositivo_id, rc.local_id, 'alerta_aberto', rc.titulo, p_agora);
    v_abertos := v_abertos + 1;
    if rc.gravidade = 'critico' and v_cfg.critico_abre_chamado then
      perform public.monitor_criar_chamado(v_id, null);
    end if;
  end loop;

  -- d) Silêncio vencido: volta para a fila
  update public.monitor_alertas x
     set status = 'aberto', atualizado_em = p_agora
   where x.empresa_id = p_empresa and x.status = 'silenciado'
     and not exists (select 1 from public.monitor_silencios s
                      left join public.monitor_dispositivos d on d.id = x.dispositivo_id
                      left join public.ativos av on av.id = d.ativo_id
                     where s.empresa_id = p_empresa and s.ate > p_agora
                       and (s.dispositivo_id = x.dispositivo_id or s.local_id = coalesce(x.local_id, av.local_id)));

  -- e) Linha do tempo enxuta: 90 dias
  delete from public.monitor_eventos where empresa_id = p_empresa and em < p_agora - interval '90 days';

  return jsonb_build_object('abertos', v_abertos, 'fechados', v_fechados);
end;
$$;

-- Todas as empresas com conector (usado pelo agendamento)
create or replace function public.monitor_avaliar_todas()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  e text;
  n integer := 0;
begin
  for e in select c.empresa_id from public.monitor_config c where c.chave_hash is not null loop
    perform public.monitor_avaliar(e, now());
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- 6) Recebimento do conector (só a função de servidor, com a chave service_role) --------------------
create or replace function public.monitor_receber(p_chave text, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg   public.monitor_config;
  v_tipo  text := coalesce(p_dados ->> 'tipo', 'snapshot');
  v_agora timestamptz := now();
  v_disp  jsonb := coalesce(p_dados -> 'dispositivos', '[]'::jsonb);
  v_ev    jsonb := coalesce(p_dados -> 'eventos', '[]'::jsonb);
  d       jsonb;
  n       integer := 0;
begin
  if coalesce(length(p_chave), 0) < 20 then
    raise exception 'Chave do conector inválida' using errcode = '42501';
  end if;
  select * into v_cfg from public.monitor_config where chave_hash = encode(sha256(convert_to(p_chave, 'UTF8')), 'hex');
  if not found then
    raise exception 'Chave do conector inválida' using errcode = '42501';
  end if;
  if v_tipo not in ('snapshot', 'evento', 'batida') then
    raise exception 'Tipo de envio inválido' using errcode = '22023';
  end if;
  if jsonb_typeof(v_disp) <> 'array' or jsonb_typeof(v_ev) <> 'array'
     or jsonb_array_length(v_disp) > 5000 or jsonb_array_length(v_ev) > 5000 then
    raise exception 'Envio inválido (listas de no máximo 5000 itens)' using errcode = '22023';
  end if;
  perform set_config('app.empresa', v_cfg.empresa_id, true);
  perform pg_advisory_xact_lock(hashtext('monitor:' || v_cfg.empresa_id));
  update public.monitor_config set ultimo_recebimento = v_agora where empresa_id = v_cfg.empresa_id;
  for d in select value from jsonb_array_elements(v_disp) loop
    perform public.monitor_gravar_dispositivo(v_cfg, d, v_tipo = 'snapshot', v_agora);
    n := n + 1;
  end loop;
  for d in select value from jsonb_array_elements(v_ev) loop
    if (d ->> 'tipo') in ('conectou', 'desconectou') then
      perform public.monitor_mudar_conexao(v_cfg, left(coalesce(d ->> 'node_id', ''), 200), (d ->> 'tipo') = 'conectou',
                                           least(coalesce(public.monitor_ts(d ->> 'em'), v_agora), v_agora));
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'dispositivos', n) || public.monitor_avaliar(v_cfg.empresa_id, v_agora);
end;
$$;

-- 7) Funções da tela (T.I.) -----------------------------------------------------------------------------
create or replace function public.monitor_painel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emp text := public.empresa_atual();
  v_cfg public.monitor_config;
begin
  perform public.monitor_exigir_ti();
  select * into v_cfg from public.monitor_config where empresa_id = v_emp;
  return jsonb_build_object(
    'config', jsonb_build_object(
      'mesh_url', v_cfg.mesh_url, 'tem_chave', v_cfg.chave_hash is not null, 'chave_prefixo', v_cfg.chave_prefixo,
      'chave_gerada_em', v_cfg.chave_gerada_em, 'ultimo_recebimento', v_cfg.ultimo_recebimento,
      'tol_sempre_min', coalesce(v_cfg.tol_sempre_min, 10), 'tol_expediente_min', coalesce(v_cfg.tol_expediente_min, 30),
      'expediente_inicio', coalesce(v_cfg.expediente_inicio, 8), 'expediente_fim', coalesce(v_cfg.expediente_fim, 18),
      'expediente_dias', to_jsonb(coalesce(v_cfg.expediente_dias, '{1,2,3,4,5}'::integer[])),
      'sem_contato_dias', coalesce(v_cfg.sem_contato_dias, 15), 'queda_pct', coalesce(v_cfg.queda_pct, 30),
      'instavel_quedas', coalesce(v_cfg.instavel_quedas, 3), 'instavel_janela_min', coalesce(v_cfg.instavel_janela_min, 60),
      'disco_abre_pct', coalesce(v_cfg.disco_abre_pct, 90), 'disco_fecha_pct', coalesce(v_cfg.disco_fecha_pct, 85),
      'leituras_seguidas', coalesce(v_cfg.leituras_seguidas, 2), 'windows_dias', coalesce(v_cfg.windows_dias, 45),
      'critico_abre_chamado', coalesce(v_cfg.critico_abre_chamado, true)),
    'dispositivos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'node_id', d.node_id, 'nome', d.nome, 'hostname', d.hostname, 'grupo', d.grupo,
               'ativo_id', d.ativo_id, 'local_id', a.local_id,
               'vigilancia', coalesce(d.vigilancia, public.monitor_vigilancia_sugerida(d.ativo_id)),
               'vigilancia_manual', d.vigilancia is not null, 'so', d.so, 'ip', d.ip, 'cpu', d.cpu, 'ram_gb', d.ram_gb,
               'disco_pct', d.disco_pct, 'antivirus_ok', d.antivirus_ok, 'ultima_atualizacao_windows', d.ultima_atualizacao_windows,
               'online', d.online, 'ultimo_contato', d.ultimo_contato, 'offline_desde', d.offline_desde,
               'ultimo_evento', d.ultimo_evento) order by d.nome)
        from public.monitor_dispositivos d
        left join public.ativos a on a.id = d.ativo_id
       where d.empresa_id = v_emp), '[]'::jsonb),
    'alertas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'dispositivo_id', x.dispositivo_id, 'local_id', x.local_id, 'tipo', x.tipo, 'gravidade', x.gravidade,
               'status', x.status, 'titulo', x.titulo, 'detalhe', x.detalhe, 'ocorrencias', x.ocorrencias,
               'aberto_em', x.aberto_em, 'fechado_em', x.fechado_em, 'chamado_id', x.chamado_id) order by x.aberto_em desc)
        from public.monitor_alertas x
       where x.empresa_id = v_emp and (x.status <> 'fechado' or x.fechado_em > now() - interval '7 days')), '[]'::jsonb),
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'dispositivo_id', e.dispositivo_id, 'local_id', e.local_id, 'tipo', e.tipo,
                                          'detalhe', e.detalhe, 'ignorado', e.ignorado, 'em', e.em) order by e.em desc)
        from (select * from public.monitor_eventos e
               where e.empresa_id = v_emp and e.em > now() - interval '7 days'
               order by e.em desc limit 500) e), '[]'::jsonb),
    'silencios', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'dispositivo_id', s.dispositivo_id, 'local_id', s.local_id,
                                          'ate', s.ate, 'motivo', s.motivo) order by s.ate)
        from public.monitor_silencios s
       where s.empresa_id = v_emp and s.ate > now()), '[]'::jsonb),
    'ignorados_hoje', (
      select count(*) from public.monitor_eventos e
       where e.empresa_id = v_emp and e.ignorado
         and e.em >= (date_trunc('day', now() at time zone coalesce(v_cfg.fuso, 'America/Sao_Paulo'))
                      at time zone coalesce(v_cfg.fuso, 'America/Sao_Paulo'))));
end;
$$;

create or replace function public.monitor_salvar_config(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp text := public.empresa_atual();
  v_url text := nullif(btrim(coalesce(p ->> 'mesh_url', '')), '');
begin
  perform public.monitor_exigir_ti(true);
  if v_url is not null then
    v_url := regexp_replace(v_url, '/+$', '');
    if v_url !~* '^https://[^[:space:]/]+' then
      raise exception 'O endereço do MeshCentral precisa começar com https://' using errcode = '23514';
    end if;
  end if;
  perform public.monitor_config_da(v_emp);
  update public.monitor_config c
     set mesh_url = case when p ? 'mesh_url' then v_url else c.mesh_url end,
         tol_sempre_min = coalesce((p ->> 'tol_sempre_min')::int, c.tol_sempre_min),
         tol_expediente_min = coalesce((p ->> 'tol_expediente_min')::int, c.tol_expediente_min),
         expediente_inicio = coalesce((p ->> 'expediente_inicio')::int, c.expediente_inicio),
         expediente_fim = coalesce((p ->> 'expediente_fim')::int, c.expediente_fim),
         expediente_dias = coalesce((select array_agg(distinct v::int order by v::int) from jsonb_array_elements_text(
                                       case when jsonb_typeof(p -> 'expediente_dias') = 'array' then p -> 'expediente_dias' end) as v),
                                    c.expediente_dias),
         sem_contato_dias = coalesce((p ->> 'sem_contato_dias')::int, c.sem_contato_dias),
         queda_pct = coalesce((p ->> 'queda_pct')::int, c.queda_pct),
         instavel_quedas = coalesce((p ->> 'instavel_quedas')::int, c.instavel_quedas),
         instavel_janela_min = coalesce((p ->> 'instavel_janela_min')::int, c.instavel_janela_min),
         disco_abre_pct = coalesce((p ->> 'disco_abre_pct')::int, c.disco_abre_pct),
         disco_fecha_pct = coalesce((p ->> 'disco_fecha_pct')::int, c.disco_fecha_pct),
         leituras_seguidas = coalesce((p ->> 'leituras_seguidas')::int, c.leituras_seguidas),
         windows_dias = coalesce((p ->> 'windows_dias')::int, c.windows_dias),
         critico_abre_chamado = coalesce((p ->> 'critico_abre_chamado')::boolean, c.critico_abre_chamado),
         atualizado_em = now()
   where c.empresa_id = v_emp;
end;
$$;

-- Chave do conector: aparece uma vez; fica guardado só o hash (gerar de novo invalida a anterior)
create or replace function public.monitor_gerar_chave()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp   text := public.empresa_atual();
  v_chave text := 'nxm_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  perform public.monitor_exigir_ti(true);
  perform public.monitor_config_da(v_emp);
  update public.monitor_config
     set chave_hash = encode(sha256(convert_to(v_chave, 'UTF8')), 'hex'), chave_prefixo = left(v_chave, 10),
         chave_gerada_em = now(), atualizado_em = now()
   where empresa_id = v_emp;
  return v_chave;
end;
$$;

create or replace function public.monitor_vincular(p_dispositivo text, p_ativo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp  text := public.empresa_atual();
  v_nome text;
begin
  perform public.monitor_exigir_ti(true);
  if not exists (select 1 from public.monitor_dispositivos d where d.id = p_dispositivo and d.empresa_id = v_emp) then
    raise exception 'Dispositivo não encontrado nesta empresa' using errcode = 'P0002';
  end if;
  if p_ativo is not null then
    if not exists (select 1 from public.ativos a where a.id = p_ativo and a.empresa_id = v_emp) then
      raise exception 'Equipamento não encontrado nesta empresa' using errcode = '23514';
    end if;
    select d.nome into v_nome from public.monitor_dispositivos d where d.ativo_id = p_ativo and d.id <> p_dispositivo;
    if found then
      raise exception 'Este equipamento já está ligado ao dispositivo %', v_nome using errcode = '23505';
    end if;
  end if;
  update public.monitor_dispositivos set ativo_id = p_ativo, vinculo_manual = true, atualizado_em = now() where id = p_dispositivo;
  insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe)
  values (v_emp, p_dispositivo, 'vinculado', case when p_ativo is null then 'Vínculo com a ficha desfeito' else 'Vinculado à ficha' end);
  perform public.monitor_avaliar(v_emp, now());
end;
$$;

create or replace function public.monitor_trocar_vigilancia(p_dispositivo text, p_vigilancia text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_emp text := public.empresa_atual();
begin
  perform public.monitor_exigir_ti();
  if p_vigilancia is not null and p_vigilancia not in ('sempre_ligado', 'expediente', 'pessoal') then
    raise exception 'Vigilância inválida' using errcode = '23514';
  end if;
  update public.monitor_dispositivos set vigilancia = p_vigilancia, atualizado_em = now()
   where id = p_dispositivo and empresa_id = v_emp;
  if not found then
    raise exception 'Dispositivo não encontrado nesta empresa' using errcode = 'P0002';
  end if;
  insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe)
  values (v_emp, p_dispositivo, 'vigilancia', 'Vigilância: ' || coalesce(p_vigilancia, 'automática'));
  perform public.monitor_avaliar(v_emp, now());
end;
$$;

-- Silenciar um alerta (o equipamento ou o local dele), um equipamento ou um local
create or replace function public.monitor_silenciar(p_alerta text, p_dispositivo text, p_local text, p_ate timestamptz, p_motivo text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp  text := public.empresa_atual();
  v_disp text := p_dispositivo;
  v_loc  text := p_local;
  v_id   text;
begin
  perform public.monitor_exigir_ti();
  if p_ate is null or p_ate <= now() or p_ate > now() + interval '90 days' then
    raise exception 'Escolha até quando silenciar (no máximo 90 dias)' using errcode = '23514';
  end if;
  if p_alerta is not null then
    select x.dispositivo_id, x.local_id into v_disp, v_loc from public.monitor_alertas x where x.id = p_alerta and x.empresa_id = v_emp;
    if not found then
      raise exception 'Alerta não encontrado' using errcode = 'P0002';
    end if;
    if v_disp is not null then v_loc := null; end if;
  end if;
  if (v_disp is null) = (v_loc is null) then
    raise exception 'Escolha o equipamento ou o local' using errcode = '23514';
  end if;
  if v_disp is not null and not exists (select 1 from public.monitor_dispositivos d where d.id = v_disp and d.empresa_id = v_emp) then
    raise exception 'Dispositivo não encontrado nesta empresa' using errcode = 'P0002';
  end if;
  if v_loc is not null and not exists (select 1 from public.locais l where l.id = v_loc and l.empresa_id = v_emp) then
    raise exception 'Local não encontrado nesta empresa' using errcode = 'P0002';
  end if;
  insert into public.monitor_silencios (empresa_id, dispositivo_id, local_id, ate, motivo, criado_por)
  values (v_emp, v_disp, v_loc, p_ate, nullif(left(btrim(coalesce(p_motivo, '')), 200), ''), public.meu_colaborador_id())
  returning id into v_id;
  update public.monitor_alertas x set status = 'silenciado', atualizado_em = now()
   where x.empresa_id = v_emp and x.status = 'aberto'
     and (x.id = p_alerta or (v_disp is not null and x.dispositivo_id = v_disp) or (v_loc is not null and x.local_id = v_loc));
  insert into public.monitor_eventos (empresa_id, dispositivo_id, local_id, tipo, detalhe)
  values (v_emp, v_disp, v_loc, 'silencio', 'Silenciado até ' || to_char(p_ate at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')
                                             || coalesce(' · ' || nullif(btrim(coalesce(p_motivo, '')), ''), ''));
  return v_id;
end;
$$;

create or replace function public.monitor_remover_silencio(p_silencio text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_emp text := public.empresa_atual();
begin
  perform public.monitor_exigir_ti();
  update public.monitor_silencios set ate = now() where id = p_silencio and empresa_id = v_emp and ate > now();
  perform public.monitor_avaliar(v_emp, now());
end;
$$;

create or replace function public.monitor_virar_chamado(p_alerta text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp text := public.empresa_atual();
  v_id  text;
begin
  perform public.monitor_exigir_ti();
  if not exists (select 1 from public.monitor_alertas x where x.id = p_alerta and x.empresa_id = v_emp) then
    raise exception 'Alerta não encontrado' using errcode = 'P0002';
  end if;
  v_id := public.monitor_criar_chamado(p_alerta, public.meu_colaborador_id());
  if v_id is null then
    raise exception 'Não foi possível abrir o chamado' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

create or replace function public.monitor_fechar_alerta(p_alerta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp text := public.empresa_atual();
  v_al  public.monitor_alertas%rowtype;
begin
  perform public.monitor_exigir_ti();
  update public.monitor_alertas
     set status = 'fechado', fechado_em = now(), fechado_manual = true, fechado_por = public.meu_colaborador_id(), atualizado_em = now()
   where id = p_alerta and empresa_id = v_emp and status <> 'fechado'
  returning * into v_al;
  if not found then
    raise exception 'Alerta não encontrado ou já fechado' using errcode = 'P0002';
  end if;
  insert into public.monitor_eventos (empresa_id, dispositivo_id, local_id, tipo, detalhe)
  values (v_emp, v_al.dispositivo_id, v_al.local_id, 'alerta_fechado', v_al.titulo || ': fechado pela T.I.');
end;
$$;

-- 8) Permissões das funções ------------------------------------------------------------------------------
do $$
declare f text;
begin
  -- Internas: só o servidor (e as próprias funções)
  foreach f in array array[
    'public.monitor_ts(text)', 'public.monitor_num(text)',
    'public.monitor_no_expediente(public.monitor_config, timestamptz)',
    'public.monitor_inicio_expediente(public.monitor_config, timestamptz)',
    'public.monitor_vigilancia_sugerida(text)', 'public.monitor_config_da(text)',
    'public.monitor_registrar_ignorado(text, text, text, text, text, timestamptz, timestamptz)',
    'public.monitor_nota_chamado(text, text)', 'public.monitor_criar_chamado(text, text)',
    'public.monitor_mudar_conexao(public.monitor_config, text, boolean, timestamptz, timestamptz)',
    'public.monitor_gravar_dispositivo(public.monitor_config, jsonb, boolean, timestamptz)',
    'public.monitor_avaliar(text, timestamptz)', 'public.monitor_avaliar_todas()', 'public.monitor_receber(text, jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  -- Da tela (cada uma confere o papel)
  foreach f in array array[
    'public.monitor_exigir_ti(boolean)', 'public.monitor_painel()', 'public.monitor_salvar_config(jsonb)',
    'public.monitor_gerar_chave()', 'public.monitor_vincular(text, text)', 'public.monitor_trocar_vigilancia(text, text)',
    'public.monitor_silenciar(text, text, text, timestamptz, text)', 'public.monitor_remover_silencio(text)',
    'public.monitor_virar_chamado(text)', 'public.monitor_fechar_alerta(text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- 9) Agendamento a cada minuto (só se o pg_cron estiver ligado no projeto) ---------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $c$select cron.unschedule(jobid) from cron.job where jobname = 'monitor-avaliar'$c$;
    execute $c$select cron.schedule('monitor-avaliar', '* * * * *', 'select public.monitor_avaliar_todas()')$c$;
  end if;
end $$;
