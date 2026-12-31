import { describe, expect, it } from 'vitest';
import { csvImobilizado, custoPorSetor, custoPorSetorPeloUso, depreciacaoMensal, fechamentoEstimado, imobilizadoDoAno, lancamentosDoLivro, matrizDespesas, naturezaDoAtivo, naturezaDoLancamento, orcamentoDeGestao, recorrenteRestante, recorrentesParaProjecao, reposicoesNoPeriodo, totaisImobilizado, type Lancamento } from './gestaoFinanceira.ts';

const ativo = (id: string, valor: number, data: string, extra: Record<string, unknown> = {}) =>
  ({ id, tag: id, nome: id, status: 'em_uso', categoria: 'notebook', fiscal: { valorCompra: valor, dataAquisicao: data }, ...extra }) as never;

describe('natureza CAPEX/OPEX', () => {
  it('equipamento acima do limite é CAPEX; abaixo, OPEX; manual vence', () => {
    expect(naturezaDoAtivo(ativo('a', 5000, '2025-01-01'))).toBe('capex');
    expect(naturezaDoAtivo(ativo('b', 300, '2025-01-01'))).toBe('opex');
    expect(naturezaDoAtivo({ ...(ativo('c', 5000, '2025-01-01') as object), natureza: 'opex', naturezaManual: true } as never)).toBe('opex');
  });
  it('assinatura é sempre OPEX; perpétua acima do limite é CAPEX', () => {
    expect(naturezaDoLancamento({ categoria: 'software', valorUnitario: 9000 })).toBe('opex');
    expect(naturezaDoLancamento({ categoria: 'software', valorUnitario: 9000, perpetua: true })).toBe('capex');
    expect(naturezaDoLancamento({ categoria: 'hardware', valorUnitario: 1199.99 })).toBe('opex');
  });
});

describe('fechamento estimado (recorrente que falta + trocas)', () => {
  const agora = new Date(2025, 10, 15); // nov/2025
  it('contrato sem renovação para no fim; com renovação segue até dezembro', () => {
    const r = recorrenteRestante(
      {
        recorrentes: [
          { origem: 'contrato', id: 'x', nome: 'Link', categoria: 'internet', mensal: 100, fim: '2025-11-30', renova: false },
          { origem: 'licenca', id: 'y', nome: 'Office', categoria: 'software', mensal: 1000, renova: true, reajustePct: 10 },
        ],
        faturas: [],
      },
      2025,
      agora
    );
    expect(r.filter((x) => x.recorrente.id === 'x').map((x) => x.mes)).toEqual(['2025-11']);
    expect(r.filter((x) => x.recorrente.id === 'y').map((x) => x.mes)).toEqual(['2025-11', '2025-12']);
  });
  it('troca de equipamento no mês do tempo de troca, com custo de reposição', () => {
    const t = reposicoesNoPeriodo([ativo('nb', 5000, '2020-12-10')], '2025-12', '2025-12', undefined, { notebook: 7000 });
    expect(t).toHaveLength(1);
    expect(t[0].valor).toBe(7000);
  });
  it('fechamento soma realizado, previsto, comprometido, recorrente e trocas', () => {
    const f = fechamentoEstimado({
      lancamentos: [
        { situacao: 'realizado', natureza: 'opex', categoria: 'software', area: '', mes: 0, valor: 1000 },
        { situacao: 'a_pagar', natureza: 'capex', categoria: 'hardware', area: '', mes: 11, valor: 3000 },
        { situacao: 'comprometido', natureza: 'capex', categoria: 'hardware', area: '', mes: 11, valor: 9000 },
      ],
      detalhe: [{ tipo: 'troca', mes: '2025-12', nome: 'NB', categoria: 'hardware', natureza: 'capex', area: '', valor: 2000 }],
      orcado: 30000,
    });
    expect(f.fechamento).toBe(15000);
    expect(f.pctFechamento).toBe(0.5);
  });
});

describe('ponte cadastro → projeção', () => {
  it('contrato com fim e sem renovação para; licença renova salvo se desligada', () => {
    const r = recorrentesParaProjecao(
      [
        { origem: 'contrato', id: 'c1', nome: 'Link', categoria: 'internet', mensal: 100 },
        { origem: 'licenca', id: 'l1', nome: 'Office', categoria: 'software', mensal: 50 },
        { origem: 'licenca', id: 'l2', nome: 'Velha', categoria: 'software', mensal: 10 },
      ],
      { contratos: [{ id: 'c1', fim: '2026-01-31', reajusteMes: 3 }], licencas: [{ id: 'l1' }, { id: 'l2', dataRenovacao: '2026-05-01', renovacaoAutomatica: false }] }
    );
    expect(r.map((x) => x.renova)).toEqual([false, true, false]);
    expect(r[0].reajusteMes).toBe(3);
  });
});

