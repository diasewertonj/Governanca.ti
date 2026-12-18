import { describe, expect, it } from 'vitest';
import { COLUNAS_ACESSORIO, COLUNAS_EQUIPAMENTO, colunasDoNivel, montarAba, totaisEquipamentos, type Contexto } from './exportarInventario.ts';
import { contagemEquipamentos } from './usoGeral.ts';
import type { Asset } from '../types/index.ts';
import { dentroDoPeriodo, periodoDoAtalho } from '../components/ui/FiltroPeriodo.tsx';
import type { ItemEstoque } from '../types/index.ts';

const ctx = (veValores: boolean): Contexto => ({ pessoas: [], areas: [], contratos: [], limite: 1200, veValores });
const item: ItemEstoque = { id: 'i1', nome: 'Mouse', tipo: 'mouse', quantidade: 4, minimo: 1, valorUnitario: 50, ativo: true };

describe('exportar inventário', () => {
  it('nível Básico não traz colunas financeiras; Financeiro traz', () => {
    expect(colunasDoNivel(COLUNAS_ACESSORIO, 'basico')).not.toContain('total');
    expect(colunasDoNivel(COLUNAS_ACESSORIO, 'financeiro')).toContain('total');
  });
  it('acessório: custo total = quantidade × unitário; fora da T.I. sai vazio', () => {
    const cols = ['nome', 'total'];
    expect(montarAba(COLUNAS_ACESSORIO, cols, [item], ctx(true)).linhas[0]).toEqual(['Mouse', 200]);
    expect(montarAba(COLUNAS_ACESSORIO, cols, [item], ctx(false)).linhas[0]).toEqual(['Mouse', '']);
  });
});

describe('período comum', () => {
  const hoje = new Date(2027, 2, 15);
  it('próximo mês e próximo ano', () => {
    expect(periodoDoAtalho('proximo_mes', hoje)).toEqual({ de: '2027-04-01', ate: '2027-04-30' });
    expect(periodoDoAtalho('proximo_ano', hoje)).toEqual({ de: '2028-01-01', ate: '2028-12-31' });
    expect(periodoDoAtalho('todos', hoje)).toBeNull();
  });
  it('dentro do período aceita data com hora; sem período passa tudo', () => {
    const p = { de: '2027-03-01', ate: '2027-03-31' };
    expect(dentroDoPeriodo('2027-03-31T23:00:00Z', p)).toBe(true);
    expect(dentroDoPeriodo('2027-04-01', p)).toBe(false);
    expect(dentroDoPeriodo(undefined, p)).toBe(false);
    expect(dentroDoPeriodo(undefined, null)).toBe(true);
  });
});

describe('contagem única e valor atual (Lote 1 · Frente C)', () => {
  it('lista × imobilizado × inventário: mesma conta rotulada, software fora', () => {
    const mk = (status: string, categoria = 'hardware') => ({ status, categoria, fiscal: { valorCompra: 1000 } });
    const ativos = [
      ...Array.from({ length: 20 }, () => mk('em_uso')),
      mk('disponivel'),
      mk('manutencao'),
      mk('descartado'),
      mk('em_uso', 'software'),
    ] as never[];
    // As três telas passam a base sem software para a mesma contagemEquipamentos
    const c = contagemEquipamentos((ativos as { categoria: string }[]).filter((a) => a.categoria !== 'software') as never[]);
    expect(c).toMatchObject({ cadastrados: 23, vigentes: 22, emUso: 20, disponiveis: 1, emManutencao: 1, baixados: 1 });
  });

  it('totais da lista: sem valor/data fica fora do valor atual', () => {
    const lista = [
      { fiscal: { valorCompra: 6000, dataAquisicao: '2025-01-01' }, categoria: 'hardware' },
      { fiscal: { valorCompra: 6000 }, categoria: 'hardware' },
      { fiscal: {}, categoria: 'hardware' },
    ] as unknown as Asset[];
    const t = totaisEquipamentos(lista, undefined, new Date(2026, 0, 1));
    expect(t).toMatchObject({ qtd: 3, custo: 12000, atual: 4800, semValor: 1, semData: 1, semDados: 2, aquisicoesRecentes: false });
  });

  it('exportação: depreciação/valor atual vazios sem dado, calculados com dado', () => {
    const semData = { tag: 'NB-1', fiscal: { valorCompra: 6000 }, categoria: 'hardware' } as unknown as Asset;
    const comData = { tag: 'NB-2', fiscal: { valorCompra: 6000, dataAquisicao: '2025-01-01' }, categoria: 'hardware' } as unknown as Asset;
    const c = { ...ctx(true), agora: new Date(2026, 0, 1) };
    expect(montarAba(COLUNAS_EQUIPAMENTO, ['depAcum', 'valorAtual'], [semData], c).linhas[0]).toEqual([undefined, undefined]);
    expect(montarAba(COLUNAS_EQUIPAMENTO, ['depAcum', 'valorAtual'], [comData], c).linhas[0]).toEqual([1200, 4800]);
  });
});
