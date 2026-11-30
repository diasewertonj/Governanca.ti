-- Notificações em tempo real: as tabelas que geram avisos entram na publicação do Realtime
-- do Supabase. Cada pessoa só recebe as mudanças que a RLS já deixa ela ver.
do $$
declare
  v_t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return; -- ambiente sem Realtime (ex.: testes locais)
  end if;
  foreach v_t in array array['chamados', 'chamado_mensagens', 'termos_responsabilidade', 'pedidos_compra'] loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_t);
    end if;
  end loop;
end $$;
