import { describe, expect, it } from 'vitest';
import { DIAS_VENCENDO, jaVencida, situacaoVencimento, vencendoEm30Dias } from './vencimentos.ts';

const hoje = '2026-12-18';

describe('vencimento de licença: até 30 dias inclusive (Lote 1)', () => {
  it('a janela é de 30 dias', () => {
    expect(DIAS_VENCENDO).toBe(30);
  });

  it('vence hoje, amanhã e exatamente em 30 dias = vencendo', () => {
    expect(situacaoVencimento('2026-12-18', hoje)).toBe('vencendo');
    expect(situacaoVencimento('2026-12-19', hoje)).toBe('vencendo');
    // O caso que divergia entre telas (<30 × ≤30): o 30º dia entra
    expect(situacaoVencimento('2027-01-17', hoje)).toBe('vencendo');
    expect(vencendoEm30Dias('2027-01-17', hoje)).toBe(true);
  });

  it('em 31 dias ainda é vigente', () => {
    expect(situacaoVencimento('2027-01-18', hoje)).toBe('vigente');
    expect(vencendoEm30Dias('2027-01-18', hoje)).toBe(false);
  });

  it('vencida é categoria separada, fora da conta de vencendo', () => {
    expect(situacaoVencimento('2026-12-17', hoje)).toBe('vencida');
    expect(jaVencida('2026-12-17', hoje)).toBe(true);
    expect(vencendoEm30Dias('2026-12-17', hoje)).toBe(false);
    expect(jaVencida('2026-12-18', hoje)).toBe(false);
  });

  it('sem data ou data inválida não entra em nenhuma conta', () => {
    expect(situacaoVencimento(undefined, hoje)).toBe('sem_data');
    expect(situacaoVencimento('', hoje)).toBe('sem_data');
    expect(situacaoVencimento(null, hoje)).toBe('sem_data');
    expect(vencendoEm30Dias(undefined, hoje)).toBe(false);
  });
});
