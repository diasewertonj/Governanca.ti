-- =============================================================================
-- 07/12 · Minha assinatura: o responsável pela conta troca de plano
-- -----------------------------------------------------------------------------
-- 1. trocar_meu_plano(p_plano): só planos à venda e no site.
--    - Conta que ainda não pagou (sem preço travado): troca na hora.
--    - Conta que já assinou (preço travado): vira pedido "trocar_plano" para o suporte
--      do Nexus, que aplica no painel (o preço passa ao de hoje do plano novo).
--    - O limite de empresas do plano novo vale nos dois casos.
-- 2. pedidos_assinatura: tipo "trocar_plano" e a coluna plano (o plano pedido).
-- 3. plataforma_atender_pedido: atender um "trocar_plano" aplica a troca.
-- Reexecutável; sem DROP de tabela ou coluna.
-- =============================================================================

alter table public.pedidos_assinatura add column if not exists plano text references public.planos(id);
alter table public.pedidos_assinatura drop constraint if exists pedidos_assinatura_tipo_check;
alter table public.pedidos_assinatura add constraint pedidos_assinatura_tipo_check
  check (tipo in ('assinar', 'cancelar', 'trocar_plano'));

create or replace function public.trocar_meu_plano(p_plano text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text := public.exigir_responsavel();
  v_p     public.planos%rowtype;
  v_c     public.contas%rowtype;
  v_n     bigint;
  v_id    bigint;
begin
  select * into v_p from public.planos p
   where p.id = p_plano and p.ativo and p.visivel_site and p.id <> 'interno';
  if not found then
    raise exception 'Escolha um dos planos à venda.' using errcode = '22023';
  end if;
  select * into v_c from public.contas c where c.id = v_conta;
  if v_c.plano = p_plano then
    raise exception 'Este já é o plano da conta.' using errcode = '22023';
  end if;
  if public.situacao_da_conta(v_conta) = 'cancelada' then
    raise exception 'A conta está cancelada. Fale com o suporte do Nexus para voltar.' using errcode = '22023';
  end if;
  select count(*) into v_n from public.empresas e where e.conta_id = v_conta and e.situacao = 'ativa';
  if v_p.limite_empresas is not null and v_n > v_p.limite_empresas then
    raise exception 'A conta tem % empresas ativas; o plano % permite %. Desative as que não usa antes de trocar.',
      v_n, v_p.nome, v_p.limite_empresas using errcode = '23514';
  end if;

  -- Ainda sem preço travado (teste ou nunca pagou): troca na hora
  if v_c.preco_contratado is null then
    update public.contas set plano = p_plano where id = v_conta;
    update public.pedidos_assinatura set atendido_em = now(), atendido_por = auth.uid()
     where conta_id = v_conta and tipo = 'trocar_plano' and atendido_em is null;
    -- o gatilho da tabela contas já registra "plano_mudou" na trilha
    return 'trocado';
  end if;

  -- Já assinou: pedido ao suporte (um aberto por conta; pedir outro plano atualiza o pedido)
  select pd.id into v_id from public.pedidos_assinatura pd
   where pd.conta_id = v_conta and pd.tipo = 'trocar_plano' and pd.atendido_em is null;
  if v_id is not null then
    update public.pedidos_assinatura
       set plano = p_plano, observacao = 'Trocar para o plano ' || v_p.nome, criado_em = now(), pedido_por = auth.uid()
     where id = v_id;
  else
    insert into public.pedidos_assinatura (conta_id, tipo, observacao, plano, pedido_por)
    values (v_conta, 'trocar_plano', 'Trocar para o plano ' || v_p.nome, p_plano, auth.uid())
    returning id into v_id;
  end if;
  perform public.registrar_evento_plataforma(v_conta, 'pedido_trocar_plano',
    jsonb_build_object('pedido', v_id, 'de', v_c.plano, 'para', p_plano));
  return 'pedido';
end;
$$;
revoke execute on function public.trocar_meu_plano(text) from public, anon;
grant execute on function public.trocar_meu_plano(text) to authenticated;

create or replace function public.plataforma_atender_pedido(p_pedido bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_tipo  text;
  v_plano text;
begin
  perform public.exigir_plataforma();
  select pd.conta_id, pd.tipo, pd.plano into v_conta, v_tipo, v_plano
    from public.pedidos_assinatura pd where pd.id = p_pedido and pd.atendido_em is null;
  if v_conta is null then
    raise exception 'Pedido não encontrado ou já atendido.' using errcode = '22023';
  end if;
  -- Troca de plano: aplica (com as mesmas checagens do painel) antes de fechar o pedido
  if v_tipo = 'trocar_plano' and v_plano is not null
     and v_plano is distinct from (select c.plano from public.contas c where c.id = v_conta) then
    perform public.plataforma_mudar_plano(v_conta, v_plano);
  end if;
  update public.pedidos_assinatura set atendido_em = now(), atendido_por = auth.uid() where id = p_pedido;
  perform public.registrar_evento_plataforma(v_conta, 'pedido_atendido', jsonb_build_object('pedido', p_pedido, 'tipo', v_tipo));
end;
$$;
revoke execute on function public.plataforma_atender_pedido(bigint) from public, anon;
grant execute on function public.plataforma_atender_pedido(bigint) to authenticated;
