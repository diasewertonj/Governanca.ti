\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'

-- Achados do teste "como usuário" · Equipamento, termo, imobilizado (22/12).
-- Cada caso desfaz o que gravou (harness.rodar); o preparo como postgres fica dentro do próprio caso.

-- 1 · "Assinar como T.I.": o responsável do documento é quem assinou --------------------
select harness.rodar('achados_2212_equipamento', 'EQ1 admin assina o termo gerado pelo suporte e vira o responsável T.I.', 'ok', null, null,
  $q$do $x$ begin
    update public.termos_responsabilidade set forma_assinatura = 'pendente' where id = 'tr-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.aceitar_termo('tr-1');
    perform harness.espera($s$select 1 from public.termos_responsabilidade t
                              where t.id = 'tr-1' and t.aceite_ti_por = 'emp-admin' and t.responsavel_ti_id = 'emp-admin'
                                and t.responsavel_ti_nome = (select nome from public.colaboradores where id = 'emp-admin')$s$, 1);
    -- o nome do responsável de termo assinado não muda por fora
    update public.termos_responsabilidade set responsavel_ti_nome = 'Sergio Suporte' where id = 'tr-1';
    perform harness.espera($s$select 1 from public.termos_responsabilidade
                              where id = 'tr-1' and responsavel_ti_nome = (select nome from public.colaboradores where id = 'emp-admin')$s$, 1);
  end $x$$q$);

-- Reteste 23/12 (A): o que o colaborador aceitou fica congelado
select harness.rodar('achados_2212_equipamento', 'EQ1b colaborador aceita (responsável Sup); T.I. assina depois: responsável e hash não mudam, quem assinou fica à parte', 'ok', null, null,
  $q$do $x$ declare v_hash text; begin
    update public.termos_responsabilidade set forma_assinatura = 'pendente' where id = 'tr-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.aceitar_termo('tr-1');
    reset role;
    select hash_conteudo into v_hash from public.termos_responsabilidade where id = 'tr-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.aceitar_termo('tr-1');
    reset role;
    perform harness.espera(format($s$select 1 from public.termos_responsabilidade t
                              where t.id = 'tr-1' and t.responsavel_ti_id = 'emp-sup' and t.responsavel_ti_nome = 'Sup'
                                and t.aceite_ti_por = 'emp-admin' and t.aceite_ti_nome = (select nome from public.colaboradores where id = 'emp-admin')
                                and t.status_assinatura = 'assinado' and t.hash_conteudo = %L$s$, v_hash), 1);
  end $x$$q$);
select harness.rodar('achados_2212_equipamento', 'EQ1c depois do aceite do colaborador, itens/cláusula não mudam',
  'erro: O colaborador já aceitou este documento: o conteúdo não muda. Para corrigir, gere um novo termo/recibo.', null, null,
  $q$do $x$ begin
    update public.termos_responsabilidade set forma_assinatura = 'pendente' where id = 'tr-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.aceitar_termo('tr-1');
    reset role;
    update public.termos_responsabilidade set texto_clausula = 'Cláusula trocada depois' where id = 'tr-1';
  end $x$$q$);

