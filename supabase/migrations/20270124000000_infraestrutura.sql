-- =============================================================================
-- 17/12 · Categoria Infraestrutura (fusão de Rede + Salas e TVs + Impressão)
-- -----------------------------------------------------------------------------
-- O código já lê 'audiovisual'/'impressao' como Infraestrutura (id interno
-- 'rede') antes desta migration; ela só alinha o banco:
-- 1. Remapeia ativos e itens de pedido legados para 'rede' (as regras de
--    categoria continuam aceitando o legado, por compatibilidade).
-- 2. Estoque de acessórios aceita os tipos novos: hub_usb, suporte, hd_externo
--    (sem isto, cadastrar esses tipos falha na regra da tabela).
-- 3. Vigilância sugerida do monitoramento passa a ser pelo TIPO: TV/impressora
--    em Infraestrutura é 'expediente', não 'sempre_ligado' (igual à tela).
--    Vigilância manual continua preservada (coalesce nos chamadores).
-- 4. ativos_contabeis() passa a devolver o tipo do equipamento, para o grupo
--    de depreciação da Infraestrutura ser decidido pelo tipo também no
--    contábil. O código tolera a ausência da coluna antes da migration.
-- Reexecutável; sem DROP de dados.
-- =============================================================================

-- 1. Remapeamento do legado ---------------------------------------------------
-- Empresa por empresa (o histórico de cadastro grava a empresa da sessão)
do $$
declare
  r record;
  v_antes text := current_setting('app.empresa', true);
begin
  for r in
    select distinct a.empresa_id
      from public.ativos a
     where a.categoria in ('audiovisual', 'impressao')
  loop
    perform set_config('app.empresa', r.empresa_id, true);
    update public.ativos a
       set categoria = 'rede'
     where a.empresa_id = r.empresa_id
       and a.categoria in ('audiovisual', 'impressao');
  end loop;
  perform set_config('app.empresa', coalesce(v_antes, ''), true);
end;
$$;

update public.pedido_itens
   set categoria_ativo = 'rede'
 where categoria_ativo in ('audiovisual', 'impressao');

-- Categoria sugerida pelo tipo/nome: salas e impressão agora são Infraestrutura
create or replace function public.categoria_ativo_sugerida(p_categoria text, p_tipo text, p_nome text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_categoria in ('audiovisual', 'impressao') then 'rede'
    when p_categoria not in ('telefonia', 'periferico') then null
    when (coalesce(p_tipo, '') || ' ' || coalesce(p_nome, '')) ~* '(telefone ip|smartphone|celular|iphone)' then null
    when (coalesce(p_tipo, '') || ' ' || coalesce(p_nome, '')) ~* '(roteador|switch|access point|firewall|\mmodem\M|nobreak|\mrack\M|storage|\mnas\M|patch panel|câmera ip|dvr|nvr|controle de acesso|biometria|impressora|multifuncional|scanner|plotter|projetor|\mtv\M|televis|caixa de som|videoconfer|microfone|tela de proje)' then 'rede'
  end;
$$;
revoke all on function public.categoria_ativo_sugerida(text, text, text) from public, anon, authenticated;

-- 2. Tipos novos do estoque de acessórios -------------------------------------
alter table public.estoque_itens drop constraint if exists estoque_itens_tipo_check;
alter table public.estoque_itens add constraint estoque_itens_tipo_check
  check (tipo in ('monitor', 'mouse', 'teclado', 'cabo', 'headset', 'adaptador', 'carregador', 'webcam',
                  'hub_usb', 'suporte', 'hd_externo', 'outro'));

-- 3. Vigilância sugerida pelo tipo (espelho de vigilanciaSugerida no código) --
create or replace function public.monitor_vigilancia_sugerida(p_ativo text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
             when coalesce(a.custom_fields ->> 'tipoEquipamento', '') ~* '^(switch|roteador|access point|firewall|modem|nobreak|storage / nas|câmera ip|dvr/nvr|controle de acesso)' then 'sempre_ligado'
             when coalesce(a.custom_fields ->> 'tipoEquipamento', '') ~* '^(projetor|tv|caixa de som|câmera de videoconferência|kit de videoconferência|microfone|tela de projeção|impressora|multifuncional|scanner|plotter|rack|patch panel)' then 'expediente'
             when a.categoria = 'rede'
                  and a.nome !~* '(projetor|\mtv\M|televis|impressora|multifuncional|scanner|plotter|caixa de som)' then 'sempre_ligado'
             when a.categoria = 'hardware'
                  and (coalesce(a.custom_fields ->> 'tipoEquipamento', '') in ('Servidor', 'Storage / NAS')
                       or a.nome ~* '(servidor|server|\mnas\M)') then 'sempre_ligado'
             when a.categoria in ('impressao', 'audiovisual') or coalesce(a.uso_geral, false) then 'expediente'
             else 'pessoal'
           end
      from public.ativos a where a.id = p_ativo), 'pessoal')
$$;

-- 4. Contábil com o tipo do equipamento ---------------------------------------
drop function if exists public.ativos_contabeis();
create function public.ativos_contabeis()
returns table (id text, tag text, nome text, categoria text, marca text, modelo text, setor_id text, status text,
               fiscal jsonb, grupo_depreciacao text, baixas jsonb, notas jsonb, tipo_equipamento text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.pode_imobilizado() or coalesce(public.meu_papel(), '') in ('ti_admin', 'ti_suporte')) then
    raise exception 'Sem permissão para ver os dados contábeis dos equipamentos' using errcode = '42501';
  end if;
  return query
    select a.id, a.tag, a.nome, a.categoria, a.marca, a.modelo, a.setor_id, a.status,
           jsonb_set(coalesce(a.fiscal, '{}'::jsonb) - 'suporteContato', '{fornecedor}',
                     to_jsonb(coalesce(f.nome, coalesce(a.fiscal, '{}'::jsonb) ->> 'fornecedor', ''))),
           a.grupo_depreciacao,
           coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'dataBaixa', b.data_baixa, 'motivo', b.motivo,
                                                         'destino', b.destino, 'valorVenda', b.valor_venda,
                                                         'criadoEm', b.criado_em, 'estornadaEm', b.estornada_em)
                                      order by b.criado_em)
                       from public.ativo_baixas b where b.ativo_id = a.id), '[]'::jsonb),
           coalesce((select jsonb_agg(jsonb_build_object('nome', x.nome, 'caminho', x.caminho) order by x.criado_em)
                       from public.ativo_anexos x where x.ativo_id = a.id and x.categoria = 'nota_fiscal'), '[]'::jsonb),
           a.custom_fields ->> 'tipoEquipamento'
      from public.ativos a
      left join public.fornecedores f on f.id = a.fornecedor_id
     where a.empresa_id = public.empresa_atual()
     order by a.tag;
end;
$$;
revoke execute on function public.ativos_contabeis() from public, anon;
grant execute on function public.ativos_contabeis() to authenticated;
