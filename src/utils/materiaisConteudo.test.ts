import { describe, expect, it } from 'vitest';
import { aplicarImagens, caminhosDeImagem, dominioDe, exibicaoEfetivaLink, extrairVinculos, hrefInterno, lerHrefInterno, urlSegura, type NoDoc } from './materiaisConteudo.ts';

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

  it('a escolha guardada vale para vínculo interno e link externo; sem escolha, externo é simples', () => {
    expect(exibicaoEfetivaLink('https://exemplo.com/guia', 'pilula')).toBe('pilula');
    expect(exibicaoEfetivaLink('https://exemplo.com/guia', 'simples')).toBe('simples');
    expect(exibicaoEfetivaLink('https://exemplo.com/guia', undefined)).toBe('simples');
    expect(exibicaoEfetivaLink(hrefInterno('colaborador', 'emp-9'), 'pilula')).toBe('pilula');
    expect(exibicaoEfetivaLink(hrefInterno('colaborador', 'emp-9'), undefined)).toBe('pilula');
    expect(exibicaoEfetivaLink(hrefInterno('colaborador', 'emp-9'), 'simples')).toBe('simples');
    const antigo: NoDoc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [
        { type: 'text', text: 'guia', marks: [{ type: 'link', attrs: { href: 'https://exemplo.com/guia', exibicao: 'pilula' } }] },
      ] }],
    };
    expect(extrairVinculos(antigo)[0].exibicao).toBe('pilula');
  });

  it('lista "Vinculado a" usa a mesma regra: interno simples não vira pílula e rótulo longo fica íntegro', () => {
    const rotuloLongo = 'T.I0001 · Notebook corporativo de nome muito longo para testar a quebra da pílula sem truncar';
    const docLista: NoDoc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [
        { type: 'text', text: rotuloLongo, marks: [{ type: 'link', attrs: { href: hrefInterno('equipamento', 'ativo-1'), exibicao: 'pilula' } }] },
        { type: 'text', text: 'Ana', marks: [{ type: 'link', attrs: { href: hrefInterno('colaborador', 'emp-9'), exibicao: 'simples' } }] },
        { type: 'text', text: 'guia antigo', marks: [{ type: 'link', attrs: { href: 'https://exemplo.com/guia', exibicao: 'pilula' } }] },
      ] }],
    };
    const vinculos = extrairVinculos(docLista);
    expect(vinculos.map((v) => exibicaoEfetivaLink(v.tipo === 'link' ? (v.url ?? '') : hrefInterno(v.tipo, v.alvoId ?? ''), v.exibicao)))
      .toEqual(['pilula', 'simples', 'pilula']);
    expect(vinculos[0].rotulo).toBe(rotuloLongo);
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

import {
  atualizarRotulosVinculos, categoriaConhecida, CATEGORIAS_MATERIAL, conteudoTemConteudo,
  limparHtmlColado, materialCombinaBusca, podeAutosave, sugerirArtigos, textoDoConteudo, validarMaterial,
} from './materiaisConteudo.ts';

const docTexto = (texto: string): NoDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: texto }] }],
});

describe('categorias fixas e categoria antiga', () => {
  it('lista aprovada do Lote 2', () => {
    expect([...CATEGORIAS_MATERIAL]).toEqual(['Procedimentos', 'Acesso e senhas', 'Equipamentos', 'Sistemas', 'Rede e internet']);
  });
  it('categoria antiga não é conhecida, mas continua sendo texto legível', () => {
    expect(categoriaConhecida('Geral')).toBe(false);
    expect(categoriaConhecida('Licenças')).toBe(false);
    expect(categoriaConhecida('Acesso e senhas')).toBe(true);
  });
});

