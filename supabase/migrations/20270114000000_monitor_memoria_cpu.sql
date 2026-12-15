-- Monitoramento: uso de memória (RAM) e CPU das máquinas + alerta "Memória alta".
-- O conector pede o uso atual ao agente do MeshCentral a cada retrato (5 min) e manda memoria_pct / cpu_pct.
-- Memória alta: abre com >= mem_abre_pct em mem_leituras_seguidas leituras seguidas (pico isolado não abre);
-- fecha ao cair abaixo de mem_fecha_pct. Leitura com mais de 30 min (agente mudo/offline) não conta e fecha o alerta.
-- Reexecutável; sem remover dados.

alter table public.monitor_config add column if not exists mem_abre_pct integer not null default 90 check (mem_abre_pct between 50 and 100);
alter table public.monitor_config add column if not exists mem_fecha_pct integer not null default 80 check (mem_fecha_pct between 40 and 100);
alter table public.monitor_config add column if not exists mem_leituras_seguidas integer not null default 3 check (mem_leituras_seguidas between 1 and 10);
alter table public.monitor_config drop constraint if exists chk_monitor_mem;
alter table public.monitor_config add constraint chk_monitor_mem check (mem_fecha_pct < mem_abre_pct);

alter table public.monitor_dispositivos add column if not exists ram_pct numeric(5,1) check (ram_pct is null or ram_pct between 0 and 100);
alter table public.monitor_dispositivos add column if not exists cpu_pct numeric(5,1) check (cpu_pct is null or cpu_pct between 0 and 100);
alter table public.monitor_dispositivos add column if not exists ram_altas integer not null default 0;
alter table public.monitor_dispositivos add column if not exists uso_lido_em timestamptz;

alter table public.monitor_alertas drop constraint if exists monitor_alertas_tipo_check;
alter table public.monitor_alertas add constraint monitor_alertas_tipo_check
  check (tipo in ('offline', 'queda_geral', 'instavel', 'sem_contato', 'disco', 'memoria', 'antivirus', 'windows', 'sem_ficha', 'nome_repetido'));

-- Gravação das leituras (cópia de 20270112 + memória/CPU)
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

-- Regras (cópia de 20270113 + regra "memoria")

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

-- Telas e configuração (cópias de 20270113 / 20270111 + campos novos)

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
      'mem_abre_pct', coalesce(v_cfg.mem_abre_pct, 90), 'mem_fecha_pct', coalesce(v_cfg.mem_fecha_pct, 80),
      'mem_leituras_seguidas', coalesce(v_cfg.mem_leituras_seguidas, 3), 'leituras_seguidas', coalesce(v_cfg.leituras_seguidas, 2), 'windows_dias', coalesce(v_cfg.windows_dias, 45),
      'critico_abre_chamado', coalesce(v_cfg.critico_abre_chamado, true)),
    'dispositivos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'node_id', d.node_id, 'nome', d.nome, 'hostname', d.hostname, 'grupo', d.grupo,
               'ativo_id', d.ativo_id, 'local_id', a.local_id,
               'vigilancia', coalesce(d.vigilancia, public.monitor_vigilancia_sugerida(d.ativo_id)),
               'vigilancia_manual', d.vigilancia is not null, 'so', d.so, 'ip', d.ip, 'cpu', d.cpu, 'ram_gb', d.ram_gb,
               'disco_pct', d.disco_pct, 'ram_pct', d.ram_pct, 'cpu_pct', d.cpu_pct, 'uso_lido_em', d.uso_lido_em, 'antivirus_ok', d.antivirus_ok, 'ultima_atualizacao_windows', d.ultima_atualizacao_windows,
               'online', d.online, 'ultimo_contato', d.ultimo_contato, 'offline_desde', d.offline_desde,
               'ultimo_evento', d.ultimo_evento) order by d.nome)
        from public.monitor_dispositivos d
        left join public.ativos a on a.id = d.ativo_id
       where d.empresa_id = v_emp and d.substituido_por is null), '[]'::jsonb),
    'alertas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'dispositivo_id', x.dispositivo_id, 'local_id', x.local_id, 'tipo', x.tipo, 'gravidade', x.gravidade,
               'status', x.status, 'titulo', x.titulo, 'detalhe', x.detalhe, 'ocorrencias', x.ocorrencias,
               'aberto_em', x.aberto_em, 'fechado_em', x.fechado_em, 'chamado_id', x.chamado_id) order by x.aberto_em desc)
        from public.monitor_alertas x
       where x.empresa_id = v_emp and (x.status <> 'fechado' or x.fechado_em > now() - interval '7 days')
         and not exists (select 1 from public.monitor_dispositivos sd where sd.id = x.dispositivo_id and sd.substituido_por is not null)), '[]'::jsonb),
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

