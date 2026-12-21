// =============================================================================
// Seção 6 · Fonte única do custo, vencimentos e despesas.
// Regra: licença "pelo contrato" usa valor/renovação do contrato; "própria" usa
// os da licença; "sem custo" não tem custo. Datas sempre 'AAAA-MM-DD' locais.
// =============================================================================
import type {
  Asset,
  CategoriaDespesa,
  Contrato,
  Employee,
  Fatura,
  FormaCobranca,
  FormaPagamento,
  ItemEstoque,
  LinhaTelefonica,
  Moeda,
  PedidoCompra,
  ProcessoItem,
  ResponsibilityTerm,
  SoftwareLicense,
  Ticket,
  TipoContrato,
  UserRole,
  VidaUtil,
} from '../types/index.ts';
import { contratoQueCobreLicenca, contratoQuePagaLicenca, contratoVigente, fimCoberturaEfetiva, nomeContrato } from './contratos.ts';
import { diasAte, formatCurrency, formatDate, isoLocal, plural } from './formatters.ts';
import { ACAO_DO_TIPO, progresso } from './processos.ts';
import { resumoPendenciaTermo, type PendenciaTermo } from './inventario.ts';
import { depreciacao, valorAtualDepreciado } from './patrimonio.ts';
import { contagemEquipamentos, equipamentoVigente, type ContagemEquipamentos } from './usoGeral.ts';

export const ROTULO_FORMA_COBRANCA: Record<FormaCobranca, string> = {
  sem_custo: 'Sem custo',
  propria: 'Cobrança própria',
  contrato: 'Pelo contrato',
};

export const ROTULO_CATEGORIA: Record<CategoriaDespesa, string> = {
  software: 'Software',
  ia: 'Inteligência artificial',
  telefonia: 'Telefonia',
  internet: 'Internet',
  hardware: 'Equipamentos',
  nuvem: 'Nuvem',
  servicos: 'Serviços',
  outros: 'Outros',
};

export const ROTULO_FORMA_PAGAMENTO: Record<FormaPagamento, string> = {
  boleto: 'Boleto',
  cartao: 'Cartão corporativo',
  debito: 'Débito automático',
  pix: 'PIX',
  transferencia: 'Transferência',
  outro: 'Outro',
};

export const MOEDAS: Moeda[] = ['BRL', 'USD', 'EUR'];

/** Categoria sugerida pelo tipo do contrato */
export const CATEGORIA_DO_TIPO: Record<TipoContrato, CategoriaDespesa> = {
  suporte: 'hardware',
  garantia_estendida: 'hardware',
  manutencao: 'hardware',
  locacao: 'hardware',
  licenciamento: 'software',
  internet: 'internet',
  telefonia_movel: 'telefonia',
  telefonia_fixa: 'telefonia',
  nuvem: 'nuvem',
  dominio: 'servicos',
  outro: 'outros',
};

/** Campos próprios de cada tipo de contrato (parte "Detalhes do tipo" do formulário) */
export const CAMPOS_DETALHES: Partial<Record<TipoContrato, { chave: string; rotulo: string; dica?: string }[]>> = {
  internet: [
    { chave: 'velocidade', rotulo: 'Velocidade (download/upload)', dica: 'Ex.: 500/250 Mbps' },
    { chave: 'ip_fixo', rotulo: 'IP fixo', dica: 'Ex.: Sim, 1 IP' },
    { chave: 'circuito', rotulo: 'Designador do circuito' },
    { chave: 'tecnologia', rotulo: 'Tecnologia', dica: 'Fibra, rádio, cabo…' },
  ],
  telefonia_movel: [
    { chave: 'plano', rotulo: 'Plano' },
    { chave: 'franquia', rotulo: 'Franquia de dados', dica: 'Ex.: 20 GB por linha' },
    { chave: 'minutos', rotulo: 'Minutos', dica: 'Ex.: ilimitado' },
  ],
  telefonia_fixa: [
    { chave: 'numeros', rotulo: 'Números', dica: 'Ex.: (11) 3000-0000 a 0099' },
    { chave: 'canais', rotulo: 'Troncos / canais' },
    { chave: 'ramais', rotulo: 'Ramais' },
  ],
  locacao: [
    { chave: 'franquia_paginas', rotulo: 'Franquia de páginas' },
    { chave: 'valor_excedente', rotulo: 'Valor por página excedente' },
  ],
  nuvem: [
    { chave: 'conta', rotulo: 'Conta / projeto' },
    { chave: 'cobranca', rotulo: 'Como cobra', dica: 'Ex.: por consumo, mensal' },
  ],
  dominio: [
    { chave: 'dominio', rotulo: 'Domínio' },
    { chave: 'certificado', rotulo: 'Tipo de certificado', dica: 'Ex.: SSL curinga' },
  ],
  outro: [{ chave: 'detalhes', rotulo: 'Detalhes' }],
};

/** Tipos cujo contrato cobre linhas telefônicas */
export const TIPOS_COM_LINHAS: TipoContrato[] = ['telefonia_movel', 'telefonia_fixa'];
/** Tipos ligados a uma unidade/endereço */
export const TIPOS_COM_UNIDADE: TipoContrato[] = ['internet', 'telefonia_fixa'];

/** Valor mensal equivalente de um contrato (anual ÷ 12; pagamento único não é recorrente) */
export function mensalDoContrato(c: Pick<Contrato, 'valor' | 'periodicidade'>): number {
  if (c.periodicidade === 'anual') return c.valor / 12;
  if (c.periodicidade === 'unico') return 0;
  return c.valor;
}

/** Valor mensal equivalente da licença em cobrança própria */
export function mensalDaLicenca(l: Pick<SoftwareLicense, 'valorMensal' | 'tipoCobranca'>): number {
  return l.tipoCobranca === 'anual' ? l.valorMensal / 12 : l.valorMensal;
}

