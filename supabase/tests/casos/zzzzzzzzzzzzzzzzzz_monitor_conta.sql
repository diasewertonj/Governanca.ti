-- 14/12 · Menu Monitoramento: visão da conta (principal vê as gerenciadas), dados da máquina e
-- "Criar equipamento com esses dados" (monitor_vincular_ficha_nova).
-- Usa harness.mon_cenario / mon_ativo / mon_disp / mon_snap (zzzzzzzzzzzzzzzzz_monitoramento.sql) e
-- harness.imob_pessoa (imobilizado). mc_conta cria a gerenciada com um administrador próprio (00..96).

create function harness.mc_conta() returns jsonb
language plpgsql as $f$
declare e text; e2 text;
begin
  e := harness.mon_cenario();
  perform harness.como('00000000-0000-0000-0000-000000000099');
  e2 := public.plataforma_criar_empresa((select conta_id from public.empresas where id = e), 'Gerenciada');
  perform set_config('request.jwt.claims', '', true);
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000096', 'adm@gerenciada.test');
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id, auth_user_id)
  values ('mc-adm2', 'M-ADM2', 'Admin Gerenciada', 'adm@gerenciada.test', 'T.I.',
          (select d.id from public.departamentos d where d.empresa_id = e2 order by d.nome limit 1),
          'ativo', 'ti_admin', current_date, e2, '00000000-0000-0000-0000-000000000096');
  perform harness.mon_disp(e, 'mc-p1', null, true);
  perform harness.mon_disp(e2, 'mc-g1', null, false, now() - interval '1 hour');
  return jsonb_build_object('e', e, 'e2', e2);
end $f$;

select harness.rodar('monitor_conta', 'MC01 T.I. da principal vê as máquinas de todas as empresas da conta, com a empresa de cada uma', 'ok', null, null,
  $q$do $x$ declare v jsonb; p jsonb; begin
    v := harness.mc_conta();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', v ->> 'e', true);
    set local role authenticated;
    p := public.monitor_painel_conta();
    if not (p ->> 'principal')::boolean then raise exception 'deveria ser a principal'; end if;
    if jsonb_array_length(p -> 'dispositivos') <> 2 then raise exception 'esperava 2 máquinas, veio %', jsonb_array_length(p -> 'dispositivos'); end if;
    if jsonb_array_length(p -> 'empresas') <> 2 then raise exception 'esperava 2 empresas'; end if;
    if not exists (select 1 from jsonb_array_elements(p -> 'dispositivos') x where x ->> 'id' = 'mc-g1' and x ->> 'empresa_id' = v ->> 'e2') then
      raise exception 'sem a máquina da gerenciada';
    end if;
    -- online primeiro
    if (p -> 'dispositivos' -> 0 ->> 'id') <> 'mc-p1' then raise exception 'online deveria vir primeiro'; end if;
  end $x$$q$);

select harness.rodar('monitor_conta', 'MC02 T.I. da gerenciada vê só as máquinas dela', 'ok', null, null,
  $q$do $x$ declare v jsonb; p jsonb; begin
    v := harness.mc_conta();
    perform harness.como('00000000-0000-0000-0000-000000000096');
    set local role authenticated;
    p := public.monitor_painel_conta();
    if (p ->> 'principal')::boolean then raise exception 'gerenciada não é principal'; end if;
    if jsonb_array_length(p -> 'dispositivos') <> 1 or (p -> 'dispositivos' -> 0 ->> 'id') <> 'mc-g1' then
      raise exception 'gerenciada viu máquina de outra empresa: %', p -> 'dispositivos';
    end if;
    if jsonb_array_length(p -> 'empresas') <> 1 then raise exception 'gerenciada viu outra empresa'; end if;
  end $x$$q$);

select harness.rodar('monitor_conta', 'MC03 outra conta não vê nada da conta do cliente', 'ok', null, null,
  $q$do $x$ declare p jsonb; begin
    perform harness.mc_conta();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    set local role authenticated;
    p := public.monitor_painel_conta();
    if exists (select 1 from jsonb_array_elements(p -> 'dispositivos') x where x ->> 'id' in ('mc-p1', 'mc-g1')) then
      raise exception 'viu máquina de outra conta';
    end if;
  end $x$$q$);

