// 31/12 · Auditoria: caminhos que faltavam — editar fornecedor, encerrar e reabrir contrato pela tela.
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { abrirMenu, ambiente, entrar, fecharBoasVindas } from '../apoio/comum';
import { exigirLocal } from '../apoio/local.mjs';

const amb = ambiente as unknown as { apiUrl: string; container: string };
exigirLocal(amb.apiUrl);
const psql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', amb.container, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-tA'], { input: sql, encoding: 'utf8' }).trim();
const ts = Date.now();

test('fornecedor: editar grava; contrato: encerrar com motivo e reabrir', async ({ page }) => {
  test.setTimeout(150_000);
  const forn = `Fornecedor E45 ${ts}`;
  psql(`begin; select set_config('app.empresa', 'emp-0001', true);
    insert into public.fornecedores (id, nome, empresa_id) values ('f45-${ts}', '${forn}', 'emp-0001');
    insert into public.contratos (id, tipo, descricao, fornecedor_id, empresa_id, valor, inicio)
      values ('c45-${ts}', 'suporte', 'Contrato E45 ${ts}', 'f45-${ts}', 'emp-0001', 100, current_date - 60);
    commit;`);
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, 'Fornecedores', 'Fornecedores e contratos');
  await page.getByRole('button', { name: new RegExp(forn) }).first().click();
  const ficha = page.getByRole('dialog', { name: new RegExp(forn) });
  await ficha.getByRole('button', { name: 'Editar fornecedor' }).click();
  const form = page.getByRole('dialog', { name: new RegExp(`Editar fornecedor ${forn}`) });
  await form.locator('#forn-cidade').fill('Campinas');
  await form.locator('button[type="submit"]').click();
  await expect(form).toHaveCount(0);
  await expect.poll(() => psql(`select cidade from public.fornecedores where id = 'f45-${ts}'`)).toBe('Campinas');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await abrirMenu(page, 'Contratos', 'Fornecedores e contratos');
  await page.getByRole('button', { name: new RegExp(`Contrato E45 ${ts}`) }).first().click();
  const contrato = page.getByRole('dialog').last();
  await contrato.getByRole('button', { name: 'Encerrar contrato' }).click();
  const pergunta = page.getByRole('alertdialog');
  await pergunta.getByRole('textbox').fill('Serviço não é mais usado');
  await pergunta.getByRole('button', { name: 'Encerrar', exact: true }).click();
  const reabrir = contrato.getByRole('button', { name: /Reabrir/ });
  await expect(reabrir).toBeVisible();
  await reabrir.click();
  await expect(contrato.getByRole('button', { name: 'Encerrar contrato' })).toBeVisible();
});