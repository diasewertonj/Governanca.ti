/**
 * Seção 27 · Peças comuns das telas de Gestão de T.I. (Painel, Orçamento, Projeção,
 * Patrimônio e Análises): número de painel, percentual e link para a ficha.
 * Antes cada tela tinha a sua cópia. Seção 48: o número ganhou cor e ícone.
 */
import React, { useState } from 'react';
import { CheckCircle2, XCircle, type LucideIcon } from 'lucide-react';
import { COR_ALERTA as ALERTA, assuntoDe } from '../ui/CartaoInfo.tsx';
import { useApp } from '../../context/AppContext.tsx';
import type { FichaAberta } from '../../utils/fichas.ts';
import type { AnualSemFatura } from '../../utils/gestaoFinanceira.ts';

/** 0,93 → "93%"; sem valor → "—" */
export const pct = (v?: number) => (v === undefined ? '—' : `${Math.round(v * 100)}%`);


/**
 * Número de painel; com `onAbrir`, o cartão inteiro leva à tela do assunto (seção 21).
 * Seção 48: bolha colorida com ícone escolhidos pelo rótulo; o alerta (problema/atenção)
 * pinta o cartão com as cores de status do padrão, que já mudam no tema escuro.
 */
export const Numero: React.FC<{
  rotulo: string;
  valor: string;
  detalhe?: React.ReactNode;
  tom?: 'atencao' | 'problema';
  /** Troca só o ícone (a cor continua a do assunto) */
  icone?: LucideIcon;
  /** Troca a cor da bolha (quando o rótulo não diz o assunto) */
  cor?: string;
  onAbrir?: () => void;
}> = ({ rotulo, valor, detalhe, tom, icone, cor, onAbrir }) => {
  const assunto = assuntoDe(rotulo);
  const Icone = icone || assunto.icone;
  const bolha = tom ? ALERTA[tom] : cor || assunto.cor;  const estilo: React.CSSProperties | undefined = tom
    ? { background: `var(--${tom}-fundo)`, borderColor: `var(--${tom}-borda)` }
    : undefined;
  const conteudo = (
    <span className="flex items-center gap-2.5">
      {(
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white sm:h-9 sm:w-9" style={{ background: bolha }} aria-hidden="true">
          <Icone className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block texto-aux leading-tight">{rotulo}</span>
        <span className="block text-base font-semibold leading-tight sm:text-lg" style={{ color: tom ? `var(--${tom}-texto)` : 'var(--cor-texto-forte)' }}>
          {valor}
        </span>
        {detalhe && <span className="hidden texto-aux sm:block">{detalhe}</span>}
      </span>
    </span>
  );
  return onAbrir ? (
    <button type="button" onClick={onAbrir} className="cartao min-w-0 p-2.5 text-left transition hover:border-blue-300 hover:shadow-md sm:p-3" style={estilo}>
      {conteudo}
    </button>
  ) : (
    <div className="cartao min-w-0 p-2.5 sm:p-3" style={estilo}>
      {conteudo}
    </div>
  );
};

/** Item citado numa lista: com ficha, vira link que abre a ficha */
export const LinkFicha: React.FC<{ ficha?: FichaAberta; children: React.ReactNode; className?: string }> = ({ ficha, children, className = 'min-w-0 truncate' }) => {
  const { abrirFicha } = useApp();
  return ficha ? (
    <button type="button" onClick={() => abrirFicha(ficha)} className={`link text-left ${className}`}>
      {children}
    </button>
  ) : (
    <span className={className}>{children}</span>
  );
};

/** Anual sem fatura na renovação que passou (ou sem data): uma linha por item, que abre a ficha */
export const AvisosAnuais: React.FC<{ avisos: AnualSemFatura[] }> = ({ avisos }) => {
  const { currentRole } = useApp();
  if (!avisos.length) return null;
  return (
    <ul className="space-y-0.5 rounded-lg border p-2 texto-aux" style={{ background: 'var(--atencao-fundo)', borderColor: 'var(--atencao-borda)', color: 'var(--atencao-texto)' }} aria-label="Cobranças anuais a conferir">
      {avisos.map((a) => (
        <li key={`${a.origem}-${a.id}`}>
          {/* Compras não abre licença nem contrato */}
          <LinkFicha className="" ficha={currentRole === 'compras' ? undefined : { tipo: a.origem === 'licenca' ? 'software' : 'contrato', id: a.id }}>
            {a.mes
              ? `Renovação anual de ${a.nome} (${a.mes.slice(5, 7)}/${a.mes.slice(0, 4)}) sem fatura lançada — lance a fatura ou confira a data de renovação`
              : `${a.nome}: licença anual sem data de renovação — não haverá fatura automática`}
          </LinkFicha>
        </li>
      ))}
    </ul>
  );
};

/** Feedback visível de exportação/impressão (sucesso ou erro), igual em custos/financeiro/gestão */
export type FeedbackExportacao = { tipo: 'ok' | 'erro'; texto: string } | null;

export function useFeedbackExportacao() {
  const [feedback, setFeedback] = useState<FeedbackExportacao>(null);
  /** Roda a exportação; retorno false (ex.: janela de impressão bloqueada) vira erro visível */
  const exportarComFeedback = (rotulo: string, acao: () => boolean | void) => {
    try {
      const ok = acao();
      setFeedback(
        ok === false
          ? { tipo: 'erro', texto: `Não foi possível gerar ${rotulo}: o navegador bloqueou a janela. Libere pop-ups deste site e tente de novo.` }
          : { tipo: 'ok', texto: `${rotulo} gerado. Confira o download/impressão do navegador.` }
      );
    } catch (e) {
      setFeedback({ tipo: 'erro', texto: `Não foi possível gerar ${rotulo}: ${e instanceof Error ? e.message : String(e)}` });
    }
  };
  return { feedback, exportarComFeedback };
}

export const AvisoFeedback: React.FC<{ feedback: FeedbackExportacao }> = ({ feedback }) =>
  feedback ? (
    <p
      role={feedback.tipo === 'erro' ? 'alert' : 'status'}
      className="flex items-center gap-2 rounded-lg border p-3 text-sm"
      style={
        feedback.tipo === 'ok'
          ? { background: 'var(--ok-fundo)', borderColor: 'var(--ok-borda)', color: 'var(--ok-texto)' }
          : { background: 'var(--problema-fundo, #fef2f2)', borderColor: 'var(--problema-borda, #fecaca)', color: 'var(--problema-texto, #991b1b)' }
      }
    >
      {feedback.tipo === 'ok' ? <CheckCircle2 aria-hidden="true" className="ico-sm shrink-0" /> : <XCircle aria-hidden="true" className="ico-sm shrink-0" />}
      {feedback.texto}
    </p>
  ) : null;
