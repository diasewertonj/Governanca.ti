/**
 * Tipos e Interfaces do Sistema Nexus
 */

export type UserRole = 'colaborador' | 'rh' | 'ti_admin' | 'ti_suporte' | 'compras';

export type EmployeeStatus = 'ativo' | 'ferias' | 'desligado';

export interface Employee {
  id: string;
  matricula: string;
  nome: string;
  email: string;
  cargo: string;
  setorId: string;
  gestorId?: string;
  status: EmployeeStatus;
  dataAdmissao: string;
  role?: UserRole;
  telefone?: string;
  avatarUrl?: string;
  /** Lote 1: já tem login (auth_user_id no banco). Só leitura: o banco define. */
  temLogin?: boolean;
  /** Seção 29: funcionário da empresa (padrão) ou usuário externo (só acessa o sistema; fora do headcount) */
  tipoVinculo?: TipoVinculo;
}

export type TipoVinculo = 'colaborador' | 'externo';
/** Seção 29: só conta como pessoa da empresa quem não é usuário externo */
export const ehColaboradorDaEmpresa = (e: Pick<Employee, 'tipoVinculo'>) => e.tipoVinculo !== 'externo';

export interface Department {
  id: string;
  nome: string;
  codigo: string;
  descricao?: string;
  ativo: boolean;
  responsavelId?: string;
}

/** 'rede' = Infraestrutura (17/12: fundiu rede + salas/TVs + impressão); 'audiovisual'/'impressao' são legado lido como Infraestrutura */
export type AssetCategory = 'hardware' | 'software' | 'periferico' | 'telefonia' | 'rede' | 'audiovisual' | 'impressao';

export type AssetStatus = 'disponivel' | 'em_uso' | 'manutencao' | 'descartado';

export interface FiscalData {
  numeroNF: string;
  chaveAcesso44: string;
  valorCompra: number;
  fornecedor: string;
  dataAquisicao: string;
  dataGarantia: string;
  suporteContato?: string;
  /** 17/12 (planilha ONKOS): série da NF, emissão (aaaa-mm-dd), CNPJ do emitente, IPI em R$ */
  serieNF?: string;
  dataEmissaoNF?: string;
  cnpjFornecedor?: string;
  /** Pode chegar como texto da importação ("691.18"); ler com numeroFiscal() */
  ipi?: number | string;
  /** Id do PDF da nota no Google Drive (importação); o arquivo próprio fica nos anexos */
  arquivoNFDrive?: string;
}

/** Fase 8: arquivo ligado ao ativo (NF, orçamento, OS, laudo, foto, evidência de baixa) */
export type CategoriaAnexoAtivo = 'nota_fiscal' | 'orcamento' | 'os' | 'laudo' | 'foto' | 'evidencia_baixa' | 'outro';

export interface AnexoAtivo {
  id: string;
  ativoId: string;
  categoria: CategoriaAnexoAtivo;
  nome: string;
  caminho: string;
  tipo?: string;
  tamanho?: number;
  manutencaoId?: string;
  baixaId?: string;
  criadoPor?: string;
  criadoEm: string;
}

export interface CustodyHistoryEntry {
  id: string;
  colaboradorId: string;
  colaboradorNome: string;
  dataEntrega: string;
  dataDevolucao?: string;
  motivoDevolucao?: string;
  termoId?: string;
  observacoes?: string;
  /** 22/12 (achados 6/7): quando e por quem a entrega/devolução foi registrada (carimbado pelo banco) */
  criadoEm?: string;
  entreguePor?: string;
  devolvidoEm?: string;
  devolvidoPor?: string;
}

// -----------------------------------------------------------------------------
// Fase 8 · Manutenção e baixa patrimonial (só a T.I. lê; o colaborador vê só o status)
// -----------------------------------------------------------------------------
export type TipoManutencao = 'corretiva' | 'preventiva' | 'upgrade' | 'garantia';
export type StatusManutencao = 'em_andamento' | 'concluida' | 'cancelada';

export interface Manutencao {
  id: string;
  ativoId: string;
  tipo: TipoManutencao;
  descricao: string;
  numeroOs?: string;
  fornecedorId?: string; // vazio = feita pela própria T.I.
  contratoId?: string; // contrato que cobre o serviço
  chamadoId?: string; // chamado de origem
  abertaEm: string;
  previsao?: string;
  concluidaEm?: string;
  custo: number;
  cobertoGarantia: boolean;
  status: StatusManutencao;
  observacoes?: string;
  criadoPor?: string; // quem abriu (carimbado pelo banco)
  criadoEm: string;
  encerradoPor?: string; // quem concluiu ou cancelou
  encerradoEm?: string;
}

/** O que o formulário informa ao abrir ou registrar uma manutenção */
export type DadosManutencao = Pick<
  Manutencao,
  | 'tipo'
  | 'descricao'
  | 'numeroOs'
  | 'fornecedorId'
  | 'contratoId'
  | 'chamadoId'
  | 'abertaEm'
  | 'previsao'
  | 'custo'
  | 'cobertoGarantia'
  | 'observacoes'
>;

/** Conclusão ou cancelamento: data, custo final e observação (todos opcionais) */
export type DadosEncerramentoManutencao = Partial<Pick<Manutencao, 'concluidaEm' | 'custo' | 'observacoes'>>;

export type MotivoBaixa = 'obsoleto' | 'defeito' | 'perda' | 'roubo_furto' | 'sinistro' | 'devolucao_locadora' | 'outro';
export type DestinoBaixa = 'doacao' | 'venda' | 'descarte' | 'reciclagem' | 'devolucao_locadora' | 'nao_se_aplica';

