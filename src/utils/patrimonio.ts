// Lote 1: tag de patrimônio sugerida e conferência de duplicados.
// Fase 11: depreciação linear por grupo de vida útil (valor atual e valor contábil).
import type { Asset, GrupoDepreciacao, VidaUtil } from '../types/index.ts';
import { SIGLAS_CONHECIDAS, siglaDoTipo } from './categoriasAtivo.ts';

const normalizar = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '');

/**
 * Próxima tag = maior número já usado + 1, com o prefixo da tag mais alta
 * (antes era "quantidade de ativos + 1040", que repetia tags existentes).
 */
export function proximaTag(ativos: Pick<Asset, 'tag'>[], prefixoPadrao = '#PAT-'): string {
  return proximasTags(ativos, 1, prefixoPadrao)[0];
}

/**
 * Achado 12: patrimônio sugerido conforme o tipo do item. Se a empresa numera por tipo
 * (E2E-NB-…, E2E-MON-…), um monitor segue a série dos monitores e nunca a dos notebooks;
 * sem equipamento do mesmo tipo, usa a base comum das séries (ex.: "E2E-"). Série única
 * (#PAT-…) continua igual a antes.
 */
export function proximasTagsDoTipo(ativos: { tag: string; tipo: string }[], quantidade: number, tipo: string, prefixoPadrao = '#PAT-'): string[] {
  const ler = (tag: string) => /^(.*?)(\d+)\s*$/.exec(tag || '');
  const comNumero = ativos.flatMap((a) => {
    const m = ler(a.tag);
    return m ? [{ tipo: a.tipo, prefixo: m[1] || prefixoPadrao, n: Number(m[2]), digitos: m[2].length }] : [];
  });
  const prefixos = new Set(comNumero.map((a) => a.prefixo));
  const mesmoTipo = tipo ? comNumero.filter((a) => a.tipo === tipo) : [];
  // 22/12 (achado 9): a empresa numera por tipo (toda série é "base + SIGLA + separador",
  // ex.: E2E-NB-, E2E-MON-) e não há item deste tipo: o tipo ganha a própria série com a
  // sua sigla (fone → E2E-FON-001, desktop → E2E-DT-001), em vez de herdar a dos notebooks.
  // Tipo sem sigla conhecida segue a regra abaixo (base comum), como antes.
  const sigla = siglaDoTipo(tipo);
  if (sigla && mesmoTipo.length === 0 && prefixos.size > 0) {
    const series = [...prefixos].map((p) => /^(.*?)([A-Za-z]{2,5})([-./_])$/.exec(p));
    const [primeira] = series;
    const porTipo = series.every(
      (m) => m && primeira && SIGLAS_CONHECIDAS.has(m[2].toUpperCase()) && m[1] === primeira[1] && m[3] === primeira[3]
    );
    if (porTipo && primeira) {
      const novo = `${primeira[1]}${primeira[2] === primeira[2].toLowerCase() ? sigla.toLowerCase() : sigla}${primeira[3]}`;
      const digitos = comNumero.reduce((d, a) => Math.max(d, a.digitos), 3);
      const maior = comNumero.filter((a) => a.prefixo === novo).reduce((mx, a) => Math.max(mx, a.n), 0);
      return Array.from({ length: Math.max(0, quantidade) }, (_, i) => `${novo}${String(maior + 1 + i).padStart(digitos, '0')}`);
    }
  }
  if (prefixos.size <= 1 || mesmoTipo.length > 0) {
    const base = mesmoTipo.length > 0 ? mesmoTipo : comNumero;
    const topo = base.reduce((m, a) => (a.n > m.n ? a : m), { prefixo: prefixoPadrao, n: 0, digitos: 4, tipo: '' });
    const maior = comNumero.filter((a) => a.prefixo === topo.prefixo).reduce((m, a) => Math.max(m, a.n), 0);
    return Array.from({ length: Math.max(0, quantidade) }, (_, i) => `${topo.prefixo}${String(maior + 1 + i).padStart(topo.digitos, '0')}`);
  }
  // Séries por tipo e nenhum equipamento deste tipo: base comum (parte inicial igual até um separador)
  const lista = [...prefixos];
  let comum = lista[0];
  for (const p of lista) while (!p.startsWith(comum)) comum = comum.slice(0, -1);
  comum = comum.slice(0, Math.max(comum.lastIndexOf('-'), comum.lastIndexOf('.'), comum.lastIndexOf('/')) + 1) || prefixoPadrao;
  const maior = comNumero.filter((a) => a.prefixo === comum).reduce((m, a) => Math.max(m, a.n), 0);
  return Array.from({ length: Math.max(0, quantidade) }, (_, i) => `${comum}${String(maior + 1 + i).padStart(3, '0')}`);
}

