\set sup1 '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'

-- 08/12 · Usuários e perfis: hierarquia (dono > administrador > suporte > compras/RH > colaborador),
-- senha provisória protegida e acesso a outra empresa como prestador (externo).
-- harness.cliente: conta com o dono 00..91; harness.admin2 cria outro administrador (00..92) na empresa.

create function harness.admin2(p_emp text, p_papel text default 'ti_admin') returns text
language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '', true);
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000092', 'adm2@cliente.test');
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
  values ('up-adm2', 'M-ADM2', 'Admin Dois', 'adm2@cliente.test', 'T.I.',
          (select d.id from public.departamentos d where d.empresa_id = p_emp order by d.nome limit 1),
          'ativo', p_papel, current_date, p_emp);
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
  values ('up-colab', 'M-COL', 'Colab Um', 'colab@cliente.test', 'Analista',
          (select d.id from public.departamentos d where d.empresa_id = p_emp order by d.nome limit 1),
          'ativo', 'colaborador', current_date, p_emp);
  return 'up-adm2';
end $f$;

select harness.rodar('usuarios_perfis', 'UP01 administrador não gera senha do dono da conta', 'ok', null, null,
  $q$do $x$ declare v jsonb; m text; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    m := public.motivo_sem_senha(v ->> 'colaborador_id');
    if m is null or m not like 'O dono da conta%' then raise exception 'motivo: %', m; end if;
    if public.motivo_sem_senha('up-colab', 'criar') is not null then raise exception 'deveria criar acesso do colaborador'; end if;
  end $x$$q$);

select harness.rodar('usuarios_perfis', 'UP02 administrador não muda o perfil de outro administrador',
  'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    update public.colaboradores set role = 'colaborador' where id = v ->> 'colaborador_id';
  end $x$$q$);

select harness.rodar('usuarios_perfis', 'UP03 o dono muda o perfil de um administrador', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    update public.colaboradores set role = 'ti_suporte' where id = 'up-adm2';
    perform harness.espera($s$select 1 from public.colaboradores where id = 'up-adm2' and role = 'ti_suporte'$s$, 1);
  end $x$$q$);

select harness.rodar('usuarios_perfis', 'UP04 administrador não promove ninguém a administrador',
  'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    update public.colaboradores set role = 'ti_admin' where id = 'up-colab';
  end $x$$q$);

select harness.rodar('usuarios_perfis', 'UP05 administrador não desliga outro administrador',
  'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id', 'ti_suporte');
    perform harness.como('00000000-0000-0000-0000-000000000091');
    update public.colaboradores set role = 'ti_admin' where id = 'up-adm2';
    perform set_config('request.jwt.claims', '', true);
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000093', 'adm3@cliente.test');
    insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
    values ('up-adm3', 'M-ADM3', 'Admin Tres', 'adm3@cliente.test', 'T.I.',
            (select d.id from public.departamentos d where d.empresa_id = v ->> 'empresa_id' order by d.nome limit 1),
            'ativo', 'ti_admin', current_date, v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    update public.colaboradores set status = 'desligado' where id = 'up-adm3';
  end $x$$q$);

select harness.rodar('usuarios_perfis', 'UP06 suporte não gera senha do administrador', 'ok', :'sup1', null,
  $q$do $x$ declare m text; begin
    m := public.motivo_sem_senha((select c.id from public.colaboradores c
                                   where c.auth_user_id = '00000000-0000-0000-0000-000000000001'));
    if m is null then raise exception 'deveria recusar'; end if;
  end $x$$q$);

select harness.rodar('usuarios_perfis', 'UP07 acesso a outra empresa é prestador: fora de Colaboradores e dos assentos; senha só pelo Esqueci', 'ok', null, null,
  $q$do $x$ declare v jsonb; e2 text; m text; begin
    v := harness.cliente('profissional');
    perform harness.como('00000000-0000-0000-0000-000000000099');
    e2 := public.plataforma_criar_empresa(v ->> 'conta_id', 'Cliente Gerenciado');
    perform set_config('request.jwt.claims', '', true);
    perform harness.espera(format($s$select 1 from public.colaboradores where empresa_id = %L and tipo_vinculo = 'externo'$s$, e2), 1);
    perform harness.espera(format($s$select 1 from public.assentos_por_empresa(%L) where empresa_id = %L and assentos = 0$s$, v ->> 'conta_id', e2), 1);
    perform harness.como('00000000-0000-0000-0000-000000000091');
    m := public.motivo_sem_senha(v ->> 'colaborador_id');
    if m is null then raise exception 'deveria recusar a senha do dono'; end if;
  end $x$$q$);

select harness.rodar('usuarios_perfis', 'UP08 lista de usuários marca o dono e o que dá para fazer', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform harness.como('00000000-0000-0000-0000-000000000092');
    perform harness.espera(format($s$select 1 from public.usuarios_da_empresa() where colaborador_id = %L and eh_dono and not pode_alterar$s$, v ->> 'colaborador_id'), 1);
    perform harness.espera($s$select 1 from public.usuarios_da_empresa() where colaborador_id = 'up-colab' and pode_alterar$s$, 1);
  end $x$$q$);

select harness.rodar('usuarios_perfis', 'UP09 colaborador não lista os usuários', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.cliente('profissional');
    perform harness.admin2(v ->> 'empresa_id');
    perform set_config('request.jwt.claims', '', true);
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000094', 'colab@cliente.test');
    update public.colaboradores set auth_user_id = '00000000-0000-0000-0000-000000000094' where id = 'up-colab';
    perform harness.como('00000000-0000-0000-0000-000000000094');
    perform * from public.usuarios_da_empresa();
  end $x$$q$);
