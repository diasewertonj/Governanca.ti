import { describe, expect, it } from 'vitest';
import { acessoriosDaPessoa, acessosDaPessoa } from './meusAcessos.ts';

describe('achado 14: Meu perfil mostra tudo o que a pessoa recebeu', () => {
  const licencas = [
    { id: 'l1', nome: 'Microsoft 365 Business Standard', fornecedor: 'Microsoft', colaboradoresIds: ['p1'] },
    { id: 'l2', nome: 'Adobe', fornecedor: 'Adobe', colaboradoresIds: ['p2'] },
  ];
  const recursos = [
    { id: 'r1', colaboradorId: 'p1', tipo: 'conta' as const, nome: 'Microsoft 365', identificador: 'ana@empresa.com', status: 'ativo' as const },
    { id: 'r2', colaboradorId: 'p1', tipo: 'conta' as const, nome: 'Google Workspace', identificador: 'ana@gmail.empresa.com', status: 'ativo' as const },
    { id: 'r3', colaboradorId: 'p1', tipo: 'conta' as const, nome: 'Slack', status: 'ativo' as const },
    { id: 'r4', colaboradorId: 'p1', tipo: 'grupo_email' as const, nome: 'vendas@empresa.com', status: 'ativo' as const },
    { id: 'r5', colaboradorId: 'p1', tipo: 'acessorio' as const, nome: 'Suporte de notebook', status: 'ativo' as const },
    { id: 'r6', colaboradorId: 'p1', tipo: 'conta' as const, nome: 'Jira', status: 'excluido' as const },
    { id: 'r7', colaboradorId: 'p2', tipo: 'conta' as const, nome: 'Zoom', status: 'ativo' as const },
  ];

  it('licenças + contas + grupos ativos, sem repetir a conta da licença', () => {
    const lista = acessosDaPessoa('p1', licencas, recursos);
    expect(lista.map((a) => [a.nome, a.tipo])).toEqual([
      ['Google Workspace', 'conta'],
      ['Microsoft 365 Business Standard', 'licenca'],
      ['Slack', 'conta'],
      ['vendas@empresa.com', 'grupo_email'],
    ]);
    expect(lista.find((a) => a.tipo === 'licenca')?.detalhe).toBe('ana@empresa.com');
  });

  it('acessórios ativos entregues', () => {
    expect(acessoriosDaPessoa('p1', recursos).map((r) => r.id)).toEqual(['r5']);
    expect(acessoriosDaPessoa('p2', recursos)).toEqual([]);
  });
});
