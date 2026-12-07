import React, { useEffect, useRef, useState } from 'react';
import { Paperclip } from 'lucide-react';
import type { Ticket } from '../../types/index.ts';
import { NomePessoa } from './NomeFicha.tsx';
import { formatDateTime } from '../../utils/formatters.ts';
import { inicial, mensagensDaConversa, ROTULO_PAPEL } from '../../utils/conversa.ts';
import { HistoricoChamado } from './AtendimentoChamado.tsx';
import { Abas, type ItemAba } from '../ui/Abas.tsx';

interface ProblemaRelatadoProps {
  ticket: Ticket;
  /** Padrão: "Problema relatado" */
  titulo?: string;
  onAbrirAnexo: (caminhoOuUrl: string) => void;
  erroArquivo: string | null;
}

/** Fase 10: o problema relatado em destaque, logo abaixo do título */
export const ProblemaRelatado: React.FC<ProblemaRelatadoProps> = ({ ticket, titulo, onAbrirAnexo, erroArquivo }) => (
  <section aria-labelledby={`problema-${ticket.id}`} className="cartao p-4 space-y-3">
    <h3 id={`problema-${ticket.id}`} className="secao-titulo">
      {titulo || 'Problema relatado'}
    </h3>
    <p className="leading-relaxed text-slate-900 whitespace-pre-wrap break-words">{ticket.descricao}</p>

    {ticket.anexos && ticket.anexos.length > 0 && (
      <div className="space-y-2">
        {erroArquivo && <p className="erro">{erroArquivo}</p>}
        <div className="flex flex-wrap gap-2">
          {ticket.anexos.map((att) => (
            <button
              type="button"
              key={att.id}
              onClick={() => onAbrirAnexo(att.caminho || att.url)}
              className="btn btn-sm btn-secundario"
            >
              <Paperclip aria-hidden="true" />
              <span className="break-all">{att.nome}</span>
              {att.tamanho && <span className="text-slate-500">({att.tamanho})</span>}
            </button>
          ))}
        </div>
      </div>
    )}
  </section>
);

type AbaAtendimento = 'conversa' | 'notas' | 'historico';

interface ConversaChamadoProps {
  ticket: Ticket;
  /** T.I. vê as notas internas (em aba própria) */
  podeVerNotas: boolean;
  meuId?: string;
  /** A T.I. abre direto nas anotações do atendimento */
  abaInicial?: 'conversa' | 'notas';
  /** Seção 49: abre o anexo de um passo ou mensagem */
  onAbrirAnexo?: (caminhoOuUrl: string) => void;
  /** Seção 49: avisa a aba aberta (a caixa de escrita segue a aba) */
  onMudarAba?: (aba: 'conversa' | 'notas' | 'historico') => void;
  /**
   * 07/12 (modelo A): "trabalho" = passo a passo (T.I.) e histórico, no corpo;
   * "conversa" = só a conversa com quem abriu, na lateral. Sem parte: tudo em abas.
   */
  parte?: 'trabalho' | 'conversa';
}

/**
 * Atendimento: a conversa com quem abriu e, para a T.I., as notas internas em
 * aba separada. A descrição não se repete aqui (fica em "Problema relatado").
 */
