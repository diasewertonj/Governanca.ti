// Compras de ponta a ponta trocando de login a cada perfil:
// colaboradora pede → suporte da T.I. cota (e NÃO aprova) → gestor de quem pediu aprova vendo os
// valores → Compras registra a compra com NF (chave de 44 dígitos) → suporte registra o
// recebimento (local, custódia, patrimônio/série únicos, garantia) → inventário e fatura.
// Casos negativos: botões ausentes + recusa no banco para quem não pode, série/patrimônio
// repetidos, devolução da aprovação seguida de cancelamento encerra o pedido.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, cotarPedido, entrar, salvarCotacao, type Perfil } from '../apoio/comum';

const marca = Date.now();

async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  await abrirMenu(page, /^Pedidos de compra/);
  return { ctx, page };
}

/** Abre a ficha do pedido pela lista (o título cobre a linha). */
async function abrirPedido(page: Page, titulo: string) {
  await page.getByRole('button', { name: titulo, exact: true }).first().click();
  const ficha = page.getByRole('dialog').filter({ hasText: titulo }).last();
  await expect(ficha).toBeVisible();
  return ficha;
}

/** A colaboradora pede a compra (formulário simples, sem valores). Devolve o id do pedido. */
async function pedirCompra(page: Page, titulo: string, qtd: number): Promise<string> {
  await page.getByRole('button', { name: 'Novo pedido de compra' }).click();
  const form = page.getByRole('dialog', { name: 'Novo pedido de compra' });
  await form.getByLabel('O que precisa ser comprado *').fill(titulo);
  await form.getByLabel(/Para que é/).fill('Notebook para a equipe comercial visitar clientes.');
  await form.getByLabel(/^Setor/).selectOption({ label: 'Comercial' });
  await form.getByLabel('Descrição', { exact: true }).first().fill('Notebook Dell Latitude 3440');
  await form.getByLabel('Quantidade', { exact: true }).first().fill(String(qtd));
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form).toBeHidden();
  const banco = await clienteDe('admin');
  const { data } = await banco.from('pedidos_compra').select('id, status, gestor_id').eq('titulo', titulo).single();
  expect(data, 'pedido nasce em cotação, com o gestor de quem pediu').toMatchObject({ status: 'em_cotacao', gestor_id: 'e2e-gestor' });
  return data!.id as string;
}

