-- 22/12: achados do teste "como usuário" nos chamados (20270137000000)
\set colab '{"sub":"00000000-0000-0000-0000-000000000002","email":"colab@x.test","role":"authenticated"}'
\set sup '{"sub":"00000000-0000-0000-0000-000000000003","email":"sup@x.test","role":"authenticated"}'
\set rh '{"sub":"00000000-0000-0000-0000-000000000005","email":"rh@x.test","role":"authenticated"}'

-- 24. Assumir põe "Em atendimento"
select harness.rodar('achados_2212_chamados', 'A1 suporte assume chamado aberto: vira "em atendimento" e o histórico registra', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.chamados set tecnico_responsavel_id = 'emp-sup', tecnico_responsavel_nome = 'Sup' where id = 'tkt-1';
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and status = 'em_andamento'
      and tecnico_responsavel_id = 'emp-sup' and primeira_resposta_em is not null$s$, 1);
    perform harness.espera($s$select 1 from public.chamado_eventos where chamado_id = 'tkt-1' and tipo = 'status'
      and de = 'aberto' and para = 'em_andamento'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_chamados', 'A2 com técnico, a T.I. ainda pode devolver para "aberto" (só o assumir muda sozinho)', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.chamados set tecnico_responsavel_id = 'emp-sup' where id = 'tkt-1';
    update public.chamados set status = 'aberto' where id = 'tkt-1';
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and status = 'aberto'$s$, 1);
  end $x$$q$);

-- 26. Resposta de quem abriu retoma o atendimento
select harness.rodar('achados_2212_chamados', 'B1 resposta de quem abriu tira de "aguardando solicitante", volta para em atendimento e entra no histórico', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.chamados set tecnico_responsavel_id = 'emp-sup', tecnico_responsavel_nome = 'Sup' where id = 'tkt-1';
    update public.chamados set status = 'aguardando_terceiro', aguardando_motivo = 'solicitante' where id = 'tkt-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
    values ('m-ach-1', 'tkt-1', 'emp-colab', 'Colab', 'colaborador', 'Acontece na sala 2', false);
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and status = 'em_andamento'
      and aguardando_motivo is null$s$, 1);
    perform harness.espera($s$select 1 from public.chamado_eventos where chamado_id = 'tkt-1' and tipo = 'status'
      and de = 'aguardando_terceiro' and para = 'em_andamento' and autor_id = 'emp-colab' and autor_nome = 'Colab'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_chamados', 'B2 sem técnico, a resposta volta o chamado para "aberto"', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.chamados set status = 'aguardando_terceiro', aguardando_motivo = 'solicitante' where id = 'tkt-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
    values ('m-ach-2', 'tkt-1', 'emp-colab', 'Colab', 'colaborador', 'Segue', false);
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and status = 'aberto'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_chamados', 'B3 esperando peça: a mensagem de quem abriu não muda a situação', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.chamados set tecnico_responsavel_id = 'emp-sup' where id = 'tkt-1';
    update public.chamados set status = 'aguardando_terceiro', aguardando_motivo = 'peca' where id = 'tkt-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
    values ('m-ach-3', 'tkt-1', 'emp-colab', 'Colab', 'colaborador', 'Alguma novidade?', false);
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and status = 'aguardando_terceiro'
      and aguardando_motivo = 'peca'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_chamados', 'B4 nota interna da T.I. não tira de "aguardando solicitante"', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.chamados set tecnico_responsavel_id = 'emp-sup' where id = 'tkt-1';
    update public.chamados set status = 'aguardando_terceiro', aguardando_motivo = 'solicitante' where id = 'tkt-1';
    insert into public.chamado_mensagens (id, chamado_id, autor_id, autor_nome, autor_papel, texto, eh_nota_interna)
    values ('m-ach-4', 'tkt-1', 'emp-sup', 'Sup', 'ti_suporte', 'Cobrar amanhã', true);
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and status = 'aguardando_terceiro'$s$, 1);
  end $x$$q$);

-- 27. Nome de quem fez no histórico (quem abriu não lê o cadastro da T.I.)
select harness.rodar('achados_2212_chamados', 'C1 quem abriu lê no histórico o nome do técnico que assumiu', 'ok', :'sup', 'authenticated',
  $q$do $x$ begin
    update public.chamados set tecnico_responsavel_id = 'emp-sup', tecnico_responsavel_nome = 'Sup' where id = 'tkt-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    perform harness.espera($s$select 1 from public.chamado_eventos where chamado_id = 'tkt-1' and tipo = 'tecnico'
      and autor_id = 'emp-sup' and autor_nome = 'Sup'$s$, 1);
  end $x$$q$);

