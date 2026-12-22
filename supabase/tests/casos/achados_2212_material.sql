\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

-- Item 49 (22/12): material de apoio não excluía.
-- Um publicado "antigo" sem conteúdo (gravado antes da regra de publicar vazio),
-- um do colaborador com imagem própria e um da T.I. que repete a mesma imagem.
alter table public.materiais_apoio disable trigger materiais_apoio_publicar_vazio;
insert into public.materiais_apoio (id, empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo) values
  ('mx-vazio', (select id from public.empresas limit 1), 'Antigo vazio', 'Geral', '00000000-0000-0000-0000-000000000001', true, 'empresa',
   '{"type":"doc","content":[]}'::jsonb);
alter table public.materiais_apoio enable trigger materiais_apoio_publicar_vazio;
insert into public.materiais_apoio (id, empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo) values
  ('mx-colab', (select id from public.empresas limit 1), 'Do colab', 'Geral', '00000000-0000-0000-0000-000000000002', true, 'empresa',
   jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
     jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'passo'))),
     jsonb_build_object('type', 'image', 'attrs', jsonb_build_object('caminho', (select id from public.empresas limit 1) || '/materiais/so-colab.png')),
     jsonb_build_object('type', 'image', 'attrs', jsonb_build_object('caminho', (select id from public.empresas limit 1) || '/materiais/compartilhada.png'))))),
  ('mx-ti', (select id from public.empresas limit 1), 'Da T.I.', 'Geral', '00000000-0000-0000-0000-000000000001', true, 'empresa',
   jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
     jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'outro'))),
     jsonb_build_object('type', 'image', 'attrs', jsonb_build_object('caminho', (select id from public.empresas limit 1) || '/materiais/compartilhada.png')))));
insert into public.materiais_vinculos (id, material_id, empresa_id, tipo, alvo_id, rotulo, exibicao) values
  ('mx-vinc', 'mx-colab', (select id from public.empresas limit 1), 'colaborador', 'emp-colab', 'Colab', 'pilula');

select harness.rodar('achados_2212_material', 'MX1 arquivar/editar título de publicado antigo vazio não trava', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    update public.materiais_apoio set titulo = 'Antigo vazio (revisto)' where id = 'mx-vazio';
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mx-vazio' and titulo like '%revisto%'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_material', 'MX2 publicar vazio continua bloqueado ao mudar o conteúdo',
  'erro: Não dá para publicar um material vazio. Escreva o passo a passo ou salve como rascunho.', :'admin', 'authenticated',
  $q$update public.materiais_apoio set conteudo = '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb where id = 'mx-vazio'$q$);
select harness.rodar('achados_2212_material', 'MX3 RH (não autor) não exclui material alheio', 'bloqueado', :'rh', 'authenticated',
  $q$select public.excluir_material('mx-colab')$q$);
select harness.rodar('achados_2212_material', 'MX4 autor exclui: some material e vínculo; volta só a imagem que ninguém mais usa', 'ok', :'colab', 'authenticated',
  $q$do $x$ declare v text[]; begin
    v := public.excluir_material('mx-colab');
    if v is distinct from array[public.empresa_atual() || '/materiais/so-colab.png'] then
      raise exception 'imagens devolvidas erradas: %', v;
    end if;
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mx-colab'$s$, 0);
    perform harness.espera($s$select 1 from public.materiais_vinculos where id = 'mx-vinc'$s$, 0);
    if public.imagem_material_em_uso(public.empresa_atual() || '/materiais/so-colab.png') then
      raise exception 'imagem do material excluído ainda consta em uso';
    end if;
    if not public.imagem_material_em_uso(public.empresa_atual() || '/materiais/compartilhada.png') then
      raise exception 'imagem usada por outro material deveria continuar em uso';
    end if;
  end $x$$q$);
select harness.rodar('achados_2212_material', 'MX5 T.I. exclui material de outra pessoa', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform public.excluir_material('mx-vazio');
    perform harness.espera($s$select 1 from public.materiais_apoio where id = 'mx-vazio'$s$, 0);
  end $x$$q$);

-- Limpeza
delete from public.materiais_vinculos where material_id in ('mx-vazio', 'mx-colab', 'mx-ti');
delete from public.materiais_apoio where id in ('mx-vazio', 'mx-colab', 'mx-ti');
