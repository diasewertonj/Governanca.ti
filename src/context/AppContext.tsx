import React, { createContext, useCallback, useContext, useRef, useState, useEffect } from 'react';
import { confirmarDescarte } from '../components/comum/BarraAlteracoes.tsx';
import { avisar as avisarUsuario } from '../components/ui/dialogo.tsx';
import { buscarEAbrirChamado, comAvulsos, comChamado } from '../utils/abrirChamado.ts';
import {
  AnexoAtivo,
  CategoriaAnexoAtivo,
  Asset,
  CatalogoItem,
  ColaboradorRecurso,
  CompanySettings,
  Contrato,
  CustodyHistoryEntry,
  DadosBaixa,
  DadosEncerramentoManutencao,
  DadosManutencao,
  Department,
  Employee,
  Fatura,
  Fornecedor,
  Lembrete,
  ProcessoItem,
  ProcessoItemRascunho,
  ResponsibilityTerm,
  StatusItemProcesso,
  SoftwareLicense,
  Ticket,
  TicketAttachment,
  TicketStatus,
  TicketPriority,
  UserRole,
} from '../types/index.ts';
import { INITIAL_COMPANY_SETTINGS, INITIAL_DEPARTMENTS } from '../data/basePadrao.ts';

// Dados da demonstração (~2.200 linhas): chunk à parte, baixado só quando a demo abre (sem Supabase).
// Assim o pacote de produção não carrega esses dados.
const carregarDemo = () => import('../data/initialData.ts');

import {
  supabase,
  isSupabaseConfigured,
  signInWithGoogleSupabase,
  signInWithPasswordSupabase,
  signOutSupabase,
  solicitarRecuperacaoSenhaSupabase,
  definirSenhaSupabase,
  tipoLinkAuth,
  erroLinkAuth,
  SupabaseAuthUser,
} from '../services/supabase.ts';

import {
  fetchDepartmentsFromDb,
  insertDepartmentDb,
  updateDepartmentDb,
  deleteDepartmentDb,
  fetchEmployeesFromDb,
  insertEmployeeDb,
  updateEmployeeDb,
  atualizarMeuContatoDb,
  deleteEmployeeDb,
  fetchAssetsFromDb,
  insertAssetDb,
  enviarAnexoAtivoDb,
  removerAnexoAtivoDb,
  updateAssetDb,
  fetchLicensesFromDb,
  fetchAtribuicoesLicencaFromDb,
  insertLicenseDb,
  updateLicenseDb,
  ajustarAssentosLicencaDb,
  fetchEventosLicencaDb,
  deleteLicenseDb,
  alocarLicencaDb,
  revogarLicencaDb,
  liberarAssentoDb,
  limparAgendaItemDb,
  fetchTicketsFromDb,
  fetchTicketPorIdDb,
  insertTicketDb,
  updateTicketDb,
  resolverChamadoDb,
  cancelarChamadoDb,
  editarMeuChamadoDb,
  cancelarProcessoDb,
  reabrirChamadoDb,
  avaliarChamadoDb,
  fetchChamadoDb,
  fetchEventosChamadoDb,
  fetchEventosStatusDb,
  insertTicketMessageDb,
  mensagemGravadaDb,
  fetchTermsFromDb,
  insertTermDb,
  updateTermDb,
  fetchSettingsFromDb,
  saveSettingsDb,
  checkSupabaseHealth,
  clearAllDatabaseTables,
  transferirCustodiaDb,
  mensagemDeErro,
  MSG_SESSAO_VENCIDA,
  concluirOffboardingDb,
  anonimizarColaboradorDb,
  ResumoOffboarding,
  SupabaseHealthStatus,
  fetchCatalogoFromDb,
  salvarCatalogoItemDb,
  fetchProcessoItensFromDb,
  inserirProcessoItensDb,
  excluirProcessoItemDb,
  registrarItemProcessoDb,
  desfazerItemProcessoDb,
  corrigirItemProcessoDb,
  DadosRegistroItem,
  concluirProcessoDb,
  reabrirProcessoDb,
  fetchRecursosFromDb,
  fetchLembretesFromDb,
  criarLembreteDb,
  encerrarLembreteDb,
  aceitarTermoDb,
  dispensarAssinaturaTermoDb,
  contestarTermoDb,
  responderContestacaoDb,
  cancelarTermoDb,
  acessoNexusDb,
  fetchFornecedoresFromDb,
  insertFornecedorDb,
  updateFornecedorDb,
  deleteFornecedorDb,
  fetchContratosFromDb,
  insertContratoDb,
  updateContratoDb,
  deleteContratoDb,
  fetchFaturasFromDb,
  gerarFaturasPrevistasDb,
  insertFaturaDb,
  updateFaturaDb,
  cancelarFaturasAutomaticasDb,
  deleteFaturaDb,
  situacaoContratoDb,
  renovarContratoDb,
  desfazerPagamentoDb,
  gravarArquivoDb,
  abrirManutencaoDb,
  registrarManutencaoFeitaDb,
  encerrarManutencaoDb,
  baixarAtivoDb,
  estornarBaixaDb,
  esquecerEmpresaAtual,
} from '../services/supabaseDb.ts';
import { trocouEmOutraAba, trocouNestaAba } from '../services/empresaDaTela.ts';
import { minhasEmpresas, souAdminConta, trocarEmpresaDb, type EmpresaDoLogin } from '../services/empresasDb.ts';
import { avisoDaConta, minhaConta, souPlataforma as souPlataformaDb, type MinhaConta } from '../services/plataformaDb.ts';
import { CATALOGO_PADRAO } from '../utils/processos.ts';
import { processoDestaJanela } from '../utils/janelaProcesso.ts';
import { erroCancelarTermo } from '../utils/termos.ts';
import {
  empilharFicha,
  fecharFichaNaPosicao,
  fecharUltimaDoTipo,
  voltarFechaOutras,
  type FichaAberta,
  type TipoFicha,
} from '../utils/fichas.ts';
import { notaDaManutencao } from '../utils/vinculos.ts';
import type { AguardandoMotivo, AtribuicaoLicenca, DadosResolucao, EventoChamado, EventoLicenca, MotivoCancelamento } from '../types/index.ts';
import { erroAjusteAssentos, quantidadeContratadaDaLicenca } from '../utils/licencas.ts';
import { pagamentoComTotal, valorMoedaNoAjuste } from '../utils/licencaValores.ts';
import { formaCobrancaDe } from '../utils/financeiro.ts';
import {
  aguardandoSolicitante,
  ehProcesso,
  erroCancelamento,
  erroEdicaoChamado,
  erroResolucao,
  passosAReverter,
  podeCancelar,
  podeEditarMeuChamado,
} from '../utils/atendimento.ts';
import { acaoDeReversao, notaMantido, type DadosDesfazer } from '../utils/reversao.ts';
import { rhPodeCancelar } from '../utils/pedidoRh.ts';
import { editarPedidoProcessoDb } from '../services/pedidoRhDb.ts';
import { prazosEfetivos, type PrazosSla } from '../utils/sla.ts';
import { dataDoLembrete, formatDate, isoLocal, plural } from '../utils/formatters.ts';
import { ACESSO_ENCERRADO, SEM_PERFIL, guardarMotivoLogin } from '../utils/mensagensLogin.ts';
import { SENHA_PROVISORIA_VENCIDA, SESSAO_BARRADA, ouvirSessaoBarrada, sessaoEncerrada, situacaoSenha } from '../utils/senhaProvisoria.ts';
import { dataLimiteCancelamento } from '../utils/financeiro.ts';
import { contratoQuePagaLicenca, resumoVinculos, temVinculos, vinculosDoFornecedor } from '../utils/contratos.ts';
import { erroDuplicadoAtivo } from '../utils/patrimonio.ts';

/** Resultado de um cadastro que espera o banco */
export type Resultado<T> = { item?: T; erro?: string };
import {
  aplicarAbertura,
  aplicarBaixa,
  aplicarEncerramento,
  aplicarEstorno,
  aplicarManutencaoFeita,
  bloqueiosDaBaixa,
  erroAoAbrirManutencao,
  juntarObservacoes,
  novaManutencao,
  statusAoMudarCustodia,
  validarBaixa,
  validarEncerramento,
  validarManutencao,
} from '../utils/cicloVida.ts';

/** Tipo do pedido de senha: link de e-mail ou primeiro login com senha provisória (Fase 6) */
export type TipoLinkSenha = 'recovery' | 'invite' | 'primeiro_acesso';

/** Fase 8: o id do registro criado (manutenção, baixa) ou o motivo da recusa */
export type ResultadoRegistro = { id: string; erro?: undefined } | { erro: string; id?: undefined };

/** Rascunho de edição de um chamado (Fase 5: só grava ao clicar em Salvar) */
export interface AlteracoesChamado {
  status?: TicketStatus;
  tecnicoId?: string; // '' = remover o técnico
  checklist?: Record<string, boolean>; // id do item -> concluído
  aguardandoMotivo?: AguardandoMotivo | ''; // Fase 10: por que está aguardando
  // Fase 9: vínculos do chamado ('' = remover)
  ativoId?: string;
  softwareId?: string;
  colaboradorId?: string;
  linhaId?: string;
  // Entrega A: a T.I. corrige os dados do chamado (com registro no histórico)
  titulo?: string;
  categoria?: string;
  prioridade?: TicketPriority;
}

