-- A1-02 · Cancelar admissão/desligamento com reversão.
-- Reexecutável (create or replace), sem DROP de dados.
--
--  * Todo passo feito pela T.I. conta (inclusive e-mail, arquivos e tarefas como "Bloquear
--    acessos"): o RH não cancela; a T.I. cancela com ciência.
--  * O lembrete diz o que desfazer em cada passo e vence no mesmo dia.
--  * Lembretes agendados dos passos (ex.: "excluir a caixa em X") são cancelados junto.
--  * Termo/recibo não assinado do processo é cancelado.
--  * No processo cancelado a T.I. reverte passo a passo (Desfazer); revertido o último,
--    o lembrete é concluído sozinho. Nada é devolvido por cima do que mudou depois; o passo
--    que a ficha já resolveu fecha com p_dados.ja_ajustado, sem mexer no inventário.
--  * "Acesso ao Nexus" e "cadastro" só revertem com o acesso/cadastro de fato inativos
--    (p_dados.inativar marca a pessoa como desligada).

-- O que precisa ser desfeito em um passo feito (mesmo texto de src/utils/reversao.ts)
create or replace function public.processo_acao_reversao(p_item text)
returns text
language sql
stable
set search_path = ''
as $$
  select case i.tipo
    when 'cadastro' then 'inativar o cadastro em Pessoas'
    when 'conta' then 'apagar ou bloquear a conta criada, no sistema de origem'
    when 'grupo_email' then 'tirar a pessoa do grupo'
    when 'equipamento' then 'recolher o equipamento'
    when 'acessorio' then 'recolher o acessório'
    when 'licenca' then 'liberar o assento da licença'
    when 'acesso_nexus' then 'bloquear o login em Pessoas e acessos'
    when 'entregar_linha' then 'recolher a linha'
    when 'tarefa' then case when lower(btrim(i.titulo)) like 'bloquear acesso%'
                            then 'desbloquear a entrada no Microsoft 365 / Google Workspace'
                            else 'desfazer a tarefa' end
    when 'email' then case i.destino
      when 'redirecionar' then 'tirar o encaminhamento para ' || coalesce(d.nome, 'outra pessoa')
      when 'compartilhada' then 'voltar a caixa ao normal e tirar o acesso de ' || coalesce(d.nome, 'outra pessoa')
      when 'resposta_automatica' then 'desligar a resposta automática'
      when 'transferir' then 'desfazer a transferência para ' || coalesce(d.nome, 'outra pessoa')
      when 'excluir' then 'restaurar a caixa excluída'
      else 'conferir a caixa e devolver o acesso à pessoa' end
    when 'dados_drive' then case i.destino
      when 'transferir' then 'devolver os arquivos e tirar o acesso de ' || coalesce(d.nome, 'outra pessoa')
      when 'excluir' then 'restaurar os arquivos excluídos'
      else 'conferir e devolver os arquivos à pessoa' end
    when 'encerrar_recurso' then (case
      when r.tipo = 'acessorio' then 'entregar o acessório de novo'
      when i.destino = 'suspender' then 'reativar a conta no sistema de origem'
      when i.destino = 'excluir' then 'recriar ou restaurar a conta no sistema de origem'
      when i.destino = 'transferir' then 'devolver a conta e tirar o acesso de ' || coalesce(d.nome, 'outra pessoa')
      else 'conferir a conta no sistema de origem' end) || ' (a observação da ficha não volta: confira)'
    when 'devolver_equipamento' then 'entregar o equipamento de volta à pessoa'
    when 'liberar_licenca' then 'devolver a licença à pessoa'
    when 'liberar_linha' then 'devolver a linha à pessoa'
    else 'desfazer'
  end
  from public.processo_itens i
  left join public.colaboradores d on d.id = i.destino_colaborador_id
  left join public.colaborador_recursos r on r.id = i.recurso_id
  where i.id = p_item
$$;
revoke all on function public.processo_acao_reversao(text) from public, anon, authenticated;

create or replace function public.cancelar_processo(p_chamado text, p_motivo text, p_detalhe text, p_ciente boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     text := public.meu_colaborador_id();
  v_papel  text := coalesce(public.meu_papel(), '');
  v_c      public.chamados%rowtype;
  v_feitos text;
  v_reverter text;
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if v_eu is null or v_papel not in ('ti_admin', 'ti_suporte', 'rh') then
    raise exception 'Apenas a T.I. ou o RH cancelam uma admissão ou um desligamento.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_c from public.chamados where id = p_chamado for update;
  if not found or v_c.tipo not in ('onboarding', 'offboarding') or v_c.status in ('resolvido', 'cancelado') then
    raise exception 'Não é possível cancelar este processo.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_detalhe), '') = '' then
    raise exception 'Para cancelar uma admissão ou um desligamento, descreva o motivo.' using errcode = 'check_violation';
  end if;

  -- A1-02: qualquer passo feito conta (só o "termo" de processos antigos fica fora)
  select string_agg(i.titulo, '; ' order by i.ordem, i.titulo),
         string_agg(i.titulo || ' (' || public.processo_acao_reversao(i.id) || ')', '; ' order by i.ordem, i.titulo)
    into v_feitos, v_reverter
    from public.processo_itens i
   where i.chamado_id = p_chamado and i.status = 'feito' and i.tipo <> 'termo';

  if v_feitos is not null and v_papel = 'rh' then
    raise exception 'A T.I. já fez passos que mudam cadastro, acesso ou inventário (%). Peça o cancelamento à T.I. pela conversa: ela reverte esses passos.', v_feitos
      using errcode = 'check_violation';
  end if;
  if v_feitos is not null and not coalesce(p_ciente, false) then
    raise exception 'Estes passos já foram feitos e precisam ser revertidos: %. Confirme que vai revertê-los para cancelar.', v_feitos
      using errcode = 'check_violation';
  end if;

  -- Admissão ligada a quem já existia: cadastro e acesso são da pessoa, não deste processo
  update public.processo_itens i
     set status = 'pendente', observacao = 'Mantido: a pessoa já existia antes deste processo'
   where i.chamado_id = p_chamado and i.status = 'feito' and v_c.tipo = 'onboarding'
     and ((i.tipo = 'cadastro' and not exists (select 1 from public.cadastro_eventos e
             where e.entidade = 'colaboradores' and e.registro = v_c.colaborador_id
               and e.acao = 'criado' and e.em >= v_c.data_criacao))
       or (i.tipo = 'acesso_nexus' and exists (select 1 from public.vinculos x
             where x.colaborador_id = v_c.colaborador_id and x.empresa_id = v_c.empresa_id
               and x.criado_em < v_c.data_criacao)));
  -- o lembrete lista só o que de fato se reverte
  select string_agg(i.titulo, '; ' order by i.ordem, i.titulo),
         string_agg(i.titulo || ' (' || public.processo_acao_reversao(i.id) || ')', '; ' order by i.ordem, i.titulo)
    into v_feitos, v_reverter
    from public.processo_itens i
   where i.chamado_id = p_chamado and i.status = 'feito' and i.tipo <> 'termo';

  perform set_config('app.via_funcao', '1', true);
  update public.chamados
     set status = 'cancelado',
         cancelamento_motivo = p_motivo,
         cancelamento_detalhe = btrim(p_detalhe),
         cancelado_por = v_eu
   where id = p_chamado;
  perform set_config('app.via_funcao', '', true);

  -- Termo/recibo ainda não assinado deixa de valer, e o lembrete de coletar assinatura também
  perform public.cancelar_termos_nao_assinados(p_chamado, 'Processo cancelado: ' || btrim(p_detalhe));
  update public.lembretes
     set status = 'cancelado', observacao_conclusao = 'Processo cancelado'
   where chamado_id = p_chamado and status = 'aberto' and titulo like 'Coletar assinatura do termo%';

  -- Agendamentos dos passos não valem mais (ex.: excluir a caixa em tal dia)
  update public.lembretes
     set status = 'cancelado', observacao_conclusao = 'Processo cancelado'
   where chamado_id = p_chamado and status = 'aberto' and item_id is not null;

  if v_feitos is not null then
    insert into public.lembretes (titulo, descricao, vence_em, chamado_id, colaborador_id, criado_por)
    values ('Reverter passos do processo cancelado — ' || v_c.codigo,
            'Processo cancelado com passos já feitos. Reverter: ' || v_reverter || '. Motivo: ' || btrim(p_detalhe),
            current_date, p_chamado, v_c.colaborador_id, v_eu);
  end if;

  -- Cancelado pelo RH: a T.I. vê o motivo na conversa do processo
  if v_papel = 'rh' then
    insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
    select gen_random_uuid()::text, p_chamado, c.id, c.nome, c.role, 'Processo cancelado pelo RH: ' || btrim(p_detalhe), false
      from public.colaboradores c where c.id = v_eu;
  end if;
end;
$$;
revoke all on function public.cancelar_processo(text, text, text, boolean) from public, anon;
grant execute on function public.cancelar_processo(text, text, text, boolean) to authenticated;

-- Desfazer passo (igual ao de 20261217000200, agora também no processo cancelado)
CREATE OR REPLACE FUNCTION public.desfazer_item_processo(p_item text, p_motivo text, p_dados jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_item    public.processo_itens%rowtype;
  v_chamado public.chamados%rowtype;
  v_ativo   public.ativos%rowtype;
  v_rec     public.colaborador_recursos%rowtype;
  v_linha   public.linhas_telefonicas%rowtype;
  v_custodia public.historico_custodia%rowtype;
  v_mov     public.estoque_movimentos%rowtype;
  v_colab   text;
  v_motivo  text := btrim(coalesce(p_motivo, ''));
  v_termo   record;
  v_rotulo  text;
  v_saidas  int;
  v_devol   int;
  v_ids     jsonb;
  v_id      text;
  v_ajustado boolean := coalesce(p_dados ->> 'ja_ajustado', '') = 'true';
  v_inativar boolean := coalesce(p_dados ->> 'inativar', '') = 'true';
  v_bloqueio text;
  v_devolvido boolean := false;
  v_criada_aqui boolean;  -- o cadastro nasceu nesta admissão
  v_login_antes boolean;  -- o login nesta empresa é anterior ao processo
begin
  -- 13.1: registro de outra empresa é recusado
  perform public.exigir_mesma_empresa('public.processo_itens', p_item);
  if auth.uid() is null or coalesce(public.meu_papel(), '') not in ('ti_admin', 'ti_suporte') then
    raise exception 'Apenas a T.I. desfaz passos do processo' using errcode = '42501';
  end if;
  if length(v_motivo) < 5 then
    raise exception 'Explique o motivo para desfazer o passo.' using errcode = '23514';
  end if;

  select * into v_item from public.processo_itens where id = p_item for update;
  if not found then
    raise exception 'Item não encontrado ou sem permissão' using errcode = '42501';
  end if;
  select * into v_chamado from public.chamados where id = v_item.chamado_id for update;
  if v_chamado.status = 'resolvido' then
    raise exception 'O processo já foi encerrado: reabra o processo para desfazer o passo.' using errcode = '23514';
  end if;
  if v_item.status = 'pendente' then
    raise exception 'Este passo ainda está pendente.' using errcode = '23514';
  end if;
  v_colab := v_chamado.colaborador_id;
  v_criada_aqui := exists (select 1 from public.cadastro_eventos e
                            where e.entidade = 'colaboradores' and e.registro = v_colab
                              and e.acao = 'criado' and e.em >= v_chamado.data_criacao);
  v_login_antes := exists (select 1 from public.vinculos x
                            where x.colaborador_id = v_colab and x.empresa_id = v_chamado.empresa_id
                              and x.criado_em < v_chamado.data_criacao);

  if (v_ajustado or v_inativar) and v_chamado.status <> 'cancelado' then
    raise exception 'Isso só vale em processo cancelado.' using errcode = '23514';
  end if;

  -- A1-02: no processo cancelado só se reverte o que foi feito, sem passar por cima do que veio depois
  if v_chamado.status = 'cancelado' then
    if v_item.status <> 'feito' then
      raise exception 'O processo foi cancelado: só dá para reverter passos feitos.' using errcode = '23514';
    end if;

    -- Admissão cancelada: acesso e cadastro não se "declaram" revertidos
    if v_inativar then
      if v_item.tipo not in ('cadastro', 'acesso_nexus') then
        raise exception 'Só os passos de cadastro e de acesso inativam a pessoa.' using errcode = '23514';
      end if;
      if v_colab = public.meu_colaborador_id() then
        raise exception 'Você não pode inativar o seu próprio cadastro.' using errcode = '23514';
      end if;
      if exists (select 1 from public.processo_itens i
                  where i.chamado_id = v_chamado.id and i.status = 'feito'
                    and i.tipo not in ('cadastro', 'acesso_nexus', 'tarefa', 'termo', 'email', 'dados_drive')) then
        raise exception 'Reverta antes os passos de contas, equipamentos, acessórios, licenças e linhas.' using errcode = '23514';
      end if;
      if v_chamado.tipo <> 'onboarding' or not v_criada_aqui then
        raise exception 'Esta pessoa já existia antes desta admissão: o cadastro não é inativado por aqui. Se ela deve sair, abra um desligamento.' using errcode = '23514';
      end if;
      update public.colaboradores set status = 'desligado' where id = v_colab and status <> 'desligado';
    end if;
    -- acesso ativo NESTA empresa: vínculo do login, cadastro não desligado e login não bloqueado
    if v_item.tipo = 'acesso_nexus' and not v_login_antes and exists (
         select 1 from public.vinculos x
           join public.colaboradores c on c.id = x.colaborador_id
           join auth.users u on u.id = x.auth_user_id
          where x.colaborador_id = v_colab and x.empresa_id = v_chamado.empresa_id
            and c.status <> 'desligado' and (u.banned_until is null or u.banned_until <= now())) then
      raise exception '%', case when v_chamado.tipo = 'onboarding' and v_criada_aqui
          then 'O login no Nexus ainda está ativo: use "Inativar cadastro" (ou remova o acesso em Pessoas e acessos) e depois reverta.'
          else 'Esta pessoa já existia: remova o acesso dela em Pessoas e acessos e depois reverta.' end
        using errcode = '23514';
    end if;
    if v_item.tipo = 'cadastro' and v_criada_aqui
       and exists (select 1 from public.colaboradores c where c.id = v_colab and c.status <> 'desligado') then
      raise exception 'O cadastro ainda está ativo: use "Inativar cadastro".' using errcode = '23514';
    end if;

    -- trava a ficha antes de conferir (duas abas não revertem por cima uma da outra)
    perform 1 from public.colaborador_recursos where id = v_item.recurso_id for update;

    if v_item.tipo in ('encerrar_recurso', 'devolver_equipamento', 'liberar_licenca', 'liberar_linha') then
      -- v_bloqueio: por que não dá para devolver; v_devolvido: a pessoa já recebeu de volta
      if exists (select 1 from public.colaboradores c where c.id = v_colab and c.status = 'desligado') then
        v_bloqueio := 'A pessoa já está desligada: não há o que devolver a ela.';
      elsif exists (select 1 from public.chamados o
                     where o.colaborador_id = v_colab and o.id <> v_chamado.id
                       and o.tipo in ('onboarding', 'offboarding') and o.status <> 'cancelado'
                       and o.data_criacao > v_chamado.data_criacao) then
        v_bloqueio := 'Há outro processo desta pessoa depois deste: ajuste pela ficha.';
      elsif v_item.tipo = 'encerrar_recurso' then
        select * into v_rec from public.colaborador_recursos where id = v_item.recurso_id;
        if not found then
          v_bloqueio := 'Este item já mudou na ficha da pessoa depois deste processo: ajuste por lá.';
        elsif v_rec.status = 'ativo' then
          v_devolvido := true;
        elsif v_rec.chamado_encerramento is distinct from v_chamado.id then
          v_bloqueio := 'Este item já mudou na ficha da pessoa depois deste processo: ajuste por lá.';
        end if;
      elsif v_item.tipo = 'devolver_equipamento' then
        perform 1 from public.ativos where id = v_item.ativo_id for update;
        if exists (
             select 1 from public.historico_custodia h
              where h.ativo_id = v_item.ativo_id
                and (h.colaborador_id is distinct from v_colab
                     or h.motivo_devolucao not like 'Devolução no desligamento ' || v_chamado.codigo || '%')
                and h.data_entrega >= (select max(h2.data_devolucao) from public.historico_custodia h2
                                        where h2.ativo_id = v_item.ativo_id and h2.colaborador_id = v_colab
                                          and h2.motivo_devolucao like 'Devolução no desligamento ' || v_chamado.codigo || '%')) then
          v_bloqueio := 'O equipamento passou por outra pessoa depois deste processo: ajuste pela ficha do ativo.';
        elsif not exists (select 1 from public.ativos x where x.id = v_item.ativo_id
                            and x.custodiante_id is null and x.status in ('disponivel', 'manutencao')) then
          v_bloqueio := 'O equipamento já foi entregue a outra pessoa ou mudou de situação: ajuste pela ficha do ativo.';
        end if;
      elsif v_item.tipo = 'liberar_licenca' then
        perform 1 from public.licencas_software where id = v_item.licenca_id for update;
        if exists (select 1 from public.licenca_atribuicoes x
                    where x.licenca_id = v_item.licenca_id and x.colaborador_id = v_colab and x.inicio > v_item.concluido_em) then
          v_bloqueio := 'A licença desta pessoa mudou depois deste processo: ajuste pela ficha do software.';
        elsif not exists (select 1 from public.licencas_software l where l.id = v_item.licenca_id) then
          v_bloqueio := 'A licença não existe mais.';
        elsif exists (select 1 from public.licencas_software l
                       where l.id = v_item.licenca_id and coalesce(l.colaboradores_ids, '[]'::jsonb) ? v_colab) then
          v_devolvido := true;
        end if;
      else
        select * into v_linha from public.linhas_telefonicas where id = v_item.linha_id for update;
        if not found or v_linha.status = 'cancelada' then
          v_bloqueio := 'A linha foi cancelada: reative pela ficha da linha.';
        elsif exists (select 1 from public.linha_atribuicoes x
                       where x.linha_id = v_item.linha_id and x.colaborador_id <> v_colab and x.inicio > v_item.concluido_em) then
          v_bloqueio := 'A linha passou por outra pessoa depois deste processo: ajuste pela ficha da linha.';
        elsif v_linha.colaborador_id = v_colab then
          v_devolvido := true;
        elsif v_linha.colaborador_id is not null then
          v_bloqueio := 'A linha já está com outra pessoa: ajuste pela ficha da linha.';
        end if;
      end if;

      if v_ajustado then
        if v_bloqueio is null and not v_devolvido then
          raise exception 'Este passo ainda pode ser revertido: use "Reverter".' using errcode = '23514';
        end if;
      elsif v_bloqueio is not null then
        raise exception '%', v_bloqueio using errcode = '23514';
      end if;
    elsif v_ajustado then
      if v_item.tipo = 'equipamento' then
        if exists (select 1 from public.ativos x
                    where x.custodiante_id = v_colab
                      and x.id in (select y from jsonb_array_elements_text(
                                     jsonb_build_array(v_item.ativo_id) || coalesce(v_item.ativos_extras, '[]'::jsonb)) y)) then
          raise exception 'O equipamento ainda está com a pessoa: faça a devolução pela ficha do ativo.' using errcode = '23514';
        end if;
      elsif v_item.tipo in ('conta', 'grupo_email', 'acessorio') then
        if exists (select 1 from public.colaborador_recursos r where r.id = v_item.recurso_id and r.status = 'ativo') then
          raise exception 'O item ainda está ativo na ficha da pessoa: encerre por lá ou use "Reverter".' using errcode = '23514';
        end if;
      elsif v_item.tipo = 'licenca' then
        if exists (select 1 from public.licencas_software l
                    where l.id = v_item.licenca_id and coalesce(l.colaboradores_ids, '[]'::jsonb) ? v_colab) then
          raise exception 'A pessoa ainda ocupa o assento: use "Reverter".' using errcode = '23514';
        end if;
      else
        raise exception 'Este passo se resolve pelo botão "Reverter".' using errcode = '23514';
      end if;
    end if;
  end if;

  -- Já resolvido pela ficha: só fecha o passo, sem mexer no inventário
  if v_ajustado then
    update public.processo_itens
       set status = 'pendente',
           observacao = case when v_bloqueio is not null then 'Não devolvido (' || v_bloqueio || '): '
                             when v_devolvido then 'Já estava com a pessoa: '
                             else 'Ajustado pela ficha: ' end || v_motivo
     where id = v_item.id;
  end if;

  if v_item.status = 'feito' and not v_ajustado then
    -- Admissão ----------------------------------------------------------------------------
    if v_item.tipo = 'cadastro' then
      if exists (select 1 from public.processo_itens i
                  where i.chamado_id = v_chamado.id and i.id <> v_item.id and i.status = 'feito'
                    and i.tipo in ('conta', 'grupo_email', 'equipamento', 'acessorio', 'licenca', 'entregar_linha', 'acesso_nexus')) then
        raise exception 'Desfaça antes os passos que já usam esta pessoa (contas, equipamentos, acessórios, licenças, linhas e acesso).'
          using errcode = '23514';
      end if;
      -- cancelado: o processo continua mostrando de quem era
      if v_chamado.status <> 'cancelado' then
        update public.chamados set colaborador_id = null where id = v_chamado.id;
      end if;

    elsif v_item.tipo in ('conta', 'grupo_email', 'acessorio') then
      if v_item.recurso_id is not null then
        select * into v_rec from public.colaborador_recursos where id = v_item.recurso_id for update;
        if found and v_rec.status <> 'ativo' then
          raise exception 'Este item já foi encerrado na ficha da pessoa: ajuste por lá.' using errcode = '23514';
        end if;
      end if;
      if v_item.tipo = 'acessorio' then
        if exists (select 1 from public.termos_responsabilidade t
                    where t.chamado_id = v_chamado.id and t.cancelado_em is null
                      and (t.status_assinatura = 'assinado' or t.aceite_colaborador_em is not null)) then
          raise exception 'O termo deste processo já foi assinado: devolva o acessório pela ficha da pessoa.' using errcode = '23514';
        end if;
        v_rotulo := 'Entrega desfeita no checklist ' || v_chamado.codigo || ' (' || v_item.titulo || ')';
        select count(*) into v_saidas from public.estoque_movimentos m
         where m.chamado_id = v_chamado.id and m.colaborador_id is not distinct from v_colab and m.tipo = 'saida'
           and (m.motivo = v_item.titulo or m.motivo like v_item.titulo || ' — %');
        select count(*) into v_devol from public.estoque_movimentos m
         where m.chamado_id = v_chamado.id and m.tipo = 'devolucao' and m.motivo like v_rotulo || '%';
        if v_saidas > v_devol then
          select * into v_mov from public.estoque_movimentos m
           where m.chamado_id = v_chamado.id and m.colaborador_id is not distinct from v_colab and m.tipo = 'saida'
             and (m.motivo = v_item.titulo or m.motivo like v_item.titulo || ' — %')
           order by m.criado_em desc limit 1;
          insert into public.estoque_movimentos (item_id, tipo, quantidade, colaborador_id, chamado_id, motivo, criado_por)
          values (v_mov.item_id, 'devolucao', v_mov.quantidade, v_colab, v_chamado.id, v_rotulo || ': ' || v_motivo,
                  public.meu_colaborador_id());
        end if;
        perform public.cancelar_termos_nao_assinados(v_chamado.id, 'Entrega de ' || v_item.titulo || ' desfeita no checklist: ' || v_motivo);
      end if;
      if nullif(p_dados ->> 'liberar_licenca_id', '') is not null and v_colab is not null then
        perform public.revogar_licenca(p_dados ->> 'liberar_licenca_id', v_colab);
      end if;
      update public.processo_itens set recurso_id = null where id = v_item.id;
      if v_item.recurso_id is not null then
        delete from public.colaborador_recursos where id = v_item.recurso_id;
      end if;

    elsif v_item.tipo = 'equipamento' then
      -- Ativo principal e os extras do kit
      v_ids := jsonb_build_array(v_item.ativo_id) || coalesce(v_item.ativos_extras, '[]'::jsonb);
      for v_id in select x from jsonb_array_elements_text(v_ids) x loop
        select * into v_ativo from public.ativos where id = v_id for update;
        if not found or v_ativo.custodiante_id is distinct from v_colab then
          raise exception 'O equipamento % já não está com esta pessoa: ajuste pela ficha do ativo.', coalesce(v_ativo.tag, '')
            using errcode = '23514';
        end if;
        for v_termo in
          select t.codigo, t.status_assinatura, t.aceite_colaborador_em
            from public.termos_responsabilidade t
           where t.chamado_id = v_chamado.id and t.cancelado_em is null
             and coalesce(t.ativo_ids, '[]'::jsonb) ? v_ativo.id
        loop
          if v_termo.status_assinatura = 'assinado' or v_termo.aceite_colaborador_em is not null then
            raise exception 'O termo % já foi assinado com este equipamento: faça a devolução pela ficha do ativo.', v_termo.codigo
              using errcode = '23514';
          end if;
        end loop;
      end loop;
      for v_id in select x from jsonb_array_elements_text(v_ids) x loop
        select * into v_ativo from public.ativos where id = v_id;
        perform public.cancelar_termos_nao_assinados(v_chamado.id, 'Entrega de ' || v_ativo.tag || ' desfeita no checklist: ' || v_motivo, v_ativo.id);
        update public.historico_custodia
           set data_devolucao = current_date,
               motivo_devolucao = 'Entrega desfeita no checklist ' || v_chamado.codigo || ': ' || v_motivo
         where ativo_id = v_ativo.id and colaborador_id = v_colab and data_devolucao is null;
        update public.ativos
           set custodiante_id = null, status = 'disponivel', data_entrega_atual = null
         where id = v_ativo.id;
      end loop;

    elsif v_item.tipo = 'licenca' then
      if v_item.licenca_id is not null and v_colab is not null then
        perform public.revogar_licenca(v_item.licenca_id, v_colab);
      end if;

    elsif v_item.tipo = 'entregar_linha' then
      update public.linhas_telefonicas
         set colaborador_id = null
       where colaborador_id = v_colab and status <> 'cancelada'
         and (id = v_item.linha_id
              or regexp_replace(numero, '\D', '', 'g') = regexp_replace(coalesce(v_item.identificador, ''), '\D', '', 'g'));

    -- Desligamento ------------------------------------------------------------------------
    elsif v_item.tipo = 'encerrar_recurso' then
      update public.colaborador_recursos
         set status = 'ativo', encerrado_em = null, encerrado_por = null, chamado_encerramento = null
       where id = v_item.recurso_id;

    elsif v_item.tipo = 'devolver_equipamento' then
      select * into v_ativo from public.ativos where id = v_item.ativo_id for update;
      if not found or v_ativo.custodiante_id is not null or v_ativo.status not in ('disponivel', 'manutencao') then
        raise exception 'O equipamento já foi entregue a outra pessoa ou mudou de situação: ajuste pela ficha do ativo.'
          using errcode = '23514';
      end if;
      select * into v_custodia from public.historico_custodia h
       where h.ativo_id = v_ativo.id and h.colaborador_id = v_colab
         and h.motivo_devolucao like 'Devolução no desligamento ' || v_chamado.codigo || '%'
       order by h.data_entrega desc limit 1;
      if found then
        update public.historico_custodia set data_devolucao = null, motivo_devolucao = null where id = v_custodia.id;
      else
        insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, observacoes)
        select 'cust-' || gen_random_uuid(), v_ativo.id, c.id, c.nome, current_date, 'Devolução desfeita no desligamento ' || v_chamado.codigo
          from public.colaboradores c where c.id = v_colab;
      end if;
      update public.ativos
         set custodiante_id = v_colab, status = 'em_uso', data_entrega_atual = coalesce(v_custodia.data_entrega, current_date)
       where id = v_ativo.id;

    elsif v_item.tipo = 'liberar_licenca' then
      perform public.alocar_licenca(v_item.licenca_id, v_colab);

    elsif v_item.tipo = 'liberar_linha' then
      select * into v_linha from public.linhas_telefonicas where id = v_item.linha_id for update;
      if found then
        if v_linha.status = 'cancelada' then
          raise exception 'A linha foi cancelada: reative pela ficha da linha.' using errcode = '23514';
        end if;
        if v_linha.colaborador_id is not null and v_linha.colaborador_id <> v_colab then
          raise exception 'A linha já está com outra pessoa: ajuste pela ficha da linha.' using errcode = '23514';
        end if;
        update public.linhas_telefonicas set colaborador_id = v_colab where id = v_linha.id;
      end if;
    end if;
  end if;

  update public.processo_itens
     set status = 'pendente',
         observacao = case when v_chamado.status = 'cancelado'
                             and ((tipo = 'cadastro' and not v_criada_aqui) or (tipo = 'acesso_nexus' and v_login_antes))
                           then 'Mantido: a pessoa já existia antes deste processo'
                           else 'Desfeito: ' || v_motivo end,
         identificador = case when tipo in ('conta', 'grupo_email', 'acessorio', 'equipamento', 'entregar_linha') then null else identificador end,
         ativo_id = case when tipo = 'equipamento' then null else ativo_id end,
         ativos_extras = case when tipo = 'equipamento' then '[]'::jsonb else ativos_extras end,
         licenca_id = case when tipo = 'licenca' then null else licenca_id end,
         destino = null,
         destino_colaborador_id = null,
         condicao = null
   where id = v_item.id and not v_ajustado;

  -- Revertido o último passo do processo cancelado: o lembrete da reversão se conclui
  if v_chamado.status = 'cancelado'
     and not exists (select 1 from public.processo_itens i
                      where i.chamado_id = v_chamado.id and i.status = 'feito' and i.tipo <> 'termo') then
    update public.lembretes
       set status = 'feito', observacao_conclusao = 'Todos os passos foram revertidos no checklist'
     where chamado_id = v_chamado.id and status = 'aberto'
       and titulo like 'Reverter passos do processo cancelado%';
  end if;
end;
$function$;
revoke all on function public.desfazer_item_processo(text, text, jsonb) from public, anon;
grant execute on function public.desfazer_item_processo(text, text, jsonb) to authenticated;
