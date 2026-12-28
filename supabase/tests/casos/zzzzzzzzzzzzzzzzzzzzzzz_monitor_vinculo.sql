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
    insert into public.monitor_silencios (empresa_id, dispositivo_id, ate, motivo) values (e, 'mv-velha', now() + interval '1 day', 'obra');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_passar_ficha('mv-nova');
    reset role;
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'mv-nova' and ativo_id = 'mv-a1' and vigilancia = 'sempre_ligado' and vinculo_manual$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'mv-velha' and ativo_id is null and vinculo_manual and substituido_por is null$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_eventos where dispositivo_id in ('mv-velha', 'mv-nova') and tipo = 'vinculado'$s$, 2);
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mv-nova' and status <> 'fechado'$s$, 0);
    perform harness.espera($s$select 1 from public.monitor_silencios where dispositivo_id = 'mv-nova' and motivo = 'obra' and ate > now()$s$, 1);
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV03 suporte não desfaz vínculo', 'bloqueado', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-d', 'mv-a1', true);
    perform harness.imob_pessoa(e, 'mv-sup', 'ti_suporte', '00000000-0000-0000-0000-0000000000a2');
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    perform set_config('app.empresa', e, true);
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
  $q$do $x$ declare e text; e2 text; begin
    e := harness.mon_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000099');
    e2 := public.plataforma_criar_empresa((select conta_id from public.empresas where id = e), 'Gerenciada');
    perform set_config('request.jwt.claims', '', true);
    perform harness.mon_disp(e2, 'mv-g1', null, true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_vincular('mv-g1', null);
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV07 equipamento de outra empresa da conta não é ligado', 'erro: Equipamento não encontrado nesta empresa', null, null,
  $q$do $x$ declare e text; e2 text; begin
    e := harness.mon_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000099');
    e2 := public.plataforma_criar_empresa((select conta_id from public.empresas where id = e), 'Gerenciada');
    perform set_config('request.jwt.claims', '', true);
    perform harness.mon_ativo(e2, 'mv-g-a1', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-d', null, true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_vincular('mv-d', 'mv-g-a1');
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV08 chamado manual do mesmo equipamento e chamado do monitoramento já resolvido não mudam', 'ok', null, null,
  $q$do $x$ declare e text; eu text; begin
    e := harness.mon_cenario();
    select id into eu from public.colaboradores where auth_user_id = '00000000-0000-0000-0000-000000000091';
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    perform harness.mon_ativo(e, 'mv-a2', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-d', 'mv-a1', true);
    -- o histórico do chamado pega a empresa de quem está logado
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id, solicitante_nome,
      solicitante_email, solicitante_cargo, solicitante_setor_nome, ativo_id, empresa_id)
    select v.i, '', 't', 'd', 'suporte', 'c', 'media', v.s, eu, 'Dono', 'dono@cliente.test', 'C', 'TI', 'mv-a1', e
      from (values ('mv-manual', 'aberto'), ('mv-resolvido', 'resolvido')) v(i, s);
    insert into public.monitor_alertas (empresa_id, dispositivo_id, tipo, gravidade, titulo, status, chamado_id)
    values (e, 'mv-d', 'offline', 'critico', 'mv-d offline', 'fechado', 'mv-resolvido');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_vincular('mv-d', 'mv-a2');
    reset role;
    perform harness.espera($s$select 1 from public.chamados where id in ('mv-manual', 'mv-resolvido') and ativo_id = 'mv-a1'$s$, 2);
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV09 suporte não passa a ficha', 'bloqueado', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.imob_pessoa(e, 'mv-sup', 'ti_suporte', '00000000-0000-0000-0000-0000000000a2');
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-velha', 'mv-a1', true);
    perform harness.mon_disp(e, 'mv-nova', null, true);
    update public.monitor_dispositivos set nome = 'PC-REPETIDO' where id in ('mv-velha', 'mv-nova');
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_passar_ficha('mv-nova');
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV10 equipamento descartado é recusado', 'erro: Equipamento descartado não pode ser ligado a uma máquina', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    -- prepara o "já baixado" sem passar pelo fluxo de baixa
    set local session_replication_role = replica;
    update public.ativos set status = 'descartado' where id = 'mv-a1';
    set local session_replication_role = origin;
    perform harness.mon_disp(e, 'mv-d', null, true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_vincular('mv-d', 'mv-a1');
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV10b equipamento já ligado a outra máquina é recusado', 'erro: Este equipamento já está ligado ao dispositivo mv-a', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-a', 'mv-a1', true);
    perform harness.mon_disp(e, 'mv-b', null, true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_vincular('mv-b', 'mv-a1');
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV11 destino que já tem ficha não recebe a da gêmea', 'erro: Este dispositivo já tem ficha', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mv-a1', 'hardware', 'Desktop', null);
    perform harness.mon_ativo(e, 'mv-a2', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mv-velha', 'mv-a1', true);
    perform harness.mon_disp(e, 'mv-nova', 'mv-a2', true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_passar_ficha('mv-nova');
  end $x$$q$);

select harness.rodar('monitor_vinculo', 'MV12 item que não é máquina (periférico) não é ligado', 'erro: Este tipo de item não é uma máquina monitorável', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mv-per', 'periferico', 'Mouse', null);
    perform harness.mon_disp(e, 'mv-d', null, true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    perform public.monitor_vincular('mv-d', 'mv-per');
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
