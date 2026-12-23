-- =============================================================================
-- 23/12 · Escanear etiqueta: código da etiqueta (etiqueta feita em gráfica)
-- -----------------------------------------------------------------------------
-- 1. ativos.codigo_etiqueta e imobilizados.codigo_etiqueta: o código impresso na
--    etiqueta que não foi gerada pelo Nexus (QR ou código de barras de gráfica).
-- 2. Normalizado no banco (sem espaços, maiúsculas; vazio = nulo) e único por empresa
--    entre os equipamentos de T.I. e os itens do imobilizado (o mesmo código não
--    pode abrir dois itens). Índice único parcial em cada tabela + conferência cruzada.
-- 3. Quem grava continua o mesmo de cada tabela (RLS): equipamentos pela T.I.;
--    imobilizado por Compras e o dono da conta. Nada novo de permissão.
-- Reexecutável; sem DROP de dados.
-- =============================================================================

alter table public.ativos add column if not exists codigo_etiqueta text;
alter table public.imobilizados add column if not exists codigo_etiqueta text;

create unique index if not exists uq_ativos_codigo_etiqueta
  on public.ativos (empresa_id, codigo_etiqueta) where codigo_etiqueta is not null;
create unique index if not exists uq_imobilizados_codigo_etiqueta
  on public.imobilizados (empresa_id, codigo_etiqueta) where codigo_etiqueta is not null;

-- Normaliza e confere o código nas duas tabelas da empresa. security definer: a T.I. não lê
-- o imobilizado (e Compras não lê todos os equipamentos), mas o código não pode repetir;
-- a mensagem não diz em qual item está, para não mostrar o que o perfil não vê.
create or replace function public.conferir_codigo_etiqueta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.codigo_etiqueta := nullif(upper(regexp_replace(coalesce(new.codigo_etiqueta, ''), '\s+', '', 'g')), '');
  if new.codigo_etiqueta is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.codigo_etiqueta is not distinct from old.codigo_etiqueta
     and new.empresa_id is not distinct from old.empresa_id then
    return new;
  end if;
  if length(new.codigo_etiqueta) > 120 then
    raise exception 'O código da etiqueta tem no máximo 120 caracteres' using errcode = '23514';
  end if;
  if exists (select 1 from public.ativos a
              where a.empresa_id = new.empresa_id and a.codigo_etiqueta = new.codigo_etiqueta
                and (tg_table_name <> 'ativos' or a.id <> new.id))
     or exists (select 1 from public.imobilizados i
                 where i.empresa_id = new.empresa_id and i.codigo_etiqueta = new.codigo_etiqueta
                   and (tg_table_name <> 'imobilizados' or i.id <> new.id)) then
    raise exception 'Este código de etiqueta já está em outro item desta empresa' using errcode = '23505';
  end if;
  return new;
end;
$$;
revoke all on function public.conferir_codigo_etiqueta() from public, anon, authenticated;

drop trigger if exists trg_ativos_codigo_etiqueta on public.ativos;
create trigger trg_ativos_codigo_etiqueta
  before insert or update of codigo_etiqueta, empresa_id on public.ativos
  for each row execute function public.conferir_codigo_etiqueta();

drop trigger if exists trg_imobilizados_codigo_etiqueta on public.imobilizados;
create trigger trg_imobilizados_codigo_etiqueta
  before insert or update of codigo_etiqueta, empresa_id on public.imobilizados
  for each row execute function public.conferir_codigo_etiqueta();

comment on column public.ativos.codigo_etiqueta is 'Código impresso por gráfica (QR ou barras), se houver; normalizado e único por empresa';
comment on column public.imobilizados.codigo_etiqueta is 'Código impresso por gráfica (QR ou barras), se houver; normalizado e único por empresa';
