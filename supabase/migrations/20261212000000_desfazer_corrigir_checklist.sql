-- Checklist de admissão e desligamento: "Desfazer" para qualquer passo e "Corrigir" sem desfazer
-- desfazer_item_processo: o passo volta a pendente e o efeito no inventário é revertido
-- corrigir_item_processo: acerta login/e-mail (conta, grupo) e a observação de um passo já registrado
-- desfazer_equipamento_processo (20261211) passa a chamar a função geral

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
        -- Termo assinado neste processo já lista o acessório: a correção é pela ficha
        if exists (select 1 from public.termos_responsabilidade t
                    where t.chamado_id = v_chamado.id and t.cancelado_em is null
                      and (t.status_assinatura = 'assinado' or t.aceite_colaborador_em is not null)) then
          raise exception 'O termo deste processo já foi assinado: devolva o acessório pela ficha da pessoa.' using errcode = '23514';
        end if;
        -- Saída de estoque deste passo ainda não estornada: volta como devolução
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
      -- Assento de licença ocupado junto com a conta (a tela informa qual)
      if nullif(p_dados ->> 'liberar_licenca_id', '') is not null and v_colab is not null then
        perform public.revogar_licenca(p_dados ->> 'liberar_licenca_id', v_colab);
      end if;
      update public.processo_itens set recurso_id = null where id = v_item.id;
      if v_item.recurso_id is not null then
        delete from public.colaborador_recursos where id = v_item.recurso_id;
      end if;

    elsif v_item.tipo = 'equipamento' then
      select * into v_ativo from public.ativos where id = v_item.ativo_id for update;
      if not found or v_ativo.custodiante_id is distinct from v_colab then
        raise exception 'O equipamento já não está com esta pessoa: ajuste pela ficha do ativo.' using errcode = '23514';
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
      perform public.cancelar_termos_nao_assinados(v_chamado.id, 'Entrega de ' || v_ativo.tag || ' desfeita no checklist: ' || v_motivo, v_ativo.id);
      update public.historico_custodia
         set data_devolucao = current_date,
             motivo_devolucao = 'Entrega desfeita no checklist ' || v_chamado.codigo || ': ' || v_motivo
       where ativo_id = v_ativo.id and colaborador_id = v_colab and data_devolucao is null;
      update public.ativos
         set custodiante_id = null, status = 'disponivel', data_entrega_atual = null
       where id = v_ativo.id;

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
    -- tarefa, termo, acesso_nexus, dados_drive e email: só voltam a pendente
  end if;

  update public.processo_itens
     set status = 'pendente',
         observacao = 'Desfeito: ' || v_motivo,
         identificador = case when tipo in ('conta', 'grupo_email', 'acessorio', 'equipamento', 'entregar_linha') then null else identificador end,
         ativo_id = case when tipo = 'equipamento' then null else ativo_id end,
         licenca_id = case when tipo = 'licenca' then null else licenca_id end,
         destino = null,
         destino_colaborador_id = null,
         condicao = null
   where id = v_item.id;
end;
$$;

revoke all on function public.desfazer_item_processo(text, text, jsonb) from public, anon;
grant execute on function public.desfazer_item_processo(text, text, jsonb) to authenticated;

-- Cancela termos ainda não assinados do processo (todos ou só os que têm o ativo informado)
create or replace function public.cancelar_termos_nao_assinados(p_chamado text, p_motivo text, p_ativo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.via_funcao', '1', true);
  update public.termos_responsabilidade t
     set cancelado_em = now(),
         cancelado_por = public.meu_colaborador_id(),
         cancelamento_motivo = p_motivo
   where t.chamado_id = p_chamado
     and t.cancelado_em is null
     and t.status_assinatura <> 'assinado'
     and t.aceite_colaborador_em is null
     and (p_ativo is null or coalesce(t.ativo_ids, '[]'::jsonb) ? p_ativo);
  perform set_config('app.via_funcao', '', true);
end;
$$;
revoke all on function public.cancelar_termos_nao_assinados(text, text, text) from public, anon, authenticated;

-- O desfazer só do equipamento (20261211) passa a usar a função geral
create or replace function public.desfazer_equipamento_processo(p_item text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.desfazer_item_processo(p_item, p_motivo, '{}'::jsonb);
end;
$$;

-- Corrigir sem desfazer: login/e-mail digitado errado e a observação do passo
create or replace function public.corrigir_item_processo(p_item text, p_identificador text default null, p_observacao text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item    public.processo_itens%rowtype;
  v_status  text;
  v_ident   text := nullif(btrim(coalesce(p_identificador, '')), '');
  v_obs     text := nullif(btrim(coalesce(p_observacao, '')), '');
begin
  if auth.uid() is null or coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. corrige passos do processo' using errcode = '42501';
  end if;
  select * into v_item from public.processo_itens where id = p_item for update;
  if not found then
    raise exception 'Item não encontrado ou sem permissão' using errcode = '42501';
  end if;
  select status into v_status from public.chamados where id = v_item.chamado_id;
  if v_status in ('resolvido', 'cancelado') then
    raise exception 'O processo já foi encerrado: reabra o processo para corrigir o passo.' using errcode = '23514';
  end if;
  if v_item.status = 'pendente' then
    raise exception 'Este passo ainda está pendente: registre-o normalmente.' using errcode = '23514';
  end if;
  if v_ident is null and v_obs is null then
    raise exception 'Informe o que corrigir.' using errcode = '23514';
  end if;
  if v_ident is not null and v_item.tipo not in ('conta', 'grupo_email') then
    raise exception 'Só dá para corrigir o login ou e-mail de contas e grupos.' using errcode = '23514';
  end if;
  if v_item.status = 'nao_se_aplica' and v_obs is null then
    raise exception 'Informe o motivo de "não se aplica".' using errcode = '23514';
  end if;

  if v_ident is not null and v_item.recurso_id is not null then
    update public.colaborador_recursos set identificador = v_ident where id = v_item.recurso_id;
  end if;
  update public.processo_itens
     set identificador = coalesce(v_ident, identificador),
         observacao = coalesce(v_obs, observacao)
   where id = v_item.id;
end;
$$;

revoke all on function public.corrigir_item_processo(text, text, text) from public, anon;
grant execute on function public.corrigir_item_processo(text, text, text) to authenticated;
