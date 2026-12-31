/**
 * Seção 17 · Gestão financeira de T.I. — regras únicas usadas por todas as telas:
 * natureza CAPEX/OPEX, imobilizado por ano, livro do ano, orçamento, fechamento
 * estimado (com trocas de equipamento), % do orçamento, custo por setor e as
 * definições de custo por pessoa. Um número, uma conta: Orçamento, Projeção,
 * Planejamento, Exportações e gestor leem daqui (o motor de projeção da tela,
 * em utils/custosTi, delega para cá; não há segundo motor invisível).
 */
import type { Asset, CategoriaDespesa, GrupoDepreciacao, ItemPedido, VidaUtil } from '../types/index.ts';
import { diaLocal } from './formatters.ts';
import { totalCompradoDoItem } from './licencaPedido.ts';
import { anosDeVida, depreciacao, grupoDoAtivo, somarMeses } from './patrimonio.ts';

/** Rótulo único de gasto/equipamento sem setor (nunca "Geral", "Sem área" etc.) */
export const SEM_SETOR = 'Sem setor';
/** Nome do setor para exibição: o texto cadastrado ou o rótulo único */
export const rotuloSetor = (area?: string | null) => (area || '').trim() || SEM_SETOR;

export type Natureza = 'capex' | 'opex';

/** Decisão 4: limite padrão de capitalização (editável nas premissas) */
export const LIMITE_CAPITALIZACAO_PADRAO = 1200;

const c = (v: number) => Math.round(v * 100) / 100;

type AtivoNatureza = Pick<Asset, 'fiscal'> & Partial<Pick<Asset, 'categoria' | 'nome' | 'modelo' | 'grupoDepreciacao'>> & {
  natureza?: Natureza | null;
  naturezaManual?: boolean;
};

/** Equipamento: ajuste manual vence; senão CAPEX se deprecia e vale ≥ limite */
export function naturezaDoAtivo(a: AtivoNatureza, limite = LIMITE_CAPITALIZACAO_PADRAO): Natureza {
  if (a.naturezaManual && a.natureza) return a.natureza;
  const valor = Number(a.fiscal?.valorCompra) || 0;
  return grupoDoAtivo(a) !== 'nao_deprecia' && valor >= limite ? 'capex' : 'opex';
}

/**
 * Lançamento (fatura ou item de pedido): ajuste manual vence; hardware com valor
 * unitário ≥ limite e licença perpétua ≥ limite são CAPEX; o resto é OPEX.
 */
export function naturezaDoLancamento(
  l: { categoria: CategoriaDespesa; valorUnitario: number; perpetua?: boolean; natureza?: Natureza | null; naturezaManual?: boolean },
  limite = LIMITE_CAPITALIZACAO_PADRAO
): Natureza {
  if (l.naturezaManual && l.natureza) return l.natureza;
  if (l.valorUnitario < limite) return 'opex';
  if (l.categoria === 'hardware') return 'capex';
  if (l.perpetua && (l.categoria === 'software' || l.categoria === 'ia')) return 'capex';
  return 'opex';
}

// -----------------------------------------------------------------------------
// Imobilizado por ano
// -----------------------------------------------------------------------------
type AtivoImobilizado = Pick<Asset, 'id' | 'tag' | 'nome' | 'fiscal' | 'status'> &
  Partial<Pick<Asset, 'categoria' | 'modelo' | 'grupoDepreciacao' | 'setorId' | 'baixas'>>;

export interface LinhaImobilizado {
  ativoId: string;
  tag: string;
  nome: string;
  grupo: GrupoDepreciacao;
  setorId?: string;
  dataAquisicao?: string;
  custo: number;
  /** Situação em 1º/jan */
  noInicio: boolean;
  custoInicial: number;
  depAcumInicial: number;
  aquisicao: number;
  depreciacaoAno: number;
  baixa?: { data: string; custo: number; depAcum: number; valorVenda: number; resultado: number };
  /** Situação em 31/dez */
  custoFinal: number;
  depAcumFinal: number;
}

export interface TotaisImobilizado {
  custoInicial: number;
  depAcumInicial: number;
  liquidoInicial: number;
  aquisicoes: number;
  baixasCusto: number;
  baixasDepAcum: number;
  vendas: number;
  resultadoBaixas: number;
  depreciacaoAno: number;
  custoFinal: number;
  depAcumFinal: number;
  liquidoFinal: number;
}

/** Baixa vigente (não estornada) do ativo, se houver */
function baixaVigente(a: AtivoImobilizado) {
  return (a.baixas || []).find((b) => !(b as { estornadaEm?: string }).estornadaEm);
}

/**
 * Movimento do imobilizado no ano: só entram equipamentos CAPEX com valor e data de
 * compra. Depreciação linear do cadastro (mesma da ficha do ativo).
 */
export function imobilizadoDoAno(ativos: AtivoImobilizado[], ano: number, vida?: VidaUtil, limite = LIMITE_CAPITALIZACAO_PADRAO): LinhaImobilizado[] {
  const inicio = `${ano}-01-01`;
  const fimAnoAnterior = `${ano - 1}-12-31`;
  const fim = `${ano}-12-31`;
  const out: LinhaImobilizado[] = [];
  ativos.forEach((a) => {
    const aquisicao = a.fiscal?.dataAquisicao;
    const custo = Number(a.fiscal?.valorCompra) || 0;
    if (!aquisicao || !custo || aquisicao > fim) return;
    if (naturezaDoAtivo(a, limite) !== 'capex') return;
    const b = baixaVigente(a);
    const dataBaixa = b?.dataBaixa?.slice(0, 10);
    if (dataBaixa && dataBaixa < inicio) return; // saiu antes do ano
    const noInicio = aquisicao < inicio;
    const depAcumInicial = noInicio ? depreciacao(a, vida, fimAnoAnterior).acumulada : 0;
    const baixouNoAno = !!dataBaixa && dataBaixa <= fim;
    const depAteFim = depreciacao(a, vida, baixouNoAno ? dataBaixa! : fim).acumulada;
    const linha: LinhaImobilizado = {
      ativoId: a.id,
      tag: a.tag,
      nome: a.nome,
      grupo: grupoDoAtivo(a),
      setorId: a.setorId,
      dataAquisicao: aquisicao,
      custo,
      noInicio,
      custoInicial: noInicio ? custo : 0,
      depAcumInicial,
      aquisicao: noInicio ? 0 : custo,
      depreciacaoAno: c(depAteFim - depAcumInicial),
      custoFinal: baixouNoAno ? 0 : custo,
      depAcumFinal: baixouNoAno ? 0 : depAteFim,
    };
    if (baixouNoAno) {
      const venda = Number(b!.valorVenda) || 0;
      linha.baixa = { data: dataBaixa!, custo, depAcum: depAteFim, valorVenda: venda, resultado: c(venda - (custo - depAteFim)) };
    }
    out.push(linha);
  });
  return out.sort((x, y) => x.grupo.localeCompare(y.grupo) || x.tag.localeCompare(y.tag));
}

export function totaisImobilizado(linhas: LinhaImobilizado[]): TotaisImobilizado {
  const s = (f: (l: LinhaImobilizado) => number) => c(linhas.reduce((t, l) => t + f(l), 0));
  const custoInicial = s((l) => l.custoInicial);
  const depAcumInicial = s((l) => l.depAcumInicial);
  const custoFinal = s((l) => l.custoFinal);
  const depAcumFinal = s((l) => l.depAcumFinal);
  return {
    custoInicial,
    depAcumInicial,
    liquidoInicial: c(custoInicial - depAcumInicial),
    aquisicoes: s((l) => l.aquisicao),
    baixasCusto: s((l) => l.baixa?.custo || 0),
    baixasDepAcum: s((l) => l.baixa?.depAcum || 0),
    vendas: s((l) => l.baixa?.valorVenda || 0),
    resultadoBaixas: s((l) => l.baixa?.resultado || 0),
    depreciacaoAno: s((l) => l.depreciacaoAno),
    custoFinal,
    depAcumFinal,
    liquidoFinal: c(custoFinal - depAcumFinal),
  };
}

