// A3-01 / A3-02: no fechamento e na projeção, cada cobrança conta uma vez só.
import { describe, expect, it } from 'vitest';
import {
  fechamentoEstimado,
  gastosAvulsos,
  lancamentosDoLivro,
  linhasGeradasDaProjecao,
  orcamentoDeGestao,
  recorrenteRestante,
  recorrentesParaProjecao,
  recorrentesDoResumo,
  anuaisSemFatura,
  type ComponenteFechamento,
} from './gestaoFinanceira.ts';
import { projecaoAnoSeguinte } from './custosTi.ts';
import type { ItemPedido } from '../types/index.ts';

type Fatura = { id: string; status: 'a_pagar' | 'paga' | 'cancelada'; competencia: string; valor: number; licencaId?: string; contratoId?: string; pedidoId?: string; origemGeracao?: string };

/** O caminho das telas (useGestao + Projeção): cadastro → recorrentes → livro → fechamento e ano seguinte */
function cenario(d: {
  agora: Date;
  licenca?: { valorMensal: number; tipoCobranca: 'mensal' | 'anual'; dataRenovacao: string; pedidoId?: string };
  contrato?: { valor: number; periodicidade: 'anual' | 'mensal'; inicio: string };
  pedido?: { vencimento: string; competencia: string; valor: number };
  faturas?: Fatura[];
}) {
  const ano = d.agora.getFullYear();
  const lic = d.licenca && { id: 'lic', categoriaDespesa: 'software' as const, ...d.licenca };
  const ct = d.contrato && { id: 'ct', categoriaDespesa: 'software' as const, ...d.contrato };
  const item: ItemPedido = { id: 'i1', tipo: 'licenca', descricao: 'Software', quantidade: 1, ordem: 0, licencaId: 'lic', licencaCobranca: d.licenca?.tipoCobranca, valorUnitario: d.pedido?.valor };
  const pedidos = d.pedido ? [{ id: 'ped', vencimento: d.pedido.vencimento, itens: [item] }] : [];
  const faturas: Fatura[] = [...(d.faturas || [])];
  if (d.pedido) faturas.push({ id: 'f-ped', status: 'a_pagar', competencia: d.pedido.competencia, valor: d.pedido.valor, pedidoId: 'ped' });
  const linhas = [
    ...(lic ? [{ origem: 'licenca' as const, id: 'lic', nome: 'Software', categoria: 'software' as const, mensal: lic.tipoCobranca === 'anual' ? lic.valorMensal / 12 : lic.valorMensal }] : []),
    ...(ct ? [{ origem: 'contrato' as const, id: 'ct', nome: 'Contrato', categoria: 'software' as const, mensal: ct.periodicidade === 'anual' ? ct.valor / 12 : ct.valor }] : []),
  ];
  const recorrentes = recorrentesParaProjecao(linhas, { licencas: lic ? [lic] : [], contratos: ct ? [ct] : [], pedidos });
  const livro = (a: number) =>
    lancamentosDoLivro(
      { faturas, contratos: ct ? [ct] : [], licencas: lic ? [lic] : [], pedidos: d.pedido ? [{ id: 'ped', status: 'recebido', categoria: 'software', valor: d.pedido.valor, competencia: d.pedido.competencia }] : [], ativos: [], departamentos: [] },
      a,
      undefined,
      d.agora
    );
  const restante = recorrenteRestante({ recorrentes, faturas, reajustePadraoPct: 0 }, ano, d.agora);
  const detalhe: ComponenteFechamento[] = restante.map((x) => ({ tipo: 'recorrente', mes: x.mes, nome: x.recorrente.nome, categoria: 'software', natureza: 'opex', area: '', valor: x.valor }));
  const fechamento = fechamentoEstimado({ lancamentos: livro(ano), detalhe, orcado: 0 }).fechamento;
  const porLinha = orcamentoDeGestao([], livro(ano), detalhe).reduce((s, l) => s + l.fechamentoEstimado, 0);
  const avulsos = gastosAvulsos(livro(ano), ano, { pedidos, recorrentes, faturasDeLinha: new Set() });
  const seguinte = projecaoAnoSeguinte({ ano: ano + 1, recorrentes, reajustePct: 0, ativos: [], avulsos, agora: new Date(ano + 1, 0, 1) });
  const gerado = linhasGeradasDaProjecao({ ano: ano + 1, recorrentes, reajustePct: 0, trocas: [], novasPessoas: 0, avulsos: seguinte.avulsos });
  return { restante, fechamento, porLinha, seguinte, gerado: gerado.reduce((s, l) => s + l.valorAnual, 0) };
}