describe('publicar vazio e título longo', () => {
  it('rascunho vazio pode, publicado vazio não', () => {
    expect(validarMaterial('Título', docTexto(''), false)).toBeNull();
    expect(validarMaterial('Título', docTexto('   '), true)).toMatch(/material vazio/);
    expect(validarMaterial('Título', { type: 'doc', content: [{ type: 'paragraph' }] }, true)).toMatch(/material vazio/);
  });
  it('imagem sozinha conta como conteúdo', () => {
    const soImagem: NoDoc = { type: 'doc', content: [{ type: 'image', attrs: { caminho: 'emp-1/materiais/foto.png', legenda: 'Tela inicial' } }] };
    expect(conteudoTemConteudo(soImagem)).toBe(true);
    expect(validarMaterial('Título', soImagem, true)).toBeNull();
    expect(textoDoConteudo(soImagem)).toBe('Tela inicial');
  });
  it('título longo tem erro claro com o tamanho, sem truncar', () => {
    const longo = 'a'.repeat(201);
    expect(validarMaterial(longo, docTexto('x'), false)).toMatch(/201 caracteres.*limite é 200/);
    expect(validarMaterial('a'.repeat(200), docTexto('x'), true)).toBeNull();
    expect(validarMaterial('  ', docTexto('x'), false)).toMatch(/título/);
  });
});

describe('autosave só de rascunho', () => {
  it('rascunho com título e alteração salva sozinho', () => {
    expect(podeAutosave({ publicado: false, titulo: 'Passo a passo', alterado: true })).toBe(true);
  });
  it('publicado nunca salva sozinho (nem republica, nem volta a rascunho)', () => {
    expect(podeAutosave({ publicado: true, titulo: 'Passo a passo', alterado: true })).toBe(false);
  });
  it('sem título ou sem alteração não cria rascunho', () => {
    expect(podeAutosave({ publicado: false, titulo: ' ', alterado: true })).toBe(false);
    expect(podeAutosave({ publicado: false, titulo: 'Título', alterado: false })).toBe(false);
  });
});

describe('busca na lista respeitando o que a RLS entregou', () => {
  const materiais = [
    { titulo: 'Trocar a senha do e-mail', categoria: 'Acesso e senhas', textoBusca: 'Abra o portal e clique em esqueci' },
    { titulo: 'Impressora não imprime', categoria: 'Equipamentos', textoBusca: 'Confira o cabo de rede' },
  ];
  it('acha por título, conteúdo e categoria, sem acento', () => {
    expect(materiais.filter((m) => materialCombinaBusca(m, 'senha')).length).toBe(1);
    expect(materiais.filter((m) => materialCombinaBusca(m, 'cabo rede')).length).toBe(1);
    expect(materiais.filter((m) => materialCombinaBusca(m, 'equipamentos')).length).toBe(1);
    expect(materiais.filter((m) => materialCombinaBusca(m, 'acesso senhas')).length).toBe(1);
    expect(materiais.filter((m) => materialCombinaBusca(m, 'inexistente')).length).toBe(0);
    expect(materiais.filter((m) => materialCombinaBusca(m, '')).length).toBe(2);
  });
});

describe('sugestão no chamado nunca vaza rascunho nem só-T.I.', () => {
  const base = { categoria: 'Acesso e senhas', textoBusca: 'redefinir senha do portal' };
  const materiais = [
    { ...base, titulo: 'Redefinir senha', publicado: true, audiencia: 'empresa' as const },
    { ...base, titulo: 'Senha de administrador', publicado: true, audiencia: 'ti' as const },
    { ...base, titulo: 'Senha (rascunho)', publicado: false, audiencia: 'empresa' as const },
  ];
  it('só sugere publicado para toda a empresa', () => {
    const sugestoes = sugerirArtigos(materiais, 'Não consigo redefinir minha senha');
    expect(sugestoes.map((m) => m.titulo)).toEqual(['Redefinir senha']);
  });
  it('sem palavra em comum não sugere nada', () => {
    expect(sugerirArtigos(materiais, 'Monitor piscando')).toEqual([]);
  });
});

