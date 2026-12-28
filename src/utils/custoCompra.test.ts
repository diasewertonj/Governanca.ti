import { describe, expect, it } from 'vitest';
import type { ItemPedido } from '../types/index.ts';
import { custoDosItens, dividirEmPecas } from './custoCompra.ts';
import { licencaDepois, totalCompradoDoItem, totalFechadoDaLicenca } from './licencaPedido.ts';

const item = (x: Partial<ItemPedido> & Pick<ItemPedido, 'id'>): ItemPedido => ({ tipo: 'equipamento', descricao: x.id, quantidade: 1, ordem: 1, ...x });
const soma = (v: number[]) => Math.round(v.reduce((s, x) => s + x, 0) * 100) / 100;

describe('valor de cada patrimônio (A3-03 e A3-10)', () => {
  it('10 kits de 200: 20 peças de 100', () => {
    const c = custoDosItens({ itens: [item({ id: 'kit', quantidade: 10, valorUnitario: 200 })] });
    const pecas = dividirEmPecas(c.kit, 20);
    expect(pecas).toEqual(Array(20).fill(100));
    expect(soma(pecas)).toBe(2000);
  });
  it('gasto de 6.100 (6.000 + frete 100) fica 6.100 no inventário', () => {
    const c = custoDosItens({ itens: [item({ id: 'nb', quantidade: 5, valorUnitario: 1200 })], compraFrete: 100 });
    expect(dividirEmPecas(c.nb, 5)).toEqual(Array(5).fill(1220));
  });
  it('frete só no que é físico, desconto em tudo, soma fecha no total', () => {
    const c = custoDosItens({
      itens: [item({ id: 'nb', quantidade: 3, valorUnitario: 1000 }), item({ id: 'srv', tipo: 'servico', valorUnitario: 1000 })],
      compraFrete: 100,
      compraDesconto: 41,
    });
    expect(c.nb).toBeGreaterThan(3000);
    expect(c.srv).toBeLessThan(1000);
    expect(soma(Object.values(c))).toBe(4059);
    expect(soma(dividirEmPecas(c.nb, 3))).toBe(c.nb);
  });
  it('frete 50 e desconto 30 sobre 2.002,55: 1.011,28 + 1.011,27 (igual ao banco)', () => {
    const c = custoDosItens({ itens: [item({ id: 'nb', quantidade: 2, valorUnitario: 1001.28, valorTotalPago: 2002.55 })], compraFrete: 50, compraDesconto: 30 });
    expect(dividirEmPecas(c.nb, 2)).toEqual([1011.28, 1011.27]);
  });
  it('notebook, cabo e licença com frete 50 e desconto 30', () => {
    const c = custoDosItens({
      itens: [
        item({ id: 'nb', quantidade: 2, valorUnitario: 1000 }),
        item({ id: 'cabo', tipo: 'acessorio', quantidade: 5, valorUnitario: 20 }),
        item({ id: 'lic', tipo: 'licenca', quantidade: 3, valorUnitario: 100, licencaPrecoAssento: true }),
      ],
      compraFrete: 50,
      compraDesconto: 30,
    });
    expect(c).toEqual({ nb: 2022.55, cabo: 101.12, lic: 296.33 });
    expect(dividirEmPecas(c.nb, 2)).toEqual([1011.28, 1011.27]);
    expect(c.cabo / 5).toBeCloseTo(20.224, 10);
  });
  it('desconto do tamanho do total não deixa valor negativo', () => {
    const c = custoDosItens({ itens: [item({ id: 'a', valorUnitario: 10 }), item({ id: 's', tipo: 'servico', valorUnitario: 90 })], compraFrete: 50, compraDesconto: 150 });
    expect(c).toEqual({ a: 0, s: 0 });
  });
});

describe('total do item (A3-08) e segunda entrega (A3-04 / A3-R1)', () => {
  it('100 em 3 unidades continua 100', () => {
    const i = item({ id: 'x', quantidade: 3, valorUnitario: 33.33, valorTotalPago: 100 });
    expect(totalCompradoDoItem(i, 33.33)).toBe(100);
    expect(custoDosItens({ itens: [i] }).x).toBe(100);
    expect(dividirEmPecas(100, 3)).toEqual([33.34, 33.33, 33.33]);
    // Outro unitário (estimativa, opção): vale a conta normal
    expect(totalCompradoDoItem(i, 40)).toBe(120);
  });
  it('licença por assento do pedido: completando 3 de 3, vale o total pago', () => {
    const i = { quantidade: 3, quantidadeRecebida: 2, valorUnitario: 33.33, valorTotalPago: 100 };
    const l = { pedidoId: 'p', assentosTotais: 2, valorMensal: 66.66, pagamento: { precoPorAssento: true, valorAssento: 33.33 } };
    expect(totalFechadoDaLicenca('p', i, l, 1)).toBe(100);
  });
  it('licença existente por assento: valor anterior + total pago (100 + 100 = 200, não 199,98)', () => {
    const i = { quantidade: 3, valorUnitario: 33.33, valorTotalPago: 100 };
    const l = { pedidoId: 'outro', assentosTotais: 3, valorMensal: 100, pagamento: { precoPorAssento: true, valorAssento: 33.33 } };
    expect(totalFechadoDaLicenca('p', i, l, 3)).toBe(200);
    expect(totalFechadoDaLicenca('p', i, l, 2)).toBe(166.67);
    expect(totalFechadoDaLicenca('p', { ...i, quantidadeRecebida: 2 }, { ...l, assentosTotais: 5, valorMensal: 166.67 }, 1)).toBe(200);
    // Outro preço na compra: segue preço da licença × assentos
    expect(totalFechadoDaLicenca('p', { ...i, valorUnitario: 40 }, l, 3)).toBeUndefined();
  });
  const plano = { valorMensal: 1000, assentosTotais: 5, formaCobranca: 'propria' as const };
  it('1ª entrega sugere 1.300; as seguintes mantêm o atual', () => {
    expect(licencaDepois(plano, 3, 300).sugerido).toBe(1300);
    expect(licencaDepois({ ...plano, valorMensal: 1300 }, 2, 300, true).sugerido).toBe(1300);
  });
});
