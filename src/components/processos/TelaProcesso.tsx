/**
 * Seção 9.2 · Tela própria do processo (admissão ou desligamento), em largura total,
 * no lugar da janela do chamado: checklist à esquerda (protagonista); pedido do RH e
 * anotações fixas à direita; conversa e histórico em abas. Abre por Admissões e
 * desligamentos, pelo Precisa de atenção, pela ficha da pessoa ou por um lembrete.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CalendarClock, CheckCircle2, FileCheck, Lock, Printer, Send, ShieldCheck, StickyNote, UserMinus, UserPlus, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { AguardandoMotivo, Ticket, TicketStatus } from '../../types/index.ts';
import { formatDate, formatDateTime, plural } from '../../utils/formatters.ts';
import { chamadoEncerrado, rotuloSituacao } from '../../utils/atendimento.ts';
import { situacaoSla } from '../../utils/sla.ts';
import { AGUARDANDO_DESTINO, aguardandoDestinoDados } from '../../utils/processos.ts';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { ChecklistProcesso, TrilhaAuditoria } from './ChecklistProcesso.tsx';
import { PedidoDesligamento } from '../servicedesk/PedidoDesligamento.tsx';
import { EditarPedidoProcesso } from './EditarPedidoProcesso.tsx';
import { podeEditarPedido, rhPodeCancelar } from '../../utils/pedidoRh.ts';
import { ConversaChamado } from '../servicedesk/ConversaChamado.tsx';
import { BlocoCancelamento, FormCancelamento } from '../servicedesk/AtendimentoChamado.tsx';
import { SELO_STATUS_CHAMADO } from '../servicedesk/SeloSla.tsx';
import { imprimirRelatorio } from '../servicedesk/relatorioChamado.ts';
import { Vazio } from '../ui/Tela.tsx';
import { processoDestaJanela } from '../../utils/janelaProcesso.ts';
import { CartaoInfo, GradeInfo } from '../ui/CartaoInfo.tsx';
import { IconeDado } from '../ui/iconesDado.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { ROTULO_PAPEL } from '../../utils/papeis.ts';

const PAPEL: Record<string, string> = ROTULO_PAPEL;

/** Linha "rótulo à esquerda, valor à direita" */
const Linha: React.FC<{ rotulo: string; children: React.ReactNode }> = ({ rotulo, children }) => (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
      <span className="texto-aux inline-flex items-center gap-1.5">
        <IconeDado rotulo={rotulo} />
        {rotulo}
      </span>
      <span className="break-words text-slate-900">{children}</span>
    </div>
);

