import type { SupabaseClient } from '@supabase/supabase-js';
import type { DadosDesfazer } from '../utils/reversao.ts';
import { supabase } from './supabase.ts';
import { empresaDaTela } from './empresaDaTela.ts';
import { diaLocal, isoLocal } from '../utils/formatters.ts';
import { lerTudo, MAX_PAGINAS, TAMANHO_PAGINA } from './lerTudo.ts';
import type { Json, Tables, TablesInsert } from '../types/database.types.ts';
import {
  AnexoAtivo,
  Asset,
  BaixaAtivo,
  CategoriaAnexoAtivo,
  DadosBaixa,
  DadosEncerramentoManutencao,
  DadosManutencao,
  DestinoBaixa,
  Manutencao,
  MotivoBaixa,
  StatusManutencao,
  TipoManutencao,
  AssetCategory,
  AssetStatus,
  CatalogoItem,
  ColaboradorRecurso,
  CompanySettings,
  GrupoDepreciacao,
  CondicaoItem,
  Contrato,
  DestinoRecurso,
  Fatura,
  Fornecedor,
  ItemContrato,
  Lembrete,
  PeriodicidadeContrato,
  DadosPagamento,
  Moeda,
  FormaPagamento,
  FormaCobranca,
  CategoriaDespesa,
  Unidade,
  AnexoContrato,
  TipoAnexoContrato,
  LinhaTelefonica,
  AtribuicaoLinha,
  ItemEstoque,
  TipoAcessorio,
  MovimentoEstoque,
  TipoMovimentoEstoque,
  EventoCadastro,
  StatusFatura,
  TipoContrato,
  ProcessoEvento,
  ResolucaoChamado,
  ProcessoItem,
  ProcessoItemRascunho,
  StatusItemProcesso,
  StatusRecurso,
  TipoCatalogo,
  TipoItemProcesso,
  CustodyHistoryEntry,
  CustomFieldDefinition,
  Department,
  Employee,
  EmployeeStatus,
  TipoVinculo,
  PadraoEmail,
  FiscalData,
  ItemTermo,
  ModeloDocumento,
  OffboardingData,
  OnboardingData,
  ResponsibilityTerm,
  SoftwareLicense,
  EventoLicenca,
  AtribuicaoLicenca,
  Ticket,
  TicketAttachment,
  TicketMessage,
  TicketPriority,
  TicketStatus,
  TicketType,
  UserRole,
  AguardandoMotivo,
  CausaChamado,
  DadosResolucao,
  EventoChamado,
  MotivoCancelamento,
  TipoSolucao,
} from '../types/index.ts';

// Fase 4: os mapeadores são tipados pelo banco real (database.types.ts, gerado
// pelo Supabase). Coluna escrita errada vira erro de compilação. Os helpers
// genéricos de UPDATE/DELETE usam o cliente sem tipo, pois recebem a tabela
// como parâmetro.
const bd = () => supabase as unknown as SupabaseClient;
// NonNullable: o gerador marca colunas jsonb NOT NULL assim; o valor passado nunca é null.
const json = (v: unknown) => v as NonNullable<Json>;

/**
 * SERVIÇO DE PERSISTÊNCIA EM BANCO SUPABASE POSTGRESQL
 *
 * Fase 2 (CRIT-04 / ALTO-04 / ALTO-05):
 * - toda gravação verifica o `error` do Supabase e lança DbError;
 * - criação usa INSERT (nunca sobrescreve outro registro);
 * - edição usa UPDATE só com os campos que mudaram, e confirma que 1 linha
 *   foi afetada (a RLS recusa em silêncio, devolvendo 0 linhas);
 * - códigos de chamado/termo são gerados pelo banco e devolvidos aqui.
 * Sem Supabase (modo demonstração) as funções não fazem nada.
 */

type Linha = Record<string, unknown>;

export class DbError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'DbError';
    this.code = code;
  }
}

function lancar(error: { message: string; code?: string }): never {
  throw new DbError(error.message, error.code);
}

async function checar<T>(op: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await op;
  if (error) lancar(error);
  return data;
}

/** Meu perfil: a própria pessoa grava telefone/ramal e foto (função do banco, só a própria linha) */
export async function atualizarMeuContatoDb(telefone: string, foto: string): Promise<void> {
  if (!supabase) return;
  await checar(supabase.rpc('atualizar_meu_contato', { p_telefone: telefone, p_foto: foto }));
}

/** Só as colunas cujo valor mudou (compara por JSON; null e undefined são iguais) */
export function camposAlterados(antes: Linha, depois: Linha): Linha {
  const diff: Linha = {};
  Object.keys(depois).forEach((k) => {
    if (JSON.stringify(antes[k] ?? null) !== JSON.stringify(depois[k] ?? null)) diff[k] = depois[k];
  });
  return diff;
}

const SEM_PERMISSAO = 'Sem permissão para alterar este registro, ou ele não existe mais.';

/** Quantos chamados ENCERRADOS recentes são carregados (os abertos vêm todos; os mais antigos ficam no banco) */
export const LIMITE_CHAMADOS = 500;

/**
 * Coluna que só vai na linha quando preenchida: se existia antes e a pessoa limpou,
 * manda o valor vazio. Sem isto a tela mostrava apagado e o banco guardava o antigo.
 */
export function camposLimpos(antes: Linha, depois: Linha, vazio: Linha): Linha {
  return Object.fromEntries(Object.entries(vazio).filter(([k]) => k in antes && !(k in depois)));
}

async function atualizar(tabela: string, id: string, campos: Linha, chave = 'id') {
  if (!supabase || Object.keys(campos).length === 0) return;
  const data = await checar(bd().from(tabela).update(campos).eq(chave, id).select(chave));
  if (!data || (data as unknown[]).length === 0) throw new DbError(SEM_PERMISSAO, '42501');
}

async function excluir(tabela: string, id: string, chave = 'id') {
  if (!supabase) return;
  const data = await checar(bd().from(tabela).delete().eq(chave, id).select(chave));
  if (!data || (data as unknown[]).length === 0) throw new DbError(SEM_PERMISSAO, '42501');
}

// Mensagens técnicas do Postgres/RLS viram texto genérico; as mensagens de regra
// de negócio escritas nas funções do banco (em português) são mostradas como estão.
const MENSAGEM_TECNICA = /violates|permission denied|row-level security|duplicate key|null value/i;

// Fase 8: regras do banco com nome (constraint) viram frases claras
const MENSAGEM_DA_REGRA: Record<string, string> = {
  uq_fornecedores_nome: 'Já existe um fornecedor com esse nome',
  chk_contrato_periodo: 'O fim do contrato é anterior ao início',
  chk_contrato_item_alvo: 'Cada item do contrato deve ser um ativo ou uma licença',
  uq_contrato_item_ativo: 'O ativo já está neste contrato',
  uq_contrato_item_licenca: 'A licença já está neste contrato',
  chk_fatura_alvo: 'A fatura deve ser de uma licença, de um contrato ou de um pedido de compra',
  uq_fatura_pedido: 'O pedido já tem fatura',
  uq_orcamento: 'Já existe orçamento para esta categoria, tipo de gasto e setor neste ano',
  uq_pedido_cotacao_vencedora: 'O pedido já tem uma cotação vencedora',
  // 09/12: Imobilizado e locais
  uq_imobilizados_tag: 'Essa tag já está em uso em outro item do imobilizado',
  // 23/12: código da etiqueta de gráfica
  // (genérica, sem dizer qual item: o perfil pode não ver o outro item)
  uq_ativos_codigo_etiqueta: 'Este código já está em uso em outro item da empresa.',
  uq_imobilizados_codigo_etiqueta: 'Este código já está em uso em outro item da empresa.',
  uq_locais_nome: 'Já existe um local com esse nome nesta unidade',
  imobilizados_chave_acesso_check: 'A chave de acesso da NF-e tem 44 números',
  imobilizados_vida_util_anos_check: 'A vida útil vai de 1 a 100 anos',
  imobilizados_valor_unitario_check: 'O valor não pode ser negativo',
  chk_fatura_paga: 'Fatura paga precisa da data de pagamento',
  chk_fatura_competencia: 'A competência deve ser o primeiro dia do mês',
  uq_fatura_licenca_comp: 'Já existe fatura não cancelada para esta competência',
  uq_fatura_contrato_comp: 'Já existe fatura não cancelada para esta competência',
  // Seção 26: a regra agora vale só para a fatura do mês; adicionais (com motivo) passam
  uq_fatura_licenca_mes: 'Este mês já tem fatura. Para cobrar algo a mais, lance como adicional, com o motivo',
  uq_fatura_contrato_mes: 'Este mês já tem fatura. Para cobrar algo a mais, lance como adicional, com o motivo',
  uq_fatura_linha_mes: 'Este mês já tem fatura. Para cobrar algo a mais, lance como adicional, com o motivo',
  chk_fatura_origem_geracao: 'Fatura adicional precisa do motivo',
  uq_manutencao_aberta: 'O ativo já tem uma manutenção em andamento',
  manutencoes_custo_check: 'O custo da manutenção não pode ser negativo',
  manutencoes_descricao_check: 'Descreva o problema ou o serviço',
  chk_manutencao_conclusao: 'Manutenção concluída precisa da data de conclusão',
  uq_baixa_vigente: 'O ativo já está baixado',
  chk_baixa_venda: 'O valor de venda só vale quando o destino é venda',
  ativo_baixas_valor_venda_check: 'O valor de venda não pode ser negativo',
  // Lote 1
  uq_desligamento_aberto: 'Já existe um desligamento em andamento para esta pessoa',
  chk_licenca_status: 'Situação da licença inválida',
};

// Exclusão recusada por vínculo (23503), conforme a tabela de onde se tentou excluir
const MENSAGEM_DO_VINCULO: Record<string, string> = {
  fornecedores:
    'O fornecedor está vinculado a contratos, ativos, licenças ou manutenções e não pode ser excluído; desative-o',
  contratos: 'O contrato está vinculado a faturas ou manutenções e não pode ser excluído',
  licencas_software: 'A licença tem histórico (assentos, faturas ou contratos) e não pode ser excluída; inative-a',
};

/** Mensagem curta para o usuário a partir de um erro do banco */
/** Sessão vencida (JWT expirado): mensagem única para qualquer formulário; o que a pessoa digitou continua na tela */
export const MSG_SESSAO_VENCIDA = 'Sua sessão venceu. Entre de novo; o que você digitou continua aqui.';
export const ehSessaoVencida = (texto: string | null | undefined) => !!texto && texto.includes('Sua sessão venceu');

export const MSG_SEM_CONEXAO = 'Sem conexão com o servidor. Confira sua internet e tente de novo.';

export function mensagemDeErro(err: unknown): string {
  const e = err as { code?: string; message?: string; status?: number };
  const msg = e?.message || '';
  // Texto do navegador quando o pedido nem sai (Chrome/Edge, Firefox, Safari)
  if (/failed to fetch|networkerror when attempting|^(typeerror: )?load failed$/i.test(msg)) return MSG_SEM_CONEXAO;
  if (/jwt expired|invalid jwt|refresh token/i.test(msg) || e?.code === 'PGRST301' || e?.status === 401) return MSG_SESSAO_VENCIDA;
  const deNegocio = msg !== '' && !MENSAGEM_TECNICA.test(msg);
  const regra = Object.keys(MENSAGEM_DA_REGRA).find((nome) => msg.includes(`"${nome}"`));
  if (regra) return MENSAGEM_DA_REGRA[regra];
  switch (e?.code) {
    case 'validacao':
      return msg || 'arquivo inválido';
    case '42501':
      return deNegocio && msg !== SEM_PERMISSAO ? msg : 'sem permissão para esta ação';
    case '23505':
      return deNegocio ? msg : 'já existe um registro com esses dados (e-mail, matrícula, tag, série ou código repetido)';
    case '23503': {
      // Gravando (não apagando): algo escolhido na tela foi removido por outra pessoa nesse meio-tempo
      if (/^insert or update on table/.test(msg)) {
        return 'um dos itens escolhidos não existe mais; atualize a página e tente de novo';
      }
      const tabela = msg.match(/^update or delete on table "(\w+)"/)?.[1];
      return (
        (tabela && MENSAGEM_DO_VINCULO[tabela]) ||
        'o registro está vinculado a outros dados (histórico, chamados ou termos) e não pode ser removido'
      );
    }
    case '23514':
      return deNegocio ? msg : 'valor não aceito pelo banco';
    case '23502':
      return 'campo obrigatório não preenchido';
    default:
      return msg || 'falha de comunicação com o banco';
  }
}

// ---------------------------------------------------------------------------
// Mapeamento entidade -> linha do banco
// ---------------------------------------------------------------------------
const linhaSetor = (d: Department): TablesInsert<'departamentos'> => ({
  id: d.id,
  nome: d.nome,
  codigo: d.codigo,
  descricao: d.descricao || null,
  ativo: d.ativo,
  responsavel_id: d.responsavelId || null,
});

const linhaColaborador = (e: Employee): TablesInsert<'colaboradores'> => ({
  id: e.id,
  matricula: e.matricula,
  nome: e.nome,
  email: e.email.trim().toLowerCase(),
  cargo: e.cargo,
  setor_id: e.setorId || null,
  gestor_id: e.gestorId || null,
  status: e.status,
  role: e.role || 'colaborador',
  data_admissao: e.dataAdmissao,
  telefone: e.telefone || null,
  avatar_url: e.avatarUrl || null,
  // Seção 29: só vai quando é externo (funciona antes da migration para os demais)
  ...((e.tipoVinculo ? { tipo_vinculo: e.tipoVinculo } : {}) as Record<string, unknown>),
});

const linhaAtivo = (a: Asset): TablesInsert<'ativos'> => ({
  id: a.id,
  tag: a.tag,
  nome: a.nome,
  categoria: a.categoria,
  marca: a.marca,
  modelo: a.modelo,
  serial_number: a.serialNumber || null,
  status: a.status,
  localizacao_fisica: a.localizacaoFisica,
  setor_id: a.setorId || null,
  custodiante_id: a.custodianteId || null,
  data_entrega_atual: a.dataEntregaAtual || null,
  sistema_operacional: a.sistemaOperacional || null,
  fiscal: json(a.fiscal || {}),
  custom_fields: json(a.customFields || {}),
  observacoes: a.observacoes?.trim() || null,
  fornecedor_id: a.fornecedorId || null,
  // Fase 11: só vai quando informado (antes da migration a coluna não existe); '' = automático
  ...(a.grupoDepreciacao !== undefined ? { grupo_depreciacao: a.grupoDepreciacao || null } : {}),
  // 07/12: idem para o uso geral e a unidade (antes da migration as colunas não existem)
  ...(a.usoGeral !== undefined ? { uso_geral: a.usoGeral } : {}),
  ...(a.unidadeId !== undefined ? { unidade_id: a.unidadeId || null } : {}),
  // 09/12: local da lista compartilhada (só vai quando informado; '' = sem local da lista)
  ...((a.localId !== undefined ? { local_id: a.localId || null } : {}) as Record<string, unknown>),
  // 23/12: código da etiqueta de gráfica (só vai quando informado; '' = limpar). O banco normaliza.
  ...((a.codigoEtiqueta !== undefined ? { codigo_etiqueta: a.codigoEtiqueta || null } : {}) as Record<string, unknown>),
});

const linhaCustodia = (ativoId: string, c: CustodyHistoryEntry): TablesInsert<'historico_custodia'> => ({
  id: c.id,
  ativo_id: ativoId,
  colaborador_id: c.colaboradorId,
  colaborador_nome: c.colaboradorNome,
  data_entrega: c.dataEntrega,
  data_devolucao: c.dataDevolucao || null,
  motivo_devolucao: c.motivoDevolucao || null,
  termo_id: c.termoId || null,
  observacoes: c.observacoes || null,
});

