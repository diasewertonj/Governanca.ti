// =============================================================================
// Fase 11 · Orçamento (linhas, cópia e alertas) e pedidos de compra.
// Seção 27: o realizado do orçamento vem do livro (utils/gestaoFinanceira › lancamentosDoLivro),
// a mesma conta do Acompanhamento e do Painel executivo.
// =============================================================================
import type { CategoriaDespesa, Fatura, Orcamento, PedidoCompra, StatusPedido, TipoItemPedido, FormaAprovacao } from '../types/index.ts';
import { ROTULO_CATEGORIA, brl } from './financeiro.ts';
import { pctDoOrcamento } from './gestaoFinanceira.ts';

export const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const centavos = (v: number) => Math.round(v * 100) / 100;
const chaveArea = (a?: string) => (a || '').trim().toLowerCase();

/** 12 parcelas iguais; a diferença de centavos vai para dezembro */
export function distribuirMensal(anual: number): number[] {
  const parcela = Math.floor((anual / 12) * 100) / 100;
  const meses = Array(12).fill(parcela) as number[];
  meses[11] = centavos(anual - parcela * 11);
  return meses;
}

export const somaMeses = (meses: number[]) => centavos(meses.reduce((s, v) => s + (Number(v) || 0), 0));

/** "Copiar do ano anterior" com reajuste (%): mantém a proporção de cada mês */
export function copiarOrcamentos(origem: Orcamento[], anoOrigem: number, anoDestino: number, reajustePct: number): Omit<Orcamento, 'id'>[] {
  const fator = 1 + (Number(reajustePct) || 0) / 100;
  return origem
    .filter((o) => o.ano === anoOrigem)
    .map((o) => {
      const meses = (o.meses.length === 12 ? o.meses : distribuirMensal(o.valorAnual)).map((v) => centavos(v * fator));
      return { ano: anoDestino, categoria: o.categoria, area: o.area, natureza: o.natureza, meses, valorAnual: somaMeses(meses), observacoes: o.observacoes };
    });
}

export interface LinhaOrcamento {
  chave: string;
  orcamentoId?: string;
  categoria: CategoriaDespesa;
  area: string;
  previstoMeses: number[];
  realizadoMeses: number[];
  previsto: number;
  realizado: number;
  /** realizado ÷ previsto (sem previsto: undefined) */
  pct?: number;
  /** Projeção para dezembro no ritmo atual (só no ano corrente) */
  tendencia?: number;
}

export interface AlertaOrcamento {
  id: string;
  nivel: 'perto' | 'estourado';
  titulo: string;
  detalhe: string;
}

/** Categoria/área acima de 90% (perto) ou de 100% (estourado): pct é o % usado único (com comprometido, pctDoOrcamento) */
export function alertasOrcamento(linhas: LinhaOrcamento[], ano: number): AlertaOrcamento[] {
  return linhas
    .filter((l) => l.pct !== undefined && l.pct >= 0.9)
    .map((l) => ({
      id: `orc-${ano}-${l.chave}`,
      nivel: (l.pct! >= 1 ? 'estourado' : 'perto') as AlertaOrcamento['nivel'],
      titulo: `${ROTULO_CATEGORIA[l.categoria]}${l.area ? ` · ${l.area}` : ''}`,
      detalhe: `${Math.round(l.pct! * 100)}% do orçamento de ${ano} (${brl(l.realizado)} pagos e comprometidos de ${brl(l.previsto)})`,
    }));
}

// -----------------------------------------------------------------------------
// Pedidos de compra
// -----------------------------------------------------------------------------
export const ROTULO_STATUS_PEDIDO: Record<StatusPedido, string> = {
  rascunho: 'Rascunho',
  em_cotacao: 'Em cotação',
  // Fluxo antigo: aguardando = cotação pronta esperando a aprovação (aparece como "Em cotação")
  aguardando: 'Em cotação',
  aprovado: 'Aprovado',
  recusado: 'Devolvido',
  comprado: 'Comprado',
  recebido: 'Recebido',
  cancelado: 'Cancelado',
};

/** Rótulo da situação levando em conta a devolução para ajuste (cotação reaberta):
 *  o status continua em_cotacao, mas quem lê precisa ver "Devolvido" no título/lista. */
