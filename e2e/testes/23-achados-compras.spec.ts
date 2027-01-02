// Achados do teste "como usuário" · Compras (22/12), pela tela, trocando de login a cada perfil:
// - quem pediu: setor já vem do cadastro, edita o pedido enquanto ninguém cotou e anexa arquivo na conversa;
// - T.I.: "Salvar e enviar para aprovação" pede confirmação e a etapa mostra data e quem;
// - gestor: vê o fornecedor e o valor, devolve para ajuste ou recusa (com motivo);
// - Compras: registro da compra já vem com fornecedor e preço aprovados; NF anexada depois.
// SQL: 20270136000000_achados_usuario_compras.sql (test:db achados_2212_compras).
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, cotarPedido, entrar, type Perfil } from '../apoio/comum';

const marca = Date.now();

async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  await abrirMenu(page, /^Pedidos de compra/);
  return { ctx, page };
}

async function abrirPedido(page: Page, titulo: string) {
  await page.getByRole('button', { name: titulo, exact: true }).first().click();
  const ficha = page.getByRole('dialog').filter({ hasText: titulo }).last();
  await expect(ficha).toBeVisible();
  return ficha;
}

/** Pedido simples da colaboradora; confere que o setor já veio preenchido (achado: setor vazio). */
async function pedirCompra(page: Page, titulo: string): Promise<string> {
  await page.getByRole('button', { name: 'Novo pedido de compra' }).first().click();
  const form = page.getByRole('dialog', { name: 'Novo pedido de compra' });
  await form.getByLabel('O que precisa ser comprado *').fill(titulo);
  await form.getByLabel(/Para que é/).fill('Equipamento para a equipe comercial atender clientes.');
  await expect(form.getByLabel(/^Setor/), 'setor vem do cadastro de quem pede').not.toHaveValue('');
  await form.getByLabel(/^Setor/).selectOption({ label: 'Comercial' });
  await form.getByLabel('Descrição', { exact: true }).first().fill('Monitor 24 polegadas');
  await form.getByLabel('Quantidade', { exact: true }).first().fill('1');
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form).toBeHidden();
  const banco = await clienteDe('admin');
  const { data } = await banco.from('pedidos_compra').select('id').eq('titulo', titulo).single();
  return data!.id as string;
}

test('compras: quem pediu edita antes da cotação e anexa arquivo na conversa', async ({ browser }) => {
  test.setTimeout(240_000);
  const titulo = `Monitor editavel ${marca}`;
  const banco = await clienteDe('admin');
  const colab = await sessao(browser, 'colaborador');
  const pedidoId = await pedirCompra(colab.page, titulo);

  // Edita (ninguém cotou ainda): muda a quantidade para 2
  // Depois de enviar, o próprio sistema abre o pedido
  const ficha = colab.page.getByRole('dialog').filter({ hasText: titulo }).last();
  await expect(ficha).toBeVisible();
  await ficha.getByRole('button', { name: 'Editar pedido' }).click();
  const form = colab.page.getByRole('dialog').filter({ has: colab.page.getByRole('button', { name: 'Salvar alterações' }) });
  await form.getByLabel('Quantidade', { exact: true }).first().fill('2');
  await form.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(form).toBeHidden();
  await expect.poll(async () => (await banco.from('pedido_itens').select('quantidade').eq('pedido_id', pedidoId).single()).data?.quantidade).toBe(2);

  // Anexa um arquivo na conversa (antes só a T.I./Compras anexavam)
  await colab.page.getByPlaceholder('Escreva para a T.I. e Compras').fill('Segue a foto do monitor atual com defeito.');
  await colab.page.getByLabel('Anexar arquivo na conversa').setInputFiles({ name: 'foto-monitor.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') });
  await colab.page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect
    .poll(async () => (await banco.from('pedido_mensagens').select('anexo_caminho').eq('pedido_id', pedidoId).not('anexo_caminho', 'is', null)).data?.[0]?.anexo_caminho ?? '')
    .toContain(`pedidos/${pedidoId}/conversa/`);

  // Depois que a T.I. cota, quem pediu não edita mais (botão some e o banco recusa)
  const sup = await sessao(browser, 'suporte');
  await abrirPedido(sup.page, titulo);
  await cotarPedido(sup.page, '900');
  await sup.ctx.close();
  await colab.page.reload();
  await abrirMenu(colab.page, /^Pedidos de compra/, 'Minha área');
  const ficha2 = await abrirPedido(colab.page, titulo);
  await expect(ficha2.getByRole('button', { name: 'Editar pedido' })).toHaveCount(0);
  const bancoColab = await clienteDe('colaborador');
  const { error } = await bancoColab.rpc('editar_pedido_solicitante', { p_pedido: pedidoId, p_dados: { titulo, justificativa: 'Mudando depois da cotação' }, p_itens: [] });
  expect(error, 'banco recusa editar depois da cotação').not.toBeNull();
  await colab.ctx.close();
});