/** emJanela: o processo está na janela própria do navegador (seção 19) — Voltar vira Fechar janela */
export const TelaProcesso: React.FC<{ chamadoId: string; onVoltar: () => void; emJanela?: boolean }> = ({ chamadoId, onVoltar, emJanela = false }) => {
  const {
    tickets,
    employees,
    departments,
    currentRole,
    currentUser,
    processoItens,
    salvarAlteracoesChamado,
    salvarAnotacoesProcesso,
    addTicketMessage,
    concluirOffboarding,
    eventosSla,
    prazosSla,
    podeDescartarPendencias,
    setSelectedEmployeeIdFor360,
    assets,
    licenses,
    recursos,
    terms,
    settings,
  } = useApp();
  const ticket = tickets.find((t) => t.id === chamadoId);
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const [cancelando, setCancelando] = useState(false);
  const [editandoPedido, setEditandoPedido] = useState(false);
  // A1-02: o RH que não pode mais cancelar pede à T.I. pela conversa, já preenchida
  const [pedidoNaConversa, setPedidoNaConversa] = useState(0);

  // Abre no topo da página (a lista podia estar rolada) e com o título do processo na aba
  const codigo = ticket?.codigo;
  useEffect(() => {
    window.scrollTo({ top: 0 });
    const antes = document.title;
    if (codigo) document.title = `${codigo} · Nexus`;
    return () => {
      document.title = antes;
    };
  }, [chamadoId, codigo]);

  const voltar = () =>
    void podeDescartarPendencias().then((ok) => {
      if (!ok) return;
      // Seção 51: na janela por cima da tela, fecha só ela; na janela antiga do navegador, fecha a janela
      if (!processoDestaJanela()) return onVoltar();
      window.close();
      // Se o navegador não deixar fechar (janela não aberta pelo sistema), volta para o sistema
      setTimeout(() => window.location.assign(window.location.pathname), 300);
    });

  if (!ticket) {
    return (
      <Vazio
        acao={
          <button type="button" onClick={emJanela ? () => window.close() : onVoltar} className="btn btn-secundario">
            {emJanela ? <X aria-hidden="true" /> : <ArrowLeft aria-hidden="true" />} {emJanela ? 'Fechar janela' : 'Voltar'}
          </button>
        }
      >
        Processo não encontrado. Ele pode ter sido removido ou estar fora dos chamados recentes.
      </Vazio>
    );
  }

  const ehOnb = ticket.tipo === 'onboarding';
  const encerrado = chamadoEncerrado(ticket);
  const colabId = ticket.colaboradorId || ticket.offboarding?.colaboradorId;
  const colab = employees.find((e) => e.id === colabId);
  const nomePessoa = colab?.nome || ticket.onboarding?.nomeColaborador || 'colaborador';
  const itens = processoItens.filter((i) => i.chamadoId === ticket.id);
  const rhCancela = rhPodeCancelar(ticket, currentRole, itens);
  const proximo = itens
    .filter((i) => i.status === 'pendente' && i.lembreteEm)
    .sort((a, b) => (a.lembreteEm || '').localeCompare(b.lembreteEm || ''))[0];
  // Desligamento segue com o resto do checklist enquanto o destino do e-mail/arquivos não sai
  const esperaDestino = !ehOnb ? aguardandoDestinoDados(itens, recursos, licenses) : null;
  const usaChecklistLegado = !ehOnb && itens.length === 0 && (ticket.offboarding?.checklist.length || 0) > 0;
  const tecnicos = employees.filter((e) => (e.role === 'ti_admin' || e.role === 'ti_suporte') && e.status !== 'desligado');
  const data = ehOnb ? ticket.onboarding?.dataAdmissao : ticket.offboarding?.dataDesligamento;
  const setor = departments.find((d) => d.id === (colab?.setorId || ticket.onboarding?.setorId))?.nome;

  const trilha = (
    <details className="cartao p-4">
      <summary className="secao-titulo cursor-pointer">Quem fez cada passo do checklist</summary>
      <div className="mt-3">
        <TrilhaAuditoria chamadoId={ticket.id} nomeDe={(id) => employees.find((e) => e.id === id)?.nome} atualizar={itens.filter((i) => i.status !== 'pendente').length} />
      </div>
    </details>
  );

  const mudarSituacao = (status: TicketStatus, aguardandoMotivo?: AguardandoMotivo | '') =>
    salvarAlteracoesChamado(ticket.id, { status, ...(status === 'aguardando_terceiro' ? { aguardandoMotivo: aguardandoMotivo ?? '' } : {}) });

  return (
    <div className={`space-y-4 ${emJanela ? 'mx-auto max-w-7xl' : ''}`}>
      {/* Cabeçalho do processo */}
      <section className="cartao space-y-3 p-4" aria-labelledby="processo-titulo">
        <div className="flex flex-wrap items-center gap-2">
          {!emJanela && (
            <button type="button" onClick={voltar} className="btn btn-sm btn-secundario" title="Voltar para Admissões e desligamentos">
              <ArrowLeft aria-hidden="true" />
              <span className="hidden sm:inline">Admissões e desligamentos</span>
              <span className="sm:hidden">Voltar</span>
            </button>
          )}
          <span className="texto-aux font-mono font-semibold">{ticket.codigo}</span>
          <span className="selo selo-neutro">
            {ehOnb ? <UserPlus aria-hidden="true" /> : <UserMinus aria-hidden="true" />}
            {ehOnb ? 'Admissão' : 'Desligamento'}
          </span>
          <span className="flex-1" />
          <span className={SELO_STATUS_CHAMADO[ticket.status]}>{ticket.status === 'resolvido' ? 'Concluído' : ticket.status === 'aberto' ? 'Aguardando a T.I.' : rotuloSituacao(ticket)}</span>
          <button
            type="button"
            onClick={() => imprimirRelatorio(ticket, employees, isTI, situacaoSla(ticket, eventosSla[ticket.id] || [], prazosSla), { itens, setores: departments, assets, licenses, termos: terms, empresa: { nome: settings.nomeFantasia || settings.razaoSocial, logoUrl: settings.logoUrl } })}
            title="Relatório do processo (imprimir ou salvar em PDF)"
            aria-label="Relatório do processo"
            className="btn btn-sm btn-secundario"
          >
            <Printer aria-hidden="true" />
            <span className="hidden sm:inline">Relatório</span>
          </button>
          {emJanela && (
            <button type="button" onClick={voltar} className="btn-icone p-2" aria-label="Fechar processo" title="Fechar">
              <X className="ico-lg" aria-hidden="true" />
            </button>
          )}
        </div>
        <div>
          <h2 id="processo-titulo" className="tela-titulo break-words">
            {ehOnb ? 'Admissão de ' : 'Desligamento de '}
            {colab && (isTI || currentRole === 'rh') ? (
              <button type="button" onClick={() => setSelectedEmployeeIdFor360(colab.id)} className="link">
                {nomePessoa}
              </button>
            ) : (
              nomePessoa
            )}
          </h2>
        </div>
        {/* Seção 50: cargo, data, setor, técnico e pedido em cartões (mesmo padrão do topo do chamado) */}
        <GradeInfo>
          <CartaoInfo rotulo="Cargo">{colab?.cargo || ticket.onboarding?.cargo || 'Não informado'}</CartaoInfo>
          {data && <CartaoInfo rotulo={ehOnb ? 'Início' : 'Último dia'}>{formatDate(data)}</CartaoInfo>}
          {setor && <CartaoInfo rotulo="Setor">{setor}</CartaoInfo>}
          <CartaoInfo rotulo="Técnico" tom={ticket.tecnicoResponsavelNome || encerrado ? undefined : 'atencao'}>
            {/* Atribuído sozinho no 1º passo feito pela T.I. (o RH acompanha aqui quem está cuidando) */}
            {ticket.tecnicoResponsavelNome || 'Ninguém da T.I. ainda'}
          </CartaoInfo>
          <CartaoInfo rotulo="Solicitante">
            {/* 23/12: nome do cadastro, igual para RH e T.I. (processos antigos gravavam "Nome (Gente & Gestão)") */}
            {employees.find((e) => e.id === ticket.solicitanteId)?.nome || ticket.solicitanteNome}
            <span className="block texto-aux font-normal">{formatDateTime(ticket.dataCriacao)}</span>
          </CartaoInfo>
        </GradeInfo>
        {/* O andamento (barra e contagem) fica só no checklist; aqui, o próximo agendado */}
        {itens.length > 0 && proximo?.lembreteEm && !encerrado && (
          <p className="texto-aux inline-flex items-center gap-2">
            <CalendarClock className="ico-sm" aria-hidden="true" />
            Próximo agendado: {proximo.titulo} em <span className="num">{formatDate(proximo.lembreteEm)}</span>
          </p>
        )}
        {esperaDestino && !encerrado && (
          <p className="texto-aux">
            <span className="selo selo-atencao">
              <CalendarClock aria-hidden="true" />
              {AGUARDANDO_DESTINO}
              {esperaDestino.agendadoPara ? ` (agendado para ${formatDate(esperaDestino.agendadoPara)})` : ''}
            </span>{' '}
            Encerrar a conta e liberar a licença esperam essa decisão; o resto do checklist segue normal.
          </p>
        )}
        {isTI && !encerrado && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <label className="flex items-center gap-2">
              <span className="texto-aux">Situação</span>
              <select value={ticket.status} onChange={(e) => mudarSituacao(e.target.value as TicketStatus)} className="campo campo-sm w-auto">
                <option value="aberto">Aguardando a T.I.</option>
                <option value="em_andamento">Em andamento</option>
                <option value="aguardando_terceiro">Aguardando…</option>
              </select>
            </label>
            {ticket.status === 'aguardando_terceiro' && (
              <select
                aria-label="Motivo da espera"
                value={ticket.aguardandoMotivo || ''}
                onChange={(e) => mudarSituacao('aguardando_terceiro', e.target.value as AguardandoMotivo | '')}
                className="campo campo-sm w-auto"
              >
                <option value="">Motivo da espera…</option>
                <option value="peca">Equipamento / peça</option>
                <option value="fornecedor">Fornecedor</option>
                <option value="solicitante">Resposta do RH</option>
              </select>
            )}
            <label className="flex items-center gap-2">
              <span className="texto-aux">Técnico</span>
              <select
                value={ticket.tecnicoResponsavelId || ''}
                onChange={(e) => salvarAlteracoesChamado(ticket.id, { tecnicoId: e.target.value })}
                className="campo campo-sm w-auto max-w-56"
              >
                <option value="">Não atribuído</option>
                {tecnicos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>
            </label>
            <span className="flex-1" />
            <button type="button" onClick={() => setCancelando(true)} className="btn btn-sm btn-perigo">
              {ehOnb ? 'Cancelar admissão' : 'Cancelar desligamento'}
            </button>
          </div>
        )}
        {/* 22/12 (achados 12 e 42): o RH altera o pedido e cancela enquanto a T.I. não fez passo com efeito */}
        {!encerrado && !isTI && podeEditarPedido(ticket, currentRole) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="texto-aux flex-1">
              {rhCancela ? 'Algo mudou? Altere o pedido ou cancele o processo.' : 'Algo mudou? Altere o pedido. Para cancelar, a T.I. já fez passos.'}
            </span>
            <button type="button" onClick={() => setEditandoPedido(true)} className="btn btn-sm btn-secundario">
              Editar pedido
            </button>
            {!rhCancela && currentRole === 'rh' && (
              <button type="button" onClick={() => setPedidoNaConversa((n) => n + 1)} className="btn btn-sm btn-secundario">
                Pedir cancelamento à T.I.
              </button>
            )}
            {rhCancela && (
              <button type="button" onClick={() => setCancelando(true)} className="btn btn-sm btn-perigo">
                {ehOnb ? 'Cancelar admissão' : 'Cancelar desligamento'}
              </button>
            )}
          </div>
        )}
        {isTI && currentRole === 'ti_admin' && !encerrado && (
          <div className="flex justify-end">
            <button type="button" onClick={() => setEditandoPedido(true)} className="btn btn-sm btn-secundario">
              Editar pedido do RH
            </button>
          </div>
        )}
      </section>
      {editandoPedido && <EditarPedidoProcesso ticket={ticket} onClose={() => setEditandoPedido(false)} />}

      {ticket.status === 'cancelado' && ticket.cancelamento && <BlocoCancelamento ticket={ticket} />}

      {/* Seção 19 (modelo A, escolhido pelo dono): checklist e atendimento na coluna larga;
          pedido e anotações à direita, fixos ao rolar (no celular tudo empilhado) */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          {usaChecklistLegado ? <ChecklistLegado ticket={ticket} isTI={isTI} concluir={concluirOffboarding} /> : <ChecklistProcesso ticket={ticket} />}
          <section className="cartao space-y-3 p-4">
            <Conversa ticket={ticket} isTI={isTI} encerrado={encerrado} enviar={addTicketMessage} meuId={currentUser?.id} pedirCancelamento={pedidoNaConversa} />
          </section>
          {trilha}
        </div>

        <aside className={`min-w-0 space-y-4 lg:sticky ${emJanela ? 'lg:top-4' : 'lg:top-20'}`} aria-label="Pedido e anotações">
          {ehOnb ? <PedidoAdmissao ticket={ticket} /> : ticket.offboarding && <PedidoDesligamento ticket={ticket} />}
          <AnotacoesProcesso ticket={ticket} podeEditar={isTI} onSalvar={salvarAnotacoesProcesso} />
        </aside>
      </div>
      {cancelando && <FormCancelamento ticket={ticket} onClose={() => setCancelando(false)} />}
    </div>
  );
};

