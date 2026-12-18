import { describe, expect, it } from 'vitest';
import type { Asset } from '../types/index.ts';
import {
  custoMedioPorPessoa,
  dadosFaltando,
  fechamentoDoAno,
  projecaoAnoSeguinte,
  reposicoesNoPeriodo,
  situacaoDoGasto,
  tendenciaAvulsos,
  trocaPrevistaEm,
  valorDoInventario,
} from './custosTi.ts';

const ativo = (p: Partial<Asset> & { id: string; valor?: number; compra?: string }): Asset =>
  ({
    tag: `#PAT-${p.id}`,
    nome: 'Notebook',
    categoria: 'hardware',
    marca: '',
    modelo: '',
    serialNumber: '',
    localizacaoFisica: 'Matriz',
    status: 'em_uso',
    historicoCustodia: [],
    historicoManutencao: [],
    ...p,
    fiscal: { numeroNF: '', chaveAcesso44: '', fornecedor: 'Loja X', dataGarantia: '', valorCompra: p.valor ?? 5000, dataAquisicao: p.compra ?? '2022-03-10', ...(p.fiscal || {}) },
  }) as Asset;

const DEZ_2026 = new Date(2026, 11, 2);

describe('situação do gasto (sem baixa manual)', () => {
  it('fica previsto até a competência terminar e vira realizado sozinho', () => {
    expect(situacaoDoGasto({ status: 'a_pagar', competencia: '2026-12-01' }, DEZ_2026)).toBe('previsto');
    expect(situacaoDoGasto({ status: 'a_pagar', competencia: '2027-01-01' }, DEZ_2026)).toBe('previsto');
    expect(situacaoDoGasto({ status: 'a_pagar', competencia: '2026-11-01' }, DEZ_2026)).toBe('realizado');
    expect(situacaoDoGasto({ status: 'paga', competencia: '2027-01-01' }, DEZ_2026)).toBe('realizado');
    expect(situacaoDoGasto({ status: 'cancelada', competencia: '2026-01-01' }, DEZ_2026)).toBe('cancelado');
  });
});

describe('ano atual: fechamento estimado', () => {
  it('soma o realizado e o que falta e compara com o orçamento', () => {
    const f = fechamentoDoAno({ realizado: 80_000, previstoLancado: 5_000, comprometido: 3_000, recorrenteQueFalta: 7_000, reposicoesQueFaltam: 5_000, orcado: 95_000 });
    expect(f.falta).toBe(20_000);
    expect(f.fechamento).toBe(100_000);
    expect(f.diferenca).toBe(-5_000);
    expect(f.pctOrcamento).toBeCloseTo(100_000 / 95_000);
  });
  it('sem orçamento não tem porcentagem', () => {
    expect(fechamentoDoAno({ realizado: 1, previstoLancado: 0, comprometido: 0, recorrenteQueFalta: 0, reposicoesQueFaltam: 0, orcado: 0 }).pctOrcamento).toBeUndefined();
  });
});

describe('tempo de troca e reposições', () => {
  it('troca prevista = compra + tempo de troca do tipo', () => {
    expect(trocaPrevistaEm(ativo({ id: '1', compra: '2022-03-10' }))).toBe('2027-03');
    expect(trocaPrevistaEm(ativo({ id: '1', compra: '2022-03-10' }), { computadores: 3 })).toBe('2025-03');
    expect(trocaPrevistaEm(ativo({ id: '2', categoria: 'software' }))).toBeUndefined();
  });
  it('só entra o que está em uso e chega à troca no período, com o custo de reposição quando houver', () => {
    const ativos = [
      ativo({ id: '1', compra: '2022-03-10', valor: 5000 }),
      ativo({ id: '2', compra: '2022-08-01', valor: 3000, status: 'descartado' }),
      ativo({ id: '3', compra: '2023-02-01', valor: 4000 }),
    ];
    const r = reposicoesNoPeriodo(ativos, '2027-01', '2027-12', undefined, { hardware: 6000 });
    expect(r.map((x) => [x.ativoId, x.mes, x.valor])).toEqual([['1', '2027-03', 6000]]);
  });
});

describe('ano seguinte', () => {
  const recorrentes = [
    { origem: 'contrato', id: 'c1', nome: 'Link', categoria: 'telecom', mensal: 1000, renova: true },
    { origem: 'licenca', id: 'l1', nome: 'Office', categoria: 'software', mensal: 500, fim: '2027-06-30', renova: false },
  ];
  // Avulsos de dez/25 a nov/26: 100/mês no 1º semestre, 200/mês no 2º
  const avulsos = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(2025, 11 + i, 1);
    return { mes: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, valor: i < 6 ? 100 : 200 };
  });

  it('aplica UM reajuste nos recorrentes e respeita o fim sem renovação', () => {
    const p = projecaoAnoSeguinte({ ano: 2027, recorrentes, reajustePct: 10, ativos: [], avulsos: [], agora: DEZ_2026 });
    expect(p.meses[0].recorrente).toBe(1650);
    expect(p.meses[5].recorrente).toBe(1650);
    expect(p.meses[6].recorrente).toBe(1100);
    expect(p.recorrentes).toBe(1650 * 6 + 1100 * 6);
  });

  it('separa investimento (trocas e novas pessoas) do recorrente e soma a média dos avulsos', () => {
    const p = projecaoAnoSeguinte({
      ano: 2027,
      recorrentes: [],
      reajustePct: 0,
      ativos: [ativo({ id: '1', compra: '2022-03-10', valor: 5000 })],
      avulsos,
      contratacoes: 3,
      custoPorPessoa: 4000,
      agora: DEZ_2026,
    });
    expect(p.reposicoes).toBe(5000);
    expect(p.novasPessoas).toBe(12000);
    expect(p.meses[2].investimento).toBe(6000); // março: troca + 1/12 das novas pessoas
    expect(p.meses[0].investimento).toBe(1000);
    expect(p.avulsos).toBe(1800);
    expect(p.tendencia.sentido).toBe('alta');
    expect(p.total).toBe(5000 + 12000 + 1800);
    expect(p.meses.reduce((s, m) => s + m.total, 0)).toBeCloseTo(p.total, 2);
  });

  it('tendência estável e em queda', () => {
    expect(tendenciaAvulsos(avulsos.map((a) => ({ ...a, valor: 100 })), DEZ_2026).sentido).toBe('estavel');
    expect(tendenciaAvulsos(avulsos.map((a, i) => ({ ...a, valor: i < 6 ? 200 : 100 })), DEZ_2026).sentido).toBe('queda');
  });

  it('custo médio para equipar uma pessoa', () => {
    expect(
      custoMedioPorPessoa([
        ativo({ id: '1', custodianteId: 'p1', valor: 5000 }),
        ativo({ id: '2', custodianteId: 'p1', valor: 1000 }),
        ativo({ id: '3', custodianteId: 'p2', valor: 4000 }),
        ativo({ id: '4', valor: 9000 }),
      ])
    ).toBe(5000);
  });
});

