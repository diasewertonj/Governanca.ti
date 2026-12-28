import { describe, expect, it } from 'vitest';
import type { AtivoContabil, Imobilizado } from '../types/index.ts';
import {
  bensDeTi,
  bensDoImobilizado,
  chaveValida,
  depreciacaoImobilizado,
  periodoDoMes,
  proximasTagsImobilizado,
  relatorioContabil,
  resumoDepreciacao,
  semNf,
  semValor,
} from './imobilizado.ts';
import { menuDoPapel, vistasDoPapel } from './navegacao.ts';
import { vistaPermitida } from './permissoes.ts';

const item = (x: Partial<Imobilizado>): Imobilizado => ({
  id: 'i1',
  tag: 'IMB-0001',
  descricao: 'Cadeira',
  tipo: 'moveis',
  localId: 'l1',
  estado: 'bom',
  situacao: 'em_uso',
  fotos: [],
  vidaUtilAnos: 10,
  criadoEm: '2025-01-01',
  ...x,
});

describe('Imobilizado · depreciação e tags', () => {
  it('com valor e sem número da nota também é sem NF, como na T.I. (A2-08), mas deprecia', () => {
    const i = item({ valorUnitario: 1200, dataCompra: '2025-01-10' });
    expect(semNf(i)).toBe(true);
    expect(semValor(i)).toBe(false);
    expect(semNf({ ...i, numeroNf: '55' })).toBe(false);
    expect(depreciacaoImobilizado(i, '2026-01-10').acumulada).toBe(120);
  });

  it('sem valor = sem NF, não deprecia', () => {
    const i = item({});
    expect(semNf(i)).toBe(true);
    expect(depreciacaoImobilizado(i, '2026-01-01').acumulada).toBe(0);
  });

  it('linear mensal pela vida útil do item e parada na baixa', () => {
    const i = item({ valorUnitario: 1200, dataCompra: '2025-01-10', vidaUtilAnos: 10 });
    expect(depreciacaoImobilizado(i, '2026-01-10').acumulada).toBe(120);
    const baixado = { ...i, situacao: 'baixado' as const, baixa: { data: '2025-07-10', motivo: 'obsoleto' as const, destino: 'descarte' as const } };
    expect(depreciacaoImobilizado(baixado, '2026-01-10').acumulada).toBe(60);
  });

  it('conta ao vivo do cadastro', () => {
    const r = resumoDepreciacao(650, '2025-01-01', 10, new Date(2026, 0, 1));
    expect(r.mensal).toBe(5.42);
    expect(r.valorHoje).toBe(585);
    expect(r.pctAno).toBe(10);
  });

  it('tags seguem o padrão e continuam da maior', () => {
    expect(proximasTagsImobilizado([{ tag: 'IMB-0026' }, { tag: 'X-9' }], { prefixo: 'IMB-', digitos: 4 }, 3)).toEqual(['IMB-0027', 'IMB-0028', 'IMB-0029']);
  });

  it('chave de acesso: vazia ou 44 números', () => {
    expect(chaveValida('')).toBe(true);
    expect(chaveValida('1'.repeat(44))).toBe(true);
    expect(chaveValida('123')).toBe(false);
  });
});

