import { describe, expect, it } from 'vitest';
import { SETORES_PADRAO, codigoSetor, setorJaExiste } from './setores.ts';

describe('setores padrão: código é a identidade (Lote 1)', () => {
  it('a lista é a mesma semeada por criar_empresa_inicial (nome e código)', () => {
    expect(SETORES_PADRAO.map((s) => [s.nome, s.codigo])).toEqual([
      ['Tecnologia da Informação', 'TI'],
      ['Recursos Humanos', 'RH'],
      ['Financeiro & Controladoria', 'FIN'],
      ['Comercial & Vendas', 'COM'],
      ['Operações e Logística', 'OPS'],
      ['Administrativo', 'ADM'],
    ]);
  });

  it('empresa nova: todo setor sugerido já existe pelo código (nada duplica)', () => {
    const semeados = SETORES_PADRAO.map((s) => ({ nome: s.nome, codigo: s.codigo }));
    for (const s of SETORES_PADRAO) expect(setorJaExiste(semeados, s.codigo)).toBe(true);
  });

  it('casa só pelo código, sem depender do nome nem da caixa', () => {
    const existentes = [{ nome: 'Operações e Logística', codigo: 'OPS' }];
    expect(setorJaExiste(existentes, 'ops')).toBe(true);
    expect(setorJaExiste(existentes, ' OPS ')).toBe(true);
    // O código antigo das boas-vindas não casa: era a origem da duplicidade
    expect(setorJaExiste(existentes, 'OPE')).toBe(false);
    expect(codigoSetor(' ope ')).toBe('OPE');
    expect(codigoSetor(undefined)).toBe('');
  });
});
