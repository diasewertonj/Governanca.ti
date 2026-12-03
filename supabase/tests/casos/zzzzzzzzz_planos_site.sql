\set dono '{"sub":"00000000-0000-0000-0000-000000000099","email":"dono@plataforma.test","role":"authenticated"}'

-- Seção 47 · Planos no site, preço travado, mínimo na cobrança, limite de empresas, aceite dos
-- termos e dados do fornecedor. Usa harness.cliente (zzzz_plataforma.sql) e harness.como /
-- harness.pessoa (zzzzzzz_assinatura.sql).

-- Planos públicos -----------------------------------------------------------------------------------
select harness.rodar('planos_site', 'PS01 visitante lê só os campos públicos dos planos no site', 'ok', null, 'anon',
  $q$do $x$ declare n int; c text; begin
    select count(*) into n from public.planos_site();
    if n <> 2 then raise exception 'esperava Essencial e Profissional, veio %', n; end if;
    select string_agg(k, ',' order by k) into c from (select jsonb_object_keys(to_jsonb(p)) k from (select * from public.planos_site() limit 1) p) x;
    if c <> 'descricao,destaque,id,inclui,limite_empresas,minimo_assentos,nome,preco_assento' then raise exception 'campos: %', c; end if;
    if exists (select 1 from public.planos_site() where preco_assento is not null) then raise exception 'preço 0 deveria vir vazio'; end if;
    if not exists (select 1 from public.planos_site() where id = 'profissional' and destaque and limite_empresas is null) then raise exception 'profissional'; end if;
    if not exists (select 1 from public.planos_site() where id = 'essencial' and limite_empresas = 1) then raise exception 'essencial'; end if;
  end $x$$q$);
select harness.rodar('planos_site', 'PS02 visitante não lê a tabela de planos', 'bloqueado', null, 'anon',
  $q$select * from public.planos$q$);
select harness.rodar('planos_site', 'PS03 plano fora do site ou fora de venda não aparece', 'ok', :'dono', 'authenticated',
  $q$do $x$ begin
    perform public.plataforma_salvar_plano_site('prestadora', 'X', array['a'], true, false, null);
    if not exists (select 1 from public.planos_site() where id = 'prestadora') then raise exception 'deveria aparecer'; end if;
    perform public.plataforma_salvar_plano('prestadora', 'Prestadora (MSP)', 0, 1, null, null, false);
    if exists (select 1 from public.planos_site() where id = 'prestadora') then raise exception 'fora de venda apareceu'; end if;
  end $x$$q$);
select harness.rodar('planos_site', 'PS04 cliente não edita o plano do site', 'bloqueado', null, null,
  $q$do $x$ begin
    perform harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    set local role authenticated;
    perform public.plataforma_salvar_plano_site('essencial', 'X', array['a'], true, true, null);
  end $x$$q$);

-- Preço travado e mínimo -------------------------------------------------------------------------------
select harness.rodar('planos_site', 'PS05 preço e mínimo travam no pagamento; reajuste do plano só vale para conta nova', 'ok', null, null,
  $q$do $x$ declare v jsonb; w jsonb; r jsonb; begin
    update public.planos set preco_assento = 10, minimo_assentos = 3 where id = 'essencial';
    v := harness.cliente('essencial');
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_registrar_pagamento(v ->> 'conta_id', 30, 'pix', current_date, current_date + 30);
    perform public.plataforma_salvar_plano('essencial', 'Essencial', 20, 5, null, null, true);
    perform set_config('request.jwt.claims', '', true);
    r := public.valor_da_conta(v ->> 'conta_id');
    if (r ->> 'preco_assento')::numeric <> 10 or (r ->> 'minimo')::int <> 3 or not (r ->> 'preco_travado')::boolean
       or (r ->> 'valor')::numeric <> 30 then raise exception 'conta assinada mudou: %', r; end if;
    -- outra conta, ainda em teste: segue o preço novo, com o mínimo novo na cobrança
    delete from public.conta_admins where auth_user_id = '00000000-0000-0000-0000-000000000091';
    delete from auth.users where id = '00000000-0000-0000-0000-000000000091';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    w := public.plataforma_criar_conta('Outra', 'essencial', true, 14, 'Outra Ltda', null, 'Outra', 'outra@cliente.test');
    perform set_config('request.jwt.claims', '', true);
    r := public.valor_da_conta(w ->> 'conta_id');
    if (r ->> 'preco_assento')::numeric <> 20 or (r ->> 'cobrados')::int <> 5 or (r ->> 'valor')::numeric <> 100
       or (r ->> 'preco_travado')::boolean then raise exception 'conta nova: %', r; end if;
  end $x$$q$);
