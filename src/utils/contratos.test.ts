import { describe, expect, it } from 'vitest';
import type { Contrato } from '../types/index.ts';
import {
  contratoComMesmoNumero,
  contratoNoFiltro,
  contratoQuePagaLicenca,
  contratosQueCobrem,
  contratosVigentesDoAtivo,
  contratoVigente,
  diferencaItens,
  fimCoberturaEfetiva,
  garantiaEfetiva,
  nomeContrato,
  proximoReajuste,
  resumoItens,
  resumoVinculos,
  rotuloProximoReajuste,
  situacaoContrato,
  tabelaContratos,
  temVinculos,
  vinculosDoFornecedor,
} from './contratos.ts';

const agora = new Date(2026, 10, 12, 22, 0, 0); // 12/11/2026, 22h local

const contrato = (dados: Partial<Contrato>): Contrato => ({
  id: 'ct-1',
  fornecedorId: 'f-1',
  tipo: 'suporte',
  descricao: 'Dell ProSupport',
  inicio: '2026-01-01',
  fim: '2027-06-30',
  valor: 9000,
  periodicidade: 'anual',
  itens: [{ ativoId: 'ast-1' }],
  criadoEm: '2026-01-01T00:00:00Z',
  ...dados,
});

const ativo = (dataGarantia: string) => ({
  id: 'ast-1',
  fiscal: { numeroNF: '', chaveAcesso44: '', valorCompra: 0, fornecedor: '', dataAquisicao: '', dataGarantia },
});

describe('situacaoContrato', () => {
  it('encerrado quando o fim já passou', () => {
    expect(situacaoContrato({ inicio: '2025-01-01', fim: '2026-11-11' }, agora)).toEqual({ situacao: 'encerrado', dias: -1 });
  });

  it('vencendo até 60 dias antes do fim (inclusive no último dia)', () => {
    expect(situacaoContrato({ inicio: '2025-01-01', fim: '2026-11-12' }, agora).situacao).toBe('vencendo');
    expect(situacaoContrato({ inicio: '2025-01-01', fim: '2027-01-11' }, agora)).toEqual({ situacao: 'vencendo', dias: 60 });
    expect(situacaoContrato({ inicio: '2025-01-01', fim: '2027-01-12' }, agora).situacao).toBe('vigente');
  });

  it('sem fim continua vigente; começo futuro fica "a iniciar"', () => {
    expect(situacaoContrato({ inicio: '2025-01-01' }, agora)).toEqual({ situacao: 'vigente', dias: undefined });
    expect(situacaoContrato({ inicio: '2026-12-01', fim: '2027-12-01' }, agora).situacao).toBe('a_iniciar');
    // Começa no futuro e já termina dentro do prazo de alerta: continua "a iniciar", não "vencendo"
    expect(situacaoContrato({ inicio: '2026-12-01', fim: '2026-12-20' }, agora)).toEqual({ situacao: 'a_iniciar', dias: 38 });
    // Já começou e termina logo: vencendo
    expect(situacaoContrato({ inicio: '2026-11-12', fim: '2026-12-20' }, agora).situacao).toBe('vencendo');
  });

  it('vigência considera início e fim', () => {
    expect(contratoVigente({ inicio: '2026-11-12', fim: '2026-11-12' }, agora)).toBe(true);
    expect(contratoVigente({ inicio: '2026-11-13' }, agora)).toBe(false);
    expect(contratoVigente({ inicio: '2026-01-01', fim: '2026-11-11' }, agora)).toBe(false);
  });
});

