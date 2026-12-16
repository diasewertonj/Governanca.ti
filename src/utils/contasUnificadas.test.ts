/**
 * Contas unificadas: mesmo cenário → mesmo número em todas as visões.
 * Orçamento × Projeção (fechamento com trocas), % do orçamento, custo por
 * setor (Planejamento/Exportações/gestor/pelo uso), custo por pessoa
 * (definições rotuladas), SLA Início × Relatório, alertas de monitoramento,
 * gerar orçamento × simulação e total de equipamentos/status.
 */
import { describe, expect, it } from 'vitest';
import type { Asset, Employee, SoftwareLicense, Ticket } from '../types/index.ts';
import { custoPorAreaPeloUso } from './analises.ts';
import { fechamentoDoAno, projecaoAnoSeguinte } from './custosTi.ts';
import {
  DEFINICOES_CUSTO_PESSOA,
  SEM_SETOR,
  custoEquiparPessoa,
  custoPorArea,
  custoPorSetor,
  fechamentoEstimado,
  gastoAnoPorPessoa,
  linhasGeradasDaProjecao,
  mediaMensalLicencasLinhas,
  orcamentoDeGestao,
  orcamentoDoMes,
  pctDoOrcamento,
  recorrenteRestante,
  reposicoesNoPeriodo,
  rotuloSetor,
  usadoDoOrcamento,
  type ComponenteFechamento,
  type ItemRecorrente,
  type Lancamento,
} from './gestaoFinanceira.ts';
import { indicadoresAtendimento } from './indicadores.ts';
import { alertasAbertos, daEmpresa, numerosMonitoramento, numerosPainel, ROTULO_ESCOPO_MONITOR, type PainelMonitor } from './monitoramento.ts';
import { resumir, ESCOPO_RELATORIO_CHAMADOS, type ChamadoRelatorio } from './relatorioChamados.ts';
import { PRAZOS_PADRAO, ROTULO_ESCOPO_CHAMADOS } from './sla.ts';
import { contagemEquipamentos, ROTULO_CONTAGEM_EQUIPAMENTOS, ROTULO_STATUS_ATIVO, rotuloSituacao } from './usoGeral.ts';
import { ROTULO_STATUS_ATIVO as ROTULO_EXPORTACAO } from './exportarInventario.ts';

const lanc = (p: Partial<Lancamento>): Lancamento => ({ situacao: 'realizado', natureza: 'opex', categoria: 'software', area: 'Financeiro', mes: 0, valor: 100, ...p });

describe('1 · fechamento estimado único (Orçamento = Projeção, com trocas)', () => {
  const lancamentos = [
    lanc({ situacao: 'realizado', valor: 80_000 }),
    lanc({ situacao: 'a_pagar', valor: 5_000 }),
    lanc({ situacao: 'comprometido', categoria: 'hardware', natureza: 'capex', valor: 3_000 }),
  ];
  const detalhe: ComponenteFechamento[] = [
    { tipo: 'recorrente', mes: '2026-12', nome: 'Link', categoria: 'internet', natureza: 'opex', area: 'Financeiro', valor: 7_000 },
    { tipo: 'troca', mes: '2026-12', nome: 'NB-1', categoria: 'hardware', natureza: 'capex', area: '', valor: 5_000 },
  ];
  it('inclui trocas e abre os componentes', () => {
    const f = fechamentoEstimado({ lancamentos, detalhe, orcado: 95_000 });
    expect(f).toMatchObject({ realizado: 80_000, previstoLancado: 5_000, comprometido: 3_000, recorrenteQueFalta: 7_000, trocasQueFaltam: 5_000, fechamento: 100_000 });
    expect(f.detalhe).toHaveLength(2);
  });
  it('soma das linhas do Orçamento = fechamento da Projeção (fechamentoDoAno)', () => {
    const linhas = orcamentoDeGestao([{ categoria: 'software', area: 'Financeiro', valorAnual: 95_000 }], lancamentos, detalhe);
    const somaLinhas = linhas.reduce((s, l) => s + l.fechamentoEstimado, 0);
    const projecao = fechamentoDoAno({ realizado: 80_000, previstoLancado: 5_000, comprometido: 3_000, recorrenteQueFalta: 7_000, reposicoesQueFaltam: 5_000, orcado: 95_000 });
    expect(somaLinhas).toBe(projecao.fechamento);
    expect(linhas.find((l) => l.categoria === 'hardware')?.faltaTrocas).toBe(5_000);
  });
  it('recorrente que falta respeita fim sem renovação e fatura já lançada', () => {
    const rec: ItemRecorrente = { origem: 'contrato', id: 'c1', nome: 'Link', categoria: 'internet', mensal: 100, fim: '2026-12-31', renova: false };
    const agora = new Date(2026, 10, 15);
    expect(recorrenteRestante({ recorrentes: [rec], faturas: [] }, 2026, agora).map((x) => x.mes)).toEqual(['2026-11', '2026-12']);
    expect(recorrenteRestante({ recorrentes: [rec], faturas: [] }, 2027, agora)).toEqual([]);
    expect(
      recorrenteRestante({ recorrentes: [rec], faturas: [{ status: 'a_pagar', competencia: '2026-11-01', contratoId: 'c1' }] }, 2026, agora).map((x) => x.mes)
    ).toEqual(['2026-12']);
  });
  it('trocas pelo tempo de troca (mesma regra da tela)', () => {
    const ativo = { id: 'nb', tag: 'NB-1', nome: 'Notebook', status: 'em_uso', categoria: 'hardware', setorId: 'd1', fiscal: { valorCompra: 5000, dataAquisicao: '2021-12-10' } } as never;
    const t = reposicoesNoPeriodo([ativo], '2026-12', '2026-12');
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ valor: 5000, natureza: 'capex', setorId: 'd1' });
  });
});

