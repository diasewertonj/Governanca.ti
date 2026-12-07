// Extensões do Tiptap usadas pelo editor e pela visualização do material de apoio.
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { urlSegura } from '../../utils/materiaisConteudo.ts';

const LINK_INTERNO = /^nexus:(equipamento|colaborador|licenca):.+/;

/** Link com a forma de exibição guardada (pílula ou simples); aceita só web e vínculos internos */
export const LinkMaterial = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      exibicao: {
        default: 'pilula',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-exibicao') || 'pilula',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-exibicao': String(attrs.exibicao ?? 'pilula') }),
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

/** Imagem guarda o caminho no bucket (o src é um link que expira) */
const ImagemMaterial = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      caminho: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-caminho'),
        renderHTML: (attrs: Record<string, unknown>) => (attrs.caminho ? { 'data-caminho': String(attrs.caminho) } : {}),
      },
    };
  },
}).configure({ inline: false, allowBase64: false });

export function extensoesMaterial(placeholder = 'Escreva o passo a passo…', editavel = true) {
  return [
    StarterKit.configure({ link: false, heading: { levels: [2] } }),
    LinkMaterial,
    ImagemMaterial,
    ...(editavel ? [Placeholder.configure({ placeholder })] : []),
  ];
}
