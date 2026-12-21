// =============================================================================
// Material de apoio · funções puras do conteúdo (sem banco, sem tela).
// O conteúdo é o JSON do editor (Tiptap). Vínculos internos viram links com
// href "nexus:<tipo>:<id>"; links externos ficam com http(s) e o modo de exibição.
// =============================================================================

export type TipoVinculo = 'equipamento' | 'colaborador' | 'licenca' | 'link';
export type ExibicaoLink = 'pilula' | 'simples';

/** Quem alcança o material publicado: toda a empresa (padrão) ou só a T.I. */
export type AudienciaMaterial = 'empresa' | 'ti';
export const ROTULO_AUDIENCIA: Record<AudienciaMaterial, string> = { empresa: 'Toda a empresa', ti: 'Só a T.I.' };

/** Categorias fixas do Lote 2. Categoria antiga fora da lista continua legível
 *  e pode ser trocada ao editar (não é apagada nem convertida em silêncio). */
export const CATEGORIAS_MATERIAL = ['Procedimentos', 'Acesso e senhas', 'Equipamentos', 'Sistemas', 'Rede e internet'] as const;
export const categoriaConhecida = (categoria: string) => (CATEGORIAS_MATERIAL as readonly string[]).includes(categoria);

/** Mesmo limite do banco (materiais_apoio.titulo) */
export const LIMITE_TITULO_MATERIAL = 200;

export interface VinculoExtraido {
  tipo: TipoVinculo;
  alvoId?: string;
  url?: string;
  rotulo?: string;
  exibicao: ExibicaoLink;
}

export interface NoDoc {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: NoDoc[];
}

const TIPOS_INTERNOS: TipoVinculo[] = ['equipamento', 'colaborador', 'licenca'];

/** href de um vínculo interno, ex.: nexus:equipamento:abc123 */
export const hrefInterno = (tipo: TipoVinculo, alvoId: string) => `nexus:${tipo}:${alvoId}`;

/** Lê um href interno; devolve null se não for um vínculo da empresa */
export function lerHrefInterno(href: string): { tipo: TipoVinculo; alvoId: string } | null {
  const partes = href.split(':');
  if (partes.length < 3 || partes[0] !== 'nexus') return null;
  const tipo = partes[1] as TipoVinculo;
  if (!TIPOS_INTERNOS.includes(tipo)) return null;
  const alvoId = partes.slice(2).join(':');
  return alvoId ? { tipo, alvoId } : null;
}

/**
 * Lote 3 (item 5, opção A): pílula é só para vínculo interno. Link comum tem
 * cara de link, mesmo que o conteúdo antigo tenha guardado "pilula" para ele.
 * Vínculo interno mantém a escolha guardada (padrão pílula, simples se pedido).
 */
export function exibicaoEfetivaLink(href: string, exibicao?: unknown): ExibicaoLink {
  if (!lerHrefInterno(href)) return 'simples';
  return exibicao === 'simples' ? 'simples' : 'pilula';
}

/** Percorre o documento e devolve cada vínculo uma vez (interno ou externo) */
export function extrairVinculos(doc: NoDoc | null | undefined): VinculoExtraido[] {
  const achados = new Map<string, VinculoExtraido>();
  const visitar = (no: NoDoc) => {
    for (const marca of no.marks ?? []) {
      if (marca.type !== 'link') continue;
      const href = String(marca.attrs?.href ?? '');
      const exibicao = exibicaoEfetivaLink(href, marca.attrs?.exibicao);
      const interno = lerHrefInterno(href);
      if (interno) {
        const chave = `${interno.tipo}:${interno.alvoId}`;
        if (!achados.has(chave))
          achados.set(chave, { tipo: interno.tipo, alvoId: interno.alvoId, rotulo: no.text, exibicao });
      } else if (/^https?:\/\//i.test(href)) {
        if (!achados.has(href)) achados.set(href, { tipo: 'link', url: href, rotulo: no.text, exibicao });
      }
    }
    for (const filho of no.content ?? []) visitar(filho);
  };
  if (doc) visitar(doc);
  return [...achados.values()];
}