test('compra: colaboradora pede, suporte cota, gestor aprova, Compras compra e a T.I. recebe no inventário', async ({ browser }) => {
  test.setTimeout(300_000);
  const titulo = `Notebooks comerciais ${marca}`;
  const banco = await clienteDe('admin');

  // 1) Colaboradora pede (vê o pedido, sem valores)
  const colab = await sessao(browser, 'colaborador');
  const pedidoId = await pedirCompra(colab.page, titulo, 2);
  // O pedido não aparece na tabela para ela (RLS): só pela função dos pedidos que ela fez
  const bancoColab = await clienteDe('colaborador');
  expect((await bancoColab.from('pedidos_compra').select('id').eq('id', pedidoId)).data ?? [], 'colaborador não lê a tabela de pedidos').toHaveLength(0);
  expect((await bancoColab.from('pedido_itens').select('id').eq('pedido_id', pedidoId)).data ?? []).toHaveLength(0);

  // 2) Suporte da T.I. cota: estimativa + opção com fornecedor e preço
  const sup = await sessao(browser, 'suporte');
  const fichaSup = await abrirPedido(sup.page, titulo);
  await cotarPedido(sup.page, '4500');
  // Cotação pronta: o suporte NÃO aprova (sem botão) e o banco recusa
  await expect(fichaSup.getByText(/Cotação pronta/).first()).toBeVisible();
  await expect(fichaSup.getByRole('button', { name: /^(Registrar aprovação|Aprovar)$/ })).toHaveCount(0);
  const bancoSup = await clienteDe('suporte');
  const { error: supAprova } = await bancoSup.rpc('aprovar_pedido', { p_pedido: pedidoId, p_aprovador: 'e2e-suporte', p_forma: 'sistema' });
  expect(supAprova?.message ?? '', 'suporte não registra aprovação').toMatch(/Só Compras, o administrador da T\.I\. ou o gestor/);
  const { error: supStatus } = await bancoSup.from('pedidos_compra').update({ status: 'aprovado' }).eq('id', pedidoId);
  expect(supStatus?.message ?? '', 'nem muda a situação direto na tabela').toMatch(/Use as ações do pedido/);
  // A colaboradora também não aprova o próprio pedido (nem como "gestor")
  const { error: colabAprova } = await bancoColab.rpc('aprovar_pedido', { p_pedido: pedidoId, p_aprovador: 'e2e-gestor', p_forma: 'sistema' });
  expect(colabAprova, 'quem pediu não aprova').not.toBeNull();

  // 3) Gestor de quem pediu: vê os valores e aprova no sistema
  const gestor = await sessao(browser, 'gestor');
  const fichaGestor = await abrirPedido(gestor.page, titulo);
  await expect(fichaGestor.getByText(/R\$\s?9\.000,00/).first(), 'o gestor vê o valor para aprovar').toBeVisible();
  await fichaGestor.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await gestor.page.getByRole('alertdialog').getByRole('button', { name: 'Aprovar', exact: true }).click();
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('status, aprovador_id').eq('id', pedidoId).single()).data)
    .toMatchObject({ status: 'aprovado', aprovador_id: 'e2e-gestor' });

  // Antes da compra, quem não é Compras/admin não registra a compra no banco
  const { error: colabCompra } = await bancoColab.rpc('registrar_compra_pedido', { p_pedido: pedidoId, p_dados: {} });
  expect(colabCompra, 'colaborador não registra compra').not.toBeNull();

  // 4) Compras registra a compra: chave da NF-e precisa de 44 dígitos
  const compras = await sessao(browser, 'compras');
  const fichaCompras = await abrirPedido(compras.page, titulo);
  await expect(fichaCompras.getByText(/Gustavo Gestor/).first(), 'Compras vê quem aprovou').toBeVisible();
  await fichaCompras.getByRole('button', { name: 'Registrar compra', exact: true }).click();
  const c = compras.page;
  await c.getByLabel(/^Fornecedor do cadastro/).selectOption({ label: 'Dell Computadores do Brasil' });
  await c.getByLabel('Número da NF').fill(`NF-${marca}`);
  const chave = c.getByLabel('Chave de acesso da NF-e (44 dígitos)');
  await chave.fill('3526'.padEnd(43, '1'));
  await c.locator('#compra-data').fill('2026-12-15');
  await c.locator('#compra-venc').fill('2027-01-15');
  await c.getByLabel('Forma de pagamento').selectOption({ label: 'PIX' });
  await c.locator('#compra-frete').fill('50');
  await c.getByRole('button', { name: /^Registrar compra \(/ }).click();
  const confirmaCompra = c.getByRole('alertdialog');
  if (await confirmaCompra.isVisible().catch(() => false)) await confirmaCompra.getByRole('button', { name: 'Registrar compra', exact: true }).click();
  await expect(c.getByText(/44 dígitos/).filter({ visible: true }).last(), 'chave com 43 dígitos recusada').toBeVisible();
  await expect.poll(async () => (await banco.from('pedidos_compra').select('status').eq('id', pedidoId).single()).data?.status).toBe('aprovado');
  const chaveOk = '3526'.padEnd(44, '1');
  await chave.fill(chaveOk);
  await c.getByRole('button', { name: /^Registrar compra \(/ }).click();
  await c.getByRole('alertdialog').getByRole('button', { name: 'Registrar compra', exact: true }).click();
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('status, nf_chave, valor_final').eq('id', pedidoId).single()).data)
    .toMatchObject({ status: 'comprado', nf_chave: chaveOk, valor_final: 9050 });
  // O gestor do pedido vê o total da compra, já com o frete; quem só pediu continua sem valores
  await gestor.page.reload();
  await abrirMenu(gestor.page, /^Pedidos de compra/);
  await gestor.page.getByLabel('Situação').selectOption('todos');
  const fichaPaga = await abrirPedido(gestor.page, titulo);
  await expect(fichaPaga.getByText(/R\$\s?9\.050,00/).first(), 'total com frete para o gestor').toBeVisible();
  await expect(fichaPaga.getByText(/frete R\$\s?50,00/).first()).toBeVisible();
  const vistos = (await bancoColab.rpc('pedidos_visiveis')).data as { id: string; valor_final: number | null }[] | null;
  expect(vistos?.find((x) => x.id === pedidoId)?.valor_final ?? null, 'quem pediu não recebe o total').toBeNull();
  // Compras não registra o recebimento de pedido de T.I. (é a T.I. que confere)
  await c.reload();
  await abrirMenu(c, /^Pedidos de compra/);
  const fichaCompras2 = await abrirPedido(c, titulo);
  await expect(fichaCompras2.getByRole('button', { name: 'Registrar recebimento' })).toHaveCount(0);

  // 5) Suporte registra o recebimento: 2 unidades, 1 para a colaboradora (custódia) e 1 para o estoque
  await sup.page.reload();
  await abrirMenu(sup.page, /^Pedidos de compra/, 'Compras');
  const fichaRec = await abrirPedido(sup.page, titulo);
  await fichaRec.getByRole('button', { name: 'Registrar recebimento' }).click();
  const rec = sup.page.getByRole('dialog').filter({ has: sup.page.getByRole('heading', { name: 'Registrar recebimento', level: 2 }) });
  await expect(rec).toBeVisible();
  // Chegaram as 2 unidades
  await rec.getByLabel('Chegaram agora').fill('2');
  await expect(rec.locator('#rec-chave')).toHaveValue(/3526/);
  await rec.locator('#rec-local').selectOption({ label: 'Sala da T.I. — armário 1' }).catch(async () => {
    await rec.locator('#rec-local').selectOption('__novo');
    await rec.getByLabel('Nome do novo local').fill('Sala da T.I. — armário 1');
  });
  const garantia = rec.getByLabel('Garantia até');
  await garantia.fill('2029-12-15');
  const tags = rec.getByLabel('Patrimônio');
  const series = rec.getByLabel(/^Número de série/);
  await expect(tags).toHaveCount(2);
  // Patrimônio já usado por outro equipamento: aviso na hora
  await tags.nth(0).fill('E2E-NB-001');
  await expect(rec.getByText('O patrimônio E2E-NB-001 já está em uso em outro equipamento.')).toBeVisible();
  await tags.nth(0).fill(`E2E-PC-${marca}-1`);
  await tags.nth(1).fill(`E2E-PC-${marca}-2`);
  // Série já cadastrada em outro equipamento: o recebimento é recusado e nada é gravado
  await series.nth(0).fill('E2ESN0001');
  await series.nth(1).fill(`SNPC${marca}2`);
  for (let i = 0; i < 2; i++) {
    await rec.getByLabel('Marca').nth(i).fill('Dell');
    await rec.getByLabel('Modelo').nth(i).fill('Latitude 3440');
    await rec.getByLabel('Nome', { exact: true }).nth(i).fill('Notebook Dell Latitude 3440');
  }
  const destinos = rec.getByLabel('Destino desta unidade');
  await expect(destinos.nth(0), 'a unidade 1 vai para a pessoa do pedido').toHaveValue('e2e-colab');
  await expect(destinos.nth(1)).toHaveValue('');
  const registrar = async () => {
    await rec.getByRole('button', { name: 'Registrar recebimento', exact: true }).click();
    const conf = sup.page.getByRole('alertdialog');
    if (await conf.waitFor({ timeout: 3_000 }).then(() => true, () => false))
      await conf.getByRole('button', { name: 'Registrar recebimento', exact: true }).click();
  };
  await registrar();
  await expect(rec.getByRole('alert').filter({ hasText: /série|E2ESN0001/i }).first(), 'série repetida recusada').toBeVisible({ timeout: 15_000 });
  expect((await banco.from('ativos').select('id').eq('pedido_id', pedidoId)).data ?? [], 'nada gravado com a série repetida').toHaveLength(0);
  await series.nth(0).fill(`SNPC${marca}1`);
  await registrar();
  await expect(rec).toBeHidden({ timeout: 15_000 });

  // 6) Inventário: unidade 1 em uso com a colaboradora (custódia), unidade 2 no estoque/local
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('status').eq('id', pedidoId).single()).data?.status)
    .toBe('recebido');
  const { data: ativos } = await banco.from('ativos').select('tag, status, custodiante_id, localizacao_fisica, serial_number, fiscal').eq('pedido_id', pedidoId).order('tag');
  expect(ativos).toHaveLength(2);
  expect(ativos![0]).toMatchObject({ tag: `E2E-PC-${marca}-1`, status: 'em_uso', custodiante_id: 'e2e-colab' });
  expect(ativos![1]).toMatchObject({ tag: `E2E-PC-${marca}-2`, status: 'disponivel', custodiante_id: null });
  expect(ativos![1].localizacao_fisica).toContain('Sala da T.I.');
  expect(JSON.stringify(ativos![0].fiscal ?? {}), 'garantia e NF gravadas no equipamento').toContain('2029-12-15');
  const { data: custodia } = await banco.from('historico_custodia').select('colaborador_id').eq('colaborador_id', 'e2e-colab').is('data_devolucao', null);
  expect(custodia!.length, 'custódia aberta para a colaboradora').toBeGreaterThan(0);

  // 7) Financeiro: a compra gerou a fatura com o valor total
  const { data: faturas } = await banco.from('faturas').select('valor, vencimento, status').eq('pedido_id', pedidoId);
  expect(faturas, 'fatura da compra com o valor total').toEqual([expect.objectContaining({ valor: 9050, vencimento: '2027-01-15' })]);

  // A colaboradora vê o notebook novo em Meu perfil
  await colab.page.reload();
  await abrirMenu(colab.page, /^Meu perfil/, 'Minha área');
  await expect(colab.page.getByText(`E2E-PC-${marca}-1`).first()).toBeVisible({ timeout: 15_000 });
  // Achado 2: o colaborador vê o nome do próprio gestor em Meu perfil (antes aparecia "—")
  await expect(colab.page.locator('dt', { hasText: /^Gestor$/ }).locator('xpath=following-sibling::dd[1]')).toHaveText('Gustavo Gestor');

  await Promise.all([colab.ctx.close(), sup.ctx.close(), gestor.ctx.close(), compras.ctx.close()]);
});

