-- 23/12 · Escanear etiqueta: código da etiqueta (gráfica) nos equipamentos e no imobilizado.
-- harness.cliente (zzzz_plataforma.sql): conta + empresa + administrador ...91 (dono da conta, ti_admin).
-- harness.etq_pessoa cria outra pessoa com login na empresa do cliente, com o papel pedido.

create function harness.etq_pessoa(p_emp text, p_id text, p_papel text, p_uid text) returns void
language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '', true);
  insert into auth.users (id, email) values (p_uid::uuid, p_id || '@etq.test');
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
  values (p_id, 'M-' || p_id, 'Pessoa ' || p_id, p_id || '@etq.test', 'Cargo',
          (select d.id from public.departamentos d where d.empresa_id = p_emp order by d.nome limit 1),
          'ativo', p_papel, current_date, p_emp);
end $f$;

-- Equipamento da empresa do cliente, criado pelo banco (sem login)
create function harness.etq_ativo(p_emp text, p_id text, p_tag text, p_codigo text default null, p_custodiante text default null) returns void
language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '', true);
  insert into public.ativos (id, empresa_id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, codigo_etiqueta, custodiante_id)
  values (p_id, p_emp, p_tag, 'Notebook ' || p_tag, 'hardware', 'Dell', 'X', 'SN-' || p_id,
          case when p_custodiante is null then 'disponivel' else 'em_uso' end, 'Estoque', p_codigo, p_custodiante);
end $f$;