describe('Relatório contábil', () => {
  const ti: AtivoContabil = {
    id: 'a1',
    tag: 'NB-01',
    nome: 'Notebook',
    categoria: 'hardware',
    status: 'em_uso',
    fiscal: { numeroNF: '10', chaveAcesso44: '', valorCompra: 6000, fornecedor: 'Loja', dataAquisicao: '2025-01-01', dataGarantia: '' },
    baixas: [],
    notas: [],
  };
  const bens = [
    ...bensDeTi([ti]),
    ...bensDoImobilizado([
      item({ id: 'i1', valorUnitario: 1200, dataCompra: '2026-03-05', numeroNf: '123' }),
      item({ id: 'i2', tag: 'IMB-0002', tipo: 'maquinas' }),
      item({ id: 'i3', tag: 'IMB-0003', valorUnitario: 1200, dataCompra: '2020-03-01', situacao: 'baixado', baixa: { data: '2026-03-20', motivo: 'defeito', destino: 'venda', valorVenda: 100 } }),
    ]),
  ];

  it('resumo por grupo, movimento e pendências do mês', () => {
    const { inicio, fim } = periodoDoMes('2026-03');
    expect(fim).toBe('2026-03-31');
    const r = relatorioContabil(bens, inicio, fim);
    const tiGrupo = r.resumo.find((g) => g.grupo === 'T.I. · Computadores');
    expect(tiGrupo?.quantidade).toBe(1);
    expect(tiGrupo?.depreciacaoPeriodo).toBe(100); // 6000 / 60 meses
    expect(r.resumo[0].grupo).toBe('T.I. · Computadores');
    const moveis = r.resumo.find((g) => g.grupo === 'Móveis e utensílios');
    expect(moveis?.quantidade).toBe(1); // o baixado no mês sai do saldo
    expect(r.movimento.map((m) => m.tipo)).toEqual(['Entrada', 'Baixa']);
    const baixa = r.movimento[1];
    expect(baixa.valorContabil).toBe(480); // 72 de 120 meses depreciados
    expect(baixa.ganhoPerda).toBe(-380);
    expect(r.pendencias.map((p) => p.tag)).toEqual(['IMB-0002']);
    expect(r.pendencias[0].falta).toBe('Sem nota fiscal e Sem data da compra');
  });
});

describe('Menu do Imobilizado e da contabilidade (Lote 3: Patrimônio e contábil)', () => {
  const rotulos = (...a: Parameters<typeof menuDoPapel>) => menuDoPapel(...a).flatMap((g) => g.itens.map((i) => i.vista));

  it('Compras vê um item só: Patrimônio e contábil', () => {
    expect(rotulos('compras')).toContain('patrimonio-contabil');
    for (const v of ['contabil_ti', 'imobilizado', 'imobilizado-inventario', 'relatorio_contabil']) expect(rotulos('compras')).not.toContain(v);
  });

  it('T.I. sem ser dono: Equipamentos, Softwares e Linhas, sem Patrimônio e contábil', () => {
    for (const p of ['ti_admin', 'ti_suporte'] as const) {
      const v = vistasDoPapel(p);
      expect(v).toEqual(expect.arrayContaining(['assets', 'softwares', 'linhas']));
      expect(v).not.toContain('patrimonio-contabil');
      expect(v).not.toContain('conferencia');
    }
  });

  it('o dono da conta vê Patrimônio e contábil; RH e colaborador sem ser dono não mudam', () => {
    expect(vistasDoPapel('ti_admin', { adminConta: true })).toEqual(expect.arrayContaining(['assets', 'patrimonio-contabil']));
    expect(vistasDoPapel('rh')).not.toContain('patrimonio-contabil');
    expect(vistasDoPapel('colaborador')).not.toContain('patrimonio-contabil');
    expect(vistasDoPapel('rh', { adminConta: true })).toContain('patrimonio-contabil');
  });

  it('navegação direta sem permissão volta ao Início', () => {
    expect(vistaPermitida('ti_suporte', 'patrimonio-contabil')).not.toBe('patrimonio-contabil');
    expect(vistaPermitida('colaborador', 'patrimonio-contabil')).not.toBe('patrimonio-contabil');
    expect(vistaPermitida('compras', 'patrimonio-contabil')).toBe('patrimonio-contabil');
  });
});