describe('exportações e painel', () => {
  it('depreciação mensal soma a depreciação do ano', () => {
    const ativos = [ativo('x', 12000, '2024-01-01'), ativo('y', 6000, '2025-07-01')];
    const mensal = depreciacaoMensal(ativos, 2025);
    const somaMensal = Math.round(mensal.reduce((s, g) => s + g.meses.reduce((a, b) => a + b, 0), 0) * 100) / 100;
    expect(somaMensal).toBe(totaisImobilizado(imobilizadoDoAno(ativos, 2025)).depreciacaoAno);
  });
  it('CSV do imobilizado tem uma linha por ativo', () => {
    const linhas = imobilizadoDoAno([ativo('x', 12000, '2024-01-01')], 2025);
    expect(csvImobilizado(linhas).linhas).toHaveLength(1);
  });
});

describe('livro único', () => {
  it('classifica fatura paga, a pagar, pedido sem fatura e equipamento sem pedido; área pelo departamento', () => {
    const l = lancamentosDoLivro(
      {
        faturas: [
          { id: 'f1', status: 'paga', competencia: '2025-03-01', valor: 100, valorPago: 110, licencaId: 'l1' },
          { id: 'f2', status: 'a_pagar', competencia: '2025-04-01', valor: 200, contratoId: 'c1' },
          { id: 'f3', status: 'cancelada', competencia: '2025-04-01', valor: 999, contratoId: 'c1' },
          { id: 'f4', status: 'paga', competencia: '2025-05-01', valor: 5000, pedidoId: 'p2' },
        ],
        licencas: [{ id: 'l1', categoriaDespesa: 'software', departamentoId: 'd1' }],
        contratos: [{ id: 'c1', categoriaDespesa: 'internet', centroCusto: 'Matriz' }],
        pedidos: [
          { id: 'p1', status: 'aprovado', categoria: 'hardware', valor: 6000, competencia: '2025-06-10' },
          { id: 'p2', status: 'comprado', categoria: 'hardware', valor: 5000, competencia: '2025-05-02' },
        ],
        ativos: [ativo('a1', 3000, '2025-02-01', { setorId: 'd1' }), ativo('a2', 3000, '2024-02-01')],
        departamentos: [{ id: 'd1', nome: 'Tecnologia' }],
      },
      2025,
      undefined,
      // Seção 42: em abril a competência de abril ainda é prevista (a_pagar); a de março já é realizada
      new Date(2025, 3, 15)
    );
    expect(l).toHaveLength(5);
    expect(l[0]).toMatchObject({ situacao: 'realizado', natureza: 'opex', area: 'Tecnologia', valor: 110, mes: 2 });
    expect(l[1]).toMatchObject({ situacao: 'a_pagar', categoria: 'internet', area: 'Matriz' });
    expect(l[2]).toMatchObject({ situacao: 'realizado', natureza: 'capex', categoria: 'hardware' });
    expect(l.find((x) => x.situacao === 'comprometido')).toMatchObject({ valor: 6000, natureza: 'capex', mes: 5 });
    expect(l.at(-1)).toMatchObject({ situacao: 'realizado', natureza: 'capex', area: 'Tecnologia', valor: 3000 });
  });

  const base = { licencas: [], contratos: [], pedidos: [], ativos: [], departamentos: [] };

  it('pedido aprovado à noite em 31/12 fica no ano do dia local, não no do carimbo UTC', () => {
    const competencia = new Date(2025, 11, 31, 22, 0).toISOString();
    const dados = { ...base, faturas: [], pedidos: [{ id: 'p1', status: 'aprovado', categoria: 'hardware' as const, valor: 100, competencia }] };
    expect(lancamentosDoLivro(dados, 2025)).toMatchObject([{ situacao: 'comprometido', mes: 11 }]);
    expect(lancamentosDoLivro(dados, 2026)).toHaveLength(0);
  });

  it('pedido com fatura cancelada volta a contar como comprometido', () => {
    const l = lancamentosDoLivro(
      {
        ...base,
        faturas: [{ id: 'f1', status: 'cancelada', competencia: '2025-06-01', valor: 6000, pedidoId: 'p1' }],
        pedidos: [{ id: 'p1', status: 'comprado', categoria: 'hardware', valor: 6000, competencia: '2025-06-10' }],
      },
      2025
    );
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ situacao: 'comprometido', valor: 6000 });
  });

  it('fatura de contrato ou licença é OPEX mesmo acima do limite; manual vence', () => {
    const l = lancamentosDoLivro(
      {
        ...base,
        faturas: [
          { id: 'f1', status: 'a_pagar', competencia: '2025-03-01', valor: 20000, contratoId: 'c1', categoriaDespesa: 'hardware' },
          { id: 'f2', status: 'a_pagar', competencia: '2025-03-01', valor: 20000, licencaId: 'l1', categoriaDespesa: 'hardware' },
          { id: 'f3', status: 'a_pagar', competencia: '2025-03-01', valor: 20000, contratoId: 'c1', natureza: 'capex', naturezaManual: true },
        ],
        contratos: [{ id: 'c1' }],
        licencas: [{ id: 'l1' }],
      },
      2025
    );
    expect(l.map((x) => x.natureza)).toEqual(['opex', 'opex', 'capex']);
  });

  it('licença faturada no contrato conta uma vez (no contrato); adicional da licença conta à parte', () => {
    const l = lancamentosDoLivro(
      {
        ...base,
        faturas: [
          { id: 'f1', status: 'a_pagar', competencia: '2025-03-01', valor: 2890, contratoId: 'c1' },
          { id: 'f2', status: 'a_pagar', competencia: '2025-03-01', valor: 2890, licencaId: 'l1' },
          { id: 'f3', status: 'a_pagar', competencia: '2025-03-01', valor: 50, licencaId: 'l1', origemGeracao: 'adicional' },
          { id: 'f4', status: 'a_pagar', competencia: '2025-04-01', valor: 2890, licencaId: 'l1' },
        ],
        contratos: [{ id: 'c1', itens: [{ licencaId: 'l1' }] }],
        licencas: [{ id: 'l1' }],
      },
      2025,
      undefined,
      new Date(2025, 2, 15)
    );
    expect(l.map((x) => x.valor)).toEqual([2890, 50, 2890]);
    expect(l[0].origem).toMatchObject({ contrato: 'c1' });
  });

  it('a natureza da fatura de pedido usa o valor da fatura, não o pago com juros', () => {
    const l = lancamentosDoLivro(
      {
        ...base,
        faturas: [{ id: 'f1', status: 'paga', competencia: '2025-03-01', valor: 1150, valorPago: 1250, pedidoId: 'p1', categoriaDespesa: 'hardware' }],
        pedidos: [{ id: 'p1', status: 'comprado', categoria: 'hardware', valor: 1150, competencia: '2025-03-01' }],
      },
      2025
    );
    expect(l[0]).toMatchObject({ natureza: 'opex', valor: 1250 });
  });
});

