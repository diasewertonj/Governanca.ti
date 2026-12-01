-- Periféricos como patrimônio e kit teclado + mouse
-- 1. processo_itens.ativos_extras: um passo de equipamento pode entregar mais de um ativo (kit)
-- 2. registrar_item_processo: entrega o ativo principal e os extras (cada um com custódia própria)
-- 3. desfazer_item_processo: devolve todos os ativos do passo
-- 4. Catálogo: fone, teclado e mouse passam a equipamento (com tag); kit teclado e mouse;
--    fonte do notebook desativada (faz parte do notebook)

alter table public.processo_itens
  add column if not exists ativos_extras jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_item_ativos_extras_lista') then
    alter table public.processo_itens
      add constraint chk_item_ativos_extras_lista check (jsonb_typeof(ativos_extras) = 'array');
  end if;
end $$;

-- 2. Registrar passo -------------------------------------------------------------------------
create or replace function public.registrar_item_processo(
  p_item text,
  p_status text,
  p_observacao text default null,
  p_dados jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_item     public.processo_itens%rowtype;
  v_chamado  public.chamados%rowtype;
  v_colab    text;
  v_hoje     date := current_date;
  v_eu       text := public.meu_colaborador_id();
  v_recurso  text;
  v_ativo    public.ativos%rowtype;
  v_destino  text := nullif(p_dados ->> 'destino', '');
  v_condicao text := nullif(p_dados ->> 'condicao', '');
  v_lembrete date := nullif(p_dados ->> 'lembrete_em', '')::date;
  v_ident    text := nullif(btrim(coalesce(p_dados ->> 'identificador', '')), '');
  v_novo_rec text;
  v_extras   jsonb := coalesce(p_dados -> 'ativos_extras', '[]'::jsonb);
  v_ids      jsonb;
  v_id       text;
  v_tags     text[] := '{}';
begin
  if auth.uid() is not null and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. registra os passos do processo' using errcode = '42501';
  end if;
  if p_status not in ('pendente', 'feito', 'nao_se_aplica') then
    raise exception 'Situação inválida: %', p_status using errcode = '23514';
  end if;

  select * into v_item from public.processo_itens where id = p_item for update;
  if not found then
    raise exception 'Item não encontrado ou sem permissão' using errcode = '42501';
  end if;
  select * into v_chamado from public.chamados where id = v_item.chamado_id for update;
  if v_chamado.status in ('resolvido', 'cancelado') then
    raise exception 'O chamado % já foi encerrado', v_chamado.codigo using errcode = '23514';
  end if;

  -- Itens com efeito no inventário não "voltam": desfazer é pelo botão Desfazer (desfazer_item_processo)
  if v_item.status = 'feito' and p_status <> 'feito'
     and v_item.tipo in ('cadastro', 'conta', 'grupo_email', 'equipamento', 'acessorio', 'licenca',
                         'encerrar_recurso', 'devolver_equipamento', 'liberar_licenca') then
    raise exception 'Este passo já alterou o inventário e não pode ser reaberto. Ajuste pela ficha do colaborador ou do ativo.'
      using errcode = '23514';
  end if;
  if p_status = 'nao_se_aplica' and coalesce(btrim(p_observacao), '') = '' then
    raise exception 'Informe o motivo para marcar como "não se aplica"' using errcode = '23514';
  end if;

  v_colab := v_chamado.colaborador_id;

  if p_status = 'feito' and v_item.status <> 'feito' then
    -- Cadastro do colaborador (onboarding): liga o chamado à pessoa
    if v_item.tipo = 'cadastro' then
      v_colab := p_dados ->> 'colaborador_id';
      if v_colab is null or not exists (select 1 from public.colaboradores where id = v_colab) then
        raise exception 'Informe o colaborador cadastrado' using errcode = '23514';
      end if;
      update public.chamados set colaborador_id = v_colab where id = v_chamado.id;

    elsif v_colab is null then
      raise exception 'Faça primeiro o passo "Cadastrar colaborador"' using errcode = '23514';

    elsif v_item.tipo in ('conta', 'grupo_email', 'acessorio') then
      if v_item.tipo <> 'acessorio' and v_ident is null then
        raise exception 'Informe o login, e-mail ou nome do grupo criado' using errcode = '23514';
      end if;
      insert into public.colaborador_recursos
        (colaborador_id, tipo, catalogo_id, nome, identificador, concedido_por, chamado_concessao, observacao)
      values (v_colab, v_item.tipo, v_item.catalogo_id, v_item.titulo, v_ident, v_eu, v_chamado.id, p_observacao)
      returning id into v_novo_rec;
      update public.processo_itens set recurso_id = v_novo_rec, identificador = v_ident where id = v_item.id;

    elsif v_item.tipo = 'equipamento' then
      -- Um ou mais ativos (kit teclado + mouse): cada um sai do estoque com custódia própria
      if nullif(p_dados ->> 'ativo_id', '') is null then
        raise exception 'Escolha o equipamento (ativo) entregue' using errcode = '23514';
      end if;
      if jsonb_typeof(v_extras) <> 'array' then
        raise exception 'Lista de equipamentos inválida' using errcode = '23514';
      end if;
      v_ids := jsonb_build_array(p_dados ->> 'ativo_id') || v_extras;
      if (select count(distinct x) from jsonb_array_elements_text(v_ids) x) <> jsonb_array_length(v_ids) then
        raise exception 'O mesmo equipamento foi escolhido duas vezes' using errcode = '23514';
      end if;
      for v_id in select x from jsonb_array_elements_text(v_ids) x loop
        select * into v_ativo from public.ativos where id = v_id for update;
        if not found then
          raise exception 'Escolha o equipamento (ativo) entregue' using errcode = '23514';
        end if;
        if v_ativo.custodiante_id is not null or v_ativo.status <> 'disponivel' then
          raise exception 'O ativo % não está disponível no estoque', v_ativo.tag using errcode = '23514';
        end if;
        update public.ativos
        set custodiante_id = v_colab, status = 'em_uso', data_entrega_atual = v_hoje
        where id = v_ativo.id;
        insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, observacoes)
        select 'cust-' || gen_random_uuid(), v_ativo.id, c.id, c.nome, v_hoje, 'Entrega no onboarding ' || v_chamado.codigo
        from public.colaboradores c where c.id = v_colab;
        v_tags := v_tags || v_ativo.tag;
      end loop;
      v_ident := array_to_string(v_tags, ' + ');
      update public.processo_itens
         set ativo_id = p_dados ->> 'ativo_id', ativos_extras = v_extras, identificador = v_ident
       where id = v_item.id;

    elsif v_item.tipo = 'licenca' then
      if p_dados ->> 'licenca_id' is null then
        raise exception 'Escolha a licença' using errcode = '23514';
      end if;
      perform public.alocar_licenca(p_dados ->> 'licenca_id', v_colab);
      update public.processo_itens set licenca_id = p_dados ->> 'licenca_id' where id = v_item.id;

    elsif v_item.tipo = 'encerrar_recurso' then
      if v_item.recurso_id is null then
        raise exception 'Item sem recurso vinculado' using errcode = '23514';
      end if;
      if (select tipo from public.colaborador_recursos where id = v_item.recurso_id) = 'acessorio' then
        update public.colaborador_recursos
        set status = 'devolvido', encerrado_em = now(), encerrado_por = v_eu, chamado_encerramento = v_chamado.id,
            observacao = coalesce(p_observacao, observacao)
        where id = v_item.recurso_id;
      else
        if v_destino is null then
          raise exception 'Escolha o destino da conta (suspender, excluir, manter, transferir ou outro)' using errcode = '23514';
        end if;
        update public.colaborador_recursos
        set status = case v_destino when 'suspender' then 'suspenso' when 'excluir' then 'excluido'
                                    when 'transferir' then 'transferido' else 'mantido' end,
            encerrado_em = now(), encerrado_por = v_eu, chamado_encerramento = v_chamado.id,
            observacao = coalesce(p_observacao, observacao)
        where id = v_item.recurso_id;
      end if;

    elsif v_item.tipo = 'devolver_equipamento' then
      if v_condicao is null then
        raise exception 'Informe a condição do equipamento (bom ou avaria)' using errcode = '23514';
      end if;
      update public.historico_custodia
      set data_devolucao = v_hoje,
          motivo_devolucao = 'Devolução no desligamento ' || v_chamado.codigo || ' — condição: ' || v_condicao
      where ativo_id = v_item.ativo_id and colaborador_id = v_colab and data_devolucao is null;
      update public.ativos
      set custodiante_id = null, data_entrega_atual = null,
          status = case when v_condicao = 'avaria' then 'manutencao' else 'disponivel' end
      where id = v_item.ativo_id and custodiante_id = v_colab;

    elsif v_item.tipo = 'liberar_licenca' then
      perform public.revogar_licenca(v_item.licenca_id, v_colab);
    end if;
  end if;

  update public.processo_itens
  set status = p_status,
      observacao = coalesce(p_observacao, observacao),
      destino = coalesce(v_destino, destino),
      destino_colaborador_id = coalesce(nullif(p_dados ->> 'destino_colaborador_id', ''), destino_colaborador_id),
      condicao = coalesce(v_condicao, condicao),
      lembrete_em = coalesce(v_lembrete, lembrete_em),
      identificador = coalesce(v_ident, identificador)
  where id = v_item.id;

  if v_lembrete is not null then
    insert into public.lembretes (titulo, descricao, vence_em, chamado_id, colaborador_id, item_id)
    values (v_item.titulo || coalesce(' — ' || v_destino, ''), p_observacao, v_lembrete, v_chamado.id, v_colab, v_item.id);
  end if;

  return jsonb_build_object('item', v_item.id, 'status', p_status, 'colaboradorId', v_colab);