// -----------------------------------------------------------------------------
// Recorrentes, trocas e fechamento estimado (conta única Orçamento × Projeção)
// -----------------------------------------------------------------------------
export interface Premissas {
  limiteCapitalizacao?: number;
  reajustePadraoPct?: number;
  /** Custo de reposição por categoria de equipamento (sem valor: o de compra) */
  reposicao?: Record<string, number>;
}

export interface ItemRecorrente {
  origem: 'licenca' | 'contrato' | 'linha';
  id: string;
  nome: string;
  categoria: CategoriaDespesa;
  mensal: number;
  /** Fim da vigência (sem fim: indeterminado) */
  fim?: string;
  renova: boolean;
  /** Reajuste anual em % (sem índice no contrato: premissa padrão) */
  reajustePct?: number;
  /** Mês do reajuste (1–12); sem mês, no aniversário do mês corrente */
  reajusteMes?: number;
  /** Cobrança anual: pesa uma vez por ano, pelo valor cheio (mensal × 12) */
  anual?: boolean;
  /** Mês (1–12) da cobrança anual: renovação da licença ou aniversário do contrato */
  mesCobranca?: number;
  /** AAAA-MM da 1ª cobrança própria: antes disso o período já foi pago no pedido de compra */
  inicio?: string;
  /** Assentos somados por pedido: antes de `valorNovoDesde` (AAAA-MM) a cobrança sai pelo valor anterior */
  valorAnterior?: number;
  valorNovoDesde?: string;
}

const mesDe = (ano: number, mes0: number) => `${ano}-${String(mes0 + 1).padStart(2, '0')}`;
/** Índice absoluto do mês (ano*12+mês) para comparar competências */
const idxMes = (aaaamm: string) => Number(aaaamm.slice(0, 4)) * 12 + Number(aaaamm.slice(5, 7)) - 1;

/**
 * Valor do recorrente num mês do ano seguinte (motor da tela de Projeção):
 * UM reajuste (fator) sobre o valor de hoje, parando depois do fim da
 * vigência quando não renova. Cobrança anual cai inteira no mês da cobrança
 * (sem data: janeiro). É a mesma conta da simulação e do "Gerar orçamento" —
 * gerar nunca cobra mês fora da vigência nem período já pago no pedido.
 */
export function valorRecorrenteNoMes(r: Pick<ItemRecorrente, 'mensal' | 'fim' | 'renova' | 'anual' | 'mesCobranca' | 'inicio' | 'valorAnterior' | 'valorNovoDesde'>, mes: string, fatorReajuste = 1): number {
  if (!(r.mensal > 0)) return 0;
  if (r.fim && !r.renova && mes > r.fim.slice(0, 7)) return 0;
  if (r.inicio && mes < r.inicio) return 0;
  if (r.anual && Number(mes.slice(5, 7)) !== (r.mesCobranca || 1)) return 0;
  return c(valorDaCobranca(r, mes) * fatorReajuste);
}

/**
 * Valor de cada cobrança: o mensal, ou o ano inteiro na cobrança anual. Antes de
 * `valorNovoDesde` vale o valor anterior (o pedido já pagou os assentos novos).
 */
const valorDaCobranca = (r: Pick<ItemRecorrente, 'mensal' | 'anual' | 'valorAnterior' | 'valorNovoDesde'>, mes: string) => {
  if (r.valorAnterior != null && r.valorNovoDesde && mes < r.valorNovoDesde) return r.valorAnterior;
  return r.anual ? c(r.mensal * 12) : r.mensal;
};

type FaturaCobertura = { status: string; competencia: string; contratoId?: string; licencaId?: string; origemGeracao?: string };
type ContratoCobertura = { id: string; itens?: { licencaId?: string }[] };

/**
 * A cobrança do mês já está no livro? Mesma regra do banco
 * (gerar_faturas_previstas_empresa): fatura da origem na MESMA competência, não
 * cancelada nem adicional, ou automática (mesmo cancelada de propósito). Só a
 * anual sem data de cobrança usa a janela do ano, porque não há mês a conferir.
 */
function jaFaturado(dados: { faturas: FaturaCobertura[]; contratos?: ContratoCobertura[] }, r: ItemRecorrente, mes: string): boolean {
  const contratosDaLicenca = new Set(
    r.origem === 'licenca' ? (dados.contratos || []).filter((ct) => (ct.itens || []).some((i) => i.licencaId === r.id)).map((ct) => ct.id) : []
  );
  return dados.faturas.some(
    (f) =>
      ((f.status !== 'cancelada' && f.origemGeracao !== 'adicional') || f.origemGeracao === 'automatica') &&
      (r.anual && !r.mesCobranca ? cobreAno(f.competencia, mes) : f.competencia.startsWith(mes)) &&
      (r.origem === 'contrato'
        ? f.contratoId === r.id
        : r.origem === 'licenca'
          ? f.licencaId === r.id || (!!f.contratoId && contratosDaLicenca.has(f.contratoId))
          : false)
  );
}

function cobreAno(competencia: string, mes: string) {
  const depois = idxMes(mes) - idxMes(competencia);
  return competencia.slice(0, 4) === mes.slice(0, 4) || (depois >= 0 && depois <= 11);
}

export interface AnualSemFatura {
  origem: 'licenca' | 'contrato';
  id: string;
  nome: string;
  /** AAAA-MM da renovação que passou sem fatura; vazio: a licença não tem data de renovação */
  mes?: string;
}

/**
 * Cobranças anuais que a projeção não consegue cobrir sozinha, para a tela avisar:
 * renovação deste ano já passada sem fatura, ou sem data (o banco não gera fatura).
 */
export function anuaisSemFatura(
  dados: { recorrentes: ItemRecorrente[]; faturas: FaturaCobertura[]; contratos?: ContratoCobertura[] },
  agora: Date = new Date()
): AnualSemFatura[] {
  const mesCorrente = mesDe(agora.getFullYear(), agora.getMonth());
  return dados.recorrentes.flatMap((r): AnualSemFatura[] => {
    if (!r.anual || !(r.mensal > 0) || r.origem === 'linha') return [];
    const base = { origem: r.origem, id: r.id, nome: r.nome };
    if (!r.mesCobranca) return [base];
    const mes = mesDe(agora.getFullYear(), r.mesCobranca - 1);
    const naoCobrada = mes >= mesCorrente || (!!r.inicio && mes < r.inicio) || (!!r.fim && !r.renova && mes > r.fim.slice(0, 7));
    return naoCobrada || jaFaturado(dados, r, mes) ? [] : [{ ...base, mes }];
  });
}

/**
 * Recorrente que ainda falta lançar no ano (a parte "que falta" do fechamento
 * estimado). Ano passado: nada. Ano corrente: o mês corrente (se ainda não
 * faturado) e os meses seguintes até dezembro. Ano futuro: os 12 meses.
 * Cada cobrança conta uma vez só: competência já faturada (jaFaturado) não
 * volta; a cobrança anual entra só no mês dela, pelo valor cheio; o período
 * pago no pedido de compra (antes de `inicio`) não é projetado.
 * Reajuste: no mês de reajuste do contrato (ou no aniversário do mês
 * corrente, sem mês cadastrado), uma vez por ano, pelo índice do item ou
 * pela premissa padrão.
 */
