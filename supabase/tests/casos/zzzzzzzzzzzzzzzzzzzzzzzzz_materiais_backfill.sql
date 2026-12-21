-- Backfill dos vínculos derivados (20270129000000): lê só as marks de link
-- do conteúdo. Href interno cria a linha que falta (com a exibição guardada);
-- link externo e texto solto mencionando "nexus:..." não criam vínculo;
-- rodar de novo não duplica.
insert into public.materiais_apoio (id, empresa_id, titulo, categoria, autor_id, publicado, audiencia, conteudo) values
  ('mat-backfill', (select id from public.empresas limit 1), 'Backfill de vínculos', 'Equipamentos',
   '00000000-0000-0000-0000-000000000001', true, 'empresa',
   '{"type":"doc","content":[{"type":"paragraph","content":[
     {"type":"text","text":"T.I0001 · Notebook","marks":[{"type":"link","attrs":{"href":"nexus:equipamento:ast-1","exibicao":"pilula"}}]},
     {"type":"text","text":" de novo ","marks":[{"type":"link","attrs":{"href":"nexus:equipamento:ast-1","exibicao":"pilula"}}]},
     {"type":"text","text":"Ana","marks":[{"type":"link","attrs":{"href":"nexus:colaborador:emp-9","exibicao":"simples"}}]},
     {"type":"text","text":"guia","marks":[{"type":"link","attrs":{"href":"https://exemplo.com/guia","exibicao":"pilula"}}]},
     {"type":"text","text":" texto solto nexus:equipamento:ast-999 sem mark não é vínculo"}
   ]}]}'::jsonb);

select public.backfill_materiais_vinculos();
select public.backfill_materiais_vinculos();

do $$
begin
  if (select count(*) from public.materiais_vinculos where material_id = 'mat-backfill') <> 2 then
    raise exception 'backfill deveria criar 2 vínculos (equipamento e colaborador), criou %',
      (select count(*) from public.materiais_vinculos where material_id = 'mat-backfill');
  end if;
  if not exists (select 1 from public.materiais_vinculos
                  where material_id = 'mat-backfill' and tipo = 'equipamento'
                    and alvo_id = 'ast-1' and exibicao = 'pilula') then
    raise exception 'backfill não criou o vínculo de equipamento em pílula';
  end if;
  if not exists (select 1 from public.materiais_vinculos
                  where material_id = 'mat-backfill' and tipo = 'colaborador'
                    and alvo_id = 'emp-9' and exibicao = 'simples') then
    raise exception 'backfill não preservou o vínculo de colaborador como simples';
  end if;
  if exists (select 1 from public.materiais_vinculos
              where material_id = 'mat-backfill' and (tipo = 'link' or alvo_id = 'ast-999')) then
    raise exception 'backfill inventou vínculo de link externo ou de texto solto';
  end if;
end $$;

delete from public.materiais_vinculos where material_id = 'mat-backfill';
delete from public.materiais_apoio where id = 'mat-backfill';
