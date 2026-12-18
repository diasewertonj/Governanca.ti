-- =============================================================================
-- 18/12 · Lote 1 (Frente A) — fundir setores homônimos sem perder vínculo
-- -----------------------------------------------------------------------------
-- O código é a identidade única do setor. Antes do alinhamento das boas-vindas
-- com os setores semeados (criar_empresa_inicial), uma empresa nova podia ganhar
-- "Operações/OPE" ao lado do semeado "Operações e Logística/OPS". Esta migration
-- só cria o caminho de fusão; ela NÃO funde nada sozinha.
--
-- fundir_setores(origem, destino): reaponta TODAS as referências ao setor de
-- origem para o de destino (pessoas, ativos, contratos, licenças, linhas,
-- pedidos, faturas, orçamentos, rateios, recebimentos, imobilizado e qualquer
-- tabela futura com FK para departamentos) e apaga o setor de origem.
-- - Só o Administrador da T.I. da empresa dos dois setores; mesma empresa.
-- - Rateio da mesma origem nos dois setores: os percentuais somam no destino
--   (a soma continua <= 100, como a regra do rateio exige).
-- - Idempotente no uso: fundir de novo o mesmo par falha com "setor não
--   encontrado" (a origem já saiu), sem tocar em nada.
-- Reexecutável; sem DROP de dados além do setor de origem fundido a pedido.
-- =============================================================================

create or replace function public.fundir_setores(p_origem text, p_destino text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_origem  public.departamentos%rowtype;
  v_destino public.departamentos%rowtype;
  r         record;
  v_n       bigint;
  v_total   bigint := 0;
  v_detalhe jsonb := '{}'::jsonb;
begin
  if p_origem is null or p_destino is null or p_origem = p_destino then
    raise exception 'Informe dois setores diferentes para fundir.' using errcode = '22023';
  end if;

  select * into v_origem  from public.departamentos d where d.id = p_origem;
  select * into v_destino from public.departamentos d where d.id = p_destino;
  if v_origem.id is null or v_destino.id is null then
    raise exception 'Setor não encontrado (já fundido ou excluído?).' using errcode = '22023';
  end if;
  if v_origem.empresa_id is distinct from v_destino.empresa_id then
    raise exception 'Só dá para fundir setores da mesma empresa.' using errcode = '22023';
  end if;
  if coalesce(public.meu_papel(), '') <> 'ti_admin'
     or public.empresa_atual() is distinct from v_origem.empresa_id then
    raise exception 'Só o Administrador da T.I. da empresa funde setores.' using errcode = '42501';
  end if;

  -- Histórico de cadastro grava a empresa da sessão (mesmo cuidado da migration
  -- de Infraestrutura): aponta para a empresa dos setores durante a fusão.
  perform set_config('app.empresa', v_origem.empresa_id, true);

  -- Rateios: mesma origem nos dois setores soma o percentual no destino antes
  -- do reapontamento genérico (unique origem+setor barraria o update direto).
  update public.rateios d
     set percentual = d.percentual + o.percentual
    from public.rateios o
   where o.departamento_id = p_origem
     and d.departamento_id = p_destino
     and d.origem_tipo = o.origem_tipo
     and d.origem_id = o.origem_id;
  delete from public.rateios o
   where o.departamento_id = p_origem
     and exists (select 1 from public.rateios d
                  where d.departamento_id = p_destino
                    and d.origem_tipo = o.origem_tipo
                    and d.origem_id = o.origem_id);

  -- Reaponta toda coluna com FK para departamentos (descoberta no catálogo,
  -- para nenhuma tabela ficar para trás nem as futuras).
  for r in
    select distinct tc.table_name as tabela, kcu.column_name as coluna
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu
        on kcu.constraint_name = tc.constraint_name
       and kcu.table_schema = tc.table_schema
      join information_schema.constraint_column_usage ccu
        on ccu.constraint_name = tc.constraint_name
       and ccu.table_schema = tc.table_schema
     where tc.constraint_type = 'FOREIGN KEY'
       and tc.table_schema = 'public'
       and ccu.table_name = 'departamentos'
       and tc.table_name <> 'departamentos'
  loop
    execute format('update public.%I set %I = $1 where %I = $2', r.tabela, r.coluna, r.coluna)
      using p_destino, p_origem;
    get diagnostics v_n = row_count;
    if v_n > 0 then
      v_total := v_total + v_n;
      v_detalhe := v_detalhe || jsonb_build_object(r.tabela || '.' || r.coluna, v_n);
    end if;
  end loop;

  -- Responsável do destino continua; se faltava, herda o da origem.
  update public.departamentos
     set responsavel_id = coalesce(responsavel_id, v_origem.responsavel_id),
         descricao = coalesce(nullif(descricao, ''), v_origem.descricao)
   where id = p_destino;

  delete from public.departamentos where id = p_origem;

  return jsonb_build_object(
    'origem', jsonb_build_object('id', v_origem.id, 'nome', v_origem.nome, 'codigo', v_origem.codigo),
    'destino', jsonb_build_object('id', v_destino.id, 'nome', v_destino.nome, 'codigo', v_destino.codigo),
    'vinculos_movidos', v_total,
    'detalhe', v_detalhe
  );
end;
$$;
revoke execute on function public.fundir_setores(text, text) from public, anon;
grant execute on function public.fundir_setores(text, text) to authenticated;
