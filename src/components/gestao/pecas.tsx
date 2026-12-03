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

/** Cor da bolha do ícone (fixa: o tema escuro não troca hex inline) */
const BOLHA: Record<CorNumero, string> = {
  azul: '#2563eb',
  verde: '#059669',
  ambar: '#d97706',
  vermelho: '#dc2626',
  violeta: '#7c3aed',
  ciano: '#0891b2',
};

/**
 * Número de painel; com `onAbrir`, o cartão inteiro leva à tela do assunto (seção 21).
 * Seção 48: bolha colorida com ícone; o alerta (problema/atenção) pinta o cartão com as
 * cores de status do padrão, que já mudam no tema escuro.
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
  const bolha = BOLHA[tom === 'problema' ? 'vermelho' : tom === 'atencao' ? 'ambar' : cor];
  const estilo: React.CSSProperties | undefined = tom
    ? { background: `var(--${tom}-fundo)`, borderColor: `var(--${tom}-borda)` }
    : undefined;
  const conteudo = (
    <span className="flex items-start gap-3">
      {Icone && (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white" style={{ background: bolha }} aria-hidden="true">
          <Icone className="h-[18px] w-[18px]" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block texto-aux">{rotulo}</span>
        <span className="block text-lg font-semibold font-mono" style={{ color: tom ? `var(--${tom}-texto)` : 'var(--cor-texto-forte)' }}>
          {valor}
        </span>
        {detalhe && <span className="block texto-aux">{detalhe}</span>}
      </span>
    </span>
  );
  return onAbrir ? (
    <button type="button" onClick={onAbrir} className="cartao p-3 min-w-0 text-left transition hover:border-blue-300 hover:shadow-md" style={estilo}>
      {conteudo}
    </button>
  ) : (
    <div className="cartao p-3 min-w-0" style={estilo}>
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
