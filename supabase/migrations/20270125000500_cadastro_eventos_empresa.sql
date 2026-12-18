-- =============================================================================
-- Lote 1 · Histórico de alterações grava a empresa do registro
-- -----------------------------------------------------------------------------
-- Problema (visto ao rodar o SQL do Lote 1 em produção, 18/12/2026):
-- registrar_cadastro_evento() inseria em cadastro_eventos sem empresa_id,
-- confiando no default empresa_atual(). Na tela funciona, porque há login e
-- empresa ativa. Fora de sessão (migration, rotina do sistema) com mais de
-- uma empresa no banco, empresa_atual() é null e o insert viola o NOT NULL
-- de cadastro_eventos.empresa_id (erro 23502) — foi o que derrubou o
-- tratamento de contratos duplicados da migration seguinte
-- (20270125010000_contratos_numero_unico), que altera contratos sem login.
-- Com uma empresa só o default mascarava o defeito (empresa_atual() devolve
-- a única empresa), por isso a suíte de banco não pegou.
--
-- Correção na raiz: o evento pertence à empresa DO REGISTRO alterado
-- (new.empresa_id no insert/update, old.empresa_id no delete), não à empresa
-- da sessão de quem alterou. empresa_atual() fica só como reserva para uma
-- tabela futura sem empresa_id. Auditoria preservada: antes/depois e autor
-- continuam gravados; fora de sessão, "por" fica null (foi o sistema).
--
-- Ordem: antes de 20270125010000 (contratos). Reexecutável: só recria a
-- função do trigger existente; nenhum dado é tocado.
-- =============================================================================

create or replace function public.registrar_cadastro_evento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes   jsonb;
  v_depois  jsonb;
  v_chave   text;
  v_empresa text;
begin
  if tg_op = 'INSERT' then
    v_empresa := coalesce(to_jsonb(new) ->> 'empresa_id', public.empresa_atual());
    insert into public.cadastro_eventos (empresa_id, entidade, registro, acao, depois, por)
    values (v_empresa, tg_table_name, new.id, 'criado', to_jsonb(new), public.meu_colaborador_id());
    return null;
  elsif tg_op = 'DELETE' then
    v_empresa := coalesce(to_jsonb(old) ->> 'empresa_id', public.empresa_atual());
    insert into public.cadastro_eventos (empresa_id, entidade, registro, acao, antes, por)
    values (v_empresa, tg_table_name, old.id, 'excluido', to_jsonb(old), public.meu_colaborador_id());
    return null;
  end if;
  -- Só os campos que mudaram
  v_antes := '{}'::jsonb;
  v_depois := '{}'::jsonb;
  for v_chave in select jsonb_object_keys(to_jsonb(new)) loop
    if to_jsonb(new) -> v_chave is distinct from to_jsonb(old) -> v_chave then
      v_antes := v_antes || jsonb_build_object(v_chave, to_jsonb(old) -> v_chave);
      v_depois := v_depois || jsonb_build_object(v_chave, to_jsonb(new) -> v_chave);
    end if;
  end loop;
  if v_depois <> '{}'::jsonb then
    v_empresa := coalesce(to_jsonb(new) ->> 'empresa_id', public.empresa_atual());
    insert into public.cadastro_eventos (empresa_id, entidade, registro, acao, antes, depois, por)
    values (v_empresa, tg_table_name, new.id, 'alterado', v_antes, v_depois, public.meu_colaborador_id());
  end if;
  return null;
end;
$$;
revoke all on function public.registrar_cadastro_evento() from public, anon, authenticated;
