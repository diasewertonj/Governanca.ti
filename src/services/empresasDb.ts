/**
 * Fase 13.2 · Várias empresas na tela: seletor, empresas da conta e acesso a outras empresas.
 * Tudo passa por funções do banco (trocar_empresa, criar_empresa, conceder_acesso...), que
 * conferem vínculo e permissão; o app só mostra e chama.
 */
import { supabase } from './supabase.ts';
import { fixarEmpresaDaTela } from './empresaDaTela.ts';
import { DbError } from './supabaseDb.ts';
import type { UserRole } from '../types/index.ts';
import { agruparEquipe, type AcessosDaPessoaNaConta, type LinhaEquipe } from '../utils/equipe.ts';

export interface EmpresaDoLogin {
  id: string;
  nome: string;
  papel: UserRole;
  atual: boolean;
  /** 07/12: a empresa que gerencia as outras da conta */
  principal?: boolean;
}

export interface EmpresaDaConta {
  id: string;
  nome: string;
  razaoSocial: string;
  cnpj: string;
  logoUrl?: string;
  ativa: boolean;
  criadaEm: string;
  pessoas: number;
  acessos: number;
  tenhoAcesso: boolean;
  atual: boolean;
  principal?: boolean;
}

export interface AcessoEmpresa {
  empresaId: string;
  empresaNome: string;
  papel: UserRole;
  /** Empresa do próprio cadastro da pessoa (não se remove por aqui) */
  propria: boolean;
}

export interface NovaEmpresa {
  nome: string;
  cnpj?: string;
  logoUrl?: string;
  razaoSocial?: string;
  endereco?: string;
  cidadeUF?: string;
  cep?: string;
}

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

/** Antes do SQL da 13.2 as funções não existem: some o recurso em vez de dar erro */
const funcaoAusente = (e: { message: string; code?: string }) => /PGRST202|42883|Could not find the function/i.test(`${e.code} ${e.message}`);

async function chamar<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new DbError('Sem conexão com o banco.', 'validacao');
  const { data, error } = await (supabase.rpc as unknown as Rpc)(fn, args);
  if (error) throw new DbError(error.message, error.code);
  return data as T;
}

/** Empresas ativas a que o login tem acesso (o seletor aparece com 2 ou mais) */
/** 07/12: ids das empresas principais das contas do login (o dono da plataforma recebe todas) */
export async function idsPrincipais(): Promise<Set<string>> {
  if (!supabase) return new Set();
  const { data, error } = await (supabase.rpc as unknown as Rpc)('empresas_principais');
  if (error) {
    if (!funcaoAusente(error)) console.warn('Empresas principais não lidas:', error.message);
    return new Set();
  }
  return new Set(((data as { empresa_id: string }[]) || []).map((l) => l.empresa_id));
}

export async function minhasEmpresas(): Promise<EmpresaDoLogin[]> {
  if (!supabase) return [];
  const [{ data, error }, principais] = await Promise.all([(supabase.rpc as unknown as Rpc)('minhas_empresas'), idsPrincipais()]);
  if (error) {
    if (!funcaoAusente(error)) console.warn('Empresas do login não lidas:', error.message);
    return [];
  }
  const lista = (data as { id: string; nome: string; papel: UserRole; atual: boolean }[]) || [];
  // A5-02: a primeira leitura diz qual empresa esta aba mostra; releituras conferem
  fixarEmpresaDaTela(lista.find((e) => e.atual)?.id);
  return lista.map((e) => ({ ...e, principal: principais.has(e.id) }));
}

/** Administrador da conta (vê Administração › Empresas e concede acesso a outras empresas) */
export async function souAdminConta(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await (supabase.rpc as unknown as Rpc)('sou_admin_conta');
  return !error && data === true;
}

export const trocarEmpresaDb = (empresaId: string) => chamar<string>('trocar_empresa', { p_empresa: empresaId });

