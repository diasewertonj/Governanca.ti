-- ==============================================================================
-- 21/12 · CHAMADOS: SEGURANÇA DA ABERTURA, AUTOR DA CONVERSA E SOLUÇÃO ANTERIOR
-- ------------------------------------------------------------------------------
-- Achados da bateria E2E (spec 18-chamados-perfis):
--   1. (Alta) quem não é da T.I. gravava, direto na tabela, um chamado que já
--      nascia "resolvido", com técnico, solução e resolvido_por da T.I.
--   2. (Alta) pelo mesmo caminho, o colaborador abria "admissão"/"desligamento"
--      (processos do RH), que o RH passava a ver.
--   3. (Média) a conversa gravava autor_nome/autor_papel como o navegador mandava.
--   4. (Baixa) reabrir_chamado() apagava a solução que falhou: o bloco
--      "Solução anterior" nunca aparecia.
--
-- As regras valem para o que chega pela API (papéis authenticated/anon). Os
-- gatilhos são SECURITY INVOKER de propósito: assim current_user diz quem grava.
-- As funções do banco (SECURITY DEFINER: monitor_virar_chamado, reabrir_chamado...)
-- rodam como dono e já fazem as próprias conferências.
-- Reexecutável; não apaga dados.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 4a. Coluna da solução anterior (antes da função que a usa)
-- ------------------------------------------------------------------------------
alter table public.chamados add column if not exists solucao_anterior jsonb;

comment on column public.chamados.solucao_anterior is
  'Solução que não resolveu (guardada por reabrir_chamado): causa, solucao, tipo, proximo_passo, tempo_min, resolvido_por, resolvido_em.';

-- ------------------------------------------------------------------------------
-- 1 e 2. Abertura de chamado por quem não é da T.I.
--   - só abre "suporte"; admissão/desligamento só o RH (tela do RH);
--   - nasce "aberto", sem técnico, solução, cancelamento, avaliação, SLA ou
--     anotações; reaberturas = 0;
--   - datas, nome/e-mail/cargo/setor de quem abre vêm do banco;
--   - equipamento só o da própria pessoa ou de uso geral da empresa.
-- A T.I. continua livre (já pode alterar o chamado depois de aberto).
-- ------------------------------------------------------------------------------
-- Quem não é da T.I. não lê a tabela ativos: a conferência do equipamento é
-- feita aqui (só responde sim/não para o próprio login)
create or replace function public.ativo_aceita_meu_chamado(p_ativo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.ativos a
     where a.id = p_ativo
       and a.empresa_id = public.empresa_atual()
       and (a.custodiante_id = public.meu_colaborador_id() or coalesce(a.uso_geral, false))
  )
$$;

revoke all on function public.ativo_aceita_meu_chamado(text) from public, anon;
grant execute on function public.ativo_aceita_meu_chamado(text) to authenticated;

create or replace function public.proteger_abertura_chamado()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_papel text;
  v_eu text;
  v_colab record;
begin
  -- Só o que vem pela API; funções do banco (dono) e o postgres seguem livres
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  v_papel := public.meu_papel();
  if v_papel in ('ti_admin', 'ti_suporte') then
    return new;
  end if;

  v_eu := public.meu_colaborador_id();
  if v_papel is null or v_eu is null then
    raise exception 'Sessão sem perfil ativo.' using errcode = 'insufficient_privilege';
  end if;

  -- Tipo: admissão e desligamento são processos do RH
  if new.tipo in ('onboarding', 'offboarding') then
    if v_papel <> 'rh' then
      raise exception 'Admissão e desligamento são abertos pelo RH.' using errcode = 'insufficient_privilege';
    end if;
  elsif new.tipo is distinct from 'suporte' then
    raise exception 'Tipo de chamado não permitido.' using errcode = 'insufficient_privilege';
  elsif new.onboarding is not null or new.offboarding is not null or new.colaborador_id is not null then
    raise exception 'Chamado comum não leva dados de admissão ou desligamento.' using errcode = 'insufficient_privilege';
  end if;

  -- Situação inicial: só "aberto", sem nada que é da T.I.
  if coalesce(new.status, 'aberto') <> 'aberto'
     or new.tecnico_responsavel_id is not null or new.tecnico_responsavel_nome is not null
     or new.resolucao_causa is not null or new.resolucao_solucao is not null or new.resolucao_tipo is not null
     or new.resolucao_proximo_passo is not null or new.resolucao_tempo_min is not null
     or new.resolvido_por is not null or new.resolvido_em is not null
     or new.cancelamento_motivo is not null or new.cancelamento_detalhe is not null or new.cancelado_por is not null
     or new.avaliacao is not null or new.avaliacao_comentario is not null
     or new.aguardando_motivo is not null or new.primeira_resposta_em is not null
     or new.anotacoes_processo is not null or new.solucao_anterior is not null
     or new.linha_id is not null
     or coalesce(new.reaberturas, 0) <> 0 then
    raise exception 'O chamado é aberto sem técnico, solução ou situação definida: isso é da T.I.'
      using errcode = 'insufficient_privilege';
  end if;

  -- Equipamento: só o que está com a pessoa ou de uso geral, da mesma empresa
  if new.ativo_id is not null and not public.ativo_aceita_meu_chamado(new.ativo_id) then
    raise exception 'Equipamento não está com você.' using errcode = 'insufficient_privilege';
  end if;

  -- O que o banco preenche
  new.status := 'aberto';
  new.reaberturas := 0;
  new.data_criacao := now();
  new.data_atualizacao := now();

  select c.nome, c.email, c.cargo, d.nome as setor
    into v_colab
    from public.colaboradores c
    left join public.departamentos d on d.id = c.setor_id
   where c.id = new.solicitante_id;
  if found then
    new.solicitante_nome := coalesce(v_colab.nome, new.solicitante_nome);
    new.solicitante_email := coalesce(v_colab.email, new.solicitante_email);
    new.solicitante_cargo := coalesce(v_colab.cargo, new.solicitante_cargo);
    new.solicitante_setor_nome := coalesce(v_colab.setor, new.solicitante_setor_nome);
  end if;

  return new;
