// Fase 10 · C1: prazos de atendimento (SLA) em horário comercial.
// Seg–sex, 8h–18h (horário do navegador), fora os feriados (nacionais + os da empresa, 22/12).
// "Aguardando" pausa o prazo de solução.
import type { EventoChamado, Ticket, TicketPriority } from '../types/index.ts';

export const HORA_INICIO = 8;
export const HORA_FIM = 18;
export const MINUTOS_DIA_UTIL = (HORA_FIM - HORA_INICIO) * 60;

export interface PrazoPrioridade {
  /** minutos úteis até a 1ª resposta */
  resposta: number;
  /** minutos úteis até a solução */
  solucao: number;
}
/**
 * 22/12: os prazos levam junto os feriados da empresa (além dos nacionais, sempre
 * considerados): "AAAA-MM-DD" (só naquele ano) ou "MM-DD" (todo ano).
 */
export type PrazosSla = Record<TicketPriority, PrazoPrioridade> & { feriados?: string[] };

export const PRAZOS_PADRAO: PrazosSla = {
  critica: { resposta: 60, solucao: 240 },
  alta: { resposta: 240, solucao: MINUTOS_DIA_UTIL },
  media: { resposta: MINUTOS_DIA_UTIL, solucao: 3 * MINUTOS_DIA_UTIL },
  baixa: { resposta: MINUTOS_DIA_UTIL, solucao: 5 * MINUTOS_DIA_UTIL },
};

/** Prazos configurados por cima do padrão (o que faltar usa o padrão) */
export function prazosEfetivos(
  config?: (Partial<Record<TicketPriority, Partial<PrazoPrioridade>>> & { feriados?: string[] }) | null
): PrazosSla {
  const r: PrazosSla = { ...PRAZOS_PADRAO };
  for (const p of Object.keys(PRAZOS_PADRAO) as TicketPriority[]) {
    r[p] = { ...PRAZOS_PADRAO[p], ...(config?.[p] || {}) };
  }
  const feriados = normalizarFeriados(config?.feriados);
  if (feriados.length) r.feriados = feriados;
  return r;
}

// -----------------------------------------------------------------------------
// 22/12 · Feriados: nacionais (fixos + Sexta-feira Santa) e os cadastrados pela empresa
// -----------------------------------------------------------------------------
/** Feriados nacionais de data fixa (Lei 662/1949 e posteriores; 20/11 desde 2024) */
export const FERIADOS_NACIONAIS_FIXOS: { dia: string; nome: string }[] = [
  { dia: '01-01', nome: 'Confraternização Universal' },
  { dia: '04-21', nome: 'Tiradentes' },
  { dia: '05-01', nome: 'Dia do Trabalho' },
  { dia: '09-07', nome: 'Independência do Brasil' },
  { dia: '10-12', nome: 'Nossa Senhora Aparecida' },
  { dia: '11-02', nome: 'Finados' },
  { dia: '11-15', nome: 'Proclamação da República' },
  { dia: '11-20', nome: 'Dia Nacional de Zumbi e da Consciência Negra' },
  { dia: '12-25', nome: 'Natal' },
];

const dois = (n: number) => String(n).padStart(2, '0');
const chaveDia = (d: Date) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), no fuso local */
export function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

const sextaSantaCache = new Map<number, string>();
function sextaFeiraSanta(ano: number): string {
  let s = sextaSantaCache.get(ano);
  if (!s) {
    const p = pascoa(ano);
    p.setDate(p.getDate() - 2);
    s = chaveDia(p);
    sextaSantaCache.set(ano, s);
  }
  return s;
}