describe('orçamento de gestão', () => {
  it('separa CAPEX/OPEX e soma comprometido, a pagar e realizado no usado', () => {
    const linhas = orcamentoDeGestao(
      [
        { categoria: 'software', area: 'T.I.', valorAnual: 12000 },
        { categoria: 'hardware', area: 'T.I.', valorAnual: 20000 },
      ],
      [
        { situacao: 'realizado', natureza: 'opex', categoria: 'software', area: 'T.I.', mes: 0, valor: 9000 },
        { situacao: 'a_pagar', natureza: 'opex', categoria: 'software', area: 'T.I.', mes: 10, valor: 1000 },
        { situacao: 'comprometido', natureza: 'capex', categoria: 'hardware', area: 'T.I.', mes: 10, valor: 6000 },
      ],
      [{ natureza: 'opex', categoria: 'software', area: 'T.I.', valor: 1000 }]
    );
    const sw = linhas.find((l) => l.categoria === 'software')!;
    expect(sw).toMatchObject({ natureza: 'opex', previsto: 12000, realizado: 9000, aPagar: 1000, disponivel: 2000, projecaoDezembro: 11000 });
    const hw = linhas.find((l) => l.categoria === 'hardware')!;
    expect(hw).toMatchObject({ natureza: 'capex', comprometido: 6000, disponivel: 14000 });
  });
});

describe('imobilizado do ano', () => {
  it('fecha a conta: inicial + aquisições − baixas − depreciação = final', () => {
    const linhas = imobilizadoDoAno(
      [
        ativo('velho', 12000, '2024-01-01'),
        ativo('novo', 6000, '2025-07-01'),
        ativo('vendido', 4800, '2024-01-01', { baixas: [{ dataBaixa: '2025-06-30', valorVenda: 1000 }] }),
        ativo('antigo-baixado', 4800, '2020-01-01', { baixas: [{ dataBaixa: '2024-03-01' }] }),
        ativo('barato', 200, '2025-02-01'),
      ],
      2025
    );
    expect(linhas.map((l) => l.ativoId).sort()).toEqual(['novo', 'velho', 'vendido']);
    const t = totaisImobilizado(linhas);
    expect(t.aquisicoes).toBe(6000);
    expect(t.baixasCusto).toBe(4800);
    const liquidoBaixado = t.baixasCusto - t.baixasDepAcum;
    expect(Math.round((t.liquidoInicial + t.aquisicoes - liquidoBaixado - t.depreciacaoAno) * 100) / 100).toBe(t.liquidoFinal);
  });
});

