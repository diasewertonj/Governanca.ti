/**
 * Seção 42 · Custos da T.I.: regras únicas das telas Visão geral, Gastos e notas fiscais,
 * Orçamento e projeção e Valor do inventário. O Nexus não controla pagamento: o gasto é
 * "a pagar" até a competência terminar e vira "realizado" sozinho, sem baixa manual.
 */
import type { Asset, CategoriaDespesa, GrupoDepreciacao, MotivoBaixa, VidaUtil } from '../types/index.ts';
import {
  LIMITE_CAPITALIZACAO_PADRAO,
  custoEquiparPessoa,
  fechamentoEstimado,
  naturezaDoAtivo,
  reposicoesNoPeriodo as reposicoesUnicas,
  trocaPrevistaEm as trocaUnica,
  valorRecorrenteNoMes,
  type Lancamento,
  type Reposicao,
} from './gestaoFinanceira.ts';
import { aquisicoesRecentes, depreciacao, grupoDoAtivo, valorAtualDepreciado, type Depreciacao } from './patrimonio.ts';

export type { Reposicao };

const c = (v: number) => Math.round(v * 100) / 100;
const mesIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// -----------------------------------------------------------------------------
// Situação do gasto (derivada, sem baixa manual)
// -----------------------------------------------------------------------------
export type SituacaoGasto = 'previsto' | 'realizado' | 'cancelado';

export const ROTULO_SITUACAO_GASTO: Record<SituacaoGasto, string> = { previsto: 'A pagar', realizado: 'Realizado', cancelado: 'Cancelado' };

/**
 * A pagar enquanto a competência não terminou; realizado depois (ou se já foi marcado
 * como pago no passado). Cancelado continua cancelado.
 */
export function situacaoDoGasto(f: { status: string; competencia: string }, agora: Date = new Date()): SituacaoGasto {
  if (f.status === 'cancelada') return 'cancelado';
  if (f.status === 'paga') return 'realizado';
  return (f.competencia || '').slice(0, 7) < mesIso(agora) ? 'realizado' : 'previsto';
}

// -----------------------------------------------------------------------------
// Ano atual: realizado até hoje + o que falta até dezembro = fechamento estimado
// -----------------------------------------------------------------------------
export interface FechamentoAno {
  realizado: number;
  /** Gastos já lançados que ainda são previstos (competência não terminou) */
  previstoLancado: number;
  /** Pedidos aprovados sem nota */
  comprometido: number;
  /** Recorrentes ainda sem gasto lançado até 31/12 */
  recorrenteQueFalta: number;
  /** Equipamentos que chegam ao tempo de troca até 31/12 */
  reposicoesQueFaltam: number;
  falta: number;
  fechamento: number;
  orcado: number;
  /** orçado − fechamento (negativo = estoura) */
  diferenca: number;
  pctOrcamento?: number;
}

/**
 * Compatibilidade: a conta é fechamentoEstimado (utils/gestaoFinanceira),
 * a mesma do Orçamento. Aqui só entram os componentes já somados.
 */
export function fechamentoDoAno(d: {
  realizado: number;
  previstoLancado: number;
  comprometido: number;
  recorrenteQueFalta: number;
  reposicoesQueFaltam: number;
  orcado: number;
}): FechamentoAno {
  const lanc = (situacao: Lancamento['situacao'], valor: number): Lancamento => ({ situacao, natureza: 'opex', categoria: 'outros', area: '', mes: 0, valor });
  const f = fechamentoEstimado({
    lancamentos: [lanc('realizado', d.realizado), lanc('a_pagar', d.previstoLancado), lanc('comprometido', d.comprometido)],
    detalhe: [
      { tipo: 'recorrente', mes: '', nome: '', categoria: 'outros', natureza: 'opex', area: '', valor: d.recorrenteQueFalta },
      { tipo: 'troca', mes: '', nome: '', categoria: 'hardware', natureza: 'capex', area: '', valor: d.reposicoesQueFaltam },
    ],
    orcado: d.orcado,
  });
  return { ...d, falta: f.falta, fechamento: f.fechamento, diferenca: f.diferenca, pctOrcamento: f.pctFechamento };
}

