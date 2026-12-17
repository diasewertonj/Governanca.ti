-- 17/12 · Limite de envios do conector (monitor-receber): por IP, por chave, bloqueio após chaves
-- erradas e acesso só da função de servidor. O tempo dentro de um teste é fixo (uma transação):
-- para "passar o tempo", o teste recua janela_inicio/bloqueado_ate direto na tabela.

create function harness.lim_conferir(p_ip text, p_chave text) returns jsonb
language plpgsql as $f$
declare v jsonb;
begin
  set local role service_role;
  v := public.monitor_limite_conferir(p_ip, p_chave);
  reset role;
  return v;
end $f$;

create function harness.lim_falha(p_ip text) returns jsonb
language plpgsql as $f$
declare v jsonb;
begin
  set local role service_role;
  v := public.monitor_limite_falha(p_ip);
  reset role;
  return v;
end $f$;

create function harness.lim_sucesso(p_ip text) returns void
language plpgsql as $f$
begin
  set local role service_role;
  perform public.monitor_limite_sucesso(p_ip);
  reset role;
end $f$;

select harness.rodar('limite_monitor', 'LM01 envio normal é permitido e a chave não fica guardada em texto', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.lim_conferir('10.0.0.1', 'chave-de-teste-do-conector-123');
    if (v ->> 'permitido')::boolean is not true then raise exception 'deveria permitir: %', v; end if;
    perform harness.espera($s$select 1 from public.monitor_limite where tipo = 'chave'
      and alvo = encode(sha256(convert_to('chave-de-teste-do-conector-123', 'UTF8')), 'hex')$s$, 1);
    perform harness.espera($s$select 1 from public.monitor_limite where alvo like '%chave-de-teste%'$s$, 0);
  end $x$$q$);

select harness.rodar('limite_monitor', 'LM02 a 121ª chamada da mesma chave no minuto recebe limite com Retry-After', 'ok', null, null,
  $q$do $x$ declare v jsonb; i int; begin
    -- IPs diferentes para testar só o limite da chave
    for i in 1..120 loop
      v := harness.lim_conferir('10.1.0.' || (i % 100), 'chave-limite-por-chave-0001');
      if (v ->> 'permitido')::boolean is not true then raise exception 'chamada % recusada cedo: %', i, v; end if;
    end loop;
    v := harness.lim_conferir('10.1.1.1', 'chave-limite-por-chave-0001');
    if (v ->> 'permitido')::boolean or v ->> 'motivo' <> 'limite' then raise exception 'deveria limitar: %', v; end if;
    if (v ->> 'retry_after')::int not between 1 and 60 then raise exception 'retry_after fora: %', v; end if;
    -- outra chave segue normal
    v := harness.lim_conferir('10.1.1.2', 'outra-chave-qualquer-000001');
    if (v ->> 'permitido')::boolean is not true then raise exception 'outra chave deveria passar: %', v; end if;
  end $x$$q$);

select harness.rodar('limite_monitor', 'LM03 a janela passou: a chave volta a ser aceita', 'ok', null, null,
  $q$do $x$ declare v jsonb; i int; begin
    for i in 1..121 loop
      v := harness.lim_conferir('10.2.0.' || (i % 100), 'chave-janela-0000000000001');
    end loop;
    if (v ->> 'permitido')::boolean then raise exception 'deveria estar no limite'; end if;
    update public.monitor_limite set janela_inicio = now() - interval '61 seconds' where tipo = 'chave';
    v := harness.lim_conferir('10.2.1.1', 'chave-janela-0000000000001');
    if (v ->> 'permitido')::boolean is not true then raise exception 'nova janela deveria permitir: %', v; end if;
  end $x$$q$);

