-- Desfazer a entrega do equipamento no checklist da admissão
-- Passo "Equipamento" já feito volta a pendente: o ativo volta ao estoque, a custódia é encerrada
-- com o motivo e um termo ainda não assinado com esse ativo é cancelado (gera-se outro depois).
-- Termo já assinado com o ativo: bloqueia (o caminho é a devolução pela ficha do ativo).

create or replace function public.desfazer_equipamento_processo(p_item text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item    public.processo_itens%rowtype;
  v_chamado public.chamados%rowtype;
  v_ativo   public.ativos%rowtype;
  v_motivo  text := btrim(coalesce(p_motivo, ''));
  v_termo   record;
begin
  if auth.uid() is null or coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. desfaz passos do processo' using errcode = '42501';
  end if;
  if length(v_motivo) < 5 then
    raise exception 'Explique o motivo para desfazer a entrega.' using errcode = '23514';
  end if;

  select * into v_item from public.processo_itens where id = p_item for update;
  if not found then
    raise exception 'Item não encontrado ou sem permissão' using errcode = '42501';
  end if;
  if v_item.tipo <> 'equipamento' or v_item.status <> 'feito' or v_item.ativo_id is null then
    raise exception 'Só dá para desfazer um passo de equipamento já entregue.' using errcode = '23514';
  end if;
  select * into v_chamado from public.chamados where id = v_item.chamado_id for update;
  if v_chamado.status in ('resolvido', 'cancelado') then
    raise exception 'O processo já foi encerrado: ajuste pela ficha do ativo.' using errcode = '23514';
  end if;

  select * into v_ativo from public.ativos where id = v_item.ativo_id for update;
  if not found or v_ativo.custodiante_id is distinct from v_chamado.colaborador_id then
    raise exception 'O equipamento já não está com esta pessoa: ajuste pela ficha do ativo.' using errcode = '23514';
  end if;

  -- Termo deste processo com o ativo: assinado bloqueia; não assinado é cancelado
  for v_termo in
    select t.id, t.codigo, t.status_assinatura, t.aceite_colaborador_em
      from public.termos_responsabilidade t
     where t.chamado_id = v_chamado.id
       and t.cancelado_em is null
       and coalesce(t.ativo_ids, '[]'::jsonb) ? v_ativo.id
     for update
  loop
    if v_termo.status_assinatura = 'assinado' or v_termo.aceite_colaborador_em is not null then
      raise exception 'O termo % já foi assinado com este equipamento: faça a devolução pela ficha do ativo.', v_termo.codigo
        using errcode = '23514';
    end if;
    perform set_config('app.via_funcao', '1', true);
    update public.termos_responsabilidade
       set cancelado_em = now(),
           cancelado_por = public.meu_colaborador_id(),
           cancelamento_motivo = 'Entrega de ' || v_ativo.tag || ' desfeita no checklist: ' || v_motivo
     where id = v_termo.id;
    perform set_config('app.via_funcao', '', true);
  end loop;

  update public.historico_custodia
     set data_devolucao = current_date,
         motivo_devolucao = 'Entrega desfeita no checklist ' || v_chamado.codigo || ': ' || v_motivo
   where ativo_id = v_ativo.id and colaborador_id = v_chamado.colaborador_id and data_devolucao is null;

  update public.ativos
     set custodiante_id = null, status = 'disponivel', data_entrega_atual = null
   where id = v_ativo.id;

  update public.processo_itens
     set status = 'pendente',
         ativo_id = null,
         identificador = null,
         observacao = 'Entrega de ' || v_ativo.tag || ' desfeita: ' || v_motivo
   where id = v_item.id;
end;
$$;

revoke all on function public.desfazer_equipamento_processo(text, text) from public, anon;
grant execute on function public.desfazer_equipamento_processo(text, text) to authenticated;