end;
$$;

revoke all on function public.registrar_item_processo(text, text, text, jsonb) from public, anon;
grant execute on function public.registrar_item_processo(text, text, text, jsonb) to authenticated;

-- 3. Desfazer passo (igual ao de 20261212; o equipamento devolve todos os ativos do passo) ---------
create or replace function public.desfazer_item_processo(p_item text, p_motivo text, p_dados jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item    public.processo_itens%rowtype;
  v_chamado public.chamados%rowtype;
  v_ativo   public.ativos%rowtype;
  v_rec     public.colaborador_recursos%rowtype;
  v_linha   public.linhas_telefonicas%rowtype;
  v_custodia public.historico_custodia%rowtype;
  v_mov     public.estoque_movimentos%rowtype;
  v_colab   text;
  v_motivo  text := btrim(coalesce(p_motivo, ''));
  v_termo   record;
  v_rotulo  text;
  v_saidas  int;
  v_devol   int;
  v_ids     jsonb;
  v_id      text;
begin
  if auth.uid() is null or coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. desfaz passos do processo' using errcode = '42501';
  end if;
  if length(v_motivo) < 5 then
    raise exception 'Explique o motivo para desfazer o passo.' using errcode = '23514';
  end if;

  select * into v_item from public.processo_itens where id = p_item for update;
  if not found then
    raise exception 'Item não encontrado ou sem permissão' using errcode = '42501';
  end if;
  select * into v_chamado from public.chamados where id = v_item.chamado_id for update;
  if v_chamado.status in ('resolvido', 'cancelado') then
    raise exception 'O processo já foi encerrado: reabra o processo para desfazer o passo.' using errcode = '23514';
  end if;
  if v_item.status = 'pendente' then
    raise exception 'Este passo ainda está pendente.' using errcode = '23514';
  end if;
  v_colab := v_chamado.colaborador_id;

  if v_item.status = 'feito' then
    -- Admissão ----------------------------------------------------------------------------
    if v_item.tipo = 'cadastro' then
      if exists (select 1 from public.processo_itens i
                  where i.chamado_id = v_chamado.id and i.id <> v_item.id and i.status = 'feito'
                    and i.tipo in ('conta', 'grupo_email', 'equipamento', 'acessorio', 'licenca', 'entregar_linha', 'acesso_nexus')) then
        raise exception 'Desfaça antes os passos que já usam esta pessoa (contas, equipamentos, acessórios, licenças, linhas e acesso).'
          using errcode = '23514';
      end if;
      update public.chamados set colaborador_id = null where id = v_chamado.id;

    elsif v_item.tipo in ('conta', 'grupo_email', 'acessorio') then
      if v_item.recurso_id is not null then
        select * into v_rec from public.colaborador_recursos where id = v_item.recurso_id for update;
        if found and v_rec.status <> 'ativo' then
          raise exception 'Este item já foi encerrado na ficha da pessoa: ajuste por lá.' using errcode = '23514';
        end if;
      end if;
      if v_item.tipo = 'acessorio' then
        if exists (select 1 from public.termos_responsabilidade t
                    where t.chamado_id = v_chamado.id and t.cancelado_em is null
                      and (t.status_assinatura = 'assinado' or t.aceite_colaborador_em is not null)) then
          raise exception 'O termo deste processo já foi assinado: devolva o acessório pela ficha da pessoa.' using errcode = '23514';
        end if;
        v_rotulo := 'Entrega desfeita no checklist ' || v_chamado.codigo || ' (' || v_item.titulo || ')';
        select count(*) into v_saidas from public.estoque_movimentos m
         where m.chamado_id = v_chamado.id and m.colaborador_id is not distinct from v_colab and m.tipo = 'saida'
           and (m.motivo = v_item.titulo or m.motivo like v_item.titulo || ' — %');
        select count(*) into v_devol from public.estoque_movimentos m
         where m.chamado_id = v_chamado.id and m.tipo = 'devolucao' and m.motivo like v_rotulo || '%';
        if v_saidas > v_devol then
          select * into v_mov from public.estoque_movimentos m
           where m.chamado_id = v_chamado.id and m.colaborador_id is not distinct from v_colab and m.tipo = 'saida'
             and (m.motivo = v_item.titulo or m.motivo like v_item.titulo || ' — %')
           order by m.criado_em desc limit 1;
          insert into public.estoque_movimentos (item_id, tipo, quantidade, colaborador_id, chamado_id, motivo, criado_por)
          values (v_mov.item_id, 'devolucao', v_mov.quantidade, v_colab, v_chamado.id, v_rotulo || ': ' || v_motivo,
                  public.meu_colaborador_id());
        end if;
        perform public.cancelar_termos_nao_assinados(v_chamado.id, 'Entrega de ' || v_item.titulo || ' desfeita no checklist: ' || v_motivo);
      end if;
      if nullif(p_dados ->> 'liberar_licenca_id', '') is not null and v_colab is not null then
        perform public.revogar_licenca(p_dados ->> 'liberar_licenca_id', v_colab);
      end if;
      update public.processo_itens set recurso_id = null where id = v_item.id;
      if v_item.recurso_id is not null then
        delete from public.colaborador_recursos where id = v_item.recurso_id;
      end if;

    elsif v_item.tipo = 'equipamento' then
      -- Ativo principal e os extras do kit
      v_ids := jsonb_build_array(v_item.ativo_id) || coalesce(v_item.ativos_extras, '[]'::jsonb);
      for v_id in select x from jsonb_array_elements_text(v_ids) x loop
        select * into v_ativo from public.ativos where id = v_id for update;
        if not found or v_ativo.custodiante_id is distinct from v_colab then
          raise exception 'O equipamento % já não está com esta pessoa: ajuste pela ficha do ativo.', coalesce(v_ativo.tag, '')
            using errcode = '23514';
        end if;
        for v_termo in
          select t.codigo, t.status_assinatura, t.aceite_colaborador_em
            from public.termos_responsabilidade t
           where t.chamado_id = v_chamado.id and t.cancelado_em is null
             and coalesce(t.ativo_ids, '[]'::jsonb) ? v_ativo.id
        loop
          if v_termo.status_assinatura = 'assinado' or v_termo.aceite_colaborador_em is not null then
            raise exception 'O termo % já foi assinado com este equipamento: faça a devolução pela ficha do ativo.', v_termo.codigo
              using errcode = '23514';
          end if;
        end loop;
      end loop;
      for v_id in select x from jsonb_array_elements_text(v_ids) x loop
        select * into v_ativo from public.ativos where id = v_id;
        perform public.cancelar_termos_nao_assinados(v_chamado.id, 'Entrega de ' || v_ativo.tag || ' desfeita no checklist: ' || v_motivo, v_ativo.id);
        update public.historico_custodia
           set data_devolucao = current_date,
               motivo_devolucao = 'Entrega desfeita no checklist ' || v_chamado.codigo || ': ' || v_motivo
         where ativo_id = v_ativo.id and colaborador_id = v_colab and data_devolucao is null;
        update public.ativos
           set custodiante_id = null, status = 'disponivel', data_entrega_atual = null
         where id = v_ativo.id;
      end loop;

    elsif v_item.tipo = 'licenca' then
      if v_item.licenca_id is not null and v_colab is not null then
        perform public.revogar_licenca(v_item.licenca_id, v_colab);
      end if;

    elsif v_item.tipo = 'entregar_linha' then
      update public.linhas_telefonicas
         set colaborador_id = null
       where colaborador_id = v_colab and status <> 'cancelada'
         and (id = v_item.linha_id
              or regexp_replace(numero, '\D', '', 'g') = regexp_replace(coalesce(v_item.identificador, ''), '\D', '', 'g'));

    -- Desligamento ------------------------------------------------------------------------
    elsif v_item.tipo = 'encerrar_recurso' then
      update public.colaborador_recursos
         set status = 'ativo', encerrado_em = null, encerrado_por = null, chamado_encerramento = null
       where id = v_item.recurso_id;

    elsif v_item.tipo = 'devolver_equipamento' then
      select * into v_ativo from public.ativos where id = v_item.ativo_id for update;
      if not found or v_ativo.custodiante_id is not null or v_ativo.status not in ('disponivel', 'manutencao') then
        raise exception 'O equipamento já foi entregue a outra pessoa ou mudou de situação: ajuste pela ficha do ativo.'
          using errcode = '23514';
      end if;
      select * into v_custodia from public.historico_custodia h
       where h.ativo_id = v_ativo.id and h.colaborador_id = v_colab
         and h.motivo_devolucao like 'Devolução no desligamento ' || v_chamado.codigo || '%'
       order by h.data_entrega desc limit 1;
      if found then
        update public.historico_custodia set data_devolucao = null, motivo_devolucao = null where id = v_custodia.id;
      else
        insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, observacoes)
        select 'cust-' || gen_random_uuid(), v_ativo.id, c.id, c.nome, current_date, 'Devolução desfeita no desligamento ' || v_chamado.codigo
          from public.colaboradores c where c.id = v_colab;
      end if;
      update public.ativos
         set custodiante_id = v_colab, status = 'em_uso', data_entrega_atual = coalesce(v_custodia.data_entrega, current_date)
       where id = v_ativo.id;

    elsif v_item.tipo = 'liberar_licenca' then
      perform public.alocar_licenca(v_item.licenca_id, v_colab);

    elsif v_item.tipo = 'liberar_linha' then
      select * into v_linha from public.linhas_telefonicas where id = v_item.linha_id for update;
      if found then
        if v_linha.status = 'cancelada' then
          raise exception 'A linha foi cancelada: reative pela ficha da linha.' using errcode = '23514';
        end if;
        if v_linha.colaborador_id is not null and v_linha.colaborador_id <> v_colab then
          raise exception 'A linha já está com outra pessoa: ajuste pela ficha da linha.' using errcode = '23514';
        end if;
        update public.linhas_telefonicas set colaborador_id = v_colab where id = v_linha.id;
      end if;
    end if;
  end if;

  update public.processo_itens
     set status = 'pendente',
         observacao = 'Desfeito: ' || v_motivo,
         identificador = case when tipo in ('conta', 'grupo_email', 'acessorio', 'equipamento', 'entregar_linha') then null else identificador end,
         ativo_id = case when tipo = 'equipamento' then null else ativo_id end,
         ativos_extras = case when tipo = 'equipamento' then '[]'::jsonb else ativos_extras end,
         licenca_id = case when tipo = 'licenca' then null else licenca_id end,
         destino = null,
         destino_colaborador_id = null,
         condicao = null
   where id = v_item.id;
