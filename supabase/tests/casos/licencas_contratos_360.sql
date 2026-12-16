\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'

-- Licenças e contratos 360: colunas novas e policy do anexo (cada caso é desfeito no fim)
insert into public.fornecedores (id, nome) values ('lc360-forn', 'Fornecedor 360');
insert into public.licencas_software (id, nome, fornecedor, data_renovacao, assentos_totais, valor_mensal, forma_cobranca, colaboradores_ids)
  values ('lc360-lic', 'Licença 360', 'MS', '2027-01-01', 5, 50, 'propria', '[]');

select harness.rodar('lic360', 'L1 licença nasce como assento e aceita dispositivo/ilimitada + anexo', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lc360-lic' and tipo_licenciamento = 'assento'$s$, 1);
    update public.licencas_software
       set tipo_licenciamento = 'dispositivo', anexo_caminho = 'licencas/lc360-lic/contrato.pdf', anexo_nome = 'contrato.pdf'
     where id = 'lc360-lic';
    perform harness.espera($s$select 1 from public.licencas_software where id = 'lc360-lic' and tipo_licenciamento = 'dispositivo' and anexo_nome = 'contrato.pdf'$s$, 1);
  end $x$$q$);
select harness.rodar('lic360', 'L2 tipo de licenciamento fora da lista é recusado', 'erro: check', null, null,
  $q$do $x$ begin
    update public.licencas_software set tipo_licenciamento = 'concorrente' where id = 'lc360-lic';
    exception when check_violation then raise exception 'check';
  end $x$$q$);
select harness.rodar('lic360', 'F1 fornecedor grava endereço e dados de pagamento', 'ok', :'admin', 'authenticated',
  $q$do $x$ begin
    update public.fornecedores
       set endereco = 'Rua A, 100', cidade = 'Ribeirão Preto', uf = 'SP', cep = '14000-000',
           tipo = 'revenda', banco = '001', agencia = '1234', conta = '56789-0', chave_pix = 'forn@x.test'
     where id = 'lc360-forn';
    perform harness.espera($s$select 1 from public.fornecedores where id = 'lc360-forn' and cidade = 'Ribeirão Preto' and chave_pix = 'forn@x.test'$s$, 1);
  end $x$$q$);
select harness.rodar('lic360', 'S1 policy de envio do anexo da licença existe (insert, pasta licencas/)', 'ok', null, null,
  $q$select harness.espera($s$select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
     and policyname = 'documentos_enviar_licencas' and cmd = 'INSERT'$s$, 1)$q$);
select harness.rodar('lic360', 'S2 colaborador não envia anexo de licença', 'bloqueado', :'colab', 'authenticated',
  $q$insert into storage.objects (bucket_id, name) values ('documentos', 'licencas/lc360-lic/x.pdf')$q$);

-- Limpeza
delete from public.licencas_software where id = 'lc360-lic';
delete from public.fornecedores where id = 'lc360-forn';
