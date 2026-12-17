-- =============================================================================
-- 09/12 · Imobilizado (móveis e equipamentos que não são de T.I.) e locais compartilhados
-- -----------------------------------------------------------------------------
-- 1. pode_imobilizado(): Compras ou o dono da conta (responsável). T.I., RH e colaborador não.
-- 2. locais: lista de locais por empresa, ligada a uma unidade (ex.: Matriz › Sala 2), usada
--    pelo Imobilizado e pelos equipamentos de T.I. Importa os textos de ativos.localizacao_fisica
--    (distintos por empresa/unidade) e liga cada equipamento ao seu local (ativos.local_id; o
--    nome continua em localizacao_fisica, para relatórios e exportação).
-- 3. imobilizados (tag IMB-0001 por empresa, nota fiscal opcional, vida útil, baixa) e
--    imobilizado_config (padrão da tag do Imobilizado, separado do padrão da T.I.).
-- 4. Funções: listar_locais, criar_local, ativos_contabeis (Compras e dono leem os dados de
--    compra, depreciação e baixa dos equipamentos de T.I., sem gravar e sem dados sensíveis).
-- 5. Arquivos: pasta imobilizado/ só para Compras e o dono (a T.I. deixa de ler/excluir ali);
--    Compras e o dono leem a NF anexada aos equipamentos de T.I.; o bucket aceita XML (NF-e).
-- O Inventário físico saiu do menu; as tabelas inventarios_fisicos/inventario_itens ficam.
-- Reexecutável; sem DROP de dados.
-- =============================================================================

-- 1) Quem cuida do Imobilizado ------------------------------------------------------------------
create or replace function public.pode_imobilizado()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and public.meu_papel() is not null
     and (public.meu_papel() = 'compras' or public.eh_dono_da_empresa(auth.uid(), public.empresa_atual()))
$$;
revoke execute on function public.pode_imobilizado() from public, anon;
grant execute on function public.pode_imobilizado() to authenticated, service_role;

-- 2) Locais compartilhados ------------------------------------------------------------------------
create table if not exists public.locais (
  id          text primary key default gen_random_uuid()::text,
  empresa_id  text not null default public.empresa_atual() references public.empresas (id),
  unidade_id  text references public.unidades (id) on delete set null,
  nome        text not null check (btrim(nome) <> '' and length(nome) <= 120),
  ativo       boolean not null default true,
  criado_por  text references public.colaboradores (id) on delete set null,
  criado_em   timestamptz not null default now()
);
-- Sem unidade o nome não é travado pelo índice (apagar as unidades não pode falhar); criar_local() não repete
create unique index if not exists uq_locais_nome on public.locais (empresa_id, unidade_id, lower(btrim(nome)));
create index if not exists idx_locais_empresa on public.locais (empresa_id);

alter table public.ativos add column if not exists local_id text references public.locais (id) on delete set null;
create index if not exists idx_ativos_local on public.ativos (local_id) where local_id is not null;

