// =============================================================================
// A3-03 / A3-10 · Quanto cada item da compra custou de verdade (frete e desconto
// rateados) e quanto vai em cada patrimônio (kit: cada peça é um patrimônio).
// Tudo em centavos inteiros: a soma das partes fecha exatamente no total.
// =============================================================================
import type { PedidoCompra } from '../types/index.ts';
import { totalCompradoDoItem } from './licencaPedido.ts';

/** Divide `total` centavos na proporção dos pesos; as sobras vão para os maiores restos */
function ratear(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((s, p) => s + p, 0);
  if (!total || !soma) return pesos.map(() => 0);
  // Contas inteiras, iguais às do banco (ratear_centavos)
  const produtos = pesos.map((p) => BigInt(total) * BigInt(p));
  const partes = produtos.map((x) => Number(x / BigInt(soma)));
  let sobra = total - partes.reduce((s, p) => s + p, 0);
  const ordem = produtos.map((x, n) => ({ n, resto: Number(x % BigInt(soma)) })).sort((a, b) => b.resto - a.resto || a.n - b.n);
  for (const { n } of ordem) {
    if (sobra <= 0) break;
    partes[n] += 1;
    sobra -= 1;
  }
  return partes;
}

/** Custo de aquisição de cada item: o total pago + frete (só no que é físico) − desconto */
export function custoDosItens(p: Pick<PedidoCompra, 'itens' | 'compraFrete' | 'compraDesconto'>): Record<string, number> {
  const base = p.itens.map((i) => Math.round(totalCompradoDoItem(i, i.valorUnitario) * 100));
  const fisico = p.itens.map((i, n) => (i.tipo === 'equipamento' || i.tipo === 'acessorio' ? base[n] : 0));
  const frete = ratear(Math.round((p.compraFrete || 0) * 100), fisico.some((v) => v > 0) ? fisico : base);
  const comFrete = base.map((v, n) => v + frete[n]);
  const desconto = ratear(Math.round((p.compraDesconto || 0) * 100), comFrete);
  return Object.fromEntries(p.itens.map((i, n) => [i.id, (comFrete[n] - desconto[n]) / 100]));
}

/** O valor de cada uma das `pecas`; os centavos que sobram vão nas primeiras */
export function dividirEmPecas(total: number, pecas: number): number[] {
  if (pecas <= 0) return [];
  const centavos = Math.round(total * 100);
  const base = Math.floor(centavos / pecas);
  const sobra = centavos - base * pecas;
  return Array.from({ length: pecas }, (_, n) => (base + (n < sobra ? 1 : 0)) / 100);
}
