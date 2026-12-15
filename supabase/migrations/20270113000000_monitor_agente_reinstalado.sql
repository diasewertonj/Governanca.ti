-- =============================================================================
-- 14/12 · Monitoramento: agente reinstalado (máquina formatada / container recriado)
-- -----------------------------------------------------------------------------
-- O MeshCentral cria um node novo com o mesmo nome. Antes o Nexus ficava com 2 dispositivos: o antigo
-- (offline, com a ficha) e o novo (online, "sem ficha"). Agora, a cada recebimento do conector:
-- 1. Dispositivo sem vínculo (e sem vínculo manual), online, com um "gêmeo" vinculado na mesma empresa:
--    mesmo número de série (preferência; só vale se a série for única — VM/container pode repetir a do
--    hospedeiro) ou, sem série decisiva, o mesmo nome da máquina (sem maiúsculas, sem espaços nas pontas).
-- 2. Gêmeo OFFLINE desde antes do novo aparecer (folga de 15 min) → o vínculo passa para o novo (solta o
--    antigo antes, por causa da unicidade do ativo_id); o antigo fica "substituído" (some das listas, dos
--    números e das regras); alertas abertos do antigo e o "sem ficha"/"nome repetido" do novo são fechados
--    com o motivo (o chamado ganha nota interna); vigilância e silêncios do antigo passam para o novo;
--    evento "agente reinstalado" na linha do tempo dos dois.
-- 3. Gêmeo ainda ONLINE (ou caiu bem depois do novo aparecer) → nada é transferido; alerta informativo
--    "nome repetido" no novo (um só; no lugar do "sem ficha") para a T.I. decidir.
-- Reexecutável; sem DROP de dados.
-- =============================================================================

-- 1) Substituído ---------------------------------------------------------------------------------------
alter table public.monitor_dispositivos add column if not exists substituido_por text
  references public.monitor_dispositivos (id) on delete set null;
alter table public.monitor_dispositivos add column if not exists substituido_em timestamptz;

alter table public.monitor_alertas drop constraint if exists monitor_alertas_tipo_check;
alter table public.monitor_alertas add constraint monitor_alertas_tipo_check
  check (tipo in ('offline', 'queda_geral', 'instavel', 'sem_contato', 'disco', 'antivirus', 'windows', 'sem_ficha', 'nome_repetido'));

