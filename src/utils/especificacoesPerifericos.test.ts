import { describe, expect, it } from 'vitest';
import { ehTipoKit, fabricantesDaCategoria, serieOpcional, TIPOS_EQUIPAMENTO } from './especificacoes.ts';

describe('cadastro de periféricos', () => {
  it('tipos comuns primeiro, com kit e fone', () => {
    expect(TIPOS_EQUIPAMENTO.periferico.slice(0, 4)).toEqual(['Mouse', 'Teclado', 'Kit teclado + mouse', 'Fone de ouvido']);
  });
  it('marcas do tipo aparecem primeiro', () => {
    expect(fabricantesDaCategoria('periferico', 'Fone de ouvido')[0]).toBe('JBL');
    expect(fabricantesDaCategoria('periferico', 'Monitor').slice(0, 2)).toEqual(['Dell', 'LG']);
    expect(fabricantesDaCategoria('hardware', 'Mouse')[0]).toBe('Dell');
  });
  it('série opcional só para periféricos simples', () => {
    expect(serieOpcional('periferico', 'Mouse')).toBe(true);
    expect(serieOpcional('periferico', 'Kit teclado + mouse')).toBe(true);
    expect(serieOpcional('periferico', 'Monitor')).toBe(false);
    expect(serieOpcional('hardware', 'Mouse')).toBe(false);
  });
  it('reconhece o tipo kit', () => {
    expect(ehTipoKit('Kit teclado + mouse')).toBe(true);
    expect(ehTipoKit('Teclado')).toBe(false);
  });
});
