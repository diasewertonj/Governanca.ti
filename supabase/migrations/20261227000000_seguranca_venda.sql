-- Segurança para a venda (seção 46). Idempotente; não apaga tabela nem coluna.
--
-- 1) mensagem_so_leitura só faz sentido com login: tira de anon/public.
--    empresa_atual, documento_da_empresa e pastas_documento CONTINUAM executáveis por anon
--    porque as policies de RLS (role public) e do Storage as chamam; sem login e com mais de
--    uma empresa elas devolvem nulo/falso, então nada vaza (coberto em zzzzzzzz_seguranca_venda.sql).
revoke execute on function public.mensagem_so_leitura() from public, anon;
grant execute on function public.mensagem_so_leitura() to authenticated;

-- 2) Tabelas só usadas por RPC (RLS ligado e sem policy): garante que anon não tenha nem o grant.
revoke all on table public.avisos_assinatura, public.cadastros_site, public.contadores,
  public.pagamentos_conta, public.pedidos_assinatura, public.plataforma_eventos from anon;