// -----------------------------------------------------------------------------
/** Pedido do RH (admissão): dados do admitido e o kit pedido */
const PedidoAdmissao: React.FC<{ ticket: Ticket }> = ({ ticket }) => {
  const { departments, employees } = useApp();
  const ob = ticket.onboarding;
  if (!ob) return null;
  const gestor = employees.find((e) => e.id === ob.gestorId);
  return (
    <section aria-label="Pedido do RH" className="cartao space-y-3 p-4">
      <h3 className="secao-titulo flex items-center gap-2">
        <UserPlus className="ico" aria-hidden="true" /> Pedido do RH
      </h3>
      <div className="grid grid-cols-1 gap-y-2">
        <Linha rotulo="Nome">{ob.nomeColaborador}</Linha>
        <Linha rotulo="Cargo">{ob.cargo || '—'}</Linha>
        <Linha rotulo="E-mail">
          <span className="font-mono">{ob.emailColaborador}</span>
        </Linha>
        <Linha rotulo="Setor">{departments.find((d) => d.id === ob.setorId)?.nome || '—'}</Linha>
        {/* 22/12: gestor sempre visível (nome · cargo), ou "sem gestor definido" */}
        <Linha rotulo="Gestor(a)">{gestor ? `${gestor.nome}${gestor.cargo ? ` · ${gestor.cargo}` : ''}` : 'Sem gestor definido'}</Linha>
        <Linha rotulo="Início">{formatDate(ob.dataAdmissao)}</Linha>
        <Linha rotulo="Acesso sugerido">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="ico-sm text-slate-500" aria-hidden="true" />
            {PAPEL[ob.papelAcessoSugerido || 'colaborador']}
          </span>
        </Linha>
        {ob.tipoComputador?.trim() && <Linha rotulo="Equipamento">{ob.tipoComputador}</Linha>}
        {ob.perifericos.length > 0 && (
          <Linha rotulo="Kit">
            <span className="flex flex-wrap gap-1">
              {ob.perifericos.map((p) => (
                <span key={p} className="selo selo-neutro">
                  {p}
                </span>
              ))}
            </span>
          </Linha>
        )}
        {ob.acessosSoftwares.length > 0 && (
          <Linha rotulo="Acessos">
            <span className="flex flex-wrap gap-1">
              {ob.acessosSoftwares.map((a) => (
                <span key={a} className="selo selo-neutro">
                  {a}
                </span>
              ))}
            </span>
          </Linha>
        )}
        {(ob.gruposEmail || []).length > 0 && <Linha rotulo="Grupos">{(ob.gruposEmail || []).join(', ')}</Linha>}
        {ob.observacoes?.trim() && (
          <Linha rotulo="Observações">
            <span className="whitespace-pre-wrap">{ob.observacoes}</span>
          </Linha>
        )}
      </div>
    </section>
  );
};

