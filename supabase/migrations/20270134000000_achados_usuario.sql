-- ==============================================================================
-- 22/12 · ACHADOS DO TESTE "COMO USUÁRIO" — EQUIPAMENTO, TERMO, IMOBILIZADO
-- ------------------------------------------------------------------------------
--   1. (Alta) "Assinar como T.I.": o termo/recibo mostrava quem GEROU o documento
--      (responsavel_ti_nome), não quem assinou. Agora, quando a T.I. assina
--      (aceite_ti_por), o responsável do documento passa a ser quem assinou — o
--      banco grava, a tela só mostra. Termos já assinados são corrigidos.
--   6/7. Linha do tempo do equipamento: a custódia guarda QUEM entregou e QUEM
--      registrou a devolução, e a hora real da devolução (desempate no mesmo dia).
--      Carimbado pelo banco (o navegador não escolhe).
--   45. Manutenção encerrada: corrigir (corrigir_manutencao) e desfazer o
--      encerramento (reabrir_manutencao), só a T.I., nunca em ativo baixado.
--   48. Baixa por venda exige valor maior que zero (equipamento e imobilizado).
--
-- Reexecutável (create or replace / if not exists / drop trigger if exists).
-- Não apaga dados.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Termo/recibo: o responsável T.I. é quem assinou
-- ------------------------------------------------------------------------------
-- Reteste 23/12 (A, documento legal): o que o colaborador ACEITOU fica congelado. Antes,
-- a T.I. assinando depois trocava o "Responsável pelo recebimento" de um recibo já aceito
-- (Olga aceitou com Ana; Sergio assinou e o documento passou a dizer Sergio). Agora:
--   * a assinatura da T.I. fica registrada à parte: aceite_ti_por / aceite_ti_nome / aceite_ti_em;
--   * se a T.I. assina ANTES do colaborador, o responsável passa a ser quem assinou
--     (o colaborador aceita já vendo o nome certo);
--   * depois do aceite do colaborador, responsável, itens, cláusula, equipamentos e o
--     hash do conteúdo aceito não mudam (o responsável é mantido; o resto é recusado).
alter table public.termos_responsabilidade add column if not exists aceite_ti_nome text;

create or replace function public.termo_responsavel_quem_assinou()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text;
begin
  -- Quem assinou pela T.I. (nome gravado: o colaborador não lê o cadastro da T.I.)
  if new.aceite_ti_por is not null and new.aceite_ti_por is distinct from old.aceite_ti_por then
    select nome into v_nome from public.colaboradores where id = new.aceite_ti_por;
    new.aceite_ti_nome := v_nome;
  elsif new.aceite_ti_por is not distinct from old.aceite_ti_por then
    new.aceite_ti_nome := old.aceite_ti_nome;
  end if;

  if old.aceite_colaborador_em is not null then
    -- Conteúdo aceito pelo colaborador: congelado
    new.responsavel_ti_id := old.responsavel_ti_id;
    new.responsavel_ti_nome := old.responsavel_ti_nome;
    new.hash_conteudo := coalesce(old.hash_conteudo, new.hash_conteudo);
    if new.itens is distinct from old.itens
       or new.texto_clausula is distinct from old.texto_clausula
       or new.ativo_ids is distinct from old.ativo_ids
       or new.colaborador_id is distinct from old.colaborador_id then
      raise exception 'O colaborador já aceitou este documento: o conteúdo não muda. Para corrigir, gere um novo termo/recibo.'
        using errcode = '23514';
    end if;
  elsif new.aceite_ti_por is not null and new.aceite_ti_por is distinct from old.aceite_ti_por then
    -- T.I. assina antes do colaborador: o responsável passa a ser quem assinou
    new.responsavel_ti_id := new.aceite_ti_por;
    new.responsavel_ti_nome := coalesce(v_nome, new.responsavel_ti_nome);
  elsif old.aceite_ti_por is not null then
    -- já assinado pela T.I.: o responsável não muda por fora
    new.responsavel_ti_id := old.responsavel_ti_id;
    new.responsavel_ti_nome := old.responsavel_ti_nome;
  end if;
  return new;
