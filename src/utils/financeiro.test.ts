import { describe, expect, it } from 'vitest';
import type { Asset, Contrato, SoftwareLicense } from '../types/index.ts';
import {
  assentosOciosos,
  custoMensalPorAssento,
  rateioCustoLicencas,
  buscaGasto,
  comprasDeEquipamentos,
  dataLimiteCancelamento,
  despesasRecorrentes,
  fonteCustoLicenca,
  listarVencimentos,
  mensalDoContrato,
  nomesParecidos,
  paraCsv,
  pendenciasConciliacao,
  valorDaFatura,
  valorEfetivo,
  valorPatrimonio,
} from './financeiro.ts';
import { contratoEmVigorNoPeriodo, contratoQuePagaLicenca } from './contratos.ts';

const agora = new Date(2026, 10, 16);

const lic = (p: Partial<SoftwareLicense> = {}): SoftwareLicense => ({
  id: 'l1',
  nome: 'Microsoft 365 Business Standard',
  fornecedor: 'Nuvem Revenda',
  fornecedorId: 'f1',
  chaveContrato: '',
  assentosTotais: 40,
  assentosAlocados: 38,
  colaboradoresIds: [],
  dataRenovacao: '2027-01-10',
  valorMensal: 100,
  tipoCobranca: 'mensal',
  ...p,
});

const ctr = (p: Partial<Contrato> = {}): Contrato => ({
  id: 'c1',
  fornecedorId: 'f1',
  tipo: 'licenciamento',
  numero: 'CT-14',
  descricao: 'M365',
  inicio: '2026-03-01',
  fim: '2027-02-28',
  valor: 2890,
  periodicidade: 'mensal',
  itens: [{ licencaId: 'l1' }],
  criadoEm: '2026-03-01',
  ...p,
});

describe('fonte única do custo', () => {
  it('pelo contrato: valor e fim vêm do contrato, não da licença', () => {
    const f = fonteCustoLicenca(lic({ formaCobranca: 'contrato' }), [ctr()], agora);
    expect(f.valor).toBe(2890);
    expect(f.renovacao).toBe('2027-02-28');
    expect(f.origem).toContain('CT-14');
  });

  it('pelo contrato sem contrato vigente: alerta', () => {
    const f = fonteCustoLicenca(lic({ formaCobranca: 'contrato' }), [ctr({ fim: '2026-10-01' })], agora);
    expect(f.semContratoVigente).toBe(true);
  });

  it('contrato encerrado não paga mais', () => {
    const f = fonteCustoLicenca(lic({ formaCobranca: 'contrato' }), [ctr({ status: 'encerrado' })], agora);
    expect(f.semContratoVigente).toBe(true);
  });

  it('cobrança própria anual vira mensal equivalente', () => {
    const f = fonteCustoLicenca(lic({ formaCobranca: 'propria', valorMensal: 1200, tipoCobranca: 'anual' }), [], agora);
    expect(f.mensal).toBe(100);
  });

  it('dado antigo sem forma de cobrança: contrato vigente decide', () => {
    expect(fonteCustoLicenca(lic(), [ctr()], agora).forma).toBe('contrato');
    expect(fonteCustoLicenca(lic(), [], agora).forma).toBe('propria');
  });
});