const linhaLicenca = (l: SoftwareLicense): TablesInsert<'licencas_software'> => ({
  id: l.id,
  nome: l.nome,
  fornecedor: l.fornecedor,
  assentos_totais: l.assentosTotais,
  colaboradores_ids: l.colaboradoresIds || [],
  valor_mensal: l.valorMensal,
  tipo_cobranca: l.tipoCobranca || 'mensal',
  url_painel: l.urlPainel || null,
  observacoes: l.observacoes || null,
  fornecedor_id: l.fornecedorId || null,
  // Lote 1 (L3): quem/quando da inativação é carimbado pelo banco
  status: l.status || 'ativa',
  inativacao_motivo: l.inativacaoMotivo || null,
  // Seção 6: renovação só é obrigatória na cobrança própria
  data_renovacao: l.dataRenovacao || null,
  forma_cobranca: l.formaCobranca || 'propria',
  fabricante: l.fabricante?.trim() || null,
  comprado_direto: !!l.compradoDireto,
  ...colunasPagamento(l.pagamento),
  renovacao_automatica: l.pagamento?.renovacaoAutomatica ?? true,
  // Preço por assento (o total acompanha os assentos) ou valor fechado
  preco_por_assento: !!l.pagamento?.precoPorAssento,
  valor_assento: l.pagamento?.precoPorAssento && l.pagamento.valorAssento != null ? l.pagamento.valorAssento : null,
  centro_custo: l.centroCusto?.trim() || null,
  categoria_despesa: l.categoriaDespesa || 'software',
  responsavel_id: l.responsavelId || null,
  ...diaVencimentoDb(l.diaVencimento),
  // Colunas novas só vão quando preenchidas (funciona antes da migration)
  ...(l.tipoLicenciamento && l.tipoLicenciamento !== 'assento' ? { tipo_licenciamento: l.tipoLicenciamento } : {}),
  ...(l.anexoCaminho ? { anexo_caminho: l.anexoCaminho, anexo_nome: l.anexoNome || null } : {}),
} as TablesInsert<'licencas_software'>);

/** Seção 26: dia do vencimento só vai quando preenchido (funciona antes da migration) */
const diaVencimentoDb = (d?: number): Record<string, unknown> => (d ? { dia_vencimento: d } : {});
const lerDiaVencimento = (l: unknown): number | undefined => {
  const v = Number((l as Record<string, unknown>)?.dia_vencimento);
  return v >= 1 && v <= 31 ? v : undefined;
};

/** Seção 26: gera as faturas previstas (contratos, licenças e linhas); devolve quantas criou */
export async function gerarFaturasPrevistasDb(): Promise<number> {
  if (!supabase) return 0;
  const r = await supabase.rpc('gerar_faturas_previstas');
  // Antes da migration a função não existe: segue sem gerar
  if (r.error) return 0;
  return Number(r.data) || 0;
}

/** Seção 6: bloco de pagamento comum a licença e contrato */
function colunasPagamento(pg?: DadosPagamento) {
  return {
    moeda: pg?.moeda || 'BRL',
    valor_moeda: pg?.moeda && pg.moeda !== 'BRL' && pg.valorMoeda != null ? pg.valorMoeda : null,
    forma_pagamento: pg?.formaPagamento || null,
    cartao_final: pg?.formaPagamento === 'cartao' ? pg.cartaoFinal?.trim() || null : null,
    pagamento_titular: pg?.titular?.trim() || null,
    aviso_cancelamento_dias: pg?.avisoCancelamentoDias ?? null,
  };
}

type LinhaPagamento = {
  moeda?: string | null;
  valor_moeda?: number | null;
  forma_pagamento?: string | null;
  cartao_final?: string | null;
  pagamento_titular?: string | null;
  renovacao_automatica?: boolean | null;
  aviso_cancelamento_dias?: number | null;
  preco_por_assento?: boolean | null;
  valor_assento?: number | null;
};
function pagamentoDeLinha(l: LinhaPagamento): DadosPagamento {
  return {
    moeda: (l.moeda || 'BRL') as Moeda,
    valorMoeda: l.valor_moeda != null ? Number(l.valor_moeda) : undefined,
    formaPagamento: (l.forma_pagamento || undefined) as FormaPagamento | undefined,
    cartaoFinal: l.cartao_final || undefined,
    titular: l.pagamento_titular || undefined,
    renovacaoAutomatica: l.renovacao_automatica ?? undefined,
    avisoCancelamentoDias: l.aviso_cancelamento_dias ?? undefined,
    precoPorAssento: l.preco_por_assento || undefined,
    valorAssento: l.valor_assento != null ? Number(l.valor_assento) : undefined,
  };
}

const linhaChamado = (t: Ticket): TablesInsert<'chamados'> => ({
  id: t.id,
  codigo: t.codigo,
  titulo: t.titulo,
  descricao: t.descricao,
  tipo: t.tipo,
  categoria: t.categoria,
  prioridade: t.prioridade,
  status: t.status,
  solicitante_id: t.solicitanteId,
  solicitante_nome: t.solicitanteNome,
  solicitante_email: t.solicitanteEmail,
  solicitante_cargo: t.solicitanteCargo,
  solicitante_setor_nome: t.solicitanteSetorNome,
  tecnico_responsavel_id: t.tecnicoResponsavelId || null,
  tecnico_responsavel_nome: t.tecnicoResponsavelNome || null,
  ativo_id: t.ativoId || null,
  software_id: t.softwareId || null,
  // Só vai quando existe (assim abrir chamado funciona mesmo antes da coluna existir no banco)
  ...(t.linhaId ? { linha_id: t.linhaId } : {}),
  software_nome: t.softwareNome || null,
  onboarding: t.onboarding ? json(t.onboarding) : null,
  offboarding: t.offboarding ? json(t.offboarding) : null,
  anexos: json(t.anexos || []),
  colaborador_id: t.colaboradorId || null,
  aguardando_motivo: t.status === 'aguardando_terceiro' ? t.aguardandoMotivo || null : null,
  // Seção 9.2: só entra na linha quando existe (antes da migration a coluna não existe)
  ...(t.anotacoesProcesso !== undefined ? { anotacoes_processo: t.anotacoesProcesso || null } : {}),
});

const linhaMensagem = (chamadoId: string, m: TicketMessage): TablesInsert<'chamado_mensagens'> => ({
  id: m.id,
  chamado_id: chamadoId,
  autor_id: m.autorId,
  autor_nome: m.autorNome,
  autor_papel: m.autorRole,
  texto: m.texto,
  eh_nota_interna: m.ehNotaInterna,
  data_envio: m.data,
  anexos: json(m.anexos || []),
});

const linhaTermo = (tm: ResponsibilityTerm): TablesInsert<'termos_responsabilidade'> => ({
  id: tm.id,
  codigo: tm.codigo,
  tipo: tm.tipo,
  colaborador_id: tm.colaboradorId,
  colaborador_nome: tm.colaboradorNome,
  colaborador_matricula: tm.colaboradorMatricula,
  colaborador_cargo: tm.colaboradorCargo,
  colaborador_setor_nome: tm.colaboradorSetorNome,
  ativo_ids: tm.ativoIds,
  data_emissao: tm.dataEmissao,
  status_assinatura: tm.statusAssinatura,
  arquivo_url: tm.arquivoAssinadoUrl || null,
  responsavel_ti_id: tm.responsavelTIId,
  responsavel_ti_nome: tm.responsavelTINome,
  chamado_id: tm.chamadoId || null,
  itens: json(tm.itens || []),
  observacoes: tm.observacoes || null,
  local_unidade: tm.localUnidade || null,
  doc_codigo: tm.docCodigo || null,
  doc_versao: tm.docVersao || null,
  doc_referencia: tm.docReferencia || null,
  doc_titulo: tm.docTitulo || null,
  texto_clausula: tm.textoClausula || null,
  forma_assinatura: tm.formaAssinatura || 'pendente',
});

// ---------------------------------------------------------------------------
// 1. Departamentos
// ---------------------------------------------------------------------------
export async function fetchDepartmentsFromDb(): Promise<Department[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('departamentos').select('*').order('nome').order('id'));
  if (error) {
    console.error('Erro ao buscar departamentos do Supabase:', error);
    return null;
  }
  return data ? data.map((d) => ({
    id: d.id,
    nome: d.nome,
    codigo: d.codigo,
    descricao: d.descricao || undefined,
    ativo: d.ativo,
    responsavelId: d.responsavel_id || undefined,
  })) : [];
}

export async function insertDepartmentDb(dept: Department) {
  if (!supabase) return;
  await checar(supabase.from('departamentos').insert(linhaSetor(dept)));
}

export async function updateDepartmentDb(antes: Department, depois: Department) {
  await atualizar('departamentos', depois.id, camposAlterados(linhaSetor(antes), linhaSetor(depois)));
}

export async function deleteDepartmentDb(id: string) {
  await excluir('departamentos', id);
}

// ---------------------------------------------------------------------------
// 2. Colaboradores
// ---------------------------------------------------------------------------
export async function fetchEmployeesFromDb(): Promise<Employee[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('colaboradores').select('*').order('nome').order('id'));
  if (error) {
    console.error('Erro ao buscar colaboradores do Supabase:', error);
    return null;
  }
  return data ? data.map((e) => ({
    id: e.id,
    matricula: e.matricula,
    nome: e.nome,
    email: e.email,
    cargo: e.cargo,
    setorId: e.setor_id || '',
    gestorId: e.gestor_id || undefined,
    status: e.status as EmployeeStatus,
    role: e.role as UserRole,
    dataAdmissao: e.data_admissao,
    telefone: e.telefone || undefined,
    avatarUrl: e.avatar_url || undefined,
    temLogin: !!e.auth_user_id,
    tipoVinculo: ((e as unknown as { tipo_vinculo?: string }).tipo_vinculo === 'externo' ? 'externo' : 'colaborador') as TipoVinculo,
  })) : [];
}

export async function insertEmployeeDb(emp: Employee) {
  if (!supabase) return;
  await checar(supabase.from('colaboradores').insert(linhaColaborador(emp)));
}

export async function updateEmployeeDb(antes: Employee, depois: Employee) {
  await atualizar('colaboradores', depois.id, camposAlterados(linhaColaborador(antes), linhaColaborador(depois)));
}

export async function deleteEmployeeDb(id: string) {
  await excluir('colaboradores', id);
}

// ---------------------------------------------------------------------------
// 3. Ativos e custódia
// ---------------------------------------------------------------------------
export async function fetchAssetsFromDb(): Promise<Asset[] | null> {
  if (!supabase) return null;
  // A função do banco entrega tudo à T.I.; ao RH e ao colaborador, sem custo, nota e fornecedor
  // (colaborador: só os que estão com ele). Antes da migration, lê a tabela direto.
  const sb = supabase;
  let { data, error } = await lerTudo(() => sb.rpc('ativos_visiveis').order('tag').order('id'));
  if (error && /ativos_visiveis|PGRST202/i.test(`${error.code} ${error.message}`)) {
    ({ data, error } = await lerTudo(() => sb.from('ativos').select('*').order('tag').order('id')));
  }
  if (error) {
    console.error('Erro ao buscar ativos do Supabase:', error);
    return null;
  }

  const { data: custodyData, error: custodyError } = await lerTudo(() =>
    sb.from('historico_custodia').select('*').order('data_entrega', { ascending: true }).order('id')
  );
  if (custodyError) console.error('Erro ao buscar histórico de custódia:', custodyError);

  // Chaves BitLocker ficam em ativos_segredos (só TI enxerga; para os demais a RLS devolve vazio)
  const { data: segredosData } = await lerTudo(() => sb.from('ativos_segredos').select('ativo_id, bitlocker_key').order('ativo_id'));
  const bitlockerByAssetId: Record<string, string> = {};
  (segredosData || []).forEach((s) => {
    if (s.bitlocker_key) bitlockerByAssetId[s.ativo_id] = s.bitlocker_key;
  });

  // Fase 8: anexos, manutenções e baixas (só TI; para os demais a RLS devolve vazio, e
  // antes da migration as tabelas não existem: o erro é ignorado e as listas ficam vazias)
  const [{ data: anexosData }, { data: manutencoesData }, { data: baixasData }] = await Promise.all([
    lerTudo(() => sb.from('ativo_anexos').select('*').order('criado_em').order('id')),
    lerTudo(() => sb.from('manutencoes').select('*').order('aberta_em').order('id')),
    lerTudo(() => sb.from('ativo_baixas').select('*').order('criado_em').order('id')),
  ]);
  const anexosPorAtivo: Record<string, AnexoAtivo[]> = {};
  (anexosData || []).forEach((l) => {
    (anexosPorAtivo[l.ativo_id] ||= []).push(anexoAtivoDeLinha(l));
  });
  const manutencoesPorAtivo: Record<string, Manutencao[]> = {};
  (manutencoesData || []).forEach((l) => {
    (manutencoesPorAtivo[l.ativo_id] ||= []).push(manutencaoDeLinha(l));
  });
  const baixasPorAtivo: Record<string, BaixaAtivo[]> = {};
  (baixasData || []).forEach((l) => {
    (baixasPorAtivo[l.ativo_id] ||= []).push(baixaDeLinha(l));
  });

  const custodyByAssetId: Record<string, CustodyHistoryEntry[]> = {};
  (custodyData || []).forEach((c) => {
    if (!custodyByAssetId[c.ativo_id]) custodyByAssetId[c.ativo_id] = [];
    custodyByAssetId[c.ativo_id].push({
      id: c.id,
      colaboradorId: c.colaborador_id,
      colaboradorNome: c.colaborador_nome,
      dataEntrega: c.data_entrega,
      dataDevolucao: c.data_devolucao || undefined,
      motivoDevolucao: c.motivo_devolucao || undefined,
      termoId: c.termo_id || undefined,
      observacoes: c.observacoes || undefined,
      // 22/12 (achados 6/7): colunas novas (20270134000000); antes da migration ficam vazias
      criadoEm: c.created_at || undefined,
      entreguePor: (c as { entregue_por?: string | null }).entregue_por || undefined,
      devolvidoEm: (c as { devolvido_em?: string | null }).devolvido_em || undefined,
      devolvidoPor: (c as { devolvido_por?: string | null }).devolvido_por || undefined,
    });
  });

  return data ? data.map((a) => ({
    id: a.id,
    tag: a.tag,
    nome: a.nome,
    categoria: a.categoria as AssetCategory,
    marca: a.marca,
    modelo: a.modelo,
    serialNumber: a.serial_number ?? '',
    status: a.status as AssetStatus,
    localizacaoFisica: a.localizacao_fisica,
    setorId: a.setor_id || undefined,
    custodianteId: a.custodiante_id || undefined,
    usoGeral: a.uso_geral ?? undefined,
    unidadeId: a.unidade_id || undefined,
    // 09/12: local da lista compartilhada (coluna nova, fora do database.types gerado)
    localId: (a as unknown as { local_id?: string | null }).local_id || undefined,
    // 23/12: código da etiqueta de gráfica (coluna nova, fora do database.types gerado)
    codigoEtiqueta: (a as unknown as { codigo_etiqueta?: string | null }).codigo_etiqueta || undefined,
    dataEntregaAtual: a.data_entrega_atual || undefined,
    sistemaOperacional: a.sistema_operacional || undefined,
    bitlockerKey: bitlockerByAssetId[a.id] || undefined,
    fiscal: (a.fiscal || {}) as unknown as FiscalData,
    customFields: (a.custom_fields || {}) as Record<string, string>,
    observacoes: a.observacoes || undefined,
    fornecedorId: a.fornecedor_id || undefined,
    grupoDepreciacao: (a.grupo_depreciacao || undefined) as GrupoDepreciacao | undefined,
    pedidoId: a.pedido_id || undefined,
    anexos: anexosPorAtivo[a.id] || [],
    historicoCustodia: custodyByAssetId[a.id] || [],
    historicoManutencao: manutencoesPorAtivo[a.id] || [],
    baixas: baixasPorAtivo[a.id] || [],
  })) : [];
}

