-- Revisão área 2 · A2-03: no preço por assento, o valor do assento acompanha o total.
-- Sem isso, mudar o total (renovação, importação, ajuste com valor próprio) deixava o preço velho,
-- e o recebimento de compra (valor_assento x assentos) derrubava o total de volta.
-- Só age quando o total mudou e quem gravou não informou um novo valor do assento.
-- Em outra moeda, o valor na moeda acompanha os assentos (inclusive nas faturas previstas).
-- Não altera dados existentes; reexecutável.

create or replace function public.acertar_valor_assento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.preco_por_assento
     and coalesce(new.forma_cobranca, 'propria') = 'propria'
     and coalesce(new.assentos_totais, 0) > 0
     and coalesce(new.valor_mensal, 0) > 0
     and new.valor_mensal is distinct from old.valor_mensal
     and new.valor_assento is not distinct from old.valor_assento then
    new.valor_assento := round(new.valor_mensal / new.assentos_totais, 2);
  end if;
  -- Outra moeda, por assento: o ajuste de assentos e o recebimento de compra mudam o total em reais;
  -- o valor na moeda (que gera as faturas) acompanha na mesma proporção, se não vier junto.
  -- No valor fechado ele não muda sozinho.
  if new.preco_por_assento
     and coalesce(new.forma_cobranca, 'propria') = 'propria'
     and coalesce(new.moeda, 'BRL') <> 'BRL'
     and new.moeda is not distinct from old.moeda
     and new.assentos_totais is distinct from old.assentos_totais
     and coalesce(old.assentos_totais, 0) > 0
     and coalesce(new.assentos_totais, 0) > 0
     and old.valor_moeda is not null
     and new.valor_moeda is not distinct from old.valor_moeda then
    new.valor_moeda := round(old.valor_moeda / old.assentos_totais * new.assentos_totais, 2);
  end if;
  -- Valor mudado fora do recebimento (renovação, edição, ajuste) com meses cobertos por compra ainda por
  -- vir: o "valor anterior" anda junto, pela mesma diferença, para mais ou para menos (os assentos pagos
  -- pela compra continuam cobertos). Com os meses cobertos já passados, ou na renovação de licença anual
  -- (período novo), ele sai. O recebimento (app.operacao_pedido) grava o anterior por conta própria.
  if old.valor_novo_desde is not null
     and coalesce(current_setting('app.operacao_pedido', true), '') <> 'sim'
     and new.valor_mensal is distinct from old.valor_mensal
     and new.valor_anterior is not distinct from old.valor_anterior
     and new.valor_novo_desde is not distinct from old.valor_novo_desde then
    if old.valor_novo_desde <= date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date
       or (new.tipo_cobranca::text = 'anual' and new.data_renovacao is distinct from old.data_renovacao) then
      new.valor_anterior := null;
      new.valor_novo_desde := null;
    elsif old.valor_anterior is not null then
      new.valor_anterior := greatest(round((old.valor_anterior + (new.valor_mensal - old.valor_mensal))::numeric, 2), 0);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.acertar_valor_assento() from public, anon, authenticated;

create or replace trigger trg_licenca_valor_assento
  before update on public.licencas_software
  for each row execute function public.acertar_valor_assento();

-- Faturas previstas acompanham o valor (definição de 20270133, respeitando os meses cobertos)
create or replace function public.atualizar_faturas_previstas_valor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cambio jsonb;
  v_valor  numeric;
  v_base   numeric;
  v_corte  date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  -- Meses cobertos por compra de assentos (antes de v_desde): valor próprio; nulo = não mexer
  v_desde         date;
  v_valor_coberto numeric;
  v_moeda_coberto numeric;
  v_fator         numeric;