export async function listarEmpresasConta(): Promise<EmpresaDaConta[]> {
  const principais = idsPrincipais();
  const linhas = await chamar<
    {
      id: string;
      nome: string;
      razao_social: string | null;
      cnpj: string | null;
      logo_url: string | null;
      situacao: string;
      criada_em: string;
      pessoas: number;
      acessos: number;
      tenho_acesso: boolean;
      atual: boolean;
    }[]
  >('listar_empresas_conta');
  const marcadas = await principais;
  return (linhas || []).map((e) => ({
    id: e.id,
    nome: e.nome,
    razaoSocial: e.razao_social || '',
    cnpj: e.cnpj || '',
    logoUrl: e.logo_url || undefined,
    ativa: e.situacao === 'ativa',
    criadaEm: e.criada_em,
    pessoas: Number(e.pessoas) || 0,
    acessos: Number(e.acessos) || 0,
    tenhoAcesso: e.tenho_acesso,
    atual: e.atual,
    principal: marcadas.has(e.id),
  }));
}

export const criarEmpresaDb = (e: NovaEmpresa) =>
  chamar<string>('criar_empresa', {
    p_nome: e.nome.trim(),
    p_cnpj: e.cnpj?.trim() || null,
    p_logo: e.logoUrl || null,
    p_razao_social: e.razaoSocial?.trim() || null,
    p_endereco: e.endereco?.trim() || null,
    p_cidade_uf: e.cidadeUF?.trim() || null,
    p_cep: e.cep?.trim() || null,
  });

export const editarEmpresaDb = (id: string, e: Pick<NovaEmpresa, 'nome' | 'cnpj' | 'logoUrl'>) =>
  chamar<void>('editar_empresa', { p_empresa: id, p_nome: e.nome.trim(), p_cnpj: e.cnpj?.trim() || null, p_logo: e.logoUrl || null });

export const definirSituacaoEmpresaDb = (id: string, ativa: boolean) =>
  chamar<void>('definir_situacao_empresa', { p_empresa: id, p_ativa: ativa });

export async function acessosDaPessoa(colaboradorId: string): Promise<AcessoEmpresa[]> {
  const linhas = await chamar<{ empresa_id: string; empresa_nome: string; papel: UserRole; propria: boolean }[]>('acessos_da_pessoa', {
    p_colaborador: colaboradorId,
  });
  return (linhas || []).map((a) => ({ empresaId: a.empresa_id, empresaNome: a.empresa_nome, papel: a.papel, propria: a.propria }));
}

/** 08/12: marcas e permissões de cada usuário da empresa atual (dono, prestador, quantas empresas) */
export interface UsuarioDaEmpresa {
  ehDono: boolean;
  /** Empresa de origem de quem entra como prestador */
  origem?: string;
  empresas: number;
  podeAlterar: boolean;
  /** Por que não dá para gerar senha provisória (vazio = pode) */
  motivoSenha?: string;
}

export async function usuariosDaEmpresa(): Promise<Record<string, UsuarioDaEmpresa>> {
  if (!supabase) return {};
  const { data, error } = await supabase.rpc('usuarios_da_empresa');
  // Antes do SQL (ou sem permissão): sem marcas; o banco continua barrando o que não pode
  if (error || !data) return {};
  const linhas = data as { colaborador_id: string; eh_dono: boolean; origem: string | null; empresas: number; pode_alterar: boolean; motivo_senha: string | null }[];
  return Object.fromEntries(
    linhas.map((l) => [
      l.colaborador_id,
      { ehDono: l.eh_dono, origem: l.origem || undefined, empresas: l.empresas || 0, podeAlterar: l.pode_alterar, motivoSenha: l.motivo_senha || undefined },
    ])
  );
}

export const concederAcessoDb = (colaboradorId: string, empresaId: string, papel: UserRole) =>
  chamar<void>('conceder_acesso', { p_colaborador: colaboradorId, p_empresa: empresaId, p_papel: papel });

export const removerAcessoDb = (colaboradorId: string, empresaId: string) =>
  chamar<void>('remover_acesso', { p_colaborador: colaboradorId, p_empresa: empresaId });

/** 13.3 · Acessos de cada pessoa da empresa atual às empresas da conta, agrupados por pessoa */
export async function equipeDaConta(): Promise<Map<string, AcessosDaPessoaNaConta>> {
  return agruparEquipe((await chamar<LinhaEquipe[]>('equipe_da_conta')) || []);
}

export const definirAdminContaDb = (colaboradorId: string, admin: boolean) =>
  chamar<void>('definir_admin_conta', { p_colaborador: colaboradorId, p_admin: admin });