create or replace function public.monitor_painel_conta()
returns jsonb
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
  v_cfg       public.monitor_config;
begin
  perform public.monitor_exigir_ti();
  select e.principal, e.conta_id into v_principal, v_conta from public.empresas e where e.id = v_emp;
  -- Na principal: todas as empresas ativas da conta; nas outras, só a ativa
  if coalesce(v_principal, false) then
    select array_agg(e.id order by e.id) into v_emps from public.empresas e where e.conta_id = v_conta and e.situacao = 'ativa';
  end if;
  v_emps := coalesce(v_emps, array[v_emp]);
  if not (v_emp = any (v_emps)) then
    v_emps := v_emps || v_emp;
  end if;
  select * into v_cfg from public.monitor_config where empresa_id = v_emp;
  return jsonb_build_object(
    'empresa_atual', v_emp,
    'principal', coalesce(v_principal, false),
    'empresas', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'mesh_url', c.mesh_url,
                                          'tem_chave', c.chave_hash is not null) order by e.id <> v_emp, e.nome)
        from public.empresas e
        left join public.monitor_config c on c.empresa_id = e.id
       where e.id = any (v_emps)), '[]'::jsonb),
    'config', jsonb_build_object(
      'mesh_url', v_cfg.mesh_url, 'tem_chave', v_cfg.chave_hash is not null, 'chave_prefixo', v_cfg.chave_prefixo,
      'chave_gerada_em', v_cfg.chave_gerada_em, 'ultimo_recebimento', v_cfg.ultimo_recebimento,
      'tol_sempre_min', coalesce(v_cfg.tol_sempre_min, 10), 'tol_expediente_min', coalesce(v_cfg.tol_expediente_min, 30),
      'expediente_inicio', coalesce(v_cfg.expediente_inicio, 8), 'expediente_fim', coalesce(v_cfg.expediente_fim, 18),
      'expediente_dias', to_jsonb(coalesce(v_cfg.expediente_dias, '{1,2,3,4,5}'::integer[])),
      'sem_contato_dias', coalesce(v_cfg.sem_contato_dias, 15), 'queda_pct', coalesce(v_cfg.queda_pct, 30),
      'instavel_quedas', coalesce(v_cfg.instavel_quedas, 3), 'instavel_janela_min', coalesce(v_cfg.instavel_janela_min, 60),
      'disco_abre_pct', coalesce(v_cfg.disco_abre_pct, 90), 'disco_fecha_pct', coalesce(v_cfg.disco_fecha_pct, 85),
      'mem_abre_pct', coalesce(v_cfg.mem_abre_pct, 90), 'mem_fecha_pct', coalesce(v_cfg.mem_fecha_pct, 80),
      'mem_leituras_seguidas', coalesce(v_cfg.mem_leituras_seguidas, 3), 'leituras_seguidas', coalesce(v_cfg.leituras_seguidas, 2), 'windows_dias', coalesce(v_cfg.windows_dias, 45),
      'critico_abre_chamado', coalesce(v_cfg.critico_abre_chamado, true)),
    'dispositivos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'empresa_id', d.empresa_id, 'node_id', d.node_id, 'nome', d.nome, 'hostname', d.hostname,
               'grupo', d.grupo, 'ativo_id', d.ativo_id, 'local_id', a.local_id,
               'vigilancia', coalesce(d.vigilancia, public.monitor_vigilancia_sugerida(d.ativo_id)),
               'vigilancia_manual', d.vigilancia is not null, 'so', d.so, 'ip', d.ip, 'cpu', d.cpu, 'ram_gb', d.ram_gb,
               'disco_pct', d.disco_pct, 'ram_pct', d.ram_pct, 'cpu_pct', d.cpu_pct, 'uso_lido_em', d.uso_lido_em, 'antivirus_ok', d.antivirus_ok, 'ultima_atualizacao_windows', d.ultima_atualizacao_windows,
               'online', d.online, 'ultimo_contato', d.ultimo_contato, 'offline_desde', d.offline_desde,
               'ultimo_evento', d.ultimo_evento,
               'fabricante', d.fabricante, 'modelo', d.modelo, 'serie', d.serie, 'mac', d.mac, 'bateria', d.bateria,
               'disco_gb', d.disco_gb,
               'ativo_tag', a.tag, 'ativo_nome', a.nome, 'pessoa', pc.nome, 'setor', dp.nome,
               'local_nome', coalesce(l.nome, nullif(a.localizacao_fisica, '')),
               'responsavel_ausente', pc.id is not null and pc.status <> 'ativo') order by d.online desc nulls last, d.nome)
        from public.monitor_dispositivos d
        left join public.ativos a on a.id = d.ativo_id
        left join public.colaboradores pc on pc.id = a.custodiante_id
        left join public.departamentos dp on dp.id = coalesce(pc.setor_id, a.setor_id)
        left join public.locais l on l.id = a.local_id
       where d.empresa_id = any (v_emps) and d.substituido_por is null), '[]'::jsonb),
    'alertas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'empresa_id', x.empresa_id, 'dispositivo_id', x.dispositivo_id, 'local_id', x.local_id,
               'local_nome', l.nome, 'tipo', x.tipo, 'gravidade', x.gravidade,
               'status', x.status, 'titulo', x.titulo, 'detalhe', x.detalhe, 'ocorrencias', x.ocorrencias,
               'aberto_em', x.aberto_em, 'fechado_em', x.fechado_em, 'chamado_id', x.chamado_id) order by x.aberto_em desc)
        from public.monitor_alertas x
        left join public.locais l on l.id = x.local_id
       where x.empresa_id = any (v_emps) and (x.status <> 'fechado' or x.fechado_em > now() - interval '7 days')
         and not exists (select 1 from public.monitor_dispositivos sd where sd.id = x.dispositivo_id and sd.substituido_por is not null)), '[]'::jsonb),
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'empresa_id', e.empresa_id, 'dispositivo_id', e.dispositivo_id,
                                          'local_id', e.local_id, 'tipo', e.tipo, 'detalhe', e.detalhe,
                                          'ignorado', e.ignorado, 'em', e.em) order by e.em desc)
        from (select * from public.monitor_eventos e
               where e.empresa_id = any (v_emps) and e.em > now() - interval '7 days'
               order by e.em desc limit 1000) e), '[]'::jsonb),
    'silencios', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'empresa_id', s.empresa_id, 'dispositivo_id', s.dispositivo_id,
                                          'local_id', s.local_id, 'ate', s.ate, 'motivo', s.motivo) order by s.ate)
        from public.monitor_silencios s
       where s.empresa_id = any (v_emps) and s.ate > now()), '[]'::jsonb),
    'ignorados_hoje', (
      select count(*) from public.monitor_eventos e
       where e.empresa_id = any (v_emps) and e.ignorado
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
         mem_abre_pct = coalesce((p ->> 'mem_abre_pct')::int, c.mem_abre_pct),
         mem_fecha_pct = coalesce((p ->> 'mem_fecha_pct')::int, c.mem_fecha_pct),
         mem_leituras_seguidas = coalesce((p ->> 'mem_leituras_seguidas')::int, c.mem_leituras_seguidas),
         windows_dias = coalesce((p ->> 'windows_dias')::int, c.windows_dias),
         critico_abre_chamado = coalesce((p ->> 'critico_abre_chamado')::boolean, c.critico_abre_chamado),
         atualizado_em = now()
   where c.empresa_id = v_emp;
end;
$$;

-- Mesmas permissões das demais funções
revoke all on function public.monitor_gravar_dispositivo(public.monitor_config, jsonb, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.monitor_gravar_dispositivo(public.monitor_config, jsonb, boolean, timestamptz) to service_role;
revoke all on function public.monitor_avaliar(text, timestamptz) from public, anon, authenticated;
grant execute on function public.monitor_avaliar(text, timestamptz) to service_role;
revoke all on function public.monitor_painel(), public.monitor_painel_conta(), public.monitor_salvar_config(jsonb) from public, anon;
grant execute on function public.monitor_painel(), public.monitor_painel_conta(), public.monitor_salvar_config(jsonb) to authenticated, service_role;