end;
$$;
revoke all on function public.termo_responsavel_quem_assinou() from public, anon, authenticated;

drop trigger if exists trg_termo_responsavel_quem_assinou on public.termos_responsabilidade;
create trigger trg_termo_responsavel_quem_assinou
  before update on public.termos_responsabilidade
  for each row execute function public.termo_responsavel_quem_assinou();

-- Termos antigos: só completa o nome de quem assinou pela T.I. (não reescreve o que foi aceito).
-- Sem gatilho no caminho: a coluna é nova e o update não toca no conteúdo.
alter table public.termos_responsabilidade disable trigger trg_termo_responsavel_quem_assinou;
update public.termos_responsabilidade t
   set aceite_ti_nome = c.nome
  from public.colaboradores c
 where c.id = t.aceite_ti_por
   and t.aceite_ti_nome is null;
alter table public.termos_responsabilidade enable trigger trg_termo_responsavel_quem_assinou;

-- ------------------------------------------------------------------------------
-- 6/7. Custódia: quem entregou, quem registrou a devolução e quando
-- ------------------------------------------------------------------------------
alter table public.historico_custodia
  add column if not exists entregue_por  text references public.colaboradores (id) on delete set null,
  add column if not exists devolvido_em  timestamptz,
  add column if not exists devolvido_por text references public.colaboradores (id) on delete set null;

comment on column public.historico_custodia.entregue_por is 'Quem registrou a entrega (carimbado pelo banco).';
comment on column public.historico_custodia.devolvido_em is 'Data e hora reais em que a devolução foi registrada (carimbado pelo banco).';
comment on column public.historico_custodia.devolvido_por is 'Quem registrou a devolução (carimbado pelo banco).';

create or replace function public.carimbar_custodia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.entregue_por := public.meu_colaborador_id();
    new.devolvido_em := case when new.data_devolucao is not null then now() end;
    new.devolvido_por := case when new.data_devolucao is not null then public.meu_colaborador_id() end;
    return new;
  end if;
  new.entregue_por := old.entregue_por;
  if old.data_devolucao is null and new.data_devolucao is not null then
    new.devolvido_em := now();
    new.devolvido_por := public.meu_colaborador_id();
  elsif new.data_devolucao is null then
    -- devolução desfeita: some também o carimbo
    new.devolvido_em := null;
    new.devolvido_por := null;
  else
    new.devolvido_em := old.devolvido_em;
    new.devolvido_por := old.devolvido_por;
  end if;
  return new;
end;
$$;
revoke all on function public.carimbar_custodia() from public, anon, authenticated;

drop trigger if exists trg_custodia_carimbar on public.historico_custodia;
create trigger trg_custodia_carimbar
  before insert or update on public.historico_custodia
  for each row execute function public.carimbar_custodia();

-- ------------------------------------------------------------------------------
-- 45. Manutenção encerrada: corrigir e desfazer
-- ------------------------------------------------------------------------------
alter table public.manutencoes
  add column if not exists corrigido_por text references public.colaboradores (id) on delete set null,
  add column if not exists corrigido_em  timestamptz;

