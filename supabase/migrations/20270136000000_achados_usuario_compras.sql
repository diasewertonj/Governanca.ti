-- =============================================================================
-- ACHADOS DO TESTE "COMO USUÁRIO" · COMPRAS (22/12)
-- -----------------------------------------------------------------------------
--  2/41. Gestor no pedido aguardando a aprovação dele: além de Aprovar, Devolver
--        para ajuste e Recusar (com motivo). mudar_status_pedido aceita o gestor
--        de quem pediu (só com a cotação pronta) e a ação 'recusar' (gestor,
--        Compras ou admin da T.I.) encerra o pedido como cancelado, com o motivo
--        "Recusado na aprovação: ...". Quem pediu continua sem aprovar/recusar.
--  2/41. O gestor vê o fornecedor das opções: pedidos_visiveis devolve
--        fornecedor_id e fornecedor_nome em cada opção (o gestor não lê o
--        cadastro de fornecedores) e editavel_solicitante (item 23).
--  20.   Etapa "Aguardando aprovação" sem data/quem: registrar_cotacao_concluida
--        grava o evento (campo 'cotacao') quando quem cota conclui a cotação.
--  21/44. NF: registrar_compra_pedido e receber_pedido recusavam o arquivo enviado
--        na pasta da empresa (<empresa>/pedidos/<id>/...) — "Arquivo da NF
--        inválido". Agora vale a pasta do pedido dentro da empresa atual.
--        corrigir_nf_pedido: Compras/admin anexam ou corrigem a NF depois.
--  23/43. Quem pediu edita o pedido enquanto ninguém cotou (editar_pedido_solicitante)
--        e anexa arquivo na conversa (pasta pedidos/<id>/conversa/<uid>/).
--        Quem vê o pedido abre os anexos das mensagens não internas.
-- Reexecutável: create or replace; o único DROP é o da função pedidos_visiveis
-- (muda o tipo de retorno), recriada em seguida com os mesmos grants. Sem DROP de dados.
-- =============================================================================

-- 0) Auxiliares -------------------------------------------------------------------
-- Cotação pronta: cada item tem ao menos uma opção (ou há cotação do pedido inteiro)
create or replace function public.cotacao_pronta_pedido(p_pedido text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.pedidos_compra p where p.id = p_pedido and p.status = 'aguardando')
      or exists (select 1 from public.pedido_cotacoes o where o.pedido_id = p_pedido and o.item_id is null)
      or (exists (select 1 from public.pedido_itens where pedido_id = p_pedido)
          and not exists (select 1 from public.pedido_itens i
                           where i.pedido_id = p_pedido
                             and not exists (select 1 from public.pedido_cotacoes o
                                              where o.pedido_id = p_pedido and o.item_id = i.id)));
$$;
revoke all on function public.cotacao_pronta_pedido(text) from public, anon, authenticated;

-- Arquivo na pasta do pedido, dentro da empresa atual (com ou sem a pasta da empresa)
create or replace function public.arquivo_do_pedido(p_nome text, p_pedido text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_nome is not null
     and coalesce((public.pastas_documento(p_nome))[1], '') = 'pedidos'
     and coalesce((public.pastas_documento(p_nome))[2], '') = p_pedido
     and public.documento_da_empresa(p_nome);
$$;
revoke all on function public.arquivo_do_pedido(text, text) from public, anon, authenticated;

-- 23) Quem pediu ainda pode editar: rascunho, em cotação ou devolvido, sem
-- devolução para ajuste e sem opção incluída por outra pessoa (ninguém cotou)
create or replace function public.pedido_editavel_solicitante(p_pedido text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pedidos_compra p
     where p.id = p_pedido
       and p.status in ('rascunho', 'em_cotacao', 'recusado')
       and not coalesce(p.cotacao_reaberta, false)
       and not exists (select 1 from public.pedido_cotacoes o
                        where o.pedido_id = p.id and o.criado_por is distinct from p.solicitante_id));
$$;
revoke all on function public.pedido_editavel_solicitante(text) from public, anon, authenticated;

-- 1) pedidos_visiveis: fornecedor das opções + editavel_solicitante ----------------
-- Base: 20270130000000_achados_fluxos.sql (mesmas colunas e regras de valor).
drop function if exists public.pedidos_visiveis();
create function public.pedidos_visiveis()
returns table (
  id text, codigo text, titulo text, justificativa text, categoria text, area text, status text, tipo_pedido text,
  solicitante_id text, solicitante_nome text, gestor_id text, gestor_nome text, aprovado_gestor_por text, aprovado_gestor_em timestamptz,
  aprovador_id text, aprovador_nome text, aprovacao_forma text, aprovacao_obs text, aprovado_por text, aprovado_em timestamptz,
  loja_compra text, link_compra text,
  colaborador_destino_id text, destino_nome text, chamado_id text, processo_item_id text,
  necessario_em date, motivo text, criado_em timestamptz, atualizado_em timestamptz, itens jsonb, eventos jsonb,
  cotacao_reaberta boolean, editavel_solicitante boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.codigo, p.titulo, p.justificativa, p.categoria, p.area, p.status, p.tipo_pedido,
         p.solicitante_id, s.nome, p.gestor_id, g.nome, p.aprovado_gestor_por, p.aprovado_gestor_em,
         p.aprovador_id, p.aprovador_nome, p.aprovacao_forma, p.aprovacao_obs, p.aprovado_por, p.aprovado_em,
         p.loja_compra, p.link_compra,
         p.colaborador_destino_id, d.nome, p.chamado_id, p.processo_item_id,
         p.necessario_em, p.motivo, p.criado_em, p.atualizado_em,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'id', i.id, 'tipo', i.tipo, 'descricao', i.descricao, 'categoria_ativo', i.categoria_ativo,
                     'especificacao', i.especificacao, 'quantidade', i.quantidade, 'marca', i.marca, 'modelo', i.modelo,
                     'link', i.link, 'imagem_url', i.imagem_url,
                     'valor_referencia', case when p.solicitante_id = public.meu_colaborador_id()
                                                or p.gestor_id = public.meu_colaborador_id() then i.valor_referencia end,
                     'valor_unitario', case when p.gestor_id = public.meu_colaborador_id() then i.valor_unitario end,
                     'opcoes', coalesce((select jsonb_agg(jsonb_build_object(
                                 'id', o.id, 'item_id', o.item_id, 'link', o.link, 'loja', o.loja, 'marca', o.marca,
                                 'modelo', o.modelo, 'descricao', o.descricao, 'imagem_url', o.imagem_url, 'vencedora', o.vencedora,
                                 'fornecedor_id', o.fornecedor_id, 'fornecedor_nome', f.nome, 'criado_por', o.criado_por,
                                 'valor', case when o.criado_por = public.meu_colaborador_id()
                                                 or p.gestor_id = public.meu_colaborador_id() then o.valor end) order by o.criado_em)
                                from public.pedido_cotacoes o
                                left join public.fornecedores f on f.id = o.fornecedor_id
                               where o.item_id = i.id
                                 and (o.criado_por = p.solicitante_id or o.vencedora
                                      or p.gestor_id = public.meu_colaborador_id())), '[]'::jsonb))
                     order by i.ordem)
                     from public.pedido_itens i where i.pedido_id = p.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('de', e.de, 'para', e.para, 'motivo', e.motivo, 'por', e.por, 'campo', e.campo,
                                                       'por_nome', (select c.nome from public.colaboradores c where c.id = e.por), 'em', e.em) order by e.em)
                     from public.pedido_eventos e where e.pedido_id = p.id), '[]'::jsonb),
         p.cotacao_reaberta,
         p.solicitante_id = public.meu_colaborador_id() and public.pedido_editavel_solicitante(p.id)
    from public.pedidos_compra p
    left join public.colaboradores s on s.id = p.solicitante_id
    left join public.colaboradores g on g.id = p.gestor_id
    left join public.colaboradores d on d.id = p.colaborador_destino_id
   where public.posso_ver_pedido(p.id)
   order by p.criado_em desc;
