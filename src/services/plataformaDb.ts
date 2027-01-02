/**
 * Fase 13.4 · Painel da plataforma (só o dono) e situação da conta do usuário.
 * Tudo passa por funções do banco (plataforma_*), que conferem plataforma_admins; o painel
 * mostra números e o cadastro das contas, nunca os dados internos dos clientes.
 */
import { supabase } from './supabase.ts';
import { DbError } from './supabaseDb.ts';
import { idsPrincipais } from './empresasDb.ts';
import { normalizarPlano, type Fornecedor, type PlanoSite } from '../landing/publico.ts';

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function chamar<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new DbError('Sem conexão com o banco.', 'validacao');
  const { data, error } = await (supabase.rpc as unknown as Rpc)(fn, args);
  if (error) throw new DbError(error.message, error.code);
  return data as T;
}

/**
 * 13.5: a situação sai das datas (teste_ate e pago_ate). em_atraso = 1 a 7 dias depois do pago
 * até (grava, com aviso); atraso_so_leitura = 8 a 29 dias; 30 dias ou mais = suspensa.
 */
export type SituacaoConta = 'teste' | 'teste_vencido' | 'ativa' | 'em_atraso' | 'atraso_so_leitura' | 'suspensa' | 'cancelada';

export const ROTULO_SITUACAO: Record<SituacaoConta, string> = {
  teste: 'Em teste',
  teste_vencido: 'Só leitura · fim do teste',
  ativa: 'Ativa',
  em_atraso: 'Em atraso',
  atraso_so_leitura: 'Só leitura · atraso',
  suspensa: 'Suspensa',
  cancelada: 'Cancelada',
};

export const SELO_SITUACAO: Record<SituacaoConta, string> = {
  teste: 'selo-info',
  teste_vencido: 'selo-atencao',
  ativa: 'selo-ok',
  em_atraso: 'selo-atencao',
  atraso_so_leitura: 'selo-problema',
  suspensa: 'selo-problema',
  cancelada: 'selo-neutro',
};

/** Situação da conta do próprio login (aviso de teste, atraso, só leitura ou suspensão) */
export interface MinhaConta {
  contaId: string;
  contaNome: string;
  planoNome: string;
  situacao: SituacaoConta;
  testeAte?: string;
  diasRestantes?: number;
  motivo?: string;
  pagoAte?: string;
  diasAtraso?: number;
  /** Responsável pela conta (conta_admins): recebe os avisos de prazo e vê Minha assinatura */
  souResponsavel?: boolean;
}

export async function minhaConta(): Promise<MinhaConta | null> {
  if (!supabase) return null;
  const { data, error } = await (supabase.rpc as unknown as Rpc)('minha_conta');
  if (error || !Array.isArray(data) || !data[0]) return null;
  const c = data[0] as {
    conta_id: string;
    conta_nome: string;
    plano_nome: string | null;
    situacao: SituacaoConta;
    teste_ate: string | null;
    dias_restantes: number | null;
    motivo: string | null;
    pago_ate?: string | null;
    dias_atraso?: number | null;
    sou_responsavel?: boolean | null;
  };
  return {
    contaId: c.conta_id,
    contaNome: c.conta_nome,
    planoNome: c.plano_nome || '',
    situacao: c.situacao,
    testeAte: c.teste_ate || undefined,
    diasRestantes: c.dias_restantes ?? undefined,
    motivo: c.motivo || undefined,
    pagoAte: c.pago_ate || undefined,
    diasAtraso: c.dias_atraso ?? undefined,
    souResponsavel: !!c.sou_responsavel,
  };
}

// ---------------------------------------------------------------------------------------------
// 13.5 · Minha assinatura (só o responsável pela conta)
// ---------------------------------------------------------------------------------------------
export type FormaPagamento = 'pix' | 'boleto' | 'cartao' | 'transferencia';
export const ROTULO_FORMA: Record<FormaPagamento, string> = { pix: 'Pix', boleto: 'Boleto', cartao: 'Cartão', transferencia: 'Transferência' };