-- 2) Apoio --------------------------------------------------------------------------------------------
-- Série que serve para identificar a máquina (descarta vazias, zeros e as genéricas de BIOS)
create or replace function public.monitor_serie_ok(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when s is null or length(s) < 4 or s ~ '^0+$'
                   or s ~ '^(none|null|unknown|default|n/?a|not specified|not applicable|to be filled|system serial|chassis serial|123456789)'
              then null else s end
    from (select nullif(lower(btrim(coalesce(p, ''))), '') as s) x
$$;

-- Nome da máquina para comparar: hostname (ou nome), sem maiúsculas e sem espaços nas pontas
create or replace function public.monitor_nome_maquina(p_host text, p_nome text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(lower(btrim(coalesce(nullif(btrim(coalesce(p_host, '')), ''), p_nome, ''))), '')
$$;

-- O antigo pode passar o vínculo: offline desde antes do novo aparecer (folga de 15 min)
create or replace function public.monitor_pode_transferir(p_novo_criado timestamptz, p_online boolean, p_offline timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_online is false and coalesce(p_offline, '-infinity'::timestamptz) <= p_novo_criado + interval '15 minutes', false)
$$;

-- O dispositivo vinculado (não substituído) da mesma empresa que é a mesma máquina deste
create or replace function public.monitor_gemeo(p_disp text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  n       public.monitor_dispositivos%rowtype;
  v_serie text;
  v_nome  text;
  v_id    text;
  v_k     integer;
begin
  select * into n from public.monitor_dispositivos where id = p_disp;
  if not found or n.substituido_por is not null then
    return null;
  end if;
  v_serie := public.monitor_serie_ok(n.serie);
  v_nome := public.monitor_nome_maquina(n.hostname, n.nome);
  -- a) Número de série, se só um outro dispositivo tiver a mesma
  if v_serie is not null then
    select min(o.id), count(*) into v_id, v_k
      from public.monitor_dispositivos o
     where o.empresa_id = n.empresa_id and o.id <> n.id and o.substituido_por is null
       and public.monitor_serie_ok(o.serie) = v_serie;
    if v_k = 1 then
      return (select o.id from public.monitor_dispositivos o where o.id = v_id and o.ativo_id is not null);
    end if;
  end if;
  -- b) Nome da máquina, sem série que contradiga
  if v_nome is null then
    return null;
  end if;
  select o.id into v_id
    from public.monitor_dispositivos o
   where o.empresa_id = n.empresa_id and o.id <> n.id and o.substituido_por is null and o.ativo_id is not null
     and public.monitor_nome_maquina(o.hostname, o.nome) = v_nome
     and (v_serie is null or public.monitor_serie_ok(o.serie) is null or public.monitor_serie_ok(o.serie) = v_serie)
   order by o.ultimo_contato desc nulls last, o.id
   limit 1;
  return v_id;
end;
$$;

-- 3) Transferência do vínculo (chamada no recebimento, depois de gravar dispositivos e eventos) ------------
create or replace function public.monitor_transferir_reinstalados(p_cfg public.monitor_config, p_agora timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n       public.monitor_dispositivos%rowtype;
  o       public.monitor_dispositivos%rowtype;
  ra      record;
  v_gid   text;
  v_ativo text;
  v_novo  text;
  v_velho text;
  v_total integer := 0;
begin
  for n in
    select * from public.monitor_dispositivos d
     where d.empresa_id = p_cfg.empresa_id and d.ativo_id is null and not d.vinculo_manual
       and d.substituido_por is null and d.online is true
     order by d.criado_em, d.id
  loop
    v_gid := public.monitor_gemeo(n.id);
    continue when v_gid is null;
    select * into o from public.monitor_dispositivos where id = v_gid for update;
    continue when o.ativo_id is null or not public.monitor_pode_transferir(n.criado_em, o.online, o.offline_desde);
    v_ativo := o.ativo_id;
    v_novo := coalesce(nullif(n.nome, ''), n.node_id);
    v_velho := coalesce(nullif(o.nome, ''), o.node_id);
    -- Unicidade do ativo_id: solta o antigo antes de ligar o novo
    update public.monitor_dispositivos
       set ativo_id = null, substituido_por = n.id, substituido_em = p_agora, atualizado_em = p_agora
     where id = o.id;
    update public.monitor_dispositivos
       set ativo_id = v_ativo, vigilancia = coalesce(vigilancia, o.vigilancia), vinculo_manual = o.vinculo_manual,
           atualizado_em = p_agora
     where id = n.id;
    -- Silêncios do antigo valem para o novo
    insert into public.monitor_silencios (empresa_id, dispositivo_id, ate, motivo, criado_por)
    select s.empresa_id, n.id, s.ate, s.motivo, s.criado_por
      from public.monitor_silencios s
     where s.dispositivo_id = o.id and s.ate > p_agora;
    -- Fecha os alertas do antigo e o "sem ficha"/"nome repetido" do novo, com o motivo
    for ra in
      select * from public.monitor_alertas x
       where x.status <> 'fechado'
         and (x.dispositivo_id = o.id or (x.dispositivo_id = n.id and x.tipo in ('sem_ficha', 'nome_repetido')))
    loop
      update public.monitor_alertas
         set status = 'fechado', fechado_em = p_agora, atualizado_em = p_agora,
             detalhe = concat_ws(' · ', detalhe, 'Fechado: agente reinstalado, vínculo transferido para ' || v_novo)
       where id = ra.id;
      insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe, em)
      values (p_cfg.empresa_id, ra.dispositivo_id, 'alerta_fechado', ra.titulo || ': agente reinstalado', p_agora);
      if ra.chamado_id is not null then
        perform public.monitor_nota_chamado(ra.chamado_id,
          'Monitoramento: ' || ra.titulo || ' — o agente foi reinstalado e o equipamento voltou a responder como '
          || v_novo || '. Confira e encerre o chamado se estiver tudo certo.');
      end if;
    end loop;
    insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe, em)
    values (p_cfg.empresa_id, n.id, 'reinstalado', 'Agente reinstalado: vínculo transferido de ' || v_velho, p_agora),
           (p_cfg.empresa_id, o.id, 'reinstalado', 'Agente reinstalado: vínculo transferido para ' || v_novo, p_agora);
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

-- 4) Regras: substituído fica de fora; "nome repetido" quando o antigo ainda responde (cópia de 20270111 + ajustes)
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

-- 5) Recebimento: transfere o vínculo dos reinstalados antes de avaliar (cópia de 20270111 + ajuste)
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
  r       integer := 0;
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
  -- Agente reinstalado (node novo, mesmo equipamento): passa o vínculo do antigo offline para o novo
  r := public.monitor_transferir_reinstalados(v_cfg, v_agora);
  return jsonb_build_object('ok', true, 'dispositivos', n, 'reinstalados', r) || public.monitor_avaliar(v_cfg.empresa_id, v_agora);
end;
$$;

-- 6) Retratos da tela: sem os substituídos (cópias de 20270111 / 20270112 + ajustes)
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
      'leituras_seguidas', coalesce(v_cfg.leituras_seguidas, 2), 'windows_dias', coalesce(v_cfg.windows_dias, 45),
      'critico_abre_chamado', coalesce(v_cfg.critico_abre_chamado, true)),
    'dispositivos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'empresa_id', d.empresa_id, 'node_id', d.node_id, 'nome', d.nome, 'hostname', d.hostname,
               'grupo', d.grupo, 'ativo_id', d.ativo_id, 'local_id', a.local_id,
               'vigilancia', coalesce(d.vigilancia, public.monitor_vigilancia_sugerida(d.ativo_id)),
               'vigilancia_manual', d.vigilancia is not null, 'so', d.so, 'ip', d.ip, 'cpu', d.cpu, 'ram_gb', d.ram_gb,
               'disco_pct', d.disco_pct, 'antivirus_ok', d.antivirus_ok, 'ultima_atualizacao_windows', d.ultima_atualizacao_windows,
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

-- 7) Permissões: as novas são internas (só o servidor e as próprias funções) ---------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.monitor_serie_ok(text)', 'public.monitor_nome_maquina(text, text)',
    'public.monitor_pode_transferir(timestamptz, boolean, timestamptz)', 'public.monitor_gemeo(text)',
    'public.monitor_transferir_reinstalados(public.monitor_config, timestamptz)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