$$;
revoke all on function public.pedidos_visiveis() from public, anon;
grant execute on function public.pedidos_visiveis() to authenticated;

-- 2) mudar_status_pedido: gestor devolve/recusa; 'recusar' encerra ------------------
-- Base: 20270118000000_fluxo_compra.sql (mesmas regras para enviar/devolver/cancelar).
create or replace function public.mudar_status_pedido(p_pedido text, p_acao text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p      public.pedidos_compra%rowtype;
  v_papel  text := coalesce(public.meu_papel(), '');
  v_eu     text := public.meu_colaborador_id();
  v_equipe boolean := v_papel in ('ti_admin', 'ti_suporte', 'compras');
  v_gestor boolean;
  v_para   text;
  v_reabrir boolean := false;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  -- Gestor de quem pediu (nunca o próprio solicitante)
  v_gestor := v_eu is not null and v_p.gestor_id = v_eu and v_p.solicitante_id is distinct from v_eu;
  if not (v_equipe or v_p.solicitante_id = v_eu or v_gestor) then
    raise exception 'Você não pode mexer neste pedido' using errcode = '42501';
  end if;

  if p_acao = 'enviar' then
    if v_p.solicitante_id is distinct from v_eu and not v_equipe then
      raise exception 'Só quem pediu (ou a T.I./Compras) envia o pedido' using errcode = '42501';
    end if;
    if v_p.status not in ('rascunho', 'recusado') then
      raise exception 'Só um rascunho ou um pedido devolvido vai para cotação' using errcode = '23514';
    end if;
    if not exists (select 1 from public.pedido_itens where pedido_id = p_pedido) then
      raise exception 'Inclua pelo menos um item antes de enviar' using errcode = '23514';
    end if;
    v_para := 'em_cotacao';
  elsif p_acao = 'devolver' then
    if v_equipe then
      if v_p.status not in ('em_cotacao', 'aguardando', 'aprovado') then
        raise exception 'Só a T.I. ou Compras devolvem um pedido em cotação ou aprovado' using errcode = '42501';
      end if;
      -- Pedido aprovado só volta para a cotação por Compras (ou pelo administrador)
      if v_p.status = 'aprovado' and v_papel not in ('ti_admin', 'compras') then
        raise exception 'Só Compras ou o administrador da T.I. devolvem um pedido aprovado' using errcode = '42501';
      end if;
    elsif v_gestor then
      -- Achado 22/12: o gestor devolve o pedido que aguarda a aprovação dele
      if v_p.status not in ('em_cotacao', 'aguardando') or v_p.cotacao_reaberta
         or not public.cotacao_pronta_pedido(p_pedido) then
        raise exception 'O gestor devolve só o pedido com a cotação pronta, aguardando a aprovação' using errcode = '42501';
      end if;
    else
      raise exception 'Só a T.I., Compras ou o gestor de quem pediu devolvem o pedido' using errcode = '42501';
    end if;
    if length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Explique por que o pedido foi devolvido' using errcode = '23514';
    end if;
    -- Cotação pronta (todo item tem ao menos uma cotação) ou já aprovado:
    -- devolve para ajuste da cotação, não para quem pediu.
    -- (mesma conta de antes: só as opções por item; a cotação antiga do pedido inteiro não conta)
    v_reabrir := v_p.status = 'aprovado'
      or (exists (select 1 from public.pedido_itens where pedido_id = p_pedido)
          and not exists (select 1 from public.pedido_itens i
                           where i.pedido_id = p_pedido
                             and not exists (select 1 from public.pedido_cotacoes o
                                              where o.pedido_id = p_pedido and o.item_id = i.id)));
    v_para := case when v_reabrir then 'em_cotacao' else 'recusado' end;
  elsif p_acao = 'recusar' then
    -- Achado 22/12: recusar na aprovação (gestor de quem pediu, Compras ou admin da T.I.)
    if not (v_gestor or v_papel in ('ti_admin', 'compras')) or v_p.solicitante_id = v_eu then
      raise exception 'Só o gestor de quem pediu, Compras ou o administrador da T.I. recusam o pedido' using errcode = '42501';
    end if;
    if v_p.status not in ('em_cotacao', 'aguardando') or v_p.cotacao_reaberta
       or not public.cotacao_pronta_pedido(p_pedido) then
      raise exception 'Só o pedido com a cotação pronta, aguardando a aprovação, pode ser recusado' using errcode = '23514';
    end if;
    if length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Explique por que o pedido foi recusado' using errcode = '23514';
    end if;
    v_motivo := 'Recusado na aprovação: ' || v_motivo;
    v_para := 'cancelado';
  elsif p_acao = 'aprovar' then
    raise exception 'Use "Registrar aprovação" (com quem aprovou) ou "Devolver"' using errcode = '23514';
  elsif p_acao = 'cancelar' then
    if v_gestor and not v_equipe and v_p.solicitante_id is distinct from v_eu then
      raise exception 'O gestor recusa o pedido em vez de cancelar' using errcode = '42501';
    end if;
    if v_p.status not in ('rascunho', 'em_cotacao', 'aguardando', 'aprovado', 'recusado') then
      raise exception 'O pedido % não pode mais ser cancelado (situação: %)', v_p.codigo, v_p.status using errcode = '23514';
    end if;
    -- Quem pediu cancela enquanto não foi aprovado (inclusive depois de devolvido)
    if not v_equipe and v_p.status not in ('rascunho', 'em_cotacao', 'aguardando', 'recusado') then
      raise exception 'Depois de aprovado, só a T.I. ou Compras cancelam o pedido' using errcode = '42501';
    end if;
    if length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Explique por que o pedido foi cancelado' using errcode = '23514';
    end if;
    v_para := 'cancelado';
  else
    raise exception 'Ação inválida: %', p_acao using errcode = '23514';
  end if;

  perform set_config('app.operacao_pedido', 'sim', true);
  perform set_config('app.motivo_pedido', coalesce(v_motivo, ''), true);
  update public.pedidos_compra
     set status = v_para,
         motivo = case when v_para in ('recusado', 'cancelado') or (p_acao = 'devolver') then v_motivo else null end,
         cotacao_reaberta = case when p_acao = 'devolver' and v_reabrir then true
                                 when p_acao in ('enviar', 'devolver') then false
                                 else cotacao_reaberta end,
         aprovado_por = case when v_para = 'em_cotacao' then null else aprovado_por end,
         aprovado_em = case when v_para = 'em_cotacao' then null else aprovado_em end,
         aprovador_id = case when v_para = 'em_cotacao' then null else aprovador_id end,
         aprovacao_forma = case when v_para = 'em_cotacao' then null else aprovacao_forma end,
         aprovacao_obs = case when v_para = 'em_cotacao' then null else aprovacao_obs end,
         aprovado_gestor_por = case when v_para = 'em_cotacao' then null else aprovado_gestor_por end,
         aprovado_gestor_em = case when v_para = 'em_cotacao' then null else aprovado_gestor_em end
   where id = p_pedido;
  -- Devolver um pedido que já estava 'em_cotacao' não muda o status, então o
  -- gatilho de evento não dispara: registra a devolução à mão.
  if p_acao = 'devolver' and v_reabrir and v_p.status = 'em_cotacao' then
    insert into public.pedido_eventos (pedido_id, de, para, motivo, por)
    values (p_pedido, 'em_cotacao', 'em_cotacao', v_motivo, v_eu);
  end if;
  perform set_config('app.operacao_pedido', '', true);
  perform set_config('app.motivo_pedido', '', true);
end;
$$;
revoke all on function public.mudar_status_pedido(text, text, text) from public, anon;
grant execute on function public.mudar_status_pedido(text, text, text) to authenticated;

-- 3) Cotação concluída: data e quem no histórico (achado 20) ------------------------
create or replace function public.registrar_cotacao_concluida(p_pedido text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p     public.pedidos_compra%rowtype;
  v_papel text := coalesce(public.meu_papel(), '');
begin
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  -- Quem cota: T.I. (no "Outros", Compras); o admin da T.I. cota qualquer um
  if not (v_papel = 'ti_admin' or (v_p.tipo_pedido = 'outros' and v_papel = 'compras')
          or (coalesce(v_p.tipo_pedido, 'ti') <> 'outros' and v_papel = 'ti_suporte')) then
    raise exception 'Só quem cota este pedido conclui a cotação' using errcode = '42501';
  end if;
  if v_p.status not in ('em_cotacao', 'aguardando') or v_p.cotacao_reaberta then
    raise exception 'O pedido % não está em cotação (situação: %)', v_p.codigo, v_p.status using errcode = '23514';
  end if;
  if not public.cotacao_pronta_pedido(p_pedido) then
    raise exception 'Inclua ao menos uma opção de compra em cada item antes de concluir a cotação' using errcode = '23514';
  end if;
  insert into public.pedido_eventos (pedido_id, de, para, motivo, por, campo)
  values (p_pedido, v_p.status, v_p.status, 'Cotação concluída e enviada para aprovação', public.meu_colaborador_id(), 'cotacao');
end;
$$;
revoke all on function public.registrar_cotacao_concluida(text) from public, anon;
grant execute on function public.registrar_cotacao_concluida(text) to authenticated;

-- 4) Quem pediu edita o pedido enquanto ninguém cotou (achado 23) -------------------
-- p_dados: {titulo, justificativa, area, necessario_em}
-- p_itens: [{id?, tipo, descricao, categoria_ativo, especificacao, quantidade, marca, modelo, link, valor_referencia}]
create or replace function public.editar_pedido_solicitante(p_pedido text, p_dados jsonb, p_itens jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p      public.pedidos_compra%rowtype;
  v_eu     text := public.meu_colaborador_id();
  v_item   jsonb;
  v_id     text;
  v_ids    text[] := '{}';
  v_n      integer := 0;
  v_qtd    integer;
  v_novo   text;
begin
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  if v_eu is null or v_p.solicitante_id is distinct from v_eu then
    raise exception 'Só quem pediu edita o pedido por aqui' using errcode = '42501';
  end if;
  if not public.pedido_editavel_solicitante(p_pedido) then
    raise exception 'O pedido % já está sendo cotado (ou foi aprovado): peça o ajuste na conversa do pedido', v_p.codigo using errcode = '23514';
  end if;
  if length(btrim(coalesce(p_dados ->> 'titulo', ''))) < 3 then
    raise exception 'Diga o que precisa ser comprado' using errcode = '23514';
  end if;
  if length(btrim(coalesce(p_dados ->> 'justificativa', ''))) < 5 then
    raise exception 'Explique para que é a compra' using errcode = '23514';
  end if;
  if jsonb_typeof(coalesce(p_itens, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Inclua pelo menos um item' using errcode = '23514';
  end if;
  for v_item in select value from jsonb_array_elements(p_itens) loop
    if btrim(coalesce(v_item ->> 'descricao', '')) = '' then
      raise exception 'Preencha a descrição de cada item' using errcode = '23514';
    end if;
    if coalesce(v_item ->> 'quantidade', '') !~ '^[0-9]+$' or (v_item ->> 'quantidade')::integer < 1 then
      raise exception 'Quantidade inválida em "%"', btrim(v_item ->> 'descricao') using errcode = '23514';
    end if;
    if nullif(btrim(coalesce(v_item ->> 'link', '')), '') is not null and btrim(v_item ->> 'link') !~* '^https?://' then
      raise exception 'O link do produto precisa começar com https://' using errcode = '23514';
    end if;
  end loop;

  perform set_config('app.operacao_pedido', 'sim', true);
  update public.pedidos_compra
     set titulo = btrim(p_dados ->> 'titulo'),
         justificativa = btrim(p_dados ->> 'justificativa'),
         area = btrim(coalesce(p_dados ->> 'area', area)),
         necessario_em = nullif(p_dados ->> 'necessario_em', '')::date
   where id = p_pedido;
  for v_item in select value from jsonb_array_elements(p_itens) loop
    v_n := v_n + 1;
    v_qtd := (v_item ->> 'quantidade')::integer;
    v_id := nullif(v_item ->> 'id', '');
    if v_id is not null and exists (select 1 from public.pedido_itens where id = v_id and pedido_id = p_pedido) then
      update public.pedido_itens
         set descricao = btrim(v_item ->> 'descricao'),
             tipo = case when v_p.tipo_pedido = 'outros' then 'servico' else coalesce(nullif(v_item ->> 'tipo', ''), tipo) end,
             categoria_ativo = case when v_p.tipo_pedido = 'outros' then null
                                    else coalesce(nullif(v_item ->> 'categoria_ativo', ''), categoria_ativo) end,
             especificacao = nullif(btrim(coalesce(v_item ->> 'especificacao', '')), ''),
             quantidade = v_qtd, ordem = v_n,
             marca = nullif(btrim(coalesce(v_item ->> 'marca', '')), ''),
             modelo = nullif(btrim(coalesce(v_item ->> 'modelo', '')), ''),
             link = nullif(btrim(coalesce(v_item ->> 'link', '')), ''),
             valor_referencia = nullif(v_item ->> 'valor_referencia', '')::numeric
       where id = v_id;
      v_ids := v_ids || v_id;
    else
      insert into public.pedido_itens (pedido_id, tipo, descricao, categoria_ativo, especificacao, quantidade, ordem,
                                       marca, modelo, link, valor_referencia)
      values (p_pedido, case when v_p.tipo_pedido = 'outros' then 'servico' else coalesce(nullif(v_item ->> 'tipo', ''), 'equipamento') end,
              btrim(v_item ->> 'descricao'),
              case when v_p.tipo_pedido = 'outros' then null else nullif(v_item ->> 'categoria_ativo', '') end,
              nullif(btrim(coalesce(v_item ->> 'especificacao', '')), ''), v_qtd, v_n,
              nullif(btrim(coalesce(v_item ->> 'marca', '')), ''), nullif(btrim(coalesce(v_item ->> 'modelo', '')), ''),
              nullif(btrim(coalesce(v_item ->> 'link', '')), ''), nullif(v_item ->> 'valor_referencia', '')::numeric)
      returning id into v_novo;
      v_ids := v_ids || v_novo;
      -- Como no pedido novo: o link indicado vira a 1ª opção do item
      if nullif(btrim(coalesce(v_item ->> 'link', '')), '') is not null then
        insert into public.pedido_cotacoes (pedido_id, item_id, link, loja, marca, modelo, valor, observacoes)
        values (p_pedido, v_novo, btrim(v_item ->> 'link'), substring(btrim(v_item ->> 'link') from '^https?://(?:www\.)?([^/:]+)'),
                nullif(btrim(coalesce(v_item ->> 'marca', '')), ''), nullif(btrim(coalesce(v_item ->> 'modelo', '')), ''),
                coalesce(nullif(v_item ->> 'valor_referencia', '')::numeric, 0), 'Sugestão de quem pediu');
      end if;
    end if;
  end loop;
  -- Itens que saíram (as opções saem junto: on delete cascade)
  delete from public.pedido_itens where pedido_id = p_pedido and not (id = any (v_ids));
  insert into public.pedido_eventos (pedido_id, de, para, motivo, por, campo)
  values (p_pedido, v_p.status, v_p.status, 'Pedido editado por quem pediu (' || v_n || case when v_n = 1 then ' item)' else ' itens)' end,
          v_eu, 'item');
  perform set_config('app.operacao_pedido', '', true);
end;
$$;
revoke all on function public.editar_pedido_solicitante(text, jsonb, jsonb) from public, anon;
grant execute on function public.editar_pedido_solicitante(text, jsonb, jsonb) to authenticated;

-- 5) Anexar/corrigir a NF depois da compra (achados 21/44) ---------------------------
-- p_dados: {numero_nf, nf_chave, nf_arquivo} — vazio mantém o que está gravado.
create or replace function public.corrigir_nf_pedido(p_pedido text, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p       public.pedidos_compra%rowtype;
  v_numero  text := nullif(btrim(coalesce(p_dados ->> 'numero_nf', '')), '');
  v_chave   text := nullif(regexp_replace(coalesce(p_dados ->> 'nf_chave', ''), '\D', '', 'g'), '');
  v_arquivo text := nullif(btrim(coalesce(p_dados ->> 'nf_arquivo', '')), '');
begin
  perform public.exigir_mesma_empresa('public.pedidos_compra', p_pedido);
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'compras') then
    raise exception 'Só Compras (ou o administrador da T.I.) anexa ou corrige a NF' using errcode = '42501';
  end if;
  select * into v_p from public.pedidos_compra where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = '23514';
  end if;
  if v_p.status not in ('comprado', 'recebido') then
    raise exception 'A NF é anexada depois de registrar a compra' using errcode = '23514';
  end if;
  if v_numero is null and v_chave is null and v_arquivo is null then
    raise exception 'Informe o número, a chave ou o arquivo da NF' using errcode = '23514';
  end if;
  if v_chave is not null and v_chave !~ '^[0-9]{44}$' then
    raise exception 'A chave da NF-e tem 44 dígitos' using errcode = '23514';
  end if;
  if v_arquivo is not null and not public.arquivo_do_pedido(v_arquivo, p_pedido) then
    raise exception 'Arquivo da NF inválido' using errcode = '23514';
  end if;
  perform set_config('app.operacao_pedido', 'sim', true);
  update public.pedidos_compra
     set numero_nf = coalesce(v_numero, numero_nf),
         nf_chave = coalesce(v_chave, nf_chave),
         nf_arquivo = coalesce(v_arquivo, nf_arquivo)
   where id = p_pedido;
  -- O gasto (fatura) acompanha a NF; cancelado fica como está
  update public.faturas
     set numero_documento = coalesce(v_numero, numero_documento),
         arquivo_caminho = coalesce(v_arquivo, arquivo_caminho)
   where pedido_id = p_pedido and status <> 'cancelada';
  insert into public.pedido_eventos (pedido_id, de, para, motivo, por, campo)
  values (p_pedido, v_p.status, v_p.status,
          'NF ' || case when v_p.nf_arquivo is null and v_p.numero_nf is null and v_p.nf_chave is null then 'anexada' else 'corrigida' end
            || coalesce(': nº ' || v_numero, '') || case when v_arquivo is not null then ' (arquivo)' else '' end,
          public.meu_colaborador_id(), 'nf');
  perform set_config('app.operacao_pedido', '', true);
end;
$$;
revoke all on function public.corrigir_nf_pedido(text, jsonb) from public, anon;
grant execute on function public.corrigir_nf_pedido(text, jsonb) to authenticated;

-- 6) Conversa: quem vê o pedido anexa arquivo (achado 43) ---------------------------
-- Anexo de quem não é T.I./Compras: só na pasta pedidos/<pedido>/conversa/<o próprio login>/
create or replace function public.anexo_conversa_pedido_ok(p_nome text, p_pedido text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.arquivo_do_pedido(p_nome, p_pedido)
     and coalesce((public.pastas_documento(p_nome))[3], '') = 'conversa'
     and coalesce((public.pastas_documento(p_nome))[4], '') = coalesce(auth.uid()::text, '-');
$$;
revoke all on function public.anexo_conversa_pedido_ok(text, text) from public, anon;
grant execute on function public.anexo_conversa_pedido_ok(text, text) to authenticated;

-- Anexo de mensagem NÃO interna de um pedido que a pessoa vê
create or replace function public.anexo_conversa_pedido_visivel(p_nome text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.pedido_mensagens m
                  where m.anexo_caminho = p_nome and not m.interna
                    and public.posso_ver_pedido(m.pedido_id));
$$;
revoke all on function public.anexo_conversa_pedido_visivel(text) from public, anon;
grant execute on function public.anexo_conversa_pedido_visivel(text) to authenticated;

drop policy if exists pedido_mensagens_enviar on public.pedido_mensagens;
create policy pedido_mensagens_enviar on public.pedido_mensagens for insert to authenticated
  with check (public.posso_ver_pedido(pedido_id)
              and (not interna or public.meu_papel() in ('ti_admin', 'ti_suporte', 'compras'))
              and (anexo_caminho is null
                   or public.meu_papel() in ('ti_admin', 'ti_suporte', 'compras')
                   or public.anexo_conversa_pedido_ok(anexo_caminho, pedido_id)));

drop policy if exists documentos_pedido_conversa_enviar on storage.objects;
create policy documentos_pedido_conversa_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos'
              and coalesce((public.pastas_documento(name))[1], '') = 'pedidos'
              and public.anexo_conversa_pedido_ok(name, (public.pastas_documento(name))[2])
              and public.posso_ver_pedido((public.pastas_documento(name))[2]));

drop policy if exists documentos_pedido_conversa_ler on storage.objects;
create policy documentos_pedido_conversa_ler on storage.objects for select to authenticated
  using (bucket_id = 'documentos'
         and coalesce((public.pastas_documento(name))[1], '') = 'pedidos'
         and public.documento_da_empresa(name)
         and public.anexo_conversa_pedido_visivel(name));

-- 7) NF e anexo do recebimento na pasta da empresa ----------------------------------
-- registrar_compra_pedido e receber_pedido: cópias fiéis das versões vigentes
-- (20270118000000_fluxo_compra.sql e 20270123000000_recebimento_local_custodia.sql),
-- mudando só a conferência do caminho do arquivo (arquivo_do_pedido).

