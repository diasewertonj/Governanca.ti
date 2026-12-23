import { cotacaoPronta, periodoDoPedido, totaisPorPeriodo } from './compras.ts';
import { describe, expect, it } from 'vitest';
import {
  camposLicencaNova,
  custoRecorrente,
  dadosLicencaDoItem,
  fatorDoItem,
  licencaComMesmoNome,
  licencaDepois,
  nomeLicencaIgual,
  renovacaoSugerida,
  rotuloValorLicenca,
  totalDoItem,
  valorPorAssento,
} from './licencaPedido.ts';

const lic = (nome: string, extra: Record<string, unknown> = {}) => ({ id: nome, nome, status: 'ativa' as const, ...extra });

describe('licencaComMesmoNome', () => {
  const lista = [lic('Microsoft 365 Business Standard'), lic('Adobe Acrobat Pro'), lic('Antigo', { status: 'inativa' as const })];
  it('acha sem acento, maiúsculas e o que está entre parênteses', () => {
    expect(licencaComMesmoNome('adobe acrobat pro (assento anual)', lista)?.id).toBe('Adobe Acrobat Pro');
    expect(licencaComMesmoNome('MICROSOFT 365 business standard', lista)?.id).toBe('Microsoft 365 Business Standard');
  });
  it('nome que começa com o da licença também sugere', () => {
    expect(licencaComMesmoNome('Adobe Acrobat Pro DC', lista)?.id).toBe('Adobe Acrobat Pro');
  });
  it('não sugere inativa, nome curto nem diferente', () => {
    expect(licencaComMesmoNome('Antigo', lista)).toBeUndefined();
    expect(licencaComMesmoNome('Ad', lista)).toBeUndefined();
    expect(licencaComMesmoNome('Figma', lista)).toBeUndefined();
  });
});

describe('dadosLicencaDoItem', () => {
  it('item com cobrança gravada vale o do item', () => {
    expect(dadosLicencaDoItem({ descricao: 'X', licencaCobranca: 'unico', licencaPrecoAssento: false, licencaRenovacaoAuto: false })).toEqual({
      cobranca: 'unico',
      precoAssento: false,
      renovacaoAuto: false,
    });
  });
  it('pedido antigo: sugere pela licença existente', () => {
    expect(dadosLicencaDoItem({ descricao: 'X' }, { tipoCobranca: 'anual', formaCobranca: 'propria', pagamento: { precoPorAssento: true } }).cobranca).toBe('anual');
  });
  it('pedido antigo sem licença: "anual" no nome sugere anual; senão fica para escolher', () => {
    expect(camposLicencaNova('Adobe Acrobat Pro (assento anual)')).toEqual({ licencaCobranca: 'anual', licencaPrecoAssento: true, licencaRenovacaoAuto: true });
    expect(camposLicencaNova('Figma').licencaCobranca).toBeUndefined();
  });
});

describe('renovacaoSugerida', () => {
  it('1º vencimento + 1 mês ou + 1 ano; pagamento único não renova', () => {
    expect(renovacaoSugerida('2026-12-10', 'mensal')).toBe('2027-01-10');
    expect(renovacaoSugerida('2026-12-10', 'anual')).toBe('2027-12-10');
    expect(renovacaoSugerida('2026-01-31', 'mensal')).toBe('2026-02-28');
    expect(renovacaoSugerida('2026-12-10', 'unico')).toBe('');
    expect(renovacaoSugerida(undefined, 'mensal')).toBe('');
  });
});

describe('licencaDepois e valorPorAssento', () => {
  it('preço por assento: o total acompanha', () => {
    const l = { valorMensal: 100, assentosTotais: 4, formaCobranca: 'propria' as const, pagamento: { precoPorAssento: true, valorAssento: 25 } };
    expect(licencaDepois(l, 2)).toEqual({ assentos: 6, valor: 150, automatico: true });
    expect(valorPorAssento(l)).toBe(25);
  });
  it('valor fechado: pede o novo valor e sugere o atual + o acréscimo da compra', () => {
    const l = { valorMensal: 40, assentosTotais: 4, formaCobranca: 'propria' as const };
    expect(licencaDepois(l, 2, 20)).toEqual({ assentos: 6, valor: null, automatico: false, sugerido: 60 });
    expect(valorPorAssento(l)).toBe(10);
  });
  it('pelo contrato ou sem custo: só os assentos', () => {
    expect(licencaDepois({ valorMensal: 0, assentosTotais: 5, formaCobranca: 'contrato' }, 1)).toEqual({ assentos: 6, valor: 0, automatico: true });
  });
});

