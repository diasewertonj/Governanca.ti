-- =============================================================================
-- Lote 2 · Frente A — onboarding + importação em lote
-- -----------------------------------------------------------------------------
-- 1) configuracoes_empresa.configuracao_inicial_base: itens do cartão
--    "Configuração inicial" que já estavam feitos quando o administrador viu
--    o cartão pela primeira vez (nascidos prontos: setores semeados, termos
--    do modelo, dados vindos do cadastro). Eles saem da conta N de M para o
--    checklist não inflar. Null = ainda não fotografado.
-- 2) Auditoria de quem cadastrou/importou pessoa e equipamento: o padrão de
--    histórico (cadastro_eventos + registrar_cadastro_evento) já existia para
--    licenças, fornecedores, contratos etc., mas não cobria colaboradores nem
--    ativos. Estende o mesmo trigger às duas tabelas: quem importou (ou
--    cadastrou à mão) fica em cadastro_eventos.por, com a empresa DO REGISTRO
--    (correção do Lote 1, vale com várias empresas e sem sessão). A leitura
--    continua só da T.I. (policy cadastro_eventos_ler); o BitLocker não entra
--    porque mora em ativos_segredos, fora da linha de ativos.
--
-- Sem este SQL nada quebra: o front lê a base em consulta à parte (ausente =
-- conta como antes) e só grava quando a coluna existe; a importação funciona
-- igual, só sem o registro de quem importou. Reexecutável, sem DROP.
-- =============================================================================

alter table public.configuracoes_empresa add column if not exists configuracao_inicial_base jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_config_base_inicial') then
    alter table public.configuracoes_empresa add constraint chk_config_base_inicial
      check (configuracao_inicial_base is null or jsonb_typeof(configuracao_inicial_base) = 'array');
  end if;
end $$;

-- A tabela usa permissão por coluna (sem login só lê nome e logo): libera a nova para quem entrou
grant select (configuracao_inicial_base) on public.configuracoes_empresa to authenticated;
grant insert (configuracao_inicial_base) on public.configuracoes_empresa to authenticated;
grant update (configuracao_inicial_base) on public.configuracoes_empresa to authenticated;

-- Mesmo trigger de histórico das outras tabelas de cadastro
create or replace trigger trg_colaboradores_historico
  after insert or update or delete on public.colaboradores
  for each row execute function public.registrar_cadastro_evento();

create or replace trigger trg_ativos_historico
  after insert or update or delete on public.ativos
  for each row execute function public.registrar_cadastro_evento();
