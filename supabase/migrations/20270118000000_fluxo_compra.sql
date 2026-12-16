-- =============================================================================
-- FLUXO DE COMPRA COMPLETO
-- -----------------------------------------------------------------------------
--  1. Colunas novas: pedidos_compra.cotacao_reaberta / compra_frete /
--     compra_desconto / compra_parcelas / recebimento_obs / recebimento_anexo;
--     pedido_itens.quantidade_recebida / divergencia.
--  2. ativos.serial_number pode ficar vazio de verdade (NULL): sai o NOT NULL e
--     o único total vira índice único PARCIAL (só série preenchida é única, por
--     empresa). DECISÃO: séries inventadas antigas 'S/N-<patrimônio>' NÃO são
--     convertidas para NULL — dado existente não é apagado/reescrito; só se
--     deixa de inventar daqui em diante (receber_pedido, item 7d).
--  3. pessoas_para_aprovacao: só quem pode aprovar (ti_admin/compras ou gestor
--     de alguém). "Ativo" aqui = não desligado (férias continua podendo
--     aprovar, como já era na lista e em aprovar_pedido).
--  4. aprovar_pedido ganha p_escolhidas {item_id: cotacao_id} (trocar a opção
--     escolhida na aprovação) e valida que quem aprovou pode aprovar
--     (ti_admin/compras ou o gestor_id do pedido). Assinatura de 4 argumentos
--     é derrubada; a de 5 (com defaults) atende as chamadas antigas.
--  5. mudar_status_pedido 'devolver': com cotação pronta (todo item tem ao
--     menos uma cotação) ou já aprovado, volta para 'em_cotacao' com
--     cotacao_reaberta = true (ajuste pela T.I./Compras) e limpa a aprovação;
--     sem cotação pronta, vai para 'recusado' como antes. 'enviar' limpa
--     cotacao_reaberta. Motivo continua obrigatório.
--  6. registrar_compra_pedido: frete, desconto e parcelas. Total = itens +
--     frete - desconto; gera N faturas mensais (resto de centavos na última).
--     Para isso o índice único uq_fatura_pedido (1 fatura por pedido) sai e
--     vira índice comum. fatura_id continua sendo a primeira parcela.
--  7. receber_pedido: recebimento parcial/divergência por item
--     (p_dados.itens_recebimento), destino por unidade (ativos[].colaborador_id
--     nasce 'em_uso' com custódia), data/observação/anexo do recebimento,
--     série vazia de periférico fica NULL e patrimônio duplicado é recusado
--     com mensagem clara. Status só vira 'recebido' quando tudo chegou;
--     parcial mantém 'comprado' e registra evento manual (o gatilho de evento
--     só dispara quando o status muda).
--  8. proteger_pedido / proteger_detalhe_pedido: colunas novas só pelas ações.
--     cotacao_reaberta só é LIGADA pela devolução; desligar ao salvar a
--     cotação é permitido.
-- Bases (versões vigentes antes desta migration):
--   aprovar_pedido / registrar_compra_pedido / pessoas_para_aprovacao:
--     20261217000200_multiempresa_funcoes.sql (com exigir_mesma_empresa)
--   mudar_status_pedido: 20261231000000_pedido_gestor_valores.sql
--   receber_pedido:      20261218100000_recebimento_conferencia.sql
--   proteger_pedido:     20261203000000_check_compras.sql + numeração por
--                        empresa de 20261217000100_multiempresa_isolamento.sql
--   proteger_detalhe_pedido: 20261129000000_pedido_opcoes_link.sql
-- Reexecutável (add column if not exists, create or replace; o único DROP de
-- função é o da assinatura antiga de aprovar_pedido). Não apaga dados.
-- =============================================================================

-- 1) Colunas novas -------------------------------------------------------------
alter table public.pedidos_compra
  add column if not exists cotacao_reaberta boolean not null default false,
  add column if not exists compra_frete     numeric,
  add column if not exists compra_desconto  numeric,
  add column if not exists compra_parcelas  integer,
  add column if not exists recebimento_obs  text,
  add column if not exists recebimento_anexo text;
alter table public.pedido_itens
  add column if not exists quantidade_recebida integer not null default 0,
  add column if not exists divergencia         text;

