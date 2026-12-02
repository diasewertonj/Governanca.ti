-- Fase 13.4b · login só da plataforma, como em produção: a partir daqui o dono da
-- plataforma é um login separado (00..99), sem empresa; admin1 vira só administrador
-- da emp-0001. Os casos anteriores (contatos do site) usavam admin1 como plataforma.
delete from public.plataforma_admins where auth_user_id = '00000000-0000-0000-0000-000000000001';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000099', 'dono@plataforma.test');
insert into public.plataforma_admins (auth_user_id) values ('00000000-0000-0000-0000-000000000099');