export interface BaixaAtivo {
  id: string;
  ativoId: string;
  dataBaixa: string;
  motivo: MotivoBaixa;
  destino: DestinoBaixa;
  destinatario?: string;
  valorVenda?: number; // só quando o destino é venda
  documento?: string; // laudo, certificado de descarte, BO...
  observacoes?: string;
  criadoPor?: string; // quem registrou (carimbado pelo banco)
  criadoEm: string;
  estornadaEm?: string;
  estornadaPor?: string;
  motivoEstorno?: string;
}

export type DadosBaixa = Pick<
  BaixaAtivo,
  'dataBaixa' | 'motivo' | 'destino' | 'destinatario' | 'valorVenda' | 'documento' | 'observacoes'
>;

export interface Asset {
  id: string;
  tag: string; // Ex: #PAT-1042
  nome: string;
  categoria: AssetCategory;
  marca: string;
  modelo: string;
  serialNumber: string;
  localizacaoFisica: string;
  setorId?: string;
  custodianteId?: string; // Colaborador em posse
  /** 07/12: uso geral (sala, rack, recepção) — fica num local, nunca com uma pessoa. Ausente = coluna ainda não existe no banco */
  usoGeral?: boolean;
  /** 07/12: unidade onde o equipamento fica (o local exato está em localizacaoFisica) */
  unidadeId?: string;
  /** 09/12: local da lista compartilhada (o nome continua em localizacaoFisica). Ausente = coluna ainda não existe */
  localId?: string;
  /** 23/12: código impresso por gráfica (QR ou barras), normalizado. Ausente = vazio ou coluna ainda não existe */
  codigoEtiqueta?: string;
  status: AssetStatus;
  dataEntregaAtual?: string;
  fiscal: FiscalData;
  sistemaOperacional?: string; // Ex: Windows 11 Pro, macOS Sonoma
  bitlockerKey?: string; // Chave de recuperação BitLocker (até 48 dígitos)
  customFields?: Record<string, string>;
  fotos?: string[];
  observacoes?: string; // Fase 8
  fornecedorId?: string; // Fase 8: vínculo com o cadastro de fornecedores
  anexos?: AnexoAtivo[]; // Fase 8: só a TI recebe
  /** Fase 11: grupo de vida útil (vazio = pela categoria) e pedido de compra de origem */
  grupoDepreciacao?: GrupoDepreciacao | '';
  pedidoId?: string;
  historicoCustodia: CustodyHistoryEntry[];
  historicoManutencao: Manutencao[]; // Fase 8: só a T.I. recebe
  baixas?: BaixaAtivo[]; // Fase 8: vigente e estornadas (só a T.I. recebe)
}

export interface SoftwareLicense {
  id: string;
  nome: string;
  /** 23/12: pedido de compra que criou a licença */
  pedidoId?: string;
  /** Assentos somados por pedido: antes de `valorNovoDesde` a fatura sai pelo valor anterior */
  valorAnterior?: number;
  valorNovoDesde?: string;
  fornecedor: string;
  chaveContrato: string;
  assentosTotais: number;
  assentosAlocados: number;
  colaboradoresIds: string[];
  dataRenovacao: string;
  valorMensal: number;
  urlPainel?: string;
  tipoCobranca?: 'mensal' | 'anual';
  /** Seção 26: dia do vencimento das faturas geradas automaticamente (padrão 10) */
  diaVencimento?: number;
  observacoes?: string;
  fornecedorId?: string; // Fase 8: vínculo com o cadastro; `fornecedor` guarda o nome (texto)
  // Lote 1 (L3): inativa sai das listas de atribuição; reativar só o admin
  status?: 'ativa' | 'inativa';
  inativadaEm?: string;
  inativadaPor?: string;
  inativacaoMotivo?: string;
  // Seção 6: fonte única do custo e dados de pagamento
  formaCobranca?: FormaCobranca; // vazio = 'propria' (dados antigos)
  fabricante?: string;
  compradoDireto?: boolean;
  pagamento?: DadosPagamento;
  centroCusto?: string;
  categoriaDespesa?: CategoriaDespesa;
  responsavelId?: string;
  /** Como o uso é contado: por pessoa (assento), por dispositivo ou ilimitado */
  tipoLicenciamento?: 'assento' | 'dispositivo' | 'ilimitada';
  /** Contrato/NF anexado no cadastro (caminho no Storage) */
  anexoCaminho?: string;
  anexoNome?: string;
}

/** Seção 6: sem custo / cobrança própria (valor na licença) / pelo contrato (valor no contrato) */
export type FormaCobranca = 'sem_custo' | 'propria' | 'contrato';
export type CategoriaDespesa = 'software' | 'ia' | 'telefonia' | 'internet' | 'hardware' | 'nuvem' | 'servicos' | 'outros';
export type FormaPagamento = 'boleto' | 'cartao' | 'debito' | 'pix' | 'transferencia' | 'outro';
export type Moeda = 'BRL' | 'USD' | 'EUR';

/** Como se paga e quando avisar (licença e contrato usam o mesmo bloco) */
export interface DadosPagamento {
  moeda?: Moeda;
  valorMoeda?: number; // valor na moeda estrangeira (o valor em R$ fica no campo principal)
  formaPagamento?: FormaPagamento;
  cartaoFinal?: string; // só os 4 últimos dígitos
  titular?: string;
  renovacaoAutomatica?: boolean;
  avisoCancelamentoDias?: number;
  /** Software: preço por assento (o total acompanha os assentos) ou valor fechado (padrão) */
  precoPorAssento?: boolean;
  valorAssento?: number;
}

