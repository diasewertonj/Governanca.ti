/**
 * Fase 13.4 · Painel da plataforma (só o dono) e situação da conta do usuário.
 * Tudo passa por funções do banco (plataforma_*), que conferem plataforma_admins; o painel
 * mostra números e o cadastro das contas, nunca os dados internos dos clientes.
 */
import { supabase } from './supabase.ts';
import { DbError } from './supabaseDb.ts';

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function chamar<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new DbError('Sem conexão com o banco.', 'validacao');
  const { data, error } = await (supabase.rpc as unknown as Rpc)(fn, args);
  if (error) throw new DbError(error.message, error.code);
  return data as T;
}

export type SituacaoConta = 'teste' | 'teste_vencido' | 'ativa' | 'suspensa' | 'cancelada';

export const ROTULO_SITUACAO: Record<SituacaoConta, string> = {
  teste: 'Em teste',
  teste_vencido: 'Teste vencido',
  ativa: 'Ativa',
  suspensa: 'Suspensa',
  cancelada: 'Cancelada',
};

export const SELO_SITUACAO: Record<SituacaoConta, string> = {
  teste: 'selo-info',
  teste_vencido: 'selo-atencao',
  ativa: 'selo-ok',
  suspensa: 'selo-problema',
  cancelada: 'selo-neutro',
};

/** Situação da conta do próprio login (aviso de teste, só leitura ou suspensão) */
export interface MinhaConta {
  contaId: string;
  contaNome: string;
  planoNome: string;
  situacao: SituacaoConta;
  testeAte?: string;
  diasRestantes?: number;
  motivo?: string;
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
  };
  return {
    contaId: c.conta_id,
    contaNome: c.conta_nome,
    planoNome: c.plano_nome || '',
    situacao: c.situacao,
    testeAte: c.teste_ate || undefined,
    diasRestantes: c.dias_restantes ?? undefined,
    motivo: c.motivo || undefined,
  };
}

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
  empresas: number;
  usuarios: number;
  ativos: number;
  contatos_pendentes: number;
  ultimos_cadastros: { id: string; nome: string; origem: string; situacao: SituacaoConta; criada_em: string }[];
  vencendo: { id: string; nome: string; teste_ate: string }[];
}

export const resumoPlataforma = () => chamar<ResumoPlataforma>('plataforma_resumo');

export interface ContaPlataforma {
  id: string;
  nome: string;
  plano: string;
  plano_nome: string | null;
  situacao: SituacaoConta;
  teste_ate: string | null;
  motivo: string | null;
  origem: 'interno' | 'painel' | 'site';
  responsavel: string | null;
  email: string | null;
  criada_em: string;
  ultimo_acesso: string | null;
  empresas: number;
  usuarios: number;
  ativos: number;
  limite_empresas: number | null;
  limite_usuarios: number | null;
  limite_ativos: number | null;
}

export const listarContas = async () =>
  ((await chamar<ContaPlataforma[]>('plataforma_contas')) || []).map((c) => ({
    ...c,
    empresas: Number(c.empresas) || 0,
    usuarios: Number(c.usuarios) || 0,
    ativos: Number(c.ativos) || 0,
  }));

export interface FichaConta {
  id: string;
  nome: string;
  plano: string;
  plano_nome: string | null;
  preco_mensal: number | null;
  situacao: string;
  situacao_efetiva: SituacaoConta;
  teste_ate: string | null;
  motivo: string | null;
  origem: 'interno' | 'painel' | 'site';
  responsavel: string | null;
  email: string | null;
  telefone: string | null;
  cnpj: string | null;
  anotacoes: string | null;
  criada_em: string;
  limite_empresas: number | null;
  limite_usuarios: number | null;
  limite_ativos: number | null;
  uso_empresas: number;
  uso_usuarios: number;
  uso_ativos: number;
  empresas: { id: string; nome: string; situacao: string; criada_em: string; usuarios: number; ativos: number }[];
  administradores: {
    colaborador_id: string;
    nome: string;
    email: string;
    empresa_id: string;
    tem_login: boolean;
    ultimo_acesso: string | null;
    admin_conta: boolean;
  }[];
}

