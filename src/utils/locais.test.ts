import { describe, expect, it } from 'vitest';
import { chaveLocal, localParecido } from './locais.ts';

describe('locais com nome quase igual', () => {
  const existentes = [{ nome: 'Estoque de T.I.' }, { nome: 'Sala da T.I. — armário 1' }];
  it('"Estoque T.I." é parecido com "Estoque de T.I."', () => {
    expect(chaveLocal('Estoque T.I.')).toBe(chaveLocal('Estoque de T.I.'));
    expect(localParecido('Estoque T.I.', existentes)?.nome).toBe('Estoque de T.I.');
    expect(localParecido('estoque  de ti', existentes)?.nome).toBe('Estoque de T.I.');
  });
  it('nome igual não é "parecido" (é o mesmo) e nome diferente passa', () => {
    expect(localParecido('Estoque de T.I.', existentes)).toBeUndefined();
    expect(localParecido('Sala da T.I. — armário 2', existentes)).toBeUndefined();
    expect(localParecido('Recepção', existentes)).toBeUndefined();
  });
});
