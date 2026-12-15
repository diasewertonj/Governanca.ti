-- 14/12 · Monitoramento (MeshCentral): recebimento do conector, regras anti-falso positivo e telas da T.I.
-- harness.cliente (zzzz_plataforma.sql): conta + empresa + administrador 00..91 (ti_admin, dono da conta).
-- harness.mon_cenario: cliente + configuração com uma chave conhecida + local "Rack" (mo-l1).
-- O tempo dentro de um teste é fixo (uma transação): as regras recebem o "agora" simulado.

create function harness.mon_cenario() returns text
language plpgsql as $f$
declare v jsonb; e text;
begin
  v := harness.cliente('profissional');
  e := v ->> 'empresa_id';
  insert into public.monitor_config (empresa_id, chave_hash)
  values (e, encode(sha256(convert_to('chave-de-teste-do-conector-123', 'UTF8')), 'hex'));
  insert into public.locais (id, empresa_id, nome) values ('mo-l1', e, 'Rack');
  return e;
end $f$;

create function harness.mon_ativo(p_emp text, p_id text, p_categoria text, p_tipo text, p_local text,
                                  p_custodiante text default null, p_uso boolean default false, p_maquina text default null) returns void
language plpgsql as $f$
begin
  insert into public.ativos (id, empresa_id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica,
                             local_id, custodiante_id, uso_geral, custom_fields)
  values (p_id, p_emp, upper(p_id), 'Equip ' || p_id, p_categoria, 'M', 'X', 'SN-' || p_id,
          case when p_custodiante is not null or p_uso then 'em_uso' else 'disponivel' end, 'Rack', p_local, p_custodiante, p_uso,
          jsonb_strip_nulls(jsonb_build_object('tipoEquipamento', p_tipo, 'nomeMaquina', p_maquina)));
end $f$;

create function harness.mon_disp(p_emp text, p_id text, p_ativo text, p_online boolean, p_offline timestamptz default null,
                                 p_vig text default null) returns void
language plpgsql as $f$
begin
  insert into public.monitor_dispositivos (id, empresa_id, node_id, nome, ativo_id, online, offline_desde, ultimo_contato, vigilancia)
  values (p_id, p_emp, 'node//' || p_id, p_id, p_ativo, p_online, p_offline, coalesce(p_offline, now()), p_vig);
end $f$;

-- Envia como a função de servidor (service_role) com a chave do cenário
create function harness.mon_enviar(p_dados jsonb) returns jsonb
language plpgsql as $f$
declare v jsonb;
begin
  set local role service_role;
  v := public.monitor_receber('chave-de-teste-do-conector-123', p_dados);
  reset role;
  return v;
end $f$;

create function harness.mon_snap(p_node text, p_extra jsonb) returns jsonb
language sql as $f$
  select harness.mon_enviar(jsonb_build_object('tipo', 'snapshot', 'dispositivos',
           jsonb_build_array(jsonb_build_object('node_id', p_node, 'nome', p_node, 'online', true) || p_extra)))
$f$;

-- Recebimento e acesso ----------------------------------------------------------------------------
select harness.rodar('monitoramento', 'MO01 conector com chave errada é recusado', 'bloqueado', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    set local role service_role;
    perform public.monitor_receber('chave-errada-mas-bem-comprida', '{"tipo": "snapshot"}');
  end $x$$q$);

