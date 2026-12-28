import { describe, expect, it } from 'vitest';
import { importacaoDeExistente, pagamentoComTotal, valorDoAssentoNoTotal } from './licencaValores.ts';
import { licencaDepois } from './licencaPedido.ts';

const porAssento = { precoPorAssento: true, valorAssento: 100 };

describe('preço por assento acompanha o novo total (A2-03)', () => {
  it('renovação de 10 assentos para R$ 1.200 passa o assento para R$ 120; +1 assento vira R$ 1.320', () => {
    const pagamento = pagamentoComTotal(porAssento, 1200, 10);
    expect(pagamento?.valorAssento).toBe(120);
    expect(licencaDepois({ valorMensal: 1200, assentosTotais: 10, formaCobranca: 'propria', pagamento }, 1).valor).toBe(1320);
  });

  it('valor fechado não ganha preço por assento; sem assentos não divide', () => {
    expect(pagamentoComTotal({ precoPorAssento: false }, 1200, 10)).toEqual({ precoPorAssento: false });
    expect(pagamentoComTotal(undefined, 1200, 10)).toBeUndefined();
    expect(valorDoAssentoNoTotal(100, 0)).toBeUndefined();
    expect(valorDoAssentoNoTotal(1000, 3)).toBe(333.33);
  });

  const licenca = { assentosTotais: 10, assentosAlocados: 4, valorMensal: 1000, pagamento: porAssento };

  it('importação sem valor em licença por assento: o total acompanha os assentos', () => {
    expect(importacaoDeExistente(licenca, true, { assentos: 12 })).toEqual({ assentos: 12, valor: 1200 });
    expect(importacaoDeExistente(licenca, true, { assentos: 10 })).toEqual({ assentos: 10 });
    expect(importacaoDeExistente(licenca, true, { assentos: 12, valor: 1500 })).toEqual({ assentos: 12, valor: 1500 });
  });

  it('importação não passa abaixo dos em uso e não põe valor em licença paga por contrato', () => {
    expect(importacaoDeExistente(licenca, false, { assentos: 2, valor: 900 })).toEqual({ assentos: 4 });
  });
});
