\set dono '{"sub":"00000000-0000-0000-0000-000000000099","email":"dono@plataforma.test","role":"authenticated"}'
\set sup1 '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'

-- Fase 13.5 · Assinatura por assento, com pagamento registrado à mão. Usa harness.cliente
-- (zzzz_plataforma.sql): conta em teste + empresa + administrador 00..91 (responsável pela conta).

create function harness.pessoa(p_emp text, p_id text, p_status text default 'ativo', p_tipo text default 'colaborador',
                               p_matricula text default null) returns void
language plpgsql as $f$
begin
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id, tipo_vinculo)
  values (p_id, coalesce(p_matricula, 'M-' || p_id), 'Pessoa ' || p_id, p_id || '@assento.test', 'Analista',
          (select d.id from public.departamentos d where d.empresa_id = p_emp order by d.nome limit 1),
          p_status, 'colaborador', current_date, p_emp, p_tipo);
end $f$;

create function harness.como(p_uid text) returns void language sql as $f$
  select set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_uid), true)
$f$;

-- Assentos e valor --------------------------------------------------------------------------------
select harness.rodar('assinatura', 'AS01 assento = pessoa gerenciada: ativos e de férias contam; desligado, externo e perfil de acesso não', 'ok', null, null,
  $q$do $x$ declare v jsonb; e2 text; begin
    v := harness.cliente('profissional');
    perform harness.pessoa(v ->> 'empresa_id', 'as-a');
    perform harness.pessoa(v ->> 'empresa_id', 'as-b', 'ferias');
    perform harness.pessoa(v ->> 'empresa_id', 'as-c', 'desligado');
    perform harness.pessoa(v ->> 'empresa_id', 'as-d', 'ativo', 'externo');
    perform harness.pessoa(v ->> 'empresa_id', 'as-e', 'ativo', 'colaborador', 'EXT-ABC123');
    perform harness.como('00000000-0000-0000-0000-000000000099');
    e2 := public.plataforma_criar_empresa(v ->> 'conta_id', 'Filial');
    perform set_config('request.jwt.claims', '', true);
    perform harness.pessoa(e2, 'as-f');
    -- administrador + as-a + as-b na matriz, as-f na filial
    if public.assentos_da_conta(v ->> 'conta_id') <> 4 then
      raise exception 'assentos errados: %', public.assentos_da_conta(v ->> 'conta_id');
    end if;
    perform harness.espera(format($s$select 1 from public.assentos_por_empresa(%L) where empresa_id = %L and assentos = 1$s$, v ->> 'conta_id', e2), 1);
  end $x$$q$);

select harness.rodar('assinatura', 'AS02 valor = máximo(assentos, mínimo) × preço da faixa − desconto da conta', 'ok', null, null,
  $q$do $x$ declare v jsonb; r jsonb; begin
    v := harness.cliente('essencial');
    perform harness.pessoa(v ->> 'empresa_id', 'as-g');
    update public.planos set preco_assento = 10, minimo_assentos = 5 where id = 'essencial';
    r := public.valor_da_conta(v ->> 'conta_id');
    if (r ->> 'assentos')::int <> 2 or (r ->> 'cobrados')::int <> 5 or (r ->> 'valor')::numeric <> 50 then raise exception 'mínimo: %', r; end if;
    update public.contas set desconto_pct = 10 where id = v ->> 'conta_id';
    if (public.valor_da_conta(v ->> 'conta_id') ->> 'valor')::numeric <> 45 then raise exception 'desconto da conta'; end if;
    update public.planos set volume_a_partir = 5, volume_desconto = 20 where id = 'essencial';
    r := public.valor_da_conta(v ->> 'conta_id');
    if (r ->> 'preco_faixa')::numeric <> 8 or (r ->> 'valor')::numeric <> 36 then raise exception 'volume: %', r; end if;
  end $x$$q$);

