// =============================================================================
// Fase 8 · Contratos: vigência, cobertura dos ativos e itens cobertos.
// Datas sempre como 'AAAA-MM-DD' locais (comparação de texto já ordena certo).
// =============================================================================
import type {
  Asset,
  Contrato,
  ItemContrato,
  LinhaTelefonica,
  PeriodicidadeContrato,
  SoftwareLicense,
  TipoContrato,
} from '../types/index.ts';
import { diasAte, getWarrantyStatus, isoLocal, type WarrantyStatus } from './formatters.ts';

/** Antecedência do alerta "contrato vence em N dias" */
export const DIAS_ALERTA_CONTRATO = 60;

export const ROTULO_TIPO_CONTRATO: Record<TipoContrato, string> = {
  suporte: 'Suporte',
  garantia_estendida: 'Garantia estendida',
  manutencao: 'Manutenção',
  locacao: 'Locação',
  licenciamento: 'Licenciamento',
  internet: 'Internet / link',
  telefonia_movel: 'Telefonia móvel',
  telefonia_fixa: 'Telefonia fixa / PABX',
  nuvem: 'Nuvem / consumo',
  dominio: 'Domínio e certificado',
  outro: 'Outro',
};

export const ROTULO_PERIODICIDADE: Record<PeriodicidadeContrato, string> = {
  mensal: 'Mensal',
  anual: 'Anual',
  unico: 'Pagamento único',
};

/** Tipos de contrato que estendem a garantia do equipamento */
export const TIPOS_QUE_COBREM: TipoContrato[] = ['suporte', 'garantia_estendida'];

export type SituacaoContrato = 'vigente' | 'vencendo' | 'encerrado' | 'a_iniciar';

/** Situação do contrato hoje e dias até o fim (quando há fim) */
export function situacaoContrato(
  c: Pick<Contrato, 'inicio' | 'fim' | 'status'>,
  agora: Date = new Date()
): { situacao: SituacaoContrato; dias?: number } {
  if (c.status === 'encerrado') return { situacao: 'encerrado' };
  const dias = c.fim ? diasAte(c.fim, agora) : undefined;
  if (dias !== undefined && dias < 0) return { situacao: 'encerrado', dias };
  // Contrato que ainda não começou é "a iniciar", mesmo que termine logo
  if (c.inicio > isoLocal(agora)) return { situacao: 'a_iniciar', dias };
  if (dias !== undefined && dias <= DIAS_ALERTA_CONTRATO) return { situacao: 'vencendo', dias };
  return { situacao: 'vigente', dias };
}

/**
 * Esteve em vigor em algum dia do período (datas ISO). Um contrato encerrado conta até a
 * data do encerramento: some só dos meses depois dele, não do histórico.
 */
export function contratoEmVigorNoPeriodo(
  c: Pick<Contrato, 'inicio' | 'fim' | 'status' | 'encerradoEm'>,
  de: string,
  ate: string
): boolean {
  if (c.inicio > ate) return false;
  if (c.fim && c.fim < de) return false;
  if (c.status === 'encerrado') return !!c.encerradoEm && c.encerradoEm.slice(0, 10) >= de;
  return true;
}

/** Em vigor hoje: já começou e não terminou */
export function contratoVigente(c: Pick<Contrato, 'inicio' | 'fim' | 'status'>, agora: Date = new Date()): boolean {
  if (c.status === 'encerrado') return false;
  const hoje = isoLocal(agora);
  return c.inicio <= hoje && (!c.fim || c.fim >= hoje);
}

export type FiltroContrato = 'vigentes' | 'vencendo' | 'encerrados' | 'todos';

/**
 * Filtro da lista de contratos (Lote 1, decisão 8): "Vigentes" é só quem já
 * começou e não terminou (inclui quem vence em até 60 dias); contrato futuro
 * é programado ("a iniciar") e só aparece em "Todos".
 */
export function contratoNoFiltro(
  c: Pick<Contrato, 'inicio' | 'fim' | 'status'>,
  filtro: FiltroContrato,
  agora: Date = new Date()
): boolean {
  if (filtro === 'todos') return true;
  if (filtro === 'vigentes') return contratoVigente(c, agora);
  const { situacao } = situacaoContrato(c, agora);
  return filtro === 'vencendo' ? situacao === 'vencendo' : situacao === 'encerrado';
}