// -----------------------------------------------------------------------------
// Ano seguinte: recorrentes com UM reajuste, reposições, avulsos (média 12m) e novas pessoas
// -----------------------------------------------------------------------------
export interface RecorrenteAno {
  origem: string;
  id: string;
  nome: string;
  categoria: CategoriaDespesa | string;
  mensal: number;
  /** Fim da vigência; sem renovação, para de contar depois dele */
  fim?: string;
  renova?: boolean;
  /** Cobrança anual, mês dela e 1ª cobrança própria (ver ItemRecorrente) */
  anual?: boolean;
  mesCobranca?: number;
  inicio?: string;
  valorAnterior?: number;
  valorNovoDesde?: string;
}

const baixaVigente = (a: Pick<Asset, 'baixas'>) => (a.baixas || []).find((b) => !b.estornadaEm);

type AtivoTroca = Pick<Asset, 'id' | 'tag' | 'nome' | 'fiscal' | 'status'> & Partial<Pick<Asset, 'categoria' | 'modelo' | 'grupoDepreciacao' | 'baixas' | 'setorId'>>;

/** Mês (AAAA-MM) em que o equipamento chega ao tempo de troca (conta única em gestaoFinanceira) */
export const trocaPrevistaEm = trocaUnica;

/** Equipamentos em uso que chegam ao tempo de troca no período (conta única em gestaoFinanceira) */
export const reposicoesNoPeriodo = reposicoesUnicas;

export interface Tendencia {
  mediaMensal: number;
  /** Variação da média dos últimos 6 meses sobre os 6 anteriores (0,1 = +10%) */
  variacao?: number;
  sentido: 'alta' | 'queda' | 'estavel';
}

/** Média dos últimos 12 meses fechados e a tendência (últimos 6 × 6 anteriores; ±5% = estável) */
export function tendenciaAvulsos(gastos: { mes: string; valor: number }[], agora: Date = new Date()): Tendencia {
  const meses = Array.from({ length: 12 }, (_, i) => mesIso(new Date(agora.getFullYear(), agora.getMonth() - 12 + i, 1)));
  const porMes = meses.map((m) => gastos.filter((g) => g.mes === m).reduce((s, g) => s + g.valor, 0));
  const mediaMensal = c(porMes.reduce((s, v) => s + v, 0) / 12);
  const antes = porMes.slice(0, 6).reduce((s, v) => s + v, 0) / 6;
  const depois = porMes.slice(6).reduce((s, v) => s + v, 0) / 6;
  const variacao = antes > 0 ? depois / antes - 1 : undefined;
  const sentido = variacao === undefined ? (depois > 0 ? 'alta' : 'estavel') : variacao > 0.05 ? 'alta' : variacao < -0.05 ? 'queda' : 'estavel';
  return { mediaMensal, variacao, sentido };
}

export interface MesAnoSeguinte {
  mes: string;
  investimento: number;
  recorrente: number;
  avulsos: number;
  total: number;
}

export interface ProjecaoAnoSeguinte {
  ano: number;
  meses: MesAnoSeguinte[];
  recorrentes: number;
  reposicoes: number;
  avulsos: number;
  novasPessoas: number;
  total: number;
  itensReposicao: Reposicao[];
  tendencia: Tendencia;
}

/**
 * Ano seguinte, mês a mês: recorrentes de hoje com UM reajuste (premissa única, sem índices),
 * reposições pelo tempo de troca, média dos avulsos dos últimos 12 meses e, opcional,
 * contratações × custo para equipar uma pessoa (investimento espalhado nos 12 meses).
 */
