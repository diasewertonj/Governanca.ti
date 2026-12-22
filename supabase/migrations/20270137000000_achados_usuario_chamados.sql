-- ==============================================================================
-- 22/12 · CHAMADOS: ACHADOS DO TESTE "COMO USUÁRIO"
-- ------------------------------------------------------------------------------
--   24. Assumir o chamado deixava "Aberto (na fila)": quem assume passa o chamado
--       para "Em atendimento" (gatilho, vale para a tela e para a API).
--   26. Chamado "Aguardando solicitante": a resposta de quem abriu não mudava nada
--       (prazo seguia pausado e o suporte não via). Agora a resposta pública de quem
--       abriu volta o chamado para "Em atendimento" (ou "Aberto", sem técnico) — o
--       histórico registra a mudança e o prazo volta a correr (a pausa é medida
--       pelo histórico).
--   27. Histórico mostrava "· usuário" para quem não lê o cadastro da T.I.: o
--       evento guarda o nome de quem fez (autor_nome, preenchido pelo banco).
--   28. Quem abriu edita título e descrição enquanto o chamado não for encerrado
--       (função editar_meu_chamado) e cancela com motivo mesmo depois de assumido.
-- Reexecutável; não apaga dados.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 24. Assumir = em atendimento
-- ------------------------------------------------------------------------------
create or replace function public.assumir_poe_em_atendimento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tipo = 'suporte'
     and old.tecnico_responsavel_id is null
     and new.tecnico_responsavel_id is not null
     and old.status = 'aberto'
     and new.status = 'aberto' then
    new.status := 'em_andamento';
  end if;
  return new;
end;
$$;

revoke all on function public.assumir_poe_em_atendimento() from public, anon, authenticated;

create or replace trigger trg_assumir_poe_em_atendimento
  before update on public.chamados
  for each row
  execute function public.assumir_poe_em_atendimento();

-- ------------------------------------------------------------------------------
-- 26. Resposta de quem abriu retoma o atendimento
-- ------------------------------------------------------------------------------
create or replace function public.resposta_do_solicitante_retoma()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.eh_nota_interna then
    return new;
  end if;
  update public.chamados c
     set status = case when c.tecnico_responsavel_id is null then 'aberto' else 'em_andamento' end
   where c.id = new.chamado_id
     and c.solicitante_id = new.autor_id
     and c.status = 'aguardando_terceiro'
     and c.aguardando_motivo = 'solicitante';
  return new;
end;
$$;

revoke all on function public.resposta_do_solicitante_retoma() from public, anon, authenticated;

create or replace trigger trg_resposta_do_solicitante_retoma
  after insert on public.chamado_mensagens
  for each row
  execute function public.resposta_do_solicitante_retoma();

-- ------------------------------------------------------------------------------
-- 27. Nome de quem fez, gravado no próprio evento do histórico
-- ------------------------------------------------------------------------------
alter table public.chamado_eventos add column if not exists autor_nome text;

comment on column public.chamado_eventos.autor_nome is
  'Nome de quem fez (preenchido pelo banco a partir de autor_id): quem abriu o chamado não lê o cadastro da T.I.';

create or replace function public.preencher_autor_evento_chamado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.autor_nome := case when new.autor_id is null then null
                         else (select c.nome from public.colaboradores c where c.id = new.autor_id) end;
  return new;
end;
$$;

revoke all on function public.preencher_autor_evento_chamado() from public, anon, authenticated;

create or replace trigger trg_preencher_autor_evento_chamado
  before insert on public.chamado_eventos
  for each row
  execute function public.preencher_autor_evento_chamado();

-- Eventos antigos: completa o nome (só onde falta)
update public.chamado_eventos e
   set autor_nome = c.nome
  from public.colaboradores c
 where c.id = e.autor_id
   and e.autor_nome is null;

