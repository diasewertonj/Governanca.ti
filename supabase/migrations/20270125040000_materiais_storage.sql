-- Lote 1: imagem do Material de apoio no Storage.
--
-- O editor enviava para materiais/<empresa>/..., mas o padrão do bucket é
-- <empresa>/<pasta>/... (ativos, termos, pedidos...): a policy restritiva
-- documentos_empresa espera o id da empresa na primeira pasta e, sem ela,
-- só a empresa nº 1 (demo) passa. E nenhuma policy permissiva autorizava
-- a pasta materiais/. Resultado: upload de imagem falhava para qualquer
-- empresa que não fosse a demo, e a leitura (link assinado) só funcionava
-- para a T.I.
--
-- Correção: o front passa a gravar em <empresa>/materiais/... (mesmo
-- padrão das outras pastas) e esta migration autoriza enviar/ler nessa
-- pasta. Quem edita material é o autor ou a T.I. (materiais_apoio), mas a
-- imagem sobe antes de o material existir, então o envio é de quem tem
-- papel na empresa; a leitura é da empresa (material publicado é para
-- todos dela) e o isolamento entre empresas continua na policy
-- restritiva documentos_empresa. Excluir segue a regra geral
-- (documentos_excluir: só T.I.).
-- Imagens antigas em materiais/<empresa>/... (só a demo conseguiu gravar)
-- continuam legíveis pela T.I. como antes; nada é movido aqui.
-- Ordem: front pode subir antes (upload novo só funciona após esta
-- migration) ou depois (caminho antigo segue bloqueado fora da demo).

drop policy if exists documentos_enviar_materiais on storage.objects;
create policy documentos_enviar_materiais on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.meu_papel() is not null
              and (public.pastas_documento(name))[1] = 'materiais');

drop policy if exists documentos_ler_materiais on storage.objects;
create policy documentos_ler_materiais on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.meu_papel() is not null
         and (public.pastas_documento(name))[1] = 'materiais');