/** Número do contrato para comparar: sem espaços das pontas e sem caixa */
export const normalizarNumeroContrato = (numero?: string | null): string => (numero || '').trim().toLowerCase();

/**
 * Outro contrato da empresa com o mesmo número (Lote 1, decisão 8: código
 * único por empresa, seja qual for o fornecedor). Sem número, não há conflito.
 * A mesma regra vale no banco (índice único em empresa_id + número normalizado).
 */
export function contratoComMesmoNumero<T extends Pick<Contrato, 'id' | 'numero'>>(
  numero: string | undefined,
  contratos: T[],
  excetoId?: string
): T | undefined {
  const alvo = normalizarNumeroContrato(numero);
  if (!alvo) return undefined;
  return contratos.find((c) => c.id !== excetoId && normalizarNumeroContrato(c.numero) === alvo);
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * Próximo reajuste (AAAA-MM-01): o mês de reajuste deste ano, ou do ano que
 * vem se ele já passou. Não há reajuste antes do início nem depois do fim
 * do contrato. Sem mês de reajuste cadastrado, undefined.
 */
export function proximoReajuste(
  c: Pick<Contrato, 'inicio' | 'fim' | 'reajusteMes'>,
  agora: Date = new Date()
): string | undefined {
  const mes = c.reajusteMes;
  if (!mes || mes < 1 || mes > 12) return undefined;
  const mesAtual = agora.getFullYear() * 12 + agora.getMonth();
  let candidato = agora.getFullYear() * 12 + (mes - 1);
  if (candidato < mesAtual) candidato += 12;
  // Contrato que ainda vai começar: o primeiro reajuste é depois do início
  const [anoIni, mesIni] = c.inicio.split('-').map(Number);
  while (candidato <= anoIni * 12 + (mesIni - 1) && c.inicio > isoLocal(agora)) candidato += 12;
  const iso = `${Math.floor(candidato / 12)}-${String((candidato % 12) + 1).padStart(2, '0')}-01`;
  if (c.fim && iso > c.fim) return undefined;
  return iso;
}

/** Ex.: "IPCA · jan/2027"; sem índice, só "jan/2027"; sem reajuste, '' */
export function rotuloProximoReajuste(
  c: Pick<Contrato, 'inicio' | 'fim' | 'reajusteMes' | 'reajusteIndice'>,
  agora: Date = new Date()
): string {
  const prox = proximoReajuste(c, agora);
  if (!prox) return '';
  const quando = `${MESES_CURTOS[Number(prox.slice(5, 7)) - 1]}/${prox.slice(0, 4)}`;
  return c.reajusteIndice ? `${c.reajusteIndice} · ${quando}` : quando;
}

export const ROTULO_SITUACAO_CONTRATO: Record<SituacaoContrato, string> = {
  vigente: 'Vigente',
  vencendo: 'Vencendo',
  a_iniciar: 'Programado (a iniciar)',
  encerrado: 'Encerrado',
};

/**
 * Tabela de contratos para imprimir e exportar (CSV/Excel): uma fonte só.
 * `formatarValor` deixa o valor como número na exportação e como moeda na
 * impressão. Datas em AAAA-MM-DD na exportação; quem imprime formata antes.
 */
export function tabelaContratos(
  contratos: Contrato[],
  nomeFornecedor: (fornecedorId: string) => string,
  opcoes: { formatarData?: (iso: string) => string; formatarValor?: (valor: number) => string | number; agora?: Date } = {}
): { cabecalho: string[]; linhas: (string | number)[][] } {
  const data = opcoes.formatarData ?? ((iso: string) => iso);
  const valor = opcoes.formatarValor ?? ((v: number) => v);
  return {
    cabecalho: ['Número', 'Contrato', 'Fornecedor', 'Tipo', 'Início', 'Fim', 'Situação', 'Itens cobertos', 'Valor', 'Periodicidade', 'Próximo reajuste'],
    linhas: contratos.map((c) => [
      c.numero || '',
      c.descricao,
      nomeFornecedor(c.fornecedorId),
      ROTULO_TIPO_CONTRATO[c.tipo],
      data(c.inicio),
      c.fim ? data(c.fim) : 'Sem data',
      ROTULO_SITUACAO_CONTRATO[situacaoContrato(c, opcoes.agora).situacao],
      c.itens.length,
      valor(c.valor),
      ROTULO_PERIODICIDADE[c.periodicidade],
      rotuloProximoReajuste(c, opcoes.agora),
    ]),
  };
}

/**
 * Contratos vigentes de suporte ou garantia estendida que cobrem o ativo, do
 * fim mais distante para o mais próximo. Contrato sem data de fim não entra:
 * sem data não há como estender a garantia (o formulário exige o fim nesses tipos).
 */
export function contratosQueCobrem(ativoId: string, contratos: Contrato[], agora: Date = new Date()): Contrato[] {
  return contratos
    .filter(
      (c) =>
        Boolean(c.fim) &&
        TIPOS_QUE_COBREM.includes(c.tipo) &&
        contratoVigente(c, agora) &&
        c.itens.some((i) => i.ativoId === ativoId)
    )
    .sort((a, b) => (b.fim as string).localeCompare(a.fim as string));
}

/**
 * Contratos vigentes de qualquer tipo (suporte, manutenção, locação...) que têm
 * o ativo entre os itens: as opções de "contrato que cobre" numa manutenção.
 */
export function contratosVigentesDoAtivo(ativoId: string, contratos: Contrato[], agora: Date = new Date()): Contrato[] {
  return contratos.filter((c) => contratoVigente(c, agora) && c.itens.some((i) => i.ativoId === ativoId));
}

/** Fim da cobertura: a data maior entre a garantia de fábrica e os contratos que cobrem o ativo */
export function fimCoberturaEfetiva(
  asset: Pick<Asset, 'id' | 'fiscal'>,
  contratos: Contrato[],
  agora: Date = new Date()
): string | undefined {
  const fabrica = asset.fiscal?.dataGarantia || undefined;
  const contrato = contratosQueCobrem(asset.id, contratos, agora)[0]?.fim;
  if (!contrato) return fabrica;
  if (!fabrica) return contrato;
  return contrato > fabrica ? contrato : fabrica;
}

/** Situação da garantia considerando a cobertura dos contratos (alertas, filtros e selos) */
export function garantiaEfetiva(
  asset: Pick<Asset, 'id' | 'fiscal'>,
  contratos: Contrato[],
  agora: Date = new Date()
): WarrantyStatus & { fim?: string } {
  const fim = fimCoberturaEfetiva(asset, contratos, agora);
  return { ...getWarrantyStatus(fim, agora), fim };
}

const chaveItem = (i: ItemContrato) => (i.ativoId ? `a:${i.ativoId}` : `l:${i.licencaId}`);

/** O que entrou e o que saiu da lista de itens cobertos (para gravar só a diferença) */
export function diferencaItens(antes: ItemContrato[], depois: ItemContrato[]) {
  const chavesAntes = new Set(antes.map(chaveItem));
  const chavesDepois = new Set(depois.map(chaveItem));
  return {
    novos: depois.filter((i) => !chavesAntes.has(chaveItem(i))),
    removidos: antes.filter((i) => !chavesDepois.has(chaveItem(i))),
  };
}

const contar = (n: number, um: string, varios: string) => (n ? `${n} ${n === 1 ? um : varios}` : '');
const juntar = (partes: string[], vazio: string) => partes.filter(Boolean).join(' · ') || vazio;

/** Ex.: "20 ativos · 1 licença" */
export function resumoItens(itens: ItemContrato[]): string {
  const ativos = itens.filter((i) => i.ativoId).length;
  return juntar([contar(ativos, 'ativo', 'ativos'), contar(itens.length - ativos, 'licença', 'licenças')], 'Nenhum item');
}

export interface VinculosFornecedor {
  contratos: number;
  ativos: number;
  licencas: number;
  /** Linhas telefônicas dos contratos do fornecedor */
  linhas?: number;
}

/** Quantos contratos, ativos e licenças usam o fornecedor (com vínculo, só dá para desativar) */
export function vinculosDoFornecedor(
  fornecedorId: string,
  dados: {
    contratos: (Pick<Contrato, 'fornecedorId'> & { id?: string })[];
    ativos: Pick<Asset, 'fornecedorId'>[];
    licencas: Pick<SoftwareLicense, 'fornecedorId'>[];
    /** Linhas telefônicas (o fornecedor vem pelo contrato da linha) */
    linhas?: Pick<LinhaTelefonica, 'contratoId' | 'status'>[];
  }
): VinculosFornecedor {
  const doFornecedor = (x: { fornecedorId?: string }) => x.fornecedorId === fornecedorId;
  const contratosDoFornecedor = new Set(dados.contratos.filter(doFornecedor).map((c) => c.id ?? ''));
  return {
    contratos: dados.contratos.filter(doFornecedor).length,
    ativos: dados.ativos.filter(doFornecedor).length,
    licencas: dados.licencas.filter(doFornecedor).length,
    linhas: (dados.linhas ?? []).filter((l) => l.status !== 'cancelada' && l.contratoId && contratosDoFornecedor.has(l.contratoId)).length,
  };
}

/** Ex.: "2 contratos · 5 ativos · 1 licença" */
export const resumoVinculos = (v: VinculosFornecedor) =>
  juntar(
    [contar(v.contratos, 'contrato', 'contratos'), contar(v.ativos, 'ativo', 'ativos'), contar(v.licencas, 'licença', 'licenças'), contar(v.linhas ?? 0, 'linha', 'linhas')],
    'Nenhum vínculo'
  );

export const temVinculos = (v: VinculosFornecedor) => v.contratos + v.ativos + v.licencas + (v.linhas ?? 0) > 0;

/** Último dia do mês de uma competência "AAAA-MM-01" */
export const fimDoMes = (competencia: string) => {
  const [a, m] = competencia.split('-').map(Number);
  return isoLocal(new Date(a, m, 0));
};

/**
 * Lote 1 (L2): contrato de licenciamento que paga a licença — vigente na competência
 * informada (ou hoje). Mesma regra do banco: com ele, a licença não tem fatura própria.
 */
/** Contrato vigente (qualquer tipo) com item ligado à licença: ela é faturada nele. */
export function contratoQueCobreLicenca(
  licencaId: string,
  contratos: Contrato[],
  agora: Date = new Date()
): Contrato | undefined {
  return contratos.find((c) => contratoVigente(c, agora) && c.itens.some((i) => i.licencaId === licencaId));
}

export function contratoQuePagaLicenca(
  licencaId: string,
  contratos: Contrato[],
  competencia?: string,
  agora: Date = new Date()
): Contrato | undefined {
  return contratos.find((c) => {
    if (c.tipo !== 'licenciamento' || !c.itens.some((i) => i.licencaId === licencaId)) return false;
    if (!competencia) return contratoVigente(c, agora);
    return contratoEmVigorNoPeriodo(c, competencia, fimDoMes(competencia));
  });
}

/** Nome curto do contrato: número e descrição (ex.: "#CT-88 · Dell ProSupport") */
export const nomeContrato = (c: Pick<Contrato, 'numero' | 'descricao'>) =>
  c.numero ? `${c.numero} · ${c.descricao}` : c.descricao;

/**
 * Garantia vencendo/vencida: uma regra só no Início (resumo e Agenda).
 * Só conta equipamento em uso — com uma pessoa ou de uso geral em operação;
 * equipamento em estoque, em manutenção ou baixado não vira pendência de garantia.
 * "Vencendo" é a janela do alerta (DIAS_ALERTA_GARANTIA dias, ver formatters.ts).
 */
export const contaParaGarantia = (a: Pick<Asset, 'status' | 'usoGeral'>): boolean =>
  a.status === 'em_uso' || (!!a.usoGeral && a.status !== 'descartado' && a.status !== 'disponivel' && a.status !== 'manutencao');

type AtivoGarantia = Pick<Asset, 'id' | 'status' | 'usoGeral'> & { fiscal?: { dataGarantia?: string } };

export const garantiaVencendo = (a: AtivoGarantia, contratos: Contrato[], agora: Date = new Date()): boolean =>
  contaParaGarantia(a) && garantiaEfetiva(a as Pick<Asset, 'id' | 'fiscal'>, contratos, agora).status === 'expirando';

export const garantiaVencidaEmUso = (a: AtivoGarantia, contratos: Contrato[], agora: Date = new Date()): boolean =>
  contaParaGarantia(a) && garantiaEfetiva(a as Pick<Asset, 'id' | 'fiscal'>, contratos, agora).status === 'expirada';