export function recorrenteRestante<R extends ItemRecorrente>(
  dados: {
    recorrentes: R[];
    faturas: FaturaCobertura[];
    reajustePadraoPct?: number;
    /** Contratos com itens: licença faturada no contrato não volta como "que falta" */
    contratos?: ContratoCobertura[];
  },
  ano: number,
  agora: Date = new Date()
): { recorrente: R; mes: string; valor: number }[] {
  const anoAtual = agora.getFullYear();
  if (ano < anoAtual) return [];
  const mesCorrente = mesDe(anoAtual, agora.getMonth());
  const out: { recorrente: R; mes: string; valor: number }[] = [];
  const primeiro = ano === anoAtual ? agora.getMonth() : 0;
  dados.recorrentes.forEach((r) => {
    if (!(r.mensal > 0)) return;
    const pct = (r.reajustePct ?? dados.reajustePadraoPct ?? 5) / 100;
    for (let m = primeiro; m < 12; m++) {
      const mes = mesDe(ano, m);
      if (r.fim && mes > r.fim.slice(0, 7) && !r.renova) continue;
      if (r.inicio && mes < r.inicio) continue;
      // Anual sem data de cobrança: uma vez, no primeiro mês da janela
      if (r.anual && m !== (r.mesCobranca ? r.mesCobranca - 1 : primeiro)) continue;
      if (jaFaturado(dados, r, mes)) continue;
      // Quantos reajustes já caíram depois do mês corrente até este mês
      const mesReajuste = r.reajusteMes && r.reajusteMes >= 1 && r.reajusteMes <= 12 ? r.reajusteMes - 1 : agora.getMonth();
      let reajustes = 0;
      for (let a = anoAtual; a <= ano; a++) {
        const quando = mesDe(a, mesReajuste);
        if (idxMes(quando) > idxMes(mesCorrente) && idxMes(quando) <= idxMes(mes)) reajustes++;
      }
      out.push({ recorrente: r, mes, valor: c(valorDaCobranca(r, mes) * Math.pow(1 + pct, reajustes)) });
    }
  });
  return out.sort((a, b) => a.mes.localeCompare(b.mes));
}

// --- Trocas de equipamento (tempo de troca; mesma regra da tela de Projeção) --
export interface Reposicao {
  ativoId: string;
  nome: string;
  grupo: GrupoDepreciacao;
  categoria?: string;
  setorId?: string;
  /** AAAA-MM em que chega ao tempo de troca */
  mes: string;
  valor: number;
  natureza: Natureza;
}

/** Mês (AAAA-MM) em que o equipamento chega ao tempo de troca; sem data de compra ou sem troca: indefinido */
export function trocaPrevistaEm(a: AtivoImobilizado, vida?: VidaUtil): string | undefined {
  const anos = anosDeVida(grupoDoAtivo(a), vida);
  const compra = a.fiscal?.dataAquisicao;
  if (!anos || !compra) return undefined;
  return somarMeses(compra, anos * 12).slice(0, 7);
}

/** Equipamentos em uso que chegam ao tempo de troca entre `de` e `ate` (AAAA-MM, inclusive) */
export function reposicoesNoPeriodo(
  ativos: AtivoImobilizado[],
  de: string,
  ate: string,
  vida?: VidaUtil,
  custoReposicao: Record<string, number> = {},
  limite = LIMITE_CAPITALIZACAO_PADRAO
): Reposicao[] {
  const out: Reposicao[] = [];
  ativos.forEach((a) => {
    if (a.status === 'descartado' || baixaVigente(a)) return;
    const mes = trocaPrevistaEm(a, vida);
    if (!mes || mes < de || mes > ate) return;
    const valor = custoReposicao[a.categoria || ''] ?? (Number(a.fiscal?.valorCompra) || 0);
    if (valor > 0)
      out.push({ ativoId: a.id, nome: `${a.tag} · ${a.nome}`, grupo: grupoDoAtivo(a), categoria: a.categoria, setorId: a.setorId, mes, valor: c(valor), natureza: naturezaDoAtivo(a, limite) });
  });
  return out.sort((x, y) => x.mes.localeCompare(y.mes) || y.valor - x.valor);
}

// --- % do orçamento e orçamento do mês (contas únicas) -----------------------
/** Usado do orçamento: realizado + a pagar + comprometido (pedido aprovado sem nota) */
export const usadoDoOrcamento = (d: { realizado: number; aPagar: number; comprometido: number }) =>
  c(d.realizado + d.aPagar + d.comprometido);

/**
 * A ÚNICA conta de "% do orçamento": usado (com comprometido) ÷ orçado.
 * Sem orçado: undefined (nunca 0% nem ∞). Quem compara o FECHAMENTO estimado
 * com o orçado usa esta mesma função com o fechamento no lugar do usado —
 * e rotula como "% com o fechamento", não "% usado".
 */
export function pctDoOrcamento(usado: number, orcado: number): number | undefined {
  return orcado > 0 ? usado / orcado : undefined;
}

export interface OrcamentoMeses {
  valorAnual: number;
  /** 12 meses cadastrados; sem eles vale o fallback documentado abaixo */
  meses?: number[];
}

/**
 * Meses do orçamento: os cadastrados mandam. Fallback (só quando não há 12
 * meses cadastrados): o anual dividido por 12 — é estimativa, não cadastro.
 */
export function mesesDoOrcamento(o: OrcamentoMeses): number[] {
  if (o.meses && o.meses.length === 12) return o.meses.map((v) => Number(v) || 0);
  return Array(12).fill(c((Number(o.valorAnual) || 0) / 12));
}

/** Orçamento de um mês (0–11): soma os meses cadastrados das linhas (fallback: anual÷12) */
export function orcamentoDoMes(orcamentos: OrcamentoMeses[], mes: number): number {
  return c(orcamentos.reduce((s, o) => s + (mesesDoOrcamento(o)[mes] || 0), 0));
}

/** Orçamento mês a mês do ano (12 valores, mesma regra de orcamentoDoMes) */
export const orcamentoPorMes = (orcamentos: OrcamentoMeses[]): number[] =>
  Array.from({ length: 12 }, (_, m) => orcamentoDoMes(orcamentos, m));

// --- Fechamento estimado único ------------------------------------------------
export interface ComponenteFechamento {
  tipo: 'recorrente' | 'troca';
  mes: string;
  nome: string;
  categoria: CategoriaDespesa;
  natureza: Natureza;
  /** Setor (nome); vazio = Sem setor */
  area: string;
  valor: number;
  origemId?: string;
}

export interface FechamentoEstimado {
  realizado: number;
  /** Gasto do ano = realizado + previsto lançado (o "Gasto em AAAA" da Visão financeira) */
  gastoAno: number;
  /** Gastos já lançados que ainda são previstos (competência não terminou) */
  previstoLancado: number;
  /** Pedidos aprovados sem nota */
  comprometido: number;
  /** Recorrentes ainda sem gasto lançado até 31/12 */
  recorrenteQueFalta: number;
  /** Trocas de equipamento previstas até 31/12 */
  trocasQueFaltam: number;
  falta: number;
  fechamento: number;
  orcado: number;
  /** orçado − fechamento (negativo = estoura) */
  diferenca: number;
  /** Fechamento ÷ orçado (pctDoOrcamento) — rotular "% com o fechamento estimado" */
  pctFechamento?: number;
  /** Detalhe aberto do que falta (recorrentes e trocas, mês a mês) */
  detalhe: ComponenteFechamento[];
}

/**
 * O fechamento estimado do ano, UM só para Orçamento e Projeção:
 * realizado + previsto lançado + comprometido + recorrente que falta +
 * trocas de equipamento que faltam. O detalhe aberto vem junto para a tela
 * mostrar de onde sai cada real.
 */
export function fechamentoEstimado(d: {
  lancamentos: Lancamento[];
  detalhe: ComponenteFechamento[];
  orcado: number;
}): FechamentoEstimado {
  const soma = (s: Situacao) => c(d.lancamentos.filter((l) => l.situacao === s).reduce((t, l) => t + l.valor, 0));
  const realizado = soma('realizado');
  const previstoLancado = soma('a_pagar');
  const comprometido = soma('comprometido');
  const recorrenteQueFalta = c(d.detalhe.filter((x) => x.tipo === 'recorrente').reduce((t, x) => t + x.valor, 0));
  const trocasQueFaltam = c(d.detalhe.filter((x) => x.tipo === 'troca').reduce((t, x) => t + x.valor, 0));
  const falta = c(previstoLancado + comprometido + recorrenteQueFalta + trocasQueFaltam);
  const fechamento = c(realizado + falta);
  return {
    realizado,
    gastoAno: c(realizado + previstoLancado),
    previstoLancado,
    comprometido,
    recorrenteQueFalta,
    trocasQueFaltam,
    falta,
    fechamento,
    orcado: c(d.orcado),
    diferenca: c(d.orcado - fechamento),
    pctFechamento: pctDoOrcamento(fechamento, d.orcado),
    detalhe: [...d.detalhe].sort((a, b) => a.mes.localeCompare(b.mes) || b.valor - a.valor),
  };
}

