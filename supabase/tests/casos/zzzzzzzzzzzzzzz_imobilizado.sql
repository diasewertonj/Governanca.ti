-- 09/12 · Imobilizado (Compras e o dono da conta) e locais compartilhados (T.I. e Imobilizado).
-- harness.cliente (zzzz_plataforma.sql): conta + empresa + administrador 00..91 (dono da conta, ti_admin).
-- harness.imob_pessoa cria outra pessoa com login na empresa do cliente, com o papel pedido.

create function harness.imob_pessoa(p_emp text, p_id text, p_papel text, p_uid text) returns void
language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '', true);
  insert into auth.users (id, email) values (p_uid::uuid, p_id || '@imob.test');
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
  values (p_id, 'M-' || p_id, 'Pessoa ' || p_id, p_id || '@imob.test', 'Cargo',
          (select d.id from public.departamentos d where d.empresa_id = p_emp order by d.nome limit 1),
          'ativo', p_papel, current_date, p_emp);
end $f$;

select harness.rodar('imobilizado', 'IM01 Compras cria o local na hora e cadastra itens em lote; o banco carimba quem cadastrou', 'ok', null, null,
  $q$do $x$ declare v jsonb; l text; begin
    v := harness.cliente('profissional');
    perform harness.imob_pessoa(v ->> 'empresa_id', 'im-compras', 'compras', '00000000-0000-0000-0000-0000000000a1');
    perform harness.como('00000000-0000-0000-0000-0000000000a1');
    set local role authenticated;
    l := public.criar_local('Sala 2');
    if public.criar_local(' sala 2 ') <> l then raise exception 'criou o mesmo local duas vezes'; end if;
    insert into public.imobilizados (tag, descricao, tipo, local_id, valor_unitario, data_compra, lote_id)
    values ('IMB-0001', 'Cadeira giratória', 'moveis', l, 650, '2025-03-01', 'lote-1'),
           ('IMB-0002', 'Cadeira giratória', 'moveis', l, 650, '2025-03-01', 'lote-1');
    perform harness.espera($s$select 1 from public.imobilizados where criado_por = 'im-compras' and lote_id = 'lote-1' and vida_util_anos = 10$s$, 2);
    perform harness.espera($s$select 1 from public.listar_locais() where nome = 'Sala 2'$s$, 1);
  end $x$$q$);

select harness.rodar('imobilizado', 'IM02 o dono da conta cadastra e lê o imobilizado', 'ok', null, null,
  $q$do $x$ declare v jsonb; l text; begin
    v := harness.cliente('profissional');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    if not public.pode_imobilizado() then raise exception 'o dono deveria cuidar do imobilizado'; end if;
    l := public.criar_local('Recepção');
    insert into public.imobilizados (tag, descricao, tipo, local_id, estado) values ('IMB-0001', 'Sofá 3 lugares', 'moveis', l, 'regular');
    perform harness.espera($s$select 1 from public.imobilizados where tag = 'IMB-0001'$s$, 1);
  end $x$$q$);

select harness.rodar('imobilizado', 'IM03 administrador de T.I. que não é o dono não vê o imobilizado, mas lê os locais', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.imob_pessoa(e, 'im-ti', 'ti_admin', '00000000-0000-0000-0000-0000000000a2');
    insert into public.locais (id, empresa_id, nome) values ('im-l1', e, 'Copa');
    insert into public.imobilizados (empresa_id, tag, descricao, tipo, local_id) values (e, 'IMB-0001', 'Geladeira', 'maquinas', 'im-l1');
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    set local role authenticated;
    if public.pode_imobilizado() then raise exception 'a T.I. não cuida do imobilizado'; end if;
    perform harness.espera($s$select 1 from public.imobilizados$s$, 0);
    perform harness.espera($s$select 1 from public.listar_locais() where id = 'im-l1'$s$, 1);
  end $x$$q$);

select harness.rodar('imobilizado', 'IM04 T.I. não cadastra no imobilizado', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.imob_pessoa(e, 'im-ti', 'ti_suporte', '00000000-0000-0000-0000-0000000000a2');
    insert into public.locais (id, empresa_id, nome) values ('im-l1', e, 'Copa');
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    set local role authenticated;
    insert into public.imobilizados (tag, descricao, tipo, local_id) values ('IMB-0009', 'Micro-ondas', 'maquinas', 'im-l1');
  end $x$$q$);

