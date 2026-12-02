-- =============================================================================
-- Seção 42 · Custos da T.I.: o Nexus não controla pagamento.
-- Compras só consulta os gastos (faturas): não lança, não altera, não paga, não
-- exclui. As funções do sistema (security definer, como registrar_compra_pedido e o
-- recebimento com conferência) continuam gravando normalmente, porque rodam com o
-- dono da função e não como "authenticated".
-- Nada é apagado: tabelas, colunas e funções ficam. Idempotente e sem DROP.
-- =============================================================================

create or replace function public.faturas_compras_so_consulta()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.meu_papel() = 'compras'
     and current_user = 'authenticated'
     and coalesce(current_setting('app.via_funcao', true), '') <> '1' then
    raise exception 'Compras consulta os gastos; quem lança e corrige gasto é a T.I.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function public.faturas_compras_so_consulta() from public, anon, authenticated;

create or replace trigger trg_faturas_compras_so_consulta
  before insert or update or delete on public.faturas
  for each row execute function public.faturas_compras_so_consulta();

comment on function public.faturas_compras_so_consulta() is
  'Seção 42: Compras só consulta os gastos. Gravação só pelas funções do sistema (pedido de compra e recebimento).';
