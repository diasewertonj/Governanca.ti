import { describe, expect, it } from 'vitest';
import { validarFornecedor } from './fornecedores.ts';

describe('validarFornecedor: duplicado não nasce em silêncio (Lote 2 · Frente B)', () => {
  const fornecedores = [
    { id: 'f1', nome: 'Dell Computadores do Brasil Ltda', cnpj: '72.381.189/0001-10' },
    { id: 'f2', nome: 'Papelaria Central', cnpj: undefined },
  ];

  it('fornecedor novo passa; nome é obrigatório', () => {
    expect(validarFornecedor(fornecedores, { nome: 'Loja Nova de Informática' })).toBeNull();
    expect(validarFornecedor(fornecedores, { nome: '  ' })).toContain('nome');
  });

  it('nome repetido (caixa/acento/espaço) barra nomeando quem já existe', () => {
    const erro = validarFornecedor(fornecedores, { nome: ' dell  computadores do brasil ltda ' });
    expect(erro).toContain('Dell Computadores do Brasil Ltda');
  });

  it('CNPJ repetido barra mesmo com nome diferente; CNPJ inválido barra', () => {
    expect(validarFornecedor(fornecedores, { nome: 'Dell Brasil', cnpj: '72381189000110' })).toContain('já está cadastrado');
    expect(validarFornecedor(fornecedores, { nome: 'Outra', cnpj: '123' })).toContain('CNPJ inválido');
  });

  it('editar o próprio fornecedor não acusa ele mesmo', () => {
    expect(validarFornecedor(fornecedores, { nome: 'Dell Computadores do Brasil Ltda', cnpj: '72.381.189/0001-10' }, 'f1')).toBeNull();
  });

  it('nome apenas parecido não barra (o aviso de parecido é da tela)', () => {
    expect(validarFornecedor(fornecedores, { nome: 'Papelaria Central Filial' })).toBeNull();
  });
});