describe('vínculo dois sentidos: renomear e apagar o alvo', () => {
  const docVinculo: NoDoc = {
    type: 'doc',
    content: [{
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Veja ' },
        { type: 'text', text: '#PAT-1 · Notebook antigo', marks: [{ type: 'link', attrs: { href: hrefInterno('equipamento', 'ast-1'), exibicao: 'pilula' } }] },
        { type: 'text', text: ' e ' },
        { type: 'text', text: 'Ana', marks: [{ type: 'link', attrs: { href: hrefInterno('colaborador', 'emp-9'), exibicao: 'pilula' } }] },
      ],
    }],
  };
  it('rótulo acompanha o nome atual do alvo', () => {
    const atualizado = atualizarRotulosVinculos(docVinculo, (tipo, id) =>
      tipo === 'equipamento' && id === 'ast-1' ? '#PAT-1 · Notebook novo' : 'Ana Souza');
    expect(textoDoConteudo(atualizado)).toBe('Veja #PAT-1 · Notebook novo e Ana Souza');
    expect(extrairVinculos(atualizado).map((v) => v.rotulo)).toEqual(['#PAT-1 · Notebook novo', 'Ana Souza']);
  });
  it('alvo apagado perde a pílula e vira texto simples, sem quebrar o resto', () => {
    const atualizado = atualizarRotulosVinculos(docVinculo, (tipo) => (tipo === 'equipamento' ? null : 'Ana Souza'));
    const nos = atualizado.content?.[0].content ?? [];
    expect(nos[1].text).toBe('#PAT-1 · Notebook antigo');
    expect(nos[1].marks).toBeUndefined();
    expect(extrairVinculos(atualizado).map((v) => v.tipo)).toEqual(['colaborador']);
  });
});

describe('colar de Word/web sem degradar em silêncio', () => {
  it('tira fonte/cor do Word, mantém estrutura e avisa', () => {
    const word = '<p class="MsoNormal" style="font-family:Calibri;color:red"><span style="font-size:14pt">Passo <b>um</b></span><o:p></o:p></p>' +
      '<h1 style="color:blue">Título</h1><ul><li>item</li></ul>';
    const { html, avisos } = limparHtmlColado(word);
    expect(html).toContain('<p>Passo <b>um</b></p>');
    expect(html).toContain('<h2>Título</h2>');
    expect(html).toContain('<ul><li>item</li></ul>');
    expect(html).not.toMatch(/style=|MsoNormal|o:p/);
    expect(avisos.join(' ')).toMatch(/fonte, tamanho e cor/);
  });
  it('tabela e link web sobrevivem; link perigoso e imagem embutida avisam', () => {
    const web = '<table border="1"><tr><th colspan="2">A</th></tr><tr><td>1</td><td><a href="https://exemplo.com" target="_blank">site</a></td></tr></table>' +
      '<p><a href="javascript:alert(1)">clique</a></p><img src="data:image/png;base64,AAAA" alt="print">';
    const { html, avisos } = limparHtmlColado(web);
    expect(html).toContain('<th colspan="2">A</th>');
    expect(html).toContain('<a href="https://exemplo.com">site</a>');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('data:image');
    expect(avisos.join(' ')).toMatch(/link que não é web/);
    expect(avisos.join(' ')).toMatch(/imagem embutida/);
  });
  it('sublinhado colado fica (é estilo do material desde o Lote 3), sem aviso', () => {
    const { html, avisos } = limparHtmlColado('<p>Texto <u>sublinhado</u> e <span style="color:red">colorido</span></p>');
    expect(html).toContain('<u>sublinhado</u>');
    expect(html).not.toContain('<span');
    expect(avisos.join(' ')).not.toMatch(/sublinhado/);
  });
  it('imagem da web fica, mas avisando que é link externo', () => {
    const { html, avisos } = limparHtmlColado('<p>Veja</p><img src="https://exemplo.com/foto.png" alt="Foto">');
    expect(html).toContain('src="https://exemplo.com/foto.png"');
    expect(avisos.join(' ')).toMatch(/link externo/);
  });
});

describe('imagem no caminho novo do Storage', () => {
  it('resolve <empresa>/materiais/... e o caminho antigo', () => {
    const doc: NoDoc = {
      type: 'doc',
      content: [
        { type: 'image', attrs: { caminho: 'emp-0001/materiais/a.png' } },
        { type: 'image', attrs: { caminho: 'materiais/emp-0001/b.png' } },
        { type: 'image', attrs: { src: 'https://exemplo.com/c.png' } },
      ],
    };
    expect(caminhosDeImagem(doc)).toEqual(['emp-0001/materiais/a.png', 'materiais/emp-0001/b.png']);
  });
});