/**
 * Linhas do "Gerar orçamento" a partir da simulação do ano seguinte:
 * recorrentes mês a mês respeitando o fim da vigência (valorRecorrenteNoMes,
 * a mesma conta da simulação), trocas no mês da troca, novas pessoas e
 * avulsos espalhados por 12. A soma das linhas bate com o total simulado.
 */
export function linhasGeradasDaProjecao(d: {
  ano: number;
  recorrentes: ItemRecorrente[];
  reajustePct: number;
  trocas: { mes: string; valor: number }[];
  novasPessoas: number;
  avulsos: number;
}): { categoria: CategoriaDespesa; natureza: Natureza; valorAnual: number; meses: number[] }[] {
  const fator = 1 + (Number(d.reajustePct) || 0) / 100;
  const mesesAno = Array.from({ length: 12 }, (_, m) => mesDe(d.ano, m));
  const porCategoria = new Map<CategoriaDespesa, number[]>();
  const pegar = (cat: CategoriaDespesa) => {
    let ms = porCategoria.get(cat);
    if (!ms) {
      ms = Array(12).fill(0);
      porCategoria.set(cat, ms);
    }
    return ms;
  };
  d.recorrentes.forEach((r) => {
    const ms = pegar(r.categoria);
    mesesAno.forEach((mes, i) => (ms[i] = c(ms[i] + valorRecorrenteNoMes(r, mes, fator))));
  });
  const hardware = pegar('hardware');
  d.trocas.forEach((t) => {
    const i = mesesAno.indexOf(t.mes);
    if (i >= 0) hardware[i] = c(hardware[i] + t.valor);
  });
  // Espalha por 12 sem perder centavo: dezembro fica com o resto
  const espalhar = (ms: number[], total: number) => {
    const parcela = Math.floor((total / 12) * 100) / 100;
    mesesAno.forEach((_, i) => (ms[i] = c(ms[i] + (i < 11 ? parcela : c(total - parcela * 11)))));
  };
  espalhar(hardware, d.novasPessoas);
  espalhar(pegar('outros'), d.avulsos);
  return [...porCategoria.entries()]
    .map(([categoria, meses]) => ({
      categoria,
      natureza: (categoria === 'hardware' ? 'capex' : 'opex') as Natureza,
      valorAnual: c(meses.reduce((s, v) => s + v, 0)),
      meses,
    }))
    .filter((l) => l.valorAnual > 0)
    .sort((a, b) => a.categoria.localeCompare(b.categoria));
}

// --- Custo por pessoa: definições rotuladas (contas diferentes, nomes diferentes)
/**
 * Três contas distintas que já se chamaram "custo por pessoa". Cada tela usa
 * o rótulo da sua definição — nunca o mesmo nome para contas diferentes.
 */
export const DEFINICOES_CUSTO_PESSOA = {
  /** Visão geral: gasto do ano (realizado + a pagar, sem comprometido) ÷ colaboradores ativos */
  gastoAnoPorPessoa: { rotulo: 'Custo por pessoa no ano', descricao: 'gasto do ano (realizado + a pagar) ÷ colaboradores ativos' },
  /** Análises › Custo por pessoa: média mensal de licenças (assento) + linhas de cada pessoa */
  mensalLicencasLinhas: { rotulo: 'Média mensal por pessoa (licenças e linhas)', descricao: 'assentos de licença + linhas telefônicas, por mês; equipamentos à parte, pelo valor de compra' },
  /** Projeção: quanto custa equipar uma pessoa nova (média de quem já tem equipamento) */
  equiparPessoa: { rotulo: 'Custo para equipar uma pessoa', descricao: 'valor de compra dos equipamentos em posse ÷ pessoas com equipamento' },
} as const;

/** Gasto do ano por pessoa (definição gastoAnoPorPessoa) */
export function gastoAnoPorPessoa(lancamentos: Lancamento[], colaboradoresAtivos: number): number | undefined {
  if (!(colaboradoresAtivos > 0)) return undefined;
  const gasto = lancamentos.filter((l) => l.situacao !== 'comprometido').reduce((s, l) => s + l.valor, 0);
  return c(gasto / colaboradoresAtivos);
}

/** Média mensal licenças+linhas por pessoa (definição mensalLicencasLinhas) */
export function mediaMensalLicencasLinhas(linhas: { mensalTotal: number }[]): number | undefined {
  if (!linhas.length) return undefined;
  return c(linhas.reduce((s, l) => s + l.mensalTotal, 0) / linhas.length);
}

/** Custo para equipar uma pessoa (definição equiparPessoa) */
export function custoEquiparPessoa(ativos: { custodianteId?: string; status: string; fiscal?: { valorCompra?: number } }[]): number {
  const porPessoa = new Map<string, number>();
  ativos.forEach((a) => {
    if (!a.custodianteId || a.status === 'descartado') return;
    porPessoa.set(a.custodianteId, (porPessoa.get(a.custodianteId) || 0) + (Number(a.fiscal?.valorCompra) || 0));
  });
  const comValor = [...porPessoa.values()].filter((v) => v > 0);
  return comValor.length ? c(comValor.reduce((s, v) => s + v, 0) / comValor.length) : 0;
}
/**
 * Ponte cadastro → recorrentes do fechamento/simulação: o mesmo custo
 * recorrente da tela Custos do período, com fim de vigência, renovação,
 * mês de reajuste, cobrança anual e, na licença comprada por pedido, o mês
 * em que a cobrança própria começa (a mesma regra do banco).
 */
export function recorrentesParaProjecao(
  linhas: { origem: 'licenca' | 'contrato' | 'linha'; id: string; nome: string; categoria: CategoriaDespesa; mensal: number }[],
  dados: {
    licencas: { id: string; dataRenovacao?: string; renovacaoAutomatica?: boolean; tipoCobranca?: 'mensal' | 'anual'; pedidoId?: string; valorAnterior?: number; valorNovoDesde?: string; moeda?: string; precoPorAssento?: boolean; valorMensal?: number }[];
    contratos: { id: string; inicio?: string; fim?: string; periodicidade?: string; reajusteMes?: number; renovacaoAutomatica?: boolean }[];
    pedidos?: { id: string; vencimento?: string }[];
  }
): ItemRecorrente[] {
  return linhas.map((l) => {
    if (l.origem === 'contrato') {
      const ct = dados.contratos.find((x) => x.id === l.id);
      const anual = ct?.periodicidade === 'anual';
      return { ...l, fim: ct?.fim, renova: !ct?.fim || !!ct?.renovacaoAutomatica, reajusteMes: ct?.reajusteMes || undefined, anual, mesCobranca: anual ? mesDoAno(ct?.inicio) : undefined };
    }
    if (l.origem === 'licenca') {
      const lic = dados.licencas.find((x) => x.id === l.id);
      // Licença: renova por padrão (assinatura); só para quando a renovação automática foi desligada
      const anual = lic?.tipoCobranca === 'anual';
      const vencimento = lic?.pedidoId ? dados.pedidos?.find((p) => p.id === lic.pedidoId)?.vencimento : undefined;
      // 1º período pago no pedido: a cobrança própria começa no 1º vencimento + 1 período
      const paga = vencimento ? idxMes(vencimento) + (anual ? 12 : 1) : undefined;
      // Assentos somados por pedido, como no banco: em reais o valor anterior; em outra moeda por
      // assento, a mesma proporção sobre a cobrança de hoje
      const emReais = (lic?.moeda || 'BRL') === 'BRL';
      const proporcional = !emReais && !!lic?.precoPorAssento && (lic.valorMensal || 0) > 0 && lic.valorAnterior != null;
      const valorAnterior = emReais ? lic?.valorAnterior : proporcional ? c(((anual ? c(l.mensal * 12) : l.mensal) * lic!.valorAnterior!) / lic!.valorMensal!) : undefined;
      return {
        ...l,
        fim: lic?.dataRenovacao,
        renova: lic?.renovacaoAutomatica !== false,
        anual,
        mesCobranca: anual ? mesDoAno(lic?.dataRenovacao) : undefined,
        inicio: paga === undefined ? undefined : mesDe(Math.floor(paga / 12), paga % 12),
        ...(emReais || proporcional ? { valorAnterior, valorNovoDesde: lic?.valorNovoDesde?.slice(0, 7) } : {}),
      };
    }
    return { ...l, renova: true };
  });
}

