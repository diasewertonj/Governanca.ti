-- =============================================================================
-- 14/12 · Monitoramento: menu próprio, dados da máquina e visão da conta (MSP)
-- -----------------------------------------------------------------------------
-- 1. monitor_dispositivos ganha os dados que o agente já informa para cadastrar a máquina:
--    fabricante, modelo, número de série, MAC, bateria (notebook) e tamanho do disco.
--    monitor_gravar_dispositivo passa a gravá-los (só quando vierem; não apaga o que já tem).
-- 2. monitor_painel_conta(): o retrato da tela Monitoramento. Na empresa PRINCIPAL da conta, a T.I.
--    dela (ti_admin/ti_suporte) vê as máquinas de todas as empresas ativas da conta (principal +
--    gerenciadas); em qualquer outra empresa, só as da empresa ativa. Leitura apenas: as ações
--    continuam nas funções de sempre, que valem só na empresa ativa.
-- 3. monitor_vincular_ficha_nova(): "Criar equipamento com esses dados" — liga o dispositivo sem ficha
--    à ficha recém-criada com os dados dele (nome da máquina ou número de série iguais). Vale para
--    ti_admin e ti_suporte (o suporte também cadastra equipamentos); o vínculo livre segue só do admin.
-- Reexecutável; sem DROP.
-- =============================================================================

-- 1) Dados da máquina ---------------------------------------------------------------------------------
alter table public.monitor_dispositivos add column if not exists fabricante text;
alter table public.monitor_dispositivos add column if not exists modelo text;
alter table public.monitor_dispositivos add column if not exists serie text;
alter table public.monitor_dispositivos add column if not exists mac text;
alter table public.monitor_dispositivos add column if not exists bateria boolean;
alter table public.monitor_dispositivos add column if not exists disco_gb numeric(10,1);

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

-- 2) Retrato da tela Monitoramento (empresa ativa; na principal, a conta inteira) ------------------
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
       where d.empresa_id = any (v_emps)), '[]'::jsonb),
    'alertas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'empresa_id', x.empresa_id, 'dispositivo_id', x.dispositivo_id, 'local_id', x.local_id,
               'local_nome', l.nome, 'tipo', x.tipo, 'gravidade', x.gravidade,
               'status', x.status, 'titulo', x.titulo, 'detalhe', x.detalhe, 'ocorrencias', x.ocorrencias,
               'aberto_em', x.aberto_em, 'fechado_em', x.fechado_em, 'chamado_id', x.chamado_id) order by x.aberto_em desc)
        from public.monitor_alertas x
        left join public.locais l on l.id = x.local_id
       where x.empresa_id = any (v_emps) and (x.status <> 'fechado' or x.fechado_em > now() - interval '7 days')), '[]'::jsonb),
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

-- 3) Criar equipamento com os dados do agente: liga a ficha nova ao dispositivo -----------------------
create or replace function public.monitor_vincular_ficha_nova(p_dispositivo text, p_ativo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp text := public.empresa_atual();
  v_d   public.monitor_dispositivos%rowtype;
  v_a   public.ativos%rowtype;
begin
  perform public.monitor_exigir_ti();
  select * into v_d from public.monitor_dispositivos d where d.id = p_dispositivo and d.empresa_id = v_emp;
  if not found then
    raise exception 'Dispositivo não encontrado nesta empresa' using errcode = 'P0002';
  end if;
  if v_d.ativo_id is not null then
    raise exception 'Este dispositivo já tem ficha' using errcode = '23505';
  end if;
  select * into v_a from public.ativos a where a.id = p_ativo and a.empresa_id = v_emp and a.status <> 'descartado';
  if not found then
    raise exception 'Equipamento não encontrado nesta empresa' using errcode = '23514';
  end if;
  if exists (select 1 from public.monitor_dispositivos x where x.ativo_id = p_ativo) then
    raise exception 'Este equipamento já está ligado a outro dispositivo' using errcode = '23505';
  end if;
  -- A ficha precisa ser desta máquina: mesmo nome da máquina ou mesmo número de série
  if not (lower(btrim(coalesce(v_a.custom_fields ->> 'nomeMaquina', ''))) in (lower(coalesce(v_d.hostname, '')), lower(coalesce(v_d.nome, '')))
          and btrim(coalesce(v_a.custom_fields ->> 'nomeMaquina', '')) <> ''
       or (btrim(coalesce(v_d.serie, '')) <> '' and lower(btrim(coalesce(v_a.serial_number, ''))) = lower(btrim(v_d.serie)))) then
    raise exception 'A ficha não tem o nome da máquina nem o número de série deste dispositivo' using errcode = '23514';
  end if;
  update public.monitor_dispositivos set ativo_id = p_ativo, vinculo_manual = true, atualizado_em = now() where id = p_dispositivo;
  insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe)
  values (v_emp, p_dispositivo, 'vinculado', 'Ficha criada com os dados do agente');
  perform public.monitor_avaliar(v_emp, now());
end;
$$;

-- 4) Permissões --------------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['public.monitor_painel_conta()', 'public.monitor_vincular_ficha_nova(text, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  revoke all on function public.monitor_gravar_dispositivo(public.monitor_config, jsonb, boolean, timestamptz) from public, anon, authenticated;
  grant execute on function public.monitor_gravar_dispositivo(public.monitor_config, jsonb, boolean, timestamptz) to service_role;
end $$;
