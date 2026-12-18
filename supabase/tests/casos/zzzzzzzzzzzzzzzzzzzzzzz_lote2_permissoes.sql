-- Lote 2 · Frente B · registro de quem mudou perfil/permissões.
-- Cenário com MAIS DE UMA empresa desde o início (principal + gerenciada,
-- harness.pe_cenario): dono na principal, técnico da principal com acesso à
-- gerenciada, administrador e colaborador da gerenciada.
-- Cada cenário roda e desfaz (harness.rodar).

select harness.rodar('lote2_permissoes', 'LP01 mudar role grava antes/depois e quem mudou', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.pe_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000096');
    update public.colaboradores set role = 'compras' where id = 'pe-col';
    perform harness.espera(
      $s$select 1 from public.cadastro_eventos
          where entidade = 'colaboradores' and registro = 'pe-col'
            and antes ->> 'role' = 'colaborador' and depois ->> 'role' = 'compras'
            and por = 'pe-adm' and depois ->> 'autor_nome' = 'Admin Gerenciada'$s$, 1);
    -- reduzir também registra (salva direto na tela, mas fica o registro)
    update public.colaboradores set role = 'colaborador' where id = 'pe-col';
    perform harness.espera(
      $s$select 1 from public.cadastro_eventos
          where entidade = 'colaboradores' and registro = 'pe-col'
            and antes ->> 'role' = 'compras' and depois ->> 'role' = 'colaborador' and por = 'pe-adm'$s$, 1);
  end $x$$q$);

select harness.rodar('lote2_permissoes', 'LP02 conceder acesso na gerenciada registra na empresa alvo, sem duplicar', 'ok', null, null,
  $q$do $x$ declare v jsonb; v_ext text; n int; begin
    v := harness.pe_cenario();
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform public.conceder_acesso('pe-tec', v ->> 'e2', 'compras');
    select c.id into v_ext from public.colaboradores c
     where c.empresa_id = v ->> 'e2' and lower(c.email) = 'tec@cliente.test';
    -- um evento só (cadastro espelho + vínculo sincronizado não duplicam)
    perform harness.espera(format(
      $s$select 1 from public.cadastro_eventos
          where entidade = 'colaboradores' and registro = %L and empresa_id = %L
            and depois ->> 'role' = 'compras' and depois ->> 'autor_nome' = 'Dono Cliente'$s$, v_ext, v ->> 'e2'), 1);
    select count(*) into n from public.cadastro_eventos
     where entidade = 'colaboradores' and registro = v_ext and empresa_id = v ->> 'e2'
       and (depois ->> 'role' = 'compras' or depois ->> 'papel_empresa' = 'compras');
    if n <> 1 then raise exception 'esperava 1 evento, obteve %', n; end if;
  end $x$$q$);

select harness.rodar('lote2_permissoes', 'LP03 remover acesso registra a perda da permissão na empresa', 'ok', null, null,
  $q$do $x$ declare v jsonb; v_ext text; begin
    v := harness.pe_cenario();
    select c.id into v_ext from public.colaboradores c
     where c.empresa_id = v ->> 'e2' and lower(c.email) = 'tec@cliente.test';
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform public.remover_acesso('pe-tec', v ->> 'e2');
    perform harness.espera(format(
      $s$select 1 from public.cadastro_eventos
          where entidade = 'colaboradores' and registro = %L and empresa_id = %L
            and antes ->> 'papel_empresa' = 'ti_suporte' and depois -> 'papel_empresa' = 'null'::jsonb
            and depois ->> 'empresa' = 'Gerenciada' and depois ->> 'autor_nome' = 'Dono Cliente'$s$, v_ext, v ->> 'e2'), 1);
  end $x$$q$);

select harness.rodar('lote2_permissoes', 'LP04 conceder de novo com o mesmo papel registra (sem mudança de role)', 'ok', null, null,
  $q$do $x$ declare v jsonb; v_ext text; n int; begin
    v := harness.pe_cenario();
    select c.id into v_ext from public.colaboradores c
     where c.empresa_id = v ->> 'e2' and lower(c.email) = 'tec@cliente.test';
    perform harness.como('00000000-0000-0000-0000-000000000091');
    perform public.remover_acesso('pe-tec', v ->> 'e2');
    select count(*) into n from public.cadastro_eventos
     where entidade = 'colaboradores' and registro = v_ext and empresa_id = v ->> 'e2'
       and antes -> 'papel_empresa' = 'null'::jsonb and depois ->> 'papel_empresa' = 'ti_suporte';
    perform public.conceder_acesso('pe-tec', v ->> 'e2', 'ti_suporte');
    perform harness.espera(format(
      $s$select 1 from public.cadastro_eventos
          where entidade = 'colaboradores' and registro = %L and empresa_id = %L
            and antes -> 'papel_empresa' = 'null'::jsonb and depois ->> 'papel_empresa' = 'ti_suporte'$s$, v_ext, v ->> 'e2'), n + 1);
  end $x$$q$);

select harness.rodar('lote2_permissoes', 'LP05 responsável pela conta: entrar e sair registram quem mudou', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.pe_cenario();
    -- técnico vira ti_admin na principal e depois responsável pela conta
    perform harness.como('00000000-0000-0000-0000-000000000091');
    update public.colaboradores set role = 'ti_admin' where id = 'pe-tec';
    perform public.definir_admin_conta('pe-tec', true);
    perform harness.espera(
      $s$select 1 from public.cadastro_eventos
          where entidade = 'colaboradores' and registro = 'pe-tec'
            and depois ->> 'responsavel_conta' = 'true'$s$, 1);
    perform public.definir_admin_conta('pe-tec', false);
    perform harness.espera(
      $s$select 1 from public.cadastro_eventos
          where entidade = 'colaboradores' and registro = 'pe-tec'
            and antes ->> 'responsavel_conta' = 'true' and depois ->> 'responsavel_conta' = 'false'$s$, 1);
  end $x$$q$);

select harness.rodar('lote2_permissoes', 'LP06 mudança fora de sessão registra sem autor (sistema), sem quebrar', 'ok', null, null,
  $q$do $x$ declare v jsonb; begin
    v := harness.pe_cenario();
    perform set_config('request.jwt.claims', '', true);
    update public.colaboradores set role = 'rh' where id = 'pe-col';
    perform harness.espera(
      $s$select 1 from public.cadastro_eventos
          where entidade = 'colaboradores' and registro = 'pe-col'
            and depois ->> 'role' = 'rh' and por is null$s$, 1);
  end $x$$q$);
