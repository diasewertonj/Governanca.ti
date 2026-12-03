/**
 * Seção 27 · Peças comuns das telas de Gestão de T.I. (Painel, Orçamento, Projeção,
 * Patrimônio e Análises): número de painel, percentual e link para a ficha.
 * Antes cada tela tinha a sua cópia. Seção 48: o número ganhou cor e ícone.
 */
import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { FichaAberta } from '../../utils/fichas.ts';

/** 0,93 → "93%"; sem valor → "—" */
export const pct = (v?: number) => (v === undefined ? '—' : `${Math.round(v * 100)}%`);

export type CorNumero = 'azul' | 'verde' | 'ambar' | 'vermelho' | 'violeta' | 'ciano';

/** Classes fixas (o Tailwind só gera o que aparece escrito por inteiro) */
const COR: Record<CorNumero, { fundo: string; bolha: string; valor: string }> = {
  azul: {
    fundo: 'from-blue-50/80 border-blue-100 hover:border-blue-300 dark:from-blue-950/40 dark:border-blue-900',
    bolha: 'bg-blue-600 shadow-blue-600/30',
    valor: 'text-blue-950 dark:text-blue-100',
  },
  verde: {
    fundo: 'from-emerald-50/80 border-emerald-100 hover:border-emerald-300 dark:from-emerald-950/40 dark:border-emerald-900',
    bolha: 'bg-emerald-600 shadow-emerald-600/30',
    valor: 'text-emerald-950 dark:text-emerald-100',
  },
  ambar: {
    fundo: 'from-amber-50/90 border-amber-200 hover:border-amber-400 dark:from-amber-950/40 dark:border-amber-900',
    bolha: 'bg-amber-500 shadow-amber-500/30',
    valor: 'text-amber-900 dark:text-amber-100',
  },
  vermelho: {
    fundo: 'from-red-50/90 border-red-200 hover:border-red-400 dark:from-red-950/40 dark:border-red-900',
    bolha: 'bg-red-600 shadow-red-600/30',
    valor: 'text-red-800 dark:text-red-100',
  },
  violeta: {
    fundo: 'from-violet-50/80 border-violet-100 hover:border-violet-300 dark:from-violet-950/40 dark:border-violet-900',
    bolha: 'bg-violet-600 shadow-violet-600/30',
    valor: 'text-violet-950 dark:text-violet-100',
  },
  ciano: {
    fundo: 'from-cyan-50/80 border-cyan-100 hover:border-cyan-300 dark:from-cyan-950/40 dark:border-cyan-900',
    bolha: 'bg-cyan-600 shadow-cyan-600/30',
    valor: 'text-cyan-950 dark:text-cyan-100',
  },
};

/**
 * Número de painel; com `onAbrir`, o cartão inteiro leva à tela do assunto (seção 21).
 * O tom de alerta manda na cor (problema = vermelho, atenção = âmbar); sem tom, vale `cor`.
 */
export const Numero: React.FC<{
  rotulo: string;
  valor: string;
  detalhe?: React.ReactNode;
  tom?: 'atencao' | 'problema';
  cor?: CorNumero;
  icone?: LucideIcon;
  onAbrir?: () => void;
}> = ({ rotulo, valor, detalhe, tom, cor = 'azul', icone: Icone, onAbrir }) => {
  const c = COR[tom === 'problema' ? 'vermelho' : tom === 'atencao' ? 'ambar' : cor];
  const conteudo = (
    <span className="flex items-start gap-3">
      {Icone && (
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white shadow-md ${c.bolha}`} aria-hidden="true">
          <Icone className="h-[18px] w-[18px]" />
        </span>
      )}
      <span className="min-w-0">
        <span className="block texto-aux">{rotulo}</span>
        <span className={`block text-xl font-semibold font-mono tracking-tight ${c.valor}`}>{valor}</span>
        {detalhe && <span className="block texto-aux">{detalhe}</span>}
      </span>
    </span>
  );
  const base = `rounded-xl border bg-gradient-to-br to-white p-3 min-w-0 text-left shadow-sm transition dark:to-slate-900 ${c.fundo}`;
  return onAbrir ? (
    <button type="button" onClick={onAbrir} className={`${base} hover:-translate-y-0.5 hover:shadow-md`}>
      {conteudo}
    </button>
  ) : (
    <div className={base}>{conteudo}</div>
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
