-- =============================================================================
-- Fase 13.1 (c) — Funções do servidor com guarda de empresa
-- -----------------------------------------------------------------------------
-- As 73 funções com privilégio de dono (security definer) não passam pela RLS.
-- Revisão uma a uma:
--
-- A) Recebem um id → conferem a empresa do registro (exigir_mesma_empresa) — 25:
--    aceitar_termo, ajustar_assentos_licenca, anonimizar_colaborador, aprovar_pedido,
--    avaliar_chamado, cancelar_chamado, cancelar_processo, cancelar_termos_nao_assinados,
--    contestar_termo, corrigir_item_processo, desfazer_equipamento_processo,
--    desfazer_item_processo, desfazer_pagamento, liberar_assento, mudar_status_pedido,
--    reabrir_chamado, reabrir_processo, receber_pedido, registrar_compra_pedido,
--    renovar_contrato, resolver_chamado, responder_contestacao, salvar_contrato,
--    salvar_rateio, solicitar_compra
-- B) Listam, somam ou mexem em várias linhas → filtram pela empresa atual — 20:
--    ativos_visiveis, contratos_visiveis, licencas_visiveis, contratos_resumo,
--    licencas_resumo, recorrente_resumo, pedidos_solicitados, pedidos_visiveis,
--    posso_ver_pedido, pessoas_para_aprovacao, premissas_financeiras_ler,
--    custos_area_gestor, custos_da_minha_area, salvar_premissas_financeiras,
--    fechar_imobilizado, reabrir_imobilizado, previa_uso_real, limpar_base,
--    iniciar_uso_real (logins e arquivos só da empresa), gerar_faturas_previstas
--    (a rotina diária roda para cada empresa ativa)
-- C) Já reescritas em (a)/(b): meu_papel, meu_colaborador_id (pelo vínculo),
--    gerar_codigo_chamado, gerar_codigo_termo (contadores) — 4
-- D) Gatilhos (triggers) — 21: agem sobre a linha que disparou, que já passou pela
--    regra de empresa; as linhas que criam herdam a empresa (padrão empresa_atual()) e
--    a guarda de linha (aa_guarda_empresa) recusa qualquer gravação em outra empresa:
--    aplicar_movimento_estoque, cancelar_faturas_automaticas_futuras, carimbar_criacao,
--    carimbar_mensagem_pedido, carimbar_resposta_mensagem, guard_colaborador_role,
--    guard_colaborador_status, lembrete_carimbar, licenca_registrar_evento,
--    manter_status_manutencao, processo_item_auditar, processo_item_carimbar,
--    registrar_alteracao_item_pedido, registrar_atribuicao_licenca,
--    registrar_atribuicao_linha, registrar_cadastro_evento, registrar_evento_chamado,
--    registrar_evento_pedido, tocar_chamado_na_mensagem, vincular_auth_colaborador,
--    vincular_colaborador_auth
-- E) Sem dado de empresa — 3: sou_gestor e pode_pedir_compra (derivam de
--    meu_colaborador_id/meu_papel, já por empresa), rls_auto_enable (padrão do Supabase)
--
-- Os corpos abaixo são os de produção com a guarda/filtro acrescentados (gerados a
-- partir das definições atuais; nada mais muda). Reexecutável.
-- =============================================================================

