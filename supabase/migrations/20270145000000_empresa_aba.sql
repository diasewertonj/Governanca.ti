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

create or replace function public.conferir_empresa_da_aba()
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
  v_emp := public.empresa_atual();
  if v_emp is not null and v_emp <> v_aba then
    raise exception 'Você trocou de empresa em outra aba. Recarregue esta página para continuar.' using errcode = '42501';
  end if;
end;
$$;
grant execute on function public.conferir_empresa_da_aba() to anon, authenticated, service_role;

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
  perform public.conferir_empresa_da_aba();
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
  perform public.conferir_empresa_da_aba();
  return null;
end;
$$;

drop trigger if exists aa_empresa_da_aba on public.empresas;
create trigger aa_empresa_da_aba before insert or update on public.empresas
  for each statement execute function public.guardar_empresa_da_aba();
