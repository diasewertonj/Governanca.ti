/**
 * 07/12 · Equipamento de uso geral (infraestrutura e salas): fica num local, não com uma pessoa.
 * Ex.: switch, roteador, impressora, projetor, TV e caixa de som da sala de reunião.
 */
import type { Asset, AssetStatus, Unidade } from '../types/index.ts';

type ComSituacao = Pick<Asset, 'status' | 'usoGeral'>;

/**
 * Nome ÚNICO de cada status de equipamento (todas as utils e exportações).
 * No uso geral, rotuloSituacao troca só duas palavras: "em uso" vira
 * "em operação" e "disponível" vira "em estoque" (o equipamento fica num local).
 */
export const ROTULO_STATUS_ATIVO: Record<AssetStatus, string> = {
  disponivel: 'Disponível',
  em_uso: 'Em uso',
  manutencao: 'Em manutenção',
  descartado: 'Baixado',
};

/** Situação em palavras: no uso geral "em uso" é "em operação" e "disponível" é "em estoque" */
export const rotuloSituacao = (a: ComSituacao): string => {
  if (a.usoGeral && a.status === 'em_uso') return 'Em operação';
  if (a.usoGeral && a.status === 'disponivel') return 'Em estoque';
  return ROTULO_STATUS_ATIVO[a.status];
};

/**
 * Definições rotuladas de "total de equipamentos" (contas diferentes, nomes
 * diferentes — nenhuma tela chama tudo de "total"):
 * vigentes = não baixados e não software; emUso/disponiveis/manutencao são
 * recortes dos vigentes; comValor/semValor recortam pelo valor de compra.
 */
export interface ContagemEquipamentos {
  cadastrados: number;
  vigentes: number;
  baixados: number;
  emUso: number;
  disponiveis: number;
  emManutencao: number;
  usoGeral: number;
  comPessoa: number;
  semValorCompra: number;
}

export const ROTULO_CONTAGEM_EQUIPAMENTOS: Record<keyof ContagemEquipamentos, string> = {
  cadastrados: 'Equipamentos cadastrados (com baixados)',
  vigentes: 'Equipamentos vigentes (sem baixados, sem software)',
  baixados: 'Equipamentos baixados',
  emUso: 'Em uso ou em operação',
  disponiveis: 'Disponíveis ou em estoque',
  emManutencao: 'Em manutenção',
  usoGeral: 'De uso geral (num local)',
  comPessoa: 'Com uma pessoa',
  semValorCompra: 'Vigentes sem valor de compra',
};

/** Equipamento que ainda conta (não baixado, não software) — definição única */
export const equipamentoVigente = (a: Pick<Asset, 'status'> & Partial<Pick<Asset, 'categoria'>>) => a.status !== 'descartado' && a.categoria !== 'software';

export function contagemEquipamentos(
  ativos: (Pick<Asset, 'status'> & Partial<Pick<Asset, 'categoria' | 'usoGeral' | 'custodianteId' | 'fiscal'>>)[]
): ContagemEquipamentos {
  // Software não é equipamento (decisão 6): fora de TODOS os recortes,
  // inclusive cadastrados/baixados — quem chama não precisa pré-filtrar.
  const equipamentos = ativos.filter((a) => a.categoria !== 'software');
  const vigentes = equipamentos.filter(equipamentoVigente);
  return {
    cadastrados: equipamentos.length,
    vigentes: vigentes.length,
    baixados: equipamentos.filter((a) => a.status === 'descartado').length,
    emUso: vigentes.filter((a) => a.status === 'em_uso').length,
    disponiveis: vigentes.filter((a) => a.status === 'disponivel').length,
    emManutencao: vigentes.filter((a) => a.status === 'manutencao').length,
    usoGeral: vigentes.filter((a) => a.usoGeral).length,
    comPessoa: vigentes.filter((a) => a.custodianteId).length,
    semValorCompra: vigentes.filter((a) => !(Number(a.fiscal?.valorCompra) > 0)).length,
  };
}

/** Onde fica: "Sala de reunião 2 · Matriz" (o local e, se houver, a unidade) */
export const ondeFica = (a: Pick<Asset, 'localizacaoFisica' | 'unidadeId'>, unidades: Pick<Unidade, 'id' | 'nome'>[]): string =>
  juntarSemRepetir([a.localizacaoFisica, unidades.find((u) => u.id === a.unidadeId)?.nome]);

/** 22/12: "Comercial · Comercial" → "Comercial" (setor e local com o mesmo nome aparecem uma vez) */
export function juntarSemRepetir(partes: (string | undefined | null)[]): string {
  const vistos = new Set<string>();
  return partes
    .map((p) => p?.trim())
    .filter((p): p is string => {
      if (!p) return false;
      const chave = p.toLocaleLowerCase('pt-BR');
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    })
    .join(' · ');
}

export interface GrupoLocal<T> {
  chave: string;
  local: string;
  unidade?: string;
  itens: T[];
  emManutencao: number;
}

/** Visão em cartões: um grupo por chave (local, setor ou pessoa), do que tem mais itens para o que tem menos */
export function agruparAtivos<T extends Pick<Asset, 'status' | 'tag'>>(
  ativos: T[],
  grupoDe: (a: T) => { chave: string; titulo: string; sub?: string }
): GrupoLocal<T>[] {
  const grupos = new Map<string, GrupoLocal<T>>();
  for (const a of ativos) {
    const { chave, titulo, sub } = grupoDe(a);
    const g = grupos.get(chave) ?? { chave, local: titulo, unidade: sub, itens: [], emManutencao: 0 };
    g.itens.push(a);
    if (a.status === 'manutencao') g.emManutencao++;
    grupos.set(chave, g);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, itens: [...g.itens].sort((x, y) => x.tag.localeCompare(y.tag, 'pt-BR', { numeric: true })) }))
    .sort((x, y) => y.itens.length - x.itens.length || x.local.localeCompare(y.local, 'pt-BR'));
}

/** Chave do grupo "por local": local + unidade */
export function grupoPorLocal(a: Pick<Asset, 'localizacaoFisica' | 'unidadeId'>, unidades: Pick<Unidade, 'id' | 'nome'>[]) {
  const local = a.localizacaoFisica?.trim() || 'Sem local';
  return { chave: `${local.toLowerCase()}|${a.unidadeId || ''}`, titulo: local, sub: unidades.find((u) => u.id === a.unidadeId)?.nome };
}

/** Visão "por local": um grupo por local + unidade */
export function agruparPorLocal<T extends Pick<Asset, 'localizacaoFisica' | 'unidadeId' | 'status' | 'tag'>>(
  ativos: T[],
  unidades: Pick<Unidade, 'id' | 'nome'>[]
): GrupoLocal<T>[] {
  return agruparAtivos(ativos, (a) => grupoPorLocal(a, unidades));
}