test('compra: aprovação devolvida e pedido cancelado — encerrado, ninguém aprova nem compra depois', async ({ browser }) => {
  test.setTimeout(240_000);
  const titulo = `Monitor recusado ${marca}`;
  const banco = await clienteDe('admin');

  const colab = await sessao(browser, 'colaborador');
  const pedidoId = await pedirCompra(colab.page, titulo, 1);
  const sup = await sessao(browser, 'suporte');
  await abrirPedido(sup.page, titulo);
  await cotarPedido(sup.page, '1500');
  await sup.ctx.close();

  // Compras (aprovador) não aprova: devolve para ajuste com o motivo
  const compras = await sessao(browser, 'compras');
  const ficha = await abrirPedido(compras.page, titulo);
  // Achado 22/12: na aprovação, "Devolver para ajuste" fica na faixa, junto de Registrar aprovação e Recusar
  await ficha.getByRole('button', { name: 'Devolver para ajuste', exact: true }).click();
  await compras.page.getByLabel('Motivo').fill('Aprovação negada: fora do orçamento do trimestre');
  await compras.page.getByRole('alertdialog').getByRole('button', { name: 'Devolver', exact: true }).click();
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('status, cotacao_reaberta').eq('id', pedidoId).single()).data)
    .toMatchObject({ status: 'em_cotacao', cotacao_reaberta: true });
  await compras.ctx.close();

  // Quem pediu decide encerrar: cancela o pedido
  await colab.page.reload();
  await abrirMenu(colab.page, /^Pedidos de compra/, 'Minha área');
  const fichaColab = await abrirPedido(colab.page, titulo);
  await fichaColab.getByRole('button', { name: 'Cancelar pedido' }).click();
  await colab.page.getByLabel('Motivo').fill('Não precisa mais, seguimos com o equipamento atual');
  await colab.page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar pedido', exact: true }).click();
  await expect.poll(async () => (await banco.from('pedidos_compra').select('status').eq('id', pedidoId).single()).data?.status).toBe('cancelado');

  // Encerrado: o gestor não tem botão e o banco recusa aprovar, comprar ou reabrir
  const gestor = await sessao(browser, 'gestor');
  await gestor.page.getByLabel('Situação').selectOption('todos');
  const fichaGestor = await abrirPedido(gestor.page, titulo);
  await expect(fichaGestor.getByRole('button', { name: /^(Aprovar|Registrar aprovação|Registrar compra)$/ })).toHaveCount(0);
  const bancoGestor = await clienteDe('gestor');
  const { error: aprovaCancelado } = await bancoGestor.rpc('aprovar_pedido', { p_pedido: pedidoId, p_aprovador: 'e2e-gestor', p_forma: 'sistema' });
  expect(aprovaCancelado?.message ?? '').toMatch(/não está aguardando aprovação/);
  const bancoCompras = await clienteDe('compras');
  const { error: compraCancelado } = await bancoCompras.rpc('registrar_compra_pedido', { p_pedido: pedidoId, p_dados: {} });
  expect(compraCancelado, 'pedido cancelado não é comprado').not.toBeNull();
  const { error: reabre } = await bancoCompras.from('pedidos_compra').update({ status: 'em_cotacao' }).eq('id', pedidoId);
  expect(reabre?.message ?? '').toMatch(/Use as ações do pedido/);
  expect((await banco.from('faturas').select('id').eq('pedido_id', pedidoId)).data ?? [], 'sem fatura').toHaveLength(0);

  await Promise.all([colab.ctx.close(), gestor.ctx.close()]);
});

