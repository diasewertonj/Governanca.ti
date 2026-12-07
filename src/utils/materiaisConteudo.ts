// =============================================================================
// Material de apoio · funções puras do conteúdo (sem banco, sem tela).
// O conteúdo é o JSON do editor (Tiptap). Vínculos internos viram links com
// href "nexus:<tipo>:<id>"; links externos ficam com http(s) e o modo de exibição.
// =============================================================================

export type TipoVinculo = 'equipamento' | 'colaborador' | 'licenca' | 'link';
export type ExibicaoLink = 'pilula' | 'simples';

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

/** Percorre o documento e devolve cada vínculo uma vez (interno ou externo) */
export function extrairVinculos(doc: NoDoc | null | undefined): VinculoExtraido[] {
  const achados = new Map<string, VinculoExtraido>();
  const visitar = (no: NoDoc) => {
    for (const marca of no.marks ?? []) {
      if (marca.type !== 'link') continue;
      const href = String(marca.attrs?.href ?? '');
      const exibicao: ExibicaoLink = marca.attrs?.exibicao === 'simples' ? 'simples' : 'pilula';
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
    if (no.type === 'image' && caminho.startsWith('materiais/')) caminhos.add(caminho);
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
