import { describe, expect, it } from 'vitest';
import { menuDoPapel, normalizarPedido, recortesPatrimonio, separarAba, vistasDoPapel } from './navegacao.ts';
import { vistaPermitida } from './permissoes.ts';

/**
 * Lote 3 (item 1): Imobilizado, Equipamentos de T.I. (contábil), valor do
 * inventário e relatório contábil viraram as 3 abas de Patrimônio e contábil.
 * Nome antigo cai na aba correspondente. Compras e o dono da conta (qualquer
 * papel, inclusive T.I.) veem os quatro recortes empilhados nas abas.
 */
describe('Patrimônio e contábil: redirects dos nomes antigos', () => {
  it('cada tela antiga abre a tela nova na aba correspondente', () => {
    expect(separarAba(normalizarPedido('imobilizado'))).toEqual({ vista: 'patrimonio-contabil', aba: 'inventario' });
    expect(separarAba(normalizarPedido('conferencia'))).toEqual({ vista: 'patrimonio-contabil', aba: 'inventario' });
    expect(separarAba(normalizarPedido('contabil_ti'))).toEqual({ vista: 'patrimonio-contabil', aba: 'inventario' });
    expect(separarAba(normalizarPedido('imobilizado-inventario'))).toEqual({ vista: 'patrimonio-contabil', aba: 'valor-contabil' });
    expect(separarAba(normalizarPedido('patrimonio'))).toEqual({ vista: 'patrimonio-contabil', aba: 'valor-contabil' });
    expect(separarAba(normalizarPedido('relatorio_contabil'))).toEqual({ vista: 'patrimonio-contabil', aba: 'relatorio-contabilidade' });
  });

  it('o nome novo e a aba pedida passam direto', () => {
    expect(normalizarPedido('patrimonio-contabil')).toBe('patrimonio-contabil');
    expect(normalizarPedido('patrimonio-contabil#valor-contabil')).toBe('patrimonio-contabil#valor-contabil');
  });

  it('menu lateral: uma entrada só, sem as duplicadas', () => {
    for (const [papel, opcoes] of [
      ['compras', {}],
      ['ti_admin', { adminConta: true }],
      ['ti_suporte', { adminConta: true }],
      ['rh', { adminConta: true }],
      ['colaborador', { adminConta: true }],
    ] as const) {
      const itens = menuDoPapel(papel, opcoes).flatMap((g) => g.itens);
      expect(itens.filter((i) => i.vista === 'patrimonio-contabil')).toHaveLength(1);
      expect(itens.find((i) => i.vista === 'patrimonio-contabil')?.rotulo).toBe('Patrimônio e contábil');
      for (const v of ['imobilizado', 'contabil_ti', 'imobilizado-inventario', 'relatorio_contabil'])
        expect(itens.map((i) => i.vista)).not.toContain(v);
    }
  });
});

describe('Patrimônio e contábil: permissões por recorte preservadas', () => {
  const todos = { imobilizado: true, equipamentosTi: true, valorInventario: true, relatorio: true };
  const nenhum = { imobilizado: false, equipamentosTi: false, valorInventario: false, relatorio: false };

  it('Compras via as quatro telas e continua vendo os quatro recortes', () => {
    expect(recortesPatrimonio('compras')).toEqual(todos);
    expect(vistaPermitida('compras', 'patrimonio-contabil')).toBe('patrimonio-contabil');
  });

  it('dono da conta colaborador/RH via as quatro e continua vendo os quatro', () => {
    for (const papel of ['colaborador', 'rh'] as const) {
      expect(recortesPatrimonio(papel, { adminConta: true })).toEqual(todos);
      expect(recortesPatrimonio(papel)).toEqual(nenhum);
      expect(vistasDoPapel(papel)).not.toContain('patrimonio-contabil');
    }
  });

  it('T.I. dona da conta vê os quatro recortes, inclusive os equipamentos de T.I. no Inventário', () => {
    for (const papel of ['ti_admin', 'ti_suporte'] as const) {
      expect(recortesPatrimonio(papel, { adminConta: true })).toEqual(todos);
      expect(recortesPatrimonio(papel)).toEqual(nenhum);
      expect(vistasDoPapel(papel)).not.toContain('patrimonio-contabil');
      expect(vistaPermitida(papel, 'patrimonio-contabil')).not.toBe('patrimonio-contabil');
    }
  });
});
