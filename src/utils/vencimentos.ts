// Lote 1 · Frente A — vencimento de licença (decisão do dono, 18/12/2026).
// "Vencendo" = vence em até 30 dias, INCLUSIVE o 30º dia, em todas as telas
// (Início, Softwares, Visão financeira). Vencida (data já passou) é categoria
// separada: nunca entra na conta de "vencendo". Fonte única: nenhuma tela
// compara dias por conta própria.
import { diasAte, isoLocal } from './formatters.ts';

/** Janela do "vencendo": até este tanto de dias, inclusive */
export const DIAS_VENCENDO = 30;

export type SituacaoVencimento = 'vencida' | 'vencendo' | 'vigente' | 'sem_data';

/**
 * Situação de uma data de vencimento/renovação.
 * `hoje` é 'AAAA-MM-DD' (padrão: hoje local). Data vazia ou inválida = 'sem_data'.
 */
export function situacaoVencimento(data: string | undefined | null, hoje: string = isoLocal(new Date())): SituacaoVencimento {
  if (!data || !/^\d{4}-\d{2}-\d{2}/.test(data)) return 'sem_data';
  const dias = diasAte(data, new Date(`${hoje.slice(0, 10)}T12:00:00`));
  if (!Number.isFinite(dias)) return 'sem_data';
  if (dias < 0) return 'vencida';
  if (dias <= DIAS_VENCENDO) return 'vencendo';
  return 'vigente';
}

/** Vence hoje ou em até 30 dias (inclusive); vencida não conta aqui */
export const vencendoEm30Dias = (data: string | undefined | null, hoje?: string): boolean =>
  situacaoVencimento(data, hoje) === 'vencendo';

/** A data já passou (categoria separada do "vencendo") */
export const jaVencida = (data: string | undefined | null, hoje?: string): boolean =>
  situacaoVencimento(data, hoje) === 'vencida';