export interface ValorConta {
  assentos: number;
  minimo: number;
  cobrados: number;
  preco_assento: number;
  desconto_volume: number;
  preco_faixa: number;
  desconto_conta: number;
  valor: number;
  /** Seção 47: preço e mínimo travados na assinatura (valem sobre os do plano) */
  preco_travado?: boolean;
  contratado_em?: string | null;
  preco_plano?: number;
  minimo_plano?: number;
}
export interface PagamentoConta {
  id: number;
  valor: number;
  forma: FormaPagamento;
  periodo_de: string;
  periodo_ate: string;
  observacao?: string | null;
  origem?: 'manual' | 'asaas';
  criado_em: string;
  por_email?: string | null;
}
export interface PedidoAssinatura {
  id: number;
  tipo: 'assinar' | 'cancelar' | 'trocar_plano';
  observacao: string | null;
  criado_em: string;
  atendido_em: string | null;
}
export interface MinhaAssinatura {
  conta_id: string;
  conta_nome: string;
  plano: string;
  plano_nome: string | null;
  situacao: SituacaoConta;
  teste_ate: string | null;
  dias_restantes: number | null;
  pago_ate: string | null;
  dias_atraso: number | null;
  motivo: string | null;
  exclusao_prevista: string | null;
  valor: ValorConta;
  empresas: { id: string; nome: string; assentos: number }[];
  pagamentos: PagamentoConta[];
  pedidos: PedidoAssinatura[];
  /** Seção 47: planos do site, para comparar, e o último aceite dos termos */
  planos: PlanoSite[];
  termos_versao: string | null;
  termos_aceitos_em: string | null;
}

const numeros = (v: ValorConta): ValorConta =>
  Object.fromEntries(Object.entries(v || {}).map(([k, x]) => [k, typeof x === 'boolean' || k === 'contratado_em' ? x : Number(x) || 0])) as unknown as ValorConta;

export const minhaAssinatura = async (): Promise<MinhaAssinatura> => {
  const m = await chamar<MinhaAssinatura>('minha_assinatura');
  return {
    ...m,
    valor: numeros(m.valor),
    empresas: (m.empresas || []).map((e) => ({ ...e, assentos: Number(e.assentos) || 0 })),
    pagamentos: (m.pagamentos || []).map((p) => ({ ...p, valor: Number(p.valor) || 0 })),
    pedidos: m.pedidos || [],
    planos: (m.planos || []).map(normalizarPlano),
  };
};

export const pedirAssinatura = (tipo: 'assinar' | 'cancelar', observacao?: string, termos?: string) =>
  chamar<number>('pedir_assinatura', { p_tipo: tipo, p_observacao: observacao?.trim() || null, p_termos: termos || null });

/** 07/12: troca de plano pelo responsável. "trocado" = na hora (sem preço travado); "pedido" = vai ao suporte */
export const trocarMeuPlano = (plano: string) => chamar<'trocado' | 'pedido'>('trocar_meu_plano', { p_plano: plano });

export interface DadosExportados {
  gerado_em: string;
  conta: { id: string; nome: string; cnpj: string | null };
  empresas: { id: string; nome: string; situacao: string }[];
  tabelas: Record<string, Record<string, unknown>[]>;
}
export const exportarDadosConta = () => chamar<DadosExportados>('exportar_dados_conta');

export async function souPlataforma(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await (supabase.rpc as unknown as Rpc)('sou_plataforma');
  return !error && data === true;
}

// ---------------------------------------------------------------------------------------------
// Painel
// ---------------------------------------------------------------------------------------------
export interface ResumoPlataforma {
  contas_teste: number;
  contas_teste_vencido: number;
  contas_ativas: number;
  contas_suspensas: number;
  contas_canceladas: number;
  testes_vencendo: number;
  receita_mensal: number;
  /** 13.5: assentos cobrados × preço da faixa das contas ativas e em atraso */
  receita_estimada: number;
  receita_potencial: number;
  assentos_cobrados: number;
  contas_em_atraso: number;
  contas_atraso_so_leitura: number;
  empresas: number;
  usuarios: number;
  ativos: number;
  contatos_pendentes: number;
  ultimos_cadastros: { id: string; nome: string; origem: string; situacao: SituacaoConta; criada_em: string }[];
  vencendo: { id: string; nome: string; teste_ate: string }[];
  atrasadas: { id: string; nome: string; situacao: SituacaoConta; pago_ate: string; dias_atraso: number; valor: number }[];
  pedidos: {
    id: number;
    conta_id: string;
    conta_nome: string;
    tipo: 'assinar' | 'cancelar' | 'trocar_plano';
    observacao: string | null;
    criado_em: string;
    situacao: SituacaoConta;
    assentos: number;
    valor: number;
  }[];
}

