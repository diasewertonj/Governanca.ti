import { describe, expect, it } from 'vitest';
import { correcaoDoCnpj } from './correcaoCnpj.ts';

describe('Lote 2 · busca de CNPJ corrige a razão social com confirmação', () => {
  it('campo vazio preenche direto, sem perguntar', () => {
    expect(correcaoDoCnpj({ razaoSocial: '', nomeFantasia: '' }, { razaoSocial: 'ACME LTDA', nomeFantasia: 'Acme' })).toEqual({
      razaoSocial: 'ACME LTDA',
      nomeFantasia: 'Acme',
    });
  });

  it('razão social preenchida e diferente pede confirmação, sem trocar sozinha', () => {
    const c = correcaoDoCnpj({ razaoSocial: 'Nome do cadastro', nomeFantasia: 'Acme' }, { razaoSocial: 'ACME LTDA', nomeFantasia: 'Outra' });
    expect(c.razaoSocial).toBeUndefined();
    expect(c.confirmar).toEqual({ atual: 'Nome do cadastro', nova: 'ACME LTDA' });
    // Nome fantasia preenchido não é sobrescrito
    expect(c.nomeFantasia).toBeUndefined();
  });

  it('mesma razão social (caixa/acento/espaço) não pede nada', () => {
    expect(correcaoDoCnpj({ razaoSocial: 'acme  ltda' }, { razaoSocial: 'ACME LTDA' })).toEqual({});
  });

  it('fantasia vazia preenche mesmo quando a razão social pede confirmação', () => {
    const c = correcaoDoCnpj({ razaoSocial: 'Errada', nomeFantasia: '' }, { razaoSocial: 'ACME LTDA', nomeFantasia: 'Acme' });
    expect(c.nomeFantasia).toBe('Acme');
    expect(c.confirmar?.nova).toBe('ACME LTDA');
  });

  it('busca sem razão social não mexe em nada', () => {
    expect(correcaoDoCnpj({ razaoSocial: 'ACME LTDA' }, { razaoSocial: '' })).toEqual({});
  });
});