do $$
declare r record;
begin
  for r in
    select * from (values
      ('chk_pedido_compra_frete',    'pedidos_compra', 'compra_frete is null or compra_frete >= 0'),
      ('chk_pedido_compra_desconto', 'pedidos_compra', 'compra_desconto is null or compra_desconto >= 0'),
      ('chk_pedido_compra_parcelas', 'pedidos_compra', 'compra_parcelas is null or compra_parcelas between 1 and 60'),
      ('chk_item_qtd_recebida',      'pedido_itens',   'quantidade_recebida >= 0')
    ) as x(nome, tabela, regra)
  loop
    if not exists (select 1 from pg_constraint c
                    where c.conname = r.nome and c.connamespace = 'public'::regnamespace) then
      execute format('alter table public.%I add constraint %I check (%s)', r.tabela, r.nome, r.regra);
    end if;
  end loop;
end $$;

-- Parcelas: um pedido passa a ter N faturas (a unicidade de 1 fatura sai)
drop index if exists public.uq_fatura_pedido;
create index if not exists idx_faturas_pedido on public.faturas (pedido_id) where pedido_id is not null;

-- 2) Série vazia de verdade ------------------------------------------------------
alter table public.ativos alter column serial_number drop not null;
do $$
declare
  r      record;
  v_cols text;
begin
  -- Constraint unique antiga (o nome varia conforme a origem do banco:
  -- ativos_serial_number_key no schema original, índice por empresa depois)
  for r in
    select c.conname
      from pg_constraint c
     where c.conrelid = 'public.ativos'::regclass and c.contype = 'u'
       and pg_get_constraintdef(c.oid) ilike '%serial_number%'
  loop
    execute format('alter table public.ativos drop constraint %I', r.conname);
  end loop;
  -- Índice único TOTAL antigo sobre a série (sem WHERE); o parcial novo fica
  for r in
    select i.indexname
      from pg_indexes i
     where i.schemaname = 'public' and i.tablename = 'ativos'
       and i.indexdef ilike 'create unique index%'
       and i.indexdef ilike '%serial_number%'
       and i.indexdef not ilike '%where%'
  loop
    execute format('drop index public.%I', r.indexname);
  end loop;
  -- Único parcial: série preenchida continua única (por empresa, quando há
  -- empresa_id); NULL/vazio pode repetir à vontade.
  v_cols := case when exists (select 1 from information_schema.columns
                               where table_schema = 'public' and table_name = 'ativos'
                                 and column_name = 'empresa_id')
                 then '(empresa_id, serial_number)' else '(serial_number)' end;
  execute format(
    'create unique index if not exists ativos_serial_number_key on public.ativos %s '
    || 'where serial_number is not null and btrim(serial_number) <> %L', v_cols, '');
end $$;

