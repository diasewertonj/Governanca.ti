/**
 * 07/12 · Relatório de chamados (mix dos modelos A e B): números do período no topo e a tabela
 * cruzada (empresa, técnico ou categoria), cada linha abrindo a quebra seguinte. Tudo conta os
 * chamados ABERTOS no período; o prazo segue a mesma regra da ficha do chamado (horário útil).
 * Escopo: conta inteira (todas as empresas em que o login é da T.I.) — diferente do
 * Início (empresa ativa), com a MESMA regra de "no prazo" (sla › resumoNoPrazo).
 */
export const ESCOPO_RELATORIO_CHAMADOS: EscopoChamados = 'conta_inteira';
import type { EventoChamado, TicketPriority, TicketStatus, TicketType } from '../types/index.ts';
import { minutosUteisEntre, prazosEfetivos, resumoNoPrazo, type EscopoChamados, type PrazosSla } from './sla.ts';

export interface ChamadoRelatorio {
  id: string;
  codigo: string;
  titulo: string;
  empresaId: string;
  empresaNome: string;
  tipo: TicketType;
  categoria: string;
  prioridade: TicketPriority;
  status: TicketStatus;
  dataCriacao: string;
  primeiraRespostaEm?: string;
  resolvidoEm?: string;
  tecnicoNome?: string;
  /** E-mail do técnico: junta a mesma pessoa nas várias empresas */
  tecnicoEmail?: string;
  avaliacao?: number;
  reaberturas: number;
  prazos: PrazosSla;
  eventos: Pick<EventoChamado, 'tipo' | 'de' | 'para' | 'criadoEm'>[];
}

export type AgruparPor = 'empresa' | 'tecnico' | 'categoria';
export const ROTULO_AGRUPAR: Record<AgruparPor, string> = { empresa: 'Empresa', tecnico: 'Técnico', categoria: 'Categoria' };
/** A quebra que aparece ao abrir uma linha */
export const QUEBRA: Record<AgruparPor, AgruparPor> = { empresa: 'tecnico', tecnico: 'empresa', categoria: 'empresa' };

export const SEM_TECNICO = 'Sem técnico';

export function chaveDe(c: ChamadoRelatorio, por: AgruparPor): { chave: string; rotulo: string } {
  if (por === 'empresa') return { chave: c.empresaId, rotulo: c.empresaNome };
  if (por === 'categoria') return { chave: c.categoria || 'Outros', rotulo: c.categoria || 'Outros' };
  const chave = c.tecnicoEmail || c.tecnicoNome || '';
  return { chave, rotulo: c.tecnicoNome || SEM_TECNICO };
}

export interface Resumo {
  total: number;
  resolvidos: number;
  emAberto: number;
  cancelados: number;
  /** Resolvidos com prazo medido (cumprido + fora do prazo) — regra única sla › resumoNoPrazo */
  medidos: number;
  noPrazo: number;
  /** Abertos já atrasados (fora da % até resolverem) */
  abertosAtrasados: number;
  /** 0 a 1; undefined sem chamado medido */
  pctNoPrazo?: number;
  /** Minutos úteis (média) */
  primeiraRespostaMin?: number;
  resolucaoMin?: number;
  nota?: number;
  avaliados: number;
  reabertos: number;
}

const media = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : undefined);

export function resumir(lista: ChamadoRelatorio[], agora: Date = new Date()): Resumo {
  const prazo = resumoNoPrazo(
    lista.map((c) => ({ ticket: { ...c, resolucao: undefined, dataResolucao: c.resolvidoEm }, eventos: c.eventos, prazos: c.prazos })),
    agora
  );
  const respostas: number[] = [];
  const resolucoes: number[] = [];
  const notas: number[] = [];
  for (const c of lista) {
    if (c.primeiraRespostaEm) respostas.push(minutosUteisEntre(new Date(c.dataCriacao), new Date(c.primeiraRespostaEm)));
    if (c.status === 'resolvido' && c.resolvidoEm) resolucoes.push(minutosUteisEntre(new Date(c.dataCriacao), new Date(c.resolvidoEm)));
    if (c.avaliacao) notas.push(c.avaliacao);
  }
  return {
    total: lista.length,
    resolvidos: lista.filter((c) => c.status === 'resolvido').length,
    emAberto: lista.filter((c) => c.status !== 'resolvido' && c.status !== 'cancelado').length,
    cancelados: lista.filter((c) => c.status === 'cancelado').length,
    medidos: prazo.medidos,
    noPrazo: prazo.noPrazo,
    abertosAtrasados: prazo.abertosAtrasados,
    pctNoPrazo: prazo.pctNoPrazo,
    primeiraRespostaMin: media(respostas),
    resolucaoMin: media(resolucoes),
    nota: media(notas),
    avaliados: notas.length,
    reabertos: lista.filter((c) => c.reaberturas > 0).length,
  };
}

export interface LinhaRelatorio {
  chave: string;
  rotulo: string;
  chamados: ChamadoRelatorio[];
  resumo: Resumo;
}

/** Linhas da tabela, da que tem mais chamados para a que tem menos ("Sem técnico" por último) */
export function agrupar(lista: ChamadoRelatorio[], por: AgruparPor, agora: Date = new Date()): LinhaRelatorio[] {
  const mapa = new Map<string, { rotulo: string; chamados: ChamadoRelatorio[] }>();
  for (const c of lista) {
    const { chave, rotulo } = chaveDe(c, por);
    const g = mapa.get(chave) || { rotulo, chamados: [] };
    g.chamados.push(c);
    mapa.set(chave, g);
  }
  return [...mapa.entries()]
    .map(([chave, g]) => ({ chave, rotulo: g.rotulo, chamados: g.chamados, resumo: resumir(g.chamados, agora) }))
    .sort((a, b) => Number(a.rotulo === SEM_TECNICO) - Number(b.rotulo === SEM_TECNICO) || b.resumo.total - a.resumo.total || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
}

/** Minutos úteis em texto curto: "45 min", "6,5 h", "2,3 dias úteis" (dia útil = 10 h) */
export function tempoCurto(min?: number): string {
  if (min === undefined) return '—';
  if (min < 60) return `${Math.round(min)} min`;
  if (min < 600) return `${(min / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  return `${(min / 600).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias úteis`;
}

/** Período rápido → datas (aaaa-mm-dd, fim inclusive) */
export type Periodo = 'mes' | 'mes_passado' | '30dias' | 'ano' | 'personalizado';
export const ROTULO_PERIODO: Record<Periodo, string> = {
  mes: 'Este mês',
  mes_passado: 'Mês passado',
  '30dias': 'Últimos 30 dias',
  ano: 'Este ano',
  personalizado: 'Escolher datas',
};
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function datasDoPeriodo(p: Exclude<Periodo, 'personalizado'>, hoje: Date = new Date()): { inicio: string; fim: string } {
  const a = hoje.getFullYear();
  const m = hoje.getMonth();
  if (p === 'mes') return { inicio: iso(new Date(a, m, 1)), fim: iso(hoje) };
  if (p === 'mes_passado') return { inicio: iso(new Date(a, m - 1, 1)), fim: iso(new Date(a, m, 0)) };
  if (p === '30dias') return { inicio: iso(new Date(a, m, hoje.getDate() - 29)), fim: iso(hoje) };
  return { inicio: iso(new Date(a, 0, 1)), fim: iso(hoje) };
}

export const prazosDe = (sla: unknown): PrazosSla => prazosEfetivos((sla as Parameters<typeof prazosEfetivos>[0]) || null);
