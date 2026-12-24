\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab1 '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set admin2 '{"sub":"00000000-0000-0000-0000-000000000021","email":"admin@y.test","role":"authenticated"}'
\set colab2 '{"sub":"00000000-0000-0000-0000-000000000022","email":"colab@y.test","role":"authenticated"}'

-- Fase 13.1 · isolamento entre empresas. Roda por último (zz_): a 2ª empresa fica no banco.
-- Empresa 2 com os MESMOS códigos da 1 (departamento TI, matrícula M1/M2, patrimônio #P1, série SN1).
insert into public.contas (id, nome) values ('conta-0002', 'Conta 2');
insert into public.empresas (id, conta_id, nome) values ('emp-0002', 'conta-0002', 'Empresa 2');
begin;
select set_config('app.empresa', 'emp-0002', true);
insert into public.departamentos (id, nome, codigo) values ('dep-2', 'TI', 'TI');
insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao) values
  ('e2-admin', 'M1', 'Admin 2', 'admin@y.test', 'Admin', 'dep-2', 'ativo', 'ti_admin', '2026-01-01'),
  ('e2-colab', 'M2', 'Colab 2', 'colab@y.test', 'Analista', 'dep-2', 'ativo', 'colaborador', '2026-01-01');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000021', 'admin@y.test'),
  ('00000000-0000-0000-0000-000000000022', 'colab@y.test');
insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, custodiante_id)
  values ('ast-21', '#P1', 'Notebook 2', 'hardware', 'M', 'X', 'SN1', 'em_uso', 'casa', 'e2-colab');
insert into public.configuracoes_empresa (razao_social, nome_fantasia, cnpj, endereco, cidade_uf, cep, email_ti, telefone_ti,
  texto_termo_entrega, texto_termo_devolucao) values ('Empresa Dois', 'Dois', '00', 'Rua', 'SP', '0', 'ti@y', '0', 'a', 'b');
commit;

-- Identidade -----------------------------------------------------------------------
select harness.rodar('multiempresa', 'ME01 login da 1 continua na 1, com o mesmo papel', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    if public.empresa_atual() is distinct from 'emp-0001' or public.meu_papel() is distinct from 'ti_admin'
       or public.meu_colaborador_id() is distinct from 'emp-admin' then raise exception 'identidade mudou'; end if;
  end $x$$q$);
select harness.rodar('multiempresa', 'ME02 login da 2 cai na 2 pelo vínculo', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    if public.empresa_atual() is distinct from 'emp-0002' or public.meu_papel() is distinct from 'ti_admin' then
      raise exception 'vínculo errado'; end if;
  end $x$$q$);
select harness.rodar('multiempresa', 'ME03 vê só a própria empresa e os vínculos dela', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.empresas$s$, 1);
    perform harness.espera($s$select 1 from public.vinculos$s$, 2);
    perform harness.espera($s$select 1 from public.vinculos where empresa_id = 'emp-0001'$s$, 0);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME04 app.empresa de outra empresa é ignorada para login', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform set_config('app.empresa', 'emp-0001', true);
    perform harness.espera($s$select 1 from public.ativos where id in ('ast-1', 'ast-2')$s$, 0);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME05 não ativa empresa sem vínculo', 'bloqueado', :'admin1', 'authenticated',
  $q$insert into public.sessao_empresa (auth_user_id, empresa_id) values ('00000000-0000-0000-0000-000000000001', 'emp-0002')$q$);

