-- Recebimento: unidade entregue ao colaborador nasce com local coerente com a
-- custódia (setor da pessoa), não "Estoque de T.I." com situação Em uso.
-- Reexecutável: redefine a função e corrige os já recebidos assim.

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
$$;revoke all on function public.receber_pedido(text, jsonb) from public, anon;
grant execute on function public.receber_pedido(text, jsonb) to authenticated;

-- Corrige os equipamentos já recebidos e entregues que ficaram com local de estoque
update public.ativos a
   set localizacao_fisica = coalesce(d.nome, c.nome)
  from public.colaboradores c
  left join public.departamentos d on d.id = c.setor_id
 where a.custodiante_id = c.id
   and a.pedido_id is not null
   and a.status = 'em_uso'
   and a.localizacao_fisica = 'Estoque de T.I.';
