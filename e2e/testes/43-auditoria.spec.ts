// Auditoria de 31/12: os problemas graves que ela achou não podem voltar.
// Sem conexão ao abrir e no meio de um formulário, gasto de linha e gasto adicional editáveis,
// descarte com aviso e administrador de cliente que ficou sem login.
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { abrirMenu, ambiente, entrar, fecharBoasVindas } from '../apoio/comum';
import { exigirLocal } from '../apoio/local.mjs';

const amb = ambiente as unknown as { apiUrl: string; container: string };
exigirLocal(amb.apiUrl);
const psql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', amb.container, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-tA'], { input: sql, encoding: 'utf8' }).trim();

const ts = Date.now();
const DADOS = '**/rest/v1/**';
const derrubar = (page: Page) => page.route(DADOS, (r) => r.abort('internetdisconnected'));

test('sem conexão ao abrir: avisa, não pede senha de novo e volta com "Tentar de novo"', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await derrubar(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Não foi possível carregar os dados' })).toBeVisible({ timeout: 60_000 });
  await page.unroute(DADOS);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('complementary', { name: 'Menu principal' })).toBeVisible({ timeout: 60_000 });
});

test('conexão cai no meio do chamado: o texto digitado continua na tela', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, 'colaborador');
  await fecharBoasVindas(page);
  await page.getByRole('button', { name: /Abrir chamado|Novo chamado/ }).first().click();
  const janela = page.getByRole('dialog').last();
  const texto = `Texto que não pode sumir ${ts}`;
  const campo = janela.locator('textarea').first();
  await campo.fill(texto);
  await derrubar(page);
  // Voltar à aba faz o login se renovar e o app reler os dados
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await page.waitForTimeout(5_000);
  await expect(campo).toHaveValue(texto);
  await page.unroute(DADOS);
  await expect(campo).toHaveValue(texto);
});

test('gasto de linha e gasto adicional: dá para editar', async ({ page }) => {
  test.setTimeout(180_000);
  const forn = `forn-aud-${ts}`;
  const nfLinha = `NF-LIN-${ts}`;
  const nfAdic = `NF-ADI-${ts}`;
  psql(`begin; select set_config('app.empresa', 'emp-0001', true);
    insert into public.fornecedores (id, nome, empresa_id) values ('${forn}', 'Fornecedor Auditoria ${ts}', 'emp-0001');
    insert into public.linhas_telefonicas (id, numero, empresa_id) values ('lin-${ts}', '119${String(ts).slice(-8)}', 'emp-0001');
    insert into public.contratos (id, tipo, descricao, fornecedor_id, empresa_id, valor, inicio)
      values ('ctr-${ts}', 'suporte', 'Contrato AUD-${ts}', '${forn}', 'emp-0001', 100, current_date - 60);
    insert into public.faturas (id, linha_id, fornecedor_id, competencia, valor, vencimento, numero_documento, empresa_id)
      values ('fat-lin-${ts}', 'lin-${ts}', '${forn}', date_trunc('month', current_date)::date, 80, current_date + 5, '${nfLinha}', 'emp-0001');
    insert into public.faturas (id, contrato_id, fornecedor_id, competencia, valor, vencimento, numero_documento, empresa_id, origem_geracao, motivo_adicional)
      values ('fat-adi-${ts}', 'ctr-${ts}', '${forn}', date_trunc('month', current_date)::date, 40, current_date + 5, '${nfAdic}', 'emp-0001', 'adicional', 'Multa');
    commit;`);
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, 'Visão financeira', 'Custos da T.I.');
  await page.getByRole('button', { name: 'Gastos e notas fiscais', exact: true }).click({ timeout: 30_000 });
  for (const [nf, id, valor] of [[nfLinha, `fat-lin-${ts}`, '95'], [nfAdic, `fat-adi-${ts}`, '55']]) {
    await page.getByRole('row').filter({ hasText: nf }).getByRole('button', { name: /^Mais ações do gasto/ }).click();
    await page.getByRole('menuitem', { name: 'Editar gasto', exact: true }).click();
    const edicao = page.getByRole('dialog', { name: /^Editar gasto de/ });
    await edicao.getByLabel('Valor *', { exact: true }).fill(valor);
    await edicao.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(edicao, `edição da ${nf} grava`).toBeHidden({ timeout: 15_000 });
    expect(Number(psql(`select valor from public.faturas where id = '${id}'`))).toBe(Number(valor));
  }
});

test('plataforma: administrador que ficou sem login ganha acesso pela ficha, e formulário preenchido avisa antes de fechar', async ({ page }) => {
  test.setTimeout(180_000);
  const nome = `Conta Auditoria ${ts}`;
  const email = `aud${ts}@cliente.e2e.test`;
  await entrar(page, 'plataforma');
  await page.getByRole('button', { name: 'Nova conta' }).first().click();
  const nova = page.getByRole('dialog', { name: 'Nova conta' });
  await nova.locator('#nc-nome').fill(nome);

  // Fechar com dados pergunta; "voltar" mantém o que foi digitado
  await nova.getByRole('button', { name: 'Cancelar', exact: true }).click();
  const aviso = page.getByRole('alertdialog');
  await expect(aviso).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(aviso).toBeHidden();
  await expect(nova.locator('#nc-nome')).toHaveValue(nome);

  await nova.locator('#nc-plano').selectOption({ index: 1 });
  await nova.locator('#nc-resp').fill(`Admin Auditoria ${ts}`);
  await nova.locator('#nc-email').fill(email);
  // O serviço de logins falha só na criação da conta
  await page.route('**/functions/v1/**', (r) => r.abort('failed'));
  await nova.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await expect(nova.getByText(/Conta criada\. Ficou pendente/)).toBeVisible({ timeout: 30_000 });
  await page.unroute('**/functions/v1/**');
  await nova.getByRole('button', { name: 'Abrir a ficha da conta' }).click();

  const ficha = page.getByRole('dialog', { name: new RegExp(nome) });
  const bloco = ficha.locator('section').filter({ has: page.getByRole('heading', { name: 'Administradores sem login' }) });
  await expect(bloco).toContainText(email);
  await bloco.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(ficha.getByText('Login do administrador pronto.')).toBeVisible({ timeout: 30_000 });
  await expect(bloco).toHaveCount(0);
  expect(psql(`select count(*) from auth.users where email = '${email}'`)).toBe('1');
});