// ---------------------------------------------------------------------------
// 3a. Fase 8 · Manutenções e baixa patrimonial (só a T.I., pela RLS).
// Enviar para manutenção, concluir/cancelar, dar baixa e estornar passam pelas
// funções do banco, que mudam o status e a custódia do ativo na mesma
// transação. "Manutenção já feita" é um INSERT direto (não muda o status).
// ---------------------------------------------------------------------------
const manutencaoDeLinha = (l: Tables<'manutencoes'>): Manutencao => ({
  id: l.id,
  ativoId: l.ativo_id,
  tipo: l.tipo as TipoManutencao,
  descricao: l.descricao,
  numeroOs: l.numero_os || undefined,
  fornecedorId: l.fornecedor_id || undefined,
  contratoId: l.contrato_id || undefined,
  chamadoId: l.chamado_id || undefined,
  abertaEm: l.aberta_em,
  previsao: l.previsao || undefined,
  concluidaEm: l.concluida_em || undefined,
  custo: Number(l.custo) || 0,
  cobertoGarantia: l.coberto_garantia,
  status: l.status as StatusManutencao,
  observacoes: l.observacoes || undefined,
  criadoPor: l.criado_por || undefined,
  criadoEm: l.criado_em,
  encerradoPor: l.encerrado_por || undefined,
  encerradoEm: l.encerrado_em || undefined,
});

const baixaDeLinha = (l: Tables<'ativo_baixas'>): BaixaAtivo => ({
  id: l.id,
  ativoId: l.ativo_id,
  dataBaixa: l.data_baixa,
  motivo: l.motivo as MotivoBaixa,
  destino: l.destino as DestinoBaixa,
  destinatario: l.destinatario || undefined,
  valorVenda: l.valor_venda ?? undefined,
  documento: l.documento || undefined,
  observacoes: l.observacoes || undefined,
  criadoPor: l.criado_por || undefined,
  criadoEm: l.criado_em,
  estornadaEm: l.estornada_em || undefined,
  estornadaPor: l.estornada_por || undefined,
  motivoEstorno: l.motivo_estorno || undefined,
});

// Campos da manutenção nos nomes das colunas (texto vazio vira nulo, como nas funções do banco)
const colunasManutencao = (d: DadosManutencao) => ({
  tipo: d.tipo,
  descricao: d.descricao.trim(),
  numero_os: d.numeroOs?.trim() || null,
  fornecedor_id: d.fornecedorId || null,
  contrato_id: d.contratoId || null,
  chamado_id: d.chamadoId || null,
  aberta_em: d.abertaEm,
  previsao: d.previsao || null,
  custo: d.custo,
  coberto_garantia: d.cobertoGarantia,
  observacoes: d.observacoes?.trim() || null,
});

/** Envia o ativo para manutenção (grava e muda o status); devolve o id da manutenção */
export async function abrirManutencaoDb(ativoId: string, dados: DadosManutencao): Promise<string> {
  if (!supabase) throw new DbError('Disponível apenas com o Supabase configurado.', 'validacao');
  const id = await checar(supabase.rpc('abrir_manutencao', { p_ativo: ativoId, p_dados: json(colunasManutencao(dados)) }));
  return id as string;
}

/** Lança no histórico uma manutenção já concluída, sem mexer no status do ativo */
export async function registrarManutencaoFeitaDb(
  ativoId: string,
  dados: DadosManutencao & { concluidaEm: string }
): Promise<string> {
  if (!supabase) throw new DbError('Disponível apenas com o Supabase configurado.', 'validacao');
  const linha: TablesInsert<'manutencoes'> = {
    ...colunasManutencao(dados),
    ativo_id: ativoId,
    concluida_em: dados.concluidaEm,
    status: 'concluida',
  };
  const data = await checar(supabase.from('manutencoes').insert(linha).select('id').single());
  return (data as { id: string }).id;
}

/** Conclui ou cancela: o banco devolve o ativo para "em uso" ou "disponível" */
export async function encerrarManutencaoDb(
  manutencaoId: string,
  status: 'concluida' | 'cancelada',
  dados: DadosEncerramentoManutencao
) {
  if (!supabase) return;
  await checar(
    supabase.rpc('encerrar_manutencao', {
      p_manutencao: manutencaoId,
      p_status: status,
      p_dados: json({ concluida_em: dados.concluidaEm, custo: dados.custo, observacoes: dados.observacoes }),
    })
  );
}

/** Baixa patrimonial (só ti_admin); devolve o id da baixa */
export async function baixarAtivoDb(ativoId: string, dados: DadosBaixa): Promise<string> {
  if (!supabase) throw new DbError('Disponível apenas com o Supabase configurado.', 'validacao');
  const id = await checar(
    supabase.rpc('baixar_ativo', {
      p_ativo: ativoId,
      p_dados: json({
        data_baixa: dados.dataBaixa,
        motivo: dados.motivo,
        destino: dados.destino,
        destinatario: dados.destinatario,
        valor_venda: dados.destino === 'venda' ? dados.valorVenda : undefined,
        documento: dados.documento,
        observacoes: dados.observacoes,
      }),
    })
  );
  return id as string;
}

/** Estorno da baixa (só ti_admin): o registro fica e o ativo volta ao estoque */
export async function estornarBaixaDb(baixaId: string, motivo: string) {
  if (!supabase) return;
  await checar(supabase.rpc('estornar_baixa', { p_baixa: baixaId, p_motivo: motivo }));
}

type LinhaAnexoAtivo = Tables<'ativo_anexos'>;
const anexoAtivoDeLinha = (l: LinhaAnexoAtivo): AnexoAtivo => ({
  id: l.id,
  ativoId: l.ativo_id,
  categoria: l.categoria as CategoriaAnexoAtivo,
  nome: l.nome,
  caminho: l.caminho,
  tipo: l.tipo || undefined,
  tamanho: l.tamanho ?? undefined,
  manutencaoId: l.manutencao_id || undefined,
  baixaId: l.baixa_id || undefined,
  criadoPor: l.criado_por || undefined,
  criadoEm: l.criado_em,
});

/** Fase 8: anexa um arquivo ao ativo (pasta ativos/<id>/ do bucket privado; só TI) */
export async function enviarAnexoAtivoDb(
  ativoId: string,
  arquivo: File,
  categoria: CategoriaAnexoAtivo,
  vinculo: { manutencaoId?: string; baixaId?: string } = {}
): Promise<AnexoAtivo> {
  const erro = validarArquivo(arquivo);
  if (erro) throw new DbError(erro, 'validacao');
  const relativo = `ativos/${ativoId}/${crypto.randomUUID()}-${nomeSeguro(arquivo.name)}`;
  const linha: TablesInsert<'ativo_anexos'> = {
    ativo_id: ativoId,
    categoria,
    nome: arquivo.name,
    caminho: relativo,
    tipo: arquivo.type,
    tamanho: arquivo.size,
    manutencao_id: vinculo.manutencaoId || null,
    baixa_id: vinculo.baixaId || null,
  };
  if (!supabase) {
    // Modo demonstração: arquivo só no navegador
    return anexoAtivoDeLinha({
      ...linha,
      id: crypto.randomUUID(),
      caminho: URL.createObjectURL(arquivo),
      criado_em: new Date().toISOString(),
    } as LinhaAnexoAtivo);
  }
  const caminho = await enviar(relativo, arquivo);
  linha.caminho = caminho;
  try {
    const data = await checar(supabase.from('ativo_anexos').insert(linha).select().single());
    return anexoAtivoDeLinha(data as LinhaAnexoAtivo);
  } catch (err) {
    await removerArquivosDb([caminho]).catch(() => undefined);
    throw err;
  }
}

/** Fase 8: remove o registro e o arquivo do anexo */
export async function removerAnexoAtivoDb(anexo: AnexoAtivo) {
  if (!supabase) return;
  await excluir('ativo_anexos', anexo.id);
  // O registro já saiu: se apagar o arquivo falhar, o anexo some da tela do mesmo jeito
  // (o arquivo fica só no Storage privado, sem link para ninguém abrir)
  await removerArquivosDb([anexo.caminho]).catch((err) => console.error('Arquivo do anexo não apagado', err));
}

async function gravarSegredoAtivo(ativoId: string, chave?: string) {
  if (!supabase) return;
  if (chave) {
    await checar(
      supabase
        .from('ativos_segredos')
        .upsert({ ativo_id: ativoId, bitlocker_key: chave, updated_at: new Date().toISOString() })
    );
  } else {
    await checar(supabase.from('ativos_segredos').delete().eq('ativo_id', ativoId));
  }
}

/** Cria o ativo, a chave BitLocker e o histórico de custódia inicial (MED-01) */
export async function insertAssetDb(asset: Asset) {
  if (!supabase) return;
  await checar(supabase.from('ativos').insert(linhaAtivo(asset)));
  if (asset.bitlockerKey) await gravarSegredoAtivo(asset.id, asset.bitlockerKey);
  for (const entrada of asset.historicoCustodia || []) {
    await insertCustodyEntryDb(asset.id, entrada);
  }
}

export async function updateAssetDb(antes: Asset, depois: Asset) {
  await atualizar('ativos', depois.id, camposAlterados(linhaAtivo(antes), linhaAtivo(depois)));
  if ((antes.bitlockerKey || '') !== (depois.bitlockerKey || '')) {
    await gravarSegredoAtivo(depois.id, depois.bitlockerKey);
  }
}

export async function deleteAssetDb(id: string) {
  await excluir('ativos', id);
}

/** Entrega, troca ou devolução: fecha a entrada aberta, abre a nova e atualiza o ativo numa transação só */
export async function transferirCustodiaDb(
  ativoId: string,
  paraColaboradorId: string | null,
  dados: { motivo?: string; observacao?: string; data: string }
) {
  if (!supabase) return;
  await checar(
    supabase.rpc('transferir_custodia', {
      p_ativo: ativoId,
      p_para: paraColaboradorId || undefined,
      p_motivo: dados.motivo || undefined,
      p_observacao: dados.observacao || undefined,
      p_data: dados.data,
    })
  );
}

export async function insertCustodyEntryDb(ativoId: string, entry: CustodyHistoryEntry) {
  if (!supabase) return;
  await checar(supabase.from('historico_custodia').insert(linhaCustodia(ativoId, entry)));
}

export async function updateCustodyEntryDb(ativoId: string, antes: CustodyHistoryEntry, depois: CustodyHistoryEntry) {
  await atualizar(
    'historico_custodia',
    depois.id,
    camposAlterados(linhaCustodia(ativoId, antes), linhaCustodia(ativoId, depois))
  );
}

// ---------------------------------------------------------------------------
// 4. Licenças
// ---------------------------------------------------------------------------
export async function fetchLicensesFromDb(): Promise<SoftwareLicense[] | null> {
  if (!supabase) return null;
  // A função do banco entrega tudo à T.I.; ao RH e ao colaborador só nome, fabricante e fornecedor
  // (sem valores, pagamento ou cartão; colaborador só as dele). Antes da migration, lê a tabela direto.
  const sb = supabase;
  let { data, error } = await lerTudo(() => sb.rpc('licencas_visiveis').order('nome').order('id'));
  if (error && /licencas_visiveis|PGRST202/i.test(`${error.code} ${error.message}`)) {
    // Antes da migration: lê a tabela direto (depois dela, as colunas de pagamento só saem pela função)
    ({ data, error } = await lerTudo(() => sb.from('licencas_software').select('*').order('nome').order('id')));
  }
  if (error) {
    console.error('Erro ao buscar licenças do Supabase:', error);
    return null;
  }
  // Chaves de contrato ficam em licencas_segredos (só TI)
  const { data: segredosData } = await lerTudo(() => sb.from('licencas_segredos').select('licenca_id, chave_contrato').order('licenca_id'));
  const chaveByLicId: Record<string, string> = {};
  (segredosData || []).forEach((s) => {
    if (s.chave_contrato) chaveByLicId[s.licenca_id] = s.chave_contrato;
  });
  return data ? data.map((l) => ({
    id: l.id,
    nome: l.nome,
    fornecedor: l.fornecedor,
    chaveContrato: chaveByLicId[l.id] || '',
    assentosTotais: l.assentos_totais,
    assentosAlocados: ((l.colaboradores_ids || []) as string[]).length,
    colaboradoresIds: (l.colaboradores_ids || []) as string[],
    valorMensal: Number(l.valor_mensal) || 0,
    tipoCobranca: (l.tipo_cobranca || 'mensal') as 'mensal' | 'anual',
    dataRenovacao: l.data_renovacao || '',
    urlPainel: l.url_painel || undefined,
    observacoes: l.observacoes || undefined,
    fornecedorId: l.fornecedor_id || undefined,
    // 23/12: pedido de compra que criou a licença (migration 20270139)
    pedidoId: (l as { pedido_id?: string | null }).pedido_id || undefined,
    valorAnterior: (l as { valor_anterior?: number | null }).valor_anterior ?? undefined,
    valorNovoDesde: (l as { valor_novo_desde?: string | null }).valor_novo_desde || undefined,
    status: (l.status === 'inativa' ? 'inativa' : 'ativa') as 'ativa' | 'inativa',
    inativadaEm: l.inativada_em || undefined,
    inativadaPor: l.inativada_por || undefined,
    inativacaoMotivo: l.inativacao_motivo || undefined,
    formaCobranca: (l.forma_cobranca || 'propria') as FormaCobranca,
    fabricante: l.fabricante || undefined,
    compradoDireto: !!l.comprado_direto,
    pagamento: pagamentoDeLinha(l),
    centroCusto: l.centro_custo || undefined,
    categoriaDespesa: (l.categoria_despesa || 'software') as CategoriaDespesa,
    diaVencimento: lerDiaVencimento(l),
    responsavelId: l.responsavel_id || undefined,
    tipoLicenciamento: ((l as Record<string, unknown>).tipo_licenciamento as SoftwareLicense['tipoLicenciamento']) || undefined,
    anexoCaminho: ((l as Record<string, unknown>).anexo_caminho as string) || undefined,
    anexoNome: ((l as Record<string, unknown>).anexo_nome as string) || undefined,
  })) : [];
}

/** Lote 1 (L4): histórico de assentos (a RLS entrega tudo à T.I. e só o próprio aos demais) */
export async function fetchAtribuicoesLicencaFromDb(): Promise<AtribuicaoLicenca[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() =>
    sb.from('licenca_atribuicoes').select('*').order('inicio', { ascending: false, nullsFirst: false }).order('id')
  );
  if (error) {
    if (!tabelaAusente(error)) console.error('Erro ao buscar histórico de assentos:', error);
    return null;
  }
  return (data || []).map((a) => ({
    id: a.id,
    licencaId: a.licenca_id,
    colaboradorId: a.colaborador_id,
    inicio: a.inicio || undefined,
    fim: a.fim || undefined,
    atribuidoPor: a.atribuido_por || undefined,
    removidoPor: a.removido_por || undefined,
    motivoRemocao: a.motivo_remocao || undefined,
  }));
}

async function gravarSegredoLicenca(licencaId: string, chave?: string) {
  if (!supabase) return;
  if (chave) {
    await checar(
      supabase
        .from('licencas_segredos')
        .upsert({ licenca_id: licencaId, chave_contrato: chave, updated_at: new Date().toISOString() })
    );
  } else {
    await checar(supabase.from('licencas_segredos').delete().eq('licenca_id', licencaId));
  }
}

export async function insertLicenseDb(lic: SoftwareLicense) {
  if (!supabase) return;
  await checar(supabase.from('licencas_software').insert(linhaLicenca(lic)));
  if (lic.chaveContrato) await gravarSegredoLicenca(lic.id, lic.chaveContrato);
}

/** Edição de dados da licença. Assentos de colaboradores vão pelas RPCs abaixo. */
export async function updateLicenseDb(antes: SoftwareLicense, depois: SoftwareLicense) {
  const diff = camposAlterados(linhaLicenca(antes), linhaLicenca(depois));
  delete diff.colaboradores_ids;
  // O total de assentos só muda por ajustarAssentosLicencaDb (motivo e histórico)
  delete diff.assentos_totais;
  await atualizar('licencas_software', depois.id, diff);
  if ((antes.chaveContrato || '') !== (depois.chaveContrato || '')) {
    await gravarSegredoLicenca(depois.id, depois.chaveContrato);
  }
}

/** Ajuste do total de assentos (e, na cobrança própria, do valor): só ti_admin; o banco confere e grava o histórico */
export async function ajustarAssentosLicencaDb(id: string, total: number, valorMensal: number | undefined, motivo: string) {
  if (!supabase) return;
  await checar(
    supabase.rpc('ajustar_assentos_licenca', {
      p_licenca: id,
      p_total: total,
      p_valor_mensal: valorMensal ?? undefined,
      p_motivo: motivo.trim(),
    })
  );
}