describe('A3-01 · cobrança anual', () => {
  const lancada: Fatura = { id: 'f1', status: 'a_pagar', competencia: '2026-01-01', valor: 12000, licencaId: 'lic' };

  it('12.000 lançada no mês da renovação (janeiro) fecha em 12.000, não 23.000', () => {
    const r = cenario({ agora: new Date(2026, 0, 15), licenca: { valorMensal: 12000, tipoCobranca: 'anual', dataRenovacao: '2027-01-15' }, faturas: [lancada] });
    expect(r.fechamento).toBe(12000);
    expect(r.porLinha).toBe(12000);
  });

  it('fatura em janeiro e renovação em maio: o banco ainda cobra maio (24.000)', () => {
    const r = cenario({ agora: new Date(2026, 0, 15), licenca: { valorMensal: 12000, tipoCobranca: 'anual', dataRenovacao: '2027-05-10' }, faturas: [lancada] });
    expect(r.fechamento).toBe(24000);
  });

  it.each([
    ['2027-12-10', '2026-01-01', '2026-12'],
    ['2027-05-10', '2025-07-01', '2026-05'],
  ])('renovação %s com fatura em %s continua prevista em %s', (dataRenovacao, competencia, mes) => {
    const r = cenario({ agora: new Date(2026, 0, 15), licenca: { valorMensal: 12000, tipoCobranca: 'anual', dataRenovacao }, faturas: [{ ...lancada, competencia }] });
    expect(r.restante.map((x) => [x.mes, x.valor])).toEqual([[mes, 12000]]);
  });

  it('anual sem data de renovação: a fatura do ano cobre', () => {
    const r = cenario({ agora: new Date(2026, 2, 15), licenca: { valorMensal: 12000, tipoCobranca: 'anual', dataRenovacao: '' }, faturas: [{ ...lancada, competencia: '2026-02-01' }] });
    expect(r.restante).toEqual([]);
  });

  it('automática cancelada de propósito não volta na projeção', () => {
    const r = cenario({
      agora: new Date(2026, 0, 15),
      licenca: { valorMensal: 12000, tipoCobranca: 'anual', dataRenovacao: '2026-05-10' },
      faturas: [{ ...lancada, competencia: '2026-05-01', status: 'cancelada', origemGeracao: 'automatica' }],
    });
    expect(r.restante).toEqual([]);
    expect(r.fechamento).toBe(0);
  });

  it('contrato anual lançado em janeiro também fecha em 12.000', () => {
    const r = cenario({ agora: new Date(2026, 0, 15), contrato: { valor: 12000, periodicidade: 'anual', inicio: '2025-01-10' }, faturas: [{ ...lancada, licencaId: undefined, contratoId: 'ct' }] });
    expect(r.fechamento).toBe(12000);
  });

  it('sem fatura ainda: entra inteira no mês da renovação', () => {
    const r = cenario({ agora: new Date(2026, 0, 15), licenca: { valorMensal: 12000, tipoCobranca: 'anual', dataRenovacao: '2026-05-10' } });
    expect(r.restante.map((x) => [x.mes, x.valor])).toEqual([['2026-05', 12000]]);
    expect(r.fechamento).toBe(12000);
  });

  it('a fatura do ciclo passado não cobre a renovação deste ano; multa (adicional) também não', () => {
    const r = cenario({
      agora: new Date(2026, 0, 15),
      licenca: { valorMensal: 12000, tipoCobranca: 'anual', dataRenovacao: '2026-05-10' },
      faturas: [
        { ...lancada, competencia: '2025-06-01' },
        { ...lancada, id: 'f2', valor: 50, origemGeracao: 'adicional' },
      ],
    });
    expect(r.fechamento).toBe(12050);
  });

  it('ano seguinte: uma cobrança de 12.000, no mês da renovação', () => {
    const r = cenario({ agora: new Date(2026, 0, 15), licenca: { valorMensal: 12000, tipoCobranca: 'anual', dataRenovacao: '2026-05-10' } });
    expect(r.seguinte.meses.filter((m) => m.recorrente > 0).map((m) => [m.mes, m.recorrente])).toEqual([['2027-05', 12000]]);
    expect(r.gerado).toBe(12000);
  });
});

describe('A3-02 · licença nova comprada por pedido', () => {
  const anual = { agora: new Date(2026, 2, 15), licenca: { valorMensal: 12000, tipoCobranca: 'anual' as const, dataRenovacao: '2027-04-10', pedidoId: 'ped' }, pedido: { vencimento: '2026-04-10', competencia: '2026-03-01', valor: 12000 } };
  const mensal = { agora: new Date(2026, 2, 15), licenca: { valorMensal: 125, tipoCobranca: 'mensal' as const, dataRenovacao: '2026-05-10', pedidoId: 'ped' }, pedido: { vencimento: '2026-04-10', competencia: '2026-03-01', valor: 125 } };

  it('anual de 12.000 comprada em março fecha em 12.000, não 22.000', () => {
    const r = cenario(anual);
    expect(r.restante).toEqual([]);
    expect(r.fechamento).toBe(12000);
    expect(r.porLinha).toBe(12000);
  });

  it('mensal de 125: o pedido paga o 1º período e a cobrança começa em maio', () => {
    const r = cenario(mensal);
    expect(r.restante.map((x) => x.mes)[0]).toBe('2026-05');
    expect(r.fechamento).toBe(125 + 8 * 125);
    expect(r.porLinha).toBe(r.fechamento);
  });

  it('ano seguinte: só o recorrente, sem a compra nos avulsos', () => {
    const a = cenario(anual);
    expect([a.seguinte.recorrentes, a.seguinte.avulsos, a.seguinte.total, a.gerado]).toEqual([12000, 0, 12000, 12000]);
    const m = cenario(mensal);
    expect([m.seguinte.recorrentes, m.seguinte.avulsos, m.seguinte.total, m.gerado]).toEqual([1500, 0, 1500, 1500]);
  });

  it('pedido misto: sai dos avulsos só a parte da assinatura', () => {
    const itens: ItemPedido[] = [
      { id: 'a', tipo: 'licenca', descricao: 'S', quantidade: 1, ordem: 0, licencaId: 'lic', licencaCobranca: 'mensal', valorUnitario: 300 },
      { id: 'b', tipo: 'acessorio', descricao: 'Cabo', quantidade: 2, ordem: 1, valorUnitario: 50 },
    ];
    const r = gastosAvulsos([{ situacao: 'realizado', natureza: 'opex', categoria: 'software', area: '', mes: 2, valor: 400, origem: { pedido: 'ped' } }], 2026, {
      pedidos: [{ id: 'ped', itens }],
      recorrentes: [{ origem: 'licenca', id: 'lic' }],
      faturasDeLinha: new Set(),
    });
    expect(r).toEqual([{ mes: '2026-03', valor: 100 }]);
  });
});

