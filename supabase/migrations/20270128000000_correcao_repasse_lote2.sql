-- =============================================================================
-- Correção do repasse do Lote 2 (21/12/2026)
-- -----------------------------------------------------------------------------
-- 1) Criar material barrado por RLS: a policy de leitura chamava
--    pode_ler_material(id), que consulta a própria tabela. No INSERT com
--    retorno (insert ... select id, como o front faz), a linha recém-inserida
--    não é visível para a subconsulta no mesmo comando, a policy de leitura
--    reprovava o retorno e o banco devolvia "new row violates row-level
--    security policy". Correção na raiz: a policy de leitura avalia as
--    colunas da própria linha (mesma regra, sem consultar a tabela).
--    pode_ler_material continua para os vínculos, onde o material já existe.
-- 2) Histórico de permissões duplicado: o trigger genérico de histórico
--    (Frente A) e o específico de permissão (Frente B) gravavam a troca de
--    role duas vezes. O genérico passa a ignorar 'role' em colaboradores;
--    quem registra a troca é o específico, com autor_nome.
-- 3) Vínculo artigo→ficha ausente: a ficha lê materiais_vinculos, que só era
--    refeita ao salvar o artigo. Backfill extrai os hrefs internos do
--    conteúdo e cria a linha derivada onde falta (sem duplicar).
-- Reexecutável. Sem esta migration: criar material continua barrado,
-- histórico continua duplicando e vínculo antigo continua fora da ficha.
-- =============================================================================

-- 1) Leitura do material pela própria linha -----------------------------------
drop policy if exists materiais_apoio_ler on public.materiais_apoio;
create policy materiais_apoio_ler on public.materiais_apoio for select to authenticated
  using (empresa_id = public.empresa_atual()
         and (autor_id = auth.uid()
              or public.meu_papel() in ('ti_admin', 'ti_suporte')
              or (publicado and audiencia = 'empresa')));

-- 2) Histórico genérico não duplica a troca de perfil -------------------------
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
    values (v_empresa, tg_table_name, new.id, 'criado',
            case when tg_table_name = 'colaboradores' then to_jsonb(new) - 'role' else to_jsonb(new) end,
            public.meu_colaborador_id());
    return null;
  elsif tg_op = 'DELETE' then
    v_empresa := coalesce(to_jsonb(old) ->> 'empresa_id', public.empresa_atual());
    insert into public.cadastro_eventos (empresa_id, entidade, registro, acao, antes, por)
    values (v_empresa, tg_table_name, old.id, 'excluido',
            case when tg_table_name = 'colaboradores' then to_jsonb(old) - 'role' else to_jsonb(old) end,
            public.meu_colaborador_id());
    return null;
  end if;
  v_antes := '{}'::jsonb;
  v_depois := '{}'::jsonb;
  for v_chave in select jsonb_object_keys(to_jsonb(new)) loop
    -- Troca de perfil de colaborador já é registrada pelo trigger específico
    -- de permissões (com autor_nome); aqui ela duplicaria o histórico.
    if tg_table_name = 'colaboradores' and v_chave = 'role' then
      continue;
    end if;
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

-- 3) Backfill dos vínculos derivados a partir do conteúdo ---------------------
insert into public.materiais_vinculos (material_id, empresa_id, tipo, alvo_id, exibicao)
select distinct m.id, m.empresa_id, v[1], v[2], 'pilula'
  from public.materiais_apoio m
  cross join lateral regexp_matches(m.conteudo::text, 'nexus:(equipamento|colaborador|licenca):([^"]+)', 'g') as v
 where not exists (
   select 1 from public.materiais_vinculos x
    where x.material_id = m.id and x.tipo = v[1] and x.alvo_id = v[2]);
