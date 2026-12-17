-- 17/12 · Coleta ativa do monitoramento ampliado (conector do MeshCentral, branch fix/coleta-ativa)
-- O conector passou a ler de verdade a resposta do "runcommands" (boot, usuários, programas, atualizações...).
-- Ao conferir em produção apareceu um erro de gravação: least(floor(v_pend), 100000) com v_pend nulo dá 100000
-- no Postgres (least ignora nulos). Todo retrato com "ampliado" sem "atualizacoes.pendentes" (máquina offline,
-- macOS, só a parte passiva) marcava 100000 atualizações pendentes na tela.
-- 1) monitor_gravar_ampliado: igual a 20270116000000, só com a linha de atualizacoes_pendentes corrigida.
-- 2) Limpa os 100000 falsos (só onde o retrato não trouxe "pendentes"). Reexecutável.
-- 1) Gravação do que o conector manda em "ampliado"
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
         -- least() ignora nulo: sem "pendentes" no retrato o valor anterior fica (antes gravava 100000)
         atualizacoes_pendentes = case when v_pend is null then atualizacoes_pendentes else least(greatest(floor(v_pend), 0), 100000)::int end,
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

-- Permissões (as mesmas de 20270116000000)
revoke all on function public.monitor_gravar_ampliado(public.monitor_config, text, jsonb, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.monitor_gravar_ampliado(public.monitor_config, text, jsonb, boolean, timestamptz) to service_role;

-- 2) Dados já gravados com o valor falso
update public.monitor_dispositivos
   set atualizacoes_pendentes = null
 where atualizacoes_pendentes = 100000
   and (atualizacoes is null or public.monitor_num(atualizacoes ->> 'pendentes') is null);