-- Ciclo de vida ------------------------------------------------------------------------------------
select harness.rodar('assinatura', 'AS03 teste → fim do teste (só leitura) → pagamento registrado → ativa e grava', 'ok', null, null,
  $q$do $x$ declare v jsonb; ok boolean := false; begin
    v := harness.cliente();
    update public.contas set teste_ate = current_date - 1 where id = v ->> 'conta_id';
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform harness.espera($s$select 1 from public.minha_conta() where situacao = 'teste_vencido' and sou_responsavel$s$, 1);
    begin
      insert into public.departamentos (id, nome, codigo) values ('dep-as1', 'X', 'X');
    exception when others then
      ok := sqlerrm like 'O teste grátis terminou%';
    end;
    if not ok then raise exception 'teste vencido gravou'; end if;
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_registrar_pagamento(v ->> 'conta_id', 99.90, 'pix', current_date, current_date + 30, 'Primeiro mês');
    perform harness.espera(format($s$select 1 from public.contas where id = %L and situacao = 'ativa' and pago_ate = current_date + 30$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.plataforma_eventos where conta_id = %L and acao = 'pagamento_registrado'$s$, v ->> 'conta_id'), 1);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform harness.espera($s$select 1 from public.minha_conta() where situacao = 'ativa' and pago_ate = current_date + 30$s$, 1);
    insert into public.departamentos (id, nome, codigo) values ('dep-as2', 'X', 'X');
  end $x$$q$);

select harness.rodar('assinatura', 'AS04 em atraso até 7 dias: aviso e continua gravando', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    update public.contas set situacao = 'ativa', pago_ate = current_date - 3 where id = v ->> 'conta_id';
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform harness.espera($s$select 1 from public.minha_conta() where situacao = 'em_atraso' and dias_atraso = 3$s$, 1);
    insert into public.departamentos (id, nome, codigo) values ('dep-as3', 'X', 'X');
  end $x$$q$);

select harness.rodar('assinatura', 'AS05 atraso de 8 dias: só leitura com a mensagem do atraso',
  'erro: O pagamento da assinatura está atrasado há mais de 7 dias: o sistema está só para leitura. O responsável pela conta regulariza em Administração › Minha assinatura.', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    update public.contas set situacao = 'ativa', pago_ate = current_date - 8 where id = v ->> 'conta_id';
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform harness.espera($s$select 1 from public.departamentos$s$, 6);
    insert into public.departamentos (id, nome, codigo) values ('dep-as4', 'X', 'X');
  end $x$$q$);

select harness.rodar('assinatura', 'AS06 atraso de 30 dias: suspensa (sem acesso, dados guardados, vê o motivo)', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    update public.contas set situacao = 'ativa', pago_ate = current_date - 30 where id = v ->> 'conta_id';
    perform harness.como('00000000-0000-0000-0000-000000000091');
    if public.empresa_atual() is not null then raise exception 'entrou na empresa'; end if;
    perform harness.espera($s$select 1 from public.minhas_empresas()$s$, 0);
    perform harness.espera($s$select 1 from public.minha_conta() where situacao = 'suspensa' and motivo like 'pagamento atrasado%'$s$, 1);
    perform set_config('request.jwt.claims', '', true);
    perform harness.espera(format($s$select 1 from public.departamentos where empresa_id = %L$s$, v ->> 'empresa_id'), 6);
  end $x$$q$);

select harness.rodar('assinatura', 'AS07 reativar a suspensa que estava em teste vencido continua só leitura (não vira ativa)', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    update public.contas set teste_ate = current_date - 2 where id = v ->> 'conta_id';
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'suspensa', 'Conferência');
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'ativa');
    perform harness.espera(format($s$select 1 from public.contas where id = %L and situacao = 'teste' and pago_ate is null$s$, v ->> 'conta_id'), 1);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform harness.espera($s$select 1 from public.minha_conta() where situacao = 'teste_vencido'$s$, 1);
  end $x$$q$);

select harness.rodar('assinatura', 'AS08 conta liberada não "ativa" sem pagamento',
  'erro: A conta não está suspensa nem cancelada. Para ativar a assinatura, registre o pagamento.', :'dono', null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'ativa');
  end $x$$q$);

-- Registro de pagamento ---------------------------------------------------------------------------
select harness.rodar('assinatura', 'AS09 suporte de T.I. não registra pagamento', 'bloqueado', :'sup1', 'authenticated',
  $q$select public.plataforma_registrar_pagamento('conta-0001', 10, 'pix', current_date, current_date + 30)$q$);
