// Notificações: compara o que a pessoa via antes e depois de uma atualização em tempo real
// e devolve só as novidades dela (chamado novo, resposta, termo para assinar, pedido
// esperando por ela, admissão/desligamento). Regras puras (testadas).
import type { UserRole } from '../types/index.ts';

export type AcaoNotificacao = { tipo: 'chamado'; id: string } | { tipo: 'processo'; id: string } | { tipo: 'vista'; vista: string };

export interface Notificacao {
  /** Chave estável (evita avisar a mesma coisa duas vezes) */
  id: string;
  titulo: string;
  texto?: string;
  criadaEm: string;
  lida?: boolean;
  acao?: AcaoNotificacao;
}

export interface ChamadoFoto {
  id: string;
  codigo: string;
  titulo: string;
  tipo: string;
  solicitanteId?: string;
  ultimaMsg?: { id: string; autorId: string; autorNome: string; interna: boolean };
}

export interface Foto {
  chamados: ChamadoFoto[];
  termosParaAssinar: { id: string; codigo: string }[];
  pedidosParaMim: { id: string; codigo: string; titulo: string; status: string }[];
}

const ehTI = (p: UserRole) => p === 'ti_admin' || p === 'ti_suporte';

export function novidades(antes: Foto, agora: Foto, eu: { id?: string; papel: UserRole }, quando: string): Notificacao[] {
  const out: Notificacao[] = [];
  const antesCh = new Map(antes.chamados.map((c) => [c.id, c]));
  for (const c of agora.chamados) {
    const velho = antesCh.get(c.id);
    if (!velho) {
      if (c.solicitanteId === eu.id) continue;
      if (c.tipo === 'suporte' && ehTI(eu.papel))
        out.push({ id: `ch-novo:${c.id}`, titulo: `Novo chamado ${c.codigo}`, texto: c.titulo, criadaEm: quando, acao: { tipo: 'chamado', id: c.id } });
      else if ((c.tipo === 'onboarding' || c.tipo === 'offboarding') && (ehTI(eu.papel) || eu.papel === 'rh'))
        out.push({
          id: `proc-novo:${c.id}`,
          titulo: c.tipo === 'onboarding' ? `Nova admissão ${c.codigo}` : `Novo desligamento ${c.codigo}`,
          texto: c.titulo,
          criadaEm: quando,
          acao: { tipo: 'processo', id: c.id },
        });
      continue;
    }
    // Mensagem nova de outra pessoa: no meu chamado, ou (T.I.) num chamado de suporte
    const m = c.ultimaMsg;
    if (!m || m.id === velho.ultimaMsg?.id || m.autorId === eu.id) continue;
    if (m.interna && !ehTI(eu.papel)) continue;
    const meu = c.solicitanteId === eu.id;
    if (meu || (ehTI(eu.papel) && c.tipo === 'suporte'))
      out.push({
        id: `msg:${m.id}`,
        titulo: meu ? `Resposta no seu chamado ${c.codigo}` : `Nova mensagem no chamado ${c.codigo}`,
        texto: `${m.autorNome}: ${c.titulo}`,
        criadaEm: quando,
        acao: c.tipo === 'suporte' ? { tipo: 'chamado', id: c.id } : { tipo: 'processo', id: c.id },
      });
  }
  const termosAntes = new Set(antes.termosParaAssinar.map((t) => t.id));
  for (const t of agora.termosParaAssinar)
    if (!termosAntes.has(t.id))
      out.push({ id: `termo:${t.id}`, titulo: `Termo ${t.codigo} para você assinar`, criadaEm: quando, acao: { tipo: 'vista', vista: 'my_assets' } });
  const pedidosAntes = new Map(antes.pedidosParaMim.map((p) => [p.id, p.status]));
  for (const p of agora.pedidosParaMim)
    if (pedidosAntes.get(p.id) !== p.status)
      out.push({
        id: `pedido:${p.id}:${p.status}`,
        titulo: `Pedido ${p.codigo || ''} esperando por você`.replace(/\s+/g, ' '),
        texto: p.titulo,
        criadaEm: quando,
        acao: { tipo: 'vista', vista: 'pedidos_compra' },
      });
  return out;
}

/** "agora", "5 min", "2 h", "3 d" */
export function tempoRelativo(iso: string, agora = new Date()): string {
  const s = Math.max(0, (agora.getTime() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'agora';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} d`;
}
