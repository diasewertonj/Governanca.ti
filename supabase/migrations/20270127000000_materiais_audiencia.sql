-- =============================================================================
-- Lote 2 · Material de apoio: audiência explícita ao publicar.
--
-- - audiencia: 'empresa' (padrão; publicado alcança colaborador, RH, Compras
--   e T.I. da empresa) ou 'ti' (publicado só para a T.I.). Rascunho continua
--   só do autor e da T.I. O autor mantém leitura/edição do próprio material
--   mesmo com audiência 'ti' (senão não conseguiria corrigir nem despublicar);
--   a restrição vale para todas as outras pessoas.
-- - Material existente nasce 'empresa': era assim que ele já era lido, nada
--   muda de visibilidade ao rodar esta migration.
-- - Categoria: as fixas novas (Procedimentos, Acesso e senhas, Equipamentos,
--   Sistemas, Rede e internet) são regra da tela. Categoria antiga fora da
--   lista NÃO é convertida nem bloqueada aqui: continua legível e pode ser
--   recategorizada ao editar. Por isso não há check de categoria no banco.
-- - Vínculos: a leitura passa a seguir a leitura do material. Antes, qualquer
--   pessoa da empresa lia todos os vínculos (inclusive de rascunho e, depois
--   desta frente, de artigo "só T.I."), vazando título do alvo e a existência
--   do artigo. Agora vínculo só aparece para quem pode ler o artigo — é o
--   que permite a ficha (pessoa/equipamento/licença) mostrar os artigos sem
--   furar a audiência.
-- - Publicar vazio é bloqueado também no banco (a tela já bloqueia): trigger
--   só em insert/update, material antigo publicado vazio não é tocado.
-- - Imagem no Storage continua legível por quem tem papel na empresa
--   (20270125040000): o caminho é uuid e sobe antes de o material existir,
--   então não dá para amarrar a policy ao artigo. Quem não pode ler o artigo
--   não recebe o caminho; sem o caminho, não há link assinado.
--
-- Reexecutável. NÃO aplicar em produção sem aprovação do dono.
-- Ordem: o front tolera subir antes (audiência 'empresa' grava sem a coluna;
-- escolher "só a T.I." antes da migration falha com erro claro, sem publicar
-- para a empresa no lugar). Sem esta migration: não existe "só a T.I.",
-- vínculo continua legível por toda a empresa e publicar vazio só é barrado
-- pela tela.
-- =============================================================================

alter table public.materiais_apoio
  add column if not exists audiencia text not null default 'empresa';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'materiais_apoio_audiencia_check'
      and conrelid = 'public.materiais_apoio'::regclass
  ) then
    alter table public.materiais_apoio
      add constraint materiais_apoio_audiencia_check check (audiencia in ('empresa', 'ti'));
  end if;
end $$;

-- Fonte única da regra de leitura (policy do material e dos vínculos usam a
-- mesma função; security definer para não recursar na RLS da própria tabela)
create or replace function public.pode_ler_material(p_material text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.materiais_apoio m
    where m.id = p_material
      and m.empresa_id = public.empresa_atual()
      and (
        m.autor_id = auth.uid()
        or public.meu_papel() in ('ti_admin', 'ti_suporte')
        or (m.publicado and m.audiencia = 'empresa')
      )
  );
$$;
revoke all on function public.pode_ler_material(text) from public, anon;
grant execute on function public.pode_ler_material(text) to authenticated;

drop policy if exists materiais_apoio_ler on public.materiais_apoio;
create policy materiais_apoio_ler on public.materiais_apoio for select to authenticated
  using (public.pode_ler_material(id));

drop policy if exists materiais_vinculos_ler on public.materiais_vinculos;
create policy materiais_vinculos_ler on public.materiais_vinculos for select to authenticated
  using (empresa_id = public.empresa_atual() and public.pode_ler_material(material_id));

-- Publicar vazio: texto não vazio ou imagem contam; bloco vazio, não
create or replace function public.material_tem_conteudo(p_conteudo jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select exists (
    select 1
    from jsonb_path_query(p_conteudo, '$.**') as no
    where (no ->> 'type' = 'image' and coalesce(no -> 'attrs' ->> 'caminho', no -> 'attrs' ->> 'src') is not null)
       or (no ->> 'type' = 'text' and btrim(coalesce(no ->> 'text', '')) <> '')
  );
$$;

create or replace function public.bloquear_publicar_material_vazio()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.publicado and not public.material_tem_conteudo(new.conteudo) then
    raise exception 'Não dá para publicar um material vazio. Escreva o passo a passo ou salve como rascunho.';
  end if;
  return new;
end;
$$;

drop trigger if exists materiais_apoio_publicar_vazio on public.materiais_apoio;
create trigger materiais_apoio_publicar_vazio
  before insert or update on public.materiais_apoio
  for each row execute function public.bloquear_publicar_material_vazio();

-- Ficha mostra os artigos do alvo; lista filtra por audiência/publicado
create index if not exists materiais_vinculos_alvo_idx
  on public.materiais_vinculos(empresa_id, tipo, alvo_id);
create index if not exists materiais_apoio_audiencia_idx
  on public.materiais_apoio(empresa_id, publicado, audiencia);

comment on column public.materiais_apoio.audiencia is 'Quem alcança o material publicado: empresa (padrão) ou ti (só a T.I.). Rascunho é só do autor e da T.I.';
