-- Monitoramento ampliado (estilo N-central): hardware, segurança (BitLocker/antivírus), usuários logados,
-- programas instalados, atualizações do Windows e bateria de cada máquina.
-- O conector manda tudo num objeto "ampliado" dentro de cada dispositivo (compatível com o conector antigo:
-- sem esse objeto, nada muda). Regras novas: "BitLocker desligado" e "Bateria com saúde baixa" (com histerese);
-- a regra "Windows sem atualizar" passa a usar a data da última atualização instalada.
-- Reexecutável; sem remover dados.

-- 1) Colunas novas ----------------------------------------------------------------------------------
alter table public.monitor_config add column if not exists bateria_min_pct integer not null default 60 check (bateria_min_pct between 20 and 90);

alter table public.monitor_dispositivos add column if not exists hardware jsonb;
alter table public.monitor_dispositivos add column if not exists seguranca jsonb;
alter table public.monitor_dispositivos add column if not exists usuarios jsonb;
alter table public.monitor_dispositivos add column if not exists atualizacoes jsonb;
alter table public.monitor_dispositivos add column if not exists bateria_info jsonb;
alter table public.monitor_dispositivos add column if not exists tipo_equipamento text;
alter table public.monitor_dispositivos add column if not exists ligado_desde timestamptz;
alter table public.monitor_dispositivos add column if not exists usuario_atual text;
alter table public.monitor_dispositivos add column if not exists bitlocker_estado text check (bitlocker_estado is null or bitlocker_estado in ('protegido', 'desligado', 'suspenso'));
alter table public.monitor_dispositivos add column if not exists atualizacoes_pendentes integer check (atualizacoes_pendentes is null or atualizacoes_pendentes >= 0);
alter table public.monitor_dispositivos add column if not exists bateria_saude_pct numeric(5,1) check (bateria_saude_pct is null or bateria_saude_pct between 0 and 100);
alter table public.monitor_dispositivos add column if not exists bateria_carga_pct numeric(5,1) check (bateria_carga_pct is null or bateria_carga_pct between 0 and 100);
alter table public.monitor_dispositivos add column if not exists bl_desligado integer not null default 0;
alter table public.monitor_dispositivos add column if not exists bat_baixa integer not null default 0;
alter table public.monitor_dispositivos add column if not exists ampliado_em timestamptz;

alter table public.monitor_alertas drop constraint if exists monitor_alertas_tipo_check;
alter table public.monitor_alertas add constraint monitor_alertas_tipo_check
  check (tipo in ('offline', 'queda_geral', 'instavel', 'sem_contato', 'disco', 'memoria', 'antivirus', 'windows', 'sem_ficha', 'nome_repetido',
                  'bitlocker', 'bateria'));

-- 2) Programas instalados (uma linha por programa: dá para filtrar e exportar) -------------------------
create table if not exists public.monitor_programas (
  id             text primary key default gen_random_uuid()::text,
  empresa_id     text not null default public.empresa_atual() references public.empresas (id),
  dispositivo_id text not null references public.monitor_dispositivos (id) on delete cascade,
  nome           text not null check (btrim(nome) <> ''),
  versao         text,
  editor         text,
  instalado_em   date
);
create index if not exists idx_monitor_programas_disp on public.monitor_programas (dispositivo_id, nome);