end;
$$;

revoke all on function public.proteger_abertura_chamado() from public, anon, authenticated;

create or replace trigger trg_proteger_abertura_chamado
  before insert on public.chamados
  for each row
  execute function public.proteger_abertura_chamado();

-- ------------------------------------------------------------------------------
-- 3. Autor da mensagem vem do login (nome e papel do cadastro), não do navegador
-- ------------------------------------------------------------------------------
create or replace function public.preencher_autor_mensagem()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_eu text;
  v_nome text;
  v_role text;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  -- autor_id diferente de quem grava continua recusado pela política msg_enviar
  v_eu := public.meu_colaborador_id();
  new.data_envio := now();
  if v_eu is not null and new.autor_id = v_eu then
    select c.nome, c.role into v_nome, v_role from public.colaboradores c where c.id = v_eu;
    new.autor_nome := v_nome;
    new.autor_papel := coalesce(public.meu_papel(), v_role);
  end if;
  return new;
end;
$$;

revoke all on function public.preencher_autor_mensagem() from public, anon, authenticated;

create or replace trigger trg_preencher_autor_mensagem
  before insert on public.chamado_mensagens
  for each row
  execute function public.preencher_autor_mensagem();

-- ------------------------------------------------------------------------------
-- 4b. reabrir_chamado(): guarda a solução que falhou antes de limpar
--     (igual à versão de 20261217000200, mais a coluna solucao_anterior)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reabrir_chamado(p_chamado text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ti boolean := coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte');
  v_eu text := public.meu_colaborador_id();
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if v_eu is null then
    raise exception 'Sessão sem colaborador.' using errcode = 'insufficient_privilege';
  end if;
  if length(coalesce(btrim(p_motivo), '')) < 5 then
    raise exception 'Explique por que o problema continua.' using errcode = 'check_violation';
  end if;

  perform set_config('app.motivo_evento', btrim(p_motivo), true);
  perform set_config('app.via_funcao', '1', true);
  update public.chamados
     set status = case when tecnico_responsavel_id is null then 'aberto' else 'em_andamento' end,
         reaberturas = reaberturas + 1,
         -- 21/12: a solução que não resolveu continua visível na ficha
         solucao_anterior = case when resolucao_solucao is null then solucao_anterior
           else jsonb_build_object(
             'causa', resolucao_causa,
             'solucao', resolucao_solucao,
             'tipo', resolucao_tipo,
             'proximo_passo', resolucao_proximo_passo,
             'tempo_min', resolucao_tempo_min,
             'resolvido_por', resolvido_por,
             'resolvido_em', resolvido_em) end,
         resolucao_causa = null,
         resolucao_solucao = null,
         resolucao_tipo = null,
         resolucao_proximo_passo = null,
         resolucao_tempo_min = null,
         resolvido_por = null,
         resolvido_em = null,
         avaliacao = null,
         avaliacao_comentario = null
   where id = p_chamado
     and status = 'resolvido'
     and tipo = 'suporte'
     and (v_ti or solicitante_id = v_eu);
  if not found then
    perform set_config('app.motivo_evento', '', true);
    perform set_config('app.via_funcao', '', true);
    raise exception 'Não é possível reabrir este chamado.' using errcode = 'insufficient_privilege';
  end if;
  perform set_config('app.motivo_evento', '', true);
  perform set_config('app.via_funcao', '', true);

  -- O motivo também entra na conversa, para a T.I. ver no atendimento
  insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
  select gen_random_uuid()::text, p_chamado, c.id, c.nome, c.role, 'Reaberto: ' || btrim(p_motivo), false
    from public.colaboradores c where c.id = v_eu;
end;
$function$;

revoke all on function public.reabrir_chamado(text, text) from public, anon;
grant execute on function public.reabrir_chamado(text, text) to authenticated;