/** Última vez, nas 24 h, em que o teto de cadastros pelo site recusou alguém */
export const alertaCadastro = () => chamar<string | null>('plataforma_alerta_cadastro');

export const resumoPlataforma = async (): Promise<ResumoPlataforma> => {
  const r = await chamar<ResumoPlataforma>('plataforma_resumo');
  const n = (x: unknown) => Number(x) || 0;
  return {
    ...r,
    receita_estimada: n(r.receita_estimada),
    receita_potencial: n(r.receita_potencial),
    receita_mensal: n(r.receita_mensal),
    assentos_cobrados: n(r.assentos_cobrados),
    contas_em_atraso: n(r.contas_em_atraso),
    contas_atraso_so_leitura: n(r.contas_atraso_so_leitura),
    atrasadas: (r.atrasadas || []).map((a) => ({ ...a, valor: n(a.valor), dias_atraso: n(a.dias_atraso) })),
    pedidos: (r.pedidos || []).map((p) => ({ ...p, valor: n(p.valor), assentos: n(p.assentos) })),
  };
};

export interface ContaPlataforma {
  id: string;
  nome: string;
  plano: string;
  plano_nome: string | null;
  situacao: SituacaoConta;
  teste_ate: string | null;
  pago_ate: string | null;
  motivo: string | null;
  origem: 'interno' | 'painel' | 'site';
  responsavel: string | null;
  email: string | null;
  dominio: string | null;
  criada_em: string;
  ultimo_acesso: string | null;
  empresas: number;
  usuarios: number;
  ativos: number;
  /** 13.5: pessoas gerenciadas e valor estimado do mês */
  assentos: number;
  valor_estimado: number;
  desconto_pct: number;
  /** pedidos abertos: "assinar", "cancelar" ou os dois separados por vírgula */
  pedido: string | null;
  /** 13.4b: outras contas com o mesmo domínio ou CNPJ */
  parecidas: number;
}

export const listarContas = async () =>
  ((await chamar<ContaPlataforma[]>('plataforma_contas')) || []).map((c) => ({
    ...c,
    empresas: Number(c.empresas) || 0,
    usuarios: Number(c.usuarios) || 0,
    ativos: Number(c.ativos) || 0,
    assentos: Number(c.assentos) || 0,
    valor_estimado: Number(c.valor_estimado) || 0,
    desconto_pct: Number(c.desconto_pct) || 0,
    parecidas: Number(c.parecidas) || 0,
  }));

export interface FichaConta {
  id: string;
  nome: string;
  plano: string;
  plano_nome: string | null;
  preco_assento: number | null;
  minimo_assentos: number | null;
  situacao: string;
  situacao_efetiva: SituacaoConta;
  teste_ate: string | null;
  pago_ate: string | null;
  desconto_pct: number;
  exclusao_prevista: string | null;
  valor: ValorConta;
  pagamentos: PagamentoConta[];
  pedidos: PedidoAssinatura[];
  motivo: string | null;
  origem: 'interno' | 'painel' | 'site';
  responsavel: string | null;
  email: string | null;
  telefone: string | null;
  cnpj: string | null;
  anotacoes: string | null;
  dominio: string | null;
  financeiro_nome: string | null;
  financeiro_email: string | null;
  financeiro_telefone: string | null;
  origem_comercial: OrigemComercial | null;
  cep: string | null;
  endereco: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  criada_em: string;
  uso_empresas: number;
  uso_usuarios: number;
  uso_ativos: number;
  empresas: EmpresaDaFicha[];
  parecidas: ContaParecida[];
  eventos: { acao: string; detalhe: Record<string, unknown>; criado_em: string; por_email: string | null }[];
}

export type OrigemComercial = 'indicacao' | 'site' | 'comercial' | 'parceiro' | 'outro';
export const ROTULO_ORIGEM: Record<OrigemComercial, string> = {
  indicacao: 'Indicação',
  site: 'Site',
  comercial: 'Comercial',
  parceiro: 'Parceiro',
  outro: 'Outro',
};
export interface ContaParecida {
  id: string;
  nome: string;
  motivo: string;
}