select harness.rodar('assinatura', 'AS10 navegador não chama o ponto de entrada do pagamento direto', 'bloqueado', :'sup1', 'authenticated',
  $q$select public.registrar_pagamento_conta('conta-0001', 10, 'pix', current_date, current_date + 30)$q$);
select harness.rodar('assinatura', 'AS11 pagamento exige valor', 'erro: Informe o valor pago.', :'dono', null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_registrar_pagamento(v ->> 'conta_id', 0, 'pix', current_date, current_date + 30);
  end $x$$q$);
select harness.rodar('assinatura', 'AS12 período pago com fim antes do início é recusado',
  'erro: Informe o período pago (de e até), com o fim depois do início.', :'dono', null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_registrar_pagamento(v ->> 'conta_id', 10, 'boleto', current_date, current_date - 1);
  end $x$$q$);
select harness.rodar('assinatura', 'AS13 webhook (service_role) com a mesma referência não registra duas vezes e não encurta o pago até', 'ok', null, null,
  $q$do $x$ declare v jsonb; a bigint; b bigint; begin
    v := harness.cliente();
    set local role service_role;
    a := public.registrar_pagamento_conta(v ->> 'conta_id', 100, 'cartao', current_date, current_date + 60, null, 'asaas', 'pay_123');
    b := public.registrar_pagamento_conta(v ->> 'conta_id', 100, 'cartao', current_date, current_date + 60, null, 'asaas', 'pay_123');
    perform public.registrar_pagamento_conta(v ->> 'conta_id', 50, 'pix', current_date - 30, current_date, null, 'asaas', 'pay_old');
    reset role;
    if a <> b then raise exception 'duplicou'; end if;
    perform harness.espera(format($s$select 1 from public.pagamentos_conta where conta_id = %L$s$, v ->> 'conta_id'), 2);
    perform harness.espera(format($s$select 1 from public.contas where id = %L and pago_ate = current_date + 60$s$, v ->> 'conta_id'), 1);
  end $x$$q$);

-- Pedidos, Minha assinatura e exportação ----------------------------------------------------------
select harness.rodar('assinatura', 'AS14 "Quero assinar" vira pedido único no painel e é atendido pelo pagamento', 'ok', null, null,
  $q$do $x$ declare v jsonb; a bigint; b bigint; r jsonb; begin
    v := harness.cliente();
    update public.contas set teste_ate = current_date - 1 where id = v ->> 'conta_id';
    perform harness.como('00000000-0000-0000-0000-000000000091');
    a := public.pedir_assinatura('assinar', null, '1.0');
    b := public.pedir_assinatura('assinar', null, '1.0');
    if a <> b then raise exception 'pedido repetido'; end if;
    perform harness.como('00000000-0000-0000-0000-000000000099');
    r := public.plataforma_resumo();
    if not exists (select 1 from jsonb_array_elements(r -> 'pedidos') p where p ->> 'conta_id' = v ->> 'conta_id' and p ->> 'tipo' = 'assinar') then
      raise exception 'pedido fora do resumo: %', r -> 'pedidos';
    end if;
    perform public.plataforma_registrar_pagamento(v ->> 'conta_id', 30, 'transferencia', current_date, current_date + 30);
    perform harness.espera(format($s$select 1 from public.pedidos_assinatura where conta_id = %L and atendido_em is null$s$, v ->> 'conta_id'), 0);
  end $x$$q$);
select harness.rodar('assinatura', 'AS15 pedir cancelamento exige motivo', 'erro: Conte o motivo do cancelamento.', null, null,
  $q$do $x$ begin
    perform harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform public.pedir_assinatura('cancelar', ' ');
  end $x$$q$);
select harness.rodar('assinatura', 'AS16 quem não é responsável pela conta não vê a assinatura', 'bloqueado', :'sup1', 'authenticated',
  $q$select public.minha_assinatura()$q$);
