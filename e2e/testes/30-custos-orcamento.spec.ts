// Custos da T.I. e orçamento: gasto avulso (valor, NF, setor) lançado, editado, cancelado e excluído
// pela tela; total do mês e divisão por setor conferidos à mão; orçamento de um período cadastrado,
// editado e excluído, com previsto x gasto; troca de mês e de ano; projeção; o que cada perfil vê.
// Não cobre as faturas previstas de contrato/licença (já estão em 20-equipamento-licencas.spec.ts).
// Não há controle de pagamento no Nexus (decisão do dono): nada aqui espera "pago".
// Tudo o que o teste usa é criado nele (marca única): não depende da ordem das outras specs.
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, expandirMenu, menu, type Perfil } from '../apoio/comum';

const marca = Date.now();

// ---------------------------------------------------------------- datas e valores (à mão)
/** Hoje no fuso do banco (America/Sao_Paulo), 'AAAA-MM-DD' */
const hojeSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const [ANO, MES] = hojeSP.split('-').map(Number);
const iso = (a: number, m: number, d: number) => new Date(Date.UTC(a, m - 1, d)).toISOString().slice(0, 10);
/** 1º dia do mês, deslocado k meses a partir do mês atual ('AAAA-MM-01', igual ao banco) */
const inicioMes = (k: number) => iso(ANO, MES + k, 1);
const reais = (v: number) =>
  new RegExp(`R\\$\\s?${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, '\\.')}`);
const soma = (l: number[]) => Math.round(l.reduce((s, v) => s + v, 0) * 100) / 100;

const EMPRESA = 'emp-0001';
const COMERCIAL = 'dep-com';
const TI = 'dep-ti';
const COMP = inicioMes(0); // competência do mês atual: gasto "a pagar" até o mês acabar
const MES_ATUAL = COMP.slice(0, 7); // filtro de competência da tela ('AAAA-MM')
const MES_QUE_VEM = inicioMes(1).slice(0, 7);

// ---------------------------------------------------------------- telas
/** O app mostra "Preparando o seu ambiente…" ao entrar e ao carregar uma tela; espera sumir antes de clicar */
async function esperarApp(page: Page) {
  await expect(page.getByText(/Preparando o seu ambiente/)).toHaveCount(0, { timeout: 60_000 });
}

/** Espera a opção (fornecedor, setor, categoria...) chegar à lista depois do carregamento do app */
async function esperarOpcao(select: Locator, valor: string) {
  await expect(select.locator(`option[value="${valor}"]`)).toHaveCount(1, { timeout: 60_000 });
}

/** Entra como o perfil, em contexto próprio */
async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  await esperarApp(page);
  return { ctx, page };
}

/** Abre Gastos e notas fiscais pela Visão financeira (a tela que lança e edita os gastos) */
async function abrirGastos(page: Page) {
  await abrirMenu(page, 'Visão financeira', 'Custos da T.I.');
  await esperarApp(page);
  await page.getByRole('button', { name: 'Gastos e notas fiscais', exact: true }).click({ timeout: 30_000 });
  await esperarApp(page);
  await expect(page.getByRole('heading', { name: 'Gastos e notas fiscais' }).first()).toBeVisible();
}

/** Filtra a tela de gastos por fornecedor (único deste teste) e competência */
async function filtrar(page: Page, fornecedorId: string, mes: string) {
  const filtro = page.getByLabel('Fornecedor', { exact: true });
  await esperarOpcao(filtro, fornecedorId);
  await filtro.selectOption(fornecedorId);
  await page.getByLabel('Competência', { exact: true }).fill(mes);
}

/** Linha da tabela de gastos com esta nota fiscal */
const linhaDaNota = (page: Page, nf: string) => page.getByRole('row').filter({ hasText: nf });

