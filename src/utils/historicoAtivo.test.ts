import { describe, expect, it } from 'vitest';
import type { Asset } from '../types/index.ts';
import { contarAtendimentoAberto, detalheDaEntrega, eventosDoAtivo, filtrarEventosDoAtivo } from './historicoAtivo.ts';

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

describe('achados 22/12 — linha do tempo do equipamento', () => {
  const troca = (p: Partial<Asset> = {}) =>
    ativo({
      fiscal: undefined,
      historicoManutencao: [],
      baixas: [],
      historicoCustodia: [
        // ordem do banco propositalmente trocada: a entrega de Clara chega antes da devolução de Gustavo
        { id: 'c2', colaboradorId: 'e2', colaboradorNome: 'Clara', dataEntrega: '2025-06-01', observacoes: 'Entrega pela T.I. — justificativa: Troca de função', entreguePor: 'ti-ana' },
        { id: 'c1', colaboradorId: 'e1', colaboradorNome: 'Gustavo', dataEntrega: '2025-01-01', dataDevolucao: '2025-06-01', motivoDevolucao: 'Repasse', devolvidoPor: 'ti-ana' },
      ],
      ...p,
    } as Partial<Asset>);

  it('no mesmo dia, a devolução de quem tinha vem antes da entrega para a próxima pessoa', () => {
    const ev = eventosDoAtivo(troca());
    expect(ev.map((e) => `${e.rotulo}:${e.texto.includes('Clara') ? 'Clara' : 'Gustavo'}`)).toEqual([
      'Entrega:Gustavo',
      'Devolução:Gustavo',
      'Entrega:Clara',
    ]);
  });

  it('com hora real gravada, ordena pela hora', () => {
    const ev = eventosDoAtivo(
      troca({
        historicoCustodia: [
          { id: 'c2', colaboradorId: 'e2', colaboradorNome: 'Clara', dataEntrega: '2025-06-01', criadoEm: '2025-06-01T15:00:00Z' },
          { id: 'c1', colaboradorId: 'e1', colaboradorNome: 'Gustavo', dataEntrega: '2025-01-01', criadoEm: '2025-01-01T09:00:00Z', dataDevolucao: '2025-06-01', devolvidoEm: '2025-06-01T14:59:00Z' },
        ],
      } as Partial<Asset>)
    );
    expect(ev.map((e) => e.rotulo)).toEqual(['Entrega', 'Devolução', 'Entrega']);
    expect(ev[2].texto).toContain('Clara');
  });

  it('a justificativa do repasse e quem fez aparecem no evento', () => {
    const entregaClara = eventosDoAtivo(troca()).find((e) => e.rotulo === 'Entrega' && e.texto.includes('Clara'));
    expect(entregaClara?.rotuloDetalhe).toBe('Justificativa');
    expect(entregaClara?.detalhe).toBe('Troca de função');
    expect(entregaClara?.por).toBe('ti-ana');
    const devolucao = eventosDoAtivo(troca()).find((e) => e.rotulo === 'Devolução');
    expect(devolucao?.por).toBe('ti-ana');
    expect(devolucao?.rotuloDetalhe).toBe('Motivo');
  });

  it('detalheDaEntrega ignora o texto genérico e mantém outras observações', () => {
    expect(detalheDaEntrega('Transferência de custódia realizada pelo setor de TI')).toBeUndefined();
    expect(detalheDaEntrega(undefined)).toBeUndefined();
    expect(detalheDaEntrega('Entrega pela T.I. — justificativa: Projeto X')).toEqual({ rotulo: 'Justificativa', texto: 'Projeto X' });
    expect(detalheDaEntrega('Com carregador')).toEqual({ rotulo: 'Obs.', texto: 'Com carregador' });
  });
});