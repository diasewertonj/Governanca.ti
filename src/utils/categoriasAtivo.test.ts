import { describe, expect, it } from 'vitest';
import { camposDoTipo, categoriaDoTipo, fabricantesDoTipo, temMacDoTipo, valorCampo } from './categoriasAtivo.ts';
import { fabricantesDaCategoria, resumoEspecificacoes } from './especificacoes.ts';

describe('07/12 · categorias de equipamento', () => {
  it('fabricantes só do tipo: switch mostra marcas de rede, não de notebook', () => {
    const rede = fabricantesDaCategoria('rede', 'Switch');
    expect(rede).toContain('Cisco');
    expect(rede).not.toContain('Dell');
    expect(fabricantesDaCategoria('audiovisual', 'Projetor')).toContain('Epson');
    expect(fabricantesDaCategoria('audiovisual', 'Projetor')).not.toContain('Cisco');
    expect(fabricantesDoTipo('impressao', '')).toContain('Brother');
  });

  it('campos técnicos do tipo', () => {
    expect(camposDoTipo('rede', 'Switch').map((c) => c.chave)).toEqual(['portas', 'velocidadePortas', 'poe', 'gerenciavel', 'ipGerencia', 'firmware']);
    expect(camposDoTipo('audiovisual', 'Projetor').map((c) => c.chave)).toContain('lumens');
    expect(camposDoTipo('rede', 'Nobreak').map((c) => c.chave)).toEqual(['potenciaVa', 'autonomiaMin', 'trocaBateria']);
    expect(camposDoTipo('hardware', 'Notebook')).toEqual([]);
  });

  it('MAC só em quem vai para a rede', () => {
    expect(temMacDoTipo('rede', 'Switch')).toBe(true);
    expect(temMacDoTipo('rede', 'Nobreak')).toBe(false);
    expect(temMacDoTipo('audiovisual', 'TV')).toBe(false);
    expect(temMacDoTipo('telefonia', 'Telefone IP')).toBe(true);
  });

  it('categoria pelo tipo e valores na ficha', () => {
    expect(categoriaDoTipo('Access point')).toBe('rede');
    expect(categoriaDoTipo('Multifuncional')).toBe('impressao');
    expect(valorCampo('potenciaVa', '3000')).toBe('3000 VA');
    expect(valorCampo('trocaBateria', '2026-03-15')).toBe('15/03/2026');
    expect(resumoEspecificacoes({ tipoEquipamento: 'Switch', portas: '24', poe: 'Sim' })).toEqual([
      { rotulo: 'Tipo', valor: 'Switch' },
      { rotulo: 'Portas', valor: '24' },
      { rotulo: 'PoE', valor: 'Sim' },
    ]);
  });
});