select harness.rodar('planos_site', 'PS06 o dono reajusta uma conta à mão e pode voltar ao preço do plano', 'ok', null, null,
  $q$do $x$ declare v jsonb; r jsonb; begin
    update public.planos set preco_assento = 10, minimo_assentos = 3 where id = 'essencial';
    v := harness.cliente('essencial');
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_registrar_pagamento(v ->> 'conta_id', 30, 'pix', current_date, current_date + 30);
    perform public.plataforma_definir_preco_conta(v ->> 'conta_id', 12.5, 4);
    r := public.valor_da_conta(v ->> 'conta_id');
    if (r ->> 'valor')::numeric <> 50 then raise exception 'reajuste: %', r; end if;
    perform public.plataforma_definir_preco_conta(v ->> 'conta_id', null, null);
    update public.planos set preco_assento = 11 where id = 'essencial';
    if (public.valor_da_conta(v ->> 'conta_id') ->> 'valor')::numeric <> 33 then raise exception 'voltar ao plano'; end if;
    perform harness.espera(format($s$select 1 from public.plataforma_eventos where conta_id = %L and acao = 'preco_conta_mudou'$s$, v ->> 'conta_id'), 2);
  end $x$$q$);
select harness.rodar('planos_site', 'PS07 plano sem preço não trava a conta ativa', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    update public.planos set preco_assento = 0 where id = 'essencial';
    v := harness.cliente('essencial');
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_registrar_pagamento(v ->> 'conta_id', 30, 'pix', current_date, current_date + 30);
    if (select preco_contratado from public.contas where id = v ->> 'conta_id') is not null then raise exception 'travou em 0'; end if;
  end $x$$q$);

-- Limite de empresas ----------------------------------------------------------------------------------
select harness.rodar('planos_site', 'PS08 Essencial recusa a segunda empresa',
  'erro: O plano Essencial permite 1 empresa. Para mais empresas na mesma conta, mude para o plano Profissional.', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('essencial');
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_criar_empresa(v ->> 'conta_id', 'Filial');
  end $x$$q$);
select harness.rodar('planos_site', 'PS09 Profissional aceita várias empresas; voltar ao Essencial com 2 empresas é recusado',
  'erro: A conta tem 2 empresas ativas; o plano Essencial permite 1.', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_criar_empresa(v ->> 'conta_id', 'Filial');
    perform public.plataforma_mudar_plano(v ->> 'conta_id', 'essencial');
  end $x$$q$);

-- Aceite dos termos -----------------------------------------------------------------------------------
select harness.rodar('planos_site', 'PS10 cadastro pelo site sem aceite é recusado',
  'erro: Aceite os Termos de uso e a Política de privacidade para continuar.', null, null,
  $q$select public.cadastrar_conta_site('Sem Aceite', 'sem@site.test', 'Sem SA', null, null, 'hash-47')$q$);
select harness.rodar('planos_site', 'PS11 cadastro com aceite grava versão, data e hora', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := public.cadastrar_conta_site('Com Aceite', 'com@site.test', 'Com SA', null, null, 'hash-48', 'profissional', 14, '1.0');
    perform harness.espera(format($s$select 1 from public.aceites_termos where conta_id = %L and contexto = 'cadastro_site'
                                   and versao = '1.0' and email = 'com@site.test' and aceito_em > now() - interval '1 minute'$s$, v ->> 'conta_id'), 1);
    perform harness.espera(format($s$select 1 from public.contas where id = %L and termos_versao = '1.0' and termos_aceitos_em is not null$s$, v ->> 'conta_id'), 1);
  end $x$$q$);
select harness.rodar('planos_site', 'PS12 "Quero assinar" sem aceite é recusado',
  'erro: Aceite os Termos de uso e a Política de privacidade para assinar.', null, null,
  $q$do $x$ begin
    perform harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform public.pedir_assinatura('assinar');
  end $x$$q$);