/**
 * Ponte do resumo do banco (Compras, sem acesso a contratos e licenças): os
 * mesmos campos de recorrentesParaProjecao, já calculados pelo banco.
 */
export function recorrentesDoResumo(
  linhas: Pick<ItemRecorrente, 'origem' | 'id' | 'nome' | 'categoria' | 'mensal'>[],
  resumo: (Pick<ItemRecorrente, 'origem' | 'id' | 'fim' | 'reajusteMes' | 'anual' | 'mesCobranca' | 'inicio' | 'valorAnterior' | 'valorNovoDesde'> & { renova?: boolean })[]
): ItemRecorrente[] {
  return linhas.map((r) => {
    const x = resumo.find((d) => d.origem === r.origem && d.id === r.id);
    return {
      ...r,
      fim: x?.fim,
      renova: x?.renova !== false,
      reajusteMes: x?.reajusteMes || undefined,
      anual: x?.anual,
      mesCobranca: x?.mesCobranca,
      inicio: x?.inicio,
      valorAnterior: x?.valorAnterior,
      valorNovoDesde: x?.valorNovoDesde,
    };
  });
}

/** Mês (1–12) de uma data AAAA-MM-DD; sem data, indefinido */
const mesDoAno = (data?: string) => Number(data?.slice(5, 7)) || undefined;

/**
 * Base dos "avulsos" do ano seguinte: gasto que não vem de contrato, licença ou
 * linha, sem equipamento nem comprometido. A compra de assinatura que já está no
 * recorrente (item de licença mensal/anual do pedido) sai da conta; em pedido
 * misto, sai só a parte dela.
 */
export function gastosAvulsos(
  lancamentos: Lancamento[],
  ano: number,
  d: { pedidos: { id: string; itens: ItemPedido[] }[]; recorrentes: { origem: string; id: string }[]; faturasDeLinha: Set<string> }
): { mes: string; valor: number }[] {
  const recorrentes = new Set(d.recorrentes.filter((r) => r.origem === 'licenca').map((r) => r.id));
  const fatiaAvulsa = (pedidoId?: string) => {
    const itens = pedidoId ? d.pedidos.find((p) => p.id === pedidoId)?.itens || [] : [];
    let total = 0;
    let assinatura = 0;
    itens.forEach((i) => {
      const v = totalCompradoDoItem(i, i.valorUnitario);
      total += v;
      if (i.tipo === 'licenca' && i.licencaCobranca !== 'unico' && i.licencaId && recorrentes.has(i.licencaId)) assinatura += v;
    });
    return total > 0 ? 1 - assinatura / total : 1;
  };
  return lancamentos
    .filter((l) => l.situacao !== 'comprometido' && !l.origem?.contrato && !l.origem?.licenca && !(l.origem?.fatura && d.faturasDeLinha.has(l.origem.fatura)) && l.categoria !== 'hardware')
    .map((l) => ({ mes: mesDe(ano, l.mes), valor: c(l.valor * fatiaAvulsa(l.origem?.pedido)) }))
    .filter((g) => g.valor !== 0);
}

// -----------------------------------------------------------------------------
// Orçamento de gestão: previsto · comprometido · a pagar · realizado · disponível
// -----------------------------------------------------------------------------
export type Situacao = 'comprometido' | 'a_pagar' | 'realizado';

/** Um lançamento do "livro" único, já classificado */
export interface Lancamento {
  situacao: Situacao;
  natureza: Natureza;
  categoria: CategoriaDespesa;
  /** Setor (nome do departamento, decisão 7); vazio = Sem setor */
  area: string;
  mes: number; // 0–11, pela competência
  valor: number;
  /** De onde veio (rateio entre áreas e link para o item na tela) */
  origem?: {
    fatura?: string;
    contrato?: string;
    licenca?: string;
    pedido?: string;
    ativo?: string;
    /** Gasto adicional (multa/ajuste) da licença/contrato: conta à parte, rotulado */
    adicional?: boolean;
    motivoAdicional?: string;
  };
}

/** Chave da linha do orçamento de gestão: natureza + categoria + área */
export const chaveGestao = (natureza: Natureza, categoria: CategoriaDespesa, area: string) => `${natureza}|${categoria}|${area.trim().toLowerCase()}`;

/** Lançamentos que compõem uma linha do orçamento de gestão (para abrir o recorte) */
export const lancamentosDaLinha = (lancs: Lancamento[], chave: string) => lancs.filter((l) => chaveGestao(l.natureza, l.categoria, l.area) === chave);

export interface LinhaGestao {
  chave: string;
  natureza: Natureza;
  categoria: CategoriaDespesa;
  /** Setor (nome); vazio exibe como Sem setor (rotuloSetor) */
  area: string;
  previsto: number;
  comprometido: number;
  aPagar: number;
  realizado: number;
  /** realizado + a pagar + comprometido (usadoDoOrcamento) */
  usado: number;
  /** previsto − usado */
  disponivel: number;
  /** Recorrente que falta até 31/12 nesta linha */
  faltaRecorrente: number;
  /** Trocas de equipamento que faltam até 31/12 nesta linha */
  faltaTrocas: number;
  /**
   * Fechamento estimado da linha: usado + recorrente que falta + trocas.
   * A soma das linhas é o fechamentoEstimado do ano (mesma conta da Projeção).
   */
  fechamentoEstimado: number;
  /** Alias de fechamentoEstimado (nome antigo da coluna) */
  projecaoDezembro: number;
  /** % usado do orçamento (pctDoOrcamento, com comprometido) */
  pct?: number;
}

/**
 * Junta orçamento, lançamentos e o que falta até dezembro (recorrentes e
 * trocas, o detalhe do fechamentoEstimado) por natureza + categoria + setor.
 * Linhas sem orçamento também aparecem.
 */
export function orcamentoDeGestao(
  orcamentos: { natureza?: Natureza | null; categoria: CategoriaDespesa; area: string; valorAnual: number }[],
  lancamentos: Lancamento[],
  restanteDoAno: { natureza: Natureza; categoria: CategoriaDespesa; area: string; valor: number; tipo?: 'recorrente' | 'troca' }[] = []
): LinhaGestao[] {
  const m = new Map<string, LinhaGestao>();
  const pegar = (natureza: Natureza, categoria: CategoriaDespesa, area: string) => {
    const chave = chaveGestao(natureza, categoria, area);
    let l = m.get(chave);
    if (!l) {
      l = { chave, natureza, categoria, area: area.trim(), previsto: 0, comprometido: 0, aPagar: 0, realizado: 0, usado: 0, disponivel: 0, faltaRecorrente: 0, faltaTrocas: 0, fechamentoEstimado: 0, projecaoDezembro: 0 };
      m.set(chave, l);
    }
    return l;
  };
  orcamentos.forEach((o) => {
    const nat = o.natureza || (o.categoria === 'hardware' ? 'capex' : 'opex');
    const l = pegar(nat, o.categoria, o.area);
    l.previsto = c(l.previsto + (Number(o.valorAnual) || 0));
  });
  lancamentos.forEach((x) => {
    const l = pegar(x.natureza, x.categoria, x.area);
    if (x.situacao === 'realizado') l.realizado = c(l.realizado + x.valor);
    else if (x.situacao === 'a_pagar') l.aPagar = c(l.aPagar + x.valor);
    else l.comprometido = c(l.comprometido + x.valor);
  });
  restanteDoAno.forEach((r) => {
    const l = pegar(r.natureza, r.categoria, r.area);
    if (r.tipo === 'troca') l.faltaTrocas = c(l.faltaTrocas + r.valor);
    else l.faltaRecorrente = c(l.faltaRecorrente + r.valor);
  });
  return [...m.values()]
    .map((l) => {
      const usado = usadoDoOrcamento(l);
      const fechamento = c(usado + l.faltaRecorrente + l.faltaTrocas);
      return {
        ...l,
        usado,
        disponivel: c(l.previsto - usado),
        fechamentoEstimado: fechamento,
        projecaoDezembro: fechamento,
        pct: pctDoOrcamento(usado, l.previsto),
      };
    })
    .sort((a, b) => a.natureza.localeCompare(b.natureza) || a.categoria.localeCompare(b.categoria) || a.area.localeCompare(b.area));
}