-- 3) Quem pode aprovar -----------------------------------------------------------
create or replace function public.pessoas_para_aprovacao()
returns table (id text, nome text, cargo text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.nome, c.cargo
    from public.colaboradores c
   where c.empresa_id = (select public.empresa_atual())
     and c.status <> 'desligado'
     and coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte', 'compras')
     and (c.role in ('ti_admin', 'compras')
          or exists (select 1 from public.colaboradores s
                      where s.gestor_id = c.id and s.id <> c.id
                        and s.empresa_id = c.empresa_id and s.status <> 'desligado'))
   order by c.nome;
$$;
revoke all on function public.pessoas_para_aprovacao() from public, anon;
grant execute on function public.pessoas_para_aprovacao() to authenticated;

-- 4) Aprovar (com troca da opção escolhida) ---------------------------------------
-- A assinatura antiga de 4 argumentos sai; a nova, com defaults, atende as
-- chamadas antigas (4 argumentos) e as novas (5, com p_escolhidas).
drop function if exists public.aprovar_pedido(text, text, text, text);
create or replace function public.aprovar_pedido(p_pedido text, p_aprovador text, p_forma text,
                                                 p_obs text default null, p_escolhidas jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p       public.pedidos_compra%rowtype;
  v_eu      text := public.meu_colaborador_id();
  v_papel   text := coalesce(public.meu_papel(), '');
  v_equipe  boolean := v_papel in ('ti_admin', 'compras');
  v_nome    text;
  v_papel_aprovador text;
  v_forn    text;
  v_item_id text;
  v_cot_id  text;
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
  select nome, role into v_nome, v_papel_aprovador
    from public.colaboradores where id = p_aprovador and status <> 'desligado';
  if v_nome is null then
    raise exception 'Escolha quem aprovou' using errcode = '23514';
  end if;
  if p_aprovador = v_p.solicitante_id then
    raise exception 'Quem pediu não pode aprovar o próprio pedido' using errcode = '23514';
  end if;
  -- Quem aprovou precisa poder aprovar: Compras, administrador da T.I. ou o
  -- gestor de quem pediu (a mesma lista de pessoas_para_aprovacao, restrita
  -- ao gestor DESTE pedido).
  if coalesce(v_papel_aprovador, '') not in ('ti_admin', 'compras')
     and p_aprovador is distinct from v_p.gestor_id then
    raise exception 'Quem aprovou precisa ser o gestor de quem pediu, Compras ou o administrador da T.I.' using errcode = '23514';
  end if;
  if coalesce(p_forma, '') not in ('pessoalmente', 'email', 'mensagem', 'sistema', 'outro') then
    raise exception 'Diga como foi a aprovação' using errcode = '23514';
  end if;
  if not exists (select 1 from public.pedido_itens where pedido_id = p_pedido) then
    raise exception 'Inclua pelo menos um item' using errcode = '23514';
  end if;
  -- Opções trocadas na aprovação: {item_id: cotacao_id}, cada uma do item/pedido
  if p_escolhidas is not null then
    if jsonb_typeof(p_escolhidas) <> 'object' then
      raise exception 'Opções escolhidas inválidas' using errcode = '23514';
    end if;
    for v_item_id, v_cot_id in select key, value from jsonb_each_text(p_escolhidas) loop
      if coalesce(btrim(v_cot_id), '') = ''
         or not exists (select 1 from public.pedido_cotacoes o
                         where o.id = v_cot_id and o.item_id = v_item_id and o.pedido_id = p_pedido) then
        raise exception 'A opção escolhida não é deste item do pedido' using errcode = '23514';
      end if;
    end loop;
  end if;

  perform set_config('app.operacao_pedido', 'sim', true);
  perform set_config('app.motivo_pedido', 'Aprovado por ' || v_nome || ' (' || p_forma || ')' ||
                     coalesce(' — ' || nullif(btrim(coalesce(p_obs, '')), ''), ''), true);
  -- Troca a vencedora ANTES de copiar marca/modelo/valor para o item
  -- (desmarca as outras primeiro: o índice único de vencedora é imediato)
  if p_escolhidas is not null then
    for v_item_id, v_cot_id in select key, value from jsonb_each_text(p_escolhidas) loop
      update public.pedido_cotacoes set vencedora = false
       where pedido_id = p_pedido and item_id = v_item_id and vencedora and id <> v_cot_id;
      update public.pedido_cotacoes set vencedora = true where id = v_cot_id;
    end loop;
  end if;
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
         cotacao_reaberta = false,
         aprovado_gestor_por = case when p_aprovador = v_p.gestor_id then p_aprovador else aprovado_gestor_por end,
         aprovado_gestor_em = case when p_aprovador = v_p.gestor_id then now() else aprovado_gestor_em end,
         fornecedor_id = coalesce(v_forn, fornecedor_id)
   where id = p_pedido;
  perform set_config('app.operacao_pedido', '', true);
  perform set_config('app.motivo_pedido', '', true);
end;
$$;
revoke all on function public.aprovar_pedido(text, text, text, text, jsonb) from public, anon;
grant execute on function public.aprovar_pedido(text, text, text, text, jsonb) to authenticated;

-- 5) Mudar status (devolver reabre a cotação quando ela está pronta) ---------------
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
  v_para   text;
  v_reabrir boolean := false;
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
    -- Cotação pronta (todo item tem ao menos uma cotação) ou já aprovado:
    -- devolve para ajuste da cotação, não para quem pediu.
    v_reabrir := v_p.status = 'aprovado'
      or (exists (select 1 from public.pedido_itens where pedido_id = p_pedido)
          and not exists (select 1 from public.pedido_itens i
                           where i.pedido_id = p_pedido
                             and not exists (select 1 from public.pedido_cotacoes o
                                              where o.pedido_id = p_pedido and o.item_id = i.id)));
    v_para := case when v_reabrir then 'em_cotacao' else 'recusado' end;
  elsif p_acao in ('aprovar', 'recusar') then
    raise exception 'Use "Registrar aprovação" (com quem aprovou) ou "Devolver"' using errcode = '23514';
  elsif p_acao = 'cancelar' then
    if v_p.status not in ('rascunho', 'em_cotacao', 'aguardando', 'aprovado', 'recusado') then
      raise exception 'O pedido % não pode mais ser cancelado (situação: %)', v_p.codigo, v_p.status using errcode = '23514';
    end if;
    -- Quem pediu cancela enquanto não foi aprovado (inclusive depois de devolvido)
    if not v_equipe and v_p.status not in ('rascunho', 'em_cotacao', 'aguardando', 'recusado') then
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
    values (p_pedido, 'em_cotacao', 'em_cotacao', btrim(p_motivo), v_eu);
  end if;
  perform set_config('app.operacao_pedido', '', true);
  perform set_config('app.motivo_pedido', '', true);
