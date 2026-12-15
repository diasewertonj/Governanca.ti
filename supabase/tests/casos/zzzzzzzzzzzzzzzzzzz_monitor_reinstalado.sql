-- 14/12 · Monitoramento: agente reinstalado (node novo do MeshCentral para a mesma máquina).
-- Usa harness.mon_cenario / mon_ativo / mon_disp / mon_snap (zzzzzzzzzzzzzzzzz_monitoramento.sql).
-- Os dados de outra empresa entram antes do 1º envio (o envio fixa a empresa na transação).

select harness.rodar('monitor_reinstalado', 'MR01 mesmo número de série (nome novo): vínculo, vigilância e silêncio passam para o novo; alerta do antigo fecha com o motivo', 'ok', null, null,
  $q$do $x$ declare e text; d text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mr-a1', 'hardware', 'Desktop', null, null, false, 'PC-ANTIGO');
    perform harness.mon_disp(e, 'mr-old', 'mr-a1', false, now() - interval '2 hours', 'sempre_ligado');
    update public.monitor_dispositivos set serie = 'SN-ABC-123', hostname = 'PC-ANTIGO' where id = 'mr-old';
    insert into public.monitor_alertas (empresa_id, dispositivo_id, tipo, gravidade, titulo)
    values (e, 'mr-old', 'offline', 'critico', 'PC-ANTIGO offline');
    insert into public.monitor_silencios (empresa_id, dispositivo_id, ate, motivo) values (e, 'mr-old', now() + interval '1 day', 'troca de disco');
    perform harness.mon_snap('node//novo', '{"hostname": "PC-FORMATADO", "serie": " sn-abc-123 "}');
    d := (select id from public.monitor_dispositivos where node_id = 'node//novo');
    perform harness.espera(format($s$select 1 from public.monitor_dispositivos where id = %L and ativo_id = 'mr-a1' and vigilancia = 'sempre_ligado'$s$, d), 1);
    perform harness.espera(format($s$select 1 from public.monitor_dispositivos where id = 'mr-old' and ativo_id is null and substituido_por = %L and substituido_em is not null$s$, d), 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mr-old' and status = 'fechado' and detalhe like '%agente reinstalado%'$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where status <> 'fechado'$s$, 0);
    perform harness.espera(format($s$select 1 from public.monitor_silencios where dispositivo_id = %L and ate > now()$s$, d), 1);
    perform harness.espera(format($s$select 1 from public.monitor_eventos where tipo = 'reinstalado' and dispositivo_id in ('mr-old', %L)$s$, d), 2);
  end $x$$q$);

select harness.rodar('monitor_reinstalado', 'MR02 sem série, mesmo nome da máquina (maiúsculas/espaços): transfere e fecha o "sem ficha" do novo', 'ok', null, null,
  $q$do $x$ declare e text; d text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mr-a1', 'hardware', 'Desktop', null, null, false, 'MR-OLD');
    perform harness.mon_disp(e, 'mr-old', 'mr-a1', false, now() - interval '3 hours');
    perform harness.mon_snap('node//novo', '{"hostname": "  MR-OLD "}');
    d := (select id from public.monitor_dispositivos where node_id = 'node//novo');
    perform harness.espera(format($s$select 1 from public.monitor_dispositivos where id = %L and ativo_id = 'mr-a1'$s$, d), 1);
    perform harness.espera(format($s$select 1 from public.monitor_dispositivos where id = 'mr-old' and substituido_por = %L$s$, d), 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo in ('sem_ficha', 'nome_repetido') and status <> 'fechado'$s$, 0);
    perform harness.espera(format($s$select 1 from public.monitor_eventos where dispositivo_id = %L and tipo = 'reinstalado' and detalhe like 'Agente reinstalado: vínculo transferido de mr-old'$s$, d), 1);
  end $x$$q$);

select harness.rodar('monitor_reinstalado', 'MR03 antigo ainda online: nada é transferido; um só alerta informativo "nome repetido" (no lugar do "sem ficha")', 'ok', null, null,
  $q$do $x$ declare e text; d text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mr-a1', 'hardware', 'Desktop', null, null, false, 'MR-OLD');
    perform harness.mon_disp(e, 'mr-old', 'mr-a1', true);
    perform harness.mon_snap('node//novo', '{"hostname": "mr-old"}');
    perform harness.mon_snap('node//novo', '{"hostname": "mr-old"}');
    d := (select id from public.monitor_dispositivos where node_id = 'node//novo');
    perform harness.espera(format($s$select 1 from public.monitor_dispositivos where id = %L and ativo_id is null$s$, d), 1);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'mr-old' and ativo_id = 'mr-a1' and substituido_por is null$s$, 1);
    perform harness.espera(format($s$select 1 from public.monitor_alertas where dispositivo_id = %L and tipo = 'nome_repetido' and gravidade = 'info' and status = 'aberto'$s$, d), 1);
    perform harness.espera(format($s$select 1 from public.monitor_alertas where dispositivo_id = %L and tipo = 'sem_ficha'$s$, d), 0);
    perform harness.espera($s$select 1 from public.monitor_eventos where tipo = 'reinstalado'$s$, 0);
  end $x$$q$);