select harness.rodar('planos_site', 'PS13 "Quero assinar" com aceite grava o aceite da conta', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform public.pedir_assinatura('assinar', null, '1.0');
    perform harness.espera(format($s$select 1 from public.aceites_termos where conta_id = %L and contexto = 'assinar'
                                   and auth_user_id = '00000000-0000-0000-0000-000000000091' and email = 'dono@cliente.test'$s$, v ->> 'conta_id'), 1);
    if (public.minha_assinatura() ->> 'termos_versao') <> '1.0' or jsonb_array_length(public.minha_assinatura() -> 'planos') <> 2 then
      raise exception 'minha_assinatura sem aceite ou sem os planos';
    end if;
  end $x$$q$);
select harness.rodar('planos_site', 'PS14 ninguém lê a trilha de aceites direto', 'bloqueado', null, 'authenticated',
  $q$select * from public.aceites_termos$q$);

-- Dados do fornecedor ---------------------------------------------------------------------------------
select harness.rodar('planos_site', 'PS15 o dono salva os dados do fornecedor e o visitante lê', 'ok', null, null,
  $q$do $x$ begin
    perform harness.como('00000000-0000-0000-0000-000000000099');
    perform public.plataforma_salvar_fornecedor('{"razao_social":"Nexus Tecnologia Ltda","cnpj":"00.000.000/0001-00","suporte_email":"Suporte@Nexus.test"}');
    perform set_config('request.jwt.claims', '', true);
    set local role anon;
    if (public.fornecedor_publico() ->> 'razao_social') <> 'Nexus Tecnologia Ltda'
       or (public.fornecedor_publico() ->> 'suporte_email') <> 'suporte@nexus.test'
       or (public.fornecedor_publico() ->> 'endereco') is not null then raise exception 'fornecedor: %', public.fornecedor_publico(); end if;
  end $x$$q$);
select harness.rodar('planos_site', 'PS16 visitante não altera os dados do fornecedor', 'bloqueado', null, 'anon',
  $q$select public.plataforma_salvar_fornecedor('{"razao_social":"Invasor"}')$q$);

-- Travas da revisão de usabilidade ---------------------------------------------------------------------
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'
select harness.rodar('planos_site', 'PS17 consultor externo não pede compra para outra pessoa',
  'erro: Consultor externo pede compra só para si mesmo ou para o estoque.', null, null,
  $q$do $x$ begin
    update public.colaboradores set tipo_vinculo = 'externo' where id = 'emp-colab';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    set local role authenticated;
    perform public.solicitar_compra('{"titulo":"Mouse","justificativa":"Uso diário","tipo_pedido":"ti","colaborador_destino_id":"emp-outro"}', '[{"descricao":"Mouse"}]');
  end $x$$q$);
select harness.rodar('planos_site', 'PS18 consultor externo pede para si e para o estoque', 'ok', null, null,
  $q$do $x$ begin
    update public.colaboradores set tipo_vinculo = 'externo' where id = 'emp-colab';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    set local role authenticated;
    perform public.solicitar_compra('{"titulo":"Mouse","justificativa":"Uso diário","tipo_pedido":"ti","colaborador_destino_id":"emp-colab"}', '[{"descricao":"Mouse"}]');
    perform public.solicitar_compra('{"titulo":"Cabo","justificativa":"Estoque","tipo_pedido":"ti"}', '[{"descricao":"Cabo"}]');
  end $x$$q$);
select harness.rodar('planos_site', 'PS19 RH não vê o pedido de admissão feito por outra pessoa', 'ok', null, null,
  $q$do $x$ declare v_id text; begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
    v_id := public.solicitar_compra('{"titulo":"Kit admissão","justificativa":"Nova pessoa","tipo_pedido":"ti","chamado_id":"tkt-3"}', '[{"descricao":"Notebook"}]');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000005","role":"authenticated"}', true);
    if public.posso_ver_pedido(v_id) then raise exception 'RH viu pedido de outra pessoa'; end if;
  end $x$$q$);
select harness.rodar('planos_site', 'PS20 conta interna da plataforma fora dos totais do painel', 'ok', null, null,
  $q$do $x$ declare r jsonb; begin
    perform harness.cliente();
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
    r := public.plataforma_resumo();
    if (r ->> 'empresas')::int <> (select count(*) from public.empresas e join public.contas c on c.id = e.conta_id
                                      where e.situacao = 'ativa' and c.origem <> 'interno') then raise exception 'empresas: %', r ->> 'empresas'; end if;
    if (r ->> 'empresas')::int >= (select count(*) from public.empresas where situacao = 'ativa') then raise exception 'interna contou'; end if;
  end $x$$q$);
