-- =============================================================================
-- Material de apoio: documentos passo a passo, editáveis pelo autor e pela T.I.
-- Idempotente e sem DROP. NÃO aplicar em produção sem aprovação do dono.
-- Conteúdo fica em JSON (editor Tiptap). Vínculos guardam só o id do alvo;
-- o nome é lido ao abrir. Nada é apagado: materiais são arquivados.
-- =============================================================================

create table if not exists public.materiais_apoio (
  id              text primary key default gen_random_uuid()::text,
  empresa_id      text not null references public.empresas(id),
  titulo          text not null check (char_length(titulo) between 1 and 200),
  categoria       text not null default 'Equipamentos',
  conteudo        jsonb not null default '{"type":"doc","content":[]}'::jsonb,
  autor_id        uuid not null default auth.uid(),
  publicado       boolean not null default false,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  arquivado_em    timestamptz
);

create table if not exists public.materiais_vinculos (
  id           text primary key default gen_random_uuid()::text,
  material_id  text not null references public.materiais_apoio(id) on delete cascade,
  empresa_id   text not null references public.empresas(id),
  tipo         text not null check (tipo in ('equipamento', 'colaborador', 'licenca', 'link')),
  alvo_id      text,
  url          text,
  rotulo       text check (char_length(rotulo) <= 200),
  exibicao     text not null default 'cartao' check (exibicao in ('cartao', 'simples', 'pilula')),
  constraint vinculo_alvo_ou_url check (
    (tipo = 'link' and url is not null and alvo_id is null)
    or (tipo <> 'link' and alvo_id is not null and url is null))
);

create index if not exists materiais_apoio_empresa_idx on public.materiais_apoio(empresa_id, arquivado_em);
create index if not exists materiais_vinculos_material_idx on public.materiais_vinculos(material_id);

-- Quem pode editar: autor do material ou responsável de T.I. (ti_admin / ti_suporte) da mesma empresa.
create or replace function public.pode_editar_material(p_material text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.materiais_apoio m
    where m.id = p_material
      and m.empresa_id = public.empresa_atual()
      and (m.autor_id = auth.uid() or public.meu_papel() in ('ti_admin', 'ti_suporte'))
  );
$$;
revoke all on function public.pode_editar_material(text) from public, anon;
grant execute on function public.pode_editar_material(text) to authenticated;

alter table public.materiais_apoio enable row level security;
alter table public.materiais_vinculos enable row level security;

drop policy if exists materiais_apoio_ler on public.materiais_apoio;
create policy materiais_apoio_ler on public.materiais_apoio for select to authenticated
  using (empresa_id = public.empresa_atual()
         and (publicado or autor_id = auth.uid() or public.meu_papel() in ('ti_admin', 'ti_suporte')));

drop policy if exists materiais_apoio_criar on public.materiais_apoio;
create policy materiais_apoio_criar on public.materiais_apoio for insert to authenticated
  with check (empresa_id = public.empresa_atual() and autor_id = auth.uid());

drop policy if exists materiais_apoio_editar on public.materiais_apoio;
create policy materiais_apoio_editar on public.materiais_apoio for update to authenticated
  using (public.pode_editar_material(id))
  with check (public.pode_editar_material(id) and empresa_id = public.empresa_atual());

drop policy if exists materiais_vinculos_ler on public.materiais_vinculos;
create policy materiais_vinculos_ler on public.materiais_vinculos for select to authenticated
  using (empresa_id = public.empresa_atual());

drop policy if exists materiais_vinculos_escrever on public.materiais_vinculos;
create policy materiais_vinculos_escrever on public.materiais_vinculos for all to authenticated
  using (public.pode_editar_material(material_id))
  with check (public.pode_editar_material(material_id) and empresa_id = public.empresa_atual());

grant select, insert, update on public.materiais_apoio to authenticated;
grant select, insert, update, delete on public.materiais_vinculos to authenticated;

comment on table public.materiais_apoio is 'Material de apoio (passo a passo). Edição: autor ou T.I. Arquivar em vez de apagar.';
comment on table public.materiais_vinculos is 'Vínculos de um material com equipamento, colaborador, licença ou link externo.';