export function rotuloStatusPedido(p: Pick<PedidoCompra, 'status' | 'cotacaoReaberta'>): string {
  if (p.cotacaoReaberta && (p.status === 'em_cotacao' || p.status === 'aguardando'))
    return 'Devolvido para ajuste · Em cotação';
  return ROTULO_STATUS_PEDIDO[p.status];
}

export const SELO_STATUS_PEDIDO: Record<StatusPedido, string> = {
  rascunho: 'selo-neutro',
  em_cotacao: 'selo-info',
  aguardando: 'selo-atencao',
  aprovado: 'selo-info',
  recusado: 'selo-problema',
  comprado: 'selo-info',
  recebido: 'selo-ok',
  cancelado: 'selo-neutro',
};

export const ROTULO_TIPO_ITEM: Record<TipoItemPedido, string> = {
  equipamento: 'Equipamento',
  acessorio: 'Acessório do estoque',
  licenca: 'Assentos de licença',
  servico: 'Serviço',
};

/** Ordem do fluxo (para a linha do tempo); pedido "Outros" não passa pela cotação da T.I. */
// Seção 15 (fluxo enxuto): cotação → aprovação registrada → compra → recebimento
export const FLUXO_PEDIDO: StatusPedido[] = ['rascunho', 'em_cotacao', 'aprovado', 'comprado', 'recebido'];
export const fluxoDoPedido = (_p?: Pick<PedidoCompra, 'tipoPedido'>) => FLUXO_PEDIDO;

export const ROTULO_FORMA_APROVACAO: Record<FormaAprovacao, string> = {
  pessoalmente: 'pessoalmente',
  email: 'por e-mail',
  mensagem: 'por mensagem',
  sistema: 'no sistema',
  outro: 'outra forma',
};

/**
 * De quem é a vez (revisão 04/12): a T.I. (ou Compras, no pedido "Outros") inclui as opções de compra;
 * com a cotação pronta, a aprovação é registrada pelo administrador da T.I. ou por Compras, ou o
 * gestor de quem pediu aprova ele mesmo; Compras compra; a T.I. recebe (Compras, no "Outros").
 */
export type VezPedido = 'solicitante' | 'ti_cotacao' | 'compras_cotacao' | 'aprovacao' | 'compras_compra' | 'recebimento' | null;
type DadosVez = Pick<PedidoCompra, 'status' | 'gestorId' | 'tipoPedido' | 'cotacoes' | 'itens' | 'cotacaoReaberta'>;

/** Cotação pronta: cada item tem pelo menos uma opção de compra (no fluxo antigo, "aguardando") */
export function cotacaoPronta(p: Pick<PedidoCompra, 'status' | 'cotacoes' | 'itens'>): boolean {
  if (p.status === 'aguardando') return true;
  if (p.cotacoes.some((c) => !c.itemId)) return true;
  return p.itens.length > 0 && p.itens.every((i) => p.cotacoes.some((c) => c.itemId === i.id));
}

export function vezDoPedido(p: DadosVez): VezPedido {
  switch (p.status) {
    case 'rascunho':
    case 'recusado':
      return 'solicitante';
    case 'em_cotacao':
    case 'aguardando':
      // Devolvido para ajuste: a vez volta para quem cota, mesmo com a cotação pronta
      if (p.cotacaoReaberta) return p.tipoPedido === 'outros' ? 'compras_cotacao' : 'ti_cotacao';
      if (cotacaoPronta(p)) return 'aprovacao';
      return p.tipoPedido === 'outros' ? 'compras_cotacao' : 'ti_cotacao';
    case 'aprovado':
      return 'compras_compra';
    case 'comprado':
      return 'recebimento';
    default:
      return null;
  }
}

