// 23/12 · Escanear etiqueta: resolução do código lido e bipador na busca do topo
import { describe, expect, it } from 'vitest';
import { MENSAGEM_CODIGO_EM_USO, casaBusca, decidirEnterBusca, idDoLinkNexus, itemComCodigo, mensagemCodigoRepetido, normalizarCodigo, pareceBipador, resolverCodigo } from './escanear.ts';
import { mensagemDeErro } from '../services/supabaseDb.ts';

const ativos = [
  { id: 'ast-1', tag: '#PAT-0001', serialNumber: 'CN0849', codigoEtiqueta: 'ONK-000731' },
  { id: 'ast-2', tag: 'NB-0142', serialNumber: 'DUP-9' },
  { id: 'ast-3', tag: 'NB-0157', serialNumber: 'dup-9' },
  { id: 'ast/4', tag: 'MN-0088', serialNumber: '' },
];
const imobilizados = [
  { id: 'imb-1', tag: 'IMB-0001', codigoEtiqueta: 'CX9' },
  { id: 'imb-2', tag: 'IMB-0002' },
];

describe('normalizarCodigo', () => {
  it('tira espaços (fora e dentro) e põe em maiúsculas, como o banco', () => {
    expect(normalizarCodigo('  onk 000731 ')).toBe('ONK000731');
    expect(normalizarCodigo('\tab-1\n')).toBe('AB-1');
    expect(normalizarCodigo(undefined)).toBe('');
  });
});

describe('idDoLinkNexus', () => {
  it('lê o id do link da etiqueta do Nexus (com ou sem domínio, com id codificado)', () => {
    expect(idDoLinkNexus('https://nexus.app/app/#asset/ast-1')).toBe('ast-1');
    expect(idDoLinkNexus('/app/#asset/ast%2F4')).toBe('ast/4');
    expect(idDoLinkNexus('PAT-0001')).toBeUndefined();
  });
});

describe('resolverCodigo', () => {
  it('QR do Nexus abre o equipamento do link', () => {
    expect(resolverCodigo('https://nexus.app/app/#asset/ast-2', ativos, imobilizados)).toEqual([{ tipo: 'ativo', id: 'ast-2', por: 'link' }]);
  });
  it('QR do Nexus de equipamento que o perfil não vê (ou de outra empresa) não acha nada', () => {
    expect(resolverCodigo('https://nexus.app/app/#asset/de-outra-empresa', ativos, imobilizados)).toEqual([]);
  });
  it('patrimônio sem diferença de caixa, espaços e com "#" opcional', () => {
    expect(resolverCodigo(' pat-0001 ', ativos)).toEqual([{ tipo: 'ativo', id: 'ast-1', por: 'tag' }]);
    expect(resolverCodigo('#nb-0142', ativos)).toEqual([{ tipo: 'ativo', id: 'ast-2', por: 'tag' }]);
  });
  it('número de série', () => {
    expect(resolverCodigo('cn0849', ativos)).toEqual([{ tipo: 'ativo', id: 'ast-1', por: 'serie' }]);
  });
  it('mesma série em dois equipamentos → os dois, para escolher', () => {
    expect(resolverCodigo('DUP-9', ativos).map((a) => a.id)).toEqual(['ast-2', 'ast-3']);
  });
  it('tag do imobilizado (o QR do imobilizado traz a própria tag)', () => {
    expect(resolverCodigo('imb-0002', ativos, imobilizados)).toEqual([{ tipo: 'imobilizado', id: 'imb-2', por: 'tag_imobilizado' }]);
  });
  it('código da etiqueta de gráfica, no equipamento e no imobilizado', () => {
    expect(resolverCodigo('onk-000731', ativos, imobilizados)).toEqual([{ tipo: 'ativo', id: 'ast-1', por: 'etiqueta' }]);
    expect(resolverCodigo(' cx 9 ', ativos, imobilizados)).toEqual([{ tipo: 'imobilizado', id: 'imb-1', por: 'etiqueta' }]);
  });
  it('a ordem vale: patrimônio vem antes do código da etiqueta', () => {
    const lista = [...ativos, { id: 'ast-9', tag: 'X1', serialNumber: '', codigoEtiqueta: 'NB-0142' }];
    expect(resolverCodigo('NB-0142', lista)).toEqual([{ tipo: 'ativo', id: 'ast-2', por: 'tag' }]);
  });
  it('nenhum, vazio e só "#"', () => {
    expect(resolverCodigo('XYZ-404', ativos, imobilizados)).toEqual([]);
    expect(resolverCodigo('   ', ativos, imobilizados)).toEqual([]);
    expect(resolverCodigo('#', ativos, imobilizados)).toEqual([]);
  });
  it('série vazia não casa com tudo', () => {
    expect(resolverCodigo('MN-0088', ativos)).toEqual([{ tipo: 'ativo', id: 'ast/4', por: 'tag' }]);
  });
});

