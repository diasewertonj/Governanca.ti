import { describe, expect, it } from 'vitest';
import { cargoCanonico, cargosExistentes } from './cargos.ts';

describe('cargo sem sair do formulário do colaborador (Lote 2 · Frente B)', () => {
  const pessoas = [
    { cargo: 'Analista de Suporte', status: 'ativo' },
    { cargo: 'analista de suporte', status: 'ativo' },
    { cargo: 'Analista de Suporte', status: 'ferias' },
    { cargo: 'Recepcionista', status: 'ativo' },
    { cargo: 'Cargo Antigo', status: 'desligado' },
    { cargo: '  ', status: 'ativo' },
    { status: 'ativo' },
  ];

  it('sugestões vêm das pessoas, uma grafia por cargo (a mais usada), sem desligado', () => {
    expect(cargosExistentes(pessoas)).toEqual(['Analista de Suporte', 'Recepcionista']);
  });

  it('digitar o mesmo cargo com outra grafia grava a grafia existente (sem homônimo)', () => {
    const existentes = cargosExistentes(pessoas);
    expect(cargoCanonico(' ANALISTA  DE SUPORTE ', existentes)).toBe('Analista de Suporte');
    expect(cargoCanonico('recepcionista', existentes)).toBe('Recepcionista');
  });

  it('cargo novo de verdade passa como digitado (limpo)', () => {
    expect(cargoCanonico('  Técnico  de Campo ', cargosExistentes(pessoas))).toBe('Técnico de Campo');
  });
});
