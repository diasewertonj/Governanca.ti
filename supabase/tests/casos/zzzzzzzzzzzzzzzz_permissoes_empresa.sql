-- 09/12 · Permissões por empresa: só a principal dá e muda o perfil de quem vem dela.
-- harness.cliente: conta com o dono 00..91 na principal; harness.pe_cenario cria a gerenciada,
-- um técnico da principal com login (00..95), o administrador da gerenciada (00..96) e um colaborador dela.

create function harness.pe_cenario() returns jsonb
language plpgsql as $f$
declare v jsonb; e2 text;
begin
  v := harness.cliente('profissional');
  perform harness.como('00000000-0000-0000-0000-000000000099');
  e2 := public.plataforma_criar_empresa(v ->> 'conta_id', 'Gerenciada');
  perform set_config('request.jwt.claims', '', true);
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000095', 'tec@cliente.test');
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000096', 'adm@gerenciada.test');
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id, auth_user_id)
  values ('pe-tec', 'M-TEC', 'Técnico', 'tec@cliente.test', 'T.I.',
          (select d.id from public.departamentos d where d.empresa_id = v ->> 'empresa_id' order by d.nome limit 1),
          'ativo', 'ti_suporte', current_date, v ->> 'empresa_id', '00000000-0000-0000-0000-000000000095');
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id, auth_user_id)
  values ('pe-adm', 'M-ADM', 'Admin Gerenciada', 'adm@gerenciada.test', 'T.I.',
          (select d.id from public.departamentos d where d.empresa_id = e2 order by d.nome limit 1),
          'ativo', 'ti_admin', current_date, e2, '00000000-0000-0000-0000-000000000096');
  insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, empresa_id)
  values ('pe-col', 'M-COL', 'Colab Gerenciada', 'col@gerenciada.test', 'Analista',
          (select d.id from public.departamentos d where d.empresa_id = e2 order by d.nome limit 1),
          'ativo', 'colaborador', current_date, e2);
  -- o dono, na principal, dá acesso ao técnico na gerenciada
  perform harness.como('00000000-0000-0000-0000-000000000091');
  perform public.conceder_acesso('pe-tec', e2, 'ti_suporte');
  return v || jsonb_build_object('e2', e2);
end $f$;

select harness.rodar('permissoes_empresa', 'PE01 administrador da gerenciada não muda o perfil de quem vem da principal', 'ok', null, null,
  $q$do $x$ declare v jsonb; ok boolean := false; begin
    v := harness.pe_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000096');
    begin
      update public.colaboradores set role = 'colaborador'
       where empresa_id = v ->> 'e2' and lower(email) = 'tec@cliente.test';
    exception when insufficient_privilege then
      if sqlerrm <> 'O perfil desta pessoa é definido pela empresa principal.' then raise; end if;
      ok := true;
    end;
    if not ok then raise exception 'deveria recusar'; end if;
    -- as pessoas da própria gerenciada seguem com o administrador dela
    update public.colaboradores set role = 'compras' where id = 'pe-col';
    perform harness.espera($s$select 1 from public.colaboradores where id = 'pe-col' and role = 'compras'$s$, 1);
  end $x$$q$);

select harness.rodar('permissoes_empresa', 'PE02 o responsável, na principal, muda o perfil pela conceder_acesso', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.pe_cenario();
    perform public.conceder_acesso('pe-tec', v ->> 'e2', 'compras');
    perform harness.espera(format($s$select 1 from public.colaboradores where empresa_id = %L and lower(email) = 'tec@cliente.test'
      and role = 'compras' and tipo_vinculo = 'externo'$s$, v ->> 'e2'), 1);
    perform harness.espera(format($s$select 1 from public.vinculos where empresa_id = %L and papel = 'compras'
      and auth_user_id = '00000000-0000-0000-0000-000000000095'$s$, v ->> 'e2'), 1);
  end $x$$q$);

select harness.rodar('permissoes_empresa', 'PE03 conceder_acesso com a gerenciada como empresa atual é recusado', 'ok', null, null,
  $q$do $x$ declare v jsonb; ok boolean := false; begin
    v := harness.pe_cenario();
    perform public.trocar_empresa(v ->> 'e2');
    if public.empresa_atual() is distinct from (v ->> 'e2') then raise exception 'não entrou na gerenciada'; end if;
    begin
      perform public.conceder_acesso((select c.id from public.colaboradores c
                                       where c.empresa_id = v ->> 'e2' and lower(c.email) = 'tec@cliente.test'),
                                     v ->> 'e2', 'ti_admin');
    exception when insufficient_privilege then
      if sqlerrm <> 'As permissões por empresa são dadas na empresa principal.' then raise; end if;
      ok := true;
    end;
    if not ok then raise exception 'deveria recusar'; end if;
  end $x$$q$);

select harness.rodar('permissoes_empresa', 'PE04 remover_acesso com a gerenciada como empresa atual é recusado', 'bloqueado', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.pe_cenario();
    perform public.trocar_empresa(v ->> 'e2');
    perform public.remover_acesso((select c.id from public.colaboradores c
                                    where c.empresa_id = v ->> 'e2' and lower(c.email) = 'tec@cliente.test'),
                                  v ->> 'e2');
  end $x$$q$);

select harness.rodar('permissoes_empresa', 'PE05 na principal, remover e conceder de novo seguem funcionando', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.pe_cenario();
    perform public.remover_acesso('pe-tec', v ->> 'e2');
    perform harness.espera(format($s$select 1 from public.acessos_da_pessoa('pe-tec') where empresa_id = %L$s$, v ->> 'e2'), 0);
    perform public.conceder_acesso('pe-tec', v ->> 'e2', 'rh');
    perform harness.espera(format($s$select 1 from public.acessos_da_pessoa('pe-tec') where empresa_id = %L and papel = 'rh' and not propria$s$, v ->> 'e2'), 1);
  end $x$$q$);