end;
$$;

revoke all on function public.desfazer_item_processo(text, text, jsonb) from public, anon;
grant execute on function public.desfazer_item_processo(text, text, jsonb) to authenticated;

-- 4. Catálogo -----------------------------------------------------------------------------------
-- Fone, teclado e mouse têm número de patrimônio: passam a equipamento (escolhidos pela tag)
update public.catalogo_itens c
   set tipo = 'equipamento'
 where c.tipo = 'acessorio'
   and c.nome in ('Fone de ouvido', 'Teclado', 'Mouse')
   and not exists (select 1 from public.catalogo_itens e where e.tipo = 'equipamento' and e.nome = c.nome);
-- Se já houver o mesmo nome como equipamento, o acessório antigo sai do catálogo (fica desativado)
update public.catalogo_itens c
   set ativo = false
 where c.tipo = 'acessorio'
   and c.nome in ('Fone de ouvido', 'Teclado', 'Mouse')
   and exists (select 1 from public.catalogo_itens e where e.tipo = 'equipamento' and e.nome = c.nome);
-- Kit teclado e mouse: um passo, duas peças com tags próprias (em geral seguidas)
insert into public.catalogo_itens (tipo, nome, descricao, sugerido_onboarding, ordem)
values ('equipamento', 'Kit teclado e mouse', 'Teclado e mouse com números de patrimônio próprios', false, 60)
on conflict do nothing;  -- 13.1: o único virou (empresa_id, tipo, nome)
-- Fonte do notebook vai junto com o notebook (sem número próprio): não vira passo
update public.catalogo_itens set ativo = false where tipo = 'acessorio' and nome = 'Fonte do notebook';