end;
$$;
revoke all on function public.mudar_status_pedido(text, text, text) from public, anon;
grant execute on function public.mudar_status_pedido(text, text, text) to authenticated;

-- 6) Registrar a compra (frete, desconto, parcelas) --------------------------------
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
  if v_arquivo is not null and v_arquivo not like 'pedidos/' || p_pedido || '/%' then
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

-- 7) Receber (parcial/divergência, destino por unidade, série vazia) ----------------
-- p_dados.itens_recebimento = [{item_id, quantidade, divergencia, observacao}]
--   quantidade = unidades DESTA entrega; item fora da lista = não veio nada
--   dele nesta entrega. Sem a lista (ou lista vazia), comportamento antigo:
--   recebe tudo o que falta. Os ativos enviados são exatamente as unidades
--   desta entrega (× peças do kit); acessório/licença entram só nesta
--   quantidade. ativos[].colaborador_id = destino da unidade (nasce 'em_uso'
--   com custódia). data_recebimento (padrão hoje), observacao e anexo
--   (pedidos/<id>/...) ficam no pedido e no evento.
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
  if v_anexo is not null and v_anexo not like 'pedidos/' || p_pedido || '/%' then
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
                case when v_destino is not null then 'em_uso' else 'disponivel' end, v_local,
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