/** Lança um gasto avulso pela janela "Lançar gasto" (origem avulsa, fornecedor, categoria, setor, competência, valor, NF) */
async function lancarAvulso(page: Page, d: { fornecedorId: string; descricao: string; setor: string; valor: number; nf: string }) {
  await page.getByRole('button', { name: 'Lançar gasto', exact: true }).first().click();
  const janela = page.getByRole('dialog', { name: 'Lançar gasto' });
  await expect(janela).toBeVisible();
  await janela.getByLabel('Origem do gasto *').selectOption('avulsa');
  await esperarOpcao(janela.getByLabel('Fornecedor *', { exact: true }), d.fornecedorId);
  await janela.getByLabel('Fornecedor *', { exact: true }).selectOption(d.fornecedorId);
  await janela.getByLabel('Categoria *', { exact: true }).selectOption('servicos');
  await janela.getByLabel('O que foi comprado ou contratado *', { exact: true }).fill(d.descricao);
  await janela.getByLabel('Setor', { exact: true }).selectOption(d.setor);
  await janela.getByLabel('Competência *', { exact: true }).selectOption(COMP);
  await janela.getByLabel('Valor *', { exact: true }).fill(String(d.valor));
  await janela.getByLabel('Número da nota fiscal', { exact: true }).fill(d.nf);
  await janela.getByRole('button', { name: 'Lançar gasto', exact: true }).click();
  await expect(janela).toBeHidden({ timeout: 15_000 });
}

/** Abre o menu "Mais ações" da linha da nota e clica na ação */
async function acaoDaNota(page: Page, nf: string, acao: string) {
  await linhaDaNota(page, nf).getByRole('button', { name: /^Mais ações do gasto/ }).click();
  await page.getByRole('menuitem', { name: acao, exact: true }).click();
}

/** Soma dos gastos não cancelados de um fornecedor, direto no banco, agrupada por setor */
async function bancoDoFornecedor(banco: Awaited<ReturnType<typeof clienteDe>>, fornecedorId: string) {
  const { data, error } = await banco.from('faturas').select('valor, status, departamento_id, numero_documento').eq('fornecedor_id', fornecedorId);
  expect(error).toBeNull();
  return (data ?? []) as { valor: number; status: string; departamento_id: string | null; numero_documento: string | null }[];
}

