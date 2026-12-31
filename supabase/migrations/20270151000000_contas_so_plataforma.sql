-- =============================================================================
-- 31/12 · A tabela de contas só é lida direto pela plataforma
--
-- A regra antiga liberava a linha inteira da conta a qualquer login de uma empresa dela:
-- pela API, um colaborador comum lia as anotações internas, o preço negociado, o desconto e
-- os contatos do financeiro. As telas do cliente não usam a tabela: recebem só o que podem
-- ver pela função minha_conta(), que continua igual.
--
-- Não altera nenhum dado. Pode rodar mais de uma vez.
-- =============================================================================
drop policy if exists contas_ler on public.contas;
create policy contas_ler on public.contas for select to authenticated
  using ((select public.sou_plataforma()));
