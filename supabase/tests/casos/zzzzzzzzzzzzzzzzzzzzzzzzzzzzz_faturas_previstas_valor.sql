\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'

-- Achado do E2E (spec 20): a fatura prevista futura acompanha o novo valor da licença e do contrato;
-- a do mês atual, as pagas e as manuais não mudam. Gera como se fosse dia 21: no dia 1º de um mês
-- de 31 dias, o dia 1º seguinte ainda está fora da janela de 30 dias (falhou em 01/01/2027).
select harness.rodar('faturas_previstas', 'P1 licença: prevista do mês que vem acompanha o novo valor; a deste mês não', 'ok', :'admin', 'authenticated',
  $q$do $d$
  declare v_prox numeric; v_atual numeric;
  begin
    insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, tipo_cobranca, data_renovacao, dia_vencimento, empresa_id)
    values ('lic-prev-t', 'Prevista teste', 'Fornecedor teste', 3, 150, 'propria', 'mensal', current_date + 40, 1, public.empresa_atual());
    perform public.gerar_faturas_previstas(date_trunc('month', now() at time zone 'America/Sao_Paulo')::date + 20);
    update public.licencas_software set valor_mensal = 250 where id = 'lic-prev-t';
    select valor into v_prox from public.faturas where licenca_id = 'lic-prev-t'
       and competencia = (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date;
    select valor into v_atual from public.faturas where licenca_id = 'lic-prev-t'
       and competencia = date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
    if v_prox is distinct from 250 then raise exception 'prevista do mês que vem: % (esperado 250)', v_prox; end if;
    if v_atual is distinct from 150 then raise exception 'a do mês atual mudou: %', v_atual; end if;
  end $d$$q$);

select harness.rodar('faturas_previstas', 'P2 contrato: prevista futura acompanha o novo valor; manual não muda', 'ok', :'admin', 'authenticated',
  $q$do $d$
  declare v_auto numeric; v_manual numeric; v_forn text;
  begin
    select id into v_forn from public.fornecedores where empresa_id = public.empresa_atual() limit 1;
    if v_forn is null then
      insert into public.fornecedores (id, nome, empresa_id) values ('forn-prev-t', 'Fornecedor teste', public.empresa_atual());
      v_forn := 'forn-prev-t';
    end if;
    perform public.salvar_contrato(jsonb_build_object('id', 'ctr-prev-t', 'fornecedor_id', v_forn, 'tipo', 'suporte', 'descricao', 'Contrato teste',
      'inicio', date_trunc('month', current_date)::date, 'valor', 800, 'periodicidade', 'mensal', 'dia_vencimento', 1), '[]'::jsonb);
    perform public.gerar_faturas_previstas(date_trunc('month', now() at time zone 'America/Sao_Paulo')::date + 20);
    insert into public.faturas (contrato_id, competencia, valor, vencimento, status, origem_geracao, empresa_id)
    values ('ctr-prev-t', (date_trunc('month', current_date) + interval '2 month')::date, 777, current_date + 70, 'a_pagar', 'manual', public.empresa_atual());
    perform public.salvar_contrato(jsonb_build_object('id', 'ctr-prev-t', 'fornecedor_id', v_forn, 'tipo', 'suporte', 'descricao', 'Contrato teste',
      'inicio', date_trunc('month', current_date)::date, 'valor', 900, 'periodicidade', 'mensal', 'dia_vencimento', 1), '[]'::jsonb);
    select valor into v_auto from public.faturas where contrato_id = 'ctr-prev-t' and origem_geracao = 'automatica'
       and competencia = (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date;
    select valor into v_manual from public.faturas where contrato_id = 'ctr-prev-t' and origem_geracao = 'manual';
    if v_auto is distinct from 900 then raise exception 'automática futura: % (esperado 900)', v_auto; end if;
    if v_manual is distinct from 777 then raise exception 'a manual mudou: %', v_manual; end if;
  end $d$$q$);