// Achado 21/12 (corrigido em 20270130000001_achados_compras.sql): Compras/admin "Devolver" um
// pedido com a cotação pronta liga cotacao_reaberta. pedidos_visiveis() devolve a coluna (a ficha
// do gestor não mostra "Aprovar") e aprovar_pedido() recusa até a T.I. salvar a cotação de novo.
test('compra: pedido devolvido para ajuste não pode ser aprovado antes da nova cotação', async ({ browser }) => {
  test.setTimeout(240_000);
  const titulo = `Teclado em ajuste ${marca}`;
  const banco = await clienteDe('admin');
  const colab = await sessao(browser, 'colaborador');
  const pedidoId = await pedirCompra(colab.page, titulo, 1);
  await colab.ctx.close();
  const sup = await sessao(browser, 'suporte');
  await abrirPedido(sup.page, titulo);
  await cotarPedido(sup.page, '300');
  // O formulário fecha antes de a gravação terminar: sem esperar, a devolução cruza com ela
  await expect.poll(async () => (await banco.from('pedido_cotacoes').select('id').eq('pedido_id', pedidoId)).data?.length).toBe(1);
  await sup.page.waitForLoadState('networkidle');
  await sup.ctx.close();

  const bancoCompras = await clienteDe('compras');
  const { error: devolveu } = await bancoCompras.rpc('mudar_status_pedido', { p_pedido: pedidoId, p_acao: 'devolver', p_motivo: 'Opção esgotou, refazer cotação' });
  expect(devolveu).toBeNull();
  expect((await banco.from('pedidos_compra').select('cotacao_reaberta').eq('id', pedidoId).single()).data?.cotacao_reaberta).toBe(true);

  // Na tela o gestor não deveria ter "Aprovar" (a cotação voltou para a T.I.)...
  const gestor = await sessao(browser, 'gestor');
  const ficha = await abrirPedido(gestor.page, titulo);
  await expect(ficha.getByRole('button', { name: 'Aprovar', exact: true }), 'gestor sem "Aprovar" com a cotação em ajuste').toHaveCount(0);
  // ...e o banco também recusa a aprovação enquanto a cotação está em ajuste
  const bancoGestor = await clienteDe('gestor');
  const { error } = await bancoGestor.rpc('aprovar_pedido', { p_pedido: pedidoId, p_aprovador: 'e2e-gestor', p_forma: 'sistema' });
  expect(error?.message ?? '', 'aprovação recusada no banco com a cotação devolvida para ajuste').toMatch(/devolvido para ajuste da cotação/);
  expect((await banco.from('pedidos_compra').select('status').eq('id', pedidoId).single()).data?.status).not.toBe('aprovado');

  // A T.I. refaz a cotação (salvar desliga a reabertura) e o gestor passa a aprovar
  const sup2 = await sessao(browser, 'suporte');
  await abrirPedido(sup2.page, titulo);
  // (a opção já existe: ajusta o preço dela e salva — cotarPedido incluiria uma 2ª opção)
  await sup2.page.getByRole('button', { name: 'Editar cotação' }).first().click();
  await sup2.page.getByLabel('Preço unitário').first().fill('320');
  await salvarCotacao(sup2.page);
  await expect.poll(async () => (await banco.from('pedidos_compra').select('cotacao_reaberta').eq('id', pedidoId).single()).data?.cotacao_reaberta).toBe(false);
  await sup2.ctx.close();
  await gestor.page.reload();
  await abrirMenu(gestor.page, /^Pedidos de compra/, 'Minha área');
  const ficha2 = await abrirPedido(gestor.page, titulo);
  await ficha2.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await gestor.page.getByRole('alertdialog').getByRole('button', { name: 'Aprovar', exact: true }).click();
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('status, aprovador_id, cotacao_reaberta').eq('id', pedidoId).single()).data)
    .toMatchObject({ status: 'aprovado', aprovador_id: 'e2e-gestor', cotacao_reaberta: false });
  await gestor.ctx.close();
});

