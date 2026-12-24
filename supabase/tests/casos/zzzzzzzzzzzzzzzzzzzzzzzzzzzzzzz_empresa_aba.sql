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
      if sqlerrm not like 'Você trocou de empresa em outra aba%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
  end $x$$q$);

select harness.rodar('empresa_aba', 'EA02 aba em outra empresa: RPC de criação (solicitar_compra) recusada', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.headers', '{"x-nexus-empresa":"emp-9999"}', true);
    begin
      perform public.solicitar_compra('{"titulo":"Headset","justificativa":"Reuniões","tipo_pedido":"ti"}', '[{"descricao":"Headset USB"}]');
      raise exception 'aceitou';
    exception when others then
      if sqlerrm not like 'Você trocou de empresa em outra aba%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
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
      if sqlerrm not like 'Você trocou de empresa em outra aba%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
    begin
      perform public.pedir_assinatura('assinar', null, '1');
      raise exception 'aceitou o pedido';
    exception when others then
      if sqlerrm not like 'Você trocou de empresa em outra aba%' then raise exception 'mensagem inesperada: %', sqlerrm; end if;
    end;
    perform set_config('request.headers', jsonb_build_object('x-nexus-empresa', v ->> 'empresa_id')::text, true);
    perform public.criar_empresa('Filial da aba');
  end $x$$q$);