select harness.rodar('codigo_etiqueta', 'CE01 T.I. grava o código no equipamento; o banco tira espaços e põe em maiúsculas', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-ti', 'ti_suporte', '00000000-0000-0000-0000-0000000000c1');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01');
    perform harness.como('00000000-0000-0000-0000-0000000000c1');
    set local role authenticated;
    update public.ativos set codigo_etiqueta = '  onk 000731 ' where id = 'etq-a1';
    perform harness.espera($s$select 1 from public.ativos where id = 'etq-a1' and codigo_etiqueta = 'ONK000731'$s$, 1);
    -- vazio vira nulo
    update public.ativos set codigo_etiqueta = '   ' where id = 'etq-a1';
    perform harness.espera($s$select 1 from public.ativos where id = 'etq-a1' and codigo_etiqueta is null$s$, 1);
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE02 o mesmo código em outro equipamento da empresa é recusado (com outra caixa/espaços)', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-ti', 'ti_admin', '00000000-0000-0000-0000-0000000000c1');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01', 'GRF-100');
    perform harness.etq_ativo(e, 'etq-a2', 'NB-02');
    perform harness.como('00000000-0000-0000-0000-0000000000c1');
    set local role authenticated;
    begin
      update public.ativos set codigo_etiqueta = ' grf-100' where id = 'etq-a2';
      raise exception 'aceitou código repetido';
    exception when unique_violation then
      if sqlerrm not like 'Este código de etiqueta já está em outro item%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
    -- regravar o mesmo código no próprio item não é repetição
    update public.ativos set codigo_etiqueta = 'grf-100', observacoes = 'ok' where id = 'etq-a1';
    perform harness.espera($s$select 1 from public.ativos where id = 'etq-a1' and codigo_etiqueta = 'GRF-100'$s$, 1);
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE03 código já usado no imobilizado é recusado no equipamento (a T.I. não vê o imobilizado)', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-ti', 'ti_suporte', '00000000-0000-0000-0000-0000000000c1');
    insert into public.locais (id, empresa_id, nome) values ('etq-l1', e, 'Copa');
    insert into public.imobilizados (empresa_id, tag, descricao, tipo, local_id, codigo_etiqueta) values (e, 'IMB-0001', 'Geladeira', 'maquinas', 'etq-l1', 'cx 9');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01');
    perform harness.como('00000000-0000-0000-0000-0000000000c1');
    set local role authenticated;
    perform harness.espera($s$select 1 from public.imobilizados$s$, 0);
    begin
      insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, codigo_etiqueta)
      values ('etq-a9', 'NB-09', 'Notebook', 'hardware', 'Dell', 'X', 'SN-9', 'disponivel', 'Estoque', 'CX9');
      raise exception 'aceitou código do imobilizado';
    exception when unique_violation then null;
    end;
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE04 o mesmo código em outra empresa é aceito (isolamento entre empresas)', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_ativo('emp-0001', 'etq-outra', 'OUT-01', 'ISO-1');
    perform harness.etq_pessoa(e, 'etq-ti', 'ti_admin', '00000000-0000-0000-0000-0000000000c1');
    perform harness.como('00000000-0000-0000-0000-0000000000c1');
    set local role authenticated;
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, codigo_etiqueta)
    values ('etq-a1', 'NB-01', 'Notebook', 'hardware', 'Dell', 'X', 'SN-1', 'disponivel', 'Estoque', 'iso-1');
    perform harness.espera($s$select 1 from public.ativos where codigo_etiqueta = 'ISO-1'$s$, 1);
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE05 colaborador não grava o código nem no equipamento que está com ele', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; n int; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-colab', 'colaborador', '00000000-0000-0000-0000-0000000000c2');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01', null, 'etq-colab');
    perform harness.como('00000000-0000-0000-0000-0000000000c2');
    set local role authenticated;
    update public.ativos set codigo_etiqueta = 'COLAB-1' where id = 'etq-a1';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'colaborador gravou o código'; end if;
    reset role;
    perform harness.espera($s$select 1 from public.ativos where id = 'etq-a1' and codigo_etiqueta is null$s$, 1);
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE06 Compras grava o código no imobilizado e não no equipamento de T.I.', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; l text; n int; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-compras', 'compras', '00000000-0000-0000-0000-0000000000c3');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01');
    perform harness.como('00000000-0000-0000-0000-0000000000c3');
    set local role authenticated;
    l := public.criar_local('Sala 3');
    insert into public.imobilizados (tag, descricao, tipo, local_id) values ('IMB-0001', 'Mesa', 'moveis', l);
    update public.imobilizados set codigo_etiqueta = 'mesa 7' where tag = 'IMB-0001';
    perform harness.espera($s$select 1 from public.imobilizados where tag = 'IMB-0001' and codigo_etiqueta = 'MESA7'$s$, 1);
    update public.ativos set codigo_etiqueta = 'COMPRAS-1' where id = 'etq-a1';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'Compras gravou código no equipamento de T.I.'; end if;
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE07 código do equipamento é recusado no imobilizado', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; l text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-compras', 'compras', '00000000-0000-0000-0000-0000000000c3');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01', 'GRF-200');
    perform harness.como('00000000-0000-0000-0000-0000000000c3');
    set local role authenticated;
    l := public.criar_local('Sala 4');
    begin
      insert into public.imobilizados (tag, descricao, tipo, local_id, codigo_etiqueta) values ('IMB-0002', 'Cadeira', 'moveis', l, 'grf-200');
      raise exception 'aceitou código de equipamento';
    exception when unique_violation then null;
    end;
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE08 T.I. não grava código no imobilizado', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-ti', 'ti_suporte', '00000000-0000-0000-0000-0000000000c1');
    insert into public.locais (id, empresa_id, nome) values ('etq-l1', e, 'Copa');
    perform harness.como('00000000-0000-0000-0000-0000000000c1');
    set local role authenticated;
    insert into public.imobilizados (tag, descricao, tipo, local_id, codigo_etiqueta) values ('IMB-0009', 'Micro-ondas', 'maquinas', 'etq-l1', 'MO-1');
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE09 código igual ao patrimônio ou à série de OUTRO equipamento é recusado, dizendo qual; o do próprio item passa', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-ti', 'ti_admin', '00000000-0000-0000-0000-0000000000c1');
    perform harness.etq_ativo(e, 'etq-a2', 'NB-002');
    perform harness.etq_ativo(e, 'etq-a3', '#NB-003');
    perform harness.como('00000000-0000-0000-0000-0000000000c1');
    set local role authenticated;
    begin
      update public.ativos set codigo_etiqueta = 'nb-003' where id = 'etq-a2';
      raise exception 'aceitou o patrimônio de outro equipamento';
    exception when unique_violation then
      if sqlerrm not like '%o patrimônio de #NB-003 · Notebook #NB-003%' then raise exception 'mensagem sem o item: %', sqlerrm; end if;
    end;
    begin
      update public.ativos set codigo_etiqueta = 'sn-etq-a3' where id = 'etq-a2';
      raise exception 'aceitou a série de outro equipamento';
    exception when unique_violation then
      if sqlerrm not like '%o número de série de #NB-003%' then raise exception 'mensagem sem a série: %', sqlerrm; end if;
    end;
    -- o próprio patrimônio como código não abre outro item
    update public.ativos set codigo_etiqueta = 'NB-002' where id = 'etq-a2';
    perform harness.espera($s$select 1 from public.ativos where id = 'etq-a2' and codigo_etiqueta = 'NB-002'$s$, 1);
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE10 código igual à tag de um item do imobilizado é recusado no equipamento; a T.I. (que não vê o imobilizado) recebe só a mensagem genérica', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-ti', 'ti_suporte', '00000000-0000-0000-0000-0000000000c1');
    insert into public.locais (id, empresa_id, nome) values ('etq-l1', e, 'Copa');
    insert into public.imobilizados (empresa_id, tag, descricao, tipo, local_id, codigo_etiqueta) values (e, 'IMB-0005', 'Geladeira', 'maquinas', 'etq-l1', 'GEL-1');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01');
    perform harness.como('00000000-0000-0000-0000-0000000000c1');
    set local role authenticated;
    begin
      update public.ativos set codigo_etiqueta = 'imb-0005' where id = 'etq-a1';
      raise exception 'aceitou a tag do imobilizado';
    exception when unique_violation then
      if sqlerrm <>'Este código já está em uso em outro item da empresa.' then raise exception 'mensagem mostra item que a T.I. não vê: %', sqlerrm; end if;
    end;
    -- o mesmo vale para o código da etiqueta do item do imobilizado
    begin
      update public.ativos set codigo_etiqueta = 'gel-1' where id = 'etq-a1';
      raise exception 'aceitou o código do imobilizado';
    exception when unique_violation then
      if sqlerrm like '%IMB-0005%' or sqlerrm like '%Geladeira%' then raise exception 'mensagem mostra item que a T.I. não vê: %', sqlerrm; end if;
    end;
  end $x$$q$);

