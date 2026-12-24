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

-- Terceiro cadastro de administrador, sem login (mesmo nível de quem chama)
create function harness.admin3(p_emp text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '', true);
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
  values ('up-adm3', 'M-ADM3', 'Admin Tres', 'adm3@cliente.test', 'T.I.',
          (select d.id from public.departamentos d where d.empresa_id = p_emp order by d.nome limit 1),
          'ativo', 'ti_admin', current_date, p_emp);
end $f$;

select harness.rodar('dono_intocavel', 'DI07 administrador não troca o e-mail de outro administrador', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.admin3(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    update public.colaboradores set email = 'outro3@cliente.test' where id = 'up-adm3';
  end $x$$q$);

select harness.rodar('dono_intocavel', 'DI08 administrador não apaga outro administrador', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.admin3(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    delete from public.colaboradores where id = 'up-adm3';
  end $x$$q$);

select harness.rodar('dono_intocavel', 'DI09 o responsável troca o e-mail de um administrador', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin3(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    update public.colaboradores set email = 'adm3.novo@cliente.test' where id = 'up-adm3';
    perform harness.espera($s$select 1 from public.colaboradores where id = 'up-adm3' and email = 'adm3.novo@cliente.test'$s$, 1);
  end $x$$q$);

-- Regra de antes (guard_colaborador_status): e-mail de quem já tem login não se troca pelo cadastro,
-- nem pela própria pessoa. A guarda nova não pode ser o que barra aqui.
select harness.rodar('dono_intocavel', 'DI11 o próprio e-mail com login segue a regra antiga',
  'erro: esperado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    begin
      update public.colaboradores set email = 'dono.novo@cliente.test' where id = v ->> 'colaborador_id';
    exception when insufficient_privilege then
      if sqlerrm like 'Esta pessoa já tem login%' then raise exception 'esperado'; end if;
      raise;
    end;
  end $x$$q$);

select harness.rodar('dono_intocavel', 'DI10 uso real do responsável mantém o segundo responsável e o externo, com os logins', 'ok', null, null,
  $q$do $x$ declare v jsonb; r jsonb; e text; nome text; begin
    v := harness.cliente('profissional');
    e := v ->> 'empresa_id';
    perform harness.admin2(e);
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000093', 'colab@cliente.test');
    insert into public.conta_admins (conta_id, auth_user_id) values (v ->> 'conta_id', '00000000-0000-0000-0000-000000000092');
    insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id, tipo_vinculo)
    values ('up-ext', 'M-EXT', 'Prestador', 'prestador@fora.test', 'Consultor',
            (select d.id from public.departamentos d where d.empresa_id = e order by d.nome limit 1),
            'ativo', 'colaborador', current_date, e, 'externo');
    select coalesce(nullif(c.nome_fantasia, ''), c.razao_social) into nome from public.configuracoes_empresa c where c.empresa_id = e;
    perform harness.como('00000000-0000-0000-0000-000000000091');
    r := public.iniciar_uso_real(nome);
    perform harness.espera($s$select 1 from public.colaboradores where id in ('up-adm2', 'up-ext')$s$, 2);
    perform harness.espera($s$select 1 from public.colaboradores where id = 'up-colab'$s$, 0);
    if r -> 'logins' <> '["00000000-0000-0000-0000-000000000093"]'::jsonb then raise exception 'logins: %', r -> 'logins'; end if;
  end $x$$q$);