import { describe, expect, it } from 'vitest';
import { regraDoTipo, tagsPeloPadrao } from './patrimonio.ts';
import { tagsDoKit } from './perifericos.ts';
import { temNomeMaquina } from './especificacoes.ts';

const padrao = { prefixo: 'PAT-', digitos: 4, porTipo: [{ tipo: 'Notebook', prefixo: 'NB-', digitos: 3 }] };
const ativos = [{ tag: 'PAT-0007' }, { tag: 'NB-012' }, { tag: 'PAT-0009-T' }, { tag: '#PAT-1050' }];

describe('padrão da tag da empresa', () => {
  it('geral continua do maior número da série (conta tag de kit com sufixo)', () => {
    expect(tagsPeloPadrao(ativos, padrao, 'Monitor', 2)).toEqual(['PAT-0010', 'PAT-0011']);
  });
  it('tipo com série própria (sem acento e sem caixa)', () => {
    expect(tagsPeloPadrao(ativos, padrao, 'notebook', 1)).toEqual(['NB-013']);
    expect(regraDoTipo(padrao, 'Servidor')).toEqual({ prefixo: 'PAT-', digitos: 4 });
  });
  it('série nova começa em 1', () => {
    expect(tagsPeloPadrao([], { prefixo: 'SRV-', digitos: 3 }, '', 1)).toEqual(['SRV-001']);
  });
});

describe('numeração do kit teclado + mouse', () => {
  it('um patrimônio por kit', () => {
    expect(tagsDoKit('PAT-0101', 2, 'um')?.map((p) => p.tag)).toEqual(['PAT-0101', 'PAT-0102']);
  });
  it('mesmo número com -T e -M', () => {
    const k = tagsDoKit('PAT-0101', 1, 'mesmo');
    expect(k?.map((p) => `${p.tag} ${p.peca}`)).toEqual(['PAT-0101-T Teclado', 'PAT-0101-M Mouse']);
    expect(k?.[0].par).toBe('PAT-0101-M');
  });
  it('um por peça: tags seguidas em pares', () => {
    const k = tagsDoKit('PAT-0101', 2, 'pecas');
    expect(k?.map((p) => p.tag)).toEqual(['PAT-0101', 'PAT-0102', 'PAT-0103', 'PAT-0104']);
    expect(k?.[3].par).toBe('PAT-0103');
  });
  it('tag sem número não gera', () => {
    expect(tagsDoKit('KIT', 1, 'mesmo')).toBeNull();
  });
});

describe('nome da máquina', () => {
  it('só computador e servidor', () => {
    expect(temNomeMaquina('hardware', 'Notebook')).toBe(true);
    expect(temNomeMaquina('hardware', 'Servidor')).toBe(true);
    expect(temNomeMaquina('hardware', 'Tablet')).toBe(false);
    expect(temNomeMaquina('periferico', 'Monitor')).toBe(false);
  });
});
