// =============================================================================
// Fase 11 · Orçamento (linhas, cópia e alertas) e pedidos de compra.
// Seção 27: o realizado do orçamento vem do livro (utils/gestaoFinanceira › lancamentosDoLivro),
// a mesma conta do Acompanhamento e do Painel executivo.
// =============================================================================
import type { CategoriaDespesa, Fatura, Orcamento, PedidoCompra, StatusPedido, TipoItemPedido, FormaAprovacao } from '../types/index.ts';
import { ROTULO_CATEGORIA, brl } from './financeiro.ts';
import { pctDoOrcamento } from './gestaoFinanceira.ts';
import { totalCompradoDoItem } from './licencaPedido.ts';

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

/** Meses vazios ou todos iguais: ninguém ajustou à mão, então o valor anual pode dividir sozinho */
export const mesesSemAjuste = (meses: number[]) => {
  const iguais = distribuirMensal(somaMeses(meses));
  return iguais.every((v, i) => centavos(Number(meses[i]) || 0) === v);
};

export const somaMeses = (meses: number[]) => centavos(meses.reduce((s, v) => s + (Number(v) || 0), 0));

/** Investimento ou dia a dia: o escolhido; sem escolha (linha antiga), equipamento é investimento */
export const naturezaDoOrcamento = (o: Pick<Orcamento, 'natureza' | 'categoria'>) => o.natureza || (o.categoria === 'hardware' ? 'capex' : 'opex');

/** O que não se repete no orçamento (mesma regra do índice uq_orcamento) */
export const chaveOrcamento = (o: Pick<Orcamento, 'ano' | 'categoria' | 'area' | 'natureza'>) =>
  `${o.ano}|${o.categoria}|${naturezaDoOrcamento(o)}|${o.area.trim().toLowerCase()}`;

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

/** Rótulo da situação levando em conta a devolução para ajuste (cotação reaberta) e a
 *  cotação pronta: o status continua em_cotacao, mas quem lê precisa ver em que pé está. */
