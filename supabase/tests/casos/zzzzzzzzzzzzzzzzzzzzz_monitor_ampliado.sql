-- 16/12 · Monitoramento ampliado: hardware, segurança (BitLocker), usuários, programas, atualizações e bateria.
-- Usa harness.mon_cenario / mon_ativo / mon_disp / mon_snap (zzzzzzzzzzzzzzzzz_monitoramento.sql),
-- harness.imob_pessoa (zzzzzzzzzzzzzzz_imobilizado.sql) e harness.mc_conta (zzzzzzzzzzzzzzzzzz_monitor_conta.sql).

select harness.rodar('monitor_ampliado', 'MA01 o retrato grava hardware, segurança, usuários, atualizações, bateria e programas; a chave do BitLocker nunca é guardada', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.mon_snap('node//ma1', $j${"hostname": "NB-1", "ampliado": {
      "hardware": {"tipo": "notebook", "ultimo_boot": "2026-12-10T08:00:00Z", "placa_mae": "Dell 0XYZ", "bios": "1.2.3"},
      "seguranca": {"bitlocker": [{"unidade": "C:", "estado": "protegido", "pct": 100, "chave_recuperacao": "111111-222222"}],
                    "antivirus": {"nome": "Windows Defender", "ativo": true, "atualizado": true}},
      "usuarios": {"atual": "AzureAD\\ana.souza", "ultimos": [{"conta": "NB-1\\admin", "em": "2026-12-01T10:00:00Z"}]},
      "atualizacoes": {"pendentes": 3, "ultima_instalada": "2026-12-01"},
      "bateria": {"carga_pct": 80, "saude_pct": 91},
      "programas": [{"nome": "Chrome", "versao": "120", "editor": "Google", "instalado_em": "2026-01-02"}, {"nome": " "}, {"nome": "7-Zip"}]}}$j$::jsonb);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//ma1' and tipo_equipamento = 'notebook'
      and bitlocker_estado = 'protegido' and atualizacoes_pendentes = 3 and bateria_saude_pct = 91 and bateria_carga_pct = 80
      and usuario_atual = 'AzureAD\ana.souza' and ligado_desde is not null and ultima_atualizacao_windows = date '2026-12-01'$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_programas p join public.monitor_dispositivos d on d.id = p.dispositivo_id where d.node_id = 'node//ma1'$s$, 2);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where seguranca::text like '%111111%' or seguranca::text like '%chave_recuperacao%'$s$, 0);
    -- Novo retrato com a lista de programas substitui a anterior; sem "ampliado" nada muda
    perform harness.mon_snap('node//ma1', '{"ampliado": {"programas": [{"nome": "Firefox"}]}}');
    perform harness.mon_snap('node//ma1', '{"hostname": "NB-1"}');
    perform harness.espera($s$select 1 from public.monitor_programas where nome = 'Firefox'$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_programas$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//ma1' and bateria_saude_pct = 91$s$, 1);
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA02 BitLocker desligado: só abre depois de leituras seguidas; fecha quando volta a proteger', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.mon_snap('node//ma2', '{"ampliado": {"seguranca": {"bitlocker": [{"unidade": "C:", "estado": "desligado", "pct": 0}]}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'bitlocker'$s$, 0);
    perform harness.mon_snap('node//ma2', '{"ampliado": {"seguranca": {"bitlocker": [{"unidade": "C:", "estado": "desligado", "pct": 0}]}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'bitlocker' and status = 'aberto' and gravidade = 'atencao'$s$, 1);
    -- suspenso não é "desligado", mas o alerta só fecha quando deixa de estar desligado
    perform harness.mon_snap('node//ma2', '{"ampliado": {"seguranca": {"bitlocker": [{"unidade": "C:", "estado": "protegido", "pct": 100}]}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'bitlocker' and status = 'fechado'$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//ma2' and bitlocker_estado = 'protegido' and bl_desligado = 0$s$, 1);
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA03 bateria fraca (abaixo de 60%): abre com folga e só fecha acima do limite + 5', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.mon_snap('node//ma3', '{"ampliado": {"bateria": {"carga_pct": 50, "saude_pct": 55}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'bateria'$s$, 0);
    perform harness.mon_snap('node//ma3', '{"ampliado": {"bateria": {"carga_pct": 50, "saude_pct": 55}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'bateria' and status = 'aberto'$s$, 1);
    perform harness.mon_snap('node//ma3', '{"ampliado": {"bateria": {"saude_pct": 62}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'bateria' and status = 'aberto'$s$, 1);
    perform harness.mon_snap('node//ma3', '{"ampliado": {"bateria": {"saude_pct": 70}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'bateria' and status = 'fechado'$s$, 1);
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA04 bateria saudável não alerta e o limite é configurável', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_snap('node//ma4', '{"ampliado": {"bateria": {"saude_pct": 85}}}');
    perform harness.mon_snap('node//ma4', '{"ampliado": {"bateria": {"saude_pct": 85}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'bateria'$s$, 0);
    update public.monitor_config set bateria_min_pct = 90 where empresa_id = e;
    perform harness.mon_snap('node//ma4', '{"ampliado": {"bateria": {"saude_pct": 85}}}');
    perform harness.mon_snap('node//ma4', '{"ampliado": {"bateria": {"saude_pct": 85}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'bateria' and status = 'aberto'$s$, 1);
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA05 a data da última atualização instalada liga a regra "Windows sem atualizar"', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.mon_snap('node//ma5', '{"ampliado": {"atualizacoes": {"pendentes": 12, "ultima_instalada": "2020-03-01"}}}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'windows' and status = 'aberto'$s$, 1);
    perform harness.mon_snap('node//ma5', format('{"ampliado": {"atualizacoes": {"pendentes": 0, "ultima_instalada": "%s"}}}', current_date)::jsonb);
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'windows' and status = 'fechado'$s$, 1);
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA06 usuário logado: responsável, outro usuário e máquina sem responsável; tipo Entra ID / domínio / local', 'ok', null, null,
  $q$do $x$ declare e text; f jsonb; begin
    e := harness.mon_cenario();
    perform harness.imob_pessoa(e, 'ma-ana', 'colaborador', '00000000-0000-0000-0000-0000000000b1');
    perform harness.imob_pessoa(e, 'ma-beto', 'colaborador', '00000000-0000-0000-0000-0000000000b2');
    perform harness.mon_ativo(e, 'ma-a1', 'hardware', 'Notebook', null, 'ma-ana', false, 'NB-ANA');
    perform harness.mon_snap('node//n-ana', '{"hostname": "NB-ANA", "ampliado": {"usuarios": {"atual": "AzureAD\\ma-ana",
      "ultimos": [{"conta": "AzureAD\\ma-beto", "em": "2026-12-01T10:00:00Z"}, {"conta": "CORP\\suporte"}, {"conta": "NB-ANA\\admin"}]}}}');
    perform harness.mon_snap('node//n-solto', '{"hostname": "PC-SOLTO", "ampliado": {"usuarios": {"atual": "NB\\ma-beto"}}}');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    f := public.monitor_ficha((select id from public.monitor_dispositivos where node_id = 'node//n-ana'));
    if f -> 'usuarios' -> 0 ->> 'tipo' <> 'entra' or f -> 'usuarios' -> 0 -> 'vinculo' ->> 'vinculo' <> 'responsavel' then
      raise exception 'atual deveria ser responsavel/entra: %', f -> 'usuarios' -> 0;
    end if;
    if not exists (select 1 from jsonb_array_elements(f -> 'usuarios') u where u ->> 'conta' = 'AzureAD\ma-beto' and u -> 'vinculo' ->> 'vinculo' = 'outro'
                      and u -> 'vinculo' ->> 'colaborador_id' = 'ma-beto') then raise exception 'ma-beto deveria ser outro: %', f -> 'usuarios'; end if;
    if not exists (select 1 from jsonb_array_elements(f -> 'usuarios') u where u ->> 'conta' = 'CORP\suporte' and u ->> 'tipo' = 'dominio') then
      raise exception 'CORP deveria ser dominio'; end if;
    if not exists (select 1 from jsonb_array_elements(f -> 'usuarios') u where u ->> 'conta' = 'NB-ANA\admin' and u ->> 'tipo' = 'local') then
      raise exception 'NB-ANA deveria ser local'; end if;
    f := public.monitor_ampliado();
    if not exists (select 1 from jsonb_array_elements(f -> 'dispositivos') u where u -> 'usuario_vinculo' ->> 'vinculo' = 'sem_vinculo'
                      and u ->> 'usuario_atual' = 'NB\ma-beto') then raise exception 'solto deveria ser sem_vinculo: %', f; end if;
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA07 colaborador não abre a ficha nem o resumo e não lê os programas', 'bloqueado', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_disp(e, 'ma-d1', null, true);
    perform harness.imob_pessoa(e, 'ma-colab', 'colaborador', '00000000-0000-0000-0000-0000000000b3');
    perform harness.como('00000000-0000-0000-0000-0000000000b3');
    set local role authenticated;
    perform public.monitor_ficha('ma-d1');
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA08 colaborador lê zero linhas de monitor_programas', 'ok', null, null,
  $q$do $x$ declare e text; n integer; begin
    e := harness.mon_cenario();
    perform harness.mon_snap('node//ma8', '{"ampliado": {"programas": [{"nome": "Chrome"}]}}');
    perform harness.imob_pessoa(e, 'ma-colab', 'colaborador', '00000000-0000-0000-0000-0000000000b3');
    perform harness.como('00000000-0000-0000-0000-0000000000b3');
    perform set_config('app.empresa', e, true);
    set local role authenticated;
    select count(*) into n from public.monitor_programas;
    if n <> 0 then raise exception 'colaborador leu % programas', n; end if;
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA09 a principal abre a ficha de máquina da gerenciada; a gerenciada não abre a da principal', 'ok', null, null,
  $q$do $x$ declare v jsonb; f jsonb; ok boolean := false; begin
    v := harness.mc_conta();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', v ->> 'e', true);
    set local role authenticated;
    f := public.monitor_ficha('mc-g1');
    if f ->> 'id' <> 'mc-g1' then raise exception 'principal deveria ver a ficha da gerenciada'; end if;
    perform harness.como('00000000-0000-0000-0000-000000000096');
    set local role authenticated;
    begin
      perform public.monitor_ficha('mc-p1');
    exception when others then ok := true;
    end;
    if not ok then raise exception 'gerenciada abriu a ficha da principal'; end if;
    f := public.monitor_ampliado();
    if exists (select 1 from jsonb_array_elements(f -> 'dispositivos') x where x ->> 'id' = 'mc-p1') then
      raise exception 'gerenciada viu o resumo da principal';
    end if;
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA10 conector antigo (sem "ampliado") continua funcionando', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.mon_snap('node//ma10', '{"hostname": "VELHO", "so": "Windows 10", "disco_pct": 40}');
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//ma10' and so = 'Windows 10' and ampliado_em is null and bitlocker_estado is null$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo in ('bitlocker', 'bateria')$s$, 0);
  end $x$$q$);

select harness.rodar('monitor_ampliado', 'MA11 retrato sem "pendentes" não inventa 100000 atualizações e mantém o último valor lido', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.mon_snap('node//ma11', '{"ampliado": {"hardware": {"tipo": "desktop"}}}');
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//ma11' and atualizacoes_pendentes is null and ampliado_em is not null$s$, 1);
    perform harness.mon_snap('node//ma11', '{"ampliado": {"atualizacoes": {"pendentes": 4}}}');
    perform harness.mon_snap('node//ma11', '{"ampliado": {"hardware": {"tipo": "desktop"}}}');
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//ma11' and atualizacoes_pendentes = 4$s$, 1);
    perform harness.mon_snap('node//ma11', '{"ampliado": {"atualizacoes": {"pendentes": 0}}}');
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//ma11' and atualizacoes_pendentes = 0$s$, 1);
  end $x$$q$);