export const fichaConta = async (id: string): Promise<FichaConta> => {
  const [f, principais] = await Promise.all([chamar<FichaConta>('plataforma_conta', { p_conta: id }), idsPrincipais()]);
  return {
    ...f,
    desconto_pct: Number(f.desconto_pct) || 0,
    valor: numeros(f.valor),
    pagamentos: (f.pagamentos || []).map((p) => ({ ...p, valor: Number(p.valor) || 0 })),
    pedidos: f.pedidos || [],
    empresas: (f.empresas || []).map((e) => ({ ...e, assentos: Number(e.assentos) || 0, principal: principais.has(e.id) })),
  };
};

/** 07/12: a empresa que gerencia as outras da conta (uma por conta) */
/** 07/12: gerenciada que sai do contrato da MSP (a principal não se desativa) */
export const definirSituacaoEmpresa = (empresaId: string, ativa: boolean, motivo?: string) =>
  chamar<void>('plataforma_definir_situacao_empresa', { p_empresa: empresaId, p_ativa: ativa, p_motivo: motivo ?? null });
/** 07/12: a gerenciada vira conta própria (cliente direto); devolve o id da conta nova */
export const separarEmpresa = (empresaId: string, motivo: string) =>
  chamar<string>('plataforma_separar_empresa', { p_empresa: empresaId, p_motivo: motivo });

/** 13.5: ponto de entrada do painel (o webhook do Asaas usará registrar_pagamento_conta no banco) */
export const registrarPagamento = (conta: string, p: { valor: number; forma: FormaPagamento; de: string; ate: string; observacao?: string }) =>
  chamar<number>('plataforma_registrar_pagamento', {
    p_conta: conta,
    p_valor: p.valor,
    p_forma: p.forma,
    p_de: p.de,
    p_ate: p.ate,
    p_observacao: ou(p.observacao),
  });

export const definirDesconto = (conta: string, pct: number) => chamar<void>('plataforma_definir_desconto', { p_conta: conta, p_pct: pct });

export const atenderPedido = (pedido: number) => chamar<void>('plataforma_atender_pedido', { p_pedido: pedido });

export interface NovaConta {
  nome: string;
  plano: string;
  teste: boolean;
  dias: number;
  empresa?: string;
  cnpj?: string;
  responsavel?: string;
  email?: string;
  telefone?: string;
  contatoId?: string;
  financeiroNome?: string;
  financeiroEmail?: string;
  financeiroTelefone?: string;
  origemComercial?: OrigemComercial | '';
  cep?: string;
  endereco?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
}

const ou = (v?: string) => v?.trim() || null;

export const criarConta = (c: NovaConta) =>
  chamar<{ conta_id: string; empresa_id: string; colaborador_id: string | null }>('plataforma_criar_conta', {
    p_nome: c.nome.trim(),
    p_plano: c.plano,
    p_teste: c.teste,
    p_dias: c.dias,
    p_empresa: ou(c.empresa),
    p_cnpj: ou(c.cnpj),
    p_responsavel: ou(c.responsavel),
    p_email: ou(c.email),
    p_telefone: ou(c.telefone),
    p_contato: c.contatoId || null,
    p_financeiro_nome: ou(c.financeiroNome),
    p_financeiro_email: ou(c.financeiroEmail),
    p_financeiro_telefone: ou(c.financeiroTelefone),
    p_origem_comercial: c.origemComercial || null,
    p_cep: ou(c.cep),
    p_endereco: ou(c.endereco),
    p_numero: ou(c.numero),
    p_complemento: ou(c.complemento),
    p_bairro: ou(c.bairro),
    p_cidade: ou(c.cidade),
    p_uf: ou(c.uf),
  });

export const criarEmpresaConta = (conta: string, nome: string, cnpj?: string) =>
  chamar<string>('plataforma_criar_empresa', { p_conta: conta, p_nome: nome.trim(), p_cnpj: ou(cnpj) });

export const criarAdminConta = (empresa: string, nome: string, email: string) =>
  chamar<string>('plataforma_criar_admin', { p_empresa: empresa, p_nome: nome.trim(), p_email: email.trim() });

export const mudarPlano = (conta: string, plano: string) => chamar<void>('plataforma_mudar_plano', { p_conta: conta, p_plano: plano });

export const prorrogarTeste = (conta: string, dias: number) => chamar<string>('plataforma_prorrogar_teste', { p_conta: conta, p_dias: dias });

