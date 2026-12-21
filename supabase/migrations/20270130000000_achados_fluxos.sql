-- Achados dos testes de admissão, desligamento e compras (21/12). Reexecutável, sem DROP de dados.

-- 2) "Meu perfil" mostrava Gestor "—": o colaborador não lê a linha do gestor (RLS).
-- Devolve só o NOME do próprio gestor, da empresa atual; não abre a tabela de colaboradores.
create or replace function public.meu_gestor_nome()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select g.nome
    from public.colaboradores eu
    join public.colaboradores g on g.id = eu.gestor_id and g.empresa_id = eu.empresa_id
   where eu.id = public.meu_colaborador_id()
     and eu.empresa_id = public.empresa_atual()
$$;
revoke all on function public.meu_gestor_nome() from public, anon;
grant execute on function public.meu_gestor_nome() to authenticated;

-- 7) Login de pessoa desligada: o app dizia "peça à T.I. para cadastrar seu e-mail".
-- Diz só se ESTE login tem cadastro desligado e nenhum ativo (não revela nada de outra pessoa).
create or replace function public.meu_acesso_encerrado()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1 from public.vinculos v join public.colaboradores c on c.id = v.colaborador_id
            where v.auth_user_id = auth.uid() and c.status = 'desligado')
     and not exists (
           select 1 from public.vinculos v join public.colaboradores c on c.id = v.colaborador_id
            where v.auth_user_id = auth.uid() and c.status <> 'desligado')
$$;
revoke all on function public.meu_acesso_encerrado() from public, anon;
grant execute on function public.meu_acesso_encerrado() to authenticated;

-- ===================== Compras (item 3) =====================
-- =============================================================================
-- ACHADOS DOS TESTES · COMPRAS (21/12)
-- -----------------------------------------------------------------------------
--  1. pedidos_visiveis devolve cotacao_reaberta: o gestor (e quem pediu) via a
--     cotação devolvida para ajuste como "pronta" e tinha o botão "Aprovar".
--     Mudou o tipo de retorno: drop function if exists só dela + create, com
--     os mesmos grants. Base: 20261231000000_pedido_gestor_valores.sql.
--  2. aprovar_pedido recusa enquanto cotacao_reaberta = true (devolvido para
--     ajuste). Quem cota (T.I.; Compras no pedido "Outros") salva a cotação de
--     novo — o app grava cotacao_reaberta = false nesse salvar (permitido por
--     proteger_pedido) — e só então a aprovação é aceita.
--     Base: 20270118000000_fluxo_compra.sql (assinatura de 5 argumentos).
-- Reexecutável (create or replace; o único DROP é o da função pedidos_visiveis,
-- recriada em seguida). Não apaga dados.
-- =============================================================================

-- 1) pedidos_visiveis + cotacao_reaberta ----------------------------------------
drop function if exists public.pedidos_visiveis();
create function public.pedidos_visiveis()
returns table (
  id text, codigo text, titulo text, justificativa text, categoria text, area text, status text, tipo_pedido text,
  solicitante_id text, solicitante_nome text, gestor_id text, gestor_nome text, aprovado_gestor_por text, aprovado_gestor_em timestamptz,
  aprovador_id text, aprovador_nome text, aprovacao_forma text, aprovacao_obs text, aprovado_por text, aprovado_em timestamptz,
  loja_compra text, link_compra text,
  colaborador_destino_id text, destino_nome text, chamado_id text, processo_item_id text,
  necessario_em date, motivo text, criado_em timestamptz, atualizado_em timestamptz, itens jsonb, eventos jsonb,
  cotacao_reaberta boolean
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
                                 'valor', case when o.criado_por = public.meu_colaborador_id()
                                                 or p.gestor_id = public.meu_colaborador_id() then o.valor end) order by o.criado_em)
                                from public.pedido_cotacoes o
                               where o.item_id = i.id
                                 and (o.criado_por = p.solicitante_id or o.vencedora
                                      or p.gestor_id = public.meu_colaborador_id())), '[]'::jsonb))
                     order by i.ordem)
                     from public.pedido_itens i where i.pedido_id = p.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('de', e.de, 'para', e.para, 'motivo', e.motivo, 'por', e.por, 'campo', e.campo,
                                                       'por_nome', (select c.nome from public.colaboradores c where c.id = e.por), 'em', e.em) order by e.em)
                     from public.pedido_eventos e where e.pedido_id = p.id), '[]'::jsonb),
         p.cotacao_reaberta
    from public.pedidos_compra p
    left join public.colaboradores s on s.id = p.solicitante_id
    left join public.colaboradores g on g.id = p.gestor_id
    left join public.colaboradores d on d.id = p.colaborador_destino_id
   where public.posso_ver_pedido(p.id)
   order by p.criado_em desc;
$$;
revoke all on function public.pedidos_visiveis() from public, anon;
grant execute on function public.pedidos_visiveis() to authenticated;

-- 2) aprovar_pedido: devolvido para ajuste não é aprovado -------------------------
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
  -- Achado 21/12: devolvido para ajuste da cotação, só depois de quem cota salvar de novo
  if v_p.cotacao_reaberta then
    raise exception 'O pedido % foi devolvido para ajuste da cotação: % precisa salvar a cotação de novo antes da aprovação',
      v_p.codigo, case when v_p.tipo_pedido = 'outros' then 'Compras' else 'a T.I.' end using errcode = '23514';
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

