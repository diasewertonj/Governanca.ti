// Achados dos testes de Compras (21/12): etapa "Aguardando aprovação", aprovador em 2ª pessoa e preço
import { describe, expect, it } from 'vitest';
import type { PedidoCompra } from '../types/index.ts';
import { ETAPAS_PEDIDO, conferirPreco, descricaoVezPedido, etapaAtualDoPedido, indiceEtapa, quemAprovaPedido, quemEhAvisado } from './compras.ts';
import { digitandoMoeda, textoDaMoeda, valorDaMoeda } from './mascaras.ts';

const pronta = {
  status: 'em_cotacao',
  tipoPedido: 'ti',
  gestorId: 'g1',
  gestorNome: 'Maria Gestora',
  itens: [{ id: 'i1', tipo: 'equipamento', descricao: 'Notebook', quantidade: 1, ordem: 1 }],
  cotacoes: [{ id: 'o1', itemId: 'i1', fornecedorId: '', valor: 10, vencedora: true }],
} as unknown as PedidoCompra;

describe('Etapas do pedido', () => {
  it('cotação pronta fica em "Aguardando aprovação"; devolvido para ajuste volta para "Em cotação"', () => {
    const aguardando = ETAPAS_PEDIDO.indexOf('aguardando_aprovacao');
    expect(etapaAtualDoPedido(pronta)).toBe(aguardando);
    expect(etapaAtualDoPedido({ ...pronta, cotacaoReaberta: true })).toBe(ETAPAS_PEDIDO.indexOf('em_cotacao'));
    expect(etapaAtualDoPedido({ ...pronta, cotacoes: [] })).toBe(ETAPAS_PEDIDO.indexOf('em_cotacao'));
    expect(indiceEtapa('aguardando')).toBe(aguardando);
    expect(indiceEtapa('aprovado')).toBe(aguardando + 1);
    expect(indiceEtapa('recusado')).toBe(-1);
  });
});

describe('Aprovador visto pelo próprio gestor', () => {
  it('o gestor lê "você", os outros leem o nome', () => {
    expect(quemAprovaPedido(pronta, 'g1')).toContain('você');
    expect(quemAprovaPedido(pronta, 'g1')).not.toContain('Maria Gestora');
    expect(quemAprovaPedido(pronta, 'outro')).toContain('Maria Gestora');
    expect(descricaoVezPedido(pronta, 'g1')).not.toContain('Maria Gestora');
    expect(quemEhAvisado(pronta, 'g1')).not.toContain('Maria Gestora');
  });
});

describe('Campo de preço (em reais, vírgula nos centavos)', () => {
  it('4500 → 4.500,00 (como o E2E espera) e centavos só depois da vírgula', () => {
    expect(digitandoMoeda('4500')).toBe('4.500');
    expect(valorDaMoeda(digitandoMoeda('4500'))).toBe(4500);
    expect(textoDaMoeda(4500)).toBe('4.500,00');
    expect(valorDaMoeda(digitandoMoeda('4500,5'))).toBe(4500.5);
    // ponto digitado por último vira a vírgula dos centavos
    expect(digitandoMoeda('45.')).toBe('45,');
  });
  it('valor por unidade muito alto pede conferência', () => {
    expect(conferirPreco(4500)).toBe('');
    expect(conferirPreco(undefined)).toBe('');
    expect(conferirPreco(500000)).toMatch(/Confira: R\$\s?500\.000,00/);
  });
});