select harness.rodar('limite_monitor', 'LM04 limite por IP vale mesmo trocando de chave a cada envio', 'ok', null, null,
  $q$do $x$ declare v jsonb; i int; begin
    for i in 1..240 loop
      v := harness.lim_conferir('10.3.0.9', 'chave-variada-' || lpad(i::text, 12, '0'));
      if (v ->> 'permitido')::boolean is not true then raise exception 'chamada % recusada cedo: %', i, v; end if;
    end loop;
    v := harness.lim_conferir('10.3.0.9', 'chave-variada-nova-0000001');
    if (v ->> 'permitido')::boolean or v ->> 'motivo' <> 'limite' then raise exception 'IP deveria estar no limite: %', v; end if;
    v := harness.lim_conferir('10.3.0.10', 'chave-variada-nova-0000001');
    if (v ->> 'permitido')::boolean is not true then raise exception 'outro IP deveria passar: %', v; end if;
  end $x$$q$);

select harness.rodar('limite_monitor', 'LM05 5 chaves erradas seguidas bloqueiam o IP por 30 min (até com a chave certa)', 'ok', null, null,
  $q$do $x$ declare v jsonb; i int; begin
    for i in 1..4 loop
      v := harness.lim_falha('10.4.0.1');
      if (v ->> 'bloqueado')::boolean then raise exception 'bloqueou cedo na %', i; end if;
    end loop;
    v := harness.lim_falha('10.4.0.1');
    if (v ->> 'bloqueado')::boolean is not true or (v ->> 'retry_after')::int <> 1800 then raise exception 'deveria bloquear: %', v; end if;
    v := harness.lim_conferir('10.4.0.1', 'chave-de-teste-do-conector-123');
    if (v ->> 'permitido')::boolean or v ->> 'motivo' <> 'bloqueado' then raise exception 'IP deveria estar bloqueado: %', v; end if;
    if (v ->> 'retry_after')::int not between 1700 and 1800 then raise exception 'retry_after fora: %', v; end if;
    -- acerto não tira o bloqueio ativo
    perform harness.lim_sucesso('10.4.0.1');
    v := harness.lim_conferir('10.4.0.1', 'chave-de-teste-do-conector-123');
    if (v ->> 'permitido')::boolean then raise exception 'acerto não pode desbloquear'; end if;
    -- outro IP não é afetado
    v := harness.lim_conferir('10.4.0.2', 'chave-de-teste-do-conector-123');
    if (v ->> 'permitido')::boolean is not true then raise exception 'outro IP deveria passar: %', v; end if;
    -- passado o bloqueio, volta
    update public.monitor_limite set bloqueado_ate = now() - interval '1 second' where tipo = 'ip_falha' and alvo = '10.4.0.1';
    v := harness.lim_conferir('10.4.0.1', 'chave-de-teste-do-conector-123');
    if (v ->> 'permitido')::boolean is not true then raise exception 'bloqueio vencido deveria liberar: %', v; end if;
  end $x$$q$);

select harness.rodar('limite_monitor', 'LM06 acerto zera a sequência de erros (4 erros + acerto + 4 erros não bloqueia)', 'ok', null, null,
  $q$do $x$ declare v jsonb; i int; begin
    for i in 1..4 loop perform harness.lim_falha('10.5.0.1'); end loop;
    perform harness.lim_sucesso('10.5.0.1');
    for i in 1..4 loop v := harness.lim_falha('10.5.0.1'); end loop;
    if (v ->> 'bloqueado')::boolean then raise exception 'não deveria bloquear: %', v; end if;
  end $x$$q$);

select harness.rodar('limite_monitor', 'LM07 o login do app não lê a tabela de limites', 'ok', null, null,
  $q$do $x$ declare n int; begin
    perform harness.lim_falha('10.6.0.1');
    perform harness.cliente('profissional');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    begin
      select count(*) into n from public.monitor_limite;
      raise exception 'leu a tabela (% linhas)', n;
    exception when insufficient_privilege then null;
    end;
  end $x$$q$);

select harness.rodar('limite_monitor', 'LM08 o login do app não chama a conferência do limite', 'bloqueado', null, null,
  $q$do $x$ begin
    perform harness.cliente('profissional');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.monitor_limite_conferir('10.7.0.1', 'chave-qualquer-com-tamanho');
  end $x$$q$);

select harness.rodar('limite_monitor', 'LM09 anônimo não chama o registro de falha (não dá para bloquear o IP dos outros)', 'bloqueado', null, null,
  $q$do $x$ begin
    set local role anon;
    perform public.monitor_limite_falha('10.8.0.1');
  end $x$$q$);