-- 3) Imobilizado ----------------------------------------------------------------------------------
create table if not exists public.imobilizados (
  id                text primary key default gen_random_uuid()::text,
  empresa_id        text not null default public.empresa_atual() references public.empresas (id),
  tag               text not null check (btrim(tag) <> ''),
  descricao         text not null check (btrim(descricao) <> ''),
  tipo              text not null check (tipo in ('moveis', 'maquinas', 'laboratorio', 'outros')),
  fabricante        text,
  local_id          text not null references public.locais (id),
  setor_id          text references public.departamentos (id) on delete set null,
  estado            text not null default 'bom' check (estado in ('bom', 'regular', 'ruim')),
  situacao          text not null default 'em_uso' check (situacao in ('em_uso', 'guardado', 'baixado')),
  observacao        text,
  fotos             jsonb not null default '[]'::jsonb,
  -- Nota fiscal (opcional): sem valor = sem NF, não deprecia
  valor_unitario    numeric(14,2) check (valor_unitario is null or valor_unitario >= 0),
  data_compra       date,
  fornecedor_id     text references public.fornecedores (id) on delete set null,
  fornecedor_nome   text,
  numero_nf         text,
  chave_acesso      text check (chave_acesso is null or chave_acesso ~ '^[0-9]{44}$'),
  garantia_ate      date,
  anexo_caminho     text,
  anexo_nome        text,
  vida_util_anos    integer not null default 10 check (vida_util_anos between 1 and 100),
  lote_id           text,
  -- Baixa (mesmos motivos e destinos da baixa dos equipamentos de T.I.)
  baixa_data        date,
  baixa_motivo      text check (baixa_motivo is null or baixa_motivo in ('obsoleto', 'defeito', 'perda', 'roubo_furto', 'sinistro', 'devolucao_locadora', 'outro')),
  baixa_destino     text check (baixa_destino is null or baixa_destino in ('doacao', 'venda', 'descarte', 'reciclagem', 'devolucao_locadora', 'nao_se_aplica')),
  baixa_valor_venda numeric(14,2) check (baixa_valor_venda is null or baixa_valor_venda >= 0),
  baixa_observacao  text,
  baixa_por         text references public.colaboradores (id) on delete set null,
  baixa_em          timestamptz,
  criado_por        text references public.colaboradores (id) on delete set null,
  criado_em         timestamptz not null default now()
);
create unique index if not exists uq_imobilizados_tag on public.imobilizados (empresa_id, lower(btrim(tag)));
create index if not exists idx_imobilizados_empresa on public.imobilizados (empresa_id);
create index if not exists idx_imobilizados_local on public.imobilizados (local_id);
create index if not exists idx_imobilizados_lote on public.imobilizados (lote_id) where lote_id is not null;

create table if not exists public.imobilizado_config (
  empresa_id    text primary key default public.empresa_atual() references public.empresas (id),
  prefixo       text not null default 'IMB-' check (btrim(prefixo) <> '' and length(prefixo) <= 12),
  digitos       integer not null default 4 check (digitos between 1 and 8),
  atualizado_em timestamptz not null default now()
);

-- 4) Regras de gravação -----------------------------------------------------------------------------
-- Local (e setor/fornecedor do imobilizado) sempre da mesma empresa do registro
create or replace function public.conferir_local_empresa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.local_id is not null
     and (tg_op = 'INSERT' or new.local_id is distinct from old.local_id)
     and not exists (select 1 from public.locais l where l.id = new.local_id and l.empresa_id = new.empresa_id) then
    raise exception 'Local não encontrado nesta empresa' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.conferir_local_empresa() from public, anon, authenticated;

drop trigger if exists trg_ativos_local_empresa on public.ativos;
create trigger trg_ativos_local_empresa
  before insert or update of local_id on public.ativos
  for each row execute function public.conferir_local_empresa();

create or replace function public.proteger_imobilizado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.local_id is distinct from (case when tg_op = 'UPDATE' then old.local_id end)
     and not exists (select 1 from public.locais l where l.id = new.local_id and l.empresa_id = new.empresa_id) then
    raise exception 'Local não encontrado nesta empresa' using errcode = '23514';
  end if;
  if new.setor_id is not null and new.setor_id is distinct from (case when tg_op = 'UPDATE' then old.setor_id end)
     and not exists (select 1 from public.departamentos d where d.id = new.setor_id and d.empresa_id = new.empresa_id) then
    raise exception 'Setor não encontrado nesta empresa' using errcode = '23514';
  end if;
  if new.fornecedor_id is not null and new.fornecedor_id is distinct from (case when tg_op = 'UPDATE' then old.fornecedor_id end)
     and not exists (select 1 from public.fornecedores f where f.id = new.fornecedor_id and f.empresa_id = new.empresa_id) then
    raise exception 'Fornecedor não encontrado nesta empresa' using errcode = '23514';
  end if;
  new.tag := btrim(new.tag);
  new.descricao := btrim(new.descricao);
  if new.valor_unitario = 0 then
    new.valor_unitario := null;
  end if;
  -- Baixa: quem e quando são do banco; sair de "baixado" (estorno) limpa a baixa
  if new.situacao = 'baixado' then
    if tg_op = 'INSERT' then
      raise exception 'Cadastre o item e depois registre a baixa' using errcode = '23514';
    end if;
    if new.baixa_data is null or new.baixa_motivo is null or new.baixa_destino is null then
      raise exception 'Informe a data, o motivo e o destino da baixa' using errcode = '23514';
    end if;
    if new.baixa_destino <> 'venda' then
      new.baixa_valor_venda := null;
    end if;
    if old.situacao <> 'baixado' then
      new.baixa_por := public.meu_colaborador_id();
      new.baixa_em := now();
    else
      new.baixa_por := old.baixa_por;
      new.baixa_em := old.baixa_em;
    end if;
  else
    new.baixa_data := null;
    new.baixa_motivo := null;
    new.baixa_destino := null;
    new.baixa_valor_venda := null;
    new.baixa_observacao := null;
    new.baixa_por := null;
    new.baixa_em := null;
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_imobilizado() from public, anon, authenticated;

