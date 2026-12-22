/**
 * 22/12 (achado 45): manutenção já encerrada (concluída ou cancelada) pode ser corrigida
 * ou ter o encerramento desfeito. As regras ficam no banco (corrigir_manutencao e
 * reabrir_manutencao, migration 20270134000000): só a T.I., ativo não baixado, uma
 * manutenção aberta por vez. Funções fora do database.types gerado: cliente sem tipo.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase.ts';
import { DbError } from './supabaseDb.ts';

export interface CorrecaoManutencao {
  descricao: string;
  numeroOs?: string;
  custo: number;
  concluidaEm?: string;
  observacoes?: string;
}

const bd = () => supabase as unknown as SupabaseClient;

async function chamar(nome: string, args: Record<string, unknown>): Promise<void> {
  if (!supabase) throw new DbError('Disponível apenas com o banco ligado.', 'validacao');
  const { error } = await bd().rpc(nome, args);
  if (error) throw new DbError(error.message, error.code);
}

/** Corrige descrição, OS, custo, data de conclusão e observação de uma manutenção encerrada */
export const corrigirManutencaoDb = (id: string, d: CorrecaoManutencao) =>
  chamar('corrigir_manutencao', {
    p_manutencao: id,
    p_dados: {
      descricao: d.descricao,
      numero_os: d.numeroOs ?? '',
      custo: d.custo,
      concluida_em: d.concluidaEm ?? '',
      observacoes: d.observacoes ?? '',
    },
  });

/** Desfaz a conclusão/cancelamento: a manutenção volta a "em andamento" e o ativo a "em manutenção" */
export const reabrirManutencaoDb = (id: string, motivo: string) => chamar('reabrir_manutencao', { p_manutencao: id, p_motivo: motivo });

/** Validação da correção na tela (o banco confere de novo) */
export function erroCorrecaoManutencao(d: CorrecaoManutencao, abertaEm: string, concluida: boolean): string | null {
  if (!d.descricao.trim()) return 'Descreva o problema ou o serviço.';
  if (!Number.isFinite(d.custo) || d.custo < 0) return 'Informe um custo válido (zero ou mais).';
  if (concluida) {
    if (!d.concluidaEm) return 'Informe a data de conclusão.';
    if (d.concluidaEm < abertaEm) return 'A conclusão não pode ser anterior à abertura.';
  }
  return null;
}