-- ------------------------------------------------------------------------------
-- 28a. Quem abriu edita título e descrição (enquanto não encerrado)
-- ------------------------------------------------------------------------------
create or replace function public.editar_meu_chamado(p_chamado text, p_titulo text, p_descricao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu   text := public.meu_colaborador_id();
  v_c    public.chamados%rowtype;
  v_tit  text := btrim(coalesce(p_titulo, ''));
  v_desc text := btrim(coalesce(p_descricao, ''));
begin
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if v_eu is null then
    raise exception 'Sessão sem colaborador.' using errcode = 'insufficient_privilege';
  end if;
  if length(v_tit) < 3 or length(v_tit) > 150 then
    raise exception 'O título precisa ter de 3 a 150 caracteres.' using errcode = 'check_violation';
  end if;
  if length(v_desc) < 5 then
    raise exception 'Descreva o problema (pelo menos 5 caracteres).' using errcode = 'check_violation';
  end if;

  select * into v_c from public.chamados where id = p_chamado for update;
  if not found
     or v_c.solicitante_id is distinct from v_eu
     or v_c.tipo <> 'suporte'
     or v_c.status in ('resolvido', 'cancelado') then
    raise exception 'Só quem abriu edita o chamado, enquanto ele não for encerrado.' using errcode = 'insufficient_privilege';
  end if;

  if v_tit = v_c.titulo and v_desc = coalesce(v_c.descricao, '') then
    return;
  end if;

  -- O título mudado entra no histórico pelo gatilho (evento "dados"); a descrição, aqui
  update public.chamados
     set titulo = v_tit,
         descricao = v_desc,
         data_atualizacao = now()
   where id = p_chamado;
  if v_desc is distinct from coalesce(v_c.descricao, '') then
    insert into public.chamado_eventos (chamado_id, tipo, detalhe, autor_id)
    values (p_chamado, 'dados', 'descrição', v_eu);
  end if;
end;
$$;

revoke all on function public.editar_meu_chamado(text, text, text) from public, anon;
grant execute on function public.editar_meu_chamado(text, text, text) to authenticated;

-- ------------------------------------------------------------------------------
-- 28b. Cancelar: quem abriu cancela, com motivo, enquanto não encerrado (mesmo
--      depois de assumido). O técnico fica sabendo pela conversa.
--      (igual à versão de 20261217000200, só muda a regra de quem abriu)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancelar_chamado(p_chamado text, p_motivo text, p_detalhe text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ti     boolean := coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte');
  v_eu     text := public.meu_colaborador_id();
  v_c      public.chamados%rowtype;
  v_rotulo text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if v_eu is null then
    raise exception 'Sessão sem colaborador.' using errcode = 'insufficient_privilege';
  end if;
  if p_motivo = 'outro' and coalesce(btrim(p_detalhe), '') = '' then
    raise exception 'Motivo "outro": descreva o motivo do cancelamento.' using errcode = 'check_violation';
  end if;

  select * into v_c from public.chamados where id = p_chamado for update;
  if not found
     or v_c.status in ('resolvido', 'cancelado')
     or not (v_ti or (v_c.solicitante_id = v_eu and v_c.tipo = 'suporte')) then
    raise exception 'Não é possível cancelar este chamado.' using errcode = 'insufficient_privilege';
  end if;

  if v_c.tipo in ('onboarding', 'offboarding') then
    perform public.cancelar_processo(p_chamado, p_motivo, p_detalhe, false);
    return;
  end if;

  perform set_config('app.via_funcao', '1', true);
  update public.chamados
     set status = 'cancelado',
         cancelamento_motivo = p_motivo,
         cancelamento_detalhe = nullif(btrim(coalesce(p_detalhe, '')), ''),
         cancelado_por = v_eu
   where id = p_chamado;
  perform set_config('app.via_funcao', '', true);

  -- Quem abriu cancelou um chamado que já estava com a T.I.: o aviso fica na conversa
  if not v_ti and v_c.tecnico_responsavel_id is not null then
    v_rotulo := case p_motivo
      when 'duplicado' then 'duplicado'
      when 'engano' then 'aberto por engano'
      when 'sem_retorno' then 'sem retorno'
      else 'outro' end;
    insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
    select gen_random_uuid()::text, p_chamado, c.id, c.nome, c.role,
           'Cancelado por quem abriu (' || v_rotulo || ')'
             || coalesce(': ' || nullif(btrim(coalesce(p_detalhe, '')), ''), ''),
           false
      from public.colaboradores c where c.id = v_eu;
  end if;
end;
$function$;

revoke all on function public.cancelar_chamado(text, text, text) from public, anon;
grant execute on function public.cancelar_chamado(text, text, text) to authenticated;