/** Lote 1 (L4): quem ocupou um assento da licença, de quando a quando */
export interface AtribuicaoLicenca {
  id: string;
  licencaId: string;
  colaboradorId: string;
  inicio?: string; // vazio = já tinha o assento antes do histórico começar
  fim?: string;
  atribuidoPor?: string;
  removidoPor?: string;
  /** Seção 9.1: por que o assento foi liberado (desligamento, troca, não usa mais...) */
  motivoRemocao?: string;
}

// -----------------------------------------------------------------------------
// Fase 8 · Fornecedores, contratos e faturas (só a T.I. lê e grava)
// -----------------------------------------------------------------------------
export interface Fornecedor {
  id: string;
  nome: string;
  cnpj?: string;
  contato?: string;
  telefone?: string;
  email?: string;
  site?: string;
  endereco?: string;
  cidade?: string;
  uf?: string;
  cep?: string;
  tipo?: string;
  banco?: string;
  agencia?: string;
  conta?: string;
  chavePix?: string;
  observacoes?: string;
  ativo: boolean;
  criadoPor?: string;
  criadoEm: string;
}

export type TipoContrato =
  | 'suporte' | 'garantia_estendida' | 'manutencao' | 'locacao' | 'licenciamento'
  | 'internet' | 'telefonia_movel' | 'telefonia_fixa' | 'nuvem' | 'dominio' | 'outro';
export type PeriodicidadeContrato = 'mensal' | 'anual' | 'unico';

/** O que o contrato cobre: um ativo OU uma licença (o banco confere) */
export type ItemContrato =
  | { ativoId: string; licencaId?: never; quantidadeContratada?: never }
  /** quantidadeContratada: assentos que o contrato cobre (vazio = não informado) */
  | { licencaId: string; ativoId?: never; quantidadeContratada?: number };

/** Histórico de capacidade e valor da licença (o banco grava por gatilho) */
export interface EventoLicenca {
  id: string;
  licencaId: string;
  tipo: 'cadastro' | 'capacidade' | 'valor' | 'capacidade_valor' | 'recebimento';
  totalAntes?: number;
  totalDepois?: number;
  valorAntes?: number;
  valorDepois?: number;
  motivo: string;
  por?: string;
  em: string;
}

export interface Contrato {
  id: string;
  fornecedorId: string;
  tipo: TipoContrato;
  numero?: string;
  descricao: string;
  inicio: string;
  fim?: string;
  valor: number;
  periodicidade: PeriodicidadeContrato;
  sla?: string;
  contatoSuporte?: string;
  arquivoCaminho?: string;
  observacoes?: string;
  itens: ItemContrato[];
  criadoPor?: string;
  criadoEm: string;
  // Seção 6
  status?: 'ativo' | 'encerrado';
  encerradoEm?: string;
  encerradoPor?: string;
  encerramentoMotivo?: string;
  renovadoDe?: string;
  detalhes?: Record<string, string>; // campos próprios do tipo (velocidade, plano, domínio…)
  unidadeId?: string;
  pagamento?: DadosPagamento;
  reajusteIndice?: string;
  reajusteMes?: number;
  /** Seção 26: dia do vencimento das faturas geradas automaticamente (padrão 10) */
  diaVencimento?: number;
  multaCancelamento?: string;
  responsavelId?: string;
  centroCusto?: string;
  categoriaDespesa?: CategoriaDespesa;
}

export interface Unidade {
  id: string;
  nome: string;
  endereco?: string;
  cidade?: string;
  uf?: string;
  cep?: string;
  observacoes?: string;
  ativo: boolean;
}

export type TipoAnexoContrato = 'proposta' | 'contrato' | 'aditivo' | 'nota' | 'outro';
export interface AnexoContrato {
  id: string;
  contratoId: string;
  tipo: TipoAnexoContrato;
  descricao?: string;
  arquivoCaminho: string;
  criadoEm: string;
}

/** Linha de celular ou fixa: tratada como um assento (pessoa, aparelho, histórico) */
export interface LinhaTelefonica {
  id: string;
  numero: string;
  tipo: 'movel' | 'fixa';
  contratoId?: string;
  plano?: string;
  franquia?: string;
  chip?: string;
  ativoId?: string;
  colaboradorId?: string;
  status: 'ativa' | 'suspensa' | 'cancelada';
  valorMensal?: number;
  centroCusto?: string;
  observacoes?: string;
  criadoEm: string;
  /** Seção 26: dia do vencimento das faturas geradas automaticamente (padrão 10) */
  diaVencimento?: number;
}

export interface AtribuicaoLinha {
  id: string;
  linhaId: string;
  colaboradorId: string;
  inicio?: string;
  fim?: string;
}

export type TipoAcessorio = 'monitor' | 'mouse' | 'teclado' | 'cabo' | 'headset' | 'adaptador' | 'carregador' | 'webcam' | 'hub_usb' | 'suporte' | 'hd_externo' | 'outro';
export interface ItemEstoque {
  id: string;
  nome: string;
  tipo: TipoAcessorio;
  marca?: string;
  modelo?: string;
  quantidade: number;
  minimo: number;
  localizacao?: string;
  fornecedorId?: string;
  valorUnitario?: number;
  observacoes?: string;
  ativo: boolean;
}

export type TipoMovimentoEstoque = 'entrada' | 'saida' | 'devolucao' | 'ajuste';
export interface MovimentoEstoque {
  id: string;
  itemId: string;
  tipo: TipoMovimentoEstoque;
  quantidade: number; // ajuste pode ser negativo
  colaboradorId?: string;
  chamadoId?: string;
  motivo?: string;
  criadoPor?: string;
  criadoEm: string;
}

/** Histórico de alterações de cadastro (gatilho no banco) */
export interface EventoCadastro {
  id: string;
  entidade: string;
  registro: string;
  acao: 'criado' | 'alterado' | 'excluido';
  antes?: Record<string, unknown>;
  depois?: Record<string, unknown>;
  por?: string;
  em: string;
}

