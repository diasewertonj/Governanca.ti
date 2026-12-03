-- ==============================================================================
-- PEDIDO DE COMPRA — NOME DE QUEM APROVOU GUARDADO NO PEDIDO
-- ------------------------------------------------------------------------------
-- Achado do teste E2E: o perfil Compras não lê o cadastro de todas as pessoas, então a ficha
-- do pedido mostrava "Aprovado por: —". Agora o nome fica no próprio pedido.
-- Reexecutável e sem DROP de tabela ou coluna.
--  1. coluna pedidos_compra.aprovador_nome
--  2. gatilho: preenche o nome na hora de aprovar (aprovar_pedido grava aprovador_id) e limpa
--     quando a aprovação é desfeita; se a pessoa for excluída do cadastro, o nome continua
--  3. preenchimento retroativo: pelos pedidos já aprovados (cadastro e, na falta, o histórico)
--  4. pedidos_visiveis devolve aprovador_nome
-- ==============================================================================

-- 1 -------------------------------------------------------------------------------------------
alter table public.pedidos_compra add column if not exists aprovador_nome text;

-- 2 -------------------------------------------------------------------------------------------
create or replace function public.preencher_aprovador_nome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.aprovador_nome := case when new.aprovador_id is not null
                               then (select c.nome from public.colaboradores c where c.id = new.aprovador_id) end;
  elsif new.aprovador_id is not null then
    -- só recalcula quando a pessoa mudou (ou o nome ainda não existe); nunca aceita valor digitado
    if new.aprovador_id is distinct from old.aprovador_id or old.aprovador_nome is null then
      new.aprovador_nome := coalesce((select c.nome from public.colaboradores c where c.id = new.aprovador_id), old.aprovador_nome);
    else
      new.aprovador_nome := old.aprovador_nome;
    end if;
  elsif new.aprovacao_forma is null then
    -- aprovação desfeita (pedido voltou para a cotação)
    new.aprovador_nome := null;
  else
    -- pessoa excluída do cadastro: o nome de quem aprovou continua no pedido
    new.aprovador_nome := old.aprovador_nome;
  end if;
  return new;
end;
$$;
revoke all on function public.preencher_aprovador_nome() from public, anon, authenticated;

drop trigger if exists a_preencher_aprovador_nome on public.pedidos_compra;
create trigger a_preencher_aprovador_nome
  before insert or update on public.pedidos_compra
  for each row execute function public.preencher_aprovador_nome();

-- 3 -------------------------------------------------------------------------------------------
do $$
begin
  perform set_config('app.operacao_pedido', 'sim', true);
  -- pelo cadastro
  update public.pedidos_compra p
     set aprovador_nome = c.nome
    from public.colaboradores c
   where c.id = p.aprovador_id and p.aprovador_nome is null;
  -- pelo histórico ("Aprovado por NOME (forma)"), para quem não está mais no cadastro
  update public.pedidos_compra p
     set aprovador_nome = h.nome
    from (select distinct on (e.pedido_id) e.pedido_id,
                 (regexp_match(e.motivo, '^Aprovado por (.+?) \((pessoalmente|email|mensagem|sistema|outro)\)'))[1] as nome
            from public.pedido_eventos e
           where e.motivo like 'Aprovado por %'
           order by e.pedido_id, e.em desc) h
   where h.pedido_id = p.id and h.nome is not null and p.aprovador_nome is null
     and p.aprovacao_forma is not null;
  perform set_config('app.operacao_pedido', '', true);
end $$;

-- 4 -------------------------------------------------------------------------------------------
drop function if exists public.pedidos_visiveis();
create function public.pedidos_visiveis()
returns table (
  id text, codigo text, titulo text, justificativa text, categoria text, area text, status text, tipo_pedido text,
  solicitante_id text, solicitante_nome text, gestor_id text, gestor_nome text, aprovado_gestor_por text, aprovado_gestor_em timestamptz,
  aprovador_id text, aprovador_nome text, aprovacao_forma text, aprovacao_obs text, aprovado_por text, aprovado_em timestamptz,
  loja_compra text, link_compra text,
  colaborador_destino_id text, destino_nome text, chamado_id text, processo_item_id text,
  necessario_em date, motivo text, criado_em timestamptz, atualizado_em timestamptz, itens jsonb, eventos jsonb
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
   where public.posso_ver_pedido(p.id)
   order by p.criado_em desc;
$$;
revoke all on function public.pedidos_visiveis() from public, anon;
grant execute on function public.pedidos_visiveis() to authenticated;
