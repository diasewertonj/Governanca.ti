// Desligamento: devolução do equipamento e corte de acesso (o login deixa de entrar).
import { expect, test } from '@playwright/test';
import { clienteDe, entrar, menu, usuarios } from '../apoio/comum';
import { abrirProcessoDe, escolherOpcao, passo } from '../apoio/processo';

test('desligamento: devolução do equipamento e o login deixa de entrar', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const emailDiego = 'diego@demo.e2e.test';

  // Preparação: a T.I. dá acesso ao Diego e entrega um notebook pela ficha dele
  await entrar(page, 'admin');
  await menu(page).getByRole('button', { name: 'Pessoas e acessos', exact: true }).click();
  await page.getByPlaceholder(/Buscar por nome, e-mail/).fill('Diego');
  await page.getByRole('button', { name: 'Criar acesso' }).first().click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Criar acesso' }).click();
  const senha = (await page.locator('code.select-all').first().innerText()).trim();
  await menu(page).getByRole('button', { name: 'Colaboradores', exact: true }).click();
  await page.getByText('Diego Desligamento').filter({ visible: true }).first().click();
  await page.getByRole('button', { name: 'Entregar equipamento' }).click();
  await escolherOpcao(page.locator('#atalho-item'), /Notebook/);
  await page.getByRole('button', { name: 'Continuar', exact: true }).last().click();
  await page.getByRole('button', { name: 'Continuar', exact: true }).last().click();
  const confirmar = page.getByRole('button', { name: 'Entregar', exact: true }).last();
  await confirmar.click();
  await expect(confirmar).toBeHidden({ timeout: 10_000 });

  const { data: comDiego } = await (await clienteDe('admin')).from('ativos').select('id').eq('custodiante_id', 'e2e-desligar');
  expect(comDiego, 'o notebook ficou com o Diego').toHaveLength(1);
  const idDoNotebook = comDiego![0].id as string;

  // O RH pede o desligamento
  const rh = await browser.newContext();
  const rhPage = await rh.newPage();
  await entrar(rhPage, 'rh');
  await menu(rhPage).getByRole('button', { name: /^Admissões e desligamentos/ }).click();
  await rhPage.getByRole('button', { name: 'Novo desligamento' }).click();
  await escolherOpcao(rhPage.getByLabel(/Colaborador a ser Desligado/), /Diego/);
  await rhPage.getByLabel(/Data do Último Dia/).fill('2026-12-30');
  await rhPage.getByRole('button', { name: 'Enviar pedido de desligamento' }).click();
  // Depois de enviar, abre a ficha do pedido para o RH acompanhar
  await expect(rhPage.getByText(/Offboarding & Desligamento: Diego/)).toBeVisible({ timeout: 15_000 });
  await rh.close();

  await page.reload();
  const pop = await abrirProcessoDe(page, 'Diego');
  await pop.getByRole('button', { name: 'Montar checklist sugerido' }).click();
  await pop.getByRole('button', { name: 'Salvar checklist' }).click();
  await expect(pop.getByText('0 de 4')).toBeVisible();

  // Antes de sair, o Diego entra normalmente
  const antes = await browser.newContext();
  const diego = await antes.newPage();
  await entrar(diego, { email: emailDiego, senha, uid: '', colaboradorId: null, nome: 'Diego' });
  await expect(diego.getByText('Primeiro acesso: troque a senha provisória')).toBeVisible();
  await antes.close();

  // Devolução do equipamento (em bom estado) e destino das caixas
  await passo(pop, 'Notebook Dell Latitude 5440').getByRole('button', { name: 'Devolvido em bom estado' }).click();
  await expect(passo(pop, 'Notebook Dell Latitude 5440').getByRole('button', { name: 'Desfazer' })).toBeVisible();
  for (const titulo of ['Dados do Meu Drive', 'Caixa de e-mail']) {
    await passo(pop, titulo).getByRole('combobox', { name: 'Destino' }).selectOption({ label: 'Suspender' });
    await passo(pop, titulo).getByRole('button', { name: 'Registrar' }).click();
    await expect(passo(pop, titulo).getByRole('button', { name: 'Desfazer' })).toBeVisible();
  }
  const banco = await clienteDe('admin');
  await expect
    .poll(async () => (await banco.from('ativos').select('status, custodiante_id').eq('id', idDoNotebook).single()).data)
    .toMatchObject({ status: 'disponivel', custodiante_id: null });

  // Conclui: a pessoa fica desligada e o login deixa de entrar
  await pop.getByRole('button', { name: 'Concluir desligamento' }).click();
  await pop.getByRole('alertdialog').getByRole('button', { name: /Concluir/ }).click();
  await expect(pop.getByText('Concluído').first()).toBeVisible({ timeout: 15_000 });
  await expect
    .poll(async () => (await banco.from('colaboradores').select('status').eq('id', 'e2e-desligar').single()).data?.status)
    .not.toBe('ativo');

  const depois = await browser.newContext();
  const bloqueado = await depois.newPage();
  await bloqueado.goto('/#entrar');
  const d = bloqueado.getByRole('dialog', { name: 'Entrar no Nexus' });
  await d.getByLabel('E-mail').fill(emailDiego);
  await d.getByLabel('Senha').fill(senha);
  await d.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(bloqueado).not.toHaveURL(/\/app\//, { timeout: 8_000 });
  await depois.close();
  void usuarios;
});