-- 23/12 · Mensagem só diz qual item quando quem grava vê esse item (20270140000000)
select harness.rodar('codigo_etiqueta', 'CE11 o dono da conta (vê o imobilizado) recebe a tag e a descrição do item do imobilizado', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    insert into public.locais (id, empresa_id, nome) values ('etq-l1', e, 'Copa');
    insert into public.imobilizados (empresa_id, tag, descricao, tipo, local_id) values (e, 'IMB-0005', 'Geladeira', 'maquinas', 'etq-l1');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    if not public.pode_imobilizado() then raise exception 'o dono deveria ver o imobilizado'; end if;
    begin
      update public.ativos set codigo_etiqueta = 'imb-0005' where id = 'etq-a1';
      raise exception 'aceitou a tag do imobilizado';
    exception when unique_violation then
      if sqlerrm not like '%o patrimônio de IMB-0005 · Geladeira%' then raise exception 'mensagem sem o item: %', sqlerrm; end if;
    end;
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE12 Compras: equipamento que não vê → mensagem genérica; equipamento que está com ela → tag e nome', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; l text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-compras', 'compras', '00000000-0000-0000-0000-0000000000c3');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01', 'GRF-300');
    perform harness.etq_ativo(e, 'etq-a2', 'NB-02', null, 'etq-compras');
    perform harness.como('00000000-0000-0000-0000-0000000000c3');
    set local role authenticated;
    perform harness.espera($s$select 1 from public.ativos_visiveis() where id = 'etq-a1'$s$, 0);
    l := public.criar_local('Sala 5');
    insert into public.imobilizados (tag, descricao, tipo, local_id) values ('IMB-0001', 'Mesa', 'moveis', l);
    -- tag, série e código da etiqueta de um equipamento que Compras não vê
    begin
      update public.imobilizados set codigo_etiqueta = 'nb-01' where tag = 'IMB-0001';
      raise exception 'aceitou o patrimônio de equipamento';
    exception when unique_violation then
      if sqlerrm <> 'Este código já está em uso em outro item da empresa.' then raise exception 'mensagem mostra equipamento que Compras não vê: %', sqlerrm; end if;
    end;
    begin
      update public.imobilizados set codigo_etiqueta = 'sn-etq-a1' where tag = 'IMB-0001';
      raise exception 'aceitou a série de equipamento';
    exception when unique_violation then
      if sqlerrm <> 'Este código já está em uso em outro item da empresa.' then raise exception 'mensagem mostra equipamento que Compras não vê: %', sqlerrm; end if;
    end;
    begin
      update public.imobilizados set codigo_etiqueta = 'grf-300' where tag = 'IMB-0001';
      raise exception 'aceitou o código de equipamento';
    exception when unique_violation then
      if sqlerrm <> 'Este código já está em uso em outro item da empresa.' then raise exception 'mensagem mostra equipamento que Compras não vê: %', sqlerrm; end if;
    end;
    -- o equipamento que está com ela, ela vê: a mensagem diz qual
    begin
      update public.imobilizados set codigo_etiqueta = 'NB-02' where tag = 'IMB-0001';
      raise exception 'aceitou o patrimônio do equipamento dela';
    exception when unique_violation then
      if sqlerrm not like '%o patrimônio de NB-02 · Notebook NB-02%' then raise exception 'mensagem sem o item que ela vê: %', sqlerrm; end if;
    end;
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE13 com um item visível e outro não, a mensagem fala só do visível', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_pessoa(e, 'etq-ti', 'ti_suporte', '00000000-0000-0000-0000-0000000000c1');
    insert into public.locais (id, empresa_id, nome) values ('etq-l1', e, 'Copa');
    insert into public.imobilizados (empresa_id, tag, descricao, tipo, local_id) values (e, 'DUP-77', 'Geladeira', 'maquinas', 'etq-l1');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01');
    perform harness.etq_ativo(e, 'etq-a2', 'DUP-77');
    perform harness.como('00000000-0000-0000-0000-0000000000c1');
    set local role authenticated;
    begin
      update public.ativos set codigo_etiqueta = 'dup-77' where id = 'etq-a1';
      raise exception 'aceitou código repetido';
    exception when unique_violation then
      if sqlerrm not like '%o patrimônio de DUP-77 · Notebook DUP-77%' or sqlerrm like '%Geladeira%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
  end $x$$q$);