select harness.rodar('monitor_conta', 'MC04 colaborador não abre o retrato da conta', 'bloqueado', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.imob_pessoa(e, 'mc-colab', 'colaborador', '00000000-0000-0000-0000-0000000000a4');
    perform harness.como('00000000-0000-0000-0000-0000000000a4');
    set local role authenticated;
    perform public.monitor_painel_conta();
  end $x$$q$);

select harness.rodar('monitor_conta', 'MC05 o retrato grava fabricante, modelo, série, MAC, bateria e disco; o que não vem fica como estava', 'ok', null, null,
  $q$do $x$ begin
    perform harness.mon_cenario();
    perform harness.mon_snap('node//nb9', '{"hostname": "NB-0009", "fabricante": "Dell Inc.", "modelo": "Latitude 5440", "serie": "7XK2Q3",
      "mac": "AA:BB:CC:DD:EE:01", "bateria": true, "disco_gb": 476.9}');
    perform harness.mon_snap('node//nb9', '{"modelo": ""}');
    perform harness.espera($s$select 1 from public.monitor_dispositivos where node_id = 'node//nb9' and fabricante = 'Dell Inc.'
      and modelo = 'Latitude 5440' and serie = '7XK2Q3' and mac = 'AA:BB:CC:DD:EE:01' and bateria and disco_gb = 476.9$s$, 1);
  end $x$$q$);

select harness.rodar('monitor_conta', 'MC06 suporte cria a ficha com os dados da máquina nova: vincula e fecha o "sem ficha"', 'ok', null, null,
  $q$do $x$ declare e text; d text; begin
    e := harness.mon_cenario();
    perform harness.imob_pessoa(e, 'mc-sup', 'ti_suporte', '00000000-0000-0000-0000-0000000000a2');
    perform harness.mon_snap('node//nova', '{"hostname": "PC-NOVO-01", "serie": "SN-NOVO"}');
    d := (select id from public.monitor_dispositivos where node_id = 'node//nova');
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'sem_ficha' and status = 'aberto'$s$, 1);
    -- a ficha nasce depois (o técnico revisa e salva no cadastro)
    perform harness.mon_ativo(e, 'mc-novo', 'hardware', 'Desktop', null, null, false, 'PC-NOVO-01');
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    set local role authenticated;
    perform public.monitor_vincular_ficha_nova(d, 'mc-novo');
    reset role;
    perform set_config('request.jwt.claims', '', true);
    perform harness.espera(format($s$select 1 from public.monitor_dispositivos where id = %L and ativo_id = 'mc-novo' and vinculo_manual$s$, d), 1);
    perform harness.espera($s$select 1 from public.monitor_alertas where tipo = 'sem_ficha' and status <> 'fechado'$s$, 0);
    perform harness.espera(format($s$select 1 from public.monitor_eventos where dispositivo_id = %L and tipo = 'vinculado'$s$, d), 1);
  end $x$$q$);

select harness.rodar('monitor_conta', 'MC07 ficha que não é da máquina (nome e série diferentes) não é vinculada', 'erro: A ficha não tem o nome da máquina nem o número de série deste dispositivo', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.mon_snap('node//nova', '{"hostname": "PC-NOVO-01", "serie": "SN-NOVO"}');
    perform harness.mon_ativo(e, 'mc-outro', 'hardware', 'Desktop', null, null, false, 'PC-OUTRO');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.monitor_vincular_ficha_nova((select id from public.monitor_dispositivos where node_id = 'node//nova'), 'mc-outro');
  end $x$$q$);

select harness.rodar('monitor_conta', 'MC08 da principal não se cria ficha para máquina da gerenciada (vale só na empresa dela)', 'erro: Dispositivo não encontrado nesta empresa', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.mc_conta();
    perform harness.mon_ativo(v ->> 'e', 'mc-x', 'hardware', 'Desktop', null, null, false, 'mc-g1');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform set_config('app.empresa', v ->> 'e', true);
    set local role authenticated;
    perform public.monitor_vincular_ficha_nova('mc-g1', 'mc-x');
  end $x$$q$);