export function projecaoAnoSeguinte(d: {
  ano: number;
  recorrentes: RecorrenteAno[];
  reajustePct: number;
  ativos: AtivoTroca[];
  vida?: VidaUtil;
  custoReposicao?: Record<string, number>;
  avulsos: { mes: string; valor: number }[];
  contratacoes?: number;
  custoPorPessoa?: number;
  agora?: Date;
}): ProjecaoAnoSeguinte {
  const meses = Array.from({ length: 12 }, (_, i) => `${d.ano}-${String(i + 1).padStart(2, '0')}`);
  const fator = 1 + (Number(d.reajustePct) || 0) / 100;
  const itensReposicao = reposicoesNoPeriodo(d.ativos, meses[0], meses[11], d.vida, d.custoReposicao);
  const tendencia = tendenciaAvulsos(d.avulsos, d.agora);
  const novasPessoas = c(Math.max(0, Number(d.contratacoes) || 0) * Math.max(0, Number(d.custoPorPessoa) || 0));
  const lista = meses.map((mes) => {
    // Mesma conta do "Gerar orçamento": um reajuste, parando no fim sem renovação
    const recorrente = c(d.recorrentes.reduce((s, r) => s + valorRecorrenteNoMes({ ...r, renova: r.renova !== false }, mes, fator), 0));
    const investimento = c(itensReposicao.filter((r) => r.mes === mes).reduce((s, r) => s + r.valor, 0) + novasPessoas / 12);
    const avulsos = tendencia.mediaMensal;
    return { mes, investimento, recorrente, avulsos, total: c(investimento + recorrente + avulsos) };
  });
  const recorrentes = c(lista.reduce((s, m) => s + m.recorrente, 0));
  const reposicoes = c(itensReposicao.reduce((s, r) => s + r.valor, 0));
  const avulsos = c(tendencia.mediaMensal * 12);
  return { ano: d.ano, meses: lista, recorrentes, reposicoes, avulsos, novasPessoas, total: c(recorrentes + reposicoes + avulsos + novasPessoas), itensReposicao, tendencia };
}

/** Custo para equipar uma pessoa (definição equiparPessoa em gestaoFinanceira) */
export const custoMedioPorPessoa = custoEquiparPessoa;

// -----------------------------------------------------------------------------
// Valor do inventário (no lugar do Patrimônio): investido, entradas e saídas do ano
// -----------------------------------------------------------------------------
type AtivoInventario = AtivoTroca & Partial<Pick<Asset, 'localizacaoFisica' | 'fornecedorId'>>;

export type Classificacao = 'imobilizado' | 'despesa';

export interface AdquiridoNoAno {
  ativoId: string;
  tag: string;
  nome: string;
  grupo: GrupoDepreciacao;
  nota: string;
  data: string;
  fornecedor: string;
  valor: number;
  classificacao: Classificacao;
}

export interface BaixadoNoAno {
  ativoId: string;
  tag: string;
  nome: string;
  data: string;
  motivo: MotivoBaixa;
  valor: number;
}

export interface GrupoValor {
  chave: string;
  quantidade: number;
  investido: number;
  /** Referência pelo tempo de troca (não é valor contábil) */
  valorAtual: number;
}

export interface ValorInventario {
  investido: number;
  valorAtual: number;
  emUso: number;
  semValor: number;
  /** Com valor mas sem data de compra: fora do valor atual (nunca pelo custo cheio) */
  semData: number;
  /** Valor atual = custo porque nenhum bem incluído fechou o 1º mês completo */
  aquisicoesRecentes: boolean;
  imobilizado: number;
  despesa: number;
  porTipo: GrupoValor[];
  porSetor: GrupoValor[];
  porUnidade: GrupoValor[];
  adquiridos: AdquiridoNoAno[];
  baixados: BaixadoNoAno[];
}

const agrupar = (itens: { chave: string; investido: number; valorAtual: number }[]): GrupoValor[] => {
  const m = new Map<string, GrupoValor>();
  itens.forEach((i) => {
    const g = m.get(i.chave) || { chave: i.chave, quantidade: 0, investido: 0, valorAtual: 0 };
    g.quantidade += 1;
    g.investido = c(g.investido + i.investido);
    g.valorAtual = c(g.valorAtual + i.valorAtual);
    m.set(i.chave, g);
  });
  return [...m.values()].sort((a, b) => b.investido - a.investido);
};

/**
 * Valor do inventário em 31/12 do ano (ou hoje, no ano atual): equipamentos que não foram
 * baixados até lá, com o valor de compra; entradas e baixas do ano para a contabilidade.
 * Imobilizado ou despesa pelo limite de valor (o mesmo das premissas).
 */