export const definirSituacaoConta = (conta: string, situacao: 'ativa' | 'suspensa' | 'cancelada', motivo?: string) =>
  chamar<void>('plataforma_definir_situacao', { p_conta: conta, p_situacao: situacao, p_motivo: ou(motivo) });

export const salvarConta = (
  conta: string,
  d: {
    nome: string;
    responsavel?: string;
    email?: string;
    telefone?: string;
    cnpj?: string;
    anotacoes?: string;
    dominio?: string;
    financeiroNome?: string;
    financeiroEmail?: string;
    financeiroTelefone?: string;
    origemComercial?: string;
    cep?: string;
    endereco?: string;
    numero?: string;
    complemento?: string;
    bairro?: string;
    cidade?: string;
    uf?: string;
  }
) =>
  chamar<void>('plataforma_salvar_conta', {
    p_conta: conta,
    p_nome: d.nome.trim(),
    p_responsavel: ou(d.responsavel),
    p_email: ou(d.email),
    p_telefone: ou(d.telefone),
    p_cnpj: ou(d.cnpj),
    p_anotacoes: ou(d.anotacoes),
    p_dominio: ou(d.dominio),
    p_financeiro_nome: ou(d.financeiroNome),
    p_financeiro_email: ou(d.financeiroEmail),
    p_financeiro_telefone: ou(d.financeiroTelefone),
    p_origem_comercial: ou(d.origemComercial),
    p_cep: ou(d.cep),
    p_endereco: ou(d.endereco),
    p_numero: ou(d.numero),
    p_complemento: ou(d.complemento),
    p_bairro: ou(d.bairro),
    p_cidade: ou(d.cidade),
    p_uf: ou(d.uf),
  });

/** 13.5: plano = faixa de preço por assento (os limites antigos não bloqueiam mais) */
export interface Plano {
  id: string;
  nome: string;
  preco_assento: number;
  minimo_assentos: number;
  volume_a_partir: number | null;
  volume_desconto: number | null;
  ativo: boolean;
  ordem: number;
  /** Seção 47: o que aparece no site */
  descricao: string | null;
  inclui: string[];
  destaque: boolean;
  visivel_site: boolean;
  limite_empresas: number | null;
}

export async function listarPlanos(): Promise<Plano[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('planos').select('*').order('ordem');
  if (error) throw new DbError(error.message, error.code);
  return ((data as unknown as Plano[]) || []).map((p) => ({
    ...p,
    preco_assento: Number(p.preco_assento) || 0,
    minimo_assentos: Number(p.minimo_assentos) || 1,
    volume_a_partir: p.volume_a_partir == null ? null : Number(p.volume_a_partir),
    volume_desconto: p.volume_desconto == null ? null : Number(p.volume_desconto),
    inclui: p.inclui || [],
    limite_empresas: p.limite_empresas == null ? null : Number(p.limite_empresas),
  }));
}

/** Seção 47: descrição, lista do que inclui, destaque, se aparece no site e o limite de empresas */
export const salvarPlanoSite = (id: string, p: Pick<Plano, 'descricao' | 'inclui' | 'destaque' | 'visivel_site' | 'limite_empresas'>) =>
  chamar<void>('plataforma_salvar_plano_site', {
    p_id: id,
    p_descricao: p.descricao?.trim() || null,
    p_inclui: p.inclui.map((x) => x.trim()).filter(Boolean),
    p_visivel: p.visivel_site,
    p_destaque: p.destaque,
    p_limite_empresas: p.limite_empresas,
  });

/** Seção 47: reajuste manual de uma conta (null nos dois = volta a seguir o plano) */
export const definirPrecoConta = (conta: string, preco: number | null, minimo: number | null) =>
  chamar<void>('plataforma_definir_preco_conta', { p_conta: conta, p_preco: preco, p_minimo: minimo });

/** Seção 47: dados do fornecedor (páginas legais) */
export const lerFornecedor = () => chamar<Fornecedor | null>('fornecedor_publico');
export const salvarFornecedor = (f: Fornecedor) => chamar<void>('plataforma_salvar_fornecedor', { p: f });

export const salvarPlano = (p: Pick<Plano, 'nome' | 'preco_assento' | 'minimo_assentos' | 'volume_a_partir' | 'volume_desconto' | 'ativo'> & { id?: string }) =>
  chamar<string>('plataforma_salvar_plano', {
    p_id: p.id || null,
    p_nome: p.nome.trim(),
    p_preco_assento: p.preco_assento,
    p_minimo: p.minimo_assentos,
    p_volume_a_partir: p.volume_a_partir,
    p_volume_desconto: p.volume_desconto,
    p_ativo: p.ativo,
  });

