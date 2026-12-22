// 22/12 (achado 12): o RH altera o pedido de admissão/desligamento pelo banco
// (editar_pedido_processo confere o que ainda pode mudar e registra na conversa).
import { supabase } from './supabase.ts';

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

export async function editarPedidoProcessoDb(chamadoId: string, alteracoes: Record<string, unknown>, motivo?: string) {
  if (!supabase) return null;
  const { data, error } = await (supabase.rpc as unknown as Rpc)('editar_pedido_processo', {
    p_chamado: chamadoId,
    p_pedido: alteracoes,
    p_motivo: motivo?.trim() || null,
  });
  if (error) throw error;
  return data as { alterados: string[] } | null;
}
