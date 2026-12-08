// =============================================================================
// Nomes dos papéis: fonte única (menu do perfil, Pessoas e acessos, ficha,
// chamados, processos e acesso a outras empresas usam estes nomes).
// =============================================================================
import type { UserRole } from '../types/index.ts';

export const ROTULO_PAPEL: Record<UserRole, string> = {
  ti_admin: 'Administrador da T.I.',
  ti_suporte: 'Suporte da T.I.',
  rh: 'Recursos Humanos (RH)',
  compras: 'Compras',
  colaborador: 'Colaborador',
};

/** O que cada papel vê e faz (Pessoas e acessos › Acesso e perfis) */
export const DESCRICAO_PAPEL: Record<UserRole, string> = {
  ti_admin: 'Tudo: inventário, chamados, custos, configurações e Pessoas e acessos.',
  ti_suporte: 'Chamados, inventário, entregas e devoluções, termos e admissões.',
  rh: 'Admissões, desligamentos e colaboradores.',
  compras: 'Pedidos de compra, fornecedores, gastos e notas fiscais (consulta), planejamento e relatórios.',
  colaborador: 'Só os próprios equipamentos e chamados.',
};

export const PAPEIS: UserRole[] = ['ti_admin', 'ti_suporte', 'rh', 'compras', 'colaborador'];

/**
 * 08/12: hierarquia (igual ao banco, nivel_papel): dono 5 > administrador 4 > suporte 3 > compras/RH 2 > colaborador 1.
 * Só se muda o perfil, a senha ou a situação de quem está abaixo; só o dono dá um perfil igual ou acima do seu.
 */
export const NIVEL_PAPEL: Record<UserRole, number> = { ti_admin: 4, ti_suporte: 3, compras: 2, rh: 2, colaborador: 1 };
export const NIVEL_DONO = 5;
/** Perfis que quem tem este nível pode dar (o atual da pessoa sempre aparece) */
export const papeisQueDou = (meuNivel: number, atual?: UserRole) =>
  PAPEIS.filter((p) => NIVEL_PAPEL[p] < meuNivel || p === atual);

/** Quem gerencia as empresas da conta (antes: "administrador da conta") */
export const RESPONSAVEL_CONTA = 'Responsável pela conta';

/** Seção 64: nome curto da empresa de origem no selo ("DUNKER SOLUCOES LTDA" → "Dunker"); o completo vai no title */
export const nomeCurtoEmpresa = (nome?: string) => {
  const primeira = (nome || '').trim().split(/\s+/)[0] || '';
  return primeira ? primeira.charAt(0).toUpperCase() + primeira.slice(1).toLowerCase() : '';
};
