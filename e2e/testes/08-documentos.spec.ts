// Documentos: exportação de pedidos (CSV), "Meus dados (LGPD)" e relatório do chamado — conteúdo e acentos.
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { entrar, menu, usuarios } from '../apoio/comum';

const MOJIBAKE = /Ã[§£¡©³ª­µ]|Â[ºª°]|ï»¿/;

test('exportar pedidos de compra (CSV): abre no Excel com acentos corretos', async ({ page }) => {
  await entrar(page, 'admin');
  await menu(page).getByRole('button', { name: /^Pedidos de compra/ }).click();
  // Espera a lista carregar (o botão só aparece com os pedidos na tela) antes de exportar
  const exportar = page.getByRole('button', { name: 'Exportar CSV' });
  await expect(exportar).toBeEnabled({ timeout: 30_000 });
  const [baixa] = await Promise.all([page.waitForEvent('download', { timeout: 20_000 }), exportar.click()]);
  const bytes = fs.readFileSync((await baixa.path())!);
  // BOM UTF-8 no começo: é o que faz o Excel reconhecer os acentos
  expect([...bytes.subarray(0, 3)], 'BOM UTF-8 no início').toEqual([0xef, 0xbb, 0xbf]);
  const texto = bytes.toString('utf8');
  expect(texto).not.toMatch(MOJIBAKE);
  expect(texto.split(/\r?\n/)[0], 'cabeçalho com colunas').toMatch(/;|,/);
  expect(baixa.suggestedFilename()).toMatch(/\.csv$/);
});

test('"Meus dados (LGPD)": o arquivo baixado é JSON legível com os dados da pessoa', async ({ page }) => {
  await entrar(page, 'colaborador');
  // Menu da conta enxuto: "Meus dados (LGPD)" fica dentro de Meu perfil
  await menu(page).getByRole('button', { name: /^Meu perfil/ }).click();
  await page.getByRole('button', { name: /Meus dados \(LGPD\)/ }).click();
  const [baixa] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Baixar|Exportar|Download/ }).first().click()]);
  const texto = fs.readFileSync((await baixa.path())!, 'utf8');
  expect(texto).not.toMatch(MOJIBAKE);
  const json = JSON.parse(texto) as Record<string, unknown>;
  expect(JSON.stringify(json)).toContain(usuarios.colaborador.email);
  expect(baixa.suggestedFilename()).toMatch(/^meus-dados-.*\.json$/);
});

test('relatório do chamado abre numa janela com título, código e acentos corretos', async ({ page }) => {
  const titulo = `Relatório de impressão ${Date.now()}`;
  await entrar(page, 'colaborador');
  await page.getByRole('main').getByRole('button', { name: 'Abrir chamado' }).first().click();
  const novo = page.getByRole('dialog', { name: 'Abrir chamado' });
  await novo.getByPlaceholder(/Teclado falhando/).fill(titulo);
  await novo.getByPlaceholder(/Descreva quando o problema/).fill('A impressora não imprime acentuação: ação, coração, pão.');
  await page.locator('button[form="novo-chamado-form"]').click();
  await expect(page.getByText(titulo).first()).toBeVisible();
  // O relatório fica à vista no cabeçalho do chamado
  const [rel] = await Promise.all([page.context().waitForEvent('page'), page.getByRole('button', { name: 'Relatório', exact: true }).click()]);
  await rel.waitForLoadState();
  const html = await rel.content();
  expect(html).toContain(titulo);
  expect(html).toContain('ação, coração, pão');
  expect(await rel.locator('body').innerText()).not.toMatch(MOJIBAKE);
});
