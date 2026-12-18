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

import { validarNovoSetor } from './setores.ts';

describe('validarNovoSetor: mesma validação em configurações e no colaborador (Lote 2 · Frente B)', () => {
  const setores = [
    { id: 'dep-ti', nome: 'Tecnologia da Informação', codigo: 'TI', ativo: true },
    { id: 'dep-ops', nome: 'Operações e Logística', codigo: 'OPS', ativo: true },
    { id: 'dep-old', nome: 'Expedição', codigo: 'EXP', ativo: false },
  ];

  it('setor novo de verdade passa, com nome limpo e sigla em maiúsculas', () => {
    expect(validarNovoSetor(setores, '  Qualidade  Total ', ' qua ')).toEqual({ ok: true, nome: 'Qualidade Total', codigo: 'QUA' });
  });

  it('código repetido não cria: aponta o setor existente (identidade é o código)', () => {
    const r = validarNovoSetor(setores, 'Informática', 'ti');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.existente?.id).toBe('dep-ti');
      expect(r.erro).toContain('Tecnologia da Informação');
    }
  });

  it('código de setor inativo também não duplica: manda reativar', () => {
    const r = validarNovoSetor(setores, 'Expedição Nova', 'EXP');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain('inativo');
  });

  it('homônimo (mesmo nome sem acento/caixa, outra sigla) não nasce em silêncio', () => {
    const r = validarNovoSetor(setores, 'operacoes e logistica', 'LOG');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.existente?.id).toBe('dep-ops');
  });

  it('nome apenas parecido com sigla diferente é outro setor (Lote 1)', () => {
    expect(validarNovoSetor(setores, 'Operações', 'OPE').ok).toBe(true);
  });

  it('nome e sigla são obrigatórios; sigla tem no máximo 5 caracteres', () => {
    expect(validarNovoSetor(setores, ' ', 'QUA').ok).toBe(false);
    expect(validarNovoSetor(setores, 'Qualidade', ' ').ok).toBe(false);
    expect(validarNovoSetor(setores, 'Qualidade', 'QUALID').ok).toBe(false);
  });
});
