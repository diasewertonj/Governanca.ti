-- 08/12 · Padrão da tag de patrimônio por empresa (sem DROP, reexecutável).
-- Formato: {"prefixo": "PAT-", "digitos": 4, "porTipo": [{"tipo": "Notebook", "prefixo": "NB-", "digitos": 4}]}
-- Vazio (null) = regra antiga: a próxima tag segue a maior já usada + 1.
-- O nome da máquina e a numeração do kit não precisam de banco (ficam no próprio ativo).

alter table public.configuracoes_empresa add column if not exists padrao_tag jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_config_padrao_tag') then
    alter table public.configuracoes_empresa add constraint chk_config_padrao_tag
      check (padrao_tag is null or (jsonb_typeof(padrao_tag) = 'object' and jsonb_typeof(padrao_tag -> 'prefixo') = 'string'));
  end if;
end $$;

-- A tabela usa permissão por coluna (sem login só lê nome e logo): libera a nova para quem entrou
grant select (padrao_tag) on public.configuracoes_empresa to authenticated;
grant insert (padrao_tag) on public.configuracoes_empresa to authenticated;
grant update (padrao_tag) on public.configuracoes_empresa to authenticated;