select harness.rodar('monitor_reinstalado', 'MR04 substituído some do retrato da tela e não gera alerta (nem offline nem sem contato)', 'ok', null, null,
  $q$do $x$ declare e text; p jsonb; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mr-a1', 'hardware', 'Desktop', null, null, false, 'MR-OLD');
    perform harness.mon_disp(e, 'mr-old', 'mr-a1', false, now() - interval '3 hours', 'sempre_ligado');
    perform harness.mon_snap('node//novo', '{"hostname": "MR-OLD"}');
    perform public.monitor_avaliar(e, now() + interval '30 days');
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mr-old' and status <> 'fechado'$s$, 0);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    p := public.monitor_painel_conta();
    if jsonb_array_length(p -> 'dispositivos') <> 1 or exists (select 1 from jsonb_array_elements(p -> 'dispositivos') x where x ->> 'id' = 'mr-old') then
      raise exception 'substituído apareceu no retrato: %', p -> 'dispositivos';
    end if;
    if exists (select 1 from jsonb_array_elements(p -> 'alertas') x where x ->> 'dispositivo_id' = 'mr-old') then
      raise exception 'alerta do substituído apareceu no retrato';
    end if;
    p := public.monitor_painel();
    if exists (select 1 from jsonb_array_elements(p -> 'dispositivos') x where x ->> 'id' = 'mr-old') then
      raise exception 'substituído apareceu no monitor_painel';
    end if;
  end $x$$q$);

select harness.rodar('monitor_reinstalado', 'MR05 outra empresa com a mesma máquina vinculada não é afetada', 'ok', null, null,
  $q$do $x$ declare e text; e2 text; d text; begin
    e := harness.mon_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000099');
    e2 := public.plataforma_criar_empresa((select conta_id from public.empresas where id = e), 'Gerenciada');
    perform set_config('request.jwt.claims', '', true);
    perform harness.mon_ativo(e2, 'mr-a2', 'hardware', 'Desktop', null, null, false, 'MR-OLD2');
    perform harness.mon_disp(e2, 'mr-old2', 'mr-a2', false, now() - interval '3 hours');
    perform harness.mon_snap('node//novo', '{"hostname": "MR-OLD2"}');
    d := (select id from public.monitor_dispositivos where node_id = 'node//novo');
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'mr-old2' and ativo_id = 'mr-a2' and substituido_por is null$s$, 1);
    perform harness.espera(format($s$select 1 from public.monitor_dispositivos where id = %L and ativo_id is null$s$, d), 1);
    perform harness.espera(format($s$select 1 from public.monitor_alertas where dispositivo_id = %L and tipo = 'sem_ficha' and status = 'aberto'$s$, d), 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'nome_repetido'$s$, 0);
  end $x$$q$);