type FaturaLivro = {
  id: string;
  status: 'a_pagar' | 'paga' | 'cancelada';
  competencia: string;
  valor: number;
  valorPago?: number;
  licencaId?: string;
  contratoId?: string;
  pedidoId?: string;
  ativoId?: string;
  natureza?: Natureza | null;
  naturezaManual?: boolean;
  departamentoId?: string;
  categoriaDespesa?: CategoriaDespesa | null;
  origemGeracao?: string;
  motivoAdicional?: string;
};
type OrigemLivro = {
  id: string;
  categoriaDespesa?: CategoriaDespesa | null;
  centroCusto?: string;
  departamentoId?: string;
  /** Itens do contrato (para saber quais licenças ele fatura) */
  itens?: { licencaId?: string }[];
};

/**
 * O "livro" único do ano: faturas pagas (realizado) e a pagar, pedidos aprovados
 * ainda sem fatura (comprometido) e equipamentos comprados sem pedido nem fatura
 * (realizado CAPEX/OPEX pela regra). Área = departamento; sem ele, o texto legado.
 */
export function lancamentosDoLivro(
  dados: {
    faturas: FaturaLivro[];
    contratos: (OrigemLivro & { tipo?: string })[];
    licencas: OrigemLivro[];
    pedidos: { id: string; status: string; categoria?: CategoriaDespesa; area?: string; departamentoId?: string; valor: number; competencia?: string }[];
    ativos: (AtivoNatureza & { id: string; setorId?: string; pedidoId?: string })[];
    departamentos: { id: string; nome: string }[];
    categoriaDoTipo?: (tipo: string) => CategoriaDespesa;
  },
  ano: number,
  limite = LIMITE_CAPITALIZACAO_PADRAO,
  agora: Date = new Date()
): Lancamento[] {
  // Seção 42: sem baixa manual — o gasto é previsto até a competência terminar e vira realizado sozinho
  const mesCorrente = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
  const nomeDep = (id?: string) => (id ? dados.departamentos.find((d) => d.id === id)?.nome || '' : '');
  const area = (depId?: string, legado?: string) => nomeDep(depId) || (legado || '').trim();
  const prefixo = `${ano}-`;
  const out: Lancamento[] = [];
  const comFatura = new Set<string>();
  const ativosComFatura = new Set<string>();
  // Licença faturada no contrato: se a competência já tem fatura do contrato que a
  // cobre, a fatura lançada na licença é o mesmo gasto — conta uma vez (no contrato).
  // Gasto adicional da licença (multa, ajuste) continua contando.
  const licencaFaturadaNoContrato = new Set<string>();
  dados.faturas.forEach((f) => {
    if (f.status === 'cancelada' || !f.contratoId) return;
    const ct = dados.contratos.find((x) => x.id === f.contratoId);
    (ct?.itens || []).forEach((i) => {
      if (i.licencaId) licencaFaturadaNoContrato.add(`${i.licencaId}|${f.competencia.slice(0, 7)}`);
    });
  });

  dados.faturas.forEach((f) => {
    // Fatura cancelada não cobre o pedido nem o equipamento: eles voltam a contar como comprometido/realizado
    if (f.status !== 'cancelada') {
      if (f.pedidoId) comFatura.add(f.pedidoId);
      if (f.ativoId) ativosComFatura.add(f.ativoId);
    }
    if (f.status === 'cancelada' || !f.competencia.startsWith(prefixo)) return;
    if (
      f.licencaId &&
      !f.contratoId &&
      !f.pedidoId &&
      f.origemGeracao !== 'adicional' &&
      licencaFaturadaNoContrato.has(`${f.licencaId}|${f.competencia.slice(0, 7)}`)
    )
      return;
    let categoria: CategoriaDespesa = f.categoriaDespesa || 'outros';
    let ar = nomeDep(f.departamentoId);
    if (f.contratoId) {
      const ct = dados.contratos.find((x) => x.id === f.contratoId);
      categoria = f.categoriaDespesa || ct?.categoriaDespesa || (ct?.tipo && dados.categoriaDoTipo ? dados.categoriaDoTipo(ct.tipo) : 'outros');
      ar = ar || area(ct?.departamentoId, ct?.centroCusto);
    } else if (f.licencaId) {
      const l = dados.licencas.find((x) => x.id === f.licencaId);
      categoria = f.categoriaDespesa || l?.categoriaDespesa || 'software';
      ar = ar || area(l?.departamentoId, l?.centroCusto);
    } else if (f.pedidoId) {
      const p = dados.pedidos.find((x) => x.id === f.pedidoId);
      categoria = f.categoriaDespesa || p?.categoria || 'hardware';
      ar = ar || area(p?.departamentoId, p?.area);
    }
    // Valor lançado (com juros/desconto no pagamento, o que sai é o valorPago)
    const valor = f.status === 'paga' && f.valorPago != null ? Number(f.valorPago) : Number(f.valor);
    // Natureza: manual vence; fatura de contrato ou licença é sempre OPEX; só pedido/avulsa usa o limite,
    // sobre o valor da fatura (não o pago com juros)
    const natureza: Natureza =
      f.naturezaManual && f.natureza
        ? f.natureza
        : f.contratoId || f.licencaId
          ? 'opex'
          : naturezaDoLancamento({ categoria, valorUnitario: Number(f.valor) }, limite);
    out.push({
      situacao: f.status === 'paga' || f.competencia.slice(0, 7) < mesCorrente ? 'realizado' : 'a_pagar',
      natureza,
      categoria,
      area: ar,
      mes: Number(f.competencia.slice(5, 7)) - 1,
      valor: c(valor),
      origem: {
        fatura: f.id,
        contrato: f.contratoId,
        licenca: f.licencaId,
        pedido: f.pedidoId,
        ativo: f.ativoId,
        adicional: f.origemGeracao === 'adicional' || undefined,
        motivoAdicional: f.origemGeracao === 'adicional' ? f.motivoAdicional : undefined,
      },
    });
  });

  // Carimbo vem em UTC: depois das 21h o corte direto caía no dia (ou ano) seguinte
  const anoCorrenteMes = (iso?: string) => {
    const dia = diaLocal(iso);
    return dia.startsWith(prefixo) ? Number(dia.slice(5, 7)) - 1 : null;
  };
  dados.pedidos
    .filter((p) => (p.status === 'aprovado' || p.status === 'comprado' || p.status === 'recebido') && !comFatura.has(p.id))
    .forEach((p) => {
      const mes = anoCorrenteMes(p.competencia);
      if (mes === null || !(p.valor > 0)) return;
      const categoria = p.categoria || 'hardware';
      out.push({ situacao: 'comprometido', natureza: naturezaDoLancamento({ categoria, valorUnitario: p.valor }, limite), categoria, area: area(p.departamentoId, p.area), mes, valor: c(p.valor), origem: { pedido: p.id } });
    });

  dados.ativos
    .filter((a) => !a.pedidoId && !ativosComFatura.has(a.id))
    .forEach((a) => {
      const mes = anoCorrenteMes(a.fiscal?.dataAquisicao);
      const valor = Number(a.fiscal?.valorCompra) || 0;
      if (mes === null || !valor) return;
      out.push({ situacao: 'realizado', natureza: naturezaDoAtivo(a, limite), categoria: 'hardware', area: nomeDep(a.setorId), mes, valor: c(valor), origem: { ativo: a.id } });
    });
  return out;
}

