-- =============================================================================
-- A5-02 · A empresa da aba, conferida no banco
-- -----------------------------------------------------------------------------
-- A "empresa atual" é uma só por login. O app passa a mandar em cada requisição
-- o cabeçalho x-nexus-empresa (a empresa que aquela aba mostra). Quando ele vem
-- e diverge de empresa_atual(), nada é gravado, nem por função com privilégio.
-- Sem cabeçalho (edge functions, conta de serviço, agente, testes) e nas rotinas
-- do sistema (sem login) tudo continua como antes.
-- Reexecutável; não apaga nada.
-- =============================================================================

-- p_emp: empresa atual já calculada por quem chama (evita calcular duas vezes por linha)
create or replace function public.conferir_empresa_da_aba(p_emp text default null)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_aba text := nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-nexus-empresa', '');
  v_emp text;
begin
  if v_aba is null or auth.uid() is null then
    return;
  end if;
  v_emp := coalesce(p_emp, public.empresa_atual());
  if v_emp is not null and v_emp <> v_aba then
    raise exception 'A empresa ativa deste login mudou (em outra aba ou por um administrador). Recarregue esta página para continuar.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.conferir_empresa_da_aba(text) from public, anon;
grant execute on function public.conferir_empresa_da_aba(text) to authenticated, service_role;

-- Guarda de linha (definição de 20261221000000 + a conferência da aba): vale para
-- toda tabela por empresa, inclusive nas gravações feitas dentro de funções
create or replace function public.guardar_empresa_linha()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_emp text := public.empresa_atual();
begin
  -- Sistema sem empresa definida (SQL do dono com várias empresas, service_role): segue
  if v_emp is null and auth.uid() is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  -- anon não executa a conferência (e não tem aba de empresa)
  if auth.uid() is not null then
    perform public.conferir_empresa_da_aba(v_emp);
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.empresa_id is distinct from v_emp then
    raise exception 'Registro de outra empresa.' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' and new.empresa_id is distinct from v_emp then
    raise exception 'Registro de outra empresa.' using errcode = '42501';
  end if;
  if auth.uid() is not null and not public.conta_pode_gravar(v_emp) then
    raise exception '%', public.mensagem_so_leitura();
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- Assinatura e dados da conta: a conta sai da empresa atual e as tabelas não têm a
-- guarda de linha (definição de 20261226000000 + a conferência da aba)
create or replace function public.exigir_responsavel()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text;
begin
  perform public.conferir_empresa_da_aba();
  v := public.conta_do_responsavel();
  if v is null then
    raise exception 'Só o responsável pela conta vê e altera a assinatura.' using errcode = '42501';
  end if;
  return v;
end;
$$;

-- criar_empresa também tira a conta da empresa atual: conferido na própria tabela
create or replace function public.guardar_empresa_da_aba()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform public.conferir_empresa_da_aba();
  end if;
  return null;
end;
$$;
revoke all on function public.guardar_empresa_da_aba() from public, anon, authenticated;

drop trigger if exists aa_empresa_da_aba on public.empresas;
create trigger aa_empresa_da_aba before insert or update on public.empresas
  for each statement execute function public.guardar_empresa_da_aba();

-- Apaga dados: confere a aba antes de tudo (definição de 20270141000000 + essa linha)
create or replace function public.iniciar_uso_real(p_confirmacao text, p_apagar_estrutura boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_eu     text := public.meu_colaborador_id();
  v_nomes  text[];
  v_logins text[];
  v_antes  jsonb;
begin
  perform public.conferir_empresa_da_aba();
  if coalesce(public.meu_papel(), '') <> 'ti_admin' or public.meu_nivel() < 5 or v_eu is null then
    raise exception 'Apenas o responsável pela conta inicia o uso real.' using errcode = '42501';
  end if;
  select array_remove(array[lower(btrim(coalesce(e.nome_fantasia, ''))), lower(btrim(coalesce(e.razao_social, '')))], '')
    into v_nomes from public.configuracoes_empresa e where e.empresa_id = (select public.empresa_atual()) limit 1;
  if coalesce(array_length(v_nomes, 1), 0) = 0 then
    raise exception 'Preencha o nome da empresa em Configurações antes de iniciar o uso real.' using errcode = '23514';
  end if;
  if lower(btrim(coalesce(p_confirmacao, ''))) <> all (v_nomes) then
    raise exception 'Confirmação inválida: digite o nome da empresa como está em Configurações.' using errcode = '23514';
  end if;

  select coalesce(jsonb_object_agg(x.item, x.quantidade), '{}'::jsonb) into v_antes from public.previa_uso_real() x where x.grupo <> 'fica';
  select coalesce(array_agg(c.auth_user_id::text), '{}') into v_logins
    from public.colaboradores c where c.empresa_id = (select public.empresa_atual()) and c.auth_user_id is not null and c.id is distinct from v_eu
      and not public.preservar_na_limpeza(c.id)
      and not exists (select 1 from public.vinculos x where x.auth_user_id = c.auth_user_id and x.empresa_id <> c.empresa_id)
      and not exists (select 1 from public.conta_admins a where a.auth_user_id = c.auth_user_id)
      and not exists (select 1 from public.plataforma_admins p where p.auth_user_id = c.auth_user_id);

  -- O que a limpeza antiga deixava para trás
  perform set_config('app.uso_real', 'sim', true);
  delete from public.ativo_baixas where empresa_id = (select public.empresa_atual()) and true;
  delete from public.recebimentos where empresa_id = (select public.empresa_atual()) and true;
  delete from public.rateios where empresa_id = (select public.empresa_atual()) and true;
  delete from public.imobilizado_fechamentos where empresa_id = (select public.empresa_atual()) and true;
  perform set_config('app.uso_real', '', true);

  -- O resto, pela limpeza já testada (mantém quem executa, responsáveis e externos)
  perform public.limpar_base('APAGAR TUDO', null);

  if p_apagar_estrutura then
    update public.colaboradores set setor_id = null where empresa_id = (select public.empresa_atual()) and setor_id is not null;
    delete from public.departamentos where empresa_id = (select public.empresa_atual()) and true;
    delete from public.unidades where empresa_id = (select public.empresa_atual()) and true;
  end if;

  insert into public.cadastro_eventos (entidade, registro, acao, antes, depois, por)
  values ('sistema', 'uso_real', 'alterado', v_antes,
          jsonb_build_object('iniciado_em', now(), 'estrutura_apagada', p_apagar_estrutura), v_eu);

  return jsonb_build_object('logins', to_jsonb(v_logins), 'empresa', public.empresa_atual());
end;
$function$;
revoke all on function public.iniciar_uso_real(text, boolean) from public, anon;
grant execute on function public.iniciar_uso_real(text, boolean) to authenticated;
