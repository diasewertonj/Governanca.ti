-- Recebimento do pedido de compra com a lógica do cadastro de ativos
-- 1. Kit teclado + mouse: cada unidade gera duas peças (cada uma com seu patrimônio e nome)
-- 2. Tipo do equipamento ("Mouse", "Notebook") gravado no ativo (custom_fields.tipoEquipamento)
-- 3. Periférico simples (mouse, teclado, kit, fone, webcam) sem série: "S/N-<patrimônio>"
--    (o resto continua "A-PREENCHER-…", marcado para completar depois)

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
$$;
revoke all on function public.receber_pedido(text, jsonb) from public, anon;
grant execute on function public.receber_pedido(text, jsonb) to authenticated;