export function valorDoInventario(
  ativos: AtivoInventario[],
  ano: number,
  opcoes: { vida?: VidaUtil; limite?: number; nomeSetor?: (id?: string) => string; nomeTipo?: (g: GrupoDepreciacao) => string; agora?: Date } = {}
): ValorInventario {
  const limite = opcoes.limite ?? LIMITE_CAPITALIZACAO_PADRAO;
  const agora = opcoes.agora || new Date();
  const fim = ano >= agora.getFullYear() ? `${mesIso(agora)}-${String(agora.getDate()).padStart(2, '0')}` : `${ano}-12-31`;
  const nomeSetor = opcoes.nomeSetor || (() => 'Sem setor');
  const nomeTipo = opcoes.nomeTipo || ((g: GrupoDepreciacao) => g);
  const vivos: { a: AtivoInventario; investido: number; valorAtual: number; dep: Depreciacao }[] = [];
  const adquiridos: AdquiridoNoAno[] = [];
  const baixados: BaixadoNoAno[] = [];
  let semValor = 0;
  let semData = 0;
  ativos.forEach((a) => {
    const valor = Number(a.fiscal?.valorCompra) || 0;
    const compra = a.fiscal?.dataAquisicao?.slice(0, 10);
    const b = baixaVigente(a);
    const dataBaixa = b?.dataBaixa?.slice(0, 10);
    if (compra && compra > fim) return;
    if (dataBaixa && dataBaixa.startsWith(`${ano}-`)) baixados.push({ ativoId: a.id, tag: a.tag, nome: a.nome, data: dataBaixa, motivo: b!.motivo, valor: c(valor) });
    if (compra && compra.startsWith(`${ano}-`))
      adquiridos.push({
        ativoId: a.id,
        tag: a.tag,
        nome: a.nome,
        grupo: grupoDoAtivo(a),
        nota: a.fiscal?.numeroNF || '',
        data: compra,
        fornecedor: a.fiscal?.fornecedor || '',
        valor: c(valor),
        classificacao: naturezaDoAtivo(a, limite) === 'capex' ? 'imobilizado' : 'despesa',
      });
    const saiu = (dataBaixa && dataBaixa <= fim) || (a.status === 'descartado' && !dataBaixa);
    if (saiu) return;
    if (!valor) {
      semValor += 1;
      return;
    }
    const dep = depreciacao({ ...a, baixas: [] }, opcoes.vida, fim);
    const atual = valorAtualDepreciado(dep);
    if (atual === null) semData += 1;
    vivos.push({ a, investido: valor, valorAtual: atual ?? 0, dep });
  });
  const soma = (f: (x: (typeof vivos)[number]) => number) => c(vivos.reduce((s, x) => s + f(x), 0));
  return {
    investido: soma((x) => x.investido),
    valorAtual: soma((x) => x.valorAtual),
    emUso: vivos.length,
    semValor,
    semData,
    aquisicoesRecentes: aquisicoesRecentes(vivos.map((x) => x.dep)),
    imobilizado: soma((x) => (naturezaDoAtivo(x.a, limite) === 'capex' ? x.investido : 0)),
    despesa: soma((x) => (naturezaDoAtivo(x.a, limite) === 'capex' ? 0 : x.investido)),
    porTipo: agrupar(vivos.map((x) => ({ chave: nomeTipo(grupoDoAtivo(x.a)), investido: x.investido, valorAtual: x.valorAtual }))),
    porSetor: agrupar(vivos.map((x) => ({ chave: nomeSetor(x.a.setorId), investido: x.investido, valorAtual: x.valorAtual }))),
    porUnidade: agrupar(vivos.map((x) => ({ chave: (x.a.localizacaoFisica || '').trim() || 'Sem local', investido: x.investido, valorAtual: x.valorAtual }))),
    adquiridos: adquiridos.sort((x, y) => x.data.localeCompare(y.data) || x.tag.localeCompare(y.tag)),
    baixados: baixados.sort((x, y) => x.data.localeCompare(y.data)),
  };
}

// -----------------------------------------------------------------------------
// Alertas de dados faltando (cada um leva à lista)
// -----------------------------------------------------------------------------
export function dadosFaltando(d: {
  ativos: Pick<Asset, 'status' | 'fiscal' | 'baixas'>[];
  gastos: { status: string; pedidoId?: string; numeroDocumento?: string; arquivoCaminho?: string }[];
}): { semValorCompra: number; comprasSemNota: number } {
  const semValorCompra = d.ativos.filter((a) => a.status !== 'descartado' && !baixaVigente(a) && !(Number(a.fiscal?.valorCompra) > 0)).length;
  const comprasSemNota = d.gastos.filter((f) => f.status !== 'cancelada' && f.pedidoId && !f.numeroDocumento && !f.arquivoCaminho).length;
  return { semValorCompra, comprasSemNota };
}