/** "Vencida" não é gravada: é calculada (a pagar com vencimento já passado) */
export type StatusFatura = 'a_pagar' | 'paga' | 'cancelada';

/** Fatura de uma licença OU de um contrato, por competência (1º dia do mês) */
export interface Fatura {
  id: string;
  licencaId?: string;
  contratoId?: string;
  /** Fase 11: fatura gerada pelo pedido de compra ("Comprado") */
  pedidoId?: string;
  competencia: string;
  valor: number;
  vencimento: string;
  pagoEm?: string;
  status: StatusFatura;
  numeroDocumento?: string;
  arquivoCaminho?: string;
  observacoes?: string;
  criadoPor?: string;
  criadoEm: string;
  // Seção 6: moeda estrangeira e estorno
  moeda?: Moeda;
  valorMoeda?: number;
  formaPagamento?: FormaPagamento;
  estornoMotivo?: string;
  /** Valor efetivamente pago, quando difere do valor da fatura (juros, multa, desconto) */
  valorPago?: number;
  // Seção 17: natureza, área e fatura avulsa (sem contrato/licença/pedido)
  natureza?: NaturezaGasto;
  naturezaManual?: boolean;
  naturezaMotivo?: string;
  departamentoId?: string;
  fornecedorId?: string;
  descricao?: string;
  ativoId?: string;
  categoriaDespesa?: CategoriaDespesa;
  /** Seção 26: linha sem contrato (fatura gerada automaticamente) */
  linhaId?: string;
  /** Seção 26: gerada pelo sistema, lançada à mão (a do mês) ou adicional (com motivo) */
  origemGeracao?: 'automatica' | 'manual' | 'adicional';
  motivoAdicional?: string;
}

/** Seção 17: CAPEX (investimento, deprecia) × OPEX (despesa do período) */
export type NaturezaGasto = 'capex' | 'opex';

export type TipoRecebimento = 'venda_ativo' | 'ressarcimento' | 'reembolso_fornecedor' | 'devolucao_compra' | 'outro';
export type StatusRecebimento = 'previsto' | 'recebido' | 'cancelado';

/** Seção 17: entrada de dinheiro da T.I. (não é faturamento) */
export interface Recebimento {
  id: string;
  tipo: TipoRecebimento;
  descricao: string;
  valor: number;
  previstoPara?: string;
  recebidoEm?: string;
  valorRecebido?: number;
  status: StatusRecebimento;
  ativoId?: string;
  baixaId?: string;
  colaboradorId?: string;
  fornecedorId?: string;
  pedidoId?: string;
  departamentoId?: string;
  arquivoCaminho?: string;
  observacoes?: string;
  criadoPor?: string;
  criadoEm: string;
}

/** Seção 17: alocação de custo entre áreas (soma ≤ 100%) */
export interface Rateio {
  id: string;
  origemTipo: 'contrato' | 'licenca' | 'linha' | 'fatura';
  origemId: string;
  departamentoId: string;
  percentual: number;
}

/** Seção 17: foto imutável do imobilizado do ano, entregue à contabilidade */
export interface FechamentoImobilizado {
  id: string;
  ano: number;
  foto: unknown;
  fechadoPor?: string;
  fechadoEm: string;
  reabertoPor?: string;
  reabertoEm?: string;
  reaberturaMotivo?: string;
}

/** Seção 17: premissas da classificação e da projeção (Configurações) */
export interface PremissasFinanceiras {
  limiteCapitalizacao?: number;
  reajustePadraoPct?: number;
  cambio?: Partial<Record<Moeda, number>>;
  reposicao?: Record<string, number>;
  contaContabil?: Partial<Record<CategoriaDespesa, string>>;
  /** Decisão 7: centro de custo antigo (texto, minúsculo) → departamento */
  mapaAreas?: Record<string, string>;
}

export type TicketType = 'suporte' | 'onboarding' | 'offboarding';
export type TicketStatus = 'aberto' | 'em_andamento' | 'aguardando_terceiro' | 'resolvido' | 'cancelado';
export type TicketPriority = 'baixa' | 'media' | 'alta' | 'critica';

export interface TicketAttachment {
  id: string;
  nome: string;
  url: string;
  // Fase 3: caminho no Storage privado (bucket "documentos"). Quando existe,
  // o link é gerado na hora (URL temporária); `url` fica só para dados antigos/demo.
  caminho?: string;
  tipo: string;
  tamanho?: string;
  dataUpload: string;
}

export interface TicketMessage {
  id: string;
  autorId: string;
  autorNome: string;
  autorRole: UserRole;
  texto: string;
  ehNotaInterna: boolean; // Invisível para o colaborador
  data: string;
  anexos?: TicketAttachment[];
}

export interface OffboardingChecklistItem {
  id: string;
  texto: string;
  concluido: boolean;
  categoria: 'equipamento' | 'acesso' | 'termo' | 'geral';
}

export type TipoDesligamento = 'sem_justa_causa' | 'pedido_demissao' | 'justa_causa' | 'termino_contrato' | 'acordo' | 'outro';

export interface OffboardingData {
  colaboradorId?: string; // Fase 3: quem será desligado (usado pelo offboarding automático)
  dataDesligamento: string;
  /** 22/12 (achado 42): tipo do desligamento (o banco aceita só os valores fechados) */
  tipoDesligamento?: TipoDesligamento;
  redirecionarEmail: boolean;
  redirecionarEmailParaId?: string;
  transferirDrive: boolean;
  transferirDriveParaId?: string;
  recolhimentoInstrucoes: string;
  observacoes?: string;
  checklist: OffboardingChecklistItem[];
}

