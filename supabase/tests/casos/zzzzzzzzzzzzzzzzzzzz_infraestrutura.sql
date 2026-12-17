-- 17/12 · Infraestrutura: tipos novos do estoque e vigilância pelo tipo
select harness.rodar('infraestrutura', 'IN01 estoque aceita hub USB, suporte e HD externo', 'ok', null, null,
  $q$do $x$ begin
    insert into public.estoque_itens (id, nome, tipo) values
      ('est-in1', 'Hub USB 4 portas', 'hub_usb'),
      ('est-in2', 'Suporte de monitor', 'suporte'),
      ('est-in3', 'HD externo 1 TB', 'hd_externo');
    perform harness.espera($s$select 1 from public.estoque_itens where id like 'est-in%'$s$, 3);
  end $x$$q$);
select harness.rodar('infraestrutura', 'IN02 vigilância pelo tipo: TV/impressora em Infraestrutura é expediente; câmera IP é sempre ligado', 'ok', null, null,
  $q$do $x$ begin
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, uso_geral, custom_fields)
    values ('in-tv', '#IN1', 'TV sala 1', 'rede', 'LG', '55UR', 'INSN1', 'em_uso', 'Sala 1', true, '{"tipoEquipamento": "TV"}'),
           ('in-imp', '#IN2', 'Multifuncional recepção', 'rede', 'HP', 'M428', 'INSN2', 'em_uso', 'Recepção', true, '{"tipoEquipamento": "Multifuncional"}'),
           ('in-cam', '#IN3', 'Câmera portaria', 'rede', 'Intelbras', 'VIP', 'INSN3', 'em_uso', 'Portaria', true, '{"tipoEquipamento": "Câmera IP"}');
    perform harness.espera($s$select 1 where public.monitor_vigilancia_sugerida('in-tv') = 'expediente'
      and public.monitor_vigilancia_sugerida('in-imp') = 'expediente'
      and public.monitor_vigilancia_sugerida('in-cam') = 'sempre_ligado'$s$, 1);
  end $x$$q$);
