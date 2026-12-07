-- =============================================================================
-- 07/12 · Categorias novas de equipamento: rede, audiovisual e impressao
-- -----------------------------------------------------------------------------
-- 1. ativos.categoria e pedido_itens.categoria_ativo aceitam 'rede' (switch, roteador,
--    access point, firewall, nobreak, rack, storage), 'audiovisual' (projetor, TV, caixa
--    de som, videoconferência) e 'impressao' (impressora, multifuncional, scanner).
-- 2. Reclassifica o que já existe pelo tipo/nome: equipamento de rede que estava em
--    "telefonia" e impressora/projetor/TV que estavam em "periferico". Celular, telefone IP,
--    monitor, mouse etc. ficam como estão. uso_geral e custódia não mudam.
-- Reexecutável; sem DROP de dados (só troca das regras de categoria).
-- =============================================================================

alter table public.ativos drop constraint if exists ativos_categoria_check;
alter table public.ativos add constraint ativos_categoria_check
  check (categoria = any (array['hardware', 'software', 'periferico', 'telefonia', 'rede', 'audiovisual', 'impressao']));

alter table public.pedido_itens drop constraint if exists pedido_itens_categoria_ativo_check;
alter table public.pedido_itens add constraint pedido_itens_categoria_ativo_check
  check (categoria_ativo is null or categoria_ativo = any (array['hardware', 'periferico', 'telefonia', 'rede', 'audiovisual', 'impressao']));

-- Categoria nova pelo tipo + nome (null = fica como está)
create or replace function public.categoria_ativo_sugerida(p_categoria text, p_tipo text, p_nome text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_categoria not in ('telefonia', 'periferico') then null
    when (coalesce(p_tipo, '') || ' ' || coalesce(p_nome, '')) ~* '(telefone ip|smartphone|celular|iphone)' then null
    when (coalesce(p_tipo, '') || ' ' || coalesce(p_nome, '')) ~* '(roteador|switch|access point|firewall|\mmodem\M|nobreak|\mrack\M|storage|\mnas\M|patch panel)' then 'rede'
    when p_categoria = 'periferico' and (coalesce(p_tipo, '') || ' ' || coalesce(p_nome, '')) ~* '(impressora|multifuncional|scanner|plotter)' then 'impressao'
    when p_categoria = 'periferico' and (coalesce(p_tipo, '') || ' ' || coalesce(p_nome, '')) ~* '(projetor|\mtv\M|televis|caixa de som|videoconfer|microfone|tela de proje)' then 'audiovisual'
  end;
$$;
revoke all on function public.categoria_ativo_sugerida(text, text, text) from public, anon, authenticated;

-- Reclassificação: empresa por empresa (o histórico de cadastro grava a empresa da sessão)
do $$
declare
  r record;
  v_antes text := current_setting('app.empresa', true);
begin
  for r in
    select distinct a.empresa_id
      from public.ativos a
     where public.categoria_ativo_sugerida(a.categoria, a.custom_fields ->> 'tipoEquipamento', a.nome) is not null
  loop
    perform set_config('app.empresa', r.empresa_id, true);
    update public.ativos a
       set categoria = public.categoria_ativo_sugerida(a.categoria, a.custom_fields ->> 'tipoEquipamento', a.nome)
     where a.empresa_id = r.empresa_id
       and public.categoria_ativo_sugerida(a.categoria, a.custom_fields ->> 'tipoEquipamento', a.nome) is not null;
  end loop;
  perform set_config('app.empresa', coalesce(v_antes, ''), true);
end;
$$;
