// Desligamento: devolução do equipamento e corte de acesso (o login deixa de entrar).
import { expect, test } from '@playwright/test';
import { clienteDe, criarAcessoPelaFicha, entrar, usuarios } from '../apoio/comum';
import { abrirProcessoDe, escolherOpcao, passo, pedirDesligamento } from '../apoio/processo';

test('desligamento: devolução do equipamento e o login deixa de entrar', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const emailDiego = 'diego@demo.e2e.test';

  // Preparação: a T.I. dá acesso ao Diego e entrega um notebook pela ficha dele
  await entrar(page, 'admin');
  // A ficha do Diego fica aberta depois de criar o acesso
  const senha = await criarAcessoPelaFicha(page, 'Diego Desligamento');
  await page.getByRole('button', { name: 'Entregar equipamento' }).click();
  await escolherOpcao(page.locator('#atalho-item'), /Notebook/);
  await page.getByRole('button', { name: 'Continuar', exact: true }).last().click();
  await page.getByRole('button', { name: 'Continuar', exact: true }).last().click();
  const confirmar = page.getByRole('button', { name: 'Entregar', exact: true }).last();
  await confirmar.click();
  await expect(confirmar).toBeHidden({ timeout: 10_000 });

  // A janela fecha antes de o banco terminar de gravar: espera o registro aparecer
  const banco05 = await clienteDe('admin');
  const comDiego = async () => ((await banco05.from('ativos').select('id').eq('custodiante_id', 'e2e-desligar')).data ?? []).map((a) => a.id as string);
  await expect.poll(comDiego, { message: 'o notebook ficou com o Diego' }).toHaveLength(1);
  const [idDoNotebook] = await comDiego();

  // O RH pede o desligamento
  const rh = await browser.newContext();
  const rhPage = await rh.newPage();
  await entrar(rhPage, 'rh');
  // Diego não tem conta Microsoft/Google no inventário: os destinos pedidos pelo RH viram passos genéricos
  await pedirDesligamento(rhPage, /Diego/, '2026-12-30', { redirecionarPara: /Gustavo Gestor/, drivePara: /Gustavo Gestor/ });
  // Depois de enviar, abre a ficha do pedido para o RH acompanhar
  await expect(rhPage.getByRole('dialog', { name: /Desligamento de Diego/ })).toBeVisible({ timeout: 15_000 });
  await rh.close();

  await page.reload();
  const pop = await abrirProcessoDe(page, 'Diego');
  await pop.getByRole('button', { name: 'Montar checklist' }).click();
  await expect(pop.getByText('0 de 4')).toBeVisible();

  // Antes de sair, o Diego entra normalmente
  const antes = await browser.newContext();
  const diego = await antes.newPage();
  await entrar(diego, { email: emailDiego, senha, uid: '', colaboradorId: null, nome: 'Diego' });
  await expect(diego.getByText('Primeiro acesso: troque a senha provisória')).toBeVisible();
  await antes.close();

  // Bloqueio imediato primeiro (feito no painel de cada plataforma e confirmado aqui);
  // depois devolução do equipamento e destino das caixas
  await expect(passo(pop, 'Bloquear acessos').getByRole('link', { name: 'Microsoft 365 admin' })).toBeVisible();
  await expect(passo(pop, 'Bloquear acessos').getByRole('link', { name: 'Google Admin' })).toBeVisible();
  await passo(pop, 'Bloquear acessos').getByRole('button', { name: 'Feito' }).click();
  await expect(passo(pop, 'Bloquear acessos').getByRole('button', { name: 'Desfazer' })).toBeVisible();
  await passo(pop, 'Notebook Dell Latitude 5440').getByRole('button', { name: 'Devolvido em bom estado' }).click();
  await expect(passo(pop, 'Notebook Dell Latitude 5440').getByRole('button', { name: 'Desfazer' })).toBeVisible();
  // 22/12: "Suspender" não vale para arquivos nem caixa de e-mail; "Arquivar" vale para os dois
  for (const titulo of ['Arquivos da pessoa (nuvem)', 'Caixa de e-mail']) {
    await passo(pop, titulo).getByRole('combobox', { name: 'Destino' }).selectOption({ label: 'Arquivar (exportar uma cópia)' });
    await passo(pop, titulo).getByRole('button', { name: 'Registrar' }).click();
    await expect(passo(pop, titulo).getByRole('button', { name: 'Desfazer' })).toBeVisible();
  }
  const banco = await clienteDe('admin');
  await expect
    .poll(async () => (await banco.from('ativos').select('status, custodiante_id').eq('id', idDoNotebook).single()).data)
    .toMatchObject({ status: 'disponivel', custodiante_id: null });

  // Recibo de devolução: sem gerar/assinar, concluir fica bloqueado; dispensa registrada libera
  await expect(pop.getByRole('button', { name: 'Concluir desligamento' })).toBeDisabled();
  await pop.getByRole('button', { name: /^Conferir itens e gerar/ }).click();
  await pop.getByRole('checkbox', { name: /Conferi os itens/ }).check();
  await pop.getByRole('button', { name: 'Gerar recibo', exact: true }).click();
  await pop.getByRole('button', { name: 'Dispensar assinatura' }).click();
  await pop.getByLabel('Motivo da dispensa').fill('Assinatura colhida em papel no ato da devolução (E2E)');
  await pop.getByRole('button', { name: 'Confirmar dispensa' }).click();
  // A ficha mostra "assinatura dispensada"; a janela do recibo é outra janela (fora do processo): fecha
  await expect(pop.getByText(/· assinatura dispensada/)).toBeVisible();
  await page.getByRole('dialog', { name: /#TR-/ }).getByRole('button', { name: 'Fechar', exact: true }).click();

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
