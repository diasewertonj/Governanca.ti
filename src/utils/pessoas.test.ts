import { describe, expect, it } from 'vitest';
import { pessoaDaBase, pessoasDaBase, totalPessoasDaBase, type PessoaContavel } from './pessoas.ts';

const p = (extra: Partial<PessoaContavel> = {}): PessoaContavel => ({
  status: 'ativo',
  tipoVinculo: 'colaborador',
  matricula: '0001',
  ...extra,
});

describe('base oficial de pessoas (Lote 1)', () => {
  it('ativa cadastrada entra, com ou sem login (login nem é lido)', () => {
    expect(pessoaDaBase(p())).toBe(true);
    expect(pessoaDaBase(p({ tipoVinculo: undefined }))).toBe(true);
  });

  it('férias continua na base; desligada sai (só histórico)', () => {
    expect(pessoaDaBase(p({ status: 'ferias' }))).toBe(true);
    expect(pessoaDaBase(p({ status: 'desligado' }))).toBe(false);
  });

  it('externo e perfil pela conta (EXT-) não contam de novo', () => {
    expect(pessoaDaBase(p({ tipoVinculo: 'externo' }))).toBe(false);
    expect(pessoaDaBase(p({ matricula: 'EXT-123456' }))).toBe(false);
  });

  it('cenário do mapeamento: 11 ativas + 1 desligada = base 11 em toda tela', () => {
    const pessoas = [...Array.from({ length: 11 }, () => p()), p({ status: 'desligado' })];
    expect(totalPessoasDaBase(pessoas)).toBe(11);
    expect(pessoasDaBase(pessoas)).toHaveLength(11);
  });
});