-- ===================== Admissão e desligamento (itens 4 e 8) =====================
-- Achados do teste de admissão e desligamento (21/12). Reexecutável: só funções
-- (create or replace) e gatilhos (drop if exists + create). Nada de DROP de dados.
--
-- 4. Ordem segura do desligamento também no banco: não marca como feito "encerrar a
--    conta" nem "liberar a licença" de uma plataforma (Microsoft 365 / Google
--    Workspace) enquanto o destino da caixa de e-mail ou dos arquivos DESSA plataforma
--    estiver pendente. Só "feito" ou "não se aplica" resolve; AGENDADO continua
--    pendente e trava. Mesma regra da tela (bloqueioDoEncerramento em
--    src/utils/processos.ts), agora valendo para qualquer caminho (função do passo,
--    acesso direto à tabela, outra tela).
-- 8. Primeiro passo feito (ou "não se aplica") por alguém da T.I. em admissão ou
--    desligamento: essa pessoa vira o técnico do processo (se ainda não houver) e a
--    situação sai de "Aguardando a T.I." (aberto → em andamento). O RH acompanha pelo
--    cabeçalho do processo.

-- 4 ------------------------------------------------------------------------------------------
-- Plataforma pelo nome (mesmas palavras de plataformaDoNome no app)
create or replace function public.plataforma_do_nome(p_nome text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when n ~ '(microsoft|office 365|onedrive|outlook|exchange|sharepoint|teams)' then 'microsoft'
    when n ~ '(google|gmail|meu drive|google drive|workspace)' then 'google'
    else 'outra'
  end
  from (select regexp_replace(lower(coalesce(p_nome, '')), '\s+', ' ', 'g') as n) x;
$$;

-- Plataforma do passo: título, depois o recurso ligado, depois a licença ligada
create or replace function public.plataforma_do_passo(p_titulo text, p_recurso_id text, p_licenca_id text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text := public.plataforma_do_nome(p_titulo);
begin
  if v <> 'outra' then
    return v;
  end if;
  if p_recurso_id is not null then
    select public.plataforma_do_nome(r.nome) into v from public.colaborador_recursos r where r.id = p_recurso_id;
    if coalesce(v, 'outra') <> 'outra' then
      return v;
    end if;
  end if;
  if p_licenca_id is not null then
    select public.plataforma_do_nome(l.nome) into v from public.licencas_software l where l.id = p_licenca_id;
    if coalesce(v, 'outra') <> 'outra' then
      return v;
    end if;
  end if;
  return 'outra';
end;
$$;
revoke all on function public.plataforma_do_passo(text, text, text) from public, anon, authenticated;

create or replace function public.processo_item_ordem_segura()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plat  text;
  v_falta text[];
begin
  if new.status <> 'feito' or new.tipo not in ('encerrar_recurso', 'liberar_licenca') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'feito' then
    return new;
  end if;
  -- Carga feita pelo sistema (como dono) pode inserir histórico já concluído; o login do app, não
  if tg_op = 'INSERT' and current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  v_plat := public.plataforma_do_passo(new.titulo, new.recurso_id, new.licenca_id);
  if v_plat = 'outra' then
    return new;
  end if;

  select array_agg('"' || i.titulo || '"' order by i.ordem, i.titulo)
    into v_falta
    from public.processo_itens i
   where i.chamado_id = new.chamado_id
     and i.id <> new.id
     and i.status = 'pendente'
     and i.tipo in ('email', 'dados_drive')
     and public.plataforma_do_passo(i.titulo, i.recurso_id, i.licenca_id) = v_plat;

  if v_falta is not null then
    raise exception 'Antes de % do %, resolva %: marque como feito ou "não se aplica" (agendar não libera). Depois do encerramento não dá mais para redirecionar nem transferir.',
      case when new.tipo = 'liberar_licenca' then 'liberar a licença' else 'encerrar a conta' end,
      case when v_plat = 'microsoft' then 'Microsoft 365' else 'Google Workspace' end,
      array_to_string(v_falta, ' e ')
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.processo_item_ordem_segura() from public, anon, authenticated;

drop trigger if exists trg_processo_item_ordem_segura on public.processo_itens;
create trigger trg_processo_item_ordem_segura
  before insert or update of status on public.processo_itens
  for each row execute function public.processo_item_ordem_segura();

-- 8 ------------------------------------------------------------------------------------------
create or replace function public.processo_atribuir_tecnico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu   text := public.meu_colaborador_id();
  v_nome text;
begin
  if v_eu is null or new.status = 'pendente' or new.status is not distinct from old.status then
    return new;
  end if;
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    return new;
  end if;
  select c.nome into v_nome from public.colaboradores c where c.id = v_eu;
  update public.chamados ch
     set tecnico_responsavel_id   = coalesce(ch.tecnico_responsavel_id, v_eu),
         tecnico_responsavel_nome = case when ch.tecnico_responsavel_id is null then v_nome else ch.tecnico_responsavel_nome end,
         status                   = case when ch.status = 'aberto' then 'em_andamento' else ch.status end
   where ch.id = new.chamado_id
     and ch.tipo in ('onboarding', 'offboarding')
     and ch.status not in ('resolvido', 'cancelado')
     and (ch.tecnico_responsavel_id is null or ch.status = 'aberto');
  return new;
end;
$$;
revoke all on function public.processo_atribuir_tecnico() from public, anon, authenticated;

drop trigger if exists trg_processo_atribuir_tecnico on public.processo_itens;
create trigger trg_processo_atribuir_tecnico
  after update of status on public.processo_itens
  for each row execute function public.processo_atribuir_tecnico();