export interface OnboardingData {
  nomeColaborador: string;
  emailColaborador: string;
  cargo: string;
  setorId: string;
  gestorId?: string;
  dataAdmissao: string;
  papelAcessoSugerido?: UserRole;
  tipoComputador: string;
  perifericos: string[];
  acessosSoftwares: string[];
  /** Formulário novo: kit/contas foram escolhidos item a item (mesmo que nenhum).
   *  Sem esta marca, pedido antigo ganha os sugeridos do catálogo no checklist. */
  selecaoDefinida?: boolean;
  gruposEmail?: string[]; // Fase 6: sugestão do RH, a TI confirma
  observacoes?: string;
}

export interface Ticket {
  id: string;
  codigo: string; // Ex: #CH-2026-042
  tipo: TicketType;
  solicitanteId: string;
  solicitanteNome: string;
  solicitanteEmail: string;
  solicitanteCargo: string;
  solicitanteSetorNome: string;
  ativoId?: string; // Vínculo ao ativo em posse
  softwareId?: string; // Vínculo ao software/licença SaaS
  softwareNome?: string; // Nome do software/licença vinculada
  linhaId?: string; // Entrega A: linha telefônica ligada ao chamado
  titulo: string;
  categoria: string;
  prioridade: TicketPriority;
  status: TicketStatus;
  tecnicoResponsavelId?: string;
  tecnicoResponsavelNome?: string;
  dataCriacao: string;
  dataAtualizacao: string;
  dataResolucao?: string;
  descricao: string;
  anexos: TicketAttachment[];
  mensagens: TicketMessage[];
  offboarding?: OffboardingData;
  onboarding?: OnboardingData;
  colaboradorId?: string; // Fase 6: a pessoa que entra/sai
  // Fase 10: atendimento documentado
  resolucao?: ResolucaoChamado;
  /** 21/12: a solução que falhou, guardada pelo banco ao reabrir */
  solucaoAnterior?: ResolucaoChamado;
  cancelamento?: { motivo: MotivoCancelamento; detalhe?: string; canceladoPor?: string };
  reaberturas?: number;
  avaliacao?: { nota: number; comentario?: string };
  aguardandoMotivo?: AguardandoMotivo;
  primeiraRespostaEm?: string; // Fase 10 C1: carimbada pelo banco
  /** Seção 9.2: anotações fixas do processo (visíveis durante e depois de concluir) */
  anotacoesProcesso?: string;
}

// -----------------------------------------------------------------------------
// Fase 10 · Atendimento profissional
// -----------------------------------------------------------------------------
export type CausaChamado = 'hardware' | 'configuracao' | 'software' | 'rede' | 'acesso' | 'uso' | 'fornecedor' | 'outro';
export type TipoSolucao = 'definitiva' | 'paliativa';
export type MotivoCancelamento = 'duplicado' | 'engano' | 'sem_retorno' | 'outro';
export type AguardandoMotivo = 'peca' | 'fornecedor' | 'solicitante';

export interface ResolucaoChamado {
  causa: CausaChamado;
  solucao: string;
  tipo: TipoSolucao;
  proximoPasso?: string;
  tempoMin?: number;
  resolvidoPor?: string;
  resolvidoEm?: string;
}

/** O que a T.I. informa em "Registrar solução" */
export type DadosResolucao = Pick<ResolucaoChamado, 'causa' | 'solucao' | 'tipo' | 'proximoPasso' | 'tempoMin'>;

export type TipoEventoChamado =
  | 'aberto'
  | 'status'
  | 'tecnico'
  | 'prioridade'
  | 'vinculo'
  | 'resolvido'
  | 'cancelado'
  | 'reaberto'
  | 'avaliado'
  | 'dados';

export interface EventoChamado {
  id: string;
  chamadoId: string;
  tipo: TipoEventoChamado;
  de?: string;
  para?: string;
  detalhe?: string;
  autorId?: string;
  /** 22/12: nome de quem fez, gravado pelo banco (quem abriu não lê o cadastro da T.I.) */
  autorNome?: string;
  criadoEm: string;
}

// -----------------------------------------------------------------------------
// Fase 6 · Processos guiados de onboarding e offboarding
// -----------------------------------------------------------------------------
export type TipoCatalogo = 'conta' | 'grupo_email' | 'equipamento' | 'acessorio' | 'tarefa';

export interface CatalogoItem {
  id: string;
  tipo: TipoCatalogo;
  nome: string;
  descricao?: string;
  sugeridoOnboarding: boolean;
  ativo: boolean;
  ordem: number;
}

export type TipoItemProcesso =
  | 'cadastro'
  | 'conta'
  | 'grupo_email'
  | 'equipamento'
  | 'acessorio'
  | 'licenca'
  | 'termo'
  | 'acesso_nexus'
  | 'encerrar_recurso'
  | 'devolver_equipamento'
  | 'liberar_licenca'
  | 'entregar_linha'
  | 'liberar_linha'
  | 'dados_drive'
  | 'email'
  | 'tarefa';

export type StatusItemProcesso = 'pendente' | 'feito' | 'nao_se_aplica';
export type DestinoRecurso =
  | 'suspender'
  | 'excluir'
  | 'manter'
  | 'transferir'
  | 'outro'
  // 22/12 (achado 16): destinos próprios da caixa de e-mail e dos arquivos
  | 'redirecionar'
  | 'resposta_automatica'
  | 'compartilhada'
  | 'arquivar';
export type CondicaoItem = 'bom' | 'avaria';
/** Condição no termo: entrega pode ser de equipamento novo; avaria sempre com descrição */
export type CondicaoTermo = CondicaoItem | 'novo';