describe('2 · % do orçamento e orçamento do mês', () => {
  it('conta única com comprometido; sem orçado, undefined', () => {
    const usado = usadoDoOrcamento({ realizado: 60, aPagar: 10, comprometido: 20 });
    expect(usado).toBe(90);
    expect(pctDoOrcamento(usado, 100)).toBe(0.9);
    expect(pctDoOrcamento(usado, 0)).toBeUndefined();
    const [linha] = orcamentoDeGestao([{ categoria: 'software', area: 'Financeiro', valorAnual: 100 }], [lanc({ valor: 60 }), lanc({ situacao: 'a_pagar', valor: 10 }), lanc({ situacao: 'comprometido', valor: 20 })]);
    expect(linha.pct).toBe(0.9);
    expect(linha.usado).toBe(90);
  });
  it('mês usa os meses cadastrados, não anual÷12; fallback só sem meses', () => {
    const comMeses = [{ valorAnual: 1200, meses: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1200] }];
    expect(orcamentoDoMes(comMeses, 0)).toBe(0);
    expect(orcamentoDoMes(comMeses, 11)).toBe(1200);
    expect(orcamentoDoMes([{ valorAnual: 1200 }], 0)).toBe(100); // fallback documentado
  });
});

describe('3 · custo por setor único', () => {
  const rateios = [{ origemTipo: 'contrato', origemId: 'c1', departamentoId: 'dep-b', percentual: 40 }];
  const nome = (id: string) => ({ 'dep-a': 'Financeiro', 'dep-b': 'Comercial' })[id] || id;
  const lancs = [
    lanc({ valor: 100, origem: { fatura: 'f1', contrato: 'c1' } }),
    lanc({ situacao: 'a_pagar', valor: 50 }),
    lanc({ situacao: 'comprometido', valor: 999 }),
    lanc({ area: '', valor: 30 }),
  ];
  it('gasto = realizado + a pagar com rateio; comprometido à parte; Sem setor único', () => {
    const r = custoPorSetor(lancs, rateios, nome);
    expect(r.find((x) => x.setor === 'Financeiro')).toMatchObject({ valor: 110, realizado: 60, aPagar: 50, comprometido: 999 });
    expect(r.find((x) => x.setor === 'Comercial')?.valor).toBe(40);
    expect(r.find((x) => x.setor === SEM_SETOR)?.valor).toBe(30);
    expect(rotuloSetor('')).toBe(SEM_SETOR);
    // Exportações (alias) dão o mesmo número
    expect(custoPorArea(lancs, rateios, nome)).toEqual(r.map((x) => ({ area: x.setor, valor: x.valor })));
  });
  it('pelo uso: despesa com nome do setor não cai em Sem setor (bug id × nome)', () => {
    const pessoas = [{ id: 'ana', nome: 'Ana', setorId: 'dep-a', status: 'ativo' }] as Employee[];
    const r = custoPorAreaPeloUso([lanc({ area: 'Financeiro', valor: 300 }), lanc({ area: '', valor: 20 })], {
      pessoas,
      ativos: [],
      licencas: [] as SoftwareLicense[],
      contratos: [],
      departamentos: [
        { id: 'dep-a', nome: 'Financeiro' },
        { id: 'dep-b', nome: 'Comercial' },
      ],
    });
    expect(r.find((x) => x.area === 'dep-a')).toMatchObject({ areaNome: 'Financeiro', despesas: 300 });
    expect(r.find((x) => x.area === '')).toMatchObject({ areaNome: SEM_SETOR, despesas: 20 });
  });
});