/** Imagens guardadas no Storage: cada imagem leva o "caminho" do bucket (o src é só um link temporário) */
export function caminhosDeImagem(doc: NoDoc | null | undefined): string[] {
  const caminhos = new Set<string>();
  const visitar = (no: NoDoc) => {
    const caminho = String(no.attrs?.caminho ?? '');
    // Caminho novo é <empresa>/materiais/... (Lote 1); o antigo, materiais/<empresa>/...
    if (no.type === 'image' && /(^|\/)materiais\//.test(caminho)) caminhos.add(caminho);
    for (const filho of no.content ?? []) visitar(filho);
  };
  if (doc) visitar(doc);
  return [...caminhos];
}

/** Troca o src de cada imagem pelo link assinado do caminho dela (para mostrar na tela) */
export function aplicarImagens(doc: NoDoc, mapa: Record<string, string>): NoDoc {
  const visitar = (no: NoDoc): NoDoc => {
    const caminho = String(no.attrs?.caminho ?? '');
    const atualizado = no.type === 'image' && mapa[caminho] ? { ...no, attrs: { ...no.attrs, src: mapa[caminho] } } : no;
    return atualizado.content ? { ...atualizado, content: atualizado.content.map(visitar) } : atualizado;
  };
  return visitar(doc);
}

/** Só aceita endereço web (http/https); bloqueia javascript:, data: e similares */
export function urlSegura(texto: string): string | null {
  const limpo = texto.trim();
  const comProtocolo = /^[a-z][a-z0-9+.-]*:/i.test(limpo) ? limpo : `https://${limpo}`;
  try {
    const u = new URL(comProtocolo);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Domínio para mostrar ao lado do título (ex.: dell.com.br) */
export function dominioDe(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Texto corrido do conteúdo (busca na lista e sugestão no chamado) */
export function textoDoConteudo(doc: NoDoc | null | undefined): string {
  const partes: string[] = [];
  const visitar = (no: NoDoc) => {
    if (no.text) partes.push(no.text);
    if (no.type === 'image') {
      const legenda = String(no.attrs?.legenda ?? '').trim();
      const alt = String(no.attrs?.alt ?? '').trim();
      if (legenda) partes.push(legenda);
      if (alt) partes.push(alt);
    }
    for (const filho of no.content ?? []) visitar(filho);
  };
  if (doc) visitar(doc);
  return partes.join(' ').replace(/\s+/g, ' ').trim();
}

/** Tem algo para publicar? Texto não vazio ou imagem contam; bloco vazio, não. */
export function conteudoTemConteudo(doc: NoDoc | null | undefined): boolean {
  let tem = false;
  const visitar = (no: NoDoc) => {
    if (tem) return;
    if (no.type === 'image' && (no.attrs?.caminho || no.attrs?.src)) tem = true;
    if (no.text?.trim()) tem = true;
    for (const filho of no.content ?? []) visitar(filho);
  };
  if (doc) visitar(doc);
  return tem;
}

/** Erro claro antes de salvar/publicar (null = pode). Rascunho pode estar vazio. */
export function validarMaterial(titulo: string, conteudo: NoDoc | null | undefined, publicado: boolean): string | null {
  const limpo = titulo.trim();
  if (!limpo) return 'Dê um título ao material antes de salvar.';
  if (limpo.length > LIMITE_TITULO_MATERIAL)
    return `O título tem ${limpo.length} caracteres e o limite é ${LIMITE_TITULO_MATERIAL}. Encurte o título para salvar.`;
  if (publicado && !conteudoTemConteudo(conteudo))
    return 'Não dá para publicar um material vazio. Escreva o passo a passo ou salve como rascunho.';
  return null;
}

/**
 * Autosave só de rascunho com título: material já publicado não é republicado
 * em silêncio nem volta a rascunho sozinho — edição dele pede Publicar/Salvar
 * e sair sem salvar avisa.
 */
export const podeAutosave = (estado: { publicado: boolean; titulo: string; alterado: boolean }) =>
  estado.alterado && !estado.publicado && estado.titulo.trim().length > 0 && estado.titulo.trim().length <= LIMITE_TITULO_MATERIAL;

/** Minúsculas sem acento, para busca e sugestão */
export const normalizarBusca = (texto: string) =>
  texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export interface MaterialBuscavel {
  titulo: string;
  categoria: string;
  textoBusca?: string;
}

/** Busca na lista: todos os termos precisam aparecer em título, categoria ou conteúdo */
export function materialCombinaBusca(material: MaterialBuscavel, termo: string): boolean {
  const termos = normalizarBusca(termo).split(/\s+/).filter(Boolean);
  if (!termos.length) return true;
  const alvo = normalizarBusca(`${material.titulo} ${material.categoria} ${material.textoBusca ?? ''}`);
  return termos.every((t) => alvo.includes(t));
}

const PALAVRAS_VAZIAS = new Set(['para', 'como', 'que', 'com', 'sem', 'uma', 'uns', 'das', 'dos', 'nao', 'esta', 'este', 'isso', 'meu', 'minha', 'the', 'and']);

/**
 * Sugestão no chamado: só artigo publicado para toda a empresa (nunca rascunho
 * nem "só T.I.", mesmo que quem abre seja da T.I. em nome de outra pessoa).
 * Pontua palavra do título/categoria acima de palavra do conteúdo.
 */
export function sugerirArtigos<T extends MaterialBuscavel & { publicado: boolean; audiencia: AudienciaMaterial }>(
  materiais: T[],
  textoChamado: string,
  limite = 3
): T[] {
  const palavras = [...new Set(normalizarBusca(textoChamado).split(/[^a-z0-9]+/).filter((p) => p.length >= 3 && !PALAVRAS_VAZIAS.has(p)))];
  if (!palavras.length) return [];
  return materiais
    .filter((m) => m.publicado && m.audiencia === 'empresa')
    .map((m) => {
      const titulo = normalizarBusca(`${m.titulo} ${m.categoria}`);
      const conteudo = normalizarBusca(m.textoBusca ?? '');
      const pontos = palavras.reduce((soma, p) => soma + (titulo.includes(p) ? 3 : conteudo.includes(p) ? 1 : 0), 0);
      return { m, pontos };
    })
    .filter((x) => x.pontos >= 3)
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, limite)
    .map((x) => x.m);
}

/** Nome atual do alvo do vínculo; null = não encontrado (apagado ou sem acesso) */
export type ResolverVinculo = (tipo: Exclude<TipoVinculo, 'link'>, alvoId: string) => string | null;

/**
 * Rótulo do vínculo acompanha o alvo: renomeou o equipamento/pessoa/licença,
 * o texto no artigo muda junto. Alvo não encontrado perde a pílula e vira
 * texto simples (não quebra nem finge que ainda abre uma ficha).
 */
export function atualizarRotulosVinculos(doc: NoDoc, resolver: ResolverVinculo): NoDoc {
  const visitar = (no: NoDoc): NoDoc => {
    let atual = no;
    const marcaLink = no.marks?.find((m) => m.type === 'link');
    const interno = marcaLink ? lerHrefInterno(String(marcaLink.attrs?.href ?? '')) : null;
    if (interno && no.text !== undefined) {
      const rotulo = resolver(interno.tipo as Exclude<TipoVinculo, 'link'>, interno.alvoId);
      atual =
        rotulo === null
          ? { ...no, marks: (no.marks ?? []).filter((m) => m.type !== 'link') }
          : { ...no, text: rotulo };
      if (atual.marks && atual.marks.length === 0) delete atual.marks;
    }
    return atual.content ? { ...atual, content: atual.content.map(visitar) } : atual;
  };
  return visitar(doc);
}

/**
 * Colar de Word/web sem degradar em silêncio: mantém a estrutura que o editor
 * conhece (título, lista, tabela, aviso, código, link, imagem web) e tira
 * fonte/tamanho/cor livres e sujeira do Word, avisando o que saiu.
 */
export function limparHtmlColado(html: string): { html: string; avisos: string[] } {
  const avisos = new Set<string>();
  let limpo = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(meta|link|base)\b[^>]*>/gi, '')
    .replace(/<(script|style|title|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?(o:p|w:[a-z]+|m:[a-z]+|v:[a-z]+)[^>]*>/gi, '');

  if (/\bstyle\s*=/i.test(limpo) || /<font[\s>]/i.test(limpo)) avisos.add('fonte, tamanho e cor do original foram removidos (o material usa o estilo padrão)');
  limpo = limpo.replace(/<\/?font[^>]*>/gi, '');

  // Imagem embutida (data:) não entra: o material guarda imagem no Storage
  if (/<img[^>]+src\s*=\s*["']data:/i.test(limpo)) avisos.add('imagem embutida na colagem não foi importada; insira pelo botão Imagem');
  limpo = limpo.replace(/<img[^>]+src\s*=\s*["']data:[^>]*>/gi, '');
  if (/<img[^>]+src\s*=\s*["']https?:/i.test(limpo)) avisos.add('imagem da web foi mantida como link externo e pode deixar de carregar');

  // Link perigoso perde o endereço, mantém o texto
  limpo = limpo.replace(/<a\b([^>]*)>/gi, (tag, attrs: string) => {
    const href = /href\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1] ?? '';
    if (href && !/^https?:\/\//i.test(href)) {
      avisos.add('link que não é web foi removido (o texto ficou)');
      return '<a>';
    }
    return href ? `<a href="${href.replace(/"/g, '%22')}">` : '<a>';
  });

  // Estrutura: h1 vira título de seção, h4+ vira subtítulo, div vira parágrafo
  limpo = limpo
    .replace(/<(\/?)h1\b[^>]*>/gi, '<$1h2>')
    .replace(/<(\/?)h[4-6]\b[^>]*>/gi, '<$1h3>')
    .replace(/<(\/?)div\b[^>]*>/gi, '<$1p>');

  // Atributos: só sobrevivem href, src, alt e colspan/rowspan
  limpo = limpo.replace(/<([a-z][a-z0-9]*)\b([^>]*)>/gi, (_tag, nome: string, attrs: string) => {
    const manter: string[] = [];
    for (const atributo of ['href', 'src', 'alt', 'colspan', 'rowspan']) {
      const valor = new RegExp(`${atributo}\\s*=\\s*["']([^"']*)["']`, 'i').exec(attrs)?.[1];
      if (valor !== undefined) manter.push(`${atributo}="${valor.replace(/"/g, '%22')}"`);
    }
    return `<${nome.toLowerCase()}${manter.length ? ` ${manter.join(' ')}` : ''}>`;
  });

  // Span não carrega estrutura no editor. Sublinhado é estilo do material
  // desde o Lote 3 (grupo B/I/U/S da barra), então <u> colado fica.
  limpo = limpo.replace(/<\/?span\b[^>]*>/gi, '');

  return { html: limpo, avisos: [...avisos] };
}
