\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'

-- 17/12 · Infraestrutura: tipos novos do estoque e vigilância pelo tipo
select harness.rodar('infraestrutura', 'IN01 estoque aceita hub USB, suporte e HD externo', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    insert into public.estoque_itens (id, nome, tipo) values
      ('est-in1', 'Hub USB 4 portas', 'hub_usb'),
      ('est-in2', 'Suporte de monitor', 'suporte'),
      ('est-in3', 'HD externo 1 TB', 'hd_externo');
    perform harness.espera($s$select 1 from public.estoque_itens where id like 'est-in%'$s$, 3);
  end $x$$q$);
select harness.rodar('infraestrutura', 'IN02 vigilância pelo tipo: TV/impressora em Infraestrutura é expediente; câmera IP é sempre ligado', 'ok', null, null,
  $q$do $x$ begin
    insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, uso_geral, custom_fields, empresa_id)
    select v.id, v.tag, v.nome, 'rede', v.marca, v.modelo, v.serie, 'em_uso', v.local, true, v.cf::jsonb,
           (select empresa_id from public.ativos where empresa_id is not null limit 1)
      from (values ('in-tv', '#IN1', 'TV sala 1', 'LG', '55UR', 'INSN1', 'Sala 1', '{"tipoEquipamento": "TV"}'),
                   ('in-imp', '#IN2', 'Multifuncional recepção', 'HP', 'M428', 'INSN2', 'Recepção', '{"tipoEquipamento": "Multifuncional"}'),
                   ('in-cam', '#IN3', 'Câmera portaria', 'Intelbras', 'VIP', 'INSN3', 'Portaria', '{"tipoEquipamento": "Câmera IP"}'))
           as v(id, tag, nome, marca, modelo, serie, local, cf);
    perform harness.espera($s$select 1 where public.monitor_vigilancia_sugerida('in-tv') = 'expediente'
      and public.monitor_vigilancia_sugerida('in-imp') = 'expediente'
      and public.monitor_vigilancia_sugerida('in-cam') = 'sempre_ligado'$s$, 1);
  end $x$$q$);
