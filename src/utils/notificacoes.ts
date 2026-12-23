// Notificações: compara o que a pessoa via antes e depois de uma atualização em tempo real
// e devolve só as novidades dela (chamado novo, resposta, termo para assinar, pedido
// esperando por ela, admissão/desligamento). Regras puras (testadas).
import type { UserRole } from '../types/index.ts';

/** 23/12: 'pedido' abre a ficha do pedido (antes o aviso levava só à lista de pedidos) */
export type AcaoNotificacao =
  | { tipo: 'chamado'; id: string }
  | { tipo: 'processo'; id: string }
  | { tipo: 'pedido'; id: string }
  | { tipo: 'vista'; vista: string };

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
  /** 22/12: para os avisos de "aguardando você", "avalie" e "respondeu" */
  status?: string;
  tecnicoId?: string;
  aguardandoVoce?: boolean;
  avaliar?: boolean;
  resolvidoEm?: string;
}

export interface Foto {
  chamados: ChamadoFoto[];
  termosParaAssinar: { id: string; codigo: string }[];
  /** vez: de quem é a vez (vezDoPedido). O pedido pronto para aprovar fica "em_cotacao" com vez "aprovacao" */
  pedidosParaMim: { id: string; codigo: string; titulo: string; status: string; vez?: string | null }[];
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
  const pedidosAntes = new Map(antes.pedidosParaMim.map((p) => [p.id, marcaDoPedido(p)]));
  for (const p of agora.pedidosParaMim)
    if (pedidosAntes.get(p.id) !== marcaDoPedido(p))
      out.push({
        id: `pedido:${p.id}:${marcaDoPedido(p)}`,
        titulo: `Pedido ${p.codigo || ''} esperando por você`.replace(/\s+/g, ' '),
        texto: p.titulo,
        criadaEm: quando,
        acao: { tipo: 'pedido', id: p.id },
      });
  return out;
}

// -----------------------------------------------------------------------------
// 22/12 · O que mudou desde a última visita (o sino ficava vazio para quem não estava
// logado na hora da resposta). Guarda, por chamado, a última mensagem e a situação vistas
// neste navegador; ao entrar (e a cada releitura) compara com o que está no banco.
// -----------------------------------------------------------------------------
export type VistosChamados = Record<string, { m?: string; s?: string }>;

const SETE_DIAS_MS = 7 * 86400000;

/** Situação vista do pedido: status + vez (cotando → aprovação muda a vez sem mudar o status) */
const marcaDoPedido = (p: { status: string; vez?: string | null }) => (p.vez ? `${p.status}:${p.vez}` : p.status);

export function vistosDe(foto: Pick<Foto, 'chamados'> & Partial<Pick<Foto, 'pedidosParaMim'>>): VistosChamados {
  return Object.fromEntries([
    ...foto.chamados.map((c) => [c.id, { m: c.ultimaMsg?.id, s: c.status }]),
    // Reteste 23/12 (B): pedidos de compra esperando por mim (ex.: gestor aprova)
    ...(foto.pedidosParaMim ?? []).map((p) => [`pedido:${p.id}`, { s: marcaDoPedido(p) }]),
  ]);
}

/**
 * Avisos dos MEUS chamados (resposta da T.I., T.I. aguarda você, resolvido: avalie) e, para a
 * T.I., dos chamados que ela atende (quem abriu respondeu). `vistos` null = primeira vez neste
 * navegador: só avisa o que ainda pede algo (chamado em aberto; resolvido há até 7 dias).
 */
export function pendenciasDesdeVisita(
  vistos: VistosChamados | null,
  agora: Pick<Foto, 'chamados'> & Partial<Pick<Foto, 'pedidosParaMim'>>,
  eu: { id?: string; papel: UserRole },
  quando: string
): Notificacao[] {
  if (!eu.id) return [];
  const out: Notificacao[] = [];
  // Reteste 23/12 (B): pedido de compra que espera por mim (gestor com aprovação pendente
  // ficava com o sino vazio se não estivesse logado na hora). Mesmo id do aviso ao vivo.
  // Só a aprovação (o gestor não acompanha a fila de Compras); o texto não repete o título do
  // pedido, para o aviso de canto não se confundir com a linha da lista
  for (const p of agora.pedidosParaMim ?? []) {
    // 22/12: pela VEZ do pedido (a cotação pronta continua "em_cotacao"); sem vez, o status antigo
    if (!(p.vez === 'aprovacao' || (p.vez === undefined && p.status === 'aguardando'))) continue;
    if (vistos?.[`pedido:${p.id}`]?.s === marcaDoPedido(p)) continue;
    out.push({
      id: `pedido:${p.id}:${marcaDoPedido(p)}`,
      titulo: `Pedido ${p.codigo || ''} esperando sua aprovação`.replace(/\s+/g, ' '),
      texto: 'Abra o pedido para aprovar, devolver ou recusar.',
      criadaEm: quando,
      acao: { tipo: 'pedido', id: p.id },
    });
  }
  const agoraMs = new Date(quando).getTime();
  for (const c of agora.chamados) {
    const meu = c.solicitanteId === eu.id;
    const atendoEu = ehTI(eu.papel) && c.tipo === 'suporte' && !!c.tecnicoId && c.tecnicoId === eu.id && !meu;
    if (!meu && !atendoEu) continue;
    const v = vistos?.[c.id];
    const emAberto = c.status !== 'resolvido' && c.status !== 'cancelado';
    const acao = c.tipo === 'suporte' ? ({ tipo: 'chamado', id: c.id } as const) : ({ tipo: 'processo', id: c.id } as const);

    // Mensagem nova: para quem abriu, a da T.I.; para o técnico, a de quem abriu
    const m = c.ultimaMsg;
    const msgNova =
      !!m && !m.interna && m.autorId !== eu.id && m.id !== v?.m && (meu ? m.autorId !== c.solicitanteId : m.autorId === c.solicitanteId);
    if (m && msgNova && (vistos !== null || emAberto)) {
      out.push({
        id: `msg:${m.id}`,
        titulo: meu ? `Resposta no seu chamado ${c.codigo}` : `${m.autorNome} respondeu no chamado ${c.codigo}`,
        texto: meu ? `${m.autorNome}: ${c.titulo}` : c.titulo,
        criadaEm: quando,
        acao,
      });
    }
    if (!meu || c.status === v?.s) continue;
    if (c.aguardandoVoce) {
      out.push({
        id: `aguardando:${c.id}:${m?.id || ''}`,
        titulo: `A T.I. aguarda sua resposta no chamado ${c.codigo}`,
        texto: c.titulo,
        criadaEm: quando,
        acao,
      });
    } else if (c.avaliar && c.status === 'resolvido') {
      const recente = !c.resolvidoEm || agoraMs - new Date(c.resolvidoEm).getTime() <= SETE_DIAS_MS;
      if (vistos !== null || recente) {
        out.push({
          id: `resolvido:${c.id}:${c.resolvidoEm || ''}`,
          titulo: `Chamado ${c.codigo} resolvido: avalie o atendimento`,
          texto: c.titulo,
          criadaEm: quando,
          acao,
        });
      }
    }
  }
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
