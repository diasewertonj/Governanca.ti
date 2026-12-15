-- 15/12 · Monitoramento: link opcional para baixar o agente (monitor_config.agente_link).
-- Usa harness.mon_cenario / harness.como (zzzzzzzzzzzzzzzzz_monitoramento.sql).

select harness.rodar('monitor_agente_link', 'AL01 salva e lê o link; limpar o campo apaga; sem o campo mantém', 'ok', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.monitor_salvar_config('{"agente_link": " https://mesh.exemplo.com.br/agent?id=abc "}');
    if public.monitor_painel() -> 'config' ->> 'agente_link' is distinct from 'https://mesh.exemplo.com.br/agent?id=abc' then raise exception 'link não voltou no painel'; end if;
    if public.monitor_painel_conta() -> 'config' ->> 'agente_link' is null then raise exception 'link não voltou no painel da conta'; end if;
    perform public.monitor_salvar_config('{"tol_sempre_min": 20}');
    if public.monitor_painel() -> 'config' ->> 'agente_link' is null then raise exception 'link foi apagado sem pedir'; end if;
    perform public.monitor_salvar_config('{"agente_link": ""}');
    if public.monitor_painel() -> 'config' ->> 'agente_link' is not null then raise exception 'link não foi limpo'; end if;
  end $x$$q$);

select harness.rodar('monitor_agente_link', 'AL02 recusa link que não é http(s)', 'erro: O link de instalação do agente precisa começar com http:// ou https://', null, null,
  $q$do $x$ declare e text; begin
    e := harness.mon_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.monitor_salvar_config('{"agente_link": "ftp://mesh.exemplo.com.br/agent"}');
  end $x$$q$);
