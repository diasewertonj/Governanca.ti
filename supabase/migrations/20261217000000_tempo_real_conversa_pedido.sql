-- Conversa do pedido de compra ao vivo: pedido_mensagens entra no Realtime
-- (a RLS continua valendo: cada pessoa só recebe as mensagens que já pode ler)
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return; -- ambiente sem Realtime (ex.: testes locais)
  end if;
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pedido_mensagens'
  ) then
    alter publication supabase_realtime add table public.pedido_mensagens;
  end if;
end $$;
