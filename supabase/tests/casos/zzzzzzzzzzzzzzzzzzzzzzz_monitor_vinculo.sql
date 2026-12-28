-- A4-03 · Trocar/desfazer o vínculo da máquina e passar a ficha da gêmea.
-- Usa harness.mon_cenario / mon_ativo / mon_disp (zzzzzzzzzzzzzzz_monitoramento.sql).

select harness.rodar('monitor_vinculo', 'MV01 trocar de equipamento leva o chamado aberto do monitoramento junto; desvincular solta', 'ok', null, null,
  $q$do $x$ declare e text; al text; ch text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    perform harness.mon_ativo(e, 'mv-a2', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-d', 'mv-a1', false, now() - interval '2 hours', 'sempre_ligado');
    insert into public.monitor_alertas (empresa_id, dispositivo_id, tipo, gravidade, titulo)
    values (e, 'mv-d', 'offline', 'critico', 'mv-d offline') returning id into al;
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    ch := public.monitor_virar_chamado(al);
    perform public.monitor_vincular('mv-d', 'mv-a2');
    reset role;
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'mv-d' and ativo_id = 'mv-a2' and vinculo_manual$s$, 1);
    perform harness.espera(format($s$select 1 from public.chamados where id = %L and ativo_id = 'mv-a2'$s$, ch), 1);
    perform harness.espera(format($s$select 1 from public.chamado_mensagens where chamado_id = %L and eh_nota_interna and texto like '%%Ficha trocada: MV-A1%%MV-A2%%'$s$, ch), 1);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_vincular('mv-d', null);
    reset role;
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'mv-d' and ativo_id is null and vinculo_manual$s$, 1);
    perform harness.espera(format($s$select 1 from public.chamados where id = %L and ativo_id is null$s$, ch), 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mv-d' and tipo = 'sem_ficha' and status <> 'fechado'$s$, 1);
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV02 passar a ficha da gêmea: esta fica com a ficha, a outra fica sem', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-velha', 'mv-a1', true, null, 'sempre_ligado');
    perform harness.mon_disp(e, 'mv-nova', null, true);
    update public.monitor_dispositivos set nome = 'PC-REPETIDO' where id in ('mv-velha', 'mv-nova');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_passar_ficha('mv-nova');
    reset role;
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'mv-nova' and ativo_id = 'mv-a1' and vigilancia = 'sempre_ligado' and vinculo_manual$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'mv-velha' and ativo_id is null and vinculo_manual and substituido_por is null$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_eventos where dispositivo_id in ('mv-velha', 'mv-nova') and tipo = 'vinculado'$s$, 2);
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mv-nova' and status <> 'fechado'$s$, 0);
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV03 suporte não desfaz vínculo', 'bloqueado', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-d', 'mv-a1', true);
    perform harness.imob_pessoa(e, 'mv-sup', 'ti_suporte', '00000000-0000-0000-0000-0000000000a2');
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    set local role authenticated;
    perform public.monitor_vincular('mv-d', null);
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV04 passar ficha sem gêmea é recusado', 'erro: Não há outra máquina igual com ficha para passar', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_disp(e, 'mv-so', null, true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_passar_ficha('mv-so');
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV05 dispositivo de outra empresa não tem o vínculo desfeito', 'erro: Dispositivo não encontrado nesta empresa', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_vincular('nao-e-desta-empresa', null);
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV06 registro arquivado não recebe ficha', 'bloqueado', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-arq', null, false, now() - interval '40 days');
    update public.monitor_dispositivos set arquivado_em = now() where id = 'mv-arq';
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_vincular('mv-arq', 'mv-a1');
  end $x$$q$);
