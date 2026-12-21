\set admin '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@x.test","role":"authenticated"}'
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set ex '{"sub":"00000000-0000-0000-0000-000000000004","email":"ex@x.test","role":"authenticated"}'
\set semperfil '{"sub":"00000000-0000-0000-0000-000000000006","email":"semperfil@x.test","role":"authenticated"}'

-- Achado 2: "Meu perfil" mostra o nome do gestor sem abrir a tabela de colaboradores.
-- (harness.rodar desfaz cada teste: o gestor é definido aqui fora e desfeito no fim)
select set_config('request.jwt.claims', :'admin', false);
update public.colaboradores set gestor_id = 'emp-outro' where id = 'emp-colab';
select set_config('request.jwt.claims', '', false);

select harness.rodar('achados', 'G1 colaborador lê o nome do próprio gestor', 'ok', :'colab', 'authenticated',
  $q$do $d$ begin
    if public.meu_gestor_nome() is distinct from 'Outro' then raise exception 'nome errado: %', public.meu_gestor_nome(); end if;
  end $d$$q$);
select harness.rodar('achados', 'G2 o colaborador continua sem ler o cadastro do gestor', 'ok', :'colab', 'authenticated',
  $q$do $d$ begin
    if exists (select 1 from public.colaboradores where id = 'emp-outro') then raise exception 'leu o cadastro do gestor'; end if;
  end $d$$q$);
select harness.rodar('achados', 'G3 sem login não chama a função', 'bloqueado', '{"role":"anon"}', 'anon',
  $q$select public.meu_gestor_nome()$q$);
select harness.rodar('achados', 'G4 quem não tem gestor recebe null', 'ok', :'admin', 'authenticated',
  $q$do $d$ begin
    if public.meu_gestor_nome() is not null then raise exception 'esperava null'; end if;
  end $d$$q$);

select set_config('request.jwt.claims', :'admin', false);
update public.colaboradores set gestor_id = null where id = 'emp-colab';
select set_config('request.jwt.claims', '', false);

-- Achado 7: login de pessoa desligada recebe "acesso encerrado", não "cadastre seu e-mail"
select harness.rodar('achados', 'G6 desligado: acesso encerrado', 'ok', :'ex', 'authenticated',
  $q$do $d$ begin if public.meu_acesso_encerrado() is not true then raise exception 'esperava true'; end if; end $d$$q$);
select harness.rodar('achados', 'G7 colaborador ativo: acesso não encerrado', 'ok', :'colab', 'authenticated',
  $q$do $d$ begin if public.meu_acesso_encerrado() then raise exception 'esperava false'; end if; end $d$$q$);
select harness.rodar('achados', 'G8 login sem cadastro: não é desligado', 'ok', :'semperfil', 'authenticated',
  $q$do $d$ begin if public.meu_acesso_encerrado() then raise exception 'esperava false'; end if; end $d$$q$);