// A3-05: acessório "Novo no estoque" (sem item ligado) pode ser cotado pela T.I.
test('acessório novo no estoque é cotado sem ligar a um item', async ({ browser }) => {
  const titulo = `Acessório novo ${Date.now()}`;
  const colab = await sessao(browser, 'colaborador');
  await colab.page.getByRole('button', { name: 'Novo pedido de compra' }).first().click();
  const form = colab.page.getByRole('dialog', { name: 'Novo pedido de compra' });
  await form.getByLabel('O que precisa ser comprado *').fill(titulo);
  await form.getByLabel(/Para que é/).fill('Suporte para o monitor da estação nova.');
  await form.getByLabel(/^Setor/).selectOption({ label: 'Comercial' });
  await form.getByLabel('Descrição', { exact: true }).first().fill('Suporte articulado de monitor');
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form).toBeHidden();
  await colab.ctx.close();

  const banco = await clienteDe('admin');
  const { data: pedido } = await banco.from('pedidos_compra').select('id').eq('titulo', titulo).single();

  // A T.I. troca o tipo para acessório na própria ficha e cota
  const sup = await sessao(browser, 'suporte');
  await abrirPedido(sup.page, titulo);
  await sup.page.getByRole('button', { name: 'Editar cotação' }).first().click();
  await sup.page.getByLabel('Tipo', { exact: true }).first().selectOption({ label: 'Acessório do estoque (por quantidade)' });
  await sup.page.getByLabel('Valor unitário estimado').fill('80');
  await sup.page.getByRole('button', { name: 'Adicionar opção sem link' }).first().click();
  await sup.page.getByLabel('Loja/fornecedor').selectOption({ label: 'Dell Computadores do Brasil' });
  await sup.page.getByLabel('Preço unitário').fill('80');
  await salvarCotacao(sup.page);
  // a tela fecha a edição antes de a gravação terminar: espera o banco
  await expect
    .poll(async () => (await banco.from('pedido_cotacoes').select('valor').eq('pedido_id', pedido!.id)).data)
    .toHaveLength(1);
  await expect
    .poll(async () => (await banco.from('pedido_itens').select('tipo, estoque_item_id').eq('pedido_id', pedido!.id)).data)
    .toEqual([{ tipo: 'acessorio', estoque_item_id: null }]);
  await sup.ctx.close();
});