describe('regras auxiliares', () => {
  it('mensal do contrato: anual ÷ 12, único não recorre', () => {
    expect(mensalDoContrato({ valor: 1200, periodicidade: 'anual' })).toBe(100);
    expect(mensalDoContrato({ valor: 9600, periodicidade: 'unico' })).toBe(0);
  });

  it('data limite para cancelar = fim − aviso', () => {
    expect(dataLimiteCancelamento('2027-02-28', 30)).toBe('2027-01-29');
    expect(dataLimiteCancelamento('2027-02-28', undefined)).toBeUndefined();
  });

  it('nomes parecidos ignoram acento, caixa e o próprio registro', () => {
    const lista = [{ id: '1', nome: 'Microsoft 365' }, { id: '2', nome: 'Figma' }];
    expect(nomesParecidos('microsoft 365 business', lista).map((x) => x.id)).toEqual(['1']);
    expect(nomesParecidos('Microsoft 365', lista, '1')).toEqual([]);
  });

  it('despesas: própria + contrato vigente, sem duplicar a licença paga por contrato', () => {
    const itens = despesasRecorrentes(
      { licencas: [lic({ formaCobranca: 'contrato' }), lic({ id: 'l2', formaCobranca: 'propria', valorMensal: 50 })], contratos: [ctr()], linhas: [] },
      agora
    );
    expect(itens.reduce((s, i) => s + i.mensal, 0)).toBe(2940);
  });

  it('licença vinculada a contrato vigente conta uma vez, pelo contrato, mesmo com cobrança própria no cadastro', () => {
    const itens = despesasRecorrentes(
      { licencas: [lic({ formaCobranca: 'propria', valorMensal: 2890 })], contratos: [ctr()], linhas: [] },
      agora
    );
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ origem: 'contrato', mensal: 2890 });
  });

  it('busca de gastos acha código do pedido, nota, fornecedor e valor', () => {
    const campos = ['Pedido PC-2026-0001 · Notebook', 'Revenda Sul', 'NF-98765'];
    expect(buscaGasto('PC-2026-0001', campos, 1234.56)).toBe(true);
    expect(buscaGasto('pc20260001', campos, 1234.56)).toBe(true);
    expect(buscaGasto('98765', campos, 1234.56)).toBe(true);
    expect(buscaGasto('revenda', campos, 1234.56)).toBe(true);
    expect(buscaGasto('1.234,56', campos, 1234.56)).toBe(true);
    expect(buscaGasto('1234', campos, 1234.56)).toBe(true);
    expect(buscaGasto('outra coisa', campos, 1234.56)).toBe(false);
  });

  it('assentos ociosos custam a fração do valor', () => {
    const r = assentosOciosos([lic({ formaCobranca: 'propria', valorMensal: 400, assentosTotais: 4, assentosAlocados: 3 })], []);
    expect(r[0].livres).toBe(1);
    expect(r[0].custoMensal).toBe(100);
  });

  it('conciliação lista só texto sem vínculo', () => {
    const p = pendenciasConciliacao([lic({ fornecedorId: undefined }), lic({ id: 'l2' })], []);
    expect(p.map((x) => x.id)).toEqual(['l1']);
  });

  it('CSV usa ; e vírgula decimal', () => {
    expect(paraCsv(['a', 'b'], [['x;y', 1.5]])).toBe('a;b\n"x;y";1,50');
  });
});

describe('seção 9.4 · compras e valor do patrimônio', () => {
  const ativo = (p: Omit<Partial<Asset>, 'fiscal'> & { fiscal?: Partial<Asset['fiscal']> }): Asset =>
    ({ id: 'a1', tag: '#PAT-1', nome: 'Notebook', categoria: 'hardware', status: 'em_uso', ...p, fiscal: { ...p.fiscal } }) as Asset;

  it('patrimônio: equipamentos sem baixa + acessórios em estoque × valor unitário', () => {
    const vp = valorPatrimonio(
      [
        ativo({ fiscal: { valorCompra: 5000 } }),
        ativo({ id: 'a2', fiscal: {} }),
        ativo({ id: 'a3', status: 'descartado', fiscal: { valorCompra: 9000 } }),
      ],
      [
        { ativo: true, quantidade: 3, valorUnitario: 100 },
        { ativo: false, quantidade: 10, valorUnitario: 50 },
        { ativo: true, quantidade: 0, valorUnitario: 80 },
      ]
    );
    expect(vp.equipamentos).toBe(5000);
    expect(vp.qtdEquipamentos).toBe(2);
    expect(vp.semValor).toBe(1);
    expect(vp.acessorios).toBe(300);
    expect(vp.qtdAcessorios).toBe(3);
    expect(vp.total).toBe(5300);
  });

  it('compras: só quem tem valor ou data, mais recentes primeiro, baixado marcado', () => {
    const c = comprasDeEquipamentos([
      ativo({ id: 'a1', fiscal: { valorCompra: 5000, dataAquisicao: '2026-03-10', numeroNF: '123' } }),
      ativo({ id: 'a2', fiscal: {} }),
      ativo({ id: 'a3', status: 'descartado', fiscal: { dataAquisicao: '2026-08-01', fornecedor: 'Loja antiga' } }),
    ]);
    expect(c.map((x) => x.ativoId)).toEqual(['a3', 'a1']);
    expect(c[0]).toMatchObject({ baixado: true, valor: 0, fornecedorTexto: 'Loja antiga' });
    expect(c[1]).toMatchObject({ baixado: false, valor: 5000, numeroNF: '123' });
  });
});