/** O pedido espera uma ação desta pessoa? (contador do menu, "sua vez", Início e notificações) */
export function esperaPorMim(p: PedidoCompra, papel: string, eu?: string): boolean {
  const ti = papel === 'ti_admin' || papel === 'ti_suporte';
  const compraOuAdmin = papel === 'compras' || papel === 'ti_admin';
  switch (vezDoPedido(p)) {
    case 'solicitante':
      return p.status === 'recusado' && !!eu && p.solicitanteId === eu;
    case 'ti_cotacao':
      return ti;
    case 'compras_cotacao':
      return compraOuAdmin;
    case 'aprovacao':
      // Quem pediu nunca aprova o próprio pedido
      if (eu && p.solicitanteId === eu) return false;
      return compraOuAdmin || (!!eu && p.gestorId === eu);
    case 'compras_compra':
      return compraOuAdmin;
    case 'recebimento':
      return p.tipoPedido === 'outros' ? compraOuAdmin : ti;
    default:
      return false;
  }
}
/** Valor do pedido: o final (comprado), a cotação vencedora ou a soma estimada dos itens */
export function valorDoPedido(p: Pick<PedidoCompra, 'valorFinal' | 'cotacoes' | 'itens'>): number {
  if (p.valorFinal != null) return p.valorFinal;
  // Cotação antiga (do pedido inteiro): valor total
  const geral = p.cotacoes.find((c) => c.vencedora && !c.itemId);
  if (geral) return geral.valor;
  // Seção 14: por item, a opção escolhida (valor unitário), o estimado do item ou, sem nenhum dos dois, a opção mais barata
  return centavos(p.itens.reduce((s, i) => s + i.quantidade * (unitarioDoItem(p, i) || 0), 0));
}

/** Unitário do item para o valor do pedido: a opção escolhida, o estimado ou a opção mais barata */
export function unitarioDoItem(p: Pick<PedidoCompra, 'cotacoes'>, i: Pick<PedidoCompra['itens'][number], 'id' | 'valorUnitario'>): number | undefined {
  const escolhida = opcaoEscolhida(p, i.id)?.valor;
  if (escolhida) return escolhida;
  if (i.valorUnitario) return i.valorUnitario;
  const valores = opcoesDoItem(p, i.id).map((o) => o.valor).filter((v) => v > 0);
  return valores.length ? Math.min(...valores) : undefined;
}

/** Opções de um item (seção 14) e a escolhida */
export const opcoesDoItem = (p: Pick<PedidoCompra, 'cotacoes'>, itemId: string) => p.cotacoes.filter((c) => c.itemId === itemId);
export const opcaoEscolhida = (p: Pick<PedidoCompra, 'cotacoes'>, itemId: string) => p.cotacoes.find((c) => c.itemId === itemId && c.vencedora);

/** Itens com opções e sem a escolhida (aprovar exige escolher) */
export function itensSemEscolha(p: Pick<PedidoCompra, 'cotacoes' | 'itens'>): string[] {
  return p.itens.filter((i) => opcoesDoItem(p, i.id).length > 0 && !opcaoEscolhida(p, i.id)).map((i) => i.descricao);
}

/** Pedido que ainda vai virar gasto (aprovado ou comprado e não pago) */
export function comprometidoNoOrcamento(p: PedidoCompra, faturas: Fatura[]): boolean {
  if (p.status === 'aprovado') return true;
  if (p.status !== 'comprado' && p.status !== 'recebido') return false;
  const f = faturas.find((x) => x.pedidoId === p.id && x.status !== 'cancelada');
  return !f || f.status !== 'paga';
}

export interface ImpactoOrcamento {
  ano: number;
  previsto: number;
  realizado: number;
  comprometido: number;
  pedido: number;
  saldoDepois: number;
  pctDepois?: number;
  semOrcamento: boolean;
}

/** O que aprovar este pedido faz com o orçamento da categoria/área no ano */
export function impactoNoOrcamento(
  p: PedidoCompra,
  linhas: LinhaOrcamento[],
  pedidos: PedidoCompra[],
  faturas: Fatura[],
  ano: number
): ImpactoOrcamento {
  const linha = linhas.find((l) => l.categoria === p.categoria && chaveArea(l.area) === chaveArea(p.area));
  const previsto = linha?.previsto || 0;
  const realizado = linha?.realizado || 0;
  const comprometido = centavos(
    pedidos
      .filter((x) => x.id !== p.id && x.categoria === p.categoria && chaveArea(x.area) === chaveArea(p.area))
      .filter((x) => comprometidoNoOrcamento(x, faturas))
      .reduce((s, x) => s + valorDoPedido(x), 0)
  );
  const pedido = valorDoPedido(p);
  const saldoDepois = centavos(previsto - realizado - comprometido - pedido);
  return {
    ano,
    previsto,
    realizado,
    comprometido,
    pedido,
    saldoDepois,
    pctDepois: pctDoOrcamento(realizado + comprometido + pedido, previsto),
    semOrcamento: !linha || previsto === 0,
  };
}

