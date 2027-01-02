-- =============================================================================
-- Três decisões do dono (01/01/2027).
--  1) Orçamento: a mesma categoria e setor aceita uma linha de investimento e uma
--     do dia a dia no mesmo ano. Continua sem repetir o mesmo tipo.
--  2) Material de apoio: só a T.I. e o RH publicam para toda a empresa.
--  3) Pedido de compra: o gestor vê o total da compra com frete e desconto.
-- Não altera nenhum dado já gravado. Reexecutável.
-- =============================================================================
begin;

-- 1) Orçamento: linha antiga sem tipo conta como a tela conta (equipamento = investimento)
drop index if exists public.uq_orcamento;
create unique index uq_orcamento on public.orcamentos
  (empresa_id, ano, categoria, lower(btrim(area)),
   (coalesce(natureza, case when categoria = 'hardware' then 'capex' else 'opex' end)));

-- 2) Material de apoio. O que já está publicado continua; arquivar e restaurar também
create or replace function public.conferir_publicacao_material()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null or not new.publicado or new.audiencia <> 'empresa'
     or coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte', 'rh') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.publicado and old.audiencia = 'empresa'
     and new.titulo is not distinct from old.titulo
     and new.categoria is not distinct from old.categoria
     and new.conteudo is not distinct from old.conteudo then
    return new;
  end if;
  raise exception 'Só a T.I. e o RH publicam para toda a empresa. Envie para a T.I. revisar.' using errcode = '42501';
end;
$$;
revoke all on function public.conferir_publicacao_material() from public, anon, authenticated;
create or replace trigger trg_materiais_apoio_publicacao
  before insert or update on public.materiais_apoio
  for each row execute function public.conferir_publicacao_material();

-- 3) Pedido de compra (base: 20270147000000, cópia fiel mais três colunas no fim)
drop function if exists public.pedidos_visiveis();
create function public.pedidos_visiveis()
returns table (
  id text, codigo text, titulo text, justificativa text, categoria text, area text, status text, tipo_pedido text,
  solicitante_id text, solicitante_nome text, gestor_id text, gestor_nome text, aprovado_gestor_por text, aprovado_gestor_em timestamptz,
  aprovador_id text, aprovador_nome text, aprovacao_forma text, aprovacao_obs text, aprovado_por text, aprovado_em timestamptz,
  loja_compra text, link_compra text,
  colaborador_destino_id text, destino_nome text, chamado_id text, processo_item_id text,
  necessario_em date, motivo text, criado_em timestamptz, atualizado_em timestamptz, itens jsonb, eventos jsonb,
  cotacao_reaberta boolean, editavel_solicitante boolean,
  valor_final numeric, compra_frete numeric, compra_desconto numeric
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
                     'licenca_id', i.licenca_id, 'licenca_cobranca', i.licenca_cobranca,
                     'licenca_preco_assento', i.licenca_preco_assento, 'licenca_renovacao_auto', i.licenca_renovacao_auto,
                     'quantidade_recebida', i.quantidade_recebida,
                     -- 23/12: quem pediu vê "Aguardando aprovação" sem ler as opções da T.I. (só se há opção, sem preço)
                     'tem_opcao', exists (select 1 from public.pedido_cotacoes oc where oc.item_id = i.id),
                     'valor_referencia', case when p.solicitante_id = public.meu_colaborador_id()
                                                or p.gestor_id = public.meu_colaborador_id() then i.valor_referencia end,
                     'valor_unitario', case when p.gestor_id = public.meu_colaborador_id() then i.valor_unitario end,
                     'valor_total_pago', case when p.gestor_id = public.meu_colaborador_id() then i.valor_total_pago end,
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
         p.solicitante_id = public.meu_colaborador_id() and public.pedido_editavel_solicitante(p.id),
         -- 01/01/2027: o gestor do pedido vê o total da compra (com frete e desconto); os demais, não
         case when p.gestor_id = public.meu_colaborador_id() then p.valor_final end,
         case when p.gestor_id = public.meu_colaborador_id() then p.compra_frete end,
         case when p.gestor_id = public.meu_colaborador_id() then p.compra_desconto end
    from public.pedidos_compra p
    left join public.colaboradores s on s.id = p.solicitante_id
    left join public.colaboradores g on g.id = p.gestor_id
    left join public.colaboradores d on d.id = p.colaborador_destino_id
   where public.posso_ver_pedido(p.id)
   order by p.criado_em desc;
$$;
revoke all on function public.pedidos_visiveis() from public, anon;
grant execute on function public.pedidos_visiveis() to authenticated;

commit;
notify pgrst, 'reload schema';
