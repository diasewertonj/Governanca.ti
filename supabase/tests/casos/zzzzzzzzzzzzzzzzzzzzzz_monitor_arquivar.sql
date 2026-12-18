-- 18/12 · Monitoramento: arquivar registro órfão/sem ficha (decisão 10 do Lote 1).
-- Usa harness.mon_cenario / mon_ativo / mon_disp (zzzzzzzzzzzzzzz_monitoramento.sql).

select harness.rodar('monitor_arquivar', 'MA01 arquivar órfão fecha alertas com o motivo, some das regras e do retrato de alertas; histórico fica', 'ok', null, null,
  $q$do $x$ declare e text; p jsonb; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'ma-a1', 'hardware', 'Desktop', null, null, false, 'PC-01');
    perform harness.mon_disp(e, 'ma-viva', 'ma-a1', true);
    perform harness.mon_disp(e, 'ma-orfa', null, false, now() - interval '40 days', 'sempre_ligado');
    insert into public.monitor_alertas (empresa_id, dispositivo_id, tipo, gravidade, titulo)
    values (e, 'ma-orfa', 'sem_ficha', 'info', 'ma-orfa sem ficha no Nexus'),
           (e, 'ma-orfa', 'offline', 'critico', 'ma-orfa offline');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_arquivar_dispositivo('ma-orfa', true);
    perform public.monitor_arquivar_dispositivo('ma-orfa', true); -- idempotente
    reset role;
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'ma-orfa' and arquivado_em is not null and arquivado_por is not null$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'ma-orfa' and status = 'fechado' and detalhe like '%arquivado pela T.I.%'$s$, 2);
    perform harness.espera($s$select 1 from public.monitor_eventos where dispositivo_id = 'ma-orfa' and tipo = 'arquivado'$s$, 1);
    -- Regras não reabrem nada para o arquivado, nem 30 dias depois
    perform public.monitor_avaliar(e, now() + interval '30 days');
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'ma-orfa' and status <> 'fechado'$s$, 0);
    -- Retrato expõe arquivado_em (a tela filtra) e não traz alerta do arquivado
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    p := public.monitor_painel_conta();
    if not exists (select 1 from jsonb_array_elements(p -> 'dispositivos') x
                    where x ->> 'id' = 'ma-orfa' and x ->> 'arquivado_em' is not null) then
      raise exception 'arquivado_em não veio no retrato: %', p -> 'dispositivos';
    end if;
    if exists (select 1 from jsonb_array_elements(p -> 'alertas') x where x ->> 'dispositivo_id' = 'ma-orfa') then
      raise exception 'alerta do arquivado apareceu no retrato';
    end if;
  end $x$$q$);

select harness.rodar('monitor_arquivar', 'MA02 com ficha não arquiva', 'bloqueado', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'ma-a1', 'hardware', 'Desktop', null, null, false, 'PC-01');
    perform harness.mon_disp(e, 'ma-viva', 'ma-a1', true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_arquivar_dispositivo('ma-viva', true);
  end $x$$q$);

select harness.rodar('monitor_arquivar', 'MA03 desarquivar devolve o registro e as regras voltam a valer (sem ficha reabre)', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_disp(e, 'ma-orfa', null, false, now() - interval '2 days');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_arquivar_dispositivo('ma-orfa', true);
    perform public.monitor_arquivar_dispositivo('ma-orfa', false);
    perform public.monitor_arquivar_dispositivo('ma-orfa', false); -- idempotente
    reset role;
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'ma-orfa' and arquivado_em is null$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_eventos where dispositivo_id = 'ma-orfa' and tipo in ('arquivado', 'desarquivado')$s$, 2);
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'ma-orfa' and tipo = 'sem_ficha' and status = 'aberto'$s$, 1);
  end $x$$q$);

select harness.rodar('monitor_arquivar', 'MA04 arquivada que volta a responder desarquiva sozinha, com evento', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_disp(e, 'ma-orfa', null, false, now() - interval '2 days');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_arquivar_dispositivo('ma-orfa', true);
    reset role;
    update public.monitor_dispositivos set online = true, ultimo_contato = now() where id = 'ma-orfa';
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'ma-orfa' and arquivado_em is null and online$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_eventos where dispositivo_id = 'ma-orfa' and tipo = 'desarquivado' and detalhe like '%automaticamente%'$s$, 1);
  end $x$$q$);