describe('itemComCodigo', () => {
  it('acha outro item com o mesmo código da etiqueta e ignora o próprio', () => {
    expect(itemComCodigo('onk 000731', ativos, imobilizados)).toBeUndefined();
    expect(itemComCodigo('ONK-000731', ativos, imobilizados)).toMatchObject({ tipo: 'ativo', id: 'ast-1', tag: '#PAT-0001', campo: 'código da etiqueta' });
    expect(itemComCodigo('ONK-000731', ativos, imobilizados, { tipo: 'ativo', id: 'ast-1' })).toBeUndefined();
    expect(itemComCodigo('cx9', ativos, imobilizados)).toMatchObject({ tipo: 'imobilizado', id: 'imb-1', tag: 'IMB-0001', campo: 'código da etiqueta' });
    expect(itemComCodigo('', ativos, imobilizados)).toBeUndefined();
  });
  it('recusa o patrimônio (com ou sem #) e a série de OUTRO item; o do próprio item passa', () => {
    expect(itemComCodigo('nb-0157', ativos, imobilizados, { tipo: 'ativo', id: 'ast-2' })).toMatchObject({ id: 'ast-3', campo: 'patrimônio' });
    expect(itemComCodigo('#PAT-0001', ativos, imobilizados, { tipo: 'ativo', id: 'ast-2' })).toMatchObject({ id: 'ast-1', campo: 'patrimônio' });
    expect(itemComCodigo('cn0849', ativos, imobilizados, { tipo: 'ativo', id: 'ast-2' })).toMatchObject({ id: 'ast-1', campo: 'número de série' });
    expect(itemComCodigo('imb-0002', ativos, imobilizados, { tipo: 'ativo', id: 'ast-2' })).toMatchObject({ tipo: 'imobilizado', id: 'imb-2', campo: 'patrimônio' });
    expect(itemComCodigo('NB-0142', ativos, imobilizados, { tipo: 'ativo', id: 'ast-2' })).toBeUndefined();
  });
  it('mensagem diz qual item', () => {
    expect(mensagemCodigoRepetido({ tipo: 'ativo', id: 'x', tag: 'NB-003', nome: 'Notebook Dell', campo: 'patrimônio' })).toBe('Este código já é o patrimônio de NB-003 · Notebook Dell.');
    expect(mensagemCodigoRepetido({ tipo: 'imobilizado', id: 'y', tag: 'IMB-1', campo: 'código da etiqueta' })).toBe('Este código já é o código da etiqueta de IMB-1.');
  });
  it('item que o perfil não vê (fora das listas que ele leu) não aparece: a tela não diz qual, fica a genérica do banco', () => {
    // T.I. sem o imobilizado: a tag do item do imobilizado não é achada na tela
    expect(itemComCodigo('IMB-0001', ativos, [])).toBeUndefined();
    // Compras só com o equipamento que está com ela: o de outra pessoa não é achado
    expect(itemComCodigo('#PAT-0001', [ativos[1]], imobilizados)).toBeUndefined();
    expect(mensagemCodigoRepetido(undefined)).toBe(MENSAGEM_CODIGO_EM_USO);
    expect(MENSAGEM_CODIGO_EM_USO).toBe('Este código já está em uso em outro item da empresa.');
  });
  it('a mensagem genérica não leva tag nem nome', () => {
    expect(mensagemCodigoRepetido({ tipo: 'imobilizado', id: 'y', tag: '', nome: 'Geladeira', campo: 'patrimônio' })).toBe(MENSAGEM_CODIGO_EM_USO);
  });
});

describe('mensagem do banco ao gravar o código (o que chega na tela)', () => {
  it('genérica do banco passa como está; a com o item (só quando o perfil vê) também', () => {
    expect(mensagemDeErro({ code: '23505', message: MENSAGEM_CODIGO_EM_USO })).toBe(MENSAGEM_CODIGO_EM_USO);
    const detalhe = 'Este código de etiqueta já está em outro item: é o patrimônio de NB-01 · Notebook';
    expect(mensagemDeErro({ code: '23505', message: detalhe })).toBe(detalhe);
  });
  it('corrida no índice único vira a genérica (o texto técnico do Postgres não aparece)', () => {
    for (const indice of ['uq_ativos_codigo_etiqueta', 'uq_imobilizados_codigo_etiqueta']) {
      const msg = mensagemDeErro({ code: '23505', message: `duplicate key value violates unique constraint "${indice}"` });
      expect(msg).toBe(MENSAGEM_CODIGO_EM_USO);
    }
  });
});

describe('bipador na busca do topo', () => {
  it('teclas muito rápidas (leitor USB) e pelo menos 4 caracteres', () => {
    expect(pareceBipador([0, 8, 15, 22, 30, 41])).toBe(true);
    expect(pareceBipador([0, 8, 15])).toBe(false);
  });
  it('pessoa digitando não é bipador', () => {
    expect(pareceBipador([0, 120, 260, 390, 520])).toBe(false);
    expect(pareceBipador([0, 10, 20, 200, 210])).toBe(false);
  });
  it('Enter: código exato abre o resultado; bipador sem achar também (para vincular); texto comum segue a busca', () => {
    const exato = resolverCodigo('NB-0142', ativos);
    expect(decidirEnterBusca('NB-0142', exato, false)).toBe('resultado');
    expect(decidirEnterBusca('ONK-999', [], true)).toBe('resultado');
    expect(decidirEnterBusca('notebook dell', [], false)).toBe('busca');
    expect(decidirEnterBusca('  ', [], true)).toBe('busca');
  });
});

describe('casaBusca', () => {
  it('todos os termos, sem acento e sem caixa', () => {
    expect(casaBusca('cadeira giratoria', 'Cadeira giratória', 'Flexform')).toBe(true);
    expect(casaBusca('cadeira mesa', 'Cadeira giratória')).toBe(false);
    expect(casaBusca('', 'x')).toBe(false);
  });
});