/** Aceita "AAAA-MM-DD" ou "MM-DD"; descarta o resto e repetidos */
export function normalizarFeriados(lista?: unknown): string[] {
  if (!Array.isArray(lista)) return [];
  const ok = lista
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .filter((x) => /^(\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(x));
  return [...new Set(ok)].sort();
}

/** Feriado nacional ou da empresa (lista de "AAAA-MM-DD"/"MM-DD") */
export function ehFeriado(d: Date, feriados: readonly string[] = []): boolean {
  const completa = chaveDia(d);
  const mesDia = completa.slice(5);
  if (FERIADOS_NACIONAIS_FIXOS.some((f) => f.dia === mesDia)) return true;
  if (sextaFeiraSanta(d.getFullYear()) === completa) return true;
  return feriados.includes(completa) || feriados.includes(mesDia);
}

/** Dia útil: seg–sex e não feriado */
export const ehDiaUtil = (d: Date, feriados: readonly string[] = []) => d.getDay() !== 0 && d.getDay() !== 6 && !ehFeriado(d, feriados);
const comHora = (d: Date, h: number) => {
  const x = new Date(d);
  x.setHours(h, 0, 0, 0);
  return x;
};

/** Minutos dentro do horário comercial entre duas datas */
export function minutosUteisEntre(a: Date, b: Date, feriados: readonly string[] = []): number {
  if (b <= a) return 0;
  let total = 0;
  const dia = comHora(a, 0);
  while (dia < b) {
    if (ehDiaUtil(dia, feriados)) {
      const s = Math.max(comHora(dia, HORA_INICIO).getTime(), a.getTime());
      const e = Math.min(comHora(dia, HORA_FIM).getTime(), b.getTime());
      if (e > s) total += (e - s) / 60000;
    }
    dia.setDate(dia.getDate() + 1);
  }
  return Math.round(total);
}

/** A data em que se completam N minutos úteis a partir de "inicio" */
export function somarMinutosUteis(inicio: Date, minutos: number, feriados: readonly string[] = []): Date {
  let restante = Math.max(0, minutos);
  const cursor = new Date(inicio);
  for (let guarda = 0; guarda < 3700; guarda++) {
    const fim = comHora(cursor, HORA_FIM);
    if (!ehDiaUtil(cursor, feriados) || cursor >= fim) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(HORA_INICIO, 0, 0, 0);
      continue;
    }
    const ini = comHora(cursor, HORA_INICIO);
    if (cursor < ini) cursor.setTime(ini.getTime());
    const disponivel = (fim.getTime() - cursor.getTime()) / 60000;
    if (restante <= disponivel) return new Date(cursor.getTime() + restante * 60000);
    restante -= disponivel;
    cursor.setDate(cursor.getDate() + 1);
    cursor.setHours(HORA_INICIO, 0, 0, 0);
  }
  return cursor;
}

/** Situações que param o relógio: aguardando terceiro e encerrado (até uma eventual reabertura) */
const PAUSAM = new Set(['aguardando_terceiro', 'resolvido']);

/**
 * Intervalos em que o prazo ficou parado (o último pode estar em aberto): "aguardando" e o
 * tempo entre encerrar e reabrir — um chamado reaberto não "herda" o tempo em que ficou fechado.
 */
export function pausas(eventos: Pick<EventoChamado, 'tipo' | 'de' | 'para' | 'criadoEm'>[]): { inicio: Date; fim?: Date }[] {
  const lista: { inicio: Date; fim?: Date }[] = [];
  const ordenados = [...eventos].sort((x, y) => x.criadoEm.localeCompare(y.criadoEm));
  for (const e of ordenados) {
    const aberta = lista.length && !lista[lista.length - 1].fim ? lista[lista.length - 1] : undefined;
    const paraPausa = !!e.para && PAUSAM.has(e.para);
    if (paraPausa && !aberta) lista.push({ inicio: new Date(e.criadoEm) });
    else if (aberta && e.de && PAUSAM.has(e.de) && !paraPausa) aberta.fim = new Date(e.criadoEm);
  }
  return lista;
}

export type EstadoSla = 'no_prazo' | 'vence_logo' | 'atrasado' | 'pausado' | 'cumprido' | 'fora_do_prazo';

export interface SituacaoSla {
  resposta: { vence: Date; respondidaEm?: Date; atrasada: boolean };
  solucao: { vence: Date; estado: EstadoSla; restanteMin: number };
}

/** Situação do prazo do chamado (só chamados de suporte não cancelados) */
export function situacaoSla(
  t: Pick<Ticket, 'tipo' | 'status' | 'prioridade' | 'dataCriacao' | 'primeiraRespostaEm' | 'resolucao'> & Partial<Pick<Ticket, 'dataResolucao'>>,
  eventos: Pick<EventoChamado, 'tipo' | 'de' | 'para' | 'criadoEm'>[],
  prazos: PrazosSla,
  agora: Date = new Date()
): SituacaoSla | null {
  if (t.tipo !== 'suporte' || t.status === 'cancelado') return null;
  // Encerrado antes da Fase 10 (sem a data da solução registrada): usa a data de resolução
  // antiga; sem nenhuma das duas, não há como medir — fica sem prazo (não "fora do prazo")
  const encerradoEm = t.status === 'resolvido' ? t.resolucao?.resolvidoEm || t.dataResolucao : undefined;
  if (t.status === 'resolvido' && !encerradoEm) return null;
  const criado = new Date(t.dataCriacao);
  const prazo = prazos[t.prioridade];
  const fimDaConta = encerradoEm ? new Date(encerradoEm) : agora;

  const fer = prazos.feriados || [];
  const respondidaEm = t.primeiraRespostaEm ? new Date(t.primeiraRespostaEm) : undefined;
  const venceResposta = somarMinutosUteis(criado, prazo.resposta, fer);
  const respostaAtrasada = respondidaEm ? respondidaEm > venceResposta : agora > venceResposta;

  const pausado = pausas(eventos).reduce((s, p) => s + minutosUteisEntre(p.inicio, p.fim || fimDaConta, fer), 0);
  const venceSolucao = somarMinutosUteis(criado, prazo.solucao + pausado, fer);

  let estado: EstadoSla;
  let restanteMin: number;
  if (t.status === 'resolvido') {
    estado = fimDaConta <= venceSolucao ? 'cumprido' : 'fora_do_prazo';
    restanteMin = 0;
  } else {
    restanteMin = agora <= venceSolucao ? minutosUteisEntre(agora, venceSolucao, fer) : -minutosUteisEntre(venceSolucao, agora, fer);
    if (t.status === 'aguardando_terceiro') estado = 'pausado';
    else if (agora > venceSolucao) estado = 'atrasado';
    else if (restanteMin <= Math.max(60, prazo.solucao * 0.25)) estado = 'vence_logo';
    else estado = 'no_prazo';
  }
  return { resposta: { vence: venceResposta, respondidaEm, atrasada: respostaAtrasada }, solucao: { vence: venceSolucao, estado, restanteMin } };
}