describe('4 · custo por pessoa: definições distintas e rotuladas', () => {
  it('três contas, três rótulos, três números', () => {
    const rotulos = Object.values(DEFINICOES_CUSTO_PESSOA).map((d) => d.rotulo);
    expect(new Set(rotulos).size).toBe(3);
    expect(gastoAnoPorPessoa([lanc({ valor: 1200 }), lanc({ situacao: 'comprometido', valor: 999 })], 10)).toBe(120);
    expect(mediaMensalLicencasLinhas([{ mensalTotal: 60 }, { mensalTotal: 40 }])).toBe(50);
    expect(
      custoEquiparPessoa([
        { custodianteId: 'p1', status: 'em_uso', fiscal: { valorCompra: 6000 } },
        { custodianteId: 'p2', status: 'em_uso', fiscal: { valorCompra: 4000 } },
        { status: 'disponivel', fiscal: { valorCompra: 9000 } },
      ])
    ).toBe(5000);
  });
});

describe('5 · SLA/no prazo e alertas de monitoramento', () => {
  const agora = new Date(2026, 10, 20, 12);
  const tk = (id: string, extra: Partial<Ticket>): Ticket =>
    ({ id, tipo: 'suporte', prioridade: 'critica', status: 'aberto', dataCriacao: new Date(2026, 10, 16, 9).toISOString(), mensagens: [], ...extra }) as Ticket;
  const tickets = [
    tk('ok', { status: 'resolvido', resolucao: { causa: 'hardware', solucao: 'x', tipo: 'definitiva', resolvidoEm: new Date(2026, 10, 16, 11).toISOString() } }),
    tk('fora', { status: 'resolvido', resolucao: { causa: 'hardware', solucao: 'x', tipo: 'definitiva', resolvidoEm: new Date(2026, 10, 17, 15).toISOString() } }),
    tk('aberto-atrasado', { status: 'em_andamento' }),
    tk('aberto-no-prazo', { status: 'aberto', dataCriacao: new Date(2026, 10, 20, 11).toISOString() }),
  ];
  it('Início e Relatório: mesma regra (aberto não infla a %)', () => {
    const inicio = indicadoresAtendimento(tickets, {}, PRAZOS_PADRAO, agora);
    expect(inicio.pctNoPrazo).toBe(50);
    expect(inicio.escopo).toBe('empresa_ativa');
    const rel: ChamadoRelatorio[] = tickets.map((t) => ({
      id: t.id,
      codigo: t.id,
      titulo: t.id,
      empresaId: 'e1',
      empresaNome: 'Alfa',
      tipo: t.tipo,
      categoria: 'Hardware',
      prioridade: t.prioridade,
      status: t.status,
      dataCriacao: t.dataCriacao,
      resolvidoEm: t.resolucao?.resolvidoEm,
      reaberturas: 0,
      prazos: PRAZOS_PADRAO,
      eventos: [],
    }));
    const r = resumir(rel, agora);
    expect(r).toMatchObject({ medidos: 2, noPrazo: 1, abertosAtrasados: 1, pctNoPrazo: 0.5 });
    expect(ESCOPO_RELATORIO_CHAMADOS).toBe('conta_inteira');
    expect(ROTULO_ESCOPO_CHAMADOS.conta_inteira).toContain('todas as empresas');
  });
  it('alertas abertos: conta única; escopo conta × empresa rotulado', () => {
    const alerta = (id: string, empresaId: string, gravidade: 'critico' | 'info', status: 'aberto' | 'fechado' = 'aberto') =>
      ({ id, empresaId, gravidade, status, tipo: 'offline', titulo: id, ocorrencias: 1, abertoEm: '' }) as PainelMonitor['alertas'][number];
    const painel = {
      empresaAtual: 'e1',
      principal: true,
      dispositivos: [],
      eventos: [],
      silencios: [],
      ignoradosHoje: 0,
      config: { semContatoDias: 15 },
      alertas: [alerta('a1', 'e1', 'critico'), alerta('a2', 'e2', 'critico'), alerta('a3', 'e1', 'info'), alerta('a4', 'e1', 'critico', 'fechado')],
    } as unknown as PainelMonitor;
    expect(alertasAbertos(painel.alertas)).toHaveLength(2); // conta inteira
    expect(numerosPainel(painel).abertos).toBe(2);
    expect(numerosMonitoramento(painel).abertos).toBe(2);
    expect(numerosPainel(daEmpresa(painel)).abertos).toBe(1); // empresa ativa
    expect(ROTULO_ESCOPO_MONITOR.conta_inteira).toContain('todas as empresas');
  });
});