/** Valor do mês, igual à regra do banco: máximo(assentos, mínimo) × preço da faixa − desconto da conta */
export function valorEstimado(assentos: number, plano: Pick<Plano, 'preco_assento' | 'minimo_assentos' | 'volume_a_partir' | 'volume_desconto'>, descontoConta = 0) {
  const cobrados = Math.max(assentos, plano.minimo_assentos || 1);
  const vol = plano.volume_a_partir != null && cobrados >= plano.volume_a_partir ? plano.volume_desconto || 0 : 0;
  const faixa = Math.round(plano.preco_assento * (1 - vol / 100) * 100) / 100;
  return { cobrados, faixa, valor: Math.round(cobrados * faixa * (1 - descontoConta / 100) * 100) / 100 };
}

/** Login do administrador do cliente com senha provisória (função de servidor cadastrar-conta) */
export type OperacaoLogin = 'senha' | 'link' | 'bloquear' | 'desbloquear' | 'email';

export const criarLoginAdmin = (colaboradorId: string) => operarLoginAdmin(colaboradorId, 'senha') as Promise<{ email: string; senha: string; acao: string }>;

/** 13.4b: senha provisória, link de redefinição, bloquear/desbloquear e trocar e-mail (função de servidor) */
export async function operarLoginAdmin(colaboradorId: string, operacao: OperacaoLogin, email?: string): Promise<{ email: string; senha?: string; acao: string }> {
  if (!supabase) throw new DbError('Sem conexão com o banco.', 'validacao');
  const { data, error } = await supabase.functions.invoke('cadastrar-conta', { body: { acao: 'admin_conta', colaborador_id: colaboradorId, operacao, email } });
  if (error) {
    let msg = error.message;
    try {
      const corpo = await (error as { context?: Response }).context?.json();
      if (corpo?.erro) msg = corpo.erro;
    } catch {
      // sem corpo legível: fica a mensagem padrão
    }
    // "Failed to send": o pedido nem chegou (rede), não é sinal de função ausente
    if (/Failed to send/i.test(msg)) msg = 'Não foi possível falar com o servidor. Confira a conexão e tente de novo.';
    else if (/not found|404/i.test(msg)) msg = 'A função de servidor cadastrar-conta ainda não foi publicada.';
    throw new DbError(msg, 'validacao');
  }
  return data as { email: string; senha?: string; acao: string };
}

/** Texto do limite: "3 de 10" ou "3 · ilimitado" */
export const usoDoLimite = (uso: number, limite: number | null) =>
  limite == null ? `${uso.toLocaleString('pt-BR')} · ilimitado` : `${uso.toLocaleString('pt-BR')} de ${limite.toLocaleString('pt-BR')}`;

export interface AvisoConta {
  tom: 'info' | 'atencao' | 'problema';
  texto: string;
  /** o responsável pela conta ganha o atalho para Minha assinatura */
  assinatura?: boolean;
}

/**
 * Faixa no topo conforme a situação da conta (null = nada a avisar). 13.5: prazos do teste
 * (3 dias, amanhã, hoje) e atraso só para o responsável pela conta; só leitura e suspensão
 * para todos, porque mudam o que cada um consegue fazer.
 */
