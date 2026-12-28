// =============================================================================
// 23/12 · Pedido de compra de software/licença: cobrança (mensal, anual ou pagamento
// único), preço por assento ou valor fechado, renovação e o que muda na licença ao
// receber. A mesma conta do banco (receber_pedido, migration 20270139).
// =============================================================================
import type { CobrancaLicenca, ItemPedido, SoftwareLicense } from '../types/index.ts';

export const ROTULO_COBRANCA: Record<CobrancaLicenca, string> = {
  mensal: 'Mensal',
  anual: 'Anual',
  unico: 'Pagamento único',
};

/** "/mês", "/ano" ou "" (pagamento único) */
export const sufixoCobranca = (c?: CobrancaLicenca) => (c === 'anual' ? '/ano' : c === 'unico' ? '' : '/mês');

const normalizarNome = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();

/** Mesmo nome (sem acento, maiúsculas e o que está entre parênteses) */
export const nomeLicencaIgual = (a: string, b: string) => normalizarNome(a).length >= 3 && normalizarNome(a) === normalizarNome(b);

/** Licença já cadastrada com o mesmo nome (sem acento, maiúsculas e o que está entre parênteses) */
export function licencaComMesmoNome<T extends Pick<SoftwareLicense, 'id' | 'nome' | 'status'>>(nome: string, licencas: T[]): T | undefined {
  const alvo = normalizarNome(nome);
  if (alvo.length < 3) return undefined;
  const ativas = licencas.filter((l) => l.status !== 'inativa');
  return (
    ativas.find((l) => normalizarNome(l.nome) === alvo) ||
    ativas.find((l) => {
      const n = normalizarNome(l.nome);
      return n.length >= 3 && (alvo.startsWith(`${n} `) || n.startsWith(`${alvo} `));
    })
  );
}

/** Valor por assento da licença: o preço por assento ou o total ÷ assentos */
export function valorPorAssento(l: Pick<SoftwareLicense, 'valorMensal' | 'assentosTotais' | 'pagamento'>): number | undefined {
  if (l.pagamento?.precoPorAssento && l.pagamento.valorAssento != null) return l.pagamento.valorAssento;
  if (l.valorMensal > 0 && l.assentosTotais > 0) return Math.round((l.valorMensal / l.assentosTotais) * 100) / 100;
  return undefined;
}

/** Cobrança da licença existente (pelo contrato ou sem custo: não há cobrança própria) */
export function cobrancaDaLicenca(l: Pick<SoftwareLicense, 'tipoCobranca' | 'formaCobranca'>): CobrancaLicenca | undefined {
  if (l.formaCobranca && l.formaCobranca !== 'propria') return undefined;
  return l.tipoCobranca === 'anual' ? 'anual' : 'mensal';
}

export interface DadosLicencaItem {
  cobranca?: CobrancaLicenca;
  precoAssento: boolean;
  renovacaoAuto: boolean;
}

/** O que vale para o item: o que a cotação gravou, senão a licença existente, senão o padrão
 *  (nome com "anual" sugere anual; preço por assento e renovação automática). */
export function dadosLicencaDoItem(
  i: Pick<ItemPedido, 'descricao' | 'licencaCobranca' | 'licencaPrecoAssento' | 'licencaRenovacaoAuto'>,
  l?: Pick<SoftwareLicense, 'tipoCobranca' | 'formaCobranca' | 'pagamento'>
): DadosLicencaItem {
  const sugerida: CobrancaLicenca | undefined = /\banual\b/i.test(i.descricao) ? 'anual' : /\bmensal\b/i.test(i.descricao) ? 'mensal' : undefined;
  return {
    cobranca: i.licencaCobranca ?? (l ? cobrancaDaLicenca(l) : sugerida),
    precoAssento: i.licencaPrecoAssento ?? (l ? !!l.pagamento?.precoPorAssento : true),
    renovacaoAuto: i.licencaRenovacaoAuto ?? (l ? l.pagamento?.renovacaoAutomatica !== false : true),
  };
}

/** Item que passa a ser licença (nova): os padrões gravados no item */
export function camposLicencaNova(descricao: string): Pick<ItemPedido, 'licencaCobranca' | 'licencaPrecoAssento' | 'licencaRenovacaoAuto'> {
  const d = dadosLicencaDoItem({ descricao });
  return { licencaCobranca: d.cobranca, licencaPrecoAssento: d.precoAssento, licencaRenovacaoAuto: d.renovacaoAuto };
}

