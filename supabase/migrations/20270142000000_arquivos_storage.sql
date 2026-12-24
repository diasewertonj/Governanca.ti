-- ==============================================================================
-- ARQUIVOS NO STORAGE: ANEXO DO CHAMADO E IMAGEM DO MATERIAL DE APOIO
-- ------------------------------------------------------------------------------
--   A4-02  Quem não é da T.I. não abria o anexo enviado pela T.I. num chamado que
--          pode ver (o arquivo fica na pasta de quem enviou).
--   A4-R1  (segurança) Qualquer perfil da empresa lia e listava tudo em
--          <empresa>/materiais/, inclusive imagem de material "só T.I." e de
--          rascunho alheio.
--
-- Como a leitura passa a depender do que está gravado em anexos/conteúdo, o
-- banco também passa a conferir esses caminhos: ninguém aponta para arquivo
-- que não é seu (chamado) ou que não pode ler (material).
--
-- As conferências valem para o que chega pela API (authenticated/anon); os
-- gatilhos são SECURITY INVOKER, como em 20270131000000.
-- Reexecutável; não apaga dados. Ordem obrigatória: publicar o front e só depois
-- rodar este SQL (o envio de imagem do front antigo deixa de ser aceito).
-- ==============================================================================

-- Funções usadas só pelas políticas ficam fora do schema exposto pela API
create schema if not exists interno;
revoke all on schema interno from public, anon;
grant usage on schema interno to authenticated;

-- Procura do arquivo dentro dos anexos
create index if not exists idx_chamados_anexos on public.chamados using gin (anexos jsonb_path_ops);
create index if not exists idx_mensagens_anexos on public.chamado_mensagens using gin (anexos jsonb_path_ops);

-- ------------------------------------------------------------------------------
-- 1. Anexo do chamado: só caminho da própria pasta (usuarios/<login>/...)
-- ------------------------------------------------------------------------------
create or replace function public.conferir_anexos_chamado()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_antes jsonb := '[]'::jsonb;
  v_caminho text;
  v_pastas text[];
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.anexos is null or jsonb_typeof(new.anexos) = 'null' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.anexos is not distinct from old.anexos then
      return new;
    end if;
    v_antes := coalesce(old.anexos, '[]'::jsonb);
  end if;
  if jsonb_typeof(new.anexos) <> 'array' then
    raise exception 'Lista de anexos inválida.' using errcode = 'check_violation';
  end if;

  for v_caminho in
    select e ->> 'caminho' from jsonb_array_elements(new.anexos) e where e ->> 'caminho' is not null
  loop
    -- O que já estava gravado continua (a T.I. salva o chamado sem reenviar o arquivo)
    continue when v_antes @> jsonb_build_array(jsonb_build_object('caminho', v_caminho));
    v_pastas := public.pastas_documento(v_caminho);
    if not coalesce(public.documento_da_empresa(v_caminho)
                    and v_pastas[1] = 'usuarios'
                    and v_pastas[2] = auth.uid()::text, false) then
      raise exception 'Anexo inválido: só dá para anexar arquivo enviado por você.'
        using errcode = 'insufficient_privilege';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.conferir_anexos_chamado() from public, anon, authenticated;

create or replace trigger trg_conferir_anexos_chamado
  before insert or update on public.chamados
  for each row execute function public.conferir_anexos_chamado();

create or replace trigger trg_conferir_anexos_mensagem
  before insert or update on public.chamado_mensagens
  for each row execute function public.conferir_anexos_chamado();

-- ------------------------------------------------------------------------------
-- 2. Leitura do anexo: quem vê o chamado (ou a mensagem pública) abre o arquivo
-- ------------------------------------------------------------------------------
-- Segunda trava, para o que foi gravado antes do gatilho: o arquivo não pode ser
-- da pasta de outra pessoa da empresa. Vale a pasta do solicitante (ou do autor
-- da mensagem) e, no anexo do chamado, a da T.I. (abertura em nome de alguém),
-- desde que o arquivo seja citado uma única vez em chamados e mensagens (cada
-- envio gera um nome novo: segunda citação é cópia do caminho).
-- A contagem é SECURITY DEFINER para enxergar também o que o leitor não vê.
-- Login que já não tem acesso à empresa não derruba o anexo antigo.
create or replace function interno.anexo_enviado_por_quem_pode(p_nome text, p_dono text, p_aceita_ti boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
      from public.vinculos v
      left join public.colaboradores c on c.id = v.colaborador_id
     where v.auth_user_id::text = (public.pastas_documento(p_nome))[2]
       and v.empresa_id = public.empresa_atual()
       and v.colaborador_id is distinct from p_dono
       and not (p_aceita_ti
                and coalesce(c.role, v.papel) in ('ti_admin', 'ti_suporte')
                and (select count(*) from public.chamados x
                      where x.anexos @> jsonb_build_array(jsonb_build_object('caminho', p_nome)))
                  + (select count(*) from public.chamado_mensagens y
                      where y.anexos @> jsonb_build_array(jsonb_build_object('caminho', p_nome))) = 1)
  )
