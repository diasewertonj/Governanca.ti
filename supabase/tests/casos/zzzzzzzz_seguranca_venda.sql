\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set admin2 '{"sub":"00000000-0000-0000-0000-000000000021","email":"admin@y.test","role":"authenticated"}'
\set anon '{"role":"anon"}'

-- Seção 46 · segurança para a venda. Roda depois da multiempresa (2 empresas no banco).
insert into storage.buckets (id, name) values ('documentos', 'documentos') on conflict do nothing;
insert into storage.objects (bucket_id, name) values ('documentos', 'emp-0001/sv-nota.pdf');

select harness.rodar('seguranca_venda', 'SV01 sem login não chama mensagem_so_leitura', 'bloqueado', :'anon', 'anon',
  $q$select public.mensagem_so_leitura()$q$);
select harness.rodar('seguranca_venda', 'SV02 sem login não identifica empresa nem lê dados', 'ok', :'anon', 'anon',
  $q$do $x$ begin
    if public.empresa_atual() is not null then raise exception 'anon com empresa'; end if;
    if public.documento_da_empresa('emp-0001/sv-nota.pdf') then raise exception 'anon vê documento'; end if;
    perform harness.espera($s$select 1 from public.ativos$s$, 0);
    perform harness.espera($s$select 1 from public.colaboradores$s$, 0);
  end $x$$q$);
select harness.rodar('seguranca_venda', 'SV03 sem login não lê pagamentos da conta', 'bloqueado', :'anon', 'anon',
  $q$select 1 from public.pagamentos_conta$q$);
select harness.rodar('seguranca_venda', 'SV04a empresa 2 não lê pagamentos da conta direto', 'bloqueado', :'admin2', 'authenticated',
  $q$select 1 from public.pagamentos_conta$q$);
select harness.rodar('seguranca_venda', 'SV04b empresa 2 não lê pedidos de assinatura direto', 'bloqueado', :'admin2', 'authenticated',
  $q$select 1 from public.pedidos_assinatura$q$);
select harness.rodar('seguranca_venda', 'SV04c empresa 2 não lê eventos da plataforma', 'bloqueado', :'admin2', 'authenticated',
  $q$select 1 from public.plataforma_eventos$q$);
select harness.rodar('seguranca_venda', 'SV05 empresa 2 não lê faturas, contratos nem rateios da 1', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.faturas where empresa_id = 'emp-0001'$s$, 0);
    perform harness.espera($s$select 1 from public.contratos where empresa_id = 'emp-0001'$s$, 0);
    perform harness.espera($s$select 1 from public.rateios where empresa_id = 'emp-0001'$s$, 0);
  end $x$$q$);
select harness.rodar('seguranca_venda', 'SV06 empresa 2 não vê arquivo da 1 no Storage', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from storage.objects where name like 'emp-0001/%'$s$, 0);
  end $x$$q$);
select harness.rodar('seguranca_venda', 'SV07 empresa 1 vê o próprio arquivo no Storage', 'ok', :'admin1', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from storage.objects where name = 'emp-0001/sv-nota.pdf'$s$, 1);
  end $x$$q$);
select harness.rodar('seguranca_venda', 'SV08 empresa 2 não apaga arquivo da 1 no Storage', 'ok', :'admin2', 'authenticated',
  $q$do $x$ begin
    perform harness.afeta($s$delete from storage.objects where name = 'emp-0001/sv-nota.pdf'$s$, 0);
  end $x$$q$);
select harness.rodar('seguranca_venda', 'SV09 empresa 2 não lê a assinatura de outra conta pela situação', 'bloqueado', :'admin2', 'authenticated',
  $q$select public.plataforma_conta('conta-0001')$q$);
