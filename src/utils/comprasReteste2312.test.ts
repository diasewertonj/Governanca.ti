// Reteste 23/12 · Compras: textos coerentes com quem lê e com o que existe.
import { describe, expect, it } from 'vitest';
import { CAMINHO_GASTOS, dadosConferidosRecebimento } from './compras.ts';
import { menuDoPapel } from './navegacao.ts';
import { pendenciasDesdeVisita, vistosDe } from './notificacoes.ts';

describe('reteste 23/12 · compras', () => {
  it('B: sino do gestor avisa o pedido esperando por ele, uma vez por situação', () => {
    const agora = {
      chamados: [],
      pedidosParaMim: [
        { id: 'p1', codigo: 'PC-1', titulo: 'Notebook', status: 'aguardando' },
        { id: 'p2', codigo: 'PC-2', titulo: 'Mouse', status: 'em_cotacao' },
      ],
    };
    const eu = { id: 'g1', papel: 'colaborador' as const };
    const primeira = pendenciasDesdeVisita(null, agora, eu, '2026-12-23T10:00:00Z');
    // só a aprovação; o texto não repete o título do pedido (não se confunde com a linha da lista)
    expect(primeira.map((n) => n.titulo)).toEqual(['Pedido PC-1 esperando sua aprovação']);
    expect(primeira[0].texto).not.toContain('Notebook');
    expect(pendenciasDesdeVisita(vistosDe(agora), agora, eu, '2026-12-23T10:05:00Z')).toEqual([]);
  });
  it('recebimento sem NF não promete "com NF" (confirmação não se contradiz)', () => {
    expect(dadosConferidosRecebimento(true)).toMatch(/^com NF/);
    const semNf = dadosConferidosRecebimento(false);
    expect(semNf).not.toMatch(/com NF/);
    expect(semNf).toContain('sem número da NF');
  });
  it('o caminho dos gastos começa por um menu que Compras tem', () => {
    expect(CAMINHO_GASTOS.startsWith('Visão financeira')).toBe(true);
    expect(JSON.stringify(menuDoPapel('compras'))).toContain('visao-financeira');
  });
});