do $$
declare t text := 'monitor_programas';
begin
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
  execute format('grant select on public.%I to authenticated', t);
  execute format('drop policy if exists monitor_ti_ler on public.%I', t);
  execute format('create policy monitor_ti_ler on public.%I for select to authenticated '
                 'using (coalesce(public.meu_papel(), '''') in (''ti_admin'', ''ti_suporte''))', t);
end $$;

-- 3) Apoio: nome sem acento/pontuação e vínculo do usuário logado com o colaborador -------------------
create or replace function public.monitor_norm_nome(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(lower(translate(coalesce(p, ''),
           'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
           'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')), '[^a-z0-9]', '', 'g')
$$;

-- Tipo da conta: "AzureAD\fulano" ou UPN (fulano@empresa) = Entra ID; "DOMINIO\fulano" = domínio;
-- "NOME-DA-MAQUINA\fulano" (ou sem prefixo) = local
create or replace function public.monitor_tipo_conta(p_conta text, p_host text default null)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when btrim(coalesce(p_conta, '')) = '' then null
    when lower(split_part(p_conta, '\', 1)) = 'azuread' and position('\' in p_conta) > 0 or position('@' in p_conta) > 0 then 'entra'
    when position('\' in p_conta) > 0 and lower(split_part(p_conta, '\', 1)) not in ('.', 'localhost', 'builtin')
         and lower(split_part(p_conta, '\', 1)) is distinct from lower(btrim(coalesce(p_host, ''))) then 'dominio'
    else 'local'
  end
$$;

-- Quem é a conta: acha o colaborador da empresa (pelo e-mail/UPN ou pelo nome) e diz se é o responsável da ficha
create or replace function public.monitor_vinculo_usuario(p_empresa text, p_conta text, p_custodiante text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_nome text := regexp_replace(split_part(coalesce(p_conta, ''), '@', 1), '^.*\\', '');
  v_nn   text;
  v_cid  text;
  v_cnome text;
  v_resp boolean := false;
begin
  if btrim(coalesce(p_conta, '')) = '' then
    return null;
  end if;
  v_nn := public.monitor_norm_nome(v_nome);
  if v_nn <> '' then
    select c.id, c.nome into v_cid, v_cnome
      from public.colaboradores c
     where c.empresa_id = p_empresa
       and (public.monitor_norm_nome(split_part(coalesce(c.email, ''), '@', 1)) = v_nn
            or (p_conta like '%@%' and lower(btrim(c.email)) = lower(btrim(p_conta)))
            or public.monitor_norm_nome(c.nome) = v_nn)
     order by (c.status = 'ativo') desc, c.nome
     limit 1;
  end if;
  v_resp := v_cid is not null and p_custodiante is not null and v_cid = p_custodiante;
  return jsonb_build_object(
    'vinculo', case when p_custodiante is null then 'sem_vinculo' when v_resp then 'responsavel' else 'outro' end,
    'colaborador_id', v_cid, 'colaborador_nome', v_cnome);
end;
$$;

-- 4) Gravação do que o conector manda em "ampliado" ---------------------------------------------------
create or replace function public.monitor_gravar_ampliado(p_cfg public.monitor_config, p_disp text, a jsonb, p_leitura boolean, p_agora timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hw    jsonb := case when jsonb_typeof(a -> 'hardware') = 'object' then a -> 'hardware' end;
  v_seg   jsonb := case when jsonb_typeof(a -> 'seguranca') = 'object' then a -> 'seguranca' end;
  v_usu   jsonb := case when jsonb_typeof(a -> 'usuarios') = 'object' then a -> 'usuarios' end;
  v_atu   jsonb := case when jsonb_typeof(a -> 'atualizacoes') = 'object' then a -> 'atualizacoes' end;
  v_bat   jsonb := case when jsonb_typeof(a -> 'bateria') = 'object' then a -> 'bateria' end;
  v_prog  jsonb := case when jsonb_typeof(a -> 'programas') = 'array' then a -> 'programas' end;
  v_bl    text;
  v_saude numeric;
  v_carga numeric;
  v_pend  numeric;
  v_win   date;
  v_tipo  text;
begin
  if coalesce(jsonb_typeof(a), '') <> 'object' then
    return;
  end if;

  -- BitLocker: o estado da máquina é o pior dos discos. A chave de recuperação NUNCA é guardada.
  if v_seg is not null and jsonb_typeof(v_seg -> 'bitlocker') = 'array' then
    v_seg := jsonb_set(v_seg, '{bitlocker}', coalesce((
      select jsonb_agg(x - 'chave' - 'chave_recuperacao' - 'recovery_key' - 'recoveryPassword' - 'senha')
        from jsonb_array_elements(v_seg -> 'bitlocker') x where jsonb_typeof(x) = 'object'), '[]'::jsonb));
    select case when bool_or(s.e = 'desligado') then 'desligado' when bool_or(s.e = 'suspenso') then 'suspenso'
                when bool_or(s.e = 'protegido') then 'protegido' end
      into v_bl
      from (select lower(x ->> 'estado') as e from jsonb_array_elements(v_seg -> 'bitlocker') x) s;
  end if;

  if v_bat is not null then
    v_saude := public.monitor_num(v_bat ->> 'saude_pct');
    v_carga := public.monitor_num(v_bat ->> 'carga_pct');
    if v_saude is not null then v_saude := least(greatest(v_saude, 0), 100); end if;
    if v_carga is not null then v_carga := least(greatest(v_carga, 0), 100); end if;
  end if;
  if v_atu is not null then
    v_pend := public.monitor_num(v_atu ->> 'pendentes');
    v_win := public.monitor_ts(v_atu ->> 'ultima_instalada')::date;
  end if;
  v_tipo := lower(nullif(btrim(coalesce(v_hw ->> 'tipo', '')), ''));
  if v_tipo is not null and v_tipo not in ('notebook', 'desktop', 'servidor', 'outro') then v_tipo := 'outro'; end if;

  update public.monitor_dispositivos
     set hardware = coalesce(v_hw, hardware),
         seguranca = coalesce(v_seg, seguranca),
         usuarios = coalesce(v_usu, usuarios),
         atualizacoes = coalesce(v_atu, atualizacoes),
         bateria_info = coalesce(v_bat, bateria_info),
         tipo_equipamento = coalesce(v_tipo, tipo_equipamento),
         ligado_desde = coalesce(public.monitor_ts(v_hw ->> 'ultimo_boot'), ligado_desde),
         usuario_atual = case when v_usu is not null then nullif(left(btrim(coalesce(v_usu ->> 'atual', '')), 200), '') else usuario_atual end,
         bitlocker_estado = coalesce(v_bl, bitlocker_estado),
         atualizacoes_pendentes = coalesce(least(floor(v_pend), 100000)::int, atualizacoes_pendentes),
         bateria_saude_pct = coalesce(v_saude, bateria_saude_pct),
         bateria_carga_pct = coalesce(v_carga, bateria_carga_pct),
         ultima_atualizacao_windows = coalesce(v_win, ultima_atualizacao_windows),
         -- Leituras seguidas (histerese) só no retrato completo
         bl_desligado = case when not p_leitura or v_bl is null then bl_desligado when v_bl = 'desligado' then bl_desligado + 1 else 0 end,
         bat_baixa = case when not p_leitura or v_saude is null then bat_baixa when v_saude < p_cfg.bateria_min_pct then bat_baixa + 1 else 0 end,
         ampliado_em = p_agora
   where id = p_disp;

  -- Programas: a lista nova substitui a anterior (no máximo 600)
  if v_prog is not null then
    delete from public.monitor_programas where dispositivo_id = p_disp;
    insert into public.monitor_programas (empresa_id, dispositivo_id, nome, versao, editor, instalado_em)
    select p_cfg.empresa_id, p_disp, left(btrim(x ->> 'nome'), 200), nullif(left(btrim(coalesce(x ->> 'versao', '')), 100), ''),
           nullif(left(btrim(coalesce(x ->> 'editor', '')), 150), ''), public.monitor_ts(x ->> 'instalado_em')::date
      from (select value as x from jsonb_array_elements(v_prog) limit 600) s
     where jsonb_typeof(x) = 'object' and btrim(coalesce(x ->> 'nome', '')) <> '';
  end if;
end;
$$;

-- 5) monitor_gravar_dispositivo (cópia de 20270114 + chamada da gravação ampliada) ----------------------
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
  v_ram   numeric;
  v_cpu   numeric;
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
         fabricante = coalesce(nullif(left(btrim(coalesce(d ->> 'fabricante', '')), 120), ''), fabricante),
         modelo = coalesce(nullif(left(btrim(coalesce(d ->> 'modelo', '')), 120), ''), modelo),
         serie = coalesce(nullif(left(btrim(coalesce(d ->> 'serie', '')), 120), ''), serie),
         mac = coalesce(nullif(left(btrim(coalesce(d ->> 'mac', '')), 40), ''), mac),
         bateria = case when jsonb_typeof(d -> 'bateria') = 'boolean' then (d ->> 'bateria')::boolean else bateria end,
         disco_gb = coalesce(case when public.monitor_num(d ->> 'disco_gb') between 0 and 1000000
                                  then public.monitor_num(d ->> 'disco_gb') end, disco_gb),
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
    -- Memória e CPU (o conector só manda quando o agente respondeu); memória alta conta leituras seguidas
    v_ram := public.monitor_num(d ->> 'memoria_pct');
    v_cpu := public.monitor_num(d ->> 'cpu_pct');
    if v_ram is not null or v_cpu is not null then
      -- greatest/least ignoram null: só limita o que veio
      if v_ram is not null then v_ram := least(greatest(v_ram, 0), 100); end if;
      if v_cpu is not null then v_cpu := least(greatest(v_cpu, 0), 100); end if;
      update public.monitor_dispositivos
         set ram_pct = coalesce(v_ram, ram_pct),
             ram_altas = case when v_ram is null then ram_altas when v_ram >= p_cfg.mem_abre_pct then ram_altas + 1 else 0 end,
             cpu_pct = coalesce(v_cpu, cpu_pct),
             uso_lido_em = p_agora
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

  -- Dados ampliados (hardware, segurança, usuários, programas, atualizações, bateria)
  perform public.monitor_gravar_ampliado(p_cfg, v.id, d -> 'ampliado', p_leitura, p_agora);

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

-- 6) Regras (cópia de 20270114 + BitLocker desligado e Bateria com saúde baixa)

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
           d.ram_pct, d.ram_altas, d.uso_lido_em,
           d.bl_desligado, d.bat_baixa, d.bitlocker_estado, d.bateria_saude_pct,
           -- Agente reinstalado com o antigo ainda respondendo: "nome repetido" (a T.I. decide)
           coalesce(nullif(g.nome, ''), g.node_id) as gemeo_nome,
           (g.id is not null and not public.monitor_pode_transferir(d.criado_em, g.online, g.offline_desde)) as repetido,
           coalesce(a.tag || ' · ' || a.nome, nullif(d.nome, ''), d.node_id) as rotulo,
           coalesce(d.vigilancia, public.monitor_vigilancia_sugerida(d.ativo_id)) as vig,
           (pc.id is not null and pc.status <> 'ativo') as ausente,
           exists (select 1 from public.monitor_silencios s
                    where s.empresa_id = p_empresa and s.ate > p_agora
                      and (s.dispositivo_id = d.id or (a.local_id is not null and s.local_id = a.local_id))) as silenciado
      from public.monitor_dispositivos d
      left join public.ativos a on a.id = d.ativo_id
      left join public.colaboradores pc on pc.id = a.custodiante_id
      left join lateral (select public.monitor_gemeo(d.id) as gid where d.ativo_id is null and not d.vinculo_manual) gm on true
      left join public.monitor_dispositivos g on g.id = gm.gid
     where d.empresa_id = p_empresa
       -- Substituído por um agente reinstalado: fora das regras
       and d.substituido_por is null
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
    select 'memoria', b.id, null, 'atencao', b.rotulo || ' com memória em ' || round(b.ram_pct) || '%',
           'Memória com ' || round(b.ram_pct) || '% de uso' || case when b.ram_altas > 1 then ' há ' || b.ram_altas || ' leituras seguidas' else '' end,
           null::timestamptz, b.ram_altas >= v_cfg.mem_leituras_seguidas, b.ram_pct >= v_cfg.mem_fecha_pct, b.silenciado, false
      from base b
     where b.ram_pct is not null and b.online is not false and b.uso_lido_em > p_agora - interval '30 minutes'
       and (b.ram_altas >= v_cfg.mem_leituras_seguidas or b.ram_pct >= v_cfg.mem_fecha_pct)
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
    select 'bitlocker', b.id, null, 'atencao', b.rotulo || ' sem BitLocker', 'Criptografia de disco (BitLocker) desligada',
           null::timestamptz, b.bl_desligado >= v_cfg.leituras_seguidas, coalesce(b.bitlocker_estado = 'desligado', false), b.silenciado, false
      from base b
     where b.bl_desligado > 0 or b.bitlocker_estado = 'desligado'
    union all
    select 'bateria', b.id, null, 'atencao', b.rotulo || ' com bateria fraca (' || round(b.bateria_saude_pct) || '%)',
           'Saúde da bateria em ' || round(b.bateria_saude_pct) || '% (limite ' || v_cfg.bateria_min_pct || '%)', null::timestamptz,
           b.bat_baixa >= v_cfg.leituras_seguidas, b.bateria_saude_pct < v_cfg.bateria_min_pct + 5, b.silenciado, false
      from base b
     where b.bateria_saude_pct is not null and (b.bat_baixa >= v_cfg.leituras_seguidas or b.bateria_saude_pct < v_cfg.bateria_min_pct + 5)    union all
    select 'sem_ficha', b.id, null, 'info', b.rotulo || ' sem ficha no Nexus', 'Vincule a um equipamento', null, true, true, false, false
      from base b
     where b.ativo_id is null and not b.repetido
    union all
    select 'nome_repetido', b.id, null, 'info', b.rotulo || ' com nome repetido',
           'Mesmo nome ou número de série de ' || b.gemeo_nome
           || ', que continua com a ficha e ainda responde. Veja qual dos dois fica com a ficha.',
           null, true, true, false, false
      from base b
     where b.repetido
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

-- 7) Telas: resumo para a lista e ficha completa da máquina --------------------------------------------
-- Empresas que a T.I. enxerga: a principal vê todas as ativas da conta; as outras, só a própria (igual ao painel da conta)
create or replace function public.monitor_empresas_visiveis()
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emp       text := public.empresa_atual();
  v_principal boolean;
  v_conta     text;
  v_emps      text[];
begin
  perform public.monitor_exigir_ti();
  select e.principal, e.conta_id into v_principal, v_conta from public.empresas e where e.id = v_emp;
  if coalesce(v_principal, false) then
    select array_agg(e.id order by e.id) into v_emps from public.empresas e where e.conta_id = v_conta and e.situacao = 'ativa';
  end if;
  v_emps := coalesce(v_emps, array[v_emp]);
  if not (v_emp = any (v_emps)) then
    v_emps := v_emps || v_emp;
  end if;
  return v_emps;
end;
$$;

create or replace function public.monitor_ampliado()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emps text[] := public.monitor_empresas_visiveis();
  v_cfg  public.monitor_config;
begin
  select * into v_cfg from public.monitor_config where empresa_id = public.empresa_atual();
  return jsonb_build_object(
    'config', jsonb_build_object('bateria_min_pct', coalesce(v_cfg.bateria_min_pct, 60), 'windows_dias', coalesce(v_cfg.windows_dias, 45)),
    'dispositivos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'tipo_equipamento', d.tipo_equipamento, 'ligado_desde', d.ligado_desde,
               'bitlocker_estado', d.bitlocker_estado, 'atualizacoes_pendentes', d.atualizacoes_pendentes,
               'bateria_saude_pct', d.bateria_saude_pct, 'bateria_carga_pct', d.bateria_carga_pct,
               'usuario_atual', d.usuario_atual, 'usuario_tipo', public.monitor_tipo_conta(d.usuario_atual, coalesce(d.hostname, d.nome)),
               'usuario_vinculo', public.monitor_vinculo_usuario(d.empresa_id, d.usuario_atual, a.custodiante_id),
               'ampliado_em', d.ampliado_em))
        from public.monitor_dispositivos d
        left join public.ativos a on a.id = d.ativo_id
       where d.empresa_id = any (v_emps) and d.substituido_por is null and d.ampliado_em is not null), '[]'::jsonb));
end;
$$;

create or replace function public.monitor_ficha(p_dispositivo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emps text[] := public.monitor_empresas_visiveis();
  d      public.monitor_dispositivos;
  v_cust text;
begin
  select * into d from public.monitor_dispositivos x where x.id = p_dispositivo and x.empresa_id = any (v_emps);
  if not found then
    raise exception 'Máquina não encontrada' using errcode = 'P0002';
  end if;
  select a.custodiante_id into v_cust from public.ativos a where a.id = d.ativo_id;
  return jsonb_build_object(
    'id', d.id, 'ampliado_em', d.ampliado_em, 'tipo_equipamento', d.tipo_equipamento, 'ligado_desde', d.ligado_desde,
    'hardware', coalesce(d.hardware, '{}'::jsonb), 'seguranca', coalesce(d.seguranca, '{}'::jsonb),
    'bitlocker_estado', d.bitlocker_estado, 'antivirus_ok', d.antivirus_ok,
    'atualizacoes', coalesce(d.atualizacoes, '{}'::jsonb), 'atualizacoes_pendentes', d.atualizacoes_pendentes,
    'ultima_atualizacao_windows', d.ultima_atualizacao_windows,
    'bateria', coalesce(d.bateria_info, '{}'::jsonb), 'bateria_saude_pct', d.bateria_saude_pct, 'bateria_carga_pct', d.bateria_carga_pct,
    'usuario_atual', d.usuario_atual,
    'usuarios', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'conta', u.conta, 'atual', u.atual, 'em', u.em, 'tipo', public.monitor_tipo_conta(u.conta, coalesce(d.hostname, d.nome)),
               'vinculo', public.monitor_vinculo_usuario(d.empresa_id, u.conta, v_cust)) order by u.atual desc, u.em desc nulls last), '[]'::jsonb)
        from (
          select btrim(d.usuario_atual) as conta, true as atual, null::text as em where btrim(coalesce(d.usuario_atual, '')) <> ''
          union all
          select left(btrim(x ->> 'conta'), 200), false, left(x ->> 'em', 40)
            from jsonb_array_elements(case when jsonb_typeof(d.usuarios -> 'ultimos') = 'array' then d.usuarios -> 'ultimos' else '[]'::jsonb end) x
           where jsonb_typeof(x) = 'object' and btrim(coalesce(x ->> 'conta', '')) <> ''
             and lower(btrim(x ->> 'conta')) is distinct from lower(btrim(coalesce(d.usuario_atual, '')))
        ) u),
    'programas', coalesce((
      select jsonb_agg(jsonb_build_object('nome', p.nome, 'versao', p.versao, 'editor', p.editor, 'instalado_em', p.instalado_em)
                       order by lower(p.nome))
        from public.monitor_programas p where p.dispositivo_id = d.id), '[]'::jsonb));
end;
$$;

-- 8) Configuração: acrescenta o limite de saúde da bateria (cópia de 20270115) --------------------------
create or replace function public.monitor_salvar_config(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp text := public.empresa_atual();
  v_url text := nullif(btrim(coalesce(p ->> 'mesh_url', '')), '');
  v_link text := nullif(btrim(coalesce(p ->> 'agente_link', '')), '');
begin
  perform public.monitor_exigir_ti(true);
  if v_url is not null then
    v_url := regexp_replace(v_url, '/+$', '');
    if v_url !~* '^https://[^[:space:]/]+' then
      raise exception 'O endereço do MeshCentral precisa começar com https://' using errcode = '23514';
    end if;
  end if;
  if v_link is not null and v_link !~* '^https?://[^[:space:]/]+[^[:space:]]*$' then
    raise exception 'O link de instalação do agente precisa começar com http:// ou https://' using errcode = '23514';
  end if;
  perform public.monitor_config_da(v_emp);
  update public.monitor_config c
     set mesh_url = case when p ? 'mesh_url' then v_url else c.mesh_url end,
         agente_link = case when p ? 'agente_link' then v_link else c.agente_link end,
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
         mem_abre_pct = coalesce((p ->> 'mem_abre_pct')::int, c.mem_abre_pct),
         mem_fecha_pct = coalesce((p ->> 'mem_fecha_pct')::int, c.mem_fecha_pct),
         mem_leituras_seguidas = coalesce((p ->> 'mem_leituras_seguidas')::int, c.mem_leituras_seguidas),
         windows_dias = coalesce((p ->> 'windows_dias')::int, c.windows_dias),
         bateria_min_pct = coalesce((p ->> 'bateria_min_pct')::int, c.bateria_min_pct),
         critico_abre_chamado = coalesce((p ->> 'critico_abre_chamado')::boolean, c.critico_abre_chamado),
         atualizado_em = now()
   where c.empresa_id = v_emp;
end;
$$;

-- 9) Permissões -------------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.monitor_norm_nome(text)', 'public.monitor_tipo_conta(text, text)', 'public.monitor_vinculo_usuario(text, text, text)',
    'public.monitor_gravar_ampliado(public.monitor_config, text, jsonb, boolean, timestamptz)',
    'public.monitor_gravar_dispositivo(public.monitor_config, jsonb, boolean, timestamptz)',
    'public.monitor_avaliar(text, timestamptz)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array[
    'public.monitor_empresas_visiveis()', 'public.monitor_ampliado()', 'public.monitor_ficha(text)',
    'public.monitor_salvar_config(jsonb)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