/** Forma de cobrança efetiva (dados antigos sem o campo: contrato vigente → contrato) */
export function formaCobrancaDe(l: SoftwareLicense, contratos: Contrato[]): FormaCobranca {
  if (l.formaCobranca) return l.formaCobranca;
  return contratoQuePagaLicenca(l.id, contratos) ? 'contrato' : 'propria';
}

export interface FonteCusto {
  forma: FormaCobranca;
  contrato?: Contrato; // contrato que paga (pelo contrato)
  semContratoVigente?: boolean; // "pelo contrato" mas nenhum vigente → alerta
  valor: number; // valor no período (licença ou contrato)
  periodicidade?: 'mensal' | 'anual' | 'unico';
  mensal: number; // valor mensal equivalente (o contrato inteiro, não rateado)
  /** Parte deste software no mensal: o contrato dividido igualmente entre as licenças que cobre */
  mensalDaLicenca: number;
  /** Quantas licenças o contrato cobre (só quando pago pelo contrato) */
  licencasNoContrato?: number;
  renovacao?: string; // próxima renovação / fim
  origem: string; // ex.: "do contrato CT-14" ou "da licença"
}

/** De onde vêm o custo e a renovação mostrados na ficha (seção 6.2) */
/**
 * Parte do contrato que cabe ao software: proporcional aos assentos de cada software coberto
 * (quantidade contratada do item ou, sem ela, o total de assentos do software). Sem dar para
 * saber a quantidade de todos, divide em partes iguais.
 */
export function parteDoContrato(contrato: Contrato, l: SoftwareLicense, licencas?: SoftwareLicense[]): number {
  const itens = contrato.itens.filter((i) => i.licencaId);
  if (itens.length <= 1) return 1;
  const qtd = itens.map((i) => {
    if (i.quantidadeContratada != null && i.quantidadeContratada > 0) return i.quantidadeContratada;
    const sw = i.licencaId === l.id ? l : licencas?.find((x) => x.id === i.licencaId);
    return sw && sw.assentosTotais > 0 ? sw.assentosTotais : undefined;
  });
  const minha = qtd[itens.findIndex((i) => i.licencaId === l.id)];
  const soma = qtd.reduce<number>((s, q) => s + (q ?? 0), 0);
  if (minha == null || qtd.some((q) => q == null) || !(soma > 0)) return 1 / itens.length;
  return minha / soma;
}

export function fonteCustoLicenca(l: SoftwareLicense, contratos: Contrato[], agora: Date = new Date(), licencas?: SoftwareLicense[]): FonteCusto {
  // Fonte única de "paga por contrato": item ligado em contrato vigente (qualquer
  // tipo) fatura a licença nele, mesmo se o cadastro diz "cobrança própria" — é o
  // mesmo critério do recorrente, do livro de faturas e do banco. Sem isto a tela
  // de Softwares mostrava renovação/valor da licença e a Agenda/recorrente, o contrato.
  const forma =
    formaCobrancaDe(l, contratos) === 'propria' && contratoQueCobreLicenca(l.id, contratos, agora)
      ? 'contrato'
      : formaCobrancaDe(l, contratos);
  if (forma === 'sem_custo') return { forma, valor: 0, mensal: 0, mensalDaLicenca: 0, origem: 'sem custo', renovacao: l.dataRenovacao || undefined };
  if (forma === 'contrato') {
    const contrato = contratoQuePagaLicenca(l.id, contratos, undefined, agora) || contratoQueCobreLicenca(l.id, contratos, agora);
    if (!contrato) return { forma, semContratoVigente: true, valor: 0, mensal: 0, mensalDaLicenca: 0, origem: 'sem contrato vigente' };
    const licencasNoContrato = Math.max(1, contrato.itens.filter((i) => i.licencaId).length);
    return {
      forma,
      contrato,
      valor: contrato.valor,
      periodicidade: contrato.periodicidade,
      mensal: mensalDoContrato(contrato),
      mensalDaLicenca: Math.round(mensalDoContrato(contrato) * parteDoContrato(contrato, l, licencas) * 100) / 100,
      licencasNoContrato,
      renovacao: contrato.fim,
      origem: `do contrato ${nomeContrato(contrato)}`,
    };
  }
  return {
    forma,
    valor: l.valorMensal,
    periodicidade: l.tipoCobranca || 'mensal',
    mensal: mensalDaLicenca(l),
    mensalDaLicenca: mensalDaLicenca(l),
    renovacao: l.dataRenovacao || undefined,
    origem: 'da licença',
  };
}

/** Valor que conta como gasto: o efetivamente pago (juros, multa, desconto) ou o da fatura */
export const valorEfetivo = (f: Pick<Fatura, 'status' | 'valor' | 'valorPago'>) =>
  f.status === 'paga' && f.valorPago != null ? f.valorPago : f.valor;

/** Valor da fatura para exibir: R$ no padrão brasileiro; moeda estrangeira com o R$ entre parênteses */
export function valorDaFatura(f: Pick<Fatura, 'status' | 'valor' | 'valorPago' | 'moeda' | 'valorMoeda'>): string {
  const reais = formatCurrency(valorEfetivo(f));
  return f.moeda && f.moeda !== 'BRL' && f.valorMoeda != null ? `${formatCurrency(f.valorMoeda, f.moeda)} (${reais})` : reais;
}

/** Data limite para cancelar sem renovar (fim − aviso prévio) */
export function dataLimiteCancelamento(fim?: string, avisoDias?: number): string | undefined {
  if (!fim || !avisoDias) return undefined;
  const [a, m, d] = fim.split('-').map(Number);
  return isoLocal(new Date(a, m - 1, d - avisoDias));
}