/** Histórico de capacidade e valor da licença (T.I. e Compras), mais recente primeiro */
export async function fetchEventosLicencaDb(licencaId: string): Promise<EventoLicenca[]> {
  if (!supabase) return [];
  const data = await checar(
    supabase.from('licenca_eventos').select('*').eq('licenca_id', licencaId).order('em', { ascending: false }).limit(200)
  );
  return (data || []).map((e) => ({
    id: e.id,
    licencaId: e.licenca_id,
    tipo: e.tipo as EventoLicenca['tipo'],
    totalAntes: e.total_antes ?? undefined,
    totalDepois: e.total_depois ?? undefined,
    valorAntes: e.valor_antes == null ? undefined : Number(e.valor_antes),
    valorDepois: e.valor_depois == null ? undefined : Number(e.valor_depois),
    motivo: e.motivo,
    por: e.por ?? undefined,
    em: e.em,
  }));
}

export async function deleteLicenseDb(id: string) {
  await excluir('licencas_software', id);
}

/** Aloca um assento de forma atômica no banco; devolve a lista atualizada */
export async function alocarLicencaDb(licencaId: string, colaboradorId: string): Promise<string[] | null> {
  if (!supabase) return null;
  return (await checar(
    supabase.rpc('alocar_licenca', { p_licenca: licencaId, p_colaborador: colaboradorId })
  )) as string[];
}

export async function revogarLicencaDb(licencaId: string, colaboradorId: string): Promise<string[] | null> {
  if (!supabase) return null;
  return (await checar(
    supabase.rpc('revogar_licenca', { p_licenca: licencaId, p_colaborador: colaboradorId })
  )) as string[];
}

/**
 * Seção 9.1: libera o assento gravando o motivo no histórico. Enquanto a migration
 * da seção 9 não roda (função ausente), libera do jeito antigo, sem o motivo.
 */
export async function liberarAssentoDb(licencaId: string, colaboradorId: string, motivo: string): Promise<string[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('liberar_assento', { p_licenca: licencaId, p_colaborador: colaboradorId, p_motivo: motivo });
  if (error && (error.code === 'PGRST202' || /liberar_assento/.test(error.message || ''))) return revogarLicencaDb(licencaId, colaboradorId);
  if (error) throw new DbError(error.message, error.code);
  return data as unknown as string[];
}

// ---------------------------------------------------------------------------
// 4b. Fase 8 · Fornecedores, contratos e faturas (só a T.I., pela RLS).
// Quem cadastrou e quando é carimbado pelo banco. Antes da migration as
// tabelas não existem: a leitura devolve lista vazia e as telas seguem.
// ---------------------------------------------------------------------------
const linhaFornecedor = (f: Fornecedor): TablesInsert<'fornecedores'> => ({
  id: f.id,
  nome: f.nome.trim(),
  cnpj: f.cnpj?.trim() || null,
  contato: f.contato?.trim() || null,
  telefone: f.telefone?.trim() || null,
  email: f.email?.trim() || null,
  site: f.site?.trim() || null,
  observacoes: f.observacoes?.trim() || null,
  ativo: f.ativo,
  // Colunas novas só vão quando preenchidas (funciona antes da migration)
  ...(f.endereco ? { endereco: f.endereco.trim() } : {}),
  ...(f.cidade ? { cidade: f.cidade.trim() } : {}),
  ...(f.uf ? { uf: f.uf.trim().toUpperCase() } : {}),
  ...(f.cep ? { cep: f.cep.trim() } : {}),
  ...(f.tipo ? { tipo: f.tipo.trim() } : {}),
  ...(f.banco ? { banco: f.banco.trim() } : {}),
  ...(f.agencia ? { agencia: f.agencia.trim() } : {}),
  ...(f.conta ? { conta: f.conta.trim() } : {}),
  ...(f.chavePix ? { chave_pix: f.chavePix.trim() } : {}),
} as TablesInsert<'fornecedores'>);

const fornecedorDeLinha = (l: Tables<'fornecedores'>): Fornecedor => ({
  id: l.id,
  nome: l.nome,
  cnpj: l.cnpj || undefined,
  contato: l.contato || undefined,
  telefone: l.telefone || undefined,
  email: l.email || undefined,
  site: l.site || undefined,
  endereco: ((l as Record<string, unknown>).endereco as string) || undefined,
  cidade: ((l as Record<string, unknown>).cidade as string) || undefined,
  uf: ((l as Record<string, unknown>).uf as string) || undefined,
  cep: ((l as Record<string, unknown>).cep as string) || undefined,
  tipo: ((l as Record<string, unknown>).tipo as string) || undefined,
  banco: ((l as Record<string, unknown>).banco as string) || undefined,
  agencia: ((l as Record<string, unknown>).agencia as string) || undefined,
  conta: ((l as Record<string, unknown>).conta as string) || undefined,
  chavePix: ((l as Record<string, unknown>).chave_pix as string) || undefined,
  observacoes: l.observacoes || undefined,
  ativo: l.ativo,
  criadoPor: l.criado_por || undefined,
  criadoEm: l.criado_em,
});

export async function fetchFornecedoresFromDb(): Promise<Fornecedor[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('fornecedores').select('*').order('nome').order('id'));
  return error ? erroDeLeitura(error) : (data || []).map(fornecedorDeLinha);
}

export async function insertFornecedorDb(f: Fornecedor) {
  if (!supabase) return;
  await checar(supabase.from('fornecedores').insert(linhaFornecedor(f)));
}

export async function updateFornecedorDb(antes: Fornecedor, depois: Fornecedor) {
  const [a, d] = [linhaFornecedor(antes), linhaFornecedor(depois)];
  const vazio = { endereco: null, cidade: null, uf: null, cep: null, tipo: null, banco: null, agencia: null, conta: null, chave_pix: null };
  await atualizar('fornecedores', depois.id, { ...camposAlterados(a, d), ...camposLimpos(a, d, vazio) });
}

export async function deleteFornecedorDb(id: string) {
  await excluir('fornecedores', id);
}

// O arquivo do contrato não entra aqui: vai por gravarArquivoDb, depois do registro
const linhaContrato = (c: Contrato): TablesInsert<'contratos'> => ({
  id: c.id,
  fornecedor_id: c.fornecedorId,
  tipo: c.tipo,
  numero: c.numero?.trim() || null,
  descricao: c.descricao.trim(),
  inicio: c.inicio,
  fim: c.fim || null,
  valor: c.valor,
  periodicidade: c.periodicidade,
  sla: c.sla?.trim() || null,
  contato_suporte: c.contatoSuporte?.trim() || null,
  observacoes: c.observacoes?.trim() || null,
  detalhes: json(c.detalhes || {}),
  unidade_id: c.unidadeId || null,
  ...colunasPagamento(c.pagamento),
  renovacao_automatica: !!c.pagamento?.renovacaoAutomatica,
  reajuste_indice: c.reajusteIndice?.trim() || null,
  reajuste_mes: c.reajusteMes ?? null,
  multa_cancelamento: c.multaCancelamento?.trim() || null,
  responsavel_id: c.responsavelId || null,
  centro_custo: c.centroCusto?.trim() || null,
  categoria_despesa: c.categoriaDespesa || null,
  ...diaVencimentoDb(c.diaVencimento),
});

export async function fetchContratosFromDb(): Promise<Contrato[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  type ConsultaContratos = {
    order(c: string, o?: { ascending: boolean }): ConsultaContratos;
    range(de: number, ate: number): PromiseLike<{ data: Tables<'contratos'>[] | null; error: { code?: string; message: string } | null }>;
  };
  const [contratosRes, { data: itensData, error: erroItens }] = await Promise.all([
    // A função do banco entrega o pagamento só ao administrador (suporte recebe nulo)
    lerTudo(() => (sb.rpc('contratos_visiveis' as never) as unknown as ConsultaContratos).order('inicio', { ascending: false }).order('id')),
    lerTudo(() => sb.from('contrato_itens').select('contrato_id, ativo_id, licenca_id, quantidade_contratada').order('id')),
  ]);
  let { data, error } = contratosRes;
  if (error && /contratos_visiveis|PGRST202/i.test(`${error.code} ${error.message}`)) {
    // Antes da migration: lê a tabela direto
    ({ data, error } = await lerTudo(() => sb.from('contratos').select('*').order('inicio', { ascending: false }).order('id')));
  }
  // Sem os itens o contrato pareceria vazio, e salvar apagaria os vínculos
  if (error || erroItens) return erroDeLeitura((error || erroItens)!);
  const itensPorContrato: Record<string, ItemContrato[]> = {};
  (itensData || []).forEach((i) => {
    const item: ItemContrato | null = i.ativo_id
      ? { ativoId: i.ativo_id }
      : i.licenca_id
        ? { licencaId: i.licenca_id, ...(i.quantidade_contratada != null ? { quantidadeContratada: i.quantidade_contratada } : {}) }
        : null;
    if (item) (itensPorContrato[i.contrato_id] ||= []).push(item);
  });
  return (data || []).map((l) => ({
    id: l.id,
    fornecedorId: l.fornecedor_id,
    tipo: l.tipo as TipoContrato,
    numero: l.numero || undefined,
    descricao: l.descricao,
    inicio: l.inicio,
    fim: l.fim || undefined,
    valor: Number(l.valor) || 0,
    periodicidade: l.periodicidade as PeriodicidadeContrato,
    sla: l.sla || undefined,
    contatoSuporte: l.contato_suporte || undefined,
    arquivoCaminho: l.arquivo_caminho || undefined,
    observacoes: l.observacoes || undefined,
    itens: itensPorContrato[l.id] || [],
    criadoPor: l.criado_por || undefined,
    criadoEm: l.criado_em,
    status: (l.status === 'encerrado' ? 'encerrado' : 'ativo') as 'ativo' | 'encerrado',
    encerradoEm: l.encerrado_em || undefined,
    encerradoPor: l.encerrado_por || undefined,
    encerramentoMotivo: l.encerramento_motivo || undefined,
    renovadoDe: l.renovado_de || undefined,
    detalhes: (l.detalhes && typeof l.detalhes === 'object' ? l.detalhes : {}) as Record<string, string>,
    unidadeId: l.unidade_id || undefined,
    pagamento: pagamentoDeLinha(l),
    reajusteIndice: l.reajuste_indice || undefined,
    reajusteMes: l.reajuste_mes ?? undefined,
    multaCancelamento: l.multa_cancelamento || undefined,
    responsavelId: l.responsavel_id || undefined,
    centroCusto: l.centro_custo || undefined,
    categoriaDespesa: (l.categoria_despesa || undefined) as CategoriaDespesa | undefined,
    diaVencimento: lerDiaVencimento(l),
  }));
}

/** Seção 6: encerrar e reabrir (reabrir só o admin; o banco confere) */
export async function situacaoContratoDb(id: string, status: 'ativo' | 'encerrado', motivo?: string, em?: string) {
  await atualizar('contratos', id, status === 'encerrado'
    ? { status, encerrado_em: em || isoLocal(new Date()), encerramento_motivo: motivo?.trim() || null }
    : { status });
}

export async function renovarContratoDb(id: string, inicio: string, fim: string | undefined, valor: number, numero?: string): Promise<string> {
  if (!supabase) return '';
  return (await checar(
    // p_fim aceita NULL no SQL (contrato sem prazo); o gerador de tipos não expressa isso
    supabase.rpc('renovar_contrato', { p_contrato: id, p_inicio: inicio, p_fim: (fim || null) as string, p_valor: valor, p_numero: numero || undefined })
  )) as string;
}

/**
 * Contrato e itens cobertos numa transação só (função salvar_contrato do banco):
 * cria ou atualiza o contrato, inclui os itens novos e exclui os que saíram.
 * Se algo falhar, nada fica gravado e a tela desfaz a alteração.
 */
async function salvarContratoDb(c: Contrato) {
  if (!supabase) return;
  await checar(
    supabase.rpc('salvar_contrato', {
      p_contrato: json(linhaContrato(c)),
      p_itens: json(c.itens.map((i) => ({
        ativo_id: i.ativoId || null,
        licenca_id: i.licencaId || null,
        // Só o administrador grava a quantidade contratada (o banco ignora a do suporte)
        ...(i.licencaId ? { quantidade_contratada: i.quantidadeContratada ?? null } : {}),
      }))),
    })
  );
}

export const insertContratoDb = (c: Contrato) => salvarContratoDb(c);

export const updateContratoDb = (_antes: Contrato, depois: Contrato) => salvarContratoDb(depois);

/** Exclui o contrato (os itens saem junto) e o arquivo dele */
export async function deleteContratoDb(c: Contrato) {
  await excluir('contratos', c.id);
  if (c.arquivoCaminho) await removerArquivosDb([c.arquivoCaminho]).catch(() => undefined);
}

const linhaFatura = (f: Fatura): TablesInsert<'faturas'> => ({
  id: f.id,
  licenca_id: f.licencaId || null,
  contrato_id: f.contratoId || null,
  ...(f.pedidoId ? { pedido_id: f.pedidoId } : {}),
  competencia: f.competencia,
  valor: f.valor,
  vencimento: f.vencimento,
  pago_em: f.pagoEm || null,
  status: f.status,
  numero_documento: f.numeroDocumento?.trim() || null,
  observacoes: f.observacoes?.trim() || null,
  moeda: f.moeda || 'BRL',
  valor_moeda: f.moeda && f.moeda !== 'BRL' ? f.valorMoeda ?? null : null,
  forma_pagamento: f.formaPagamento || null,
  // Só vai quando existe (assim o lançamento funciona mesmo antes da coluna existir no banco)
  ...(f.status === 'paga' && f.valorPago != null ? { valor_pago: f.valorPago } : {}),
  // Seção 17: campos novos só vão quando preenchidos (funciona antes da migration)
  ...secao17Fatura(f),
});

function secao17Fatura(f: Fatura): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (f.fornecedorId) out.fornecedor_id = f.fornecedorId;
  if (f.descricao?.trim()) out.descricao = f.descricao.trim();
  if (f.departamentoId) out.departamento_id = f.departamentoId;
  if (f.categoriaDespesa) out.categoria_despesa = f.categoriaDespesa;
  if (f.ativoId) out.ativo_id = f.ativoId;
  if (f.natureza) out.natureza = f.natureza;
  if (f.naturezaManual) {
    out.natureza_manual = true;
    out.natureza_motivo = f.naturezaMotivo?.trim() || null;
  }
  // Seção 26: adicional (com motivo) e fatura de linha
  if (f.linhaId) out.linha_id = f.linhaId;
  if (f.origemGeracao === 'adicional') {
    out.origem_geracao = 'adicional';
    out.motivo_adicional = f.motivoAdicional?.trim() || null;
  }
  return out;
}

export async function fetchFaturasFromDb(): Promise<Fatura[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('faturas').select('*').order('competencia', { ascending: false }).order('id'));
  if (error) return erroDeLeitura(error);
  return (data || []).map((l) => ({
    id: l.id,
    licencaId: l.licenca_id || undefined,
    contratoId: l.contrato_id || undefined,
    pedidoId: l.pedido_id || undefined,
    competencia: l.competencia,
    valor: Number(l.valor) || 0,
    vencimento: l.vencimento,
    pagoEm: l.pago_em || undefined,
    status: l.status as StatusFatura,
    numeroDocumento: l.numero_documento || undefined,
    arquivoCaminho: l.arquivo_caminho || undefined,
    observacoes: l.observacoes || undefined,
    criadoPor: l.criado_por || undefined,
    criadoEm: l.criado_em,
    moeda: (l.moeda || 'BRL') as Moeda,
    valorMoeda: l.valor_moeda != null ? Number(l.valor_moeda) : undefined,
    formaPagamento: (l.forma_pagamento || undefined) as FormaPagamento | undefined,
    estornoMotivo: l.estorno_motivo || undefined,
    valorPago: l.valor_pago != null ? Number(l.valor_pago) : undefined,
    ...lerSecao17Fatura(l as unknown as Record<string, unknown>),
  }));
}

