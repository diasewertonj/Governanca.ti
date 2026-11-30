-- Software: preço por assento ou valor fechado
-- preco_por_assento = true: o total (valor_mensal) = valor_assento × assentos e acompanha o ajuste de assentos
-- false (padrão, inclusive os já cadastrados): valor fechado do plano, não muda com os assentos
alter table public.licencas_software
  add column if not exists preco_por_assento boolean not null default false,
  add column if not exists valor_assento numeric(12,2);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_licenca_valor_assento') then
    alter table public.licencas_software
      add constraint chk_licenca_valor_assento check (valor_assento is null or valor_assento >= 0);
  end if;
end $$;