describe('custoRecorrente', () => {
  it('mensal soma 12 meses; anual é o próprio; único não tem', () => {
    expect(custoRecorrente('mensal', 90)).toEqual({ porPeriodo: 90, em12Meses: 1080 });
    expect(custoRecorrente('anual', 1200)).toEqual({ porPeriodo: 1200, em12Meses: 1200 });
    expect(custoRecorrente('unico', 500)).toBeNull();
    expect(custoRecorrente(undefined, 500)).toBeNull();
  });
});

describe('valor fechado do plano (não multiplica pelos assentos)', () => {
  const fechado = { tipo: 'licenca' as const, quantidade: 5, licencaCobranca: 'anual' as const, licencaPrecoAssento: false };
  it('R$ 3.000/ano com 5 assentos é R$ 3.000, não R$ 15.000', () => {
    expect(fatorDoItem(fechado)).toBe(1);
    expect(totalDoItem(fechado, 3000)).toBe(3000);
  });
  it('por assento, pagamento único e equipamento multiplicam', () => {
    expect(totalDoItem({ ...fechado, licencaPrecoAssento: true }, 30)).toBe(150);
    expect(totalDoItem({ ...fechado, licencaCobranca: 'unico' }, 100)).toBe(500);
    expect(totalDoItem({ tipo: 'equipamento', quantidade: 2 }, 1200)).toBe(2400);
  });
  it('rótulos: por assento, do plano (nova), acréscimo no plano (existente), por licença (único)', () => {
    expect(rotuloValorLicenca({ licencaCobranca: 'mensal', licencaPrecoAssento: true })).toBe('Valor por assento/mês');
    expect(rotuloValorLicenca({ licencaCobranca: 'anual', licencaPrecoAssento: false })).toBe('Valor do plano/ano');
    expect(rotuloValorLicenca({ licencaCobranca: 'anual', licencaPrecoAssento: false }, 'Preço')).toBe('Preço do plano/ano');
    expect(rotuloValorLicenca({ licencaCobranca: 'mensal', licencaPrecoAssento: false, licencaId: 'l1' })).toBe('Acréscimo no plano/mês');
    expect(rotuloValorLicenca({ licencaCobranca: 'unico' })).toBe('Valor por licença (pagamento único)');
  });
});

describe('nomeLicencaIgual (pré-seleciona a existente)', () => {
  it('igual sem acento/maiúsculas/parênteses; prefixo não conta', () => {
    expect(nomeLicencaIgual('Adobe Acrobat Pro', 'adobe acrobat pro (assento anual)')).toBe(true);
    expect(nomeLicencaIgual('Adobe Acrobat Pro', 'Adobe Acrobat Pro DC')).toBe(false);
  });
});
describe('lista e status sem misturar nem expor', () => {
  const lic = (c: 'mensal' | 'anual' | 'unico', v: number) => ({ valorFinal: v, cotacoes: [], itens: [{ id: 'i', tipo: 'licenca' as const, descricao: 'x', quantidade: 1, licencaCobranca: c }] });
  it('total da lista separa gasto único, /mês e /ano', () => {
    const eq = { valorFinal: 1000, cotacoes: [], itens: [{ id: 'e', tipo: 'equipamento' as const, descricao: 'n', quantidade: 1 }] };
    expect(periodoDoPedido(lic('anual', 3000) as never)).toBe('anual');
    expect(periodoDoPedido(eq as never)).toBe('unico');
    expect(totaisPorPeriodo([lic('mensal', 125), lic('anual', 3000), lic('unico', 50), eq] as never)).toEqual({ mensal: 125, anual: 3000, unico: 1050 });
  });
  it('quem pediu (sem ler as opções) vê a cotação pronta pelo temOpcao do banco', () => {
    const base = { status: 'em_cotacao' as const, cotacoes: [], cotacaoReaberta: false };
    expect(cotacaoPronta({ ...base, itens: [{ id: 'i', tipo: 'licenca', descricao: 'x', quantidade: 1 }] } as never)).toBe(false);
    expect(cotacaoPronta({ ...base, itens: [{ id: 'i', tipo: 'licenca', descricao: 'x', quantidade: 1, temOpcao: true }] } as never)).toBe(true);
  });
});