import { describe, expect, it } from 'vitest';
import { erroCorrecaoManutencao } from './manutencaoDb.ts';

describe('22/12 (achado 45): correção de manutenção encerrada', () => {
  const base = { descricao: 'Troca de tela', custo: 100, concluidaEm: '2026-11-05' };

  it('aceita a correção válida', () => {
    expect(erroCorrecaoManutencao(base, '2026-11-01', true)).toBeNull();
    expect(erroCorrecaoManutencao({ ...base, concluidaEm: undefined }, '2026-11-01', false)).toBeNull();
  });

  it('recusa descrição vazia, custo negativo e conclusão antes da abertura', () => {
    expect(erroCorrecaoManutencao({ ...base, descricao: '  ' }, '2026-11-01', true)).toBe('Descreva o problema ou o serviço.');
    expect(erroCorrecaoManutencao({ ...base, custo: -1 }, '2026-11-01', true)).toBe('Informe um custo válido (zero ou mais).');
    expect(erroCorrecaoManutencao({ ...base, concluidaEm: '' }, '2026-11-01', true)).toBe('Informe a data de conclusão.');
    expect(erroCorrecaoManutencao({ ...base, concluidaEm: '2026-10-30' }, '2026-11-01', true)).toBe(
      'A conclusão não pode ser anterior à abertura.'
    );
  });
});