test('compras: "Salvar e enviar para aprovação" confirma; gestor vê fornecedor e valor e devolve para ajuste', async ({ browser }) => {
  test.setTimeout(240_000);
  const titulo = `Monitor devolvido ${marca}`;
  const banco = await clienteDe('admin');
  const colab = await sessao(browser, 'colaborador');
  const pedidoId = await pedirCompra(colab.page, titulo);
  await colab.ctx.close();

  // A T.I. cota pela tela: o botão diz que vai para aprovação e pede confirmação
  const sup = await sessao(browser, 'suporte');
  const fichaSup = await abrirPedido(sup.page, titulo);
  await fichaSup.getByRole('button', { name: 'Editar cotação' }).first().click();
  await sup.page.getByLabel('Valor unitário estimado').fill('1200');
  await sup.page.getByRole('button', { name: 'Adicionar opção sem link' }).first().click();
  await sup.page.getByLabel('Loja/fornecedor').selectOption({ label: 'Dell Computadores do Brasil' });
  await sup.page.getByLabel('Preço unitário').fill('1200');
  await expect(sup.page.getByRole('button', { name: 'Salvar cotação', exact: true }), 'não esconde que envia').toHaveCount(0);
  await sup.page.getByRole('button', { name: 'Salvar e enviar para aprovação' }).click();
  const confirma = sup.page.getByRole('alertdialog');
  await expect(confirma).toContainText('aprovação');
  // "Continuar editando" não salva nada
  await confirma.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(sup.page.getByRole('button', { name: 'Salvar e enviar para aprovação' })).toBeVisible();
  await sup.page.getByRole('button', { name: 'Salvar e enviar para aprovação' }).click();
  await sup.page.getByRole('alertdialog').getByRole('button', { name: 'Enviar para aprovação', exact: true }).click();
  await expect(sup.page.getByRole('button', { name: 'Salvar e enviar para aprovação' })).toBeHidden();
  // A etapa registra quem concluiu e quando
  await expect
    .poll(async () => (await banco.from('pedido_eventos').select('campo, por').eq('pedido_id', pedidoId).eq('campo', 'cotacao')).data?.length ?? 0)
    .toBeGreaterThan(0);
  await sup.ctx.close();

  // Gestor: vê fornecedor (não "Opção") e o valor na lista; tem Aprovar, Devolver para ajuste e Recusar
  const gestor = await sessao(browser, 'gestor');
  await expect(gestor.page.getByRole('columnheader', { name: 'Valor' }), 'gestor tem a coluna Valor').toBeVisible();
  const ficha = await abrirPedido(gestor.page, titulo);
  await expect(ficha.getByText('Dell Computadores do Brasil').first(), 'gestor vê o fornecedor').toBeVisible();
  await expect(ficha.getByRole('button', { name: 'Aprovar', exact: true })).toBeVisible();
  await expect(ficha.getByRole('button', { name: 'Recusar', exact: true })).toBeVisible();
  await ficha.getByRole('button', { name: 'Devolver para ajuste', exact: true }).click();
  await gestor.page.getByLabel('Motivo').fill('Procure um modelo com ajuste de altura');
  await gestor.page.getByRole('alertdialog').getByRole('button', { name: 'Devolver', exact: true }).click();
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('status, cotacao_reaberta').eq('id', pedidoId).single()).data)
    .toMatchObject({ status: 'em_cotacao', cotacao_reaberta: true });
  // Em ajuste: o gestor não aprova nem devolve de novo
  await expect(ficha.getByRole('button', { name: /^(Aprovar|Devolver para ajuste|Recusar)$/ })).toHaveCount(0);
  await gestor.ctx.close();
});

test('compras: gestor recusa com motivo e o pedido é encerrado', async ({ browser }) => {
  test.setTimeout(240_000);
  const titulo = `Monitor recusado ${marca}`;
  const banco = await clienteDe('admin');
  const colab = await sessao(browser, 'colaborador');
  const pedidoId = await pedirCompra(colab.page, titulo);
  // Quem pediu não recusa o próprio pedido no banco
  const bancoColab = await clienteDe('colaborador');
  const sup = await sessao(browser, 'suporte');
  await abrirPedido(sup.page, titulo);
  await cotarPedido(sup.page, '800');
  await sup.ctx.close();
  const { error: colabRecusa } = await bancoColab.rpc('mudar_status_pedido', { p_pedido: pedidoId, p_acao: 'recusar', p_motivo: 'Eu mesmo recuso' });
  expect(colabRecusa, 'quem pediu não recusa').not.toBeNull();

  const gestor = await sessao(browser, 'gestor');
  const ficha = await abrirPedido(gestor.page, titulo);
  await ficha.getByRole('button', { name: 'Recusar', exact: true }).click();
  const dlg = gestor.page.getByRole('alertdialog');
  await dlg.getByLabel('Motivo da recusa').fill('Sem orçamento neste trimestre');
  await dlg.getByRole('button', { name: 'Recusar pedido', exact: true }).click();
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('status, motivo').eq('id', pedidoId).single()).data)
    .toMatchObject({ status: 'cancelado', motivo: expect.stringContaining('Sem orçamento neste trimestre') });
  await gestor.ctx.close();

  // Quem pediu vê o motivo da recusa
  await colab.page.reload();
  await abrirMenu(colab.page, /^Pedidos de compra/, 'Minha área');
  await colab.page.getByLabel('Situação').selectOption('todos');
  const fichaColab = await abrirPedido(colab.page, titulo);
  await expect(fichaColab.getByText(/Sem orçamento neste trimestre/).first()).toBeVisible();
  await colab.ctx.close();
});