describe('cobertura efetiva do ativo', () => {
  it('usa o fim do contrato quando ele vai além da garantia de fábrica', () => {
    expect(fimCoberturaEfetiva(ativo('2026-12-01'), [contrato({})], agora)).toBe('2027-06-30');
    expect(garantiaEfetiva(ativo('2026-12-01'), [contrato({})], agora)).toMatchObject({ status: 'valida', fim: '2027-06-30' });
  });

  it('mantém a garantia de fábrica quando ela é maior', () => {
    expect(fimCoberturaEfetiva(ativo('2028-01-01'), [contrato({})], agora)).toBe('2028-01-01');
  });

  it('cobre ativo sem data de garantia', () => {
    expect(fimCoberturaEfetiva(ativo(''), [contrato({})], agora)).toBe('2027-06-30');
    expect(garantiaEfetiva(ativo(''), [], agora).status).toBe('sem_data');
  });

  it('só conta contratos vigentes, de suporte ou garantia estendida, com fim, que cobrem o ativo', () => {
    const fora = [
      contrato({ id: 'a', tipo: 'locacao' }),
      contrato({ id: 'b', fim: '2026-11-01' }),
      contrato({ id: 'c', inicio: '2026-12-01' }),
      contrato({ id: 'd', fim: undefined }),
      contrato({ id: 'e', itens: [{ ativoId: 'ast-2' }, { licencaId: 'lic-1' }] }),
    ];
    expect(contratosQueCobrem('ast-1', fora, agora)).toEqual([]);
    expect(fimCoberturaEfetiva(ativo('2026-12-01'), fora, agora)).toBe('2026-12-01');
  });

  it('com vários contratos, vale o de fim mais distante', () => {
    const lista = [contrato({ id: 'x', fim: '2027-01-31' }), contrato({ id: 'y', tipo: 'garantia_estendida', fim: '2028-03-31' })];
    expect(contratosQueCobrem('ast-1', lista, agora).map((c) => c.id)).toEqual(['y', 'x']);
    expect(fimCoberturaEfetiva(ativo(''), lista, agora)).toBe('2028-03-31');
  });

  it('na manutenção, servem os contratos vigentes de qualquer tipo que têm o ativo, com ou sem fim', () => {
    const lista = [
      contrato({ id: 'a', tipo: 'locacao' }),
      contrato({ id: 'b', tipo: 'manutencao', fim: undefined }),
      contrato({ id: 'c', fim: '2026-11-01' }),
      contrato({ id: 'd', inicio: '2026-12-01' }),
      contrato({ id: 'e', itens: [{ ativoId: 'ast-2' }] }),
    ];
    expect(contratosVigentesDoAtivo('ast-1', lista, agora).map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('itens cobertos', () => {
  it('calcula o que entrou e o que saiu', () => {
    const { novos, removidos } = diferencaItens(
      [{ ativoId: 'a1' }, { ativoId: 'a2' }, { licencaId: 'l1' }],
      [{ ativoId: 'a2' }, { licencaId: 'l1' }, { licencaId: 'l2' }, { ativoId: 'a3' }]
    );
    expect(novos).toEqual([{ licencaId: 'l2' }, { ativoId: 'a3' }]);
    expect(removidos).toEqual([{ ativoId: 'a1' }]);
  });

  it('não confunde ativo e licença com o mesmo id', () => {
    expect(diferencaItens([{ ativoId: 'x' }], [{ licencaId: 'x' }])).toEqual({
      novos: [{ licencaId: 'x' }],
      removidos: [{ ativoId: 'x' }],
    });
  });

  it('resume em texto com plural', () => {
    expect(resumoItens([])).toBe('Nenhum item');
    expect(resumoItens([{ ativoId: 'a' }])).toBe('1 ativo');
    expect(resumoItens([{ ativoId: 'a' }, { ativoId: 'b' }, { licencaId: 'l' }])).toBe('2 ativos · 1 licença');
    expect(resumoItens([{ licencaId: 'l' }, { licencaId: 'm' }])).toBe('2 licenças');
  });

  it('conta e resume os vínculos do fornecedor', () => {
    const v = vinculosDoFornecedor('f-1', {
      contratos: [{ fornecedorId: 'f-1' }, { fornecedorId: 'f-2' }],
      ativos: [{ fornecedorId: 'f-1' }, { fornecedorId: 'f-1' }, {}],
      licencas: [{ fornecedorId: 'f-1' }],
    });
    expect(v).toEqual({ contratos: 1, ativos: 2, licencas: 1, linhas: 0 });
    expect(resumoVinculos(v)).toBe('1 contrato · 2 ativos · 1 licença');
    expect(temVinculos(v)).toBe(true);
    const nenhum = { contratos: 0, ativos: 0, licencas: 0 };
    expect(resumoVinculos(nenhum)).toBe('Nenhum vínculo');
    expect(temVinculos(nenhum)).toBe(false);
  });

  it('nome do contrato usa número quando houver', () => {
    expect(nomeContrato({ numero: '#CT-88', descricao: 'Dell ProSupport' })).toBe('#CT-88 · Dell ProSupport');
    expect(nomeContrato({ descricao: 'Dell ProSupport' })).toBe('Dell ProSupport');
  });
});

describe('contrato que paga a licença (Lote 1)', () => {
  const lic = contrato({ tipo: 'licenciamento', itens: [{ licencaId: 'lic-1' }], inicio: '2026-01-01', fim: '2026-12-31' });
  it('vigente na competência paga a licença; encerrado ou de outro tipo não', () => {
    expect(contratoQuePagaLicenca('lic-1', [lic], '2026-11-01')?.id).toBe('ct-1');
    expect(contratoQuePagaLicenca('lic-1', [lic], '2027-01-01')).toBeUndefined();
    expect(contratoQuePagaLicenca('lic-1', [{ ...lic, tipo: 'suporte' }], '2026-11-01')).toBeUndefined();
    expect(contratoQuePagaLicenca('lic-2', [lic], '2026-11-01')).toBeUndefined();
    expect(contratoQuePagaLicenca('lic-1', [lic], undefined, agora)?.id).toBe('ct-1');
  });
});
describe('filtro da lista de contratos (Lote 1, decisão 8)', () => {
  const vigente = { inicio: '2026-01-01', fim: '2027-06-30' };
  const vencendo = { inicio: '2026-01-01', fim: '2026-12-01' };
  const futuro = { inicio: '2027-01-01', fim: '2027-12-31' }; // renovação programada
  const encerrado = { inicio: '2025-01-01', fim: '2026-01-01' };

  it('Vigentes: já começou e não terminou; futuro programado fica fora', () => {
    expect(contratoNoFiltro(vigente, 'vigentes', agora)).toBe(true);
    expect(contratoNoFiltro(vencendo, 'vigentes', agora)).toBe(true);
    expect(contratoNoFiltro(futuro, 'vigentes', agora)).toBe(false);
    expect(contratoNoFiltro(encerrado, 'vigentes', agora)).toBe(false);
    expect(contratoNoFiltro({ inicio: '2026-01-01', status: 'encerrado' as const }, 'vigentes', agora)).toBe(false);
    expect(contratoNoFiltro({ inicio: '2026-11-12', fim: '2026-11-12' }, 'vigentes', agora)).toBe(true);
  });

  it('Vencendo, Encerrados e Todos', () => {
    expect(contratoNoFiltro(vencendo, 'vencendo', agora)).toBe(true);
    expect(contratoNoFiltro(futuro, 'vencendo', agora)).toBe(false);
    expect(contratoNoFiltro(encerrado, 'encerrados', agora)).toBe(true);
    expect(contratoNoFiltro(futuro, 'todos', agora)).toBe(true);
  });
});

describe('número único por empresa (Lote 1, decisão 8)', () => {
  const lista = [
    contrato({ id: 'a', numero: 'CT-2026-0002', fornecedorId: 'f-1' }),
    contrato({ id: 'b', numero: 'VIVO-123', fornecedorId: 'f-2' }),
    contrato({ id: 'c', numero: undefined }),
  ];

  it('acha o mesmo número mesmo de outro fornecedor, sem caixa nem espaços', () => {
    expect(contratoComMesmoNumero('CT-2026-0002', lista)?.id).toBe('a');
    expect(contratoComMesmoNumero(' ct-2026-0002 ', lista)?.id).toBe('a');
    expect(contratoComMesmoNumero('CT-2026-0003', lista)).toBeUndefined();
  });

  it('editar o próprio contrato não conflita consigo; sem número não conflita', () => {
    expect(contratoComMesmoNumero('CT-2026-0002', lista, 'a')).toBeUndefined();
    expect(contratoComMesmoNumero('', lista)).toBeUndefined();
    expect(contratoComMesmoNumero(undefined, lista)).toBeUndefined();
  });
});

describe('próximo reajuste na lista (Lote 1, decisão 12)', () => {
  it('mês deste ano se ainda não passou; do ano que vem se já passou', () => {
    // agora = 12/11/2026
    expect(proximoReajuste({ inicio: '2026-01-01', fim: '2028-12-31', reajusteMes: 12 }, agora)).toBe('2026-12-01');
    expect(proximoReajuste({ inicio: '2026-01-01', fim: '2028-12-31', reajusteMes: 11 }, agora)).toBe('2026-11-01');
    expect(proximoReajuste({ inicio: '2026-01-01', fim: '2028-12-31', reajusteMes: 1 }, agora)).toBe('2027-01-01');
    expect(rotuloProximoReajuste({ inicio: '2026-01-01', fim: '2028-12-31', reajusteMes: 1, reajusteIndice: 'IPCA' }, agora)).toBe('IPCA · jan/2027');
  });

  it('sem mês, depois do fim ou antes do início: sem reajuste', () => {
    expect(proximoReajuste({ inicio: '2026-01-01', fim: '2028-12-31' }, agora)).toBeUndefined();
    expect(proximoReajuste({ inicio: '2026-01-01', fim: '2026-12-31', reajusteMes: 3 }, agora)).toBeUndefined();
    // Renovação que começa em 2027: primeiro reajuste só depois do início
    expect(proximoReajuste({ inicio: '2027-06-01', fim: '2029-05-31', reajusteMes: 1 }, agora)).toBe('2028-01-01');
    expect(rotuloProximoReajuste({ inicio: '2026-01-01' }, agora)).toBe('');
  });
});

describe('tabela de contratos para imprimir/exportar (Lote 1, decisão 11)', () => {
  it('mesmas colunas na impressão e na exportação, com vigência, valor e reajuste', () => {
    const lista = [
      contrato({ numero: 'CT-1', inicio: '2026-01-01', fim: '2027-06-30', valor: 9000, reajusteMes: 1, reajusteIndice: 'IPCA' }),
      contrato({ id: 'ct-2', numero: undefined, inicio: '2027-01-01', fim: undefined, valor: 500, periodicidade: 'mensal', itens: [] }),
    ];
    const { cabecalho, linhas } = tabelaContratos(lista, () => 'Fornecedor X', { agora });
    expect(cabecalho).toContain('Próximo reajuste');
    expect(linhas[0]).toEqual(['CT-1', 'Dell ProSupport', 'Fornecedor X', 'Suporte', '2026-01-01', '2027-06-30', 'Vigente', 1, 9000, 'Anual', 'IPCA · jan/2027']);
    expect(linhas[1][6]).toBe('Programado (a iniciar)');
    expect(linhas[1][5]).toBe('Sem data');
    // Impressão formata data e valor pela mesma tabela
    const impressa = tabelaContratos(lista, () => 'Fornecedor X', { agora, formatarData: (d) => d.split('-').reverse().join('/'), formatarValor: (v) => `R$ ${v}` });
    expect(impressa.linhas[0][4]).toBe('01/01/2026');
    expect(impressa.linhas[0][8]).toBe('R$ 9000');
  });
});