-- Corrige descrição, OS, custo, data de conclusão e observação (SECURITY INVOKER: a RLS vale)
create or replace function public.corrigir_manutencao(p_manutencao text, p_dados jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_m      public.manutencoes%rowtype;
  v_status text;
  v_desc   text := btrim(coalesce(p_dados ->> 'descricao', ''));
  v_custo  numeric;
  v_conc   date;
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. corrige manutenções' using errcode = '42501';
  end if;
  select * into v_m from public.manutencoes where id = p_manutencao for update;
  if not found then
    raise exception 'Manutenção não encontrada' using errcode = '23514';
  end if;
  if v_m.status = 'em_andamento' then
    raise exception 'Manutenção em andamento: use Concluir ou Cancelar' using errcode = '23514';
  end if;
  select status into v_status from public.ativos where id = v_m.ativo_id;
  if v_status = 'descartado' then
    raise exception 'O equipamento está baixado: estorne a baixa antes de corrigir a manutenção' using errcode = '23514';
  end if;
  if v_desc = '' then
    raise exception 'Descreva o problema ou o serviço' using errcode = '23514';
  end if;
  v_custo := coalesce(nullif(p_dados ->> 'custo', '')::numeric, v_m.custo);
  if v_custo < 0 then
    raise exception 'Informe um custo válido (zero ou mais)' using errcode = '23514';
  end if;
  v_conc := coalesce(nullif(p_dados ->> 'concluida_em', '')::date, v_m.concluida_em);
  if v_m.status = 'concluida' and v_conc < v_m.aberta_em then
    raise exception 'A conclusão não pode ser anterior à abertura' using errcode = '23514';
  end if;

  update public.manutencoes
     set descricao     = v_desc,
         numero_os     = nullif(btrim(coalesce(p_dados ->> 'numero_os', '')), ''),
         custo         = round(v_custo, 2),
         concluida_em  = case when status = 'concluida' then v_conc else concluida_em end,
         observacoes   = nullif(btrim(coalesce(p_dados ->> 'observacoes', '')), ''),
         corrigido_por = public.meu_colaborador_id(),
         corrigido_em  = now()
   where id = p_manutencao;
end;
$$;

-- Desfaz a conclusão/cancelamento: volta a "em andamento" e o ativo a "em manutenção"
create or replace function public.reabrir_manutencao(p_manutencao text, p_motivo text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_m      public.manutencoes%rowtype;
  v_ativo  public.ativos%rowtype;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. reabre manutenções' using errcode = '42501';
  end if;
  if length(v_motivo) < 5 then
    raise exception 'Informe o motivo para desfazer (mínimo 5 caracteres)' using errcode = '23514';
  end if;
  select * into v_m from public.manutencoes where id = p_manutencao for update;
  if not found then
    raise exception 'Manutenção não encontrada' using errcode = '23514';
  end if;
  if v_m.status = 'em_andamento' then
    raise exception 'Esta manutenção já está em andamento' using errcode = '23514';
  end if;
  select * into v_ativo from public.ativos where id = v_m.ativo_id for update;
  if v_ativo.status = 'descartado' then
    raise exception 'O equipamento está baixado: estorne a baixa antes de reabrir a manutenção' using errcode = '23514';
  end if;
  if exists (select 1 from public.manutencoes where ativo_id = v_m.ativo_id and status = 'em_andamento') then
    raise exception 'O equipamento % já tem outra manutenção em andamento', v_ativo.tag using errcode = '23514';
  end if;

  update public.manutencoes
     set status        = 'em_andamento',
         concluida_em  = null,
         encerrado_por = null,
         encerrado_em  = null,
         observacoes   = concat_ws(E'\n', nullif(btrim(coalesce(observacoes, '')), ''),
                           (case v_m.status when 'concluida' then 'Conclusão desfeita' else 'Cancelamento desfeito' end) || ' em '
                           || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ': ' || v_motivo),
         corrigido_por = public.meu_colaborador_id(),
         corrigido_em  = now()
   where id = p_manutencao;

  update public.ativos set status = 'manutencao' where id = v_m.ativo_id and status <> 'manutencao';
end;
$$;

revoke all on function public.corrigir_manutencao(text, jsonb) from public, anon;
revoke all on function public.reabrir_manutencao(text, text) from public, anon;
grant execute on function public.corrigir_manutencao(text, jsonb) to authenticated;
grant execute on function public.reabrir_manutencao(text, text) to authenticated;

-- ------------------------------------------------------------------------------
-- 48. Baixa por venda: valor maior que zero
-- ------------------------------------------------------------------------------
create or replace function public.exigir_valor_venda_baixa()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.destino = 'venda' and coalesce(new.valor_venda, 0) <= 0 then
    raise exception 'Informe o valor de venda (maior que zero). Se não houve pagamento, use o destino "Doação".'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.exigir_valor_venda_baixa() from public, anon, authenticated;

drop trigger if exists trg_baixas_valor_venda on public.ativo_baixas;
create trigger trg_baixas_valor_venda
  before insert on public.ativo_baixas
  for each row execute function public.exigir_valor_venda_baixa();

-- Imobilizado: a baixa fica na própria linha (situacao = 'baixado')
create or replace function public.exigir_valor_venda_imobilizado()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.situacao = 'baixado' and new.baixa_destino = 'venda' and coalesce(new.baixa_valor_venda, 0) <= 0
     and (tg_op = 'INSERT'
          or (old.situacao, old.baixa_destino, old.baixa_valor_venda) is distinct from (new.situacao, new.baixa_destino, new.baixa_valor_venda)) then
    raise exception 'Informe o valor de venda (maior que zero). Se não houve pagamento, use o destino "Doação".'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.exigir_valor_venda_imobilizado() from public, anon, authenticated;

drop trigger if exists trg_imobilizados_valor_venda on public.imobilizados;
create trigger trg_imobilizados_valor_venda
  before insert or update on public.imobilizados
  for each row execute function public.exigir_valor_venda_imobilizado();

-- 49) Material de apoio não excluía --------------------------------------------
-- Causas: (a) a tela só "arquivava" e engolia o erro (nada acontecia); (b) o
-- gatilho "não publica vazio" disparava em QUALQUER update, então arquivar um
-- material publicado antes da regra (ou só com imagem antiga) falhava; (c) não
-- havia exclusão de verdade nem limpeza das imagens no Storage.
-- Agora: o gatilho só olha quando publica ou muda o conteúdo; excluir_material
-- apaga o material e os vínculos (autor ou T.I. da empresa) e devolve as
-- imagens que ninguém mais usa; o autor pode apagar essas imagens no Storage.
create or replace function public.bloquear_publicar_material_vazio()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.publicado
     and (tg_op = 'INSERT' or not old.publicado or new.conteudo is distinct from old.conteudo)
     and not public.material_tem_conteudo(new.conteudo) then
    raise exception 'Não dá para publicar um material vazio. Escreva o passo a passo ou salve como rascunho.';
  end if;
  return new;
end;
$$;

-- Imagem ainda usada por algum material (de qualquer empresa: o caminho já
-- começa pelo id da empresa, então só casa com materiais dela)
create or replace function public.imagem_material_em_uso(p_nome text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.materiais_apoio m
                  where strpos(m.conteudo::text, '"' || p_nome || '"') > 0);
$$;
revoke all on function public.imagem_material_em_uso(text) from public, anon;
grant execute on function public.imagem_material_em_uso(text) to authenticated;

create or replace function public.excluir_material(p_material text)
returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_m       public.materiais_apoio%rowtype;
  v_imagens text[];
begin
  select * into v_m from public.materiais_apoio where id = p_material;
  if not found or v_m.empresa_id is distinct from public.empresa_atual() then
    raise exception 'Material não encontrado.' using errcode = 'P0002';
  end if;
  if not public.pode_editar_material(p_material) then
    raise exception 'Só quem escreveu o material ou a T.I. pode excluí-lo.' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct c), '{}') into v_imagens
    from (select coalesce(no -> 'attrs' ->> 'caminho', no -> 'attrs' ->> 'src') as c
            from jsonb_path_query(coalesce(v_m.conteudo, '{}'::jsonb), '$.**') as no
           where no ->> 'type' = 'image') x
   where c is not null and c like v_m.empresa_id || '/materiais/%';
  delete from public.materiais_vinculos where material_id = p_material;
  delete from public.materiais_apoio where id = p_material;
  return array(select i from unnest(v_imagens) i where not public.imagem_material_em_uso(i));
end;
$$;
revoke all on function public.excluir_material(text) from public, anon;
grant execute on function public.excluir_material(text) to authenticated;

-- Imagem órfã de material: quem tem papel na empresa apaga (a policy restritiva
-- documentos_empresa segura a empresa; imagem em uso não sai)
drop policy if exists documentos_excluir_materiais on storage.objects;
create policy documentos_excluir_materiais on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and public.meu_papel() is not null
         and (public.pastas_documento(name))[1] = 'materiais'
         and not public.imagem_material_em_uso(name));
