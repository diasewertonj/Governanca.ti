// Admissão pedida pelo RH e entrega de equipamento pela ficha da pessoa.
import { expect, test } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, escolherData } from '../apoio/comum';

test('admissão: o RH pede (setor escolhido de propósito) e a T.I. recebe o processo', async ({ page, browser }) => {
  const nome = `Bruna Admissao ${Date.now()}`;
  await entrar(page, 'rh');
  await abrirMenu(page, 'Admissões e desligamentos', 'Pessoas');
  await page.getByRole('button', { name: 'Nova admissão' }).click();
  await page.getByLabel('Nome completo').fill(nome);
  await page.getByLabel(/E-mail corporativo/).fill(`bruna${Date.now()}@demo.e2e.test`);
  await page.getByLabel(/Cargo/).first().fill('Analista comercial');
  await page.keyboard.press('Tab'); // fecha a lista de cargos, que cobre os campos de baixo
  const setor = page.getByLabel('Setor *');
  await expect(setor, 'o setor não pode vir escolhido sozinho').toHaveValue('');
  await setor.selectOption({ label: 'Comercial' });
  await escolherData(page, page.locator('#rh-campo-11'), '2027-01-04');
  await page.getByRole('button', { name: 'Enviar pedido de admissão' }).click();

  const sup = await browser.newContext();
  const ti = await sup.newPage();
  await entrar(ti, 'suporte');
  await abrirMenu(ti, /^Admissões e desligamentos/, 'Pessoas');
  await expect(ti.getByText(nome).first()).toBeVisible({ timeout: 20_000 });
  const banco = await clienteDe('suporte');
  const { data } = await banco.from('chamados').select('onboarding').eq('tipo', 'onboarding').ilike('titulo', `%${nome}%`);
  expect(JSON.stringify(data ?? [])).toContain('dep-com');
  await sup.close();
});

test('entrega de equipamento pela ficha da pessoa: registra uma vez e fecha a confirmação', async ({ page }) => {
  await entrar(page, 'suporte');
  await abrirMenu(page, 'Colaboradores', 'Pessoas');
  await page.getByText('Gustavo Gestor').filter({ visible: true }).first().click();
  await page.getByRole('button', { name: 'Entregar equipamento' }).click();
  await page.locator('#atalho-item').selectOption({ label: 'E2E-NB-002 · Notebook Dell Latitude 5440' });
  await page.getByRole('button', { name: 'Continuar', exact: true }).last().click();
  // Ficha do equipamento abre com a pessoa escolhida
  await page.getByRole('button', { name: 'Continuar', exact: true }).last().click();
  const confirmar = page.getByRole('button', { name: 'Entregar', exact: true }).last();
  await confirmar.click();
  await expect(confirmar, 'a confirmação deve fechar depois de entregar').toBeHidden({ timeout: 10_000 });

  const banco = await clienteDe('suporte');
  await expect.poll(async () => (await banco.from('ativos').select('status, custodiante_id').eq('id', 'ast-nb-2').single()).data).toEqual({
    status: 'em_uso',
    custodiante_id: 'e2e-gestor',
  });
  const { data: hist } = await banco.from('historico_custodia').select('id').eq('ativo_id', 'ast-nb-2').eq('colaborador_id', 'e2e-gestor');
  expect(hist ?? [], 'uma entrega só').toHaveLength(1);
});