describe('valor do inventário', () => {
  const ativos = [
    ativo({ id: '1', compra: '2026-02-10', valor: 6000, setorId: 'd1', fiscal: { numeroNF: '123' } as Asset['fiscal'] }),
    ativo({ id: '2', compra: '2026-05-01', valor: 800, localizacaoFisica: 'Filial', categoria: 'periferico' }),
    ativo({ id: '3', compra: '2021-01-01', valor: 4000, status: 'descartado', baixas: [{ id: 'b', ativoId: '3', dataBaixa: '2026-04-20', motivo: 'obsoleto', destino: 'descarte', criadoEm: '' }] }),
    ativo({ id: '4', compra: '2024-01-01', valor: 0 }),
    ativo({ id: '5', compra: '2027-01-05', valor: 9999 }),
  ];
  const v = valorDoInventario(ativos, 2026, { limite: 1200, nomeSetor: (id) => (id === 'd1' ? 'Financeiro' : 'Sem setor'), agora: DEZ_2026 });

  it('total investido só com o que está em uso e tem valor', () => {
    expect(v.investido).toBe(6800);
    expect(v.emUso).toBe(2);
    expect(v.semValor).toBe(1);
    expect(v.imobilizado).toBe(6000);
    expect(v.despesa).toBe(800);
  });
  it('agrupa por tipo, setor e unidade', () => {
    expect(v.porSetor.map((g) => [g.chave, g.investido])).toEqual([['Financeiro', 6000], ['Sem setor', 800]]);
    expect(v.porUnidade.map((g) => g.chave)).toEqual(['Matriz', 'Filial']);
    expect(v.porTipo.length).toBe(2);
  });
  it('lista adquiridos (nota, data, fornecedor, classificação) e baixados (data e motivo)', () => {
    expect(v.adquiridos.map((a) => [a.ativoId, a.nota, a.data, a.fornecedor, a.classificacao])).toEqual([
      ['1', '123', '2026-02-10', 'Loja X', 'imobilizado'],
      ['2', '', '2026-05-01', 'Loja X', 'despesa'],
    ]);
    expect(v.baixados).toEqual([{ ativoId: '3', tag: '#PAT-3', nome: 'Notebook', data: '2026-04-20', motivo: 'obsoleto', valor: 4000 }]);
  });
  it('ano passado: o baixado depois do ano ainda conta no total daquele ano', () => {
    const v25 = valorDoInventario(ativos, 2025, { agora: DEZ_2026 });
    expect(v25.investido).toBe(4000);
    expect(v25.adquiridos).toEqual([]);
  });
  it('valor atual estimado é menor que o investido (referência)', () => {
    expect(v.valorAtual).toBeLessThan(v.investido);
    expect(v.valorAtual).toBeGreaterThan(0);
  });
  it('sem data de compra: fora do valor atual e contado à parte, nunca pelo custo cheio', () => {
    const semData = ativo({ id: '9', valor: 5000, fiscal: { dataAquisicao: '' } as Asset['fiscal'] });
    const comData = ativo({ id: '10', compra: '2024-12-02', valor: 5000 });
    const r = valorDoInventario([semData, comData], 2026, { agora: DEZ_2026 });
    expect(r.investido).toBe(10000);
    expect(r.valorAtual).toBe(3000); // 24 de 60 meses sobre um só
    expect(r.semData).toBe(1);
    expect(r.aquisicoesRecentes).toBe(false);
  });
  it('aquisição recente sem mês completo: valor atual = custo, sinalizado para o rótulo', () => {
    const recente = ativo({ id: '11', compra: '2026-11-10', valor: 5000 });
    const r = valorDoInventario([recente], 2026, { agora: DEZ_2026 });
    expect(r.valorAtual).toBe(r.investido);
    expect(r.aquisicoesRecentes).toBe(true);
  });
});

describe('dados faltando', () => {
  it('conta equipamentos sem valor e compras sem nota', () => {
    const r = dadosFaltando({
      ativos: [ativo({ id: '1', valor: 0 }), ativo({ id: '2' }), ativo({ id: '3', valor: 0, status: 'descartado' })],
      gastos: [
        { status: 'a_pagar', pedidoId: 'p1' },
        { status: 'a_pagar', pedidoId: 'p2', numeroDocumento: '55' },
        { status: 'cancelada', pedidoId: 'p3' },
        { status: 'a_pagar' },
      ],
    });
    expect(r).toEqual({ semValorCompra: 1, comprasSemNota: 1 });
  });
});