function lerSecao17Fatura(l: Record<string, unknown>): Partial<Fatura> {
  const t = (v: unknown) => (v == null || v === '' ? undefined : String(v));
  return {
    fornecedorId: t(l.fornecedor_id),
    descricao: t(l.descricao),
    departamentoId: t(l.departamento_id),
    categoriaDespesa: t(l.categoria_despesa) as Fatura['categoriaDespesa'],
    ativoId: t(l.ativo_id),
    natureza: t(l.natureza) as Fatura['natureza'],
    naturezaManual: l.natureza_manual === true ? true : undefined,
    naturezaMotivo: t(l.natureza_motivo),
    linhaId: t(l.linha_id),
    origemGeracao: t(l.origem_geracao) as Fatura['origemGeracao'],
    motivoAdicional: t(l.motivo_adicional),
  };
}

// ---------------------------------------------------------------------------
// Seção 6 · Unidades, anexos de contrato, linhas, estoque e histórico.
// Antes da migration as tabelas não existem: leitura devolve lista vazia.
// ---------------------------------------------------------------------------
const linhaUnidade = (u: Unidade): TablesInsert<'unidades'> => ({
  id: u.id,
  nome: u.nome.trim(),
  endereco: u.endereco?.trim() || null,
  cidade: u.cidade?.trim() || null,
  uf: u.uf?.trim() || null,
  cep: u.cep?.trim() || null,
  observacoes: u.observacoes?.trim() || null,
  ativo: u.ativo,
});

export async function fetchUnidadesFromDb(): Promise<Unidade[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('unidades').select('*').order('nome').order('id'));
  if (error) return erroDeLeitura(error);
  return (data || []).map((l) => ({
    id: l.id,
    nome: l.nome,
    endereco: l.endereco || undefined,
    cidade: l.cidade || undefined,
    uf: l.uf || undefined,
    cep: l.cep || undefined,
    observacoes: l.observacoes || undefined,
    ativo: l.ativo,
  }));
}
export async function insertUnidadeDb(u: Unidade) {
  if (!supabase) return;
  await checar(supabase.from('unidades').insert(linhaUnidade(u)));
}
export async function updateUnidadeDb(antes: Unidade, depois: Unidade) {
  await atualizar('unidades', depois.id, camposAlterados(linhaUnidade(antes), linhaUnidade(depois)));
}

export async function fetchAnexosContratoFromDb(): Promise<AnexoContrato[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('contrato_anexos').select('*').order('criado_em', { ascending: false }).order('id'));
  if (error) return erroDeLeitura(error);
  return (data || []).map((l) => ({
    id: l.id,
    contratoId: l.contrato_id,
    tipo: l.tipo as TipoAnexoContrato,
    descricao: l.descricao || undefined,
    arquivoCaminho: l.arquivo_caminho,
    criadoEm: l.criado_em,
  }));
}

/** Sobe o arquivo para contratos/<id>/ e registra o anexo */
export async function enviarAnexoContratoDb(
  contratoId: string,
  arquivo: File,
  tipo: TipoAnexoContrato,
  descricao?: string
): Promise<AnexoContrato | null> {
  if (!supabase) return null;
  const erro = validarArquivo(arquivo);
  if (erro) throw new Error(erro);
  const caminho = await enviar(`contratos/${contratoId}/${Date.now()}-${arquivo.name.replace(/[^\w.-]+/g, '_')}`, arquivo);
  const linha = { contrato_id: contratoId, tipo, descricao: descricao?.trim() || null, arquivo_caminho: caminho };
  const { data, error } = await supabase.from('contrato_anexos').insert(linha).select('*').single();
  if (error) {
    await removerArquivosDb([caminho]).catch(() => undefined);
    throw error;
  }
  return { id: data.id, contratoId, tipo, descricao: data.descricao || undefined, arquivoCaminho: caminho, criadoEm: data.criado_em };
}

export async function removerAnexoContratoDb(a: AnexoContrato) {
  await excluir('contrato_anexos', a.id);
  await removerArquivosDb([a.arquivoCaminho]).catch(() => undefined);
}

const linhaLinha = (l: LinhaTelefonica): TablesInsert<'linhas_telefonicas'> => ({
  id: l.id,
  numero: l.numero.trim(),
  tipo: l.tipo,
  contrato_id: l.contratoId || null,
  plano: l.plano?.trim() || null,
  franquia: l.franquia?.trim() || null,
  chip: l.chip?.trim() || null,
  ativo_id: l.ativoId || null,
  colaborador_id: l.colaboradorId || null,
  status: l.status,
  valor_mensal: l.valorMensal ?? null,
  centro_custo: l.centroCusto?.trim() || null,
  observacoes: l.observacoes?.trim() || null,
  ...diaVencimentoDb(l.diaVencimento),
});

export async function fetchLinhasFromDb(): Promise<LinhaTelefonica[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('linhas_telefonicas').select('*').order('numero').order('id'));
  if (error) return erroDeLeitura(error);
  return (data || []).map((l) => ({
    id: l.id,
    numero: l.numero,
    tipo: (l.tipo === 'fixa' ? 'fixa' : 'movel') as 'movel' | 'fixa',
    contratoId: l.contrato_id || undefined,
    plano: l.plano || undefined,
    franquia: l.franquia || undefined,
    chip: l.chip || undefined,
    ativoId: l.ativo_id || undefined,
    colaboradorId: l.colaborador_id || undefined,
    status: l.status as LinhaTelefonica['status'],
    valorMensal: l.valor_mensal != null ? Number(l.valor_mensal) : undefined,
    centroCusto: l.centro_custo || undefined,
    observacoes: l.observacoes || undefined,
    criadoEm: l.criado_em,
    diaVencimento: lerDiaVencimento(l),
  }));
}
export async function insertLinhaDb(l: LinhaTelefonica) {
  if (!supabase) return;
  await checar(supabase.from('linhas_telefonicas').insert(linhaLinha(l)));
}
export async function updateLinhaDb(antes: LinhaTelefonica, depois: LinhaTelefonica) {
  await atualizar('linhas_telefonicas', depois.id, camposAlterados(linhaLinha(antes), linhaLinha(depois)));
}
export async function deleteLinhaDb(id: string) {
  await excluir('linhas_telefonicas', id);
}

export async function fetchAtribuicoesLinhaFromDb(): Promise<AtribuicaoLinha[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('linha_atribuicoes').select('*').order('inicio', { ascending: false }).order('id'));
  if (error) return erroDeLeitura(error);
  return (data || []).map((a) => ({
    id: a.id,
    linhaId: a.linha_id,
    colaboradorId: a.colaborador_id,
    inicio: a.inicio || undefined,
    fim: a.fim || undefined,
  }));
}

const linhaEstoque = (i: ItemEstoque): TablesInsert<'estoque_itens'> => ({
  id: i.id,
  nome: i.nome.trim(),
  tipo: i.tipo,
  marca: i.marca?.trim() || null,
  modelo: i.modelo?.trim() || null,
  minimo: i.minimo,
  localizacao: i.localizacao?.trim() || null,
  fornecedor_id: i.fornecedorId || null,
  valor_unitario: i.valorUnitario ?? null,
  observacoes: i.observacoes?.trim() || null,
  ativo: i.ativo,
});

export async function fetchEstoqueFromDb(): Promise<ItemEstoque[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('estoque_itens').select('*').order('nome').order('id'));
  if (error) return erroDeLeitura(error);
  return (data || []).map((l) => ({
    id: l.id,
    nome: l.nome,
    tipo: l.tipo as TipoAcessorio,
    marca: l.marca || undefined,
    modelo: l.modelo || undefined,
    quantidade: l.quantidade,
    minimo: l.minimo,
    localizacao: l.localizacao || undefined,
    fornecedorId: l.fornecedor_id || undefined,
    valorUnitario: l.valor_unitario != null ? Number(l.valor_unitario) : undefined,
    observacoes: l.observacoes || undefined,
    ativo: l.ativo,
  }));
}
/** A quantidade não vai aqui: só muda por movimento */
export async function insertItemEstoqueDb(i: ItemEstoque) {
  if (!supabase) return;
  await checar(supabase.from('estoque_itens').insert(linhaEstoque(i)));
}
export async function updateItemEstoqueDb(antes: ItemEstoque, depois: ItemEstoque) {
  await atualizar('estoque_itens', depois.id, camposAlterados(linhaEstoque(antes), linhaEstoque(depois)));
}
export async function deleteItemEstoqueDb(id: string) {
  await excluir('estoque_itens', id);
}

export async function fetchMovimentosEstoqueFromDb(): Promise<MovimentoEstoque[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('estoque_movimentos').select('*').order('criado_em', { ascending: false }).order('id'));
  if (error) return erroDeLeitura(error);
  return (data || []).map((l) => ({
    id: l.id,
    itemId: l.item_id,
    tipo: l.tipo as TipoMovimentoEstoque,
    quantidade: l.quantidade,
    colaboradorId: l.colaborador_id || undefined,
    chamadoId: l.chamado_id || undefined,
    motivo: l.motivo || undefined,
    criadoPor: l.criado_por || undefined,
    criadoEm: l.criado_em,
  }));
}
export async function insertMovimentoEstoqueDb(m: MovimentoEstoque) {
  if (!supabase) return;
  await checar(supabase.from('estoque_movimentos').insert({
    id: m.id,
    item_id: m.itemId,
    tipo: m.tipo,
    quantidade: m.quantidade,
    colaborador_id: m.colaboradorId || null,
    chamado_id: m.chamadoId || null,
    motivo: m.motivo?.trim() || null,
  }));
}

/** Histórico de alterações de um registro (gatilho no banco; só a T.I. lê) */
export async function fetchEventosCadastroDb(entidade: string, registro: string): Promise<EventoCadastro[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('cadastro_eventos')
    .select('*')
    .eq('entidade', entidade)
    .eq('registro', registro)
    .order('em', { ascending: false })
    .limit(200);
  if (error) return [];
  return (data || []).map((l) => ({
    id: String(l.id),
    entidade: l.entidade,
    registro: l.registro,
    acao: l.acao as EventoCadastro['acao'],
    antes: (l.antes || undefined) as Record<string, unknown> | undefined,
    depois: (l.depois || undefined) as Record<string, unknown> | undefined,
    por: l.por || undefined,
    em: l.em,
  }));
}

/** Seção 6: só o admin desfaz um pagamento (com motivo) */
export async function desfazerPagamentoDb(id: string, motivo: string) {
  if (!supabase) return;
  await checar(supabase.rpc('desfazer_pagamento', { p_fatura: id, p_motivo: motivo }));
}

export async function insertFaturaDb(f: Fatura) {
  if (!supabase) return;
  await checar(supabase.from('faturas').insert(linhaFatura(f)));
}

export async function idsFaturasDaLicencaDb(licencaId: string): Promise<string[]> {
  if (!supabase) return [];
  const data = await checar(supabase.from('faturas').select('id').eq('licenca_id', licencaId));
  return (data || []).map((f) => f.id);
}

/**
 * Cancela as faturas automáticas em aberto da licença, menos as de `manter` (as que já existiam
 * antes de ela esperar pelo contrato). Devolve os ids cancelados.
 */
export async function cancelarFaturasAutomaticasDb(licencaId: string, manter: string[]): Promise<string[]> {
  if (!supabase) return [];
  const data = await checar(supabase.from('faturas').select('id').eq('licenca_id', licencaId).eq('origem_geracao', 'automatica').eq('status', 'a_pagar'));
  const ids = (data || []).map((f) => f.id).filter((id) => !manter.includes(id));
  if (ids.length === 0) return [];
  const feitas = await checar(
    supabase
      .from('faturas')
      .update({ status: 'cancelada', observacoes: 'Cancelada automaticamente: software passou a ser pago por contrato' })
      .in('id', ids)
      .select('id')
  );
  if ((feitas || []).length < ids.length) throw new DbError(SEM_PERMISSAO, '42501');
  return ids;
}

export async function updateFaturaDb(antes: Fatura, depois: Fatura) {
  const [a, d] = [linhaFatura(antes), linhaFatura(depois)];
  const vazio = { departamento_id: null, natureza_manual: false, natureza_motivo: null };
  await atualizar('faturas', depois.id, { ...camposAlterados(a, d), ...camposLimpos(a, d, vazio) });
}

export async function deleteFaturaDb(f: Fatura) {
  await excluir('faturas', f.id);
  if (f.arquivoCaminho) await removerArquivosDb([f.arquivoCaminho]).catch(() => undefined);
}

/**
 * Arquivo do contrato ou da fatura (pastas contratos/<id>/ e faturas/<id>/,
 * só a T.I. envia). Sobe o arquivo, grava o caminho no registro e só então
 * apaga o arquivo anterior. Devolve o caminho novo.
 */
export async function gravarArquivoDb(
  tabela: 'contratos' | 'faturas',
  id: string,
  arquivo: File,
  anterior?: string
): Promise<string> {
  const erro = validarArquivo(arquivo);
  if (erro) throw new DbError(erro, 'validacao');
  // Modo demonstração: arquivo só no navegador
  if (!supabase) return URL.createObjectURL(arquivo);
  const caminho = await enviar(`${tabela}/${id}/${crypto.randomUUID()}-${nomeSeguro(arquivo.name)}`, arquivo);
  try {
    await atualizar(tabela, id, { arquivo_caminho: caminho });
  } catch (err) {
    await removerArquivosDb([caminho]).catch(() => undefined);
    throw err;
  }
  if (anterior && anterior !== caminho) await removerArquivosDb([anterior]).catch(() => undefined);
  return caminho;
}

// ---------------------------------------------------------------------------
// 5. Chamados e mensagens
// ---------------------------------------------------------------------------
const paraMensagem = (m: Tables<'chamado_mensagens'>): TicketMessage => ({
  id: m.id,
  autorId: m.autor_id,
  autorNome: m.autor_nome,
  autorRole: (m.autor_papel || 'colaborador') as UserRole,
  texto: m.texto,
  ehNotaInterna: Boolean(m.eh_nota_interna),
  data: m.data_envio,
  anexos: (m.anexos || []) as unknown as TicketAttachment[],
});

/**
 * A4-12: um chamado pelo id (encerrado fora da janela carregada). O RLS decide quem vê:
 * null = não existe ou sem acesso; falha de leitura lança erro.
 */
export async function fetchTicketPorIdDb(id: string): Promise<Ticket | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await sb.from('chamados').select('*').eq('id', id).maybeSingle();
  if (error) throw new DbError(error.message, error.code);
  if (!data) return null;
  const msgs = await lerTudo(() => sb.from('chamado_mensagens').select('*').eq('chamado_id', id).order('data_envio', { ascending: true }).order('id'));
  if (msgs.error) throw new DbError(msgs.error.message, msgs.error.code || '');
  return deChamado(data, (msgs.data || []).map(paraMensagem));
}

/**
 * Chamados e conversas. `aoFalharConversas`: as conversas não puderam ser lidas (nem na
 * segunda tentativa); os chamados voltam SEM mensagens (nunca uma parte delas).
 */