test('compras: registro já traz fornecedor e preço aprovados; NF anexada depois', async ({ browser }) => {
  test.setTimeout(300_000);
  const titulo = `Monitor com NF depois ${marca}`;
  const banco = await clienteDe('admin');
  const colab = await sessao(browser, 'colaborador');
  const pedidoId = await pedirCompra(colab.page, titulo);
  await colab.ctx.close();
  const sup = await sessao(browser, 'suporte');
  await abrirPedido(sup.page, titulo);
  await cotarPedido(sup.page, '1100');
  await sup.ctx.close();
  const gestor = await sessao(browser, 'gestor');
  const fichaG = await abrirPedido(gestor.page, titulo);
  await fichaG.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await gestor.page.getByRole('alertdialog').getByRole('button', { name: 'Aprovar', exact: true }).click();
  await expect.poll(async () => (await banco.from('pedidos_compra').select('status').eq('id', pedidoId).single()).data?.status).toBe('aprovado');
  await gestor.ctx.close();

  // Compras: o formulário já vem com o fornecedor da opção aprovada; registra sem NF
  const compras = await sessao(browser, 'compras');
  const ficha = await abrirPedido(compras.page, titulo);
  await ficha.getByRole('button', { name: 'Registrar compra', exact: true }).click();
  const c = compras.page;
  const fornecedor = c.getByLabel(/^Fornecedor do cadastro/);
  await expect(fornecedor.locator('option:checked'), 'fornecedor aprovado pré-preenchido').toHaveText('Dell Computadores do Brasil');
  await expect(c.getByRole('button', { name: /^Registrar compra \(.*1\.100,00/ }), 'preço aprovado pré-preenchido').toBeVisible();
  await c.locator('#compra-data').fill('2026-12-15');
  await c.locator('#compra-venc').fill('2027-01-15');
  await c.getByLabel('Forma de pagamento').selectOption({ label: 'PIX' });
  await c.getByRole('button', { name: /^Registrar compra \(/ }).click();
  const conf = c.getByRole('alertdialog');
  await expect(conf, 'a confirmação diz que a NF pode vir depois').toContainText(/NF/);
  await conf.getByRole('button', { name: 'Registrar compra', exact: true }).click();
  await expect.poll(async () => (await banco.from('pedidos_compra').select('status').eq('id', pedidoId).single()).data?.status).toBe('comprado');

  // NF chegou depois: Compras anexa pela ficha e o gasto recebe o número
  // (dias depois: Compras abre o pedido de novo)
  await c.reload();
  const fichaDepois = await abrirPedido(c, titulo);
  await expect(fichaDepois.getByText(/aguardando a T\.I\. receber|Comprado/).first()).toBeVisible();
  await fichaDepois.getByRole('button', { name: 'Anexar NF', exact: true }).click();
  const nf = c.getByRole('dialog').filter({ has: c.getByRole('heading', { name: 'Anexar NF', exact: true }) });
  await nf.getByLabel('Número da NF').fill(`NF-${marca}`);
  await nf.getByLabel('Arquivo da NF').setInputFiles({ name: 'nf.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await expect(nf.getByRole('button', { name: 'Trocar' })).toBeVisible();
  await nf.getByRole('button', { name: 'Salvar NF' }).click();
  await expect(nf).toBeHidden();
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('numero_nf, nf_arquivo').eq('id', pedidoId).single()).data)
    .toMatchObject({ numero_nf: `NF-${marca}`, nf_arquivo: expect.stringContaining(`pedidos/${pedidoId}/`) });
  expect((await banco.from('faturas').select('numero_documento').eq('pedido_id', pedidoId)).data?.[0]?.numero_documento).toBe(`NF-${marca}`);
  await expect(fichaDepois.getByRole('button', { name: 'Corrigir NF', exact: true })).toBeVisible();

  // Quem não é Compras/admin não corrige NF no banco
  const bancoColab = await clienteDe('colaborador');
  const { error } = await bancoColab.rpc('corrigir_nf_pedido', { p_pedido: pedidoId, p_dados: { numero_nf: 'X' } });
  expect(error).not.toBeNull();
  await compras.ctx.close();
});
