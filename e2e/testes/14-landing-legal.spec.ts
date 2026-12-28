// Seção 47 · Landing: planos vindos do banco, perguntas frequentes, páginas legais e o cadastro
// do teste grátis com aceite obrigatório (grava versão, data e hora).
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';

function sqlLocal(sql: string) {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_nexus-e2e', 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-tA'], {
    input: sql,
    encoding: 'utf8',
  }).trim();
}

/** A função de servidor local só libera as origens de produção e 3000/3010: o teste repassa a chamada */
async function liberarCadastro(page: Page) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
  await page.route('**/functions/v1/cadastrar-conta', async (rota) => {
    if (rota.request().method() === 'OPTIONS') return rota.fulfill({ status: 204, headers: cors });
    // localmente não há a borda que envia cf-connecting-ip
    const resp = await rota.fetch({ headers: { ...rota.request().headers(), 'cf-connecting-ip': '203.0.113.14' } });
    return rota.fulfill({ response: resp, headers: { ...resp.headers(), ...cors } });
  });
}

test('landing: planos do banco, sob consulta sem preço e perguntas frequentes', async ({ page }) => {
  sqlLocal(`update public.planos set preco_assento = 0 where id = 'profissional';
            update public.planos set preco_assento = 19.9, minimo_assentos = 1 where id = 'essencial';`);
  await page.goto('/');
  const planos = page.locator('#planos');
  await expect(planos.getByText('14 dias grátis em qualquer plano, sem cartão')).toBeVisible();
  await expect(planos.getByRole('heading', { name: 'Essencial' })).toBeVisible();
  await expect(planos.getByText('R$ 19,90')).toBeVisible();
  await expect(planos.getByRole('heading', { name: 'Profissional' })).toBeVisible();
  await expect(planos.getByText('Para várias empresas')).toBeVisible();
  await expect(planos.getByText('Sob consulta')).toBeVisible();

  const faq = page.locator('#perguntas');
  await faq.getByText('Quem conta como pessoa').click();
  await expect(faq.getByText(/Desligados e externos/)).toBeVisible();

  for (const [link, titulo] of [
    ['Termos de uso', 'Termos de uso'],
    ['Política de privacidade', 'Política de privacidade'],
    ['Acordo de tratamento de dados', 'Acordo de tratamento de dados'],
  ]) {
    await page.goto('/');
    await page.locator('footer').getByRole('link', { name: link, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
    await expect(page.getByText(/Versão 1\.1 · vigente desde 28\/12\/2026/)).toBeVisible();
  }
});

test('páginas legais mostram "[a definir]" e, depois de preenchido, os dados do fornecedor', async ({ page }) => {
  sqlLocal(`update public.plataforma_config set razao_social = null, cnpj = null where id;`);
  await page.goto('/termos');
  await expect(page.getByText('[a definir]').first()).toBeVisible();
  sqlLocal(`update public.plataforma_config set razao_social = 'Nexus Teste Ltda', cnpj = '11.222.333/0001-44' where id;`);
  await page.goto('/privacidade');
  await expect(page.getByText(/Nexus Teste Ltda, CNPJ 11\.222\.333\/0001-44/).first()).toBeVisible();
  await page.goto('/dpa');
  await expect(page.getByRole('heading', { name: '5. Suboperadores' })).toBeVisible();
});

test('cadastro do teste grátis exige o aceite e grava versão, data e hora', async ({ page }) => {
  await liberarCadastro(page);
  const email = `aceite${Date.now()}@site.e2e.test`;
  await page.goto('/#teste-gratis');
  const form = page.locator('#teste-gratis');
  await form.getByLabel('Seu nome *').fill('Paula Aceite');
  await form.getByLabel('E-mail de trabalho *').fill(email);
  await form.getByLabel('Empresa *').fill('Aceite SA');
  await form.getByRole('button', { name: 'Começar teste grátis' }).click();
  await expect(form.getByText('Para criar a conta, aceite os Termos de uso e a Política de privacidade.')).toBeVisible();
  await expect(form.getByRole('link', { name: 'Termos de uso' })).toHaveAttribute('href', '/termos');

  await form.getByRole('checkbox', { name: /Li e aceito os/ }).check();
  await form.getByRole('button', { name: 'Começar teste grátis' }).click();
  await expect(page.getByText('Conta criada. Confira seu e-mail.')).toBeVisible({ timeout: 30_000 });
  const gravado = sqlLocal(
    // boolean como texto muda entre versões do Postgres ('t' x 'true'): converte explícito
    `select a.versao || '|' || a.contexto || '|' || case when a.aceito_em > now() - interval '5 minutes' then 't' else 'f' end || '|' || c.termos_versao
       from public.aceites_termos a join public.contas c on c.id = a.conta_id where a.email = '${email}'`
  );
  expect(gravado).toBe('1.1|cadastro_site|t|1.1');
});
