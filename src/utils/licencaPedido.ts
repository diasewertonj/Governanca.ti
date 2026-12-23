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

/** Licença existente depois do recebimento: assentos e valor (null = quem recebe informa) */
export function licencaDepois(
  l: Pick<SoftwareLicense, 'valorMensal' | 'assentosTotais' | 'formaCobranca' | 'pagamento'>,
  novos: number,
  unitarioCotado?: number
): { assentos: number; valor: number | null; automatico: boolean; sugerido?: number } {
  const assentos = l.assentosTotais + novos;
  if (l.formaCobranca && l.formaCobranca !== 'propria') return { assentos, valor: l.valorMensal, automatico: true };
  if (l.pagamento?.precoPorAssento && l.pagamento.valorAssento != null)
    return { assentos, valor: Math.round(l.pagamento.valorAssento * assentos * 100) / 100, automatico: true };
  if (!(l.valorMensal > 0)) return { assentos, valor: l.valorMensal, automatico: true };
  // Valor fechado: sugere o atual + os assentos novos pelo preço cotado (quem recebe confere)
  const sugerido = unitarioCotado ? Math.round((l.valorMensal + unitarioCotado * novos) * 100) / 100 : undefined;
  return { assentos, valor: null, automatico: false, sugerido };
}

/** Custo recorrente do item (para quem aprova): por período e em 12 meses */
export function custoRecorrente(cobranca: CobrancaLicenca | undefined, totalDoItem: number): { porPeriodo: number; em12Meses: number } | null {
  if (!cobranca || cobranca === 'unico' || !(totalDoItem > 0)) return null;
  return { porPeriodo: totalDoItem, em12Meses: cobranca === 'anual' ? totalDoItem : Math.round(totalDoItem * 12 * 100) / 100 };
}
