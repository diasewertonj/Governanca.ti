/**
 * Exportar inventário: equipamentos, acessórios do estoque, softwares e linhas, com as
 * colunas escolhidas (Básico, Financeiro, Completo ou avulsas). Uma aba por tipo no Excel.
 * Fora da T.I. (admin/suporte) as colunas financeiras saem vazias.
 */
import type { Asset, Contrato, Department, Employee, ItemEstoque, LinhaTelefonica, SoftwareLicense, VidaUtil } from '../types/index.ts';
import { rotuloCategoria } from './categoriasAtivo.ts';
import { CHAVE, CHAVE_CONSERVACAO, CHAVE_PATRIMONIO_ANTIGO, resumoEspecificacoes } from './especificacoes.ts';
import { linkNotaDrive, numeroFiscal } from './ativoFiscal.ts';
import { formatarCnpj } from './mascaras.ts';
import { garantiaEfetiva } from './contratos.ts';
import { fonteCustoLicenca } from './financeiro.ts';
import { depreciacao, grupoDoAtivo, ROTULO_GRUPO_DEPRECIACAO, somarValorAtual, valorAtualDepreciado } from './patrimonio.ts';
import { naturezaDoAtivo } from './gestaoFinanceira.ts';
import { licencaAtiva } from './licencas.ts';
import { ROTULO_STATUS_ATIVO, rotuloSituacao } from './usoGeral.ts';

export { ROTULO_STATUS_ATIVO };

export type TipoInventario = 'equipamentos' | 'acessorios' | 'softwares' | 'linhas';
export type NivelColuna = 'basico' | 'financeiro' | 'completo';

export const ROTULO_TIPO_INVENTARIO: Record<TipoInventario, string> = {
  equipamentos: 'Equipamentos',
  acessorios: 'Acessórios em estoque',
  softwares: 'Softwares e assinaturas',
  linhas: 'Linhas e celulares',
};

export interface Contexto {
  pessoas: Employee[];
  areas: Department[];
  contratos: Contrato[];
  /** Para dividir o contrato pelos assentos de cada software */
  licencas?: SoftwareLicense[];
  vida?: VidaUtil;
  limite: number;
  /** false = colunas financeiras vazias */
  veValores: boolean;
  agora?: Date;
}

type Valor = string | number | undefined;
export interface Coluna<T> {
  chave: string;
  rotulo: string;
  nivel: NivelColuna;
  financeira?: boolean;
  valor: (item: T, c: Contexto) => Valor;
}

const nomePessoa = (c: Contexto, id?: string) => (id ? c.pessoas.find((p) => p.id === id)?.nome || '' : '');
const nomeArea = (c: Contexto, id?: string) => (id ? c.areas.find((a) => a.id === id)?.nome || '' : '');
const dia = (d?: string) => (d ? d.slice(0, 10) : '');
const n = (v: unknown) => (Number(v) > 0 ? Number(v) : undefined);

