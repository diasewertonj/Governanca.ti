// Fluxos entre perfis, do começo ao fim.
import { expect, test, type Browser } from '@playwright/test';
import { expandirMenu, mostrarItem, abrirMenu, clienteDe, cotarPedido, criarAcessoPelaFicha, entrar, fecharBoasVindas, menu, semRealtime, ultimoEmail, usuarios, type Perfil } from '../apoio/comum';

async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

test('chamado: abertura, atendimento e conversa ao vivo entre dois navegadores', async ({ browser }) => {
  const titulo = `Teclado falhando ${Date.now()}`;
  const colab = await sessao(browser, 'colaborador');
  await colab.page.getByRole('main').getByRole('button', { name: 'Abrir chamado' }).first().click();
  const novo = colab.page.getByRole('dialog', { name: 'Abrir chamado' });
  await novo.getByPlaceholder(/Teclado falhando/).fill(titulo);
  await novo.getByPlaceholder(/Descreva quando o problema/).fill('Algumas teclas não respondem desde ontem.');
  await colab.page.locator('button[form="novo-chamado-form"]').click();
  // Depois de abrir, o próprio chamado fica aberto na tela do colaborador
  await expect(colab.page.getByText(titulo).first()).toBeVisible();

  // Suporte atende em outro navegador
  const sup = await sessao(browser, 'suporte');
  await abrirMenu(sup.page, /^Chamados\b/, 'Atendimento');
  await sup.page.getByText(titulo).filter({ visible: true }).first().click();
  // Ficha modelo A: a conversa com quem abriu fica na lateral; o passo interno (só T.I.) tem caixa própria
  const resposta = `Vou trocar o teclado hoje ${Date.now()}`;
  await expect(sup.page.getByRole('textbox', { name: /Anotar passo/ })).toBeVisible();
  await sup.page.getByRole('textbox', { name: 'Responder ao solicitante' }).fill(resposta);
  await sup.page.getByRole('button', { name: 'Enviar', exact: true }).click();

  // Chega ao vivo, sem recarregar
  if (!semRealtime) await expect(colab.page.getByText(resposta)).toBeVisible({ timeout: 15_000 });
  else await expect(sup.page.getByText(resposta).first()).toBeVisible();
  await colab.ctx.close();
  await sup.ctx.close();
});

test('pedido de compra: colaborador pede e o gestor aprova', async ({ browser }) => {
  const titulo = `Headset para atendimento ${Date.now()}`;
  const colab = await sessao(browser, 'colaborador');
  await abrirMenu(colab.page, /^Pedidos de compra/, 'Minha área');
  await colab.page.getByRole('button', { name: 'Novo pedido de compra' }).click();
  const form = colab.page.getByRole('dialog', { name: 'Novo pedido de compra' });
  await form.getByLabel('O que precisa ser comprado').fill(titulo);
  await form.getByLabel(/Para que é/).fill('O headset atual quebrou e atrapalha as ligações.');
  await form.getByLabel(/^Setor/).selectOption({ label: 'Comercial' });
  await form.getByLabel('Descrição', { exact: true }).first().fill('Headset USB com microfone');
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form).toBeHidden();
  await colab.ctx.close();

  // O gestor só aprova com a cotação pronta: a T.I. inclui a opção de compra antes
  const ti = await sessao(browser, 'admin');
  await abrirMenu(ti.page, /^Pedidos de compra/, 'Compras');
  await ti.page.getByText(titulo).filter({ visible: true }).first().click();
  await cotarPedido(ti.page, '350');
  await expect(ti.page.getByRole('button', { name: 'Registrar aprovação' }).first()).toBeEnabled();
  await ti.ctx.close();

  const gestor = await sessao(browser, 'gestor');
  await abrirMenu(gestor.page, /^Pedidos de compra/, 'Minha área');
  await gestor.page.getByText(titulo).filter({ visible: true }).first().click();
  await gestor.page.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await gestor.page.getByRole('alertdialog').getByRole('button', { name: 'Aprovar', exact: true }).click();
  const banco = await clienteDe('gestor');
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('status').eq('titulo', titulo).single()).data?.status)
    .not.toBe('aguardando_aprovacao');
  await gestor.ctx.close();
});