-- 8) Proteção das colunas novas -----------------------------------------------------
-- As funções do pedido marcam a transação com app.operacao_pedido = 'sim' e passam direto.
-- fornecedor_id e aprovador_id podem virar nulo pelo próprio banco (exclusão do cadastro).
create or replace function public.proteger_pedido()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_op boolean := coalesce(current_setting('app.operacao_pedido', true), '') = 'sim';
begin
  if tg_op = 'INSERT' then
    if new.status <> 'rascunho' and not v_op then
      raise exception 'Pedido novo começa como rascunho' using errcode = '23514';
    end if;
    new.codigo := 'PC-' || to_char(now(), 'YYYY') || '-' || lpad(public.proximo_numero(new.empresa_id, 'pedido')::text, 4, '0');
    new.area := btrim(coalesce(new.area, ''));
    if new.solicitante_id is null then
      new.solicitante_id := public.meu_colaborador_id();
    end if;
    new.gestor_id := (select c.gestor_id from public.colaboradores c
                       join public.colaboradores g on g.id = c.gestor_id and g.status <> 'desligado'
                      where c.id = new.solicitante_id and c.gestor_id <> c.id);
    new.aprovado_gestor_por := null;
    new.aprovado_gestor_em := null;
    -- Pedido novo não nasce com cotação reaberta, compra nem recebimento
    new.cotacao_reaberta := false;
    new.compra_frete := null;
    new.compra_desconto := null;
    new.compra_parcelas := null;
    new.recebimento_obs := null;
    new.recebimento_anexo := null;
    return new;
  end if;

  new.codigo := old.codigo;
  new.atualizado_em := now();
  if not v_op then
    if new.status is distinct from old.status then
      raise exception 'Use as ações do pedido para mudar a situação' using errcode = '23514';
    end if;
    if new.aprovado_por is distinct from old.aprovado_por or new.aprovado_em is distinct from old.aprovado_em
       or new.fatura_id is distinct from old.fatura_id or new.valor_final is distinct from old.valor_final
       or new.recebido_em is distinct from old.recebido_em or new.solicitante_id is distinct from old.solicitante_id
       or new.gestor_id is distinct from old.gestor_id or new.aprovado_gestor_em is distinct from old.aprovado_gestor_em
       or new.aprovado_gestor_por is distinct from old.aprovado_gestor_por or new.nf_arquivo is distinct from old.nf_arquivo
       or new.nf_chave is distinct from old.nf_chave
       or (new.aprovador_id is distinct from old.aprovador_id and new.aprovador_id is not null)
       or new.aprovacao_forma is distinct from old.aprovacao_forma or new.aprovacao_obs is distinct from old.aprovacao_obs
       or new.loja_compra is distinct from old.loja_compra or new.link_compra is distinct from old.link_compra
       or (new.fornecedor_id is distinct from old.fornecedor_id and new.fornecedor_id is not null)
       or new.vencimento is distinct from old.vencimento
       -- Fluxo completo: frete/desconto/parcelas e observação/anexo do
       -- recebimento só pelas ações (registrar a compra / receber)
       or new.compra_frete is distinct from old.compra_frete
       or new.compra_desconto is distinct from old.compra_desconto
       or new.compra_parcelas is distinct from old.compra_parcelas
       or new.recebimento_obs is distinct from old.recebimento_obs
       or new.recebimento_anexo is distinct from old.recebimento_anexo
       -- cotacao_reaberta só é LIGADA pela devolução; desligar ao salvar a
       -- cotação (true -> false) é permitido
       or (new.cotacao_reaberta and not old.cotacao_reaberta) then
      raise exception 'Esses dados do pedido são gravados pelas ações (aprovar, comprar, receber)' using errcode = '23514';
    end if;
    if old.status not in ('rascunho', 'em_cotacao', 'aguardando', 'recusado') then
      raise exception 'O pedido % não pode mais ser editado (situação: %)', old.codigo, old.status using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_pedido() from public, anon, authenticated;

-- Itens e opções só mudam com o pedido em aberto; até 10 opções por item.
-- quantidade_recebida/divergencia do item só pelo recebimento (via função).
create or replace function public.proteger_detalhe_pedido()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_pedido text := case when tg_op = 'DELETE' then old.pedido_id else new.pedido_id end;
  v_status text;
begin
  if coalesce(current_setting('app.operacao_pedido', true), '') = 'sim' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  select status into v_status from public.pedidos_compra where id = v_pedido;
  if v_status is not null and v_status not in ('rascunho', 'em_cotacao', 'aguardando', 'recusado') then
    raise exception 'O pedido não pode mais ser alterado (situação: %)', v_status using errcode = '23514';
  end if;
  -- (to_jsonb: em pedido_cotacoes o registro não tem quantidade_recebida)
  if tg_table_name = 'pedido_itens' and tg_op = 'INSERT'
     and (coalesce((to_jsonb(new) ->> 'quantidade_recebida')::integer, 0) <> 0
          or to_jsonb(new) ->> 'divergencia' is not null) then
    raise exception 'A quantidade recebida é gravada pelo recebimento' using errcode = '23514';
  end if;
  if tg_table_name = 'pedido_itens' and tg_op = 'UPDATE'
     and (to_jsonb(new) ->> 'quantidade_recebida' is distinct from to_jsonb(old) ->> 'quantidade_recebida'
          or to_jsonb(new) ->> 'divergencia' is distinct from to_jsonb(old) ->> 'divergencia') then
    raise exception 'A quantidade recebida é gravada pelo recebimento' using errcode = '23514';
  end if;
  -- (if separado: em pedido_itens o registro não tem item_id)
  if tg_table_name = 'pedido_cotacoes' and tg_op = 'INSERT' then
    if (select count(*) from public.pedido_cotacoes
         where pedido_id = new.pedido_id and coalesce(item_id, '') = coalesce(to_jsonb(new) ->> 'item_id', '')) >= 10 then
      raise exception 'Cada item tem no máximo 10 opções' using errcode = '23514';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function public.proteger_detalhe_pedido() from public, anon, authenticated;