export interface ProcessoItem {
  id: string;
  chamadoId: string;
  tipo: TipoItemProcesso;
  titulo: string;
  detalhe?: string;
  sugeridoPor: 'rh' | 'ti' | 'sistema';
  status: StatusItemProcesso;
  observacao?: string;
  catalogoId?: string;
  recursoId?: string;
  ativoId?: string;
  /** Kit (teclado + mouse): demais ativos entregues no mesmo passo */
  ativosExtras?: string[];
  licencaId?: string;
  linhaId?: string; // Seção 6: entregar/liberar linha
  identificador?: string;
  destino?: DestinoRecurso;
  destinoColaboradorId?: string;
  condicao?: CondicaoItem;
  lembreteEm?: string;
  ordem: number;
  criadoPor?: string;
  criadoEm: string;
  concluidoPor?: string;
  concluidoEm?: string;
}

/** Item ainda em montagem (antes de "Salvar checklist") */
export type ProcessoItemRascunho = Pick<
  ProcessoItem,
  'tipo' | 'titulo' | 'detalhe' | 'sugeridoPor' | 'catalogoId' | 'recursoId' | 'ativoId' | 'licencaId' | 'linhaId' | 'identificador'
> & { chave: string };

export type StatusRecurso = 'ativo' | 'suspenso' | 'excluido' | 'mantido' | 'transferido' | 'devolvido';

export interface ColaboradorRecurso {
  id: string;
  colaboradorId: string;
  tipo: 'conta' | 'grupo_email' | 'acessorio';
  catalogoId?: string;
  nome: string;
  identificador?: string;
  status: StatusRecurso;
  concedidoEm: string;
  concedidoPor?: string;
  chamadoConcessao?: string;
  encerradoEm?: string;
  encerradoPor?: string;
  chamadoEncerramento?: string;
  observacao?: string;
}

export interface Lembrete {
  id: string;
  titulo: string;
  descricao?: string;
  venceEm: string;
  status: 'aberto' | 'feito' | 'cancelado';
  chamadoId?: string;
  colaboradorId?: string;
  ativoId?: string;
  contratoId?: string;
  licencaId?: string; // Seção 6: renovação de software
  linhaId?: string;
  itemId?: string;
  criadoPor?: string;
  criadoEm: string;
  concluidoPor?: string;
  concluidoEm?: string;
  observacaoConclusao?: string;
}

export interface ProcessoEvento {
  id: number;
  chamadoId: string;
  itemId?: string;
  acao: string;
  detalhe?: Record<string, unknown>;
  por?: string;
  em: string;
}

/** Documento controlado da Qualidade (ex.: RG.TI.002, versão 02, POP.TI.013) */
export interface ModeloDocumento {
  codigo: string;
  versao: string;
  referencia: string;
  titulo: string;
}

/** Linha do termo: equipamento ou acessório, com condição e situação */
export interface ItemTermo {
  descricao: string;
  patrimonio?: string;
  marcaModelo?: string;
  /** 22/12: o termo de entrega aceita também "novo" (o checklist do processo segue bom/avaria) */
  condicao?: CondicaoTermo;
  situacao: 'entregue' | 'devolvido' | 'pendente' | 'na';
  observacao?: string;
  ativoId?: string;
}

export interface ResponsibilityTerm {
  id: string;
  codigo: string; // Ex: #TR-2026-0012
  tipo: 'entrega' | 'devolucao';
  colaboradorId: string;
  colaboradorNome: string;
  colaboradorMatricula: string;
  colaboradorCargo: string;
  colaboradorSetorNome: string;
  ativoIds: string[];
  dataEmissao: string;
  statusAssinatura: 'gerado' | 'assinado';
  arquivoAssinadoUrl?: string;
  observacoes?: string;
  responsavelTIId: string;
  responsavelTINome: string;
  // Fase 6: modelo da Qualidade, itens com condição/situação e aceite eletrônico
  chamadoId?: string;
  itens?: ItemTermo[];
  localUnidade?: string;
  docCodigo?: string;
  docVersao?: string;
  docReferencia?: string;
  docTitulo?: string;
  textoClausula?: string;
  hashConteudo?: string;
  aceiteColaboradorEm?: string;
  aceiteTiEm?: string;
  // Entrega A: contestação do colaborador e resposta da T.I.
  contestacaoMotivo?: string;
  contestacaoEm?: string;
  contestacaoResposta?: string;
  contestacaoRespondidaEm?: string;
  aceiteTiPor?: string;
  /** Reteste 23/12 (A): nome de quem assinou pela T.I. (gravado pelo banco) */
  aceiteTiNome?: string;
  formaAssinatura?: 'pendente' | 'eletronica' | 'documento' | 'dispensada';
  motivoDispensa?: string;
  dataAssinatura?: string;
  // Lote 1: termo cancelado (com motivo) ou substituído por outro; fica no histórico
  canceladoEm?: string;
  canceladoPor?: string;
  cancelamentoMotivo?: string;
  substituidoPor?: string;
}

export interface CustomFieldDefinition {
  id: string;
  categoria: AssetCategory;
  key: string;
  label: string;
  tipo: 'text' | 'number' | 'date' | 'select';
  opcoes?: string[];
  obrigatorio?: boolean;
}

export type PadraoEmail = 'nome.sobrenome' | 'nome.inicial' | 'nome' | 'nenhum';

