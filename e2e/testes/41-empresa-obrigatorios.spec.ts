// Configurações da empresa: campo obrigatório já preenchido não pode ser gravado vazio pela barra de salvar.
import { expect, test } from '@playwright/test';
import { abrirMenu, clienteDe, entrar } from '../apoio/comum';

test('empresa: razão social apagada não grava', async ({ page }) => {
  test.setTimeout(80_000);
  const banco = await clienteDe('admin');
  const antes = (await banco.from('configuracoes_empresa').select('razao_social').single()).data?.razao_social;
  await entrar(page, 'admin');
  await abrirMenu(page, /^Empresa e configurações/, 'Administração');
  await page.getByLabel('Razão social').fill('');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText(/Preencha antes de salvar: /)).toBeInViewport();
  await page.waitForTimeout(1500);
  expect((await banco.from('configuracoes_empresa').select('razao_social').single()).data?.razao_social).toBe(antes);
});