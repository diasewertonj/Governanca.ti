// 31/12 · Uso como pessoa: Voltar do navegador, recarregar, queda de internet, campos só com espaço
// e as janelas da plataforma no celular.
import { expect, test, type Page } from '@playwright/test';
import { abrirMenu, entrar, fecharBoasVindas } from '../apoio/comum';

const titulo = (page: Page, nome: string | RegExp) => page.getByRole('heading', { name: nome }).first();
const abrirNovoChamado = async (page: Page) => {
  await page.getByRole('button', { name: /Abrir chamado|Novo chamado/ }).first().click();
  const janela = page.getByRole('dialog').last();
  await expect(janela.locator('textarea').first()).toBeVisible();
  return janela;
};

test('Voltar do navegador: troca de tela, fecha janela e não derruba para o login', async ({ page }) => {
  test.setTimeout(150_000);
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, 'Colaboradores', 'Pessoas');
  await expect(titulo(page, 'Colaboradores')).toBeVisible();
  await abrirMenu(page, /^Lembretes\b/, 'Atendimento');
  await expect(titulo(page, 'Lembretes')).toBeVisible();

  await page.goBack();
  await expect(titulo(page, 'Colaboradores')).toBeVisible();
  await page.goForward();
  await expect(titulo(page, 'Lembretes')).toBeVisible();
  // Recarregar mantém a tela
  await page.reload();
  await expect(titulo(page, 'Lembretes')).toBeVisible({ timeout: 30_000 });

  // Com janela aberta, Voltar fecha só a janela (duas vezes seguidas, para o histórico não se perder)
  await abrirMenu(page, 'Colaboradores', 'Pessoas');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Novo colaborador' }).first().click();
    await expect(page.getByRole('dialog').last()).toBeVisible();
    await page.evaluate(() => window.history.back());
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(titulo(page, 'Colaboradores')).toBeVisible();
  }
  await page.goBack();
  await expect(titulo(page, 'Lembretes')).toBeVisible();
});

test('Voltar na primeira tela com texto digitado: pergunta e guarda o texto', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, 'colaborador');
  await fecharBoasVindas(page);
  const janela = await abrirNovoChamado(page);
  const campo = janela.locator('textarea').first();
  await campo.fill('Texto que não pode sumir');
  await page.evaluate(() => window.history.back());
  const aviso = page.getByRole('alertdialog');
  await expect(aviso).toBeVisible();
  await aviso.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(campo).toHaveValue('Texto que não pode sumir');
  await page.evaluate(() => window.history.back());
  await aviso.getByRole('button', { name: 'Descartar e continuar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/app\//);
});

test('chamado: só espaços diz o que falta; sem internet a mensagem é clara e nada se perde', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, 'colaborador');
  await fecharBoasVindas(page);
  const janela = await abrirNovoChamado(page);
  const assunto = janela.getByLabel(/^(Título|Assunto)/).first();
  const texto = janela.locator('textarea').first();
  const enviar = janela.getByRole('button', { name: 'Abrir chamado', exact: true });
  await assunto.fill('     ');
  await texto.fill('     ');
  await enviar.click();
  await expect(janela.getByText('Escreva o título e a descrição do chamado.')).toBeVisible();

  await assunto.fill('Sem internet no meio');
  await texto.fill('Descrição que precisa ficar');
  await page.route('**/rest/v1/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.abort('internetdisconnected')));
  await enviar.click();
  await expect(page.getByText(/Sem conexão com o servidor/).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Failed to fetch/)).toHaveCount(0);
  await expect(texto).toHaveValue('Descrição que precisa ficar');
  await expect(enviar).toBeEnabled();
});