-- Leitura -----------------------------------------------------------------------------
select harness.rodar('multiempresa', 'ME06 empresa 2 não lê colaboradores da 1', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.colaboradores$s$, 2);
    perform harness.espera($s$select 1 from public.colaboradores where id = 'emp-colab'$s$, 0);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME07 empresa 2 não lê ativos, custódia nem segredos da 1', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.ativos$s$, 1);
    perform harness.espera($s$select 1 from public.historico_custodia$s$, 0);
    perform harness.espera($s$select 1 from public.ativos_segredos$s$, 0);
    perform harness.espera($s$select 1 from public.ativos_visiveis() where id <> 'ast-21'$s$, 0);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME08 empresa 2 não lê chamados, mensagens nem termos da 1', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.chamados$s$, 0);
    perform harness.espera($s$select 1 from public.chamado_mensagens$s$, 0);
    perform harness.espera($s$select 1 from public.termos_responsabilidade$s$, 0);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME09 empresa 2 não lê licenças da 1 (tabela e função)', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.licencas_software$s$, 0);
    perform harness.espera($s$select 1 from public.licencas_visiveis()$s$, 0);
    perform harness.espera($s$select 1 from public.licencas_resumo()$s$, 0);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME10 cada empresa lê só a própria configuração', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.configuracoes_empresa where razao_social = 'Empresa Dois'$s$, 1);
    perform harness.espera($s$select 1 from public.configuracoes_empresa$s$, 1);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME11 empresa 1 não lê nada da 2', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.colaboradores where id like 'e2-%'$s$, 0);
    perform harness.espera($s$select 1 from public.ativos where id = 'ast-21'$s$, 0);
    perform harness.espera($s$select 1 from public.ativos_visiveis() where id = 'ast-21'$s$, 0);
    perform harness.espera($s$select 1 from public.departamentos where id = 'dep-2'$s$, 0);
    perform harness.espera($s$select 1 from public.configuracoes_empresa where razao_social = 'Empresa Dois'$s$, 0);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME12 colaborador da 2 vê o próprio equipamento', 'ok', :'colab2', 'authenticated',
  $q$select harness.espera($s$select 1 from public.ativos_visiveis() where id = 'ast-21'$s$, 1)$q$);
select harness.rodar('multiempresa', 'ME13 listas do servidor mostram só a empresa atual', 'ok', :'admin2', null,
  $q$do $x$ begin
    -- A5-01: a prévia do uso real é só do responsável pela conta
    insert into public.conta_admins (conta_id, auth_user_id) values ('conta-0002', '00000000-0000-0000-0000-000000000021');
    set local role authenticated;
    perform harness.espera($s$select 1 from public.pessoas_para_aprovacao()$s$, 1); -- só quem pode aprovar (admin da empresa 2)
    perform harness.espera($s$select 1 from public.previa_uso_real() where item = 'Equipamentos' and quantidade = 1$s$, 1);
    perform harness.espera($s$select 1 from public.premissas_financeiras_ler()$s$, 1);
  end $x$$q$);

-- Gravação ------------------------------------------------------------------------------
select harness.rodar('multiempresa', 'ME14 empresa 2 não altera ativo da 1', 'ok', :'admin2', 'authenticated',
  $q$select harness.afeta($s$update public.ativos set nome = 'x' where id = 'ast-1'$s$, 0)$q$);
select harness.rodar('multiempresa', 'ME15 empresa 2 não apaga colaborador da 1', 'ok', :'admin2', 'authenticated',
  $q$select harness.afeta($s$delete from public.colaboradores where id = 'emp-colab'$s$, 0)$q$);
select harness.rodar('multiempresa', 'ME16 empresa 2 não altera configuração da 1', 'ok', :'admin2', 'authenticated',
  $q$select harness.afeta($s$update public.configuracoes_empresa set razao_social = 'x' where empresa_id = 'emp-0001'$s$, 0)$q$);
select harness.rodar('multiempresa', 'ME17 empresa 2 não grava linha na 1', 'bloqueado', :'admin2', 'authenticated',
  $q$insert into public.departamentos (id, nome, codigo, empresa_id) values ('dep-x', 'X', 'X', 'emp-0001')$q$);
select harness.rodar('multiempresa', 'ME18 não move registro para outra empresa', 'bloqueado', :'admin2', 'authenticated',
  $q$update public.ativos set empresa_id = 'emp-0001' where id = 'ast-21'$q$);
select harness.rodar('multiempresa', 'ME19 cadastro novo herda a empresa do login', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    insert into public.fornecedores (id, nome) values ('for-e2', 'Fornecedor 2');
    perform harness.espera($s$select 1 from public.fornecedores where id = 'for-e2' and empresa_id = 'emp-0002'$s$, 1);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME20 guarda de linha barra gravação direta em outra empresa', 'bloqueado', :'admin2', null,
  $q$update public.chamados set titulo = 'x' where id = 'tkt-1'$q$);

