-- =============================================================================
-- Fase 13.1 (b) — Isolamento por empresa: RLS restritiva, guarda de linha, únicos,
-- numeração e arquivos
-- -----------------------------------------------------------------------------
-- 1. Uma regra RESTRITIVA por tabela (empresa_id = empresa_atual()), que se soma às
--    149 regras atuais por papel. Para voltar atrás: drop policy empresa_isolamento.
-- 2. Guarda de linha (trigger): nenhuma gravação, nem de função com privilégio de dono
--    (que não passa pela RLS), mexe em linha de outra empresa.
-- 3. Tabelas novas: quem vê o quê. contatos_site: só a plataforma.
-- 4. Únicos por empresa (os nomes das restrições não mudam: as mensagens continuam iguais).
-- 5. Numeração por empresa (contadores): chamados, termos e pedidos.
-- 6. Arquivos: pasta por empresa (<empresa>/...); os antigos (sem pasta) são da emp-0001.
-- Reexecutável; não apaga tabelas nem colunas.
-- =============================================================================

-- 1 e 2) Regra restritiva e guarda de linha em cada tabela ---------------------
create or replace function public.guardar_empresa_linha()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_emp text := public.empresa_atual();
begin
  -- Sistema sem empresa definida (SQL do dono com várias empresas, service_role): segue
  if v_emp is null and auth.uid() is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.empresa_id is distinct from v_emp then
    raise exception 'Registro de outra empresa.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.empresa_id is distinct from v_emp then
    raise exception 'Registro de outra empresa.' using errcode = '42501';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'ativo_anexos','ativo_baixas','ativos','ativos_segredos','cadastro_eventos','catalogo_itens',
    'chamado_eventos','chamado_mensagens','chamados','colaborador_recursos','colaboradores',
    'configuracoes_empresa','contrato_anexos','contrato_itens','contratos','departamentos',
    'estoque_itens','estoque_movimentos','faturas','fornecedores','historico_custodia',
    'imobilizado_fechamentos','inventario_itens','inventarios_fisicos','lembretes',
    'licenca_atribuicoes','licenca_eventos','licencas_segredos','licencas_software',
    'linha_atribuicoes','linhas_telefonicas','manutencoes','orcamentos','pedido_cotacoes',
    'pedido_eventos','pedido_itens','pedido_mensagens','pedidos_compra','processo_eventos',
    'processo_itens','rateios','recebimentos','termos_responsabilidade','unidades'] loop
    execute format('drop policy if exists empresa_isolamento on public.%I', t);
    execute format('create policy empresa_isolamento on public.%I as restrictive for all to public '
                   'using (empresa_id = (select public.empresa_atual())) '
                   'with check (empresa_id = (select public.empresa_atual()))', t);
    execute format('drop trigger if exists aa_guarda_empresa on public.%I', t);
    execute format('create trigger aa_guarda_empresa before insert or update or delete on public.%I '
                   'for each row execute function public.guardar_empresa_linha()', t);
  end loop;
end $$;

-- 3) Tabelas novas e contatos do site ------------------------------------------
drop policy if exists contas_ler on public.contas;
create policy contas_ler on public.contas for select to authenticated
  using (public.sou_plataforma()
         or exists (select 1 from public.vinculos v join public.empresas e on e.id = v.empresa_id
                     where v.auth_user_id = auth.uid() and e.conta_id = contas.id));

drop policy if exists empresas_ler on public.empresas;
create policy empresas_ler on public.empresas for select to authenticated
  using (public.sou_plataforma()
         or exists (select 1 from public.vinculos v where v.auth_user_id = auth.uid() and v.empresa_id = empresas.id));

