/**
 * 09/12 · Imobilizado (o que não é de T.I.), visão contábil dos equipamentos de T.I. e relatório contábil.
 * Depreciação linear mensal (a mesma conta dos equipamentos de T.I.); sem valor de compra não deprecia.
 */
import type {
  AtivoContabil,
  BaixaAtivo,
  DestinoBaixa,
  EstadoImobilizado,
  FiscalData,
  Imobilizado,
  MotivoBaixa,
  SituacaoImobilizado,
  TipoImobilizado,
  VidaUtil,
} from '../types/index.ts';
import { ROTULO_GRUPO_DEPRECIACAO, depreciacao, grupoDoAtivo, tagsPeloPadrao, valorAtualDepreciado, type Depreciacao, type RegraTag } from './patrimonio.ts';
import { ROTULO_DESTINO_BAIXA, ROTULO_MOTIVO_BAIXA } from './cicloVida.ts';

export const TIPOS_IMOBILIZADO: TipoImobilizado[] = ['moveis', 'maquinas', 'laboratorio', 'outros'];

/** Grupo contábil (nome usado no relatório e no Excel) */
export const ROTULO_TIPO_IMOBILIZADO: Record<TipoImobilizado, string> = {
  moveis: 'Móveis e utensílios',
  maquinas: 'Máquinas e equipamentos',
  laboratorio: 'Laboratório',
  outros: 'Outros',
};
/** Nome curto (chips da tela) */
export const ROTULO_TIPO_CURTO: Record<TipoImobilizado, string> = {
  moveis: 'Móveis',
  maquinas: 'Máquinas',
  laboratorio: 'Laboratório',
  outros: 'Outros',
};
export const ROTULO_ESTADO: Record<EstadoImobilizado, string> = { bom: 'Bom', regular: 'Regular', ruim: 'Ruim' };
export const COR_ESTADO: Record<EstadoImobilizado, string> = { bom: '#16a34a', regular: '#d97706', ruim: '#dc2626' };
export const ROTULO_SITUACAO_IMOBILIZADO: Record<SituacaoImobilizado, string> = { em_uso: 'Em uso', guardado: 'Guardado', baixado: 'Baixado' };

export const VIDA_UTIL_IMOBILIZADO = 10;

/** Sem valor de compra: não soma e não deprecia */
export const semValor = (i: Pick<Imobilizado, 'valorUnitario'>) => !(Number(i.valorUnitario) > 0);

/** "Sem nota fiscal" (a mesma regra da T.I.): sem valor ou sem o número da nota */
export const semNf = (i: Pick<Imobilizado, 'valorUnitario' | 'numeroNf'>) => semValor(i) || !i.numeroNf?.trim();

/** Depreciação do item (linear mensal pela vida útil do próprio item; parada na data da baixa) */
export function depreciacaoImobilizado(i: Imobilizado, ate: Date | string = new Date()): Depreciacao {
  const baixas = i.baixa ? ([{ dataBaixa: i.baixa.data }] as BaixaAtivo[]) : [];
  return depreciacao(
    {
      fiscal: { valorCompra: Number(i.valorUnitario) || 0, dataAquisicao: i.dataCompra || '' } as FiscalData,
      grupoDepreciacao: 'moveis',
      status: i.situacao === 'baixado' ? 'descartado' : 'em_uso',
      baixas,
    },
    { moveis: i.vidaUtilAnos || VIDA_UTIL_IMOBILIZADO },
    ate
  );
}

/** Conta ao vivo do cadastro: "10 anos · R$ 5,42/mês · hoje R$ 536,00" */
export function resumoDepreciacao(valor: number | undefined, dataCompra: string | undefined, anos: number, hoje: Date = new Date()) {
  const v = Number(valor) || 0;
  const a = anos > 0 ? anos : VIDA_UTIL_IMOBILIZADO;
  const mensal = v > 0 ? Math.round((v / (a * 12)) * 100) / 100 : 0;
  const d = depreciacao({ fiscal: { valorCompra: v, dataAquisicao: dataCompra || '' } as FiscalData, grupoDepreciacao: 'moveis' }, { moveis: a }, hoje);
  return { anos: a, mensal, valorHoje: valorAtualDepreciado(d), pctAno: Math.round((100 / a) * 100) / 100, semDados: d.semDados };
}

