-- =============================================================================
-- Lote 1 (decisão 8) · Número do contrato único por empresa
-- -----------------------------------------------------------------------------
-- Problema: dois contratos com o mesmo número na mesma empresa (ex.:
-- CT-2026-0002 repetido na base demo). A causa era a renovação: sem número
-- novo, renovar_contrato copiava o número do contrato anterior; e o cadastro
-- só avisava (mesmo fornecedor) e deixava salvar.
--
-- O que esta migration faz:
-- 1. Normaliza o número (tira espaços das pontas; vazio vira null).
-- 2. Trata duplicados existentes: o contrato mais antigo mantém o número; os
--    seguintes ganham sufixo -2, -3... (pulando sufixo já usado). Nada é
--    apagado e o vínculo renovado_de continua apontando para o anterior.
--    Diagnóstico antes de aplicar (opcional, só leitura):
--      select empresa_id, lower(btrim(numero)) as numero, count(*)
--        from public.contratos
--       where numero is not null and btrim(numero) <> ''
--       group by 1, 2 having count(*) > 1;
-- 3. Cria o índice único (empresa_id, lower(btrim(numero))) para contratos
--    com número: a partir daqui o banco recusa duplicado em qualquer caminho
--    (cadastro, edição, renovação, importação).
-- 4. renovar_contrato: número vazio NÃO copia mais o anterior (fica sem
--    número; a tela exige número novo quando o anterior tinha um) e recusa
--    número já usado na empresa com mensagem clara. Também passa a copiar o
--    dia_vencimento do contrato anterior (antes voltava ao padrão 10).
--
-- Ordem de aplicação: pode ir antes ou depois do front novo.
-- - Front novo antes: a tela já bloqueia duplicado e exige número novo na
--   renovação; só falta a garantia do banco contra corrida/outro caminho.
-- - Migration antes (front antigo): renovar sem número cria o contrato novo
--   sem número (não duplica mais); tentar salvar número repetido pelo
--   cadastro antigo ("salvar mesmo assim") passa a falhar com erro do banco.
-- Reexecutável (idempotente); sem DROP de dados.
-- =============================================================================

-- 1. Normalização -------------------------------------------------------------
update public.contratos
   set numero = nullif(btrim(numero), '')
 where numero is not null
   and numero is distinct from nullif(btrim(numero), '');

-- 2. Duplicados existentes: mantém o mais antigo, sufixa os seguintes --------
do $$
declare
  r record;
  v_base text;
  v_novo text;
  v_i integer;
begin
  for r in
    select id, empresa_id, numero,
           row_number() over (
             partition by empresa_id, lower(numero)
             order by criado_em, id
           ) as posicao
      from public.contratos
     where numero is not null
  loop
    if r.posicao > 1 then
      v_base := r.numero;
      v_i := r.posicao;
      loop
        v_novo := v_base || '-' || v_i;
        exit when not exists (
          select 1 from public.contratos
           where empresa_id = r.empresa_id
             and lower(numero) = lower(v_novo)
        );
        v_i := v_i + 1;
      end loop;
      update public.contratos set numero = v_novo where id = r.id;
    end if;
  end loop;
end $$;

-- 3. Unicidade por empresa ----------------------------------------------------
create unique index if not exists uq_contratos_empresa_numero
  on public.contratos (empresa_id, lower(btrim(numero)))
  where numero is not null and btrim(numero) <> '';

-- 4. Renovação com número novo (nunca copia o anterior) -----------------------
create or replace function public.renovar_contrato(p_contrato text, p_inicio date, p_fim date, p_valor numeric, p_numero text default null)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_novo    text;
  v_status  text;
  v_empresa text;
  v_numero  text := nullif(btrim(p_numero), '');
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.contratos', p_contrato);
  if auth.uid() is not null and coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_fim is not null and p_fim < p_inicio then
    raise exception 'O fim precisa ser depois do início' using errcode = '23514';
  end if;

  select status, empresa_id into v_status, v_empresa from public.contratos where id = p_contrato for update;
  if not found then
    raise exception 'Contrato não encontrado' using errcode = 'P0002';
  end if;
  if v_status = 'encerrado' then
    raise exception 'Contrato encerrado não pode ser renovado. Cadastre um novo contrato' using errcode = '23514';
  end if;
  if exists (select 1 from public.contratos where renovado_de = p_contrato) then
    raise exception 'Este contrato já foi renovado. Renove a versão mais recente' using errcode = '23514';
  end if;
  -- Lote 1 (decisão 8): número único por empresa, com mensagem clara
  -- (o índice uq_contratos_empresa_numero é a garantia final).
  if v_numero is not null and exists (
    select 1 from public.contratos
     where empresa_id = v_empresa and lower(btrim(numero)) = lower(v_numero)
  ) then
    raise exception 'Já existe um contrato com o número % nesta empresa. Use outro número', v_numero
      using errcode = '23505';
  end if;

  insert into public.contratos (fornecedor_id, tipo, numero, descricao, inicio, fim, valor, periodicidade, sla,
         contato_suporte, observacoes, renovado_de, detalhes, unidade_id, moeda, valor_moeda, forma_pagamento,
         cartao_final, pagamento_titular, renovacao_automatica, aviso_cancelamento_dias, reajuste_indice,
         reajuste_mes, multa_cancelamento, responsavel_id, centro_custo, categoria_despesa, dia_vencimento)
  select fornecedor_id, tipo, v_numero, descricao, p_inicio, p_fim,
         coalesce(p_valor, valor), periodicidade, sla, contato_suporte, observacoes, id, detalhes, unidade_id, moeda,
         valor_moeda, forma_pagamento, cartao_final, pagamento_titular, renovacao_automatica, aviso_cancelamento_dias,
         reajuste_indice, reajuste_mes, multa_cancelamento, responsavel_id, centro_custo, categoria_despesa, dia_vencimento
    from public.contratos where id = p_contrato
  returning id into v_novo;
  insert into public.contrato_itens (contrato_id, ativo_id, licenca_id, quantidade_contratada)
  select v_novo, ativo_id, licenca_id, quantidade_contratada from public.contrato_itens where contrato_id = p_contrato;
  update public.linhas_telefonicas set contrato_id = v_novo where contrato_id = p_contrato and status <> 'cancelada';
  -- O anterior termina na véspera do novo (se ainda não terminou)
  update public.contratos set fim = least(coalesce(fim, p_inicio - 1), p_inicio - 1)
   where id = p_contrato and (fim is null or fim >= p_inicio) and inicio <= p_inicio - 1;
  return v_novo;
end;
$function$;

revoke all on function public.renovar_contrato(text, date, date, numeric, text) from public, anon;
grant execute on function public.renovar_contrato(text, date, date, numeric, text) to authenticated;
