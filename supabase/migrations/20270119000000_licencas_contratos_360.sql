-- ==============================================================================
-- LICENÇAS E CONTRATOS 360
-- ------------------------------------------------------------------------------
-- Reexecutável (add column if not exists; drop policy if exists antes de criar).
--
-- 1. licencas_software  tipo de licenciamento (assento/dispositivo/ilimitada)
--                       e anexo do contrato da licença (arquivo no Storage)
-- 2. fornecedores       endereço e dados de pagamento (banco/agência/conta/Pix)
-- 3. Processo           passo de conta guarda a licença escolhida (licenca_id)
-- 4. Storage            a T.I. envia o anexo da licença para licencas/ no bucket
--                       'documentos' (leitura/exclusão já são da T.I. pelas
--                       policies documentos_ler/documentos_excluir; o isolamento
--                       por empresa é a policy restritiva documentos_empresa)
-- ==============================================================================

-- 1. Licenças ----------------------------------------------------------------------------------
alter table public.licencas_software
  add column if not exists tipo_licenciamento text not null default 'assento',
  add column if not exists anexo_caminho text,
  add column if not exists anexo_nome text;

do $$
begin
  if not exists (select 1 from pg_constraint
                 where conname = 'chk_licenca_tipo_licenciamento'
                   and conrelid = 'public.licencas_software'::regclass) then
    alter table public.licencas_software
      add constraint chk_licenca_tipo_licenciamento
      check (tipo_licenciamento in ('assento', 'dispositivo', 'ilimitada'));
  end if;
end $$;

-- 2. Fornecedores ------------------------------------------------------------------------------
alter table public.fornecedores
  add column if not exists endereco  text,
  add column if not exists cidade    text,
  add column if not exists uf        text,
  add column if not exists cep       text,
  add column if not exists tipo      text,
  add column if not exists banco     text,
  add column if not exists agencia   text,
  add column if not exists conta     text,
  add column if not exists chave_pix text;

-- 4. Storage: anexo da licença em licencas/<licenca_id>/... (só a T.I. envia) ------------------
drop policy if exists documentos_enviar_licencas on storage.objects;
create policy documentos_enviar_licencas on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documentos'
    and public.meu_papel() in ('ti_admin', 'ti_suporte')
    and (public.pastas_documento(name))[1] = 'licencas'
  );

-- 4. Passo de conta guarda qual licença ocupou (a alocação do assento é feita
--    pela tela antes de registrar; aqui só grava o vínculo p/ relatório) ----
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
      update public.processo_itens set recurso_id = v_novo_rec, identificador = v_ident,
             licenca_id = coalesce(nullif(p_dados ->> 'licenca_id', ''), licenca_id) where id = v_item.id;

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