/** Próximas tags do Imobilizado pelo padrão (IMB-0001...), continuando da maior já usada */
export const proximasTagsImobilizado = (itens: Pick<Imobilizado, 'tag'>[], regra: RegraTag, quantidade: number) =>
  tagsPeloPadrao(itens, { prefixo: regra.prefixo, digitos: regra.digitos }, '', quantidade);

/** Chave de acesso: só números; vazia ou com 44 dígitos */
export const chaveValida = (chave?: string) => {
  const d = (chave || '').replace(/\D/g, '');
  return d === '' || d.length === 44;
};

// -----------------------------------------------------------------------------
// Equipamentos de T.I. para a contabilidade
// -----------------------------------------------------------------------------
export const baixaVigenteContabil = (a: Pick<AtivoContabil, 'baixas'>) => a.baixas.find((b) => !b.estornadaEm);

export function depreciacaoTi(a: AtivoContabil, vida?: VidaUtil, ate: Date | string = new Date()): Depreciacao {
  return depreciacao(
    { fiscal: a.fiscal, categoria: a.categoria, nome: a.nome, modelo: a.modelo, grupoDepreciacao: a.grupoDepreciacao, status: a.status, baixas: a.baixas },
    vida,
    ate
  );
}

/** Linha do tempo da depreciação: um ponto por ano, da compra até zerar (ou até a baixa) */
export function linhaDoTempo(d: Depreciacao, dataCompra?: string, dataBaixa?: string): { data: string; acumulada: number; valor: number }[] {
  if (d.semDados || !dataCompra || !d.anos) return [];
  const pontos: { data: string; acumulada: number; valor: number }[] = [];
  const [a, m, dia] = dataCompra.slice(0, 10).split('-');
  const ultimoMes = d.anos * 12;
  const parcela = (d.valorCompra - d.residual) / ultimoMes;
  for (let ano = 0; ano <= d.anos; ano++) {
    const data = `${Number(a) + ano}-${m}-${dia}`;
    if (dataBaixa && data > dataBaixa) break;
    const acumulada = Math.round(parcela * Math.min(ano * 12, ultimoMes) * 100) / 100;
    pontos.push({ data, acumulada, valor: Math.round((d.valorCompra - acumulada) * 100) / 100 });
  }
  return pontos;
}

// -----------------------------------------------------------------------------
// Relatório contábil (T.I. + Imobilizado)
// -----------------------------------------------------------------------------
export interface BemContabil {
  origem: 'ti' | 'imobilizado';
  id: string;
  tag: string;
  descricao: string;
  /** Grupo contábil (ex.: "T.I. · Computadores", "Móveis e utensílios") */
  grupo: string;
  ordemGrupo: number;
  valorCompra: number;
  dataCompra?: string;
  /** Sem valor de compra ou sem número da nota */
  semNf: boolean;
  baixa?: { data: string; motivo: MotivoBaixa; destino: DestinoBaixa; valorVenda?: number };
  dep: (ate: string) => Depreciacao;
}

const ORDEM_TI = ['computadores', 'celulares', 'servidores', 'perifericos', 'moveis', 'nao_deprecia'];

export function bensDeTi(ativos: AtivoContabil[], vida?: VidaUtil): BemContabil[] {
  // Mesma base da lista de Equipamentos: software não é bem de T.I. no relatório
  return ativos.filter((a) => a.categoria !== 'software').map((a) => {
    const g = grupoDoAtivo({ fiscal: a.fiscal, categoria: a.categoria, nome: a.nome, modelo: a.modelo, grupoDepreciacao: a.grupoDepreciacao, customFields: a.customFields });
    const b = a.status === 'descartado' ? baixaVigenteContabil(a) : undefined;
    return {
      origem: 'ti',
      id: a.id,
      tag: a.tag,
      descricao: [a.nome, a.marca, a.modelo].filter(Boolean).join(' · '),
      grupo: `T.I. · ${ROTULO_GRUPO_DEPRECIACAO[g]}`,
      ordemGrupo: ORDEM_TI.indexOf(g),
      valorCompra: Number(a.fiscal.valorCompra) || 0,
      dataCompra: a.fiscal.dataAquisicao || undefined,
      semNf: !(Number(a.fiscal.valorCompra) > 0) || !a.fiscal.numeroNF?.trim(),
      baixa: b ? { data: b.dataBaixa.slice(0, 10), motivo: b.motivo, destino: b.destino, valorVenda: b.valorVenda } : undefined,
      dep: (ate) => depreciacaoTi(a, vida, ate),
    };
  });
}