export const COLUNAS_EQUIPAMENTO: Coluna<Asset>[] = [
  { chave: 'tag', rotulo: 'Patrimônio', nivel: 'basico', valor: (a) => a.tag },
  { chave: 'nome', rotulo: 'Nome', nivel: 'basico', valor: (a) => a.nome },
  { chave: 'maquina', rotulo: 'Nome da máquina', nivel: 'basico', valor: (a) => a.customFields?.[CHAVE.nomeMaquina] || '' },
  { chave: 'categoria', rotulo: 'Categoria', nivel: 'basico', valor: (a) => rotuloCategoria(a.categoria) },
  { chave: 'tipo', rotulo: 'Tipo', nivel: 'basico', valor: (a) => a.customFields?.[CHAVE.tipo] || '' },
  { chave: 'marca', rotulo: 'Marca e modelo', nivel: 'basico', valor: (a) => [a.marca, a.modelo].filter(Boolean).join(' ') },
  { chave: 'serie', rotulo: 'Número de série', nivel: 'basico', valor: (a) => a.serialNumber },
  { chave: 'status', rotulo: 'Situação', nivel: 'basico', valor: (a) => rotuloSituacao(a) },
  { chave: 'conservacao', rotulo: 'Estado de conservação', nivel: 'basico', valor: (a) => a.customFields?.[CHAVE_CONSERVACAO] || '' },
  { chave: 'patrimonioAntigo', rotulo: 'Patrimônio antigo', nivel: 'completo', valor: (a) => a.customFields?.[CHAVE_PATRIMONIO_ANTIGO] || '' },
  // 07/12: uso geral (sala, rack, recepção) não fica com pessoa: sai "Uso geral · local"
  { chave: 'pessoa', rotulo: 'Com quem está', nivel: 'basico', valor: (a, c) => (a.usoGeral ? ['Uso geral', a.localizacaoFisica].filter(Boolean).join(' · ') : nomePessoa(c, a.custodianteId)) },
  { chave: 'area', rotulo: 'Setor', nivel: 'basico', valor: (a, c) => nomeArea(c, a.setorId) },
  { chave: 'compra', rotulo: 'Data de compra', nivel: 'financeiro', valor: (a) => dia(a.fiscal?.dataAquisicao) },
  { chave: 'valor', rotulo: 'Valor de compra (R$)', nivel: 'financeiro', financeira: true, valor: (a) => n(a.fiscal?.valorCompra) },
  { chave: 'fornecedor', rotulo: 'Fornecedor', nivel: 'financeiro', valor: (a) => a.fiscal?.fornecedor || '' },
  { chave: 'nf', rotulo: 'Nota fiscal', nivel: 'financeiro', valor: (a) => a.fiscal?.numeroNF || '' },
  // 17/12 (planilha ONKOS): dados da nota
  { chave: 'serieNf', rotulo: 'Série da NF', nivel: 'financeiro', valor: (a) => a.fiscal?.serieNF || '' },
  { chave: 'emissaoNf', rotulo: 'Emissão da NF', nivel: 'financeiro', valor: (a) => dia(a.fiscal?.dataEmissaoNF) },
  { chave: 'cnpjFornecedor', rotulo: 'CNPJ do fornecedor', nivel: 'financeiro', valor: (a) => (a.fiscal?.cnpjFornecedor ? formatarCnpj(a.fiscal.cnpjFornecedor) : '') },
  { chave: 'ipi', rotulo: 'IPI (R$)', nivel: 'financeiro', financeira: true, valor: (a) => n(numeroFiscal(a.fiscal?.ipi)) },
  { chave: 'natureza', rotulo: 'CAPEX ou OPEX', nivel: 'financeiro', financeira: true, valor: (a, c) => naturezaDoAtivo(a, c.limite).toUpperCase() },
  { chave: 'grupo', rotulo: 'Grupo de depreciação', nivel: 'financeiro', valor: (a) => ROTULO_GRUPO_DEPRECIACAO[grupoDoAtivo(a)] },
  // Sem valor/data de compra a depreciação não é calculável: sai vazio, nunca o custo de compra repetido
  { chave: 'depAcum', rotulo: 'Depreciação acumulada (R$)', nivel: 'financeiro', financeira: true, valor: (a, c) => { const d = depreciacao(a, c.vida, c.agora); return d.semDados ? undefined : d.acumulada; } },
  { chave: 'valorAtual', rotulo: 'Valor atual (R$)', nivel: 'financeiro', financeira: true, valor: (a, c) => valorAtualDepreciado(depreciacao(a, c.vida, c.agora)) ?? undefined },
  { chave: 'garantia', rotulo: 'Garantia até', nivel: 'completo', valor: (a, c) => dia(garantiaEfetiva(a, c.contratos, c.agora).fim || a.fiscal?.dataGarantia) },
  { chave: 'local', rotulo: 'Localização', nivel: 'completo', valor: (a) => a.localizacaoFisica },
  { chave: 'so', rotulo: 'Sistema operacional', nivel: 'completo', valor: (a) => a.sistemaOperacional || '' },
  // 07/12: especificações do tipo (portas, PoE, IP, lumens, toner...) numa coluna só
  { chave: 'espec', rotulo: 'Especificações', nivel: 'completo', valor: (a) => resumoEspecificacoes(a.customFields).filter((e) => e.rotulo !== 'Tipo').map((e) => `${e.rotulo}: ${e.valor}`).join(' · ') },
  { chave: 'linkNf', rotulo: 'Link da nota fiscal', nivel: 'completo', valor: (a) => linkNotaDrive(a.fiscal?.arquivoNFDrive) || '' },
  { chave: 'obs', rotulo: 'Observações', nivel: 'completo', valor: (a) => a.observacoes || '' },
];

export const COLUNAS_ACESSORIO: Coluna<ItemEstoque>[] = [
  { chave: 'nome', rotulo: 'Item', nivel: 'basico', valor: (i) => i.nome },
  { chave: 'marca', rotulo: 'Marca e modelo', nivel: 'basico', valor: (i) => [i.marca, i.modelo].filter(Boolean).join(' ') },
  { chave: 'quantidade', rotulo: 'Quantidade', nivel: 'basico', valor: (i) => i.quantidade },
  { chave: 'minimo', rotulo: 'Mínimo', nivel: 'basico', valor: (i) => i.minimo },
  { chave: 'status', rotulo: 'Situação', nivel: 'basico', valor: (i) => (i.ativo ? 'Ativo' : 'Desativado') },
  { chave: 'unitario', rotulo: 'Custo unitário (R$)', nivel: 'financeiro', financeira: true, valor: (i) => n(i.valorUnitario) },
  { chave: 'total', rotulo: 'Custo total (R$)', nivel: 'financeiro', financeira: true, valor: (i) => (n(i.valorUnitario) ? Math.round(i.quantidade * Number(i.valorUnitario) * 100) / 100 : undefined) },
  { chave: 'local', rotulo: 'Localização', nivel: 'completo', valor: (i) => i.localizacao || '' },
  { chave: 'obs', rotulo: 'Observações', nivel: 'completo', valor: (i) => i.observacoes || '' },
];