select harness.rodar('monitoramento', 'MO02 retrato cria os dispositivos, vincula pelo nome da máquina e marca o sem ficha (info)', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-a1', 'hardware', 'Notebook', null, null, false, 'NB-0142');
    perform harness.mon_enviar('{"tipo": "snapshot", "dispositivos": [
      {"node_id": "node//n1", "nome": "nb-0142", "hostname": "NB-0142", "online": true, "so": "Windows 11 Pro", "disco_pct": 50},
      {"node_id": "node//n2", "nome": "pc-visitante", "online": true}]}');
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//n1' and ativo_id = 'mo-a1' and online and so = 'Windows 11 Pro' and disco_pct = 50$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_alertas a join public.monitor_dispositivos d on d.id = a.dispositivo_id
      where d.node_id = 'node//n2' and a.tipo = 'sem_ficha' and a.gravidade = 'info'$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_alertas a join public.monitor_dispositivos d on d.id = a.dispositivo_id where d.node_id = 'node//n1'$s$, 0);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO03 o login do app não chama o recebimento do conector', 'bloqueado', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.monitor_receber('chave-de-teste-do-conector-123', '{}');
  end $x$$q$);

-- Tolerância ----------------------------------------------------------------------------------------
select harness.rodar('monitoramento', 'MO04 sempre ligado: 5 min offline não alerta; 11 min vira crítico e abre chamado com o equipamento', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-srv', 'hardware', 'Servidor', 'mo-l1');
    perform harness.mon_disp(e, 'mo-d1', 'mo-srv', false, now() - interval '5 minutes');
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'offline'$s$, 0);
    perform public.monitor_avaliar(e, now() + interval '6 minutes');
    perform harness.espera($s$select 1 from public.monitor_alertas a join public.chamados c on c.id = a.chamado_id
      where a.tipo = 'offline' and a.gravidade = 'critico' and a.status = 'aberto' and c.ativo_id = 'mo-srv'
        and c.prioridade = 'critica' and c.status = 'aberto' and c.tipo = 'suporte'$s$, 1);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO05 reinício: caiu e voltou dentro da tolerância = só evento "reinício ignorado"', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-srv', 'hardware', 'Servidor', 'mo-l1');
    perform harness.mon_disp(e, 'mo-d1', 'mo-srv', true);
    perform harness.mon_enviar(jsonb_build_object('tipo', 'evento', 'eventos', jsonb_build_array(
      jsonb_build_object('node_id', 'node//mo-d1', 'tipo', 'desconectou', 'em', now() - interval '4 minutes'),
      jsonb_build_object('node_id', 'node//mo-d1', 'tipo', 'conectou', 'em', now() - interval '1 minute'))));
    perform harness.espera($s$select 1 from public.monitor_eventos where dispositivo_id = 'mo-d1' and tipo = 'reinicio_ignorado' and ignorado$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where id = 'mo-d1' and online and offline_desde is null$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mo-d1'$s$, 0);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO06 expediente: só conta dentro do horário comercial (seg–sex 8h–18h, São Paulo)', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-imp', 'impressao', 'Impressora', 'mo-l1');
    -- segunda 09:00 → 09:20: só 20 min
    perform harness.mon_disp(e, 'mo-d1', 'mo-imp', false, '2026-12-14 12:00+00');
    perform public.monitor_avaliar(e, '2026-12-14 12:20+00');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'offline'$s$, 0);
    -- sábado: nada
    update public.monitor_dispositivos set offline_desde = '2026-12-19 12:00+00' where id = 'mo-d1';
    perform public.monitor_avaliar(e, '2026-12-19 15:00+00');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'offline'$s$, 0);
    -- segunda 19:00 → 20:00 (fora do expediente): nada
    update public.monitor_dispositivos set offline_desde = '2026-12-14 22:00+00' where id = 'mo-d1';
    perform public.monitor_avaliar(e, '2026-12-14 23:00+00');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'offline'$s$, 0);
    -- terça 08:40, desligada desde a noite: conta a partir das 8h → 40 min → atenção
    perform public.monitor_avaliar(e, '2026-12-15 11:40+00');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'offline' and gravidade = 'atencao' and chamado_id is null$s$, 1);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO07 pessoal: offline nunca alerta; 16 dias sem contato alerta, mas não com o responsável de férias', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.pessoa(e, 'mo-p1');
    perform harness.pessoa(e, 'mo-p2', 'ferias');
    perform harness.mon_ativo(e, 'mo-nb1', 'hardware', 'Notebook', null, 'mo-p1');
    perform harness.mon_ativo(e, 'mo-nb2', 'hardware', 'Notebook', null, 'mo-p2');
    perform harness.mon_disp(e, 'mo-d1', 'mo-nb1', false, now() - interval '3 days');
    perform harness.mon_disp(e, 'mo-d2', 'mo-nb2', false, now() - interval '16 days');
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas$s$, 0);
    perform harness.espera($s$select 1 from public.monitor_eventos where dispositivo_id = 'mo-d2' and tipo = 'ausente_ignorado' and ignorado$s$, 1);
    update public.monitor_dispositivos set offline_desde = now() - interval '16 days', ultimo_contato = now() - interval '16 days' where id = 'mo-d1';
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'sem_contato' and dispositivo_id = 'mo-d1' and gravidade = 'atencao'$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mo-d2'$s$, 0);
  end $x$$q$);

