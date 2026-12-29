// Lote 1 (decisão 11) · Imprimir o pedido de compra: tabela dos itens para a
// janela de impressão (imprimirTabela). Quem não vê valores no pedido
// (semValores) imprime sem valores também — a impressão não vaza o que a
// tela esconde.
import type { PedidoCompra } from '../../types/index.ts';
import { opcaoEscolhida, opcoesDoItem, unitarioDoItem, valorDoPedido } from '../../utils/compras.ts';
import { brl } from '../../utils/financeiro.ts';
import { totalCompradoDoItem } from '../../utils/licencaPedido.ts';

export function tabelaPedido(
  p: PedidoCompra,
  nomeFornecedor: (fornecedorId: string) => string
): { cabecalho: string[]; linhas: (string | number)[][] } {
  const comValores = !p.semValores;
  const cabecalho = ['Item', 'Detalhe', 'Qtd.', ...(comValores ? ['Unitário', 'Total do item'] : []), 'Opção escolhida'];
  const linhas: (string | number)[][] = p.itens.map((i) => {
    const unit = p.valorFinal != null ? i.valorUnitario : unitarioDoItem(p, i);
    // 29/12: uma opção só vale como a escolhida, igual à ficha (antes a coluna saía vazia)
    const opcoes = opcoesDoItem(p, i.id);
    const escolhida = opcaoEscolhida(p, i.id) || (opcoes.length === 1 ? opcoes[0] : undefined);
    const onde = escolhida ? nomeFornecedor(escolhida.fornecedorId) || escolhida.loja || '' : '';
    return [
      i.descricao,
      [i.marca, i.modelo, i.especificacao].filter(Boolean).join(' · '),
      i.quantidade,
      ...(comValores ? [unit ? brl(unit) : '—', unit ? brl(totalCompradoDoItem(i, unit)) : '—'] : []),
      onde,
    ];
  });
  if (comValores && p.itens.length > 0) {
    linhas.push([p.valorFinal != null ? 'Valor final' : 'Total', '', '', '', brl(valorDoPedido(p)), '']);
  }
  return { cabecalho, linhas };
}
