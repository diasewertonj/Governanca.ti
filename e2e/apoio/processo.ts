// Apoio aos testes de admissão/desligamento: tela do processo (abre em janela própria).
import { expect, type Locator, type Page } from '@playwright/test';
import { entrar, menu } from './comum';

/** Linha de um passo do checklist (pelo título exato). */
export const passo = (p: Page, titulo: string) =>
  p.locator('div.rounded-lg.border.bg-white').filter({ has: p.getByText(titulo, { exact: true }) }).last();

/** Escolhe no select a primeira opção cujo texto bate com o padrão; devolve o texto. */
export async function escolherOpcao(select: Locator, padrao: RegExp): Promise<string> {
  await expect(select).toBeVisible();
  const textos = await select.locator('option').allInnerTexts();
  const alvo = textos.find((t) => padrao.test(t));
  expect(alvo, `opção ${padrao} no select`).toBeTruthy();
  await select.selectOption({ label: alvo! });
  return alvo!;
}

/** O RH pede a admissão. */
export async function pedirAdmissao(page: Page, nome: string, email: string) {
  await entrar(page, 'rh');
  await menu(page).getByRole('button', { name: /^Admissões e desligamentos/ }).click();
  await page.getByRole('button', { name: 'Nova admissão' }).click();
  await page.getByLabel('Nome completo').fill(nome);
  await page.getByLabel(/E-mail corporativo sugerido/).fill(email);
  await page.getByLabel(/Cargo/).first().fill('Analista comercial');
  await page.getByLabel('Setor *').selectOption({ label: 'Comercial' });
  await page.getByLabel(/Data de início prevista/).fill('2027-01-04');
  await page.getByRole('button', { name: 'Enviar pedido de admissão' }).click();
  await expect(page.getByRole('button', { name: 'Enviar pedido de admissão' })).toBeHidden();
}

/** A T.I. abre o processo da pessoa na janela própria (pop-up). */
export async function abrirProcessoDe(page: Page, nome: string): Promise<Page> {
  await menu(page).getByRole('button', { name: /^Admissões e desligamentos/ }).click();
  await page.getByPlaceholder(/Buscar pessoa ou código/).fill(nome);
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: /^Abrir o processo/ }).first().click()]);
  await pop.waitForLoadState();
  return pop;
}