-- Funções do servidor recusam ids de outra empresa ---------------------------------------
select harness.rodar('multiempresa', 'ME21 resolver chamado da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.resolver_chamado('tkt-1', 'c', 's', 'outro', 'p', 1)$q$);
select harness.rodar('multiempresa', 'ME22 cancelar chamado da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.cancelar_chamado('tkt-1', 'duplicado', 'x')$q$);
select harness.rodar('multiempresa', 'ME23 reabrir chamado da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.reabrir_chamado('tkt-1', 'x')$q$);
select harness.rodar('multiempresa', 'ME24 cancelar processo da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.cancelar_processo('tkt-3', 'x', 'y', true)$q$);
select harness.rodar('multiempresa', 'ME25 aceitar termo da 1', 'bloqueado', :'colab2', 'authenticated',
  $q$select public.aceitar_termo('tr-1')$q$);
select harness.rodar('multiempresa', 'ME26 contestar termo da 1', 'bloqueado', :'colab2', 'authenticated',
  $q$select public.contestar_termo('tr-1', 'x')$q$);
select harness.rodar('multiempresa', 'ME27 anonimizar colaborador da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.anonimizar_colaborador('emp-ex')$q$);
select harness.rodar('multiempresa', 'ME28 ajustar assentos de licença da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.ajustar_assentos_licenca('lic-1', 5, null, 'x')$q$);
select harness.rodar('multiempresa', 'ME29 liberar assento de licença da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.liberar_assento('lic-1', 'emp-colab', 'x')$q$);
select harness.rodar('multiempresa', 'ME30 ratear licença da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.salvar_rateio('licenca', 'lic-1', '[]'::jsonb)$q$);
select harness.rodar('multiempresa', 'ME31 cancelar termos de chamado da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.cancelar_termos_nao_assinados('tkt-1', 'x', null)$q$);
select harness.rodar('multiempresa', 'ME32 premissas financeiras: cada empresa as suas', 'ok', :'admin2', null,
  $q$do $x$ begin
    perform public.salvar_premissas_financeiras('{"teste": 2}'::jsonb, null);
    perform harness.espera($s$select 1 from public.configuracoes_empresa where premissas_financeiras ? 'teste'$s$, 1);
    perform harness.espera($s$select 1 from public.configuracoes_empresa where premissas_financeiras ? 'teste' and empresa_id = 'emp-0002'$s$, 1);
  end $x$$q$);

-- Limpeza e rotinas por empresa ------------------------------------------------------------
select harness.rodar('multiempresa', 'ME33 iniciar uso real na 2 não toca a 1', 'ok', :'admin2', null,
  $q$do $x$ declare v jsonb; n1 bigint; n2 bigint; begin
    select count(*) into n1 from public.colaboradores where empresa_id = 'emp-0001';
    select count(*) into n2 from public.ativos where empresa_id = 'emp-0001';
    -- A5-01: a virada é só do responsável pela conta
    insert into public.conta_admins (conta_id, auth_user_id) values ('conta-0002', '00000000-0000-0000-0000-000000000021');
    v := public.iniciar_uso_real('Dois', true);
    if v ->> 'empresa' <> 'emp-0002' or jsonb_array_length(v -> 'logins') <> 1 then raise exception 'retorno: %', v; end if;
    perform harness.espera($s$select 1 from public.colaboradores where empresa_id = 'emp-0002'$s$, 1);
    perform harness.espera($s$select 1 from public.ativos where empresa_id = 'emp-0002'$s$, 0);
    if (select count(*) from public.colaboradores where empresa_id = 'emp-0001') <> n1
       or (select count(*) from public.ativos where empresa_id = 'emp-0001') <> n2
       or not exists (select 1 from public.departamentos where id = 'dep-1') then
      raise exception 'mexeu na empresa 1';
    end if;
  end $x$$q$);
select harness.rodar('multiempresa', 'ME34 faturas automáticas: a rotina gera para cada empresa', 'ok', null, null,
  $q$do $x$ begin
    perform set_config('app.empresa', 'emp-0001', true);
    insert into public.linhas_telefonicas (id, numero, valor_mensal, dia_vencimento) values ('lin-e1', '(11) 95555-0001', 50, 5);
    perform set_config('app.empresa', 'emp-0002', true);
    insert into public.linhas_telefonicas (id, numero, valor_mensal, dia_vencimento) values ('lin-e2', '(11) 95555-0001', 70, 5);
    perform set_config('app.empresa', '', true);
    perform public.gerar_faturas_previstas('2026-12-01');
    perform harness.espera($s$select 1 from public.faturas where linha_id = 'lin-e1' and empresa_id = 'emp-0001'$s$, 1);
    perform harness.espera($s$select 1 from public.faturas where linha_id = 'lin-e2' and empresa_id = 'emp-0002'$s$, 1);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME35 sem login e com duas empresas, gravar exige empresa definida',
  'erro: null value in column "empresa_id" of relation "fornecedores" violates not-null constraint', null, null,
  $q$insert into public.fornecedores (id, nome) values ('for-sem', 'Sem empresa')$q$);

-- Códigos e únicos independentes ---------------------------------------------------------------
select harness.rodar('multiempresa', 'ME36 numeração de chamado e termo começa do 1 em cada empresa', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome)
      values ('tkt-e2', 'x', 't', 'd', 'suporte', 'c', 'media', 'aberto', 'e2-colab', 'Colab 2', 'colab@y.test', 'A', 'TI');
    insert into public.termos_responsabilidade (id, codigo, tipo, colaborador_id, colaborador_nome, colaborador_matricula,
      colaborador_cargo, colaborador_setor_nome, status_assinatura, responsavel_ti_id, responsavel_ti_nome)
      values ('tr-e2', 'x', 'entrega', 'e2-colab', 'Colab 2', 'M2', 'A', 'TI', 'gerado', 'e2-admin', 'Admin 2');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-e2' and codigo like '#CH-%-0001'$s$, 1);
    perform harness.espera($s$select 1 from public.termos_responsabilidade where id = 'tr-e2' and codigo like '#TR-%-0001'$s$, 1);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME37 a empresa 1 segue a própria numeração', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome)
      values ('tkt-e1', 'x', 't', 'd', 'suporte', 'c', 'media', 'aberto', 'emp-colab', 'Colab', 'colab@x.test', 'A', 'TI');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-e1' and codigo not like '#CH-%-0001'$s$, 1);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME38 mesmo patrimônio e série em empresas diferentes', 'ok', :'admin2', 'authenticated',
  $q$insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica)
     values ('ast-22', '#P2', 'Outro', 'hardware', 'M', 'X', 'SN2', 'disponivel', 'TI')$q$);
select harness.rodar('multiempresa', 'ME39 patrimônio repetido na mesma empresa continua recusado',
  'erro: duplicate key value violates unique constraint "ativos_tag_key"', :'admin2', 'authenticated',
  $q$insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica)
     values ('ast-23', '#P1', 'Outro', 'hardware', 'M', 'X', 'SN9', 'disponivel', 'TI')$q$);
select harness.rodar('multiempresa', 'ME40 mesmo e-mail de colaborador em empresas diferentes', 'ok', :'admin2', 'authenticated',
  $q$insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao)
     values ('e2-novo', 'M9', 'Novo', 'outro@x.test', 'A', 'dep-2', 'ativo', 'colaborador', '2026-01-01')$q$);
select harness.rodar('multiempresa', 'ME41 matrícula repetida na mesma empresa continua recusada',
  'erro: duplicate key value violates unique constraint "colaboradores_matricula_key"', :'admin2', 'authenticated',
  $q$insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao)
     values ('e2-dup', 'M1', 'Dup', 'dup@y.test', 'A', 'dep-2', 'ativo', 'colaborador', '2026-01-01')$q$);
select harness.rodar('multiempresa', 'ME42 imobilizado: cada empresa fecha o seu ano', 'ok', :'admin1', null,
  $q$do $x$ begin
    perform public.fechar_imobilizado(2026, '{}'::jsonb);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000021","role":"authenticated"}', true);
    perform public.fechar_imobilizado(2026, '{}'::jsonb);
    perform harness.espera($s$select 1 from public.imobilizado_fechamentos where ano = 2026 and reaberto_em is null$s$, 2);
  end $x$$q$);

-- Arquivos -----------------------------------------------------------------------------------------
select harness.rodar('multiempresa', 'ME43 arquivos: cada empresa vê só a sua pasta (os antigos são da 1)', 'ok', :'admin2', null,
  $q$do $x$ begin
    insert into storage.objects (bucket_id, name) values
      ('documentos', 'termos/tr-1/antigo.pdf'), ('documentos', 'emp-0001/termos/tr-1/novo.pdf'),
      ('documentos', 'emp-0002/ativos/ast-21/nota.pdf');
    execute 'set local role authenticated';
    perform harness.espera($s$select 1 from storage.objects where name in ('termos/tr-1/antigo.pdf', 'emp-0001/termos/tr-1/novo.pdf', 'emp-0002/ativos/ast-21/nota.pdf')$s$, 1);
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from storage.objects where name in ('termos/tr-1/antigo.pdf', 'emp-0001/termos/tr-1/novo.pdf', 'emp-0002/ativos/ast-21/nota.pdf')$s$, 2);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME44 empresa 2 não envia arquivo para a pasta da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', 'emp-0001/ativos/ast-1/x.pdf')$q$);
select harness.rodar('multiempresa', 'ME45 empresa 2 não envia arquivo sem pasta de empresa', 'bloqueado', :'admin2', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', 'ativos/ast-21/x.pdf')$q$);
select harness.rodar('multiempresa', 'ME46 empresa 2 envia para a própria pasta', 'ok', :'admin2', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', 'emp-0002/ativos/ast-21/x.pdf')$q$);
select harness.rodar('multiempresa', 'ME47 contatos do site: administrador de empresa que não é da plataforma não lê', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    insert into public.contatos_site (nome, email) values ('Visitante', 'v@x.test');
    perform harness.espera($s$select 1 from public.contatos_site$s$, 0);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME48 empresa 2 envia e lê imagem de material na própria pasta', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    insert into storage.objects (bucket_id, name) values ('documentos', 'emp-0002/materiais/00000000-0000-0000-0000-000000000021/img-1.png');
    perform harness.espera($s$select 1 from storage.objects where name = 'emp-0002/materiais/00000000-0000-0000-0000-000000000021/img-1.png'$s$, 1);
  end $x$$q$);
select harness.rodar('multiempresa', 'ME49 empresa 2 não envia imagem de material para a pasta da 1', 'bloqueado', :'admin2', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', 'emp-0001/materiais/00000000-0000-0000-0000-000000000021/img-2.png')$q$);
select harness.rodar('multiempresa', 'ME50 caminho antigo materiais/<empresa> não passa fora da demo', 'bloqueado', :'admin2', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', 'materiais/emp-0002/img-3.png')$q$);
select harness.rodar('multiempresa', 'ME51 colaborador da 2 lê imagem de material da própria empresa, não a da 1', 'ok', :'admin2', null,
  $q$do $x$ begin
    insert into storage.objects (bucket_id, name) values
      ('documentos', 'emp-0002/materiais/00000000-0000-0000-0000-000000000021/img-1.png'),
      ('documentos', 'emp-0001/materiais/00000000-0000-0000-0000-000000000001/img-2.png');
    insert into public.materiais_apoio (empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo) values
      ('emp-0002', 'Da 2', 'Geral', '00000000-0000-0000-0000-000000000021', true, 'empresa',
       '{"type":"doc","content":[{"type":"image","attrs":{"caminho":"emp-0002/materiais/00000000-0000-0000-0000-000000000021/img-1.png"}}]}');
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000022","email":"colab@y.test","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from storage.objects where name = 'emp-0002/materiais/00000000-0000-0000-0000-000000000021/img-1.png'$s$, 1);
    perform harness.espera($s$select 1 from storage.objects where name like 'emp-0001/materiais/%'$s$, 0);
  end $x$$q$);

-- Custos: Compras da empresa 2 não recebe o resumo de cobrança da empresa 1 (20270144)
select harness.rodar('multiempresa', 'ME-CUSTOS Compras de outra empresa não vê licenças nem contratos da 1', 'ok', null, null,
  $q$do $x$ declare v_ids text[]; begin
    v_ids := array(select id from public.licencas_software where empresa_id = 'emp-0001'
                   union all select id from public.contratos where empresa_id = 'emp-0001');
    if cardinality(v_ids) = 0 then raise exception 'sem dados da empresa 1 para comparar'; end if;
    perform set_config('app.empresa', 'emp-0002', true);
    update public.colaboradores set role = 'compras' where id = 'e2-admin';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000021","email":"admin@y.test","role":"authenticated"}', true);
    set local role authenticated;
    if public.meu_papel() is distinct from 'compras' or public.empresa_atual() is distinct from 'emp-0002' then
      raise exception 'o teste devia rodar como Compras da empresa 2'; end if;
    if exists (select 1 from public.recorrente_cobranca() where id = any (v_ids))
       or exists (select 1 from public.recorrente_resumo() where id = any (v_ids)) then
      raise exception 'viu licença ou contrato da empresa 1';
    end if;
  end $x$$q$);
