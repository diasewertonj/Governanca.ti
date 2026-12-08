import { describe, expect, it } from 'vitest';
import { custoPorArea, type Lancamento } from './gestaoFinanceira.ts';
import { comAba, itemDoMenu, menuDoPapel, separarAba, vistasDoPapel } from './navegacao.ts';

const lanc = (p: Partial<Lancamento>): Lancamento => ({ situacao: 'realizado', natureza: 'opex', categoria: 'software', area: 'T.I.', mes: 0, valor: 100, ...p });
const nome = (id: string) => ({ 'dep-a': 'Comercial', 'dep-b': 'Financeiro' })[id] || id;

describe('custoPorArea (decisão 3: rateio é relatório)', () => {
  it('sem rateio, o realizado fica na área do lançamento; comprometido não entra', () => {
    expect(custoPorArea([lanc({}), lanc({ situacao: 'comprometido', valor: 999 })], [], nome)).toEqual([{ area: 'T.I.', valor: 100 }]);
  });
  it('rateio do contrato divide; a parte não coberta fica na área original', () => {
    const r = custoPorArea(
      [lanc({ origem: { fatura: 'f1', contrato: 'c1' } })],
      [
        { origemTipo: 'contrato', origemId: 'c1', departamentoId: 'dep-a', percentual: 60 },
        { origemTipo: 'contrato', origemId: 'c1', departamentoId: 'dep-b', percentual: 30 },
      ],
      nome
    );
    expect(r).toEqual([
      { area: 'Comercial', valor: 60 },
      { area: 'Financeiro', valor: 30 },
      { area: 'T.I.', valor: 10 },
    ]);
  });
  it('rateio da fatura vence o do contrato', () => {
    const r = custoPorArea(
      [lanc({ origem: { fatura: 'f1', contrato: 'c1' } })],
      [
        { origemTipo: 'contrato', origemId: 'c1', departamentoId: 'dep-a', percentual: 100 },
        { origemTipo: 'fatura', origemId: 'f1', departamentoId: 'dep-b', percentual: 100 },
      ],
      nome
    );
    expect(r).toEqual([{ area: 'Financeiro', valor: 100 }]);
  });
});

describe('menu da seção 17 (Financeiro × Gestão de T.I.)', () => {
  const vistas = (papel: Parameters<typeof menuDoPapel>[0], gestor = false) => vistasDoPapel(papel, { gestor });
  it('admin vê painel executivo e relatórios; suporte não', () => {
    // Seção 42: Custos do período (despesas) saiu do menu; os gastos ficam em Gastos e notas fiscais
    expect(vistas('ti_admin')).not.toContain('despesas');
    // Seção 48: Custos da T.I. com 3 itens; gastos abrem pela Saúde financeira e o inventário é aba de Relatórios
    expect(vistas('ti_admin')).toEqual(expect.arrayContaining(['painel_executivo', 'orcamento', 'projecao', 'relatorios']));
    expect(vistas('ti_admin')).not.toContain('patrimonio');
    // Seção 27: Recebimentos é aba de Contas (não é item próprio do menu)
    expect(menuDoPapel('ti_admin').flatMap((g) => g.itens.map((i) => i.vista))).not.toContain('recebimentos');
    // Pente fino (30/11): o suporte fica com o operacional (sem Financeiro e Gestão de T.I.)
    for (const v of ['financeiro', 'recebimentos', 'despesas', 'orcamento', 'projecao', 'patrimonio', 'painel_executivo', 'relatorios']) {
      expect(vistas('ti_suporte')).not.toContain(v);
    }
    expect(vistas('ti_suporte')).toEqual(expect.arrayContaining(['servicedesk', 'assets', 'pedidos_compra', 'contratos']));
  });
  it('Compras: contas, recebimentos, orçamento, projeção e relatórios; sem custos recorrentes nem patrimônio', () => {
    const v = vistas('compras');
    expect(v).toEqual(expect.arrayContaining(['financeiro', 'recebimentos', 'orcamento', 'projecao', 'relatorios']));
    expect(v).not.toContain('despesas');
    expect(v).not.toContain('patrimonio');
  });
  it('seção 23: Orçamento e Projeção são um item só no menu; a projeção continua abrindo (aba)', () => {
    for (const papel of ['ti_admin', 'compras'] as const) {
      const itens = menuDoPapel(papel).flatMap((g) => g.itens.map((i) => i.vista));
      expect(itens).toContain('orcamento');
      expect(itens).not.toContain('projecao');
      expect(vistas(papel)).toContain('projecao');
    }
    expect(itemDoMenu('projecao')).toBe('orcamento');
    expect(itemDoMenu('patrimonio')).toBe('patrimonio');
  });
  it('gestor vê só os custos da área; RH e colaborador sem telas financeiras', () => {
    expect(vistas('colaborador', true)).toContain('custos_area');
    expect(vistas('colaborador')).not.toContain('custos_area');
    for (const papel of ['rh', 'colaborador'] as const) {
      expect(vistas(papel)).not.toContain('financeiro');
      expect(vistas(papel)).not.toContain('orcamento');
    }
  });
});

describe('Administração enxuta: 3 itens e cada função num lugar só', () => {
  it('Administrador da T.I.: Empresa e configurações e Pessoas e acessos (+ Minha conta se for o responsável)', () => {
    const comum = menuDoPapel('ti_admin', { adminConta: false }).find((g) => g.titulo === 'Administração');
    expect(comum?.itens.map((i) => i.vista)).toEqual(['settings', 'pessoas_acessos']);
    expect(comum?.itens.map((i) => i.rotulo)).toEqual(['Empresa e configurações', 'Pessoas e acessos']);
    const resp = menuDoPapel('ti_admin', { adminConta: true }).find((g) => g.titulo === 'Administração');
    expect(resp?.itens.map((i) => i.rotulo)).toEqual(['Empresa e configurações', 'Pessoas e acessos', 'Minha conta']);
    expect(vistasDoPapel('ti_admin')).not.toContain('assinatura');
  });
  it('o nome antigo "empresas" abre Minha conta (só para o responsável)', () => {
    expect(vistasDoPapel('ti_admin', { adminConta: true })).toContain('empresas');
    expect(vistasDoPapel('ti_admin')).not.toContain('empresas');
    expect(vistasDoPapel('ti_admin')).not.toContain('implantacao');
    expect(itemDoMenu('empresas')).toBe('assinatura');
  });
  it('responsável pela conta com outro papel nesta empresa vê só Pessoas e acessos e Minha conta', () => {
    const admin = menuDoPapel('ti_suporte', { adminConta: true }).find((g) => g.titulo === 'Administração');
    expect(admin?.itens.map((i) => i.vista)).toEqual(['pessoas_acessos', 'assinatura']);
    expect(vistasDoPapel('ti_suporte', { adminConta: true })).not.toContain('settings');
  });
  it('suporte, RH, Compras e colaborador não alcançam Administração', () => {
    for (const papel of ['ti_suporte', 'rh', 'compras', 'colaborador'] as const) {
      const vistas = vistasDoPapel(papel);
      for (const v of ['settings', 'pessoas_acessos', 'empresas', 'implantacao']) expect(vistas).not.toContain(v);
    }
  });
  it('atalho com aba: "vista#aba"', () => {
    expect(comAba('settings', 'financeiro')).toBe('settings#financeiro');
    expect(separarAba('settings#setores')).toEqual({ vista: 'settings', aba: 'setores' });
    expect(separarAba('collaborators')).toEqual({ vista: 'collaborators', aba: undefined });
  });
});
