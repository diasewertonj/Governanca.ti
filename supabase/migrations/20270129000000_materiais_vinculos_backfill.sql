-- =============================================================================
-- Material de apoio · backfill dos vínculos derivados, relido das marks
-- -----------------------------------------------------------------------------
-- Investigação (21/12/2026): desde a primeira versão do módulo, o vínculo
-- interno só existiu de um jeito — mark de link no JSON do conteúdo com
-- href "nexus:<tipo>:<id>" (equipamento/colaborador/licenca). Não há campo
-- separado em materiais_apoio; materiais_vinculos é a linha derivada que o
-- front refaz a cada salvar e que a ficha lê no sentido inverso.
--
-- O backfill da correção do Lote 2 (20270128000000) já cobria esse href, mas
-- por regex sobre o texto do JSON: casava também "nexus:..." escrito como
-- texto solto (sem mark) e gravava exibicao sempre 'pilula', sem rótulo.
-- Artigo criado por SQL/seed depois daquele backfill (sem passar pelo
-- salvar do front) continua sem a linha derivada e fora da ficha.
--
-- Esta migration relê só as marks de link do conteúdo — a mesma fonte que o
-- front usa (extrairVinculos) — com a regra única de exibição (pílula só
-- para vínculo interno; 'simples' guardado continua simples) e cria a linha
-- derivada onde falta. Texto sem href NÃO vira vínculo: artigo antigo que
-- só menciona o equipamento no texto é dado a revincular na tela (Vincular),
-- nunca vínculo inventado aqui.
--
-- Reexecutável: rodar de novo não duplica nem sobrescreve linha existente.
-- Sem esta migration: artigo com href no conteúdo mas sem linha em
-- materiais_vinculos continua fora da ficha do alvo.
-- =============================================================================

create or replace function public.backfill_materiais_vinculos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inseridos integer;
begin
  with extraidos as (
    select distinct on (m.id, v.tipo, v.alvo_id)
      m.id as material_id,
      m.empresa_id,
      v.tipo,
      v.alvo_id,
      v.rotulo,
      v.exibicao
    from public.materiais_apoio m
    cross join lateral jsonb_path_query(m.conteudo, '$.**') as no
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(no -> 'marks') = 'array' then no -> 'marks' else '[]'::jsonb end
    ) as marca
    cross join lateral (
      select
        split_part(marca -> 'attrs' ->> 'href', ':', 2) as tipo,
        substr(marca -> 'attrs' ->> 'href',
               length(split_part(marca -> 'attrs' ->> 'href', ':', 2)) + 8) as alvo_id,
        nullif(left(btrim(coalesce(no ->> 'text', '')), 200), '') as rotulo,
        case when marca -> 'attrs' ->> 'exibicao' = 'simples' then 'simples' else 'pilula' end as exibicao
    ) v
    where marca ->> 'type' = 'link'
      and marca -> 'attrs' ->> 'href' ~ '^nexus:(equipamento|colaborador|licenca):.+'
      and v.alvo_id <> ''
    order by m.id, v.tipo, v.alvo_id, v.exibicao
  )
  insert into public.materiais_vinculos (material_id, empresa_id, tipo, alvo_id, rotulo, exibicao)
  select e.material_id, e.empresa_id, e.tipo, e.alvo_id, e.rotulo, e.exibicao
    from extraidos e
   where not exists (
     select 1 from public.materiais_vinculos x
      where x.material_id = e.material_id and x.tipo = e.tipo and x.alvo_id = e.alvo_id);
  get diagnostics v_inseridos = row_count;
  return v_inseridos;
end;
$$;
revoke all on function public.backfill_materiais_vinculos() from public, anon, authenticated;

select public.backfill_materiais_vinculos() as vinculos_criados;