-- 28. Quem abriu edita (até encerrar) e cancela com motivo mesmo depois de assumido
select harness.rodar('achados_2212_chamados', 'D1 quem abriu edita título e descrição; histórico registra os dois', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform public.editar_meu_chamado('tkt-1', '  Mouse sem fio falhando  ', 'O clique duplo dispara sozinho desde ontem');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and titulo = 'Mouse sem fio falhando'
      and descricao = 'O clique duplo dispara sozinho desde ontem'$s$, 1);
    perform harness.espera($s$select 1 from public.chamado_eventos where chamado_id = 'tkt-1' and tipo = 'dados'
      and detalhe in ('título', 'descrição') and autor_id = 'emp-colab'$s$, 2);
  end $x$$q$);
select harness.rodar('achados_2212_chamados', 'D2 quem abriu edita também depois de assumido', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    update public.chamados set tecnico_responsavel_id = 'emp-sup' where id = 'tkt-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    perform public.editar_meu_chamado('tkt-1', 'Mouse falhando', 'Mais detalhes: acontece só no Wi-Fi');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and status = 'em_andamento'
      and descricao = 'Mais detalhes: acontece só no Wi-Fi'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_chamados', 'D3 título curto demais é recusado', 'erro: O título precisa ter de 3 a 150 caracteres.', :'colab', 'authenticated',
  $q$select public.editar_meu_chamado('tkt-1', 'ab', 'Descrição válida')$q$);
select harness.rodar('achados_2212_chamados', 'D4 não edita o chamado de outra pessoa', 'bloqueado', :'colab', 'authenticated',
  $q$select public.editar_meu_chamado('tkt-2', 'Outro título', 'Outra descrição')$q$);
select harness.rodar('achados_2212_chamados', 'D5 RH não edita chamado que não abriu', 'bloqueado', :'rh', 'authenticated',
  $q$select public.editar_meu_chamado('tkt-1', 'Outro título', 'Outra descrição')$q$);
select harness.rodar('achados_2212_chamados', 'D6 chamado encerrado não se edita', 'bloqueado', :'colab', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    perform public.resolver_chamado('tkt-1', 'hardware', 'Troquei o mouse por um novo', 'definitiva');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    perform public.editar_meu_chamado('tkt-1', 'Novo título', 'Nova descrição');
  end $x$$q$);
select harness.rodar('achados_2212_chamados', 'D7 colaborador continua sem alterar a tabela direto', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform harness.afeta($s$update public.chamados set titulo = 'Direto' where id = 'tkt-1'$s$, 0);
  end $x$$q$);

select harness.rodar('achados_2212_chamados', 'E1 quem abriu cancela depois de assumido; o técnico vê o aviso na conversa', 'ok', :'colab', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    update public.chamados set tecnico_responsavel_id = 'emp-sup', tecnico_responsavel_nome = 'Sup' where id = 'tkt-1';
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    perform public.cancelar_chamado('tkt-1', 'engano', 'Era só reiniciar');
    perform harness.espera($s$select 1 from public.chamados where id = 'tkt-1' and status = 'cancelado'
      and cancelamento_motivo = 'engano' and cancelado_por = 'emp-colab'$s$, 1);
    perform harness.espera($s$select 1 from public.chamado_mensagens where chamado_id = 'tkt-1' and not eh_nota_interna
      and autor_id = 'emp-colab' and texto = 'Cancelado por quem abriu (aberto por engano): Era só reiniciar'$s$, 1);
  end $x$$q$);
select harness.rodar('achados_2212_chamados', 'E2 cancelar "outro" sem descrever continua recusado', 'erro: Motivo "outro": descreva o motivo do cancelamento.', :'colab', 'authenticated',
  $q$select public.cancelar_chamado('tkt-1', 'outro', '  ')$q$);
select harness.rodar('achados_2212_chamados', 'E3 não cancela o chamado de outra pessoa', 'bloqueado', :'colab', 'authenticated',
  $q$select public.cancelar_chamado('tkt-2', 'engano')$q$);
select harness.rodar('achados_2212_chamados', 'E4 não cancela chamado já resolvido', 'bloqueado', :'colab', 'authenticated',
  $q$do $x$ begin
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
    perform public.resolver_chamado('tkt-1', 'hardware', 'Troquei o mouse por um novo', 'definitiva');
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
    perform public.cancelar_chamado('tkt-1', 'engano');
  end $x$$q$);
select harness.rodar('achados_2212_chamados', 'E5 RH não cancela chamado comum de outra pessoa', 'bloqueado', :'rh', 'authenticated',
  $q$select public.cancelar_chamado('tkt-1', 'engano')$q$);
