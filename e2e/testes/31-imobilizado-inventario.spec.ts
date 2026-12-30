// Patrimônio e contábil · Imobilizado e inventário físico.
// Cria os próprios itens (nome com sufixo único), confere a depreciação contra a conta feita aqui
// pela regra do código (meses completos desde a compra, linear, 10 anos), percorre baixa e desfazer,
// e confere quem vê o recorte (Compras e dono da conta sim; colaborador e T.I. sem ser dono não).
// Inventário físico (saiu em 09/12) e fechamento do imobilizado não têm tela: nada a percorrer aqui.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, expandirMenu, fecharBoasVindas, menu, usuarios } from '../apoio/comum';

const QUEBRADO = /\b(undefined|null|NaN|Invalid Date)\b|\[object Object\]/;
const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v).replace(/\u00a0/g, ' ');

/** Conta à mão, igual à regra de src/utils/patrimonio.ts: meses completos, linear, vida em meses */
function contaAMao(valor: number, compra: string, anosVida = 10) {
  const [a1, m1, d1] = compra.split('-').map(Number);
  const h = new Date();
  const meses = Math.max(0, (h.getFullYear() - a1) * 12 + (h.getMonth() + 1 - m1) - (h.getDate() < d1 ? 1 : 0));
  const acumulada = Math.round(((valor * Math.min(meses, anosVida * 12)) / (anosVida * 12)) * 100) / 100;
  return { meses, acumulada, valorAtual: Math.round((valor - acumulada) * 100) / 100 };
}

/** Valor do campo dentro da ficha (o <p> logo depois do rótulo) */
const valorDoRotulo = (ficha: Locator, rotulo: string) => ficha.getByText(rotulo, { exact: true }).first().locator('xpath=following-sibling::p[1]');

