-- Lote 1 (decisão 5): fatura de licença coberta por contrato — qualquer tipo.
--
-- Antes, validar_fatura_licenca só bloqueava fatura própria de licença
-- quando o contrato que a cobre era do tipo 'licenciamento'. Licença com
-- item ligado a contrato de outro tipo gerava as duas faturas (a do
-- contrato e a própria, inclusive pela geração automática), e a lista de
-- Gastos mostrava as duas — a dupla contagem do antivírus (licença +
-- contrato de R$ 24 na mesma competência). O livro já deduplicava o total
-- quando o item estava ligado; agora o banco nem gera a segunda.
--
-- Regra nova: se a licença tem item ligado a contrato vigente na
-- competência (qualquer tipo), a fatura é do contrato. Fatura adicional
-- (multa/ajuste, origem_geracao = 'adicional') continua permitida, como
-- no livro. Reexecutável: só recria a função do trigger existente.
-- Front pode subir antes ou depois: sem esta migration, o livro segue
-- deduplicando o total; com ela, a geração automática também para de
-- criar a fatura própria duplicada.

create or replace function public.validar_fatura_licenca()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_contrato text;
begin
  if new.licenca_id is not null and new.status <> 'cancelada'
     and coalesce(new.origem_geracao, '') <> 'adicional'
     and (tg_op = 'INSERT'
          or new.licenca_id is distinct from old.licenca_id
          or new.competencia is distinct from old.competencia
          or old.status = 'cancelada') then
    select coalesce(nullif(btrim(c.numero), ''), c.descricao) into v_contrato
      from public.contrato_itens ci
      join public.contratos c on c.id = ci.contrato_id
     where ci.licenca_id = new.licenca_id
       and c.inicio <= (new.competencia + interval '1 month' - interval '1 day')::date
       and (c.fim is null or c.fim >= new.competencia)
     limit 1;
    if v_contrato is not null then
      raise exception 'Esta licença é paga pelo contrato %: lance a fatura no contrato.', v_contrato
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.validar_fatura_licenca() from public, anon, authenticated;

create or replace trigger trg_validar_fatura_licenca
  before insert or update on public.faturas
  for each row execute function public.validar_fatura_licenca();
