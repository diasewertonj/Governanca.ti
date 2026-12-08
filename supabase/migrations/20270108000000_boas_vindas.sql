-- 08/12 · Seção 64: boas-vindas no 1º acesso (sem DROP, reexecutável).
-- Data em que o administrador (ou o responsável pela conta) fechou ou concluiu a janela de
-- boas-vindas desta empresa. Vazio (null) = a janela aparece no próximo acesso de quem administra.

alter table public.configuracoes_empresa add column if not exists boas_vindas_em timestamptz;

-- A tabela usa permissão por coluna (sem login só lê nome e logo): libera a nova para quem entrou
grant select (boas_vindas_em) on public.configuracoes_empresa to authenticated;
grant insert (boas_vindas_em) on public.configuracoes_empresa to authenticated;
grant update (boas_vindas_em) on public.configuracoes_empresa to authenticated;