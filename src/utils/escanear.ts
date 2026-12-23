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

export type AtivoEscaneavel = Pick<Asset, 'id' | 'tag' | 'serialNumber'> & Partial<Pick<Asset, 'codigoEtiqueta' | 'nome'>>;
export type ImobilizadoEscaneavel = Pick<Imobilizado, 'id' | 'tag'> & Partial<Pick<Imobilizado, 'codigoEtiqueta' | 'descricao'>>;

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

export type CampoRepetido = 'patrimônio' | 'número de série' | 'código da etiqueta';
export interface ItemComCodigo {
  tipo: 'ativo' | 'imobilizado';
  id: string;
  tag: string;
  nome?: string;
  campo: CampoRepetido;
}

/**
 * Outro item da empresa (que o perfil vê) que este código da etiqueta abriria no lugar do certo:
 * o patrimônio, a série ou o código da etiqueta dele já é este código. O banco confere de novo
 * (conferir_codigo_etiqueta), com a mesma regra, nas duas tabelas; item que o perfil não vê volta
 * do banco só com MENSAGEM_CODIGO_EM_USO. Passe aqui só as listas que o perfil leu do banco.
 */
export function itemComCodigo(
  codigo: string,
  ativos: AtivoEscaneavel[],
  imobilizados: ImobilizadoEscaneavel[],
  ignorar?: { tipo: 'ativo' | 'imobilizado'; id: string }
): ItemComCodigo | undefined {
  const n = normalizarCodigo(codigo);
  const t = chaveTag(codigo);
  if (!n || !t) return undefined;
  for (const a of ativos) {
    if (ignorar?.tipo === 'ativo' && ignorar.id === a.id) continue;
    const campo: CampoRepetido | undefined =
      chaveTag(a.tag) === t ? 'patrimônio' : a.serialNumber && normalizarCodigo(a.serialNumber) === n ? 'número de série' : a.codigoEtiqueta && normalizarCodigo(a.codigoEtiqueta) === n ? 'código da etiqueta' : undefined;
    if (campo) return { tipo: 'ativo', id: a.id, tag: a.tag, nome: a.nome, campo };
  }
  for (const i of imobilizados) {
    if (ignorar?.tipo === 'imobilizado' && ignorar.id === i.id) continue;
    const campo: CampoRepetido | undefined = chaveTag(i.tag) === t ? 'patrimônio' : i.codigoEtiqueta && normalizarCodigo(i.codigoEtiqueta) === n ? 'código da etiqueta' : undefined;
    if (campo) return { tipo: 'imobilizado', id: i.id, tag: i.tag, nome: i.descricao, campo };
  }
  return undefined;
}

/**
 * Item que o perfil não vê (ou de outra empresa): a tela e o banco dizem só isto, sem tag nem nome
 * (20270140000000_codigo_etiqueta_mensagem.sql). Risco zero: nada de dado fora da visão do perfil.
 */
export const MENSAGEM_CODIGO_EM_USO = 'Este código já está em uso em outro item da empresa.';

/**
 * "Este código já é o patrimônio de #PAT-1042 · Notebook Dell." (mesma ideia da mensagem do banco).
 * Só recebe item das listas que o perfil já leu do banco (RLS / ativos_visiveis); sem item, a genérica.
 */
export function mensagemCodigoRepetido(o: ItemComCodigo | undefined): string {
  if (!o || !o.tag) return MENSAGEM_CODIGO_EM_USO;
  return `Este código já é o ${o.campo} de ${o.tag}${o.nome ? ` · ${o.nome}` : ''}.`;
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
