/**
 * 07/12 · Relatório de chamados: lê, numa chamada só, os chamados abertos no período em todas
 * as empresas em que o login é da T.I. (função relatorio_chamados, que confere o vínculo).
 */
import { supabase } from './supabase.ts';
import { DbError } from './supabaseDb.ts';
import { prazosDe, type ChamadoRelatorio } from '../utils/relatorioChamados.ts';
import type { EventoChamado, TicketPriority, TicketStatus, TicketType } from '../types/index.ts';

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

interface Linha {
  id: string;
  codigo: string;
  titulo: string;
  empresa_id: string;
  empresa_nome: string;
  tipo: TicketType;
  categoria: string;
  prioridade: TicketPriority;
  status: TicketStatus;
  data_criacao: string;
  primeira_resposta_em: string | null;
  resolvido_em: string | null;
  tecnico_nome: string | null;
  tecnico_email: string | null;
  avaliacao: number | null;
  reaberturas: number | null;
  sla: unknown;
  eventos: Pick<EventoChamado, 'tipo' | 'de' | 'para' | 'criadoEm'>[] | null;
}

export async function relatorioChamadosDb(inicio: string, fim: string): Promise<ChamadoRelatorio[]> {
  if (!supabase) throw new DbError('Sem conexão com o banco.', 'validacao');
  const { data, error } = await (supabase.rpc as unknown as Rpc)('relatorio_chamados', { p_inicio: inicio, p_fim: fim });
  if (error) throw new DbError(error.message, error.code);
  return ((data as Linha[]) || []).map((l) => ({
    id: l.id,
    codigo: l.codigo,
    titulo: l.titulo,
    empresaId: l.empresa_id,
    empresaNome: l.empresa_nome,
    tipo: l.tipo,
    categoria: l.categoria,
    prioridade: l.prioridade,
    status: l.status,
    dataCriacao: l.data_criacao,
    primeiraRespostaEm: l.primeira_resposta_em || undefined,
    resolvidoEm: l.resolvido_em || undefined,
    tecnicoNome: l.tecnico_nome || undefined,
    tecnicoEmail: l.tecnico_email || undefined,
    avaliacao: l.avaliacao || undefined,
    reaberturas: Number(l.reaberturas) || 0,
    prazos: prazosDe(l.sla),
    eventos: l.eventos || [],
  }));
}
