import { describe, expect, it } from 'vitest';
import { textoLembretesParaHoje, totalLembretesAbertos, totalLembretesParaHoje } from './lembretes.ts';
import type { Lembrete, ProcessoItem } from '../types/index.ts';

const HOJE = '2026-12-18';
const lembrete = (venceEm: string, status: Lembrete['status'] = 'aberto', itemId?: string) => ({ venceEm, status, itemId });

// 3 para hoje (vencido, hoje, hoje) + 2 futuros em aberto + 1 encerrado
const lista = [
  lembrete('2026-12-10'),
  lembrete(HOJE),
  lembrete(HOJE),
  lembrete('2026-12-22'),
  lembrete('2027-01-05'),
  lembrete('2026-12-01', 'feito'),
];

describe('lembretes: contador e lista com a mesma base', () => {
  it('selo "para hoje" conta só vencidos ou vencendo hoje', () => {
    expect(totalLembretesParaHoje(lista, HOJE)).toBe(3);
  });

  it('contador da aba "Em aberto" conta a lista inteira, incluindo futuros', () => {
    expect(totalLembretesAbertos(lista)).toBe(5);
  });

  it('lembrete de passo já concluído (fantasma) não conta em nenhum dos dois', () => {
    const itens: Pick<ProcessoItem, 'id' | 'status'>[] = [{ id: 'passo-1', status: 'feito' }];
    const comFantasma = [...lista, lembrete(HOJE, 'aberto', 'passo-1')];
    expect(totalLembretesParaHoje(comFantasma, HOJE, itens)).toBe(3);
    expect(totalLembretesAbertos(comFantasma, itens)).toBe(5);
  });

  it('plural: 1 lembrete, não "1 lembretes"', () => {
    expect(textoLembretesParaHoje(1)).toBe('1 lembrete para hoje (vencidos ou vencendo hoje)');
    expect(textoLembretesParaHoje(3)).toBe('3 lembretes para hoje (vencidos ou vencendo hoje)');
  });
});