export function rotuloStatusPedido(p: Pick<PedidoCompra, 'status' | 'cotacaoReaberta' | 'cotacoes' | 'itens'>): string {
  if (p.cotacaoReaberta && (p.status === 'em_cotacao' || p.status === 'aguardando'))
    return 'Devolvido para ajuste · Em cotação';
  if ((p.status === 'em_cotacao' || p.status === 'aguardando') && cotacaoPronta(p))
    return 'Cotação pronta · aguardando aprovação';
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
  licenca: 'Software / licença',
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

/** Cotação pronta: cada item tem pelo menos uma opção de compra (no fluxo antigo, "aguardando").
 *  Devolvido para ajuste (cotacaoReaberta) nunca está pronto: voltou para quem cota, mesmo
 *  mantendo as opções — salvar a cotação de novo é o que passa o pedido para a aprovação. */
export function cotacaoPronta(p: Pick<PedidoCompra, 'status' | 'cotacoes' | 'itens' | 'cotacaoReaberta'>): boolean {
  if (p.cotacaoReaberta) return false;
  if (p.status === 'aguardando') return true;
  if (p.cotacoes.some((c) => !c.itemId)) return true;
  // temOpcao: quem pediu não lê as opções da T.I., mas o banco diz que o item já foi cotado (sem preço)
  return p.itens.length > 0 && p.itens.every((i) => i.temOpcao || p.cotacoes.some((c) => c.itemId === i.id));
}

export function vezDoPedido(p: DadosVez): VezPedido {
  switch (p.status) {
    case 'rascunho':
    case 'recusado':
      return 'solicitante';
    case 'em_cotacao':
    case 'aguardando':
      // Cotação pronta (cotacaoPronta já exclui o devolvido para ajuste): vez da aprovação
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

/** Quem cota este tipo de pedido (o admin da T.I. cota qualquer um) */
export function podeCotarPedido(p: Pick<PedidoCompra, 'tipoPedido'>, papel: string): boolean {
  return papel === 'ti_admin' || (p.tipoPedido === 'outros' ? papel === 'compras' : papel === 'ti_suporte');
}

/** Elegível para aprovar/registrar a aprovação: é a vez da aprovação e espera por esta pessoa
 *  (esperaPorMim já barra quem pediu, mesmo admin ou gestor — segregação solicitante≠aprovador) */
export function podeRegistrarAprovacao(p: PedidoCompra, papel: string, eu?: string): boolean {
  return vezDoPedido(p) === 'aprovacao' && esperaPorMim(p, papel, eu);
}

export type AcaoPrimariaPedido = 'enviar' | 'editar_cotacao' | 'registrar_aprovacao' | 'aprovar' | 'registrar_compra' | 'registrar_recebimento' | null;

/** Ação primária desta pessoa na ficha, derivada da vez + esperaPorMim (nunca botão falso):
 *  aprovador elegível registra/aprova; quem pediu e cota edita a cotação (não aprova o próprio
 *  pedido); quem pediu sem cotar só acompanha (null). */
export function acaoPrimariaPedido(p: PedidoCompra, papel: string, eu?: string): AcaoPrimariaPedido {
  const souSolicitante = !!eu && p.solicitanteId === eu;
  if ((p.status === 'rascunho' && (souSolicitante || podeCotarPedido(p, papel))) || (p.status === 'recusado' && souSolicitante)) return 'enviar';
  switch (vezDoPedido(p)) {
    case 'aprovacao':
      if (podeRegistrarAprovacao(p, papel, eu)) return papel === 'ti_admin' || papel === 'compras' ? 'registrar_aprovacao' : 'aprovar';
      return souSolicitante && podeCotarPedido(p, papel) ? 'editar_cotacao' : null;
    case 'ti_cotacao':
    case 'compras_cotacao':
      return esperaPorMim(p, papel, eu) ? 'editar_cotacao' : null;
    case 'compras_compra':
      return esperaPorMim(p, papel, eu) ? 'registrar_compra' : null;
    case 'recebimento':
      return esperaPorMim(p, papel, eu) ? 'registrar_recebimento' : null;
    default:
      return null;
  }
}

/** Quem pode aprovar, nomeado (outro admin: quem pediu nunca aprova o próprio pedido).
 *  `eu` = quem está vendo: o próprio gestor lê "você", não o nome dele em 3ª pessoa. */
export function quemAprovaPedido(p: Pick<PedidoCompra, 'gestorId' | 'gestorNome'>, eu?: string): string {
  if (p.gestorId && eu && p.gestorId === eu) return 'você (gestor de quem pediu), Compras ou outro admin da T.I.';
  return `Compras, outro admin da T.I.${p.gestorId ? ` ou gestor${p.gestorNome ? ` ${p.gestorNome}` : ' de quem pediu'}` : ''}`;
}

/** 22/12: "aprovação de você" → "sua aprovação" (quando quem lê é o gestor que aprova) */
export function textoAprovacao(p: Pick<PedidoCompra, 'gestorId' | 'gestorNome'>, eu?: string): string {
  if (p.gestorId && eu && p.gestorId === eu) return 'sua aprovação, como gestor de quem pediu (Compras ou outro admin da T.I. também podem aprovar)';
  return `aprovação de ${quemAprovaPedido(p, eu)}`;
}

/** Etapas da ficha: a cotação pronta tem a etapa própria "Aguardando aprovação" (o status continua em_cotacao) */
export type EtapaPedido = 'rascunho' | 'em_cotacao' | 'aguardando_aprovacao' | 'aprovado' | 'comprado' | 'recebido';
export const ETAPAS_PEDIDO: EtapaPedido[] = ['rascunho', 'em_cotacao', 'aguardando_aprovacao', 'aprovado', 'comprado', 'recebido'];
export const ROTULO_ETAPA_PEDIDO: Record<EtapaPedido, string> = {
  rascunho: 'Rascunho',
  em_cotacao: 'Em cotação',
  aguardando_aprovacao: 'Aguardando aprovação',
  aprovado: 'Aprovado',
  comprado: 'Comprado',
  recebido: 'Recebido',
};
/** Índice da etapa de uma situação (-1 = devolvido/cancelado). `pronta` = cotação pronta. */
export function indiceEtapa(status: StatusPedido | undefined, pronta = false): number {
  if (status === 'aguardando' || (status === 'em_cotacao' && pronta)) return ETAPAS_PEDIDO.indexOf('aguardando_aprovacao');
  return ETAPAS_PEDIDO.indexOf(status as EtapaPedido);
}
export const etapaAtualDoPedido = (p: Pick<PedidoCompra, 'status' | 'cotacoes' | 'itens' | 'cotacaoReaberta'>) =>
  indiceEtapa(p.status, cotacaoPronta(p));

/** Preço por unidade alto demais para ser engano comum (digitou centavos sem vírgula): pede conferência */
export function conferirPreco(valor?: number): string {
  if (valor === undefined || !Number.isFinite(valor) || valor < 100000) return '';
  return `Confira: ${brl(valor)} por unidade. Digite em reais, com vírgula nos centavos (ex.: 4.500,00).`;
}

/** De quem é a vez, em texto curto (subtítulo da ficha; não é "(a T.I. cota)" fixo) */
export function descricaoVezPedido(p: DadosVez & Pick<PedidoCompra, 'gestorNome'>, eu?: string): string {
  switch (vezDoPedido(p)) {
    case 'solicitante':
      return p.status === 'recusado' ? 'aguardando quem pediu responder' : 'aguardando envio para cotação';
    case 'ti_cotacao':
      return p.cotacaoReaberta ? 'a T.I. ajusta a cotação' : 'a T.I. está cotando';
    case 'compras_cotacao':
      return p.cotacaoReaberta ? 'Compras ajusta a cotação' : 'Compras está cotando';
    case 'aprovacao':
      return p.gestorId && eu && p.gestorId === eu ? 'aguardando sua aprovação' : `aprovação com ${quemAprovaPedido(p, eu)}`;
    case 'compras_compra':
      return 'aguardando Compras registrar a compra';
    case 'recebimento':
      return p.tipoPedido === 'outros' ? 'aguardando Compras registrar o recebimento' : 'aguardando a T.I. registrar o recebimento';
    default:
      return p.tipoPedido === 'outros' ? 'pedido Outros' : 'pedido de T.I.';
  }
}
/** Valor do pedido: o final (comprado), a cotação vencedora ou a soma estimada dos itens */
/** 23/12: período do valor do pedido — só licenças com a mesma cobrança recorrente viram "/mês" ou "/ano"; o resto é gasto único */
export function periodoDoPedido(p: Pick<PedidoCompra, 'itens'>): 'mensal' | 'anual' | 'unico' {
  const c = p.itens.length > 0 && p.itens.every((i) => i.tipo === 'licenca') ? new Set(p.itens.map((i) => i.licencaCobranca || 'unico')) : null;
  if (!c || c.size !== 1) return 'unico';
  const [v] = [...c];
  return v === 'mensal' || v === 'anual' ? v : 'unico';
}

/** Soma de pedidos sem misturar períodos: gasto único, por mês e por ano separados */
export function totaisPorPeriodo(lista: Pick<PedidoCompra, 'itens' | 'valorFinal' | 'cotacoes'>[]): Record<'mensal' | 'anual' | 'unico', number> {
  const r = { mensal: 0, anual: 0, unico: 0 };
  for (const p of lista) r[periodoDoPedido(p)] += valorDoPedido(p);
  return { mensal: centavos(r.mensal), anual: centavos(r.anual), unico: centavos(r.unico) };
}
export function valorDoPedido(p: Pick<PedidoCompra, 'valorFinal' | 'cotacoes' | 'itens'>): number {
  if (p.valorFinal != null) return p.valorFinal;
  // Cotação antiga (do pedido inteiro): valor total
  const geral = p.cotacoes.find((c) => c.vencedora && !c.itemId);
  if (geral) return geral.valor;
  // Seção 14: por item, a opção escolhida (valor unitário), o estimado do item ou, sem nenhum dos dois, a opção mais barata
  // 23/12: licença com valor fechado entra pelo valor do plano (sem × assentos)
  return centavos(p.itens.reduce((s, i) => s + totalCompradoDoItem(i, unitarioDoItem(p, i)), 0));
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
export function proximoPasso(p: DadosVez & Pick<PedidoCompra, 'gestorNome'>, eu?: string): string {
  switch (vezDoPedido(p)) {
    case 'solicitante':
      return p.status === 'recusado' ? 'quem pediu responde e reenvia, ou cancela' : 'enviar para cotação';
    case 'ti_cotacao':
      return 'a T.I. inclui as opções de compra';
    case 'compras_cotacao':
      return 'Compras inclui as opções de compra';
    case 'aprovacao':
      return textoAprovacao(p, eu);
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
        ? 'você é o gestor de quem pediu: confira os valores e o fornecedor e aprove, devolva para ajuste ou recuse.'
        : 'a cotação está pronta. Registre quem aprovou, devolva para ajuste ou recuse.';
    case 'compras_compra':
      return 'registre a compra com a nota fiscal (gera a fatura).';
    case 'recebimento':
      return 'confira o que chegou e registre o recebimento.';
    default:
      return '';
  }
}
/** Acompanhamento de cada etapa (texto da ficha): sem SMTP, não se afirma que alguém foi
 *  avisado — diz-se de quem é a vez e que o acompanhamento é pelo pedido. */
export function quemEhAvisado(p: DadosVez & Pick<PedidoCompra, 'gestorNome' | 'solicitanteNome'> & { solicitanteId?: string }, eu?: string): string {
  switch (vezDoPedido(p)) {
    case 'solicitante':
      return p.status === 'recusado' ? 'Devolvido a quem pediu, com o motivo no pedido; acompanhe pelo pedido.' : '';
    case 'ti_cotacao':
      return 'Aguardando a T.I. incluir as opções de compra; acompanhe pelo pedido.';
    case 'compras_cotacao':
      return 'Aguardando Compras incluir as opções de compra; acompanhe pelo pedido.';
    case 'aprovacao':
      // Reteste 23/12 (F): a frase do próprio pedido só para quem pediu; os outros leem só de quem é a vez
      return `Aguardando ${textoAprovacao(p, eu)}${eu && p.solicitanteId === eu ? ' — você não aprova o próprio pedido' : ''}; acompanhe pelo pedido.`;
    case 'compras_compra':
      return 'Aguardando Compras registrar a compra; acompanhe pelo pedido.';
    case 'recebimento':
      return p.tipoPedido === 'outros'
        ? 'Aguardando Compras registrar o recebimento; acompanhe pelo pedido.'
        : 'Aguardando a T.I. registrar o recebimento; acompanhe pelo pedido.';
    default:
      return p.status === 'recebido' ? 'Recebimento concluído; veja o resultado no pedido.' : '';
  }
}

/** Total da compra: itens + frete − desconto (parcelas dividem esse total) */
export const totalDaCompra = (subtotalItens: number, frete = 0, desconto = 0) =>
  Math.round((subtotalItens + (frete || 0) - (desconto || 0)) * 100) / 100;

/** Recebimento completo: toda quantidade já chegou */
export const recebimentoCompleto = (p: Pick<PedidoCompra, 'itens'>) =>
  p.itens.length > 0 && p.itens.every((i) => (i.quantidadeRecebida ?? 0) >= i.quantidade);

// -----------------------------------------------------------------------------
// Achados do teste "como usuário" (22/12)
// -----------------------------------------------------------------------------
const semAcentoMinusculo = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/** Nome de quem vende a opção: fornecedor do cadastro, o nome que o banco mandou (gestor) ou a loja */
export function nomeDaOpcao(o: Pick<PedidoCompra['cotacoes'][number], 'fornecedorId' | 'fornecedorNome' | 'loja' | 'link'>, fornecedores: { id: string; nome: string }[]): string {
  const doLink = (/^https?:\/\/(?:www\.)?([^/:]+)/i.exec(o.link || '') || [])[1];
  return fornecedores.find((f) => f.id === o.fornecedorId)?.nome || o.fornecedorNome || o.loja || doLink || 'Loja não informada';
}

/**
 * Registrar compra (achados 21/44): começa com o que foi aprovado — o fornecedor (do cadastro ou
 * a loja da opção escolhida, ligada ao cadastro quando o nome bate) e o unitário de cada item
 * (gravado na aprovação, senão a opção escolhida ou a única opção).
 */
export function sugestaoDaCompra(
  p: Pick<PedidoCompra, 'fornecedorId' | 'cotacoes' | 'itens'>,
  fornecedores: { id: string; nome: string; ativo?: boolean }[]
): { fornecedorId: string; loja: string; link: string; valores: Record<string, number | undefined> } {
  const escolhidas = p.itens.map((i) => opcaoEscolhida(p, i.id) || (opcoesDoItem(p, i.id).length === 1 ? opcoesDoItem(p, i.id)[0] : undefined)).filter((o) => !!o);
  const geral = p.cotacoes.find((c) => c.vencedora && !c.itemId);
  const comFornecedor = [geral, ...escolhidas].find((o) => o?.fornecedorId);
  const comLoja = escolhidas.find((o) => o?.loja?.trim());
  const lojaCadastrada = comLoja ? fornecedores.find((f) => f.ativo !== false && semAcentoMinusculo(f.nome) === semAcentoMinusculo(comLoja.loja || '')) : undefined;
  const fornecedorId = p.fornecedorId || comFornecedor?.fornecedorId || lojaCadastrada?.id || '';
  const valores = Object.fromEntries(
    p.itens.map((i) => {
      if (i.valorUnitario != null && i.valorUnitario > 0) return [i.id, i.valorUnitario];
      const o = opcaoEscolhida(p, i.id) || (opcoesDoItem(p, i.id).length === 1 ? opcoesDoItem(p, i.id)[0] : undefined);
      if (o && o.valor > 0) return [i.id, o.valor];
      // Cotação antiga do pedido inteiro com um item só: o unitário sai do total
      if (geral && p.itens.length === 1 && i.quantidade > 0) return [i.id, Math.round((geral.valor / i.quantidade) * 100) / 100];
      return [i.id, i.valorUnitario];
    })
  );
  return {
    fornecedorId,
    loja: fornecedorId ? '' : comLoja?.loja?.trim() || '',
    link: fornecedorId ? '' : comLoja?.link || '',
    valores,
  };
}

/** Etapa "Aguardando aprovação" (achado 20): a última cotação concluída (depois da última devolução) */
export function cotacaoConcluidaEm(p: Pick<PedidoCompra, 'eventos'>): PedidoCompra['eventos'][number] | undefined {
  return [...p.eventos].reverse().find((e) => e.campo === 'cotacao');
}

/** Setor do pedido novo: o de quem pede (quando o cadastro tem), senão vazio para escolher */
export function setorDeQuemPede(pessoa: { setorId?: string } | undefined | null, setores: { id: string; nome: string }[]): string {
  return setores.find((s) => s.id === pessoa?.setorId)?.nome || '';
}

/** Coluna Valor na lista: equipe (T.I./Compras) sempre; o gestor nos pedidos da equipe dele */
export const veValorNaLista = (p: Pick<PedidoCompra, 'gestorId'>, equipe: boolean, eu?: string) => equipe || (!!eu && p.gestorId === eu);

/** Reteste 23/12 (E): "Gastos e notas fiscais" não é item de menu; Compras e o admin chegam por aqui */
export const CAMINHO_GASTOS = 'Visão financeira › Gastos e notas fiscais';

/** Reteste 23/12: o texto do recebimento diz o que vai junto, sem prometer NF que não veio */
export function dadosConferidosRecebimento(temNf: boolean): string {
  return temNf
    ? 'com NF, fornecedor, valor, garantia e configuração conferidos'
    : 'com fornecedor, valor, garantia e configuração conferidos (sem número da NF: entram sem nota; dá para anexar depois na ficha do pedido)';
}
