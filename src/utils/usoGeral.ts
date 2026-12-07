/**
 * 07/12 · Equipamento de uso geral (infraestrutura e salas): fica num local, não com uma pessoa.
 * Ex.: switch, roteador, impressora, projetor, TV e caixa de som da sala de reunião.
 */
import type { Asset, Unidade } from '../types/index.ts';

type ComSituacao = Pick<Asset, 'status' | 'usoGeral'>;

/** Situação em palavras: no uso geral "em uso" é "em operação" e "disponível" é "guardado" */
export const rotuloSituacao = (a: ComSituacao): string => {
  if (a.status === 'descartado') return 'Baixado';
  if (a.status === 'manutencao') return 'Em manutenção';
  if (a.status === 'em_uso') return a.usoGeral ? 'Em operação' : 'Em uso';
  return a.usoGeral ? 'Guardado' : 'Disponível';
};

/** Onde fica: "Sala de reunião 2 · Matriz" (o local e, se houver, a unidade) */
export const ondeFica = (a: Pick<Asset, 'localizacaoFisica' | 'unidadeId'>, unidades: Pick<Unidade, 'id' | 'nome'>[]): string =>
  [a.localizacaoFisica?.trim(), unidades.find((u) => u.id === a.unidadeId)?.nome].filter(Boolean).join(' · ');

export interface GrupoLocal<T> {
  chave: string;
  local: string;
  unidade?: string;
  itens: T[];
  emManutencao: number;
}

/** Visão "por local": um grupo por local + unidade, do que tem mais itens para o que tem menos */
export function agruparPorLocal<T extends Pick<Asset, 'localizacaoFisica' | 'unidadeId' | 'status' | 'tag'>>(
  ativos: T[],
  unidades: Pick<Unidade, 'id' | 'nome'>[]
): GrupoLocal<T>[] {
  const grupos = new Map<string, GrupoLocal<T>>();
  for (const a of ativos) {
    const local = a.localizacaoFisica?.trim() || 'Sem local';
    const chave = `${local.toLowerCase()}|${a.unidadeId || ''}`;
    const g = grupos.get(chave) ?? { chave, local, unidade: unidades.find((u) => u.id === a.unidadeId)?.nome, itens: [], emManutencao: 0 };
    g.itens.push(a);
    if (a.status === 'manutencao') g.emManutencao++;
    grupos.set(chave, g);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, itens: [...g.itens].sort((x, y) => x.tag.localeCompare(y.tag, 'pt-BR', { numeric: true })) }))
    .sort((x, y) => y.itens.length - x.itens.length || x.local.localeCompare(y.local, 'pt-BR'));
}
