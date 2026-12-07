import { describe, expect, it } from 'vitest';
import { aplicarImagens, caminhosDeImagem, dominioDe, extrairVinculos, hrefInterno, lerHrefInterno, urlSegura, type NoDoc } from './materiaisConteudo.ts';

const doc = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Notebook NB-1001', marks: [{ type: 'link', attrs: { href: hrefInterno('equipamento', 'ativo-1') } }] },
        { type: 'text', text: ' e ' },
        { type: 'text', text: 'Ana', marks: [{ type: 'link', attrs: { href: hrefInterno('colaborador', 'emp-9') } }] },
        { type: 'text', text: ' e ' },
        { type: 'text', text: 'Portal', marks: [{ type: 'link', attrs: { href: 'https://dell.com.br/suporte', exibicao: 'simples' } }] },
        { type: 'text', text: ' mais ' },
        { type: 'text', text: 'de novo', marks: [{ type: 'link', attrs: { href: hrefInterno('equipamento', 'ativo-1') } }] },
        { type: 'text', text: ' e ' },
        { type: 'text', text: 'golpe', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
      ],
    },
    { type: 'image', attrs: { src: 'https://expirado.exemplo/foto', caminho: 'materiais/emp-1/foto.png' } },
  ],
};

describe('vínculos do material', () => {
  it('extrai internos e externos sem repetir e sem aceitar javascript:', () => {
    const vinculos = extrairVinculos(doc);
    expect(vinculos.map((v) => [v.tipo, v.alvoId ?? v.url])).toEqual([
      ['equipamento', 'ativo-1'],
      ['colaborador', 'emp-9'],
      ['link', 'https://dell.com.br/suporte'],
    ]);
    expect(vinculos[2].exibicao).toBe('simples');
    expect(vinculos[0].exibicao).toBe('pilula');
  });

  it('lê href interno e recusa formato inválido', () => {
    expect(lerHrefInterno('nexus:licenca:sw-2')).toEqual({ tipo: 'licenca', alvoId: 'sw-2' });
    expect(lerHrefInterno('nexus:chamado:1')).toBeNull();
    expect(lerHrefInterno('nexus:equipamento:')).toBeNull();
  });

  it('acha as imagens guardadas no Storage e troca o link pelo assinado', () => {
    expect(caminhosDeImagem(doc)).toEqual(['materiais/emp-1/foto.png']);
    const trocado = aplicarImagens(doc as NoDoc, { 'materiais/emp-1/foto.png': 'https://assinado.exemplo/foto' });
    expect(trocado.content?.[1].attrs?.src).toBe('https://assinado.exemplo/foto');
    expect(trocado.content?.[1].attrs?.caminho).toBe('materiais/emp-1/foto.png');
  });
});

describe('URL digitada', () => {
  it('completa com https e recusa esquemas perigosos', () => {
    expect(urlSegura('dell.com.br/suporte')).toBe('https://dell.com.br/suporte');
    expect(urlSegura('javascript:alert(1)')).toBeNull();
    expect(urlSegura('data:text/html,oi')).toBeNull();
    expect(urlSegura('   ')).toBeNull();
  });

  it('mostra só o domínio', () => {
    expect(dominioDe('https://www.dell.com.br/suporte?x=1')).toBe('dell.com.br');
  });
});