describe('números do Financeiro (seção 10.3)', () => {
  it('contrato que cobre 3 softwares: cada um fica com 1/3 do mensal', () => {
    const c = ctr({ valor: 3000, itens: [{ licencaId: 'l1' }, { licencaId: 'l2' }, { licencaId: 'l3' }] });
    const f = fonteCustoLicenca(lic({ formaCobranca: 'contrato' }), [c], agora);
    expect(f.mensal).toBe(3000);
    expect(f.mensalDaLicenca).toBe(1000);
    expect(f.licencasNoContrato).toBe(3);
  });

  it('contrato que cobre 2 softwares: divide pela quantidade contratada de cada um', () => {
    const c = ctr({ valor: 6000, itens: [{ licencaId: 'l1', quantidadeContratada: 50 }, { licencaId: 'l2', quantidadeContratada: 10 }] });
    expect(fonteCustoLicenca(lic({ id: 'l1', formaCobranca: 'contrato' }), [c], agora).mensalDaLicenca).toBe(5000);
    expect(fonteCustoLicenca(lic({ id: 'l2', formaCobranca: 'contrato' }), [c], agora).mensalDaLicenca).toBe(1000);
  });

  it('sem quantidade no contrato: usa os assentos de cada software; sem saber de todos, partes iguais', () => {
    const c = ctr({ valor: 6000, itens: [{ licencaId: 'l1' }, { licencaId: 'l2' }] });
    const l1 = lic({ id: 'l1', formaCobranca: 'contrato', assentosTotais: 20 });
    const l2 = lic({ id: 'l2', formaCobranca: 'contrato', assentosTotais: 40 });
    expect(fonteCustoLicenca(l1, [c], agora, [l1, l2]).mensalDaLicenca).toBe(2000);
    expect(fonteCustoLicenca(l1, [c], agora).mensalDaLicenca).toBe(3000);
  });

  it('custo ocioso usa a parte do software no contrato', () => {
    const c = ctr({ valor: 3000, itens: [{ licencaId: 'l1' }, { licencaId: 'l2' }, { licencaId: 'l3' }] });
    const [o] = assentosOciosos([lic({ formaCobranca: 'contrato', assentosTotais: 10, assentosAlocados: 5 })], [c]);
    expect(o.custoMensal).toBe(500);
  });

  it('contrato encerrado conta até a data do encerramento', () => {
    const c = ctr({ status: 'encerrado', encerradoEm: '2026-11-10T12:00:00Z' });
    expect(contratoEmVigorNoPeriodo(c, '2026-10-01', '2026-10-31')).toBe(true);
    expect(contratoEmVigorNoPeriodo(c, '2026-11-01', '2026-11-30')).toBe(true);
    expect(contratoEmVigorNoPeriodo(c, '2026-12-01', '2026-12-31')).toBe(false);
    expect(contratoEmVigorNoPeriodo(c, '2026-01-01', '2026-01-31')).toBe(false); // antes do início
  });

  it('contrato encerrado não paga licença em competência depois do encerramento', () => {
    const c = ctr({ status: 'encerrado', encerradoEm: '2026-11-10T12:00:00Z' });
    expect(contratoQuePagaLicenca('l1', [c], '2026-10-01')?.id).toBe('c1');
    expect(contratoQuePagaLicenca('l1', [c], '2026-12-01')).toBeUndefined();
  });

  it('valor efetivo: o pago quando difere; o da fatura nos demais casos', () => {
    expect(valorEfetivo({ status: 'paga', valor: 100, valorPago: 112 })).toBe(112);
    expect(valorEfetivo({ status: 'paga', valor: 100 })).toBe(100);
    expect(valorEfetivo({ status: 'a_pagar', valor: 100, valorPago: 112 })).toBe(100);
  });

  it('valor da fatura no padrão brasileiro e com a moeda estrangeira', () => {
    const nb = (s: string) => s.replace(/\s/g, ' ');
    expect(nb(valorDaFatura({ status: 'a_pagar', valor: 1110.5 }))).toBe('R$ 1.110,50');
    expect(nb(valorDaFatura({ status: 'a_pagar', valor: 110.5, moeda: 'USD', valorMoeda: 20 }))).toBe('US$ 20,00 (R$ 110,50)');
  });
});
describe('rateio por assento (decisões 1 e 3)', () => {
  it('M365 de R$ 105 com 3 assentos contratados: pessoa paga R$ 35, livre é ocioso da empresa', () => {
    const m365 = lic({ id: 'm365', formaCobranca: 'contrato', assentosTotais: 1, assentosAlocados: 1, colaboradoresIds: ['ana'] });
    const contrato = ctr({ id: 'cm', valor: 105, itens: [{ licencaId: 'm365', quantidadeContratada: 3 }] });
    expect(custoMensalPorAssento(m365, [contrato], agora, [m365])).toBe(35);
    const r = rateioCustoLicencas([m365], [contrato], ['ana'], agora);
    expect(r.totalSoftwares).toBe(105);
    expect(r.custoOcupadoAtivas).toBe(35);
    expect(r.custoOcioso).toBe(70);
    expect(r.livreEmUsada).toEqual({ assentos: 2, custoMensal: 70 });
    expect(r.semUso.assentos).toBe(0);
  });
  it('antivírus de R$ 24 com 2 assentos e licença sem nenhum uso são grupos distintos e reconciliam', () => {
    const av = lic({ id: 'av', formaCobranca: 'propria', valorMensal: 24, assentosTotais: 2, assentosAlocados: 1, colaboradoresIds: ['ana'] });
    const parada = lic({ id: 'parada', formaCobranca: 'propria', valorMensal: 50, assentosTotais: 5, assentosAlocados: 0, colaboradoresIds: [] });
    const desligado = lic({ id: 'desl', formaCobranca: 'propria', valorMensal: 30, assentosTotais: 3, assentosAlocados: 1, colaboradoresIds: ['caio'] });
    const r = rateioCustoLicencas([av, parada, desligado], [], ['ana'], agora);
    expect(r.totalSoftwares).toBe(104);
    expect(r.custoOcupadoAtivas).toBe(12);
    expect(r.custoOcupadoForaBase).toBe(10); // assento do desligado, fora da base ativa
    expect(r.semUso).toEqual({ assentos: 5, custoMensal: 50 });
    expect(r.livreEmUsada).toEqual({ assentos: 3, custoMensal: 32 }); // 1 do antivírus + 2 da do desligado
    expect(r.custoOcupadoAtivas + r.custoOcioso + r.custoOcupadoForaBase).toBe(r.totalSoftwares);
    const ociosos = assentosOciosos([av, parada], [], agora);
    expect(ociosos.map((o) => o.tipo).sort()).toEqual(['livre_em_usada', 'sem_uso']);
  });
  it('licença própria coberta por contrato de outro tipo não duplica no recorrente', () => {
    const av = lic({ id: 'av', formaCobranca: 'propria', valorMensal: 24, dataRenovacao: '2027-12-16', nome: 'Antivírus' });
    const contrato = ctr({ id: 'cav', tipo: 'outro', valor: 24, fim: '2026-12-16', itens: [{ licencaId: 'av' }] });
    const itens = despesasRecorrentes({ licencas: [av], contratos: [contrato], linhas: [] }, agora);
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ origem: 'contrato', mensal: 24 });
    // Mesma definição na ficha/Softwares: renova pelo fim do contrato, não pela data da licença.
    const fonte = fonteCustoLicenca(av, [contrato], agora, [av]);
    expect(fonte.forma).toBe('contrato');
    expect(fonte.renovacao).toBe('2026-12-16');
    expect(fonte.mensalDaLicenca).toBe(24);
    // Agenda: um vencimento só (o contrato, nomeando a licença coberta).
    const venc = listarVencimentos(
      { ativos: [], contratos: [contrato], licencas: [av], faturas: [], estoque: [], linhas: [], pessoas: [] },
      30,
      agora
    );
    expect(venc).toHaveLength(1);
    expect(venc[0]).toMatchObject({ tipo: 'contrato', data: '2026-12-16' });
    expect(venc[0].detalhe).toContain('Antivírus');
  });
  it('valor atual sem data de compra fica fora da soma, nunca pelo custo cheio', () => {
    const semData = { id: 'a1', tag: '#1', nome: 'Notebook', categoria: 'hardware', status: 'em_uso', fiscal: { valorCompra: 5000 } } as Asset;
    const comData = {
      id: 'a2', tag: '#2', nome: 'Notebook', categoria: 'hardware', status: 'em_uso',
      fiscal: { valorCompra: 5000, dataAquisicao: '2024-11-16' },
    } as Asset;
    const vp = valorPatrimonio([semData, comData], [], undefined, agora);
    expect(vp.equipamentos).toBe(10000);
    expect(vp.equipamentosAtual).toBe(3000); // 24 de 60 meses: 5000 − 2000
    expect(vp.depreciacaoAcumulada).toBe(2000);
    expect(vp.semDadosAtual).toBe(1);
  });
});