/** Nome comparável: minúsculas, sem acento, sem pontuação e espaços repetidos */
export function normalizarNome(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Cadastros com nome igual ou muito parecido (um contém o outro) — aviso de duplicidade */
export function nomesParecidos<T extends { id: string; nome: string }>(nome: string, lista: T[], ignorarId?: string): T[] {
  const n = normalizarNome(nome);
  if (n.length < 3) return [];
  return lista.filter((x) => {
    if (x.id === ignorarId) return false;
    const o = normalizarNome(x.nome);
    return o === n || (o.length >= 3 && (o.includes(n) || n.includes(o)));
  });
}

/** Cadastros com fornecedor antigo em texto e sem vínculo com o cadastro (tela Conciliar fornecedores) */
export interface PendenciaConciliacao {
  tipo: 'licenca' | 'ativo';
  id: string;
  nome: string;
  textoFornecedor: string;
}
export function pendenciasConciliacao(licencas: SoftwareLicense[], ativos: Asset[]): PendenciaConciliacao[] {
  return [
    ...licencas
      .filter((l) => !l.fornecedorId && (l.fornecedor || '').trim())
      .map((l) => ({ tipo: 'licenca' as const, id: l.id, nome: l.nome, textoFornecedor: l.fornecedor.trim() })),
    ...ativos
      .filter((a) => !a.fornecedorId && (a.fiscal?.fornecedor || '').trim() && a.status !== 'descartado')
      .map((a) => ({ tipo: 'ativo' as const, id: a.id, nome: `${a.tag} · ${a.nome}`, textoFornecedor: (a.fiscal?.fornecedor || '').trim() })),
  ];
}

/** CNPJ só com números (para comparar) */
export const soDigitos = (s?: string) => (s || '').replace(/\D/g, '');

// -----------------------------------------------------------------------------
// Vencimentos (uma lista para tudo)
// -----------------------------------------------------------------------------
export type TipoVencimento =
  | 'garantia'
  | 'contrato'
  | 'cancelamento'
  | 'licenca'
  | 'fatura'
  | 'sem_contrato'
  | 'estoque'
  | 'desligado_com_recurso'
  | 'passo_agendado'
  | 'processo_prazo'
  | 'termo_desatualizado'
  | 'termo_contestado'
  | 'orcamento'
  | 'pedido_compra';

export interface Vencimento {
  id: string;
  tipo: TipoVencimento;
  data?: string; // sem data = pendência
  dias?: number;
  titulo: string;
  detalhe?: string;
  alvo: { tipo: 'ativo' | 'contrato' | 'licenca' | 'fatura' | 'estoque' | 'linha' | 'processo' | 'pessoa' | 'orcamento' | 'pedido'; id: string };
}

export const ROTULO_VENCIMENTO: Record<TipoVencimento, string> = {
  garantia: 'Garantia',
  contrato: 'Contrato',
  cancelamento: 'Prazo para cancelar',
  licenca: 'Renovação de licença',
  fatura: 'Fatura',
  sem_contrato: 'Sem contrato vigente',
  estoque: 'Estoque baixo',
  desligado_com_recurso: 'Desligado com recurso',
  passo_agendado: 'Passo agendado',
  processo_prazo: 'Prazo do processo',
  termo_desatualizado: 'Termo desatualizado',
  termo_contestado: 'Termo contestado',
  orcamento: 'Orçamento',
  pedido_compra: 'Pedido de compra',
};

/** Admissão/desligamento entra no Precisa de atenção a partir de 3 dias antes da data */
export const PRAZO_PROCESSO_DIAS = 3;

export function listarVencimentos(
  dados: {
    ativos: Asset[];
    contratos: Contrato[];
    licencas: SoftwareLicense[];
    faturas: Fatura[];
    estoque: ItemEstoque[];
    linhas: LinhaTelefonica[];
    pessoas: Employee[];
    /** Seção 9.2: passos agendados de admissões/desligamentos em andamento */
    processoItens?: ProcessoItem[];
    chamados?: Ticket[];
    /** Seção 9.5: pendências de termo já calculadas (utils/inventario.ts) */
    termosDesatualizados?: PendenciaTermo[];
    /** Entrega A: termos contestados pelo colaborador, aguardando a T.I. */
    termos?: ResponsibilityTerm[];
    /** Fase 11: pedidos de compra parados esperando alguém e orçamento acima de 90%/100% */
    pedidos?: PedidoCompra[];
    alertasOrcamento?: { id: string; nivel: 'perto' | 'estourado'; titulo: string; detalhe: string }[];
    /** Quem vê: o admin recebe os pedidos aguardando aprovação; a T.I., os de compra e recebimento */
    papel?: UserRole;
  },
  horizonteDias = 90,
  agora: Date = new Date()
): Vencimento[] {
  const out: Vencimento[] = [];
  const dentro = (data?: string) => {
    if (!data) return undefined;
    const dias = diasAte(data, agora);
    return dias <= horizonteDias ? dias : undefined;
  };

  dados.ativos
    .filter((a) => a.status !== 'descartado')
    .forEach((a) => {
      const fim = fimCoberturaEfetiva(a, dados.contratos, agora);
      const dias = dentro(fim);
      if (dias !== undefined && dias >= -30)
        out.push({ id: `g-${a.id}`, tipo: 'garantia', data: fim, dias, titulo: `${a.tag} · ${a.nome}`, alvo: { tipo: 'ativo', id: a.id } });
    });

  dados.contratos
    .filter((c) => c.status !== 'encerrado')
    .forEach((c) => {
      const renovado = dados.contratos.some((o) => o.renovadoDe === c.id);
      if (renovado) return;
      const dias = dentro(c.fim);
      const nomesCobertos = c.itens
        .map((i) => (i.licencaId ? dados.licencas.find((l) => l.id === i.licencaId)?.nome : undefined))
        .filter(Boolean) as string[];
      const cobertos = c.itens.length;
      const cobre = nomesCobertos.length
        ? `cobre ${nomesCobertos.join(', ')}`
        : cobertos
          ? `cobre ${cobertos} ${cobertos === 1 ? 'item' : 'itens'}`
          : undefined;
      const limite = dataLimiteCancelamento(c.fim, c.pagamento?.avisoCancelamentoDias);
      const dl = dentro(limite);
      const temFim = dias !== undefined && dias >= -30;
      const temLimite = !!limite && dl !== undefined && dl >= 0;
      if (temFim && temLimite) {
        // Um item só por contrato, com as duas datas; a data que manda é a de agir (cancelar)
        out.push({
          id: `c-${c.id}`,
          tipo: 'contrato',
          data: limite,
          dias: dl,
          titulo: nomeContrato(c),
          detalhe: [`fim em ${formatDate(c.fim)}`, `último dia para cancelar ${formatDate(limite)}`, cobre].filter(Boolean).join(' · '),
          alvo: { tipo: 'contrato', id: c.id },
        });
      } else if (temFim) {
        out.push({ id: `c-${c.id}`, tipo: 'contrato', data: c.fim, dias, titulo: nomeContrato(c), detalhe: cobre, alvo: { tipo: 'contrato', id: c.id } });
      } else if (temLimite) {
        out.push({ id: `x-${c.id}`, tipo: 'cancelamento', data: limite, dias: dl, titulo: nomeContrato(c), detalhe: 'último dia para pedir cancelamento', alvo: { tipo: 'contrato', id: c.id } });
      }
    });

  dados.licencas
    .filter((l) => l.status !== 'inativa')
    .forEach((l) => {
      const forma = formaCobrancaDe(l, dados.contratos);
      if (forma === 'contrato') {
        const fonte = fonteCustoLicenca(l, dados.contratos, agora);
        if (fonte.semContratoVigente)
          out.push({ id: `s-${l.id}`, tipo: 'sem_contrato', titulo: l.nome, detalhe: 'renovar o contrato ou passar a cobrar na licença', alvo: { tipo: 'licenca', id: l.id } });
        return;
      }
      if (forma !== 'propria') return;
      // Coberta por contrato vigente: vence pelo contrato (já listado), não pela data da licença.
      if (contratoQueCobreLicenca(l.id, dados.contratos, agora)) return;
      const dias = dentro(l.dataRenovacao);
      const limite = dataLimiteCancelamento(l.dataRenovacao, l.pagamento?.avisoCancelamentoDias);
      const dl = dentro(limite);
      const temRenovacao = dias !== undefined && dias >= -30;
      const temLimite = !!limite && dl !== undefined && dl >= 0;
      if (temRenovacao && temLimite) {
        // Mesmo critério do contrato: um item só, com renovação e limite de cancelamento
        out.push({
          id: `l-${l.id}`,
          tipo: 'licenca',
          data: limite,
          dias: dl,
          titulo: l.nome,
          detalhe: `renova em ${formatDate(l.dataRenovacao)} · último dia para cancelar ${formatDate(limite)}`,
          alvo: { tipo: 'licenca', id: l.id },
        });
      } else if (temRenovacao) {
        out.push({ id: `l-${l.id}`, tipo: 'licenca', data: l.dataRenovacao, dias, titulo: l.nome, alvo: { tipo: 'licenca', id: l.id } });
      } else if (temLimite) {
        out.push({ id: `y-${l.id}`, tipo: 'cancelamento', data: limite, dias: dl, titulo: l.nome, detalhe: 'último dia para cancelar a assinatura', alvo: { tipo: 'licenca', id: l.id } });
      }
    });

  dados.faturas
    .filter((f) => f.status === 'a_pagar')
    .forEach((f) => {
      const dias = dentro(f.vencimento);
      if (dias === undefined) return;
      const pedido = f.pedidoId ? (dados.pedidos || []).find((p) => p.id === f.pedidoId) : undefined;
      const alvoNome = f.pedidoId
        ? pedido
          ? `Pedido ${pedido.codigo} · ${pedido.titulo}`
          : 'Pedido de compra'
        : f.contratoId
          ? nomeContrato(dados.contratos.find((c) => c.id === f.contratoId) || { descricao: 'Contrato' })
          : dados.licencas.find((l) => l.id === f.licencaId)?.nome || 'Licença';
      out.push({ id: `f-${f.id}`, tipo: 'fatura', data: f.vencimento, dias, titulo: alvoNome, detalhe: valorDaFatura(f), alvo: { tipo: 'fatura', id: f.id } });
    });

  dados.estoque
    .filter((i) => i.ativo && i.quantidade <= i.minimo && i.minimo > 0)
    .forEach((i) =>
      out.push({ id: `e-${i.id}`, tipo: 'estoque', titulo: i.nome, detalhe: `${i.quantidade} em estoque (mínimo ${i.minimo})`, alvo: { tipo: 'estoque', id: i.id } })
    );

  // Desligado ainda ocupando assento ou linha (assentos ociosos pagos)
  const desligados = new Set(dados.pessoas.filter((p) => p.status === 'desligado').map((p) => p.id));
  dados.licencas.forEach((l) =>
    l.colaboradoresIds.filter((id) => desligados.has(id)).forEach((id) => {
      const nome = dados.pessoas.find((p) => p.id === id)?.nome || 'Pessoa';
      out.push({ id: `dl-${l.id}-${id}`, tipo: 'desligado_com_recurso', titulo: `${nome} · ${l.nome}`, detalhe: 'desligado ainda ocupa assento', alvo: { tipo: 'licenca', id: l.id } });
    })
  );
  dados.linhas
    .filter((ln) => ln.status !== 'cancelada' && ln.colaboradorId && desligados.has(ln.colaboradorId))
    .forEach((ln) => {
      const nome = dados.pessoas.find((p) => p.id === ln.colaboradorId)?.nome || 'Pessoa';
      out.push({ id: `dn-${ln.id}`, tipo: 'desligado_com_recurso', titulo: `${nome} · ${ln.numero}`, detalhe: 'desligado ainda com a linha', alvo: { tipo: 'linha', id: ln.id } });
    });

  // Seção 9.2: passo pendente com data marcada (atrasado continua aparecendo)
  (dados.processoItens || [])
    .filter((i) => i.status === 'pendente' && i.lembreteEm)
    .forEach((i) => {
      const ch = (dados.chamados || []).find((t) => t.id === i.chamadoId);
      if (!ch || ch.status === 'resolvido' || ch.status === 'cancelado') return;
      const dias = dentro(i.lembreteEm);
      if (dias === undefined) return;
      const pessoa =
        dados.pessoas.find((p) => p.id === (ch.colaboradorId || ch.offboarding?.colaboradorId))?.nome || ch.onboarding?.nomeColaborador;
      out.push({
        id: `pa-${i.id}`,
        tipo: 'passo_agendado',
        data: i.lembreteEm,
        dias,
        titulo: `${ACAO_DO_TIPO[i.tipo]}: ${i.titulo}`,
        detalhe: `${ch.tipo === 'onboarding' ? 'Admissão' : 'Desligamento'}${pessoa ? ` de ${pessoa}` : ''} · ${ch.codigo}`,
        alvo: { tipo: 'processo', id: ch.id },
      });
    });

  // Admissão/desligamento com o início ou o último dia chegando (3 dias) ou vencido e checklist incompleto
  (dados.chamados || [])
    .filter((ch) => (ch.tipo === 'onboarding' || ch.tipo === 'offboarding') && ch.status !== 'resolvido' && ch.status !== 'cancelado')
    .forEach((ch) => {
      const data = ch.tipo === 'onboarding' ? ch.onboarding?.dataAdmissao : ch.offboarding?.dataDesligamento;
      if (!data) return;
      const dias = diasAte(data, agora);
      if (dias > PRAZO_PROCESSO_DIAS) return;
      const prog = progresso((dados.processoItens || []).filter((i) => i.chamadoId === ch.id));
      if (prog.total > 0 && prog.pendentes === 0) return;
      const pessoa =
        dados.pessoas.find((p) => p.id === (ch.colaboradorId || ch.offboarding?.colaboradorId))?.nome || ch.onboarding?.nomeColaborador;
      out.push({
        id: `pp-${ch.id}`,
        tipo: 'processo_prazo',
        data,
        dias,
        titulo: `${ch.tipo === 'onboarding' ? 'Admissão' : 'Desligamento'}${pessoa ? ` de ${pessoa}` : ''}`,
        detalhe: `${ch.tipo === 'onboarding' ? 'início' : 'último dia'} ${dias < 0 ? 'já passou' : dias === 0 ? 'é hoje' : `em ${plural(dias, 'dia')}`} · ${prog.total ? `checklist ${prog.percentual}%` : 'checklist não montado'}`,
        alvo: { tipo: 'processo', id: ch.id },
      });
    });

  // Seção 9.5: termo desatualizado (pendência sem data)
  (dados.termosDesatualizados || []).forEach((p) => {
    const nome = dados.pessoas.find((x) => x.id === p.colaboradorId)?.nome || 'Pessoa';
    out.push({ id: `td-${p.colaboradorId}`, tipo: 'termo_desatualizado', titulo: nome, detalhe: resumoPendenciaTermo(p), alvo: { tipo: 'pessoa', id: p.colaboradorId } });
  });

  // Entrega A: contestação do colaborador aguardando resposta
  (dados.termos || [])
    .filter((t) => t.contestacaoEm && !t.contestacaoRespondidaEm && !t.canceladoEm)
    .forEach((t) =>
      out.push({ id: `tc-${t.id}`, tipo: 'termo_contestado', titulo: `${t.colaboradorNome} · ${t.codigo}`, detalhe: t.contestacaoMotivo, alvo: { tipo: 'pessoa', id: t.colaboradorId } })
    );

  // Fase 11: orçamento perto do limite ou estourado (pendência sem data)
  (dados.alertasOrcamento || []).forEach((a) =>
    out.push({ id: a.id, tipo: 'orcamento', titulo: a.titulo, detalhe: `${a.nivel === 'estourado' ? 'Acima do orçamento' : 'Perto do limite'}: ${a.detalhe}`, alvo: { tipo: 'orcamento', id: a.id } })
  );
  // Fase 11: pedido de compra esperando a próxima etapa
  // Quem chama já filtra os que esperam por esta pessoa (utils/compras.ts: esperaPorMim)
  (dados.pedidos || [])
    .filter((p) => !['recebido', 'cancelado'].includes(p.status))
    .forEach((p) => {
      // Mesma regra de utils/compras.ts (cotacaoPronta), sem importar de lá (evita dependência circular):
      // devolvido para ajuste (cotacaoReaberta) nunca está pronto, mesmo mantendo as opções
      const pronta = !p.cotacaoReaberta && (p.status === 'aguardando' || p.cotacoes.some((c) => !c.itemId) || (p.itens.length > 0 && p.itens.every((i) => p.cotacoes.some((c) => c.itemId === i.id))));
      const espera =
        p.status === 'em_cotacao' || p.status === 'aguardando'
          ? pronta
            ? 'cotação pronta: registrar a aprovação'
            : 'incluir as opções de compra'
          : p.status === 'aprovado'
            ? 'aprovado: registrar a compra'
            : p.status === 'recusado'
              ? `devolvido: ${p.motivo || 'responder e reenviar, ou cancelar'}`
              : 'comprado: registrar o recebimento';
      out.push({ id: `pc-${p.id}`, tipo: 'pedido_compra', titulo: `${p.codigo} · ${p.titulo}`, detalhe: espera, alvo: { tipo: 'pedido', id: p.id } });
    });

  // Pendências (sem data) primeiro; depois por data
  return out.sort((a, b) => (a.data ? (b.data ? a.data.localeCompare(b.data) : 1) : b.data ? -1 : 0));
}

// -----------------------------------------------------------------------------
// Despesas (custo mensal recorrente e realizado)
// -----------------------------------------------------------------------------
export interface LinhaDespesa {
  origem: 'licenca' | 'contrato' | 'linha';
  id: string;
  nome: string;
  fornecedorId?: string;
  categoria: CategoriaDespesa;
  centroCusto?: string;
  mensal: number;
}

/** Custo mensal recorrente de hoje: licenças próprias + contratos vigentes + linhas sem contrato */
export function despesasRecorrentes(
  dados: { licencas: SoftwareLicense[]; contratos: Contrato[]; linhas: LinhaTelefonica[] },
  agora: Date = new Date()
): LinhaDespesa[] {
  const out: LinhaDespesa[] = [];
  dados.licencas
    // Licença coberta por contrato vigente (item ligado à licença, qualquer
    // tipo) é faturada no contrato: conta uma vez só (no contrato), mesmo se
    // o cadastro ainda diz "cobrança própria". É o mesmo critério do livro
    // (lancamentosDoLivro) e do aviso ao lançar gasto (FaturasSecao); antes
    // só contrato de licenciamento dedupava aqui, e licença "própria" coberta
    // por contrato de outro tipo entrava duas vezes no recorrente.
    .filter(
      (l) =>
        l.status !== 'inativa' &&
        formaCobrancaDe(l, dados.contratos) === 'propria' &&
        !contratoQueCobreLicenca(l.id, dados.contratos, agora)
    )
    .forEach((l) =>
      out.push({
        origem: 'licenca',
        id: l.id,
        nome: l.nome,
        fornecedorId: l.fornecedorId,
        categoria: l.categoriaDespesa || 'software',
        centroCusto: l.centroCusto,
        mensal: mensalDaLicenca(l),
      })
    );
  dados.contratos
    .filter((c) => contratoVigente(c, agora))
    .forEach((c) =>
      out.push({
        origem: 'contrato',
        id: c.id,
        nome: nomeContrato(c),
        fornecedorId: c.fornecedorId,
        categoria: c.categoriaDespesa || CATEGORIA_DO_TIPO[c.tipo],
        centroCusto: c.centroCusto,
        mensal: mensalDoContrato(c),
      })
    );
  dados.linhas
    .filter((ln) => ln.status === 'ativa' && !ln.contratoId && ln.valorMensal)
    .forEach((ln) =>
      out.push({ origem: 'linha', id: ln.id, nome: ln.numero, categoria: 'telefonia', centroCusto: ln.centroCusto, mensal: ln.valorMensal || 0 })
    );
  return out;
}

/** Soma por chave (categoria, fornecedor ou área), da maior para a menor */
export function somarPor<T>(itens: T[], chave: (i: T) => string, valor: (i: T) => number): { chave: string; total: number }[] {
  const m = new Map<string, number>();
  itens.forEach((i) => m.set(chave(i), (m.get(chave(i)) || 0) + valor(i)));
  return [...m.entries()].map(([k, total]) => ({ chave: k, total })).sort((a, b) => b.total - a.total);
}



const centavos = (v: number) => Math.round(v * 100) / 100;

/**
 * Assentos que o mensal da licença paga (denominador do rateio por pessoa):
 * o maior entre o total cadastrado, a quantidade contratada no contrato
 * vigente que cobre a licença e os assentos ocupados. Sem isso, licença de
 * R$ 105/mês cobrindo 3 assentos no contrato mas com total cadastrado 1
 * caía inteira numa pessoa (R$ 105 em vez de 3 × R$ 35).
 */
export function assentosEfetivosLicenca(l: SoftwareLicense, contratos: Contrato[], agora: Date = new Date()): number {
  const contratada = Math.max(
    0,
    ...contratos
      .filter((c) => contratoVigente(c, agora))
      .flatMap((c) => c.itens.filter((i) => i.licencaId === l.id).map((i) => i.quantidadeContratada || 0))
  );
  const ocupados = Math.max(l.assentosAlocados || 0, new Set(l.colaboradoresIds || []).size);
  return Math.max(l.assentosTotais || 0, contratada, ocupados);
}

/** Custo mensal de UM assento ocupado (fonte única do custo por pessoa) */
export function custoMensalPorAssento(l: SoftwareLicense, contratos: Contrato[], agora: Date = new Date(), licencas?: SoftwareLicense[]): number {
  if (l.status === 'inativa') return 0;
  const assentos = assentosEfetivosLicenca(l, contratos, agora);
  return assentos > 0 ? fonteCustoLicenca(l, contratos, agora, licencas).mensalDaLicenca / assentos : 0;
}

export interface LinhaRateioLicenca {
  licenca: SoftwareLicense;
  /** Mensal da licença (a parte dela no contrato, quando paga por contrato) */
  mensal: number;
  assentos: number;
  ocupados: number;
  livres: number;
  porAssento: number;
  /** Assentos ocupados por pessoa ativa cadastrada (base do custo por pessoa) */
  ocupadoAtivas: number;
  custoOcupadoAtivas: number;
  /** Assento livre: custo ocioso da empresa/T.I., nunca de uma pessoa */
  custoOcioso: number;
  /** Ocupado fora da base (desligado ou sem pessoa ativa vinculada) */
  custoOcupadoForaBase: number;
  /** Licença sem nenhum assento ocupado × assento livre em licença usada */
  tipoOcioso?: 'sem_uso' | 'livre_em_usada';
}

export interface RateioLicencas {
  linhas: LinhaRateioLicenca[];
  /** Total mensal das licenças ativas — o mesmo total da tela Softwares */
  totalSoftwares: number;
  custoOcupadoAtivas: number;
  custoOcioso: number;
  custoOcupadoForaBase: number;
  semUso: { assentos: number; custoMensal: number };
  livreEmUsada: { assentos: number; custoMensal: number };
}

/**
 * Rateio único do custo das licenças (decisão 3): cada assento ocupado custa
 * mensal ÷ assentos efetivos; o livre é ocioso da empresa/T.I. (linha
 * própria) e o ocupado por desligado/sem vínculo fica fora da base de
 * pessoas ativas. ocupadoAtivas + ocioso + ocupadoForaBase = totalSoftwares.
 */
export function rateioCustoLicencas(
  licencas: SoftwareLicense[],
  contratos: Contrato[],
  pessoasAtivasIds: Iterable<string>,
  agora: Date = new Date()
): RateioLicencas {
  const ativas = new Set(pessoasAtivasIds);
  const linhas: LinhaRateioLicenca[] = licencas
    .filter((l) => l.status !== 'inativa')
    .map((l) => {
      const mensal = centavos(fonteCustoLicenca(l, contratos, agora, licencas).mensalDaLicenca);
      const ids = [...new Set(l.colaboradoresIds || [])];
      const ocupados = Math.max(l.assentosAlocados || 0, ids.length);
      const assentos = assentosEfetivosLicenca(l, contratos, agora);
      const livres = Math.max(0, assentos - ocupados);
      const porAssento = assentos > 0 ? mensal / assentos : 0;
      const ocupadoAtivas = ids.filter((id) => ativas.has(id)).length;
      const custoOcupadoAtivas = centavos(ocupadoAtivas * porAssento);
      const custoOcupadoForaBase = centavos(Math.max(0, ocupados - ocupadoAtivas) * porAssento);
      // O resíduo de centavos fica no ocioso (ou fora da base): a linha fecha
      // exatamente no mensal, e o total fecha no total de Softwares.
      const custoOcioso = livres > 0 ? centavos(mensal - custoOcupadoAtivas - custoOcupadoForaBase) : 0;
      return {
        licenca: l,
        mensal,
        assentos,
        ocupados,
        livres,
        porAssento,
        ocupadoAtivas,
        custoOcupadoAtivas: livres > 0 || custoOcupadoForaBase > 0 ? custoOcupadoAtivas : mensal,
        custoOcioso,
        custoOcupadoForaBase: livres > 0 ? custoOcupadoForaBase : centavos(mensal - custoOcupadoAtivas),
        tipoOcioso: livres > 0 ? (ocupados === 0 ? ('sem_uso' as const) : ('livre_em_usada' as const)) : undefined,
      };
    });
  const soma = (f: (x: LinhaRateioLicenca) => number) => centavos(linhas.reduce((s, x) => s + f(x), 0));
  const grupo = (tipo: LinhaRateioLicenca['tipoOcioso']) => ({
    assentos: linhas.filter((x) => x.tipoOcioso === tipo).reduce((s, x) => s + x.livres, 0),
    custoMensal: soma((x) => (x.tipoOcioso === tipo ? x.custoOcioso : 0)),
  });
  return {
    linhas,
    totalSoftwares: soma((x) => x.mensal),
    custoOcupadoAtivas: soma((x) => x.custoOcupadoAtivas),
    custoOcioso: soma((x) => x.custoOcioso),
    custoOcupadoForaBase: soma((x) => x.custoOcupadoForaBase),
    semUso: grupo('sem_uso'),
    livreEmUsada: grupo('livre_em_usada'),
  };
}

/**
 * Assentos livres e o custo deles (ociosidade), pelo rateio único acima,
 * distinguindo licença sem nenhum uso de assento livre em licença usada.
 */
export function assentosOciosos(licencas: SoftwareLicense[], contratos: Contrato[], agora: Date = new Date()) {
  return rateioCustoLicencas(licencas, contratos, [], agora)
    .linhas.filter((x) => x.livres > 0 && formaCobrancaDe(x.licenca, contratos) !== 'sem_custo')
    .map((x) => ({
      licenca: x.licenca,
      livres: x.livres,
      ocupados: x.ocupados,
      assentos: x.assentos,
      porAssento: x.porAssento,
      tipo: x.tipoOcioso as 'sem_uso' | 'livre_em_usada',
      custoMensal: x.custoOcioso,
    }));
}

/** Gera CSV (separador ;) com cabeçalho */
export function paraCsv(cabecalho: string[], linhas: (string | number | undefined)[][]): string {
  const esc = (v: string | number | undefined) => {
    const s = v === undefined ? '' : typeof v === 'number' ? v.toFixed(2).replace('.', ',') : v;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cabecalho, ...linhas].map((l) => l.map(esc).join(';')).join('\n');
}

/** Baixa o arquivo; devolve true para a tela mostrar o feedback de sucesso */
export function baixarCsv(nome: string, conteudo: string): boolean {
  const blob = new Blob(['﻿' + conteudo], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}

/**
 * Seção 17 (decisão 12): planilha do Excel (XML 2003, abre direto no Excel, com
 * números como números). Mesmo cabeçalho e linhas do CSV.
 */
export function paraExcel(aba: string, cabecalho: string[], linhas: (string | number | undefined)[][]): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cel = (v: string | number | undefined) =>
    typeof v === 'number' && Number.isFinite(v) ? `<Cell><Data ss:Type="Number">${v}</Data></Cell>` : `<Cell><Data ss:Type="String">${esc(v === undefined ? '' : String(v))}</Data></Cell>`;
  const linha = (l: (string | number | undefined)[]) => `<Row>${l.map(cel).join('')}</Row>`;
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    `<Worksheet ss:Name="${esc(aba.slice(0, 31))}"><Table>${linha(cabecalho)}${linhas.map(linha).join('')}</Table></Worksheet></Workbook>`
  );
}