export function avisoDaConta(c: MinhaConta | null): AvisoConta | null {
  if (!c) return null;
  const resp = !!c.souResponsavel;
  if (c.situacao === 'suspensa')
    return { tom: 'problema', texto: `Conta suspensa${c.motivo ? `: ${c.motivo}` : ''}. Fale com o suporte do Nexus para reativar.` };
  if (c.situacao === 'cancelada') return { tom: 'problema', texto: 'Conta cancelada. Fale com o suporte do Nexus.' };
  if (c.situacao === 'teste_vencido')
    return resp
      ? { tom: 'atencao', texto: 'O teste grátis terminou: o sistema está só para leitura. Assine para voltar a gravar.', assinatura: true }
      : { tom: 'atencao', texto: 'O teste grátis terminou: o sistema está só para leitura até o responsável pela conta assinar.' };
  if (c.situacao === 'atraso_so_leitura')
    return resp
      ? { tom: 'problema', texto: `O pagamento está atrasado há ${c.diasAtraso ?? 8} dias: o sistema está só para leitura. Regularize para voltar a gravar.`, assinatura: true }
      : { tom: 'atencao', texto: 'A assinatura está com o pagamento atrasado: o sistema está só para leitura até o responsável pela conta regularizar.' };
  if (!resp) return null;
  if (c.situacao === 'em_atraso') {
    const resta = Math.max(7 - (c.diasAtraso ?? 0), 0);
    return {
      tom: 'atencao',
      texto: `O pagamento venceu há ${c.diasAtraso ?? 1} ${c.diasAtraso === 1 ? 'dia' : 'dias'}. ${resta > 0 ? `Em ${resta} ${resta === 1 ? 'dia' : 'dias'}` : 'Amanhã'} o sistema fica só para leitura.`,
      assinatura: true,
    };
  }
  if (c.situacao === 'teste' && c.diasRestantes != null && c.diasRestantes <= 3) {
    const quando = c.diasRestantes <= 0 ? 'termina hoje' : c.diasRestantes === 1 ? 'termina amanhã' : `termina em ${c.diasRestantes} dias`;
    return { tom: c.diasRestantes <= 1 ? 'atencao' : 'info', texto: `Seu teste grátis ${quando}. Depois disso o sistema fica só para leitura até a assinatura.`, assinatura: true };
  }
  return null;
}

/** 13.4b: incluir ou tirar da administração da conta (a conta nunca fica sem) */
export const definirAdminContaPlataforma = (colaboradorId: string, admin: boolean) =>
  chamar<void>('plataforma_definir_admin_conta', { p_colaborador: colaboradorId, p_admin: admin });

/** 13.4b: contas com o mesmo domínio (pelo e-mail) ou CNPJ, para avisar antes de criar */
export const contasParecidas = async (email: string, cnpj?: string) =>
  (await chamar<ContaParecida[]>('plataforma_contas_parecidas', { p_email: email.trim(), p_cnpj: ou(cnpj) })) || [];

/** 13.4b: empresas que o login da plataforma ainda opera (deve ficar sem nenhuma) */
export async function empresasDoLoginPlataforma(): Promise<{ empresa_id: string; empresa_nome: string; conta_id: string; outro_admin: boolean }[]> {
  if (!supabase) return [];
  const { data, error } = await (supabase.rpc as unknown as Rpc)('plataforma_minhas_empresas');
  return error || !Array.isArray(data) ? [] : (data as { empresa_id: string; empresa_nome: string; conta_id: string; outro_admin: boolean }[]);
}

export const sairDaEmpresa = (empresaId: string) => chamar<void>('plataforma_sair_da_empresa', { p_empresa: empresaId });

/** Domínio sugerido pelo e-mail (provedores públicos não contam); igual à regra do banco */
const PROVEDORES_PUBLICOS = new Set([
  'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.com.br', 'outlook.com', 'outlook.com.br', 'live.com', 'live.com.br', 'msn.com',
  'yahoo.com', 'yahoo.com.br', 'ymail.com', 'rocketmail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'uol.com.br', 'bol.com.br',
  'terra.com.br', 'ig.com.br', 'globo.com', 'globomail.com', 'r7.com', 'zipmail.com.br', 'oi.com.br', 'proton.me', 'protonmail.com',
  'gmx.com', 'gmx.net', 'mail.com', 'yandex.com', 'zoho.com', 'tutanota.com',
]);
export function dominioSugerido(email?: string): string {
  const d = (email || '').trim().toLowerCase().split('@')[1] || '';
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) && !PROVEDORES_PUBLICOS.has(d) ? d : '';
}

/** "2026-12-03" → "03/12/2026" */
const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : iso);