// =====================================================================================
test('gasto avulso: lançar com NF e setor, editar, cancelar e excluir; total do mês e setores batem à mão', async ({ browser }) => {
  test.setTimeout(300_000);
  const banco = await clienteDe('admin');
  const fornecedorId = `forn-cus-${marca}`;
  const { error: erroForn } = await banco.from('fornecedores').insert({ id: fornecedorId, nome: `Fornecedor Custos E2E ${marca}`, empresa_id: EMPRESA } as never);
  expect(erroForn, 'administrador cadastra um fornecedor de teste').toBeNull();
  const nfA = `NF-CUS-${marca}-A`;
  const nfB = `NF-CUS-${marca}-B`;
  const nfC = `NF-CUS-${marca}-C`;
  const nfD = `NF-CUS-${marca}-D`;
  const nfE = `NF-CUS-${marca}-E`;

  const adm = await sessao(browser, 'admin');
  const p = adm.page;
  await abrirGastos(p);
  await filtrar(p, fornecedorId, MES_ATUAL);
  await expect(p.getByText('Nenhum gasto lançado.'), 'fornecedor novo sem gastos').toBeVisible();

  // 1) Lançar: A (Comercial, R$ 1.200), B (T.I., R$ 350), C (Comercial, R$ 500), D (cancelado), E (excluído)
  await lancarAvulso(p, { fornecedorId, descricao: `Consultoria E2E A ${marca}`, setor: COMERCIAL, valor: 1200, nf: nfA });
  await lancarAvulso(p, { fornecedorId, descricao: `Suporte E2E B ${marca}`, setor: TI, valor: 350, nf: nfB });
  await lancarAvulso(p, { fornecedorId, descricao: `Licença avulsa E2E C ${marca}`, setor: COMERCIAL, valor: 500, nf: nfC });
  await lancarAvulso(p, { fornecedorId, descricao: `Gasto errado E2E D ${marca}`, setor: COMERCIAL, valor: 90, nf: nfD });
  await lancarAvulso(p, { fornecedorId, descricao: `Gasto duplicado E2E E ${marca}`, setor: TI, valor: 40, nf: nfE });
  for (const nf of [nfA, nfB, nfC, nfD, nfE]) await expect(linhaDaNota(p, nf), `linha da NF ${nf}`).toHaveCount(1);
  await expect(linhaDaNota(p, nfA), 'NF e situação na linha').toContainText('A pagar');

  // 2) Editar C: R$ 500 → R$ 620 (a tela já mostra o novo valor)
  await acaoDaNota(p, nfC, 'Editar gasto');
  const edicao = p.getByRole('dialog', { name: /^Editar gasto de/ });
  await expect(edicao).toBeVisible();
  await edicao.getByLabel('Valor *', { exact: true }).fill('620');
  await edicao.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(edicao).toBeHidden({ timeout: 15_000 });
  await expect(linhaDaNota(p, nfC)).toContainText(reais(620));

  // 3) Cancelar D: continua na lista como "Cancelado" e sai do total
  await acaoDaNota(p, nfD, 'Cancelar gasto');
  await p.getByRole('alertdialog').getByRole('button', { name: 'Cancelar gasto', exact: true }).click();
  await expect(linhaDaNota(p, nfD)).toContainText('Cancelado', { timeout: 15_000 });

  // 4) Excluir E (o banco apaga de vez)
  await acaoDaNota(p, nfE, 'Excluir gasto');
  await p.getByRole('alertdialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(linhaDaNota(p, nfE)).toHaveCount(0, { timeout: 15_000 });

  // 5) Total na lista: A 1.200 + B 350 + C 620 = R$ 2.170 (D cancelado e E excluído ficam fora)
  const TOTAL_MES = soma([1200, 350, 620]);
  expect(TOTAL_MES).toBe(2170);
  await expect(p.getByText(/Total na lista/)).toContainText(reais(TOTAL_MES));

  // 6) Divisão por setor, conferida no banco: Comercial = A + C = 1.820; T.I. = B = 350
  // A tela atualiza antes de gravar: espera o banco confirmar cada ação (cancelar e excluir)
  const ativosDoBanco = async () => (await bancoDoFornecedor(banco, fornecedorId)).filter((l) => l.status !== 'cancelada');
  await expect.poll(async () => (await bancoDoFornecedor(banco, fornecedorId)).find((l) => l.numero_documento === nfD)?.status, 'o cancelado fica no banco, marcado').toBe('cancelada');
  await expect.poll(async () => (await bancoDoFornecedor(banco, fornecedorId)).some((l) => l.numero_documento === nfE), 'o excluído sai do banco').toBe(false);
  const ativos = await ativosDoBanco();
  expect(soma(ativos.map((l) => l.valor)), 'total do fornecedor (sem cancelado e sem excluído)').toBe(TOTAL_MES);
  expect(soma(ativos.filter((l) => l.departamento_id === COMERCIAL).map((l) => l.valor)), 'setor Comercial = 1.200 + 620').toBe(1820);
  expect(soma(ativos.filter((l) => l.departamento_id === TI).map((l) => l.valor)), 'setor T.I. = 350').toBe(350);

  // 7) Troca de mês: no mês que vem não há gasto deste fornecedor; volta ao mês atual com o total
  await p.getByLabel('Competência', { exact: true }).fill(MES_QUE_VEM);
  await expect(p.getByText(/Total na lista/)).toContainText(reais(0));
  await p.getByLabel('Competência', { exact: true }).fill(MES_ATUAL);
  await expect(p.getByText(/Total na lista/)).toContainText(reais(TOTAL_MES));

  // 8) Recarregar: o que foi gravado continua igual
  await p.reload();
  await abrirGastos(p);
  await filtrar(p, fornecedorId, MES_ATUAL);
  await expect(p.getByText(/Total na lista/)).toContainText(reais(TOTAL_MES));
  await expect(linhaDaNota(p, nfC)).toContainText(reais(620));
  await expect(linhaDaNota(p, nfD)).toContainText('Cancelado');
  await expect(linhaDaNota(p, nfE)).toHaveCount(0);

  // 9) Quem não é da T.I. não lança gasto: o banco recusa (gestor e colaborador), e o suporte pode
  const gestorBanco = await clienteDe('gestor');
  const { error: gestorLanca } = await gestorBanco.from('faturas').insert({ fornecedor_id: fornecedorId, descricao: 'x', competencia: COMP, vencimento: COMP, valor: 1, status: 'a_pagar', empresa_id: EMPRESA } as never);
  expect(gestorLanca, 'gestor não lança gasto').not.toBeNull();
  const colabBanco = await clienteDe('colaborador');
  const { error: colabLanca } = await colabBanco.from('faturas').insert({ fornecedor_id: fornecedorId, descricao: 'x', competencia: COMP, vencimento: COMP, valor: 1, status: 'a_pagar', empresa_id: EMPRESA } as never);
  expect(colabLanca, 'colaborador não lança gasto').not.toBeNull();

  await adm.ctx.close();
});

// =====================================================================================
test('orçamento por setor: cadastrar, previsto x gasto, editar, trocar de ano, excluir; projeção abre', async ({ browser }) => {
  test.setTimeout(300_000);
  const banco = await clienteDe('admin');
  // Setor próprio deste teste: nada de outro teste entra no gasto dele
  const depId = `dep-orc-${marca}`;
  const setor = `Setor Orçamento E2E ${marca}`;
  const { error: erroDep } = await banco.from('departamentos').insert({ id: depId, nome: setor, codigo: `ORC${marca}`, empresa_id: EMPRESA } as never);
  expect(erroDep, 'administrador cria o setor de teste').toBeNull();
  const fornecedorId = `forn-orc-${marca}`;
  const { error: erroForn } = await banco.from('fornecedores').insert({ id: fornecedorId, nome: `Fornecedor Orçamento E2E ${marca}`, empresa_id: EMPRESA } as never);
  expect(erroForn).toBeNull();
  // Gastos do setor, lançados aqui para a conta ser exata: serviços 400 + 250 e software 100
  const gastos = [
    { cat: 'servicos', valor: 400 },
    { cat: 'servicos', valor: 250 },
    { cat: 'software', valor: 100 },
  ];
  for (const [i, g] of gastos.entries()) {
    const { error } = await banco.from('faturas').insert({
      id: `fat-orc-${marca}-${i}`, fornecedor_id: fornecedorId, departamento_id: depId, categoria_despesa: g.cat, descricao: `Gasto orçamento E2E ${i}`,
      competencia: COMP, vencimento: COMP, valor: g.valor, status: 'a_pagar', empresa_id: EMPRESA,
    } as never);
    expect(error, `gasto ${i} do setor`).toBeNull();
  }
  const GASTO_SERVICOS = soma([400, 250]); // 650
  const GASTO_SOFTWARE = 100;

  const adm = await sessao(browser, 'admin');
  const p = adm.page;
  await abrirMenu(p, 'Visão financeira', 'Custos da T.I.');
  await esperarApp(p);
  await p.getByRole('button', { name: 'Orçamento detalhado', exact: true }).click({ timeout: 30_000 });
  await esperarApp(p);
  const linhaDoSetor = (cat: string) => p.getByRole('row').filter({ hasText: cat }).filter({ hasText: setor });

  // 1) Nova linha: Serviços no setor, R$ 6.000 no ano, dividido em 12 meses iguais (R$ 500)
  await p.getByRole('button', { name: 'Nova linha', exact: true }).first().click();
  const nova = p.getByRole('dialog', { name: 'Nova linha do orçamento' });
  await expect(nova).toBeVisible();
  await nova.getByLabel('Categoria', { exact: true }).selectOption({ label: 'Serviços' });
  await nova.getByLabel('Setor', { exact: true }).fill(setor);
  await nova.getByLabel('Valor anual', { exact: true }).fill('6000');
  await nova.getByRole('button', { name: 'Distribuir igual', exact: true }).click();
  await expect(nova.locator('#orc-mes-0')).toHaveValue(/500,00/);
  await nova.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(nova).toBeHidden({ timeout: 15_000 });

  // Previsto x gasto: 6.000 orçado, 650 gasto em serviços (400 + 250), 5.350 disponível
  await expect(linhaDoSetor('Serviços'), 'orçado do setor').toContainText(reais(6000));
  await expect(linhaDoSetor('Serviços'), 'gasto = 400 + 250').toContainText(reais(GASTO_SERVICOS));
  await expect(linhaDoSetor('Serviços'), 'disponível = 6.000 − 650').toContainText(reais(6000 - GASTO_SERVICOS));
  // Divisão por setor: o gasto de software (100) cai na linha de software, sem orçamento
  await expect(p.getByRole('row').filter({ hasText: 'Software' }).filter({ hasText: setor }), 'gasto de software sem orçamento').toContainText(reais(GASTO_SOFTWARE));
  const { data: linhaBanco } = await banco.from('orcamentos').select('valor_anual, area, categoria').eq('ano', ANO).eq('area', setor);
  expect(linhaBanco, 'a linha gravou no banco').toEqual([expect.objectContaining({ valor_anual: 6000, categoria: 'servicos' })]);

  // 2) Editar: o ano passa para R$ 7.200 (12 × R$ 600) → disponível 7.200 − 650 = 6.550
  await linhaDoSetor('Serviços').getByRole('button', { name: 'Editar', exact: true }).click();
  const edita = p.getByRole('dialog', { name: 'Editar orçamento' });
  await expect(edita).toBeVisible();
  await edita.getByLabel('Valor anual', { exact: true }).fill('7200');
  await edita.getByRole('button', { name: 'Distribuir igual', exact: true }).click();
  await edita.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(edita).toBeHidden({ timeout: 15_000 });
  await expect(linhaDoSetor('Serviços')).toContainText(reais(7200));
  await expect(linhaDoSetor('Serviços'), 'disponível depois da edição = 7.200 − 650').toContainText(reais(7200 - GASTO_SERVICOS));
  const { data: editada } = await banco.from('orcamentos').select('valor_anual').eq('ano', ANO).eq('area', setor).eq('categoria', 'servicos');
  expect(editada?.[0]?.valor_anual, 'o banco guarda o valor editado').toBe(7200);

  // 3) Período: o orçamento é do ano; no ano que vem a linha não aparece, e volta ao trocar de volta
  await p.getByLabel('Ano', { exact: true }).selectOption(String(ANO + 1));
  await expect(linhaDoSetor('Serviços'), 'o orçamento deste ano não aparece no ano seguinte').toHaveCount(0);
  await p.getByLabel('Ano', { exact: true }).selectOption(String(ANO));
  await expect(linhaDoSetor('Serviços'), 'volta ao ano atual').toContainText(reais(7200));

  // 4) Projeção: a tela abre com o fechamento estimado e o ano seguinte
  await abrirMenu(p, 'Visão financeira', 'Custos da T.I.');
  await esperarApp(p);
  await p.getByRole('button', { name: new RegExp(`^Projeção de ${ANO + 1}`) }).click({ timeout: 30_000 });
  await esperarApp(p);
  await expect(p.getByText('Fechamento estimado').first(), 'projeção mostra o fechamento estimado').toBeVisible();
  await expect(p.getByLabel(`Ano seguinte, ${ANO + 1}`), 'projeção do ano seguinte').toBeVisible();

  // 5) Excluir a linha: some do orçamento e sai do banco; o gasto de software continua lançado
  await abrirMenu(p, 'Visão financeira', 'Custos da T.I.');
  await esperarApp(p);
  await p.getByRole('button', { name: 'Orçamento detalhado', exact: true }).click({ timeout: 30_000 });
  await esperarApp(p);
  const botaoExcluir = p.getByRole('button', { name: new RegExp(`^Excluir o orçamento de Serviços ${setor}`) });
  await botaoExcluir.click();
  // Se o app pedir confirmação, confirma; se excluir direto, segue
  const confirma = p.getByRole('alertdialog');
  if (await confirma.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false))
    await confirma.getByRole('button', { name: 'Excluir', exact: true }).click();
  // Os gastos de serviços do setor continuam: a linha fica só com o gasto (sem orçado)
  await expect(linhaDoSetor('Serviços'), 'sem orçado depois de excluir').not.toContainText(reais(7200), { timeout: 15_000 });
  await expect(linhaDoSetor('Serviços'), 'o gasto de 650 segue lançado').toContainText(reais(GASTO_SERVICOS));
  await expect.poll(async () => ((await banco.from('orcamentos').select('id').eq('ano', ANO).eq('area', setor)).data ?? []).length, 'a linha saiu do banco').toBe(0);

  await adm.ctx.close();
});