describe('assentos somados a licença existente', () => {
  const lic = { id: 'lic', valorMensal: 150, tipoCobranca: 'mensal' as const, dataRenovacao: '2027-01-10', valorAnterior: 125, valorNovoDesde: '2026-03-01' };
  const linhas = [{ origem: 'licenca' as const, id: 'lic', nome: 'Software', categoria: 'software' as const, mensal: 150 }];
  const meses = (moeda?: string, precoPorAssento?: boolean) =>
    recorrenteRestante({ recorrentes: recorrentesParaProjecao(linhas, { licencas: [{ ...lic, moeda, precoPorAssento }], contratos: [] }), faturas: [], reajustePadraoPct: 0 }, 2026, new Date(2026, 0, 15)).map((x) => x.valor);

  it('antes de valorNovoDesde vale o valor anterior; em outra moeda, só no preço por assento', () => {
    expect(meses().slice(0, 4)).toEqual([125, 125, 150, 150]);
    expect(meses('USD')[0]).toBe(150);
    expect(meses('USD', true).slice(0, 4)).toEqual([125, 125, 150, 150]);
  });
});

describe('Compras: resumo do banco → recorrentes', () => {
  const linhas = [{ origem: 'licenca' as const, id: 'lic', nome: 'Software', categoria: 'software' as const, mensal: 1000 }];
  const previsto = (x: object, ano = 2026) =>
    recorrenteRestante(
      { recorrentes: recorrentesDoResumo(linhas, [{ origem: 'licenca', id: 'lic', renova: true, ...x }]), faturas: [], reajustePadraoPct: 0 },
      ano,
      new Date(2026, 0, 15)
    ).map((r) => [r.mes, r.valor]);

  it('anual comprada por pedido: nada no ano da compra, 12.000 na renovação', () => {
    const resumo = { anual: true, mesCobranca: 4, inicio: '2027-04' };
    expect(previsto(resumo)).toEqual([]);
    expect(previsto(resumo, 2027)).toEqual([['2027-04', 12000]]);
  });

  it('leva o valor anterior dos assentos somados; sem o SQL novo, segue mensal', () => {
    expect(previsto({ valorAnterior: 800, valorNovoDesde: '2026-02' }).slice(0, 2)).toEqual([['2026-01', 800], ['2026-02', 1000]]);
    expect(previsto({})).toHaveLength(12);
  });
});

describe('avisos de anual sem fatura', () => {
  const base = { origem: 'licenca' as const, id: 'lic', nome: 'Software', categoria: 'software' as const, mensal: 1000, renova: true, anual: true };
  const agora = new Date(2026, 5, 15);
  const fatura = { status: 'a_pagar', competencia: '2026-03-01', licencaId: 'lic' };

  it('renovação passada sem fatura avisa; com fatura, futura ou paga no pedido, não', () => {
    expect(anuaisSemFatura({ recorrentes: [{ ...base, mesCobranca: 3 }], faturas: [] }, agora)).toEqual([{ origem: 'licenca', id: 'lic', nome: 'Software', mes: '2026-03' }]);
    expect(anuaisSemFatura({ recorrentes: [{ ...base, mesCobranca: 3 }], faturas: [fatura] }, agora)).toEqual([]);
    expect(anuaisSemFatura({ recorrentes: [{ ...base, mesCobranca: 9 }], faturas: [] }, agora)).toEqual([]);
    expect(anuaisSemFatura({ recorrentes: [{ ...base, mesCobranca: 3, inicio: '2027-03' }], faturas: [] }, agora)).toEqual([]);
  });

  it('sem data de renovação avisa sempre', () => {
    expect(anuaisSemFatura({ recorrentes: [base], faturas: [fatura] }, agora)).toEqual([{ origem: 'licenca', id: 'lic', nome: 'Software' }]);
  });
});
