-- Revisão área 2 · A2-03: no preço por assento, o valor do assento acompanha o total.
-- Sem isso, mudar o total (renovação, importação, ajuste com valor próprio) deixava o preço velho,
-- e o recebimento de compra (valor_assento x assentos) derrubava o total de volta.
-- Só age quando o total mudou e quem gravou não informou um novo valor do assento.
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
  return new;
end;
$$;
revoke all on function public.acertar_valor_assento() from public, anon, authenticated;

create or replace trigger trg_licenca_valor_assento
  before update on public.licencas_software
  for each row execute function public.acertar_valor_assento();
