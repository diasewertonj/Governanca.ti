-- =============================================================================
-- 21/12/2026 · Faturas previstas acompanham o valor da licença e do contrato
-- -----------------------------------------------------------------------------
-- Achado do E2E (spec 20, gravidade ALTA — cálculo): as faturas automáticas
-- "a pagar" já geradas ficavam com o valor antigo depois de "Ajustar total de
-- assentos" (ex.: 3 × R$ 50 = R$ 150 → 5 × R$ 50 = R$ 250) ou de editar o
-- valor do contrato. gerar_faturas_previstas() não corrige (a do mês já existe),
-- então Custos da T.I., Visão financeira e "Custos do meu setor" ficavam abaixo
-- do custo real.
-- Correção: ao mudar o valor (ou o valor em moeda estrangeira) da licença ou do
-- contrato, as faturas AUTOMÁTICAS, A PAGAR, de competência DEPOIS do mês atual
-- passam a usar o valor novo (mesma conta de gerar_faturas_previstas_empresa,
-- com câmbio das premissas). O mês atual, as pagas, canceladas, manuais e
-- adicionais não mudam (mesmo corte de cancelar_faturas_automaticas_futuras).
-- Reexecutável; não apaga dados.
-- =============================================================================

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

  update public.faturas f
     set valor = v_valor,
         valor_moeda = case when coalesce(new.moeda, 'BRL') <> 'BRL' then new.valor_moeda else f.valor_moeda end
   where f.empresa_id = new.empresa_id
     and f.origem_geracao = 'automatica'
     and f.status = 'a_pagar'
     and f.competencia > v_corte
     and f.valor is distinct from v_valor
     and ((tg_table_name = 'licencas_software' and f.licenca_id = new.id)
          or (tg_table_name = 'contratos' and f.contrato_id = new.id));
  return null;
end;
$$;
revoke all on function public.atualizar_faturas_previstas_valor() from public, anon, authenticated;

drop trigger if exists trg_licenca_faturas_previstas_valor on public.licencas_software;
create trigger trg_licenca_faturas_previstas_valor
  after update of valor_mensal, valor_moeda on public.licencas_software
  for each row execute function public.atualizar_faturas_previstas_valor();

drop trigger if exists trg_contrato_faturas_previstas_valor on public.contratos;
create trigger trg_contrato_faturas_previstas_valor
  after update of valor, valor_moeda on public.contratos
  for each row execute function public.atualizar_faturas_previstas_valor();