begin
  select e.premissas_financeiras -> 'cambio' into v_cambio
    from public.configuracoes_empresa e where e.empresa_id = new.empresa_id limit 1;

  if tg_table_name = 'licencas_software' then
    if new.valor_mensal is not distinct from old.valor_mensal and new.valor_moeda is not distinct from old.valor_moeda then
      return null;
    end if;
    v_base := new.valor_mensal;
  else
    if new.valor is not distinct from old.valor and new.valor_moeda is not distinct from old.valor_moeda then
      return null;
    end if;
    v_base := new.valor;
  end if;

  v_valor := case when coalesce(new.moeda, 'BRL') <> 'BRL' and new.valor_moeda is not null and (v_cambio ->> new.moeda) is not null
                  then round(new.valor_moeda * (v_cambio ->> new.moeda)::numeric, 2) else v_base end;
  if v_valor is null or v_valor <= 0 then
    return null;
  end if;

  -- Mesma regra da geração: em reais o valor anterior; em outra moeda por assento, a mesma proporção;
  -- outra moeda com valor fechado não mexe nos meses cobertos
  if tg_table_name = 'licencas_software' then
    if new.valor_novo_desde is not null and new.valor_anterior is not null then
      v_desde := new.valor_novo_desde;
      if coalesce(new.moeda, 'BRL') = 'BRL' then
        v_valor_coberto := new.valor_anterior;
      elsif new.preco_por_assento and coalesce(new.valor_mensal, 0) > 0 then
        v_fator := new.valor_anterior::numeric / new.valor_mensal::numeric;
        v_valor_coberto := round(v_valor * v_fator, 2);
        v_moeda_coberto := round(new.valor_moeda * v_fator, 2);
      end if;
    end if;
  end if;

  update public.faturas f
     set valor = case when f.competencia < v_desde then v_valor_coberto else v_valor end,
         valor_moeda = case when coalesce(new.moeda, 'BRL') = 'BRL' then f.valor_moeda
                            when f.competencia < v_desde then v_moeda_coberto
                            else new.valor_moeda end
   where f.empresa_id = new.empresa_id
     and f.origem_geracao = 'automatica'
     and f.status = 'a_pagar'
     and f.competencia > v_corte
     and not coalesce(f.competencia < v_desde and v_valor_coberto is null, false)
     and f.valor is distinct from (case when f.competencia < v_desde then v_valor_coberto else v_valor end)
     and ((tg_table_name = 'licencas_software' and f.licenca_id = new.id)
          or (tg_table_name = 'contratos' and f.contrato_id = new.id));
  return null;
end;
$$;
revoke all on function public.atualizar_faturas_previstas_valor() from public, anon, authenticated;

-- Outra moeda, por assento: mês coberto pela compra (antes de valor_novo_desde) que ainda não tinha
-- fatura nasce com o valor anterior, na mesma proporção dos reais (a geração só faz isso em reais)
create or replace function public.fatura_coberta_outra_moeda()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_fator numeric;
begin
  if new.origem_geracao = 'automatica' and new.licenca_id is not null and coalesce(new.moeda, 'BRL') <> 'BRL' then
    select l.valor_anterior / l.valor_mensal into v_fator
      from public.licencas_software l
     where l.id = new.licenca_id and l.preco_por_assento and coalesce(l.valor_mensal, 0) > 0
       and l.valor_anterior is not null and l.valor_novo_desde is not null and new.competencia < l.valor_novo_desde;
    if v_fator is not null then
      new.valor := round(new.valor * v_fator, 2);
      new.valor_moeda := round(new.valor_moeda * v_fator, 2);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.fatura_coberta_outra_moeda() from public, anon, authenticated;

create or replace trigger trg_fatura_coberta_outra_moeda
  before insert on public.faturas
  for each row execute function public.fatura_coberta_outra_moeda();

