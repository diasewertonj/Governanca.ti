/**
 * Lembretes: um total só em todo lugar (menu, Início, Agenda e tela de Lembretes).
 * A regra é "para hoje": lembrete em aberto, vencido ou vencendo hoje. Lembrete de
 * passo de processo já concluído é fantasma (agendamento antigo) e não conta nem aparece.
 */
import type { Lembrete, ProcessoItem } from '../types/index.ts';
import { isoLocal } from './formatters.ts';

type LembreteBase = Pick<Lembrete, 'status' | 'venceEm' | 'itemId'>;
type PassoBase = Pick<ProcessoItem, 'id' | 'status'>;

/** Lembrete de passo que já foi concluído: não é pendência de ninguém */
export const lembreteFantasma = (l: Pick<Lembrete, 'itemId'>, processoItens?: PassoBase[]): boolean =>
  !!l.itemId && !!processoItens && !processoItens.some((i) => i.id === l.itemId && i.status === 'pendente');

/** O lembrete pede ação hoje (vencido ou vencendo hoje, ainda em aberto) */
export const lembreteParaHoje = (l: LembreteBase, hoje: string = isoLocal(new Date()), processoItens?: PassoBase[]): boolean =>
  l.status === 'aberto' && l.venceEm <= hoje && !lembreteFantasma(l, processoItens);

/** O total único de lembretes: menu, cartão do Início, aba e subtítulo usam este número */
export const totalLembretesParaHoje = (lembretes: LembreteBase[], hoje: string = isoLocal(new Date()), processoItens?: PassoBase[]): number =>
  lembretes.filter((l) => lembreteParaHoje(l, hoje, processoItens)).length;

/** Como o total se chama onde ele aparece */
export const ROTULO_LEMBRETES_HOJE = 'lembretes para hoje (vencidos ou vencendo hoje)';

/** O total "para hoje" com o número e o plural certo (1 lembrete, não "1 lembretes") */
export const textoLembretesParaHoje = (n: number): string =>
  `${n} ${n === 1 ? 'lembrete' : 'lembretes'} para hoje (vencidos ou vencendo hoje)`;

/**
 * Todos os lembretes em aberto (vencidos, de hoje e futuros): é a base da lista
 * "Em aberto" da tela de Lembretes, então o contador da aba usa este total —
 * o selo do menu continua sendo só os de hoje, rotulado como tal.
 */
export const totalLembretesAbertos = (lembretes: LembreteBase[], processoItens?: PassoBase[]): number =>
  lembretes.filter((l) => l.status === 'aberto' && !lembreteFantasma(l, processoItens)).length;
