// Periféricos como patrimônio: qual ativo serve para cada passo de equipamento,
// kit teclado + mouse (duas peças) e a tag seguinte (kits costumam ter números em sequência).
import type { Asset } from '../types/index.ts';
import { normalizar } from './processos.ts';

/** Tipos de peça reconhecidos pelo nome do passo ou do ativo */
type CategoriaPeca = 'hardware' | 'periferico' | 'telefonia';
const TIPOS: { chave: string; rotulo: string; padrao: RegExp; tipoCadastro: string; categoria: CategoriaPeca }[] = [
  { chave: 'teclado', rotulo: 'Teclado', padrao: /teclado|keyboard/, tipoCadastro: 'Teclado', categoria: 'periferico' },
  { chave: 'mouse', rotulo: 'Mouse', padrao: /mouse/, tipoCadastro: 'Mouse', categoria: 'periferico' },
  { chave: 'fone', rotulo: 'Fone de ouvido', padrao: /fone|headset|headphone|auricular/, tipoCadastro: 'Fone de ouvido', categoria: 'periferico' },
  { chave: 'monitor', rotulo: 'Monitor', padrao: /monitor/, tipoCadastro: 'Monitor', categoria: 'periferico' },
  { chave: 'webcam', rotulo: 'Webcam', padrao: /webcam|camera/, tipoCadastro: 'Webcam', categoria: 'periferico' },
  { chave: 'dock', rotulo: 'Dock', padrao: /dock|hub/, tipoCadastro: 'Dock station', categoria: 'periferico' },
  { chave: 'celular', rotulo: 'Celular', padrao: /celular|smartphone|iphone/, tipoCadastro: 'Smartphone', categoria: 'telefonia' },
  { chave: 'notebook', rotulo: 'Notebook', padrao: /notebook|laptop|ultrabook|macbook/, tipoCadastro: 'Notebook', categoria: 'hardware' },
  { chave: 'desktop', rotulo: 'Desktop', padrao: /desktop|computador de mesa|\bcpu\b/, tipoCadastro: 'Desktop', categoria: 'hardware' },
];

export interface PecaDoPasso {
  rotulo: string;
  /** Reconhece o ativo certo pelo nome/modelo; sem padrão, vale qualquer ativo */
  padrao?: RegExp;
  /** Tipo e categoria para o cadastro rápido a partir do passo ("Notebook" / hardware) */
  tipoCadastro?: string;
  categoria?: CategoriaPeca;
  /** Nome curto do tipo, em minúsculas, para avisos ("notebook", "fone de ouvido") */
  nomeTipo?: string;
}

/** "Kit teclado e mouse" → [Teclado, Mouse]; "Mouse" → [Mouse]; "Notebook" → [Notebook] */
export function pecasDoPasso(titulo: string): PecaDoPasso[] {
  const n = normalizar(titulo);
  const achados = TIPOS.filter((t) => t.padrao.test(n));
  const comoPeca = (t: (typeof TIPOS)[number], rotulo: string): PecaDoPasso => ({
    rotulo,
    padrao: t.padrao,
    tipoCadastro: t.tipoCadastro,
    categoria: t.categoria,
    nomeTipo: t.rotulo.toLowerCase(),
  });
  if (/\bkit\b/.test(n) && achados.length >= 2) return achados.map((t) => comoPeca(t, t.rotulo));
  if (achados.length) return [comoPeca(achados[0], titulo)];
  return [{ rotulo: titulo }];
}

export const ehKit = (titulo: string) => pecasDoPasso(titulo).length > 1;

// O tipo escolhido no cadastro (customFields.tipoEquipamento) também conta: "Dell Latitude 5440" é notebook
const textoDoAtivo = (a: Pick<Asset, 'nome' | 'modelo' | 'categoria'> & { customFields?: Record<string, string> }) =>
  normalizar(`${a.nome} ${a.modelo || ''} ${a.categoria} ${a.customFields?.tipoEquipamento || ''}`);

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
/** 08/12: como numerar o kit teclado + mouse */
export type NumeracaoKit = 'um' | 'mesmo' | 'pecas';
export interface PecaKit {
  tag: string;
  peca: 'Kit teclado + mouse' | 'Teclado' | 'Mouse';
  /** Tag da outra peça do mesmo kit (kit em duas peças) */
  par?: string;
}

/**
 * Tags dos kits a partir da tag inicial:
 * um = 1 patrimônio por kit; mesmo = mesmo número com -T e -M; pecas = tags seguidas (teclado, mouse)
 */
export function tagsDoKit(inicial: string, kits: number, modo: NumeracaoKit): PecaKit[] | null {
  if (modo === 'pecas') {
    const t = tagsEmSequencia(inicial, 2 * kits);
    return t && t.map((tag, i) => ({ tag, peca: i % 2 ? 'Mouse' : 'Teclado', par: t[i % 2 ? i - 1 : i + 1] }));
  }
  const bases = tagsEmSequencia(inicial, kits);
  if (!bases) return null;
  if (modo === 'um') return bases.map((tag) => ({ tag, peca: 'Kit teclado + mouse' }));
  return bases.flatMap((b) => [
    { tag: `${b}-T`, peca: 'Teclado' as const, par: `${b}-M` },
    { tag: `${b}-M`, peca: 'Mouse' as const, par: `${b}-T` },
  ]);
}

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