export async function fetchTicketsFromDb(aoFalharConversas?: () => void): Promise<Ticket[] | null> {
  if (!supabase) return null;
  // A4-10: TODOS os chamados não encerrados (um chamado antigo aberto não sai da fila)
  // mais os encerrados mais recentes (Fase 4, MED-07: não carregar o histórico inteiro).
  const sb = supabase;
  // Corte: criação do 500º encerrado mais recente (null = cabem todos)
  const marco = await sb
    .from('chamados')
    .select('data_criacao')
    .in('status', ['resolvido', 'cancelado'])
    .order('data_criacao', { ascending: false })
    .range(LIMITE_CHAMADOS - 1, LIMITE_CHAMADOS - 1);
  if (marco.error) {
    console.error('Erro ao buscar chamados do Supabase:', marco.error);
    return null;
  }
  const corte = marco.data?.[0]?.data_criacao ?? null;

  // UMA leitura só (abertos + encerrados da janela), paginada pelo último item lido e
  // não por posição: chamado encerrado, reaberto ou criado no meio não desloca nada.
  const data: Tables<'chamados'>[] = [];
  for (let pagina = 0; ; pagina++) {
    let q = sb.from('chamados').select('*');
    if (corte) q = q.or(`status.not.in.(resolvido,cancelado),data_criacao.gte."${corte}"`);
    const ultimo = data[data.length - 1];
    if (ultimo) q = q.or(`data_criacao.gt."${ultimo.data_criacao}",and(data_criacao.eq."${ultimo.data_criacao}",id.gt."${ultimo.id}")`);
    const lida = await q.order('data_criacao', { ascending: true }).order('id').limit(TAMANHO_PAGINA);
    if (lida.error || pagina >= MAX_PAGINAS) {
      console.error('Erro ao buscar chamados do Supabase:', lida.error);
      return null;
    }
    data.push(...(lida.data || []));
    if ((lida.data || []).length < TAMANHO_PAGINA) break;
  }
  data.reverse();

  // Mensagens: as da janela (todas, se ela não encheu) e, fora dela, só as dos
  // chamados abertos mais antigos
  const lerMensagens = (ids?: string[]) =>
    lerTudo(() => {
      let q = sb.from('chamado_mensagens').select('*');
      if (corte) q = ids ? q.in('chamado_id', ids).lt('data_envio', corte) : q.gte('data_envio', corte);
      return q.order('data_envio', { ascending: true }).order('id');
    });
  const antigos = corte ? data.filter((c) => Date.parse(c.data_criacao) < Date.parse(corte)).map((c) => c.id) : [];
  // Os antigos vêm antes (mensagens anteriores ao corte): a ordem da conversa se mantém
  const blocos: (string[] | undefined)[] = [];
  for (let i = 0; i < antigos.length; i += 100) blocos.push(antigos.slice(i, i + 100));
  blocos.push(undefined);
  const lerConversas = async () => {
    const leituras: Awaited<ReturnType<typeof lerMensagens>>[] = [];
    for (let i = 0; i < blocos.length; i += 4) {
      leituras.push(...(await Promise.all(blocos.slice(i, i + 4).map(lerMensagens))));
      if (leituras.some((l) => l.error)) break;
    }
    return leituras;
  };
  let leituras = await lerConversas();
  if (leituras.some((l) => l.error)) leituras = await lerConversas();
  const msgsError = leituras.find((l) => l.error)?.error;

  const messagesByTicketId: Record<string, TicketMessage[]> = {};
  if (msgsError) {
    console.error('Erro ao buscar mensagens dos chamados:', msgsError);
    aoFalharConversas?.();
  } else {
    leituras.flatMap((l) => l.data || []).forEach((m) => {
      (messagesByTicketId[m.chamado_id] ||= []).push(paraMensagem(m));
    });
  }

  return data.map((c) => deChamado(c, messagesByTicketId[c.id] || []));
}

function deChamado(t: Tables<'chamados'>, mensagens: TicketMessage[]): Ticket {
  return {
    id: t.id,
    codigo: t.codigo,
    titulo: t.titulo,
    descricao: t.descricao,
    tipo: t.tipo as TicketType,
    categoria: t.categoria,
    prioridade: t.prioridade as TicketPriority,
    status: t.status as TicketStatus,
    solicitanteId: t.solicitante_id,
    solicitanteNome: t.solicitante_nome,
    solicitanteEmail: t.solicitante_email,
    solicitanteCargo: t.solicitante_cargo,
    solicitanteSetorNome: t.solicitante_setor_nome,
    tecnicoResponsavelId: t.tecnico_responsavel_id || undefined,
    tecnicoResponsavelNome: t.tecnico_responsavel_nome || undefined,
    ativoId: t.ativo_id || undefined,
    softwareId: t.software_id || undefined,
    linhaId: t.linha_id || undefined,
    softwareNome: t.software_nome || undefined,
    onboarding: (t.onboarding || undefined) as unknown as OnboardingData | undefined,
    offboarding: (t.offboarding || undefined) as unknown as OffboardingData | undefined,
    anexos: (t.anexos || []) as unknown as TicketAttachment[],
    mensagens,
    dataCriacao: t.data_criacao,
    dataAtualizacao: t.data_atualizacao,
    colaboradorId: t.colaborador_id || undefined,
    anotacoesProcesso: t.anotacoes_processo || undefined,
    ...camposAtendimento(t),
  };
}

/** 21/12: a solução que falhou, guardada por reabrir_chamado() (jsonb) */
function solucaoAnterior(j: Json | null | undefined): ResolucaoChamado | undefined {
  if (!j || typeof j !== 'object' || Array.isArray(j)) return undefined;
  const s = j as Record<string, Json | undefined>;
  if (typeof s.solucao !== 'string' || !s.solucao) return undefined;
  const texto = (v: Json | undefined) => (typeof v === 'string' && v ? v : undefined);
  return {
    causa: s.causa as CausaChamado,
    solucao: s.solucao,
    tipo: s.tipo as TipoSolucao,
    proximoPasso: texto(s.proximo_passo),
    tempoMin: typeof s.tempo_min === 'number' ? s.tempo_min : undefined,
    resolvidoPor: texto(s.resolvido_por),
    resolvidoEm: texto(s.resolvido_em),
  };
}

/** Fase 10: solução, cancelamento, avaliação e "aguardando" vindos do banco */
function camposAtendimento(t: Tables<'chamados'>): Partial<Ticket> {
  return {
    resolucao:
      t.resolucao_solucao && t.resolucao_causa && t.resolucao_tipo
        ? {
            causa: t.resolucao_causa as CausaChamado,
            solucao: t.resolucao_solucao,
            tipo: t.resolucao_tipo as TipoSolucao,
            proximoPasso: t.resolucao_proximo_passo || undefined,
            tempoMin: t.resolucao_tempo_min ?? undefined,
            resolvidoPor: t.resolvido_por || undefined,
            resolvidoEm: t.resolvido_em || undefined,
          }
        : undefined,
    solucaoAnterior: solucaoAnterior(t.solucao_anterior),
    cancelamento: t.cancelamento_motivo
      ? {
          motivo: t.cancelamento_motivo as MotivoCancelamento,
          detalhe: t.cancelamento_detalhe || undefined,
          canceladoPor: t.cancelado_por || undefined,
        }
      : undefined,
    reaberturas: t.reaberturas ?? 0,
    avaliacao: t.avaliacao ? { nota: t.avaliacao, comentario: t.avaliacao_comentario || undefined } : undefined,
    aguardandoMotivo: (t.aguardando_motivo as AguardandoMotivo | null) || undefined,
    primeiraRespostaEm: t.primeira_resposta_em || undefined,
  };
}

/** Fase 10 C1: mudanças de situação de todos os chamados visíveis (pausas do prazo) */
export async function fetchEventosStatusDb(): Promise<Record<string, EventoChamado[]>> {
  if (!supabase) return {};
  const sb = supabase;
  const { data, error } = await lerTudo(() =>
    sb
      .from('chamado_eventos')
      .select('*')
      .in('tipo', ['status', 'reaberto', 'resolvido', 'cancelado'])
      .order('criado_em', { ascending: true })
      .order('id')
  );
  if (error || !data) return {};
  const porChamado: Record<string, EventoChamado[]> = {};
  for (const e of data) {
    (porChamado[e.chamado_id] ||= []).push({
      id: e.id,
      chamadoId: e.chamado_id,
      tipo: e.tipo as EventoChamado['tipo'],
      de: e.de || undefined,
      para: e.para || undefined,
      detalhe: e.detalhe || undefined,
      autorId: e.autor_id || undefined,
      criadoEm: e.criado_em,
    });
  }
  return porChamado;
}

// Fase 10: ações do atendimento (funções no banco; validam papel e regras)
export async function resolverChamadoDb(chamadoId: string, d: DadosResolucao) {
  if (!supabase) return;
  await checar(
    supabase.rpc('resolver_chamado', {
      p_chamado: chamadoId,
      p_causa: d.causa,
      p_solucao: d.solucao,
      p_tipo: d.tipo,
      p_proximo_passo: d.proximoPasso || undefined,
      p_tempo_min: d.tempoMin ?? undefined,
    })
  );
}

export async function cancelarChamadoDb(chamadoId: string, motivo: MotivoCancelamento, detalhe?: string) {
  if (!supabase) return;
  await checar(supabase.rpc('cancelar_chamado', { p_chamado: chamadoId, p_motivo: motivo, p_detalhe: detalhe || undefined }));
}

/** 22/12: quem abriu edita título e descrição enquanto o chamado não for encerrado (regra no banco) */
export async function editarMeuChamadoDb(chamadoId: string, titulo: string, descricao: string) {
  if (!supabase) return;
  await checar(supabase.rpc('editar_meu_chamado', { p_chamado: chamadoId, p_titulo: titulo, p_descricao: descricao }));
}

/** Lote 1: admissão/desligamento; com passos feitos, exige a ciência (o banco cria o lembrete) */
export async function cancelarProcessoDb(chamadoId: string, motivo: MotivoCancelamento, detalhe: string, ciente: boolean) {
  if (!supabase) return;
  await checar(
    supabase.rpc('cancelar_processo', { p_chamado: chamadoId, p_motivo: motivo, p_detalhe: detalhe, p_ciente: ciente })
  );
}

export async function reabrirChamadoDb(chamadoId: string, motivo: string) {
  if (!supabase) return;
  await checar(supabase.rpc('reabrir_chamado', { p_chamado: chamadoId, p_motivo: motivo }));
}

export async function avaliarChamadoDb(chamadoId: string, nota: number, comentario?: string) {
  if (!supabase) return;
  await checar(supabase.rpc('avaliar_chamado', { p_chamado: chamadoId, p_nota: nota, p_comentario: comentario || undefined }));
}

/** Um chamado relido do banco (depois de uma ação feita por função) */
export async function fetchChamadoDb(chamadoId: string): Promise<Partial<Ticket> | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('chamados').select('*').eq('id', chamadoId).single();
  if (error || !data) return null;
  return {
    status: data.status as TicketStatus,
    dataAtualizacao: data.data_atualizacao,
    ...camposAtendimento(data),
  };
}

export async function fetchEventosChamadoDb(chamadoId: string): Promise<EventoChamado[]> {
  if (!supabase) return [];
  const sb = supabase;
  const { data, error } = await lerTudo(() =>
    sb.from('chamado_eventos').select('*').eq('chamado_id', chamadoId).order('criado_em', { ascending: true }).order('id')
  );
  if (error || !data) return [];
  return data.map((e) => ({
    id: e.id,
    chamadoId: e.chamado_id,
    tipo: e.tipo as EventoChamado['tipo'],
    de: e.de || undefined,
    para: e.para || undefined,
    detalhe: e.detalhe || undefined,
    autorId: e.autor_id || undefined,
    autorNome: e.autor_nome || undefined,
    criadoEm: e.criado_em,
  }));
}

/** Cria o chamado e devolve o código gerado pelo banco (#CH-AAAA-NNNN) */
export async function insertTicketDb(t: Ticket): Promise<{ codigo: string } | null> {
  if (!supabase) return null;
  return (await checar(
    supabase.from('chamados').insert(linhaChamado(t)).select('codigo').single()
  )) as { codigo: string };
}

export async function updateTicketDb(antes: Ticket, depois: Ticket) {
  await atualizar('chamados', depois.id, camposAlterados(linhaChamado(antes), linhaChamado(depois)));
}

export async function insertTicketMessageDb(chamadoId: string, msg: TicketMessage) {
  if (!supabase) return;
  await checar(supabase.from('chamado_mensagens').insert(linhaMensagem(chamadoId, msg)));
}

/** A mensagem chegou ao banco? (para quando a gravação deu certo e a resposta se perdeu) */
export async function mensagemGravadaDb(id: string): Promise<boolean> {
  if (!supabase) return false;
  const data = await checar(supabase.from('chamado_mensagens').select('id').eq('id', id).maybeSingle());
  return Boolean(data);
}

// ---------------------------------------------------------------------------
// 6. Termos
// ---------------------------------------------------------------------------
export async function fetchTermsFromDb(): Promise<ResponsibilityTerm[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('termos_responsabilidade').select('*').order('data_emissao', { ascending: false }).order('id'));
  if (error) {
    console.error('Erro ao buscar termos do Supabase:', error);
    return null;
  }
  return data ? data.map((tm) => ({
    id: tm.id,
    codigo: tm.codigo,
    tipo: tm.tipo as 'entrega' | 'devolucao',
    colaboradorId: tm.colaborador_id,
    colaboradorNome: tm.colaborador_nome,
    colaboradorMatricula: tm.colaborador_matricula,
    colaboradorCargo: tm.colaborador_cargo,
    colaboradorSetorNome: tm.colaborador_setor_nome,
    ativoIds: (tm.ativo_ids || []) as string[],
    // data_emissao é timestamptz: guardar o dia local (o termo gerado em 21/12 aparecia 20/12)
    dataEmissao: diaLocal(tm.data_emissao),
    statusAssinatura: (tm.status_assinatura === 'assinado' ? 'assinado' : 'gerado') as 'gerado' | 'assinado',
    arquivoAssinadoUrl: tm.arquivo_url || undefined,
    responsavelTIId: tm.responsavel_ti_id,
    responsavelTINome: tm.responsavel_ti_nome,
    chamadoId: tm.chamado_id || undefined,
    itens: (tm.itens || []) as unknown as ItemTermo[],
    observacoes: tm.observacoes || undefined,
    localUnidade: tm.local_unidade || undefined,
    docCodigo: tm.doc_codigo || undefined,
    docVersao: tm.doc_versao || undefined,
    docReferencia: tm.doc_referencia || undefined,
    docTitulo: tm.doc_titulo || undefined,
    textoClausula: tm.texto_clausula || undefined,
    hashConteudo: tm.hash_conteudo || undefined,
    aceiteColaboradorEm: tm.aceite_colaborador_em || undefined,
    aceiteTiEm: tm.aceite_ti_em || undefined,
    contestacaoMotivo: tm.contestacao_motivo || undefined,
    contestacaoEm: tm.contestacao_em || undefined,
    contestacaoResposta: tm.contestacao_resposta || undefined,
    contestacaoRespondidaEm: tm.contestacao_respondida_em || undefined,
    aceiteTiPor: tm.aceite_ti_por || undefined,
    aceiteTiNome: (tm as { aceite_ti_nome?: string | null }).aceite_ti_nome || undefined,
    formaAssinatura: (tm.forma_assinatura || 'pendente') as ResponsibilityTerm['formaAssinatura'],
    motivoDispensa: tm.motivo_dispensa || undefined,
    dataAssinatura: tm.data_assinatura || undefined,
    canceladoEm: tm.cancelado_em || undefined,
    canceladoPor: tm.cancelado_por || undefined,
    cancelamentoMotivo: tm.cancelamento_motivo || undefined,
    substituidoPor: tm.substituido_por || undefined,
  })) : [];
}

/** Lote 1: cancela (ou marca como substituído) o termo; o anterior fica no histórico */
export async function cancelarTermoDb(termoId: string, motivo: string, substitutoId?: string) {
  if (!supabase) return;
  await checar(
    supabase.rpc('cancelar_termo', { p_termo: termoId, p_motivo: motivo, p_substituto: substitutoId || undefined })
  );
}

/** Cria o termo e devolve o código gerado pelo banco (#TR-AAAA-NNNN) */
export async function insertTermDb(tm: ResponsibilityTerm): Promise<{ codigo: string } | null> {
  if (!supabase) return null;
  return (await checar(
    supabase.from('termos_responsabilidade').insert(linhaTermo(tm)).select('codigo').single()
  )) as { codigo: string };
}

export async function updateTermDb(antes: ResponsibilityTerm, depois: ResponsibilityTerm) {
  const diff = camposAlterados(linhaTermo(antes), linhaTermo(depois));
  if (diff.status_assinatura === 'assinado') diff.data_assinatura = new Date().toISOString();
  await atualizar('termos_responsabilidade', depois.id, diff);
}

// ---------------------------------------------------------------------------
// 7. Configurações da empresa (linha única)
// ---------------------------------------------------------------------------
// Leitura por coluna: sem login só o que a tela de login usa; com login tudo, menos as premissas
// financeiras e a vida útil (vêm por função do banco, só para T.I. e Compras)
const COLUNAS_CONFIG_PUBLICAS = 'id, razao_social, nome_fantasia, logo_url';
const COLUNAS_CONFIG =
  'id, razao_social, nome_fantasia, cnpj, endereco, cidade_uf, cep, email_ti, telefone_ti, texto_termo_entrega, texto_termo_devolucao, ' +
  'campos_personalizados, doc_entrega, doc_devolucao, logo_url, sla, termo_exige';

