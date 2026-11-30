import { describe, expect, it } from 'vitest';
import {
  ehSmartphone,
  ehTipoKit,
  fabricanteDaLinha,
  fabricantesDaCategoria,
  garantiaSugerida,
  serieOpcional,
  soSugerido,
  TIPOS_EQUIPAMENTO,
} from './especificacoes.ts';

describe('cadastro de periféricos', () => {
  it('tipos comuns primeiro, com kit e fone', () => {
    expect(TIPOS_EQUIPAMENTO.periferico.slice(0, 4)).toEqual(['Mouse', 'Teclado', 'Kit teclado + mouse', 'Fone de ouvido']);
  });
  it('marcas do tipo aparecem primeiro', () => {
    expect(fabricantesDaCategoria('periferico', 'Fone de ouvido')[0]).toBe('JBL');
    expect(fabricantesDaCategoria('periferico', 'Monitor').slice(0, 2)).toEqual(['Dell', 'LG']);
    expect(fabricantesDaCategoria('hardware', 'Notebook')[0]).toBe('Dell');
    expect(fabricantesDaCategoria('telefonia', 'Smartphone')[0]).toBe('Apple');
  });
  it('sistema, processador e garantia sugeridos', () => {
    expect(soSugerido('hardware', 'Notebook', 'Apple')).toMatch(/^macOS/);
    expect(soSugerido('hardware', 'Servidor', 'Dell')).toBe('Windows Server 2022');
    expect(soSugerido('hardware', 'Notebook', 'Dell')).toBe('Windows 11 Pro 64-bit');
    expect(soSugerido('telefonia', 'Smartphone', 'Apple')).toBe('iOS');
    expect(soSugerido('telefonia', 'Roteador', 'TP-Link')).toBe('');
    expect(ehSmartphone('telefonia', 'Roteador')).toBe(false);
    expect(fabricanteDaLinha('Core i7')).toBe('Intel');
    expect(fabricanteDaLinha('m3')).toBe('Apple');
    expect(garantiaSugerida('2026-11-30')).toBe('2027-11-30');
    expect(garantiaSugerida('2026-01-15', 36)).toBe('2029-01-15');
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
