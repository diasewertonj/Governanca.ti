\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'

-- A2-03: preço por assento acompanha o total; valor fechado não ganha preço por assento.
select harness.rodar('valor_assento', 'V1 renovar (novo total) atualiza o assento; o ajuste com valor próprio também', 'ok', :'admin', 'authenticated',
  $q$do $d$
  declare v numeric;
  begin
    insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, preco_por_assento, valor_assento, data_renovacao, empresa_id)
    values ('lic-va-t', 'Assento teste', 'MS', 10, 1000, 'propria', true, 100, current_date + 400, public.empresa_atual());
    update public.licencas_software set valor_mensal = 1200 where id = 'lic-va-t';
    select valor_assento into v from public.licencas_software where id = 'lic-va-t';
    if v is distinct from 120 then raise exception 'após renovar: % (esperado 120)', v; end if;
    perform public.ajustar_assentos_licenca('lic-va-t', 11, 1320, 'Mais um assento');
    select valor_assento into v from public.licencas_software where id = 'lic-va-t';
    if v is distinct from 120 then raise exception 'ajuste pelo preço: % (esperado 120)', v; end if;
    perform public.ajustar_assentos_licenca('lic-va-t', 12, 1500, 'Preço renegociado');
    select valor_assento into v from public.licencas_software where id = 'lic-va-t';
    if v is distinct from 125 then raise exception 'ajuste com outro total: % (esperado 125)', v; end if;
  end $d$$q$);

select harness.rodar('valor_assento', 'V2 valor do assento informado vale; valor fechado não muda', 'ok', :'admin', 'authenticated',
  $q$do $d$
  begin
    insert into public.licencas_software (id, nome, fornecedor, assentos_totais, valor_mensal, forma_cobranca, preco_por_assento, valor_assento, data_renovacao, empresa_id)
    values ('lic-va-u', 'Assento informado', 'MS', 3, 300, 'propria', true, 100, current_date + 400, public.empresa_atual()),
           ('lic-va-f', 'Valor fechado', 'MS', 3, 300, 'propria', false, null, current_date + 400, public.empresa_atual());
    update public.licencas_software set valor_mensal = 1000, valor_assento = 333.33 where id = 'lic-va-u';
    update public.licencas_software set valor_mensal = 900 where id = 'lic-va-f';
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-u' and valor_assento = 333.33$s$, 1);
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lic-va-f' and valor_assento is null$s$, 1);
  end $d$$q$);
