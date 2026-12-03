// Admissão completa pela T.I.: checklist, entrega de equipamento e periférico, termo,
// assinatura "Li e concordo" do colaborador, desfazer e corrigir passo.
import { expect, test } from '@playwright/test';
import { clienteDe, entrar, menu } from '../apoio/comum';
import { abrirProcessoDe, escolherOpcao, passo, pedirAdmissao } from '../apoio/processo';

test('admissão completa: checklist, entregas, termo, assinatura do colaborador e desfazer passo', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const nome = `Elisa Admitida ${Date.now()}`;
  const email = `elisa${Date.now()}@demo.e2e.test`;
  await pedirAdmissao(page, nome, email);

  const ti = await browser.newContext();
  const tiPage = await ti.newPage();
  await entrar(tiPage, 'admin');
  const pop = await abrirProcessoDe(tiPage, nome);

  // Checklist sugerido a partir do pedido do RH
  await pop.getByRole('button', { name: 'Montar checklist sugerido' }).click();
  await pop.getByRole('button', { name: 'Salvar checklist' }).click();
  await expect(pop.getByText('0 de 9')).toBeVisible();

  // Cadastro da pessoa: cria também o login com senha provisória
  await pop.getByRole('button', { name: /^Cadastrar Elisa/ }).click();
  await pop.getByRole('button', { name: 'Cadastrar e concluir o passo' }).click();
  await expect(pop.getByText('Login criado', { exact: true })).toBeVisible();
  const senhaProvisoria = (await pop.locator('code.select-all').first().innerText()).trim();
  expect(senhaProvisoria.length).toBeGreaterThanOrEqual(10);
  await pop.getByRole('button', { name: 'Pronto' }).click();

  // Contas
  for (const conta of ['Microsoft 365', 'Google Workspace', 'Slack']) {
    await passo(pop, conta).getByRole('button', { name: 'Registrar' }).click();
    await expect(passo(pop, conta).getByRole('button', { name: 'Desfazer' })).toBeVisible();
  }

  // Equipamento (notebook) e periférico (monitor no passo "Fone de ouvido")
  await escolherOpcao(passo(pop, 'Notebook').locator('select').first(), /Notebook/);
  await passo(pop, 'Notebook').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Notebook').getByRole('button', { name: 'Desfazer' })).toBeVisible();
  await escolherOpcao(passo(pop, 'Fone de ouvido').locator('select').first(), /E2E-MON-001/);
  await passo(pop, 'Fone de ouvido').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Fone de ouvido').getByRole('button', { name: 'Desfazer' })).toBeVisible();

  // Desfazer um passo: o periférico volta ao estoque e o passo volta a pendente
  const banco = await clienteDe('admin');
  await passo(pop, 'Fone de ouvido').getByRole('button', { name: 'Desfazer' }).click();
  await pop.getByLabel('Motivo').fill('Escolhi o item errado');
  await pop.getByRole('button', { name: 'Desfazer', exact: true }).last().click();
  await expect(passo(pop, 'Fone de ouvido').getByRole('button', { name: 'Registrar' })).toBeVisible();
  await expect
    .poll(async () => (await banco.from('ativos').select('status').eq('tag', 'E2E-MON-001').single()).data?.status)
    .toBe('disponivel');
  // ...e corrige: registra o item certo
  await escolherOpcao(passo(pop, 'Fone de ouvido').locator('select').first(), /E2E-MON-001/);
  await passo(pop, 'Fone de ouvido').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Fone de ouvido').getByRole('button', { name: 'Desfazer' })).toBeVisible();

  // Acessório (sem baixa de estoque)
  await passo(pop, 'Suporte para notebook').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Suporte para notebook').getByRole('button', { name: 'Desfazer' })).toBeVisible();

  // Termo de entrega: confere os itens e gera
  await pop.getByRole('button', { name: 'Conferir e gerar' }).click();
  await pop.getByRole('button', { name: /^Conferir itens e gerar/ }).click();
  const condicoes = pop.getByRole('combobox', { name: /^Condição de/ });
  for (let i = 0; i < (await condicoes.count()); i++) await condicoes.nth(i).selectOption('bom');
  await pop.getByRole('checkbox', { name: /Conferi os itens/ }).check();
  await pop.getByRole('button', { name: 'Gerar termo', exact: true }).click();
  await expect(pop.getByRole('button', { name: 'Abrir termo' }).first()).toBeVisible();
  // O "Registrar" do termo só habilita depois da assinatura: a admissão conclui com o termo pendente
  // Achado 15 (corrigido): o botão desabilitado explica por quê
  const motivoTermo = 'Disponível quando o termo estiver assinado ou dispensado; dá para concluir com o termo pendente.';
  await expect(pop.locator(`button[disabled][title="${motivoTermo}"]`)).toBeVisible();
  await expect(pop.getByText(/O processo pode ser concluído com o termo pendente/)).toBeVisible();

  await pop.getByRole('button', { name: 'Concluir admissão' }).click();
  await pop.getByRole('alertdialog').getByRole('button', { name: /Concluir/ }).click();
  await expect(pop.getByText('Concluído').first()).toBeVisible({ timeout: 15_000 });

  // O colaborador entra com a senha provisória, define a senha e assina o termo
  const ctx = await browser.newContext();
  const colab = await ctx.newPage();
  await entrar(colab, { email, senha: senhaProvisoria, uid: '', colaboradorId: null, nome });
  await expect(colab.getByText('Primeiro acesso: troque a senha provisória')).toBeVisible();
  const definitiva = `Elisa${Date.now()}x`;
  await colab.locator('#nova-senha').fill(definitiva);
  await colab.locator('#confirma-senha').fill(definitiva);
  await colab.getByRole('button', { name: 'Salvar senha e entrar' }).click();
  await menu(colab).getByRole('button', { name: /^Meus equipamentos/ }).click();
  await expect(colab.getByText(/termo\(s\) para ler e assinar/)).toBeVisible();
  await colab.getByRole('button', { name: 'Ler e assinar' }).click();
  await colab.getByRole('button', { name: 'Li e concordo' }).click();
  await colab.getByRole('alertdialog').getByRole('button').last().click();
  await expect(colab.getByText(/colaborador ✓/)).toBeVisible({ timeout: 15_000 });
  await ctx.close();
  await ti.close();
});
