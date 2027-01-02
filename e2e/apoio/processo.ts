// Apoio aos testes de admissão/desligamento: tela do processo (abre em janela própria).
import { expect, type Locator, type Page } from '@playwright/test';
import { abrirMenu, entrar, escolherData, escolherPessoa } from './comum';


/** Linha de um passo do checklist (pelo título exato). */
export const passo = (p: Page, titulo: string) =>
  p.locator('div.rounded-lg.border.bg-white').filter({ has: p.getByText(titulo, { exact: true }) }).last();

/** Escolhe no select a primeira opção cujo texto bate com o padrão; devolve o texto. */
export async function escolherOpcao(select: Locator, padrao: RegExp): Promise<string> {
  await expect(select).toBeVisible();
  if ((await select.evaluate((e) => e.tagName)) === 'INPUT') return escolherPessoa(select, padrao);
  const textos = await select.locator('option').allInnerTexts();
  const alvo = textos.find((t) => padrao.test(t));
  expect(alvo, `opção ${padrao} no select`).toBeTruthy();
  await select.selectOption({ label: alvo! });
  return alvo!;
}

/** O RH pede a admissão (já logado com `jaLogado`; senão entra como RH). */
export async function pedirAdmissao(
  page: Page,
  nome: string,
  email: string,
  opcoes: { gestor?: RegExp; jaLogado?: boolean; antesDeEnviar?: (p: Page) => Promise<void> } = {}
) {
  if (!opcoes.jaLogado) await entrar(page, 'rh');
  await abrirMenu(page, /^Admissões e desligamentos/, 'Pessoas');
  await page.getByRole('button', { name: 'Nova admissão' }).click();
  await page.getByLabel('Nome completo').fill(nome);
  await page.getByLabel(/E-mail corporativo/).fill(email);
  await page.getByLabel(/Cargo/).first().fill('Analista comercial');
  await page.keyboard.press('Tab'); // fecha a lista de cargos, que cobre os campos de baixo
  await page.getByLabel('Setor *').selectOption({ label: 'Comercial' });
  if (opcoes.gestor) await escolherOpcao(page.locator('#rh-campo-10'), opcoes.gestor);
  // Seletor de data próprio (botão + calendário), não é mais input type=date
  await escolherData(page, page.locator('#rh-campo-11'), '2027-01-04');
  if (opcoes.antesDeEnviar) await opcoes.antesDeEnviar(page);
  await page.getByRole('button', { name: 'Enviar pedido de admissão' }).click();
  await expect(page.getByRole('button', { name: 'Enviar pedido de admissão' })).toBeHidden();
}

/** O RH pede o desligamento (já logado como RH). Devolve depois de abrir a ficha do pedido. */
export async function pedirDesligamento(
  page: Page,
  quem: RegExp,
  ultimoDia: string,
  opcoes: { redirecionarPara?: RegExp; drivePara?: RegExp; tipo?: RegExp } = {}
) {
  await abrirMenu(page, /^Admissões e desligamentos/, 'Pessoas');
  await page.getByRole('button', { name: 'Novo desligamento' }).click();
  await escolherOpcao(page.getByLabel(/^Quem sai( \*)?$/), quem);
  await escolherData(page, page.locator('#rh-campo-2'), ultimoDia);
  // 22/12: tipo do desligamento é obrigatório
  await escolherOpcao(page.getByLabel('Tipo de desligamento *'), opcoes.tipo || /sem justa causa/i);
  if (opcoes.redirecionarPara) {
    await page.getByRole('checkbox', { name: /Redirecionar e-mails/ }).check();
    await escolherOpcao(page.locator('#rh-campo-3'), opcoes.redirecionarPara);
  }
  if (opcoes.drivePara) {
    await page.getByRole('checkbox', { name: /Passar os arquivos do Drive/ }).check();
    await escolherOpcao(page.locator('#rh-campo-4'), opcoes.drivePara);
  }
  await page.getByRole('button', { name: 'Enviar pedido de desligamento' }).click();
}

/**
 * Termo/recibo só vale com as duas assinaturas (aceitar_termo: colaborador + T.I.).
 * Com o processo aberto, a T.I. abre o termo, assina e fecha a janela do termo.
 */
export async function assinarComoTI(page: Page) {
  await page.getByRole('button', { name: /^Abrir (termo|recibo)$/ }).first().click();
  const termo = page.getByRole('dialog').last();
  await termo.getByRole('button', { name: 'Assinar como T.I.' }).click();
  await page.getByRole('alertdialog').getByRole('button').last().click();
  await expect(termo.getByRole('button', { name: 'Assinar como T.I.' })).toHaveCount(0, { timeout: 15_000 });
  await termo.getByRole('button', { name: 'Fechar', exact: true }).first().click();
}

/** A T.I. abre o processo da pessoa: abre em janela (modal) dentro do sistema, na mesma página. */
export async function abrirProcessoDe(page: Page, nome: string): Promise<Page> {
  await abrirMenu(page, /^Admissões e desligamentos/, 'Pessoas');
  await page.getByPlaceholder(/Buscar pessoa ou código/).fill(nome);
  await page.getByRole('button', { name: /^Abrir o processo/ }).first().click();
  await expect(page.getByRole('dialog').first()).toBeVisible();
  return page;
}