-- 6/7 · Custódia carimbada pelo banco (quem entregou, quem devolveu, hora real) --------
select harness.rodar('achados_2212_equipamento', 'EQ2 repasse grava justificativa, quem entregou e quem registrou a devolução', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    perform public.transferir_custodia('ast-1', 'emp-outro', null, 'Troca de função aprovada pelo gestor');
    perform harness.espera($s$select 1 from public.historico_custodia
                              where id = 'h-1' and data_devolucao is not null and devolvido_em is not null and devolvido_por = 'emp-sup'$s$, 1);
    perform harness.espera($s$select 1 from public.historico_custodia
                              where ativo_id = 'ast-1' and colaborador_id = 'emp-outro' and data_devolucao is null
                                and entregue_por = 'emp-sup' and observacoes like '%justificativa: Troca de função aprovada pelo gestor'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_equipamento', 'EQ3 o navegador não escolhe quem entregou nem quem devolveu', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, entregue_por, devolvido_por)
    values ('h-eq3', 'ast-2', 'emp-outro', 'Outro', current_date, 'emp-admin', 'emp-admin');
    perform harness.espera($s$select 1 from public.historico_custodia where id = 'h-eq3' and entregue_por = 'emp-sup' and devolvido_por is null$s$, 1);
    update public.historico_custodia set entregue_por = 'emp-admin' where id = 'h-eq3';
    perform harness.espera($s$select 1 from public.historico_custodia where id = 'h-eq3' and entregue_por = 'emp-sup'$s$, 1);
  end $x$$q$);

-- 45 · Manutenção encerrada: corrigir e desfazer ----------------------------------------
select harness.rodar('achados_2212_equipamento', 'EQ4 suporte corrige a manutenção concluída e desfaz a conclusão', 'ok', null, null,
  $q$do $x$ begin
    insert into public.manutencoes (id, ativo_id, tipo, descricao, aberta_em, concluida_em, status, custo)
    values ('mn-eq', 'ast-2', 'corretiva', 'Tela piscando', '2026-11-01', '2026-11-05', 'concluida', 100);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.corrigir_manutencao('mn-eq', '{"descricao":"Tela piscando (cabo flat)","numero_os":"OS-77","custo":"180.5","concluida_em":"2026-11-06","observacoes":"Troca do cabo"}'::jsonb);
    perform harness.espera($s$select 1 from public.manutencoes where id = 'mn-eq' and descricao = 'Tela piscando (cabo flat)'
                              and numero_os = 'OS-77' and custo = 180.50 and concluida_em = '2026-11-06' and corrigido_por = 'emp-sup'$s$, 1);
    perform public.reabrir_manutencao('mn-eq', 'Defeito voltou no dia seguinte');
    perform harness.espera($s$select 1 from public.manutencoes where id = 'mn-eq' and status = 'em_andamento' and concluida_em is null
                              and encerrado_por is null and observacoes like '%Conclusão desfeita em %: Defeito voltou no dia seguinte'$s$, 1);
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-2' and status = 'manutencao'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_equipamento', 'EQ5 colaborador não corrige manutenção', 'bloqueado', null, null,
  $q$do $x$ begin
    insert into public.manutencoes (id, ativo_id, tipo, descricao, aberta_em, concluida_em, status)
    values ('mn-eq', 'ast-2', 'corretiva', 'Tela piscando', '2026-11-01', '2026-11-05', 'concluida');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.corrigir_manutencao('mn-eq', '{"descricao":"Outra coisa"}'::jsonb);
  end $x$$q$);
select harness.rodar('achados_2212_equipamento', 'EQ6 conclusão antes da abertura é recusada', 'erro: A conclusão não pode ser anterior à abertura', null, null,
  $q$do $x$ begin
    insert into public.manutencoes (id, ativo_id, tipo, descricao, aberta_em, concluida_em, status)
    values ('mn-eq', 'ast-2', 'corretiva', 'Tela piscando', '2026-11-01', '2026-11-05', 'concluida');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.corrigir_manutencao('mn-eq', '{"descricao":"Tela","concluida_em":"2026-10-01"}'::jsonb);
  end $x$$q$);
select harness.rodar('achados_2212_equipamento', 'EQ7 desfazer exige motivo', 'erro: Informe o motivo para desfazer (mínimo 5 caracteres)', null, null,
  $q$do $x$ begin
    insert into public.manutencoes (id, ativo_id, tipo, descricao, aberta_em, concluida_em, status)
    values ('mn-eq', 'ast-2', 'corretiva', 'Tela piscando', '2026-11-01', '2026-11-05', 'concluida');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.reabrir_manutencao('mn-eq', 'x');
  end $x$$q$);
select harness.rodar('achados_2212_equipamento', 'EQ8 não desfaz se já há outra manutenção em andamento', 'erro: O equipamento #P2 já tem outra manutenção em andamento', null, null,
  $q$do $x$ begin
    insert into public.manutencoes (id, ativo_id, tipo, descricao, aberta_em, concluida_em, status)
    values ('mn-eq', 'ast-2', 'corretiva', 'Tela piscando', '2026-11-01', '2026-11-05', 'concluida'),
           ('mn-eq2', 'ast-2', 'preventiva', 'Limpeza', '2026-12-01', null, 'em_andamento');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}', true);
    set local role authenticated;
    perform public.reabrir_manutencao('mn-eq', 'Defeito voltou');
  end $x$$q$);

-- 48 · Baixa por venda exige valor maior que zero ---------------------------------------
select harness.rodar('achados_2212_equipamento', 'EQ9 baixa por venda com R$ 0,00 é recusada',
  'erro: Informe o valor de venda (maior que zero). Se não houve pagamento, use o destino "Doação".', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.transferir_custodia('ast-2', null, 'Devolvido para baixa');
    perform public.baixar_ativo('ast-2', '{"motivo":"obsoleto","destino":"venda","valor_venda":"0"}'::jsonb);
  end $x$$q$);
select harness.rodar('achados_2212_equipamento', 'EQ10 baixa por venda com valor grava', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.transferir_custodia('ast-2', null, 'Devolvido para baixa');
    perform public.baixar_ativo('ast-2', '{"motivo":"obsoleto","destino":"venda","valor_venda":"150"}'::jsonb);
    perform harness.espera($s$select 1 from public.ativo_baixas where ativo_id = 'ast-2' and valor_venda = 150 and estornada_em is null$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_equipamento', 'EQ11 imobilizado: baixa por venda sem valor é recusada',
  'erro: Informe o valor de venda (maior que zero). Se não houve pagamento, use o destino "Doação".', null, null,
  $q$do $x$ declare e text := (select empresa_id from public.colaboradores where id = 'emp-colab'); begin
    insert into public.locais (id, empresa_id, nome) values ('eq-l1', e, 'Depósito EQ');
    insert into public.imobilizados (id, empresa_id, tag, descricao, tipo, local_id) values ('eq-im1', e, 'IMB-EQ1', 'Mesa', 'moveis', 'eq-l1');
    update public.imobilizados set situacao = 'baixado', baixa_data = current_date, baixa_motivo = 'obsoleto',
           baixa_destino = 'venda', baixa_valor_venda = 0 where id = 'eq-im1';
  end $x$$q$);