-- Custos da T.I. conta os meses cobertos como as faturas: outra moeda por assento também
-- (definição de 20270144, mesma assinatura)
create or replace function public.recorrente_cobranca()
 returns table(origem text, id text, anual boolean, mes_cobranca integer, inicio_cobranca date, valor_anterior numeric, valor_novo_desde date)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte', 'compras') then
    raise exception 'Sem acesso' using errcode = '42501';
  end if;
  return query
    select 'contrato'::text, c.id,
           coalesce(c.periodicidade::text = 'anual', false),
           (case when c.periodicidade::text = 'anual' then extract(month from c.inicio)::integer end),
           null::date, null::numeric, null::date
      from public.contratos c where c.empresa_id = (select public.empresa_atual())
    union all
    select 'licenca'::text, l.id,
           coalesce(l.tipo_cobranca::text = 'anual', false),
           (case when l.tipo_cobranca::text = 'anual' then extract(month from l.data_renovacao)::integer end),
           (select date_trunc('month', p.vencimento
                     + case when l.tipo_cobranca::text = 'anual' then interval '1 year' else interval '1 month' end)::date
              from public.pedidos_compra p
             where p.id = l.pedido_id and p.empresa_id = l.empresa_id),
           (case when coalesce(l.moeda, 'BRL') = 'BRL' or (l.preco_por_assento and coalesce(l.valor_mensal, 0) > 0)
                 then l.valor_anterior::numeric end),
           (case when coalesce(l.moeda, 'BRL') = 'BRL' or (l.preco_por_assento and coalesce(l.valor_mensal, 0) > 0)
                 then l.valor_novo_desde end)
      from public.licencas_software l where l.empresa_id = (select public.empresa_atual());
end;
$function$;
revoke all on function public.recorrente_cobranca() from public, anon;
grant execute on function public.recorrente_cobranca() to authenticated;