// -----------------------------------------------------------------------------
// Exportações para a contabilidade (mesmo layout todo mês; CSV com ;)
// -----------------------------------------------------------------------------
type Celula = string | number | undefined;

export function csvImobilizado(linhas: LinhaImobilizado[], area: (setorId?: string) => string = () => ''): { cabecalho: string[]; linhas: Celula[][] } {
  return {
    cabecalho: ['Patrimônio', 'Equipamento', 'Grupo', 'Setor', 'Aquisição', 'Custo inicial', 'Dep. acumulada inicial', 'Aquisições', 'Depreciação do ano', 'Data da baixa', 'Custo baixado', 'Dep. acumulada baixada', 'Valor de venda', 'Ganho/perda', 'Custo final', 'Dep. acumulada final', 'Líquido final'],
    linhas: linhas.map((l) => [
      l.tag,
      l.nome,
      l.grupo,
      area(l.setorId),
      l.dataAquisicao,
      l.custoInicial,
      l.depAcumInicial,
      l.aquisicao,
      l.depreciacaoAno,
      l.baixa?.data,
      l.baixa?.custo,
      l.baixa?.depAcum,
      l.baixa?.valorVenda,
      l.baixa?.resultado,
      l.custoFinal,
      l.depAcumFinal,
      c(l.custoFinal - l.depAcumFinal),
    ]),
  };
}

/** Depreciação mês a mês do ano (para o lançamento contábil mensal), por grupo */
export function depreciacaoMensal(ativos: AtivoImobilizado[], ano: number, vida?: VidaUtil, limite = LIMITE_CAPITALIZACAO_PADRAO): { grupo: GrupoDepreciacao; meses: number[] }[] {
  const fimDoMes = (m: number) => new Date(ano, m + 1, 0);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const porGrupo = new Map<GrupoDepreciacao, number[]>();
  ativos.forEach((a) => {
    if (!a.fiscal?.dataAquisicao || !(Number(a.fiscal?.valorCompra) > 0) || naturezaDoAtivo(a, limite) !== 'capex') return;
    const baixa = baixaVigente(a)?.dataBaixa?.slice(0, 10);
    const grupo = grupoDoAtivo(a);
    const meses = porGrupo.get(grupo) || Array(12).fill(0);
    let anterior = depreciacao(a, vida, `${ano - 1}-12-31`).acumulada;
    for (let m = 0; m < 12; m++) {
      const ate = iso(fimDoMes(m));
      if (baixa && baixa < ate.slice(0, 8) + '01') break; // já baixado antes deste mês
      const atual = depreciacao(a, vida, baixa && baixa < ate ? baixa : ate).acumulada;
      meses[m] = c(meses[m] + atual - anterior);
      anterior = atual;
    }
    porGrupo.set(grupo, meses);
  });
  return [...porGrupo.entries()].map(([grupo, meses]) => ({ grupo, meses }));
}

/** Lançamentos do ano por competência com natureza, área e conta contábil */
export function csvLancamentos(lancs: Lancamento[], ano: number): { cabecalho: string[]; linhas: Celula[][] } {
  const situacao: Record<Situacao, string> = { realizado: 'Realizado', a_pagar: 'A pagar', comprometido: 'Comprometido' };
  const tipo: Record<Natureza, string> = { capex: 'Investimento', opex: 'Custo do dia a dia' };
  return {
    cabecalho: ['Competência', 'Situação', 'Tipo de gasto', 'Categoria', 'Setor', 'Valor'],
    linhas: lancs.map((l) => [`${String(l.mes + 1).padStart(2, '0')}/${ano}`, situacao[l.situacao], tipo[l.natureza], l.categoria, rotuloSetor(l.area), l.valor]),
  };
}

// -----------------------------------------------------------------------------
// Custo por setor (conta única: Planejamento, Exportações/rateio e gestor)
// -----------------------------------------------------------------------------
export interface CustoSetor {
  /** Nome do setor; sem setor é sempre SEM_SETOR */
  setor: string;
  /** Gasto do setor: realizado + a pagar (sem comprometido) = investimento + recorrente */
  valor: number;
  /** Parte investimento (CAPEX: compra de equipamentos) do gasto */
  investimento: number;
  /** Parte recorrente/dia a dia (OPEX) do gasto — nunca somada ao investimento sem rótulo */
  recorrente: number;
  realizado: number;
  aPagar: number;
  /** Pedidos aprovados sem nota do setor (à parte: não entra no valor) */
  comprometido: number;
}

/**
 * O custo por setor oficial, um só: o gasto do livro (realizado + a pagar,
 * a mesma semântica da RPC custos_area_gestor do gestor e do "gasto" do
 * Planejamento) de cada lançamento vai para o setor dele, a não ser que haja
 * rateio cadastrado (da fatura; sem ele, do contrato ou da licença). A parte
 * que o rateio não cobre fica no setor de origem. Comprometido não entra no
 * valor (vem à parte). A estimativa "pelo uso" das Análises é detalhe à
 * parte (utils/analises › custoPorAreaPeloUso), não esta conta.
 */
export function custoPorSetor(
  lancs: Lancamento[],
  rateios: { origemTipo: string; origemId: string; departamentoId: string; percentual: number }[],
  nomeDep: (id: string) => string
): CustoSetor[] {
  const m = new Map<string, CustoSetor>();
  const somar = (setor: string, situacao: Situacao, natureza: Natureza, v: number) => {
    const chave = rotuloSetor(setor);
    const x = m.get(chave) || { setor: chave, valor: 0, investimento: 0, recorrente: 0, realizado: 0, aPagar: 0, comprometido: 0 };
    if (situacao === 'realizado') x.realizado = c(x.realizado + v);
    else if (situacao === 'a_pagar') x.aPagar = c(x.aPagar + v);
    else x.comprometido = c(x.comprometido + v);
    if (situacao !== 'comprometido') {
      if (natureza === 'capex') x.investimento = c(x.investimento + v);
      else x.recorrente = c(x.recorrente + v);
    }
    x.valor = c(x.realizado + x.aPagar);
    m.set(chave, x);
  };
  const de = (tipo: string, id?: string) => (id ? rateios.filter((r) => r.origemTipo === tipo && r.origemId === id) : []);
  lancs.forEach((l) => {
    let partes = de('fatura', l.origem?.fatura);
    if (!partes.length) partes = de('contrato', l.origem?.contrato);
    if (!partes.length) partes = de('licenca', l.origem?.licenca);
    let usado = 0;
    partes.forEach((p) => {
      const v = c((l.valor * p.percentual) / 100);
      usado += v;
      somar(nomeDep(p.departamentoId), l.situacao, l.natureza, v);
    });
    if (l.valor - usado > 0.004) somar(l.area, l.situacao, l.natureza, c(l.valor - usado));
  });
  return [...m.values()]
    .filter((x) => x.valor || x.comprometido)
    .sort((a, b) => b.valor - a.valor || a.setor.localeCompare(b.setor));
}

/** Alias com o nome antigo (Exportações): mesma conta de custoPorSetor */
export function custoPorArea(
  lancs: Lancamento[],
  rateios: { origemTipo: string; origemId: string; departamentoId: string; percentual: number }[],
  nomeDep: (id: string) => string
): { area: string; valor: number }[] {
  return custoPorSetor(lancs, rateios, nomeDep).map((x) => ({ area: x.setor, valor: x.valor }));
}

/** Totais por chave (grupo, área ou local) para o relatório e a exportação */
export function imobilizadoPor(linhas: LinhaImobilizado[], chave: (l: LinhaImobilizado) => string): { chave: string; totais: TotaisImobilizado }[] {
  const m = new Map<string, LinhaImobilizado[]>();
  linhas.forEach((l) => m.set(chave(l), [...(m.get(chave(l)) || []), l]));
  return [...m.entries()].map(([k, ls]) => ({ chave: k, totais: totaisImobilizado(ls) }));
}

