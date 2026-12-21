// Admissão completa pela T.I.: checklist, entrega de equipamento e periférico, termo,
// assinatura "Li e concordo" do colaborador, desfazer e corrigir passo.
import { expect, test } from '@playwright/test';
import { clienteDe, entrar, menu } from '../apoio/comum';
import { abrirProcessoDe, assinarComoTI, escolherOpcao, passo, pedirAdmissao } from '../apoio/processo';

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
  await pop.getByRole('button', { name: 'Montar checklist' }).click();
  await expect(pop.getByText('0 de 8')).toBeVisible();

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

  // Equipamento (notebook). O passo "Fone de ouvido" só lista fones do estoque (não há na carga)
  await escolherOpcao(passo(pop, 'Notebook').locator('select').first(), /E2E-NB-001/);
  await passo(pop, 'Notebook').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Notebook').getByRole('button', { name: /^Desfazer/ })).toBeVisible();

  // Desfazer um passo: o notebook volta ao estoque e o passo volta a pendente
  const banco = await clienteDe('admin');
  await passo(pop, 'Notebook').getByRole('button', { name: /^Desfazer/ }).click();
  await pop.getByLabel('Motivo').fill('Escolhi o item errado');
  await pop.getByRole('button', { name: 'Desfazer', exact: true }).last().click();
  await expect(passo(pop, 'Notebook').getByRole('button', { name: 'Registrar' })).toBeVisible();
  await expect
    .poll(async () => (await banco.from('ativos').select('status').eq('tag', 'E2E-NB-001').single()).data?.status)
    .toBe('disponivel');
  // ...e corrige: registra o item certo
  await escolherOpcao(passo(pop, 'Notebook').locator('select').first(), /E2E-NB-006/);
  await passo(pop, 'Notebook').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Notebook').getByRole('button', { name: /^Desfazer/ })).toBeVisible();
  await pop.getByRole('button', { name: 'Mais ações do passo Fone de ouvido' }).click();
  await pop.getByRole('menuitem', { name: /Não se aplica/ }).click();
  await pop.getByLabel('Motivo').fill('Sem fone no estoque (E2E)');
  await pop.getByRole('button', { name: 'Marcar', exact: true }).click();

  // Acessório (sem baixa de estoque)
  await passo(pop, 'Suporte para notebook').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Suporte para notebook').getByRole('button', { name: 'Desfazer' })).toBeVisible();

  // Termo de entrega (faixa no fim do checklist): o botão abre a conferência direto
  await pop.getByRole('button', { name: /^Conferir itens e gerar/ }).click();
  const condicoes = pop.getByRole('combobox', { name: /^Condição de/ });
  for (let i = 0; i < (await condicoes.count()); i++) await condicoes.nth(i).selectOption('bom');
  await pop.getByRole('checkbox', { name: /Conferi os itens/ }).check();
  await pop.getByRole('button', { name: 'Gerar termo', exact: true }).click();
  await expect(pop.getByRole('button', { name: 'Abrir termo' }).first()).toBeVisible();
  // Com equipamento entregue, concluir exige o termo assinado (ou dispensado)
  await expect(pop.getByText(/aguardando assinatura/).first()).toBeVisible();
  await expect(pop.getByRole('button', { name: 'Concluir admissão' })).toBeDisabled();

  // O colaborador entra com a senha provisória, define a senha e assina o termo
  const ctx = await browser.newContext();
  const colab = await ctx.newPage();
  await entrar(colab, { email, senha: senhaProvisoria, uid: '', colaboradorId: null, nome });
  await expect(colab.getByText('Primeiro acesso: troque a senha provisória')).toBeVisible();
  const definitiva = `Elisa${Date.now()}x`;
  await colab.locator('#nova-senha').fill(definitiva);
  await colab.locator('#confirma-senha').fill(definitiva);
  await colab.getByRole('button', { name: 'Salvar senha e entrar' }).click();
  await menu(colab).getByRole('button', { name: /^Meu perfil/ }).click();
  await expect(colab.getByText(/Você tem \d+ termos? para ler e assinar/)).toBeVisible();
  await colab.getByRole('button', { name: 'Ler e assinar' }).click();
  await colab.getByRole('button', { name: 'Li e concordo' }).click();
  await colab.getByRole('alertdialog').getByRole('button').last().click();
  await expect(colab.getByText(/colaborador ✓/)).toBeVisible({ timeout: 15_000 });
  await ctx.close();

  // Termo assinado: agora a T.I. conclui a admissão
  await tiPage.reload();
  const pop2 = await abrirProcessoDe(tiPage, nome);
  // O termo só vale com as duas assinaturas: a T.I. assina também
  await assinarComoTI(tiPage);
  await pop2.getByRole('button', { name: 'Concluir admissão' }).click();
  await pop2.getByRole('alertdialog').getByRole('button', { name: /Concluir/ }).click();
  await expect(pop2.getByText('Concluído').first()).toBeVisible({ timeout: 15_000 });
  await ti.close();
});