$$;
revoke all on function interno.anexo_enviado_por_quem_pode(text, text, boolean) from public, anon;
grant execute on function interno.anexo_enviado_por_quem_pode(text, text, boolean) to authenticated;

-- SECURITY INVOKER de propósito: a RLS de chamados e de mensagens decide quem vê.
-- A nota interna fica de fora (a T.I. já lê todos os arquivos da empresa).
create or replace function interno.anexo_chamado_visivel(p_nome text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
           select 1 from public.chamados c
            where c.anexos @> jsonb_build_array(jsonb_build_object('caminho', p_nome))
              and interno.anexo_enviado_por_quem_pode(p_nome, c.solicitante_id, true))
      or exists (
           select 1 from public.chamado_mensagens m
            where not m.eh_nota_interna
              and m.anexos @> jsonb_build_array(jsonb_build_object('caminho', p_nome))
              and interno.anexo_enviado_por_quem_pode(p_nome, m.autor_id, false))
$$;
revoke all on function interno.anexo_chamado_visivel(text) from public, anon;
grant execute on function interno.anexo_chamado_visivel(text) to authenticated;

drop policy if exists documentos_ler_chamado on storage.objects;
create policy documentos_ler_chamado on storage.objects for select to authenticated
  using (bucket_id = 'documentos'
         and public.meu_papel() is not null
         and (public.pastas_documento(name))[1] = 'usuarios'
         and public.documento_da_empresa(name)
         and interno.anexo_chamado_visivel(name));

-- ------------------------------------------------------------------------------
-- 3. Imagem do material: só a de material que a pessoa vê (ou enviada por ela)
-- ------------------------------------------------------------------------------
-- SECURITY INVOKER: a RLS de materiais_apoio decide (rascunho só autor/T.I.;
-- publicado conforme a audiência; outra empresa, nunca).
create or replace function interno.imagem_material_visivel(p_nome text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.materiais_apoio m
     where jsonb_path_exists(m.conteudo, '$.**.caminho ? (@ == $c)', jsonb_build_object('c', p_nome)))
$$;
revoke all on function interno.imagem_material_visivel(text) from public, anon;
grant execute on function interno.imagem_material_visivel(text) to authenticated;

-- Novo padrão: <empresa>/materiais/<login>/<arquivo>. Quem enviou vê a imagem
-- antes de salvar o material. A T.I. continua lendo tudo por documentos_ler.
drop policy if exists documentos_ler_materiais on storage.objects;
create policy documentos_ler_materiais on storage.objects for select to authenticated
  using (bucket_id = 'documentos'
         and public.meu_papel() is not null
         and (public.pastas_documento(name))[1] = 'materiais'
         and ((public.pastas_documento(name))[2] = auth.uid()::text
              or owner_id = auth.uid()::text
              or interno.imagem_material_visivel(name)));

-- Envio: só direto na própria pasta
drop policy if exists documentos_enviar_materiais on storage.objects;
create policy documentos_enviar_materiais on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos'
              and public.meu_papel() is not null
              and (public.pastas_documento(name))[1] = 'materiais'
              and cardinality(public.pastas_documento(name)) = 2
              and (public.pastas_documento(name))[2] = auth.uid()::text);

-- Exclusão: só imagem sem uso, da própria pasta ou enviada por quem apaga
-- (a T.I. continua por documentos_excluir)
drop policy if exists documentos_excluir_materiais on storage.objects;
create policy documentos_excluir_materiais on storage.objects for delete to authenticated
  using (bucket_id = 'documentos'
         and public.meu_papel() is not null
         and (public.pastas_documento(name))[1] = 'materiais'
         and ((public.pastas_documento(name))[2] = auth.uid()::text or owner_id = auth.uid()::text)
         and not public.imagem_material_em_uso(name));

-- Quem não é da T.I. só põe no material imagem que já pode ler (a própria, ou de
-- um material que vê): senão bastaria citar o caminho num rascunho para lê-la.
create or replace function public.conferir_imagens_material()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_antes jsonb := '{}'::jsonb;
  v_caminho text;
begin
  if current_user not in ('authenticated', 'anon')
     or coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.conteudo is not distinct from old.conteudo then
      return new;
    end if;
    v_antes := coalesce(old.conteudo, '{}'::jsonb);
  end if;

  for v_caminho in
    select distinct c #>> '{}'
      from jsonb_path_query(coalesce(new.conteudo, '{}'::jsonb), '$.**.caminho') c
     where jsonb_typeof(c) <> 'null'
  loop
    continue when jsonb_path_exists(v_antes, '$.**.caminho ? (@ == $c)', jsonb_build_object('c', v_caminho));
    if coalesce((public.pastas_documento(v_caminho))[1], '') <> 'materiais'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = v_caminho) then
      raise exception 'Imagem inválida no material: envie a imagem de novo.'
        using errcode = 'insufficient_privilege';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.conferir_imagens_material() from public, anon, authenticated;

create or replace trigger trg_conferir_imagens_material
  before insert or update on public.materiais_apoio
  for each row execute function public.conferir_imagens_material();