export const COLUNAS_SOFTWARE: Coluna<SoftwareLicense>[] = [
  { chave: 'nome', rotulo: 'Software', nivel: 'basico', valor: (l) => l.nome },
  { chave: 'fornecedor', rotulo: 'Fornecedor', nivel: 'basico', valor: (l) => l.fornecedor || '' },
  { chave: 'status', rotulo: 'Situação', nivel: 'basico', valor: (l) => (licencaAtiva(l) ? 'Ativa' : 'Inativa') },
  { chave: 'assentos', rotulo: 'Assentos', nivel: 'basico', valor: (l) => l.assentosTotais },
  { chave: 'emUso', rotulo: 'Em uso', nivel: 'basico', valor: (l) => l.assentosAlocados },
  { chave: 'mensal', rotulo: 'Custo mensal (R$)', nivel: 'financeiro', financeira: true, valor: (l, c) => fonteCustoLicenca(l, c.contratos, c.agora, c.licencas).mensalDaLicenca || undefined },
  { chave: 'anual', rotulo: 'Custo anual (R$)', nivel: 'financeiro', financeira: true, valor: (l, c) => fonteCustoLicenca(l, c.contratos, c.agora, c.licencas).mensalDaLicenca * 12 || undefined },
  { chave: 'forma', rotulo: 'Cobrança', nivel: 'financeiro', valor: (l, c) => fonteCustoLicenca(l, c.contratos, c.agora).origem },
  { chave: 'renovacao', rotulo: 'Renovação', nivel: 'financeiro', valor: (l, c) => dia(fonteCustoLicenca(l, c.contratos, c.agora).renovacao) },
  { chave: 'contrato', rotulo: 'Contrato ou chave', nivel: 'completo', valor: (l) => l.chaveContrato || '' },
];

export const COLUNAS_LINHA: Coluna<LinhaTelefonica>[] = [
  { chave: 'numero', rotulo: 'Número', nivel: 'basico', valor: (l) => l.numero },
  { chave: 'tipo', rotulo: 'Tipo', nivel: 'basico', valor: (l) => (l.tipo === 'movel' ? 'Móvel' : 'Fixa') },
  { chave: 'status', rotulo: 'Situação', nivel: 'basico', valor: (l) => ({ ativa: 'Ativa', suspensa: 'Suspensa', cancelada: 'Cancelada' })[l.status] },
  { chave: 'pessoa', rotulo: 'Com quem está', nivel: 'basico', valor: (l, c) => nomePessoa(c, l.colaboradorId) },
  { chave: 'plano', rotulo: 'Plano', nivel: 'basico', valor: (l) => l.plano || '' },
  { chave: 'mensal', rotulo: 'Custo mensal (R$)', nivel: 'financeiro', financeira: true, valor: (l) => n(l.valorMensal) },
  { chave: 'centro', rotulo: 'Centro de custo', nivel: 'financeiro', valor: (l) => l.centroCusto || '' },
  { chave: 'chip', rotulo: 'Chip', nivel: 'completo', valor: (l) => l.chip || '' },
  { chave: 'franquia', rotulo: 'Franquia', nivel: 'completo', valor: (l) => l.franquia || '' },
];

export const COLUNAS_POR_TIPO = {
  equipamentos: COLUNAS_EQUIPAMENTO,
  acessorios: COLUNAS_ACESSORIO,
  softwares: COLUNAS_SOFTWARE,
  linhas: COLUNAS_LINHA,
} as const;

const ORDEM_NIVEL: NivelColuna[] = ['basico', 'financeiro', 'completo'];
/** Colunas de um nível: o nível e os anteriores */
export function colunasDoNivel<T>(cols: Coluna<T>[], nivel: NivelColuna): string[] {
  const ate = ORDEM_NIVEL.indexOf(nivel);
  return cols.filter((c) => ORDEM_NIVEL.indexOf(c.nivel) <= ate).map((c) => c.chave);
}

/** Cabeçalho e linhas de uma aba, só com as colunas escolhidas */
export function montarAba<T>(cols: Coluna<T>[], escolhidas: string[], itens: T[], c: Contexto) {
  const usadas = cols.filter((col) => escolhidas.includes(col.chave));
  return {
    cabecalho: usadas.map((col) => col.rotulo),
    linhas: itens.map((it) => usadas.map((col) => (col.financeira && !c.veValores ? '' : col.valor(it, c)))),
  };
}

/**
 * Totais para a faixa da lista: quantidade, custo de compra e valor atual depreciado.
 * Quem não tem valor ou data de compra (semDados) fica fora do valor atual — antes
 * entrava pelo custo de compra e o "valor atual" parecia igual ao custo.
 */
export function totaisEquipamentos(lista: Asset[], vida?: VidaUtil, agora: Date = new Date()) {
  let custo = 0;
  for (const a of lista) custo += Number(a.fiscal?.valorCompra) || 0;
  const soma = somarValorAtual(lista.map((a) => depreciacao(a, vida, agora)));
  return { qtd: lista.length, custo: Math.round(custo * 100) / 100, atual: soma.total, semValor: soma.semValor, semDados: soma.semDados, semData: soma.semData, aquisicoesRecentes: soma.aquisicoesRecentes };
}