/** O que falta para o pedido andar (texto curto da lista, da ficha e do Precisa de atenção) */
export function proximoPasso(p: DadosVez & Pick<PedidoCompra, 'gestorNome'>): string {
  switch (vezDoPedido(p)) {
    case 'solicitante':
      return p.status === 'recusado' ? 'quem pediu responde e reenvia, ou cancela' : 'enviar para cotação';
    case 'ti_cotacao':
      return 'a T.I. inclui as opções de compra';
    case 'compras_cotacao':
      return 'Compras inclui as opções de compra';
    case 'aprovacao':
      return `aprovação (admin da T.I., Compras${p.gestorId ? ` ou o gestor${p.gestorNome ? ` ${p.gestorNome}` : ''}` : ''})`;
    case 'compras_compra':
      return 'Compras registra a compra';
    case 'recebimento':
      return p.tipoPedido === 'outros' ? 'Compras registra o recebimento' : 'a T.I. registra o recebimento';
    default:
      return '';
  }
}

/** A ação desta pessoa no pedido (faixa "Sua vez" da ficha) */
export function minhaVez(p: PedidoCompra, papel: string, eu?: string): string {
  if (!esperaPorMim(p, papel, eu)) return '';
  switch (vezDoPedido(p)) {
    case 'solicitante':
      return 'o pedido foi devolvido. Responda o que foi pedido e reenvie, ou cancele.';
    case 'ti_cotacao':
    case 'compras_cotacao':
      return 'inclua as opções de compra de cada item em "Editar cotação".';
    case 'aprovacao':
      return p.gestorId === eu && papel !== 'ti_admin' && papel !== 'compras'
        ? 'você é o gestor de quem pediu: confira os valores e aprove, ou peça ajuste na conversa.'
        : 'a cotação está pronta. Registre quem aprovou (ou devolva).';
    case 'compras_compra':
      return 'registre a compra com a nota fiscal (gera a fatura).';
    case 'recebimento':
      return 'confira o que chegou e registre o recebimento.';
    default:
      return '';
  }
}
/** Quem é avisado em cada etapa (texto da ficha; as notificações derivam de esperaPorMim) */
export function quemEhAvisado(p: DadosVez & Pick<PedidoCompra, 'gestorNome' | 'solicitanteNome'>): string {
  switch (vezDoPedido(p)) {
    case 'solicitante':
      return p.status === 'recusado' ? 'Quem pediu é avisado da devolução e do motivo.' : '';
    case 'ti_cotacao':
      return 'A T.I. é avisada para incluir as opções de compra.';
    case 'compras_cotacao':
      return 'Compras é avisado para incluir as opções de compra.';
    case 'aprovacao':
      return `Admin da T.I., Compras${p.gestorId ? ` e o gestor${p.gestorNome ? ` ${p.gestorNome}` : ''}` : ''} são avisados para aprovar. Quem pediu não aprova o próprio pedido.`;
    case 'compras_compra':
      return 'Compras é avisado para registrar a compra; quem pediu acompanha pela conversa.';
    case 'recebimento':
      return p.tipoPedido === 'outros'
        ? 'Compras é avisado para registrar o recebimento.'
        : 'A T.I. é avisada para registrar o recebimento; Compras e quem pediu acompanham o resultado.';
    default:
      return p.status === 'recebido' ? 'Quem pediu, Compras e a T.I. veem o recebimento concluído.' : '';
  }
}

/** Total da compra: itens + frete − desconto (parcelas dividem esse total) */
export const totalDaCompra = (subtotalItens: number, frete = 0, desconto = 0) =>
  Math.round((subtotalItens + (frete || 0) - (desconto || 0)) * 100) / 100;

/** Recebimento completo: toda quantidade já chegou */
export const recebimentoCompleto = (p: Pick<PedidoCompra, 'itens'>) =>
  p.itens.length > 0 && p.itens.every((i) => (i.quantidadeRecebida ?? 0) >= i.quantidade);