-- receber_pedido: cópia fiel da 20270147; muda só o valor anterior na 2ª entrega da mesma compra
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
  v_licencas jsonb := coalesce(p_dados -> 'licencas', '[]'::jsonb);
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
  -- Licença
  v_lic    jsonb;
  v_l      public.licencas_software%rowtype;
  v_cob    text;
  v_por_assento boolean;
  v_renova boolean;
  v_total_lic numeric;
  v_unit_lic  numeric;
  v_renovacao date;
  v_atribuir text;
  v_lic_id text;
  v_novos  integer;
  v_novo_valor numeric;
  v_dep    text;
  v_desde  date;
  v_anterior numeric;
  -- Custo do item em centavos (com frete e desconto rateados) e peças do item inteiro
  v_custo  numeric;
  v_pecas_total integer;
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

  -- Dados das licenças: só de itens de licença deste pedido, um por item
  if jsonb_typeof(v_licencas) <> 'array' then
    raise exception 'Dados das licenças inválidos' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(v_licencas) e
              where not exists (select 1 from public.pedido_itens i
                                 where i.id = e ->> 'item_id' and i.pedido_id = p_pedido and i.tipo = 'licenca')) then
    raise exception 'Dados de licença para item que não é licença deste pedido' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(v_licencas) e group by e ->> 'item_id' having count(*) > 1) then
    raise exception 'Licença repetida no recebimento' using errcode = '23514';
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

    select c.centavos into v_custo from public.custo_itens_pedido(p_pedido) c where c.item_id = v_i.id;
    if v_i.tipo = 'equipamento' then
      v_kit := v_i.descricao ~* '\mkit\M' and v_i.descricao ~* 'teclado' and v_i.descricao ~* 'mouse';
      v_pecas_unidade := case when v_kit then 2 else 1 end;
      v_pecas := v_qtd_entrega * v_pecas_unidade;
      v_pecas_total := v_i.quantidade * v_pecas_unidade;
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
          -- Sem valor informado: a parte desta peça no custo do item (sobra nas primeiras peças)
          v_valor := coalesce(nullif(btrim(coalesce(v_a ->> 'valor_compra', '')), '')::numeric,
                              round((div(v_custo, v_pecas_total) + case when v_n - 1 < mod(v_custo, v_pecas_total) then 1 else 0 end) / 100, 2), 0);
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
      -- Achado D: item de estoque de outra empresa nunca recebe entrada
      if v_est is not null and not exists (select 1 from public.estoque_itens where id = v_est and empresa_id = v_p.empresa_id) then
        raise exception 'Item de estoque de "%" não encontrado nesta empresa', v_i.descricao using errcode = '42501';
      end if;
      -- Sem item de estoque ligado: cria com os dados da opção aprovada (quando pedido)
      if v_est is null and exists (select 1 from jsonb_array_elements_text(v_criar) x where x = v_i.id) then
        insert into public.estoque_itens (nome, tipo, marca, modelo, valor_unitario, localizacao, fornecedor_id)
        values (v_i.descricao, 'outro', v_i.marca, v_i.modelo,
                case when v_i.valor_unitario is not null then round(v_custo / (100 * v_i.quantidade), 6) end, v_local, v_p.fornecedor_id)
        returning id into v_est;
        update public.pedido_itens set estoque_item_id = v_est where id = v_i.id;
      end if;
      if v_est is not null then
        insert into public.estoque_movimentos (item_id, tipo, quantidade, motivo, criado_por)
        values (v_est, 'entrada', v_qtd_entrega, 'Recebido do pedido ' || v_p.codigo, public.meu_colaborador_id());
        if v_i.valor_unitario is not null then
          update public.estoque_itens set valor_unitario = round(v_custo / (100 * v_i.quantidade), 6) where id = v_est;
        end if;
      end if;
    elsif v_i.tipo = 'licenca' and v_qtd_entrega > 0 then
      -- Dados desta licença (do recebimento; o que não vier sai do item da cotação)
      select e into v_lic from jsonb_array_elements(v_licencas) e where e ->> 'item_id' = v_i.id;
      v_lic := coalesce(v_lic, '{}'::jsonb);
      v_cob := coalesce(nullif(btrim(coalesce(v_lic ->> 'cobranca', '')), ''), v_i.licenca_cobranca);
      if v_cob is not null and v_cob not in ('mensal', 'anual', 'unico') then
        raise exception 'Cobrança inválida em "%"', v_i.descricao using errcode = '23514';
      end if;
      begin
        v_por_assento := coalesce(nullif(btrim(coalesce(v_lic ->> 'preco_assento', '')), '')::boolean, v_i.licenca_preco_assento);
        v_renova := coalesce(nullif(btrim(coalesce(v_lic ->> 'renovacao_auto', '')), '')::boolean, v_i.licenca_renovacao_auto, true);
        v_total_lic := nullif(btrim(coalesce(v_lic ->> 'valor_total', '')), '')::numeric;
        v_unit_lic := coalesce(nullif(btrim(coalesce(v_lic ->> 'valor_unitario', '')), '')::numeric, v_i.valor_unitario);
        v_renovacao := nullif(btrim(coalesce(v_lic ->> 'renovacao', '')), '')::date;
      exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then
        raise exception 'Dados da licença inválidos em "%"', v_i.descricao using errcode = '23514';
      end;
      if (v_total_lic is not null and v_total_lic < 0) or (v_unit_lic is not null and v_unit_lic < 0) then
        raise exception 'Valor da licença inválido em "%"', v_i.descricao using errcode = '23514';
      end if;
      v_atribuir := nullif(btrim(coalesce(v_lic ->> 'atribuir', '')), '');
      if v_atribuir is not null and not exists (select 1 from public.colaboradores
                                                 where id = v_atribuir and empresa_id = v_p.empresa_id and status <> 'desligado') then
        raise exception 'Colaborador para o assento de "%" não encontrado ou desligado', v_i.descricao using errcode = '23514';
      end if;

      if v_i.licenca_id is not null then
        -- Licença existente (achado D: sempre da empresa do pedido)
        select * into v_l from public.licencas_software
         where id = v_i.licenca_id and empresa_id = v_p.empresa_id for update;
        if not found then
          raise exception 'A licença de "%" não foi encontrada nesta empresa', v_i.descricao using errcode = '42501';
        end if;
        if coalesce(v_l.status, 'ativa') = 'inativa' then
          raise exception 'A licença "%" está inativa. Reative-a antes de receber os assentos', v_l.nome using errcode = '23514';
        end if;
        v_novos := v_l.assentos_totais + v_qtd_entrega;
        v_novo_valor := v_l.valor_mensal;
        if coalesce(v_l.forma_cobranca, 'propria') = 'propria' then
          if v_l.preco_por_assento and v_l.valor_assento is not null then
            -- Preço por assento: o total acompanha os assentos
            v_novo_valor := round(v_l.valor_assento * v_novos, 2);
            -- Comprado pelo preço da licença: vale o total pago, sem perder centavos (100 em 3, não 99,99)
            if v_l.valor_assento = v_i.valor_unitario then
              if v_l.pedido_id = p_pedido and v_i.valor_total_pago is not null and v_novos = v_i.quantidade then
                v_novo_valor := v_i.valor_total_pago;
              elsif abs(coalesce(v_l.valor_mensal, 0) - v_l.valor_assento * v_l.assentos_totais) <= 0.005 * v_l.assentos_totais then
                -- Valor anterior + a parte desta entrega no total do item
                v_total_lic := coalesce(v_i.valor_total_pago, round(v_i.valor_unitario * v_i.quantidade, 2));
                v_novo_valor := coalesce(v_l.valor_mensal, 0)
                  + round(v_total_lic * (coalesce(v_i.quantidade_recebida, 0) + v_qtd_entrega) / v_i.quantidade, 2)
                  - round(v_total_lic * coalesce(v_i.quantidade_recebida, 0) / v_i.quantidade, 2);
              end if;
            end if;
          elsif v_total_lic is not null then
            v_novo_valor := v_total_lic;
          elsif coalesce(v_l.valor_mensal, 0) > 0 and v_l.pedido_id is distinct from p_pedido then
            -- Valor fechado: quem recebe informa o novo valor (o preço do plano pode ter mudado)
            raise exception 'Informe o novo valor de "%" com os % assentos', v_l.nome, v_novos using errcode = '23514';
          end if;
          if v_novo_valor is null or v_novo_valor < 0 then
            raise exception 'Valor da licença inválido em "%"', v_i.descricao using errcode = '23514';
          end if;
        end if;
        if v_novo_valor is distinct from v_l.valor_mensal then
          -- As previstas pendentes são geradas antes, com o valor antigo
          perform public.gerar_faturas_previstas_empresa(null);
          -- A compra paga o 1º período dos assentos novos (fatura que vence em v_p.vencimento):
          -- as faturas da licença até o mês desse vencimento ficam com o valor anterior
          v_desde := (date_trunc('month', coalesce(v_p.vencimento, (now() at time zone 'America/Sao_Paulo')::date)) + interval '1 month')::date;
          -- 28/12: 2ª entrega da mesma compra (mesmos meses cobertos): o valor anterior original continua;
          -- o valor atual já inclui a 1ª entrega, também paga pela compra
          v_anterior := case when v_l.valor_novo_desde = v_desde and v_l.valor_anterior is not null
                             then v_l.valor_anterior else v_l.valor_mensal end;
          update public.licencas_software
             set assentos_totais = v_novos, valor_mensal = v_novo_valor,
                 valor_anterior = v_anterior, valor_novo_desde = v_desde
           where id = v_l.id;
          -- O gatilho de valor (20270133) atualiza as previstas futuras; as cobertas pela compra voltam ao valor anterior
          update public.faturas f
             set valor = v_anterior
           where f.licenca_id = v_l.id and f.origem_geracao = 'automatica' and f.status = 'a_pagar'
             and f.competencia < v_desde and coalesce(f.moeda, 'BRL') = 'BRL';
        else
          update public.licencas_software set assentos_totais = v_novos where id = v_l.id;
        end if;
        v_lic_id := v_l.id;
        v_cob := coalesce(v_cob, case when coalesce(v_l.forma_cobranca, 'propria') <> 'propria' then null else coalesce(v_l.tipo_cobranca, 'mensal') end);
        v_por_assento := coalesce(v_por_assento, v_l.preco_por_assento);
      else
        -- Licença nova: criada aqui, com o que foi cotado e comprado
        if v_cob is null then
          raise exception 'Informe como "%" é cobrada (mensal, anual ou pagamento único)', v_i.descricao using errcode = '23514';
        end if;
        v_por_assento := coalesce(v_por_assento, true);
        if v_cob <> 'unico' then
          -- Por assento: preço × assentos; valor fechado: o valor do plano (não multiplica)
          v_total_lic := coalesce(v_total_lic,
            case when not v_por_assento then v_unit_lic
                 when v_qtd_entrega = v_i.quantidade and v_unit_lic = v_i.valor_unitario
                   then coalesce(v_i.valor_total_pago, round(v_unit_lic * v_qtd_entrega, 2))
                 else round(v_unit_lic * v_qtd_entrega, 2) end);
          if v_total_lic is null or v_total_lic <= 0 then
            raise exception 'Informe o valor de "%"', v_i.descricao using errcode = '23514';
          end if;
          if v_p.vencimento is null and v_renovacao is null then
            raise exception 'Informe a renovação de "%"', v_i.descricao using errcode = '23514';
          end if;
          v_renovacao := coalesce(v_renovacao,
            (v_p.vencimento + case when v_cob = 'anual' then interval '1 year' else interval '1 month' end)::date);
        end if;
        select id into v_dep from public.departamentos
         where empresa_id = v_p.empresa_id and lower(btrim(nome)) = lower(btrim(v_p.area)) limit 1;
        v_lic_id := 'lic-' || gen_random_uuid()::text;
        insert into public.licencas_software (id, empresa_id, nome, fornecedor, fornecedor_id, fabricante, assentos_totais,
                                              colaboradores_ids, valor_mensal, tipo_cobranca, forma_cobranca,
                                              preco_por_assento, valor_assento, data_renovacao, dia_vencimento,
                                              renovacao_automatica, categoria_despesa, departamento_id, forma_pagamento,
                                              observacoes, pedido_id, status)
        values (v_lic_id, v_p.empresa_id, btrim(v_i.descricao), coalesce(v_forn, ''), v_p.fornecedor_id,
                nullif(btrim(coalesce(v_i.marca, '')), ''), v_qtd_entrega, '[]'::jsonb,
                case when v_cob = 'unico' then 0 else v_total_lic end,
                case when v_cob = 'anual' then 'anual' else 'mensal' end,
                case when v_cob = 'unico' then 'sem_custo' else 'propria' end,
                v_cob <> 'unico' and v_por_assento,
                case when v_cob <> 'unico' and v_por_assento then round(v_total_lic / v_qtd_entrega, 2) end,
                case when v_cob = 'unico' then null else v_renovacao end,
                case when v_cob = 'unico' then 10
                     else least(greatest(extract(day from coalesce(v_p.vencimento, v_renovacao))::integer, 1), 31) end,
                v_cob <> 'unico' and v_renova,
                'software', v_dep, v_p.forma_pagamento,
                'Comprada no pedido ' || v_p.codigo
                  || case when v_nf is not null then ' (NF ' || v_nf || ')' else '' end
                  || case when v_cob = 'unico' then ' · pagamento único: o custo está no gasto do pedido' else '' end,
                p_pedido, 'ativa');
        update public.pedido_itens set licenca_id = v_lic_id where id = v_i.id;
      end if;

      -- Assento para quem está em "Para quem" (se ainda não tem e há assento livre)
      if v_atribuir is not null then
        update public.licencas_software l
           set colaboradores_ids = coalesce(l.colaboradores_ids, '[]'::jsonb) || to_jsonb(v_atribuir)
         where l.id = v_lic_id
           and not coalesce(l.colaboradores_ids, '[]'::jsonb) ? v_atribuir
           and jsonb_array_length(coalesce(l.colaboradores_ids, '[]'::jsonb)) < l.assentos_totais;
      end if;

      update public.pedido_itens
         set licenca_cobranca = v_cob, licenca_preco_assento = v_por_assento, licenca_renovacao_auto = v_renova
       where id = v_i.id;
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
