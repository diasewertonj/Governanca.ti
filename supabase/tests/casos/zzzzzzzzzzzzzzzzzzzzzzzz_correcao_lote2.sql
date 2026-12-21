\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'
\set admin2 '{"sub":"00000000-0000-0000-0000-000000000021","email":"admin@y.test","role":"authenticated"}'

-- Correção do repasse do Lote 2: criar material com retorno (insert ...
-- returning id, como o front faz) não pode ser barrado pela policy de
-- leitura; histórico de troca de perfil grava um evento só.
insert into public.materiais_apoio (id, empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo) values
  ('mat-corr-colab', 'emp-0001', 'Correção Lote 2 semeado colab', 'Sistemas', '00000000-0000-0000-0000-000000000002', false, 'empresa', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'::jsonb),
  ('mat-corr-ti', 'emp-0001', 'Correção Lote 2 semeado T.I.', 'Procedimentos', '00000000-0000-0000-0000-000000000001', true, 'ti', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'::jsonb),
  ('mat-corr-rh', 'emp-0001', 'Correção Lote 2 RH', 'Procedimentos', '00000000-0000-0000-0000-000000000005', true, 'empresa', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'::jsonb);

select harness.rodar('correcao-lote2', 'C1 T.I. cria rascunho só T.I. com retorno', 'ok', :'admin', 'authenticated',
  $q$do $x$ declare v_id text; begin
    insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo)
    values (public.empresa_atual(), 'Correção Lote 2 T.I.', 'Procedimentos', '00000000-0000-0000-0000-000000000001', false, 'ti',
            '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'::jsonb)
    returning id into v_id;
    perform harness.espera($s$select 1 from public.materiais_apoio where titulo = 'Correção Lote 2 T.I.'$s$, 1);
  end $x$$q$);
select harness.rodar('correcao-lote2', 'C2 RH publica para a empresa com retorno', 'ok', :'rh', 'authenticated',
  $q$do $x$ declare v_id text; begin
    insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo)
    values (public.empresa_atual(), 'Correção Lote 2 RH', 'Procedimentos', '00000000-0000-0000-0000-000000000005', true, 'empresa',
            '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'::jsonb)
    returning id into v_id;
  end $x$$q$);
select harness.rodar('correcao-lote2', 'C3 colaborador cria rascunho com retorno e RH não vê', 'ok', :'colab', 'authenticated',
  $q$do $x$ declare v_id text; begin
    insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo)
    values (public.empresa_atual(), 'Correção Lote 2 colab', 'Sistemas', '00000000-0000-0000-0000-000000000002', false, 'empresa',
            '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'::jsonb)
    returning id into v_id;
  end $x$$q$);
select harness.rodar('correcao-lote2', 'C4 RH não vê rascunho alheio nem só T.I. criado agora', 'ok', :'rh', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.materiais_apoio where titulo in ('Correção Lote 2 semeado colab', 'Correção Lote 2 semeado T.I.')$s$, 0);
    perform harness.espera($s$select 1 from public.materiais_apoio where titulo = 'Correção Lote 2 RH'$s$, 1);
  end $x$$q$);
select harness.rodar('correcao-lote2', 'C5 T.I. da empresa 2 não cria na empresa 1', 'bloqueado', :'admin2', 'authenticated',
  $q$insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, conteudo)
     values ('emp-0001', 'Invasão correção', 'Procedimentos', '00000000-0000-0000-0000-000000000021', true,
             '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}'::jsonb)
     returning id$q$);
select harness.rodar('correcao-lote2', 'C6 troca de perfil grava um evento só', 'ok', :'admin', 'authenticated',
  $q$do $x$ declare v_antes int; v_depois int; begin
    select count(*) into v_antes from public.cadastro_eventos
     where entidade = 'colaboradores' and registro = 'emp-rh' and depois ? 'role';
    update public.colaboradores set role = 'compras' where id = 'emp-rh';
    select count(*) into v_depois from public.cadastro_eventos
     where entidade = 'colaboradores' and registro = 'emp-rh' and depois ? 'role';
    if v_depois <> v_antes + 1 then
      raise exception 'troca de perfil gerou % eventos, esperado 1', v_depois - v_antes;
    end if;
    update public.colaboradores set role = 'rh' where id = 'emp-rh';
  end $x$$q$);

delete from public.materiais_apoio where titulo like 'Correção Lote 2%';