/** 08/12: padrão da tag da empresa (prefixo + dígitos) e, se quiser, séries próprias por tipo */
export interface RegraTag {
  prefixo: string;
  digitos: number;
}
export interface PadraoTag extends RegraTag {
  porTipo?: (RegraTag & { tipo: string })[];
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Regra que vale para o tipo: a série própria do tipo ou o padrão geral */
export function regraDoTipo(padrao: PadraoTag, tipo = ''): RegraTag {
  const r = tipo ? padrao.porTipo?.find((p) => semAcento(p.tipo) === semAcento(tipo)) : undefined;
  return { prefixo: (r ?? padrao).prefixo, digitos: Math.min(8, Math.max(1, Number((r ?? padrao).digitos) || 4)) };
}

/** Exemplo de tag da regra (ex.: "NB-0001") */
export const exemploTag = (r: RegraTag, n = 1) => `${r.prefixo}${String(n).padStart(Math.max(1, r.digitos || 4), '0')}`;

/**
 * Próximas tags pelo padrão da empresa: o número continua do maior já usado com o mesmo
 * prefixo (sem repetir) e ganha os dígitos da regra. Tags com sufixo (-T, -M do kit) contam pelo número.
 */
export function tagsPeloPadrao(ativos: Pick<Asset, 'tag'>[], padrao: PadraoTag, tipo: string, quantidade: number): string[] {
  const { prefixo, digitos } = regraDoTipo(padrao, tipo);
  // Padrão único: prefixo sem separador (ex.: "T.I") ganha "-" ("T.I-0004"),
  // em vez de colar no número ("T.I0003"); a contagem reconhece os dois formatos
  const base = prefixo.trim();
  const comSeparador = /[-./_#]$/.test(base) ? base : `${base}-`;
  const p = base.toLowerCase();
  let maior = 0;
  for (const a of ativos) {
    const t = (a.tag || '').trim().toLowerCase();
    if (!t.startsWith(p)) continue;
    const m = /^-?(\d+)(?:-[a-z])?$/.exec(t.slice(p.length));
    if (m) maior = Math.max(maior, Number(m[1]));
  }
  return Array.from({ length: Math.max(0, quantidade) }, (_, i) => `${comSeparador}${String(maior + 1 + i).padStart(digitos, '0')}`);
}

/** Padrão configurado e válido (com prefixo); senão segue a regra antiga (maior tag + 1) */
export const padraoValido = (p?: PadraoTag | null): p is PadraoTag => Boolean(p && p.prefixo?.trim());

/** N tags seguidas a partir da próxima livre (recebimento de pedido com várias unidades) */
export function proximasTags(ativos: Pick<Asset, 'tag'>[], quantidade: number, prefixoPadrao = '#PAT-'): string[] {
  let maior = 0;
  let prefixo = prefixoPadrao;
  let digitos = 4;
  for (const a of ativos) {
    const m = /^(.*?)(\d+)\s*$/.exec(a.tag || '');
    if (!m) continue;
    const n = Number(m[2]);
    if (n > maior) {
      maior = n;
      prefixo = m[1] || prefixoPadrao;
      digitos = m[2].length;
    }
  }
  return Array.from({ length: Math.max(0, quantidade) }, (_, i) => `${prefixo}${String(maior + 1 + i).padStart(digitos, '0')}`);
}

/** Tag ou número de série já cadastrados em outro ativo (comparação sem espaços e sem caixa) */
export function erroDuplicadoAtivo(
  ativos: Pick<Asset, 'id' | 'tag' | 'serialNumber'>[],
  tag: string,
  serial: string,
  ignorarId?: string
): string | null {
  const outros = ativos.filter((a) => a.id !== ignorarId);
  const mesmaTag = tag.trim() && outros.find((a) => normalizar(a.tag) === normalizar(tag));
  const mesmoSerial = serial.trim() && outros.find((a) => a.serialNumber && normalizar(a.serialNumber) === normalizar(serial));
  // 17/12: cita os dois quando ambos duplicados (antes parava no patrimônio)
  const partes: string[] = [];
  if (mesmaTag) partes.push(`o patrimônio (tag) ${tag.trim()} já está em uso em outro ativo`);
  if (mesmoSerial) partes.push(`o número de série ${serial.trim()} já está cadastrado no ativo ${mesmoSerial.tag}`);
  return partes.length ? `Duplicado: ${partes.join(' e ')}.` : null;
}

// -----------------------------------------------------------------------------
// Fase 11 · Depreciação linear
// -----------------------------------------------------------------------------
export const ROTULO_GRUPO_DEPRECIACAO: Record<GrupoDepreciacao, string> = {
  computadores: 'Computadores',
  celulares: 'Celulares e tablets',
  servidores: 'Servidores e rede',
  perifericos: 'Periféricos',
  moveis: 'Móveis',
  nao_deprecia: 'Não deprecia',
};

/** Vida útil (anos) por tipo: referência fiscal da Receita Federal (regra fixa desde 04/12) */
export const VIDA_UTIL_PADRAO: Required<Omit<VidaUtil, 'residualPct'>> = {
  computadores: 5,
  celulares: 5,
  servidores: 5,
  perifericos: 5,
  moveis: 10,
};

type AtivoDepreciavel = Pick<Asset, 'fiscal'> & Partial<Pick<Asset, 'categoria' | 'nome' | 'modelo' | 'grupoDepreciacao' | 'status' | 'baixas' | 'customFields'>>;

/** Grupo de vida útil: o escolhido na ficha ou, sem escolha, pela categoria e pelo nome */
export function grupoDoAtivo(a: AtivoDepreciavel): GrupoDepreciacao {
  if (a.grupoDepreciacao) return a.grupoDepreciacao;
  if (a.categoria === 'software') return 'nao_deprecia';
  if (a.categoria === 'telefonia') return 'celulares';
  if (a.categoria === 'periferico' || a.categoria === 'audiovisual' || a.categoria === 'impressao') return 'perifericos';
  // 17/12: Infraestrutura funde rede+salas+impressão — o grupo é pelo TIPO, não pela categoria:
  // rede/CFTV deprecia como servidores e rede; TV/projetor/impressora como periféricos
  const tipo = a.customFields?.tipoEquipamento || '';
  if (/^(switch|roteador|access point|firewall|modem|nobreak|rack|storage \/ nas|patch panel|câmera ip|dvr\/nvr|controle de acesso)/i.test(tipo)) return 'servidores';
  if (/^(projetor|tv|caixa de som|câmera de videoconferência|kit de videoconferência|microfone|tela de projeção|impressora|multifuncional|scanner|plotter|impressora de etiquetas)/i.test(tipo)) return 'perifericos';
  const texto = `${a.nome || ''} ${a.modelo || ''}`;
  if (a.categoria === 'rede') {
    if (/projetor|\btv\b|televis|impressora|multifuncional|scanner|plotter|caixa de som/i.test(texto)) return 'perifericos';
    return 'servidores';
  }
  if (/servidor|server|switch|roteador|router|firewall|storage|\bnas\b|access point|rack|nobreak/i.test(texto)) return 'servidores';
  if (/cadeira|mesa|arm[aá]rio|gaveteiro|estante|m[oó]vel/i.test(texto)) return 'moveis';
  if (/tablet|ipad|celular|smartphone|iphone/i.test(texto)) return 'celulares';
  return 'computadores';
}

/** Vida útil (anos) do grupo, com o que estiver configurado */
export function anosDeVida(grupo: GrupoDepreciacao, vida?: VidaUtil): number {
  if (grupo === 'nao_deprecia') return 0;
  const v = Number(vida?.[grupo]);
  return v > 0 ? v : VIDA_UTIL_PADRAO[grupo];
}

/** Meses inteiros entre duas datas 'AAAA-MM-DD' (só conta o mês completo) */
export function mesesEntre(inicio: string, fim: string): number {
  const [a1, m1, d1] = inicio.slice(0, 10).split('-').map(Number);
  const [a2, m2, d2] = fim.slice(0, 10).split('-').map(Number);
  if (!a1 || !a2) return 0;
  const meses = (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  return Math.max(0, meses);
}

/** Soma N meses a uma data 'AAAA-MM-DD' */
export function somarMeses(data: string, meses: number): string {
  const [a, m, d] = data.slice(0, 10).split('-').map(Number);
  const alvo = new Date(a, m - 1 + meses, 1);
  const ultimoDia = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  const dia = Math.min(d, ultimoDia);
  return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

const hojeIso = (agora: Date) =>
  `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
const centavos = (v: number) => Math.round(v * 100) / 100;

export interface Depreciacao {
  grupo: GrupoDepreciacao;
  anos: number;
  valorCompra: number;
  residual: number;
  mesesDecorridos: number;
  /** Depreciação acumulada até a data */
  acumulada: number;
  valorAtual: number;
  /** Mês em que chega ao valor residual (sem data de compra: indefinido) */
  zeraEm?: string;
  /** Sem valor ou sem data de compra: o valor atual fica igual ao de compra */
  semDados: boolean;
}

/** Depreciação linear mensal a partir da data de aquisição (valor residual opcional, em %) */
export function depreciacao(a: AtivoDepreciavel, vida?: VidaUtil, ate: Date | string = new Date()): Depreciacao {
  const grupo = grupoDoAtivo(a);
  const anos = anosDeVida(grupo, vida);
  const valorCompra = Number(a.fiscal?.valorCompra) || 0;
  const residualPct = Math.min(100, Math.max(0, Number(vida?.residualPct) || 0));
  const residual = centavos((valorCompra * residualPct) / 100);
  const aquisicao = a.fiscal?.dataAquisicao;
  const base = { grupo, anos, valorCompra, residual };
  if (!valorCompra || !aquisicao || anos === 0) {
    return { ...base, residual: anos === 0 ? valorCompra : residual, mesesDecorridos: 0, acumulada: 0, valorAtual: valorCompra, semDados: anos !== 0 };
  }
  const vidaMeses = anos * 12;
  let dataFim = typeof ate === 'string' ? ate.slice(0, 10) : hojeIso(ate);
  // Ativo baixado deixa de depreciar na data da baixa (a vigente, não a estornada)
  if (a.status === 'descartado') {
    const dataBaixa = a.baixas?.find((b) => !b.estornadaEm)?.dataBaixa?.slice(0, 10);
    if (dataBaixa && dataBaixa < dataFim) dataFim = dataBaixa;
  }
  const mesesDecorridos = mesesEntre(aquisicao, dataFim);
  const acumulada = centavos(((valorCompra - residual) * Math.min(mesesDecorridos, vidaMeses)) / vidaMeses);
  return {
    ...base,
    mesesDecorridos,
    acumulada,
    valorAtual: centavos(valorCompra - acumulada),
    zeraEm: somarMeses(aquisicao, vidaMeses),
    semDados: false,
  };
}

/**
 * Valor atual para mostrar/somar (Lote 1 · Frente C): sem valor ou sem data de
 * compra (semDados) não há depreciação calculável — devolve null para a tela
 * mostrar "—" e a soma excluir o item, em vez de repetir o custo de compra
 * como se fosse valor atual. Quem não deprecia (anos = 0) mantém o valor.
 */
export const valorAtualDepreciado = (d: Depreciacao): number | null => (d.semDados ? null : d.valorAtual);

export const ROTULO_AQUISICOES_RECENTES = 'aquisições recentes — depreciação a partir do 1º mês completo';

/** Texto dos bens fora do valor atual, com o motivo separado (sem valor × sem data) */
export function textoForaDoValorAtual(semValor: number, semData: number, sufixo = 'fora da soma'): string {
  const partes: string[] = [];
  if (semValor > 0) partes.push(`${semValor} sem valor de compra`);
  if (semData > 0) partes.push(`${semData} sem data`);
  return partes.length ? `${partes.join(' · ')}, ${sufixo}` : '';
}

/**
 * O valor atual iguala o custo porque nenhum bem depreciável incluído fechou
 * o 1º mês completo (depreciação zero por aquisição recente, não por erro).
 */
export function aquisicoesRecentes(deps: Iterable<Depreciacao>): boolean {
  let custo = 0;
  let atual = 0;
  let depreciavel = 0;
  for (const d of deps) {
    const v = valorAtualDepreciado(d);
    if (v === null) continue;
    custo += d.valorCompra;
    atual += v;
    if (d.anos > 0 && d.valorCompra > 0) {
      depreciavel++;
      if (d.mesesDecorridos > 0 || d.acumulada > 0) return false;
    }
  }
  return depreciavel > 0 && centavos(atual) === centavos(custo);
}

/** Soma do valor atual de vários bens: os semDados ficam fora, contados por motivo */
export function somarValorAtual(deps: Iterable<Depreciacao>): { total: number; semDados: number; semValor: number; semData: number; aquisicoesRecentes: boolean } {
  const lista = [...deps];
  let total = 0;
  let semDados = 0;
  let semValor = 0;
  let semData = 0;
  for (const d of lista) {
    const v = valorAtualDepreciado(d);
    if (v === null) {
      semDados++;
      if (!d.valorCompra) semValor++;
      else semData++;
    } else total += v;
  }
  return { total: centavos(total), semDados, semValor, semData, aquisicoesRecentes: aquisicoesRecentes(lista) };
}

/** Ativo a partir do que o leitor devolveu: link da etiqueta (…#asset/<id>), id ou patrimônio */
export function ativoDoCodigo(codigo: string, ativos: Pick<Asset, 'id' | 'tag' | 'serialNumber'>[]): Pick<Asset, 'id' | 'tag' | 'serialNumber'> | undefined {
  const texto = codigo.trim();
  if (!texto) return undefined;
  const id = /#asset\/([^/?#\s]+)/.exec(texto)?.[1];
  if (id) return ativos.find((a) => a.id === decodeURIComponent(id));
  // Patrimônio com ou sem "#" (PAT-1050 = #PAT-1050)
  const limpar = (s: string) => s.toLowerCase().replace(/\s+/g, '').replace(/^#/, '');
  const n = limpar(texto);
  return ativos.find((a) => a.id === texto || limpar(a.tag) === n || limpar(a.serialNumber || '') === n);
}