export function bensDoImobilizado(itens: Imobilizado[]): BemContabil[] {
  return itens.map((i) => ({
    origem: 'imobilizado',
    id: i.id,
    tag: i.tag,
    descricao: [i.descricao, i.fabricante].filter(Boolean).join(' · '),
    grupo: ROTULO_TIPO_IMOBILIZADO[i.tipo],
    ordemGrupo: 10 + TIPOS_IMOBILIZADO.indexOf(i.tipo),
    valorCompra: Number(i.valorUnitario) || 0,
    dataCompra: i.dataCompra,
    semNf: semNf(i),
    baixa: i.baixa ? { data: i.baixa.data.slice(0, 10), motivo: i.baixa.motivo, destino: i.baixa.destino, valorVenda: i.baixa.valorVenda } : undefined,
    dep: (ate) => depreciacaoImobilizado(i, ate),
  }));
}

export interface ResumoGrupo {
  grupo: string;
  /** Bens no fim do período (baixados no período já saíram do saldo) */
  quantidade: number;
  valorCompra: number;
  /** Fluxo do período: inclui a depreciação de quem foi baixado no período */
  depreciacaoPeriodo: number;
  /** Parte da depreciação do período vinda dos baixados no período (fora do saldo) */
  depreciacaoBaixadosPeriodo: number;
  /** Saldo no fim do período: valorCompra − acumulada = valorContabil (bens com dado) */
  acumulada: number;
  valorContabil: number;
}

export interface MovimentoContabil {
  tipo: 'Entrada' | 'Baixa';
  data: string;
  tag: string;
  descricao: string;
  grupo: string;
  valor: number;
  motivo?: string;
  valorContabil?: number;
  venda?: number;
  ganhoPerda?: number;
  origem: BemContabil['origem'];
  id: string;
}

export interface PendenciaContabil {
  tag: string;
  descricao: string;
  grupo: string;
  falta: string;
  origem: BemContabil['origem'];
  id: string;
}

const centavos = (v: number) => Math.round(v * 100) / 100;