// =====================================================================================
test('gestor vê só os custos do próprio setor; colaborador não vê a área', async ({ browser }) => {
  test.setTimeout(240_000);
  const banco = await clienteDe('admin');
  const bGestor = await clienteDe('gestor');
  const bColab = await clienteDe('colaborador');
  const fornecedorId = `forn-ges-${marca}`;
  const { error: erroForn } = await banco.from('fornecedores').insert({ id: fornecedorId, nome: `Fornecedor Gestor E2E ${marca}`, empresa_id: EMPRESA } as never);
  expect(erroForn).toBeNull();

  // Gasto do gestor antes destes lançamentos (a conta é só o que entrou aqui)
  const totalDoSetor = async () => {
    const { data, error } = await bGestor.rpc('custos_area_gestor', { p_ano: ANO });
    expect(error).toBeNull();
    const ls = (data ?? []) as { area: string; realizado: number; a_pagar: number }[];
    return { areas: ls.map((l) => l.area), total: soma(ls.map((l) => Number(l.realizado) + Number(l.a_pagar))) };
  };
  const antes = await totalDoSetor();

  // Comercial: 700 (conta) + 200 cancelado (não entra); T.I.: 300 (não entra no setor do gestor)
  const lancar = [
    { id: `fat-ges-c-${marca}`, dep: COMERCIAL, valor: 700, status: 'a_pagar' },
    { id: `fat-ges-x-${marca}`, dep: COMERCIAL, valor: 200, status: 'cancelada' },
    { id: `fat-ges-t-${marca}`, dep: TI, valor: 300, status: 'a_pagar' },
  ];
  for (const l of lancar) {
    const { error } = await banco.from('faturas').insert({ id: l.id, fornecedor_id: fornecedorId, departamento_id: l.dep, categoria_despesa: 'servicos', descricao: `Gestor E2E ${l.id}`, competencia: COMP, vencimento: COMP, valor: l.valor, status: l.status, empresa_id: EMPRESA } as never);
    expect(error, `lançamento ${l.id}`).toBeNull();
  }
  const depois = await totalDoSetor();
  expect(depois.areas.every((a) => a === 'Comercial'), 'o gestor só vê o próprio setor').toBe(true);
  expect(depois.total, 'gasto do Comercial = antes + 700 (cancelado e T.I. fora)').toBe(soma([antes.total, 700]));

  // Tela do gestor: "Custos do meu setor" mostra o setor e o gasto conferido acima
  const g = await sessao(browser, 'gestor');
  await abrirMenu(g.page, 'Custos do meu setor', 'Minha área');
  await esperarApp(g.page);
  await expect(g.page.getByText(/Comercial · orçamento de T\.I\./)).toBeVisible();
  await expect(g.page.getByText(reais(depois.total)).first(), 'o gasto mostrado bate com a conta').toBeVisible();
  // O gestor não tem a Visão financeira nem a Gastos e notas fiscais
  await expandirMenu(g.page);
  await expect(menu(g.page).getByRole('button', { name: 'Visão financeira', exact: true })).toHaveCount(0);
  await expect(menu(g.page).getByRole('button', { name: 'Gastos e notas fiscais', exact: true })).toHaveCount(0);
  await g.ctx.close();

  // Colaborador (sem equipe): nem o menu da área, nem a Visão financeira, nem as faturas no banco
  const c = await sessao(browser, 'colaborador');
  await expandirMenu(c.page);
  await expect(menu(c.page).getByRole('button', { name: 'Custos do meu setor', exact: true }), 'colaborador sem equipe não vê o custo do setor').toHaveCount(0);
  await expect(menu(c.page).getByRole('button', { name: 'Visão financeira', exact: true })).toHaveCount(0);
  const { data: fat } = await bColab.from('faturas').select('id').eq('fornecedor_id', fornecedorId);
  expect(fat ?? [], 'colaborador não lê faturas').toHaveLength(0);
  const { data: custosColab } = await bColab.rpc('custos_area_gestor', { p_ano: ANO });
  expect(custosColab ?? [], 'colaborador sem equipe: sem custos de setor').toHaveLength(0);
  await c.ctx.close();
});
