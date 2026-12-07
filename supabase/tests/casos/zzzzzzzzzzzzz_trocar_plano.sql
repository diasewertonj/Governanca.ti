\set colab1 '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'

-- 07/12 · Minha assinatura: troca de plano pelo responsável da conta.
-- Conta em teste troca na hora; conta que já pagou vira pedido que a plataforma aplica.

select harness.rodar('trocar_plano', 'TP01 conta em teste troca de plano na hora', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('essencial');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    if public.trocar_meu_plano('profissional') <> 'trocado' then raise exception 'não trocou'; end if;
    perform harness.espera(format($s$select 1 from public.contas where id = %L and plano = 'profissional'$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.plataforma_eventos where conta_id = %L and acao = 'plano_mudou'$s$, v ->> 'conta_id'), 1);
  end $x$$q$);
select harness.rodar('trocar_plano', 'TP02 o mesmo plano é recusado', 'erro: Este já é o plano da conta.', null, null,
  $q$do $x$ begin
    perform harness.cliente('essencial');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform public.trocar_meu_plano('essencial');
  end $x$$q$);
select harness.rodar('trocar_plano', 'TP03 plano fora do site é recusado', 'erro: Escolha um dos planos à venda.', null, null,
  $q$do $x$ begin
    perform harness.cliente('essencial');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform public.trocar_meu_plano('interno');
  end $x$$q$);
select harness.rodar('trocar_plano', 'TP04 conta paga vira pedido; a plataforma atende e o plano muda', 'ok', null, null,
  $q$do $x$ declare v jsonb; p bigint; begin
    update public.planos set preco_assento = 10 where id in ('essencial', 'profissional');
    v := harness.cliente('essencial');
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_registrar_pagamento(v ->> 'conta_id', 30, 'pix', current_date, current_date + 30);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    if public.trocar_meu_plano('profissional') <> 'pedido' then raise exception 'não virou pedido'; end if;
    perform harness.espera(format($s$select 1 from public.contas where id = %L and plano = 'essencial'$s$, v ->> 'conta_id'), 1);
    select id into p from public.pedidos_assinatura where conta_id = v ->> 'conta_id' and tipo = 'trocar_plano' and atendido_em is null;
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_atender_pedido(p);
    perform harness.espera(format($s$select 1 from public.contas where id = %L and plano = 'profissional'$s$, v ->> 'conta_id'), 1);
  end $x$$q$);
select harness.rodar('trocar_plano', 'TP05 colaborador não troca o plano', 'bloqueado', :'colab1', null,
  $q$select public.trocar_meu_plano('profissional')$q$);