select harness.rodar('codigo_etiqueta', 'CE14 isolamento: patrimônio/série de item de outra empresa não recusa nem aparece na mensagem', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.etq_ativo('emp-0001', 'etq-outra2', 'OUT-77');
    perform set_config('request.jwt.claims', '', true);
    insert into public.locais (id, empresa_id, nome) values ('etq-l9', 'emp-0001', 'Copa outra');
    insert into public.imobilizados (empresa_id, tag, descricao, tipo, local_id) values ('emp-0001', 'IMB-OUT-1', 'Cofre da outra', 'maquinas', 'etq-l9');
    perform harness.etq_ativo(e, 'etq-a1', 'NB-01');
    perform harness.etq_ativo(e, 'etq-a2', 'NB-02');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    update public.ativos set codigo_etiqueta = 'out-77' where id = 'etq-a1';
    update public.ativos set codigo_etiqueta = 'imb-out-1' where id = 'etq-a2';
    perform harness.espera($s$select 1 from public.ativos where codigo_etiqueta in ('OUT-77', 'IMB-OUT-1')$s$, 2);
    -- recusa dentro da própria empresa só fala do item dela
    begin
      update public.ativos set codigo_etiqueta = 'sn-etq-a1' where id = 'etq-a2';
      raise exception 'aceitou a série de outro equipamento';
    exception when unique_violation then
      if sqlerrm not like '%NB-01%' or sqlerrm like '%OUT-77%' or sqlerrm like '%Cofre%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
  end $x$$q$);