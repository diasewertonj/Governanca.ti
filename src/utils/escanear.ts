/**
 * 23/12 · Escanear etiqueta: o que o leitor (câmera, bipador USB ou "Digitar o código") devolveu
 * vira um item da empresa atual. Só procura no que o perfil já recebeu do banco (RLS).
 *
 * Ordem (a primeira que achar vale; dentro dela pode haver vários, ex.: mesma série):
 *  1. QR do próprio Nexus (…/app/#asset/<id>)
 *  2. patrimônio (tag) do equipamento
 *  3. número de série do equipamento
 *  4. tag do imobilizado (o QR do imobilizado traz a própria tag)
 *  5. código da etiqueta (gráfica), nos equipamentos e no imobilizado
 * Comparação sem diferença de maiúsculas e espaços; o "#" do começo da tag é opcional.
 */
import type { Asset, Imobilizado } from '../types/index.ts';

export type AtivoEscaneavel = Pick<Asset, 'id' | 'tag' | 'serialNumber'> & Partial<Pick<Asset, 'codigoEtiqueta'>>;
export type ImobilizadoEscaneavel = Pick<Imobilizado, 'id' | 'tag'> & Partial<Pick<Imobilizado, 'codigoEtiqueta'>>;

export type MotivoAchado = 'link' | 'tag' | 'serie' | 'tag_imobilizado' | 'etiqueta';
export interface Achado {
  tipo: 'ativo' | 'imobilizado';
  id: string;
  por: MotivoAchado;
}

/** Mesma regra do banco (conferir_codigo_etiqueta): sem espaços, maiúsculas */
export const normalizarCodigo = (s: string | null | undefined): string => (s || '').replace(/\s+/g, '').toUpperCase();

/** Tag sem o "#" do começo (PAT-1050 = #PAT-1050) */
const chaveTag = (s: string | null | undefined): string => normalizarCodigo(s).replace(/^#+/, '');

/** Id do equipamento no link da etiqueta do Nexus (…#asset/<id>) */
export function idDoLinkNexus(codigo: string): string | undefined {
  const id = /#asset\/([^/?#\s]+)/.exec(codigo.trim())?.[1];
  if (!id) return undefined;
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}

export function resolverCodigo(codigo: string, ativos: AtivoEscaneavel[], imobilizados: ImobilizadoEscaneavel[] = []): Achado[] {
  const texto = codigo.trim();
  if (!texto) return [];
  const idLink = idDoLinkNexus(texto);
  if (idLink) {
    const a = ativos.find((x) => x.id === idLink);
    return a ? [{ tipo: 'ativo', id: a.id, por: 'link' }] : [];
  }
  const n = normalizarCodigo(texto);
  const t = chaveTag(texto);
  if (!t) return [];
  const porTag = ativos.filter((a) => chaveTag(a.tag) === t);
  if (porTag.length) return porTag.map((a) => ({ tipo: 'ativo', id: a.id, por: 'tag' }));
  const porSerie = ativos.filter((a) => normalizarCodigo(a.serialNumber) === n);
  if (porSerie.length) return porSerie.map((a) => ({ tipo: 'ativo', id: a.id, por: 'serie' }));
  const porTagImob = imobilizados.filter((i) => chaveTag(i.tag) === t);
  if (porTagImob.length) return porTagImob.map((i) => ({ tipo: 'imobilizado', id: i.id, por: 'tag_imobilizado' }));
  return [
    ...ativos.filter((a) => a.codigoEtiqueta && normalizarCodigo(a.codigoEtiqueta) === n).map((a): Achado => ({ tipo: 'ativo', id: a.id, por: 'etiqueta' })),
    ...imobilizados.filter((i) => i.codigoEtiqueta && normalizarCodigo(i.codigoEtiqueta) === n).map((i): Achado => ({ tipo: 'imobilizado', id: i.id, por: 'etiqueta' })),
  ];
}

export const ROTULO_MOTIVO: Record<MotivoAchado, string> = {
  link: 'Etiqueta do Nexus',
  tag: 'Patrimônio',
  serie: 'Número de série',
  tag_imobilizado: 'Tag do imobilizado',
  etiqueta: 'Código da etiqueta',
};

/** Outro item da empresa (que o perfil vê) já com este código da etiqueta; o banco confere de novo */
export function itemComCodigo(
  codigo: string,
  ativos: AtivoEscaneavel[],
  imobilizados: ImobilizadoEscaneavel[],
  ignorar?: { tipo: 'ativo' | 'imobilizado'; id: string }
): { tipo: 'ativo' | 'imobilizado'; id: string; tag: string } | undefined {
  const n = normalizarCodigo(codigo);
  if (!n) return undefined;
  const a = ativos.find((x) => normalizarCodigo(x.codigoEtiqueta) === n && !(ignorar?.tipo === 'ativo' && ignorar.id === x.id));
  if (a) return { tipo: 'ativo', id: a.id, tag: a.tag };
  const i = imobilizados.find((x) => normalizarCodigo(x.codigoEtiqueta) === n && !(ignorar?.tipo === 'imobilizado' && ignorar.id === x.id));
  return i ? { tipo: 'imobilizado', id: i.id, tag: i.tag } : undefined;
}

// -----------------------------------------------------------------------------
// Bipador USB na busca do topo: o leitor "digita" o código muito rápido e manda Enter
// -----------------------------------------------------------------------------
/** Intervalo máximo entre teclas de um bipador (leitores mandam a cada 1–20 ms; pessoas, 80 ms ou mais) */
export const INTERVALO_BIPADOR_MS = 50;
/** Menor código que tratamos como leitura */
export const MINIMO_BIPADOR = 4;

/**
 * Pelos instantes (ms) de cada tecla digitada desde o campo vazio: todos os intervalos
 * curtos e pelo menos 4 caracteres → veio de um leitor.
 */
export function pareceBipador(instantes: number[]): boolean {
  if (instantes.length < MINIMO_BIPADOR) return false;
  for (let i = 1; i < instantes.length; i++) {
    if (instantes[i] - instantes[i - 1] > INTERVALO_BIPADOR_MS) return false;
  }
  return true;
}

/**
 * Enter na busca do topo:
 *  - bateu exatamente com um código → abre o resultado (folha da leitura)
 *  - não bateu, mas veio do bipador → abre a folha com "Código não encontrado" (vincular/cadastrar)
 *  - senão → segue a busca normal por texto
 */
export function decidirEnterBusca(texto: string, achados: Achado[], bipador: boolean): 'resultado' | 'busca' {
  if (!texto.trim()) return 'busca';
  if (achados.length > 0) return 'resultado';
  return bipador ? 'resultado' : 'busca';
}

// -----------------------------------------------------------------------------
// Busca do topo por texto (equipamentos, imobilizado e pessoas que o perfil vê)
// -----------------------------------------------------------------------------
const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Todos os termos aparecem no texto (sem acento, sem caixa) */
export function casaBusca(termo: string, ...campos: (string | undefined | null)[]): boolean {
  const partes = sem(termo).split(/\s+/).filter(Boolean);
  if (!partes.length) return false;
  const alvo = sem(campos.filter(Boolean).join(' '));
  return partes.every((p) => alvo.includes(p));
}
