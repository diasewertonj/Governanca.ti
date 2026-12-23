import { describe, expect, it } from 'vitest';
import { descricaoSugerida, opcoesTipoItem, patrimoniosDoItem, pecasDoItemPedido, tipoEquipDoItem, valorTipoItem } from './itemPedido.ts';

describe('item do pedido de compra', () => {
  it('um campo Tipo com equipamentos por tipo e os outros tipos', () => {
    const t = opcoesTipoItem(false);
    expect(t.find((o) => o.rotulo === 'Mouse')).toMatchObject({ tipo: 'equipamento', categoria: 'periferico', tipoEquip: 'Mouse' });
    expect(t.some((o) => o.tipo === 'licenca')).toBe(true);
    // RH/gestor: sem acessório do estoque
    expect(opcoesTipoItem(true).some((o) => o.tipo === 'acessorio')).toBe(false);
    // 23/12: quem pede também pede software (a T.I. decide existente x nova na cotação)
    expect(opcoesTipoItem(true).find((o) => o.tipo === 'licenca')?.rotulo).toBe('Software / licença');
    // e fica no topo da lista (não no fim de "Outros")
    expect(opcoesTipoItem(true)[0].tipo).toBe('licenca');
  });
  it('lê o tipo da descrição e monta a descrição', () => {
    const i = { tipo: 'equipamento' as const, descricao: 'Kit teclado + mouse Logitech MK120', categoriaAtivo: 'periferico' as const };
    expect(tipoEquipDoItem(i)).toBe('Kit teclado + mouse');
    expect(valorTipoItem(i)).toBe('eq:periferico:Kit teclado + mouse');
    expect(descricaoSugerida('Mouse', 'Logitech', 'M90')).toBe('Mouse Logitech M90');
    expect(tipoEquipDoItem({ tipo: 'equipamento', descricao: 'Algo diferente', categoriaAtivo: 'hardware' })).toBe('');
  });
  it('kit gera duas peças por unidade', () => {
    const kit = { descricao: 'Kit teclado + mouse Logitech MK120', marca: 'Logitech', modelo: 'MK120', quantidade: 3 };
    expect(pecasDoItemPedido(kit)).toEqual(['Teclado Logitech MK120', 'Mouse Logitech MK120']);
    expect(patrimoniosDoItem(kit)).toBe(6);
    expect(patrimoniosDoItem({ descricao: 'Notebook Dell', quantidade: 2 })).toBe(2);
  });
});

describe('especificação estruturada', () => {
  it('lê e monta o texto com rótulos', async () => {
    const { lerEspecItem, montarEspecItem } = await import('./itemPedido.ts');
    const e = lerEspecItem('Processador: Core i5 · Memória: 16 GB · tela grande');
    expect(e).toEqual({ Processador: 'Core i5', 'Memória': '16 GB', Outros: 'tela grande' });
    expect(montarEspecItem({ ...e, Armazenamento: 'SSD 512 GB' })).toBe('Processador: Core i5 · Memória: 16 GB · tela grande · Armazenamento: SSD 512 GB');
  });
});