export const fichaConta = (id: string) => chamar<FichaConta>('plataforma_conta', { p_conta: id });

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
  d: { nome: string; responsavel?: string; email?: string; telefone?: string; cnpj?: string; anotacoes?: string }
) =>
  chamar<void>('plataforma_salvar_conta', {
    p_conta: conta,
    p_nome: d.nome.trim(),
    p_responsavel: ou(d.responsavel),
    p_email: ou(d.email),
    p_telefone: ou(d.telefone),
    p_cnpj: ou(d.cnpj),
    p_anotacoes: ou(d.anotacoes),
  });

export interface Plano {
  id: string;
  nome: string;
  preco_mensal: number;
  limite_empresas: number | null;
  limite_usuarios: number | null;
  limite_ativos: number | null;
  ativo: boolean;
  ordem: number;
}

export async function listarPlanos(): Promise<Plano[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('planos' as never).select('*').order('ordem');
  if (error) throw new DbError(error.message, error.code);
  return ((data as unknown as Plano[]) || []).map((p) => ({ ...p, preco_mensal: Number(p.preco_mensal) || 0 }));
}

export const salvarPlano = (p: Omit<Plano, 'id' | 'ordem'> & { id?: string }) =>
  chamar<string>('plataforma_salvar_plano', {
    p_id: p.id || null,
    p_nome: p.nome.trim(),
    p_preco: p.preco_mensal,
    p_empresas: p.limite_empresas,
    p_usuarios: p.limite_usuarios,
    p_ativos: p.limite_ativos,
    p_ativo: p.ativo,
  });

/** Login do administrador do cliente com senha provisória (função de servidor cadastrar-conta) */
export async function criarLoginAdmin(colaboradorId: string): Promise<{ email: string; senha: string; acao: string }> {
  if (!supabase) throw new DbError('Sem conexão com o banco.', 'validacao');
  const { data, error } = await supabase.functions.invoke('cadastrar-conta', { body: { acao: 'admin_conta', colaborador_id: colaboradorId } });
  if (error) {
    let msg = error.message;
    try {
      const corpo = await (error as { context?: Response }).context?.json();
      if (corpo?.erro) msg = corpo.erro;
    } catch {
      // sem corpo legível: fica a mensagem padrão
    }
    if (/Failed to send|not found|404/i.test(msg)) msg = 'A função de servidor cadastrar-conta ainda não foi publicada.';
    throw new DbError(msg, 'validacao');
  }
  return data as { email: string; senha: string; acao: string };
}

/** Texto do limite: "3 de 10" ou "3 · ilimitado" */
export const usoDoLimite = (uso: number, limite: number | null) =>
  limite == null ? `${uso.toLocaleString('pt-BR')} · ilimitado` : `${uso.toLocaleString('pt-BR')} de ${limite.toLocaleString('pt-BR')}`;

/** Aviso para o usuário conforme a situação da conta (null = nada a avisar) */
export function avisoDaConta(c: MinhaConta | null): { tom: 'info' | 'atencao' | 'problema'; texto: string } | null {
  if (!c) return null;
  if (c.situacao === 'suspensa')
    return { tom: 'problema', texto: `Conta suspensa${c.motivo ? `: ${c.motivo}` : ''}. Fale com o suporte do Nexus para reativar.` };
  if (c.situacao === 'cancelada') return { tom: 'problema', texto: 'Conta cancelada. Fale com o suporte do Nexus.' };
  if (c.situacao === 'teste_vencido')
    return { tom: 'atencao', texto: 'O teste grátis terminou: o sistema está só para leitura. Fale com o suporte do Nexus para assinar um plano.' };
  if (c.situacao === 'teste' && c.diasRestantes != null && c.diasRestantes <= 7) {
    const quando = c.diasRestantes <= 0 ? 'termina hoje' : c.diasRestantes === 1 ? 'termina amanhã' : `termina em ${c.diasRestantes} dias`;
    return { tom: 'info', texto: `Seu teste grátis ${quando}. Para continuar gravando depois, fale com o suporte do Nexus.` };
  }
  return null;
}