-- Queda geral, um por vez, instável e silêncio ----------------------------------------------------------
select harness.rodar('monitoramento', 'MO08 queda geral: 3 de 4 do local caíram juntos = 1 alerta do local, sem os individuais', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-s1', 'rede', 'Switch', 'mo-l1');
    perform harness.mon_ativo(e, 'mo-s2', 'rede', 'Switch', 'mo-l1');
    perform harness.mon_ativo(e, 'mo-s3', 'rede', 'Roteador', 'mo-l1');
    perform harness.mon_ativo(e, 'mo-s4', 'rede', 'Firewall', 'mo-l1');
    perform harness.mon_disp(e, 'mo-d1', 'mo-s1', false, now() - interval '12 minutes');
    perform harness.mon_disp(e, 'mo-d2', 'mo-s2', false, now() - interval '11 minutes');
    perform harness.mon_disp(e, 'mo-d3', 'mo-s3', false, now() - interval '12 minutes');
    perform harness.mon_disp(e, 'mo-d4', 'mo-s4', true);
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'queda_geral' and local_id = 'mo-l1' and status = 'aberto'$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'offline'$s$, 0);
    perform harness.espera($s$select 1 from public.monitor_eventos where tipo = 'suprimido_queda' and ignorado$s$, 3);
    perform harness.espera($s$select 1 from public.chamados where ativo_id like 'mo-s%'$s$, 0);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO09 um por vez: nova queda com o alerta aberto só soma ocorrência', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-srv', 'hardware', 'Servidor', 'mo-l1');
    perform harness.mon_disp(e, 'mo-d1', 'mo-srv', false, now() - interval '30 minutes');
    perform public.monitor_avaliar(e, now());
    update public.monitor_dispositivos set offline_desde = now() - interval '12 minutes' where id = 'mo-d1';
    perform public.monitor_avaliar(e, now());
    perform public.monitor_avaliar(e, now() + interval '1 minute');
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mo-d1'$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mo-d1' and tipo = 'offline' and ocorrencias = 2$s$, 1);
    perform harness.espera($s$select 1 from public.chamados where ativo_id = 'mo-srv'$s$, 1);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO10 instável: 3 quedas em 1 hora = 1 alerta "conexão instável"', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-srv', 'hardware', 'Servidor', 'mo-l1');
    perform harness.mon_disp(e, 'mo-d1', 'mo-srv', true);
    insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, em) values
      (e, 'mo-d1', 'desligou', now() - interval '50 minutes'), (e, 'mo-d1', 'desligou', now() - interval '30 minutes');
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'instavel'$s$, 0);
    insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, em) values (e, 'mo-d1', 'desligou', now() - interval '10 minutes');
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'instavel' and dispositivo_id = 'mo-d1' and gravidade = 'atencao'$s$, 1);
    -- 2 horas depois, estável: fecha sozinho
    perform public.monitor_avaliar(e, now() + interval '2 hours');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'instavel' and status = 'fechado'$s$, 1);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO11 silenciado (manutenção) não abre alerta e o descarte fica no histórico', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-srv', 'hardware', 'Servidor', 'mo-l1');
    perform harness.mon_disp(e, 'mo-d1', 'mo-srv', false, now() - interval '20 minutes');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.monitor_silenciar(null, 'mo-d1', null, now() + interval '1 day', 'Manutenção programada');
    reset role;
    perform set_config('request.jwt.claims', '', true);
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mo-d1' and tipo = 'offline'$s$, 0);
    perform harness.espera($s$select 1 from public.monitor_eventos where dispositivo_id = 'mo-d1' and tipo = 'silenciado' and ignorado$s$, 1);
    -- silêncio vencido: volta a valer
    perform public.monitor_avaliar(e, now() + interval '2 days');
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mo-d1' and tipo = 'offline' and status = 'aberto'$s$, 1);
  end $x$$q$);

