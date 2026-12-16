-- =============================================================================
-- Achados do teste do checklist (16/12/2026)
-- 1. concluir_processo: equipamento entregue/recolhido exige termo/recibo
--    gerado e assinado (ou assinatura dispensada). Antes, quem nunca gerava o
--    documento concluía sem prova da entrega/devolução.
-- 2. Passo concluído cancela o lembrete do agendamento (lembrete fantasma na
--    agenda do dia seguinte).
-- Reexecutável: create or replace + trigger substituído.
-- =============================================================================

create or replace function public.concluir_processo(p_chamado text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_chamado    public.chamados%rowtype;
  v_pendentes  int;
  v_termo_pend int;
  v_restante   text;
begin
  if auth.uid() is not null and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. conclui o processo' using errcode = '42501';
  end if;

  select * into v_chamado from public.chamados where id = p_chamado for update;
  if not found then
    raise exception 'Chamado não encontrado ou sem permissão' using errcode = '42501';
  end if;
  if v_chamado.tipo not in ('onboarding', 'offboarding') then
    raise exception 'O chamado não é de admissão nem de desligamento' using errcode = '23514';
  end if;
  if v_chamado.status = 'resolvido' then
    raise exception 'Este processo já foi concluído' using errcode = '23514';
  end if;
  if v_chamado.status = 'cancelado' then
    raise exception 'Este processo foi cancelado' using errcode = '23514';
  end if;
  if not exists (select 1 from public.processo_itens where chamado_id = p_chamado) then
    raise exception 'Monte o checklist antes de concluir' using errcode = '23514';
  end if;
  select count(*) filter (where status = 'pendente' and tipo <> 'termo'),
         count(*) filter (where status = 'pendente' and tipo = 'termo')
  into v_pendentes, v_termo_pend
  from public.processo_itens where chamado_id = p_chamado;

  if v_pendentes > 0 then
    raise exception 'Ainda há % passo(s) pendente(s). Conclua ou marque como "não se aplica" com o motivo.', v_pendentes
      using errcode = '23514';
  end if;

  -- Admissão sem a pessoa cadastrada (passo "Cadastro" marcado como "não se aplica") não conclui
  if v_chamado.tipo = 'onboarding' and v_chamado.colaborador_id is null then
    raise exception 'A admissão ainda não tem o colaborador cadastrado. Faça o passo "Cadastro" (não pode ficar como "não se aplica") antes de concluir.'
      using errcode = '23514';
  end if;

  if v_chamado.tipo = 'offboarding' then
    if v_chamado.colaborador_id is null then
      raise exception 'O chamado não identifica o colaborador' using errcode = '23514';
    end if;
    if auth.uid() is not null
       and exists (select 1 from public.colaboradores where id = v_chamado.colaborador_id and role <> 'colaborador')
       and public.meu_papel() <> 'ti_admin' then
      raise exception 'Apenas ti_admin desliga perfis de gestão (TI/RH)' using errcode = '42501';
    end if;
    select string_agg(x, '; ') into v_restante from (
      select count(*) || ' equipamento(s) sob custódia' as x from public.ativos
       where custodiante_id = v_chamado.colaborador_id having count(*) > 0
      union all
      select count(*) || ' licença(s) alocada(s)' from public.licencas_software
       where colaboradores_ids ? v_chamado.colaborador_id having count(*) > 0
      union all
      select count(*) || ' conta(s)/grupo(s)/acessório(s) ainda ativos' from public.colaborador_recursos
       where colaborador_id = v_chamado.colaborador_id and status = 'ativo' having count(*) > 0
    ) r;
    if v_restante is not null then
      raise exception 'Ainda vinculado ao colaborador: %. Inclua esses itens no checklist.', v_restante
        using errcode = '23514';
    end if;
    update public.colaboradores set status = 'desligado' where id = v_chamado.colaborador_id;
  end if;

  -- Equipamento entregue/recolhido exige termo/recibo gerado e assinado
  -- (ou assinatura dispensada com registro): concluir sem gerar o documento
  -- deixava a movimentação sem prova, e no desligamento a pessoa perde o
  -- acesso e não assina mais pelo sistema.
  if exists (
    select 1 from public.processo_itens i
    where i.chamado_id = p_chamado and i.status = 'feito'
      and ((v_chamado.tipo = 'onboarding' and i.tipo in ('equipamento', 'acessorio'))
        or (v_chamado.tipo = 'offboarding' and (i.tipo = 'devolver_equipamento'
          or (i.tipo = 'encerrar_recurso' and exists (
            select 1 from public.colaborador_recursos r where r.id = i.recurso_id and r.tipo = 'acessorio')))))
  ) and not exists (
    select 1 from public.termos_responsabilidade t
    where t.chamado_id = p_chamado and t.cancelado_em is null
      and t.tipo = case when v_chamado.tipo = 'onboarding' then 'entrega' else 'devolucao' end
      and t.forma_assinatura in ('eletronica', 'documento', 'dispensada')
  ) then
    raise exception '% ainda não foi gerado e assinado (ou com assinatura dispensada). Gere e colha a assinatura antes de concluir.',
      case when v_chamado.tipo = 'onboarding' then 'O termo de entrega' else 'O recibo de devolução' end
      using errcode = '23514';
  end if;

  if v_termo_pend > 0 and not exists (
    select 1 from public.lembretes where chamado_id = p_chamado and status = 'aberto' and titulo like 'Coletar assinatura do termo%'
  ) then
    insert into public.lembretes (titulo, descricao, vence_em, chamado_id, colaborador_id)
    values ('Coletar assinatura do termo — ' || v_chamado.codigo,
            'Processo concluído com o termo ainda sem assinatura. Anexe o documento assinado ou registre a dispensa.',
            current_date + 7, p_chamado, v_chamado.colaborador_id);
  end if;

  perform set_config('app.via_funcao', '1', true);
  update public.chamados set status = 'resolvido' where id = p_chamado;
  perform set_config('app.via_funcao', '', true);

  return jsonb_build_object('chamado', v_chamado.codigo, 'termoPendente', v_termo_pend > 0);
end;
$$;
revoke all on function public.concluir_processo(text) from public, anon;
grant execute on function public.concluir_processo(text) to authenticated;

-- 2 -----------------------------------------------------------------------------------------
create or replace function public.cancelar_lembrete_passo_concluido()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'pendente' and old.status = 'pendente' then
    update public.lembretes
       set status = 'cancelado',
           observacao_conclusao = coalesce(observacao_conclusao, 'Passo concluído no checklist'),
           concluido_em = now()
     where item_id = new.id and status = 'aberto';
  end if;
  return new;
end;
$$;
revoke all on function public.cancelar_lembrete_passo_concluido() from public, anon;

create or replace trigger trg_cancelar_lembrete_passo_concluido
  after update of status on public.processo_itens
  for each row execute function public.cancelar_lembrete_passo_concluido();
