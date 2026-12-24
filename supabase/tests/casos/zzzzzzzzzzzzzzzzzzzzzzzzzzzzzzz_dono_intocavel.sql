-- A5-01 · O responsável pela conta é intocável.
-- harness.cliente: conta com o responsável 00..91; harness.admin2 cria outro administrador (00..92)
-- e um colaborador comum (up-colab).

select harness.rodar('dono_intocavel', 'DI01 outro administrador não limpa a base', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    perform public.limpar_base('APAGAR TUDO');
  end $x$$q$);

select harness.rodar('dono_intocavel', 'DI02 outro administrador não inicia o uso real', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    perform public.iniciar_uso_real('qualquer');
  end $x$$q$);

select harness.rodar('dono_intocavel', 'DI03 outro administrador não apaga o cadastro do responsável',
  'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    delete from public.colaboradores where id = v ->> 'colaborador_id';
  end $x$$q$);

select harness.rodar('dono_intocavel', 'DI04 administrador apaga colaborador comum abaixo dele', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    perform harness.afeta($s$delete from public.colaboradores where id = 'up-colab'$s$, 1);
  end $x$$q$);

select harness.rodar('dono_intocavel', 'DI05 o responsável limpa a base e continua com o cadastro', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform public.limpar_base('APAGAR TUDO');
    perform harness.espera(format($s$select 1 from public.colaboradores where id = %L$s$, v ->> 'colaborador_id'), 1);
    perform harness.espera($s$select 1 from public.colaboradores where id in ('up-adm2', 'up-colab')$s$, 0);
  end $x$$q$);

select harness.rodar('dono_intocavel', 'DI06 outro administrador não troca o e-mail do responsável', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    update public.colaboradores set email = 'outro@cliente.test' where id = v ->> 'colaborador_id';
  end $x$$q$);