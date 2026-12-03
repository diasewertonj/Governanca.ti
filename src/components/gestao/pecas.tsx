/**
 * Seção 27 · Peças comuns das telas de Gestão de T.I. (Painel, Orçamento, Projeção,
 * Patrimônio e Análises): número de painel, percentual e link para a ficha.
 * Antes cada tela tinha a sua cópia. Seção 48: o número ganhou cor e ícone.
 */
import React from 'react';
import { BarChart3, Building2, CircleCheck, KeyRound, Laptop, PiggyBank, ShoppingCart, TrendingUp, Users, Wallet, type LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { FichaAberta } from '../../utils/fichas.ts';

/** 0,93 → "93%"; sem valor → "—" */
export const pct = (v?: number) => (v === undefined ? '—' : `${Math.round(v * 100)}%`);

/**
 * Seção 48 · Cor e ícone pelo ASSUNTO do número, sem configurar em cada tela: o mesmo
 * assunto tem sempre a mesma cor (gasto é sempre ciano, orçamento sempre azul…).
 * Vermelho e âmbar ficam só para alerta (tom). A ordem importa: a primeira regra que casa vale.
 */
const ASSUNTOS: { teste: RegExp; cor: string; icone: LucideIcon }[] = [
  { teste: /comprometid|pedido/i, cor: '#7c3aed', icone: ShoppingCart }, // violeta
  { teste: /dispon|sobra/i, cor: '#059669', icone: CircleCheck }, // verde
  { teste: /fechamento|proje|falta até|acima do or/i, cor: '#4f46e5', icone: TrendingUp }, // índigo
  { teste: /or[çc]ad|or[çc]amento/i, cor: '#2563eb', icone: PiggyBank }, // azul
  { teste: /pessoa|colaborador|desligad/i, cor: '#db2777', icone: Users }, // rosa
  { teste: /equipamento|invent|imobiliz|adquirid|baixad|vida [úu]til|manuten|investido|valor atual|sem valor de compra/i, cor: '#ea580c', icone: Laptop }, // laranja
  { teste: /fornecedor|maiores/i, cor: '#475569', icone: Building2 }, // ardósia
  { teste: /licen|assento|linha/i, cor: '#0d9488', icone: KeyRound }, // verde-azulado
  { teste: /gast|realizad|despesa|desperd|total|custo|rateado/i, cor: '#0891b2', icone: Wallet }, // ciano
];
const PADRAO = { cor: '#64748b', icone: BarChart3 };
const ALERTA = { problema: '#dc2626', atencao: '#d97706' };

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
  onAbrir?: () => void;
}> = ({ rotulo, valor, detalhe, tom, onAbrir }) => {
  const assunto = ASSUNTOS.find((a) => a.teste.test(rotulo)) || PADRAO;
  const Icone = assunto.icone;
  const bolha = tom ? ALERTA[tom] : assunto.cor;  const estilo: React.CSSProperties | undefined = tom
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
