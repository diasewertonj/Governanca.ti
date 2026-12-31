import { describe, expect, it } from 'vitest';
import { arquivosColados } from './arquivosColados.ts';
import { filtrarPessoas } from './buscaPessoa.ts';
import { distribuirMensal, mesesSemAjuste } from './compras.ts';

const pessoas = [
  { id: '1', nome: 'Mariana Álvares', cargo: 'Analista', matricula: 'M-10' },
  { id: '2', nome: 'Ana Souza', cargo: 'Gerente comercial', matricula: 'M-20' },
  { id: '3', nome: 'Bruno Lima', cargo: 'Analista', matricula: 'M-30' },
];
const nomes = (busca: string) => filtrarPessoas(pessoas, busca).lista.map((p) => p.nome);

describe('busca de pessoa nos formulários', () => {
  it('sem busca mostra todos em ordem alfabética', () => {
    expect(nomes('')).toEqual(['Ana Souza', 'Bruno Lima', 'Mariana Álvares']);
  });
  it('ignora acento, aceita palavras soltas, cargo e matrícula', () => {
    expect(nomes('alvares mari')).toEqual(['Mariana Álvares']);
    expect(nomes('analista')).toEqual(['Bruno Lima', 'Mariana Álvares']);
    expect(nomes('m-20')).toEqual(['Ana Souza']);
    expect(nomes('zzz')).toEqual([]);
  });
  it('quem começa pelo texto vem primeiro; a lista grande avisa o total', () => {
    expect(nomes('ana')[0]).toBe('Ana Souza');
    expect(filtrarPessoas(pessoas, '', undefined, 2)).toMatchObject({ total: 3, lista: [{ id: '2' }, { id: '3' }] });
  });
});

describe('colar no chamado', () => {
  const dados = (files: File[], texto = '') => ({ files: files as unknown as FileList, getData: () => texto });
  const print = new File(['x'], 'image.png', { type: 'image/png' });
  it('print ganha nome com a hora', () => {
    const [f] = arquivosColados(dados([print]), new Date(2026, 11, 31, 14, 5, 9));
    expect([f.name, f.type]).toEqual(['print-14-05-09.png', 'image/png']);
  });
  it('texto copiado do Word ou Excel continua sendo texto; arquivo copiado mantém o nome', () => {
    expect(arquivosColados(dados([print], 'texto'))).toEqual([]);
    expect(arquivosColados(dados([new File(['x'], 'erro.pdf')]))[0].name).toBe('erro.pdf');
    expect(arquivosColados(null)).toEqual([]);
  });
});

describe('orçamento anual dividido sozinho', () => {
  it('só enquanto os meses não foram ajustados à mão', () => {
    expect(mesesSemAjuste(Array(12).fill(0))).toBe(true);
    expect(mesesSemAjuste(distribuirMensal(1000))).toBe(true);
    expect(mesesSemAjuste([500, ...Array(11).fill(100)])).toBe(false);
  });
});
