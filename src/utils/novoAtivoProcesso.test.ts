// Reteste 23/12 (D): "Novo equipamento" aberto pelo checklist nasce no setor de quem recebe
import { describe, expect, it } from 'vitest';
import { comSetorDeQuemRecebe, setorDeQuemRecebe } from './novoAtivoProcesso.ts';

describe('novo equipamento pelo checklist', () => {
  it('usa o setor da pessoa; sem cadastro, o do pedido do RH', () => {
    expect(setorDeQuemRecebe({ setorId: 'set-comercial' }, { setorId: 'set-outro' })).toBe('set-comercial');
    expect(setorDeQuemRecebe(undefined, { setorId: 'set-comercial' })).toBe('set-comercial');
    expect(setorDeQuemRecebe(undefined, undefined)).toBeUndefined();
  });
  it('preenche o setor nos valores iniciais sem perder o resto', () => {
    expect(comSetorDeQuemRecebe({ categoria: 'hardware' }, 'set-comercial')).toEqual({ categoria: 'hardware', setorId: 'set-comercial' });
    expect(comSetorDeQuemRecebe({ categoria: 'hardware' })).toEqual({ categoria: 'hardware' });
  });
});
