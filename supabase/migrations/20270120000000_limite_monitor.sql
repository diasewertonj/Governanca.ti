-- =============================================================================
-- 17/12 · Limite de envios do conector do monitoramento (edge function monitor-receber).
-- Regra do dono: em segurança, risco zero. O endereço é público e não tem login (só a chave),
-- então:
--   * limite por IP e por chave do conector (janela fixa de 1 minuto) -> 429 + Retry-After;
--   * 5 chaves erradas seguidas do mesmo IP (em 15 min) -> IP bloqueado por 30 min;
--   * a chave nunca é guardada: só o sha256 dela.
-- Só a função de servidor (service_role) chama estas funções. Tabela sem acesso pelo app.
-- Reexecutável: create if not exists / create or replace; nenhum DROP de dados.
-- =============================================================================

create table if not exists public.monitor_limite (
  tipo          text        not null check (tipo in ('ip', 'chave', 'ip_falha')),
  alvo          text        not null,  -- IP, ou sha256 (hex) da chave
  janela_inicio timestamptz not null default now(),
  contagem      integer     not null default 0,
  bloqueado_ate timestamptz,
  primary key (tipo, alvo)
);
comment on table public.monitor_limite is
  'Contagem de envios do conector por IP/chave (janela de 1 min) e chaves erradas por IP. Só service_role.';

create index if not exists monitor_limite_janela_idx on public.monitor_limite (janela_inicio);

alter table public.monitor_limite enable row level security;
-- Sem policy: nenhum login do app lê ou grava. Só as funções abaixo (security definer).
revoke all on table public.monitor_limite from public, anon, authenticated;
grant all on table public.monitor_limite to service_role;

-- Soma 1 na janela (zera a janela quando ela passou) e devolve a contagem e o início
create or replace function public.monitor_limite_somar(p_tipo text, p_alvo text, p_janela interval)
returns table (contagem integer, janela_inicio timestamptz)
language sql
security definer
set search_path = ''
as $$
  insert into public.monitor_limite as l (tipo, alvo, janela_inicio, contagem)
  values (p_tipo, p_alvo, now(), 1)
  on conflict (tipo, alvo) do update set
    contagem      = case when l.janela_inicio <= now() - p_janela then 1 else l.contagem + 1 end,
    janela_inicio = case when l.janela_inicio <= now() - p_janela then now() else l.janela_inicio end
  returning l.contagem, l.janela_inicio;
$$;

-- Confere ANTES de ler o envio: IP bloqueado, limite do IP e limite da chave.
-- Devolve {permitido: true} ou {permitido: false, motivo, retry_after (segundos)}.
create or replace function public.monitor_limite_conferir(p_ip text, p_chave text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_janela     constant interval := interval '1 minute';
  c_max_ip     constant integer  := 240;  -- um servidor do MeshCentral pode atender várias empresas
  c_max_chave  constant integer  := 120;  -- uma empresa: retratos + eventos
  v_ip         text := left(coalesce(nullif(btrim(p_ip), ''), 'desconhecido'), 100);
  v_hash       text := encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex');
  v_bloq       timestamptz;
  v_cont       integer;
  v_ini        timestamptz;
begin
  -- Faxina de vez em quando (linhas velhas sem bloqueio ativo)
  if random() < 0.01 then
    delete from public.monitor_limite
     where janela_inicio < now() - interval '1 day'
       and (bloqueado_ate is null or bloqueado_ate < now());
  end if;

  select bloqueado_ate into v_bloq from public.monitor_limite where tipo = 'ip_falha' and alvo = v_ip;
  if v_bloq is not null and v_bloq > now() then
    return jsonb_build_object('permitido', false, 'motivo', 'bloqueado',
                              'retry_after', greatest(1, ceil(extract(epoch from v_bloq - now()))::integer));
  end if;

  select s.contagem, s.janela_inicio into v_cont, v_ini from public.monitor_limite_somar('ip', v_ip, c_janela) s;
  if v_cont > c_max_ip then
    return jsonb_build_object('permitido', false, 'motivo', 'limite',
                              'retry_after', greatest(1, ceil(extract(epoch from v_ini + c_janela - now()))::integer));
  end if;

  select s.contagem, s.janela_inicio into v_cont, v_ini from public.monitor_limite_somar('chave', v_hash, c_janela) s;
  if v_cont > c_max_chave then
    return jsonb_build_object('permitido', false, 'motivo', 'limite',
                              'retry_after', greatest(1, ceil(extract(epoch from v_ini + c_janela - now()))::integer));
  end if;

  return jsonb_build_object('permitido', true);
end;
$$;

-- Chave errada (ou mal formada) vinda deste IP. Na 5ª seguida em 15 min, bloqueia o IP por 30 min.
-- Devolve {bloqueado, retry_after}.
create or replace function public.monitor_limite_falha(p_ip text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_janela   constant interval := interval '15 minutes';
  c_max      constant integer  := 5;
  c_bloqueio constant interval := interval '30 minutes';
  v_ip       text := left(coalesce(nullif(btrim(p_ip), ''), 'desconhecido'), 100);
  v_cont     integer;
begin
  select s.contagem into v_cont from public.monitor_limite_somar('ip_falha', v_ip, c_janela) s;
  if v_cont >= c_max then
    update public.monitor_limite
       set bloqueado_ate = now() + c_bloqueio, contagem = 0, janela_inicio = now()
     where tipo = 'ip_falha' and alvo = v_ip;
    return jsonb_build_object('bloqueado', true, 'retry_after', extract(epoch from c_bloqueio)::integer);
  end if;
  return jsonb_build_object('bloqueado', false);
end;
$$;

-- Chave certa: zera a sequência de erros do IP (não tira um bloqueio já ativo)
create or replace function public.monitor_limite_sucesso(p_ip text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.monitor_limite
     set contagem = 0
   where tipo = 'ip_falha'
     and alvo = left(coalesce(nullif(btrim(p_ip), ''), 'desconhecido'), 100)
     and (bloqueado_ate is null or bloqueado_ate <= now());
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.monitor_limite_somar(text, text, interval)',
    'public.monitor_limite_conferir(text, text)',
    'public.monitor_limite_falha(text)',
    'public.monitor_limite_sucesso(text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