/** Renovação da licença nova: 1º vencimento + 1 período (aaaa-mm-dd); pagamento único não renova */
export function renovacaoSugerida(primeiroVencimento: string | undefined, cobranca?: CobrancaLicenca): string {
  if (!primeiroVencimento || !cobranca || cobranca === 'unico') return '';
  const [a, m, d] = primeiroVencimento.split('-').map(Number);
  if (!a || !m || !d) return '';
  const meses = cobranca === 'anual' ? 12 : 1;
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

type ItemValor = Pick<ItemPedido, 'tipo' | 'quantidade' | 'licencaPrecoAssento' | 'licencaCobranca'>;

/** Licença com valor fechado: o valor do item é o do plano (não multiplica pelos assentos) */
export const valorFechado = (i: Omit<ItemValor, 'quantidade'>) => i.tipo === 'licenca' && i.licencaPrecoAssento === false && i.licencaCobranca !== 'unico';

/** Quantas vezes o valor unitário entra no total: assentos/unidades, ou 1 no valor fechado */
export const fatorDoItem = (i: ItemValor) => (valorFechado(i) ? 1 : i.quantidade);

/** Total do item: unitário × quantidade, ou o valor do plano (valor fechado) */
export const totalDoItem = (i: ItemValor, unitario: number | undefined) => Math.round((unitario || 0) * fatorDoItem(i) * 100) / 100;

/** Total do item já comprado: o total fechado gravado (100 em 3 unidades) enquanto o unitário é o da compra */
export const totalCompradoDoItem = (i: ItemValor & Pick<ItemPedido, 'valorUnitario' | 'valorTotalPago'>, unitario: number | undefined) =>
  i.valorTotalPago != null && unitario === i.valorUnitario ? i.valorTotalPago : totalDoItem(i, unitario);

/** Licença por assento comprada pelo preço dela: o total pago vale, sem perder centavos (100 em 3,
 *  não 99,99) — a mesma regra do receber_pedido. Fora disso, undefined (preço × assentos). */
export function totalFechadoDaLicenca(
  pedidoId: string,
  i: Pick<ItemPedido, 'quantidade' | 'quantidadeRecebida' | 'valorUnitario' | 'valorTotalPago'>,
  l: Pick<SoftwareLicense, 'pedidoId' | 'assentosTotais' | 'valorMensal' | 'pagamento'>,
  novos: number
): number | undefined {
  const preco = l.pagamento?.precoPorAssento ? l.pagamento.valorAssento : undefined;
  if (preco == null || preco !== i.valorUnitario) return undefined;
  if (l.pedidoId === pedidoId && i.valorTotalPago != null && l.assentosTotais + novos === i.quantidade) return i.valorTotalPago;
  if (Math.abs(l.valorMensal - preco * l.assentosTotais) > 0.005 * l.assentosTotais + 1e-9) return undefined;
  // Valor anterior + a parte desta entrega no total do item
  const total = Math.round((i.valorTotalPago ?? preco * i.quantidade) * 100);
  const ja = i.quantidadeRecebida ?? 0;
  const parte = Math.round((total * (ja + novos)) / i.quantidade) - Math.round((total * ja) / i.quantidade);
  return (Math.round(l.valorMensal * 100) + parte) / 100;
}

/** Rótulo do valor do item de licença: por assento, do plano (nova), acréscimo no plano (existente) ou por licença (único) */
export function rotuloValorLicenca(i: Pick<ItemPedido, 'licencaPrecoAssento' | 'licencaCobranca' | 'licencaId'>, palavra: 'Valor' | 'Preço' = 'Valor'): string {
  const sufixo = sufixoCobranca(i.licencaCobranca);
  if (i.licencaCobranca === 'unico') return `${palavra} por licença (pagamento único)`;
  if (i.licencaPrecoAssento === false) return i.licencaId ? `Acréscimo no plano${sufixo}` : `${palavra} do plano${sufixo}`;
  return `${palavra} por assento${sufixo}`;
}

/** Licença existente depois do recebimento: assentos e valor (null = quem recebe informa).
 *  `totalCotado` = total do item (valor fechado: o acréscimo no plano; por assento: preço × assentos).
 *  `jaNoPlano` = o acréscimo já entrou (licença criada por este pedido ou entrega anterior): não soma de novo. */
export function licencaDepois(
  l: Pick<SoftwareLicense, 'valorMensal' | 'assentosTotais' | 'formaCobranca' | 'pagamento'>,
  novos: number,
  totalCotado?: number,
  jaNoPlano = false
): { assentos: number; valor: number | null; automatico: boolean; sugerido?: number } {
  const assentos = l.assentosTotais + novos;
  if (l.formaCobranca && l.formaCobranca !== 'propria') return { assentos, valor: l.valorMensal, automatico: true };
  if (l.pagamento?.precoPorAssento && l.pagamento.valorAssento != null)
    return { assentos, valor: Math.round(l.pagamento.valorAssento * assentos * 100) / 100, automatico: true };
  if (!(l.valorMensal > 0)) return { assentos, valor: l.valorMensal, automatico: true };
  // Valor fechado: sugere o atual + o que a compra acrescenta (quem recebe confere na fatura)
  const sugerido = jaNoPlano ? l.valorMensal : totalCotado ? Math.round((l.valorMensal + totalCotado) * 100) / 100 : undefined;
  return { assentos, valor: null, automatico: false, sugerido };
}

/** Custo recorrente do item (para quem aprova): por período e em 12 meses */
export function custoRecorrente(cobranca: CobrancaLicenca | undefined, totalDoItem: number): { porPeriodo: number; em12Meses: number } | null {
  if (!cobranca || cobranca === 'unico' || !(totalDoItem > 0)) return null;
  return { porPeriodo: totalDoItem, em12Meses: cobranca === 'anual' ? totalDoItem : Math.round(totalDoItem * 12 * 100) / 100 };
}