-- aceitar_termo
CREATE OR REPLACE FUNCTION public.aceitar_termo(p_termo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t     public.termos_responsabilidade%rowtype;
  v_eu    text := public.meu_colaborador_id();
  v_papel text := public.meu_papel();
  v_hash  text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.termos_responsabilidade', p_termo);
  select * into v_t from public.termos_responsabilidade where id = p_termo for update;
  if not found or v_eu is null then
    raise exception 'Termo não encontrado ou sem permissão' using errcode = '42501';
  end if;
  -- (termo cancelado: o gatilho proteger_termo recusa a gravação com a mensagem própria)
  if v_t.forma_assinatura in ('documento', 'dispensada') or v_t.status_assinatura = 'assinado' then
    raise exception 'Este termo já foi encerrado (%).', v_t.forma_assinatura using errcode = '23514';
  end if;
  -- O aceite eletrônico só vale para termo em aberto (forma "pendente"); sem forma definida, recusa
  if v_t.forma_assinatura is distinct from 'pendente' then
    raise exception 'Este termo não está aberto para assinatura eletrônica.' using errcode = '23514';
  end if;
  -- Colaborador contestou e a T.I. ainda não respondeu: ninguém assina antes
  if v_t.contestacao_em is not null and v_t.contestacao_respondida_em is null then
    raise exception 'Aguardando resposta da T.I. à contestação: o termo não pode ser assinado agora.'
      using errcode = '23514';
  end if;

  -- "Impressão digital" do conteúdo aceito: prova que o termo não mudou depois
  v_hash := coalesce(v_t.hash_conteudo, encode(sha256(convert_to(jsonb_build_object(
    'codigo', v_t.codigo, 'tipo', v_t.tipo, 'colaborador', v_t.colaborador_id, 'nome', v_t.colaborador_nome,
    'ativos', v_t.ativo_ids, 'itens', v_t.itens, 'clausula', v_t.texto_clausula, 'documento', v_t.doc_codigo,
    'versao', v_t.doc_versao)::text, 'UTF8')), 'hex'));

  if v_eu = v_t.colaborador_id then
    if v_t.aceite_colaborador_em is not null then
      raise exception 'Você já aceitou este termo' using errcode = '23514';
    end if;
    update public.termos_responsabilidade
    set aceite_colaborador_em = now(), aceite_colaborador_uid = auth.uid(), hash_conteudo = v_hash
    where id = p_termo;
  elsif v_papel in ('ti_admin', 'ti_suporte') then
    if v_t.aceite_ti_em is not null then
      raise exception 'A T.I. já assinou este termo' using errcode = '23514';
    end if;
    update public.termos_responsabilidade
    set aceite_ti_em = now(), aceite_ti_por = v_eu, hash_conteudo = v_hash
    where id = p_termo;
  else
    raise exception 'Só o colaborador do termo ou a T.I. podem assinar' using errcode = '42501';
  end if;

  update public.termos_responsabilidade
  set status_assinatura = 'assinado', data_assinatura = now(), forma_assinatura = 'eletronica'
  where id = p_termo and aceite_colaborador_em is not null and aceite_ti_em is not null;

  return (select jsonb_build_object('colaborador', aceite_colaborador_em is not null, 'ti', aceite_ti_em is not null,
                                    'assinado', status_assinatura = 'assinado', 'hash', hash_conteudo)
          from public.termos_responsabilidade where id = p_termo);
end;
$function$;

-- ajustar_assentos_licenca
CREATE OR REPLACE FUNCTION public.ajustar_assentos_licenca(p_licenca text, p_total integer, p_valor_mensal numeric DEFAULT NULL::numeric, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_l         public.licencas_software%rowtype;
  v_em_uso    integer;
  v_motivo    text := btrim(coalesce(p_motivo, ''));
  v_contratado integer;
  v_valor     numeric(12,2);
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.licencas_software', p_licenca);
  if auth.uid() is not null and coalesce(public.meu_papel(), '') <> 'ti_admin' then
    raise exception 'Só o administrador da T.I. ajusta o total de assentos' using errcode = '42501';
  end if;
  if length(v_motivo) < 5 then
    raise exception 'Informe o motivo do ajuste (mínimo 5 caracteres)' using errcode = '23514';
  end if;
  if p_total is null or p_total < 0 then
    raise exception 'Total de assentos inválido' using errcode = '23514';
  end if;

  select * into v_l from public.licencas_software where id = p_licenca for update;
  if not found then
    raise exception 'Licença não encontrada' using errcode = 'P0002';
  end if;
  if v_l.status = 'inativa' then
    raise exception 'Licença inativa não muda de total. Reative-a antes' using errcode = '23514';
  end if;

  v_em_uso := jsonb_array_length(coalesce(v_l.colaboradores_ids, '[]'::jsonb));
  if p_total < v_em_uso then
    raise exception 'Assentos totais (%) não podem ser menos que os % em uso.', p_total, v_em_uso
      using errcode = '23514';
  end if;

  v_valor := v_l.valor_mensal;
  if v_l.forma_cobranca = 'contrato' and p_total is distinct from v_l.assentos_totais then
    select ci.quantidade_contratada into v_contratado
      from public.contrato_itens ci
      join public.contratos c on c.id = ci.contrato_id
     where ci.licenca_id = p_licenca and c.status = 'ativo' and ci.quantidade_contratada is not null
     order by c.inicio desc
     limit 1;
    if v_contratado is not null and p_total > v_contratado then
      raise exception 'Acima do contratado (%). Faça um aditivo/renovação do contrato com a nova quantidade ou um pedido de compra.', v_contratado
        using errcode = '23514';
    end if;
  elsif v_l.forma_cobranca = 'propria' and p_total is distinct from v_l.assentos_totais then
    if p_valor_mensal is null or p_valor_mensal < 0 then
      raise exception 'Informe o novo valor mensal da licença' using errcode = '23514';
    end if;
    v_valor := round(p_valor_mensal, 2);
  end if;

  perform set_config('app.motivo_licenca', v_motivo, true);
  update public.licencas_software set assentos_totais = p_total, valor_mensal = v_valor where id = p_licenca;
  perform set_config('app.motivo_licenca', '', true);
end;
$function$;

-- anonimizar_colaborador
CREATE OR REPLACE FUNCTION public.anonimizar_colaborador(p_colaborador text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c public.colaboradores%rowtype;
  v_rotulo text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.colaboradores', p_colaborador);
  if auth.uid() is not null and coalesce(public.meu_papel(), '') <> 'ti_admin' then
    raise exception 'Apenas ti_admin pode anonimizar dados pessoais' using errcode = '42501';
  end if;

  select * into v_c from public.colaboradores where id = p_colaborador for update;
  if not found then
    raise exception 'Colaborador não encontrado' using errcode = '42501';
  end if;
  if v_c.status <> 'desligado' then
    raise exception 'Desligue o colaborador antes de anonimizar' using errcode = '23514';
  end if;
  if exists (select 1 from public.ativos where custodiante_id = p_colaborador) then
    raise exception 'O colaborador ainda tem equipamentos sob custódia' using errcode = '23514';
  end if;

  v_rotulo := 'Titular anonimizado ' || left(md5(p_colaborador), 6);

  update public.colaboradores
  set nome = v_rotulo,
      email = 'anonimizado.' || left(md5(p_colaborador), 12) || '@anonimizado.invalid',
      matricula = 'ANON-' || left(md5(p_colaborador), 8),
      telefone = null,
      avatar_url = null,
      gestor_id = null,
      role = 'colaborador',
      auth_user_id = null
  where id = p_colaborador;

  update public.historico_custodia set colaborador_nome = v_rotulo where colaborador_id = p_colaborador;
  update public.chamados
  set solicitante_nome = v_rotulo, solicitante_email = 'anonimizado@anonimizado.invalid'
  where solicitante_id = p_colaborador;
  update public.chamados set tecnico_responsavel_nome = v_rotulo where tecnico_responsavel_id = p_colaborador;
  update public.chamado_mensagens set autor_nome = v_rotulo where autor_id = p_colaborador;
  update public.termos_responsabilidade
  set colaborador_nome = v_rotulo, colaborador_matricula = 'ANON-' || left(md5(p_colaborador), 8)
  where colaborador_id = p_colaborador;
end;
$function$;

-- aprovar_pedido
CREATE OR REPLACE FUNCTION public.aprovar_pedido(p_pedido text, p_aprovador text, p_forma text, p_obs text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_p     public.pedidos_compra%rowtype;
  v_eu    text := public.meu_colaborador_id();
  v_papel text := coalesce(public.meu_papel(), '');
  v_equipe boolean := v_papel in ('ti_admin', 'compras');
  v_nome  text;
  v_forn  text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  perform public.exigir_mesma_empresa('public.colaboradores', p_aprovador);
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  if not v_equipe and not (v_eu is not null and v_p.gestor_id = v_eu and p_aprovador = v_eu) then
    raise exception 'Só Compras, o administrador da T.I. ou o gestor de quem pediu registram a aprovação' using errcode = '42501';
  end if;
  if v_eu is not null and v_eu = v_p.solicitante_id then
    raise exception 'Quem pediu não pode registrar a aprovação do próprio pedido' using errcode = '23514';
  end if;
  -- Só depois da cotação (enviado e cotado); rascunho e devolvido ainda não chegaram lá
  if v_p.status not in ('em_cotacao', 'aguardando') then
    raise exception 'O pedido % não está aguardando aprovação (situação: %)', v_p.codigo, v_p.status using errcode = '23514';
  end if;
  select nome into v_nome from public.colaboradores where id = p_aprovador and status <> 'desligado';
  if v_nome is null then
    raise exception 'Escolha quem aprovou' using errcode = '23514';
  end if;
  if p_aprovador = v_p.solicitante_id then
    raise exception 'Quem pediu não pode aprovar o próprio pedido' using errcode = '23514';
  end if;
  if coalesce(p_forma, '') not in ('pessoalmente', 'email', 'mensagem', 'sistema', 'outro') then
    raise exception 'Diga como foi a aprovação' using errcode = '23514';
  end if;
  if not exists (select 1 from public.pedido_itens where pedido_id = p_pedido) then
    raise exception 'Inclua pelo menos um item' using errcode = '23514';
  end if;
  perform set_config('app.operacao_pedido', 'sim', true);
  perform set_config('app.motivo_pedido', 'Aprovado por ' || v_nome || ' (' || p_forma || ')' ||
                     coalesce(' — ' || nullif(btrim(coalesce(p_obs, '')), ''), ''), true);
  update public.pedido_itens i
     set marca = coalesce(o.marca, i.marca), modelo = coalesce(o.modelo, i.modelo), link = coalesce(o.link, i.link),
         imagem_url = coalesce(o.imagem_url, i.imagem_url),
         valor_unitario = case when o.valor > 0 then o.valor else i.valor_unitario end
    from public.pedido_cotacoes o
   where o.item_id = i.id and o.vencedora and i.pedido_id = p_pedido;
  select coalesce((select fornecedor_id from public.pedido_cotacoes where pedido_id = p_pedido and item_id is null and vencedora),
                  (select o.fornecedor_id from public.pedido_cotacoes o join public.pedido_itens i on i.id = o.item_id
                    where o.pedido_id = p_pedido and o.vencedora and o.fornecedor_id is not null order by i.ordem limit 1))
    into v_forn;
  update public.pedidos_compra
     set status = 'aprovado', aprovado_por = v_eu, aprovado_em = now(), aprovador_id = p_aprovador,
         aprovacao_forma = p_forma, aprovacao_obs = nullif(btrim(coalesce(p_obs, '')), ''), motivo = null,
         aprovado_gestor_por = case when p_aprovador = v_p.gestor_id then p_aprovador else aprovado_gestor_por end,
         aprovado_gestor_em = case when p_aprovador = v_p.gestor_id then now() else aprovado_gestor_em end,
         fornecedor_id = coalesce(v_forn, fornecedor_id)
   where id = p_pedido;
  perform set_config('app.operacao_pedido', '', true);
  perform set_config('app.motivo_pedido', '', true);
end;
$function$;

-- avaliar_chamado
CREATE OR REPLACE FUNCTION public.avaliar_chamado(p_chamado text, p_nota integer, p_comentario text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if p_nota is null or p_nota < 1 or p_nota > 5 then
    raise exception 'A avaliação vai de 1 a 5.' using errcode = 'check_violation';
  end if;
  update public.chamados
     set avaliacao = p_nota,
         avaliacao_comentario = nullif(btrim(coalesce(p_comentario, '')), '')
   where id = p_chamado and status = 'resolvido' and solicitante_id = public.meu_colaborador_id();
  if not found then
    raise exception 'Só quem abriu avalia, depois do chamado encerrado.' using errcode = 'insufficient_privilege';
  end if;
end;
$function$;

-- cancelar_chamado
CREATE OR REPLACE FUNCTION public.cancelar_chamado(p_chamado text, p_motivo text, p_detalhe text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ti     boolean := coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte');
  v_eu     text := public.meu_colaborador_id();
  v_c      public.chamados%rowtype;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if v_eu is null then
    raise exception 'Sessão sem colaborador.' using errcode = 'insufficient_privilege';
  end if;
  if p_motivo = 'outro' and coalesce(btrim(p_detalhe), '') = '' then
    raise exception 'Motivo "outro": descreva o motivo do cancelamento.' using errcode = 'check_violation';
  end if;

  select * into v_c from public.chamados where id = p_chamado for update;
  if not found
     or v_c.status in ('resolvido', 'cancelado')
     or not (v_ti or (v_c.solicitante_id = v_eu and v_c.status = 'aberto' and v_c.tipo = 'suporte')) then
    raise exception 'Não é possível cancelar este chamado.' using errcode = 'insufficient_privilege';
  end if;

  if v_c.tipo in ('onboarding', 'offboarding') then
    perform public.cancelar_processo(p_chamado, p_motivo, p_detalhe, false);
    return;
  end if;

  perform set_config('app.via_funcao', '1', true);
  update public.chamados
     set status = 'cancelado',
         cancelamento_motivo = p_motivo,
         cancelamento_detalhe = nullif(btrim(coalesce(p_detalhe, '')), ''),
         cancelado_por = v_eu
   where id = p_chamado;
  perform set_config('app.via_funcao', '', true);
end;
$function$;

-- cancelar_processo
CREATE OR REPLACE FUNCTION public.cancelar_processo(p_chamado text, p_motivo text, p_detalhe text, p_ciente boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_eu     text := public.meu_colaborador_id();
  v_c      public.chamados%rowtype;
  v_feitos text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if v_eu is null or coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. cancela uma admissão ou um desligamento.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_c from public.chamados where id = p_chamado for update;
  if not found or v_c.tipo not in ('onboarding', 'offboarding') or v_c.status in ('resolvido', 'cancelado') then
    raise exception 'Não é possível cancelar este processo.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_detalhe), '') = '' then
    raise exception 'Para cancelar uma admissão ou um desligamento, descreva o motivo.' using errcode = 'check_violation';
  end if;

  select string_agg(i.titulo, '; ' order by i.ordem) into v_feitos
    from public.processo_itens i
   where i.chamado_id = p_chamado and i.status = 'feito'
     and i.tipo in ('cadastro', 'conta', 'grupo_email', 'equipamento', 'acessorio', 'licenca', 'acesso_nexus',
                    'encerrar_recurso', 'devolver_equipamento', 'liberar_licenca', 'entregar_linha', 'liberar_linha');
  if v_feitos is not null and not coalesce(p_ciente, false) then
    raise exception 'Estes passos já foram feitos e precisam ser revertidos: %. Confirme que vai revertê-los para cancelar.', v_feitos
      using errcode = 'check_violation';
  end if;

  perform set_config('app.via_funcao', '1', true);
  update public.chamados
     set status = 'cancelado',
         cancelamento_motivo = p_motivo,
         cancelamento_detalhe = btrim(p_detalhe),
         cancelado_por = v_eu
   where id = p_chamado;
  perform set_config('app.via_funcao', '', true);

  if v_feitos is not null then
    insert into public.lembretes (titulo, descricao, vence_em, chamado_id, colaborador_id, criado_por)
    values ('Reverter passos do processo cancelado — ' || v_c.codigo,
            'Processo cancelado com passos já feitos. Reverter: ' || v_feitos || '. Motivo: ' || btrim(p_detalhe),
            current_date + 2, p_chamado, v_c.colaborador_id, v_eu);
  end if;
end;
$function$;

-- cancelar_termos_nao_assinados
CREATE OR REPLACE FUNCTION public.cancelar_termos_nao_assinados(p_chamado text, p_motivo text, p_ativo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  perform public.exigir_mesma_empresa('public.ativos', p_ativo);
  perform set_config('app.via_funcao', '1', true);
  update public.termos_responsabilidade t
     set cancelado_em = now(),
         cancelado_por = public.meu_colaborador_id(),
         cancelamento_motivo = p_motivo
   where t.chamado_id = p_chamado
     and t.cancelado_em is null
     and t.status_assinatura <> 'assinado'
     and t.aceite_colaborador_em is null
     and (p_ativo is null or coalesce(t.ativo_ids, '[]'::jsonb) ? p_ativo);
  perform set_config('app.via_funcao', '', true);
end;
$function$;

-- contestar_termo
CREATE OR REPLACE FUNCTION public.contestar_termo(p_termo text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t  public.termos_responsabilidade%rowtype;
  v_eu text := public.meu_colaborador_id();
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.termos_responsabilidade', p_termo);
  select * into v_t from public.termos_responsabilidade where id = p_termo for update;
  if not found or v_eu is null or v_t.colaborador_id is distinct from v_eu then
    raise exception 'Só o colaborador do termo pode contestá-lo.' using errcode = '42501';
  end if;
  if v_t.aceite_colaborador_em is not null or v_t.status_assinatura = 'assinado'
     or v_t.forma_assinatura in ('documento', 'dispensada') or v_t.cancelado_em is not null then
    raise exception 'Este termo não está mais aberto para contestação.' using errcode = '23514';
  end if;
  if length(coalesce(btrim(p_motivo), '')) < 5 then
    raise exception 'Explique o que está errado no termo.' using errcode = '23514';
  end if;
  update public.termos_responsabilidade
     set contestacao_motivo = btrim(p_motivo), contestacao_em = now(),
         contestacao_resposta = null, contestacao_respondida_em = null, contestacao_respondida_por = null
   where id = p_termo;

  if not exists (
    select 1 from public.lembretes
     where status = 'aberto' and titulo = 'Responder contestação do termo — ' || v_t.codigo
  ) then
    insert into public.lembretes (titulo, descricao, vence_em, chamado_id, colaborador_id, criado_por)
    values ('Responder contestação do termo — ' || v_t.codigo,
            v_t.colaborador_nome || ' contestou o termo: ' || btrim(p_motivo),
            current_date + 2, v_t.chamado_id, v_t.colaborador_id, v_eu);
  end if;
end;
$function$;

-- corrigir_item_processo
CREATE OR REPLACE FUNCTION public.corrigir_item_processo(p_item text, p_identificador text DEFAULT NULL::text, p_observacao text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_item    public.processo_itens%rowtype;
  v_status  text;
  v_ident   text := nullif(btrim(coalesce(p_identificador, '')), '');
  v_obs     text := nullif(btrim(coalesce(p_observacao, '')), '');
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.processo_itens', p_item);
  if auth.uid() is null or coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. corrige passos do processo' using errcode = '42501';
  end if;
  select * into v_item from public.processo_itens where id = p_item for update;
  if not found then
    raise exception 'Item não encontrado ou sem permissão' using errcode = '42501';
  end if;
  select status into v_status from public.chamados where id = v_item.chamado_id;
  if v_status in ('resolvido', 'cancelado') then
    raise exception 'O processo já foi encerrado: reabra o processo para corrigir o passo.' using errcode = '23514';
  end if;
  if v_item.status = 'pendente' then
    raise exception 'Este passo ainda está pendente: registre-o normalmente.' using errcode = '23514';
  end if;
  if v_ident is null and v_obs is null then
    raise exception 'Informe o que corrigir.' using errcode = '23514';
  end if;
  if v_ident is not null and v_item.tipo not in ('conta', 'grupo_email') then
    raise exception 'Só dá para corrigir o login ou e-mail de contas e grupos.' using errcode = '23514';
  end if;
  if v_item.status = 'nao_se_aplica' and v_obs is null then
    raise exception 'Informe o motivo de "não se aplica".' using errcode = '23514';
  end if;

  if v_ident is not null and v_item.recurso_id is not null then
    update public.colaborador_recursos set identificador = v_ident where id = v_item.recurso_id;
  end if;
  update public.processo_itens
     set identificador = coalesce(v_ident, identificador),
         observacao = coalesce(v_obs, observacao)
   where id = v_item.id;
end;
$function$;

-- desfazer_equipamento_processo
CREATE OR REPLACE FUNCTION public.desfazer_equipamento_processo(p_item text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.processo_itens', p_item);
  perform public.desfazer_item_processo(p_item, p_motivo, '{}'::jsonb);
end;
$function$;

-- desfazer_item_processo
CREATE OR REPLACE FUNCTION public.desfazer_item_processo(p_item text, p_motivo text, p_dados jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_item    public.processo_itens%rowtype;
  v_chamado public.chamados%rowtype;
  v_ativo   public.ativos%rowtype;
  v_rec     public.colaborador_recursos%rowtype;
  v_linha   public.linhas_telefonicas%rowtype;
  v_custodia public.historico_custodia%rowtype;
  v_mov     public.estoque_movimentos%rowtype;
  v_colab   text;
  v_motivo  text := btrim(coalesce(p_motivo, ''));
  v_termo   record;
  v_rotulo  text;
  v_saidas  int;
  v_devol   int;
  v_ids     jsonb;
  v_id      text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.processo_itens', p_item);
  if auth.uid() is null or coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. desfaz passos do processo' using errcode = '42501';
  end if;
  if length(v_motivo) < 5 then
    raise exception 'Explique o motivo para desfazer o passo.' using errcode = '23514';
  end if;

  select * into v_item from public.processo_itens where id = p_item for update;
  if not found then
    raise exception 'Item não encontrado ou sem permissão' using errcode = '42501';
  end if;
  select * into v_chamado from public.chamados where id = v_item.chamado_id for update;
  if v_chamado.status in ('resolvido', 'cancelado') then
    raise exception 'O processo já foi encerrado: reabra o processo para desfazer o passo.' using errcode = '23514';
  end if;
  if v_item.status = 'pendente' then
    raise exception 'Este passo ainda está pendente.' using errcode = '23514';
  end if;
  v_colab := v_chamado.colaborador_id;

  if v_item.status = 'feito' then
    -- Admissão ----------------------------------------------------------------------------
    if v_item.tipo = 'cadastro' then
      if exists (select 1 from public.processo_itens i
                  where i.chamado_id = v_chamado.id and i.id <> v_item.id and i.status = 'feito'
                    and i.tipo in ('conta', 'grupo_email', 'equipamento', 'acessorio', 'licenca', 'entregar_linha', 'acesso_nexus')) then
        raise exception 'Desfaça antes os passos que já usam esta pessoa (contas, equipamentos, acessórios, licenças, linhas e acesso).'
          using errcode = '23514';
      end if;
      update public.chamados set colaborador_id = null where id = v_chamado.id;

    elsif v_item.tipo in ('conta', 'grupo_email', 'acessorio') then
      if v_item.recurso_id is not null then
        select * into v_rec from public.colaborador_recursos where id = v_item.recurso_id for update;
        if found and v_rec.status <> 'ativo' then
          raise exception 'Este item já foi encerrado na ficha da pessoa: ajuste por lá.' using errcode = '23514';
        end if;
      end if;
      if v_item.tipo = 'acessorio' then
        if exists (select 1 from public.termos_responsabilidade t
                    where t.chamado_id = v_chamado.id and t.cancelado_em is null
                      and (t.status_assinatura = 'assinado' or t.aceite_colaborador_em is not null)) then
          raise exception 'O termo deste processo já foi assinado: devolva o acessório pela ficha da pessoa.' using errcode = '23514';
        end if;
        v_rotulo := 'Entrega desfeita no checklist ' || v_chamado.codigo || ' (' || v_item.titulo || ')';
        select count(*) into v_saidas from public.estoque_movimentos m
         where m.chamado_id = v_chamado.id and m.colaborador_id is not distinct from v_colab and m.tipo = 'saida'
           and (m.motivo = v_item.titulo or m.motivo like v_item.titulo || ' — %');
        select count(*) into v_devol from public.estoque_movimentos m
         where m.chamado_id = v_chamado.id and m.tipo = 'devolucao' and m.motivo like v_rotulo || '%';
        if v_saidas > v_devol then
          select * into v_mov from public.estoque_movimentos m
           where m.chamado_id = v_chamado.id and m.colaborador_id is not distinct from v_colab and m.tipo = 'saida'
             and (m.motivo = v_item.titulo or m.motivo like v_item.titulo || ' — %')
           order by m.criado_em desc limit 1;
          insert into public.estoque_movimentos (item_id, tipo, quantidade, colaborador_id, chamado_id, motivo, criado_por)
          values (v_mov.item_id, 'devolucao', v_mov.quantidade, v_colab, v_chamado.id, v_rotulo || ': ' || v_motivo,
                  public.meu_colaborador_id());
        end if;
        perform public.cancelar_termos_nao_assinados(v_chamado.id, 'Entrega de ' || v_item.titulo || ' desfeita no checklist: ' || v_motivo);
      end if;
      if nullif(p_dados ->> 'liberar_licenca_id', '') is not null and v_colab is not null then
        perform public.revogar_licenca(p_dados ->> 'liberar_licenca_id', v_colab);
      end if;
      update public.processo_itens set recurso_id = null where id = v_item.id;
      if v_item.recurso_id is not null then
        delete from public.colaborador_recursos where id = v_item.recurso_id;
      end if;

    elsif v_item.tipo = 'equipamento' then
      -- Ativo principal e os extras do kit
      v_ids := jsonb_build_array(v_item.ativo_id) || coalesce(v_item.ativos_extras, '[]'::jsonb);
      for v_id in select x from jsonb_array_elements_text(v_ids) x loop
        select * into v_ativo from public.ativos where id = v_id for update;
        if not found or v_ativo.custodiante_id is distinct from v_colab then
          raise exception 'O equipamento % já não está com esta pessoa: ajuste pela ficha do ativo.', coalesce(v_ativo.tag, '')
            using errcode = '23514';
        end if;
        for v_termo in
          select t.codigo, t.status_assinatura, t.aceite_colaborador_em
            from public.termos_responsabilidade t
           where t.chamado_id = v_chamado.id and t.cancelado_em is null
             and coalesce(t.ativo_ids, '[]'::jsonb) ? v_ativo.id
        loop
          if v_termo.status_assinatura = 'assinado' or v_termo.aceite_colaborador_em is not null then
            raise exception 'O termo % já foi assinado com este equipamento: faça a devolução pela ficha do ativo.', v_termo.codigo
              using errcode = '23514';
          end if;
        end loop;
      end loop;
      for v_id in select x from jsonb_array_elements_text(v_ids) x loop
        select * into v_ativo from public.ativos where id = v_id;
        perform public.cancelar_termos_nao_assinados(v_chamado.id, 'Entrega de ' || v_ativo.tag || ' desfeita no checklist: ' || v_motivo, v_ativo.id);
        update public.historico_custodia
           set data_devolucao = current_date,
               motivo_devolucao = 'Entrega desfeita no checklist ' || v_chamado.codigo || ': ' || v_motivo
         where ativo_id = v_ativo.id and colaborador_id = v_colab and data_devolucao is null;
        update public.ativos
           set custodiante_id = null, status = 'disponivel', data_entrega_atual = null
         where id = v_ativo.id;
      end loop;

    elsif v_item.tipo = 'licenca' then
      if v_item.licenca_id is not null and v_colab is not null then
        perform public.revogar_licenca(v_item.licenca_id, v_colab);
      end if;

    elsif v_item.tipo = 'entregar_linha' then
      update public.linhas_telefonicas
         set colaborador_id = null
       where colaborador_id = v_colab and status <> 'cancelada'
         and (id = v_item.linha_id
              or regexp_replace(numero, '\D', '', 'g') = regexp_replace(coalesce(v_item.identificador, ''), '\D', '', 'g'));

    -- Desligamento ------------------------------------------------------------------------
    elsif v_item.tipo = 'encerrar_recurso' then
      update public.colaborador_recursos
         set status = 'ativo', encerrado_em = null, encerrado_por = null, chamado_encerramento = null
       where id = v_item.recurso_id;

    elsif v_item.tipo = 'devolver_equipamento' then
      select * into v_ativo from public.ativos where id = v_item.ativo_id for update;
      if not found or v_ativo.custodiante_id is not null or v_ativo.status not in ('disponivel', 'manutencao') then
        raise exception 'O equipamento já foi entregue a outra pessoa ou mudou de situação: ajuste pela ficha do ativo.'
          using errcode = '23514';
      end if;
      select * into v_custodia from public.historico_custodia h
       where h.ativo_id = v_ativo.id and h.colaborador_id = v_colab
         and h.motivo_devolucao like 'Devolução no desligamento ' || v_chamado.codigo || '%'
       order by h.data_entrega desc limit 1;
      if found then
        update public.historico_custodia set data_devolucao = null, motivo_devolucao = null where id = v_custodia.id;
      else
        insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, observacoes)
        select 'cust-' || gen_random_uuid(), v_ativo.id, c.id, c.nome, current_date, 'Devolução desfeita no desligamento ' || v_chamado.codigo
          from public.colaboradores c where c.id = v_colab;
      end if;
      update public.ativos
         set custodiante_id = v_colab, status = 'em_uso', data_entrega_atual = coalesce(v_custodia.data_entrega, current_date)
       where id = v_ativo.id;

    elsif v_item.tipo = 'liberar_licenca' then
      perform public.alocar_licenca(v_item.licenca_id, v_colab);

    elsif v_item.tipo = 'liberar_linha' then
      select * into v_linha from public.linhas_telefonicas where id = v_item.linha_id for update;
      if found then
        if v_linha.status = 'cancelada' then
          raise exception 'A linha foi cancelada: reative pela ficha da linha.' using errcode = '23514';
        end if;
        if v_linha.colaborador_id is not null and v_linha.colaborador_id <> v_colab then
          raise exception 'A linha já está com outra pessoa: ajuste pela ficha da linha.' using errcode = '23514';
        end if;
        update public.linhas_telefonicas set colaborador_id = v_colab where id = v_linha.id;
      end if;
    end if;
  end if;

  update public.processo_itens
     set status = 'pendente',
         observacao = 'Desfeito: ' || v_motivo,
         identificador = case when tipo in ('conta', 'grupo_email', 'acessorio', 'equipamento', 'entregar_linha') then null else identificador end,
         ativo_id = case when tipo = 'equipamento' then null else ativo_id end,
         ativos_extras = case when tipo = 'equipamento' then '[]'::jsonb else ativos_extras end,
         licenca_id = case when tipo = 'licenca' then null else licenca_id end,
         destino = null,
         destino_colaborador_id = null,
         condicao = null
   where id = v_item.id;
end;
$function$;

-- desfazer_pagamento
CREATE OR REPLACE FUNCTION public.desfazer_pagamento(p_fatura text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.faturas', p_fatura);
  if auth.uid() is not null and coalesce(public.meu_papel(), '') <> 'ti_admin' then
    raise exception 'Só o administrador desfaz um pagamento' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Informe o motivo (mínimo 5 caracteres)' using errcode = '23514';
  end if;
  perform set_config('app.desfazer_pagamento', 'sim', true);
  update public.faturas set status = 'a_pagar', pago_em = null, valor_pago = null, estorno_motivo = btrim(p_motivo)
   where id = p_fatura and status = 'paga';
  if not found then
    raise exception 'Fatura não está paga' using errcode = 'P0002';
  end if;
  perform set_config('app.desfazer_pagamento', '', true);
end;
$function$;

-- liberar_assento
CREATE OR REPLACE FUNCTION public.liberar_assento(p_licenca text, p_colaborador text, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ids    jsonb;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.licencas_software', p_licenca);
  perform public.exigir_mesma_empresa('public.colaboradores', p_colaborador);
  if auth.uid() is not null and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. gerencia assentos de licença' using errcode = '42501';
  end if;
  if v_motivo is null or length(v_motivo) < 3 then
    raise exception 'Informe o motivo para liberar o assento' using errcode = '23514';
  end if;

  v_ids := public.revogar_licenca(p_licenca, p_colaborador);

  update public.licenca_atribuicoes
     set motivo_remocao = v_motivo
   where id = (
     select a.id from public.licenca_atribuicoes a
      where a.licenca_id = p_licenca and a.colaborador_id = p_colaborador and a.fim is not null
      order by a.fim desc
      limit 1
   );
  return v_ids;
end;
$function$;

-- mudar_status_pedido
CREATE OR REPLACE FUNCTION public.mudar_status_pedido(p_pedido text, p_acao text, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_p      public.pedidos_compra%rowtype;
  v_papel  text := coalesce(public.meu_papel(), '');
  v_eu     text := public.meu_colaborador_id();
  v_equipe boolean := v_papel in ('ti_admin', 'ti_suporte', 'compras');
  v_para   text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  if not (v_equipe or v_p.solicitante_id = v_eu) then
    raise exception 'Você não pode mexer neste pedido' using errcode = '42501';
  end if;

  if p_acao = 'enviar' then
    if v_p.status not in ('rascunho', 'recusado') then
      raise exception 'Só um rascunho ou um pedido devolvido vai para cotação' using errcode = '23514';
    end if;
    if not exists (select 1 from public.pedido_itens where pedido_id = p_pedido) then
      raise exception 'Inclua pelo menos um item antes de enviar' using errcode = '23514';
    end if;
    v_para := 'em_cotacao';
  elsif p_acao = 'devolver' then
    if not v_equipe or v_p.status not in ('em_cotacao', 'aguardando', 'aprovado') then
      raise exception 'Só a T.I. ou Compras devolvem um pedido em cotação ou aprovado' using errcode = '42501';
    end if;
    -- Pedido aprovado só volta para a cotação por Compras (ou pelo administrador)
    if v_p.status = 'aprovado' and v_papel not in ('ti_admin', 'compras') then
      raise exception 'Só Compras ou o administrador da T.I. devolvem um pedido aprovado' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_motivo, ''))) < 5 then
      raise exception 'Explique por que o pedido foi devolvido' using errcode = '23514';
    end if;
    v_para := case when v_p.status = 'aprovado' then 'em_cotacao' else 'recusado' end;
  elsif p_acao in ('aprovar', 'recusar') then
    raise exception 'Use "Registrar aprovação" (com quem aprovou) ou "Devolver"' using errcode = '23514';
  elsif p_acao = 'cancelar' then
    if v_p.status not in ('rascunho', 'em_cotacao', 'aguardando', 'aprovado', 'recusado') then
      raise exception 'O pedido % não pode mais ser cancelado (situação: %)', v_p.codigo, v_p.status using errcode = '23514';
    end if;
    if not v_equipe and v_p.status not in ('rascunho', 'em_cotacao', 'aguardando') then
      raise exception 'Depois de aprovado, só a T.I. ou Compras cancelam o pedido' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_motivo, ''))) < 5 then
      raise exception 'Explique por que o pedido foi cancelado' using errcode = '23514';
    end if;
    v_para := 'cancelado';
  else
    raise exception 'Ação inválida: %', p_acao using errcode = '23514';
  end if;

  perform set_config('app.operacao_pedido', 'sim', true);
  perform set_config('app.motivo_pedido', coalesce(btrim(p_motivo), ''), true);
  update public.pedidos_compra
     set status = v_para,
         motivo = case when v_para in ('recusado', 'cancelado') or (p_acao = 'devolver') then btrim(p_motivo) else null end,
         aprovado_por = case when v_para = 'em_cotacao' then null else aprovado_por end,
         aprovado_em = case when v_para = 'em_cotacao' then null else aprovado_em end,
         aprovador_id = case when v_para = 'em_cotacao' then null else aprovador_id end,
         aprovacao_forma = case when v_para = 'em_cotacao' then null else aprovacao_forma end,
         aprovacao_obs = case when v_para = 'em_cotacao' then null else aprovacao_obs end,
         aprovado_gestor_por = case when v_para = 'em_cotacao' then null else aprovado_gestor_por end,
         aprovado_gestor_em = case when v_para = 'em_cotacao' then null else aprovado_gestor_em end
   where id = p_pedido;
  perform set_config('app.operacao_pedido', '', true);
  perform set_config('app.motivo_pedido', '', true);
end;
$function$;

-- reabrir_chamado
CREATE OR REPLACE FUNCTION public.reabrir_chamado(p_chamado text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ti boolean := coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte');
  v_eu text := public.meu_colaborador_id();
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if v_eu is null then
    raise exception 'Sessão sem colaborador.' using errcode = 'insufficient_privilege';
  end if;
  if length(coalesce(btrim(p_motivo), '')) < 5 then
    raise exception 'Explique por que o problema continua.' using errcode = 'check_violation';
  end if;

  perform set_config('app.motivo_evento', btrim(p_motivo), true);
  perform set_config('app.via_funcao', '1', true);
  update public.chamados
     set status = case when tecnico_responsavel_id is null then 'aberto' else 'em_andamento' end,
         reaberturas = reaberturas + 1,
         resolucao_causa = null,
         resolucao_solucao = null,
         resolucao_tipo = null,
         resolucao_proximo_passo = null,
         resolucao_tempo_min = null,
         resolvido_por = null,
         resolvido_em = null,
         avaliacao = null,
         avaliacao_comentario = null
   where id = p_chamado
     and status = 'resolvido'
     and tipo = 'suporte'
     and (v_ti or solicitante_id = v_eu);
  if not found then
    perform set_config('app.motivo_evento', '', true);
    perform set_config('app.via_funcao', '', true);
    raise exception 'Não é possível reabrir este chamado.' using errcode = 'insufficient_privilege';
  end if;
  perform set_config('app.motivo_evento', '', true);
  perform set_config('app.via_funcao', '', true);

  -- O motivo também entra na conversa, para a T.I. ver no atendimento
  insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
  select gen_random_uuid()::text, p_chamado, c.id, c.nome, c.role, 'Reaberto: ' || btrim(p_motivo), false
    from public.colaboradores c where c.id = v_eu;
end;
$function$;

-- reabrir_processo
CREATE OR REPLACE FUNCTION public.reabrir_processo(p_chamado text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_eu text := public.meu_colaborador_id();
  v_c  public.chamados%rowtype;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if v_eu is null or coalesce(public.meu_papel(), '') <> 'ti_admin' then
    raise exception 'Só o administrador reabre um processo concluído.' using errcode = 'insufficient_privilege';
  end if;
  if length(coalesce(btrim(p_motivo), '')) < 5 then
    raise exception 'Explique por que o processo precisa ser reaberto.' using errcode = 'check_violation';
  end if;
  select * into v_c from public.chamados where id = p_chamado for update;
  if not found or v_c.tipo not in ('onboarding', 'offboarding') or v_c.status <> 'resolvido' then
    raise exception 'Só uma admissão ou um desligamento concluído pode ser reaberto.' using errcode = 'check_violation';
  end if;

  perform set_config('app.via_funcao', '1', true);
  perform set_config('app.motivo_evento', btrim(p_motivo), true);
  update public.chamados set status = 'em_andamento' where id = p_chamado;
  perform set_config('app.motivo_evento', '', true);
  perform set_config('app.via_funcao', '', true);

  -- Desligamento desfeito: a pessoa volta a ativa (equipamentos e licenças não voltam sozinhos)
  if v_c.tipo = 'offboarding' and v_c.colaborador_id is not null then
    update public.colaboradores set status = 'ativo' where id = v_c.colaborador_id and status = 'desligado';
  end if;

  insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
  select gen_random_uuid()::text, p_chamado, c.id, c.nome, c.role, 'Processo reaberto: ' || btrim(p_motivo), true
    from public.colaboradores c where c.id = v_eu;
end;
$function$;

-- receber_pedido
CREATE OR REPLACE FUNCTION public.receber_pedido(p_pedido text, p_dados jsonb DEFAULT '{}'::jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_p      public.pedidos_compra%rowtype;
  v_i      public.pedido_itens%rowtype;
  v_ativos jsonb := coalesce(p_dados -> 'ativos', '[]'::jsonb);
  v_criar  jsonb := coalesce(p_dados -> 'criar_estoque', '[]'::jsonb);
  v_a      jsonb;
  v_n      integer;
  v_criados integer := 0;
  v_local  text := coalesce(nullif(btrim(coalesce(p_dados ->> 'localizacao', '')), ''), 'Almoxarifado T.I.');
  v_forn   text;
  v_papel  text := coalesce(public.meu_papel(), '');
  v_est    text;
  v_kit    boolean;
  v_pecas  integer;
  v_nome   text;
  v_tag    text;
  v_tipo   text;
  v_serie  text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  if not (v_papel in ('ti_admin', 'ti_suporte') or (v_papel = 'compras' and v_p.tipo_pedido = 'outros')) then
    raise exception 'Só a T.I. registra o recebimento' using errcode = '42501';
  end if;
  if v_p.status <> 'comprado' then
    raise exception 'Só um pedido comprado pode ser recebido' using errcode = '23514';
  end if;
  select nome into v_forn from public.fornecedores where id = v_p.fornecedor_id;

  for v_i in select * from public.pedido_itens where pedido_id = p_pedido order by ordem loop
    if v_i.tipo = 'equipamento' then
      v_kit := v_i.descricao ~* '\mkit\M' and v_i.descricao ~* 'teclado' and v_i.descricao ~* 'mouse';
      v_pecas := v_i.quantidade * (case when v_kit then 2 else 1 end);
      if (select count(*) from jsonb_array_elements(v_ativos) e where e ->> 'item_id' = v_i.id) <> v_pecas then
        raise exception 'Informe o patrimônio de cada unidade de "%" (% patrimônio(s))', v_i.descricao, v_pecas using errcode = '23514';
      end if;
      v_n := 0;
      for v_a in select value from jsonb_array_elements(v_ativos) where value ->> 'item_id' = v_i.id loop
        v_n := v_n + 1;
        v_tag := btrim(coalesce(v_a ->> 'tag', ''));
        if length(v_tag) = 0 then
          raise exception 'Informe o patrimônio de "%"', v_i.descricao using errcode = '23514';
        end if;
        v_nome := coalesce(nullif(btrim(coalesce(v_a ->> 'nome', '')), ''), v_i.descricao);
        v_tipo := nullif(btrim(coalesce(v_a ->> 'tipo_equipamento', '')), '');
        v_serie := nullif(btrim(coalesce(v_a ->> 'serial_number', '')), '');
        if v_serie is null then
          v_serie := case
            when coalesce(v_i.categoria_ativo, 'hardware') = 'periferico' and v_nome ~* 'mouse|teclado|kit|fone|headset|webcam'
              then 'S/N-' || v_tag
            else 'A-PREENCHER-' || v_p.codigo || '-' || v_i.ordem || '-' || v_n
          end;
        end if;
        insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica,
                                   fiscal, fornecedor_id, pedido_id, observacoes, custom_fields)
        values ('ast-' || gen_random_uuid()::text, v_tag, v_nome,
                coalesce(v_i.categoria_ativo, 'hardware'),
                coalesce(nullif(btrim(coalesce(v_a ->> 'marca', '')), ''), nullif(btrim(coalesce(v_i.marca, '')), ''), 'A definir'),
                coalesce(nullif(btrim(coalesce(v_a ->> 'modelo', '')), ''), nullif(btrim(coalesce(v_i.modelo, '')), ''), 'A definir'),
                v_serie,
                'disponivel', v_local,
                jsonb_build_object('numeroNF', coalesce(v_p.numero_nf, ''), 'chaveAcesso44', coalesce(v_p.nf_chave, ''),
                                   'valorCompra', coalesce(v_i.valor_unitario, 0), 'fornecedor', coalesce(v_forn, ''),
                                   'dataAquisicao', coalesce(v_p.data_compra::text, ''), 'dataGarantia', ''),
                v_p.fornecedor_id, p_pedido,
                nullif(concat_ws(E'\n',
                  case when v_i.especificacao is not null then 'Especificação do pedido: ' || v_i.especificacao end,
                  case when v_i.link is not null then 'Produto: ' || v_i.link end,
                  case when v_kit then 'Kit teclado + mouse do pedido ' || v_p.codigo end), ''),
                case when v_tipo is not null then jsonb_build_object('tipoEquipamento', v_tipo) else '{}'::jsonb end);
        v_criados := v_criados + 1;
      end loop;
    elsif v_i.tipo = 'acessorio' then
      v_est := v_i.estoque_item_id;
      -- Sem item de estoque ligado: cria com os dados da opção aprovada (quando pedido)
      if v_est is null and exists (select 1 from jsonb_array_elements_text(v_criar) x where x = v_i.id) then
        insert into public.estoque_itens (nome, tipo, marca, modelo, valor_unitario, localizacao, fornecedor_id)
        values (v_i.descricao, 'outro', v_i.marca, v_i.modelo, v_i.valor_unitario, v_local, v_p.fornecedor_id)
        returning id into v_est;
        perform set_config('app.operacao_pedido', 'sim', true);
        update public.pedido_itens set estoque_item_id = v_est where id = v_i.id;
        perform set_config('app.operacao_pedido', '', true);
      end if;
      if v_est is not null then
        insert into public.estoque_movimentos (item_id, tipo, quantidade, motivo, criado_por)
        values (v_est, 'entrada', v_i.quantidade, 'Recebido do pedido ' || v_p.codigo, public.meu_colaborador_id());
        if v_i.valor_unitario is not null then
          update public.estoque_itens set valor_unitario = v_i.valor_unitario where id = v_est;
        end if;
      end if;
    elsif v_i.tipo = 'licenca' and v_i.licenca_id is not null then
      update public.licencas_software set assentos_totais = assentos_totais + v_i.quantidade where id = v_i.licenca_id;
    end if;
  end loop;

  perform set_config('app.operacao_pedido', 'sim', true);
  update public.pedidos_compra
     set status = 'recebido', recebido_por = public.meu_colaborador_id(), recebido_em = now()
   where id = p_pedido;
  perform set_config('app.operacao_pedido', '', true);
  return v_criados;
end;
$function$;

-- registrar_compra_pedido
CREATE OR REPLACE FUNCTION public.registrar_compra_pedido(p_pedido text, p_dados jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_p          public.pedidos_compra%rowtype;
  v_item       jsonb;
  v_total      numeric;
  v_data       date := nullif(p_dados ->> 'data_compra', '')::date;
  v_venc       date := nullif(p_dados ->> 'vencimento', '')::date;
  v_fornecedor text;
  v_loja       text := nullif(btrim(coalesce(p_dados ->> 'loja', '')), '');
  v_link       text := nullif(btrim(coalesce(p_dados ->> 'link', '')), '');
  v_motivo     text := nullif(btrim(coalesce(p_dados ->> 'motivo_troca', '')), '');
  v_chave      text := nullif(regexp_replace(coalesce(p_dados ->> 'nf_chave', ''), '\D', '', 'g'), '');
  v_arquivo    text := nullif(p_dados ->> 'nf_arquivo', '');
  v_fatura     text := gen_random_uuid()::text;
  v_trocou     boolean;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'compras') then
    raise exception 'Só Compras (ou o administrador da T.I.) registra a compra' using errcode = '42501';
  end if;
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  if v_p.status <> 'aprovado' then
    raise exception 'Só um pedido aprovado pode ser registrado como comprado' using errcode = '23514';
  end if;
  if v_data is null or v_venc is null then
    raise exception 'Informe a data da compra e o vencimento' using errcode = '23514';
  end if;
  if v_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data da compra não pode ser futura' using errcode = '23514';
  end if;
  if v_venc < v_data then
    raise exception 'O vencimento não pode ser antes da data da compra' using errcode = '23514';
  end if;
  v_fornecedor := coalesce(nullif(p_dados ->> 'fornecedor_id', ''), case when v_loja is null then v_p.fornecedor_id end);
  if v_fornecedor is null and v_loja is null then
    raise exception 'Informe o fornecedor ou a loja da compra' using errcode = '23514';
  end if;
  if v_link is not null and v_link !~* '^https?://' then
    raise exception 'O link da compra precisa começar com https://' using errcode = '23514';
  end if;
  v_trocou := exists (select 1 from public.pedido_cotacoes where pedido_id = p_pedido and vencedora and fornecedor_id is not null)
              and not exists (select 1 from public.pedido_cotacoes where pedido_id = p_pedido and vencedora and fornecedor_id = v_fornecedor);
  if v_trocou and coalesce(length(v_motivo), 0) < 5 then
    raise exception 'Explique por que a compra foi feita em outro fornecedor' using errcode = '23514';
  end if;
  if v_chave is not null and v_chave !~ '^[0-9]{44}$' then
    raise exception 'A chave da NF-e tem 44 dígitos' using errcode = '23514';
  end if;
  if v_arquivo is not null and v_arquivo not like 'pedidos/' || p_pedido || '/%' then
    raise exception 'Arquivo da NF inválido' using errcode = '23514';
  end if;

  perform set_config('app.operacao_pedido', 'sim', true);
  for v_item in select value from jsonb_array_elements(coalesce(p_dados -> 'itens', '[]'::jsonb)) loop
    update public.pedido_itens
       set valor_unitario = nullif(v_item ->> 'valor_unitario', '')::numeric
     where id = v_item ->> 'id' and pedido_id = p_pedido;
  end loop;
  if exists (select 1 from public.pedido_itens where pedido_id = p_pedido and coalesce(valor_unitario, 0) <= 0) then
    raise exception 'Informe o valor pago de cada item (maior que zero)' using errcode = '23514';
  end if;
  select coalesce(sum(quantidade * valor_unitario), 0) into v_total from public.pedido_itens where pedido_id = p_pedido;
  if v_total <= 0 then
    raise exception 'Informe o valor pago de cada item' using errcode = '23514';
  end if;

  insert into public.faturas (id, pedido_id, competencia, valor, vencimento, status, numero_documento, forma_pagamento,
                              arquivo_caminho, observacoes)
  values (v_fatura, p_pedido, date_trunc('month', v_data)::date, v_total, v_venc, 'a_pagar',
          nullif(btrim(coalesce(p_dados ->> 'numero_nf', '')), ''), nullif(p_dados ->> 'forma_pagamento', ''),
          v_arquivo, 'Pedido de compra ' || v_p.codigo || coalesce(' · ' || v_loja, ''));

  update public.pedidos_compra
     set status = 'comprado', fornecedor_id = v_fornecedor, loja_compra = v_loja, link_compra = v_link,
         data_compra = v_data, vencimento = v_venc,
         numero_nf = nullif(btrim(coalesce(p_dados ->> 'numero_nf', '')), ''), nf_chave = v_chave, nf_arquivo = v_arquivo,
         fornecedor_troca_motivo = case when v_trocou then v_motivo end,
         forma_pagamento = nullif(p_dados ->> 'forma_pagamento', ''), valor_final = v_total, fatura_id = v_fatura
   where id = p_pedido;
  perform set_config('app.operacao_pedido', '', true);
  return v_fatura;
end;
$function$;

-- renovar_contrato
CREATE OR REPLACE FUNCTION public.renovar_contrato(p_contrato text, p_inicio date, p_fim date, p_valor numeric, p_numero text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_novo   text;
  v_status text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.contratos', p_contrato);
  if auth.uid() is not null and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_fim is not null and p_fim < p_inicio then
    raise exception 'O fim precisa ser depois do início' using errcode = '23514';
  end if;

  select status into v_status from public.contratos where id = p_contrato for update;
  if not found then
    raise exception 'Contrato não encontrado' using errcode = 'P0002';
  end if;
  if v_status = 'encerrado' then
    raise exception 'Contrato encerrado não pode ser renovado. Cadastre um novo contrato' using errcode = '23514';
  end if;
  if exists (select 1 from public.contratos where renovado_de = p_contrato) then
    raise exception 'Este contrato já foi renovado. Renove a versão mais recente' using errcode = '23514';
  end if;

  insert into public.contratos (fornecedor_id, tipo, numero, descricao, inicio, fim, valor, periodicidade, sla,
         contato_suporte, observacoes, renovado_de, detalhes, unidade_id, moeda, valor_moeda, forma_pagamento,
         cartao_final, pagamento_titular, renovacao_automatica, aviso_cancelamento_dias, reajuste_indice,
         reajuste_mes, multa_cancelamento, responsavel_id, centro_custo, categoria_despesa)
  select fornecedor_id, tipo, coalesce(nullif(btrim(p_numero), ''), numero), descricao, p_inicio, p_fim,
         coalesce(p_valor, valor), periodicidade, sla, contato_suporte, observacoes, id, detalhes, unidade_id, moeda,
         valor_moeda, forma_pagamento, cartao_final, pagamento_titular, renovacao_automatica, aviso_cancelamento_dias,
         reajuste_indice, reajuste_mes, multa_cancelamento, responsavel_id, centro_custo, categoria_despesa
    from public.contratos where id = p_contrato
  returning id into v_novo;
  insert into public.contrato_itens (contrato_id, ativo_id, licenca_id, quantidade_contratada)
  select v_novo, ativo_id, licenca_id, quantidade_contratada from public.contrato_itens where contrato_id = p_contrato;
  update public.linhas_telefonicas set contrato_id = v_novo where contrato_id = p_contrato and status <> 'cancelada';
  -- O anterior termina na véspera do novo (se ainda não terminou)
  update public.contratos set fim = least(coalesce(fim, p_inicio - 1), p_inicio - 1)
   where id = p_contrato and (fim is null or fim >= p_inicio) and inicio <= p_inicio - 1;
  return v_novo;
end;
$function$;

-- resolver_chamado
CREATE OR REPLACE FUNCTION public.resolver_chamado(p_chamado text, p_causa text, p_solucao text, p_tipo text, p_proximo_passo text DEFAULT NULL::text, p_tempo_min integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. registra a solução de um chamado.' using errcode = 'insufficient_privilege';
  end if;
  if length(coalesce(btrim(p_solucao), '')) < 10 then
    raise exception 'Descreva a solução com pelo menos 10 caracteres.' using errcode = 'check_violation';
  end if;
  if p_tipo = 'paliativa' and coalesce(btrim(p_proximo_passo), '') = '' then
    raise exception 'Solução paliativa: informe o próximo passo.' using errcode = 'check_violation';
  end if;

  update public.chamados
     set status = 'resolvido',
         resolucao_causa = p_causa,
         resolucao_solucao = btrim(p_solucao),
         resolucao_tipo = p_tipo,
         resolucao_proximo_passo = nullif(btrim(coalesce(p_proximo_passo, '')), ''),
         resolucao_tempo_min = p_tempo_min,
         resolvido_por = public.meu_colaborador_id(),
         resolvido_em = now(),
         avaliacao = null,
         avaliacao_comentario = null
   where id = p_chamado and status not in ('resolvido', 'cancelado');
  if not found then
    raise exception 'Chamado não encontrado ou já encerrado.' using errcode = 'no_data_found';
  end if;
end;
$function$;

-- responder_contestacao
CREATE OR REPLACE FUNCTION public.responder_contestacao(p_termo text, p_resposta text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t public.termos_responsabilidade%rowtype;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.termos_responsabilidade', p_termo);
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Só a T.I. responde a contestação de um termo.' using errcode = '42501';
  end if;
  if length(coalesce(btrim(p_resposta), '')) < 5 then
    raise exception 'Escreva a resposta ao colaborador.' using errcode = '23514';
  end if;
  select * into v_t from public.termos_responsabilidade where id = p_termo for update;
  if found and v_t.cancelado_em is not null then
    raise exception 'Este termo foi cancelado: não há o que responder.' using errcode = '23514';
  end if;
  update public.termos_responsabilidade
     set contestacao_resposta = btrim(p_resposta), contestacao_respondida_em = now(),
         contestacao_respondida_por = public.meu_colaborador_id()
   where id = p_termo and contestacao_em is not null and contestacao_respondida_em is null;
  if not found then
    raise exception 'Este termo não tem contestação aguardando resposta.' using errcode = '23514';
  end if;
  -- Respondida: o lembrete da T.I. se cumpriu
  update public.lembretes
     set status = 'feito', concluido_em = now(), concluido_por = public.meu_colaborador_id()
   where status = 'aberto' and titulo = 'Responder contestação do termo — ' || v_t.codigo;
end;
$function$;

-- salvar_contrato
CREATE OR REPLACE FUNCTION public.salvar_contrato(p_contrato jsonb, p_itens jsonb DEFAULT '[]'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id    text := nullif(p_contrato ->> 'id', '');
  v_itens jsonb := coalesce(p_itens, '[]'::jsonb);
  v_papel text := public.meu_papel();
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.contratos', nullif(p_contrato ->> 'id', ''));
  if auth.uid() is not null and coalesce(v_papel, '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. cadastra contratos' using errcode = '42501';
  end if;
  if v_id is null then
    raise exception 'Contrato sem identificador' using errcode = '23514';
  end if;

  insert into public.contratos (id, fornecedor_id, tipo, numero, descricao, inicio, fim, valor, periodicidade,
                                sla, contato_suporte, observacoes, detalhes, unidade_id, moeda, valor_moeda,
                                forma_pagamento, cartao_final, pagamento_titular, renovacao_automatica,
                                aviso_cancelamento_dias, reajuste_indice, reajuste_mes, multa_cancelamento,
                                responsavel_id, centro_custo, categoria_despesa, dia_vencimento)
  values (v_id, p_contrato ->> 'fornecedor_id', p_contrato ->> 'tipo', nullif(p_contrato ->> 'numero', ''),
          p_contrato ->> 'descricao', (p_contrato ->> 'inicio')::date, nullif(p_contrato ->> 'fim', '')::date,
          coalesce(nullif(p_contrato ->> 'valor', '')::numeric, 0),
          coalesce(nullif(p_contrato ->> 'periodicidade', ''), 'mensal'),
          nullif(p_contrato ->> 'sla', ''), nullif(p_contrato ->> 'contato_suporte', ''),
          nullif(p_contrato ->> 'observacoes', ''),
          coalesce(p_contrato -> 'detalhes', '{}'::jsonb), nullif(p_contrato ->> 'unidade_id', ''),
          coalesce(nullif(p_contrato ->> 'moeda', ''), 'BRL'), nullif(p_contrato ->> 'valor_moeda', '')::numeric,
          case when v_papel = 'ti_suporte' then null else nullif(p_contrato ->> 'forma_pagamento', '') end,
          case when v_papel = 'ti_suporte' then null else nullif(p_contrato ->> 'cartao_final', '') end,
          case when v_papel = 'ti_suporte' then null else nullif(p_contrato ->> 'pagamento_titular', '') end,
          coalesce(nullif(p_contrato ->> 'renovacao_automatica', '')::boolean, false),
          nullif(p_contrato ->> 'aviso_cancelamento_dias', '')::integer, nullif(p_contrato ->> 'reajuste_indice', ''),
          nullif(p_contrato ->> 'reajuste_mes', '')::integer, nullif(p_contrato ->> 'multa_cancelamento', ''),
          nullif(p_contrato ->> 'responsavel_id', ''), nullif(p_contrato ->> 'centro_custo', ''),
          nullif(p_contrato ->> 'categoria_despesa', ''),
          coalesce(nullif(p_contrato ->> 'dia_vencimento', '')::integer, 10))
  on conflict (id) do update
  set fornecedor_id = excluded.fornecedor_id, tipo = excluded.tipo, numero = excluded.numero,
      descricao = excluded.descricao, inicio = excluded.inicio, fim = excluded.fim, valor = excluded.valor,
      periodicidade = excluded.periodicidade, sla = excluded.sla, contato_suporte = excluded.contato_suporte,
      observacoes = excluded.observacoes, detalhes = excluded.detalhes, unidade_id = excluded.unidade_id,
      moeda = excluded.moeda, valor_moeda = excluded.valor_moeda,
      forma_pagamento = case when v_papel = 'ti_suporte' then public.contratos.forma_pagamento else excluded.forma_pagamento end,
      cartao_final = case when v_papel = 'ti_suporte' then public.contratos.cartao_final else excluded.cartao_final end,
      pagamento_titular = case when v_papel = 'ti_suporte' then public.contratos.pagamento_titular else excluded.pagamento_titular end,
      renovacao_automatica = excluded.renovacao_automatica, aviso_cancelamento_dias = excluded.aviso_cancelamento_dias,
      reajuste_indice = excluded.reajuste_indice, reajuste_mes = excluded.reajuste_mes,
      multa_cancelamento = excluded.multa_cancelamento, responsavel_id = excluded.responsavel_id,
      centro_custo = excluded.centro_custo, categoria_despesa = excluded.categoria_despesa,
      dia_vencimento = case when p_contrato ? 'dia_vencimento' then excluded.dia_vencimento else public.contratos.dia_vencimento end;

  delete from public.contrato_itens ci
  where ci.contrato_id = v_id
    and not exists (select 1 from jsonb_array_elements(v_itens) e
                    where nullif(e ->> 'ativo_id', '') is not distinct from ci.ativo_id
                      and nullif(e ->> 'licenca_id', '') is not distinct from ci.licenca_id);

  insert into public.contrato_itens (contrato_id, ativo_id, licenca_id)
  select v_id, nullif(e ->> 'ativo_id', ''), nullif(e ->> 'licenca_id', '')
  from jsonb_array_elements(v_itens) e
  on conflict do nothing;

  -- Quantidade contratada: só o administrador altera; item sem a chave mantém o valor atual
  if auth.uid() is null or v_papel = 'ti_admin' then
    update public.contrato_itens ci
       set quantidade_contratada = nullif(e ->> 'quantidade_contratada', '')::integer
      from jsonb_array_elements(v_itens) e
     where ci.contrato_id = v_id
       and nullif(e ->> 'licenca_id', '') is not null
       and ci.licenca_id = e ->> 'licenca_id'
       and e ? 'quantidade_contratada';
  end if;
end;
$function$;

-- salvar_rateio
CREATE OR REPLACE FUNCTION public.salvar_rateio(p_origem_tipo text, p_origem_id text, p_linhas jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  e jsonb;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa((case p_origem_tipo when 'fatura' then 'public.faturas' when 'contrato' then 'public.contratos' when 'licenca' then 'public.licencas_software' end)::regclass, p_origem_id);
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Sem permissão para ratear custos' using errcode = '42501';
  end if;
  if p_origem_tipo not in ('contrato', 'licenca', 'linha', 'fatura') then
    raise exception 'Origem de rateio inválida' using errcode = '23514';
  end if;
  if p_linhas is not null and jsonb_typeof(p_linhas) <> 'array' then
    raise exception 'As áreas do rateio devem ser uma lista' using errcode = '23514';
  end if;
  -- Tudo numa transação: se uma área falhar (ex.: soma acima de 100%), o rateio antigo continua
  delete from public.rateios where origem_tipo = p_origem_tipo and origem_id = p_origem_id;
  for e in select * from jsonb_array_elements(coalesce(p_linhas, '[]'::jsonb)) loop
    insert into public.rateios (origem_tipo, origem_id, departamento_id, percentual, criado_por)
    values (p_origem_tipo, p_origem_id, e ->> 'departamento_id', (e ->> 'percentual')::numeric, public.meu_colaborador_id());
  end loop;
end;
$function$;

-- solicitar_compra
CREATE OR REPLACE FUNCTION public.solicitar_compra(p_pedido jsonb, p_itens jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id   text := gen_random_uuid()::text;
  v_tipo text := coalesce(nullif(p_pedido ->> 'tipo_pedido', ''), 'ti');
  v_item jsonb;
  v_op   jsonb;
  v_item_id text;
  v_n    integer := 0;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', nullif(p_pedido ->> 'chamado_id', ''));
  perform public.exigir_mesma_empresa('public.colaboradores', nullif(p_pedido ->> 'colaborador_destino_id', ''));
  if not public.pode_pedir_compra() then
    raise exception 'Você não pode pedir compras.' using errcode = '42501';
  end if;
  if v_tipo not in ('ti', 'outros') then
    raise exception 'Tipo de pedido inválido' using errcode = '23514';
  end if;
  if length(btrim(coalesce(p_pedido ->> 'titulo', ''))) < 3 then
    raise exception 'Diga o que precisa ser comprado' using errcode = '23514';
  end if;
  if length(btrim(coalesce(p_pedido ->> 'justificativa', ''))) < 5 then
    raise exception 'Explique para que é a compra' using errcode = '23514';
  end if;
  if jsonb_typeof(coalesce(p_itens, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Inclua pelo menos um item' using errcode = '23514';
  end if;

  perform set_config('app.operacao_pedido', 'sim', true);
  insert into public.pedidos_compra (id, titulo, justificativa, categoria, area, status, tipo_pedido, solicitante_id,
                                     colaborador_destino_id, chamado_id, processo_item_id, necessario_em)
  values (v_id, btrim(p_pedido ->> 'titulo'), btrim(p_pedido ->> 'justificativa'),
          coalesce(nullif(p_pedido ->> 'categoria', ''), case when v_tipo = 'ti' then 'hardware' else 'outros' end),
          btrim(coalesce(p_pedido ->> 'area', '')), 'em_cotacao', v_tipo, public.meu_colaborador_id(),
          nullif(p_pedido ->> 'colaborador_destino_id', ''), nullif(p_pedido ->> 'chamado_id', ''),
          nullif(p_pedido ->> 'processo_item_id', ''), nullif(p_pedido ->> 'necessario_em', '')::date);
  for v_item in select value from jsonb_array_elements(p_itens) loop
    v_n := v_n + 1;
    insert into public.pedido_itens (pedido_id, tipo, descricao, categoria_ativo, especificacao, quantidade, ordem,
                                     marca, modelo, link, valor_referencia, imagem_url)
    values (v_id, case when v_tipo = 'ti' then coalesce(nullif(v_item ->> 'tipo', ''), 'equipamento') else 'servico' end,
            btrim(coalesce(v_item ->> 'descricao', '')),
            case when v_tipo = 'ti' then nullif(v_item ->> 'categoria_ativo', '') end,
            nullif(btrim(coalesce(v_item ->> 'especificacao', '')), ''),
            coalesce(nullif(v_item ->> 'quantidade', '')::integer, 1), v_n,
            nullif(btrim(coalesce(v_item ->> 'marca', '')), ''), nullif(btrim(coalesce(v_item ->> 'modelo', '')), ''),
            nullif(btrim(coalesce(v_item ->> 'link', '')), ''), nullif(v_item ->> 'valor_referencia', '')::numeric,
            nullif(btrim(coalesce(v_item ->> 'imagem_url', '')), ''))
    returning id into v_item_id;
    -- Seção 16: o produto que a pessoa indicou (link) vira a 1ª opção do item
    if nullif(btrim(coalesce(v_item ->> 'link', '')), '') is not null then
      insert into public.pedido_cotacoes (pedido_id, item_id, link, loja, marca, modelo, valor, observacoes)
      values (v_id, v_item_id, btrim(v_item ->> 'link'), substring(btrim(v_item ->> 'link') from '^https?://(?:www\.)?([^/:]+)'),
              nullif(btrim(coalesce(v_item ->> 'marca', '')), ''), nullif(btrim(coalesce(v_item ->> 'modelo', '')), ''),
              coalesce(nullif(v_item ->> 'valor_referencia', '')::numeric, 0), 'Sugestão de quem pediu');
    end if;
    for v_op in select value from jsonb_array_elements(coalesce(v_item -> 'opcoes', '[]'::jsonb)) loop
      insert into public.pedido_cotacoes (pedido_id, item_id, link, loja, marca, modelo, descricao, valor, observacoes, imagem_url)
      values (v_id, v_item_id, nullif(btrim(coalesce(v_op ->> 'link', '')), ''), nullif(btrim(coalesce(v_op ->> 'loja', '')), ''),
              nullif(btrim(coalesce(v_op ->> 'marca', '')), ''), nullif(btrim(coalesce(v_op ->> 'modelo', '')), ''),
              nullif(btrim(coalesce(v_op ->> 'descricao', '')), ''), coalesce(nullif(v_op ->> 'valor', '')::numeric, 0),
              nullif(btrim(coalesce(v_op ->> 'observacoes', '')), ''), nullif(btrim(coalesce(v_op ->> 'imagem_url', '')), ''));
    end loop;
  end loop;
  perform set_config('app.operacao_pedido', '', true);
  return v_id;
end;
$function$;

-- ativos_visiveis
CREATE OR REPLACE FUNCTION public.ativos_visiveis()
 RETURNS SETOF ativos
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_papel text := public.meu_papel();
  v_eu    text := public.meu_colaborador_id();
  r       public.ativos;
begin
  if v_papel in ('ti_admin', 'ti_suporte') then
    return query select * from public.ativos where empresa_id = (select public.empresa_atual()) order by tag;
    return;
  end if;
  if v_papel is null or v_papel not in ('rh', 'colaborador', 'compras') then
    return;
  end if;
  for r in
    select * from public.ativos a
     where a.empresa_id = (select public.empresa_atual()) and (v_papel = 'rh' or a.custodiante_id = v_eu)
     order by a.tag
  loop
    r.fiscal := '{}'::jsonb;
    r.fornecedor_id := null;
    r.observacoes := null;
    return next r;
  end loop;
end;
$function$;

-- contratos_visiveis
CREATE OR REPLACE FUNCTION public.contratos_visiveis()
 RETURNS SETOF contratos
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_papel text := public.meu_papel();
  r       public.contratos;
begin
  if v_papel = 'ti_admin' then
    return query select * from public.contratos where empresa_id = (select public.empresa_atual()) order by inicio desc;
    return;
  end if;
  if v_papel = 'ti_suporte' then
    for r in select * from public.contratos where empresa_id = (select public.empresa_atual()) order by inicio desc loop
      r.forma_pagamento := null;
      r.cartao_final := null;
      r.pagamento_titular := null;
      return next r;
    end loop;
  end if;
  return;
end;
$function$;

-- licencas_visiveis
CREATE OR REPLACE FUNCTION public.licencas_visiveis()
 RETURNS SETOF licencas_software
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_papel text := public.meu_papel();
  v_eu    text := public.meu_colaborador_id();
  r       public.licencas_software;
begin
  if v_papel = 'ti_admin' then
    return query select * from public.licencas_software where empresa_id = (select public.empresa_atual()) order by nome;
    return;
  end if;
  if v_papel = 'ti_suporte' then
    -- O suporte vê o cadastro, mas não a forma de pagamento, o cartão nem o titular
    for r in select * from public.licencas_software where empresa_id = (select public.empresa_atual()) order by nome loop
      r.forma_pagamento := null;
      r.cartao_final := null;
      r.pagamento_titular := null;
      return next r;
    end loop;
    return;
  end if;
  if v_papel is null or v_papel not in ('rh', 'colaborador', 'compras') then
    return;
  end if;
  for r in
    select * from public.licencas_software l
     where l.empresa_id = (select public.empresa_atual()) and (v_papel = 'rh' or coalesce(l.colaboradores_ids, '[]'::jsonb) ? v_eu)
     order by l.nome
  loop
    r.fornecedor := coalesce((select f.nome from public.fornecedores f where f.id = r.fornecedor_id), r.fornecedor);
    r.valor_mensal := 0;
    r.valor_moeda := null;
    r.forma_pagamento := null;
    r.cartao_final := null;
    r.pagamento_titular := null;
    r.centro_custo := null;
    r.responsavel_id := null;
    r.url_painel := null;
    r.observacoes := null;
    r.aviso_cancelamento_dias := null;
    r.inativacao_motivo := null;
    if v_papel <> 'rh' then
      r.colaboradores_ids := jsonb_build_array(v_eu);
    end if;
    return next r;
  end loop;
end;
$function$;

-- contratos_resumo
CREATE OR REPLACE FUNCTION public.contratos_resumo()
 RETURNS TABLE(id text, fornecedor_id text, tipo text, valor numeric, periodicidade text, inicio date, fim date, status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
    raise exception 'Sem acesso' using errcode = '42501';
  end if;
  return query select c.id, c.fornecedor_id, c.tipo::text, c.valor::numeric, c.periodicidade::text, c.inicio::date, c.fim::date, c.status::text from public.contratos c where c.empresa_id = (select public.empresa_atual());
end $function$;

-- licencas_resumo
CREATE OR REPLACE FUNCTION public.licencas_resumo()
 RETURNS TABLE(id text, nome text, fornecedor_id text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
    raise exception 'Sem acesso' using errcode = '42501';
  end if;
  return query select l.id, l.nome, l.fornecedor_id from public.licencas_software l where l.empresa_id = (select public.empresa_atual());
end $function$;

-- recorrente_resumo
CREATE OR REPLACE FUNCTION public.recorrente_resumo()
 RETURNS TABLE(origem text, id text, nome text, fornecedor_id text, tipo text, categoria_despesa text, centro_custo text, departamento_id text, mensal numeric, fim date, renova boolean, reajuste_mes integer, recorrente boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
    raise exception 'Sem acesso' using errcode = '42501';
  end if;
  return query
    select 'contrato'::text, c.id, coalesce(nullif(btrim(c.numero), ''), c.descricao)::text, c.fornecedor_id, c.tipo::text,
           c.categoria_despesa::text, c.centro_custo::text, c.departamento_id,
           (case c.periodicidade::text when 'anual' then c.valor::numeric / 12 when 'unico' then 0::numeric else c.valor::numeric end),
           c.fim::date, (c.fim is null or coalesce(c.renovacao_automatica, false)), c.reajuste_mes::integer,
           (c.status::text <> 'encerrado' and c.inicio <= current_date and (c.fim is null or c.fim >= current_date))
      from public.contratos c where c.empresa_id = (select public.empresa_atual())
    union all
    select 'licenca'::text, l.id, l.nome::text, l.fornecedor_id, null::text,
           l.categoria_despesa::text, l.centro_custo::text, l.departamento_id,
           (case when l.tipo_cobranca::text = 'anual' then l.valor_mensal::numeric / 12 else l.valor_mensal::numeric end),
           l.data_renovacao::date, coalesce(l.renovacao_automatica, true), null::integer,
           (l.status::text <> 'inativa' and l.forma_cobranca::text = 'propria')
      from public.licencas_software l where l.empresa_id = (select public.empresa_atual())
    union all
    select 'linha'::text, ln.id, ln.numero::text, null::text, null::text,
           'telefonia'::text, ln.centro_custo::text, ln.departamento_id,
           ln.valor_mensal::numeric, null::date, true, null::integer, true
      from public.linhas_telefonicas ln
     where ln.empresa_id = (select public.empresa_atual()) and ln.status::text = 'ativa' and ln.contrato_id is null and coalesce(ln.valor_mensal, 0) > 0;
end;
$function$;

-- pedidos_solicitados
CREATE OR REPLACE FUNCTION public.pedidos_solicitados()
 RETURNS TABLE(id text, codigo text, titulo text, justificativa text, categoria text, area text, status text, solicitante_id text, colaborador_destino_id text, chamado_id text, processo_item_id text, necessario_em date, motivo text, criado_em timestamp with time zone, atualizado_em timestamp with time zone, itens jsonb, eventos jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.codigo, p.titulo, p.justificativa, p.categoria, p.area, p.status,
         p.solicitante_id, p.colaborador_destino_id, p.chamado_id, p.processo_item_id,
         p.necessario_em, p.motivo, p.criado_em, p.atualizado_em,
         coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'tipo', i.tipo, 'descricao', i.descricao,
                                                       'categoria_ativo', i.categoria_ativo, 'especificacao', i.especificacao,
                                                       'quantidade', i.quantidade) order by i.ordem)
                     from public.pedido_itens i where i.pedido_id = p.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('de', e.de, 'para', e.para, 'motivo', e.motivo, 'por', e.por, 'em', e.em) order by e.em)
                     from public.pedido_eventos e where e.pedido_id = p.id), '[]'::jsonb)
    from public.pedidos_compra p
   where p.empresa_id = (select public.empresa_atual()) and public.pode_pedir_compra()
     and (p.solicitante_id = public.meu_colaborador_id()
          or coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte')
          or (public.meu_papel() = 'rh' and p.status <> 'rascunho'
               and exists (select 1 from public.chamados c where c.id = p.chamado_id and c.tipo = 'onboarding')))
   order by p.criado_em desc;
$function$;

-- pedidos_visiveis
CREATE OR REPLACE FUNCTION public.pedidos_visiveis()
 RETURNS TABLE(id text, codigo text, titulo text, justificativa text, categoria text, area text, status text, tipo_pedido text, solicitante_id text, solicitante_nome text, gestor_id text, gestor_nome text, aprovado_gestor_por text, aprovado_gestor_em timestamp with time zone, aprovador_id text, aprovacao_forma text, aprovacao_obs text, aprovado_por text, aprovado_em timestamp with time zone, loja_compra text, link_compra text, colaborador_destino_id text, destino_nome text, chamado_id text, processo_item_id text, necessario_em date, motivo text, criado_em timestamp with time zone, atualizado_em timestamp with time zone, itens jsonb, eventos jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.codigo, p.titulo, p.justificativa, p.categoria, p.area, p.status, p.tipo_pedido,
         p.solicitante_id, s.nome, p.gestor_id, g.nome, p.aprovado_gestor_por, p.aprovado_gestor_em,
         p.aprovador_id, p.aprovacao_forma, p.aprovacao_obs, p.aprovado_por, p.aprovado_em,
         p.loja_compra, p.link_compra,
         p.colaborador_destino_id, d.nome, p.chamado_id, p.processo_item_id,
         p.necessario_em, p.motivo, p.criado_em, p.atualizado_em,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'id', i.id, 'tipo', i.tipo, 'descricao', i.descricao, 'categoria_ativo', i.categoria_ativo,
                     'especificacao', i.especificacao, 'quantidade', i.quantidade, 'marca', i.marca, 'modelo', i.modelo,
                     'link', i.link, 'imagem_url', i.imagem_url,
                     'valor_referencia', case when p.solicitante_id = public.meu_colaborador_id() then i.valor_referencia end,
                     'opcoes', coalesce((select jsonb_agg(jsonb_build_object(
                                 'id', o.id, 'item_id', o.item_id, 'link', o.link, 'loja', o.loja, 'marca', o.marca,
                                 'modelo', o.modelo, 'descricao', o.descricao, 'imagem_url', o.imagem_url, 'vencedora', o.vencedora,
                                 'valor', case when o.criado_por = public.meu_colaborador_id() then o.valor end) order by o.criado_em)
                                from public.pedido_cotacoes o
                               where o.item_id = i.id and (o.criado_por = p.solicitante_id or o.vencedora)), '[]'::jsonb))
                     order by i.ordem)
                     from public.pedido_itens i where i.pedido_id = p.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('de', e.de, 'para', e.para, 'motivo', e.motivo, 'por', e.por, 'campo', e.campo,
                                                       'por_nome', (select c.nome from public.colaboradores c where c.id = e.por), 'em', e.em) order by e.em)
                     from public.pedido_eventos e where e.pedido_id = p.id), '[]'::jsonb)
    from public.pedidos_compra p
    left join public.colaboradores s on s.id = p.solicitante_id
    left join public.colaboradores g on g.id = p.gestor_id
    left join public.colaboradores d on d.id = p.colaborador_destino_id
   where p.empresa_id = (select public.empresa_atual()) and public.posso_ver_pedido(p.id)
   order by p.criado_em desc;
$function$;

-- posso_ver_pedido
CREATE OR REPLACE FUNCTION public.posso_ver_pedido(p_pedido text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.pedidos_compra p
     where p.id = p_pedido and p.empresa_id = (select public.empresa_atual())
       and public.meu_colaborador_id() is not null
       and (p.solicitante_id = public.meu_colaborador_id()
            or (p.gestor_id = public.meu_colaborador_id() and p.status <> 'rascunho')
            or coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte', 'compras')
            or (public.meu_papel() = 'rh' and p.status <> 'rascunho'
                and exists (select 1 from public.chamados c where c.id = p.chamado_id and c.tipo = 'onboarding'))));
$function$;

-- pessoas_para_aprovacao
CREATE OR REPLACE FUNCTION public.pessoas_para_aprovacao()
 RETURNS TABLE(id text, nome text, cargo text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id, c.nome, c.cargo from public.colaboradores c
   where c.empresa_id = (select public.empresa_atual()) and c.status <> 'desligado' and coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte', 'compras')
   order by c.nome;
$function$;

-- premissas_financeiras_ler
CREATE OR REPLACE FUNCTION public.premissas_financeiras_ler()
 RETURNS TABLE(premissas_financeiras jsonb, vida_util jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
    raise exception 'Sem acesso' using errcode = '42501';
  end if;
  return query select c.premissas_financeiras, c.vida_util from public.configuracoes_empresa c where c.empresa_id = (select public.empresa_atual()) limit 1;
end;
$function$;

-- custos_area_gestor
CREATE OR REPLACE FUNCTION public.custos_area_gestor(p_ano integer)
 RETURNS TABLE(area text, categoria text, previsto numeric, realizado numeric, a_pagar numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with eu as (
    select c.id, c.setor_id
      from public.colaboradores c
     where c.id = public.meu_colaborador_id()
       and c.setor_id is not null
       and exists (select 1 from public.colaboradores s
                    where s.gestor_id = c.id and s.id <> c.id and s.status <> 'desligado')
  ),
  dep as (
    select d.id, d.nome, lower(btrim(d.nome)) as chave
      from public.departamentos d join eu on eu.setor_id = d.id
  ),
  mapa as (
    select coalesce((select c.premissas_financeiras -> 'mapaAreas' from public.configuracoes_empresa c where c.empresa_id = (select public.empresa_atual()) limit 1), '{}'::jsonb) as m
  ),
  orc as (
    select o.categoria::text as categoria, sum(o.valor_anual) as valor
      from public.orcamentos o, dep, mapa
     where o.empresa_id = (select public.empresa_atual()) and o.ano = p_ano
       and (o.departamento_id = dep.id or lower(btrim(o.area)) = dep.chave
            or (o.departamento_id is null and mapa.m ->> lower(btrim(o.area)) = dep.id))
     group by 1
  ),
  -- Faturas do ano (não canceladas), com área de origem e o rateio que vale para cada uma
  fat as (
    select f.id,
           coalesce(f.categoria_despesa, ct.categoria_despesa, l.categoria_despesa, p.categoria,
                    case when f.linha_id is not null then 'telefonia' end, 'outros')::text as categoria,
           case when f.status = 'paga' then 'realizado' else 'a_pagar' end as situacao,
           case when f.status = 'paga' then coalesce(f.valor_pago, f.valor) else f.valor end as valor,
           coalesce(f.departamento_id, ct.departamento_id, l.departamento_id, p.departamento_id, li.departamento_id,
                    (select d2.id from public.departamentos d2
                      where d2.empresa_id = (select public.empresa_atual()) and lower(btrim(d2.nome)) = lower(btrim(coalesce(ct.centro_custo, l.centro_custo, p.area, li.centro_custo, ''))) limit 1),
                    (select mapa.m ->> lower(btrim(coalesce(ct.centro_custo, l.centro_custo, p.area, li.centro_custo, ''))) from mapa)) as dep_orig,
           case
             when exists (select 1 from public.rateios r where r.origem_tipo = 'fatura' and r.origem_id = f.id) then 'fatura'
             when f.contrato_id is not null and exists (select 1 from public.rateios r where r.origem_tipo = 'contrato' and r.origem_id = f.contrato_id) then 'contrato'
             when f.licenca_id is not null and exists (select 1 from public.rateios r where r.origem_tipo = 'licenca' and r.origem_id = f.licenca_id) then 'licenca'
           end as rt,
           case
             when exists (select 1 from public.rateios r where r.origem_tipo = 'fatura' and r.origem_id = f.id) then f.id
             when f.contrato_id is not null and exists (select 1 from public.rateios r where r.origem_tipo = 'contrato' and r.origem_id = f.contrato_id) then f.contrato_id
             when f.licenca_id is not null and exists (select 1 from public.rateios r where r.origem_tipo = 'licenca' and r.origem_id = f.licenca_id) then f.licenca_id
           end as rid
      from public.faturas f
      left join public.contratos ct on ct.id = f.contrato_id
      left join public.licencas_software l on l.id = f.licenca_id
      left join public.pedidos_compra p on p.id = f.pedido_id
      left join public.linhas_telefonicas li on li.id = f.linha_id
     where f.empresa_id = (select public.empresa_atual()) and f.status in ('a_pagar', 'paga')
       and extract(year from f.competencia) = p_ano
  ),
  aloc as (
    select s.categoria, s.situacao, r.departamento_id as dep_id, round(s.valor * r.percentual / 100, 2) as valor
      from fat s join public.rateios r on r.origem_tipo = s.rt and r.origem_id = s.rid
    union all
    -- O que o rateio não cobre fica na área de origem
    select s.categoria, s.situacao, s.dep_orig,
           s.valor - coalesce((select sum(round(s.valor * r.percentual / 100, 2)) from public.rateios r
                                where r.origem_tipo = s.rt and r.origem_id = s.rid), 0)
      from fat s
  ),
  minha as (
    select a.categoria, a.situacao, a.valor from aloc a join dep on dep.id = a.dep_id where a.valor > 0.004
  ),
  pago as (
    select m.categoria, sum(m.valor) filter (where m.situacao = 'realizado') as realizado,
           sum(m.valor) filter (where m.situacao = 'a_pagar') as a_pagar
      from minha m group by 1
  )
  select dep.nome, cats.categoria, coalesce(orc.valor, 0), coalesce(pago.realizado, 0), coalesce(pago.a_pagar, 0)
    from dep
    cross join (select categoria from orc union select categoria from pago) cats
    left join orc on orc.categoria = cats.categoria
    left join pago on pago.categoria = cats.categoria
$function$;

-- custos_da_minha_area
CREATE OR REPLACE FUNCTION public.custos_da_minha_area(p_ano integer)
 RETURNS TABLE(area text, categoria text, previsto numeric, realizado numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with eu as (
    select c.id, c.setor_id
      from public.colaboradores c
     where c.id = public.meu_colaborador_id()
       and c.setor_id is not null
       and exists (select 1 from public.colaboradores s
                    where s.gestor_id = c.id and s.id <> c.id and s.status <> 'desligado')
  ),
  dep as (
    select d.id, d.nome, lower(btrim(d.nome)) as chave
      from public.departamentos d join eu on eu.setor_id = d.id
  ),
  -- Decisão 7: textos de área antigos ligados a um departamento nas premissas
  mapa as (
    select coalesce((select c.premissas_financeiras -> 'mapaAreas' from public.configuracoes_empresa c where c.empresa_id = (select public.empresa_atual()) limit 1), '{}'::jsonb) as m
  ),
  orc as (
    select o.categoria::text as categoria, sum(o.valor_anual) as valor
      from public.orcamentos o, dep, mapa
     where o.empresa_id = (select public.empresa_atual()) and o.ano = p_ano
       and (o.departamento_id = dep.id or lower(btrim(o.area)) = dep.chave
            or (o.departamento_id is null and mapa.m ->> lower(btrim(o.area)) = dep.id))
     group by 1
  ),
  pago as (
    select coalesce(f.categoria_despesa, ct.categoria_despesa, l.categoria_despesa, p.categoria, 'outros')::text as categoria,
           sum(coalesce(f.valor_pago, f.valor)) as valor
      from public.faturas f
      cross join dep
      cross join mapa
      left join public.contratos ct on ct.id = f.contrato_id
      left join public.licencas_software l on l.id = f.licenca_id
      left join public.pedidos_compra p on p.id = f.pedido_id
     where f.empresa_id = (select public.empresa_atual()) and f.status = 'paga'
       and extract(year from f.competencia) = p_ano
       and (f.departamento_id = dep.id
            or (f.departamento_id is null and (
                 ct.departamento_id = dep.id or l.departamento_id = dep.id or p.departamento_id = dep.id
                 or lower(btrim(coalesce(ct.centro_custo, l.centro_custo, p.area, ''))) = dep.chave
                 or mapa.m ->> lower(btrim(coalesce(ct.centro_custo, l.centro_custo, p.area, ''))) = dep.id)))
     group by 1
  )
  select dep.nome, cats.categoria, coalesce(orc.valor, 0), coalesce(pago.valor, 0)
    from dep
    cross join (select categoria from orc union select categoria from pago) cats
    left join orc on orc.categoria = cats.categoria
    left join pago on pago.categoria = cats.categoria
$function$;

-- salvar_premissas_financeiras
CREATE OR REPLACE FUNCTION public.salvar_premissas_financeiras(p_premissas jsonb, p_vida_util jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce(public.meu_papel(), '') <> 'ti_admin' then
    raise exception 'Só o administrador altera as premissas financeiras' using errcode = '42501';
  end if;
  update public.configuracoes_empresa
     set premissas_financeiras = coalesce(p_premissas, premissas_financeiras),
         vida_util = coalesce(p_vida_util, vida_util),
         updated_at = now()
   where empresa_id = (select public.empresa_atual());
end;
$function$;

-- fechar_imobilizado
CREATE OR REPLACE FUNCTION public.fechar_imobilizado(p_ano integer, p_foto jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id text;
begin
  if public.meu_papel() is distinct from 'ti_admin' then
    raise exception 'Só o administrador fecha o imobilizado' using errcode = '42501';
  end if;
  if exists (select 1 from public.imobilizado_fechamentos where empresa_id = (select public.empresa_atual()) and ano = p_ano and reaberto_em is null) then
    raise exception 'O imobilizado de % já está fechado', p_ano using errcode = '23505';
  end if;
  insert into public.imobilizado_fechamentos (ano, foto, fechado_por)
  values (p_ano, p_foto, public.meu_colaborador_id()) returning id into v_id;
  return v_id;
end $function$;

-- reabrir_imobilizado
CREATE OR REPLACE FUNCTION public.reabrir_imobilizado(p_ano integer, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.meu_papel() is distinct from 'ti_admin' then
    raise exception 'Só o administrador reabre o imobilizado' using errcode = '42501';
  end if;
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Informe o motivo da reabertura' using errcode = '23514';
  end if;
  update public.imobilizado_fechamentos
     set reaberto_em = now(), reaberto_por = public.meu_colaborador_id(), reabertura_motivo = p_motivo
   where empresa_id = (select public.empresa_atual()) and ano = p_ano and reaberto_em is null;
  if not found then
    raise exception 'O imobilizado de % não está fechado', p_ano using errcode = 'P0002';
  end if;
end $function$;

-- previa_uso_real
CREATE OR REPLACE FUNCTION public.previa_uso_real()
 RETURNS TABLE(grupo text, item text, quantidade bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce(public.meu_papel(), '') <> 'ti_admin' then
    raise exception 'Apenas o administrador da T.I. inicia o uso real.' using errcode = '42501';
  end if;
  return query
    select 'sai', 'Colaboradores (menos você)', (select count(*) from public.colaboradores where empresa_id = (select public.empresa_atual()) and id is distinct from public.meu_colaborador_id())
    union all select 'sai', 'Logins de acesso (menos o seu)', (select count(*) from public.colaboradores where empresa_id = (select public.empresa_atual()) and auth_user_id is not null and id is distinct from public.meu_colaborador_id())
    union all select 'sai', 'Equipamentos', (select count(*) from public.ativos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Baixas patrimoniais', (select count(*) from public.ativo_baixas where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Softwares e licenças', (select count(*) from public.licencas_software where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Linhas telefônicas', (select count(*) from public.linhas_telefonicas where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Acessórios em estoque', (select count(*) from public.estoque_itens where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Fornecedores', (select count(*) from public.fornecedores where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Contratos', (select count(*) from public.contratos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Faturas', (select count(*) from public.faturas where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Recebimentos', (select count(*) from public.recebimentos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Rateios entre áreas', (select count(*) from public.rateios where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Fechamentos de imobilizado', (select count(*) from public.imobilizado_fechamentos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Orçamento (linhas)', (select count(*) from public.orcamentos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Pedidos de compra', (select count(*) from public.pedidos_compra where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Chamados e processos', (select count(*) from public.chamados where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Termos de responsabilidade', (select count(*) from public.termos_responsabilidade where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Conferências de inventário', (select count(*) from public.inventarios_fisicos where empresa_id = (select public.empresa_atual()))
    union all select 'sai', 'Lembretes', (select count(*) from public.lembretes where empresa_id = (select public.empresa_atual()))
    union all select 'opcional', 'Departamentos', (select count(*) from public.departamentos where empresa_id = (select public.empresa_atual()))
    union all select 'opcional', 'Unidades', (select count(*) from public.unidades where empresa_id = (select public.empresa_atual()))
    union all select 'fica', 'Catálogo de processos (admissão e desligamento)', (select count(*) from public.catalogo_itens where empresa_id = (select public.empresa_atual()))
    union all select 'fica', 'Histórico de alterações', (select count(*) from public.cadastro_eventos where empresa_id = (select public.empresa_atual()));
end;
$function$;

-- limpar_base
CREATE OR REPLACE FUNCTION public.limpar_base(p_confirmacao text, p_manter_email text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_eu text := public.meu_colaborador_id();
  v_n  int;
begin
  if coalesce(public.meu_papel(), '') <> 'ti_admin' then
    raise exception 'Apenas o administrador da T.I. limpa a base.' using errcode = '42501';
  end if;
  if p_confirmacao is distinct from 'APAGAR TUDO' then
    raise exception 'Confirmação inválida.' using errcode = '23514';
  end if;
  select count(*) into v_n from public.ativo_baixas where empresa_id = (select public.empresa_atual());
  if v_n > 0 then
    raise exception 'A base tem % baixa(s) patrimonial(is) registrada(s). Elas fazem parte do histórico e não podem ser apagadas; nada foi apagado', v_n
      using errcode = '23514';
  end if;

  -- Fase 11: conferências, pedidos (a fatura do pedido sai antes) e orçamento
  perform set_config('app.operacao_inventario', 'sim', true);
  perform set_config('app.operacao_pedido', 'sim', true);
  delete from public.inventario_itens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.inventarios_fisicos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.faturas where empresa_id = (select public.empresa_atual()) and pedido_id is not null;
  update public.ativos set pedido_id = null where empresa_id = (select public.empresa_atual()) and pedido_id is not null;
  delete from public.pedido_cotacoes where empresa_id = (select public.empresa_atual()) and true;
  delete from public.pedido_itens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.pedido_eventos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.pedidos_compra where empresa_id = (select public.empresa_atual()) and true;
  delete from public.orcamentos where empresa_id = (select public.empresa_atual()) and true;
  perform set_config('app.operacao_inventario', '', true);
  perform set_config('app.operacao_pedido', '', true);

  -- Seção 6/9: estoque, linhas e anexos de contrato (histórico antes do cadastro)
  delete from public.estoque_movimentos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.estoque_itens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.linha_atribuicoes where empresa_id = (select public.empresa_atual()) and true;
  update public.chamados set linha_id = null where empresa_id = (select public.empresa_atual()) and linha_id is not null;
  delete from public.lembretes where empresa_id = (select public.empresa_atual()) and true;
  delete from public.linhas_telefonicas where empresa_id = (select public.empresa_atual()) and true;
  delete from public.contrato_anexos where empresa_id = (select public.empresa_atual()) and true;

  delete from public.ativo_anexos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.manutencoes where empresa_id = (select public.empresa_atual()) and true;
  delete from public.faturas where empresa_id = (select public.empresa_atual()) and true;
  delete from public.contrato_itens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.contratos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.processo_itens where empresa_id = (select public.empresa_atual()) and true;    -- a auditoria grava eventos ao excluir
  delete from public.processo_eventos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.colaborador_recursos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.chamado_eventos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.chamado_mensagens where empresa_id = (select public.empresa_atual()) and true;
  delete from public.termos_responsabilidade where empresa_id = (select public.empresa_atual()) and true;
  delete from public.chamados where empresa_id = (select public.empresa_atual()) and true;
  delete from public.historico_custodia where empresa_id = (select public.empresa_atual()) and true;
  delete from public.licenca_atribuicoes where empresa_id = (select public.empresa_atual()) and true;
  delete from public.ativos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.licencas_software where empresa_id = (select public.empresa_atual()) and true;
  delete from public.fornecedores where empresa_id = (select public.empresa_atual()) and true;

  update public.colaboradores set gestor_id = null
   where empresa_id = (select public.empresa_atual()) and gestor_id is not null
     and (id = v_eu or lower(email) = lower(coalesce(p_manter_email, '')));
  delete from public.colaboradores
   where empresa_id = (select public.empresa_atual()) and id is distinct from v_eu
     and lower(email) is distinct from lower(coalesce(p_manter_email, ''));
end;
$function$;

-- iniciar_uso_real
CREATE OR REPLACE FUNCTION public.iniciar_uso_real(p_confirmacao text, p_apagar_estrutura boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_eu     text := public.meu_colaborador_id();
  v_nomes  text[];
  v_logins text[];
  v_antes  jsonb;
begin
  if coalesce(public.meu_papel(), '') <> 'ti_admin' or v_eu is null then
    raise exception 'Apenas o administrador da T.I. inicia o uso real.' using errcode = '42501';
  end if;
  select array_remove(array[lower(btrim(coalesce(e.nome_fantasia, ''))), lower(btrim(coalesce(e.razao_social, '')))], '')
    into v_nomes from public.configuracoes_empresa e where e.empresa_id = (select public.empresa_atual()) limit 1;
  if coalesce(array_length(v_nomes, 1), 0) = 0 then
    raise exception 'Preencha o nome da empresa em Configurações antes de iniciar o uso real.' using errcode = '23514';
  end if;
  if lower(btrim(coalesce(p_confirmacao, ''))) <> all (v_nomes) then
    raise exception 'Confirmação inválida: digite o nome da empresa como está em Configurações.' using errcode = '23514';
  end if;

  select coalesce(jsonb_object_agg(x.item, x.quantidade), '{}'::jsonb) into v_antes from public.previa_uso_real() x where x.grupo <> 'fica';
  select coalesce(array_agg(c.auth_user_id::text), '{}') into v_logins
    from public.colaboradores c where c.empresa_id = (select public.empresa_atual()) and c.auth_user_id is not null and c.id is distinct from v_eu
      and not exists (select 1 from public.vinculos x where x.auth_user_id = c.auth_user_id and x.empresa_id <> c.empresa_id);

  -- O que a limpeza antiga deixava para trás
  perform set_config('app.uso_real', 'sim', true);
  delete from public.ativo_baixas where empresa_id = (select public.empresa_atual()) and true;
  delete from public.recebimentos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.rateios where empresa_id = (select public.empresa_atual()) and true;
  delete from public.imobilizado_fechamentos where empresa_id = (select public.empresa_atual()) and true;
  perform set_config('app.uso_real', '', true);

  -- O resto, pela limpeza já testada (mantém o admin que executa)
  perform public.limpar_base('APAGAR TUDO', null);

  if p_apagar_estrutura then
    update public.colaboradores set setor_id = null where empresa_id = (select public.empresa_atual()) and id = v_eu;
    delete from public.departamentos where empresa_id = (select public.empresa_atual()) and true;
    delete from public.unidades where empresa_id = (select public.empresa_atual()) and true;
  end if;

  insert into public.cadastro_eventos (entidade, registro, acao, antes, depois, por)
  values ('sistema', 'uso_real', 'alterado', v_antes,
          jsonb_build_object('iniciado_em', now(), 'estrutura_apagada', p_apagar_estrutura), v_eu);

  return jsonb_build_object('logins', to_jsonb(v_logins), 'empresa', public.empresa_atual());
end;
$function$;

-- gerar_faturas_previstas
CREATE OR REPLACE FUNCTION public.gerar_faturas_previstas_empresa(p_hoje date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_hoje   date := coalesce(p_hoje, (now() at time zone 'America/Sao_Paulo')::date);
  v_limite date;
  v_ini    date;
  v_cambio jsonb;
  v_n      integer := 0;
  r        record;
  k        integer;
  v_comp   date;
  v_venc   date;
  v_valor  numeric;
begin
  -- Agendador (sem login), T.I. ou Compras. Os demais perfis (o app chama ao entrar) não geram nada.
  if auth.uid() is not null and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
    return 0;
  end if;
  v_limite := v_hoje + 30;
  v_ini := date_trunc('month', v_hoje)::date;   -- sem retroativo
  select e.premissas_financeiras -> 'cambio' into v_cambio from public.configuracoes_empresa e where e.empresa_id = (select public.empresa_atual()) limit 1;

  -- 5a. Contratos ativos (mensal, anual no mês do aniversário, único uma vez no mês do início)
  for r in
    select c.* from public.contratos c
     where c.empresa_id = (select public.empresa_atual()) and c.status = 'ativo' and coalesce(c.valor, 0) > 0
  loop
    for k in 0..12 loop
      v_comp := (v_ini + make_interval(months => k))::date;
      exit when public.dia_no_mes(v_comp, r.dia_vencimento) > v_limite;
      continue when v_comp < date_trunc('month', r.inicio)::date;
      continue when r.fim is not null and v_comp > r.fim;
      continue when r.periodicidade = 'anual' and extract(month from v_comp) <> extract(month from r.inicio);
      continue when r.periodicidade = 'unico' and v_comp <> date_trunc('month', r.inicio)::date;
      -- já existe a fatura do mês (manual ou automática) ou uma automática foi cancelada de propósito
      continue when exists (select 1 from public.faturas f where f.contrato_id = r.id and f.competencia = v_comp
                              and ((f.status <> 'cancelada' and f.origem_geracao <> 'adicional') or f.origem_geracao = 'automatica'));
      continue when r.periodicidade = 'unico' and exists (select 1 from public.faturas f where f.contrato_id = r.id and f.status <> 'cancelada');
      v_valor := case when coalesce(r.moeda, 'BRL') <> 'BRL' and r.valor_moeda is not null and (v_cambio ->> r.moeda) is not null
                      then round(r.valor_moeda * (v_cambio ->> r.moeda)::numeric, 2) else r.valor end;
      v_venc := greatest(public.dia_no_mes(v_comp, r.dia_vencimento), v_hoje);
      begin
        insert into public.faturas (contrato_id, competencia, valor, vencimento, status, origem_geracao, moeda, valor_moeda, forma_pagamento)
        values (r.id, v_comp, v_valor, v_venc, 'a_pagar', 'automatica', coalesce(r.moeda, 'BRL'),
                case when coalesce(r.moeda, 'BRL') <> 'BRL' then r.valor_moeda end, r.forma_pagamento);
        v_n := v_n + 1;
      exception when unique_violation or check_violation then null;
      end;
    end loop;
  end loop;

  -- 5b. Licenças com cobrança própria (mensal; anual no mês da renovação). Pagas por contrato ficam com o contrato.
  for r in
    select l.* from public.licencas_software l
     where l.empresa_id = (select public.empresa_atual()) and coalesce(l.status, 'ativa') <> 'inativa'
       and coalesce(l.forma_cobranca, 'propria') = 'propria'
       and coalesce(l.valor_mensal, 0) > 0
  loop
    continue when coalesce(r.tipo_cobranca, 'mensal') = 'anual' and r.data_renovacao is null;
    for k in 0..12 loop
      v_comp := (v_ini + make_interval(months => k))::date;
      exit when public.dia_no_mes(v_comp, r.dia_vencimento) > v_limite;
      continue when coalesce(r.tipo_cobranca, 'mensal') = 'anual' and extract(month from v_comp) <> extract(month from r.data_renovacao);
      continue when exists (select 1 from public.faturas f where f.licenca_id = r.id and f.competencia = v_comp
                              and ((f.status <> 'cancelada' and f.origem_geracao <> 'adicional') or f.origem_geracao = 'automatica'));
      v_valor := case when coalesce(r.moeda, 'BRL') <> 'BRL' and r.valor_moeda is not null and (v_cambio ->> r.moeda) is not null
                      then round(r.valor_moeda * (v_cambio ->> r.moeda)::numeric, 2) else r.valor_mensal end;
      v_venc := greatest(public.dia_no_mes(v_comp, r.dia_vencimento), v_hoje);
      begin
        insert into public.faturas (licenca_id, competencia, valor, vencimento, status, origem_geracao, moeda, valor_moeda, forma_pagamento)
        values (r.id, v_comp, v_valor, v_venc, 'a_pagar', 'automatica', coalesce(r.moeda, 'BRL'),
                case when coalesce(r.moeda, 'BRL') <> 'BRL' then r.valor_moeda end, r.forma_pagamento);
        v_n := v_n + 1;
      exception when unique_violation or check_violation then null;   -- ex.: licença coberta por contrato de licenciamento
      end;
    end loop;
  end loop;

  -- 5c. Linhas ativas sem contrato, com valor mensal
  for r in
    select li.* from public.linhas_telefonicas li
     where li.empresa_id = (select public.empresa_atual()) and li.status = 'ativa' and li.contrato_id is null and coalesce(li.valor_mensal, 0) > 0
  loop
    for k in 0..12 loop
      v_comp := (v_ini + make_interval(months => k))::date;
      exit when public.dia_no_mes(v_comp, r.dia_vencimento) > v_limite;
      continue when exists (select 1 from public.faturas f where f.linha_id = r.id and f.competencia = v_comp
                              and ((f.status <> 'cancelada' and f.origem_geracao <> 'adicional') or f.origem_geracao = 'automatica'));
      begin
        insert into public.faturas (linha_id, competencia, valor, vencimento, status, origem_geracao, categoria_despesa, departamento_id)
        values (r.id, v_comp, r.valor_mensal, greatest(public.dia_no_mes(v_comp, r.dia_vencimento), v_hoje), 'a_pagar', 'automatica',
                'telefonia', r.departamento_id);
        v_n := v_n + 1;
      exception when unique_violation or check_violation then null;
      end;
    end loop;
  end loop;

  return v_n;
end;
$function$;

-- gerar_faturas_previstas: a geração acima virou gerar_faturas_previstas_empresa (uma
-- empresa); esta é a porta de entrada. Login (T.I./Compras ao entrar) → só a empresa
-- dele; agendador (sem login) → cada empresa ativa, com app.empresa definida.
revoke execute on function public.gerar_faturas_previstas_empresa(date) from public, anon, authenticated;

create or replace function public.gerar_faturas_previstas(p_hoje date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n     integer := 0;
  v_antes text := current_setting('app.empresa', true);
  r       record;
begin
  if auth.uid() is not null then
    if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
      return 0;
    end if;
    return public.gerar_faturas_previstas_empresa(p_hoje);
  end if;
  for r in select e.id from public.empresas e where e.situacao = 'ativa' order by e.id loop
    perform set_config('app.empresa', r.id, true);
    v_n := v_n + public.gerar_faturas_previstas_empresa(p_hoje);
  end loop;
  perform set_config('app.empresa', coalesce(v_antes, ''), true);
  return v_n;
end;
$$;