// -----------------------------------------------------------------------------
// Despesas por mês: realizado × a pagar (previsto lançado) × comprometido
// -----------------------------------------------------------------------------
export interface LinhaMatrizDespesas {
  chave: string;
  nome: string;
  tipo: CategoriaDespesa;
  /** Gasto do mês (realizado + a pagar) — ou o comprometido, na lista dele */
  meses: number[];
  mesesRealizado: number[];
  mesesAPagar: number[];
  total: number;
  lancamentos: Lancamento[];
}

export interface MatrizDespesas {
  /** Matriz principal: gasto = realizado + a pagar (inclui pedido já faturado) */
  gasto: LinhaMatrizDespesas[];
  /** Pedidos aprovados sem nota: à parte, nunca somados ao gasto */
  comprometido: LinhaMatrizDespesas[];
  totais: { realizado: number; aPagar: number; gasto: number; comprometido: number };
}

/**
 * A matriz de Despesas por mês numa conta só (decisão 5): realizado e
 * previsto lançado (a pagar) separados mês a mês, comprometido em lista
 * própria. `nomeDe` diz o nome da plataforma de cada lançamento.
 */
export function matrizDespesas(
  lancamentos: Lancamento[],
  nomeDe: (l: Lancamento) => string,
  agrupar: 'plataforma' | 'tipo',
  nomeTipo: (c: CategoriaDespesa) => string
): MatrizDespesas {
  const montar = (situacoes: Situacao[]): LinhaMatrizDespesas[] => {
    const mapa = new Map<string, LinhaMatrizDespesas>();
    for (const l of lancamentos) {
      if (!situacoes.includes(l.situacao)) continue;
      const nome = agrupar === 'tipo' ? nomeTipo(l.categoria) : nomeDe(l);
      const chave = agrupar === 'tipo' ? l.categoria : `${l.categoria}|${nome}`;
      const lin =
        mapa.get(chave) ||
        ({ chave, nome, tipo: l.categoria, meses: Array(12).fill(0), mesesRealizado: Array(12).fill(0), mesesAPagar: Array(12).fill(0), total: 0, lancamentos: [] } as LinhaMatrizDespesas);
      lin.meses[l.mes] = c(lin.meses[l.mes] + l.valor);
      if (l.situacao === 'realizado') lin.mesesRealizado[l.mes] = c(lin.mesesRealizado[l.mes] + l.valor);
      if (l.situacao === 'a_pagar') lin.mesesAPagar[l.mes] = c(lin.mesesAPagar[l.mes] + l.valor);
      lin.total = c(lin.total + l.valor);
      lin.lancamentos.push(l);
      mapa.set(chave, lin);
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total);
  };
  const soma = (s: Situacao) => c(lancamentos.filter((l) => l.situacao === s).reduce((t, l) => t + l.valor, 0));
  const realizado = soma('realizado');
  const aPagar = soma('a_pagar');
  return {
    gasto: montar(['realizado', 'a_pagar']),
    comprometido: montar(['comprometido']),
    totais: { realizado, aPagar, gasto: c(realizado + aPagar), comprometido: soma('comprometido') },
  };
}

// -----------------------------------------------------------------------------
// Custo por setor pelo uso (estimativa), investimento separado do recorrente
// -----------------------------------------------------------------------------
export interface LinhaSetorUso {
  /** ID do setor; '' = Sem setor */
  area: string;
  areaNome: string;
  /** Compra de equipamentos no ano (CAPEX realizado + a pagar) */
  investimento: number;
  /** Dia a dia/recorrente no ano (OPEX realizado + a pagar) */
  recorrente: number;
  /** Parte do recorrente rateada pelo uso de licenças (quem tem o assento) */
  peloUso: number;
  /** investimento + recorrente (soma rotulada, nunca coluna misturada) */
  despesas: number;
  /** Pessoas ativas cadastradas do setor (base recebida já filtrada) */
  pessoas: number;
  recorrentePorPessoa?: number;
  /** Valor de compra dos equipamentos em uso com o setor (estoque, não fluxo do ano) */
  equipamentos: number;
}

/**
 * Estimativa pelo uso (decisão 4): licença/contrato que paga licença vai
 * para o setor de quem tem o assento; o resto, para o setor do lançamento.
 * Investimento (compra de equipamento) e recorrente rateado são colunas
 * separadas — ex.: T.I. com R$ 58 mil de equipamentos e R$ 22/mês rateado
 * não viram um número só sem rótulo. Comprometido fica fora (à parte).
 */
export function custoPorSetorPeloUso(
  lancamentos: Lancamento[],
  d: {
    /** Base ativa cadastrada (sem desligados), já filtrada por quem chama */
    pessoas: { id: string; setorId?: string }[];
    licencas: { id: string; colaboradoresIds?: string[] }[];
    contratos: { id: string; itens?: { licencaId?: string }[] }[];
    departamentos?: { id: string; nome: string }[];
    equipamentos?: { setorId?: string; valor: number }[];
  }
): LinhaSetorUso[] {
  const pessoas = new Map(d.pessoas.map((p) => [p.id, p]));
  const licencas = new Map(d.licencas.map((l) => [l.id, l]));
  const contratos = new Map(d.contratos.map((x) => [x.id, x]));
  const nomePorId = new Map((d.departamentos || []).map((x) => [x.id, x.nome]));
  const idPorNome = new Map((d.departamentos || []).map((x) => [x.nome.trim().toLowerCase(), x.id]));
  const setorDoLancamento = (area: string) => {
    const texto = (area || '').trim();
    return texto ? idPorNome.get(texto.toLowerCase()) || texto : '';
  };
  const usuarios = (l: Lancamento): string[] => {
    if (l.origem?.licenca) return licencas.get(l.origem.licenca)?.colaboradoresIds || [];
    const ct = l.origem?.contrato ? contratos.get(l.origem.contrato) : undefined;
    if (!ct) return [];
    return [...new Set((ct.itens || []).flatMap((i) => (i.licencaId ? licencas.get(i.licencaId)?.colaboradoresIds || [] : [])))];
  };
  const m = new Map<string, Omit<LinhaSetorUso, 'areaNome' | 'despesas' | 'recorrentePorPessoa'>>();
  const linha = (area: string) => {
    if (!m.has(area)) m.set(area, { area, investimento: 0, recorrente: 0, peloUso: 0, pessoas: 0, equipamentos: 0 });
    return m.get(area)!;
  };
  const somar = (area: string, l: Lancamento, valor: number, peloUso: boolean) => {
    const x = linha(area);
    if (l.natureza === 'capex') x.investimento += valor;
    else x.recorrente += valor;
    if (peloUso) x.peloUso += valor;
  };
  lancamentos
    .filter((l) => l.situacao !== 'comprometido')
    .forEach((l) => {
      const us = usuarios(l);
      if (!us.length) {
        somar(setorDoLancamento(l.area), l, l.valor, false);
        return;
      }
      const parte = l.valor / us.length;
      us.forEach((id) => somar(pessoas.get(id)?.setorId || '', l, parte, true));
    });
  d.pessoas.forEach((p) => (linha(p.setorId || '').pessoas += 1));
  (d.equipamentos || []).forEach((e) => (linha(e.setorId || '').equipamentos += e.valor || 0));
  return [...m.values()]
    .map((x) => ({
      ...x,
      areaNome: x.area ? nomePorId.get(x.area) || x.area : SEM_SETOR,
      investimento: c(x.investimento),
      recorrente: c(x.recorrente),
      peloUso: c(x.peloUso),
      despesas: c(x.investimento + x.recorrente),
      equipamentos: c(x.equipamentos),
      recorrentePorPessoa: x.pessoas ? c(x.recorrente / x.pessoas) : undefined,
    }))
    .filter((x) => x.despesas || x.pessoas || x.equipamentos)
    .sort((a, b) => b.despesas - a.despesas);
}