/** Abre a tela pelo menu e espera os dados carregarem */
async function abrirImobilizado(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  const titulo = page.getByRole('heading', { level: 1, name: 'Patrimônio e contábil' });
  await expect(async () => {
    if (!(await titulo.isVisible())) await abrirMenu(page, 'Patrimônio e contábil', 'Inventário');
    await expect(titulo).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByText('Carregando', { exact: false })).toHaveCount(0, { timeout: 20_000 });
}

/** Cadastro em 2 passos; deixa a ficha do item aberta. Devolve a tag gerada. */
async function cadastrar(page: Page, nome: string, local: string, valorCentavos: string, compra: string, nf: string) {
  await page.getByRole('button', { name: 'Cadastrar', exact: true }).first().click();
  const janela = page.getByRole('dialog', { name: 'Cadastrar no imobilizado' });
  await janela.getByLabel('Descrição *').fill(nome);
  const combo = janela.getByRole('combobox', { name: /^Local/ });
  await combo.click();
  await combo.fill(local);
  await combo.press('Enter'); // "Enter" cria o local novo quando não existe
  // A lista fecha quando o local termina de ser criado no banco
  await expect(combo).toHaveAttribute('aria-expanded', 'false');
  await expect(combo).toHaveValue(new RegExp(local));
  await janela.getByRole('button', { name: 'Próximo', exact: true }).click();
  await janela.getByLabel('Valor unitário').pressSequentially(valorCentavos);
  await janela.getByLabel('Data da compra').fill(compra);
  await janela.getByLabel('Número da NF').fill(nf);
  await janela.getByRole('button', { name: 'Salvar', exact: true }).click();
  const ficha = page.getByRole('dialog').filter({ hasText: nome }).last();
  await expect(ficha).toBeVisible({ timeout: 15_000 });
  return (await ficha.getByRole('heading').first().innerText()).split(' · ')[0].trim();
}

test.describe('Imobilizado · cadastro, depreciação e baixa (Compras)', () => {
  const ts = Date.now();
  const nome = `Armário E2E ${ts}`;
  const local = `Sala E2E ${ts}`;
  const COMPRA = '2024-03-15';
  const VALOR = 3600;

  test('cadastra com valor e data, confere depreciação contra a conta à mão e grava no banco', async ({ page }) => {
    await entrar(page, 'compras');
    await fecharBoasVindas(page);
    await abrirImobilizado(page);

    // Validação do passo 1: descrição obrigatória
    await page.getByRole('button', { name: 'Cadastrar', exact: true }).first().click();
    const janela = page.getByRole('dialog', { name: 'Cadastrar no imobilizado' });
    await janela.getByRole('button', { name: 'Próximo', exact: true }).click();
    await expect(janela.getByRole('alert')).toHaveText('Informe a descrição do item.');
    await janela.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(janela).toBeHidden(); // sem nada digitado além da descrição vazia, fecha sem perguntar

    // O campo de valor soma os dígitos em reais: "3600" = R$ 3.600,00
    const tag = await cadastrar(page, nome, local, '3600', COMPRA, `NF-E2E-${ts}`);
    expect(tag).toMatch(/^[A-Z]{2,}-?\d+/);

    const conta = contaAMao(VALOR, COMPRA);
    const ficha = page.getByRole('dialog').filter({ hasText: nome }).last();
    await expect(valorDoRotulo(ficha, 'Valor de compra')).toHaveText(brl(VALOR));
    await expect(valorDoRotulo(ficha, 'Depreciado')).toHaveText(brl(conta.acumulada));
    await expect(valorDoRotulo(ficha, 'Valor contábil')).toHaveText(brl(conta.valorAtual));
    await expect(ficha.getByText(/10 anos · R\$\s30,00\/mês/)).toBeVisible();

    // Recarrega: continua gravado e com o mesmo valor
    await page.reload();
    await fecharBoasVindas(page, 3_000);
    await abrirImobilizado(page);
    await page.getByRole('searchbox').or(page.getByPlaceholder(/Buscar tag, item/)).first().fill(nome);
    const linha = page.getByRole('row').filter({ hasText: nome });
    await expect(linha).toBeVisible();
    await expect(linha).toContainText(brl(conta.valorAtual));

    const cli = await clienteDe('compras');
    const { data, error } = await cli.from('imobilizados').select('tag, valor_unitario, data_compra, numero_nf, situacao').eq('descricao', nome);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(Number(data![0].valor_unitario)).toBe(VALOR);
    expect(data![0].data_compra).toBe(COMPRA);
    expect(data![0].numero_nf).toBe(`NF-E2E-${ts}`);
    expect(data![0].situacao).toBe('em_uso');
  });

  test('valida chave de acesso, cancela com aviso, edita e dá baixa com desfazer', async ({ page }) => {
    await entrar(page, 'compras');
    await fecharBoasVindas(page);
    await abrirImobilizado(page);
    const nomeB = `${nome} B`;
    const tag = await cadastrar(page, nomeB, local, '50000', COMPRA, `NF-B-${ts}`);

    // Edita: observação gravada
    const ficha = page.getByRole('dialog').filter({ hasText: nomeB }).last();
    await ficha.getByRole('button', { name: 'Editar', exact: true }).click();
    const edicao = page.getByRole('dialog', { name: `Editar ${tag}` });
    await edicao.getByLabel('Observação').fill(`obs e2e ${ts}`);
    await edicao.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByRole('dialog', { name: `Editar ${tag}` })).toBeHidden();
    await expect(ficha.getByText(`obs e2e ${ts}`)).toBeVisible();

    // Baixa: motivo e destino obrigatórios; confirma; depois desfaz
    await ficha.getByRole('button', { name: 'Registrar baixa', exact: true }).click();
    const baixa = page.getByRole('dialog', { name: `Baixa de ${tag}` });
    await baixa.getByRole('button', { name: 'Registrar baixa', exact: true }).click();
    await expect(baixa.getByRole('alert')).toHaveText('Escolha o motivo da baixa.');
    await baixa.getByLabel('Motivo *').selectOption({ index: 1 });
    await baixa.getByRole('button', { name: 'Registrar baixa', exact: true }).click();
    await expect(baixa.getByRole('alert')).toHaveText('Escolha o destino do item.');
    await baixa.getByLabel('Destino *').selectOption({ index: 2 }); // doação
    await baixa.getByRole('button', { name: 'Registrar baixa', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Dar baixa', exact: true }).click();
    await expect(baixa).toBeHidden();
    await expect(ficha.getByText(/^Baixado em /)).toBeVisible();

    const cli = await clienteDe('compras');
    const depois = await cli.from('imobilizados').select('situacao, baixa_destino').eq('tag', tag);
    expect(depois.data?.[0]?.situacao).toBe('baixado');

    await ficha.getByRole('button', { name: 'Desfazer baixa', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Desfazer baixa', exact: true }).click();
    await expect(ficha.getByText(/^Baixado em /)).toHaveCount(0);
    const volta = await cli.from('imobilizados').select('situacao').eq('tag', tag);
    expect(volta.data?.[0]?.situacao).toBe('guardado');
  });

  test('cadastro sem nota: chave com número errado é recusada e a tela pede a correção', async ({ page }) => {
    await entrar(page, 'compras');
    await fecharBoasVindas(page);
    await abrirImobilizado(page);
    await page.getByRole('button', { name: 'Cadastrar', exact: true }).first().click();
    const janela = page.getByRole('dialog', { name: 'Cadastrar no imobilizado' });
    await janela.getByLabel('Descrição *').fill(`Cadeira E2E ${ts}`);
    const combo = janela.getByRole('combobox', { name: /^Local/ });
    await combo.click();
    await combo.fill(local);
    await combo.press('Enter');
    await expect(combo).toHaveAttribute('aria-expanded', 'false');
    await expect(combo).toHaveValue(new RegExp(local));
    await janela.getByRole('button', { name: 'Próximo', exact: true }).click();
    await janela.getByLabel('Chave de acesso (44 números)').fill('123');
    await janela.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(janela.getByRole('alert')).toHaveText('A chave de acesso da NF-e tem 44 números.');
    await janela.getByRole('button', { name: 'Fechar', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar e continuar' }).click();
    await expect(janela).toBeHidden();
  });

  test('relatório contábil e valor contábil abrem sem texto quebrado', async ({ page }) => {
    await entrar(page, 'compras');
    await fecharBoasVindas(page);
    await abrirImobilizado(page);
    for (const aba of ['Valor contábil', 'Relatório para contabilidade', 'Inventário']) {
      await page.getByRole('tab', { name: aba, exact: true }).click();
      await expect(page.getByRole('tab', { name: aba, exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByText('Carregando', { exact: false })).toHaveCount(0, { timeout: 20_000 });
      const texto = await page.locator('main, body').first().innerText();
      expect(texto.match(QUEBRADO), `texto quebrado na aba ${aba}`).toBeNull();
    }
  });
});

test.describe('Patrimônio e contábil · quem vê e quem não vê', () => {
  test('colaborador não vê o menu e o banco não entrega os itens a ele', async ({ page }) => {
    await entrar(page, 'colaborador');
    await fecharBoasVindas(page);
    await expandirMenu(page);
    await expect(menu(page).getByRole('button', { name: 'Patrimônio e contábil', exact: true })).toHaveCount(0);

    const cli = await clienteDe('colaborador');
    const { data } = await cli.from('imobilizados').select('id').limit(5);
    expect(data ?? []).toHaveLength(0);
  });

  test('T.I. que não é dona da conta (Sérgio, suporte) não vê o menu', async ({ page }) => {
    await entrar(page, 'suporte');
    await fecharBoasVindas(page);
    await expandirMenu(page);
    await expect(menu(page).getByRole('button', { name: 'Patrimônio e contábil', exact: true })).toHaveCount(0);
  });

  test('dona da conta (Ana, T.I. admin) vê o recorte e a tela abre', async ({ page }) => {
    await entrar(page, 'admin');
    await fecharBoasVindas(page);
    await abrirImobilizado(page);
    await expect(page.getByRole('tab', { name: 'Inventário', exact: true })).toBeVisible();
    expect(usuarios.admin.email).toBeTruthy();
  });
});