select harness.rodar('imobilizado', 'IM05 RH não lê os locais', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.imob_pessoa(v ->> 'empresa_id', 'im-rh', 'rh', '00000000-0000-0000-0000-0000000000a3');
    perform harness.como('00000000-0000-0000-0000-0000000000a3');
    set local role authenticated;
    perform * from public.listar_locais();
  end $x$$q$);

select harness.rodar('imobilizado', 'IM06 T.I. cria o local e liga ao equipamento; local de outra empresa é recusado', 'ok', null, null,
  $q$do $x$ declare v jsonb; l text; begin
    v := harness.cliente('profissional');
    perform harness.imob_pessoa(v ->> 'empresa_id', 'im-ti', 'ti_suporte', '00000000-0000-0000-0000-0000000000a2');
    insert into public.locais (id, empresa_id, nome) values ('im-lx', 'emp-0001', 'Outra empresa');
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    set local role authenticated;
    l := public.criar_local('Rack do CPD');
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, local_id)
    values ('im-at1', 'SW-01', 'Switch', 'rede', 'X', 'Y', 'IM-SN1', 'disponivel', 'Rack do CPD', l);
    perform harness.espera($s$select 1 from public.ativos where id = 'im-at1' and local_id is not null$s$, 1);
    begin
      update public.ativos set local_id = 'im-lx' where id = 'im-at1';
      raise exception 'aceitou local de outra empresa';
    exception when check_violation then null;
    end;
  end $x$$q$);

select harness.rodar('imobilizado', 'IM07 tag repetida na mesma empresa é recusada', 'ok', null, null,
  $q$do $x$ declare v jsonb; l text; begin
    v := harness.cliente('profissional');
    perform harness.imob_pessoa(v ->> 'empresa_id', 'im-compras', 'compras', '00000000-0000-0000-0000-0000000000a1');
    perform harness.como('00000000-0000-0000-0000-0000000000a1');
    set local role authenticated;
    l := public.criar_local('Arquivo');
    insert into public.imobilizados (tag, descricao, tipo, local_id) values ('IMB-0001', 'Armário de aço', 'moveis', l);
    begin
      insert into public.imobilizados (tag, descricao, tipo, local_id) values (' imb-0001', 'Estante', 'moveis', l);
      raise exception 'aceitou tag repetida';
    exception when unique_violation then null;
    end;
  end $x$$q$);

select harness.rodar('imobilizado', 'IM08 Compras lê os dados contábeis dos equipamentos de T.I. (sem contato de suporte) e não grava', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.imob_pessoa(e, 'im-compras', 'compras', '00000000-0000-0000-0000-0000000000a1');
    insert into public.ativos (id, empresa_id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, fiscal, observacoes)
    values ('im-at2', e, 'NB-01', 'Notebook', 'hardware', 'Dell', 'X', 'IM-SN2', 'disponivel', 'Estoque',
            '{"valorCompra": 6000, "dataAquisicao": "2025-01-10", "numeroNF": "123", "suporteContato": "0800"}', 'obs interna');
    perform harness.como('00000000-0000-0000-0000-0000000000a1');
    set local role authenticated;
    perform harness.espera($s$select 1 from public.ativos_contabeis()
      where id = 'im-at2' and (fiscal ->> 'valorCompra')::numeric = 6000 and fiscal ->> 'numeroNF' = '123' and not (fiscal ? 'suporteContato')$s$, 1);
    perform harness.espera($s$select 1 from public.ativos where id = 'im-at2'$s$, 0);
    perform harness.afeta($s$update public.ativos set nome = 'x' where id = 'im-at2'$s$, 0);
  end $x$$q$);

select harness.rodar('imobilizado', 'IM09 colaborador não lê os dados contábeis', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.imob_pessoa(v ->> 'empresa_id', 'im-colab', 'colaborador', '00000000-0000-0000-0000-0000000000a4');
    perform harness.como('00000000-0000-0000-0000-0000000000a4');
    set local role authenticated;
    perform * from public.ativos_contabeis();
  end $x$$q$);

