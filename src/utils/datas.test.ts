// Datas só-dia no fuso do Brasil: o termo gerado em 21/12 aparecia como 20/12.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diaLocal, formatDate, plural } from './formatters.ts';

let tzAntes: string | undefined;
beforeAll(() => {
  tzAntes = process.env.TZ;
  process.env.TZ = 'America/Sao_Paulo';
});
afterAll(() => {
  process.env.TZ = tzAntes;
});

describe('datas só-dia em America/Sao_Paulo', () => {
  it('o fuso do teste é o do Brasil', () => {
    expect(new Date(2026, 11, 21).getTimezoneOffset()).toBe(180);
  });

  it("'AAAA-MM-DD' mostra o próprio dia", () => {
    expect(formatDate('2026-12-21')).toBe('21/12/2026');
    expect(diaLocal('2026-12-21')).toBe('2026-12-21');
  });

  it('data só-dia gravada em timestamptz (meia-noite UTC) mostra o próprio dia, não o anterior', () => {
    expect(formatDate('2026-12-21T00:00:00+00:00')).toBe('21/12/2026');
    expect(formatDate('2026-12-21 00:00:00+00')).toBe('21/12/2026');
    expect(formatDate('2026-12-21T00:00:00.000Z')).toBe('21/12/2026');
    expect(diaLocal('2026-12-21T00:00:00+00:00')).toBe('2026-12-21');
  });

  it('data-hora real vira o dia de quem vê (21/12 às 22h no Brasil é 22/12 em UTC)', () => {
    expect(formatDate('2026-12-22T01:00:00+00:00')).toBe('21/12/2026');
    expect(diaLocal('2026-12-22T01:00:00Z')).toBe('2026-12-21');
    expect(formatDate('2026-12-21T15:30:00-03:00')).toBe('21/12/2026');
  });

  it('vazio e texto inválido', () => {
    expect(formatDate(undefined)).toBe('-');
    expect(formatDate('')).toBe('-');
    expect(formatDate('sem data')).toBe('sem data');
    expect(diaLocal(null)).toBe('');
  });
});

describe('plural', () => {
  it('singular só para 1', () => {
    expect(plural(1, 'termo')).toBe('1 termo');
    expect(plural(0, 'termo')).toBe('0 termos');
    expect(plural(2, 'termo aguardando assinatura', 'termos aguardando assinatura')).toBe('2 termos aguardando assinatura');
    expect(plural(1, 'item', 'itens')).toBe('1 item');
    expect(plural(3, 'item', 'itens')).toBe('3 itens');
  });
});