export const ConversaChamado: React.FC<ConversaChamadoProps> = ({ ticket, podeVerNotas, meuId, abaInicial, onAbrirAnexo, onMudarAba, parte }) => {
  const [abaEscolhida, setAba] = useState<AbaAtendimento>(
    parte === 'conversa' ? 'conversa' : parte === 'trabalho' ? (podeVerNotas ? 'notas' : 'historico') : podeVerNotas && abaInicial === 'notas' ? 'notas' : 'conversa'
  );
  const aba: AbaAtendimento = parte === 'conversa' ? 'conversa' : parte === 'trabalho' && abaEscolhida === 'conversa' ? 'historico' : abaEscolhida;
  const todas = mensagensDaConversa(ticket, podeVerNotas);
  const conversa = todas.filter((m) => !m.ehNotaInterna);
  const notas = todas.filter((m) => m.ehNotaInterna);
  const lista = aba === 'notas' ? notas : conversa;
  // 07/12: na lateral, a conversa rola sozinha (a caixa de resposta fica parada) e abre na última mensagem
  const rolagem = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (parte === 'conversa' && rolagem.current) rolagem.current.scrollTop = rolagem.current.scrollHeight;
  }, [parte, lista.length]);
  // Seção 49: para a T.I. o passo a passo (notas internas) vem primeiro; a conversa fica ao lado.
  // Admissão/desligamento: quem conversa com a T.I. é o RH; chamado: a pessoa que abriu.
  const primeiroNome = ticket.solicitanteNome?.trim().split(/\s+/)[0];
  const rotuloConversa = !podeVerNotas
    ? 'Conversa'
    : ticket.tipo !== 'suporte'
      ? 'Conversa com o RH'
      : primeiroNome
        ? `Conversa com ${primeiroNome}`
        : 'Conversa';
  const itensAbas: ItemAba<AbaAtendimento>[] = [
    ...(podeVerNotas ? [{ id: 'notas' as const, rotulo: 'Passo a passo', contador: notas.length }] : []),
    ...(parte === 'trabalho' ? [] : [{ id: 'conversa' as const, rotulo: rotuloConversa, contador: conversa.length }]),
    { id: 'historico', rotulo: 'Histórico' },
  ];
  const titulo =
    parte === 'conversa'
      ? `${rotuloConversa}${conversa.length ? ` (${conversa.length})` : ''}`
      : parte === 'trabalho' && !podeVerNotas
        ? 'Histórico'
        : 'Atendimento';
  const idTitulo = `atendimento-${ticket.id}-${parte || 'tudo'}`;
  const mudarAba = (a: AbaAtendimento) => {
    setAba(a);
    onMudarAba?.(a);
  };

  return (
    <section aria-labelledby={idTitulo} className={parte === 'conversa' ? 'flex min-h-0 flex-col gap-3 lg:flex-1' : 'space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={idTitulo} className="secao-titulo">
          {titulo}
        </h3>
        {parte !== 'conversa' && itensAbas.length > 1 && <Abas<AbaAtendimento> rotulo={titulo} ativa={aba} onMudar={mudarAba} itens={itensAbas} />}
      </div>

      {/* Fase 10: histórico automático de cada mudança */}
      {aba === 'historico' ? (
        <HistoricoChamado ticket={ticket} />
      ) : lista.length === 0 ? (
        <p className="texto-aux">
          {aba === 'notas' ? 'Nenhum passo anotado. Anote abaixo o que foi verificado e feito.' : 'Ainda sem respostas.'}
        </p>
      ) : (
        <ol ref={rolagem} className={parte === 'conversa' ? 'max-h-[45vh] space-y-3 overflow-y-auto pr-1 lg:max-h-none lg:min-h-0 lg:flex-1' : 'space-y-3'}>
          {lista.map((msg) => {
            const minha = msg.autorId === meuId;
            return (
              <li key={msg.id} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center font-semibold ${
                    msg.ehNotaInterna
                      ? 'bg-amber-100 text-amber-800'
                      : minha
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {inicial(msg.autorNome)}
                </span>
                <div
                  className={`min-w-0 flex-1 rounded-lg border p-3 ${
                    msg.ehNotaInterna
                      ? 'bg-amber-50/70 border-amber-200'
                      : minha
                        ? 'bg-blue-50/50 border-blue-200'
                        : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="min-w-0">
                      <NomePessoa id={msg.autorId} nome={msg.autorNome} />
                      <span className="text-slate-500"> · {ROTULO_PAPEL[msg.autorRole] || ''}</span>
                    </span>
                    <time dateTime={msg.data} className="text-slate-500 shrink-0">
                      {formatDateTime(msg.data)}
                    </time>
                  </div>
                  <p className="mt-2 text-slate-800 leading-relaxed whitespace-pre-wrap break-words">{msg.texto}</p>
                  {msg.anexos && msg.anexos.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {msg.anexos.map((att) => (
                        <button key={att.id} type="button" onClick={() => onAbrirAnexo?.(att.caminho || att.url)} className="btn btn-sm btn-secundario">
                          <Paperclip aria-hidden="true" />
                          <span className="break-all">{att.nome}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};
