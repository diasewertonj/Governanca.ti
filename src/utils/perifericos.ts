// Periféricos como patrimônio: qual ativo serve para cada passo de equipamento,
// kit teclado + mouse (duas peças) e a tag seguinte (kits costumam ter números em sequência).
import type { Asset } from '../types/index.ts';
import { normalizar } from './processos.ts';

/** Tipos de peça reconhecidos pelo nome do passo ou do ativo */
const TIPOS: { chave: string; rotulo: string; padrao: RegExp }[] = [
  { chave: 'teclado', rotulo: 'Teclado', padrao: /teclado|keyboard/ },
  { chave: 'mouse', rotulo: 'Mouse', padrao: /mouse/ },
  { chave: 'fone', rotulo: 'Fone de ouvido', padrao: /fone|headset|headphone|auricular/ },
  { chave: 'monitor', rotulo: 'Monitor', padrao: /monitor/ },
  { chave: 'webcam', rotulo: 'Webcam', padrao: /webcam|camera/ },
  { chave: 'dock', rotulo: 'Dock', padrao: /dock|hub/ },
  { chave: 'celular', rotulo: 'Celular', padrao: /celular|smartphone|iphone/ },
  { chave: 'notebook', rotulo: 'Notebook', padrao: /notebook|laptop|ultrabook|macbook/ },
  { chave: 'desktop', rotulo: 'Desktop', padrao: /desktop|computador de mesa|\bcpu\b/ },
];

export interface PecaDoPasso {
  rotulo: string;
  /** Reconhece o ativo certo pelo nome/modelo; sem padrão, vale qualquer ativo */
  padrao?: RegExp;
}

/** "Kit teclado e mouse" → [Teclado, Mouse]; "Mouse" → [Mouse]; "Notebook" → [Notebook] */
export function pecasDoPasso(titulo: string): PecaDoPasso[] {
  const n = normalizar(titulo);
  const achados = TIPOS.filter((t) => t.padrao.test(n));
  if (/\bkit\b/.test(n) && achados.length >= 2) return achados.map((t) => ({ rotulo: t.rotulo, padrao: t.padrao }));
  if (achados.length) return [{ rotulo: titulo, padrao: achados[0].padrao }];
  return [{ rotulo: titulo }];
}

export const ehKit = (titulo: string) => pecasDoPasso(titulo).length > 1;

const textoDoAtivo = (a: Pick<Asset, 'nome' | 'modelo' | 'categoria'>) => normalizar(`${a.nome} ${a.modelo || ''} ${a.categoria}`);

/** Ativos livres separados em "do tipo certo" e "outros", cada grupo em ordem de tag */
export function ativosParaPeca<T extends Pick<Asset, 'id' | 'tag' | 'nome' | 'modelo' | 'categoria' | 'status' | 'custodianteId' | 'usoGeral'>>(
  ativos: T[],
  peca: PecaDoPasso
): { sugeridos: T[]; outros: T[] } {
  const livres = ativos.filter((a) => a.status === 'disponivel' && !a.custodianteId && !a.usoGeral).sort((a, b) => a.tag.localeCompare(b.tag, 'pt-BR', { numeric: true }));
  if (!peca.padrao) return { sugeridos: livres, outros: [] };
  return {
    sugeridos: livres.filter((a) => peca.padrao!.test(textoDoAtivo(a))),
    outros: livres.filter((a) => !peca.padrao!.test(textoDoAtivo(a))),
  };
}

/** Tag vizinha mantendo prefixo e zeros: "#0101" → "#0102"; "TI-099" → "TI-100"; sem número → undefined */
export function tagVizinha(tag: string, passo = 1): string | undefined {
  const m = tag.match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return undefined;
  const [, prefixo, numero, sufixo] = m;
  const novo = Number(numero) + passo;
  if (novo < 0) return undefined;
  return `${prefixo}${String(novo).padStart(numero.length, '0')}${sufixo}`;
}

/**
 * Peça seguinte do kit: o ativo livre do tipo pedido com a tag logo depois (ou antes) da peça
 * já escolhida. Ex.: teclado #0101 → mouse #0102.
 */
export function sugerirPecaSeguinte<T extends Pick<Asset, 'id' | 'tag' | 'nome' | 'modelo' | 'categoria' | 'status' | 'custodianteId'>>(
  ativos: T[],
  escolhido: Pick<Asset, 'tag'>,
  peca: PecaDoPasso
): T | undefined {
  const { sugeridos } = ativosParaPeca(ativos, peca);
  const alvos = [tagVizinha(escolhido.tag, 1), tagVizinha(escolhido.tag, -1)].filter(Boolean).map((t) => normalizar(t!));
  for (const alvo of alvos) {
    const a = sugeridos.find((x) => normalizar(x.tag) === alvo);
    if (a) return a;
  }
  return undefined;
}

/** Gera as tags de um cadastro em sequência: ("#0101", 3) → ["#0101", "#0102", "#0103"] */
export function tagsEmSequencia(inicial: string, quantidade: number): string[] | null {
  if (!/\d/.test(inicial) || quantidade < 1) return null;
  const tags = [inicial];
  for (let i = 1; i < quantidade; i++) {
    const proxima = tagVizinha(tags[i - 1]);
    if (!proxima) return null;
    tags.push(proxima);
  }
  return tags;
}