select harness.rodar('assinatura', 'AS17 Minha assinatura: assentos por empresa, valor, pagamentos e pedidos', 'ok', null, null,
  $q$do $x$ declare v jsonb; m jsonb; begin
    v := harness.cliente('essencial');
    update public.planos set preco_assento = 10, minimo_assentos = 1 where id = 'essencial';
    perform harness.pessoa(v ->> 'empresa_id', 'as-h');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    m := public.minha_assinatura();
    if m ->> 'situacao' <> 'teste' or (m ->> 'dias_restantes')::int <> 14 or (m -> 'valor' ->> 'valor')::numeric <> 20
       or jsonb_array_length(m -> 'empresas') <> 1 or (m -> 'empresas' -> 0 ->> 'assentos')::int <> 2
       or jsonb_array_length(m -> 'pagamentos') <> 0 then
      raise exception 'minha assinatura errada: %', m;
    end if;
  end $x$$q$);
select harness.rodar('assinatura', 'AS18 exportação traz só as empresas da conta', 'ok', null, null,
  $q$do $x$ declare v jsonb; d jsonb; begin
    v := harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    d := public.exportar_dados_conta();
    if jsonb_array_length(d -> 'tabelas' -> 'colaboradores') <> 1 or jsonb_array_length(d -> 'tabelas' -> 'departamentos') <> 6
       or exists (select 1 from jsonb_array_elements(d -> 'tabelas' -> 'colaboradores') c where c ->> 'empresa_id' <> v ->> 'empresa_id') then
      raise exception 'exportação errada';
    end if;
  end $x$$q$);

-- Painel: desconto, pedidos, avisos e resumo -------------------------------------------------------
select harness.rodar('assinatura', 'AS19 desconto vai para a trilha; fora de 0 a 100 é recusado', 'erro: Informe um desconto de 0 a 100%.', :'dono', null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_definir_desconto(v ->> 'conta_id', 15);
    perform harness.espera(format($s$select 1 from public.plataforma_eventos where conta_id = %L and acao = 'desconto_mudou'$s$, v ->> 'conta_id'), 1);
    perform public.plataforma_definir_desconto(v ->> 'conta_id', 120);
  end $x$$q$);
select harness.rodar('assinatura', 'AS20 receita estimada soma as contas ativas pelo valor por assento', 'ok', null, null,
  $q$do $x$ declare v jsonb; r0 numeric; r1 numeric; begin
    v := harness.cliente('essencial');
    update public.planos set preco_assento = 10, minimo_assentos = 3 where id = 'essencial';
    perform harness.como('00000000-0000-0000-0000-000000000099');
    r0 := (public.plataforma_resumo() ->> 'receita_estimada')::numeric;
    perform public.plataforma_registrar_pagamento(v ->> 'conta_id', 30, 'pix', current_date, current_date + 30);
    r1 := (public.plataforma_resumo() ->> 'receita_estimada')::numeric;
    if r1 - r0 <> 30 then raise exception 'receita: % → %', r0, r1; end if;
    perform harness.espera(format($s$select 1 from public.plataforma_contas() where id = %L and assentos = 1 and valor_estimado = 30$s$, v ->> 'conta_id'), 1);
  end $x$$q$);
select harness.rodar('assinatura', 'AS21 gancho de e-mail: aviso de 3 dias do teste fica guardado uma vez, sem envio', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    update public.contas set teste_ate = current_date + 3 where id = v ->> 'conta_id';
    perform public.gerar_avisos_assinatura();
    perform public.gerar_avisos_assinatura();
    perform harness.espera(format($s$select 1 from public.avisos_assinatura where conta_id = %L and tipo = 'teste_3_dias'
      and enviado_em is null and 'dono@cliente.test' = any (destinatarios)$s$, v ->> 'conta_id'), 1);
  end $x$$q$);
select harness.rodar('assinatura', 'AS22 cancelar guarda os dados e mostra a exclusão prevista em 90 dias', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_definir_situacao(v ->> 'conta_id', 'cancelada', 'Pedido do cliente');
    if (public.plataforma_conta(v ->> 'conta_id') ->> 'exclusao_prevista')::date <> current_date + 90 then raise exception 'prazo de exclusão'; end if;
    perform set_config('request.jwt.claims', '', true);
    perform harness.espera(format($s$select 1 from public.colaboradores where empresa_id = %L$s$, v ->> 'empresa_id'), 1);
  end $x$$q$);
