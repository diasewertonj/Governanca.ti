// Lote 1 · Frente A — base oficial de pessoas (decisão do dono, 18/12/2026).
// Pessoa da base = pessoa ativa cadastrada, com ou sem login. Desligada fica só no
// histórico: fora de contadores e de assentos. Usuário externo e o perfil de acesso
// pela conta (matrícula EXT-, a mesma pessoa de outra empresa) também ficam fora —
// é exatamente o critério de assentos_por_empresa() no banco (Minha conta), para
// Início, Colaboradores, Setores, Custo por pessoa e Minha conta contarem igual.
// Nenhuma tela conta pessoas por conta própria: todas passam por aqui.
import type { Employee } from '../types/index.ts';

export type PessoaContavel = Pick<Employee, 'status' | 'tipoVinculo' | 'matricula'>;

/** A pessoa entra na base oficial (contadores e assentos)? Férias entra; desligada, não. */
export const pessoaDaBase = (p: PessoaContavel): boolean =>
  p.status !== 'desligado' && p.tipoVinculo !== 'externo' && !(p.matricula || '').startsWith('EXT-');

/** Só as pessoas da base oficial, na ordem recebida */
export const pessoasDaBase = <T extends PessoaContavel>(pessoas: T[]): T[] => pessoas.filter(pessoaDaBase);

/** Total da base oficial (o número que toda tela mostra) */
export const totalPessoasDaBase = (pessoas: PessoaContavel[]): number => pessoasDaBase(pessoas).length;