drop trigger if exists trg_imobilizados_proteger on public.imobilizados;
create trigger trg_imobilizados_proteger
  before insert or update on public.imobilizados
  for each row execute function public.proteger_imobilizado();

do $$
declare t text;
begin
  foreach t in array array['locais', 'imobilizados'] loop
    execute format('create or replace trigger %I before insert or update on public.%I for each row execute function public.carimbar_criacao()',
                   'trg_' || t || '_carimbar', t);
  end loop;
end $$;

-- 5) RLS: isolamento por empresa (como as outras tabelas) + quem pode ------------------------------
do $$
declare t text;
begin
  foreach t in array array['locais', 'imobilizados', 'imobilizado_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('drop policy if exists empresa_isolamento on public.%I', t);
    execute format('create policy empresa_isolamento on public.%I as restrictive for all to public '
                   'using (empresa_id = (select public.empresa_atual())) '
                   'with check (empresa_id = (select public.empresa_atual()))', t);
    execute format('drop trigger if exists aa_guarda_empresa on public.%I', t);
    execute format('create trigger aa_guarda_empresa before insert or update or delete on public.%I '
                   'for each row execute function public.guardar_empresa_linha()', t);
  end loop;
end $$;

-- locais: leem a T.I. e quem cuida do Imobilizado; criar/reativar só por criar_local()
grant select on public.locais to authenticated;
drop policy if exists locais_ler on public.locais;
create policy locais_ler on public.locais for select to authenticated
  using (coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte') or public.pode_imobilizado());

-- imobilizados: Compras e o dono leem, cadastram e alteram; ninguém exclui (sai por baixa)
grant select, insert, update on public.imobilizados to authenticated;
drop policy if exists imobilizados_ler on public.imobilizados;
create policy imobilizados_ler on public.imobilizados for select to authenticated using (public.pode_imobilizado());
drop policy if exists imobilizados_inserir on public.imobilizados;
create policy imobilizados_inserir on public.imobilizados for insert to authenticated with check (public.pode_imobilizado());
drop policy if exists imobilizados_alterar on public.imobilizados;
create policy imobilizados_alterar on public.imobilizados for update to authenticated
  using (public.pode_imobilizado()) with check (public.pode_imobilizado());

grant select, insert, update on public.imobilizado_config to authenticated;
drop policy if exists imobilizado_config_ler on public.imobilizado_config;
create policy imobilizado_config_ler on public.imobilizado_config for select to authenticated using (public.pode_imobilizado());
drop policy if exists imobilizado_config_inserir on public.imobilizado_config;
create policy imobilizado_config_inserir on public.imobilizado_config for insert to authenticated with check (public.pode_imobilizado());
drop policy if exists imobilizado_config_alterar on public.imobilizado_config;
create policy imobilizado_config_alterar on public.imobilizado_config for update to authenticated
  using (public.pode_imobilizado()) with check (public.pode_imobilizado());

-- 6) Importa os locais que já existem nos equipamentos (sem perder nada) -------------------------
-- O texto "Home Office / Em posse de <pessoa>" é gerado na entrega e não é um local: fica só no equipamento.
insert into public.locais (empresa_id, unidade_id, nome)
select distinct on (a.empresa_id, coalesce(a.unidade_id, ''), lower(btrim(a.localizacao_fisica)))
       a.empresa_id, a.unidade_id, left(btrim(a.localizacao_fisica), 120)
  from public.ativos a
 where btrim(coalesce(a.localizacao_fisica, '')) <> ''
   and a.localizacao_fisica not ilike 'Home Office / Em posse de %'
   and not exists (select 1 from public.locais l
                    where l.empresa_id = a.empresa_id
                      and coalesce(l.unidade_id, '') = coalesce(a.unidade_id, '')
                      and lower(btrim(l.nome)) = lower(left(btrim(a.localizacao_fisica), 120)))
 order by a.empresa_id, coalesce(a.unidade_id, ''), lower(btrim(a.localizacao_fisica)), btrim(a.localizacao_fisica)
on conflict do nothing;

do $$
begin
  -- Equipamento baixado também ganha o local (a regra da baixa só libera esta atualização)
  perform set_config('app.operacao_baixa', 'sim', true);
  update public.ativos a
     set local_id = l.id
    from public.locais l
   where a.local_id is null
     and l.empresa_id = a.empresa_id
     and coalesce(l.unidade_id, '') = coalesce(a.unidade_id, '')
     and lower(btrim(l.nome)) = lower(left(btrim(a.localizacao_fisica), 120));
  perform set_config('app.operacao_baixa', '', true);
end $$;

-- 7) Funções ------------------------------------------------------------------------------------------
-- Locais da empresa com o nome da unidade (Compras e o dono não leem a tabela de unidades)
create or replace function public.listar_locais()
returns table (id text, nome text, unidade_id text, unidade_nome text, ativo boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte') or public.pode_imobilizado()) then
    raise exception 'Sem permissão para ver os locais' using errcode = '42501';
  end if;
  return query
    select l.id, l.nome, l.unidade_id, u.nome, l.ativo
      from public.locais l
      left join public.unidades u on u.id = l.unidade_id
     where l.empresa_id = public.empresa_atual()
     order by u.nome nulls first, l.nome;
end;
$$;
revoke execute on function public.listar_locais() from public, anon;
grant execute on function public.listar_locais() to authenticated;

-- Unidades para escolher ao criar um local (só id e nome)
create or replace function public.unidades_para_locais()
returns table (id text, nome text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte') or public.pode_imobilizado()) then
    raise exception 'Sem permissão para ver as unidades' using errcode = '42501';
  end if;
  return query
    select u.id, u.nome from public.unidades u
     where u.empresa_id = public.empresa_atual() and u.ativo
     order by u.nome;
end;
$$;
revoke execute on function public.unidades_para_locais() from public, anon;
grant execute on function public.unidades_para_locais() to authenticated;

-- Cria o local na hora (ou devolve o que já existe com o mesmo nome na unidade)
create or replace function public.criar_local(p_nome text, p_unidade text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp     text := public.empresa_atual();
  v_nome    text := btrim(coalesce(p_nome, ''));
  v_unidade text := nullif(btrim(coalesce(p_unidade, '')), '');
  v_id      text;
begin
  if not (coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte') or public.pode_imobilizado()) then
    raise exception 'Sem permissão para criar local' using errcode = '42501';
  end if;
  if v_nome = '' then
    raise exception 'Informe o nome do local' using errcode = '23514';
  end if;
  if length(v_nome) > 120 then
    raise exception 'Nome do local muito longo (até 120 caracteres)' using errcode = '23514';
  end if;
  if v_unidade is not null and not exists (select 1 from public.unidades u where u.id = v_unidade and u.empresa_id = v_emp) then
    raise exception 'Unidade não encontrada nesta empresa' using errcode = '23514';
  end if;
  select l.id into v_id from public.locais l
   where l.empresa_id = v_emp and coalesce(l.unidade_id, '') = coalesce(v_unidade, '') and lower(btrim(l.nome)) = lower(v_nome);
  if v_id is not null then
    update public.locais set ativo = true where id = v_id and not ativo;
    return v_id;
  end if;
  insert into public.locais (empresa_id, unidade_id, nome) values (v_emp, v_unidade, v_nome) returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.criar_local(text, text) from public, anon;
grant execute on function public.criar_local(text, text) to authenticated;

-- Visão contábil dos equipamentos de T.I. (só leitura): compra, NF, depreciação e baixa.
-- Sem chave BitLocker, observações, contato de suporte nem custódia.
create or replace function public.ativos_contabeis()
returns table (id text, tag text, nome text, categoria text, marca text, modelo text, setor_id text, status text,
               fiscal jsonb, grupo_depreciacao text, baixas jsonb, notas jsonb, tipo_equipamento text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.pode_imobilizado() or coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte')) then
    raise exception 'Sem permissão para ver os dados contábeis dos equipamentos' using errcode = '42501';
  end if;
  return query
    select a.id, a.tag, a.nome, a.categoria, a.marca, a.modelo, a.setor_id, a.status,
           jsonb_set(coalesce(a.fiscal, '{}'::jsonb) - 'suporteContato', '{fornecedor}',
                     to_jsonb(coalesce(f.nome, coalesce(a.fiscal, '{}'::jsonb) ->> 'fornecedor', ''))),
           a.grupo_depreciacao,
           coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'dataBaixa', b.data_baixa, 'motivo', b.motivo,
                                                         'destino', b.destino, 'valorVenda', b.valor_venda,
                                                         'criadoEm', b.criado_em, 'estornadaEm', b.estornada_em)
                                      order by b.criado_em)
                       from public.ativo_baixas b where b.ativo_id = a.id), '[]'::jsonb),
           coalesce((select jsonb_agg(jsonb_build_object('nome', x.nome, 'caminho', x.caminho) order by x.criado_em)
                       from public.ativo_anexos x where x.ativo_id = a.id and x.categoria = 'nota_fiscal'), '[]'::jsonb),
           a.custom_fields ->> 'tipoEquipamento'
      from public.ativos a
      left join public.fornecedores f on f.id = a.fornecedor_id
     where a.empresa_id = public.empresa_atual()
     order by a.tag;
end;
$$;
revoke execute on function public.ativos_contabeis() from public, anon;
grant execute on function public.ativos_contabeis() to authenticated;

-- 8) Arquivos -------------------------------------------------------------------------------------------
-- NF-e também em XML
update storage.buckets
   set allowed_mime_types = array(select distinct m from unnest(coalesce(allowed_mime_types, '{}'::text[]) || array['application/xml', 'text/xml']) as m order by m)
 where id = 'documentos'
   and not ('application/xml' = any(coalesce(allowed_mime_types, '{}'::text[])));

