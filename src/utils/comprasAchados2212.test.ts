// Achados do teste "como usuário" · Compras (22/12): fornecedor da opção, registro da compra
// pré-preenchido, etapa com data, setor de quem pede, Valor do gestor e quem recusa/devolve
import { describe, expect, it } from 'vitest';
import type { PedidoCompra } from '../types/index.ts';
import { cotacaoConcluidaEm, minhaVez, nomeDaOpcao, podeRegistrarAprovacao, setorDeQuemPede, sugestaoDaCompra, veValorNaLista } from './compras.ts';

const fornecedores = [
  { id: 'f1', nome: 'Dell Computadores do Brasil', ativo: true },
  { id: 'f2', nome: 'Kabum', ativo: true },
];

const pedido = (extra: Partial<PedidoCompra> = {}) =>
  ({
    id: 'p1',
    codigo: 'PC-2026-0001',
    titulo: 'Notebook',
    status: 'em_cotacao',
    tipoPedido: 'ti',
    solicitanteId: 's1',
    gestorId: 'g1',
    itens: [{ id: 'i1', tipo: 'equipamento', descricao: 'Notebook', quantidade: 2, ordem: 1 }],
    cotacoes: [{ id: 'o1', itemId: 'i1', fornecedorId: '', loja: 'Kabum', valor: 4500, vencedora: true }],
    eventos: [],
    ...extra,
  }) as unknown as PedidoCompra;

describe('Fornecedor da opção (gestor não lê o cadastro)', () => {
  it('cadastro, nome vindo do banco, loja ou domínio do link — nunca "Opção"', () => {
    expect(nomeDaOpcao({ fornecedorId: 'f1' }, fornecedores)).toBe('Dell Computadores do Brasil');
    expect(nomeDaOpcao({ fornecedorId: 'f9', fornecedorNome: 'Fornecedor X' }, [])).toBe('Fornecedor X');
    expect(nomeDaOpcao({ fornecedorId: '', loja: 'Magalu' }, fornecedores)).toBe('Magalu');
    expect(nomeDaOpcao({ fornecedorId: '', link: 'https://www.amazon.com.br/produto/1' }, fornecedores)).toBe('amazon.com.br');
    expect(nomeDaOpcao({ fornecedorId: '' }, fornecedores)).not.toBe('Opção');
  });
});

describe('Registrar compra começa com o que foi aprovado', () => {
  it('loja da opção escolhida que bate com o cadastro vira o fornecedor; o unitário vem da opção', () => {
    const s = sugestaoDaCompra(pedido(), fornecedores);
    expect(s.fornecedorId).toBe('f2');
    expect(s.loja).toBe('');
    expect(s.valores.i1).toBe(4500);
  });
  it('loja fora do cadastro vai para o campo Loja, com o link', () => {
    const s = sugestaoDaCompra(pedido({ cotacoes: [{ id: 'o1', itemId: 'i1', fornecedorId: '', loja: 'Loja do Bairro', link: 'https://loja.test/x', valor: 10, vencedora: true }] }), fornecedores);
    expect(s.fornecedorId).toBe('');
    expect(s.loja).toBe('Loja do Bairro');
    expect(s.link).toBe('https://loja.test/x');
  });
  it('vale o fornecedor e o unitário gravados na aprovação', () => {
    const p = pedido({ fornecedorId: 'f1', itens: [{ id: 'i1', tipo: 'equipamento', descricao: 'Notebook', quantidade: 2, ordem: 1, valorUnitario: 4300 }] });
    const s = sugestaoDaCompra(p, fornecedores);
    expect(s.fornecedorId).toBe('f1');
    expect(s.valores.i1).toBe(4300);
  });
  it('cotação antiga do pedido inteiro com um item: unitário = total / quantidade', () => {
    const p = pedido({ cotacoes: [{ id: 'c1', fornecedorId: 'f1', valor: 9000, vencedora: true }] });
    const s = sugestaoDaCompra(p, fornecedores);
    expect(s.fornecedorId).toBe('f1');
    expect(s.valores.i1).toBe(4500);
  });
  it('sem opção escolhida e com várias opções, não chuta o preço', () => {
    const p = pedido({
      cotacoes: [
        { id: 'o1', itemId: 'i1', fornecedorId: '', loja: 'A', valor: 10, vencedora: false },
        { id: 'o2', itemId: 'i1', fornecedorId: '', loja: 'B', valor: 12, vencedora: false },
      ],
    });
    expect(sugestaoDaCompra(p, fornecedores).valores.i1).toBeUndefined();
  });
});

describe('Etapa "Aguardando aprovação" com data e quem', () => {
  it('usa o último evento de cotação concluída', () => {
    const p = pedido({
      eventos: [
        { para: 'em_cotacao', em: '2026-12-01T10:00:00Z' },
        { de: 'em_cotacao', para: 'em_cotacao', campo: 'cotacao', por: 'ti1', em: '2026-12-02T10:00:00Z' },
        { de: 'em_cotacao', para: 'em_cotacao', campo: 'cotacao', por: 'ti2', em: '2026-12-03T10:00:00Z' },
      ],
    });
    expect(cotacaoConcluidaEm(p)?.por).toBe('ti2');
    expect(cotacaoConcluidaEm(pedido())).toBeUndefined();
  });
});

describe('Setor de quem pede e coluna Valor', () => {
  it('pedido novo começa com o setor do cadastro de quem pede', () => {
    const setores = [{ id: 'd1', nome: 'Financeiro' }];
    expect(setorDeQuemPede({ setorId: 'd1' }, setores)).toBe('Financeiro');
    expect(setorDeQuemPede({ setorId: 'x' }, setores)).toBe('');
    expect(setorDeQuemPede(undefined, setores)).toBe('');
  });
  it('o gestor vê o valor dos pedidos da equipe; quem pediu não', () => {
    expect(veValorNaLista({ gestorId: 'g1' }, false, 'g1')).toBe(true);
    expect(veValorNaLista({ gestorId: 'g1' }, false, 's1')).toBe(false);
    expect(veValorNaLista({ gestorId: undefined }, true, 's1')).toBe(true);
  });
});

describe('Quem aprova também devolve e recusa', () => {
  it('o gestor (não quem pediu) está na vez da aprovação e a faixa fala em devolver e recusar', () => {
    const p = pedido();
    expect(podeRegistrarAprovacao(p, 'colaborador', 'g1')).toBe(true);
    expect(podeRegistrarAprovacao(p, 'colaborador', 's1')).toBe(false);
    expect(minhaVez(p, 'colaborador', 'g1')).toMatch(/devolva para ajuste ou recuse/);
    // devolvido para ajuste: não é a vez da aprovação
    expect(podeRegistrarAprovacao({ ...p, cotacaoReaberta: true }, 'colaborador', 'g1')).toBe(false);
  });
});