export interface CompanySettings {
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  endereco: string;
  cidadeUF: string;
  cep: string;
  emailTI: string;
  telefoneTI: string;
  logoUrl?: string;
  /** Seção 29: site e domínios de e-mail (o primeiro é o usado na sugestão) e padrão do endereço */
  site?: string;
  dominiosEmail?: string[];
  /** 13.4b: falso quando o domínio foi sugerido pelo e-mail de quem assinou e ainda não foi confirmado */
  dominiosConfirmados?: boolean;
  padraoEmail?: PadraoEmail;
  /** 08/12: padrão da tag de patrimônio (prefixo + dígitos) e séries próprias por tipo; vazio = segue a maior tag + 1 */
  padraoTag?: { prefixo: string; digitos: number; porTipo?: { tipo: string; prefixo: string; digitos: number }[] } | null;
  /** Seção 64: quando as boas-vindas do 1º acesso foram fechadas/concluídas (null = mostrar; ausente = coluna ainda não existe) */
  boasVindasEm?: string | null;
  /** Lote 2: itens da configuração inicial já feitos na 1ª vez que o cartão foi visto (nascidos prontos, fora da conta; null = ainda não gravado; ausente = coluna ainda não existe) */
  baseConfiguracaoInicial?: string[] | null;
  /** Fase 10 C1: prazos por prioridade em minutos úteis (vazio = padrão) */
  sla?: Partial<Record<TicketPriority, { resposta?: number; solucao?: number }>> & { feriados?: string[] };
  textoTermoEntrega: string;
  textoTermoDevolucao: string;
  camposPersonalizados: CustomFieldDefinition[];
  docEntrega?: ModeloDocumento; // Fase 6: documento controlado da Qualidade
  docDevolucao?: ModeloDocumento;
  /** Seção 9.5: o que exige termo (vazio = computador, celular e monitor) */
  termoExige?: { computador: boolean; celular: boolean; monitor: boolean };
  /** Fase 11: vida útil (anos) por grupo e valor residual (% do valor de compra) */
  vidaUtil?: VidaUtil;
  /** Seção 17: limite de capitalização, reajuste padrão, reposição e conta contábil */
  premissasFinanceiras?: PremissasFinanceiras;
}

// -----------------------------------------------------------------------------
// Fase 11 · Patrimônio, orçamento e compras
// -----------------------------------------------------------------------------
export type GrupoDepreciacao = 'computadores' | 'celulares' | 'servidores' | 'perifericos' | 'moveis' | 'nao_deprecia';
export type VidaUtil = Partial<Record<Exclude<GrupoDepreciacao, 'nao_deprecia'>, number>> & { residualPct?: number };

export interface Orcamento {
  id: string;
  ano: number;
  categoria: CategoriaDespesa;
  /** Área / centro de custo (texto, igual ao das despesas); vazio = geral */
  area: string;
  valorAnual: number;
  /** 12 valores (jan a dez); o anual é a soma */
  meses: number[];
  observacoes?: string;
  /** Seção 17: CAPEX/OPEX e área = departamento (decisão 7) */
  natureza?: NaturezaGasto;
  departamentoId?: string;
  origem?: 'manual' | 'copia' | 'projecao';
}

export type StatusPedido = 'rascunho' | 'em_cotacao' | 'aguardando' | 'aprovado' | 'recusado' | 'comprado' | 'recebido' | 'cancelado';
export type TipoItemPedido = 'equipamento' | 'acessorio' | 'licenca' | 'servico';

/** Como a licença comprada é cobrada (pagamento único = sem custo recorrente) */
export type CobrancaLicenca = 'mensal' | 'anual' | 'unico';

export interface ItemPedido {
  id: string;
  tipo: TipoItemPedido;
  descricao: string;
  categoriaAtivo?: AssetCategory;
  marca?: string;
  modelo?: string;
  especificacao?: string;
  estoqueItemId?: string;
  licencaId?: string;
  /** 23/12: item de licença — cobrança, preço por assento e renovação (cotação; vazio = pedido antigo) */
  licencaCobranca?: CobrancaLicenca;
  licencaPrecoAssento?: boolean;
  licencaRenovacaoAuto?: boolean;
  quantidade: number;
  /** Estimado até a compra; depois, o valor pago (RH e gestor não recebem) */
  valorUnitario?: number;
  /** Total pago do item quando o unitário arredondado não fecha (100 em 3 unidades) */
  valorTotalPago?: number;
  /** Unitário que valia antes da compra (o "Desfazer compra" devolve); só a demonstração usa na tela */
  valorUnitarioAntesCompra?: number;
  ordem: number;
  /** Seção 14: link do produto, valor que quem pediu viu (só ele e a equipe veem) e imagem */
  link?: string;
  valorReferencia?: number;
  imagemUrl?: string;
  /** Recebimento parcial: quantas unidades já chegaram e a divergência registrada */
  quantidadeRecebida?: number;
  /** O item já tem opção de compra (vem da pedidos_visiveis para quem não lê as opções) */
  temOpcao?: boolean;
  divergencia?: string;
}

export interface CotacaoPedido {
  id: string;
  /** Seção 14: opção de um item (vazio = cotação antiga do pedido inteiro, valor total) */
  itemId?: string;
  /** Fornecedor do cadastro ou só o nome da loja */
  fornecedorId: string;
  /** Achado 22/12: nome do fornecedor (quem não lê o cadastro, como o gestor, recebe do banco) */
  fornecedorNome?: string;
  loja?: string;
  link?: string;
  marca?: string;
  modelo?: string;
  descricao?: string;
  imagemUrl?: string;
  criadoPor?: string;
  /** Por item: valor unitário; cotação antiga: valor total */
  valor: number;
  prazoDias?: number;
  validade?: string;
  observacoes?: string;
  arquivoCaminho?: string;
  vencedora: boolean;
}

export interface EventoPedido {
  de?: StatusPedido;
  para: StatusPedido;
  motivo?: string;
  por?: string;
  porNome?: string;
  /** Seção 14: 'item' = alteração de campo do item (motivo descreve) */
  campo?: string;
  em: string;
}

