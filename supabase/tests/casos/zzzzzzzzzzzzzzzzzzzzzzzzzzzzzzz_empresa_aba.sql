\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'

-- A5-02: o cabeçalho x-nexus-empresa (empresa mostrada na aba) conferido no banco.
-- 'emp-9999' faz o papel da aba que ficou em outra empresa.

select harness.rodar('empresa_aba', 'EA01 aba em outra empresa: insert recusado com a mensagem da tela', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.headers', '{"x-nexus-empresa":"emp-9999"}', true);
    begin
      insert into public.departamentos (id, nome, codigo) values ('ea-dep', 'Aba', 'ABA');
      raise exception 'aceitou';
    exception when others then
      if sqlerrm not like 'A empresa ativa deste login mudou%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
  end $x$$q$);

select harness.rodar('empresa_aba', 'EA02 aba em outra empresa: RPC de criação (solicitar_compra) recusada', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.headers', '{"x-nexus-empresa":"emp-9999"}', true);
    begin
      perform public.solicitar_compra('{"titulo":"Headset","justificativa":"Reuniões","tipo_pedido":"ti"}', '[{"descricao":"Headset USB"}]');
      raise exception 'aceitou';
    exception when others then
      if sqlerrm not like 'A empresa ativa deste login mudou%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
  end $x$$q$);

select harness.rodar('empresa_aba', 'EA03 mesma empresa: insert e solicitar_compra funcionam', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.headers', '{"x-nexus-empresa":"emp-0001"}', true);
    insert into public.departamentos (id, nome, codigo) values ('ea-dep', 'Aba', 'ABA');
    perform public.solicitar_compra('{"titulo":"Headset","justificativa":"Reuniões","tipo_pedido":"ti"}', '[{"descricao":"Headset USB"}]');
  end $x$$q$);

select harness.rodar('empresa_aba', 'EA04 sem cabeçalho: como antes', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.headers', '{"x-client-info":"t"}', true);
    insert into public.departamentos (id, nome, codigo) values ('ea-dep', 'Aba', 'ABA');
    perform public.solicitar_compra('{"titulo":"Headset","justificativa":"Reuniões","tipo_pedido":"ti"}', '[{"descricao":"Headset USB"}]');
  end $x$$q$);

select harness.rodar('empresa_aba', 'EA05 criar empresa e assinatura também conferem a aba', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform set_config('request.headers', '{"x-nexus-empresa":"emp-9999"}', true);
    begin
      perform public.criar_empresa('Filial da aba');
      raise exception 'criou a empresa';
    exception when others then
      if sqlerrm not like 'A empresa ativa deste login mudou%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
    begin
      perform public.pedir_assinatura('assinar', null, '1');
      raise exception 'aceitou o pedido';
    exception when others then
      if sqlerrm not like 'A empresa ativa deste login mudou%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
    perform set_config('request.headers', jsonb_build_object('x-nexus-empresa', v ->> 'empresa_id')::text, true);
    perform public.criar_empresa('Filial da aba');
  end $x$$q$);

select harness.rodar('empresa_aba', 'EA06 UPDATE e DELETE de tabela com guarda recusados com a aba em outra empresa', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    insert into public.departamentos (id, nome, codigo) values ('ea-dep', 'Aba', 'ABA');
    perform set_config('request.headers', '{"x-nexus-empresa":"emp-9999"}', true);
    begin
      update public.departamentos set nome = 'Outro' where id = 'ea-dep';
      raise exception 'atualizou';
    exception when others then
      if sqlerrm not like 'A empresa ativa deste login mudou%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
    begin
      delete from public.departamentos where id = 'ea-dep';
      raise exception 'apagou';
    exception when others then
      if sqlerrm not like 'A empresa ativa deste login mudou%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
    perform harness.espera($s$select 1 from public.departamentos where id = 'ea-dep' and nome = 'Aba'$s$, 1);
  end $x$$q$);

select harness.rodar('empresa_aba', 'EA07 cabeçalho vazio vale como ausente', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.headers', '{"x-nexus-empresa":""}', true);
    insert into public.departamentos (id, nome, codigo) values ('ea-dep', 'Aba', 'ABA');
  end $x$$q$);

select harness.rodar('empresa_aba', 'EA08 conceder acesso a outra empresa da conta, com a aba certa, passa', 'ok', null, null,
  $q$do $x$ declare v jsonb; e text; f text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ea', 'ea-p@aba.test');
    insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
    values ('ea-p', 'M-EA', 'Pessoa Aba', 'ea-p@aba.test', 'Cargo',
            (select d.id from public.departamentos d where d.empresa_id = e order by d.nome limit 1),
            'ativo', 'colaborador', current_date, e);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform set_config('request.headers', jsonb_build_object('x-nexus-empresa', e)::text, true);
    f := public.criar_empresa('Filial da aba');
    perform public.conceder_acesso('ea-p', f, 'colaborador');
  end $x$$q$);
