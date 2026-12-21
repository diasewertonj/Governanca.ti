// Pedido de compra completo: pedido, aprovação, cotação, compra, recebimento com conferência.
import { expect, test, type Browser } from '@playwright/test';
import { clienteDe, cotarPedido, entrar, menu, semRealtime, type Perfil } from '../apoio/comum';

async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  await menu(page).getByRole('button', { name: /^Pedidos de compra/ }).click();
  return { ctx, page };
}

test('pedido de compra completo até o recebimento', async ({ browser }) => {
  test.setTimeout(240_000);
  const titulo = `Monitor extra ${Date.now()}`;
  const colab = await sessao(browser, 'colaborador');
  await colab.page.getByRole('button', { name: 'Novo pedido de compra' }).click();
  const form = colab.page.getByRole('dialog', { name: 'Novo pedido de compra' });
  await form.getByLabel('O que precisa ser comprado').fill(titulo);
  await form.getByLabel(/Para que é/).fill('Segundo monitor para conferir planilhas.');
  await form.getByLabel('Descrição', { exact: true }).first().fill('Monitor 24 polegadas');
  // Setor não vem pré-preenchido: quem pede escolhe
  await form.getByLabel(/^Setor/).selectOption({ index: 1 });
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form).toBeHidden();

  const ti = await sessao(browser, 'admin');
  await ti.page.getByText(titulo).filter({ visible: true }).first().click();
  await cotarPedido(ti.page, '1200');
  // Aprovação registrada pelo admin da T.I. (o gestor aprovando ele mesmo está no spec 17)
  await ti.page.getByRole('button', { name: 'Registrar aprovação' }).first().click();
  await ti.page.getByLabel('Aprovado por').selectOption({ label: 'Gustavo Gestor (gestor de quem pediu)' });
  await ti.page.getByLabel('Como foi a aprovação').selectOption({ label: 'no sistema' });
  await ti.page.getByRole('button', { name: /^Aprovado: seguir para compra/ }).click();
  await expect(ti.page.getByText(/^Aprovado · /).first()).toBeVisible({ timeout: 10_000 });

  const compras = await sessao(browser, 'compras');
  await compras.page.getByText(titulo).filter({ visible: true }).first().click();
  await compras.page.getByRole('button', { name: 'Registrar compra', exact: true }).first().click();
  const c = compras.page;
  await c.getByLabel(/^Fornecedor do cadastro/).selectOption({ label: 'Dell Computadores do Brasil' });
  await c.getByLabel('Número da NF').fill('NF-9001');
  await c.locator('#compra-data').fill('2026-12-02');
  await c.locator('#compra-venc').fill('2026-12-20');
  await c.getByLabel('Forma de pagamento').selectOption({ label: 'PIX' });
  await c.getByRole('button', { name: /^Registrar compra \(/ }).click();
  await c.getByRole('alertdialog').getByRole('button', { name: 'Registrar compra', exact: true }).click();
  await expect(c.getByText(/^Comprado · /).first()).toBeVisible({ timeout: 10_000 });
  await ti.page.reload();
  await menu(ti.page).getByRole('button', { name: /^Pedidos de compra/ }).click();
  await ti.page.getByText(titulo).filter({ visible: true }).first().click();
  await expect(ti.page.getByText(/^Comprado · /).first()).toBeVisible({ timeout: 15_000 });
  // Conversa do pedido ao vivo entre dois navegadores (T.I. escreve, Compras vê sem recarregar)
  const msgTi = `Chegou o monitor, vou conferir ${Date.now()}`;
  await ti.page.getByRole('textbox', { name: 'Mensagem' }).fill(msgTi);
  await ti.page.getByRole('button', { name: 'Enviar', exact: true }).click();
  if (!semRealtime) await expect(compras.page.getByText(msgTi).first()).toBeVisible({ timeout: 15_000 });
  else await expect(ti.page.getByText(msgTi).first()).toBeVisible();
  await ti.page.getByRole('button', { name: /Registrar recebimento/ }).first().click();
  // Conferência: os dados da nota vêm prontos do registro da compra
  const rec = ti.page.getByRole('dialog').filter({ has: ti.page.getByRole('heading', { name: 'Registrar recebimento', level: 2 }) });
  await expect(rec.locator('#rec-nf')).toHaveValue('NF-9001');
  await expect(rec.locator('#rec-data')).toHaveValue('2026-12-02');
  await rec.getByLabel(/^Número de série/).last().fill(`SN-${Date.now()}`);
  await rec.getByLabel('Marca', { exact: true }).last().fill('Dell');
  await rec.getByLabel('Modelo', { exact: true }).last().fill('P2422H');
  await rec.getByLabel('Nome', { exact: true }).last().fill('Monitor extra recebido');
  // Destino: estoque (o teste confere o equipamento disponível)
  await rec.getByLabel('Destino desta unidade').last().selectOption('');
  await rec.getByRole('button', { name: 'Registrar recebimento', exact: true }).last().click();
  const conf = ti.page.getByRole('alertdialog');
  if (await conf.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await conf.getByRole('button', { name: 'Registrar recebimento', exact: true }).click();

  // O equipamento entra no inventário, disponível; a compra gerou a fatura
  const banco = await clienteDe('admin');
  await expect
    .poll(async () => (await banco.from('ativos').select('id').eq('nome', 'Monitor extra recebido').eq('status', 'disponivel')).data?.length ?? 0, { timeout: 15_000 })
    .toBeGreaterThan(0);
  const { data: faturas } = await banco.from('faturas').select('*');
  expect(JSON.stringify(faturas ?? []), 'a compra gera a fatura com a NF').toContain('NF-9001');

  await Promise.all([colab.ctx.close(), ti.ctx.close(), compras.ctx.close()]);
});
