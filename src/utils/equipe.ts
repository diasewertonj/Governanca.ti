/**
 * 13.3 · Equipe e acessos: regras da tela, sem banco (testadas em equipe.test.ts).
 */
import type { Employee, UserRole } from '../types/index.ts';

export interface AcessoNaConta {
  empresaId: string;
  empresaNome: string;
  papel: UserRole;
  /** Empresa do próprio cadastro da pessoa */
  propria: boolean;
}

export interface AcessosDaPessoaNaConta {
  adminConta: boolean;
  acessos: AcessoNaConta[];
}

/** Linha de equipe_da_conta() */
export interface LinhaEquipe {
  colaborador_id: string;
  empresa_id: string;
  empresa_nome: string;
  papel: UserRole;
  propria: boolean;
  admin_conta: boolean;
}

/** Agrupa por pessoa; a empresa do próprio cadastro vem primeiro, depois as outras por nome */
export function agruparEquipe(linhas: LinhaEquipe[]): Map<string, AcessosDaPessoaNaConta> {
  const mapa = new Map<string, AcessosDaPessoaNaConta>();
  for (const l of linhas) {
    const p = mapa.get(l.colaborador_id) || { adminConta: false, acessos: [] };
    p.adminConta = p.adminConta || l.admin_conta;
    p.acessos.push({
      empresaId: l.empresa_id,
      empresaNome: l.empresa_nome,
      papel: l.papel,
      propria: l.propria,
    });
    mapa.set(l.colaborador_id, p);
  }
  for (const p of mapa.values()) p.acessos.sort((a, b) => Number(b.propria) - Number(a.propria) || a.empresaNome.localeCompare(b.empresaNome, 'pt-BR'));
  return mapa;
}

/** Quem aparece: a equipe de T.I., quem administra a conta e quem tem acesso a outra empresa.
 *  Administradores da conta primeiro, depois por nome. Desligados ficam de fora. */
export function pessoasDaEquipe(employees: Employee[], equipe: Map<string, AcessosDaPessoaNaConta>): Employee[] {
  const admin = (e: Employee) => !!equipe.get(e.id)?.adminConta;
  return employees
    .filter((e) => e.status !== 'desligado')
    .filter((e) => e.role === 'ti_admin' || e.role === 'ti_suporte' || admin(e) || !!equipe.get(e.id)?.acessos.some((a) => !a.propria))
    .sort((a, b) => Number(admin(b)) - Number(admin(a)) || a.nome.localeCompare(b.nome, 'pt-BR'));
}
