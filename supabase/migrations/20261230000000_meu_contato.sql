-- ==============================================================================
-- Meu perfil: cada pessoa atualiza o próprio telefone/ramal e a própria foto.
-- ------------------------------------------------------------------------------
-- A RLS de colaboradores só deixa RH e T.I. alterarem o cadastro. Esta função
-- abre uma porta estreita: mexe só em telefone e avatar_url, e só na linha de
-- quem está logado (meu_colaborador_id()). Nome, cargo, setor, e-mail e papel
-- continuam com o RH/T.I.
-- Idempotente (create or replace); não apaga dados.
-- ==============================================================================

create or replace function public.atualizar_meu_contato(p_telefone text, p_foto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := public.meu_colaborador_id();
  v_tel text := nullif(btrim(coalesce(p_telefone, '')), '');
  v_foto text := nullif(btrim(coalesce(p_foto, '')), '');
begin
  if v_id is null then
    raise exception 'Entre no sistema para atualizar seu perfil' using errcode = '42501';
  end if;
  if v_tel is not null and length(v_tel) > 40 then
    raise exception 'Telefone muito longo (até 40 caracteres)' using errcode = '22001';
  end if;
  -- Foto: só imagem em data URL (reduzida no navegador) ou endereço https, até ~200 KB
  if v_foto is not null then
    if v_foto !~ '^(data:image/(png|jpeg|webp);base64,|https://)' then
      raise exception 'Foto inválida' using errcode = '22023';
    end if;
    if length(v_foto) > 200000 then
      raise exception 'Foto muito grande' using errcode = '22001';
    end if;
  end if;

  update public.colaboradores
     set telefone = v_tel,
         avatar_url = v_foto
   where id = v_id;
end;
$$;

revoke all on function public.atualizar_meu_contato(text, text) from public, anon;
grant execute on function public.atualizar_meu_contato(text, text) to authenticated;