// -----------------------------------------------------------------------------
/** Anotações fixas do processo: visíveis durante e depois de concluir */
const AnotacoesProcesso: React.FC<{ ticket: Ticket; podeEditar: boolean; onSalvar: (id: string, texto: string) => Promise<string | null> }> = ({
  ticket,
  podeEditar,
  onSalvar,
}) => {
  const salvo = ticket.anotacoesProcesso || '';
  const [texto, setTexto] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const atual = texto ?? salvo;
  const alterado = texto !== null && texto.trim() !== salvo.trim();
  useRegistrarPendencias(`processo:${ticket.id}:anotacoes`, alterado ? ['Anotações do processo não salvas'] : []);

  const salvar = async () => {
    setGravando(true);
    const falha = await onSalvar(ticket.id, atual);
    setGravando(false);
    if (falha) return setMsg({ ok: false, t: falha });
    setTexto(null);
    setMsg({ ok: true, t: 'Anotações salvas.' });
  };

  return (
    <section aria-label="Anotações do processo" className="cartao space-y-2 p-4">
      <h3 className="secao-titulo flex items-center gap-2">
        <StickyNote className="ico" aria-hidden="true" /> Anotações do processo
      </h3>
      {podeEditar ? (
        <>
          <textarea
            aria-label="Anotações do processo"
            rows={4}
            value={atual}
            onChange={(e) => {
              setTexto(e.target.value);
              setMsg(null);
            }}
            placeholder="Ex.: notebook vai pelo motoboy na segunda; gestor pediu acesso ao drive da equipe; senha do cofre entregue em mãos."
            className="campo"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`texto-aux ${msg ? (msg.ok ? 'text-emerald-700' : 'text-red-700') : ''}`}>
              {msg ? msg.t : 'Ficam visíveis depois de concluir, no histórico e na ficha da pessoa.'}
            </span>
            <button type="button" disabled={!alterado || gravando} onClick={salvar} className="btn btn-sm btn-secundario">
              {gravando ? 'Salvando…' : 'Salvar anotações'}
            </button>
          </div>
        </>
      ) : salvo ? (
        <p className="whitespace-pre-wrap text-slate-700">{salvo}</p>
      ) : (
        <p className="texto-aux">A T.I. ainda não fez anotações neste processo.</p>
      )}
    </section>
  );
};

