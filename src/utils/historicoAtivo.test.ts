import { describe, expect, it } from 'vitest';
import type { Asset } from '../types/index.ts';
import { contarAtendimentoAberto, eventosDoAtivo, filtrarEventosDoAtivo } from './historicoAtivo.ts';

const ativo = (p: Partial<Asset> = {}) =>
  ({
    fiscal: { dataAquisicao: '2025-01-10', numeroNF: '123' },
    historicoCustodia: [
      {
        id: 'c1',
        colaboradorId: 'e1',
        colaboradorNome: 'Maria',
        dataEntrega: '2025-02-01',
        dataDevolucao: '2025-06-01',
        motivoDevolucao: 'Troca de equipamento',
        termoId: 't1',
      },
    ],
    historicoManutencao: [
      {
        id: 'm1',
        tipo: 'corretiva',
        descricao: 'Troca de tela',
        abertaEm: '2025-03-01',
        status: 'concluida',
        concluidaEm: '2025-03-05',
      },
    ],
    baixas: [{ id: 'b1', dataBaixa: '2026-01-15', motivo: 'obsoleto', estornadaEm: '2026-01-20', motivoEstorno: 'Baixa lançada por engano' }],
    ...p,
  }) as unknown as Asset;

describe('eventosDoAtivo', () => {
  it('reúne compra, custódia, manutenção e baixa em ordem cronológica, com termo na entrega', () => {
    const eventos = eventosDoAtivo(ativo(), 'TechStore');
    expect(eventos.map((e) => e.rotulo)).toEqual(['Compra', 'Entrega', 'Manutenção', 'Manutenção', 'Devolução', 'Baixa', 'Estorno']);
    expect(eventos[0].texto).toContain('TechStore');
    expect(eventos[1].termoId).toBe('t1');
    expect(eventos[4].detalhe).toBe('Troca de equipamento');
  });

  it('sem dados, não inventa eventos', () => {
    expect(eventosDoAtivo(ativo({ fiscal: undefined, historicoCustodia: [], historicoManutencao: [], baixas: [] }))).toEqual([]);
  });
});

describe('filtrarEventosDoAtivo', () => {
  const eventos = eventosDoAtivo(ativo());

  it('tudo mantém a compra e todos os grupos', () => {
    expect(filtrarEventosDoAtivo(eventos, 'tudo')).toHaveLength(eventos.length);
  });

  it('custódia isola entrega e devolução', () => {
    expect(filtrarEventosDoAtivo(eventos, 'custodia').map((e) => e.rotulo)).toEqual(['Entrega', 'Devolução']);
  });

  it('manutenção e baixa isolam os seus grupos (estorno conta como baixa)', () => {
    expect(filtrarEventosDoAtivo(eventos, 'manutencao')).toHaveLength(2);
    expect(filtrarEventosDoAtivo(eventos, 'baixa').map((e) => e.rotulo)).toEqual(['Baixa', 'Estorno']);
  });
});

describe('contarAtendimentoAberto', () => {
  const chamados = [{ status: 'aberto' }, { status: 'aguardando_terceiro' }, { status: 'resolvido' }, { status: 'cancelado' }] as never[];
  const manutencoes = [{ status: 'em_andamento' }, { status: 'concluida' }, { status: 'cancelada' }] as never[];

  it('conta só chamados em aberto e manutenções em andamento', () => {
    expect(contarAtendimentoAberto(chamados, manutencoes, true)).toBe(3);
  });

  it('sem T.I., manutenções não entram no contador', () => {
    expect(contarAtendimentoAberto(chamados, manutencoes, false)).toBe(2);
  });
});