/** Planilha com várias abas (uma por tipo de item) */
export function paraExcelAbas(abas: { nome: string; cabecalho: string[]; linhas: (string | number | undefined)[][] }[]): string {
  const uma = abas.map((a) => paraExcel(a.nome, a.cabecalho, a.linhas).match(/<Worksheet[\s\S]*<\/Worksheet>/)?.[0] || '').join('');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n' +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${uma}</Workbook>`
  );
}

export function baixarExcel(nome: string, conteudo: string): boolean {
  const blob = new Blob([conteudo], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}

/**
 * Busca de Gastos e notas fiscais: acha por origem (ex.: código do pedido
 * "PC-2026-0001"), fornecedor, número da nota e valor ("1234", "1.234,56",
 * "R$ 1.234,56"). Texto sem acento/caixa; valor compara os dígitos.
 */
export function buscaGasto(termo: string, campos: (string | undefined)[], valor: number): boolean {
  const t = termo.trim();
  if (!t) return true;
  const texto = normalizarNome(campos.filter(Boolean).join(' '));
  const busca = normalizarNome(t);
  if (busca && texto.includes(busca)) return true;
  // Código com hífen/pontuação: compara também só letras e números ("pc20260001")
  const compacto = (s: string) => s.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (compacto(t).length >= 3 && compacto(campos.filter(Boolean).join(' ')).includes(compacto(t))) return true;
  const digitos = t.replace(/\D/g, '');
  if (digitos.length >= 2 && /[0-9]/.test(t) && !/[a-zA-ZÀ-ÿ]/.test(t.replace(/r\$/i, ''))) {
    const centavos = String(Math.round(Math.abs(valor) * 100));
    const reais = String(Math.trunc(Math.abs(valor)));
    if (centavos.includes(digitos) || reais === digitos) return true;
  }
  return false;
}

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Seção 21: em tabela de valores, zero vira "—" */
export const brlOuTraco = (v: number) => (Math.abs(v) < 0.005 ? '—' : brl(v));

/**
 * Seção 21 · Custos do período: previsto e realizado no MESMO recorte — competências até
 * o mês corrente. O previsto dos meses seguintes do período fica à parte, como "a vencer".
 * `comp` é a competência (AAAA-MM ou AAAA-MM-DD).
 */
export function previstoRealizadoAteHoje(porMes: { comp: string; previsto: number; realizado: number }[], agora: Date = new Date()) {
  const corte = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
  const cent = (v: number) => Math.round(v * 100) / 100;
  const ate = porMes.filter((m) => m.comp.slice(0, 7) <= corte);
  const previsto = cent(ate.reduce((s, m) => s + m.previsto, 0));
  const realizado = cent(ate.reduce((s, m) => s + m.realizado, 0));
  const aVencer = cent(porMes.filter((m) => m.comp.slice(0, 7) > corte).reduce((s, m) => s + m.previsto, 0));
  return { previsto, realizado, aVencer, diferenca: cent(realizado - previsto) };
}

// -----------------------------------------------------------------------------
// Seção 9.4 · Compras de equipamento e valor do patrimônio. O valor vem da
// ficha fiscal (já digitado no cadastro): nada é lançado de novo.
// -----------------------------------------------------------------------------
export interface ValorPatrimonio {
  equipamentos: number;
  /** Fase 11: valor atual dos equipamentos (depreciação linear) e o quanto já depreciou */
  equipamentosAtual: number;
  depreciacaoAcumulada: number;
  /** Equipamentos vigentes (contagemEquipamentos; sem baixados, sem software) */
  qtdEquipamentos: number;
  /** Contagem rotulada por uso (vigentes, baixados, em uso, disponíveis…) */
  contagem: ContagemEquipamentos;
  semValor: number; // equipamentos vigentes sem valor de compra informado
  semDadosAtual: number; // sem valor/data: fora do valor atual (não contam pelo custo cheio)
  acessorios: number;
  qtdAcessorios: number;
  total: number;
  /** Equipamentos pelo valor atual + acessórios em estoque */
  totalAtual: number;
}

/** Equipamentos vigentes (sem baixados, sem software) pelo valor de compra + acessórios em estoque × valor unitário */
export function valorPatrimonio(
  ativos: (Pick<Asset, 'status' | 'fiscal'> & Partial<Pick<Asset, 'categoria' | 'nome' | 'modelo' | 'grupoDepreciacao'>>)[],
  estoque: Pick<ItemEstoque, 'ativo' | 'quantidade' | 'valorUnitario'>[],
  vida?: VidaUtil,
  agora: Date = new Date()
): ValorPatrimonio {
  const contagem = contagemEquipamentos(ativos);
  const vivos = ativos.filter(equipamentoVigente);
  const equipamentos = vivos.reduce((s, a) => s + (Number(a.fiscal?.valorCompra) || 0), 0);
  // Sem data/valor não há valor atual calculável: fora da soma (nunca o custo cheio).
  const deps = vivos.map((a) => depreciacao(a, vida, agora));
  const equipamentosAtual = Math.round(deps.reduce((s, d) => s + (valorAtualDepreciado(d) ?? 0), 0) * 100) / 100;
  const semDadosAtual = deps.filter((d) => valorAtualDepreciado(d) === null).length;
  const itens = estoque.filter((i) => i.ativo && i.quantidade > 0);
  const acessorios = itens.reduce((s, i) => s + i.quantidade * (Number(i.valorUnitario) || 0), 0);
  return {
    equipamentos,
    equipamentosAtual,
    depreciacaoAcumulada: Math.round(deps.reduce((s, d) => s + (valorAtualDepreciado(d) === null ? 0 : d.acumulada), 0) * 100) / 100,
    semDadosAtual,
    qtdEquipamentos: contagem.vigentes,
    contagem,
    semValor: vivos.filter((a) => !(Number(a.fiscal?.valorCompra) > 0)).length,
    acessorios,
    qtdAcessorios: itens.reduce((s, i) => s + i.quantidade, 0),
    total: equipamentos + acessorios,
    totalAtual: equipamentosAtual + acessorios,
  };
}

export interface CompraEquipamento {
  ativoId: string;
  data?: string; // data de aquisição
  tag: string;
  nome: string;
  categoria: Asset['categoria'];
  fornecedorId?: string;
  fornecedorTexto?: string; // registro antigo sem vínculo
  numeroNF?: string;
  valor: number;
  baixado: boolean;
}

/** Compras de equipamento (uma por ativo com valor ou data de aquisição), mais recentes primeiro */
export function comprasDeEquipamentos(ativos: Asset[]): CompraEquipamento[] {
  return ativos
    .filter((a) => (Number(a.fiscal?.valorCompra) || 0) > 0 || a.fiscal?.dataAquisicao)
    .map((a) => ({
      ativoId: a.id,
      data: a.fiscal?.dataAquisicao || undefined,
      tag: a.tag,
      nome: a.nome,
      categoria: a.categoria,
      fornecedorId: a.fornecedorId,
      fornecedorTexto: a.fiscal?.fornecedor || undefined,
      numeroNF: a.fiscal?.numeroNF || undefined,
      valor: Number(a.fiscal?.valorCompra) || 0,
      baixado: a.status === 'descartado',
    }))
    .sort((a, b) => (b.data || '').localeCompare(a.data || ''));
}