// -----------------------------------------------------------------------------
/** Conversa com o RH (e notas internas da T.I.) */
const Conversa: React.FC<{
  ticket: Ticket;
  isTI: boolean;
  encerrado: boolean;
  meuId?: string;
  enviar: (ticketId: string, texto: string, interna: boolean) => Promise<boolean | null>;
  /** cada pedido (contador) preenche a mensagem e leva o cursor até ela */
  pedirCancelamento?: number;
}> = ({ ticket, isTI, encerrado, meuId, enviar, pedirCancelamento = 0 }) => {
  const [texto, setTexto] = useState('');
  const campo = useRef<HTMLTextAreaElement>(null);
  // ajuste durante o render (sem efeito); o efeito abaixo só leva o cursor
  const [pedidoVisto, setPedidoVisto] = useState(0);
  if (pedidoVisto !== pedirCancelamento) {
    setPedidoVisto(pedirCancelamento);
    if (!texto.startsWith('Pedido de cancelamento:')) setTexto(`Pedido de cancelamento: ${texto}`);
  }
  useEffect(() => {
    if (!pedirCancelamento) return;
    campo.current?.scrollIntoView({ block: 'center' });
    campo.current?.focus();
  }, [pedirCancelamento]);
  const [interna, setInterna] = useState(false);
  const [enviando, setEnviando] = useState(false);
  useRegistrarPendencias(`processo:${ticket.id}:mensagem`, !encerrado && texto.trim() ? ['Mensagem do processo não enviada'] : []);
  return (
    <div className="space-y-3">
      <ConversaChamado ticket={ticket} podeVerNotas={isTI} meuId={meuId} abaInicial="conversa" />
      {encerrado ? (
        <p className="ajuda">Processo encerrado: a conversa fica registrada como está.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!texto.trim() || enviando) return;
            setEnviando(true);
            // Só limpa depois de gravar: na falha, o texto continua no campo
            void enviar(ticket.id, texto.trim(), interna).then((gravou) => {
              if (gravou) setTexto('');
              setEnviando(false);
            });
          }}
          className="space-y-2 border-t border-slate-200 pt-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={`processo-msg-${ticket.id}`} className="rotulo !mb-0">
              {isTI ? 'Escrever para o RH' : 'Escrever para a T.I.'}
            </label>
            {isTI && (
              <label className="texto-aux flex cursor-pointer items-center gap-2 select-none">
                <input type="checkbox" checked={interna} onChange={(e) => setInterna(e.target.checked)} />
                <Lock className="ico-sm text-slate-500" aria-hidden="true" />
                Nota interna (só a T.I.)
              </label>
            )}
          </div>
          <textarea ref={campo} id={`processo-msg-${ticket.id}`} rows={2} value={texto} readOnly={enviando} onChange={(e) => setTexto(e.target.value)} className="campo" placeholder="Mensagem…" />
          <div className="flex justify-end">
            <button type="submit" disabled={!texto.trim() || enviando} className="btn btn-sm btn-secundario">
              <Send aria-hidden="true" /> {enviando ? 'Enviando…' : interna ? 'Salvar nota' : 'Enviar'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

// -----------------------------------------------------------------------------
/** Desligamentos antigos (antes do checklist guiado): lista simples + conclusão automática */
const ChecklistLegado: React.FC<{
  ticket: Ticket;
  isTI: boolean;
  concluir: (id: string) => Promise<{ ativosDevolvidos: number; licencasLiberadas: number } | null>;
}> = ({ ticket, isTI, concluir }) => {
  const { employees, salvarAlteracoesChamado } = useApp();
  const [resumo, setResumo] = useState<string | null>(null);
  const [concluindo, setConcluindo] = useState(false);
  const off = ticket.offboarding;
  if (!off) return null;
  const pessoa = employees.find((e) => e.id === off.colaboradorId);
  const encerrado = chamadoEncerrado(ticket);
  const feitos = off.checklist.filter((c) => c.concluido).length;

  const finalizar = async () => {
    if (!pessoa) return;
    const ok = await confirmar(
      `Concluir o desligamento de ${pessoa.nome}?\n\n• Todos os equipamentos voltam ao estoque (custódia fechada hoje)\n• Todas as licenças são liberadas\n• O acesso ao sistema é encerrado (status "desligado")\n• O processo é encerrado\n\nNão dá para desfazer pela tela.`
    );
    if (!ok) return;
    setConcluindo(true);
    const r = await concluir(ticket.id);
    setConcluindo(false);
    if (r) setResumo(`Desligamento concluído: ${plural(r.ativosDevolvidos, 'equipamento devolvido', 'equipamentos devolvidos')} e ${plural(r.licencasLiberadas, 'licença liberada', 'licenças liberadas')}.`);
  };

  return (
    <section aria-label="Checklist de desligamento (formato antigo)" className="cartao space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="secao-titulo flex items-center gap-2">
          <FileCheck className="ico" aria-hidden="true" /> Checklist de desligamento
        </h3>
        <span className="num texto-aux font-semibold">
          {feitos} de {off.checklist.length}
        </span>
      </div>
      <p className="ajuda">Processo aberto antes do checklist guiado: marque cada item; a conclusão faz as devoluções automaticamente.</p>
      <div className="space-y-2">
        {off.checklist.map((c) => (
          <label key={c.id} className={`flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 ${c.concluido ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
            <input
              type="checkbox"
              checked={c.concluido}
              disabled={!isTI || encerrado}
              onChange={() => salvarAlteracoesChamado(ticket.id, { checklist: { [c.id]: !c.concluido } })}
              className="mt-0.5"
            />
            <span className="flex-1">{c.texto}</span>
          </label>
        ))}
      </div>
      {resumo && (
        <span className="selo selo-ok whitespace-normal">
          <CheckCircle2 aria-hidden="true" /> {resumo}
        </span>
      )}
      {isTI && !encerrado && pessoa && (
        <div className="flex justify-end">
          <button type="button" onClick={finalizar} disabled={concluindo} className="btn btn-sm btn-primario">
            <ShieldCheck aria-hidden="true" /> {concluindo ? 'Concluindo…' : `Concluir desligamento de ${pessoa.nome}`}
          </button>
        </div>
      )}
    </section>
  );
};