create or replace function public.registrar_compra_pedido(p_pedido text, p_dados jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p          public.pedidos_compra%rowtype;
  v_item       jsonb;
  v_subtotal   numeric;
  v_total      numeric;
  v_frete      numeric := 0;
  v_desconto   numeric := 0;
  v_parcelas   integer := 1;
  v_base       numeric;
  v_valor      numeric;
  v_venc_i     date;
  v_i          integer;
  v_data       date := nullif(p_dados ->> 'data_compra', '')::date;
  v_venc       date := nullif(p_dados ->> 'vencimento', '')::date;
  v_fornecedor text;
  v_loja       text := nullif(btrim(coalesce(p_dados ->> 'loja', '')), '');
  v_link       text := nullif(btrim(coalesce(p_dados ->> 'link', '')), '');
  v_motivo     text := nullif(btrim(coalesce(p_dados ->> 'motivo_troca', '')), '');
  v_chave      text := nullif(regexp_replace(coalesce(p_dados ->> 'nf_chave', ''), '\D', '', 'g'), '');
  v_arquivo    text := nullif(p_dados ->> 'nf_arquivo', '');
  v_fatura     text;
  v_fatura_i   text;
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
  if v_arquivo is not null and not public.arquivo_do_pedido(v_arquivo, p_pedido) then
    raise exception 'Arquivo da NF inválido' using errcode = '23514';
  end if;
  -- Frete, desconto e parcelas (ausentes = 0, 0 e 1, como antes)
  begin
    v_frete := coalesce(nullif(btrim(coalesce(p_dados ->> 'frete', '')), '')::numeric, 0);
    v_desconto := coalesce(nullif(btrim(coalesce(p_dados ->> 'desconto', '')), '')::numeric, 0);
  exception when others then
    raise exception 'Frete ou desconto inválido' using errcode = '23514';
  end;
  if v_frete < 0 or v_desconto < 0 then
    raise exception 'Frete e desconto não podem ser negativos' using errcode = '23514';
  end if;
  if nullif(btrim(coalesce(p_dados ->> 'parcelas', '')), '') is not null then
    if btrim(p_dados ->> 'parcelas') !~ '^[0-9]+$' then
      raise exception 'Informe o número de parcelas (de 1 a 60)' using errcode = '23514';
    end if;
    v_parcelas := btrim(p_dados ->> 'parcelas')::integer;
  end if;
  if v_parcelas < 1 or v_parcelas > 60 then
    raise exception 'Informe o número de parcelas (de 1 a 60)' using errcode = '23514';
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
  select coalesce(sum(quantidade * valor_unitario), 0) into v_subtotal from public.pedido_itens where pedido_id = p_pedido;
  if v_subtotal <= 0 then
    raise exception 'Informe o valor pago de cada item' using errcode = '23514';
  end if;
  if v_desconto > v_subtotal + v_frete then
    raise exception 'O desconto não pode ser maior que os itens mais o frete' using errcode = '23514';
  end if;
  v_total := round(v_subtotal + v_frete - v_desconto, 2);

  -- N faturas mensais a partir do vencimento informado; o resto dos centavos
  -- fica na última, para a soma fechar exatamente no total. Com parcelas, a
  -- competência de cada fatura é o mês do vencimento dela; à vista (1x),
  -- continua o mês da compra, como antes.
  v_base := trunc(v_total / v_parcelas, 2);
  for v_i in 1 .. v_parcelas loop
    v_fatura_i := gen_random_uuid()::text;
    if v_i = 1 then
      v_fatura := v_fatura_i;
    end if;
    v_valor := case when v_i < v_parcelas then v_base else v_total - v_base * (v_parcelas - 1) end;
    v_venc_i := (v_venc + make_interval(months => v_i - 1))::date;
    insert into public.faturas (id, pedido_id, competencia, valor, vencimento, status, numero_documento, forma_pagamento,
                                arquivo_caminho, observacoes)
    values (v_fatura_i, p_pedido,
            case when v_parcelas > 1 then date_trunc('month', v_venc_i)::date
                 else date_trunc('month', v_data)::date end,
            v_valor, v_venc_i, 'a_pagar',
            nullif(btrim(coalesce(p_dados ->> 'numero_nf', '')), ''), nullif(p_dados ->> 'forma_pagamento', ''),
            v_arquivo,
            'Pedido de compra ' || v_p.codigo
              || case when v_parcelas > 1 then ' · parcela ' || v_i || '/' || v_parcelas else '' end
              || coalesce(' · ' || v_loja, ''));
  end loop;

  update public.pedidos_compra
     set status = 'comprado', fornecedor_id = v_fornecedor, loja_compra = v_loja, link_compra = v_link,
         data_compra = v_data, vencimento = v_venc,
         numero_nf = nullif(btrim(coalesce(p_dados ->> 'numero_nf', '')), ''), nf_chave = v_chave, nf_arquivo = v_arquivo,
         fornecedor_troca_motivo = case when v_trocou then v_motivo end,
         forma_pagamento = nullif(p_dados ->> 'forma_pagamento', ''), valor_final = v_total, fatura_id = v_fatura,
         compra_frete = v_frete, compra_desconto = v_desconto, compra_parcelas = v_parcelas
   where id = p_pedido;
  perform set_config('app.operacao_pedido', '', true);
  return v_fatura;
end;
$$;
revoke all on function public.registrar_compra_pedido(text, jsonb) from public, anon;
grant execute on function public.registrar_compra_pedido(text, jsonb) to authenticated;

create or replace function public.receber_pedido(p_pedido text, p_dados jsonb default '{}'::jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p      public.pedidos_compra%rowtype;
  v_i      public.pedido_itens%rowtype;
  v_ativos jsonb := coalesce(p_dados -> 'ativos', '[]'::jsonb);
  v_criar  jsonb := coalesce(p_dados -> 'criar_estoque', '[]'::jsonb);
  v_itens_rec jsonb := p_dados -> 'itens_recebimento';
  v_parcial boolean;
  v_ent    jsonb;
  v_a      jsonb;
  v_n      integer;
  v_criados integer := 0;
  v_local  text := coalesce(nullif(btrim(coalesce(p_dados ->> 'localizacao', '')), ''), 'Estoque de T.I.');
  v_forn   text;
  v_papel  text := coalesce(public.meu_papel(), '');
  v_est    text;
  v_kit    boolean;
  v_pecas  integer;
  v_pecas_unidade integer;
  v_restante integer;
  v_qtd_entrega integer;
  v_divergencia text;
  v_nome   text;
  v_tag    text;
  v_tipo   text;
  v_serie  text;
  v_nf     text;
  v_chave  text;
  v_data   date;
  v_gar    date;
  v_valor  numeric;
  v_so     text;
  v_cf     jsonb;
  v_data_receb date;
  v_data_informada boolean := nullif(btrim(coalesce(p_dados ->> 'data_recebimento', '')), '') is not null;
  v_obs_rec text := nullif(btrim(coalesce(p_dados ->> 'observacao', '')), '');
  v_anexo  text := nullif(btrim(coalesce(p_dados ->> 'anexo', '')), '');
  v_destino text;
  v_destino_nome text;
  v_ativo_id text;
  v_dup    text;
  v_resumo text[] := '{}';
  v_algo   boolean := false;
  v_completo boolean;
  v_motivo_evento text;
begin
  -- Fase 13.1 (multiempresa): a checagem de empresa roda quando já estiver no banco
  if to_regprocedure('public.exigir_mesma_empresa(regclass,text)') is not null then
    execute 'select public.exigir_mesma_empresa($1::regclass, $2)' using 'public.pedidos_compra', p_pedido;
  end if;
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

  -- Dados fiscais conferidos no recebimento (o que não vier fica como no registro da compra)
  v_nf := coalesce(nullif(btrim(coalesce(p_dados ->> 'numero_nf', '')), ''), v_p.numero_nf);
  v_chave := coalesce(nullif(regexp_replace(coalesce(p_dados ->> 'nf_chave', ''), '\D', '', 'g'), ''), v_p.nf_chave);
  if v_chave is not null and length(v_chave) <> 44 then
    raise exception 'A chave da NF-e tem 44 dígitos' using errcode = '23514';
  end if;
  begin
    v_data := coalesce(nullif(btrim(coalesce(p_dados ->> 'data_compra', '')), '')::date, v_p.data_compra);
  exception when others then
    raise exception 'Data da compra inválida' using errcode = '23514';
  end;
  select nome into v_forn from public.fornecedores where id = v_p.fornecedor_id;
  v_forn := coalesce(nullif(btrim(coalesce(p_dados ->> 'fornecedor', '')), ''), v_forn, v_p.loja_compra);

  -- Data, observação e anexo desta entrega
  begin
    v_data_receb := coalesce(nullif(btrim(coalesce(p_dados ->> 'data_recebimento', '')), '')::date,
                             (now() at time zone 'America/Sao_Paulo')::date);
  exception when others then
    raise exception 'Data do recebimento inválida' using errcode = '23514';
  end;
  if v_data_receb > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do recebimento não pode ser futura' using errcode = '23514';
  end if;
  if v_anexo is not null and not public.arquivo_do_pedido(v_anexo, p_pedido) then
    raise exception 'Anexo do recebimento inválido' using errcode = '23514';
  end if;

  -- Itens desta entrega (lista ausente/vazia = recebe tudo o que falta)
  if v_itens_rec is not null and jsonb_typeof(v_itens_rec) <> 'array' then
    raise exception 'Itens do recebimento inválidos' using errcode = '23514';
  end if;
  v_parcial := v_itens_rec is not null and jsonb_array_length(v_itens_rec) > 0;
  if v_parcial then
    if exists (select 1 from jsonb_array_elements(v_itens_rec) e
                group by e ->> 'item_id' having count(*) > 1) then
      raise exception 'Item repetido no recebimento' using errcode = '23514';
    end if;
    if exists (select 1 from jsonb_array_elements(v_itens_rec) e
                where not exists (select 1 from public.pedido_itens i
                                   where i.id = e ->> 'item_id' and i.pedido_id = p_pedido)) then
      raise exception 'Item do recebimento não é deste pedido' using errcode = '23514';
    end if;
  end if;

  -- Ativos enviados: só de itens de equipamento deste pedido, sem patrimônio
  -- (nem série preenchida) duplicado na entrega ou já existente no inventário
  if jsonb_typeof(v_ativos) <> 'array' then
    raise exception 'Ativos do recebimento inválidos' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(v_ativos) e
              where not exists (select 1 from public.pedido_itens i
                                 where i.id = e ->> 'item_id' and i.pedido_id = p_pedido
                                   and i.tipo = 'equipamento')) then
    raise exception 'Ativo informado para item que não é equipamento deste pedido' using errcode = '23514';
  end if;
  select btrim(e ->> 'tag') into v_dup
    from jsonb_array_elements(v_ativos) e
   where coalesce(btrim(e ->> 'tag'), '') <> ''
   group by btrim(e ->> 'tag') having count(*) > 1
   limit 1;
  if v_dup is not null then
    raise exception 'Patrimônio duplicado nesta entrega: %', v_dup using errcode = '23514';
  end if;
  select btrim(e ->> 'tag') into v_dup
    from jsonb_array_elements(v_ativos) e
    join public.ativos a on a.tag = btrim(e ->> 'tag') and a.empresa_id = v_p.empresa_id
   limit 1;
  if v_dup is not null then
    raise exception 'O patrimônio % já existe no inventário', v_dup using errcode = '23514';
  end if;
  select btrim(e ->> 'serial_number') into v_dup
    from jsonb_array_elements(v_ativos) e
   where coalesce(btrim(e ->> 'serial_number'), '') <> ''
   group by btrim(e ->> 'serial_number') having count(*) > 1
   limit 1;
  if v_dup is not null then
    raise exception 'Número de série duplicado nesta entrega: %', v_dup using errcode = '23514';
  end if;
  select btrim(e ->> 'serial_number') into v_dup
    from jsonb_array_elements(v_ativos) e
    join public.ativos a on a.serial_number = btrim(e ->> 'serial_number')
                         and a.empresa_id = v_p.empresa_id
   where coalesce(btrim(e ->> 'serial_number'), '') <> ''
   limit 1;
  if v_dup is not null then
    raise exception 'O número de série % já existe no inventário', v_dup using errcode = '23514';
  end if;

  perform set_config('app.operacao_pedido', 'sim', true);
  for v_i in select * from public.pedido_itens where pedido_id = p_pedido order by ordem loop
    v_restante := greatest(v_i.quantidade - coalesce(v_i.quantidade_recebida, 0), 0);
    v_ent := null;
    if v_parcial then
      select e into v_ent from jsonb_array_elements(v_itens_rec) e where e ->> 'item_id' = v_i.id;
    end if;
    if not v_parcial then
      v_qtd_entrega := v_restante;
    elsif v_ent is null then
      v_qtd_entrega := 0;
    elsif nullif(btrim(coalesce(v_ent ->> 'quantidade', '')), '') is null then
      v_qtd_entrega := v_restante;
    elsif btrim(v_ent ->> 'quantidade') !~ '^[0-9]+$' then
      raise exception 'Quantidade recebida inválida em "%"', v_i.descricao using errcode = '23514';
    else
      v_qtd_entrega := btrim(v_ent ->> 'quantidade')::integer;
    end if;
    if v_qtd_entrega < 0 or v_qtd_entrega > v_restante then
      raise exception 'Quantidade recebida de "%" maior que o que falta (% de %)',
        v_i.descricao, v_restante, v_i.quantidade using errcode = '23514';
    end if;
    -- Divergência/observação do item: ficam no item (sem apagar a anterior
    -- quando nada é informado nesta entrega) e entram no evento.
    v_divergencia := nullif(concat_ws(' — ',
                        nullif(btrim(coalesce(v_ent ->> 'divergencia', '')), ''),
                        nullif(btrim(coalesce(v_ent ->> 'observacao', '')), '')), '');
    if v_qtd_entrega > 0 or v_divergencia is not null then
      v_algo := true;
      v_resumo := v_resumo || (v_i.descricao || ': ' || (coalesce(v_i.quantidade_recebida, 0) + v_qtd_entrega)
                               || ' de ' || v_i.quantidade || ' recebido(s)'
                               || coalesce(' — divergência: ' || v_divergencia, ''));
    end if;

    if v_i.tipo = 'equipamento' then
      v_kit := v_i.descricao ~* '\mkit\M' and v_i.descricao ~* 'teclado' and v_i.descricao ~* 'mouse';
      v_pecas_unidade := case when v_kit then 2 else 1 end;
      v_pecas := v_qtd_entrega * v_pecas_unidade;
      if (select count(*) from jsonb_array_elements(v_ativos) e where e ->> 'item_id' = v_i.id) <> v_pecas then
        raise exception 'Informe o patrimônio de cada unidade de "%" (% patrimônio(s))', v_i.descricao, v_pecas using errcode = '23514';
      end if;
      -- Numeração contínua entre entregas (a série A-PREENCHER não colide)
      v_n := coalesce(v_i.quantidade_recebida, 0) * v_pecas_unidade;
      for v_a in select value from jsonb_array_elements(v_ativos) where value ->> 'item_id' = v_i.id loop
        v_n := v_n + 1;
        v_tag := btrim(coalesce(v_a ->> 'tag', ''));
        if length(v_tag) = 0 then
          raise exception 'Informe o patrimônio de "%"', v_i.descricao using errcode = '23514';
        end if;
        v_nome := coalesce(nullif(btrim(coalesce(v_a ->> 'nome', '')), ''), v_i.descricao);
        v_tipo := nullif(btrim(coalesce(v_a ->> 'tipo_equipamento', '')), '');
        v_serie := nullif(btrim(coalesce(v_a ->> 'serial_number', '')), '');
        -- Periférico simples sem série fica NULL (não inventa 'S/N-...');
        -- A-PREENCHER só onde a série é obrigatória e não veio.
        if v_serie is null
           and coalesce(v_i.categoria_ativo, 'hardware') <> 'periferico'
           and v_nome !~* 'mouse|teclado|fone|headset|webcam' then
          v_serie := 'A-PREENCHER-' || v_p.codigo || '-' || v_i.ordem || '-' || v_n;
        end if;
        begin
          v_gar := nullif(btrim(coalesce(v_a ->> 'data_garantia', '')), '')::date;
        exception when others then
          raise exception 'Garantia inválida em "%"', v_nome using errcode = '23514';
        end;
        if v_gar is not null and v_data is not null and v_gar < v_data then
          raise exception 'A garantia de "%" termina antes da data da compra', v_nome using errcode = '23514';
        end if;
        begin
          v_valor := coalesce(nullif(btrim(coalesce(v_a ->> 'valor_compra', '')), '')::numeric, v_i.valor_unitario, 0);
        exception when others then
          raise exception 'Valor pago inválido em "%"', v_nome using errcode = '23514';
        end;
        if v_valor < 0 then
          raise exception 'Valor pago inválido em "%"', v_nome using errcode = '23514';
        end if;
        v_so := nullif(btrim(coalesce(v_a ->> 'sistema_operacional', '')), '');
        -- Configuração: só texto, nas chaves do cadastro de ativo; o tipo vem por último
        select coalesce(jsonb_object_agg(k, btrim(v)), '{}'::jsonb) into v_cf
          from jsonb_each_text(case when jsonb_typeof(v_a -> 'custom_fields') = 'object' then v_a -> 'custom_fields' else '{}'::jsonb end) as c(k, v)
         where length(btrim(coalesce(v, ''))) > 0 and length(k) between 1 and 60;
        if v_tipo is not null then
          v_cf := v_cf || jsonb_build_object('tipoEquipamento', v_tipo);
        end if;
        -- Destino da unidade: nasce em uso, com custódia registrada
        v_destino := nullif(btrim(coalesce(v_a ->> 'colaborador_id', '')), '');
        v_destino_nome := null;
        if v_destino is not null then
          select nome into v_destino_nome from public.colaboradores
           where id = v_destino and empresa_id = v_p.empresa_id and status <> 'desligado';
          if v_destino_nome is null then
            raise exception 'Colaborador de destino de "%" não encontrado ou desligado', v_nome using errcode = '23514';
          end if;
        end if;
        v_ativo_id := 'ast-' || gen_random_uuid()::text;
        insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica,
                                   custodiante_id, data_entrega_atual,
                                   fiscal, fornecedor_id, pedido_id, observacoes, custom_fields, sistema_operacional)
        values (v_ativo_id, v_tag, v_nome,
                coalesce(v_i.categoria_ativo, 'hardware'),
                coalesce(nullif(btrim(coalesce(v_a ->> 'marca', '')), ''), nullif(btrim(coalesce(v_i.marca, '')), ''), 'A definir'),
                coalesce(nullif(btrim(coalesce(v_a ->> 'modelo', '')), ''), nullif(btrim(coalesce(v_i.modelo, '')), ''), 'A definir'),
                v_serie,
                case when v_destino is not null then 'em_uso' else 'disponivel' end,
                -- Entregue ao colaborador: o local é o setor dele (não o estoque)
                case when v_destino is not null
                     then coalesce((select d.nome from public.colaboradores c
                                     left join public.departamentos d on d.id = c.setor_id
                                     where c.id = v_destino), v_destino_nome, v_local)
                     else v_local end,
                v_destino, case when v_destino is not null then v_data_receb end,
                jsonb_build_object('numeroNF', coalesce(v_nf, ''), 'chaveAcesso44', coalesce(v_chave, ''),
                                   'valorCompra', v_valor, 'fornecedor', coalesce(v_forn, ''),
                                   'dataAquisicao', coalesce(v_data::text, ''), 'dataGarantia', coalesce(v_gar::text, '')),
                v_p.fornecedor_id, p_pedido,
                nullif(concat_ws(E'\n',
                  case when v_i.especificacao is not null then 'Especificação do pedido: ' || v_i.especificacao end,
                  case when v_i.link is not null then 'Produto: ' || v_i.link end,
                  case when v_kit then 'Kit teclado + mouse do pedido ' || v_p.codigo end), ''),
                v_cf, v_so);
        if v_destino is not null then
          insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, observacoes)
          values ('cust-' || gen_random_uuid()::text, v_ativo_id, v_destino, v_destino_nome, v_data_receb,
                  'Recebido do pedido ' || v_p.codigo || ' e entregue na conferência do recebimento');
        end if;
        v_criados := v_criados + 1;
      end loop;
    elsif v_i.tipo = 'acessorio' and v_qtd_entrega > 0 then
      v_est := v_i.estoque_item_id;
      -- Sem item de estoque ligado: cria com os dados da opção aprovada (quando pedido)
      if v_est is null and exists (select 1 from jsonb_array_elements_text(v_criar) x where x = v_i.id) then
        insert into public.estoque_itens (nome, tipo, marca, modelo, valor_unitario, localizacao, fornecedor_id)
        values (v_i.descricao, 'outro', v_i.marca, v_i.modelo, v_i.valor_unitario, v_local, v_p.fornecedor_id)
        returning id into v_est;
        update public.pedido_itens set estoque_item_id = v_est where id = v_i.id;
      end if;
      if v_est is not null then
        insert into public.estoque_movimentos (item_id, tipo, quantidade, motivo, criado_por)
        values (v_est, 'entrada', v_qtd_entrega, 'Recebido do pedido ' || v_p.codigo, public.meu_colaborador_id());
        if v_i.valor_unitario is not null then
          update public.estoque_itens set valor_unitario = v_i.valor_unitario where id = v_est;
        end if;
      end if;
    elsif v_i.tipo = 'licenca' and v_i.licenca_id is not null and v_qtd_entrega > 0 then
      update public.licencas_software set assentos_totais = assentos_totais + v_qtd_entrega where id = v_i.licenca_id;
    end if;

    update public.pedido_itens
       set quantidade_recebida = coalesce(quantidade_recebida, 0) + v_qtd_entrega,
           divergencia = coalesce(v_divergencia, divergencia)
     where id = v_i.id;
  end loop;

  v_completo := not exists (select 1 from public.pedido_itens
                             where pedido_id = p_pedido and coalesce(quantidade_recebida, 0) < quantidade);
  if not v_algo and not v_completo then
    raise exception 'Informe o que foi recebido nesta entrega' using errcode = '23514';
  end if;
  v_motivo_evento := (case when v_completo then 'Recebimento concluído' else 'Recebimento parcial' end)
    || ' em ' || to_char(v_data_receb, 'DD/MM/YYYY')
    || coalesce(': ' || nullif(array_to_string(v_resumo, '; '), ''), '')
    || coalesce(' — ' || v_obs_rec, '');

  perform set_config('app.motivo_pedido', v_motivo_evento, true);
  update public.pedidos_compra
     set status = case when v_completo then 'recebido' else 'comprado' end,
         recebido_por = public.meu_colaborador_id(),
         recebido_em = case when v_data_informada
                            then (v_data_receb::timestamp + interval '12 hours') at time zone 'America/Sao_Paulo'
                            else now() end,
         numero_nf = v_nf, nf_chave = v_chave, data_compra = v_data,
         recebimento_obs = coalesce(v_obs_rec, recebimento_obs),
         recebimento_anexo = coalesce(v_anexo, recebimento_anexo)
   where id = p_pedido;
  -- Parcial: o status não muda, o gatilho de evento não dispara — registra à mão.
  -- Completo: o gatilho registra comprado -> recebido com o mesmo motivo.
  if not v_completo then
    insert into public.pedido_eventos (pedido_id, de, para, motivo, por)
    values (p_pedido, 'comprado', 'comprado', v_motivo_evento, public.meu_colaborador_id());
  end if;
  perform set_config('app.operacao_pedido', '', true);
  perform set_config('app.motivo_pedido', '', true);
  return v_criados;
end;
$$;
revoke all on function public.receber_pedido(text, jsonb) from public, anon;
grant execute on function public.receber_pedido(text, jsonb) to authenticated;
