import { describe, expect, it } from 'vitest';
import type { PedidoCompra } from '../../types/index.ts';
import { tabelaPedido } from './imprimirPedido.ts';

const pedido = (dados: Partial<PedidoCompra>): PedidoCompra =>
  ({
    id: 'pc-1',
    codigo: 'PC-2026-0007',
    titulo: 'Notebook para admissão',
    categoria: 'hardware',
    area: 'T.I.',
    status: 'aprovado',
    tipoPedido: 'ti',
    criadoEm: '2026-12-01T00:00:00Z',
    itens: [
      { id: 'i1', tipo: 'hardware', descricao: 'Notebook 14"', marca: 'Dell', modelo: 'Latitude', quantidade: 2, ordem: 1 },
    ],
    cotacoes: [{ id: 'c1', itemId: 'i1', fornecedorId: 'f-1', valor: 4500, vencedora: true }],
    eventos: [],
    ...dados,
  }) as PedidoCompra;

describe('imprimir pedido de compra (Lote 1, decisão 11)', () => {
  it('itens com opção escolhida, unitário, total do item e total do pedido', () => {
    const t = tabelaPedido(pedido({}), () => 'Revenda X');
    expect(t.cabecalho).toEqual(['Item', 'Detalhe', 'Qtd.', 'Unitário', 'Total do item', 'Opção escolhida']);
    expect(t.linhas[0][0]).toBe('Notebook 14"');
    expect(t.linhas[0][1]).toBe('Dell · Latitude');
    expect(t.linhas[0][2]).toBe(2);
    expect(String(t.linhas[0][3])).toContain('4.500');
    expect(String(t.linhas[0][4])).toContain('9.000');
    expect(t.linhas[0][5]).toBe('Revenda X');
    expect(t.linhas[1][0]).toBe('Total');
    expect(String(t.linhas[1][4])).toContain('9.000');
  });

  it('uma opção só, sem marcar a escolhida, sai na coluna; com duas sem escolha fica vazia', () => {
    const uma = { id: 'c1', itemId: 'i1', fornecedorId: 'f-1', valor: 4500, vencedora: false };
    expect(tabelaPedido(pedido({ cotacoes: [uma] }), () => 'Dell').linhas[0][5]).toBe('Dell');
    expect(tabelaPedido(pedido({ cotacoes: [uma, { ...uma, id: 'c2' }] }), () => 'Dell').linhas[0][5]).toBe('');
  });

  it('quem não vê valores imprime sem valores', () => {
    const t = tabelaPedido(pedido({ semValores: true, cotacoes: [] }), () => '');
    expect(t.cabecalho).toEqual(['Item', 'Detalhe', 'Qtd.', 'Opção escolhida']);
    expect(t.linhas).toHaveLength(1);
    expect(JSON.stringify(t)).not.toContain('4.500');
  });
});
