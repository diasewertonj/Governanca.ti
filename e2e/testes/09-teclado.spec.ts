// Acessibilidade básica: uso só por teclado e rótulos ligados aos campos nas telas principais.
import { expect, test } from '@playwright/test';
import { abrirMenu, entrar } from '../apoio/comum';

test('login: rótulos ligados aos campos e entrada só pelo teclado', async ({ page }) => {
  await page.goto('/#entrar');
  const d = page.getByRole('dialog', { name: 'Entrar no Nexus' });
  // getByLabel só acha o campo se o rótulo estiver realmente ligado a ele
  await expect(d.getByLabel('E-mail')).toBeVisible();
  await expect(d.getByLabel('Senha')).toBeVisible();
  await d.getByLabel('E-mail').focus();
  await page.keyboard.type('colaborador-inexistente@demo.e2e.test');
  await page.keyboard.press('Tab');
  await page.keyboard.type('senha-errada-123');
  await page.keyboard.press('Enter');
  // Senha errada: continua na tela de entrada (não vai para o app)
  await page.waitForTimeout(3000);
  await expect(d).toBeVisible();
  await expect(page).not.toHaveURL(/\/app\//);
});

test('teclado: abrir chamado, preencher e enviar sem o mouse', async ({ page }) => {
  const titulo = `Chamado pelo teclado ${Date.now()}`;
  await entrar(page, 'colaborador');
  await page.getByRole('main').getByRole('button', { name: 'Abrir chamado' }).first().focus();
  await page.keyboard.press('Enter');
  const novo = page.getByRole('dialog', { name: 'Abrir chamado' });
  await expect(novo).toBeVisible();
  // Achado 9 (corrigido): o foco entra no primeiro campo da janela ao abrir
  await expect(novo.getByPlaceholder(/Teclado falhando/)).toBeFocused();
  await page.keyboard.type(titulo);
  await novo.getByPlaceholder(/Descreva quando o problema/).fill('Teste só com teclado.');
  // Tab fica preso dentro da janela
  for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), 'o Tab não sai da janela').toBe(true);
  // Esc pede confirmação (há texto digitado); "Continuar editando" mantém a janela e o texto
  await page.keyboard.press('Escape');
  const aviso = page.getByRole('alertdialog');
  await expect(aviso).toBeVisible();
  await aviso.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(novo).toBeVisible();
  await expect(novo.getByPlaceholder(/Teclado falhando/)).toHaveValue(titulo);
  // Esc de novo e "Descartar e continuar" fecha; o foco volta ao botão que abriu a janela
  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar e continuar' }).click();
  await expect(novo).toBeHidden();
  await expect(page.getByRole('main').getByRole('button', { name: 'Abrir chamado' }).first()).toBeFocused();
});

test('rótulos: campos das telas principais têm nome acessível', async ({ page }) => {
  await entrar(page, 'admin');
  for (const [item, grupo] of [['Equipamentos', 'Inventário'], ['Colaboradores', 'Pessoas'], ['Pedidos de compra', 'Compras']] as const) {
    await abrirMenu(page, new RegExp(`^${item}`), grupo);
    await page.waitForTimeout(800);
    const semNome = await page.evaluate(() =>
      [...document.querySelectorAll('main input:not([type=hidden]), main select, main textarea')]
        .filter((e) => (e as HTMLElement).offsetParent !== null)
        .filter((e) => !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.getAttribute('title') || (e as HTMLInputElement).labels?.length || e.closest('label')))
        .map((e) => `${e.tagName.toLowerCase()}[${e.getAttribute('placeholder') || e.getAttribute('type') || ''}]`)
    );
    expect(semNome, `campos sem nome em ${item}`).toEqual([]);
  }
});
