// 22/12 (achado 14): "Meu perfil" do novo colaborador só mostrava as licenças (Microsoft 365);
// faltavam as contas criadas no checklist (Google, Slack...), os grupos de e-mail e os
// acessórios entregues (suporte do notebook, mouse...). Tudo vem do inventário da pessoa.
import type { ColaboradorRecurso, SoftwareLicense } from '../types/index.ts';
import { normalizarNome } from './admissao.ts';

export interface AcessoDaPessoa {
  id: string;
  nome: string;
  /** login/e-mail da conta, grupo ou fornecedor da licença */
  detalhe?: string;
  tipo: 'licenca' | 'conta' | 'grupo_email';
}

/**
 * Contas e licenças ativas da pessoa, sem repetir: a conta "Microsoft 365" e a licença
 * "Microsoft 365 Business Standard" viram uma linha só (a da licença, com o login da conta).
 */
export function acessosDaPessoa(
  pessoaId: string,
  licencas: Pick<SoftwareLicense, 'id' | 'nome' | 'fornecedor' | 'colaboradoresIds'>[],
  recursos: Pick<ColaboradorRecurso, 'id' | 'colaboradorId' | 'tipo' | 'nome' | 'identificador' | 'status'>[]
): AcessoDaPessoa[] {
  const minhas = licencas.filter((l) => l.colaboradoresIds.includes(pessoaId));
  const contas = recursos.filter((r) => r.colaboradorId === pessoaId && r.status === 'ativo' && r.tipo !== 'acessorio');
  const contaDaLicenca = (nomeLic: string) => {
    const n = normalizarNome(nomeLic);
    return contas.find((c) => c.tipo === 'conta' && (normalizarNome(c.nome) === n || n.startsWith(`${normalizarNome(c.nome)} `)));
  };
  const usadas = new Set<string>();
  const saida: AcessoDaPessoa[] = minhas.map((l) => {
    const c = contaDaLicenca(l.nome);
    if (c) usadas.add(c.id);
    return { id: l.id, nome: l.nome, detalhe: c?.identificador || l.fornecedor || undefined, tipo: 'licenca' };
  });
  for (const c of contas) {
    if (usadas.has(c.id)) continue;
    saida.push({ id: c.id, nome: c.nome, detalhe: c.identificador || undefined, tipo: c.tipo === 'grupo_email' ? 'grupo_email' : 'conta' });
  }
  return saida.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Acessórios entregues à pessoa (sem patrimônio próprio: suporte, mouse, fone...) */
export const acessoriosDaPessoa = <T extends Pick<ColaboradorRecurso, 'colaboradorId' | 'tipo' | 'status'>>(pessoaId: string, recursos: T[]) =>
  recursos.filter((r) => r.colaboradorId === pessoaId && r.status === 'ativo' && r.tipo === 'acessorio');
