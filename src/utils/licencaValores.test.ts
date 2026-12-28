import { describe, expect, it, vi } from 'vitest';
import { concluirContratoNaHora, importacaoDeExistente, pagamentoComTotal, valorDoAssentoNoTotal, valorMoedaNoAjuste } from './licencaValores.ts';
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
});

describe('o que a importação grava numa licença já cadastrada', () => {
  const licenca = { assentosTotais: 10, assentosAlocados: 4, valorMensal: 1000, pagamento: porAssento };
  const admin = { propria: true, podeAjustar: true };

  it('ajuste de assentos recusado ou proibido: nem assentos, nem valor, nem periodicidade', () => {
    const r = importacaoDeExistente(licenca, { propria: true, podeAjustar: false }, { assentos: 12, cobranca: 'anual', valor: 1500 });
    expect(r).toEqual({ assentos: 10, semAjuste: true, falta: null });
  });

  it('sem mudar o total, quem não é administrador grava o valor informado', () => {
    const r = importacaoDeExistente(licenca, { propria: true, podeAjustar: false }, { assentos: 10, cobranca: 'mensal', valor: 900 });
    expect(r).toMatchObject({ assentos: 10, valor: 900, cobranca: 'mensal', semAjuste: false });
  });

  it('por assento sem valor: o total acompanha os assentos e a periodicidade continua a atual', () => {
    const r = importacaoDeExistente(licenca, admin, { assentos: 12, cobranca: 'anual' });
    expect(r).toMatchObject({ assentos: 12, valor: 1200, falta: null });
    expect(r.cobranca).toBeUndefined();
    expect(importacaoDeExistente(licenca, admin, { assentos: 10, cobranca: 'mensal' }).valor).toBeUndefined();
  });

  it('valor fechado com mais assentos e sem valor: exige o valor; com menos, não', () => {
    const fechada = { ...licenca, pagamento: { precoPorAssento: false } };
    expect(importacaoDeExistente(fechada, admin, { assentos: 12, cobranca: 'mensal' }).falta).toBe('valor');
    expect(importacaoDeExistente(fechada, admin, { assentos: 8, cobranca: 'mensal' }).falta).toBeNull();
    expect(importacaoDeExistente(fechada, admin, { assentos: 12, cobranca: 'mensal', valor: 1300 }).falta).toBeNull();
  });

  it('moeda estrangeira: valor digitado pede o valor na moeda; o calculado escala junto', () => {
    const dolar = { ...licenca, pagamento: { ...porAssento, moeda: 'USD' as const, valorMoeda: 200 } };
    expect(importacaoDeExistente(dolar, admin, { assentos: 10, cobranca: 'mensal', valor: 1100 }).falta).toBe('valorMoeda');
    expect(importacaoDeExistente(dolar, admin, { assentos: 10, cobranca: 'mensal', valor: 1100, valorMoeda: 220 }).valorMoeda).toBe(220);
    expect(importacaoDeExistente(dolar, admin, { assentos: 12, cobranca: 'mensal' })).toMatchObject({ valor: 1200, valorMoeda: 240 });
  });

  it('não passa abaixo dos em uso e não põe valor em licença paga por contrato', () => {
    expect(importacaoDeExistente(licenca, { propria: false, podeAjustar: true }, { assentos: 2, cobranca: 'mensal', valor: 900 })).toEqual({
      assentos: 4,
      semAjuste: false,
      falta: null,
    });
  });
});

describe('"Criar contrato agora" (A2-10)', () => {
  const base = () => ({
    provisoria: true,
    licencaId: 'lic-1',
    itens: [{ licencaId: 'lic-1' }] as { licencaId?: string }[] | null,
    passarAoContrato: vi.fn(async (): Promise<string | null> => null),
    cancelarFaturas: vi.fn(async (): Promise<string | null> => null),
  });

  it('contrato salvo com o software: passa a "por contrato" e cancela as faturas próprias', async () => {
    const d = base();
    expect(await concluirContratoNaHora(d)).toBe('contrato');
    expect(d.passarAoContrato).toHaveBeenCalledTimes(1);
    expect(d.cancelarFaturas).toHaveBeenCalledTimes(1);
  });

  it('contrato não salvo, ou salvo sem o software: nada muda', async () => {
    for (const [itens, esperado] of [[null, 'nao_salvo'], [[{ licencaId: 'outra' }], 'sem_o_software']] as const) {
      const d = { ...base(), itens: itens as { licencaId?: string }[] | null };
      expect(await concluirContratoNaHora(d)).toBe(esperado);
      expect(d.passarAoContrato).not.toHaveBeenCalled();
      expect(d.cancelarFaturas).not.toHaveBeenCalled();
    }
  });

  it('falha ao gravar tenta de novo; persistindo, avisa e não cancela faturas', async () => {
    const d = base();
    d.passarAoContrato.mockResolvedValueOnce('rede');
    expect(await concluirContratoNaHora(d)).toBe('contrato');
    expect(d.passarAoContrato).toHaveBeenCalledTimes(2);

    const e = base();
    e.passarAoContrato.mockResolvedValue('rede');
    expect(await concluirContratoNaHora(e)).toEqual({ falha: 'software', mensagem: 'rede' });
    expect(e.cancelarFaturas).not.toHaveBeenCalled();
  });

  it('quem já era pago por contrato não é mexido', async () => {
    const d = { ...base(), provisoria: false };
    expect(await concluirContratoNaHora(d)).toBe('sem_mudanca');
    expect(d.passarAoContrato).not.toHaveBeenCalled();
  });
});

describe('valor na moeda no ajuste de assentos', () => {
  const dolar = { precoPorAssento: true, valorAssento: 100, moeda: 'USD' as const, valorMoeda: 200 };

  it('por assento acompanha; valor fechado não muda sozinho; em reais não há', () => {
    expect(valorMoedaNoAjuste(dolar, 10, 12)).toBe(240);
    expect(valorMoedaNoAjuste({ ...dolar, precoPorAssento: false }, 10, 12)).toBe(200);
    expect(valorMoedaNoAjuste({ precoPorAssento: true }, 10, 12)).toBeUndefined();
  });
});