describe('custos do ano e por setor (decisões 4 e 5)', () => {
  const lanc = (p: Partial<Lancamento>): Lancamento => ({ situacao: 'realizado', natureza: 'opex', categoria: 'software', area: 'T.I.', mes: 11, valor: 100, ...p });
  it('gasto do ano = realizado + previsto lançado; fechamento soma comprometido, recorrente e trocas', () => {
    const f = fechamentoEstimado({
      lancamentos: [lanc({ valor: 1000 }), lanc({ situacao: 'a_pagar', valor: 304.6 }), lanc({ situacao: 'comprometido', valor: 500 })],
      detalhe: [
        { tipo: 'recorrente', mes: '2026-12', nome: 'M365', categoria: 'software', natureza: 'opex', area: '', valor: 105 },
        { tipo: 'troca', mes: '2026-12', nome: 'NB-1', categoria: 'hardware', natureza: 'capex', area: '', valor: 0 },
      ],
      orcado: 0,
    });
    expect(f.gastoAno).toBe(1304.6);
    expect(f.previstoLancado).toBe(304.6);
    expect(f.fechamento).toBe(1909.6);
    expect(f.trocasQueFaltam).toBe(0);
  });
  it('matriz separa realizado, a pagar e comprometido (pedido faturado é gasto; sem nota é comprometido)', () => {
    const m = matrizDespesas(
      [
        lanc({ valor: 24, origem: { licenca: 'av' } }),
        lanc({ situacao: 'a_pagar', valor: 24, origem: { licenca: 'av', adicional: true, motivoAdicional: 'multa' } }),
        lanc({ situacao: 'a_pagar', categoria: 'hardware', natureza: 'capex', valor: 5898.64, origem: { pedido: 'p1' } }),
        lanc({ situacao: 'comprometido', categoria: 'hardware', natureza: 'capex', valor: 900, origem: { pedido: 'p2' } }),
      ],
      (l) => (l.origem?.licenca ? `Antivírus${l.origem.adicional ? ' (adicional)' : ''}` : l.origem?.pedido ? (l.situacao === 'comprometido' ? 'Pedidos aprovados sem nota' : 'Pedidos já faturados') : 'Outros'),
      'plataforma',
      (c) => c
    );
    expect(m.totais).toEqual({ realizado: 24, aPagar: 5922.64, gasto: 5946.64, comprometido: 900 });
    expect(m.gasto.map((l) => l.nome)).toContain('Pedidos já faturados');
    expect(m.comprometido).toHaveLength(1);
    expect(m.comprometido[0].total).toBe(900);
  });
  it('custo por setor oficial separa investimento de recorrente', () => {
    const r = custoPorSetor(
      [lanc({ natureza: 'capex', categoria: 'hardware', valor: 58000 }), lanc({ valor: 22 }), lanc({ situacao: 'comprometido', natureza: 'capex', categoria: 'hardware', valor: 1000 })],
      [],
      () => 'T.I.'
    );
    expect(r[0]).toMatchObject({ setor: 'T.I.', investimento: 58000, recorrente: 22, valor: 58022, comprometido: 1000 });
  });
  it('pelo uso: investimento, recorrente rateado e equipamentos em uso em colunas separadas', () => {
    const r = custoPorSetorPeloUso(
      [
        lanc({ natureza: 'capex', categoria: 'hardware', valor: 58000 }),
        lanc({ valor: 22, origem: { licenca: 'av' } }),
        lanc({ situacao: 'comprometido', valor: 999 }),
      ],
      {
        pessoas: [{ id: 'ana', setorId: 'dep-ti' }],
        licencas: [{ id: 'av', colaboradoresIds: ['ana'] }],
        contratos: [],
        departamentos: [{ id: 'dep-ti', nome: 'T.I.' }],
        equipamentos: [{ setorId: 'dep-ti', valor: 58000 }],
      }
    );
    const ti = r.find((x) => x.areaNome === 'T.I.')!;
    expect(ti).toMatchObject({ investimento: 58000, recorrente: 22, peloUso: 22, despesas: 58022, pessoas: 1, recorrentePorPessoa: 22, equipamentos: 58000 });
  });
});
