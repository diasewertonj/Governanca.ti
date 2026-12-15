-- Monitoramento: link opcional para baixar o agente (instalador do grupo no servidor de acesso remoto).
-- Reexecutável. Recria monitor_painel, monitor_painel_conta e monitor_salvar_config (cópias de 20270114 + agente_link).

alter table public.monitor_config add column if not exists agente_link text;
alter table public.monitor_config drop constraint if exists chk_monitor_agente_link;
alter table public.monitor_config add constraint chk_monitor_agente_link check (agente_link is null or agente_link ~* '^https?://[^[:space:]/]+[^[:space:]]*$');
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
      'mesh_url', v_cfg.mesh_url, 'agente_link', v_cfg.agente_link, 'tem_chave', v_cfg.chave_hash is not null, 'chave_prefixo', v_cfg.chave_prefixo,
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
      'mesh_url', v_cfg.mesh_url, 'agente_link', v_cfg.agente_link, 'tem_chave', v_cfg.chave_hash is not null, 'chave_prefixo', v_cfg.chave_prefixo,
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
         critico_abre_chamado = coalesce((p ->> 'critico_abre_chamado')::boolean, c.critico_abre_chamado),
         atualizado_em = now()
   where c.empresa_id = v_emp;
end;
$$;
revoke all on function public.monitor_painel(), public.monitor_painel_conta(), public.monitor_salvar_config(jsonb) from public, anon;
grant execute on function public.monitor_painel(), public.monitor_painel_conta(), public.monitor_salvar_config(jsonb) to authenticated, service_role;