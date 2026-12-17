import { describe, expect, it } from 'vitest';
import { descreverMudancaAssentos } from './historicoAlteracoes.ts';

const nomeDe = (id: string) => ({ ana: 'Ana', bruno: 'Bruno' })[id] || id;

describe('descreverMudancaAssentos', () => {
  it('alocação e liberação viram texto legível', () => {
    expect(descreverMudancaAssentos([], ['ana'], nomeDe)).toEqual(['Assento alocado para Ana']);
    expect(descreverMudancaAssentos(['ana', 'bruno'], ['ana'], nomeDe)).toEqual(['Assento liberado de Bruno']);
    expect(descreverMudancaAssentos(['bruno'], ['ana'], nomeDe)).toEqual([
      'Assento alocado para Ana',
      'Assento liberado de Bruno',
    ]);
  });
  it('sem mudança ou valores inesperados: nada', () => {
    expect(descreverMudancaAssentos(['ana'], ['ana'], nomeDe)).toEqual([]);
    expect(descreverMudancaAssentos(undefined, null, nomeDe)).toEqual([]);
    expect(descreverMudancaAssentos('ana', [42], nomeDe)).toEqual([]);
  });
});