test('menu do perfil: tema e trocar minha senha', async ({ page }) => {
  const u = usuarios.externo;
  await entrar(page, 'externo');
  const abrir = () => page.getByRole('button', { name: 'Abrir menu da conta' }).click();
  await abrir();
  await page.getByRole('radio', { name: 'Escuro' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  // A densidade saiu do menu da conta (Administração enxuta): só a aparência fica
  await page.getByRole('radio', { name: 'Claro' }).click();
  await expect(page.getByRole('radio', { name: 'Claro' })).toBeChecked();
  await expect(page.locator('html')).not.toHaveClass(/dark/);

  await page.getByRole('menuitem', { name: 'Trocar minha senha' }).click();
  const nova = `${u.senha}Nv7`;
  await page.locator('#senha-nova').fill(nova);
  await page.locator('#senha-confirmacao').fill(nova);
  await page.locator('button[form="form-trocar-senha"]').click();
  await expect(page.getByText('Senha trocada.')).toBeVisible();

  // Volta a senha da carga (a rodada seguinte continua valendo)
  const banco = await clienteDe('externo').catch(() => null);
  expect(banco, 'a senha antiga não deveria valer mais').toBeNull();
  const { createClient } = await import('@supabase/supabase-js');
  const { ambiente } = await import('../apoio/comum');
  const c = createClient(ambiente.apiUrl, ambiente.anonKey, { auth: { persistSession: false } });
  expect((await c.auth.signInWithPassword({ email: u.email, password: nova })).error).toBeNull();
  await c.auth.updateUser({ password: u.senha });
});

test('multiempresa: troca de empresa e isolamento na tela', async ({ page }) => {
  await entrar(page, 'multi');
  await abrirMenu(page, 'Equipamentos', 'Inventário');
  // Primeira abertura da tela compila o pedaço do app sob demanda: mais tempo aqui
  await expect(page.getByText('E2E-NB-001').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('NORTE-NB-001')).toHaveCount(0);

  await page.getByRole('button', { name: 'Trocar de empresa' }).click();
  await page.getByRole('menuitemradio', { name: /Filial Norte/ }).click();
  await expect(await mostrarItem(page, 'Pessoas e acessos', 'Administração')).toBeVisible();
  await abrirMenu(page, 'Equipamentos', 'Inventário');
  await expect(page.getByText('NORTE-NB-001').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('E2E-NB-001')).toHaveCount(0);

  await page.getByRole('button', { name: 'Trocar de empresa' }).click();
  await page.getByRole('menuitemradio', { name: /Demo Ltda/ }).click();
  // Suporte na Demo: nem o grupo Administração nem o item
  await expect(menu(page).getByRole('button', { name: 'Administração', exact: true })).toHaveCount(0, { timeout: 15_000 });
  await expandirMenu(page);
  await expect(menu(page).getByRole('button', { name: 'Pessoas e acessos', exact: true })).toHaveCount(0, { timeout: 15_000 });
});

test('acesso: o admin cria o acesso pela ficha e a pessoa troca a senha provisória', async ({ page, browser }) => {
  await entrar(page, 'admin');
  const senha = await criarAcessoPelaFicha(page, 'Paulo Sem Login');
  expect(senha.length).toBeGreaterThanOrEqual(10);

  const ctx = await browser.newContext();
  const novo = await ctx.newPage();
  const paulo = { email: 'paulo@demo.e2e.test', senha, uid: '', colaboradorId: 'e2e-sem-login', nome: 'Paulo' };
  await entrar(novo, paulo);
  await expect(novo.getByText('Primeiro acesso: troque a senha provisória')).toBeVisible();
  // 22/12: "Cancelar e voltar ao login" volta mesmo para o login (antes a tela não mudava)
  await novo.getByRole('button', { name: 'Cancelar e voltar ao login' }).click();
  await expect(novo.getByRole('dialog', { name: 'Entrar no Nexus' })).toBeVisible({ timeout: 15_000 });
  await expect(novo.getByText('Primeiro acesso: troque a senha provisória')).toHaveCount(0);
  await entrar(novo, paulo);
  await expect(novo.getByText('Primeiro acesso: troque a senha provisória')).toBeVisible();
  const definitiva = `Paulo${Date.now()}x`;
  await novo.locator('#nova-senha').fill(definitiva);
  await novo.locator('#confirma-senha').fill(definitiva);
  await novo.getByRole('button', { name: 'Salvar senha e entrar' }).click();
  await expect(await mostrarItem(novo, 'Meus chamados', 'Minha área')).toBeVisible();
  await ctx.close();
});

test('cadastro pelo site: convite na caixa falsa, definição de senha e conta nova na plataforma', async ({ page, browser }) => {
  const email = `novo${Date.now()}@cliente.e2e.test`;
  await page.goto('/#teste-gratis');
  await page.getByLabel('Seu nome *').fill('Nina Nova');
  await page.getByLabel('E-mail de trabalho *').fill(email);
  await page.getByLabel('Empresa *').fill('Cliente Novo Ltda');
  // Seção 47: o cadastro pede o aceite dos Termos de uso e da Política de privacidade
  await page.getByRole('checkbox', { name: /Li e aceito os Termos de uso/ }).check();
  await page.getByRole('button', { name: 'Começar teste grátis' }).click();
  await expect(page.getByText('Conta criada. Confira seu e-mail.')).toBeVisible({ timeout: 20_000 });

  const msg = await ultimoEmail(email);
  expect(msg.assunto, 'o convite chega em português').toBe('Seu acesso ao Nexus está pronto');
  expect(msg.html).toContain('Criar minha senha');
  const link = /href="([^"]*verify[^"]*)"/.exec(msg.html)?.[1]?.replace(/&amp;/g, '&');
  expect(link, 'o convite traz o link de definir senha').toBeTruthy();
  await page.goto(link!);
  await expect(page.getByText('Bem-vindo(a)! Crie sua senha de acesso')).toBeVisible({ timeout: 20_000 });
  const senha = `Nina${Date.now()}x`;
  await page.locator('#nova-senha').fill(senha);
  await page.locator('#confirma-senha').fill(senha);
  await page.getByRole('button', { name: 'Salvar senha e entrar' }).click();
  // Conta nova: o responsável vê as boas-vindas no 1º acesso
  await expect(page.getByRole('dialog', { name: /Boas-vindas ao Nexus/ })).toBeVisible({ timeout: 20_000 });
  await fecharBoasVindas(page);
  await expect(await mostrarItem(page, 'Pessoas e acessos', 'Administração')).toBeVisible();

  const dono = await sessao(browser, 'plataforma');
  await dono.page.getByRole('tab', { name: /Contas/ }).click();
  await expect(dono.page.getByText('Cliente Novo Ltda').first()).toBeVisible();
  await dono.ctx.close();
});

test('plataforma: bloquear e desbloquear o login de um administrador', async ({ page, browser }) => {
  await entrar(page, 'plataforma');
  await page.getByRole('tab', { name: /Contas/ }).click();
  await page.getByText('Conta Demo').first().click();
  const ficha = page.getByRole('dialog', { name: /Conta Demo/ });
  await ficha.getByRole('button', { name: /Ações|…|Mais/ }).first().click();
  await page.getByRole('menuitem', { name: 'Bloquear o login' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Bloquear', exact: true }).click();
  await expect(ficha.getByText('Login bloqueado', { exact: true })).toBeVisible();

  const ctx = await browser.newContext();
  const admin = await ctx.newPage();
  await admin.goto('/#entrar');
  const d = admin.getByRole('dialog', { name: 'Entrar no Nexus' });
  await d.getByLabel('E-mail').fill(usuarios.admin.email);
  await d.getByLabel('Senha').fill(usuarios.admin.senha);
  await d.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(admin).not.toHaveURL(/\/app\//, { timeout: 5_000 });
  await ctx.close();

  await ficha.getByRole('button', { name: /Ações|…|Mais/ }).first().click();
  await page.getByRole('menuitem', { name: 'Desbloquear o login' }).click();
  const confirmar = page.getByRole('alertdialog').getByRole('button', { name: /Desbloquear/ });
  if (await confirmar.isVisible().catch(() => false)) await confirmar.click();
  await expect(ficha.getByText(/pode entrar de novo/)).toBeVisible();
  await expect(ficha.getByText('Login bloqueado', { exact: true })).toHaveCount(0);
});