/** Texto da trilha da plataforma */
export function textoEvento(acao: string, d: Record<string, unknown>): string {
  const s = (k: string) => (d[k] == null ? '' : String(d[k]));
  switch (acao) {
    case 'conta_criada': return `Conta criada (${s('origem') === 'site' ? 'pelo site' : 'pelo painel'})`;
    case 'empresa_criada': return `Empresa criada: ${s('nome')}`;
    case 'empresa_desativada': return `Empresa desativada: ${s('nome')}${d.motivo ? ` (${s('motivo')})` : ''}`;
    case 'empresa_reativada': return `Empresa reativada: ${s('nome')}`;
    case 'empresa_separada': return `Empresa separada em conta própria: ${s('nome')} (${s('nova_conta')})${d.motivo ? ` · ${s('motivo')}` : ''}`;
    case 'conta_de_separacao': return `Conta criada ao separar ${s('empresa')} de ${s('nome_origem')}${d.motivo ? ` · ${s('motivo')}` : ''}`;
    case 'plano_mudou': return `Plano: ${s('de')} → ${s('para')}`;
    case 'situacao_mudou': return `Situação: ${s('de')} → ${s('para')}${s('motivo') ? ` (${s('motivo')})` : ''}`;
    case 'teste_prorrogado': return `Teste prorrogado até ${s('ate')}`;
    case 'admin_conta_incluido': return `Administrador da conta incluído: ${s('email')}`;
    case 'admin_conta_removido': return `Administrador da conta retirado: ${s('email')}`;
    case 'login_criado': return `Login criado: ${s('email')}`;
    case 'senha_provisoria': return `Nova senha provisória: ${s('email')}`;
    case 'link_senha_enviado': return `Link de senha enviado: ${s('email')}`;
    case 'login_bloqueado': return `Login bloqueado: ${s('email')}`;
    case 'login_desbloqueado': return `Login desbloqueado: ${s('email')}`;
    case 'email_trocado': return `E-mail trocado: ${s('de')} → ${s('para')}`;
    case 'admin_empresa_definido': return `Administrador definido na empresa ${s('empresa')}: ${s('nome')}`;
    case 'plataforma_saiu_da_empresa': return `Login da plataforma saiu da empresa ${s('empresa')}`;
    case 'pagamento_registrado': {
      const forma = ROTULO_FORMA[s('forma') as FormaPagamento] || s('forma');
      const valor = Number(d.valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      return `Pagamento registrado: ${valor} (${forma}), de ${dataBr(s('de'))} até ${dataBr(s('ate'))}${s('origem') === 'asaas' ? ' · Asaas' : ''}`;
    }
    case 'desconto_mudou': return `Desconto: ${s('de') || '0'}% → ${s('para')}%`;
    case 'pedido_assinar': return 'Pedido do cliente: quero assinar';
    case 'pedido_cancelar': return `Pedido do cliente: cancelamento${s('observacao') ? ` (${s('observacao')})` : ''}`;
    case 'pedido_trocar_plano': return `Pedido do cliente: trocar de plano (${s('de')} → ${s('para')})`;
    case 'pedido_atendido': return `Pedido atendido: ${s('tipo') === 'cancelar' ? 'cancelamento' : s('tipo') === 'trocar_plano' ? 'troca de plano' : 'assinatura'}`;
    default: return acao;
  }
}
/** Correção 13.4b: administradores dentro de cada empresa da conta */
export interface AdminDaEmpresa {
  colaborador_id: string;
  nome: string;
  email: string;
  tem_login: boolean;
  /** Acessa pela conta (login de outra empresa): as ações de login ficam na empresa de origem */
  perfil_acesso: boolean;
  ultimo_acesso: string | null;
  bloqueado: boolean;
  /** Responsável pela conta (conta_admins) */
  responsavel: boolean;
}
export interface EmpresaDaFicha {
  id: string;
  nome: string;
  situacao: string;
  criada_em: string;
  usuarios: number;
  ativos: number;
  /** 13.5: pessoas gerenciadas da empresa */
  assentos: number;
  administradores: AdminDaEmpresa[];
  /** 07/12: empresa principal da conta (gerencia as outras) */
  principal?: boolean;
}

export interface Candidato {
  colaborador_id: string;
  nome: string;
  email: string;
  empresa_nome: string;
  desta_empresa: boolean;
  tem_login: boolean;
}
export const candidatosEmpresa = async (empresaId: string) =>
  (await chamar<Candidato[]>('plataforma_candidatos_empresa', { p_empresa: empresaId })) || [];

/** Escolher quem assume a empresa: alguém da conta ou pessoa nova (vira Administrador da T.I. nela) */
export const assumirEmpresa = (empresaId: string, quem: { colaboradorId?: string; nome?: string; email?: string }) =>
  chamar<{ colaborador_id: string; precisa_login: boolean }>('plataforma_assumir_empresa', {
    p_empresa: empresaId,
    p_colaborador: quem.colaboradorId || null,
    p_nome: ou(quem.nome),
    p_email: ou(quem.email),
  });