test('plataforma no celular: menu da conta dentro da tela, plano legível e pagamento protegido', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, 'plataforma');
  await page.getByRole('tab', { name: 'Planos' }).or(page.getByRole('button', { name: 'Planos', exact: true })).first().click();
  const nome = page.getByText('Profissional', { exact: true }).first();
  await expect(nome).toBeVisible();
  expect((await nome.boundingBox())!.width, 'nome do plano não quebra letra por letra').toBeGreaterThan(60);
  await page.screenshot({ path: process.env.E2E_FOTOS ? process.env.E2E_FOTOS + '/cel-planos.png' : undefined });
  // Conta de cliente própria (a Demo é a interna e não tem esse menu); o serviço de logins falha de propósito
  const nomeConta = `Conta Celular ${Date.now()}`;
  await page.getByRole('tab', { name: /^Contas/ }).or(page.getByRole('button', { name: /^Contas/ })).first().click();
  await page.getByRole('button', { name: 'Nova conta' }).first().click();
  const nova = page.getByRole('dialog', { name: 'Nova conta' });
  await nova.locator('#nc-nome').fill(nomeConta);
  await nova.locator('#nc-plano').selectOption({ index: 1 });
  await nova.locator('#nc-resp').fill('Admin Celular');
  await nova.locator('#nc-email').fill(`cel${Date.now()}@cliente.e2e.test`);
  await page.route('**/functions/v1/**', (r) => r.abort('failed'));
  await nova.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await nova.getByRole('button', { name: 'Abrir a ficha da conta' }).click({ timeout: 30_000 });
  await page.unroute('**/functions/v1/**');
  const ficha = page.getByRole('dialog', { name: new RegExp(nomeConta) });
  await expect(ficha).toBeVisible();
  await ficha.getByRole('button', { name: /^Mais ações/ }).first().click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await page.screenshot({ path: process.env.E2E_FOTOS ? process.env.E2E_FOTOS + '/cel-menu.png' : undefined });
  const caixa = (await menu.boundingBox())!;
  expect(caixa.x).toBeGreaterThanOrEqual(0);
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(375);
  await page.keyboard.press('Escape');

  await ficha.getByRole('button', { name: /Registrar pagamento/ }).first().click();
  const pg = page.getByRole('dialog', { name: /^Registrar pagamento/ });
  await pg.getByLabel(/^Valor pago/).fill('0');
  await pg.getByRole('button', { name: 'Registrar pagamento', exact: true }).click();
  await expect(pg.getByText('Informe o valor pago.')).toBeVisible();
  await pg.getByLabel('Observação').fill('NF 123');
  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar e continuar' }).click();
  await expect(pg).toHaveCount(0);
});

test('quantidade do pedido: dá para apagar e digitar outra', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, 'colaborador');
  await fecharBoasVindas(page);
  await abrirMenu(page, /^Pedidos de compra\b/);
  await page.getByRole('button', { name: /^(Novo pedido|Pedir compra)/ }).first().click();
  const qtd = page.getByRole('dialog').last().getByLabel('Quantidade', { exact: true }).first();
  await qtd.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('5');
  await expect(qtd).toHaveValue('5');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await expect(qtd, 'vazio volta ao último valor').toHaveValue('5');
});

test('novo acessório: Esc pergunta antes de descartar', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, 'Equipamentos', 'Inventário');
  await page.getByRole('tab', { name: /^Acessórios/ }).or(page.getByRole('button', { name: /^Acessórios/ })).first().click();
  await page.getByRole('button', { name: /^Novo acessório/ }).first().click();
  const nome = page.locator('#est-nome');
  await nome.fill('Acessório digitado');
  await page.keyboard.press('Escape');
  const aviso = page.getByRole('alertdialog');
  await aviso.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(nome).toHaveValue('Acessório digitado');
});

test('celular: a página não rola de lado no Monitoramento', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, /^Monitoramento\b/, 'Atendimento');
  await expect(titulo(page, 'Monitoramento')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
});

test('abrir chamado: cursor no título, sem lista aberta por cima', async ({ page }) => {
  test.setTimeout(90_000);
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, /^Chamados\b/, 'Atendimento');
  await page.getByRole('main').getByRole('button', { name: /Abrir chamado|Novo chamado/ }).first().click();
  await expect(page.locator('#novo-chamado-titulo-campo')).toBeFocused();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});