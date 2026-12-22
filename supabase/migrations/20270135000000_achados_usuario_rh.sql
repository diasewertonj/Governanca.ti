-- Achados do teste "como usuário" (22/12) — processos do RH (admissão e desligamento).
-- Reexecutável (create or replace / drop ... if exists), sem DROP de dados.
--
-- 10/13) Setor e local do equipamento acompanham o checklist:
--        entregue na admissão  -> setor (e local) da pessoa que recebe;
--        recolhido/desfeito    -> volta ao setor de T.I. e ao local "Estoque de T.I.".
-- 12/42) RH altera o pedido enquanto é seguro (editar_pedido_processo) e cancela com motivo
--        enquanto a T.I. não fez nenhum passo que mude cadastro/acesso/inventário.
--        Desligamento ganha o tipo (sem justa causa, pedido de demissão...).
-- 16)    Destinos coerentes por tipo de passo: caixa de e-mail (encaminhar, resposta automática,
--        caixa compartilhada...), arquivos (transferir, arquivar...) e conta (suspender...).

-- 10/13 --------------------------------------------------------------------------------------------
-- Setor da T.I. da empresa: código "TI", nome "T.I."/"TI" ou "Tecnologia..." (o de código vence)
create or replace function public.setor_ti_da_empresa(p_empresa text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
    from public.departamentos d
   where d.empresa_id = p_empresa
     and coalesce(d.ativo, true)
     and (upper(btrim(coalesce(d.codigo, ''))) in ('TI', 'T.I.')
          or upper(regexp_replace(d.nome, '[^[:alpha:]]', '', 'g')) = 'TI'
          or d.nome ilike 'tecnologia%')
   order by (upper(btrim(coalesce(d.codigo, ''))) in ('TI', 'T.I.')) desc, d.nome, d.id
   limit 1
$$;
revoke all on function public.setor_ti_da_empresa(text) from public, anon, authenticated;

create or replace function public.processo_item_setor_ativo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colab      text;
  v_setor      text;
  v_setor_nome text;
  v_ids        text[];
begin
  if new.tipo not in ('equipamento', 'devolver_equipamento') or new.status is not distinct from old.status then
    return new;
  end if;

  if (new.tipo = 'equipamento' and new.status = 'feito')
     or (new.tipo = 'devolver_equipamento' and old.status = 'feito') then
    -- Entregue (ou devolução desfeita): o equipamento é do setor de quem está com ele (não fica "T.I.")
    select c.colaborador_id into v_colab from public.chamados c where c.id = new.chamado_id;
    select co.setor_id, d.nome into v_setor, v_setor_nome
      from public.colaboradores co
      left join public.departamentos d on d.id = co.setor_id
     where co.id = v_colab;
    if v_setor is null then
      return new;
    end if;
    v_ids := case
      when new.tipo = 'devolver_equipamento' then array[new.ativo_id]
      else array(select x from jsonb_array_elements_text(jsonb_build_array(new.ativo_id) || coalesce(new.ativos_extras, '[]'::jsonb)) x
                  where x is not null)
    end;
    update public.ativos a
       set setor_id = v_setor,
           localizacao_fisica = coalesce(v_setor_nome, a.localizacao_fisica),
           local_id = null
     where a.id = any(v_ids)
       and a.custodiante_id = v_colab;

  elsif (new.tipo = 'devolver_equipamento' and new.status = 'feito')
     or (new.tipo = 'equipamento' and old.status = 'feito') then
    -- Recolhido no desligamento (ou entrega desfeita): volta ao estoque da T.I.
    v_ids := case
      when new.tipo = 'devolver_equipamento' then array[new.ativo_id]
      else array(select x from jsonb_array_elements_text(jsonb_build_array(old.ativo_id) || coalesce(old.ativos_extras, '[]'::jsonb)) x
                  where x is not null)
    end;
    update public.ativos a
       set setor_id = coalesce(public.setor_ti_da_empresa(a.empresa_id), a.setor_id),
           localizacao_fisica = 'Estoque de T.I.',
           local_id = (select l.id from public.locais l
                        where l.empresa_id = a.empresa_id and l.ativo
                          and lower(btrim(l.nome)) = 'estoque de t.i.'
                        order by (l.unidade_id is not distinct from a.unidade_id) desc, l.id
                        limit 1)
     where a.id = any(v_ids)
       and a.custodiante_id is null
       and a.status in ('disponivel', 'manutencao');
  end if;
  return new;
end;
$$;
revoke all on function public.processo_item_setor_ativo() from public, anon, authenticated;

drop trigger if exists trg_processo_item_setor_ativo on public.processo_itens;
create trigger trg_processo_item_setor_ativo
  after update of status on public.processo_itens
  for each row execute function public.processo_item_setor_ativo();

-- 16 -----------------------------------------------------------------------------------------------
alter table public.processo_itens drop constraint if exists processo_itens_destino_check;
alter table public.processo_itens add constraint processo_itens_destino_check
  check (destino is null or destino in ('suspender', 'excluir', 'manter', 'transferir', 'outro',
                                        'redirecionar', 'resposta_automatica', 'compartilhada', 'arquivar'));

-- Só valida quando o destino (ou quem recebe, ou a situação) muda: registros antigos ficam como estão
create or replace function public.processo_item_destino_coerente()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_validos text[];
begin
  if new.destino is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.destino is not distinct from old.destino
     and new.destino_colaborador_id is not distinct from old.destino_colaborador_id
     and new.status is not distinct from old.status then
    return new;
  end if;
  v_validos := case
    when new.tipo = 'email' then array['redirecionar', 'compartilhada', 'resposta_automatica', 'transferir', 'arquivar', 'excluir', 'outro']
    when new.tipo = 'dados_drive' then array['transferir', 'arquivar', 'excluir', 'outro']
    else array['suspender', 'excluir', 'manter', 'transferir', 'outro']
  end;
  if not (new.destino = any(v_validos)) then
    raise exception 'Destino "%" não vale para %. Escolha uma das opções da tela.', new.destino,
      case new.tipo when 'email' then 'a caixa de e-mail' when 'dados_drive' then 'os arquivos' else 'a conta' end
      using errcode = 'check_violation';
  end if;
  if new.status = 'feito' and new.destino in ('transferir', 'redirecionar', 'compartilhada') and new.destino_colaborador_id is null then
    raise exception 'Escolha quem recebe (%).', new.titulo using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.processo_item_destino_coerente() from public, anon, authenticated;

drop trigger if exists trg_processo_item_destino_coerente on public.processo_itens;
create trigger trg_processo_item_destino_coerente
  before insert or update of destino, destino_colaborador_id, status on public.processo_itens
  for each row execute function public.processo_item_destino_coerente();

-- 12/42 ---------------------------------------------------------------------------------------------
-- Tipo do desligamento: valores fechados (o texto livre fica nas observações)
create or replace function public.validar_tipo_desligamento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tipo = 'offboarding'
     and nullif(btrim(coalesce(new.offboarding ->> 'tipoDesligamento', '')), '') is not null
     and (tg_op = 'INSERT' or new.offboarding is distinct from old.offboarding)
     and new.offboarding ->> 'tipoDesligamento' not in
         ('sem_justa_causa', 'pedido_demissao', 'justa_causa', 'termino_contrato', 'acordo', 'outro') then
    raise exception 'Tipo de desligamento inválido.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.validar_tipo_desligamento() from public, anon, authenticated;

drop trigger if exists trg_validar_tipo_desligamento on public.chamados;
create trigger trg_validar_tipo_desligamento
  before insert or update of offboarding on public.chamados
  for each row execute function public.validar_tipo_desligamento();

-- RH altera o pedido. Regras (as mesmas da tela):
--  * só RH (ou administrador da T.I.), processo em aberto, mesma empresa;
--  * checklist já montado: o que virou passo (kit, acessos, grupos; redirecionar/transferir)
--    não muda mais pelo pedido — combina-se pela conversa;
--  * cadastro da pessoa já feito: dados de cadastro (nome, e-mail, cargo, setor, gestor,
--    início, acesso) se corrigem na ficha da pessoa;
--  * desligamento: quem sai nunca muda; último dia não antes da admissão.
create or replace function public.editar_pedido_processo(p_chamado text, p_pedido jsonb, p_motivo text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu        text := public.meu_colaborador_id();
  v_papel     text := coalesce(public.meu_papel(), '');
  v_c         public.chamados%rowtype;
  v_antigo    jsonb;
  v_novo      jsonb;
  v_permitidas text[];
  v_travadas  text[] := '{}';
  v_mudou     text[] := '{}';
  v_bloq      text[];
  k           text;
  v_rotulo    jsonb := '{
    "nomeColaborador": "nome", "emailColaborador": "e-mail", "cargo": "cargo", "setorId": "setor",
    "gestorId": "gestor", "dataAdmissao": "data de início", "papelAcessoSugerido": "acesso sugerido",
    "tipoComputador": "equipamento", "perifericos": "kit", "acessosSoftwares": "acessos",
    "selecaoDefinida": "kit", "gruposEmail": "grupos de e-mail", "observacoes": "observações",
    "dataDesligamento": "último dia", "tipoDesligamento": "tipo de desligamento",
    "redirecionarEmail": "redirecionar e-mails", "redirecionarEmailParaId": "quem recebe os e-mails",
    "transferirDrive": "passar os arquivos", "transferirDriveParaId": "quem recebe os arquivos",
    "recolhimentoInstrucoes": "recolhimento"}'::jsonb;
  v_val       jsonb;
  v_data      date;
  v_adm       date;
  v_id        text;
  v_rotulos   text;
begin
  perform public.exigir_mesma_empresa('public.chamados', p_chamado);
  if v_eu is null or v_papel not in ('rh', 'ti_admin') then
    raise exception 'Só o RH altera o pedido de admissão ou de desligamento.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_c from public.chamados where id = p_chamado for update;
  if not found or v_c.tipo not in ('onboarding', 'offboarding') then
    raise exception 'Processo não encontrado.' using errcode = 'insufficient_privilege';
  end if;
  if v_c.status in ('resolvido', 'cancelado') then
    raise exception 'Processo encerrado: o pedido não pode mais ser alterado.' using errcode = 'check_violation';
  end if;
  if p_pedido is null or jsonb_typeof(p_pedido) <> 'object' then
    raise exception 'Pedido inválido.' using errcode = 'invalid_parameter_value';
  end if;

  if v_c.tipo = 'onboarding' then
    v_antigo := coalesce(v_c.onboarding, '{}'::jsonb);
    v_permitidas := array['nomeColaborador', 'emailColaborador', 'cargo', 'setorId', 'gestorId', 'dataAdmissao',
                          'papelAcessoSugerido', 'tipoComputador', 'perifericos', 'acessosSoftwares', 'selecaoDefinida',
                          'gruposEmail', 'observacoes'];
    if exists (select 1 from public.processo_itens where chamado_id = p_chamado) then
      v_travadas := v_travadas || array['tipoComputador', 'perifericos', 'acessosSoftwares', 'selecaoDefinida', 'gruposEmail'];
    end if;
    if v_c.colaborador_id is not null
       or exists (select 1 from public.processo_itens where chamado_id = p_chamado and tipo = 'cadastro' and status = 'feito') then
      v_travadas := v_travadas || array['nomeColaborador', 'emailColaborador', 'cargo', 'setorId', 'gestorId',
                                        'dataAdmissao', 'papelAcessoSugerido'];
    end if;
  else
    v_antigo := coalesce(v_c.offboarding, '{}'::jsonb);
    v_permitidas := array['dataDesligamento', 'tipoDesligamento', 'redirecionarEmail', 'redirecionarEmailParaId',
                          'transferirDrive', 'transferirDriveParaId', 'recolhimentoInstrucoes', 'observacoes'];
    if exists (select 1 from public.processo_itens where chamado_id = p_chamado) then
      v_travadas := array['redirecionarEmail', 'transferirDrive'];
    end if;
  end if;

  for k in select jsonb_object_keys(p_pedido) loop
    if not (k = any(v_permitidas)) then
      raise exception 'O campo "%" não pode ser alterado no pedido.', k using errcode = 'check_violation';
    end if;
    -- null, "" e ausente valem o mesmo
    if nullif(nullif(p_pedido -> k, 'null'::jsonb), '""'::jsonb)
       is distinct from nullif(nullif(v_antigo -> k, 'null'::jsonb), '""'::jsonb) then
      v_mudou := v_mudou || k;
    end if;
  end loop;

  if coalesce(array_length(v_mudou, 1), 0) = 0 then
    return jsonb_build_object('alterados', '[]'::jsonb);
  end if;

  v_bloq := array(select unnest(v_mudou) intersect select unnest(v_travadas));
  if coalesce(array_length(v_bloq, 1), 0) > 0 then
    select string_agg(distinct coalesce(v_rotulo ->> b, b), ', ') into v_rotulos from unnest(v_bloq) b;
    raise exception 'A T.I. já usou % no checklist: isso não muda mais pelo pedido. Combine a mudança pela conversa do processo.', v_rotulos
      using errcode = 'check_violation';
  end if;

  v_novo := jsonb_strip_nulls(v_antigo || p_pedido);

  -- Validações dos valores novos
  if v_c.tipo = 'onboarding' then
    if 'nomeColaborador' = any(v_mudou) and length(btrim(coalesce(v_novo ->> 'nomeColaborador', ''))) < 3 then
      raise exception 'Informe o nome completo.' using errcode = 'check_violation';
    end if;
    if 'emailColaborador' = any(v_mudou) and coalesce(v_novo ->> 'emailColaborador', '') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception 'E-mail inválido.' using errcode = 'check_violation';
    end if;
    if 'setorId' = any(v_mudou) and (v_novo ->> 'setorId') is not null
       and not exists (select 1 from public.departamentos d where d.id = v_novo ->> 'setorId' and d.empresa_id = v_c.empresa_id) then
      raise exception 'Setor não encontrado nesta empresa.' using errcode = 'check_violation';
    end if;
    if 'gestorId' = any(v_mudou) and (v_novo ->> 'gestorId') is not null
       and not exists (select 1 from public.colaboradores g where g.id = v_novo ->> 'gestorId'
                         and g.empresa_id = v_c.empresa_id and g.status = 'ativo') then
      raise exception 'Gestor não encontrado (ou inativo) nesta empresa.' using errcode = 'check_violation';
    end if;
    if 'dataAdmissao' = any(v_mudou) then
      begin
        v_data := (v_novo ->> 'dataAdmissao')::date;
      exception when others then
        raise exception 'Data de início inválida.' using errcode = 'check_violation';
      end;
      if v_data is null then
        raise exception 'Informe a data de início.' using errcode = 'check_violation';
      end if;
    end if;
    -- Perfis de T.I. só a própria T.I. sugere (a mesma regra do formulário)
    if 'papelAcessoSugerido' = any(v_mudou)
       and coalesce(v_novo ->> 'papelAcessoSugerido', 'colaborador') <> all
           (case when v_papel = 'rh' then array['colaborador', 'rh'] else array['colaborador', 'rh', 'ti_suporte', 'ti_admin'] end) then
      raise exception 'Acesso sugerido inválido.' using errcode = 'check_violation';
    end if;
    foreach k in array array['perifericos', 'acessosSoftwares', 'gruposEmail'] loop
      v_val := v_novo -> k;
      if k = any(v_mudou) and v_val is not null
         and (jsonb_typeof(v_val) <> 'array'
              or exists (select 1 from jsonb_array_elements(v_val) e where jsonb_typeof(e) <> 'string')) then
        raise exception 'Lista inválida em %.', coalesce(v_rotulo ->> k, k) using errcode = 'check_violation';
      end if;
    end loop;
  else
    if 'dataDesligamento' = any(v_mudou) then
      begin
        v_data := (v_novo ->> 'dataDesligamento')::date;
      exception when others then
        raise exception 'Último dia inválido.' using errcode = 'check_violation';
      end;
      select c.data_admissao into v_adm from public.colaboradores c where c.id = coalesce(v_c.colaborador_id, v_antigo ->> 'colaboradorId');
      if v_data is null then
        raise exception 'Informe o último dia.' using errcode = 'check_violation';
      end if;
      if v_adm is not null and v_data < v_adm then
        raise exception 'O último dia não pode ser antes da admissão (%).', to_char(v_adm, 'DD/MM/YYYY') using errcode = 'check_violation';
      end if;
    end if;
    if 'tipoDesligamento' = any(v_mudou) and (v_novo ->> 'tipoDesligamento') is not null
       and v_novo ->> 'tipoDesligamento' not in ('sem_justa_causa', 'pedido_demissao', 'justa_causa', 'termino_contrato', 'acordo', 'outro') then
      raise exception 'Tipo de desligamento inválido.' using errcode = 'check_violation';
    end if;
    foreach k in array array['redirecionarEmailParaId', 'transferirDriveParaId'] loop
      v_id := v_novo ->> k;
      if k = any(v_mudou) and v_id is not null
         and (v_id = coalesce(v_c.colaborador_id, v_antigo ->> 'colaboradorId')
              or not exists (select 1 from public.colaboradores p where p.id = v_id and p.empresa_id = v_c.empresa_id and p.status = 'ativo')) then
        raise exception 'Escolha outra pessoa ativa para receber (não pode ser quem sai).' using errcode = 'check_violation';
      end if;
    end loop;
    if (('redirecionarEmail' = any(v_mudou) or 'redirecionarEmailParaId' = any(v_mudou))
        and coalesce((v_novo ->> 'redirecionarEmail')::boolean, false) and (v_novo ->> 'redirecionarEmailParaId') is null)
       or (('transferirDrive' = any(v_mudou) or 'transferirDriveParaId' = any(v_mudou))
        and coalesce((v_novo ->> 'transferirDrive')::boolean, false) and (v_novo ->> 'transferirDriveParaId') is null) then
      raise exception 'Escolha quem recebe os e-mails/arquivos (ou desmarque).' using errcode = 'check_violation';
    end if;
  end if;

  if v_c.tipo = 'onboarding' then
    update public.chamados
       set onboarding = v_novo,
           titulo = case when 'nomeColaborador' = any(v_mudou) or 'cargo' = any(v_mudou)
                         then 'Admissão & Kit de Entrada: ' || btrim(v_novo ->> 'nomeColaborador')
                              || coalesce(' (' || nullif(btrim(coalesce(v_novo ->> 'cargo', '')), '') || ')', '')
                         else titulo end,
           -- o resumo acompanha a alteração (mesmo formato de descricaoAdmissao no front)
           descricao = case when v_mudou && array['nomeColaborador', 'cargo', 'setorId', 'gestorId', 'dataAdmissao']
                            then concat_ws(' · ', 'Admissão de ' || btrim(v_novo ->> 'nomeColaborador'),
                                           nullif(btrim(coalesce(v_novo ->> 'cargo', '')), ''),
                                           (select d.nome from public.departamentos d where d.id = v_novo ->> 'setorId'))
                                 || '. Início em ' || to_char((v_novo ->> 'dataAdmissao')::date, 'DD/MM/YYYY') || '.'
                                 || coalesce(' Gestor(a): ' || (select g.nome from public.colaboradores g where g.id = v_novo ->> 'gestorId') || '.', '')
                            else descricao end
     where id = p_chamado;
  else
    update public.chamados
       set offboarding = v_novo,
           descricao = case when 'dataDesligamento' = any(v_mudou)
                            then regexp_replace(descricao, 'Último dia: [0-9/]+', 'Último dia: ' || to_char((v_novo ->> 'dataDesligamento')::date, 'DD/MM/YYYY'))
                            else descricao end
     where id = p_chamado;
  end if;

  select string_agg(distinct coalesce(v_rotulo ->> m, m), ', ') into v_rotulos from unnest(v_mudou) m;
  insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
  select gen_random_uuid()::text, p_chamado, c.id, c.nome, c.role,
         'Pedido alterado: ' || v_rotulos || '.' || coalesce(' Motivo: ' || nullif(btrim(coalesce(p_motivo, '')), ''), ''), false
    from public.colaboradores c where c.id = v_eu;

  return jsonb_build_object('alterados', to_jsonb(v_mudou));
end;
$$;
revoke all on function public.editar_pedido_processo(text, jsonb, text) from public, anon;
grant execute on function public.editar_pedido_processo(text, jsonb, text) to authenticated;

-- Cancelar: o RH também cancela, mas só enquanto a T.I. não fez passo que mude
-- cadastro/acesso/inventário (esses quem reverte é a T.I.; ela cancela com ciência).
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

  select string_agg(i.titulo, '; ' order by i.ordem) into v_feitos
    from public.processo_itens i
   where i.chamado_id = p_chamado and i.status = 'feito'
     and i.tipo in ('cadastro', 'conta', 'grupo_email', 'equipamento', 'acessorio', 'licenca', 'acesso_nexus',
                    'encerrar_recurso', 'devolver_equipamento', 'liberar_licenca', 'entregar_linha', 'liberar_linha');
  if v_feitos is not null and v_papel = 'rh' then
    raise exception 'A T.I. já fez passos que mudam cadastro, acesso ou inventário (%). Peça o cancelamento à T.I. pela conversa: ela reverte esses passos.', v_feitos
      using errcode = 'check_violation';
  end if;
  if v_feitos is not null and not coalesce(p_ciente, false) then
    raise exception 'Estes passos já foram feitos e precisam ser revertidos: %. Confirme que vai revertê-los para cancelar.', v_feitos
      using errcode = 'check_violation';
  end if;

  perform set_config('app.via_funcao', '1', true);
  update public.chamados
     set status = 'cancelado',
         cancelamento_motivo = p_motivo,
         cancelamento_detalhe = btrim(p_detalhe),
         cancelado_por = v_eu
   where id = p_chamado;
  perform set_config('app.via_funcao', '', true);

  if v_feitos is not null then
    insert into public.lembretes (titulo, descricao, vence_em, chamado_id, colaborador_id, criado_por)
    values ('Reverter passos do processo cancelado — ' || v_c.codigo,
            'Processo cancelado com passos já feitos. Reverter: ' || v_feitos || '. Motivo: ' || btrim(p_detalhe),
            current_date + 2, p_chamado, v_c.colaborador_id, v_eu);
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