/** "2h 30min", "3 dias úteis" */
export function duracaoUtil(min: number): string {
  const m = Math.abs(Math.round(min));
  if (m >= MINUTOS_DIA_UTIL) {
    const dias = Math.round((m / MINUTOS_DIA_UTIL) * 10) / 10;
    return `${String(dias).replace('.', ',')} ${dias === 1 ? 'dia útil' : 'dias úteis'}`;
  }
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? (r ? `${h}h ${r}min` : `${h}h`) : `${r}min`;
}

export const ROTULO_ESTADO_SLA: Record<EstadoSla, string> = {
  no_prazo: 'No prazo',
  vence_logo: 'Vence logo',
  atrasado: 'Atrasado',
  pausado: 'Prazo pausado',
  cumprido: 'Resolvido no prazo',
  fora_do_prazo: 'Resolvido fora do prazo',
};

/** Texto curto do selo da fila */
export function seloSla(s: SituacaoSla): string {
  const { estado, restanteMin } = s.solucao;
  if (estado === 'atrasado') return `Atrasado ${duracaoUtil(restanteMin)}`;
  if (estado === 'no_prazo' || estado === 'vence_logo') return `Vence em ${duracaoUtil(restanteMin)}`;
  return ROTULO_ESTADO_SLA[estado];
}

/** Seção 19: mapa único de situação — só os selos do padrão (sem índigo/roxo/rosa) */
export const COR_ESTADO_SLA: Record<EstadoSla, string> = {
  no_prazo: 'selo-neutro',
  vence_logo: 'selo-atencao',
  atrasado: 'selo-problema',
  pausado: 'selo-info',
  cumprido: 'selo-ok',
  fora_do_prazo: 'selo-problema',
};

/**
 * Escopo de cada conta de "no prazo" (documentado na fonte de dados):
 * Início lê os chamados da empresa ativa; o Relatório de chamados lê a conta
 * inteira (todas as empresas em que o login é da T.I.). A REGRA é a mesma
 * (resumoNoPrazo); o que muda é o escopo — a tela rotula o seu.
 */
export type EscopoChamados = 'empresa_ativa' | 'conta_inteira';
export const ROTULO_ESCOPO_CHAMADOS: Record<EscopoChamados, string> = {
  empresa_ativa: 'empresa ativa',
  conta_inteira: 'conta inteira (todas as empresas)',
};

export interface ResumoNoPrazo {
  /** Chamados resolvidos com prazo medido (cumprido + fora do prazo) */
  medidos: number;
  noPrazo: number;
  foraDoPrazo: number;
  /** Abertos já atrasados (à parte: ainda não entraram na % ) */
  abertosAtrasados: number;
  /** 0 a 1; undefined sem chamado medido */
  pctNoPrazo?: number;
}

/**
 * A ÚNICA conta de "no prazo" (Início e Relatório de chamados): entre os
 * chamados de suporte RESOLVIDOS com prazo medido, quantos cumpriram.
 * Aberto ainda no prazo/pausado não infla a %; aberto atrasado vem à parte.
 */
export function resumoNoPrazo(
  itens: {
    ticket: Parameters<typeof situacaoSla>[0];
    eventos: Pick<EventoChamado, 'tipo' | 'de' | 'para' | 'criadoEm'>[];
    prazos: PrazosSla;
  }[],
  agora: Date = new Date()
): ResumoNoPrazo {
  let noPrazo = 0;
  let foraDoPrazo = 0;
  let abertosAtrasados = 0;
  for (const i of itens) {
    const estado = situacaoSla(i.ticket, i.eventos, i.prazos, agora)?.solucao.estado;
    if (estado === 'cumprido') noPrazo++;
    else if (estado === 'fora_do_prazo') foraDoPrazo++;
    else if (estado === 'atrasado') abertosAtrasados++;
  }
  const medidos = noPrazo + foraDoPrazo;
  return { medidos, noPrazo, foraDoPrazo, abertosAtrasados, pctNoPrazo: medidos ? noPrazo / medidos : undefined };
}