drop policy if exists vinculos_ler on public.vinculos;
create policy vinculos_ler on public.vinculos for select to authenticated
  using (auth_user_id = auth.uid()
         or (empresa_id = (select public.empresa_atual()) and coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte')));

drop policy if exists sessao_empresa_propria on public.sessao_empresa;
create policy sessao_empresa_propria on public.sessao_empresa for all to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid()
              and exists (select 1 from public.vinculos v where v.auth_user_id = auth.uid() and v.empresa_id = sessao_empresa.empresa_id));

drop policy if exists plataforma_admins_ler on public.plataforma_admins;
create policy plataforma_admins_ler on public.plataforma_admins for select to authenticated
  using (auth_user_id = auth.uid());

-- contatos_site é da plataforma: o formulário do site continua enviando (insert),
-- mas ler, atender e excluir passam a exigir o dono da plataforma.
drop policy if exists contatos_site_plataforma_ler on public.contatos_site;
create policy contatos_site_plataforma_ler on public.contatos_site as restrictive for select to public
  using (public.sou_plataforma());
drop policy if exists contatos_site_plataforma_atender on public.contatos_site;
create policy contatos_site_plataforma_atender on public.contatos_site as restrictive for update to public
  using (public.sou_plataforma()) with check (public.sou_plataforma());
drop policy if exists contatos_site_plataforma_excluir on public.contatos_site;
create policy contatos_site_plataforma_excluir on public.contatos_site as restrictive for delete to public
  using (public.sou_plataforma());

-- 4) Únicos por empresa ----------------------------------------------------------
-- Mantém o NOME de cada restrição (as mensagens de duplicidade continuam iguais) e
-- acrescenta empresa_id. Só troca o que ainda não tem empresa_id.
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('departamentos_codigo_key',       'departamentos',           '(empresa_id, codigo)', ''),
      ('colaboradores_matricula_key',    'colaboradores',           '(empresa_id, matricula)', ''),
      ('colaboradores_email_key',        'colaboradores',           '(empresa_id, email)', ''),
      ('ativos_tag_key',                 'ativos',                  '(empresa_id, tag)', ''),
      ('ativos_serial_number_key',       'ativos',                  '(empresa_id, serial_number)', ''),
      ('chamados_codigo_key',            'chamados',                '(empresa_id, codigo)', ''),
      ('termos_responsabilidade_codigo_key', 'termos_responsabilidade', '(empresa_id, codigo)', ''),
      ('pedidos_compra_codigo_key',      'pedidos_compra',          '(empresa_id, codigo)', ''),
      ('catalogo_itens_tipo_nome_key',   'catalogo_itens',          '(empresa_id, tipo, nome)', ''),
      ('uq_fornecedores_nome',           'fornecedores',            '(empresa_id, lower(btrim(nome)))', ''),
      ('uq_unidades_nome',               'unidades',                '(empresa_id, lower(btrim(nome)))', ''),
      ('uq_estoque_nome',                'estoque_itens',           '(empresa_id, lower(btrim(nome)))', ''),
      ('uq_orcamento',                   'orcamentos',              '(empresa_id, ano, categoria, lower(btrim(area)))', ''),
      ('uq_imobilizado_ano_vigente',     'imobilizado_fechamentos', '(empresa_id, ano)', 'where reaberto_em is null'),
      ('uq_linhas_numero',               'linhas_telefonicas',      $q$(empresa_id, regexp_replace(numero, '\D', '', 'g'))$q$, $q$where status <> 'cancelada'$q$)
    ) as x(nome, tabela, colunas, filtro)
  loop
    if exists (select 1 from pg_indexes i
                where i.schemaname = 'public' and i.indexname = r.nome and i.indexdef not like '%empresa_id%') then
      if exists (select 1 from pg_constraint c where c.conname = r.nome and c.connamespace = 'public'::regnamespace) then
        execute format('alter table public.%I drop constraint %I', r.tabela, r.nome);
      else
        execute format('drop index public.%I', r.nome);
      end if;
    end if;
    execute format('create unique index if not exists %I on public.%I %s %s', r.nome, r.tabela, r.colunas, r.filtro);
  end loop;
end $$;

-- Configurações: uma linha por empresa
do $$
begin
  if not exists (select 1 from public.configuracoes_empresa group by empresa_id having count(*) > 1) then
    create unique index if not exists uq_configuracoes_empresa on public.configuracoes_empresa (empresa_id);
  else
    raise notice 'configuracoes_empresa tem mais de uma linha na mesma empresa: índice único não criado';
  end if;
end $$;

-- 5) Numeração por empresa ----------------------------------------------------------
-- Continua de onde as sequências pararam (os códigos já emitidos não mudam).
insert into public.contadores (empresa_id, tipo, valor)
select 'emp-0001', 'chamado', case when s.is_called then s.last_value else s.last_value - 1 end from public.seq_codigo_chamado s
on conflict (empresa_id, tipo) do nothing;
insert into public.contadores (empresa_id, tipo, valor)
select 'emp-0001', 'termo', case when s.is_called then s.last_value else s.last_value - 1 end from public.seq_codigo_termo s
on conflict (empresa_id, tipo) do nothing;
insert into public.contadores (empresa_id, tipo, valor)
select 'emp-0001', 'pedido', case when s.is_called then s.last_value else s.last_value - 1 end from public.pedidos_compra_seq s
on conflict (empresa_id, tipo) do nothing;