interface AppContextType {
  // Autenticação e Usuário Atual (Supabase + Perfis)
  supabaseUser: SupabaseAuthUser | null;
  isSupabaseConnected: boolean;
  supabaseHealth: SupabaseHealthStatus | null;
  refreshSupabaseData: () => Promise<void>;
  authLoading: boolean;
  authError: string | null;
  /** Entrou, mas os dados não carregaram (rede): a tela oferece tentar de novo */
  semConexao: boolean;
  // Último erro de gravação no banco (a alteração na tela já foi desfeita)
  dbErro: string | null;
  limparDbErro: () => void;
  loginWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  currentUser: Employee | null;
  currentRole: UserRole;
  login: (email: string, password?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;

  // Entidades
  employees: Employee[];
  departments: Department[];
  assets: Asset[];
  licenses: SoftwareLicense[];
  tickets: Ticket[];
  terms: ResponsibilityTerm[];
  settings: CompanySettings;

  // Ações de Colaboradores
  addEmployee: (employee: Omit<Employee, 'id'>) => Employee;
  cadastrarColaborador: (employee: Omit<Employee, 'id'>) => Promise<{ colaborador?: Employee; erro?: string }>;
  updateEmployee: (id: string, updates: Partial<Employee>) => void;
  salvarColaborador: (id: string, updates: Partial<Employee>) => Promise<string | null>;
  /** Meu perfil: a pessoa grava o próprio telefone/ramal e a foto; devolve o erro ou null */
  salvarMeuContato: (telefone: string, foto: string) => Promise<string | null>;
  updateEmployeeRole: (employeeId: string, role: UserRole) => Promise<boolean>;
  deleteEmployee: (id: string) => { success: boolean; message?: string };

  // Ações de Setores
  addDepartment: (department: Omit<Department, 'id'>) => Department;
  /** Lote 2: setor novo esperando o banco (formulário do colaborador e configurações) */
  cadastrarSetor: (department: Omit<Department, 'id'>) => Promise<Resultado<Department>>;
  updateDepartment: (id: string, updates: Partial<Department>) => Promise<boolean>;
  deleteDepartment: (id: string) => { success: boolean; message?: string };

  // Ações de Ativos
  addAsset: (asset: Omit<Asset, 'id'>) => Asset;
  updateAsset: (id: string, updates: Partial<Asset>) => void;
  /** Fase 8: envia o arquivo e só então mostra o anexo (devolve false se falhar) */
  anexarArquivoAtivo: (
    ativoId: string,
    arquivo: File,
    categoria: CategoriaAnexoAtivo,
    vinculo?: { manutencaoId?: string; baixaId?: string }
  ) => Promise<boolean>;
  removerAnexoAtivo: (anexo: AnexoAtivo) => Promise<boolean>;
  transferAssetCustody: (
    assetId: string,
    newColaboradorId: string | null,
    motivoDevolucao?: string,
    /** Seção 9.6: justificativa do 2º item (fica na entrega, no histórico de custódia) */
    observacaoEntrega?: string
  ) => void;

  // Fase 8 · Manutenção e baixa. As funções do banco mudam o status e a custódia:
  // a tela espera a resposta, e o erro volta em texto para mostrar no formulário.
  abrirManutencao: (ativoId: string, dados: DadosManutencao) => Promise<ResultadoRegistro>;
  registrarManutencaoFeita: (ativoId: string, dados: DadosManutencao & { concluidaEm: string }) => Promise<ResultadoRegistro>;
  encerrarManutencao: (
    manutencaoId: string,
    status: 'concluida' | 'cancelada',
    dados?: DadosEncerramentoManutencao
  ) => Promise<string | null>;
  baixarAtivo: (ativoId: string, dados: DadosBaixa) => Promise<ResultadoRegistro>;
  estornarBaixa: (baixaId: string, motivo: string) => Promise<string | null>;

  // Ações de Licenças
  addLicense: (license: Omit<SoftwareLicense, 'id' | 'assentosAlocados'>) => SoftwareLicense;
  updateLicense: (id: string, updates: Partial<SoftwareLicense>) => void;
  deleteLicense: (id: string) => { success: boolean; message?: string };
  allocateLicense: (licenseId: string, employeeId: string) => Promise<string | null>;
  /** Seção 9.1: o motivo vai para o histórico de assentos */
  revokeLicense: (licenseId: string, employeeId: string, motivo?: string) => void;

  // Ações de Chamados (Service Desk)
  // Assíncrono: o código (#CH-AAAA-NNNN) vem do banco. Devolve null se falhar.
  createTicket: (
    ticket: Omit<Ticket, 'id' | 'codigo' | 'dataCriacao' | 'dataAtualizacao' | 'mensagens'>
  ) => Promise<Ticket | null>;
  addTicketMessage: (
    ticketId: string,
    texto: string,
    ehNotaInterna: boolean,
    anexos?: TicketAttachment[]
  ) => Promise<boolean | null>;
  salvarAlteracoesChamado: (ticketId: string, mudancas: AlteracoesChamado) => void;
  // Fase 10: atendimento documentado (devolvem o erro em texto ou null)
  resolverChamado: (ticketId: string, dados: DadosResolucao) => Promise<string | null>;
  cancelarChamado: (ticketId: string, motivo: MotivoCancelamento, detalhe?: string, ciente?: boolean) => Promise<string | null>;
  /** 22/12: quem abriu edita título e descrição (enquanto não encerrado) */
  editarMeuChamado: (ticketId: string, titulo: string, descricao: string) => Promise<string | null>;
  reabrirChamado: (ticketId: string, motivo: string) => Promise<string | null>;
  avaliarChamado: (ticketId: string, nota: number, comentario?: string) => Promise<string | null>;
  carregarEventosChamado: (ticketId: string) => Promise<EventoChamado[]>;
  // Fase 10 C1: prazos e pausas ("aguardando") de cada chamado
  prazosSla: PrazosSla;
  eventosSla: Record<string, EventoChamado[]>;

  // Fase 5: alterações não salvas
  registrarPendencias: (origem: string, itens: string[]) => void;
  podeDescartarPendencias: () => Promise<boolean>;

  // Fase 13.2: várias empresas
  /** Empresas ativas do login (o seletor aparece com 2 ou mais) */
  empresas: EmpresaDoLogin[];
  /** Administrador da conta: Administração › Empresas e acesso a outras empresas */
  souAdminDaConta: boolean;
  /** 13.4: dono da plataforma (item Plataforma no menu) */
  souPlataforma: boolean;
  /** 13.4b: login só da plataforma (sem empresa): o app mostra só o painel */
  modoPlataforma: boolean;
  /** 13.4: situação da conta do login (aviso de teste, só leitura) */
  contaAtual: MinhaConta | null;
  /** Troca a empresa ativa (pede confirmação se houver alteração não salva) e relê tudo */
  trocarEmpresa: (empresaId: string) => Promise<boolean>;
  /** Relê a lista do seletor (depois de criar empresa ou conceder acesso) */
  recarregarEmpresas: () => Promise<void>;

  // Ações de Termos
  // Assíncrono: o código (#TR-AAAA-NNNN) vem do banco. Devolve null se falhar.
  createTerm: (
    term: Omit<ResponsibilityTerm, 'id' | 'codigo' | 'dataEmissao'>
  ) => Promise<ResponsibilityTerm | null>;
  markTermSigned: (termId: string, arquivoUrl?: string) => void;

  // Fase 3 · Processos
  concluirOffboarding: (ticketId: string) => Promise<ResumoOffboarding | null>;
  anonimizarColaborador: (employeeId: string) => Promise<boolean>;
  precisaDefinirSenha: boolean;
  tipoLinkSenha: TipoLinkSenha | null;

  // Fase 6 · Processos guiados
  catalogo: CatalogoItem[];
  processoItens: ProcessoItem[];
  recursos: ColaboradorRecurso[];
  lembretes: Lembrete[];
  salvarChecklist: (chamadoId: string, itens: ProcessoItemRascunho[]) => Promise<boolean>;
  removerItemProcesso: (itemId: string) => Promise<boolean>;
  /** Devolve a mensagem de erro (ou null se gravou) para mostrar junto do formulário */
  registrarItemProcesso: (
    itemId: string,
    status: StatusItemProcesso,
    observacao: string | undefined,
    dados: DadosRegistroItem
  ) => Promise<string | null>;
  /** Desfaz um passo já registrado: reverte o efeito no inventário e o passo volta a pendente */
  desfazerItemProcesso: (itemId: string, motivo: string, dados?: DadosDesfazer) => Promise<string | null>;
  /** Corrige sem desfazer: login/e-mail (conta, grupo) e observação do passo */
  corrigirItemProcesso: (itemId: string, identificador?: string, observacao?: string) => Promise<string | null>;
  concluirProcesso: (chamadoId: string) => Promise<string | null>;
  reabrirProcesso: (chamadoId: string, motivo: string) => Promise<string | null>;
  /** Seção 9.2: marca (ou tira, com null) a data de um passo pendente; gera o lembrete */
  agendarPasso: (itemId: string, data: string | null, observacao?: string) => Promise<string | null>;
  /** Seção 9.2: anotações fixas do processo */
  salvarAnotacoesProcesso: (chamadoId: string, texto: string) => Promise<string | null>;
  /** 22/12 (achado 12): o RH altera o pedido (só o que mudou; o banco confere o que ainda pode mudar) */
  editarPedidoProcesso: (chamadoId: string, alteracoes: Record<string, unknown>, motivo?: string) => Promise<string | null>;
  /** Seção 9.2: tela própria do processo (no lugar da janela do chamado) */
  processoAberto: string | null;
  abrirProcesso: (chamadoId: string) => void;
  fecharProcesso: () => void;
  acessoNexus: (
    colaboradorId: string,
    acao: 'criar' | 'redefinir',
    chamadoId?: string
  ) => Promise<{ email: string; senha: string } | { erro: string; codigo?: string }>;
  salvarCatalogo: (itens: CatalogoItem[], novosIds: string[]) => Promise<boolean>;
  criarLembrete: (
    l: Pick<Lembrete, 'titulo' | 'descricao' | 'venceEm' | 'chamadoId' | 'colaboradorId' | 'ativoId' | 'contratoId' | 'licencaId'>
  ) => Promise<string | null>;
  encerrarLembrete: (id: string, status: 'feito' | 'cancelado', observacao?: string) => Promise<string | null>;
  aceitarTermo: (termoId: string) => Promise<string | null>;
  dispensarAssinaturaTermo: (termoId: string, motivo: string) => Promise<string | null>;
  contestarTermo: (termoId: string, motivo: string) => Promise<string | null>;
  responderContestacao: (termoId: string, resposta: string) => Promise<string | null>;
  cancelarTermo: (termoId: string, motivo: string, substitutoId?: string) => Promise<string | null>;

  // Fase 8 · Fornecedores, contratos e faturas (só a T.I.; gravação otimista)
  fornecedores: Fornecedor[];
  contratos: Contrato[];
  faturas: Fatura[];
  criarFornecedor: (dados: Omit<Fornecedor, 'id' | 'criadoEm' | 'criadoPor'>) => Fornecedor;
  alterarFornecedor: (id: string, mudancas: Partial<Fornecedor>) => void;
  excluirFornecedor: (id: string) => { success: boolean; message?: string };
  criarContrato: (dados: Omit<Contrato, 'id' | 'criadoEm' | 'criadoPor' | 'arquivoCaminho'>) => Contrato;
  alterarContrato: (id: string, mudancas: Partial<Contrato>) => void;
  excluirContrato: (id: string) => { success: boolean; message?: string };
  lancarFatura: (dados: Omit<Fatura, 'id' | 'criadoEm' | 'criadoPor' | 'arquivoCaminho'>) => Fatura;
  // Lote 1: versões que esperam o banco confirmar (formulário só fecha se gravou)
  cadastrarAtivo: (asset: Omit<Asset, 'id'>) => Promise<Resultado<Asset>>;
  editarAtivo: (id: string, updates: Partial<Asset>) => Promise<string | null>;
  cadastrarLicenca: (license: Omit<SoftwareLicense, 'id' | 'assentosAlocados'>) => Promise<Resultado<SoftwareLicense>>;
  editarLicenca: (id: string, updates: Partial<SoftwareLicense>) => Promise<string | null>;
  /** Único caminho para mudar o total de assentos (ti_admin e compras; motivo obrigatório; grava histórico) */
  /** valorMoeda: licença em outra moeda (senão o banco acompanha os assentos no preço por assento) */
  ajustarAssentosLicenca: (id: string, total: number, valorMensal: number | undefined, motivo: string, valorMoeda?: number) => Promise<string | null>;
  /** Histórico de capacidade e valor da licença (mais recente primeiro) */
  eventosDaLicenca: (id: string) => Promise<EventoLicenca[]>;
  mudarSituacaoLicenca: (id: string, ativa: boolean, motivo?: string) => Promise<string | null>;
  cadastrarFornecedor: (dados: Omit<Fornecedor, 'id' | 'criadoEm' | 'criadoPor'>) => Promise<Resultado<Fornecedor>>;
  editarFornecedor: (id: string, mudancas: Partial<Fornecedor>) => Promise<string | null>;
  cadastrarContrato: (dados: Omit<Contrato, 'id' | 'criadoEm' | 'criadoPor' | 'arquivoCaminho'>) => Promise<Resultado<Contrato>>;
  editarContrato: (id: string, mudancas: Partial<Contrato>) => Promise<string | null>;
  cadastrarFatura: (dados: Omit<Fatura, 'id' | 'criadoEm' | 'criadoPor' | 'arquivoCaminho'>) => Promise<Resultado<Fatura>>;
  editarFatura: (id: string, mudancas: Partial<Fatura>) => Promise<string | null>;
  atribuicoesLicenca: AtribuicaoLicenca[];
  alterarFatura: (id: string, mudancas: Partial<Fatura>) => void;
  excluirFatura: (id: string) => void;
  /** Sobe o arquivo do contrato/fatura (espera o registro novo ser gravado); false se falhar */
  anexarArquivoContrato: (contratoId: string, arquivo: File) => Promise<boolean>;
  anexarArquivoFatura: (faturaId: string, arquivo: File) => Promise<boolean>;
  // Seção 6: encerrar/reabrir/renovar contrato e desfazer pagamento (devolvem erro ou null)
  encerrarContrato: (id: string, motivo: string, em?: string) => Promise<string | null>;
  reabrirContrato: (id: string) => Promise<string | null>;
  renovarContrato: (id: string, inicio: string, fim: string | undefined, valor: number, numero?: string) => Promise<Resultado<Contrato>>;
  desfazerPagamento: (faturaId: string, motivo: string) => Promise<string | null>;
  cancelarFatura: (faturaId: string) => Promise<string | null>;
  /** "Criar contrato agora": cancela as faturas próprias geradas enquanto o contrato não era salvo */
  cancelarFaturasDoCadastro: (licencaId: string, manter: string[]) => Promise<string | null>;

  erroLinkAuth: string | null;
  solicitarRecuperacaoSenha: (email: string) => Promise<{ success: boolean; error?: string }>;
  definirNovaSenha: (senha: string) => Promise<{ success: boolean; error?: string }>;

  // Configurações e Reset
  updateSettings: (updates: Partial<CompanySettings>, opcoes?: { silencioso?: boolean }) => Promise<boolean>;
  resetToInitialData: () => void;
  clearAllDataToProduction: () => Promise<void>;

  // Navegação Relacional 360° e Modais
  // Fase 9: as fichas ficam numa pilha; os set...(id) abrem por cima da atual
  pilhaFichas: FichaAberta[];
  abrirFicha: (ficha: FichaAberta) => void;
  fecharFicha: (posicao: number) => void;
  setSelectedAssetIdFor360: (id: string | null) => void;
  setSelectedSoftwareIdFor360: (id: string | null) => void;
  softwareModalOpen: boolean;
  setSoftwareModalOpen: (open: boolean) => void;
  softwareToEdit: SoftwareLicense | null;
  setSoftwareToEdit: (lic: SoftwareLicense | null) => void;
  setSelectedEmployeeIdFor360: (id: string | null) => void;
  setSelectedTicketIdForDetail: (id: string | null) => void;
  selectedTermForPrint: ResponsibilityTerm | null;
  setSelectedTermForPrint: (term: ResponsibilityTerm | null) => void;
  selectedAssetForQrCode: Asset | null;
  setSelectedAssetForQrCode: (asset: Asset | null) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEYS = {
  USER: 'nexus_user_id',
  // v2: dados de exemplo ampliados (mais softwares e atribuições); o demo recomeça limpo
  EMPLOYEES: 'nexus_employees_v2',
  DEPARTMENTS: 'nexus_departments_v2',
  ASSETS: 'nexus_assets_v2',
  LICENSES: 'nexus_licenses_v2',
  TICKETS: 'nexus_tickets_v2',
  TERMS: 'nexus_terms_v2',
  SETTINGS: 'nexus_settings_v2',
};

// Fase 1: com Supabase (produção), dados de negócio NÃO ficam no navegador.
// O cache só existe no modo demonstração (sem Supabase).
function limparCacheLocal() {
  try {
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
  } catch {
    // armazenamento indisponível (modo privado etc.): nada a limpar
  }
}

if (isSupabaseConfigured) {
  limparCacheLocal();
}

// Funções utilitárias para descartar dados mock legados caso Supabase esteja configurado
function parseStoredOrNull<T>(key: string, isDemoDetector?: (data: T) => boolean): T | null {
  if (isSupabaseConfigured) return null;
  const saved = localStorage.getItem(key);
  if (!saved) return null;
  try {
    const parsed = JSON.parse(saved);
    if (isSupabaseConfigured && isDemoDetector && isDemoDetector(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode; aoTrocarEmpresa?: () => void }> = ({ children, aoTrocarEmpresa }) => {
  // Quando conectado ao Supabase, a base de produção inicia ZERADA (limpa)!
  // Apenas em modo offline/sem chaves o sistema carrega os dados de teste (INITIAL_*).
  const isProduction = isSupabaseConfigured;

  const [employees, setEmployees] = useState<Employee[]>(() => {
    const saved = parseStoredOrNull<Employee[]>(STORAGE_KEYS.EMPLOYEES, (emps) =>
      emps.some((e) => (e.id === 'emp-1' || e.id === 'emp-001') && e.nome === 'Carlos Eduardo Mendes')
    );
    // Demonstração sem cache: os dados de exemplo chegam com carregarDemo() (efeito mais abaixo)
    return saved || [];
  });

  const [departments, setDepartments] = useState<Department[]>(() => {
    const saved = parseStoredOrNull<Department[]>(STORAGE_KEYS.DEPARTMENTS);
    if (saved && saved.length > 0) return saved;
    return INITIAL_DEPARTMENTS;
  });

  const [assets, setAssets] = useState<Asset[]>(() => {
    const saved = parseStoredOrNull<Asset[]>(STORAGE_KEYS.ASSETS, (ast) =>
      ast.some((a) => a.id === 'ast-1' || a.id === 'ast-001')
    );
    // Fase 8: o cache do modo demonstração pode ter manutenções no formato antigo (sem abertaEm)
    if (saved) {
      return saved.map((a) => ({ ...a, historicoManutencao: (a.historicoManutencao || []).filter((m) => Boolean(m.abertaEm)) }));
    }
    return [];
  });

  const [atribuicoesLicenca, setAtribuicoesLicenca] = useState<AtribuicaoLicenca[]>([]);
  // Modo demonstração: histórico de capacidade só em memória (com o banco, vem da tabela licenca_eventos)
  const [eventosLicencaDemo, setEventosLicencaDemo] = useState<EventoLicenca[]>([]);
  const [licenses, setLicenses] = useState<SoftwareLicense[]>(() => {
    const saved = parseStoredOrNull<SoftwareLicense[]>(STORAGE_KEYS.LICENSES, (lic) =>
      lic.some((l) => l.id === 'lic-1' || l.id === 'lic-001')
    );
    return saved || [];
  });

  const [tickets, setTickets] = useState<Ticket[]>(() => {
    const saved = parseStoredOrNull<Ticket[]>(STORAGE_KEYS.TICKETS, (tkt) =>
      tkt.some((t) => t.id === 'tkt-1' || t.id === 'tkt-001')
    );
    return saved || [];
  });

  const [terms, setTerms] = useState<ResponsibilityTerm[]>(() => {
    const saved = parseStoredOrNull<ResponsibilityTerm[]>(STORAGE_KEYS.TERMS, (trm) =>
      trm.some((t) => t.id === 'tr-1' || t.id === 'tr-001')
    );
    return saved || [];
  });

  const [settings, setSettings] = useState<CompanySettings>(() => {
    const saved = parseStoredOrNull<CompanySettings>(STORAGE_KEYS.SETTINGS);
    return saved ? saved : INITIAL_COMPANY_SETTINGS;
  });

  // Usuário Supabase real e Usuário corporativo
  const [supabaseUser, setSupabaseUser] = useState<SupabaseAuthUser | null>(null);
  const [supabaseHealth, setSupabaseHealth] = useState<SupabaseHealthStatus | null>(null);
  // Fase 13.2: empresas do login e troca de empresa
  const [empresas, setEmpresas] = useState<EmpresaDoLogin[]>([]);
  const [souAdminDaConta, setSouAdminDaConta] = useState(false);
  const [souPlataforma, setSouPlataforma] = useState(false);
  const [modoPlataforma, setModoPlataforma] = useState(false);
  const [contaAtual, setContaAtual] = useState<MinhaConta | null>(null);
  const recarregarEmpresas = async () => {
    if (!isSupabaseConfigured) return;
    const [lista, admin, dono, conta] = await Promise.all([minhasEmpresas(), souAdminConta(), souPlataformaDb(), minhaConta()]);
    setEmpresas(lista);
    setSouAdminDaConta(admin);
    setSouPlataforma(dono);
    setContaAtual(conta);
  };
  // Em produção, a tela fica em "carregando" até o Supabase dizer se há sessão
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [semConexao, setSemConexao] = useState(false);
  // Login já aberto nesta tela (o supabase-js repete SIGNED_IN a cada volta para a aba)
  const loginAberto = useRef<string | null>(null);
  // Configurações da empresa lidas do banco: antes disso a tela só tem as de exemplo, que não podem ser gravadas
  const configLida = useRef(false);
  // Fase 3: aberto por link de convite/recuperação -> pedir nova senha antes de tudo
  const [precisaDefinirSenha, setPrecisaDefinirSenha] = useState<boolean>(Boolean(tipoLinkAuth));
  const [tipoLinkSenha, setTipoLinkSenha] = useState<TipoLinkSenha | null>(tipoLinkAuth as TipoLinkSenha | null);

  // Fase 6: catálogo, checklists, inventário de acessos e lembretes
  const [catalogo, setCatalogo] = useState<CatalogoItem[]>(isProduction ? [] : CATALOGO_PADRAO);
  const [processoItens, setProcessoItens] = useState<ProcessoItem[]>([]);
  const [recursos, setRecursos] = useState<ColaboradorRecurso[]>([]);
  const [lembretes, setLembretes] = useState<Lembrete[]>([]);

  // Fase 8: fornecedores, contratos e faturas (no modo demonstração, só em memória)
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [contratos, setContratos] = useState<Contrato[]>([]);
  const [faturas, setFaturas] = useState<Fatura[]>([]);

  // Demonstração: baixa os dados de exemplo e preenche o que não veio do cache do navegador.
  // Até terminar, a tela fica em "carregando" e o cache não grava (não salva listas vazias).
  const [demoPronto, setDemoPronto] = useState(isProduction);
  useEffect(() => {
    if (isProduction) return;
    let ativo = true;
    void carregarDemo().then((d) => {
      if (!ativo) return;
      const semCache = (chave: string) => parseStoredOrNull<unknown>(chave) === null;
      if (semCache(STORAGE_KEYS.EMPLOYEES)) setEmployees(d.INITIAL_EMPLOYEES);
      if (semCache(STORAGE_KEYS.ASSETS)) setAssets(d.INITIAL_ASSETS);
      if (semCache(STORAGE_KEYS.LICENSES)) setLicenses(d.INITIAL_LICENSES);
      if (semCache(STORAGE_KEYS.TICKETS)) setTickets(d.INITIAL_TICKETS);
      if (semCache(STORAGE_KEYS.TERMS)) setTerms(d.INITIAL_TERMS);
      setFornecedores(d.INITIAL_FORNECEDORES);
      setContratos(d.INITIAL_CONTRATOS);
      setFaturas(d.INITIAL_FATURAS);
      setDemoPronto(true);
    });
    return () => {
      ativo = false;
    };
  }, [isProduction]);

  const [currentUserId, setCurrentUserId] = useState<string | null>(() => {
    if (isProduction) return null;
    return localStorage.getItem(STORAGE_KEYS.USER) || 'emp-1';
  });

  // Fase 1 (CRIT-02): o login só ENCONTRA o perfil já cadastrado pela TI/RH.
  // Nunca cria perfil nem define papel pelo navegador.
  const vincularUsuarioComColaborador = (user: SupabaseAuthUser, lista: Employee[]) => {
    const cleanEmail = (user.email || '').toLowerCase();
    const existing = lista.find((e) => e.email.toLowerCase() === cleanEmail);
    if (existing && existing.status !== 'desligado') {
      setAuthError(null);
      setCurrentUserId(existing.id);
      return existing;
    }
    setCurrentUserId(null);
    setAuthError(existing ? ACESSO_ENCERRADO : SEM_PERFIL);
    // A pessoa desligada não lê o próprio cadastro (RLS): o banco diz se o acesso foi encerrado
    if (!existing && supabase) {
      void supabase.rpc('meu_acesso_encerrado').then(({ data }) => {
        if (data === true) setAuthError(ACESSO_ENCERRADO);
      });
    }
    return null;
  };

  const [dbErro, setDbErroBruto] = useState<string | null>(null);
  // Sessão vencida: qualquer "Não foi possível …: <motivo>" vira a mensagem única e clara
  const setDbErro = (m: string | null) => setDbErroBruto(m && /Sua sessão venceu/.test(m) ? MSG_SESSAO_VENCIDA : m);

  // A4-12: chamados abertos pelo id (fora da janela carregada) continuam na lista depois de recarregar
  const chamadosAvulsos = useRef(new Set<string>());
  // Carga dos chamados: devolve como atualizar a lista (null = não leu, fica como está)
  const carregarChamados = async (): Promise<((antes: Ticket[]) => Ticket[]) | null> => {
    let semConversas = false;
    const lista = await fetchTicketsFromDb(() => {
      semConversas = true;
    });
    if (!lista) return null;
    const faltam = [...chamadosAvulsos.current].filter((id) => !lista.some((t) => t.id === id));
    const avulsos = await Promise.all(faltam.map((id) => fetchTicketPorIdDb(id).catch(() => null)));
    const todos = [...lista, ...avulsos.filter((t): t is Ticket => Boolean(t))];
    // Aberto pelo id DURANTE esta carga não está em `todos`: vem da lista que está na tela
    if (!semConversas) return (antes) => comAvulsos(todos, antes, chamadosAvulsos.current);
    setDbErro('Não foi possível carregar as conversas dos chamados. Atualize a página.');
    // Mantém as conversas que já estavam na tela
    return (antes) => {
      const conversas = new Map(antes.map((t) => [t.id, t.mensagens]));
      return comAvulsos(todos, antes, chamadosAvulsos.current).map((t) => ({ ...t, mensagens: conversas.get(t.id) ?? t.mensagens }));
    };
  };

  // Limpa todo o estado de negócio (logout, sessão expirada)
  const limparEstado = () => {
    loginAberto.current = null;
    configLida.current = false;
    setSemConexao(false);
    // Demonstração: sair só encerra a sessão. Os dados de exemplo são a única cópia (ficam no
    // localStorage), então limpá-los deixaria "Meus equipamentos" e Hardware vazios ao entrar de novo.
    if (!isProduction) {
      setCurrentUserId(null);
      setSupabaseUser(null);
      return;
    }
    setEmployees([]);
    setSouPlataforma(false);
    setModoPlataforma(false);
    setContaAtual(null);
    setAssets([]);
    setLicenses([]);
    chamadosAvulsos.current.clear();
    setTickets([]);
    setTerms([]);
    setAtribuicoesLicenca([]);
    setProcessoItens([]);
    setRecursos([]);
    setLembretes([]);
    setFornecedores([]);
    setContratos([]);
    setFaturas([]);
    setCurrentUserId(null);
    setSupabaseUser(null);
    limparCacheLocal();
  };

  // Carregar dados das tabelas do Supabase (Modo Fullstack).
  // Só faz sentido com sessão: sem login a RLS devolve listas vazias.
  // Retorna a lista de colaboradores lida (ou null se não leu).
  const loadDataFromSupabase = async (): Promise<Employee[] | null> => {
    if (!isSupabaseConfigured) return null;
    let empsLidos: Employee[] | null = null;

    try {
      const health = await checkSupabaseHealth();
      setSupabaseHealth(health);

      if (health.tablesExist) {
        // Carga inicial (velocidade): tudo em paralelo — antes eram 5 rodadas em série. As faturas
        // automáticas (seção 26) continuam sendo geradas antes de ler as faturas, sem segurar o resto.
        const [[dbDepts, dbEmps, dbAssets, dbLics, dbTickets, dbTerms, dbSettings], fase6, fase8, dbAtribuicoes] = await Promise.all([
          Promise.all([
            fetchDepartmentsFromDb(),
            fetchEmployeesFromDb(),
            fetchAssetsFromDb(),
            fetchLicensesFromDb(),
            carregarChamados(),
            fetchTermsFromDb(),
            fetchSettingsFromDb(),
          ]),
          Promise.all([fetchCatalogoFromDb(), fetchProcessoItensFromDb(), fetchRecursosFromDb(), fetchLembretesFromDb()]),
          Promise.all([
            fetchFornecedoresFromDb(),
            fetchContratosFromDb(),
            gerarFaturasPrevistasDb()
              .catch(() => 0)
              .then(() => fetchFaturasFromDb()),
          ]),
          fetchAtribuicoesLicencaFromDb(),
        ]);
        // Sincronizar departamentos
        // null = não leu: fica o que está na tela
        if (dbDepts && dbDepts.length > 0) {
          setDepartments(dbDepts);
        } else if (dbDepts) {
          // Banco sem setores: semeia os padrões (só ti_admin tem permissão; os demais ignoram)
          try {
            for (const d of INITIAL_DEPARTMENTS) {
              await insertDepartmentDb(d);
            }
          } catch (err) {
            console.warn('Setores padrão não semeados:', mensagemDeErro(err));
          }
          setDepartments(INITIAL_DEPARTMENTS);
        }

        // Sincronizar colaboradores
        if (dbEmps) {
          setEmployees(dbEmps);
          empsLidos = dbEmps;
        }

        // Ativos (se a tabela estiver vazia, define [] limpo para produção)
        if (dbAssets !== null) {
          setAssets(dbAssets);
        }

        // Licenças
        if (dbLics !== null) {
          setLicenses(dbLics);
        }

        // Chamados
        if (dbTickets !== null) {
          setTickets(dbTickets);
        }

        // Termos
        if (dbTerms !== null) {
          setTerms(dbTerms);
        }

        // Fase 6 (tabelas novas: se ainda não existirem, as telas seguem sem elas)
        const [dbCatalogo, dbItens, dbRecursos, dbLembretes] = fase6;
        if (dbCatalogo) setCatalogo(dbCatalogo);
        if (dbItens) setProcessoItens(dbItens);
        if (dbRecursos) setRecursos(dbRecursos);
        if (dbLembretes) setLembretes(dbLembretes);
        // Fase 8: só a T.I. lê (para os demais a RLS devolve vazio; sem a migration, também)
        const [dbFornecedores, dbContratos, dbFaturas] = fase8;
        if (dbFornecedores) setFornecedores(dbFornecedores);
        if (dbContratos) setContratos(dbContratos);
        if (dbFaturas) setFaturas(dbFaturas);
        // Lote 1: histórico de assentos (T.I. vê tudo; a pessoa, só o dela)
        if (dbAtribuicoes) setAtribuicoesLicenca(dbAtribuicoes);
        // Configurações. Não leu = fica como está: gravar o padrão aqui trocava os dados da empresa
        // pelos de exemplo (a empresa já nasce com a linha de configuração)
        if (dbSettings) {
          configLida.current = true;
          // Premissas e vida útil chegam à parte (fetchPremissasFromDb): não apaga o que já foi lido
          setSettings((s) => ({
            ...dbSettings,
            vidaUtil: dbSettings.vidaUtil ?? s.vidaUtil,
            premissasFinanceiras: dbSettings.premissasFinanceiras ?? s.premissasFinanceiras,
          }));
        }
      }
    } catch (err) {
      console.error('Erro ao sincronizar dados com o Supabase:', err);
    }
    return empsLidos;
  };

  // Sessão do Supabase Auth é a única fonte de verdade do login (ALTO-02).
  // INITIAL_SESSION / SIGNED_IN -> carrega dados e encontra o perfil;
  // SIGNED_OUT (logout ou sessão expirada) -> limpa tudo.
  useEffect(() => {
    if (!supabase) return;
    let ativo = true;

    // Sem sessão, só a configuração (razão social) é pública: usada na tela de login
    fetchSettingsFromDb().then((st) => {
      if (ativo && st) setSettings(st);
    });

    // Senha provisória: trocar antes de entrar; vencida, sai com o aviso (o banco já não libera nada)
    const barrarProvisoria = (u: Parameters<typeof situacaoSenha>[0]) => {
      const situacao = situacaoSenha(u);
      if (situacao === 'ok') return false;
      if (situacao === 'trocar') {
        setTipoLinkSenha('primeiro_acesso');
        setPrecisaDefinirSenha(true);
      } else {
        setPrecisaDefinirSenha(false);
        setAuthError(SENHA_PROVISORIA_VENCIDA);
        guardarMotivoLogin(SENHA_PROVISORIA_VENCIDA);
        // fora do callback (recomendação da supabase-js)
        setTimeout(() => void signOutSupabase(), 0);
      }
      setAuthLoading(false);
      return true;
    };

    // O banco recusou a sessão no meio do uso: sai e mostra o motivo. No primeiro acesso (troca
    // pendente) e nos links de e-mail a recusa é esperada e quem cuida é a tela de senha.
    let saindo = false;
    const pararDeOuvir = ouvirSessaoBarrada(() => {
      if (saindo || tipoLinkAuth) return;
      saindo = true;
      void supabase!.auth.getSession().then(async ({ data }) => {
        if (data.session && situacaoSenha(data.session.user) === 'ok') {
          setAuthError(SESSAO_BARRADA);
          guardarMotivoLogin(SESSAO_BARRADA);
          await signOutSupabase();
        }
        saindo = false;
      });
    });

    // Voltou para a aba: confere se a sessão ainda existe (a tela pode estar só com dados já lidos)
    let conferindo = false;
    const conferirAoVoltar = async () => {
      if (conferindo || tipoLinkAuth || document.visibilityState !== 'visible') return;
      conferindo = true;
      const { data } = await supabase!.auth.getSession();
      const erro = data.session ? (await supabase!.auth.getUser().catch(() => null))?.error : null;
      if (ativo && erro && sessaoEncerrada(erro)) {
        const motivo = erro.code === 'user_banned' ? ACESSO_ENCERRADO : SESSAO_BARRADA;
        setAuthError(motivo);
        guardarMotivoLogin(motivo);
        await signOutSupabase();
      }
      conferindo = false;
    };
    document.addEventListener('visibilitychange', conferirAoVoltar);
    window.addEventListener('focus', conferirAoVoltar);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') return;

      if (!session?.user) {
        limparEstado();
        setAuthLoading(false);
        return;
      }

      // Link de recuperação/convite: a pessoa define a senha primeiro; os dados
      // carregam depois (a página recarrega ao salvar a senha).
      if (event === 'PASSWORD_RECOVERY' || tipoLinkAuth) {
        setTipoLinkSenha(event === 'PASSWORD_RECOVERY' ? 'recovery' : (tipoLinkAuth as TipoLinkSenha));
        setPrecisaDefinirSenha(true);
        setAuthLoading(false);
        return;
      }

      const u = session.user;
      // Mesma pessoa, tela já aberta: recarregar tudo aqui podia derrubar para o login numa falha de rede.
      // Sessão encerrada é conferida em conferirAoVoltar; dados novos, em NotificacoesContext.
      if (event === 'SIGNED_IN' && loginAberto.current === u.id) return;

      // Fase 6: login criado pela T.I. com senha provisória -> trocar antes de entrar
      if (barrarProvisoria(u)) return;
      const authUser: SupabaseAuthUser = {
        id: u.id,
        email: u.email || '',
        nome: u.user_metadata?.full_name || u.email?.split('@')[0],
        avatarUrl: u.user_metadata?.avatar_url,
      };
      setSupabaseUser(authUser);

      // Chamadas ao Supabase fora do callback (recomendação da supabase-js
      // para evitar travamento dentro do onAuthStateChange)
      setTimeout(async () => {
        // A sessão guardada no navegador pode ser anterior a uma redefinição: pergunta ao servidor
        const atual = await supabase!.auth.getUser().catch(() => null);
        if (!ativo) return;
        // Sessão encerrada no servidor: o supabase-js devolve AuthSessionMissingError (status 400) e
        // apaga a sessão; sem parar aqui a tela seguia como visitante e dizia "login não liberado"
        const erroSessao = atual?.error;
        if (erroSessao && sessaoEncerrada(erroSessao)) {
          const motivo = erroSessao.code === 'user_banned' ? ACESSO_ENCERRADO : SESSAO_BARRADA;
          setAuthError(motivo);
          guardarMotivoLogin(motivo);
          setAuthLoading(false);
          return void signOutSupabase();
        }
        if (atual?.data.user && barrarProvisoria(atual.data.user)) return;
        // Só dono da plataforma (sem empresa): entra direto no painel, sem carregar dados de empresa (evita 403)
        try {
          const [dono, deLogin] = await Promise.all([souPlataformaDb(), minhasEmpresas()]);
          if (dono && deLogin.length === 0) {
            if (!ativo) return;
            loginAberto.current = u.id;
            setAuthError(null);
            setSouPlataforma(true);
            setModoPlataforma(true);
            setAuthLoading(false);
            return;
          }
        } catch {
          /* segue o caminho normal */
        }
        let lista = await loadDataFromSupabase();
        if (!lista && ativo) {
          // Rede instável (ex.: notebook acordando): espera um pouco e tenta mais uma vez
          await new Promise((r) => setTimeout(r, 2000));
          if (ativo) lista = await loadDataFromSupabase();
        }
        if (!ativo) return;
        // Não leu não é "sem perfil": mantém a sessão e oferece tentar de novo
        if (!lista) {
          const { data } = await supabase!.auth.getSession();
          if (!ativo) return;
          setSemConexao(Boolean(data.session));
          return setAuthLoading(false);
        }
        setSemConexao(false);
        const perfil = vincularUsuarioComColaborador(authUser, lista);
        if (perfil) {
          loginAberto.current = u.id;
          void recarregarEmpresas();
        }
        if (!perfil && (await souPlataformaDb())) {
          // 13.4b: login só da plataforma (sem empresa) entra direto no painel
          if (!ativo) return;
          loginAberto.current = u.id;
          setAuthError(null);
          setSouPlataforma(true);
          setModoPlataforma(true);
          setAuthLoading(false);
          return;
        }
        if (!perfil) {
          // 13.4: conta suspensa ou cancelada esconde tudo; o motivo vem da situação da conta
          const aviso = avisoDaConta(await minhaConta());
          // 22/12: pergunta ao banco ANTES de sair (depois do signOut a resposta era sempre "não")
          const encerrado =
            !!supabase && (await supabase.rpc('meu_acesso_encerrado').then(({ data }) => data === true, () => false));
          const cadastroDesligado = lista.some(
            (e) => e.email.toLowerCase() === (authUser.email || '').toLowerCase() && e.status === 'desligado'
          );
          const motivo = aviso?.tom === 'problema' ? aviso.texto : encerrado || cadastroDesligado ? ACESSO_ENCERRADO : SEM_PERFIL;
          setAuthError(motivo);
          // Se a tela de login for a da landing, o motivo vai junto (sessionStorage)
          guardarMotivoLogin(motivo);
          // Login válido, mas sem perfil liberado: encerra a sessão e mostra o motivo
          await signOutSupabase();
        }
        setAuthLoading(false);
      }, 0);
    });

    return () => {
      ativo = false;
      pararDeOuvir();
      document.removeEventListener('visibilitychange', conferirAoVoltar);
      window.removeEventListener('focus', conferirAoVoltar);
      subscription.unsubscribe();
    };
    // Assinatura única do listener de sessão. limparEstado/loadDataFromSupabase/
    // vincularUsuarioComColaborador só usam setters de estado e o cliente
    // Supabase (estáveis); reassinar a cada render duplicaria os eventos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // Modais de Rastreabilidade Relacional 360°
  // Fase 9: pilha de fichas. Abrir uma ficha de dentro de outra não fecha a
  // anterior; fechar a de cima volta para ela (com o rascunho intacto).
  const [pilhaFichas, setPilhaFichas] = useState<FichaAberta[]>([]);
  const abrirFicha = (ficha: FichaAberta) => {
    // Voltar a uma ficha que está mais abaixo fecha as de cima: confirma se houver rascunho
    if (!voltarFechaOutras(pilhaFichas, ficha)) return setPilhaFichas((p) => empilharFicha(p, ficha));
    void podeDescartarPendencias().then((ok) => ok && setPilhaFichas((p) => empilharFicha(p, ficha)));
  };
  const fecharFicha = (posicao: number) => setPilhaFichas((p) => fecharFichaNaPosicao(p, posicao));
  const abrirOuFechar = (tipo: TipoFicha) => (id: string | null) => {
    if (id) abrirFicha({ tipo, id });
    else setPilhaFichas((p) => fecharUltimaDoTipo(p, tipo));
  };
  const setSelectedAssetIdFor360 = abrirOuFechar('ativo');
  const setSelectedSoftwareIdFor360 = abrirOuFechar('software');
  const setSelectedEmployeeIdFor360 = abrirOuFechar('colaborador');
  // Seção 9.2: admissão/desligamento abre a tela própria do processo (largura total);
  // as fichas por cima fecham (perguntando se houver alteração não salva)
  // Seção 51: o processo abre numa janela por cima da tela atual (antes: janela própria do navegador)
  const [processoAberto, setProcessoAberto] = useState<string | null>(processoDestaJanela);
  const abrirProcesso = (chamadoId: string) => {
    if (pilhaFichas.length === 0) return setProcessoAberto(chamadoId);
    void podeDescartarPendencias().then((ok) => {
      if (!ok) return;
      setPilhaFichas([]);
      setProcessoAberto(chamadoId);
    });
  };
  const fecharProcesso = () => setProcessoAberto(null);
  const abrirChamado = abrirOuFechar('chamado');
  const abrirDetalhe = (t: Ticket) =>
    t.tipo === 'onboarding' || t.tipo === 'offboarding' ? abrirProcesso(t.id) : abrirChamado(t.id);
  const setSelectedTicketIdForDetail = (id: string | null) => {
    if (!id) return abrirChamado(id);
    const t = tickets.find((x) => x.id === id);
    if (t) return abrirDetalhe(t);
    if (!isSupabaseConfigured) return abrirChamado(id);
    void buscarEAbrirChamado(id, {
      buscar: fetchTicketPorIdDb,
      abrir: (achado) => {
        chamadosAvulsos.current.add(achado.id);
        setTickets((prev) => comChamado(prev, achado));
        abrirDetalhe(achado);
      },
      avisar: (mensagem) => void avisarUsuario({ titulo: 'Chamado', mensagem }),
      mensagemDeErro,
    });
  };
  const [softwareModalOpen, setSoftwareModalOpen] = useState<boolean>(false);
  const [softwareToEdit, setSoftwareToEdit] = useState<SoftwareLicense | null>(null);
  const [selectedTermForPrint, setSelectedTermForPrint] = useState<ResponsibilityTerm | null>(null);
  const [selectedAssetForQrCode, setSelectedAssetForQrCode] = useState<Asset | null>(null);

  // Cache em localStorage SÓ no modo demonstração (sem Supabase). Em produção,
  // nada de negócio fica no navegador (ALTO-01: chaves, notas internas etc.).
  useEffect(() => {
    if (isProduction || !demoPronto) return;
    try {
      localStorage.setItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(employees));
      localStorage.setItem(STORAGE_KEYS.DEPARTMENTS, JSON.stringify(departments));
      localStorage.setItem(STORAGE_KEYS.ASSETS, JSON.stringify(assets));
      localStorage.setItem(STORAGE_KEYS.LICENSES, JSON.stringify(licenses));
      localStorage.setItem(STORAGE_KEYS.TICKETS, JSON.stringify(tickets));
      localStorage.setItem(STORAGE_KEYS.TERMS, JSON.stringify(terms));
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
      if (currentUserId) {
        localStorage.setItem(STORAGE_KEYS.USER, currentUserId);
      } else {
        localStorage.removeItem(STORAGE_KEYS.USER);
      }
    } catch {
      // armazenamento indisponível: o modo demo segue só em memória
    }
  }, [isProduction, demoPronto, employees, departments, assets, licenses, tickets, terms, settings, currentUserId]);

  // Em produção, sem sessão do Supabase não há usuário (ALTO-02)
  const currentUser =
    isProduction && !supabaseUser ? null : employees.find((e) => e.id === currentUserId) || null;

  // Derivação do papel atual
  const currentRole: UserRole = (() => {
    if (!currentUser) return 'colaborador';
    // Se houver papel definido explicitamente no cadastro do colaborador
    if (currentUser.role) {
      return currentUser.role;
    }
    if (
      currentUser.email === 'admin.ti@nexuscorp.com.br' ||
      currentUser.cargo.toLowerCase().includes('coordenador de infraestrutura') ||
      currentUser.cargo.toLowerCase().includes('administrador')
    ) {
      return 'ti_admin';
    }
    if (currentUser.email.includes('.ti@') || currentUser.cargo.toLowerCase().includes('suporte')) {
      return 'ti_suporte';
    }
    if (currentUser.email === 'rh@nexuscorp.com.br' || currentUser.setorId === 'dep-2') {
      return 'rh';
    }
    return 'colaborador';
  })();

  // Limpeza (04/12): premissas financeiras e tempo de troca são regras fixas (padrões legais); não há mais leitura do banco

  const loginWithGoogle = async (): Promise<{ success: boolean; error?: string }> => {
    if (!isSupabaseConfigured) {
      return {
        success: false,
        error:
          'Supabase ainda não configurado no .env. Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para ativar autenticação em nuvem.',
      };
    }
    const res = await signInWithGoogleSupabase();
    if (res.error) {
      return { success: false, error: res.error };
    }
    return { success: true };
  };

  const login = async (
    email: string,
    password?: string
  ): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = email.trim().toLowerCase();

    // 1. Se o Supabase estiver configurado, autenticação real e estrita no Supabase Auth
    if (supabase) {
      if (!password) {
        return {
          success: false,
          error: 'Por favor, informe a senha corporativa de acesso.',
        };
      }

      setAuthError(null);
      const res = await signInWithPasswordSupabase(cleanEmail, password);
      if (res.error) {
        return {
          success: false,
          error: `Falha na autenticação: ${res.error}`,
        };
      }
      // O listener onAuthStateChange (SIGNED_IN) carrega os dados e encontra o perfil
      return { success: true };
    }

    // 2. Modo demonstração: só em desenvolvimento local (npm run dev sem Supabase).
    // No build de produção este trecho e a senha demo nem entram no bundle
    // (import.meta.env.DEV vira false e o minificador remove o código).
    if (!import.meta.env.DEV) {
      return {
        success: false,
        error: 'Sistema sem conexão com o banco (Supabase não configurado). Fale com a equipe de T.I.',
      };
    }
    const found = employees.find((e) => e.email.toLowerCase() === cleanEmail);
    if (!found) {
      return {
        success: false,
        error: 'E-mail corporativo não cadastrado no sistema.',
      };
    }

    if (password !== 'nexus@2026') {
      return {
        success: false,
        error: 'Senha incorreta. No modo de demonstração utilize a credencial padrão nexus@2026.',
      };
    }

    setCurrentUserId(found.id);
    return { success: true };
  };

  const logout = async () => {
    await signOutSupabase();
    setAuthError(null);
    // 22/12: sair da tela "Primeiro acesso" não pode deixar a tela de senha montada
    setPrecisaDefinirSenha(false);
    limparEstado();
  };

  // ---------------------------------------------------------------------------
  // Gravação com verificação de erro (Fase 2 · CRIT-04)
  // A tela muda na hora (otimista); se o banco recusar, a mudança é desfeita
  // e o motivo aparece no aviso de erro.
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Fase 5: alterações não salvas registradas pelas telas (origem -> itens).
  // Usado para perguntar antes de trocar de tela, sair ou fechar a aba.
  // ---------------------------------------------------------------------------
  const [pendencias, setPendencias] = useState<Record<string, string[]>>({});

  const registrarPendencias = useCallback((origem: string, itens: string[]) => {
    setPendencias((atual) => {
      if (itens.length === 0) {
        if (!(origem in atual)) return atual;
        const resto = { ...atual };
        delete resto[origem];
        return resto;
      }
      if (atual[origem]?.join('\u0000') === itens.join('\u0000')) return atual;
      return { ...atual, [origem]: itens };
    });
  }, []);

  const itensPendentes = Object.values(pendencias).flat();
  const podeDescartarPendencias = () => confirmarDescarte(itensPendentes);

  const trocarEmpresa = async (empresaId: string) => {
    // A aba que ficou para trás pode retomar a empresa que ela mostra
    if (!trocouEmOutraAba() && empresas.find((e) => e.atual)?.id === empresaId) return true;
    if (!(await podeDescartarPendencias())) return false;
    try {
      await trocarEmpresaDb(empresaId);
      trocouNestaAba(empresaId);
    } catch (err) {
      setDbErro(`Não foi possível trocar de empresa: ${mensagemDeErro(err)}`);
      return false;
    }
    esquecerEmpresaAtual();
    // Relê tudo do zero (as alterações não salvas, já descartadas, somem junto): o App monta de novo os contextos (dados, recursos, compras e notificações)
    if (aoTrocarEmpresa) aoTrocarEmpresa();
    else window.location.reload();
    return true;
  };

  useEffect(() => {
    if (itensPendentes.length === 0) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [itensPendentes.length]);

  // Devolve se gravou, para a tela só dizer "salvo" quando for verdade
  const persistir = (op: Promise<unknown>, desfazer: () => void, contexto: string): Promise<boolean> =>
    op.then(
      () => true,
      (err) => {
        console.error(contexto, err);
        desfazer();
        setDbErro(`${contexto}: ${mensagemDeErro(err).replace(/\.$/, '')}. A alteração foi desfeita.`);
        return false;
      }
    );

  // IDs aleatórios (ALTO-05: Date.now().slice(-6) repetia a cada ~17 minutos)
  const novoId = (prefixo: string) => `${prefixo}-${crypto.randomUUID()}`;

  function trocar<T extends { id: string }>(lista: T[], item: T): T[] {
    return lista.map((x) => (x.id === item.id ? item : x));
  }

  // CRUD de Colaboradores
  const addEmployee = (data: Omit<Employee, 'id'>): Employee => {
    const novo: Employee = { ...data, email: data.email.trim().toLowerCase(), id: novoId('emp') };
    setEmployees((prev) => [novo, ...prev]);
    persistir(
      insertEmployeeDb(novo),
      () => setEmployees((prev) => prev.filter((e) => e.id !== novo.id)),
      `Não foi possível cadastrar ${novo.nome}`
    );
    return novo;
  };

  /** Ajustes da admissão: cadastra e espera o banco confirmar (para usar o id logo em seguida) */
  const cadastrarColaborador = async (data: Omit<Employee, 'id'>): Promise<{ colaborador?: Employee; erro?: string }> => {
    const novo: Employee = { ...data, email: data.email.trim().toLowerCase(), id: novoId('emp') };
    try {
      if (isProduction) await insertEmployeeDb(novo);
      setEmployees((prev) => [novo, ...prev]);
      return { colaborador: novo };
    } catch (err) {
      console.error('Cadastrar colaborador', err);
      return { erro: mensagemDeErro(err) };
    }
  };

  const updateEmployee = (id: string, updates: Partial<Employee>, contexto = 'Não foi possível salvar o colaborador'): Promise<boolean> => {
    const antes = employees.find((e) => e.id === id);
    if (!antes) return Promise.resolve(false);
    const depois: Employee = { ...antes, ...updates };
    setEmployees((prev) => trocar(prev, depois));
    return persistir(updateEmployeeDb(antes, depois), () => setEmployees((prev) => trocar(prev, antes)), contexto);
  };

  /** Meu perfil: só telefone/ramal e foto da própria pessoa (função do banco atualizar_meu_contato) */
  const salvarMeuContato = async (telefone: string, foto: string): Promise<string | null> => {
    if (!currentUser) return 'Entre no sistema para atualizar seu perfil.';
    try {
      if (isProduction) await atualizarMeuContatoDb(telefone, foto);
      const novo = { telefone: telefone.trim() || undefined, avatarUrl: foto || undefined };
      setEmployees((prev) => prev.map((e) => (e.id === currentUser.id ? { ...e, ...novo } : e)));
      return null;
    } catch (err) {
      console.error('Salvar meu perfil', err);
      return mensagemDeErro(err);
    }
  };

  /** Lote 1: edição que espera o banco confirmar (o formulário só fecha se gravou) */
  const salvarColaborador = async (id: string, updates: Partial<Employee>): Promise<string | null> => {
    const antes = employees.find((e) => e.id === id);
    if (!antes) return 'Colaborador não encontrado.';
    if (antes.status === 'desligado' && updates.status && updates.status !== 'desligado' && currentRole !== 'ti_admin') {
      return 'Só o administrador da T.I. reativa uma pessoa desligada.';
    }
    if (antes.temLogin && updates.email !== undefined && updates.email.toLowerCase() !== antes.email.toLowerCase()) {
      return 'Esta pessoa já tem login: o e-mail não pode ser trocado aqui.';
    }
    const depois: Employee = { ...antes, ...updates };
    try {
      if (isProduction) await updateEmployeeDb(antes, depois);
      setEmployees((prev) => trocar(prev, depois));
      return null;
    } catch (err) {
      console.error('Salvar colaborador', err);
      return mensagemDeErro(err);
    }
  };

  const updateEmployeeRole = (id: string, role: UserRole) =>
    updateEmployee(id, { role }, 'Não foi possível alterar o perfil de acesso');

  const deleteEmployee = (id: string): { success: boolean; message?: string } => {
    const assetsWithUser = assets.filter((a) => a.custodianteId === id);
    if (assetsWithUser.length > 0) {
      return {
        success: false,
        message: `Não é possível excluir. O colaborador possui ${plural(assetsWithUser.length, 'equipamento')} sob sua custódia. Faça a devolução primeiro.`,
      };
    }
    const antes = employees.find((e) => e.id === id);
    if (!antes) return { success: false, message: 'Colaborador não encontrado.' };
    setEmployees((prev) => prev.filter((emp) => emp.id !== id));
    persistir(
      deleteEmployeeDb(id),
      () => setEmployees((prev) => [antes, ...prev]),
      `Não foi possível excluir ${antes.nome}`
    );
    return { success: true };
  };

  // CRUD de Setores com Proteção Referencial
  const addDepartment = (data: Omit<Department, 'id'>): Department => {
    const novo: Department = { ...data, id: novoId('dep') };
    setDepartments((prev) => [...prev, novo]);
    persistir(
      insertDepartmentDb(novo),
      () => setDepartments((prev) => prev.filter((d) => d.id !== novo.id)),
      `Não foi possível cadastrar o setor ${novo.nome}`
    );
    return novo;
  };

  const updateDepartment = (id: string, updates: Partial<Department>): Promise<boolean> => {
    const antes = departments.find((d) => d.id === id);
    if (!antes) return Promise.resolve(false);
    const depois: Department = { ...antes, ...updates };
    setDepartments((prev) => trocar(prev, depois));
    return persistir(
      updateDepartmentDb(antes, depois),
      () => setDepartments((prev) => trocar(prev, antes)),
      'Não foi possível salvar o setor'
    );
  };

  const deleteDepartment = (id: string): { success: boolean; message?: string } => {
    const linkedEmployees = employees.filter((e) => e.setorId === id);
    if (linkedEmployees.length > 0) {
      return {
        success: false,
        message: `Ação bloqueada: o setor tem ${linkedEmployees.length === 1 ? '1 colaborador vinculado' : `${linkedEmployees.length} colaboradores vinculados`}. Você pode inativá-lo, mas não excluí-lo.`,
      };
    }
    const antes = departments.find((d) => d.id === id);
    if (!antes) return { success: false, message: 'Setor não encontrado.' };
    setDepartments((prev) => prev.filter((dep) => dep.id !== id));
    persistir(
      deleteDepartmentDb(id),
      () => setDepartments((prev) => [...prev, antes]),
      `Não foi possível excluir o setor ${antes.nome}`
    );
    return { success: true };
  };

  // CRUD de Ativos & Gestão de Custódia 1:1
  const addAsset = (data: Omit<Asset, 'id'>): Asset => {
    const novo: Asset = {
      ...data,
      id: novoId('ast'),
      historicoCustodia: (data.historicoCustodia || []).map((c) => ({ ...c, id: novoId('cust') })),
    };
    setAssets((prev) => [novo, ...prev]);
    const insercao = insertAssetDb(novo);
    insercoes.current.set(novo.id, insercao);
    persistir(
      insercao,
      () => setAssets((prev) => prev.filter((a) => a.id !== novo.id)),
      `Não foi possível cadastrar o ativo ${novo.tag}`
    );
    return novo;
  };

  // Fase 8: o arquivo de um registro recém-cadastrado (ativo, contrato, fatura)
  // espera a gravação do registro terminar
  const insercoes = useRef(new Map<string, Promise<unknown>>());

  const anexarArquivoAtivo: AppContextType['anexarArquivoAtivo'] = async (ativoId, arquivo, categoria, vinculo) => {
    try {
      await insercoes.current.get(ativoId);
      const anexo = await enviarAnexoAtivoDb(ativoId, arquivo, categoria, vinculo);
      setAssets((prev) => prev.map((a) => (a.id === ativoId ? { ...a, anexos: [...(a.anexos || []), anexo] } : a)));
      return true;
    } catch (err) {
      console.error('Anexo do ativo', err);
      setDbErro(`Não foi possível anexar "${arquivo.name}": ${mensagemDeErro(err)}.`);
      return false;
    }
  };

  const removerAnexoAtivo = async (anexo: AnexoAtivo) => {
    try {
      await removerAnexoAtivoDb(anexo);
      setAssets((prev) =>
        prev.map((a) => (a.id === anexo.ativoId ? { ...a, anexos: (a.anexos || []).filter((x) => x.id !== anexo.id) } : a))
      );
      return true;
    } catch (err) {
      console.error('Remover anexo do ativo', err);
      setDbErro(`Não foi possível remover "${anexo.nome}": ${mensagemDeErro(err)}.`);
      return false;
    }
  };

  const updateAsset = (id: string, updates: Partial<Asset>) => {
    const antes = assets.find((a) => a.id === id);
    if (!antes) return;
    const depois: Asset = { ...antes, ...updates };
    setAssets((prev) => trocar(prev, depois));
    persistir(updateAssetDb(antes, depois), () => setAssets((prev) => trocar(prev, antes)), 'Não foi possível salvar o ativo');
  };

  const transferAssetCustody = (
    assetId: string,
    newColaboradorId: string | null,
    motivoDevolucao?: string,
    observacaoEntrega?: string
  ) => {
    const antes = assets.find((a) => a.id === assetId);
    if (!antes) return;
    const today = isoLocal(new Date());
    const historico = [...antes.historicoCustodia];

    if (antes.custodianteId && antes.custodianteId !== newColaboradorId) {
      const ultima = historico[historico.length - 1];
      if (ultima && !ultima.dataDevolucao) {
        historico[historico.length - 1] = {
          ...ultima,
          dataDevolucao: today,
          motivoDevolucao: motivoDevolucao || 'Devolução/Transferência para o estoque de TI',
        };
      }
    }

    let entradaNova: CustodyHistoryEntry | undefined;
    if (newColaboradorId) {
      const newEmp = employees.find((e) => e.id === newColaboradorId);
      entradaNova = {
        id: novoId('cust'),
        colaboradorId: newColaboradorId,
        colaboradorNome: newEmp?.nome || 'Colaborador',
        dataEntrega: today,
        observacoes: observacaoEntrega
          ? `Entrega pela T.I. — justificativa: ${observacaoEntrega}`
          : 'Transferência de custódia realizada pelo setor de TI',
      };
      historico.push(entradaNova);
    }

    const depois: Asset = {
      ...antes,
      custodianteId: newColaboradorId || undefined,
      // Fase 8: com manutenção em andamento continua "em manutenção" (o banco garante o mesmo)
      status: statusAoMudarCustodia(antes, newColaboradorId),
      dataEntregaAtual: newColaboradorId ? today : undefined,
      historicoCustodia: historico,
    };
    setAssets((prev) => trocar(prev, depois));

    // Uma função do banco faz as três gravações numa transação; depois a tela relê os ativos
    // (os ids das entradas de custódia nascem no banco)
    const gravar = async () => {
      await transferirCustodiaDb(assetId, newColaboradorId, {
        motivo: motivoDevolucao,
        observacao: observacaoEntrega,
        data: today,
      });
      const lista = await fetchAssetsFromDb();
      if (lista) setAssets(lista);
    };
    persistir(gravar(), () => setAssets((prev) => trocar(prev, antes)), `Não foi possível transferir a custódia de ${antes.tag}`);
  };

  // ---------------------------------------------------------------------------
  // Fase 8 · Manutenção e baixa patrimonial. As funções do banco mudam o status
  // e a custódia numa transação: a tela espera a resposta e então relê os ativos
  // como o banco ficou. Sem Supabase, as mesmas regras valem só na memória.
  // ---------------------------------------------------------------------------
  const ehTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';

  const aplicarNoAtivo = (ativoId: string, mudar: (a: Asset) => Asset) =>
    setAssets((prev) => prev.map((a) => (a.id === ativoId ? mudar(a) : a)));

  /** Depois de uma função do banco: relê os ativos; se a leitura falhar, aplica a mesma regra localmente */
  const refletirDoBanco = async (ativoId: string, mudar: (a: Asset) => Asset) => {
    const lista = await fetchAssetsFromDb();
    if (lista) setAssets(lista);
    else aplicarNoAtivo(ativoId, mudar);
  };

  const ativoDaManutencao = (manutencaoId: string) => {
    for (const a of assets) {
      const m = a.historicoManutencao.find((x) => x.id === manutencaoId);
      if (m) return { ativo: a, manutencao: m };
    }
    return null;
  };

  // Fase 9: o chamado de origem ganha uma nota interna a cada passo da manutenção
  // (não muda o status do chamado; quem resolve continua sendo a T.I.)
  const registrarNoChamado = (chamadoId: string | undefined, texto: string) => {
    if (chamadoId && tickets.some((t) => t.id === chamadoId)) addTicketMessage(chamadoId, texto, true);
  };

  const abrirManutencao = async (ativoId: string, dados: DadosManutencao): Promise<ResultadoRegistro> => {
    const ativo = assets.find((a) => a.id === ativoId);
    if (!ativo) return { erro: 'Ativo não encontrado.' };
    const problema = validarManutencao(dados) || erroAoAbrirManutencao(ativo);
    if (problema) return { erro: problema };
    if (!isProduction && !ehTI) return { erro: 'Apenas a T.I. registra manutenções' };
    try {
      const id = isProduction ? await abrirManutencaoDb(ativoId, dados) : novoId('man');
      const mudar = (a: Asset) => aplicarAbertura(a, novaManutencao(id, ativoId, dados, currentUser?.id, new Date()));
      if (isProduction) await refletirDoBanco(ativoId, mudar);
      else aplicarNoAtivo(ativoId, mudar);
      registrarNoChamado(dados.chamadoId, notaDaManutencao('aberta', { ...dados, tag: ativo.tag }));
      return { id };
    } catch (err) {
      console.error('Enviar para manutenção', err);
      return { erro: mensagemDeErro(err) };
    }
  };

  const registrarManutencaoFeita = async (
    ativoId: string,
    dados: DadosManutencao & { concluidaEm: string }
  ): Promise<ResultadoRegistro> => {
    const problema = validarManutencao(dados, true);
    if (problema) return { erro: problema };
    if (!isProduction && !ehTI) return { erro: 'Apenas a T.I. registra manutenções' };
    try {
      const id = isProduction ? await registrarManutencaoFeitaDb(ativoId, dados) : novoId('man');
      // Não muda o status: basta acrescentar ao histórico do ativo
      aplicarNoAtivo(ativoId, (a) =>
        aplicarManutencaoFeita(a, novaManutencao(id, ativoId, dados, currentUser?.id, new Date(), dados.concluidaEm))
      );
      const tag = assets.find((a) => a.id === ativoId)?.tag || '';
      registrarNoChamado(dados.chamadoId, notaDaManutencao('feita', { ...dados, tag }));
      return { id };
    } catch (err) {
      console.error('Registrar manutenção já feita', err);
      return { erro: mensagemDeErro(err) };
    }
  };

  const encerrarManutencao = async (
    manutencaoId: string,
    status: 'concluida' | 'cancelada',
    dados: DadosEncerramentoManutencao = {}
  ): Promise<string | null> => {
    const achado = ativoDaManutencao(manutencaoId);
    if (!achado) return 'Manutenção não encontrada.';
    const { ativo, manutencao } = achado;
    const problema = validarEncerramento(manutencao, status, dados);
    if (problema) return problema;
    if (!isProduction && !ehTI) return 'Apenas a T.I. registra manutenções';
    // O banco troca a observação pela nova: a da abertura é mantida numa linha acima
    const final = { ...dados, observacoes: juntarObservacoes(manutencao.observacoes, dados.observacoes, status) };
    const mudar = (a: Asset) => aplicarEncerramento(a, manutencaoId, status, final, currentUser?.id, new Date());
    try {
      if (isProduction) {
        await encerrarManutencaoDb(manutencaoId, status, final);
        await refletirDoBanco(ativo.id, mudar);
      } else {
        aplicarNoAtivo(ativo.id, mudar);
      }
      registrarNoChamado(
        manutencao.chamadoId,
        notaDaManutencao(status, {
          tag: ativo.tag,
          tipo: manutencao.tipo,
          descricao: manutencao.descricao,
          concluidaEm: status === 'concluida' ? dados.concluidaEm || isoLocal(new Date()) : undefined,
          custo: dados.custo ?? manutencao.custo,
        })
      );
      return null;
    } catch (err) {
      console.error('Encerrar manutenção', err);
      return mensagemDeErro(err);
    }
  };

  const baixarAtivo = async (ativoId: string, dados: DadosBaixa): Promise<ResultadoRegistro> => {
    const ativo = assets.find((a) => a.id === ativoId);
    if (!ativo) return { erro: 'Ativo não encontrado.' };
    const problema = validarBaixa(dados) || bloqueiosDaBaixa(ativo, dados.motivo)[0];
    if (problema) return { erro: problema };
    if (!isProduction && currentRole !== 'ti_admin') return { erro: 'Apenas o administrador de T.I. dá baixa em ativos' };
    try {
      const id = isProduction ? await baixarAtivoDb(ativoId, dados) : novoId('bxa');
      const mudar = (a: Asset) =>
        aplicarBaixa(a, {
          ...dados,
          id,
          ativoId,
          destinatario: dados.destinatario?.trim() || undefined,
          documento: dados.documento?.trim() || undefined,
          observacoes: dados.observacoes?.trim() || undefined,
          valorVenda: dados.destino === 'venda' ? dados.valorVenda : undefined,
          criadoPor: currentUser?.id,
          criadoEm: new Date().toISOString(),
        });
      if (isProduction) await refletirDoBanco(ativoId, mudar);
      else aplicarNoAtivo(ativoId, mudar);
      return { id };
    } catch (err) {
      console.error('Dar baixa', err);
      return { erro: mensagemDeErro(err) };
    }
  };

  const estornarBaixa = async (baixaId: string, motivo: string): Promise<string | null> => {
    const ativo = assets.find((a) => a.baixas?.some((b) => b.id === baixaId));
    const baixa = ativo?.baixas?.find((b) => b.id === baixaId);
    if (!ativo || !baixa) return 'Baixa não encontrada.';
    if (!motivo.trim()) return 'Informe o motivo do estorno.';
    if (baixa.estornadaEm) return 'Esta baixa já foi estornada.';
    if (!isProduction && currentRole !== 'ti_admin') return 'Apenas o administrador de T.I. estorna baixas';
    const mudar = (a: Asset) => aplicarEstorno(a, baixaId, motivo, currentUser?.id, new Date());
    try {
      if (isProduction) {
        await estornarBaixaDb(baixaId, motivo.trim());
        await refletirDoBanco(ativo.id, mudar);
      } else {
        aplicarNoAtivo(ativo.id, mudar);
      }
      return null;
    } catch (err) {
      console.error('Estornar baixa', err);
      return mensagemDeErro(err);
    }
  };

  // Licenças de Softwares & SaaS
  const addLicense = (data: Omit<SoftwareLicense, 'id' | 'assentosAlocados'>): SoftwareLicense => {
    const nova: SoftwareLicense = {
      ...data,
      id: novoId('lic'),
      assentosAlocados: data.colaboradoresIds ? data.colaboradoresIds.length : 0,
      colaboradoresIds: data.colaboradoresIds || [],
    };
    setLicenses((prev) => [nova, ...prev]);
    persistir(
      insertLicenseDb(nova),
      () => setLicenses((prev) => prev.filter((l) => l.id !== nova.id)),
      `Não foi possível cadastrar a licença ${nova.nome}`
    );
    return nova;
  };

  const updateLicense = (id: string, updates: Partial<SoftwareLicense>) => {
    const antes = licenses.find((l) => l.id === id);
    if (!antes) return;
    const depois: SoftwareLicense = { ...antes, ...updates };
    if (updates.colaboradoresIds) depois.assentosAlocados = updates.colaboradoresIds.length;
    setLicenses((prev) => trocar(prev, depois));
    persistir(updateLicenseDb(antes, depois), () => setLicenses((prev) => trocar(prev, antes)), 'Não foi possível salvar a licença');
  };

  const deleteLicense = (id: string): { success: boolean; message?: string } => {
    const found = licenses.find((l) => l.id === id);
    if (!found) return { success: false, message: 'Licença não encontrada.' };
    if (found.colaboradoresIds.length > 0) {
      return {
        success: false,
        message: `Não é possível excluir. Existem ${found.colaboradoresIds.length} colaborador(es) com assento ativo nesta licença. Libere os assentos primeiro.`,
      };
    }
    // Lote 1: quem já teve assento fica no histórico — licença se inativa, não se exclui
    if (atribuicoesLicenca.some((a) => a.licencaId === id)) {
      return {
        success: false,
        message: 'Não é possível excluir. A licença tem histórico de assentos; use "Inativar" na ficha da licença.',
      };
    }
    // Fase 8: faturas e contratos guardam o histórico de custo da licença
    if (faturas.some((f) => f.licencaId === id) || contratos.some((c) => c.itens.some((i) => i.licencaId === id))) {
      return {
        success: false,
        message: 'Não é possível excluir. A licença tem faturas lançadas ou está coberta por um contrato.',
      };
    }
    setLicenses((prev) => prev.filter((l) => l.id !== id));
    persistir(deleteLicenseDb(id), () => setLicenses((prev) => [found, ...prev]), `Não foi possível excluir a licença ${found.nome}`);
    return { success: true };
  };

  // Alocação e revogação vão por RPC atômica no banco (ALTO-04); a lista
  // devolvida pelo banco substitui a da tela.
  const aplicarAssentos = (licenseId: string, ids: string[] | null) => {
    if (!ids) return;
    setLicenses((prev) =>
      prev.map((l) => (l.id === licenseId ? { ...l, colaboradoresIds: ids, assentosAlocados: ids.length } : l))
    );
  };

  // Lote 1 (L4): histórico de assentos. No banco, um gatilho registra cada entrada e
  // saída; aqui a tela relê depois de cada mudança (ou registra localmente na demonstração).
  const recarregarAtribuicoes = async () => {
    const lidas = await fetchAtribuicoesLicencaFromDb();
    if (lidas) setAtribuicoesLicenca(lidas);
  };
  const registrarAtribuicaoLocal = (licencaId: string, colaboradorId: string, entrou: boolean, motivo?: string) => {
    const agora = new Date().toISOString();
    setAtribuicoesLicenca((prev) => {
      if (entrou) {
        return [{ id: novoId('atr'), licencaId, colaboradorId, inicio: agora, atribuidoPor: currentUser?.id }, ...prev];
      }
      const aberta = prev.some((a) => a.licencaId === licencaId && a.colaboradorId === colaboradorId && !a.fim);
      // Assento que já existia antes do histórico (dados iniciais): registra a saída com início desconhecido
      if (!aberta) {
        return [{ id: novoId('atr'), licencaId, colaboradorId, fim: agora, removidoPor: currentUser?.id, motivoRemocao: motivo }, ...prev];
      }
      return prev.map((a) =>
        a.licencaId === licencaId && a.colaboradorId === colaboradorId && !a.fim
          ? { ...a, fim: agora, removidoPor: currentUser?.id, motivoRemocao: motivo }
          : a
      );
    });
  };

  /** Devolve a mensagem de erro (ou null quando o assento foi mesmo alocado). */
  const allocateLicense = async (licenseId: string, employeeId: string): Promise<string | null> => {
    const antes = licenses.find((l) => l.id === licenseId);
    if (!antes) return 'Licença não encontrada.';
    if (antes.colaboradoresIds.includes(employeeId)) return 'Este colaborador já tem um assento nesta licença.';
    if (antes.status === 'inativa') return `A licença ${antes.nome} está inativa e não recebe assentos.`;
    if (antes.colaboradoresIds.length >= antes.assentosTotais) {
      return 'Não há assentos livres nesta licença. Aumente o total de assentos antes de alocar.';
    }
    const ids = [...antes.colaboradoresIds, employeeId];
    const aplicarLocal = () => {
      setLicenses((prev) => trocar(prev, { ...antes, colaboradoresIds: ids, assentosAlocados: ids.length }));
      if (!isProduction) registrarAtribuicaoLocal(licenseId, employeeId, true);
    };
    if (!isProduction) {
      aplicarLocal();
      return null;
    }
    let doBanco: string[] | null = null;
    const erro = await confirmarNoBanco(async () => {
      doBanco = await alocarLicencaDb(licenseId, employeeId);
    }, `Alocar assento em ${antes.nome}`);
    if (erro) return erro;
    if (doBanco) aplicarAssentos(licenseId, doBanco);
    else aplicarLocal();
    void recarregarAtribuicoes();
    return null;
  };

  const revokeLicense = (licenseId: string, employeeId: string, motivo?: string) => {
    const antes = licenses.find((l) => l.id === licenseId);
    if (!antes || !antes.colaboradoresIds.includes(employeeId)) return;
    const ids = antes.colaboradoresIds.filter((x) => x !== employeeId);
    setLicenses((prev) => trocar(prev, { ...antes, colaboradoresIds: ids, assentosAlocados: ids.length }));
    if (!isProduction) registrarAtribuicaoLocal(licenseId, employeeId, false, motivo);
    persistir(
      (motivo ? liberarAssentoDb(licenseId, employeeId, motivo) : revogarLicencaDb(licenseId, employeeId)).then((doBanco) => {
        aplicarAssentos(licenseId, doBanco);
        if (isProduction) void recarregarAtribuicoes();
      }),
      () => setLicenses((prev) => trocar(prev, antes)),
      `Não foi possível liberar o assento em ${antes.nome}`
    );
  };

  // ---------------------------------------------------------------------------
  // Fase 8 · Fornecedores, contratos e faturas (só a T.I.). A tela muda na hora
  // e volta atrás se o banco recusar (persistir). Arquivos sobem depois do registro.
  // ---------------------------------------------------------------------------
  const criarFornecedor = (dados: Omit<Fornecedor, 'id' | 'criadoEm' | 'criadoPor'>): Fornecedor => {
    const novo: Fornecedor = { ...dados, id: novoId('forn'), criadoEm: new Date().toISOString() };
    setFornecedores((prev) => [...prev, novo].sort((a, b) => a.nome.localeCompare(b.nome)));
    persistir(
      insertFornecedorDb(novo),
      () => setFornecedores((prev) => prev.filter((f) => f.id !== novo.id)),
      `Não foi possível cadastrar o fornecedor ${novo.nome}`
    );
    return novo;
  };

  const alterarFornecedor = (id: string, mudancas: Partial<Fornecedor>) => {
    const antes = fornecedores.find((f) => f.id === id);
    if (!antes) return;
    const depois: Fornecedor = { ...antes, ...mudancas };
    setFornecedores((prev) => trocar(prev, depois));
    persistir(
      updateFornecedorDb(antes, depois),
      () => setFornecedores((prev) => trocar(prev, antes)),
      `Não foi possível salvar o fornecedor ${antes.nome}`
    );
  };

  const excluirFornecedor = (id: string): { success: boolean; message?: string } => {
    const antes = fornecedores.find((f) => f.id === id);
    if (!antes) return { success: false, message: 'Fornecedor não encontrado.' };
    const vinculos = vinculosDoFornecedor(id, { contratos, ativos: assets, licencas: licenses });
    if (temVinculos(vinculos)) {
      return {
        success: false,
        message: `${antes.nome} está vinculado a ${resumoVinculos(vinculos)} e não pode ser excluído. Desative o fornecedor para tirá-lo das listas de escolha.`,
      };
    }
    setFornecedores((prev) => prev.filter((f) => f.id !== id));
    persistir(
      deleteFornecedorDb(id),
      () => setFornecedores((prev) => [...prev, antes].sort((a, b) => a.nome.localeCompare(b.nome))),
      `Não foi possível excluir o fornecedor ${antes.nome}`
    );
    return { success: true };
  };

  const criarContrato = (dados: Omit<Contrato, 'id' | 'criadoEm' | 'criadoPor' | 'arquivoCaminho'>): Contrato => {
    const novo: Contrato = { ...dados, id: novoId('ctr'), criadoEm: new Date().toISOString() };
    setContratos((prev) => [novo, ...prev]);
    // Contrato e itens são gravados juntos (salvar_contrato): falhou, nada fica e a tela desfaz
    const insercao = insertContratoDb(novo);
    insercoes.current.set(novo.id, insercao);
    persistir(
      insercao,
      () => setContratos((prev) => prev.filter((c) => c.id !== novo.id)),
      `Não foi possível cadastrar o contrato ${novo.numero || novo.descricao}`
    );
    return novo;
  };

  const alterarContrato = (id: string, mudancas: Partial<Contrato>) => {
    const antes = contratos.find((c) => c.id === id);
    if (!antes) return;
    const depois: Contrato = { ...antes, ...mudancas };
    setContratos((prev) => trocar(prev, depois));
    persistir(
      updateContratoDb(antes, depois),
      () => setContratos((prev) => trocar(prev, antes)),
      `Não foi possível salvar o contrato ${antes.numero || antes.descricao}`
    );
  };

  const excluirContrato = (id: string): { success: boolean; message?: string } => {
    const antes = contratos.find((c) => c.id === id);
    if (!antes) return { success: false, message: 'Contrato não encontrado.' };
    const qtdFaturas = faturas.filter((f) => f.contratoId === id).length;
    if (qtdFaturas > 0) {
      return {
        success: false,
        message: `O contrato tem ${qtdFaturas === 1 ? '1 fatura lançada' : `${qtdFaturas} faturas lançadas`} e não pode ser excluído. As faturas guardam o histórico de custo.`,
      };
    }
    setContratos((prev) => prev.filter((c) => c.id !== id));
    persistir(
      deleteContratoDb(antes),
      () => setContratos((prev) => [antes, ...prev]),
      `Não foi possível excluir o contrato ${antes.numero || antes.descricao}`
    );
    return { success: true };
  };

  const lancarFatura = (dados: Omit<Fatura, 'id' | 'criadoEm' | 'criadoPor' | 'arquivoCaminho'>): Fatura => {
    const nova: Fatura = { ...dados, id: novoId('fat'), criadoEm: new Date().toISOString() };
    setFaturas((prev) => [nova, ...prev]);
    const insercao = insertFaturaDb(nova);
    insercoes.current.set(nova.id, insercao);
    persistir(
      insercao,
      () => setFaturas((prev) => prev.filter((f) => f.id !== nova.id)),
      'Não foi possível lançar a fatura'
    );
    return nova;
  };

  const alterarFatura = (id: string, mudancas: Partial<Fatura>) => {
    const antes = faturas.find((f) => f.id === id);
    if (!antes) return;
    const depois: Fatura = { ...antes, ...mudancas };
    setFaturas((prev) => trocar(prev, depois));
    persistir(updateFaturaDb(antes, depois), () => setFaturas((prev) => trocar(prev, antes)), 'Não foi possível salvar a fatura');
  };

  const excluirFatura = (id: string) => {
    const antes = faturas.find((f) => f.id === id);
    if (!antes) return;
    setFaturas((prev) => prev.filter((f) => f.id !== id));
    persistir(deleteFaturaDb(antes), () => setFaturas((prev) => [antes, ...prev]), 'Não foi possível excluir a fatura');
  };

  // ---------------------------------------------------------------------------
  // Lote 1: gravações que ESPERAM o banco. O formulário só fecha se gravou; se o
  // banco recusar, a mensagem volta para o próprio formulário e nada se perde.
  // ---------------------------------------------------------------------------
  const confirmarNoBanco = async (op: () => Promise<unknown>, contexto: string): Promise<string | null> => {
    try {
      await op();
      return null;
    } catch (err) {
      console.error(contexto, err);
      return mensagemDeErro(err);
    }
  };

  const cadastrarSetor: AppContextType['cadastrarSetor'] = async (data) => {
    const novo: Department = { ...data, id: novoId('dep') };
    const erro = await confirmarNoBanco(() => insertDepartmentDb(novo), 'Cadastrar setor');
    if (erro) return { erro };
    setDepartments((prev) => [...prev, novo]);
    return { item: novo };
  };

  const cadastrarAtivo: AppContextType['cadastrarAtivo'] = async (data) => {
    const duplicado = erroDuplicadoAtivo(assets, data.tag, data.serialNumber);
    if (duplicado) return { erro: duplicado };
    const novo: Asset = {
      ...data,
      id: novoId('ast'),
      historicoCustodia: (data.historicoCustodia || []).map((c) => ({ ...c, id: novoId('cust') })),
    };
    const erro = await confirmarNoBanco(() => insertAssetDb(novo), 'Cadastrar ativo');
    if (erro) return { erro };
    setAssets((prev) => [novo, ...prev]);
    return { item: novo };
  };

  const editarAtivo: AppContextType['editarAtivo'] = async (id, updates) => {
    const antes = assets.find((a) => a.id === id);
    if (!antes) return 'Ativo não encontrado.';
    const depois: Asset = { ...antes, ...updates };
    // Confere duplicados só do que mudou (dado antigo repetido não trava a edição de outros campos)
    const duplicado = erroDuplicadoAtivo(
      assets,
      depois.tag !== antes.tag ? depois.tag : '',
      depois.serialNumber !== antes.serialNumber ? depois.serialNumber : '',
      id
    );
    if (duplicado) return duplicado;
    const erro = await confirmarNoBanco(() => updateAssetDb(antes, depois), 'Salvar ativo');
    if (erro) return erro;
    setAssets((prev) => trocar(prev, depois));
    return null;
  };


  // Renovação de licença (cobrança própria): o lembrete é automático e acompanha
  // a data — salvar/renovar cancela o lembrete aberto antigo e cria o novo.
  const sincronizarLembreteLicenca = async (lic: SoftwareLicense) => {
    try {
      const abertos = lembretes.filter((l) => l.licencaId === lic.id && l.status === 'aberto');
      const forma = lic.formaCobranca || 'propria';
      const aviso = lic.pagamento?.avisoCancelamentoDias;
      const quer = forma === 'propria' && lic.status !== 'inativa' && Boolean(lic.dataRenovacao);
      const limite = quer ? dataLimiteCancelamento(lic.dataRenovacao, aviso) : null;
      const venceEm = quer ? limite || dataDoLembrete(lic.dataRenovacao, aviso ?? 30) : '';
      const titulo = `Renovação de ${lic.nome} em ${formatDate(lic.dataRenovacao)}`;
      if (quer && abertos.length === 1 && abertos[0].venceEm === venceEm && abertos[0].titulo === titulo) return;
      for (const l of abertos) {
        if (isProduction) await encerrarLembreteDb(l.id, 'cancelado', 'Substituído pela sincronização da renovação');
      }
      if (!isProduction) {
        setLembretes((prev) => prev.map((l) => (abertos.some((a) => a.id === l.id) ? { ...l, status: 'cancelado' as const } : l)));
      }
      if (quer) {
        const novo = {
          titulo,
          descricao: limite
            ? `Último dia para cancelar sem renovar: ${formatDate(limite)}. Responsável: ${employees.find((e) => e.id === lic.responsavelId)?.nome || 'T.I.'}.`
            : `Decidir se renova, muda o plano ou cancela. Responsável: ${employees.find((e) => e.id === lic.responsavelId)?.nome || 'T.I.'}.`,
          venceEm,
          licencaId: lic.id,
        };
        if (isProduction) await criarLembreteDb(novo);
        else
          setLembretes((prev) => [
            ...prev,
            { ...novo, id: novoId('lem'), status: 'aberto' as const, criadoEm: new Date().toISOString(), criadoPor: currentUserId || undefined },
          ]);
      }
      if (isProduction) {
        const lems = await fetchLembretesFromDb();
        if (lems) setLembretes(lems);
      }
    } catch {
      // Lembrete é acessório: falhar aqui não desfaz o cadastro da licença.
    }
  };

  const cadastrarLicenca: AppContextType['cadastrarLicenca'] = async (data) => {
    const nova: SoftwareLicense = {
      ...data,
      id: novoId('lic'),
      status: 'ativa',
      assentosAlocados: data.colaboradoresIds ? data.colaboradoresIds.length : 0,
      colaboradoresIds: data.colaboradoresIds || [],
    };
    const erro = await confirmarNoBanco(() => insertLicenseDb(nova), 'Cadastrar licença');
    if (erro) return { erro };
    setLicenses((prev) => [nova, ...prev]);
    await sincronizarLembreteLicenca(nova);
    return { item: nova };
  };

  const editarLicenca: AppContextType['editarLicenca'] = async (id, updates) => {
    const antes = licenses.find((l) => l.id === id);
    if (!antes) return 'Licença não encontrada.';
    const depois: SoftwareLicense = { ...antes, ...updates };
    if (updates.colaboradoresIds) depois.assentosAlocados = updates.colaboradoresIds.length;
    if (depois.assentosTotais < depois.assentosAlocados) {
      return `Assentos totais (${depois.assentosTotais}) não podem ser menos que os ${depois.assentosAlocados} em uso.`;
    }
    const erro = await confirmarNoBanco(() => updateLicenseDb(antes, depois), 'Salvar licença');
    if (erro) return erro;
    setLicenses((prev) => trocar(prev, depois));
    await sincronizarLembreteLicenca(depois);
    return null;
  };

  const ajustarAssentosLicenca: AppContextType['ajustarAssentosLicenca'] = async (id, total, valorMensal, motivo, valorMoeda) => {
    const antes = licenses.find((l) => l.id === id);
    if (!antes) return 'Licença não encontrada.';
    const forma = formaCobrancaDe(antes, contratos);
    const falha = erroAjusteAssentos({
      licenca: { ...antes, formaCobranca: forma },
      total,
      valorMensal,
      motivo,
      papel: currentRole,
      quantidadeContratada: quantidadeContratadaDaLicenca(id, contratos),
    });
    if (falha) return falha;
    if (total === antes.assentosTotais && (valorMensal == null || valorMensal === antes.valorMensal)) return 'Nada mudou: o total e o valor são os mesmos.';
    // O banco só grava o valor junto com a mudança de assentos; trocar só o preço é na edição do software
    if (total === antes.assentosTotais) return 'O total de assentos não mudou. Para trocar só o preço do plano, use Editar software.';
    const acompanhado = forma === 'propria' ? valorMoedaNoAjuste(antes.pagamento, antes.assentosTotais, total) : undefined;
    const depois: SoftwareLicense = {
      ...antes,
      assentosTotais: total,
      valorMensal: forma === 'propria' && valorMensal != null ? valorMensal : antes.valorMensal,
      pagamento: forma === 'propria' && valorMensal != null ? pagamentoComTotal(antes.pagamento, valorMensal, total) : antes.pagamento,
    };
    if (acompanhado !== undefined && depois.pagamento) depois.pagamento = { ...depois.pagamento, valorMoeda: valorMoeda ?? acompanhado };
    const erro = await confirmarNoBanco(() => ajustarAssentosLicencaDb(id, total, valorMensal, motivo), 'Ajustar assentos');
    if (erro) return erro;
    // O ajuste não recebe o valor na moeda: o que foi informado diferente do calculado é gravado em seguida
    if (acompanhado !== undefined && valorMoeda !== undefined && valorMoeda !== acompanhado) {
      const noBanco = { ...depois, pagamento: { ...depois.pagamento!, valorMoeda: acompanhado } };
      const falhaMoeda = await confirmarNoBanco(() => updateLicenseDb(noBanco, depois), 'Salvar o valor na moeda');
      if (falhaMoeda) {
        setLicenses((prev) => trocar(prev, noBanco));
        return `Os assentos foram ajustados, mas o valor na moeda não foi gravado (edite o software): ${falhaMoeda}`;
      }
    }
    if (!isSupabaseConfigured) {
      const valorMudou = depois.valorMensal !== antes.valorMensal;
      setEventosLicencaDemo((prev) => [
        {
          id: novoId('evl'),
          licencaId: id,
          tipo: valorMudou ? 'capacidade_valor' : 'capacidade',
          totalAntes: antes.assentosTotais,
          totalDepois: total,
          valorAntes: antes.valorMensal,
          valorDepois: depois.valorMensal,
          motivo: motivo.trim(),
          por: currentUser?.id,
          em: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
    setLicenses((prev) => trocar(prev, depois));
    return null;
  };

  const eventosDaLicenca: AppContextType['eventosDaLicenca'] = async (id) => {
    if (!isSupabaseConfigured) return eventosLicencaDemo.filter((e) => e.licencaId === id);
    return fetchEventosLicencaDb(id);
  };

  /** Lote 1 (L3): inativar com motivo e sem assento em uso; reativar só o admin */
  const mudarSituacaoLicenca: AppContextType['mudarSituacaoLicenca'] = async (id, ativa, motivo) => {
    const antes = licenses.find((l) => l.id === id);
    if (!antes) return 'Licença não encontrada.';
    if (ativa) {
      if (currentRole !== 'ti_admin') return 'Só o administrador da T.I. reativa uma licença.';
      // A próxima inativação pede motivo novo (o banco também limpa)
      return editarLicenca(id, { status: 'ativa', inativacaoMotivo: undefined, inativadaEm: undefined, inativadaPor: undefined });
    }
    if ((motivo || '').trim().length < 5) return 'Informe o motivo da inativação.';
    if (antes.colaboradoresIds.length > 0) {
      return `Libere ${antes.colaboradoresIds.length === 1 ? 'o assento' : `os ${antes.colaboradoresIds.length} assentos`} em uso antes de inativar a licença.`;
    }
    const erro = await editarLicenca(id, {
      status: 'inativa',
      inativacaoMotivo: (motivo || '').trim(),
      inativadaEm: new Date().toISOString(),
      inativadaPor: currentUser?.id,
    });
    return erro;
  };

  const cadastrarFornecedor: AppContextType['cadastrarFornecedor'] = async (dados) => {
    const novo: Fornecedor = { ...dados, id: novoId('forn'), criadoEm: new Date().toISOString() };
    const erro = await confirmarNoBanco(() => insertFornecedorDb(novo), 'Cadastrar fornecedor');
    if (erro) return { erro };
    setFornecedores((prev) => [...prev, novo].sort((a, b) => a.nome.localeCompare(b.nome)));
    return { item: novo };
  };

  const editarFornecedor: AppContextType['editarFornecedor'] = async (id, mudancas) => {
    const antes = fornecedores.find((f) => f.id === id);
    if (!antes) return 'Fornecedor não encontrado.';
    const depois: Fornecedor = { ...antes, ...mudancas };
    const erro = await confirmarNoBanco(() => updateFornecedorDb(antes, depois), 'Salvar fornecedor');
    if (erro) return erro;
    setFornecedores((prev) => trocar(prev, depois));
    return null;
  };

  const cadastrarContrato: AppContextType['cadastrarContrato'] = async (dados) => {
    const novo: Contrato = { ...dados, id: novoId('ctr'), criadoEm: new Date().toISOString() };
    const erro = await confirmarNoBanco(() => insertContratoDb(novo), 'Cadastrar contrato');
    if (erro) return { erro };
    setContratos((prev) => [novo, ...prev]);
    return { item: novo };
  };

  const editarContrato: AppContextType['editarContrato'] = async (id, mudancas) => {
    const antes = contratos.find((c) => c.id === id);
    if (!antes) return 'Contrato não encontrado.';
    const depois: Contrato = { ...antes, ...mudancas };
    const erro = await confirmarNoBanco(() => updateContratoDb(antes, depois), 'Salvar contrato');
    if (erro) return erro;
    setContratos((prev) => trocar(prev, depois));
    return null;
  };

  const cadastrarFatura: AppContextType['cadastrarFatura'] = async (dados) => {
    const nova: Fatura = { ...dados, id: novoId('fat'), criadoEm: new Date().toISOString() };
    // L2 + seção 6: licença paga por contrato vigente na competência → a fatura vai para o contrato
    if (nova.licencaId) {
      const contrato = contratoQuePagaLicenca(nova.licencaId, contratos, nova.competencia);
      if (contrato) {
        nova.contratoId = contrato.id;
        delete nova.licencaId;
      }
    }
    const erro = await confirmarNoBanco(() => insertFaturaDb(nova), 'Lançar fatura');
    if (erro) return { erro };
    setFaturas((prev) => [nova, ...prev]);
    return { item: nova };
  };

  const editarFatura: AppContextType['editarFatura'] = async (id, mudancas) => {
    const antes = faturas.find((f) => f.id === id);
    if (!antes) return 'Fatura não encontrada.';
    const depois: Fatura = { ...antes, ...mudancas };
    const erro = await confirmarNoBanco(() => updateFaturaDb(antes, depois), 'Salvar fatura');
    if (erro) return erro;
    setFaturas((prev) => trocar(prev, depois));
    return null;
  };

  const encerrarContrato: AppContextType['encerrarContrato'] = async (id, motivo, em) => {
    const antes = contratos.find((c) => c.id === id);
    if (!antes) return 'Contrato não encontrado.';
    if (motivo.trim().length < 5) return 'Informe o motivo do encerramento (mínimo 5 caracteres).';
    const data = em || isoLocal(new Date());
    const erro = await confirmarNoBanco(() => situacaoContratoDb(id, 'encerrado', motivo, data), 'Encerrar contrato');
    if (erro) return erro;
    setContratos((prev) =>
      trocar(prev, { ...antes, status: 'encerrado', encerradoEm: data, encerramentoMotivo: motivo.trim(), encerradoPor: currentUser?.id })
    );
    return null;
  };

  const reabrirContrato: AppContextType['reabrirContrato'] = async (id) => {
    const antes = contratos.find((c) => c.id === id);
    if (!antes) return 'Contrato não encontrado.';
    if (currentRole !== 'ti_admin') return 'Só o administrador reabre um contrato encerrado.';
    const erro = await confirmarNoBanco(() => situacaoContratoDb(id, 'ativo'), 'Reabrir contrato');
    if (erro) return erro;
    setContratos((prev) =>
      trocar(prev, { ...antes, status: 'ativo', encerradoEm: undefined, encerramentoMotivo: undefined, encerradoPor: undefined })
    );
    return null;
  };

  /** Copia o contrato com datas novas (itens e linhas passam para o novo); o anterior termina na véspera */
  const renovarContrato: AppContextType['renovarContrato'] = async (id, inicio, fim, valor, numero) => {
    const antes = contratos.find((c) => c.id === id);
    if (!antes) return { erro: 'Contrato não encontrado.' };
    if (fim && fim < inicio) return { erro: 'O fim precisa ser depois do início.' };
    let novoIdDb = '';
    const erro = await confirmarNoBanco(async () => {
      novoIdDb = await renovarContratoDb(id, inicio, fim, valor, numero);
    }, 'Renovar contrato');
    if (erro) return { erro };
    const vespera = new Date(`${inicio}T12:00:00`);
    vespera.setDate(vespera.getDate() - 1);
    const fimAnterior = isoLocal(vespera);
    const novo: Contrato = {
      ...antes,
      id: novoIdDb || novoId('ctr'),
      numero: numero?.trim() || antes.numero,
      inicio,
      fim,
      valor,
      renovadoDe: antes.id,
      status: 'ativo',
      encerradoEm: undefined,
      encerramentoMotivo: undefined,
      arquivoCaminho: undefined,
      criadoEm: new Date().toISOString(),
    };
    setContratos((prev) => [
      novo,
      ...prev.map((c) => (c.id === id && (!c.fim || c.fim >= inicio) && c.inicio <= fimAnterior ? { ...c, fim: fimAnterior } : c)),
    ]);
    // 17/12: contrato renovado já nasce com lembrete de vencimento (30 dias antes
    // do fim), igual ao botão manual da ficha — sem depender de clique
    if (fim) {
      try {
        const lembrete = {
          titulo: `Contrato ${novo.numero || novo.descricao || 'renovado'} vence em ${formatDate(fim)}`,
          descricao: 'Decidir renovação, renegociação ou encerramento do contrato.',
          venceEm: dataDoLembrete(fim, 30),
          contratoId: novo.id,
        };
        if (isProduction) {
          await criarLembreteDb(lembrete);
          const lems = await fetchLembretesFromDb();
          if (lems) setLembretes(lems);
        } else {
          setLembretes((prev) => [
            ...prev,
            { ...lembrete, id: novoId('lem'), status: 'aberto' as const, criadoEm: new Date().toISOString(), criadoPor: currentUserId || undefined },
          ]);
        }
      } catch {
        // Lembrete é acessório: falhar aqui não desfaz a renovação.
      }
    }
    return { item: novo };
  };

  const desfazerPagamento: AppContextType['desfazerPagamento'] = async (faturaId, motivo) => {
    const antes = faturas.find((f) => f.id === faturaId);
    if (!antes) return 'Fatura não encontrada.';
    if (currentRole !== 'ti_admin') return 'Só o administrador desfaz um pagamento.';
    if (motivo.trim().length < 5) return 'Informe o motivo (mínimo 5 caracteres).';
    const erro = await confirmarNoBanco(() => desfazerPagamentoDb(faturaId, motivo), 'Desfazer pagamento');
    if (erro) return erro;
    setFaturas((prev) => trocar(prev, { ...antes, status: 'a_pagar', pagoEm: undefined, valorPago: undefined, estornoMotivo: motivo.trim() }));
    return null;
  };

  /** Cancela a fatura esperando o banco; devolve o erro para a tela mostrar (null = ok) */
  const cancelarFatura: AppContextType['cancelarFatura'] = async (faturaId) => {
    const antes = faturas.find((f) => f.id === faturaId);
    if (!antes) return 'Fatura não encontrada.';
    const depois: Fatura = { ...antes, status: 'cancelada' };
    const erro = await confirmarNoBanco(() => updateFaturaDb(antes, depois), 'Cancelar fatura');
    if (erro) return erro;
    setFaturas((prev) => trocar(prev, depois));
    return null;
  };

  const cancelarFaturasDoCadastro: AppContextType['cancelarFaturasDoCadastro'] = async (licencaId, manter) => {
    let ids: string[] = [];
    const erro = await confirmarNoBanco(async () => {
      ids = await cancelarFaturasAutomaticasDb(licencaId, manter);
    }, 'Cancelar as faturas do software');
    if (erro) return erro;
    setFaturas((prev) => prev.map((f) => (ids.includes(f.id) ? { ...f, status: 'cancelada' } : f)));
    return null;
  };

  const anexarArquivoRegistro = async (
    tabela: 'contratos' | 'faturas',
    id: string,
    arquivo: File,
    anterior: string | undefined,
    aplicar: (caminho: string) => void
  ) => {
    try {
      await insercoes.current.get(id);
      aplicar(await gravarArquivoDb(tabela, id, arquivo, anterior));
      return true;
    } catch (err) {
      console.error(`Arquivo (${tabela})`, err);
      setDbErro(`Não foi possível anexar "${arquivo.name}": ${mensagemDeErro(err)}.`);
      return false;
    }
  };

  const anexarArquivoContrato = (contratoId: string, arquivo: File) =>
    anexarArquivoRegistro('contratos', contratoId, arquivo, contratos.find((c) => c.id === contratoId)?.arquivoCaminho, (caminho) =>
      setContratos((prev) => prev.map((c) => (c.id === contratoId ? { ...c, arquivoCaminho: caminho } : c)))
    );

  const anexarArquivoFatura = (faturaId: string, arquivo: File) =>
    anexarArquivoRegistro('faturas', faturaId, arquivo, faturas.find((f) => f.id === faturaId)?.arquivoCaminho, (caminho) =>
      setFaturas((prev) => prev.map((f) => (f.id === faturaId ? { ...f, arquivoCaminho: caminho } : f)))
    );

  // Service Desk / Chamados
  const createTicket = async (
    ticketData: Omit<Ticket, 'id' | 'codigo' | 'dataCriacao' | 'dataAtualizacao' | 'mensagens'>
  ): Promise<Ticket | null> => {
    const now = new Date().toISOString();
    const id = novoId('tkt');
    // Código definitivo vem do banco; o local só vale no modo demonstração
    const codigoLocal = `#CH-${new Date().getFullYear()}-${(tickets.length + 1).toString().padStart(4, '0')}`;

    // Lote 1: a descrição já é a abertura. A mensagem inicial só existe quando quem
    // registra é o próprio solicitante; em nome de outra pessoa (T.I.), não há
    // mensagem (o banco recusaria o autor diferente de quem grava).
    const emNomeDeOutro = !!currentUser && ticketData.solicitanteId !== currentUser.id;
    const newTicket: Ticket = {
      ...ticketData,
      id,
      codigo: codigoLocal,
      dataCriacao: now,
      dataAtualizacao: now,
      mensagens: emNomeDeOutro
        ? []
        : [
            {
              id: novoId('msg'),
              autorId: ticketData.solicitanteId,
              autorNome: ticketData.solicitanteNome,
              autorRole: currentRole,
              texto: ticketData.descricao,
              ehNotaInterna: false,
              data: now,
              anexos: ticketData.anexos,
            },
          ],
    };

    try {
      const doBanco = await insertTicketDb(newTicket);
      const salvo: Ticket = { ...newTicket, codigo: doBanco?.codigo || newTicket.codigo };
      setTickets((prev) => [salvo, ...prev]);
      // A mensagem depende do chamado (FK): grava depois dele (MED-02)
      try {
        if (newTicket.mensagens[0]) await insertTicketMessageDb(id, newTicket.mensagens[0]);
      } catch (err) {
        setDbErro(
          `O chamado ${salvo.codigo} foi aberto, mas a descrição inicial não foi salva como mensagem: ${mensagemDeErro(err)}`
        );
      }
      return salvo;
    } catch (err) {
      console.error('Erro ao abrir chamado', err);
      setDbErro(`Não foi possível abrir o chamado: ${mensagemDeErro(err)}.`);
      return null;
    }
  };

  const enviosSemConfirmacao = useRef(new Map<string, string>());

  const addTicketMessage = (
    ticketId: string,
    texto: string,
    ehNotaInterna: boolean,
    anexos?: TicketAttachment[]
  ): Promise<boolean | null> => {
    if (!currentUser) return Promise.resolve(false);
    const now = new Date().toISOString();
    // Reenvio do que ficou sem confirmação usa o mesmo id: o banco não duplica
    const chaveEnvio = JSON.stringify([ticketId, ehNotaInterna, texto, anexos?.map((a) => [a.nome, a.tamanho])]);
    const newMessage = {
      id: enviosSemConfirmacao.current.get(chaveEnvio) || novoId('msg'),
      autorId: currentUser.id,
      autorNome: currentUser.nome,
      autorRole: currentRole,
      texto,
      ehNotaInterna,
      data: now,
      anexos,
    };

    // Não regrava o chamado: o banco atualiza data_atualizacao ao receber a mensagem
    setTickets((prev) =>
      prev.map((tkt) =>
        tkt.id === ticketId
          ? {
              ...tkt,
              dataAtualizacao: now,
              mensagens: [...tkt.mensagens.filter((m) => m.id !== newMessage.id), newMessage],
              // Fase 10 C1: resposta pública da T.I. conta como 1ª resposta
              // (Lote 1: a mensagem de quem abriu o chamado não conta, mesmo sendo da T.I.)
              primeiraRespostaEm:
                tkt.primeiraRespostaEm ||
                (ehTI && !ehNotaInterna && tkt.solicitanteId !== currentUser.id ? now : undefined),
              // 22/12: a resposta de quem abriu tira de "aguardando solicitante" (o banco faz o mesmo)
              ...(!ehNotaInterna && tkt.solicitanteId === currentUser.id && aguardandoSolicitante(tkt)
                ? { status: tkt.tecnicoResponsavelId ? ('em_andamento' as const) : ('aberto' as const), aguardandoMotivo: undefined }
                : {}),
            }
          : tkt
      )
    );
    // Reteste 23/12 (H): o histórico relia antes de o banco gravar a volta de "aguardando
    // solicitante"; depois de gravada a mensagem, toca a data para o histórico reler
    // true gravou · false não gravou · null não deu para conferir
    let situacao: boolean | null = true;
    const gravacao = insertTicketMessageDb(ticketId, newMessage)
      .catch(async (err) => {
        // O banco pode ter gravado e a resposta se perdido: confere antes de desfazer
        situacao = await mensagemGravadaDb(newMessage.id).catch(() => null);
        if (situacao !== true) throw err;
      })
      .then(() => {
        enviosSemConfirmacao.current.delete(chaveEnvio);
        setTickets((prev) => prev.map((tkt) => (tkt.id === ticketId ? { ...tkt, dataAtualizacao: new Date().toISOString() } : tkt)));
      });
    persistir(
      gravacao,
      () =>
        setTickets((prev) =>
          prev.map((tkt) =>
            tkt.id === ticketId ? { ...tkt, mensagens: tkt.mensagens.filter((m) => m.id !== newMessage.id) } : tkt
          )
        ),
      'Não foi possível enviar a mensagem'
    );
    // Quem chama só limpa o campo se gravou
    return gravacao.then(
      () => true,
      () => {
        if (situacao === null) enviosSemConfirmacao.current.set(chaveEnvio, newMessage.id);
        return situacao;
      }
    );
  };

  const alterarChamado = (ticketId: string, mudar: (t: Ticket) => Ticket, contexto: string) => {
    const antes = tickets.find((t) => t.id === ticketId);
    if (!antes) return;
    const depois = { ...mudar(antes), dataAtualizacao: new Date().toISOString() };
    setTickets((prev) => trocar(prev, depois));
    // Se o banco recusar, desfaz só os campos que esta alteração mudou (uma mensagem enviada
    // ou outra alteração feita nesse meio-tempo continua na tela)
    const campos = (Object.keys(depois) as (keyof Ticket)[]).filter((k) => depois[k] !== antes[k]);
    const desfazer = () =>
      setTickets((prev) =>
        prev.map((t) => {
          if (t.id !== ticketId) return t;
          const volta = { ...t } as Record<string, unknown>;
          for (const k of campos) volta[k] = antes[k];
          return volta as unknown as Ticket;
        })
      );
    persistir(updateTicketDb(antes, depois), desfazer, contexto);
  };

  // Fase 5: status, técnico e checklist mudam na tela como rascunho e só são
  // gravados aqui, quando a pessoa clica em "Salvar alterações" (um único UPDATE).
  const salvarAlteracoesChamado = (ticketId: string, mudancas: AlteracoesChamado) => {
    const tecnico = mudancas.tecnicoId ? employees.find((e) => e.id === mudancas.tecnicoId) : undefined;
    const agora = new Date().toISOString();
    alterarChamado(
      ticketId,
      (t) => {
        let novo: Ticket = { ...t };
        if (mudancas.status) {
          novo = { ...novo, status: mudancas.status, dataResolucao: mudancas.status === 'resolvido' ? agora : t.dataResolucao };
        }
        if (mudancas.aguardandoMotivo !== undefined) novo = { ...novo, aguardandoMotivo: mudancas.aguardandoMotivo || undefined };
        // Fase 10 C1: a T.I. assumir ou mudar a situação conta como 1ª resposta (o banco faz o mesmo)
        if (ehTI && !novo.primeiraRespostaEm && (mudancas.status || mudancas.tecnicoId !== undefined)) {
          novo = { ...novo, primeiraRespostaEm: agora };
        }
        // O banco limpa o motivo quando o chamado deixa de aguardar; a tela acompanha
        if (novo.status !== 'aguardando_terceiro') novo = { ...novo, aguardandoMotivo: undefined };
        if (mudancas.tecnicoId !== undefined) {
          novo = {
            ...novo,
            tecnicoResponsavelId: mudancas.tecnicoId || undefined,
            tecnicoResponsavelNome: mudancas.tecnicoId ? tecnico?.nome || 'Técnico de TI' : undefined,
          };
          // 22/12: assumir um chamado "aberto" põe "em atendimento" (mesma regra do banco)
          if (mudancas.tecnicoId && !t.tecnicoResponsavelId && t.tipo === 'suporte' && t.status === 'aberto' && novo.status === 'aberto') {
            novo = { ...novo, status: 'em_andamento' };
          }
        }
        if (mudancas.checklist && t.offboarding) {
          const marcados = mudancas.checklist;
          novo = {
            ...novo,
            offboarding: {
              ...t.offboarding,
              checklist: t.offboarding.checklist.map((item) =>
                item.id in marcados ? { ...item, concluido: marcados[item.id] } : item
              ),
            },
          };
        }
        if (mudancas.ativoId !== undefined) novo = { ...novo, ativoId: mudancas.ativoId || undefined };
        if (mudancas.linhaId !== undefined) novo = { ...novo, linhaId: mudancas.linhaId || undefined };
        if (mudancas.titulo !== undefined && mudancas.titulo.trim()) novo = { ...novo, titulo: mudancas.titulo.trim() };
        if (mudancas.categoria) novo = { ...novo, categoria: mudancas.categoria };
        if (mudancas.prioridade) novo = { ...novo, prioridade: mudancas.prioridade };
        if (mudancas.softwareId !== undefined) {
          novo = {
            ...novo,
            softwareId: mudancas.softwareId || undefined,
            softwareNome: mudancas.softwareId ? licenses.find((l) => l.id === mudancas.softwareId)?.nome : undefined,
          };
        }
        // Admissão e desligamento: a pessoa do processo não muda por aqui
        // Fase 10: na admissão, liga a pessoa cadastrada ao chamado (só enquanto não houver uma)
        if (mudancas.colaboradorId !== undefined && (t.tipo === 'suporte' || (t.tipo === 'onboarding' && !t.colaboradorId))) {
          novo = { ...novo, colaboradorId: mudancas.colaboradorId || undefined };
        }
        return novo;
      },
      'Não foi possível salvar as alterações do chamado'
    );
  };

  // Termos de Responsabilidade
  const createTerm = async (
    data: Omit<ResponsibilityTerm, 'id' | 'codigo' | 'dataEmissao'>
  ): Promise<ResponsibilityTerm | null> => {
    const novo: ResponsibilityTerm = {
      ...data,
      id: novoId('tr'),
      codigo: `#TR-${new Date().getFullYear()}-${(terms.length + 1).toString().padStart(4, '0')}`,
      dataEmissao: isoLocal(new Date()),
    };
    try {
      const doBanco = await insertTermDb(novo);
      const salvo: ResponsibilityTerm = { ...novo, codigo: doBanco?.codigo || novo.codigo };
      setTerms((prev) => [salvo, ...prev]);
      return salvo;
    } catch (err) {
      console.error('Erro ao gerar termo', err);
      setDbErro(`Não foi possível gerar o termo: ${mensagemDeErro(err)}.`);
      return null;
    }
  };

  const markTermSigned = (termId: string, arquivoUrl?: string) => {
    const antes = terms.find((t) => t.id === termId);
    if (!antes) return;
    const depois: ResponsibilityTerm = {
      ...antes,
      statusAssinatura: 'assinado',
      arquivoAssinadoUrl: arquivoUrl || 'https://cdn.nexuscorp.com.br/termos/assinado-scan.pdf',
      // Fase 6: termos do processo guiado registram a forma (documento físico anexado)
      ...(antes.formaAssinatura ? { formaAssinatura: 'documento' as const } : {}),
    };
    setTerms((prev) => trocar(prev, depois));
    persistir(updateTermDb(antes, depois), () => setTerms((prev) => trocar(prev, antes)), `Não foi possível registrar a assinatura de ${antes.codigo}`);
  };

  // ---------------------------------------------------------------------------
  // Fase 10 · Atendimento documentado (as regras e o histórico ficam no banco)
  // ---------------------------------------------------------------------------
  const mudarNoChamado = (ticketId: string, mudar: (t: Ticket) => Ticket) =>
    setTickets((prev) => prev.map((t) => (t.id === ticketId ? mudar(t) : t)));

  /** Executa a função do banco e relê o chamado; no modo demonstração, aplica localmente */
  const acaoNoChamado = async (
    ticketId: string,
    noBanco: () => Promise<void>,
    local: (t: Ticket) => Ticket,
    contexto: string
  ): Promise<string | null> => {
    try {
      if (isProduction) {
        await noBanco();
        const relido = await fetchChamadoDb(ticketId);
        if (relido) {
          // Campos que o banco limpou somem também na tela
          mudarNoChamado(ticketId, (t) => ({
            ...t,
            resolucao: undefined,
            cancelamento: undefined,
            avaliacao: undefined,
            aguardandoMotivo: undefined,
            ...relido,
          }));
        } else {
          // Gravou, mas a releitura falhou: mostra o efeito esperado (corrige na próxima carga)
          mudarNoChamado(ticketId, (t) => ({ ...local(t), dataAtualizacao: new Date().toISOString() }));
        }
      } else {
        mudarNoChamado(ticketId, (t) => ({ ...local(t), dataAtualizacao: new Date().toISOString() }));
      }
      return null;
    } catch (err) {
      console.error(contexto, err);
      return mensagemDeErro(err);
    }
  };

  const resolverChamado = async (ticketId: string, dados: DadosResolucao) => {
    const problema = erroResolucao(dados);
    if (problema) return problema;
    if (!isProduction && !ehTI) return 'Apenas a T.I. registra a solução de um chamado.';
    const agora = new Date().toISOString();
    return acaoNoChamado(
      ticketId,
      () => resolverChamadoDb(ticketId, dados),
      (t) => ({
        ...t,
        status: 'resolvido',
        dataResolucao: agora,
        avaliacao: undefined,
        resolucao: { ...dados, solucao: dados.solucao.trim(), resolvidoPor: currentUser?.id, resolvidoEm: agora },
      }),
      'Registrar solução'
    );
  };

  const cancelarChamado = async (ticketId: string, motivo: MotivoCancelamento, detalhe?: string, ciente = false) => {
    const chamado = tickets.find((t) => t.id === ticketId);
    const problema = erroCancelamento(motivo, detalhe || '', chamado?.tipo);
    if (problema) return problema;
    // 22/12 (achado 42): o RH cancela admissão/desligamento enquanto a T.I. não fez passo com efeito
    if (
      chamado &&
      !podeCancelar(chamado, currentRole, currentUser?.id) &&
      !rhPodeCancelar(chamado, currentRole, processoItens.filter((i) => i.chamadoId === ticketId))
    )
      return 'Não é possível cancelar este chamado.';
    const local = (t: Ticket): Ticket => ({
      ...t,
      status: 'cancelado',
      cancelamento: { motivo, detalhe: detalhe?.trim() || undefined, canceladoPor: currentUser?.id },
    });
    if (chamado && ehProcesso(chamado)) {
      // Lote 1: passos já feitos precisam da ciência; o banco cria o lembrete do que reverter
      const feitos = passosAReverter(processoItens.filter((i) => i.chamadoId === ticketId));
      if (feitos.length && !ciente) {
        return `Estes passos já foram feitos e precisam ser revertidos: ${feitos.map((i) => i.titulo).join('; ')}. Confirme que vai revertê-los para cancelar.`;
      }
      const erro = await acaoNoChamado(
        ticketId,
        () => cancelarProcessoDb(ticketId, motivo, (detalhe || '').trim(), ciente),
        local,
        'Cancelar processo'
      );
      if (!erro) {
        if (isProduction) {
          // o banco cria o lembrete da reversão e cancela os agendamentos dos passos
          const lidos = await fetchLembretesFromDb();
          if (lidos) setLembretes(lidos);
        } else if (feitos.length) {
          setLembretes((prev) => [
            {
              id: novoId('lem'),
              titulo: `Reverter passos do processo cancelado — ${chamado.codigo}`,
              descricao: `Processo cancelado com passos já feitos. Reverter: ${feitos.map((i) => `${i.titulo} (${acaoDeReversao(i, employees.find((e) => e.id === i.destinoColaboradorId)?.nome, recursos.find((r) => r.id === i.recursoId)?.tipo === 'acessorio')})${notaMantido(i.tipo)}`).join('; ')}. Motivo: ${(detalhe || '').trim()}`,
              venceEm: isoLocal(new Date()),
              status: 'aberto',
              chamadoId: ticketId,
              colaboradorId: chamado.colaboradorId,
              criadoPor: currentUser?.id,
              criadoEm: new Date().toISOString(),
            },
            ...prev,
          ]);
        }
      }
      return erro;
    }
    return acaoNoChamado(ticketId, () => cancelarChamadoDb(ticketId, motivo, detalhe?.trim()), local, 'Cancelar chamado');
  };

  const editarMeuChamado = async (ticketId: string, titulo: string, descricao: string) => {
    const problema = erroEdicaoChamado(titulo, descricao);
    if (problema) return problema;
    const chamado = tickets.find((t) => t.id === ticketId);
    if (chamado && !podeEditarMeuChamado(chamado, currentUser?.id)) return 'Só quem abriu edita o chamado, enquanto ele não for encerrado.';
    return acaoNoChamado(
      ticketId,
      () => editarMeuChamadoDb(ticketId, titulo.trim(), descricao.trim()),
      (t) => ({ ...t, titulo: titulo.trim(), descricao: descricao.trim() }),
      'Editar chamado'
    );
  };

  const reabrirChamado = async (ticketId: string, motivo: string) => {
    if (motivo.trim().length < 5) return 'Explique por que o problema continua.';
    const erro = await acaoNoChamado(
      ticketId,
      () => reabrirChamadoDb(ticketId, motivo.trim()),
      (t) => ({
        ...t,
        status: t.tecnicoResponsavelId ? 'em_andamento' : 'aberto',
        reaberturas: (t.reaberturas || 0) + 1,
        solucaoAnterior: t.resolucao ?? t.solucaoAnterior,
        resolucao: undefined,
        avaliacao: undefined,
      }),
      'Reabrir chamado'
    );
    // O banco já gravou o motivo na conversa; aqui só aparece na tela
    if (!erro && currentUser) {
      mudarNoChamado(ticketId, (t) => ({
        ...t,
        mensagens: [
          ...t.mensagens,
          {
            id: novoId('msg'),
            autorId: currentUser.id,
            autorNome: currentUser.nome,
            autorRole: currentRole,
            texto: `Reaberto: ${motivo.trim()}`,
            ehNotaInterna: false,
            data: new Date().toISOString(),
          },
        ],
      }));
    }
    return erro;
  };

  const avaliarChamado = async (ticketId: string, nota: number, comentario?: string) => {
    if (nota < 1 || nota > 5) return 'A avaliação vai de 1 a 5.';
    return acaoNoChamado(
      ticketId,
      () => avaliarChamadoDb(ticketId, nota, comentario?.trim()),
      (t) => ({ ...t, avaliacao: { nota, comentario: comentario?.trim() || undefined } }),
      'Avaliar chamado'
    );
  };

  // Fase 10 C1: as mudanças de situação (pausas do prazo) acompanham os chamados
  const [eventosSla, setEventosSla] = useState<Record<string, EventoChamado[]>>({});
  const chaveSla = tickets.map((t) => `${t.id}:${t.status}:${t.aguardandoMotivo || ''}`).join('|');
  useEffect(() => {
    if (!isProduction || !currentUser) return;
    let vivo = true;
    void fetchEventosStatusDb().then((e) => {
      if (vivo) setEventosSla(e);
    });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveSla, currentUser?.id]);
  const prazosSla = prazosEfetivos(settings.sla);

  const carregarEventosChamado = async (ticketId: string): Promise<EventoChamado[]> => {
    if (isProduction) return fetchEventosChamadoDb(ticketId);
    // Demonstração: um histórico mínimo a partir do próprio chamado
    const t = tickets.find((x) => x.id === ticketId);
    if (!t) return [];
    const eventos: EventoChamado[] = [{ id: `${t.id}-a`, chamadoId: t.id, tipo: 'aberto', criadoEm: t.dataCriacao, autorId: t.solicitanteId }];
    if (t.resolucao) {
      eventos.push({ id: `${t.id}-r`, chamadoId: t.id, tipo: 'resolvido', criadoEm: t.resolucao.resolvidoEm || t.dataAtualizacao, autorId: t.resolucao.resolvidoPor });
    }
    if (t.cancelamento) {
      eventos.push({ id: `${t.id}-c`, chamadoId: t.id, tipo: 'cancelado', detalhe: t.cancelamento.motivo, criadoEm: t.dataAtualizacao, autorId: t.cancelamento.canceladoPor });
    }
    return eventos;
  };

  // ---------------------------------------------------------------------------
  // Fase 3 · Offboarding automático e LGPD
  // ---------------------------------------------------------------------------
  const concluirOffboarding = async (ticketId: string): Promise<ResumoOffboarding | null> => {
    const tkt = tickets.find((t) => t.id === ticketId);
    const colabId = tkt?.offboarding?.colaboradorId;
    if (!tkt || !colabId) return null;

    if (isProduction) {
      try {
        // Uma transação no banco: devolve ativos, libera licenças, desliga e resolve
        const resumo = await concluirOffboardingDb(ticketId);
        await loadDataFromSupabase();
        return resumo;
      } catch (err) {
        console.error('Erro ao concluir offboarding', err);
        setDbErro(`Não foi possível concluir o desligamento: ${mensagemDeErro(err)}.`);
        return null;
      }
    }

    // Modo demonstração: mesma regra, só na memória
    const hoje = isoLocal(new Date());
    const ativosDoColab = assets.filter((a) => a.custodianteId === colabId);
    const licsDoColab = licenses.filter((l) => l.colaboradoresIds.includes(colabId));
    setAssets((prev) =>
      prev.map((a) =>
        a.custodianteId !== colabId
          ? a
          : {
              ...a,
              custodianteId: undefined,
              status: statusAoMudarCustodia(a, null),
              dataEntregaAtual: undefined,
              historicoCustodia: a.historicoCustodia.map((h) =>
                h.colaboradorId === colabId && !h.dataDevolucao
                  ? { ...h, dataDevolucao: hoje, motivoDevolucao: `Devolução por desligamento (${tkt.codigo})` }
                  : h
              ),
            }
      )
    );
    setLicenses((prev) =>
      prev.map((l) => {
        if (!l.colaboradoresIds.includes(colabId)) return l;
        const ids = l.colaboradoresIds.filter((x) => x !== colabId);
        return { ...l, colaboradoresIds: ids, assentosAlocados: ids.length };
      })
    );
    setEmployees((prev) => prev.map((e) => (e.id === colabId ? { ...e, status: 'desligado' } : e)));
    setTickets((prev) =>
      prev.map((t) =>
        t.id !== ticketId || !t.offboarding
          ? t
          : {
              ...t,
              status: 'resolvido',
              offboarding: { ...t.offboarding, checklist: t.offboarding.checklist.map((c) => ({ ...c, concluido: true })) },
            }
      )
    );
    return { colaboradorId: colabId, ativosDevolvidos: ativosDoColab.length, licencasLiberadas: licsDoColab.length };
  };

  const anonimizarColaborador = async (employeeId: string): Promise<boolean> => {
    if (isProduction) {
      try {
        await anonimizarColaboradorDb(employeeId);
        await loadDataFromSupabase();
        return true;
      } catch (err) {
        console.error('Erro ao anonimizar', err);
        setDbErro(`Não foi possível anonimizar: ${mensagemDeErro(err)}.`);
        return false;
      }
    }
    const rotulo = 'Titular anonimizado';
    setEmployees((prev) =>
      prev.map((e) =>
        e.id === employeeId
          ? { ...e, nome: rotulo, email: `anonimizado.${e.id}@anonimizado.invalid`, telefone: undefined, avatarUrl: undefined }
          : e
      )
    );
    return true;
  };

  // ---------------------------------------------------------------------------
  // Fase 3 · Senha (recuperação e convite)
  // ---------------------------------------------------------------------------
  const solicitarRecuperacaoSenha = async (email: string) => {
    const res = await solicitarRecuperacaoSenhaSupabase(email);
    return res.error ? { success: false, error: res.error } : { success: true };
  };

  const definirNovaSenha = async (senha: string) => {
    const res = await definirSenhaSupabase(senha);
    if (res.error) return { success: false, error: res.error };
    // Recarrega sem o link na URL: a sessão segue ativa e o fluxo normal carrega os dados.
    // Sem desmarcar precisaDefinirSenha antes: isso montava o LoginView por um instante,
    // que mandava a pessoa de volta ao login (/#entrar) mesmo com a sessão válida.
    window.location.replace(`${window.location.origin}/app/`);
    return { success: true };
  };

  // ---------------------------------------------------------------------------
  // Fase 6 · Processos guiados (onboarding/offboarding com checklist)
  // Cada passo é uma ação explícita da T.I. ("Registrar"); o banco valida e
  // faz os efeitos no inventário numa transação. Depois, recarrega o que mudou.
  // ---------------------------------------------------------------------------
  const recarregarProcesso = async () => {
    const [itens, recs, ativos, lics, chamados, lems, termos] = await Promise.all([
      fetchProcessoItensFromDb(),
      fetchRecursosFromDb(),
      fetchAssetsFromDb(),
      fetchLicensesFromDb(),
      carregarChamados(),
      fetchLembretesFromDb(),
      fetchTermsFromDb(),
    ]);
    if (itens) setProcessoItens(itens);
    if (recs) setRecursos(recs);
    if (ativos) setAssets(ativos);
    if (lics) setLicenses(lics);
    if (chamados) setTickets(chamados);
    if (lems) setLembretes(lems);
    if (termos) setTerms(termos);
    await recarregarAtribuicoes();
  };

  const salvarChecklist = async (chamadoId: string, rascunhos: ProcessoItemRascunho[]) => {
    if (rascunhos.length === 0) return true;
    const ordemInicial = Math.max(0, ...processoItens.filter((i) => i.chamadoId === chamadoId).map((i) => i.ordem));
    if (isProduction) {
      try {
        const novos = await inserirProcessoItensDb(chamadoId, rascunhos, ordemInicial);
        if (novos) setProcessoItens((prev) => [...prev, ...novos]);
        // Deu certo na nova tentativa: o aviso da anterior sai
        if (dbErro?.startsWith('Não foi possível salvar o checklist')) setDbErro(null);
        return true;
      } catch (err) {
        setDbErro(`Não foi possível salvar o checklist: ${mensagemDeErro(err)}.`);
        return false;
      }
    }
    const agora = new Date().toISOString();
    setProcessoItens((prev) => [
      ...prev,
      ...rascunhos.map(({ chave: _chave, ...r }, i): ProcessoItem => ({
        ...r,
        id: novoId('pit'),
        chamadoId,
        status: 'pendente',
        ordem: ordemInicial + i + 1,
        criadoEm: agora,
        criadoPor: currentUserId || undefined,
      })),
    ]);
    return true;
  };

  const removerItemProcesso = async (itemId: string) => {
    if (isProduction) {
      try {
        await excluirProcessoItemDb(itemId);
      } catch (err) {
        setDbErro(`Não foi possível remover o passo: ${mensagemDeErro(err)}.`);
        return false;
      }
    }
    setProcessoItens((prev) => prev.filter((i) => i.id !== itemId));
    return true;
  };

  const desfazerItemProcesso = async (itemId: string, motivo: string, dados: DadosDesfazer = {}): Promise<string | null> => {
    if (!isProduction) return 'Disponível só com o banco conectado.';
    try {
      await desfazerItemProcessoDb(itemId, motivo, dados);
      if (dados.inativar) {
        const chamadoId = processoItens.find((i) => i.id === itemId)?.chamadoId;
        const pessoaId = tickets.find((t) => t.id === chamadoId)?.colaboradorId;
        setEmployees((prev) => prev.map((e) => (e.id === pessoaId ? { ...e, status: 'desligado' } : e)));
      }
      await recarregarProcesso();
      return null;
    } catch (err) {
      return mensagemDeErro(err);
    }
  };

  const corrigirItemProcesso = async (itemId: string, identificador?: string, observacao?: string): Promise<string | null> => {
    if (!isProduction) return 'Disponível só com o banco conectado.';
    try {
      await corrigirItemProcessoDb(itemId, identificador, observacao);
      await recarregarProcesso();
      return null;
    } catch (err) {
      return mensagemDeErro(err);
    }
  };

  const registrarItemProcesso = async (
    itemId: string,
    status: StatusItemProcesso,
    observacao: string | undefined,
    dados: DadosRegistroItem
  ): Promise<string | null> => {
    // Passo concluído (ou N/A) não gera lembrete: cancela o agendamento aberto dele
    const cancelarLembretesDoPasso = async () => {
      if (status === 'pendente') return;
      for (const l of lembretes.filter((x) => x.itemId === itemId && x.status === 'aberto')) {
        await encerrarLembrete(l.id, 'cancelado', 'Passo concluído no checklist');
      }
    };
    if (isProduction) {
      try {
        await registrarItemProcessoDb(itemId, status, observacao, dados);
        await cancelarLembretesDoPasso();
        await recarregarProcesso();
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    // Modo demonstração: só registra o passo (sem efeitos no inventário)
    const item = processoItens.find((i) => i.id === itemId);
    if (!item) return 'Passo não encontrado';
    if (status === 'nao_se_aplica' && !observacao?.trim()) return 'Informe o motivo para marcar como "não se aplica"';
    const chamado = tickets.find((t) => t.id === item.chamadoId);
    if (status === 'feito' && item.tipo === 'cadastro') {
      if (!dados.colaborador_id) return 'Informe o colaborador cadastrado';
      setTickets((prev) => prev.map((t) => (t.id === item.chamadoId ? { ...t, colaboradorId: dados.colaborador_id } : t)));
    } else if (status === 'feito' && !chamado?.colaboradorId && !dados.colaborador_id) {
      return 'Faça primeiro o passo "Cadastrar colaborador"';
    }
    const agora = new Date().toISOString();
    setProcessoItens((prev) =>
      prev.map((i) =>
        i.id !== itemId
          ? i
          : {
              ...i,
              status,
              observacao: observacao ?? i.observacao,
              identificador: dados.identificador ?? i.identificador,
              ativoId: dados.ativo_id ?? i.ativoId,
              licencaId: dados.licenca_id ?? i.licencaId,
              destino: dados.destino ?? i.destino,
              destinoColaboradorId: dados.destino_colaborador_id ?? i.destinoColaboradorId,
              condicao: dados.condicao ?? i.condicao,
              lembreteEm: dados.lembrete_em ?? i.lembreteEm,
              concluidoEm: status === 'pendente' ? undefined : agora,
              concluidoPor: status === 'pendente' ? undefined : currentUserId || undefined,
            }
      )
    );
    // Mesmo efeito do banco (trg_processo_atribuir_tecnico): o 1º passo da T.I. define o técnico e tira de "Aguardando a T.I."
    if (status !== 'pendente' && (currentRole === 'ti_admin' || currentRole === 'ti_suporte') && currentUserId) {
      const eu = employees.find((e) => e.id === currentUserId);
      setTickets((prev) =>
        prev.map((t) =>
          t.id === item.chamadoId && t.status !== 'resolvido' && t.status !== 'cancelado' && (!t.tecnicoResponsavelId || t.status === 'aberto')
            ? {
                ...t,
                tecnicoResponsavelId: t.tecnicoResponsavelId || currentUserId,
                tecnicoResponsavelNome: t.tecnicoResponsavelId ? t.tecnicoResponsavelNome : eu?.nome,
                status: t.status === 'aberto' ? 'em_andamento' : t.status,
              }
            : t
        )
      );
    }
    await cancelarLembretesDoPasso();
    // Mesmo efeito do banco: data informada vira lembrete do passo
    if (dados.lembrete_em && status === 'pendente') {
      setLembretes((prev) => [
        ...prev,
        {
          id: novoId('lem'),
          titulo: item.titulo + (dados.destino ? ` — ${dados.destino}` : ''),
          descricao: observacao,
          venceEm: dados.lembrete_em as string,
          status: 'aberto',
          chamadoId: item.chamadoId,
          colaboradorId: chamado?.colaboradorId || dados.colaborador_id,
          itemId: item.id,
          criadoEm: agora,
          criadoPor: currentUserId || undefined,
        },
      ]);
    }
    return null;
  };

  /**
   * Seção 9.2: "Agendar" um passo pendente (ex.: entregar o notebook no 1º dia). O passo
   * continua pendente, mostra "Agendado para dd/mm", gera o lembrete e entra no Precisa
   * de atenção. Reagendar cancela o lembrete anterior; `null` tira a data.
   */
  const agendarPasso = async (itemId: string, data: string | null, observacao?: string): Promise<string | null> => {
    const item = processoItens.find((i) => i.id === itemId);
    if (!item) return 'Passo não encontrado';
    if (item.status !== 'pendente') return 'Só passos pendentes podem ser agendados';
    // Os lembretes antigos só são cancelados depois que a nova data (ou a retirada) gravou:
    // se a gravação falhar, o agendamento anterior continua valendo
    const abertos = lembretes.filter((l) => l.itemId === itemId && l.status === 'aberto');
    if (!data) {
      if (isProduction) {
        try {
          await limparAgendaItemDb(itemId);
          await recarregarProcesso();
        } catch (err) {
          return mensagemDeErro(err);
        }
      } else {
        setProcessoItens((prev) => prev.map((i) => (i.id === itemId ? { ...i, lembreteEm: undefined } : i)));
      }
    } else {
      const falha = await registrarItemProcesso(itemId, 'pendente', observacao, { lembrete_em: data });
      if (falha) return falha;
    }
    const motivo = data ? `Reagendado para ${data.split('-').reverse().join('/')}` : 'Agendamento retirado';
    const naoCancelados: string[] = [];
    for (const l of abertos) {
      if (await encerrarLembrete(l.id, 'cancelado', motivo)) naoCancelados.push(l.id);
    }
    return naoCancelados.length
      ? `${motivo}, mas ${naoCancelados.length === 1 ? '1 lembrete antigo continua aberto' : `${naoCancelados.length} lembretes antigos continuam abertos`}: cancele em Lembretes.`
      : null;
  };

  /** Seção 9.2: anotações fixas do processo (gravadas no chamado; ficam depois de concluir) */
  const salvarAnotacoesProcesso = async (chamadoId: string, texto: string): Promise<string | null> => {
    const antes = tickets.find((t) => t.id === chamadoId);
    if (!antes) return 'Processo não encontrado';
    if (currentRole !== 'ti_admin' && currentRole !== 'ti_suporte') return 'Apenas a T.I. escreve as anotações do processo';
    const depois: Ticket = { ...antes, anotacoesProcesso: texto.trim() };
    if (isProduction) {
      try {
        await updateTicketDb(antes, depois);
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    setTickets((prev) => trocar(prev, depois));
    return null;
  };

  const editarPedidoProcesso = async (chamadoId: string, alteracoes: Record<string, unknown>, motivo?: string): Promise<string | null> => {
    const antes = tickets.find((t) => t.id === chamadoId);
    if (!antes) return 'Processo não encontrado';
    if (isProduction) {
      try {
        await editarPedidoProcessoDb(chamadoId, alteracoes, motivo);
        await loadDataFromSupabase();
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    // Demonstração: aplica na memória (as travas do banco valem só com o banco)
    const limpar = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));
    const depois: Ticket =
      antes.tipo === 'onboarding' && antes.onboarding
        ? { ...antes, onboarding: limpar({ ...antes.onboarding, ...alteracoes }) as unknown as Ticket['onboarding'] }
        : antes.offboarding
          ? { ...antes, offboarding: limpar({ ...antes.offboarding, ...alteracoes }) as unknown as Ticket['offboarding'] }
          : antes;
    setTickets((prev) => trocar(prev, depois));
    return null;
  };

  const concluirProcesso = async (chamadoId: string): Promise<string | null> => {
    if (isProduction) {
      try {
        await concluirProcessoDb(chamadoId);
        await loadDataFromSupabase();
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    const itens = processoItens.filter((i) => i.chamadoId === chamadoId);
    if (itens.length === 0) return 'Monte o checklist antes de concluir';
    const pendentes = itens.filter((i) => i.status === 'pendente' && i.tipo !== 'termo').length;
    if (pendentes > 0) return `Ainda há ${plural(pendentes, 'passo pendente', 'passos pendentes')}.`;
    const tkt = tickets.find((t) => t.id === chamadoId);
    setTickets((prev) => prev.map((t) => (t.id === chamadoId ? { ...t, status: 'resolvido' } : t)));
    if (tkt?.tipo === 'offboarding' && tkt.colaboradorId) {
      setEmployees((prev) => prev.map((e) => (e.id === tkt.colaboradorId ? { ...e, status: 'desligado' } : e)));
    }
    return null;
  };

  /** Admin reabre um processo concluído por engano (no desligamento, a pessoa volta a ativa) */
  const reabrirProcesso = async (chamadoId: string, motivo: string): Promise<string | null> => {
    if (currentRole !== 'ti_admin') return 'Só o administrador reabre um processo concluído.';
    if (motivo.trim().length < 5) return 'Explique por que o processo precisa ser reaberto.';
    if (isProduction) {
      try {
        await reabrirProcessoDb(chamadoId, motivo.trim());
        await loadDataFromSupabase();
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    const tkt = tickets.find((t) => t.id === chamadoId);
    if (!tkt || tkt.status !== 'resolvido') return 'Só um processo concluído pode ser reaberto.';
    setTickets((prev) => prev.map((t) => (t.id === chamadoId ? { ...t, status: 'em_andamento' } : t)));
    if (tkt.tipo === 'offboarding' && tkt.colaboradorId) {
      setEmployees((prev) => prev.map((e) => (e.id === tkt.colaboradorId && e.status === 'desligado' ? { ...e, status: 'ativo' } : e)));
    }
    return null;
  };

  const acessoNexus = async (colaboradorId: string, acao: 'criar' | 'redefinir', chamadoId?: string) => {
    try {
      const r = await acessoNexusDb(colaboradorId, acao, chamadoId);
      // 22/12: a ficha deixa de dizer "Sem login" assim que o acesso é criado (sem recarregar)
      setEmployees((prev) => prev.map((e) => (e.id === colaboradorId && !e.temLogin ? { ...e, temLogin: true } : e)));
      return { email: r.email, senha: r.senha };
    } catch (err) {
      const erro = mensagemDeErro(err);
      const codigo = (err as { codigo?: string }).codigo;
      // A1-01: o servidor diz que já há login (a lista ainda não sabia): a tela passa a mostrar isso
      if (acao === 'criar' && codigo === 'ja_tem_acesso') {
        setEmployees((prev) => prev.map((e) => (e.id === colaboradorId && !e.temLogin ? { ...e, temLogin: true } : e)));
      }
      return { erro, codigo };
    }
  };

  const salvarCatalogo = async (itens: CatalogoItem[], novosIds: string[]) => {
    if (isProduction) {
      try {
        for (const c of itens) await salvarCatalogoItemDb(c, novosIds.includes(c.id));
        const atual = await fetchCatalogoFromDb();
        if (atual) setCatalogo(atual);
        return true;
      } catch (err) {
        setDbErro(`Não foi possível salvar o catálogo: ${mensagemDeErro(err)}.`);
        const atual = await fetchCatalogoFromDb();
        if (atual) setCatalogo(atual);
        return false;
      }
    }
    setCatalogo((prev) => {
      const mapa = new Map(prev.map((c) => [c.id, c]));
      for (const c of itens) mapa.set(c.id, c);
      return [...mapa.values()];
    });
    return true;
  };

  const criarLembrete = async (
    l: Pick<Lembrete, 'titulo' | 'descricao' | 'venceEm' | 'chamadoId' | 'colaboradorId' | 'ativoId' | 'contratoId' | 'licencaId'>
  ): Promise<string | null> => {
    if (isProduction) {
      try {
        await criarLembreteDb(l);
        const lems = await fetchLembretesFromDb();
        if (lems) setLembretes(lems);
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    setLembretes((prev) => [
      ...prev,
      { ...l, id: novoId('lem'), status: 'aberto', criadoEm: new Date().toISOString(), criadoPor: currentUserId || undefined },
    ]);
    return null;
  };

  const encerrarLembrete = async (id: string, status: 'feito' | 'cancelado', observacao?: string) => {
    if (isProduction) {
      try {
        await encerrarLembreteDb(id, status, observacao);
        const lems = await fetchLembretesFromDb();
        if (lems) setLembretes(lems);
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    setLembretes((prev) =>
      prev.map((l) =>
        l.id === id
          ? { ...l, status, observacaoConclusao: observacao, concluidoEm: new Date().toISOString(), concluidoPor: currentUserId || undefined }
          : l
      )
    );
    return null;
  };

  const aceitarTermo = async (termoId: string): Promise<string | null> => {
    if (isProduction) {
      try {
        await aceitarTermoDb(termoId);
        const termos = await fetchTermsFromDb();
        if (termos) setTerms(termos);
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    const t = terms.find((x) => x.id === termoId);
    if (!t) return 'Termo não encontrado';
    const agora = new Date().toISOString();
    const souColab = currentUserId === t.colaboradorId;
    const depois: ResponsibilityTerm = souColab
      ? { ...t, aceiteColaboradorEm: agora }
      : // 22/12 (achado 1): quem assina pela T.I. passa a ser o responsável do documento (como o banco grava)
        // Reteste 23/12 (A): depois do aceite do colaborador, o responsável aceito não muda (só registra quem assinou)
        t.aceiteColaboradorEm
        ? { ...t, aceiteTiEm: agora, aceiteTiPor: currentUserId || undefined, aceiteTiNome: currentUser?.nome }
        : { ...t, aceiteTiEm: agora, aceiteTiPor: currentUserId || undefined, aceiteTiNome: currentUser?.nome, responsavelTIId: currentUserId || t.responsavelTIId, responsavelTINome: currentUser?.nome || t.responsavelTINome };
    if (depois.aceiteColaboradorEm && depois.aceiteTiEm) {
      depois.statusAssinatura = 'assinado';
      depois.formaAssinatura = 'eletronica';
      depois.dataAssinatura = agora;
    }
    setTerms((prev) => trocar(prev, depois));
    return null;
  };

  /** Lote 1: cancela ou substitui o termo (o anterior fica no histórico, com o motivo) */
  const cancelarTermo = async (termoId: string, motivo: string, substitutoId?: string): Promise<string | null> => {
    const problema = erroCancelarTermo(motivo);
    if (problema) return problema;
    if (currentRole !== 'ti_admin' && currentRole !== 'ti_suporte') return 'Apenas a T.I. cancela ou substitui termos';
    if (isProduction) {
      try {
        await cancelarTermoDb(termoId, motivo.trim(), substitutoId);
        const termos = await fetchTermsFromDb();
        if (termos) setTerms(termos);
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    const t = terms.find((x) => x.id === termoId);
    if (!t) return 'Termo não encontrado';
    if (t.canceladoEm) return 'Este termo já foi cancelado';
    setTerms((prev) =>
      trocar(prev, {
        ...t,
        canceladoEm: new Date().toISOString(),
        canceladoPor: currentUserId || undefined,
        cancelamentoMotivo: motivo.trim(),
        substituidoPor: substitutoId,
      })
    );
    return null;
  };

  /** Entrega A: contestação do termo (colaborador) e resposta (T.I.) */
  const contestarTermo = async (termoId: string, motivo: string): Promise<string | null> => {
    if (motivo.trim().length < 5) return 'Explique o que está errado no termo.';
    const t = terms.find((x) => x.id === termoId);
    if (!t) return 'Termo não encontrado';
    if (t.colaboradorId !== currentUserId) return 'Só o colaborador do termo pode contestá-lo.';
    if (t.aceiteColaboradorEm) return 'Você já aceitou este termo.';
    if (isProduction) {
      try {
        await contestarTermoDb(termoId, motivo.trim());
        const termos = await fetchTermsFromDb();
        if (termos) setTerms(termos);
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    setTerms((prev) =>
      trocar(prev, { ...t, contestacaoMotivo: motivo.trim(), contestacaoEm: new Date().toISOString(), contestacaoResposta: undefined, contestacaoRespondidaEm: undefined })
    );
    return null;
  };

  const responderContestacao = async (termoId: string, resposta: string): Promise<string | null> => {
    if (currentRole !== 'ti_admin' && currentRole !== 'ti_suporte') return 'Só a T.I. responde a contestação de um termo.';
    if (resposta.trim().length < 5) return 'Escreva a resposta ao colaborador.';
    const t = terms.find((x) => x.id === termoId);
    if (!t?.contestacaoEm || t.contestacaoRespondidaEm) return 'Este termo não tem contestação aguardando resposta.';
    if (isProduction) {
      try {
        await responderContestacaoDb(termoId, resposta.trim());
        const termos = await fetchTermsFromDb();
        if (termos) setTerms(termos);
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    setTerms((prev) => trocar(prev, { ...t, contestacaoResposta: resposta.trim(), contestacaoRespondidaEm: new Date().toISOString() }));
    return null;
  };

  const dispensarAssinaturaTermo = async (termoId: string, motivo: string): Promise<string | null> => {
    if (!motivo.trim()) return 'Informe o motivo da dispensa';
    if (isProduction) {
      try {
        await dispensarAssinaturaTermoDb(termoId, motivo);
        const termos = await fetchTermsFromDb();
        if (termos) setTerms(termos);
        return null;
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    setTerms((prev) => prev.map((t) => (t.id === termoId ? { ...t, formaAssinatura: 'dispensada', motivoDispensa: motivo } : t)));
    return null;
  };

  const updateSettings = (updates: Partial<CompanySettings>, opcoes?: { silencioso?: boolean }): Promise<boolean> => {
    // A gravação leva a configuração inteira: sem ter lido a do banco, gravaria a de exemplo por cima
    if (isProduction && !configLida.current) {
      if (!opcoes?.silencioso) setDbErro('As configurações da empresa ainda não foram carregadas. Atualize a página e tente de novo.');
      return Promise.resolve(false);
    }
    const antes = settings;
    const depois = { ...settings, ...updates };
    setSettings(depois);
    // 22/12: marca de fundo (ex.: boas-vindas vistas) não mostra erro nem desfaz — numa conta
    // só leitura o banco recusa e tudo bem: a janela já fechou nesta sessão
    if (opcoes?.silencioso) {
      return saveSettingsDb(depois).then(
        () => true,
        () => false
      );
    }
    return persistir(saveSettingsDb(depois), () => setSettings(antes), 'Não foi possível salvar as configurações');
  };

  const resetToInitialData = () => {
    void carregarDemo().then((d) => {
      setEmployees(d.INITIAL_EMPLOYEES);
      setDepartments(INITIAL_DEPARTMENTS);
      setAssets(d.INITIAL_ASSETS);
      setLicenses(d.INITIAL_LICENSES);
      setTickets(d.INITIAL_TICKETS);
      setTerms(d.INITIAL_TERMS);
      setSettings(INITIAL_COMPANY_SETTINGS);
      setFornecedores(d.INITIAL_FORNECEDORES);
      setContratos(d.INITIAL_CONTRATOS);
      setFaturas(d.INITIAL_FATURAS);
      setCurrentUserId('emp-1');
    });
  };

  // ZERAR DADOS: Remove todos os ativos, licenças, chamados e termos para modo de produção limpo
  const clearAllDataToProduction = async () => {
    // 1. Limpar no banco Supabase se estiver conectado
    if (isSupabaseConfigured) {
      await clearAllDatabaseTables(currentUser?.email);
    }

    // 2. Setores padrão de governança para dropdowns não ficarem vazios
    const defaultDepartments: Department[] = [
      { id: 'dep-1', nome: 'Tecnologia da Informação', codigo: 'TI', ativo: true },
      { id: 'dep-2', nome: 'Recursos Humanos', codigo: 'RH', ativo: true },
      { id: 'dep-3', nome: 'Operações e Logística', codigo: 'OPS', ativo: true },
      { id: 'dep-4', nome: 'Comercial & Vendas', codigo: 'COM', ativo: true },
      { id: 'dep-5', nome: 'Financeiro & Controladoria', codigo: 'FIN', ativo: true },
    ];

    // 3. Manter o usuário logado atual
    const activeAdmin: Employee | null = currentUser
      ? currentUser
      : supabaseUser
      ? {
          id: `emp-${supabaseUser.id.slice(0, 8)}`,
          matricula: 'NX-0001',
          nome: supabaseUser.nome || supabaseUser.email.split('@')[0].toUpperCase(),
          email: supabaseUser.email,
          cargo: 'Administrador de T.I. & Governança',
          setorId: 'dep-1',
          status: 'ativo',
          role: 'ti_admin',
          dataAdmissao: isoLocal(new Date()),
        }
      : null;

    const remainingEmployees = activeAdmin ? [activeAdmin] : [];

    setEmployees(remainingEmployees);
    setDepartments(defaultDepartments);
    setAssets([]);
    setLicenses([]);
    setTickets([]);
    setTerms([]);
    setFornecedores([]);
    setContratos([]);
    setFaturas([]);
    if (activeAdmin) {
      setCurrentUserId(activeAdmin.id);
      localStorage.setItem(STORAGE_KEYS.USER, activeAdmin.id);
    }

    // Salva explicitamente arrays vazios no localStorage para não voltar o INITIAL_DATA
    localStorage.setItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(remainingEmployees));
    localStorage.setItem(STORAGE_KEYS.DEPARTMENTS, JSON.stringify(defaultDepartments));
    localStorage.setItem(STORAGE_KEYS.ASSETS, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.LICENSES, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.TICKETS, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.TERMS, JSON.stringify([]));

  };

  return (
    <AppContext.Provider
      value={{
        supabaseUser,
        isSupabaseConnected: isSupabaseConfigured,
        supabaseHealth,
        refreshSupabaseData: async () => {
          await loadDataFromSupabase();
        },
        authLoading: authLoading || !demoPronto,
        authError,
        semConexao,
        dbErro,
        limparDbErro: () => setDbErro(null),
        concluirOffboarding,
        anonimizarColaborador,
        precisaDefinirSenha,
        tipoLinkSenha,
        erroLinkAuth,
        catalogo,
        processoItens,
        recursos,
        lembretes,
        salvarChecklist,
        removerItemProcesso,
        registrarItemProcesso,
        desfazerItemProcesso,
        corrigirItemProcesso,
        concluirProcesso,
        reabrirProcesso,
        agendarPasso,
        salvarAnotacoesProcesso,
        editarPedidoProcesso,
        processoAberto,
        abrirProcesso,
        fecharProcesso,
        acessoNexus,
        salvarCatalogo,
        criarLembrete,
        encerrarLembrete,
        aceitarTermo,
        dispensarAssinaturaTermo,
        contestarTermo,
        responderContestacao,
        cancelarTermo,
        fornecedores,
        contratos,
        faturas,
        criarFornecedor,
        alterarFornecedor,
        excluirFornecedor,
        criarContrato,
        alterarContrato,
        excluirContrato,
        lancarFatura,
        cadastrarAtivo,
        editarAtivo,
        cadastrarLicenca,
        editarLicenca,
        ajustarAssentosLicenca,
        eventosDaLicenca,
        mudarSituacaoLicenca,
        cadastrarFornecedor,
        editarFornecedor,
        cadastrarContrato,
        editarContrato,
        cadastrarFatura,
        editarFatura,
        encerrarContrato,
        reabrirContrato,
        renovarContrato,
        desfazerPagamento,
        cancelarFatura,
        cancelarFaturasDoCadastro,
        atribuicoesLicenca,
        alterarFatura,
        excluirFatura,
        anexarArquivoContrato,
        anexarArquivoFatura,
        solicitarRecuperacaoSenha,
        definirNovaSenha,
        loginWithGoogle,
        currentUser,
        currentRole,
        login,
        logout,
        employees,
        departments,
        assets,
        licenses,
        tickets,
        terms,
        settings,
        addEmployee,
        cadastrarColaborador,
        updateEmployee,
        salvarColaborador,
        salvarMeuContato,
        updateEmployeeRole,
        deleteEmployee,
        addDepartment,
        cadastrarSetor,
        updateDepartment,
        deleteDepartment,
        addAsset,
        updateAsset,
        anexarArquivoAtivo,
        removerAnexoAtivo,
        transferAssetCustody,
        abrirManutencao,
        registrarManutencaoFeita,
        encerrarManutencao,
        baixarAtivo,
        estornarBaixa,
        addLicense,
        updateLicense,
        deleteLicense,
        allocateLicense,
        revokeLicense,
        createTicket,
        addTicketMessage,
        salvarAlteracoesChamado,
        resolverChamado,
        cancelarChamado,
        editarMeuChamado,
        reabrirChamado,
        avaliarChamado,
        carregarEventosChamado,
        prazosSla,
        eventosSla,
        registrarPendencias,
        podeDescartarPendencias,
        empresas,
        souAdminDaConta,
        souPlataforma,
        modoPlataforma,
        contaAtual,
        trocarEmpresa,
        recarregarEmpresas,
        createTerm,
        markTermSigned,
        updateSettings,
        resetToInitialData,
        clearAllDataToProduction,
        pilhaFichas,
        abrirFicha,
        fecharFicha,
        setSelectedAssetIdFor360,
        setSelectedSoftwareIdFor360,
        softwareModalOpen,
        setSoftwareModalOpen,
        softwareToEdit,
        setSoftwareToEdit,
        setSelectedEmployeeIdFor360,
        setSelectedTicketIdForDetail,
        selectedTermForPrint,
        setSelectedTermForPrint,
        selectedAssetForQrCode,
        setSelectedAssetForQrCode,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp deve ser utilizado dentro de um AppProvider');
  }
  return context;
};