export async function fetchSettingsFromDb(): Promise<CompanySettings | null> {
  if (!supabase) return null;
  const { data: sessao } = await supabase.auth.getSession();
  const logado = !!sessao.session;
  const { data: linha, error } = await supabase
    .from('configuracoes_empresa')
    .select(logado ? COLUNAS_CONFIG : COLUNAS_CONFIG_PUBLICAS)
    .limit(1)
    .maybeSingle();
  if (error || !linha) {
    return null;
  }
  const data = linha as unknown as Tables<'configuracoes_empresa'>;
  // Limpeza (04/12): premissas financeiras e vida útil são regras fixas (padrões legais)
  const premissas: unknown = undefined;
  const vida: unknown = undefined;
  return {
    razaoSocial: data.razao_social,
    nomeFantasia: data.nome_fantasia,
    cnpj: data.cnpj,
    endereco: data.endereco,
    cidadeUF: data.cidade_uf,
    cep: data.cep,
    emailTI: data.email_ti,
    telefoneTI: data.telefone_ti,
    textoTermoEntrega: data.texto_termo_entrega,
    textoTermoDevolucao: data.texto_termo_devolucao,
    camposPersonalizados: (data.campos_personalizados || []) as unknown as CustomFieldDefinition[],
    docEntrega: (data.doc_entrega || undefined) as unknown as ModeloDocumento | undefined,
    docDevolucao: (data.doc_devolucao || undefined) as unknown as ModeloDocumento | undefined,
    logoUrl: data.logo_url || undefined,
    sla: (data.sla || undefined) as CompanySettings['sla'],
    // Limpeza (04/12): o que exige termo virou regra fixa (computador, celular e monitor); termo_exige não é lido
    vidaUtil: (vida || undefined) as CompanySettings['vidaUtil'],
    premissasFinanceiras: (premissas || undefined) as CompanySettings['premissasFinanceiras'],
    ...(logado ? await lerDominiosEmpresa() : {}),
  };
}

/** Seção 29: site, domínios e padrão do e-mail (consulta à parte: antes da migration as colunas não existem) */
async function lerDominiosEmpresa(): Promise<Partial<CompanySettings>> {
  if (!supabase) return {};
  const r = await supabase.from('configuracoes_empresa').select('site, dominios_email, padrao_email').limit(1).maybeSingle();
  if (r.error || !r.data) return {};
  const d = r.data as { site?: string | null; dominios_email?: string[] | null; padrao_email?: string | null };
  // 13.4b: domínio sugerido pelo sistema fica a confirmar (consulta à parte: antes do SQL a coluna não existe)
  const c = await supabase.from('configuracoes_empresa').select('dominios_confirmados').limit(1).maybeSingle();
  const confirmados = c.error || !c.data ? true : (c.data as { dominios_confirmados?: boolean }).dominios_confirmados !== false;
  // 08/12: padrão da tag (consulta à parte: antes do SQL a coluna não existe)
  const pt = await supabase.from('configuracoes_empresa').select('padrao_tag').limit(1).maybeSingle();
  const padraoTag = pt.error || !pt.data ? undefined : ((pt.data as { padrao_tag?: CompanySettings['padraoTag'] | null }).padrao_tag || undefined);
  // Seção 64: boas-vindas já vistas (consulta à parte: antes do SQL a coluna não existe; aí não mostra)
  const bv = await supabase.from('configuracoes_empresa').select('boas_vindas_em').limit(1).maybeSingle();
  const boasVindasEm = bv.error || !bv.data ? undefined : (bv.data as { boas_vindas_em?: string | null }).boas_vindas_em ?? null;
  // Lote 2: base da configuração inicial (idem: antes do SQL, ausente e o cartão conta como antes)
  const bc = await supabase.from('configuracoes_empresa').select('configuracao_inicial_base').limit(1).maybeSingle();
  const baseConfiguracaoInicial =
    bc.error || !bc.data
      ? undefined
      : ((bc.data as { configuracao_inicial_base?: string[] | null }).configuracao_inicial_base ?? null);
  return {
    boasVindasEm,
    baseConfiguracaoInicial,
    site: d.site || undefined,
    dominiosEmail: d.dominios_email || [],
    padraoEmail: (d.padrao_email || 'nome.sobrenome') as PadraoEmail,
    dominiosConfirmados: confirmados,
    padraoTag,
  };
}

export async function saveSettingsDb(st: CompanySettings) {
  if (!supabase) return;
  const data = await checar(
    supabase
      .from('configuracoes_empresa')
      .upsert({
        razao_social: st.razaoSocial,
        nome_fantasia: st.nomeFantasia,
        cnpj: st.cnpj,
        endereco: st.endereco,
        cidade_uf: st.cidadeUF,
        cep: st.cep,
        email_ti: st.emailTI,
        telefone_ti: st.telefoneTI,
        texto_termo_entrega: st.textoTermoEntrega,
        texto_termo_devolucao: st.textoTermoDevolucao,
        campos_personalizados: json(st.camposPersonalizados || []),
        ...(st.docEntrega ? { doc_entrega: json(st.docEntrega) } : {}),
        ...(st.docDevolucao ? { doc_devolucao: json(st.docDevolucao) } : {}),
        // Seção 9.5: só vai quando configurado (antes da migration a coluna não existe)
        ...(st.termoExige ? { termo_exige: json(st.termoExige) } : {}),
        logo_url: st.logoUrl || null,
        sla: st.sla ? json(st.sla) : null,
        updated_at: new Date().toISOString(),
        // Seção 29: só vão quando preenchidos (funciona antes da migration)
        ...((st.padraoEmail ? { site: st.site?.trim() || null, dominios_email: st.dominiosEmail || [], padrao_email: st.padraoEmail } : {}) as Record<string, unknown>),
        // 13.4b: salvar as Configurações confirma o domínio sugerido
        ...((st.dominiosConfirmados !== undefined ? { dominios_confirmados: st.dominiosConfirmados } : {}) as Record<string, unknown>),
        // 08/12: só vai quando configurado (antes do SQL a coluna não existe)
        ...((st.padraoTag !== undefined ? { padrao_tag: st.padraoTag ? json(st.padraoTag) : null } : {}) as Record<string, unknown>),
        // Seção 64: só vai quando definido (antes do SQL a coluna não existe)
        ...((st.boasVindasEm !== undefined ? { boas_vindas_em: st.boasVindasEm } : {}) as Record<string, unknown>),
        // Lote 2: idem para a base da configuração inicial
        ...((st.baseConfiguracaoInicial !== undefined
          ? { configuracao_inicial_base: st.baseConfiguracaoInicial ? json(st.baseConfiguracaoInicial) : null }
          : {}) as Record<string, unknown>),
        // Fase 13.1: uma linha por empresa (empresa_id da tela, posto em empresaDaTela.ts)
      } as TablesInsert<'configuracoes_empresa'>, { onConflict: 'empresa_id' })
      .select('id')
  );
  if (!data || (data as unknown[]).length === 0) throw new DbError(SEM_PERMISSAO, '42501');
  // Vida útil e premissas financeiras (seção 17) não vão no upsert: a leitura por coluna as esconde da tabela
  if (st.vidaUtil || st.premissasFinanceiras) {
    await checar(
      supabase.rpc('salvar_premissas_financeiras', {
        p_premissas: st.premissasFinanceiras ? json(st.premissasFinanceiras) : null,
        p_vida_util: st.vidaUtil ? json(st.vidaUtil) : null,
      })
    );
  }
}

// ---------------------------------------------------------------------------
// 7b. Arquivos no Storage privado (Fase 3 · MED-04)
// ---------------------------------------------------------------------------
const BUCKET = 'documentos';
export const TIPOS_ARQUIVO_ACEITOS = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain'];
export const TAMANHO_MAXIMO_ARQUIVO = 10 * 1024 * 1024;

/** Valida tipo e tamanho antes de enviar (o bucket valida de novo no servidor) */
export function validarArquivo(arquivo: File): string | null {
  if (!TIPOS_ARQUIVO_ACEITOS.includes(arquivo.type)) {
    return `"${arquivo.name}": tipo não aceito. Envie PDF, PNG, JPG, WEBP ou TXT.`;
  }
  if (arquivo.size > TAMANHO_MAXIMO_ARQUIVO) {
    return `"${arquivo.name}": maior que 10 MB.`;
  }
  return null;
}

const nomeSeguro = (nome: string) =>
  nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);

/** Nome para mostrar a partir do caminho no Storage (sem a pasta e sem o prefixo aleatório) */
export const nomeDoArquivo = (caminho: string) =>
  caminho.startsWith('blob:') ? 'arquivo' : (caminho.split('/').pop() || caminho).replace(/^[0-9a-f-]{36}-/i, '');

export const formatarTamanho = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// Fase 13.1: cada empresa tem a sua pasta no Storage (<empresa>/ativos/..., <empresa>/termos/...).
// Os arquivos antigos (sem a pasta) continuam valendo para a empresa nº 1.
let pastaEmpresa: Promise<string> | null = null;
/** 13.2: ao trocar de empresa, a próxima gravação de arquivo relê a pasta */
export function esquecerEmpresaAtual() {
  pastaEmpresa = null;
}
async function pastaDaEmpresa(): Promise<string> {
  if (!supabase) return '';
  const daTela = empresaDaTela();
  if (daTela) return daTela;
  if (!pastaEmpresa) {
    const cliente = supabase;
    pastaEmpresa = (async () => {
      const { data, error } = await cliente.rpc('empresa_atual');
      if (error || !data) throw new DbError('Não foi possível identificar a empresa para enviar o arquivo.', 'validacao');
      return String(data);
    })();
    pastaEmpresa.catch(() => {
      pastaEmpresa = null;
    });
  }
  return pastaEmpresa;
}

/** Sobe o arquivo na pasta da empresa e devolve o caminho gravado (é ele que vai para o banco) */
async function enviar(caminho: string, arquivo: File): Promise<string> {
  if (!supabase) return caminho;
  const final = `${await pastaDaEmpresa()}/${caminho}`;
  await checar(
    supabase.storage.from(BUCKET).upload(final, arquivo, { contentType: arquivo.type, upsert: false })
  );
  return final;
}

/** Anexo de chamado: vai para a pasta da própria pessoa (usuarios/<uid>/...) */
export async function enviarAnexoDb(arquivo: File, authUserId: string | undefined) {
  const erro = validarArquivo(arquivo);
  if (erro) throw new DbError(erro, 'validacao');
  const id = `att-${crypto.randomUUID()}`;
  const base = {
    id,
    nome: arquivo.name,
    tipo: arquivo.type,
    tamanho: formatarTamanho(arquivo.size),
    dataUpload: new Date().toISOString(),
  };
  if (!supabase || !authUserId) {
    // Modo demonstração: arquivo só no navegador
    return { ...base, url: URL.createObjectURL(arquivo) };
  }
  const caminho = await enviar(`usuarios/${authUserId}/${crypto.randomUUID()}-${nomeSeguro(arquivo.name)}`, arquivo);
  return { ...base, url: '', caminho };
}

/** Remove arquivos do Storage (usado para desfazer anexos de um chamado que não foi aberto) */
export async function removerArquivosDb(caminhos: string[]) {
  if (!supabase || caminhos.length === 0) return;
  await checar(supabase.storage.from(BUCKET).remove(caminhos));
}

/** Termo assinado: só TI envia (termos/<termo_id>/...); devolve o caminho */
export async function enviarTermoAssinadoDb(termoId: string, arquivo: File): Promise<string> {
  const erro = validarArquivo(arquivo);
  if (erro) throw new DbError(erro, 'validacao');
  if (!supabase) return URL.createObjectURL(arquivo);
  return enviar(`termos/${termoId}/${crypto.randomUUID()}-${nomeSeguro(arquivo.name)}`, arquivo);
}

/** Fase 11: anexo da cotação (pedidos/<pedido_id>/...; só a T.I. envia); devolve o caminho */
export async function enviarAnexoPedidoDb(pedidoId: string, arquivo: File): Promise<string> {
  const erro = validarArquivo(arquivo);
  if (erro) throw new DbError(erro, 'validacao');
  if (!supabase) return URL.createObjectURL(arquivo);
  return enviar(`pedidos/${pedidoId}/${crypto.randomUUID()}-${nomeSeguro(arquivo.name)}`, arquivo);
}

/** Achado 22/12 (item 43): anexo da conversa do pedido por quem não é T.I./Compras
 *  (pedidos/<pedido_id>/conversa/<o próprio login>/...; o banco confere a pasta) */
export async function enviarAnexoConversaPedidoDb(pedidoId: string, arquivo: File): Promise<string> {
  const erro = validarArquivo(arquivo);
  if (erro) throw new DbError(erro, 'validacao');
  if (!supabase) return URL.createObjectURL(arquivo);
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) throw new DbError('Entre de novo para anexar o arquivo.', 'validacao');
  return enviar(`pedidos/${pedidoId}/conversa/${uid}/${crypto.randomUUID()}-${nomeSeguro(arquivo.name)}`, arquivo);
}

/** Anexo da licença (licencas/<licenca_id>/...; só a T.I. envia); devolve o caminho */
export async function enviarAnexoLicencaDb(licencaId: string, arquivo: File): Promise<string> {
  const erro = validarArquivo(arquivo);
  if (erro) throw new DbError(erro, 'validacao');
  if (!supabase) return URL.createObjectURL(arquivo);
  return enviar(`licencas/${licencaId}/${crypto.randomUUID()}-${nomeSeguro(arquivo.name)}`, arquivo);
}

/** 09/12: arquivo do Imobilizado (imobilizado/<lote>/...: NF em PDF/XML ou foto; Compras e o dono da conta enviam) */
export async function enviarArquivoImobilizadoDb(pasta: string, original: File): Promise<string> {
  // A NF eletrônica também vem em XML (o bucket aceita XML desde a migration 20270109)
  const xml = /\.xml$/i.test(original.name) || /xml/.test(original.type);
  const arquivo = xml && original.type !== 'application/xml' ? new File([original], original.name, { type: 'application/xml' }) : original;
  const erro = xml ? (arquivo.size > TAMANHO_MAXIMO_ARQUIVO ? `"${arquivo.name}": maior que 10 MB.` : null) : validarArquivo(arquivo);
  if (erro) throw new DbError(erro, 'validacao');
  if (!supabase) return URL.createObjectURL(arquivo);
  return enviar(`imobilizado/${pasta}/${crypto.randomUUID()}-${nomeSeguro(arquivo.name)}`, arquivo);
}

/** Gera um link temporário (5 min) para um arquivo do Storage, respeitando a RLS */
export async function linkTemporarioDb(caminhoOuUrl: string): Promise<string> {
  if (!supabase || /^(https?:|blob:)/.test(caminhoOuUrl)) return caminhoOuUrl;
  const data = await checar(supabase.storage.from(BUCKET).createSignedUrl(caminhoOuUrl, 300));
  return (data as { signedUrl: string }).signedUrl;
}

// ---------------------------------------------------------------------------
// 7c. Processos (Fase 3): offboarding automático e LGPD
// ---------------------------------------------------------------------------
export interface ResumoOffboarding {
  colaboradorId: string;
  ativosDevolvidos: number;
  licencasLiberadas: number;
}

export async function concluirOffboardingDb(chamadoId: string): Promise<ResumoOffboarding | null> {
  if (!supabase) return null;
  return (await checar(supabase.rpc('concluir_offboarding', { p_chamado: chamadoId }))) as unknown as ResumoOffboarding;
}

export async function anonimizarColaboradorDb(colaboradorId: string) {
  if (!supabase) return;
  await checar(supabase.rpc('anonimizar_colaborador', { p_colaborador: colaboradorId }));
}

