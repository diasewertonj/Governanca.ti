-- =============================================================================
-- 23/12 · Código da etiqueta: a mensagem de "código já em uso" só diz qual item quando
-- quem grava pode ver esse item (risco zero).
-- -----------------------------------------------------------------------------
-- O texto do erro do Postgres chega ao navegador. Antes, a recusa trazia tag e nome do outro
-- item mesmo quando o perfil não o enxerga (ex.: a T.I. via a tag e a descrição de um item do
-- imobilizado). Agora a conferência continua nas duas tabelas da empresa (security definer),
-- mas a mensagem só traz "tag · nome" quando o item conflitante é visível para o auth.uid(),
-- pela mesma regra das telas:
--   - equipamentos: public.ativos_visiveis() (T.I. vê todos; RH, Compras e colaborador só os
--     que a função devolve: com a pessoa, uso geral etc.), sempre da empresa atual;
--   - imobilizado: public.pode_imobilizado() (Compras e o dono da conta), na empresa atual.
-- Item que o perfil não vê (ou sem login, ou de outra empresa): só
-- "Este código já está em uso em outro item da empresa."
-- Havendo mais de um item com o código, prefere o que o perfil vê.
-- Mesma normalização e mesma regra de recusa de 20270138000000_codigo_etiqueta.sql;
-- gatilhos e índices continuam os mesmos. Reexecutável; sem DROP de dados.
-- =============================================================================

create or replace function public.conferir_codigo_etiqueta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tag text;
  v_item text;
  v_campo text;
  v_achou boolean := false;
  v_ve_imobilizado boolean;
  r record;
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
  v_tag := ltrim(new.codigo_etiqueta, '#');

  -- Equipamentos com o código (patrimônio, série ou código da etiqueta de outro item)
  for r in
    select a.id,
           a.tag || coalesce(' · ' || nullif(btrim(a.nome), ''), '') as item,
           case
             when ltrim(upper(regexp_replace(coalesce(a.tag, ''), '\s+', '', 'g')), '#') = v_tag then 'o patrimônio'
             when upper(regexp_replace(coalesce(a.serial_number, ''), '\s+', '', 'g')) = new.codigo_etiqueta then 'o número de série'
             else 'o código da etiqueta'
           end as campo
      from public.ativos a
     where a.empresa_id = new.empresa_id
       and (tg_table_name <> 'ativos' or a.id <> new.id)
       and (ltrim(upper(regexp_replace(coalesce(a.tag, ''), '\s+', '', 'g')), '#') = v_tag
            or upper(regexp_replace(coalesce(a.serial_number, ''), '\s+', '', 'g')) = new.codigo_etiqueta
            or a.codigo_etiqueta = new.codigo_etiqueta)
     limit 50
  loop
    v_achou := true;
    if exists (select 1 from public.ativos_visiveis() v where v.id = r.id) then
      v_item := r.item;
      v_campo := r.campo;
      exit;
    end if;
  end loop;

  -- Itens do imobilizado com o código (tag ou código da etiqueta de outro item)
  if v_item is null then
    v_ve_imobilizado := coalesce(public.pode_imobilizado(), false)
                        and new.empresa_id is not distinct from public.empresa_atual();
    for r in
      select i.tag || coalesce(' · ' || nullif(btrim(i.descricao), ''), '') as item,
             case
               when ltrim(upper(regexp_replace(coalesce(i.tag, ''), '\s+', '', 'g')), '#') = v_tag then 'o patrimônio'
               else 'o código da etiqueta'
             end as campo
        from public.imobilizados i
       where i.empresa_id = new.empresa_id
         and (tg_table_name <> 'imobilizados' or i.id <> new.id)
         and (ltrim(upper(regexp_replace(coalesce(i.tag, ''), '\s+', '', 'g')), '#') = v_tag
              or i.codigo_etiqueta = new.codigo_etiqueta)
       limit 1
    loop
      v_achou := true;
      if v_ve_imobilizado then
        v_item := r.item;
        v_campo := r.campo;
      end if;
    end loop;
  end if;

  if v_item is not null then
    raise exception 'Este código de etiqueta já está em outro item: é % de %', v_campo, v_item using errcode = '23505';
  end if;
  if v_achou then
    raise exception 'Este código já está em uso em outro item da empresa.' using errcode = '23505';
  end if;
  return new;
end;
$$;
revoke all on function public.conferir_codigo_etiqueta() from public, anon, authenticated;
