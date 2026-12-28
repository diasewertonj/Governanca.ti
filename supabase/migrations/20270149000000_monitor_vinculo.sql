-- =============================================================================
-- Revisão A4-03 · Trocar e desfazer o vínculo da máquina monitorada.
-- monitor_vincular (versão anterior: 20270111) ganha: trava da empresa, recusa de
-- registro arquivado/substituído e de equipamento descartado, evento dizendo de/para
-- qual ficha, e os chamados ABERTOS do monitoramento acompanham a troca.
-- monitor_passar_ficha (nova): no alerta "nome repetido", a ficha sai da máquina
-- gêmea e entra nesta de uma vez (uma transação só).
-- Reexecutável. Nenhum dado é apagado.
-- =============================================================================

create or replace function public.monitor_vincular(p_dispositivo text, p_ativo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp    text := public.empresa_atual();
  v_d      public.monitor_dispositivos%rowtype;
  v_a      public.ativos%rowtype;
  v_nome   text;
  v_de     text;
  v_texto  text;
  rc       record;
begin
  perform public.monitor_exigir_ti(true);
  perform pg_advisory_xact_lock(hashtext('monitor:' || v_emp));
  select * into v_d from public.monitor_dispositivos d
   where d.id = p_dispositivo and d.empresa_id = v_emp for update;
  if not found then
    raise exception 'Dispositivo não encontrado nesta empresa' using errcode = 'P0002';
  end if;
  if p_ativo is not null then
    select * into v_a from public.ativos a where a.id = p_ativo and a.empresa_id = v_emp;
    if not found then
      raise exception 'Equipamento não encontrado nesta empresa' using errcode = '23514';
    end if;
    if v_a.categoria not in ('hardware', 'rede', 'impressao', 'audiovisual') then
      raise exception 'Este tipo de item não é uma máquina monitorável' using errcode = '23514';
    end if;
  end if;
  -- Nada muda: só registra que a T.I. decidiu (o vínculo automático não mexe mais)
  if v_d.ativo_id is not distinct from p_ativo then
    update public.monitor_dispositivos set vinculo_manual = true, atualizado_em = now() where id = v_d.id;
    return;
  end if;
  if p_ativo is not null then
    if v_d.arquivado_em is not null or v_d.substituido_por is not null then
      raise exception 'Registro arquivado ou substituído não recebe ficha' using errcode = '42501';
    end if;
    if v_a.status = 'descartado' then
      raise exception 'Equipamento descartado não pode ser ligado a uma máquina' using errcode = '23514';
    end if;
    select d.nome into v_nome from public.monitor_dispositivos d where d.ativo_id = p_ativo and d.id <> v_d.id;
    if found then
      raise exception 'Este equipamento já está ligado ao dispositivo %', v_nome using errcode = '23505';
    end if;
  end if;

  select a.tag into v_de from public.ativos a where a.id = v_d.ativo_id;
  update public.monitor_dispositivos set ativo_id = p_ativo, vinculo_manual = true, atualizado_em = now() where id = v_d.id;
  v_texto := case
    when p_ativo is null then 'Vínculo com a ficha ' || coalesce(v_de, '') || ' desfeito'
    when v_d.ativo_id is null then 'Vinculado à ficha ' || v_a.tag
    else 'Ficha trocada: ' || coalesce(v_de, '') || ' → ' || v_a.tag end;
  insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe)
  values (v_emp, v_d.id, 'vinculado', v_texto);

  -- Chamado ainda aberto que o monitoramento abriu para esta máquina segue a ficha certa
  for rc in
    select c.id from public.chamados c
     where c.empresa_id = v_emp and c.status not in ('resolvido', 'cancelado')
       and c.ativo_id is not distinct from v_d.ativo_id
       and exists (select 1 from public.monitor_alertas x
                    where x.chamado_id = c.id and x.dispositivo_id = v_d.id)
  loop
    update public.chamados set ativo_id = p_ativo, data_atualizacao = now() where id = rc.id;
    perform public.monitor_nota_chamado(rc.id,
      'Monitoramento: ' || v_texto || ' (máquina ' || coalesce(nullif(v_d.nome, ''), v_d.node_id) || ').');
  end loop;

  perform public.monitor_avaliar(v_emp, now());
end;
$$;

create or replace function public.monitor_passar_ficha(p_dispositivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp  text := public.empresa_atual();
  n      public.monitor_dispositivos%rowtype;
  o      public.monitor_dispositivos%rowtype;
  v_tag  text;
  v_novo text;
  v_velho text;
begin
  perform public.monitor_exigir_ti(true);
  perform pg_advisory_xact_lock(hashtext('monitor:' || v_emp));
  select * into n from public.monitor_dispositivos d
   where d.id = p_dispositivo and d.empresa_id = v_emp for update;
  if not found then
    raise exception 'Dispositivo não encontrado nesta empresa' using errcode = 'P0002';
  end if;
  if n.ativo_id is not null then
    raise exception 'Este dispositivo já tem ficha' using errcode = '23505';
  end if;
  if n.arquivado_em is not null or n.substituido_por is not null then
    raise exception 'Registro arquivado ou substituído não recebe ficha' using errcode = '42501';
  end if;
  -- A gêmea é calculada no banco (a tela não escolhe de quem tirar a ficha)
  select * into o from public.monitor_dispositivos d
   where d.id = public.monitor_gemeo(n.id) and d.empresa_id = v_emp for update;
  if not found or o.ativo_id is null then
    raise exception 'Não há outra máquina igual com ficha para passar' using errcode = 'P0002';
  end if;
  select a.tag into v_tag from public.ativos a where a.id = o.ativo_id;
  v_novo := coalesce(nullif(n.nome, ''), n.node_id);
  v_velho := coalesce(nullif(o.nome, ''), o.node_id);
  -- Unicidade do ativo_id: solta a gêmea antes de ligar esta. As duas ficam como decisão manual.
  update public.monitor_dispositivos set ativo_id = null, vinculo_manual = true, atualizado_em = now() where id = o.id;
  update public.monitor_dispositivos
     set ativo_id = o.ativo_id, vigilancia = coalesce(vigilancia, o.vigilancia), vinculo_manual = true, atualizado_em = now()
   where id = n.id;
  -- Silêncios vigentes da gêmea valem para esta máquina
  insert into public.monitor_silencios (empresa_id, dispositivo_id, ate, motivo, criado_por)
  select s.empresa_id, n.id, s.ate, s.motivo, s.criado_por
    from public.monitor_silencios s
   where s.dispositivo_id = o.id and s.ate > now();
  insert into public.monitor_eventos (empresa_id, dispositivo_id, tipo, detalhe)
  values (v_emp, n.id, 'vinculado', 'Ficha ' || coalesce(v_tag, '') || ' recebida de ' || v_velho),
         (v_emp, o.id, 'vinculado', 'Ficha ' || coalesce(v_tag, '') || ' passada para ' || v_novo);
  perform public.monitor_avaliar(v_emp, now());
end;
$$;

-- A carga dos chamados lê as mensagens por data de envio, em páginas
create index if not exists idx_mensagens_envio on public.chamado_mensagens (data_envio, id);

do $$
declare f text;
begin
  foreach f in array array['public.monitor_vincular(text, text)', 'public.monitor_passar_ficha(text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