// ---------------------------------------------------------------------------
// 7d. Fase 6 · Processos guiados (catálogo, checklist, inventário, lembretes)
// ---------------------------------------------------------------------------
export async function fetchCatalogoFromDb(): Promise<CatalogoItem[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('catalogo_itens').select('*').order('tipo').order('ordem').order('id'));
  if (error) {
    console.error('Erro ao buscar catálogo:', error);
    return null;
  }
  return (data || []).map((c) => ({
    id: c.id,
    tipo: c.tipo as TipoCatalogo,
    nome: c.nome,
    descricao: c.descricao || undefined,
    sugeridoOnboarding: c.sugerido_onboarding,
    ativo: c.ativo,
    ordem: c.ordem,
  }));
}

export async function salvarCatalogoItemDb(item: CatalogoItem, novo: boolean) {
  if (!supabase) return;
  const linha = {
    id: item.id,
    tipo: item.tipo,
    nome: item.nome.trim(),
    descricao: item.descricao || null,
    sugerido_onboarding: item.sugeridoOnboarding,
    ativo: item.ativo,
    ordem: item.ordem,
  };
  if (novo) {
    await checar(supabase.from('catalogo_itens').insert(linha));
  } else {
    await atualizar('catalogo_itens', item.id, linha);
  }
}

const mapearItem = (i: {
  id: string; chamado_id: string; tipo: string; titulo: string; detalhe: string | null; sugerido_por: string;
  status: string; observacao: string | null; catalogo_id: string | null; recurso_id: string | null;
  ativo_id: string | null; ativos_extras?: Json; licenca_id: string | null; linha_id?: string | null; identificador: string | null; destino: string | null;
  destino_colaborador_id: string | null; condicao: string | null; lembrete_em: string | null; ordem: number;
  criado_por: string | null; criado_em: string; concluido_por: string | null; concluido_em: string | null;
}): ProcessoItem => ({
  id: i.id,
  chamadoId: i.chamado_id,
  tipo: i.tipo as TipoItemProcesso,
  titulo: i.titulo,
  detalhe: i.detalhe || undefined,
  sugeridoPor: i.sugerido_por as ProcessoItem['sugeridoPor'],
  status: i.status as StatusItemProcesso,
  observacao: i.observacao || undefined,
  catalogoId: i.catalogo_id || undefined,
  recursoId: i.recurso_id || undefined,
  ativoId: i.ativo_id || undefined,
  ativosExtras: Array.isArray(i.ativos_extras) && i.ativos_extras.length ? (i.ativos_extras as string[]) : undefined,
  licencaId: i.licenca_id || undefined,
  linhaId: i.linha_id || undefined,
  identificador: i.identificador || undefined,
  destino: (i.destino || undefined) as DestinoRecurso | undefined,
  destinoColaboradorId: i.destino_colaborador_id || undefined,
  condicao: (i.condicao || undefined) as CondicaoItem | undefined,
  lembreteEm: i.lembrete_em || undefined,
  ordem: i.ordem,
  criadoPor: i.criado_por || undefined,
  criadoEm: i.criado_em,
  concluidoPor: i.concluido_por || undefined,
  concluidoEm: i.concluido_em || undefined,
});

export async function fetchProcessoItensFromDb(): Promise<ProcessoItem[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('processo_itens').select('*').order('chamado_id').order('ordem').order('id'));
  if (error) {
    console.error('Erro ao buscar checklists:', error);
    return null;
  }
  return (data || []).map(mapearItem);
}

/** Salva o checklist montado (rascunho) de um chamado; devolve os itens criados */
export async function inserirProcessoItensDb(chamadoId: string, itens: ProcessoItemRascunho[], ordemInicial = 0) {
  if (!supabase) return null;
  const linhas = itens.map((r, i) => ({
    chamado_id: chamadoId,
    tipo: r.tipo,
    titulo: r.titulo,
    detalhe: r.detalhe || null,
    sugerido_por: r.sugeridoPor,
    catalogo_id: r.catalogoId || null,
    recurso_id: r.recursoId || null,
    ativo_id: r.ativoId || null,
    licenca_id: r.licencaId || null,
    linha_id: r.linhaId || null,
    identificador: r.identificador || null,
    ordem: ordemInicial + i + 1,
  }));
  const data = await checar(supabase.from('processo_itens').insert(linhas).select('*'));
  return (data || []).map(mapearItem);
}

export async function excluirProcessoItemDb(id: string) {
  await excluir('processo_itens', id);
}

export interface DadosRegistroItem {
  colaborador_id?: string;
  identificador?: string;
  ativo_id?: string;
  /** Kit (teclado + mouse): demais peças entregues no mesmo passo */
  ativos_extras?: string[];
  licenca_id?: string;
  destino?: DestinoRecurso;
  destino_colaborador_id?: string;
  condicao?: CondicaoItem;
  lembrete_em?: string;
}

export async function registrarItemProcessoDb(
  itemId: string,
  status: StatusItemProcesso,
  observacao: string | undefined,
  dados: DadosRegistroItem
) {
  if (!supabase) return null;
  return checar(
    supabase.rpc('registrar_item_processo', {
      p_item: itemId,
      p_status: status,
      p_observacao: observacao || undefined,
      p_dados: json(dados),
    })
  );
}

/** Desfaz um passo do checklist: o efeito no inventário é revertido e o passo fica pendente */
export async function desfazerItemProcessoDb(itemId: string, motivo: string, dados: DadosDesfazer = {}) {
  if (!supabase) return null;
  return checar(supabase.rpc('desfazer_item_processo', { p_item: itemId, p_motivo: motivo, p_dados: json(dados) }));
}

/** Corrige um passo já registrado sem desfazer: login/e-mail (conta, grupo) e observação */
export async function corrigirItemProcessoDb(itemId: string, identificador?: string, observacao?: string) {
  if (!supabase) return null;
  return checar(
    supabase.rpc('corrigir_item_processo', { p_item: itemId, p_identificador: identificador || undefined, p_observacao: observacao || undefined })
  );
}

/** Seção 9.2: tira a data agendada de um passo pendente (o registro do passo não apaga datas) */
export async function limparAgendaItemDb(itemId: string) {
  await atualizar('processo_itens', itemId, { lembrete_em: null });
}

/** Admin: reabre admissão/desligamento concluído (motivo obrigatório; desligamento reativa a pessoa) */
export async function reabrirProcessoDb(chamadoId: string, motivo: string) {
  if (!supabase) return;
  await checar(supabase.rpc('reabrir_processo', { p_chamado: chamadoId, p_motivo: motivo }));
}

export async function concluirProcessoDb(chamadoId: string) {
  if (!supabase) return null;
  return (await checar(supabase.rpc('concluir_processo', { p_chamado: chamadoId }))) as unknown as {
    chamado: string;
    termoPendente: boolean;
  };
}

export async function fetchRecursosFromDb(): Promise<ColaboradorRecurso[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('colaborador_recursos').select('*').order('concedido_em').order('id'));
  if (error) {
    console.error('Erro ao buscar inventário de acessos:', error);
    return null;
  }
  return (data || []).map((r) => ({
    id: r.id,
    colaboradorId: r.colaborador_id,
    tipo: r.tipo as ColaboradorRecurso['tipo'],
    catalogoId: r.catalogo_id || undefined,
    nome: r.nome,
    identificador: r.identificador || undefined,
    status: r.status as StatusRecurso,
    concedidoEm: r.concedido_em,
    concedidoPor: r.concedido_por || undefined,
    chamadoConcessao: r.chamado_concessao || undefined,
    encerradoEm: r.encerrado_em || undefined,
    encerradoPor: r.encerrado_por || undefined,
    chamadoEncerramento: r.chamado_encerramento || undefined,
    observacao: r.observacao || undefined,
  }));
}

export async function fetchLembretesFromDb(): Promise<Lembrete[] | null> {
  if (!supabase) return null;
  const sb = supabase;
  const { data, error } = await lerTudo(() => sb.from('lembretes').select('*').order('vence_em').order('id'));
  if (error) return erroDeLeitura(error);
  return (data || []).map((l) => ({
    id: l.id,
    titulo: l.titulo,
    descricao: l.descricao || undefined,
    venceEm: l.vence_em,
    status: l.status as Lembrete['status'],
    chamadoId: l.chamado_id || undefined,
    colaboradorId: l.colaborador_id || undefined,
    ativoId: l.ativo_id || undefined,
    contratoId: l.contrato_id || undefined,
    licencaId: l.licenca_id || undefined,
    linhaId: l.linha_id || undefined,
    itemId: l.item_id || undefined,
    criadoPor: l.criado_por || undefined,
    criadoEm: l.criado_em,
    concluidoPor: l.concluido_por || undefined,
    concluidoEm: l.concluido_em || undefined,
    observacaoConclusao: l.observacao_conclusao || undefined,
  }));
}

export async function criarLembreteDb(
  l: Pick<Lembrete, 'titulo' | 'descricao' | 'venceEm' | 'chamadoId' | 'colaboradorId' | 'ativoId' | 'contratoId' | 'licencaId'>
) {
  if (!supabase) return null;
  const data = await checar(
    supabase
      .from('lembretes')
      .insert({
        titulo: l.titulo,
        descricao: l.descricao || null,
        vence_em: l.venceEm,
        chamado_id: l.chamadoId || null,
        colaborador_id: l.colaboradorId || null,
        ativo_id: l.ativoId || null,
        contrato_id: l.contratoId || null,
        licenca_id: l.licencaId || null,
      })
      .select('id')
      .single()
  );
  return (data as { id: string }).id;
}

export async function encerrarLembreteDb(id: string, status: 'feito' | 'cancelado', observacao?: string) {
  await atualizar('lembretes', id, { status, observacao_conclusao: observacao || null });
}

export async function fetchEventosProcessoDb(chamadoId: string): Promise<ProcessoEvento[]> {
  if (!supabase) return [];
  const data = await checar(
    supabase.from('processo_eventos').select('*').eq('chamado_id', chamadoId).order('em', { ascending: false })
  );
  return (data || []).map((e) => ({
    id: e.id,
    chamadoId: e.chamado_id,
    itemId: e.item_id || undefined,
    acao: e.acao,
    detalhe: (e.detalhe || undefined) as Record<string, unknown> | undefined,
    por: e.por || undefined,
    em: e.em,
  }));
}

export async function aceitarTermoDb(termoId: string) {
  if (!supabase) return null;
  return (await checar(supabase.rpc('aceitar_termo', { p_termo: termoId }))) as unknown as {
    colaborador: boolean;
    ti: boolean;
    assinado: boolean;
    hash: string;
  };
}

/** Entrega A: o colaborador contesta o termo (antes de aceitar), com motivo */
export async function contestarTermoDb(termoId: string, motivo: string) {
  if (!supabase) return;
  await checar(supabase.rpc('contestar_termo', { p_termo: termoId, p_motivo: motivo }));
}

/** Entrega A: a T.I. responde a contestação */
export async function responderContestacaoDb(termoId: string, resposta: string) {
  if (!supabase) return;
  await checar(supabase.rpc('responder_contestacao', { p_termo: termoId, p_resposta: resposta }));
}

export async function dispensarAssinaturaTermoDb(termoId: string, motivo: string) {
  if (!supabase) return;
  await checar(supabase.rpc('dispensar_assinatura_termo', { p_termo: termoId, p_motivo: motivo }));
}

/** Seção 28: o que sai, o que é opcional e o que fica na virada para uso real */
export interface ItemPreviaUsoReal {
  grupo: 'sai' | 'opcional' | 'fica';
  item: string;
  quantidade: number;
}
export async function previaUsoRealDb(): Promise<ItemPreviaUsoReal[]> {
  if (!supabase) throw new DbError('Disponível apenas com o Supabase configurado.', 'validacao');
  const r = await supabase.rpc('previa_uso_real');
  if (r.error) throw new DbError(mensagemDeErro(r.error), 'validacao');
  return ((r.data as { grupo: string; item: string; quantidade: number }[]) || []).map((x) => ({
    grupo: x.grupo as ItemPreviaUsoReal['grupo'],
    item: x.item,
    quantidade: Number(x.quantidade) || 0,
  }));
}

/** Seção 28: vira a base para uso real pela função do servidor (banco, logins e arquivos de teste) */
export async function iniciarUsoRealDb(confirmacao: string, apagarEstrutura: boolean) {
  if (!supabase) throw new DbError('Disponível apenas com o Supabase configurado.', 'validacao');
  const { data, error } = await supabase.functions.invoke('iniciar-uso-real', { body: { confirmacao, apagar_estrutura: apagarEstrutura } });
  if (error) {
    let mensagem = error.message;
    try {
      const corpo = await (error as { context?: Response }).context?.json();
      if (corpo?.erro) mensagem = corpo.erro;
    } catch {
      // mantém a mensagem padrão
    }
    throw new DbError(mensagem, 'validacao');
  }
  return data as { loginsRemovidos: number; loginsComFalha: number; arquivosRemovidos: number; falhaArquivos: boolean };
}

/** 6c: cria o login no Nexus (ou gera nova senha) pela Edge Function; a senha volta uma única vez */
export async function acessoNexusDb(colaboradorId: string, acao: 'criar' | 'redefinir', chamadoId?: string) {
  if (!supabase) throw new DbError('Disponível apenas com o Supabase configurado.', 'validacao');
  const { data, error } = await supabase.functions.invoke('criar-acesso-nexus', {
    body: { colaborador_id: colaboradorId, acao, chamado_id: chamadoId },
  });
  if (error) {
    // A função devolve { erro } com a explicação; o supabase-js a coloca em error.context
    let mensagem = error.message;
    let codigo: string | undefined;
    try {
      const corpo = await (error as { context?: Response }).context?.json();
      if (corpo?.erro) mensagem = corpo.erro;
      codigo = corpo?.codigo;
    } catch {
      // mantém a mensagem padrão
    }
    throw Object.assign(new DbError(mensagem, 'validacao'), { codigo });
  }
  return data as { email: string; senha: string; acao: string };
}

// ---------------------------------------------------------------------------
// 8. Health check
// ---------------------------------------------------------------------------
export interface SupabaseHealthStatus {
  connected: boolean;
  tablesExist: boolean;
  message?: string;
}

export async function checkSupabaseHealth(): Promise<SupabaseHealthStatus> {
  if (!supabase) {
    return {
      connected: false,
      tablesExist: false,
      message: 'Supabase não inicializado. Verifique VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.',
    };
  }
  try {
    const { error } = await supabase.from('departamentos').select('id').limit(1);
    if (error) {
      if (error.message?.includes('does not exist') || error.code === '42P01') {
        return {
          connected: true,
          tablesExist: false,
          message: 'Conectado ao Supabase, mas o Schema SQL ainda não foi executado. Execute o arquivo supabase-schema.sql no SQL Editor do Supabase.',
        };
      }
      return {
        connected: false,
        tablesExist: false,
        message: `Erro ao consultar Supabase: ${error.message}`,
      };
    }
    return {
      connected: true,
      tablesExist: true,
      message: 'Conexão ativa e tabelas prontas no Supabase.',
    };
  } catch (err) {
    return {
      connected: false,
      tablesExist: false,
      message: (err as Error)?.message || 'Falha de comunicação com o Supabase.',
    };
  }
}

// ---------------------------------------------------------------------------
// 9. Limpeza completa (zerar base) — só ti_admin pela RLS. A única chamada é o
// "Zerar dados" de Configurações, que fica oculto quando o Supabase está
// configurado (Fase 0): na prática não roda em produção.
// ---------------------------------------------------------------------------

/** Tabela que ainda não existe (migration não aplicada): não há o que apagar nela */
const tabelaAusente = (error: { code?: string; message?: string }) =>
  error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message || '');

/** Leitura que falhou: devolve null para a tela manter o que já mostra (lista vazia apagaria dados reais) */
function erroDeLeitura(error: { code?: string; message?: string }): null {
  if (!tabelaAusente(error)) console.error('Erro ao ler do banco:', error);
  return null;
}

export async function clearAllDatabaseTables(keepEmployeeEmail?: string) {
  if (!supabase) return;
  // Lote 1: uma função no banco (só ti_admin) apaga tudo numa transação — histórico
  // do chamado, checklist, recursos e assentos incluídos. Ou apaga tudo, ou nada.
  // Baixa patrimonial não se apaga: com baixa registrada, nada é apagado.
  await checar(
    supabase.rpc('limpar_base', { p_confirmacao: 'APAGAR TUDO', p_manter_email: keepEmployeeEmail?.toLowerCase() })
  );
}