select harness.rodar('imobilizado', 'IM10 baixa pede motivo e destino, carimba quem e quando; desfazer limpa a baixa', 'ok', null, null,
  $q$do $x$ declare v jsonb; l text; begin
    v := harness.cliente('profissional');
    perform harness.imob_pessoa(v ->> 'empresa_id', 'im-compras', 'compras', '00000000-0000-0000-0000-0000000000a1');
    perform harness.como('00000000-0000-0000-0000-0000000000a1');
    set local role authenticated;
    l := public.criar_local('Laboratório');
    insert into public.imobilizados (tag, descricao, tipo, local_id, valor_unitario, data_compra)
    values ('IMB-0001', 'Centrífuga', 'laboratorio', l, 40000, '2024-01-15');
    begin
      update public.imobilizados set situacao = 'baixado', baixa_data = current_date where tag = 'IMB-0001';
      raise exception 'aceitou baixa sem motivo';
    exception when check_violation then null;
    end;
    update public.imobilizados
       set situacao = 'baixado', baixa_data = current_date, baixa_motivo = 'obsoleto', baixa_destino = 'venda', baixa_valor_venda = 1000
     where tag = 'IMB-0001';
    perform harness.espera($s$select 1 from public.imobilizados
      where situacao = 'baixado' and baixa_por = 'im-compras' and baixa_em is not null and baixa_valor_venda = 1000$s$, 1);
    update public.imobilizados set situacao = 'em_uso' where tag = 'IMB-0001';
    perform harness.espera($s$select 1 from public.imobilizados where situacao = 'em_uso' and baixa_data is null and baixa_por is null$s$, 1);
  end $x$$q$);

select harness.rodar('imobilizado', 'IM11 arquivos: a T.I. não abre a pasta do Imobilizado; Compras abre a NF do equipamento de T.I. e não as outras', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.imob_pessoa(e, 'im-compras', 'compras', '00000000-0000-0000-0000-0000000000a1');
    perform harness.imob_pessoa(e, 'im-ti', 'ti_suporte', '00000000-0000-0000-0000-0000000000a2');
    insert into public.ativos (id, empresa_id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica)
    values ('im-at3', e, 'NB-02', 'Notebook', 'hardware', 'Dell', 'X', 'IM-SN3', 'disponivel', 'Estoque');
    insert into public.ativo_anexos (empresa_id, ativo_id, categoria, nome, caminho)
    values (e, 'im-at3', 'nota_fiscal', 'nf.pdf', e || '/ativos/im-at3/nf.pdf'),
           (e, 'im-at3', 'foto', 'foto.png', e || '/ativos/im-at3/foto.png');
    insert into storage.objects (bucket_id, name) values
      ('documentos', e || '/imobilizado/lote-1/nf.pdf'),
      ('documentos', e || '/ativos/im-at3/nf.pdf'),
      ('documentos', e || '/ativos/im-at3/foto.png');
    set local role authenticated;
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    perform harness.espera($s$select 1 from storage.objects where name like '%/imobilizado/%'$s$, 0);
    perform harness.espera($s$select 1 from storage.objects where name like '%/ativos/im-at3/%'$s$, 2);
    perform harness.como('00000000-0000-0000-0000-0000000000a1');
    perform harness.espera($s$select 1 from storage.objects where name like '%/imobilizado/%'$s$, 1);
    perform harness.espera($s$select 1 from storage.objects where name like '%/ativos/im-at3/%'$s$, 1);
  end $x$$q$);

select harness.rodar('imobilizado', 'IM12 padrão da tag do Imobilizado: Compras grava; a T.I. não lê', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.imob_pessoa(v ->> 'empresa_id', 'im-compras', 'compras', '00000000-0000-0000-0000-0000000000a1');
    perform harness.imob_pessoa(v ->> 'empresa_id', 'im-ti', 'ti_admin', '00000000-0000-0000-0000-0000000000a2');
    set local role authenticated;
    perform harness.como('00000000-0000-0000-0000-0000000000a1');
    insert into public.imobilizado_config (prefixo, digitos) values ('MOV-', 5);
    perform harness.espera($s$select 1 from public.imobilizado_config where prefixo = 'MOV-' and digitos = 5$s$, 1);
    perform harness.como('00000000-0000-0000-0000-0000000000a2');
    perform harness.espera($s$select 1 from public.imobilizado_config$s$, 0);
  end $x$$q$);

select harness.rodar('imobilizado', 'IM13 os locais dos equipamentos existentes foram importados para a lista de locais', 'ok', null, null,
  $q$select harness.espera($s$select 1 from public.locais where empresa_id = 'emp-0001' and lower(nome) = 'casa'$s$, 1)$q$);