describe('6 · gerar orçamento bate com a simulação e respeita o fim', () => {
  it('contrato que acaba em junho não é cobrado até dezembro', () => {
    const recorrentes: ItemRecorrente[] = [
      { origem: 'contrato', id: 'c1', nome: 'Link', categoria: 'internet', mensal: 1000, renova: true },
      { origem: 'licenca', id: 'l1', nome: 'Office', categoria: 'software', mensal: 500, fim: '2027-06-30', renova: false },
    ];
    const ativo = { id: 'nb', tag: 'NB-1', nome: 'Notebook', status: 'em_uso', categoria: 'hardware', fiscal: { valorCompra: 5000, dataAquisicao: '2022-03-10' } } as unknown as Asset;
    const sim = projecaoAnoSeguinte({ ano: 2027, recorrentes, reajustePct: 10, ativos: [ativo], avulsos: [], contratacoes: 2, custoPorPessoa: 4000, agora: new Date(2026, 11, 2) });
    const linhas = linhasGeradasDaProjecao({
      ano: 2027,
      recorrentes,
      reajustePct: 10,
      trocas: sim.itensReposicao.map((t) => ({ mes: t.mes, valor: t.valor })),
      novasPessoas: sim.novasPessoas,
      avulsos: sim.avulsos,
    });
    expect(linhas.reduce((s, l) => s + l.valorAnual, 0)).toBeCloseTo(sim.total, 2);
    const software = linhas.find((l) => l.categoria === 'software')!;
    expect(software.meses.slice(6)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(software.valorAnual).toBe(500 * 1.1 * 6);
  });
});

describe('7 · total de equipamentos e status', () => {
  const ativos = [
    { status: 'em_uso', categoria: 'hardware', custodianteId: 'p1', fiscal: { valorCompra: 5000 } },
    { status: 'disponivel', categoria: 'hardware', fiscal: { valorCompra: 0 } },
    { status: 'manutencao', categoria: 'rede', usoGeral: true, fiscal: { valorCompra: 2000 } },
    { status: 'descartado', categoria: 'hardware', fiscal: { valorCompra: 3000 } },
    { status: 'em_uso', categoria: 'software', fiscal: { valorCompra: 1000 } },
  ] as never[];
  it('definições rotuladas por uso', () => {
    const c = contagemEquipamentos(ativos);
    expect(c).toMatchObject({ cadastrados: 5, vigentes: 3, baixados: 1, emUso: 1, disponiveis: 1, emManutencao: 1, usoGeral: 1, comPessoa: 1, semValorCompra: 1 });
    expect(ROTULO_CONTAGEM_EQUIPAMENTOS.vigentes).toContain('sem baixados');
  });
  it('nome único de status nas utils (exportação = tela)', () => {
    expect(ROTULO_EXPORTACAO).toBe(ROTULO_STATUS_ATIVO);
    expect(ROTULO_STATUS_ATIVO.disponivel).toBe('Disponível');
    expect(rotuloSituacao({ status: 'disponivel', usoGeral: true })).toBe('Em estoque');
    expect(rotuloSituacao({ status: 'em_uso', usoGeral: true })).toBe('Em operação');
  });
});
