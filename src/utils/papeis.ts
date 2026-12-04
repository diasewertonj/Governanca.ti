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

/** Quem gerencia as empresas da conta (antes: "administrador da conta") */
export const RESPONSAVEL_CONTA = 'Responsável pela conta';