-- NF anexada a um equipamento de T.I. que Compras e o dono podem abrir
create or replace function public.nf_de_ativo_visivel(p_nome text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.pode_imobilizado()
     and exists (select 1 from public.ativo_anexos x
                  where x.caminho = p_nome and x.categoria = 'nota_fiscal' and x.empresa_id = public.empresa_atual())
$$;
revoke execute on function public.nf_de_ativo_visivel(text) from public, anon;
grant execute on function public.nf_de_ativo_visivel(text) to authenticated, service_role;

-- A T.I. continua lendo e excluindo os arquivos da empresa, menos a pasta do Imobilizado
drop policy if exists documentos_ler on storage.objects;
create policy documentos_ler on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (
    (public.meu_papel() in ('ti_admin', 'ti_suporte') and coalesce((public.pastas_documento(name))[1], '') <> 'imobilizado')
    or ((public.pastas_documento(name))[1] = 'usuarios' and (public.pastas_documento(name))[2] = auth.uid()::text
        and public.meu_papel() is not null)
    or ((public.pastas_documento(name))[1] = 'termos'
        and exists (select 1 from public.termos_responsabilidade t where t.id = (public.pastas_documento(objects.name))[2]))));

drop policy if exists documentos_excluir on storage.objects;
create policy documentos_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and (
    (public.meu_papel() in ('ti_admin', 'ti_suporte') and coalesce((public.pastas_documento(name))[1], '') <> 'imobilizado')
    or ((public.pastas_documento(name))[1] = 'usuarios' and (public.pastas_documento(name))[2] = auth.uid()::text)));

drop policy if exists documentos_imobilizado_ler on storage.objects;
create policy documentos_imobilizado_ler on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (public.pastas_documento(name))[1] = 'imobilizado' and public.pode_imobilizado());
drop policy if exists documentos_imobilizado_enviar on storage.objects;
create policy documentos_imobilizado_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (public.pastas_documento(name))[1] = 'imobilizado' and public.pode_imobilizado());
drop policy if exists documentos_imobilizado_excluir on storage.objects;
create policy documentos_imobilizado_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and (public.pastas_documento(name))[1] = 'imobilizado' and public.pode_imobilizado());

drop policy if exists documentos_nf_ativo_ler on storage.objects;
create policy documentos_nf_ativo_ler on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (public.pastas_documento(name))[1] = 'ativos' and public.nf_de_ativo_visivel(name));