-- Saúde com histerese ------------------------------------------------------------------------------------
select harness.rodar('monitoramento', 'MO12 disco: abre com 2 leituras ≥ 90%, segue aberto em 87%, fecha abaixo de 85%', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.mon_snap('node//pc1', '{"disco_pct": 95}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'disco'$s$, 0);
    perform harness.mon_snap('node//pc1', '{"disco_pct": 95}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'disco' and status = 'aberto'$s$, 1);
    perform harness.mon_snap('node//pc1', '{"disco_pct": 87}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'disco' and status = 'aberto'$s$, 1);
    perform harness.mon_snap('node//pc1', '{"disco_pct": 80}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'disco' and status = 'aberto'$s$, 0);
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'disco' and status = 'fechado'$s$, 1);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO12b memória alta: pico isolado não abre; 3 leituras seguidas ≥ 90% abrem; segue aberto em 85%; fecha abaixo de 80%', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    -- pico isolado (a leitura seguinte baixa e zera a contagem)
    perform harness.mon_snap('node//pc1', '{"memoria_pct": 97, "cpu_pct": 40}');
    perform harness.mon_snap('node//pc1', '{"memoria_pct": 50}');
    perform harness.mon_snap('node//pc1', '{"memoria_pct": 96}');
    perform harness.mon_snap('node//pc1', '{"memoria_pct": 95}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'memoria'$s$, 0);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//pc1' and ram_pct = 95 and cpu_pct = 40$s$, 1);
    perform harness.mon_snap('node//pc1', '{"memoria_pct": 93}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'memoria' and status = 'aberto' and gravidade = 'atencao'$s$, 1);
    -- retrato sem leitura de memória não zera nem conta
    perform harness.mon_snap('node//pc1', '{}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'memoria' and status = 'aberto'$s$, 1);
    perform harness.mon_snap('node//pc1', '{"memoria_pct": 85}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'memoria' and status = 'aberto'$s$, 1);
    perform harness.mon_snap('node//pc1', '{"memoria_pct": 70}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'memoria' and status = 'aberto'$s$, 0);
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'memoria' and status = 'fechado'$s$, 1);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO12c memória alta: silenciado não abre; leitura velha (agente mudo) não conta', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_disp(e, 'mo-d1', null, true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.monitor_silenciar(null, 'mo-d1', null, now() + interval '1 day', 'Manutenção');
    reset role;
    perform set_config('request.jwt.claims', '', true);
    perform harness.mon_snap('node//mo-d1', '{"memoria_pct": 97}');
    perform harness.mon_snap('node//mo-d1', '{"memoria_pct": 97}');
    perform harness.mon_snap('node//mo-d1', '{"memoria_pct": 97}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'memoria'$s$, 0);
    perform harness.espera($s$select 1 from public.monitor_eventos where dispositivo_id = 'mo-d1' and tipo = 'silenciado' and ignorado$s$, 1);
    -- leitura com mais de 30 min: fora da regra (sem silêncio, 1 dia depois)
    perform public.monitor_avaliar(e, now() + interval '2 days');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'memoria'$s$, 0);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO13 antivírus desligado em 2 leituras abre; religou fecha; Windows sem atualização há 60 dias alerta', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.mon_snap('node//pc1', '{"antivirus_ok": false}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'antivirus'$s$, 0);
    perform harness.mon_snap('node//pc1', '{"antivirus_ok": false}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'antivirus' and status = 'aberto'$s$, 1);
    perform harness.mon_snap('node//pc1', '{"antivirus_ok": true}');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'antivirus' and status = 'fechado'$s$, 1);
    perform harness.mon_snap('node//pc1', jsonb_build_object('ultima_atualizacao_windows', current_date - 60));
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'windows' and status = 'aberto'$s$, 1);
  end $x$$q$);

-- Chamado ------------------------------------------------------------------------------------------------
select harness.rodar('monitoramento', 'MO14 voltou ao normal: o alerta fecha e o chamado ganha nota interna, sem ser encerrado', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-srv', 'hardware', 'Servidor', 'mo-l1');
    perform harness.mon_disp(e, 'mo-d1', 'mo-srv', false, now() - interval '20 minutes');
    perform public.monitor_avaliar(e, now());
    update public.monitor_dispositivos set online = true, offline_desde = null where id = 'mo-d1';
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mo-d1' and status = 'fechado' and not fechado_manual$s$, 1);
    perform harness.espera($s$select 1 from public.chamados c join public.chamado_mensagens m on m.chamado_id = c.id
      where c.ativo_id = 'mo-srv' and c.status = 'aberto' and m.eh_nota_interna and m.texto like '%voltou ao normal%'$s$, 1);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO15 crítico não abre chamado quando a configuração não deixa', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    update public.monitor_config set critico_abre_chamado = false where empresa_id = e;
    perform harness.mon_ativo(e, 'mo-srv', 'hardware', 'Servidor', 'mo-l1');
    perform harness.mon_disp(e, 'mo-d1', 'mo-srv', false, now() - interval '20 minutes');
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas where dispositivo_id = 'mo-d1' and gravidade = 'critico' and chamado_id is null$s$, 1);
    perform harness.espera($s$select 1 from public.chamados where ativo_id = 'mo-srv'$s$, 0);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO16 suporte de T.I. vira o alerta em chamado (com o equipamento); fechar à mão não reabre no mesmo episódio', 'ok', null, null,
  $q$do $x$ declare e text; v text; begin
    e := harness.mon_cenario();
    perform harness.imob_pessoa(e, 'mo-sup', 'ti_suporte', '00000000-0000-0000-0000-0000000000a2');
    perform harness.mon_ativo(e, 'mo-pc', 'hardware', 'Desktop', null);
    perform harness.mon_disp(e, 'mo-d1', 'mo-pc', true);
    update public.monitor_dispositivos set disco_pct = 95, disco_altas = 2 where id = 'mo-d1';
    perform public.monitor_avaliar(e, now());
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    set local role authenticated;
    v := public.monitor_virar_chamado((select id from public.monitor_alertas where tipo = 'disco'));
    perform harness.espera(format($s$select 1 from public.chamados where id = %L and solicitante_id = 'mo-sup' and ativo_id = 'mo-pc'$s$, v), 1);
    perform public.monitor_fechar_alerta((select id from public.monitor_alertas where tipo = 'disco'));
    reset role;
    perform set_config('request.jwt.claims', '', true);
    perform public.monitor_avaliar(e, now());
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'disco' and status <> 'fechado'$s$, 0);
  end $x$$q$);

-- Telas e permissões -------------------------------------------------------------------------------------
select harness.rodar('monitoramento', 'MO17 colaborador não abre o painel do monitoramento', 'bloqueado', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.imob_pessoa(e, 'mo-colab', 'colaborador', '00000000-0000-0000-0000-0000000000a4');
    perform harness.como('00000000-0000-0000-0000-0000000000a4');
    set local role authenticated;
    perform public.monitor_painel();
  end $x$$q$);

select harness.rodar('monitoramento', 'MO18 colaborador não lê os dispositivos', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.imob_pessoa(e, 'mo-colab', 'colaborador', '00000000-0000-0000-0000-0000000000a4');
    perform harness.mon_disp(e, 'mo-d1', null, true);
    perform harness.como('00000000-0000-0000-0000-0000000000a4');
    set local role authenticated;
    perform harness.espera($s$select 1 from public.monitor_dispositivos$s$, 0);
  end $x$$q$);

select harness.rodar('monitoramento', 'MO19 suporte de T.I. vê o painel, mas não mexe nas configurações', 'bloqueado', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.imob_pessoa(e, 'mo-sup', 'ti_suporte', '00000000-0000-0000-0000-0000000000a2');
    perform harness.mon_disp(e, 'mo-d1', null, true);
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    set local role authenticated;
    if jsonb_array_length(public.monitor_painel() -> 'dispositivos') <> 1 then raise exception 'painel sem o dispositivo'; end if;
    perform public.monitor_salvar_config('{"tol_sempre_min": 20}');
  end $x$$q$);

select harness.rodar('monitoramento', 'MO20 outra empresa não vê os dispositivos do cliente', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_disp(e, 'mo-d1', null, true);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    set local role authenticated;
    perform harness.espera($s$select 1 from public.monitor_dispositivos$s$, 0);
    if jsonb_array_length(public.monitor_painel() -> 'dispositivos') <> 0 then raise exception 'viu dispositivo de outra empresa'; end if;
  end $x$$q$);

select harness.rodar('monitoramento', 'MO21 administrador gera a chave (só o hash fica guardado), ajusta as regras e vincula o sem ficha', 'ok', null, null,
  $q$do $x$ declare e text; k text; begin
    e := harness.mon_cenario();
    perform harness.mon_ativo(e, 'mo-srv', 'hardware', 'Servidor', 'mo-l1');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    k := public.monitor_gerar_chave();
    perform public.monitor_salvar_config('{"tol_sempre_min": 20, "mesh_url": "https://mesh.exemplo.com.br/"}');
    reset role;
    perform set_config('request.jwt.claims', '', true);
    perform harness.espera(format($s$select 1 from public.monitor_config where empresa_id = %L and chave_hash = encode(sha256(convert_to(%L, 'UTF8')), 'hex')
      and chave_hash <> %L and tol_sempre_min = 20 and mesh_url = 'https://mesh.exemplo.com.br'$s$, e, k, k), 1);
    -- a chave nova funciona no recebimento (e a do cenário deixou de valer)
    set local role service_role;
    perform public.monitor_receber(k, jsonb_build_object('tipo', 'snapshot', 'dispositivos', jsonb_build_array(
      jsonb_build_object('node_id', 'node//srv', 'nome', 'srv', 'online', false, 'ultimo_contato', now() - interval '15 minutes'))));
    reset role;
    -- 15 min offline com tolerância de 20: sem alerta de offline
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'offline'$s$, 0);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.monitor_vincular((select id from public.monitor_dispositivos where node_id = 'node//srv'), 'mo-srv');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'sem_ficha' and status <> 'fechado'$s$, 0);
    perform harness.espera($s$select 1 from public.monitor_dispositivos where ativo_id = 'mo-srv' and vinculo_manual and vigilancia is null$s$, 1);
    if (public.monitor_painel() -> 'dispositivos' -> 0 ->> 'vigilancia') <> 'sempre_ligado' then raise exception 'vigilância sugerida errada'; end if;
  end $x$$q$);

select harness.rodar('monitoramento', 'MO22 equipamento de outra empresa não é vinculado', 'erro: Equipamento não encontrado nesta empresa', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_disp(e, 'mo-d1', null, true);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.monitor_vincular('mo-d1', 'ast-1');
  end $x$$q$);
