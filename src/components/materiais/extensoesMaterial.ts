// Extensões do Tiptap usadas pelo editor e pela visualização do material de apoio.
// Blocos de estilo fechado (Lote 2): título de seção, subtítulo, aviso/citação,
// código, tabela simples, checklist, imagem com legenda/alt e divisor. Sem
// fonte, tamanho ou cor livres.
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { exibicaoEfetivaLink, urlSegura } from '../../utils/materiaisConteudo.ts';

const LINK_INTERNO = /^nexus:(equipamento|colaborador|licenca):.+/;

/**
 * Link com a forma de exibição (pílula ou simples); aceita só web e vínculos
 * internos. Lote 3: a exibição desenhada sai da regra (pílula só para vínculo
 * interno, link comum com cara de link), não só do valor guardado — artigo
 * antigo com link externo em pílula passa a aparecer como link, no editor e
 * no publicado, sem precisar regravar o conteúdo.
 */
export const LinkMaterial = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      exibicao: {
        default: 'simples',
        parseHTML: (el: HTMLElement) => exibicaoEfetivaLink(el.getAttribute('href') ?? '', el.getAttribute('data-exibicao')),
        renderHTML: (attrs: Record<string, unknown>) => ({
          'data-exibicao': exibicaoEfetivaLink(String(attrs.href ?? ''), attrs.exibicao),
        }),
      },
    };
  },
}).configure({
  openOnClick: false,
  autolink: false,
  linkOnPaste: false,
  defaultProtocol: 'https',
  HTMLAttributes: { class: 'material-link', rel: 'noopener noreferrer', target: '_blank' },
  isAllowedUri: (url: string) => LINK_INTERNO.test(url) || urlSegura(url) !== null,
});

/**
 * Imagem guarda o caminho no bucket (o src é um link que expira), com legenda
 * e texto alternativo. Renderiza como figura; imagem antiga (só img) continua
 * abrindo e ganha legenda ao editar.
 */
const ImagemMaterial = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      caminho: {
        default: null,
        parseHTML: (el: HTMLElement) =>
          el.getAttribute('data-caminho') || el.querySelector('img')?.getAttribute('data-caminho') || null,
        renderHTML: () => ({}),
      },
      legenda: {
        default: null,
        parseHTML: (el: HTMLElement) => el.querySelector('figcaption')?.textContent?.trim() || null,
        renderHTML: () => ({}),
      },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'figure[data-material-imagem]',
        getAttrs: (el: HTMLElement) => {
          const img = el.querySelector('img');
          if (!img) return false;
          return {
            src: img.getAttribute('src'),
            alt: img.getAttribute('alt'),
            title: img.getAttribute('title'),
            caminho: img.getAttribute('data-caminho'),
            legenda: el.querySelector('figcaption')?.textContent?.trim() || null,
          };
        },
      },
      { tag: 'img[src]' },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    const { caminho, legenda, ...imgAttrs } = HTMLAttributes as Record<string, unknown>;
    const img: Record<string, unknown> = { ...imgAttrs };
    if (caminho) img['data-caminho'] = String(caminho);
    const figura: unknown[] = ['figure', { 'data-material-imagem': '', class: 'material-figura' }, ['img', img]];
    if (legenda) figura.push(['figcaption', {}, String(legenda)]);
    return figura as never;
  },
}).configure({ inline: false, allowBase64: false });

export function extensoesMaterial(placeholder = 'Escreva o passo a passo…', editavel = true) {
  return [
    StarterKit.configure({
      link: false,
      // Título de seção (h2) e subtítulo (h3); nada além disso
      heading: { levels: [2, 3] },
    }),
    LinkMaterial,
    ImagemMaterial,
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    TaskList,
    TaskItem.configure({ nested: false }),
    ...(editavel ? [Placeholder.configure({ placeholder })] : []),
  ];
}
