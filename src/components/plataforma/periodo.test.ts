import { describe, expect, it } from 'vitest';
import { umMesDepois } from './periodo.ts';

describe('umMesDepois (período sugerido do pagamento)', () => {
  it('dia comum: véspera do mesmo dia no mês seguinte', () => {
    expect(umMesDepois('2026-01-01')).toBe('2026-01-31');
    expect(umMesDepois('2026-03-15')).toBe('2026-04-14');
    expect(umMesDepois('2026-12-10')).toBe('2027-01-09');
  });

  it('dia que o mês seguinte não tem: para no último dia dele', () => {
    expect(umMesDepois('2026-01-31')).toBe('2026-02-28');
    expect(umMesDepois('2026-01-29')).toBe('2026-02-28');
    expect(umMesDepois('2028-01-30')).toBe('2028-02-29');
    expect(umMesDepois('2026-03-31')).toBe('2026-04-30');
  });
});
