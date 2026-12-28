/**
 * Valores da licença que precisam andar juntos (achados A2-03 e A2-10).
 * Preço por assento: sempre que o total muda, o valor do assento muda junto — o ajuste de
 * assentos e o recebimento de compra recalculam o total a partir dele.
 */
import type { SoftwareLicense } from '../types/index.ts';

const centavos = (v: number) => Math.round(v * 100) / 100;

export function valorDoAssentoNoTotal(total: number, assentos: number): number | undefined {
  return assentos > 0 ? centavos(total / assentos) : undefined;
}

/** Dados de pagamento com o preço por assento acertado ao novo total (valor fechado: sem mudança) */
export function pagamentoComTotal(pagamento: SoftwareLicense['pagamento'], total: number, assentos: number): SoftwareLicense['pagamento'] {
  const valorAssento = valorDoAssentoNoTotal(total, assentos);
  return pagamento?.precoPorAssento && valorAssento !== undefined ? { ...pagamento, valorAssento } : pagamento;
}

/**
 * Importação sobre uma licença já cadastrada: total de assentos (nunca abaixo dos em uso) e o
 * valor do plano. Só a cobrança própria tem valor; por assento, o total acompanha os assentos.
 * `valor` indefinido = o valor não muda.
 */
export function importacaoDeExistente(
  licenca: Pick<SoftwareLicense, 'assentosTotais' | 'assentosAlocados' | 'valorMensal' | 'pagamento'>,
  propria: boolean,
  importado: { assentos: number; valor?: number }
): { assentos: number; valor?: number } {
  const assentos = Math.max(importado.assentos, licenca.assentosAlocados) || licenca.assentosTotais;
  if (!propria) return { assentos };
  if (importado.valor !== undefined) return { assentos, valor: importado.valor };
  const p = licenca.pagamento;
  if (p?.precoPorAssento && p.valorAssento != null && assentos !== licenca.assentosTotais) return { assentos, valor: centavos(p.valorAssento * assentos) };
  return { assentos };
}

/** O que a licença passa a ser quando o contrato que a paga é salvo: o valor fica no contrato */
export const PAGA_PELO_CONTRATO = {
  formaCobranca: 'contrato',
  valorMensal: 0,
  tipoCobranca: 'mensal',
  dataRenovacao: '',
  pagamento: undefined,
} satisfies Partial<SoftwareLicense>;
