import { describe, expect, it } from 'vitest';
import { custoPorArea, type Lancamento } from './gestaoFinanceira.ts';
import { cartoesRelatorios, comAba, itemDoMenu, linksExportacaoRelatorios, menuDoPapel, normalizarPedido, resolverAbaRelatorios, separarAba, vistasDoPapel } from './navegacao.ts';

const lanc = (p: Partial<Lancamento>): Lancamento => ({ situacao: 'realizado', natureza: 'opex', categoria: 'software', area: 'T.I.', mes: 0, valor: 100, ...p });
const nome = (id: string) => ({ 'dep-a': 'Comercial', 'dep-b': 'Financeiro' })[id] || id;

describe('custoPorArea = custoPorSetor (gasto com rateio; comprometido à parte)', () => {
  it('sem rateio, realizado + a pagar ficam no setor do lançamento; comprometido não entra no valor', () => {
    expect(custoPorArea([lanc({}), lanc({ situacao: 'a_pagar', valor: 50 }), lanc({ situacao: 'comprometido', valor: 999 })], [], nome)).toEqual([{ area: 'T.I.', valor: 150 }]);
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

describe('Custos da T.I. em 2 itens: Visão financeira e Relatórios', () => {
  const vistas = (papel: Parameters<typeof menuDoPapel>[0], gestor = false) => vistasDoPapel(papel, { gestor });
  const custos = (papel: Parameters<typeof menuDoPapel>[0]) => menuDoPapel(papel).find((g) => g.titulo === 'Custos da T.I.');
  it('admin: 2 itens no menu e gastos alcançáveis de dentro da Visão financeira', () => {
    expect(custos('ti_admin')?.itens.map((i) => i.vista)).toEqual(['visao-financeira', 'relatorios']);
    expect(custos('ti_admin')?.itens.map((i) => i.rotulo)).toEqual(['Visão financeira', 'Relatórios']);
    // Gastos e notas fiscais não é item de menu, mas o admin abre (antes caía no Início)
    expect(vistas('ti_admin')).toContain('financeiro');
    expect(itemDoMenu('financeiro')).toBe('visao-financeira');
    // Rotas órfãs saíram: nem menu, nem vista permitida
    for (const v of ['despesas', 'recebimentos', 'patrimonio', 'painel_executivo', 'orcamento', 'projecao', 'terms'])
      expect(vistas('ti_admin')).not.toContain(v);
    // Suporte fica com o operacional
    for (const v of ['visao-financeira', 'financeiro', 'relatorios']) expect(vistas('ti_suporte')).not.toContain(v);
    expect(vistas('ti_suporte')).toEqual(expect.arrayContaining(['servicedesk', 'assets', 'pedidos_compra', 'contratos']));
  });
  it('Compras: os mesmos 2 itens, com gastos alcançáveis; sem rotas órfãs', () => {
    expect(custos('compras')?.itens.map((i) => i.vista)).toEqual(['visao-financeira', 'relatorios']);
    expect(vistas('compras')).toContain('financeiro');
    // Lote 3: Patrimônio e contábil é o item único de quem já via Imobilizado/contábil
    expect(vistas('compras')).toContain('patrimonio-contabil');
    expect(vistasDoPapel('ti_admin', { adminConta: true })).toContain('patrimonio-contabil');
    expect(vistas('ti_admin')).not.toContain('patrimonio-contabil');
    for (const v of ['despesas', 'recebimentos', 'patrimonio', 'orcamento', 'projecao']) expect(vistas('compras')).not.toContain(v);
  });
  it('nomes antigos caem no lugar equivalente, sem virar rota', () => {
    expect(normalizarPedido('painel_executivo')).toBe('visao-financeira#saude');
    expect(normalizarPedido('orcamento')).toBe('visao-financeira#planejamento');
    expect(normalizarPedido('projecao')).toBe('visao-financeira#projecao');
    expect(normalizarPedido('recebimentos')).toBe('financeiro');
    // Lote 3 (item 2): Despesas por mês saiu de Relatórios; o nome antigo cai na fonte
    expect(normalizarPedido('despesas')).toBe('financeiro');
    expect(normalizarPedido('patrimonio')).toBe('patrimonio-contabil#valor-contabil');
    expect(normalizarPedido('terms')).toBe('collaborators');
    expect(normalizarPedido('relatorios#pessoas')).toBe('relatorios#pessoas');
  });
  it('gestor vê só os custos da área; RH e colaborador sem telas financeiras', () => {
    expect(vistas('colaborador', true)).toContain('custos_area');
    expect(vistas('colaborador')).not.toContain('custos_area');
    for (const papel of ['rh', 'colaborador'] as const) {
      expect(vistas(papel)).not.toContain('financeiro');
      expect(vistas(papel)).not.toContain('visao-financeira');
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

describe('Lote 2 · Material de apoio no menu de todos os papéis', () => {
  it('colaborador, RH e Compras alcançam a tela (a audiência filtra o artigo)', () => {
    for (const papel of ['colaborador', 'rh', 'compras', 'ti_suporte', 'ti_admin'] as const) {
      expect(vistasDoPapel(papel)).toContain('materiais');
      const grupo = menuDoPapel(papel).find((g) => g.titulo === 'Conhecimento');
      expect(grupo?.itens.map((i) => i.vista)).toEqual(['materiais']);
    }
  });
  // 22/12 (pedido do dono): fora da T.I., Conhecimento só com material visível, e por último
  it('colaborador, RH e Compras COM material visível: Conhecimento aparece como último grupo', () => {
    for (const papel of ['colaborador', 'rh', 'compras'] as const) {
      const grupos = menuDoPapel(papel, { temMaterial: true });
      expect(grupos.at(-1)?.titulo).toBe('Conhecimento');
      expect(vistasDoPapel(papel, { temMaterial: true })).toContain('materiais');
    }
  });
  it('colaborador, RH e Compras SEM material visível: o grupo e a tela somem', () => {
    for (const papel of ['colaborador', 'rh', 'compras'] as const) {
      expect(menuDoPapel(papel, { temMaterial: false, adminConta: true }).map((g) => g.titulo)).not.toContain('Conhecimento');
      expect(vistasDoPapel(papel, { temMaterial: false })).not.toContain('materiais');
    }
  });
  it('T.I./admin veem Conhecimento sempre (são quem cria), mesmo sem material', () => {
    for (const papel of ['ti_admin', 'ti_suporte'] as const) {
      expect(menuDoPapel(papel, { temMaterial: false }).map((g) => g.titulo)).toContain('Conhecimento');
      expect(vistasDoPapel(papel, { temMaterial: false })).toContain('materiais');
    }
  });
});

describe('Lote 3 (item 2) · Relatórios como hub que aponta para a fonte', () => {
  it('aba inicial é o hub; link antigo da aba Despesas cai no hub e aba válida continua abrindo', () => {
    expect(resolverAbaRelatorios(undefined, 'ti_admin')).toBe('hub');
    expect(resolverAbaRelatorios('despesas', 'ti_admin')).toBe('hub');
    expect(resolverAbaRelatorios('despesas', 'compras')).toBe('hub');
    expect(resolverAbaRelatorios('qualquer-coisa', 'ti_admin')).toBe('hub');
    for (const aba of ['pessoas', 'desperdicio', 'areas', 'exportacoes'] as const)
      expect(resolverAbaRelatorios(aba, 'ti_admin')).toBe(aba);
  });
  it('Compras continua sem as análises do administrador: só hub e exportações', () => {
    expect(resolverAbaRelatorios('exportacoes', 'compras')).toBe('exportacoes');
    for (const aba of ['pessoas', 'desperdicio', 'areas']) expect(resolverAbaRelatorios(aba, 'compras')).toBe('hub');
  });
  it('cartão só aparece para quem já podia ver o recorte/fonte', () => {
    // Administrador: custos, chamados, custo por pessoa e exportações;
    // patrimônio só se for o dono da conta (como no menu)
    expect(cartoesRelatorios('ti_admin')).toEqual(['custos', 'chamados', 'pessoas', 'exportacoes']);
    expect(cartoesRelatorios('ti_admin', { adminConta: true })).toEqual(['custos', 'chamados', 'pessoas', 'patrimonio', 'exportacoes']);
    // Compras: custos (abre os gastos), patrimônio e exportações; sem chamados nem custo por pessoa
    expect(cartoesRelatorios('compras')).toEqual(['custos', 'patrimonio', 'exportacoes']);
    // Quem não entra em Relatórios não vê cartão nenhum
    for (const papel of ['ti_suporte', 'rh', 'colaborador'] as const) expect(cartoesRelatorios(papel)).toEqual([]);
    expect(cartoesRelatorios('ti_suporte', { adminConta: true })).toEqual([]);
  });
  it('exportações apontam só para origens que o perfil já abre', () => {
    expect(linksExportacaoRelatorios('ti_admin').map((l) => l.vista)).toEqual(['collaborators', 'contratos', 'assets']);
    expect(linksExportacaoRelatorios('ti_admin', { adminConta: true }).map((l) => l.vista)).toEqual([
      'collaborators',
      'contratos',
      'patrimonio-contabil',
    ]);
    // Compras não abre Colaboradores nem Contratos: só o patrimônio
    expect(linksExportacaoRelatorios('compras').map((l) => l.vista)).toEqual(['patrimonio-contabil']);
    for (const papel of ['ti_suporte', 'rh', 'colaborador'] as const) expect(linksExportacaoRelatorios(papel)).toEqual([]);
  });
});
