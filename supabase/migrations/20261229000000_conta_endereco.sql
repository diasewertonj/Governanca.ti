-- Endereço completo no cadastro da conta (cliente da Plataforma).
-- Idempotente e sem remoção de dados: só colunas novas e funções recriadas.
-- plataforma_conta() já devolve to_jsonb(contas), então os campos novos aparecem na ficha sem mudar essa função.

alter table public.contas add column if not exists cep text;
alter table public.contas add column if not exists endereco text;
alter table public.contas add column if not exists numero text;
alter table public.contas add column if not exists complemento text;
alter table public.contas add column if not exists bairro text;
alter table public.contas add column if not exists cidade text;
alter table public.contas add column if not exists uf text;

-- Criar conta: novos parâmetros de endereço no fim (default null).
drop function if exists public.plataforma_criar_conta(text, text, boolean, integer, text, text, text, text, text, text, text, text, text, text);
create or replace function public.plataforma_criar_conta(
  p_nome text,
  p_plano text,
  p_teste boolean default true,
  p_dias integer default 14,
  p_empresa text default null,
  p_cnpj text default null,
  p_responsavel text default null,
  p_email text default null,
  p_telefone text default null,
  p_contato text default null,
  p_financeiro_nome text default null,
  p_financeiro_email text default null,
  p_financeiro_telefone text default null,
  p_origem_comercial text default null,
  p_cep text default null,
  p_endereco text default null,
  p_numero text default null,
  p_complemento text default null,
  p_bairro text default null,
  p_cidade text default null,
  p_uf text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta text;
  v_emp   text;
  v_admin text;
begin
  perform public.exigir_plataforma();
  v_conta := public.nova_conta(p_nome, p_plano, p_teste, p_dias, 'painel', p_responsavel, p_email, p_telefone, p_cnpj);
  update public.contas
     set financeiro_nome = nullif(btrim(p_financeiro_nome), ''),
         financeiro_email = nullif(lower(btrim(p_financeiro_email)), ''),
         financeiro_telefone = nullif(btrim(p_financeiro_telefone), ''),
         origem_comercial = coalesce(nullif(btrim(p_origem_comercial), ''), case when p_contato is not null then 'site' end),
         cep = nullif(btrim(p_cep), ''),
         endereco = nullif(btrim(p_endereco), ''),
         numero = nullif(btrim(p_numero), ''),
         complemento = nullif(btrim(p_complemento), ''),
         bairro = nullif(btrim(p_bairro), ''),
         cidade = nullif(btrim(p_cidade), ''),
         uf = nullif(upper(btrim(p_uf)), '')
   where id = v_conta;
  v_emp := public.criar_empresa_inicial(v_conta, coalesce(nullif(btrim(p_empresa), ''), p_nome), p_cnpj);
  perform public.sugerir_dominio_empresa(v_emp, p_email);
  if nullif(btrim(p_email), '') is not null and nullif(btrim(p_responsavel), '') is not null then
    v_admin := public.preparar_admin_empresa(v_emp, p_responsavel, p_email);
  end if;
  if p_contato is not null then
    update public.contatos_site set atendido = true, conta_id = v_conta where id = p_contato;
  end if;
  return jsonb_build_object('conta_id', v_conta, 'empresa_id', v_emp, 'colaborador_id', v_admin);
end;
$$;
revoke execute on function public.plataforma_criar_conta(text, text, boolean, integer, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.plataforma_criar_conta(text, text, boolean, integer, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text) to authenticated;

-- Salvar cadastro da conta: novos parâmetros de endereço no fim (default null).
drop function if exists public.plataforma_salvar_conta(text, text, text, text, text, text, text, text, text, text, text, text);
create or replace function public.plataforma_salvar_conta(
  p_conta text, p_nome text, p_responsavel text, p_email text, p_telefone text, p_cnpj text, p_anotacoes text,
  p_dominio text default null, p_financeiro_nome text default null, p_financeiro_email text default null,
  p_financeiro_telefone text default null, p_origem_comercial text default null,
  p_cep text default null, p_endereco text default null, p_numero text default null, p_complemento text default null,
  p_bairro text default null, p_cidade text default null, p_uf text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dom text := nullif(lower(regexp_replace(btrim(coalesce(p_dominio, '')), '^@', '')), '');
begin
  perform public.exigir_plataforma();
  if nullif(btrim(p_nome), '') is null then
    raise exception 'Informe o nome da conta.' using errcode = '22023';
  end if;
  if v_dom is not null and (v_dom !~ '^[a-z0-9.-]+\.[a-z]{2,}$' or public.dominio_publico(v_dom)) then
    raise exception 'Domínio inválido ou de provedor público (gmail, hotmail, outlook…).' using errcode = '22023';
  end if;
  update public.contas
     set nome = btrim(p_nome), responsavel = nullif(btrim(p_responsavel), ''), email = nullif(lower(btrim(p_email)), ''),
         telefone = nullif(btrim(p_telefone), ''), cnpj = nullif(btrim(p_cnpj), ''), anotacoes = nullif(btrim(p_anotacoes), ''),
         dominio = v_dom,
         financeiro_nome = nullif(btrim(p_financeiro_nome), ''),
         financeiro_email = nullif(lower(btrim(p_financeiro_email)), ''),
         financeiro_telefone = nullif(btrim(p_financeiro_telefone), ''),
         origem_comercial = nullif(btrim(p_origem_comercial), ''),
         cep = nullif(btrim(p_cep), ''),
         endereco = nullif(btrim(p_endereco), ''),
         numero = nullif(btrim(p_numero), ''),
         complemento = nullif(btrim(p_complemento), ''),
         bairro = nullif(btrim(p_bairro), ''),
         cidade = nullif(btrim(p_cidade), ''),
         uf = nullif(upper(btrim(p_uf)), '')
   where id = p_conta;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.plataforma_salvar_conta(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.plataforma_salvar_conta(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text) to authenticated;