create or replace function public.proximo_numero(p_empresa text, p_tipo text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual text := public.empresa_atual();
  v       bigint;
begin
  if p_empresa is null or (v_atual is not null and p_empresa <> v_atual) then
    raise exception 'Registro de outra empresa.' using errcode = '42501';
  end if;
  insert into public.contadores as c (empresa_id, tipo, valor) values (p_empresa, p_tipo, 1)
  on conflict (empresa_id, tipo) do update set valor = c.valor + 1
  returning c.valor into v;
  return v;
end;
$$;
revoke execute on function public.proximo_numero(text, text) from public, anon;
grant execute on function public.proximo_numero(text, text) to authenticated, service_role;

create or replace function public.gerar_codigo_chamado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.codigo := '#CH-' || to_char(now(), 'YYYY') || '-'
                || lpad(public.proximo_numero(new.empresa_id, 'chamado')::text, 4, '0');
  return new;
end;
$$;

create or replace function public.gerar_codigo_termo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.codigo := '#TR-' || to_char(now(), 'YYYY') || '-'
                || lpad(public.proximo_numero(new.empresa_id, 'termo')::text, 4, '0');
  return new;
end;
$$;

-- proteger_pedido (numeração do pedido): só a linha do código muda
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.proteger_pedido()'::regprocedure) into v_def;
  if v_def like '%pedidos_compra_seq%' then
    v_def := replace(v_def, $q$nextval('public.pedidos_compra_seq')$q$, $q$public.proximo_numero(new.empresa_id, 'pedido')$q$);
    execute v_def;
  end if;
end $$;

-- 6) Arquivos: pasta por empresa ---------------------------------------------------
-- Pastas do caminho SEM a da empresa: '<empresa>/termos/x/a.pdf' e 'termos/x/a.pdf'
-- dão {termos,x}. As regras por papel abaixo passam a usar isso.
create or replace function public.pastas_documento(p_nome text)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (select 1 from public.empresas e where e.id = (storage.foldername(p_nome))[1])
              then (storage.foldername(p_nome))[2:]
              else storage.foldername(p_nome) end
$$;

-- O arquivo é da empresa atual: pasta da empresa, ou antigo (sem pasta de empresa) e a empresa é a nº 1
create or replace function public.documento_da_empresa(p_nome text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (select 1 from public.empresas e where e.id = (storage.foldername(p_nome))[1])
              then (storage.foldername(p_nome))[1] = public.empresa_atual()
              else public.empresa_atual() = 'emp-0001' end
$$;
grant execute on function public.pastas_documento(text) to anon, authenticated, service_role;
grant execute on function public.documento_da_empresa(text) to anon, authenticated, service_role;

drop policy if exists documentos_empresa on storage.objects;
create policy documentos_empresa on storage.objects as restrictive for all to public
  using (bucket_id <> 'documentos' or public.documento_da_empresa(name))
  with check (bucket_id <> 'documentos' or public.documento_da_empresa(name));

drop policy if exists documentos_ler on storage.objects;
create policy documentos_ler on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (
    public.meu_papel() in ('ti_admin', 'ti_suporte')
    or ((public.pastas_documento(name))[1] = 'usuarios' and (public.pastas_documento(name))[2] = auth.uid()::text
        and public.meu_papel() is not null)
    or ((public.pastas_documento(name))[1] = 'termos'
        and exists (select 1 from public.termos_responsabilidade t where t.id = (public.pastas_documento(objects.name))[2]))));

drop policy if exists documentos_enviar on storage.objects;
create policy documentos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.meu_papel() is not null and (
    ((public.pastas_documento(name))[1] = 'usuarios' and (public.pastas_documento(name))[2] = auth.uid()::text)
    or ((public.pastas_documento(name))[1] = 'termos' and public.meu_papel() in ('ti_admin', 'ti_suporte'))));

drop policy if exists documentos_excluir on storage.objects;
create policy documentos_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and (
    public.meu_papel() in ('ti_admin', 'ti_suporte')
    or ((public.pastas_documento(name))[1] = 'usuarios' and (public.pastas_documento(name))[2] = auth.uid()::text)));

drop policy if exists documentos_enviar_patrimonio on storage.objects;
create policy documentos_enviar_patrimonio on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.meu_papel() in ('ti_admin', 'ti_suporte')
              and (public.pastas_documento(name))[1] in ('ativos', 'contratos', 'faturas'));

drop policy if exists documentos_enviar_pedidos on storage.objects;
create policy documentos_enviar_pedidos on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.meu_papel() in ('ti_admin', 'ti_suporte')
              and (public.pastas_documento(name))[1] = 'pedidos');

drop policy if exists documentos_enviar_compras on storage.objects;
create policy documentos_enviar_compras on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.meu_papel() = 'compras'
              and (public.pastas_documento(name))[1] in ('pedidos', 'faturas'));

drop policy if exists documentos_ler_compras on storage.objects;
create policy documentos_ler_compras on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.meu_papel() = 'compras'
         and (public.pastas_documento(name))[1] in ('pedidos', 'faturas'));