/** Dia anterior a 'AAAA-MM-DD' */
function diaAnterior(data: string): string {
  const [a, m, d] = data.split('-').map(Number);
  const x = new Date(a, m - 1, d - 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/** Primeiro e último dia do mês 'AAAA-MM' */
export function periodoDoMes(mes: string): { inicio: string; fim: string } {
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  return { inicio: `${mes}-01`, fim: `${mes}-${String(ultimo).padStart(2, '0')}` };
}

/**
 * Relatório do período [inicio, fim]: (a) resumo por grupo contábil dos bens que existiam no fim
 * do período (comprados até o fim e não baixados antes do início), (b) entradas e baixas do período
 * e (c) pendências (bens em uso sem NF/valor ou sem data de compra).
 */
export function relatorioContabil(bens: BemContabil[], inicio: string, fim: string) {
  const antes = diaAnterior(inicio);
  const grupos = new Map<string, ResumoGrupo & { ordem: number }>();
  const movimento: MovimentoContabil[] = [];
  const pendencias: PendenciaContabil[] = [];

  for (const b of bens) {
    const compra = b.dataCompra?.slice(0, 10);
    if (compra && compra > fim) continue;
    if (b.baixa && b.baixa.data < inicio) continue;
    const noFim = b.dep(fim);
    const noInicio = compra && compra <= antes ? b.dep(antes) : undefined;
    const baixadoNoPeriodo = Boolean(b.baixa && b.baixa.data <= fim);
    const g = grupos.get(b.grupo) || { grupo: b.grupo, ordem: b.ordemGrupo, quantidade: 0, valorCompra: 0, depreciacaoPeriodo: 0, depreciacaoBaixadosPeriodo: 0, acumulada: 0, valorContabil: 0 };
    const depPeriodo = noFim.acumulada - (noInicio?.acumulada || 0);
    g.depreciacaoPeriodo = centavos(g.depreciacaoPeriodo + depPeriodo);
    // O que saiu no período entra na depreciação do período, mas não no saldo do fim;
    // a parte dos baixados fica separada para período × acumulada reconciliar na tela
    if (baixadoNoPeriodo) g.depreciacaoBaixadosPeriodo = centavos(g.depreciacaoBaixadosPeriodo + depPeriodo);
    if (!baixadoNoPeriodo) {
      g.quantidade += 1;
      g.valorCompra = centavos(g.valorCompra + b.valorCompra);
      g.acumulada = centavos(g.acumulada + noFim.acumulada);
      // Sem valor/data de compra não entra no valor contábil (entra na quantidade e nas pendências)
      g.valorContabil = centavos(g.valorContabil + (valorAtualDepreciado(noFim) ?? 0));
    }
    grupos.set(b.grupo, g);

    if (compra && compra >= inicio) {
      movimento.push({ tipo: 'Entrada', data: compra, tag: b.tag, descricao: b.descricao, grupo: b.grupo, valor: b.valorCompra, origem: b.origem, id: b.id });
    }
    if (b.baixa && baixadoNoPeriodo) {
      const naBaixa = valorAtualDepreciado(b.dep(b.baixa.data)) ?? undefined;
      const venda = b.baixa.destino === 'venda' ? Number(b.baixa.valorVenda) || 0 : undefined;
      movimento.push({
        tipo: 'Baixa',
        data: b.baixa.data,
        tag: b.tag,
        descricao: b.descricao,
        grupo: b.grupo,
        valor: b.valorCompra,
        motivo: `${ROTULO_MOTIVO_BAIXA[b.baixa.motivo]} · ${ROTULO_DESTINO_BAIXA[b.baixa.destino]}`,
        valorContabil: naBaixa,
        venda,
        ganhoPerda: naBaixa === undefined ? undefined : centavos((venda || 0) - naBaixa),
        origem: b.origem,
        id: b.id,
      });
    }
    if (!baixadoNoPeriodo && (b.semNf || !compra)) {
      const falta = [b.semNf ? 'Sem nota fiscal' : '', !compra ? 'Sem data da compra' : ''].filter(Boolean).join(' e ');
      pendencias.push({ tag: b.tag, descricao: b.descricao, grupo: b.grupo, falta, origem: b.origem, id: b.id });
    }
  }

  const resumo = [...grupos.values()].sort((a, b) => a.ordem - b.ordem || a.grupo.localeCompare(b.grupo)).map(({ ordem: _ordem, ...r }) => r);
  const total: ResumoGrupo = resumo.reduce(
    (t, r) => ({
      grupo: 'Total',
      quantidade: t.quantidade + r.quantidade,
      valorCompra: centavos(t.valorCompra + r.valorCompra),
      depreciacaoPeriodo: centavos(t.depreciacaoPeriodo + r.depreciacaoPeriodo),
      depreciacaoBaixadosPeriodo: centavos(t.depreciacaoBaixadosPeriodo + r.depreciacaoBaixadosPeriodo),
      acumulada: centavos(t.acumulada + r.acumulada),
      valorContabil: centavos(t.valorContabil + r.valorContabil),
    }),
    { grupo: 'Total', quantidade: 0, valorCompra: 0, depreciacaoPeriodo: 0, depreciacaoBaixadosPeriodo: 0, acumulada: 0, valorContabil: 0 }
  );
  movimento.sort((a, b) => a.data.localeCompare(b.data) || a.tag.localeCompare(b.tag));
  pendencias.sort((a, b) => a.grupo.localeCompare(b.grupo) || a.tag.localeCompare(b.tag));
  return { resumo, total, movimento, pendencias };
}
