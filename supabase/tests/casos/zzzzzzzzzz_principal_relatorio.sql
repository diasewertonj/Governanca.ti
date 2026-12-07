\set admin1 '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab1 '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'

-- 07/12 · Empresa principal e relatório de chamados. Cada cenário é desfeito no fim.

select harness.rodar('principal', 'PR01 a empresa mais antiga da conta é a principal; a nova nasce gerenciada', 'ok', :'admin1', null,
  $q$do $x$ declare v text; begin
    perform harness.espera($s$select 1 from public.empresas_principais() where empresa_id = 'emp-0001'$s$, 1);
    v := public.criar_empresa('Cliente Principal');
    if (select principal from public.empresas where id = v) then raise exception 'empresa nova virou principal'; end if;
    perform harness.espera($s$select 1 from public.empresas e where e.principal and e.conta_id = (select conta_id from public.empresas where id = 'emp-0001')$s$, 1);
  end $x$$q$);
select harness.rodar('principal', 'PR02 colaborador não troca a principal', 'bloqueado', :'colab1', 'authenticated',
  $q$select public.plataforma_definir_principal('emp-0001')$q$);
select harness.rodar('principal', 'PR03 relatório soma as empresas em que sou da T.I.', 'ok', :'admin1', null,
  $q$do $x$ declare v text; begin
    v := public.criar_empresa('Cliente Relatório');
    perform set_config('app.empresa', v, true);
    insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id,
      solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, empresa_id)
    select 'tkt-rel', 'x', 'Teste', 'd', 'suporte', 'Outros', 'media', 'aberto', c.id, c.nome, c.email, c.cargo, '', v
      from public.colaboradores c where c.empresa_id = v limit 1;
    perform harness.espera(format($s$select 1 from public.relatorio_chamados(current_date - 1, current_date) where empresa_id = %L$s$, v), 1);
    perform harness.espera($s$select distinct empresa_id from public.relatorio_chamados(current_date - 400, current_date)$s$,
      (select count(distinct empresa_id) from public.relatorio_chamados(current_date - 400, current_date)));
  end $x$$q$);
select harness.rodar('principal', 'PR04 colaborador não vê chamados no relatório', 'ok', :'colab1', 'authenticated',
  $q$do $x$ begin
    perform harness.espera($s$select 1 from public.relatorio_chamados(current_date - 4000, current_date)$s$, 0);
  end $x$$q$);
