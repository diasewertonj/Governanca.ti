-- =============================================================================
-- Material de apoio · exemplo para conferir a tela (NÃO é migração).
-- Rodar só depois da migração 20270104000000_materiais_apoio.sql.
-- Cria um material publicado, com título, texto, lista, passos numerados e um
-- link externo. Autor: o primeiro responsável de T.I. ativo com login.
-- Idempotente: rodar de novo não duplica.
-- =============================================================================

insert into public.materiais_apoio (id, empresa_id, titulo, categoria, conteudo, autor_id, publicado)
select
  'mat-exemplo-notebook',
  e.id,
  'Como cadastrar um notebook novo',
  'Equipamentos',
  $json${
    "type": "doc",
    "content": [
      {"type": "paragraph", "content": [{"type": "text", "text": "Este passo a passo mostra como registrar um notebook que chegou da compra. Tenha a nota fiscal em mãos antes de começar."}]},
      {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Antes de começar"}]},
      {"type": "bulletList", "content": [
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Nota fiscal e pedido aprovado"}]}]},
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Etiqueta de patrimônio na base do equipamento"}]}]}
      ]},
      {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Passo a passo"}]},
      {"type": "orderedList", "content": [
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Abra Equipamentos, depois Novo, e informe o número de patrimônio."}]}]},
        {"type": "listItem", "content": [{"type": "paragraph", "content": [
          {"type": "text", "text": "Confira o modelo com o pedido. Dúvidas sobre garantia: "},
          {"type": "text", "text": "Portal de suporte", "marks": [{"type": "link", "attrs": {"href": "https://example.com/suporte", "exibicao": "pilula", "target": "_blank", "rel": "noopener noreferrer"}}]},
          {"type": "text", "text": "."}
        ]}]},
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Vincule o responsável pelo uso e salve."}]}]}
      ]}
    ]
  }$json$::jsonb,
  l.auth_user_id,
  true
from (select id from public.empresas order by id limit 1) e
cross join (
  select auth_user_id from public.colaboradores
  where role = 'ti_admin' and status = 'ativo' and auth_user_id is not null
  order by matricula limit 1
) l
on conflict (id) do nothing;

-- Vínculo do link externo do exemplo (para aparecer em "Vinculado a")
insert into public.materiais_vinculos (id, material_id, empresa_id, tipo, url, rotulo, exibicao)
select 'vin-exemplo-notebook-suporte', m.id, m.empresa_id, 'link', 'https://example.com/suporte', 'Portal de suporte', 'pilula'
from public.materiais_apoio m
where m.id = 'mat-exemplo-notebook'
on conflict (id) do nothing;
