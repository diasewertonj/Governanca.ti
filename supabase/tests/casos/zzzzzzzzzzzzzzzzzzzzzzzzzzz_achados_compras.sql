\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set gestor '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'

-- Achado 21/12: pedido devolvido para ajuste da cotação (cotacao_reaberta) não é
-- aprovado antes de quem cota salvar a cotação de novo. emp-colab é gestor de
-- emp-outro (quem pede). Dados desfeitos no fim.
update public.colaboradores set gestor_id = 'emp-colab' where id = 'emp-outro';
select set_config('app.operacao_pedido', 'sim', false);
-- Como admin (os gatilhos de evento tiram a empresa do login)
select set_config('request.jwt.claims', :'admin', false);
-- (depois da multiempresa a empresa não vem do login aqui: usa a de quem pede)
insert into public.pedidos_compra (id, empresa_id, titulo, justificativa, categoria, area, status, tipo_pedido, solicitante_id)
  select 'pach-1', c.empresa_id, 'Teclados', 'Reposição', 'hardware', 'TI', 'em_cotacao', 'ti', 'emp-outro'
    from public.colaboradores c where c.id = 'emp-outro';
insert into public.pedido_itens (id, empresa_id, pedido_id, tipo, descricao, categoria_ativo, quantidade, ordem)
  select 'pach-i1', empresa_id, 'pach-1', 'equipamento', 'Teclado', 'periferico', 1, 1 from public.pedidos_compra where id = 'pach-1';
insert into public.pedido_cotacoes (id, empresa_id, pedido_id, item_id, loja, marca, modelo, valor, vencedora)
  select 'pach-c1', empresa_id, 'pach-1', 'pach-i1', 'Loja Achados', 'Logi', 'K120', 300, false from public.pedidos_compra where id = 'pach-1';
update public.pedidos_compra set cotacao_reaberta = true, motivo = 'Opção esgotou' where id = 'pach-1';
select set_config('app.operacao_pedido', '', false);
select set_config('request.jwt.claims', '', false);

select harness.rodar('achados_compras', 'AC1 pedidos_visiveis devolve cotacao_reaberta ao gestor', 'ok', :'gestor', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'pach-1' and cotacao_reaberta$s$, 1);
  end $x$$q$);
select harness.rodar('achados_compras', 'AC2 gestor não aprova pedido devolvido para ajuste', 'ok', :'gestor', 'authenticated',
  $q$do $x$ begin
    begin
      perform public.aprovar_pedido('pach-1', 'emp-colab', 'sistema');
      raise exception 'aprovou com a cotação em ajuste';
    exception when sqlstate '23514' then
      if sqlerrm not like '%devolvido para ajuste da cotação: a T.I. precisa salvar a cotação de novo%' then raise; end if;
    end;
    perform harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'pach-1' and status = 'em_cotacao'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_compras', 'AC3 admin/Compras também não registram a aprovação em ajuste', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    begin
      perform public.aprovar_pedido('pach-1', 'emp-colab', 'email');
      raise exception 'aprovou com a cotação em ajuste';
    exception when sqlstate '23514' then
      if sqlerrm not like '%devolvido para ajuste da cotação%' then raise; end if;
    end;
  end $x$$q$);
select harness.rodar('achados_compras', 'AC4 depois de salvar a cotação (reaberta = false) o gestor aprova', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    -- o caminho do app: "Salvar cotação" grava cotacao_reaberta = false direto na tabela
    update public.pedidos_compra set cotacao_reaberta = false where id = 'pach-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'pach-1' and not cotacao_reaberta$s$, 1);
    perform public.aprovar_pedido('pach-1', 'emp-colab', 'sistema');
    perform harness.espera($s$select 1 from public.pedidos_visiveis() where id = 'pach-1' and status = 'aprovado'
      and aprovador_id = 'emp-colab' and cotacao_reaberta = false$s$, 1);
  end $x$$q$);

-- Limpeza
select set_config('app.operacao_pedido', 'sim', false);
delete from public.pedido_cotacoes where pedido_id = 'pach-1';
delete from public.pedido_itens where pedido_id = 'pach-1';
delete from public.pedido_eventos where pedido_id = 'pach-1';
delete from public.pedidos_compra where id = 'pach-1';
select set_config('app.operacao_pedido', '', false);
update public.colaboradores set gestor_id = null where id = 'emp-outro';