/** Seção 13: conversa do pedido (nota interna só T.I. e Compras) */
export interface MensagemPedido {
  id: string;
  pedidoId: string;
  autorId?: string;
  texto: string;
  interna: boolean;
  anexoCaminho?: string;
  criadoEm: string;
}

/** Seção 13: pedido de T.I. (a T.I. cota) ou outros (vai direto para Compras) */
export type TipoPedido = 'ti' | 'outros';
export type FormaAprovacao = 'pessoalmente' | 'email' | 'mensagem' | 'sistema' | 'outro';

export interface PedidoCompra {
  id: string;
  codigo: string;
  titulo: string;
  justificativa?: string;
  categoria: CategoriaDespesa;
  area: string;
  status: StatusPedido;
  tipoPedido: TipoPedido;
  solicitanteId?: string;
  /** Nomes vindos do banco (quem não lê o cadastro de pessoas) */
  solicitanteNome?: string;
  gestorId?: string;
  gestorNome?: string;
  destinoNome?: string;
  aprovadoGestorPor?: string;
  aprovadoGestorEm?: string;
  nfChave?: string;
  nfArquivo?: string;
  fornecedorTrocaMotivo?: string;
  /** Seção 16: compra fora do cadastro (loja e link) */
  lojaCompra?: string;
  linkCompra?: string;
  /** Seção 15: aprovação registrada (quem aprovou, como e observação) */
  aprovadorId?: string;
  /** Nome de quem aprovou, guardado no pedido (Compras não lê o cadastro de pessoas) */
  aprovadorNome?: string;
  aprovacaoForma?: FormaAprovacao;
  aprovacaoObs?: string;
  colaboradorDestinoId?: string;
  chamadoId?: string;
  processoItemId?: string;
  necessarioEm?: string;
  fornecedorId?: string;
  /** Fornecedor antes da compra ('' = nenhum); só a demonstração usa na tela */
  fornecedorAntesCompra?: string;
  numeroNf?: string;
  dataCompra?: string;
  vencimento?: string;
  formaPagamento?: FormaPagamento;
  valorFinal?: number;
  faturaId?: string;
  motivo?: string;
  aprovadoPor?: string;
  aprovadoEm?: string;
  recebidoPor?: string;
  recebidoEm?: string;
  /** Devolução para ajuste: cotação reaberta (a vez volta para quem cota) */
  cotacaoReaberta?: boolean;
  /** Achado 22/12: quem pediu ainda edita (ninguém cotou; regra do banco) */
  editavelSolicitante?: boolean;
  /** Compra: frete, desconto e parcelas (o total final já inclui frete e desconto) */
  compraFrete?: number;
  compraDesconto?: number;
  compraParcelas?: number;
  /** Recebimento: observação e anexo da última entrega */
  recebimentoObs?: string;
  recebimentoAnexo?: string;
  criadoEm: string;
  atualizadoEm?: string;
  itens: ItemPedido[];
  cotacoes: CotacaoPedido[];
  eventos: EventoPedido[];
  /** Lido por RH/gestor: sem valores, fornecedor nem cotações */
  semValores?: boolean;
}

// -----------------------------------------------------------------------------
// 09/12 · Locais compartilhados (T.I. e Imobilizado) e Imobilizado (o que não é de T.I.)
// -----------------------------------------------------------------------------
/** Local físico da empresa (ex.: Matriz › Sala 2); criado na hora pelo combo de local */
export interface LocalFisico {
  id: string;
  nome: string;
  unidadeId?: string;
  unidadeNome?: string;
  ativo: boolean;
}

export type TipoImobilizado = 'moveis' | 'maquinas' | 'laboratorio' | 'outros';
export type EstadoImobilizado = 'bom' | 'regular' | 'ruim';
export type SituacaoImobilizado = 'em_uso' | 'guardado' | 'baixado';

/** Baixa do item (mesmos motivos e destinos da baixa dos equipamentos de T.I.) */
export interface BaixaImobilizado {
  data: string;
  motivo: MotivoBaixa;
  destino: DestinoBaixa;
  valorVenda?: number;
  observacao?: string;
}

export interface Imobilizado {
  id: string;
  tag: string;
  descricao: string;
  tipo: TipoImobilizado;
  fabricante?: string;
  localId: string;
  setorId?: string;
  estado: EstadoImobilizado;
  situacao: SituacaoImobilizado;
  observacao?: string;
  fotos: string[];
  /** Nota fiscal (opcional): sem valor = "sem NF", não deprecia */
  valorUnitario?: number;
  dataCompra?: string;
  fornecedorId?: string;
  fornecedorNome?: string;
  numeroNf?: string;
  chaveAcesso?: string;
  garantiaAte?: string;
  anexoCaminho?: string;
  anexoNome?: string;
  vidaUtilAnos: number;
  /** Itens cadastrados juntos (mesma NF) */
  loteId?: string;
  /** 23/12: código impresso por gráfica (QR ou barras), normalizado */
  codigoEtiqueta?: string;
  baixa?: BaixaImobilizado;
  criadoPor?: string;
  criadoEm: string;
}

/** Equipamento de T.I. visto pela contabilidade (Compras e dono da conta; só leitura, sem dados sensíveis) */
export interface AtivoContabil {
  id: string;
  tag: string;
  nome: string;
  categoria: AssetCategory;
  marca?: string;
  modelo?: string;
  setorId?: string;
  status: AssetStatus;
  fiscal: FiscalData;
  grupoDepreciacao?: GrupoDepreciacao | '';
  /** Só o tipo (para o grupo de depreciação da Infraestrutura); vem da RPC quando disponível */
  customFields?: Record<string, string>;
  baixas: BaixaAtivo[];
  /** Arquivos de nota fiscal anexados ao equipamento */
  notas: { nome: string; caminho: string }[];
}