describe('Relatório contábil sem dado de depreciação (Lote 1 · Frente C)', () => {
  it('bem com valor mas sem data entra na quantidade, fora do valor contábil; baixa sem dado não inventa ganho/perda', () => {
    const bens = bensDoImobilizado([
      item({ id: 's1', tag: 'IMB-1001', valorUnitario: 1200 }), // sem dataCompra
      item({ id: 's2', tag: 'IMB-1002', valorUnitario: 1200, dataCompra: '2025-03-01' }),
      item({ id: 's3', tag: 'IMB-1003', valorUnitario: 1200, situacao: 'baixado', baixa: { data: '2026-03-10', motivo: 'obsoleto', destino: 'venda', valorVenda: 100 } }),
    ]);
    const r = relatorioContabil(bens, '2026-03-01', '2026-03-31');
    const moveis = r.resumo.find((g) => g.grupo === 'Móveis e utensílios');
    expect(moveis?.quantidade).toBe(2);
    expect(moveis?.valorCompra).toBe(2400);
    expect(moveis?.valorContabil).toBe(1080); // só o com data: 1200 − 12 meses de 120
    const baixa = r.movimento.find((m) => m.tipo === 'Baixa');
    expect(baixa?.valorContabil).toBeUndefined();
    expect(baixa?.ganhoPerda).toBeUndefined();
    expect(r.pendencias.map((x) => x.tag)).toContain('IMB-1001');
    expect(bensDeTi([{ id: 'sw', tag: 'SW-1', nome: 'Licença', categoria: 'software', status: 'em_uso', fiscal: { numeroNF: '', chaveAcesso44: '', valorCompra: 100, fornecedor: '', dataAquisicao: '2025-01-01', dataGarantia: '' }, baixas: [], notas: [] }])).toEqual([]);
  });
});

describe('Relatório contábil · período × acumulada × contábil (achado Móveis R$ 21,66 × R$ 0,00)', () => {
  it('baixado no período entra na depreciação do período, fora do saldo do fim — e reconcilia', () => {
    const bens = bensDoImobilizado([
      // Vigente recente: ainda não fechou o 1º mês, acumulada zero e contábil = compra
      item({ id: 'v1', tag: 'IMB-2001', valorUnitario: 800, dataCompra: '2026-12-10' }),
      // Baixado no período: 2599,20 / 120 meses = 21,66/mês, um mês no período
      item({ id: 'b1', tag: 'IMB-2002', valorUnitario: 2599.2, dataCompra: '2025-12-15', situacao: 'baixado', baixa: { data: '2026-12-20', motivo: 'defeito', destino: 'descarte' } }),
      // Vigente depreciando em outro grupo: período = variação da acumulada
      item({ id: 'v2', tag: 'IMB-2003', tipo: 'maquinas', valorUnitario: 1200, dataCompra: '2025-01-10' }),
    ]);
    const r = relatorioContabil(bens, '2026-12-01', '2026-12-31');
    const moveis = r.resumo.find((g) => g.grupo === 'Móveis e utensílios');
    expect(moveis).toMatchObject({ quantidade: 1, valorCompra: 800, depreciacaoPeriodo: 21.66, depreciacaoBaixadosPeriodo: 21.66, acumulada: 0, valorContabil: 800 });
    // Saldo reconcilia e o período sem os baixados é a variação da acumulada dos vigentes (zero aqui)
    expect((moveis?.valorCompra ?? 0) - (moveis?.acumulada ?? 0)).toBe(moveis?.valorContabil);
    expect((moveis?.depreciacaoPeriodo ?? 0) - (moveis?.depreciacaoBaixadosPeriodo ?? 0)).toBe(0);

    const maquinas = r.resumo.find((g) => g.grupo === 'Máquinas e equipamentos');
    expect(maquinas).toMatchObject({ quantidade: 1, valorCompra: 1200, depreciacaoPeriodo: 10, depreciacaoBaixadosPeriodo: 0, acumulada: 230, valorContabil: 970 });
    expect((maquinas?.valorCompra ?? 0) - (maquinas?.acumulada ?? 0)).toBe(maquinas?.valorContabil);
    expect(r.total.depreciacaoBaixadosPeriodo).toBe(21.66);
  });
});
