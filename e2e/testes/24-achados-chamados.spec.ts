// 22/12 · Achados do teste "como usuário" na área de chamados, refeitos pela tela:
// quem abriu edita o chamado (24/28) → suporte assume e já fica "Em atendimento" (24), muda a
// prioridade na faixa (baixa) e pede informação → quem abriu vê no sino e em "Meus chamados"
// (25), vê no histórico o nome de quem fez (27), responde e o chamado volta a andar (26) → o
// suporte vê "Respondeu" na fila → quem abriu cancela com motivo mesmo assumido (28/43).
// À parte: busca em "Meus chamados", tela de entrar (19) e Empresas em 1100 px.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, menu, usuarios } from '../apoio/comum';

const marca = Date.now();
const admin = () => clienteDe('admin');
const lerChamado = async (id: string) => (await (await admin()).from('chamados').select('*').eq('id', id).single()).data!;

async function sessao(browser: Browser, perfil: 'colaborador' | 'suporte') {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

async function abrirPeloMenu(page: Page, perfil: 'colaborador' | 'suporte', codigo: string, titulo: string) {
  await page.reload();
  await abrirMenu(page, perfil === 'suporte' ? /^Chamados\b/ : /^Meus chamados/, perfil === 'suporte' ? 'Atendimento' : 'Minha área');
  await page.getByRole('button', { name: `Abrir o chamado ${codigo}` }).first().click();
  const ficha = page.getByRole('dialog', { name: titulo });
  await expect(ficha).toBeVisible();
  return ficha;
}

test.describe.serial('achados 22/12: chamado do começo ao cancelamento, como usuário', () => {
  const tituloInicial = `Impressora não imprime ${marca}`;
  const titulo = `Impressora do financeiro não imprime ${marca}`;
  const descricao = `Desde ontem a impressora do financeiro some da lista. Testei em dois computadores. ${marca}`;
  const pergunta = `Qual é o modelo da impressora? ${marca}`;
  const resposta = `É a HP LaserJet M404 da sala 3 ${marca}`;
  let id = '';
  let codigo = '';

  test('1. colaboradora abre e depois corrige título e descrição (busca em Meus chamados)', async ({ browser }) => {
    test.setTimeout(150_000);
    const colab = await sessao(browser, 'colaborador');
    const p = colab.page;
    await p.getByRole('main').getByRole('button', { name: 'Abrir chamado' }).first().click();
    const novo = p.getByRole('dialog', { name: 'Abrir chamado' });
    await novo.locator('#novo-chamado-titulo-campo').fill(tituloInicial);
    await novo.locator('#novo-chamado-descricao').fill('A impressora não imprime.');
    await p.locator('button[form="novo-chamado-form"]').click();
    let ficha = p.getByRole('dialog', { name: tituloInicial });
    await expect(ficha).toBeVisible({ timeout: 20_000 });
    const { data } = await (await admin()).from('chamados').select('id, codigo').eq('titulo', tituloInicial).single();
    id = data!.id;
    codigo = data!.codigo;
    await expect(p, 'a aba do navegador mostra o chamado aberto').toHaveTitle(`${codigo} · Nexus`);

    // Editar à vista (antes não havia como corrigir)
    await ficha.getByRole('button', { name: 'Editar', exact: true }).click();
    const editar = p.getByRole('dialog', { name: `Editar chamado · ${codigo}` });
    await editar.getByLabel('Título *').fill('ab');
    await editar.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(editar.getByRole('alert'), 'título curto é recusado (regra do banco)').toHaveText(/3 a 150 caracteres/);
    await editar.getByLabel('Título *').fill(titulo);
    await editar.getByLabel('Descrição *').fill(descricao);
    await editar.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(editar).toBeHidden();
    await expect.poll(async () => {
      const c = await lerChamado(id);
      return [c.titulo, c.descricao];
    }).toEqual([titulo, descricao]);
    ficha = p.getByRole('dialog', { name: titulo });
    await expect(ficha.getByText(descricao)).toBeVisible();
    // A colaboradora não muda prioridade/categoria nem a situação
    await expect(ficha.getByLabel('Prioridade', { exact: true })).toHaveCount(0);
    await ficha.getByRole('button', { name: 'Fechar chamado' }).click();

    // Busca e filtro em Meus chamados
    await abrirMenu(p, /^Meus chamados/, 'Minha área');
    await p.locator('#meus-chamados-busca').fill(String(marca));
    await expect(p.getByRole('button', { name: `Abrir o chamado ${codigo}` })).toBeVisible();
    await p.locator('#meus-chamados-busca').fill(`nada-disso-${marca}`);
    await expect(p.getByText('Nenhum chamado com esse filtro')).toBeVisible();
    await p.locator('#meus-chamados-busca').fill('');
    await p.getByLabel('Filtrar meus chamados').selectOption('encerrados');
    await expect(p.getByRole('button', { name: `Abrir o chamado ${codigo}` })).toHaveCount(0);
    await colab.ctx.close();

    // Banco: outra pessoa não edita o chamado dela
    const bancoGestor = await clienteDe('gestor');
    const { error } = await bancoGestor.rpc('editar_meu_chamado', { p_chamado: id, p_titulo: 'Tentativa', p_descricao: 'Tentativa de outra pessoa' });
    expect(error, 'só quem abriu edita').not.toBeNull();
  });

  test('2. suporte assume (vira Em atendimento sozinho), muda a prioridade na faixa e pede informação', async ({ browser }) => {
    test.setTimeout(150_000);
    const sup = await sessao(browser, 'suporte');
    const p = sup.page;
    const ficha = await abrirPeloMenu(p, 'suporte', codigo, titulo);
    await ficha.getByRole('button', { name: 'Assumir para mim' }).click();
    await expect.poll(async () => {
      const c = await lerChamado(id);
      return [c.tecnico_responsavel_id, c.status];
    }, 'assumir põe "Em atendimento" sem escolher a situação').toEqual(['e2e-suporte', 'em_andamento']);
    await expect(ficha.getByLabel('Situação', { exact: true })).toHaveValue('em_andamento');

    // Prioridade e categoria à vista (antes só em "Mais")
    await ficha.getByLabel('Prioridade', { exact: true }).selectOption('alta');
    await expect.poll(async () => (await lerChamado(id)).prioridade).toBe('alta');
    await expect(ficha.getByLabel('Categoria', { exact: true })).toBeVisible();

    const campo = p.locator(`#resposta-${id}`);
    await campo.fill(pergunta);
    await ficha.locator('form', { has: campo }).getByRole('button', { name: 'Enviar' }).click();
    await expect(campo).toHaveValue('');
    await ficha.getByLabel('Situação', { exact: true }).selectOption('aguardando_terceiro');
    await ficha.getByLabel('Motivo da espera').selectOption('solicitante');
    await expect.poll(async () => {
      const c = await lerChamado(id);
      return [c.status, c.aguardando_motivo];
    }).toEqual(['aguardando_terceiro', 'solicitante']);
    await sup.ctx.close();
  });

  test('3. colaboradora vê no sino e em Meus chamados, vê quem fez no histórico, responde e o chamado volta a andar', async ({ browser }) => {
    test.setTimeout(150_000);
    // Navegador novo: ela não estava logada quando a T.I. respondeu
    const colab = await sessao(browser, 'colaborador');
    const p = colab.page;
    await p.getByRole('button', { name: /^Notificações: \d+ não lida/ }).click({ timeout: 20_000 });
    await expect(p.getByText(`Resposta no seu chamado ${codigo}`).first()).toBeVisible();
    await expect(p.getByText(`A T.I. aguarda sua resposta no chamado ${codigo}`).first()).toBeVisible();
    await p.keyboard.press('Escape');

    await abrirMenu(p, /^Meus chamados/, 'Minha área');
    const linha = p.getByRole('row').filter({ hasText: codigo });
    await expect(linha.getByText('Aguardando você')).toBeVisible();
    await expect(linha.getByRole('button', { name: `Abrir o chamado ${codigo}` })).toHaveText('Responder');
    await linha.getByRole('button', { name: `Abrir o chamado ${codigo}` }).click();
    const ficha = p.getByRole('dialog', { name: titulo });
    await expect(ficha.getByText('A T.I. aguarda a sua resposta.')).toBeVisible();

    // Histórico com o nome de quem fez (antes: "· usuário")
    const historico = ficha.getByRole('region', { name: 'Histórico' });
    await expect(historico.getByText(/· Sergio Suporte/).first()).toBeVisible();
    await expect(historico.getByText(/· usuário$/)).toHaveCount(0);

    const campo = p.locator(`#resposta-${id}`);
    await campo.fill(resposta);
    await ficha.locator('form', { has: campo }).getByRole('button', { name: 'Enviar' }).click();
    await expect(campo).toHaveValue('');
    await expect.poll(async () => {
      const c = await lerChamado(id);
      return [c.status, c.aguardando_motivo];
    }, 'a resposta de quem abriu retoma o atendimento (e o prazo)').toEqual(['em_andamento', null]);
    await expect(ficha.getByText('A T.I. aguarda a sua resposta.')).toHaveCount(0);
    // Reteste 23/12 (H): o histórico registra a volta de "Aguardando" sem recarregar a página
    await expect(historico.getByText(/Status: Aguardando[^→]*→ Em atendimento/).first()).toBeVisible({ timeout: 15_000 });
    await colab.ctx.close();
  });

  test('4. suporte vê "Respondeu" na fila; colaboradora cancela com motivo mesmo assumido', async ({ browser }) => {
    test.setTimeout(150_000);
    const sup = await sessao(browser, 'suporte');
    await abrirMenu(sup.page, /^Chamados\b/, 'Atendimento');
    const linha = sup.page.getByRole('row').filter({ hasText: codigo });
    await expect(linha.getByText('Respondeu', { exact: true })).toBeVisible();
    await expect(linha.getByText('Em atendimento')).toBeVisible();
    await sup.ctx.close();

    const colab = await sessao(browser, 'colaborador');
    const p = colab.page;
    const ficha = await abrirPeloMenu(p, 'colaborador', codigo, titulo);
    await ficha.getByRole('button', { name: 'Cancelar chamado' }).click();
    const cancelar = p.getByRole('dialog', { name: `Cancelar chamado · ${codigo}` });
    await cancelar.getByLabel('Motivo *').selectOption('engano');
    await cancelar.getByRole('button', { name: 'Cancelar chamado' }).click();
    await expect(cancelar).toBeHidden();
    await expect.poll(async () => (await lerChamado(id)).status).toBe('cancelado');
    // O técnico fica sabendo pela conversa
    const { data: msg } = await (await admin()).from('chamado_mensagens').select('texto').eq('chamado_id', id).like('texto', 'Cancelado por quem abriu%');
    expect(msg).toHaveLength(1);
    // Encerrado: sem Editar nem Cancelar
    await expect(ficha.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0);
    await expect(ficha.getByRole('button', { name: 'Cancelar chamado' })).toHaveCount(0);
    await colab.ctx.close();
  });
});

test('tela de entrar: título da aba, senha com rótulo e botão Google ativo (19)', async ({ page }) => {
  await page.goto('/#entrar');
  const dlg = page.getByRole('dialog', { name: 'Entrar no Nexus' });
  await expect(dlg).toBeVisible();
  await expect(page).toHaveTitle('Entrar · Nexus');
  await expect(dlg.getByLabel('Senha')).toHaveAttribute('type', 'password');
  await expect(dlg.getByRole('button', { name: /Google/ })).toBeEnabled();
  // 22/12 (reteste do #217): fechar o login devolve o título da página e tira o #entrar do endereço
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(page).not.toHaveTitle('Entrar · Nexus');
  await expect(page).not.toHaveURL(/#entrar/);
});

test('acesso encerrado: a mensagem aparece ao entrar (19)', async ({ page }) => {
  // A Olga só fica desligada depois da spec 16; rodando esta spec sozinha, não há o que conferir
  const { data } = await (await admin()).from('colaboradores').select('status').eq('id', 'e2e-off').single();
  test.skip(data?.status === 'ativo', 'Olga ainda ativa (spec 16 não rodou)');
  await page.goto('/#entrar');
  const dlg = page.getByRole('dialog', { name: 'Entrar no Nexus' });
  await dlg.getByLabel('E-mail').fill(usuarios.desligada.email);
  await dlg.getByLabel('Senha').fill(usuarios.desligada.senha);
  await dlg.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Seu acesso foi encerrado' })).toBeVisible({ timeout: 15_000 });
  await expect(menu(page)).toHaveCount(0);
});

test('login segue o tema do site, sem botão: site escuro → login escuro, também no "acesso encerrado" (22/12)', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  // A pessoa escolhe o tema ESCURO no site (botão da landing) e abre o login
  await page.getByRole('button', { name: 'Usar tema escuro' }).click();
  await page.getByRole('button', { name: 'Entrar', exact: true }).first().click();
  const dlg = page.getByRole('dialog', { name: 'Entrar no Nexus' });
  await expect(dlg).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await expect(dlg.locator('.login-cartao')).toHaveCSS('background-color', 'rgb(15, 23, 42)');
  await expect(dlg.getByRole('button', { name: /tema/i })).toHaveCount(0);

  // "Acesso encerrado" (página de login do /app): continua escura e com a mensagem legível
  const { data } = await (await admin()).from('colaboradores').select('status').eq('id', 'e2e-off').single();
  test.skip(data?.status === 'ativo', 'Olga ainda ativa (spec 16 não rodou)');
  await dlg.getByLabel('E-mail').fill(usuarios.desligada.email);
  await dlg.getByLabel('Senha').fill(usuarios.desligada.senha);
  await dlg.getByRole('button', { name: 'Entrar', exact: true }).click();
  const aviso = page.getByRole('alert').filter({ hasText: 'Seu acesso foi encerrado' });
  await expect(aviso).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await expect(aviso).toHaveCSS('color', 'rgb(254, 202, 202)');
  await expect(aviso).toHaveCSS('background-color', 'rgb(45, 18, 21)');
});

test('Empresas em 1100 px: as ações de cada empresa ficam na tela', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await entrar(page, 'admin');
  await abrirMenu(page, 'Minha conta', 'Administração');
  await page.getByRole('tab', { name: 'Empresas', exact: true }).click();
  const editar = page.getByTitle(/^Editar /).first();
  await expect(editar).toBeVisible();
  await expect(editar).toBeInViewport({ ratio: 1 });
});
