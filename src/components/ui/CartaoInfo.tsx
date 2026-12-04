/**
 * Seção 50 · Cor e ícone pelo ASSUNTO do rótulo, iguais em todo o sistema: o mesmo assunto
 * tem sempre a mesma cor (pessoa é sempre rosa, prazo sempre índigo, equipamento sempre laranja…).
 * Vermelho, âmbar e verde ficam só para alerta (tom). A primeira regra que casa vale.
 * Usado pelos números de Gestão (Numero) e pelos cartões das fichas (CartaoInfo).
 */
import React from 'react';
import {
  BarChart3,
  Building2,
  CircleCheck,
  FileSignature,
  Clock,
  KeyRound,
  Laptop,
  MapPin,
  PiggyBank,
  ShoppingCart,
  TrendingUp,
  User,
  UserCheck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface Assunto {
  cor: string;
  icone: LucideIcon;
}

const ASSUNTOS: ({ teste: RegExp } & Assunto)[] = [
  { teste: /comprometid|pedido/i, cor: '#7c3aed', icone: ShoppingCart }, // violeta
  { teste: /dispon|sobra/i, cor: '#059669', icone: CircleCheck }, // verde
  { teste: /fechamento|proje|falta até|acima do or/i, cor: '#4f46e5', icone: TrendingUp }, // índigo
  { teste: /or[çc]ad|or[çc]amento/i, cor: '#2563eb', icone: PiggyBank }, // azul
  { teste: /prazo|precisa|[úu]ltimo dia|previs|venc|vig[êe]ncia|garantia|validade|renova|reajuste|^data|^in[íi]cio|^fim|^dia /i, cor: '#4f46e5', icone: Clock }, // índigo
  { teste: /t[ée]cnico|atendente|aprova/i, cor: '#2563eb', icone: UserCheck }, // azul
  { teste: /pessoas|colaboradores|desligad|desligamento|admiss/i, cor: '#db2777', icone: Users }, // rosa
  { teste: /pessoa|colaborador|solicitante|quem|respons|usu[áa]rio|gestor|contato|cargo/i, cor: '#db2777', icone: User }, // rosa
  { teste: /equipamento|invent|imobiliz|adquirid|baixad|vida [úu]til|manuten|investido|valor atual|sem valor de compra|^item|patrim|modelo|s[ée]rie|etiqueta/i, cor: '#ea580c', icone: Laptop }, // laranja
  { teste: /local|setor|departamento|filial|centro de custo|unidade/i, cor: '#ca8a04', icone: MapPin }, // mostarda
  { teste: /fornecedor|maiores|empresa|cnpj/i, cor: '#475569', icone: Building2 }, // ardósia
  { teste: /termo|assinat/i, cor: '#64748b', icone: FileSignature }, // cinza (âmbar quando pendente, pelo tom)
  { teste: /licen|assento|linha|software|plano/i, cor: '#0d9488', icone: KeyRound }, // verde-azulado
  { teste: /gast|realizad|despesa|desperd|total|custo|rateado|valor|pre[çc]o|mensal|anual/i, cor: '#0891b2', icone: Wallet }, // ciano
];
const PADRAO: Assunto = { cor: '#64748b', icone: BarChart3 };
/** Cores dos assuntos (as mesmas das regras acima), para quem escolhe o ícone à mão */
export const COR_ASSUNTO = { pedido: '#7c3aed', prazo: '#4f46e5', pessoa: '#db2777', equipamento: '#ea580c', licenca: '#0d9488', gasto: '#0891b2', fornecedor: '#475569', local: '#ca8a04' } as const;
export const COR_ALERTA = { problema: '#dc2626', atencao: '#d97706', ok: '#059669' } as const;
export type TomInfo = keyof typeof COR_ALERTA;

export const assuntoDe = (rotulo: string): Assunto => ASSUNTOS.find((a) => a.teste.test(rotulo)) || PADRAO;

/**
 * Cartão arredondado com bolinha e ícone (mesmo padrão do topo do chamado). Vazio não aparece.
 * `tom` pinta o cartão com a cor de alerta; `icone` troca o ícone sem mudar a cor do assunto.
 */
export const CartaoInfo: React.FC<{
  rotulo: string;
  children?: React.ReactNode;
  tom?: TomInfo;
  icone?: LucideIcon;
  className?: string;
}> = ({ rotulo, children, tom, icone, className = '' }) => {
  if (children === null || children === undefined || children === '' || children === '—' || children === false) return null;
  const assunto = assuntoDe(rotulo);
  const Icone = icone || assunto.icone;
  return (
    <div
      className={`flex min-w-0 items-start gap-2.5 rounded-xl border px-3 py-2.5 ${className}`}
      style={{ background: tom ? `var(--${tom}-fundo)` : 'var(--cor-superficie)', borderColor: tom ? `var(--${tom}-borda)` : 'var(--cor-borda)' }}
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: tom ? COR_ALERTA[tom] : assunto.cor }} aria-hidden="true">
        <Icone className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="texto-aux leading-tight">{rotulo}</p>
        <div className="min-w-0 break-words font-medium" style={{ color: tom ? `var(--${tom}-texto)` : 'var(--cor-texto-forte)' }}>
          {children}
        </div>
      </div>
    </div>
  );
};

/** Grade dos cartões: colunas pela largura disponível (janela estreita = menos colunas) */
export const GradeInfo: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`grade-info ${className}`}>{children}</div>
);

/**
 * Seção 52 · Título de seção dos formulários de "Novo": bolinha com ícone (cor do assunto
 * ou cinza quando a seção não é de um assunto) + texto, no mesmo padrão dos cartões.
 */
export const TituloSecao: React.FC<{ children: React.ReactNode; icone: LucideIcon; cor?: string; className?: string }> = ({
  children,
  icone,
  cor = PADRAO.cor,
  className = '',
}) => (
  <h3 className={`secao-titulo flex items-center gap-2 ${className}`}>
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white normal-case" style={{ background: cor }} aria-hidden="true">
      {React.createElement(icone, { className: 'h-4 w-4' })}
    </span>
    <span>{children}</span>
  </h3>
);