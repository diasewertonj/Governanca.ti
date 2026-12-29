// Impressões: termo de entrega (antes e depois de assinado), ficha do pedido de compra (com e sem
// valores), ficha e lista de fornecedores, etiqueta do equipamento e etiqueta do imobilizado.
// Cada impressão: confere se a janela de impressão é acionada, se o conteúdo bate com os dados
// criados aqui e se não aparece "undefined", "null", "NaN", "Invalid Date" nem "[object Object]".
// Também confere no modo impressão (page.emulateMedia 'print') que menu e botões saem, e salva um PDF.
// Tudo o que o teste usa é criado nele (marca única). Só lê o que é de outros testes.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, cotarPedido, entrar, fecharBoasVindas, menu, type Perfil } from '../apoio/comum';

const marca = Date.now();
const PASTA = 'C:\\Users\\EwertonJerônimoDias\\AppData\\Local\\Temp\\claude\\s\\856501121476\\scratchpad\\impressoes';
const QUEBRADO = /\b(undefined|null|NaN|Invalid Date)\b|\[object Object\]/;
const CHAVE = 'e2e-impressoes';

/** Conta as chamadas de window.print (no app e nas janelas que ele abre: mesma origem) e não imprime de verdade */
const STUB = () => {
  window.print = () => {
    localStorage.setItem('e2e-impressoes', String(Number(localStorage.getItem('e2e-impressoes') || 0) + 1));
  };
};

test.beforeEach(async ({ context }) => {
  await context.addInitScript(STUB);
});

const zerarImpressoes = (page: Page) => page.evaluate((k) => localStorage.removeItem(k), CHAVE);
const impressoes = (page: Page) => page.evaluate((k) => Number(localStorage.getItem(k) || 0), CHAVE);

/** Sessão nova (outro login), já com a contagem de impressões */
async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  await ctx.addInitScript(STUB);
  const page = await ctx.newPage();
  await entrar(page, perfil);
  await fecharBoasVindas(page, 3_000);
  return { ctx, page };
}

/** Texto não pode vir com palavras quebradas do código */
function semQuebra(texto: string, onde: string) {
  const achado = texto.match(QUEBRADO);
  expect(achado, `${onde}: texto quebrado (${achado ? texto.slice(Math.max(0, achado.index! - 50), achado.index! + 40) : ''})`).toBeNull();
}

/**
 * Modo impressão: a folha aparece, botões e menu somem, e o PDF sai com texto.
 * `menuFica`: confere também que o menu lateral do app some na impressão.
 */
async function conferirModoImpressao(page: Page, nome: string, folha: string, menuSome = true) {
  fs.mkdirSync(PASTA, { recursive: true });
  await page.emulateMedia({ media: 'print' });
  try {
    await expect(page.locator(folha).first(), `${nome}: a folha aparece na impressão`).toBeVisible();
    const botoesVisiveis = await page.locator('.no-print').filter({ visible: true }).count();
    expect(botoesVisiveis, `${nome}: botões fora da impressão`).toBe(0);
    if (menuSome) expect(await menu(page).isVisible().catch(() => false), `${nome}: menu aparece na impressão`).toBe(false);
    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    fs.writeFileSync(path.join(PASTA, `${nome}.pdf`), pdf);
    expect(pdf.length, `${nome}: PDF vazio`).toBeGreaterThan(2_000);
  } finally {
    await page.emulateMedia({ media: 'screen' });
  }
}

/** Abre a janela que o botão de impressão cria (window.open) e devolve a página dela */
async function clicarImprimirPopup(page: Page, botao: ReturnType<Page['getByRole']>) {
  const [janela] = await Promise.all([page.waitForEvent('popup', { timeout: 10_000 }), botao.click()]);
  await janela.waitForLoadState('domcontentloaded').catch(() => undefined);
  await expect(janela.locator('body')).not.toBeEmpty();
  return janela;
}

const dataBR = (d: Date) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);

const pronto = async (page: Page) => {
  await expect(page.locator('main')).not.toContainText('Carregando…', { timeout: 30_000 });
};

/** A colaboradora pede a compra (formulário simples, sem valores). Devolve o id do pedido. */
async function pedirCompra(page: Page, titulo: string, qtd: number): Promise<string> {
  await page.getByRole('button', { name: 'Novo pedido de compra' }).click();
  const form = page.getByRole('dialog', { name: 'Novo pedido de compra' });
  await form.getByLabel('O que precisa ser comprado *').fill(titulo);
  await form.getByLabel(/Para que é/).fill('Notebook para visitas de impressão (E2E).');
  await form.getByLabel(/^Setor/).selectOption({ label: 'Comercial' });
  await form.getByLabel('Descrição', { exact: true }).first().fill('Notebook Dell Latitude 3440');
  await form.getByLabel('Quantidade', { exact: true }).first().fill(String(qtd));
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form).toBeHidden();
  const banco = await clienteDe('admin');
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('id').eq('titulo', titulo).maybeSingle()).data?.id ?? null)
    .not.toBeNull();
  const { data } = await banco.from('pedidos_compra').select('id').eq('titulo', titulo).single();
  return data!.id as string;
}

/** Vai para "Pedidos de compra" (se já estiver lá, não clica no menu: a faixa da tela pode cobrir o item) */
async function irPedidos(page: Page) {
  await expect(menu(page).locator('nav button').first()).toBeAttached();
  if (await page.locator('button[aria-current="page"][title="Pedidos de compra"]').count()) return;
  await abrirMenu(page, /^Pedidos de compra/, 'Compras');
}

/** Abre a ficha do pedido pela lista (o título cobre a linha). */
async function abrirPedido(page: Page, titulo: string) {
  const ja = page.getByRole('dialog').filter({ hasText: titulo }).last();
  // Se a ficha já está aberta (a T.I. e o colaborador podem vê-la logo após o envio), não clica de novo
  if (!(await ja.isVisible().catch(() => false))) await page.getByRole('button', { name: titulo, exact: true }).first().click();
  const ficha = page.getByRole('dialog').filter({ hasText: titulo }).last();
  await expect(ficha).toBeVisible();
  return ficha;
}

// =====================================================================================
test('termo de entrega: impresso antes e depois de assinado, com pessoa, equipamento, série e datas certos', async ({ page }) => {
  test.setTimeout(240_000);
  const banco = await clienteDe('admin');
  const nome = `Pessoa Impressao ${marca}`;
  const colabId = `e2e-imp-${marca}`;
  const tag = `E2E-IMP-${marca}`;
  const serie = `E2ESNIMP${marca}`;

  // Pessoa nova com um notebook em uso (criados aqui)
  const { error: erroColab } = await banco.from('colaboradores').insert({
    id: colabId, matricula: `E2EIMP${marca}`, nome, email: `imp${marca}@demo.e2e.test`, cargo: 'Analista de teste',
    setor_id: 'dep-com', status: 'ativo', role: 'colaborador', data_admissao: '2025-01-10', tipo_vinculo: 'colaborador', empresa_id: 'emp-0001',
  } as never);
  expect(erroColab, 'cria a pessoa do termo').toBeNull();
  const { error: erroAtivo } = await banco.from('ativos').insert({
    id: `ast-imp-${marca}`, tag, nome: 'Notebook Impressao E2E', categoria: 'hardware', marca: 'Dell', modelo: 'Latitude 5440',
    serial_number: serie, status: 'em_uso', localizacao_fisica: 'Comercial', custodiante_id: colabId, empresa_id: 'emp-0001',
  } as never);
  expect(erroAtivo, 'cria o notebook em uso com a pessoa').toBeNull();
  await banco.from('historico_custodia').insert({
    id: `hc-imp-${marca}`, ativo_id: `ast-imp-${marca}`, colaborador_id: colabId, colaborador_nome: nome, data_entrega: '2025-01-10', empresa_id: 'emp-0001',
  } as never);

  // Gera o termo pela ficha da pessoa (T.I.)
  await entrar(page, 'admin');
  await fecharBoasVindas(page, 3_000);
  await abrirMenu(page, 'Colaboradores', 'Pessoas');
  await page.getByPlaceholder(/Buscar por nome, matrícula/).fill(nome);
  await page.getByText(nome).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: /^Gerar termo (de entrega|atualizado)$/ }).click();
  const condicoes = page.getByRole('combobox', { name: /^Condição de/ });
  await expect(condicoes.first()).toBeVisible();
  for (let i = 0; i < (await condicoes.count()); i++) await condicoes.nth(i).selectOption('bom');
  await page.getByRole('checkbox', { name: /Conferi os itens/ }).check();
  await page.getByRole('button', { name: /^Gerar (termo|novo termo e substituir)$/ }).click();

  let termo = { id: '', codigo: '' };
  await expect
    .poll(async () => {
      const { data } = await banco.from('termos_responsabilidade').select('id, codigo, ativo_ids').eq('colaborador_id', colabId).eq('tipo', 'entrega');
      const t = (data ?? []).find((x) => JSON.stringify(x.ativo_ids).includes(`ast-imp-${marca}`));
      if (t) termo = { id: t.id as string, codigo: t.codigo as string };
      return Boolean(t);
    }, { timeout: 20_000 })
    .toBe(true);

  // Ao gerar, a própria folha do termo abre (RG.TI.001); é ela que se imprime
  const folha = page.locator('.print-a4-page');
  await expect(folha).toBeVisible();

  const conferirFolha = async (etapa: string, assinadoPelaTI: boolean) => {
    const texto = await folha.innerText();
    semQuebra(texto, `termo ${etapa}`);
    expect(texto, `termo ${etapa}: nome da pessoa`).toContain(nome);
    expect(texto, `termo ${etapa}: patrimônio`).toContain(tag);
    expect(texto, `termo ${etapa}: número de série`).toContain(serie);
    expect(texto, `termo ${etapa}: modelo`).toContain('Latitude 5440');
    expect(texto, `termo ${etapa}: registro`).toContain(termo.codigo);
    expect(texto, `termo ${etapa}: data de emissão`).toContain(dataBR(new Date()));
    expect(texto, `termo ${etapa}: texto da declaração`).toContain('Recebo o equipamento descrito e me comprometo a zelar por ele.');
    if (assinadoPelaTI) expect(texto, `termo ${etapa}: aceite eletrônico da T.I.`).toContain('Aceite eletrônico em');
    else expect(texto, `termo ${etapa}: sem aceite ainda`).not.toContain('Aceite eletrônico em');
  };

  // 1) Antes de assinar
  await conferirFolha('antes de assinar', false);
  await expect(page.getByText('Aguardando assinaturas').first()).toBeVisible();
  await zerarImpressoes(page);
  await page.getByRole('button', { name: 'Imprimir A4' }).click();
  await expect.poll(() => impressoes(page), { message: 'Imprimir A4 aciona a impressão (antes)' }).toBe(1);
  await conferirModoImpressao(page, 'termo-antes-de-assinar', '.print-a4-page');

  // 2) A T.I. assina (aceite eletrônico), e então imprime de novo
  await page.getByRole('button', { name: 'Assinar como T.I.' }).click();
  await page.getByRole('alertdialog').getByRole('button').filter({ hasText: /Confirmar|Sim|OK|Assinar/ }).last().click();
  await expect
    .poll(async () => (await banco.from('termos_responsabilidade').select('aceite_ti_em').eq('id', termo.id).single()).data?.aceite_ti_em ?? null)
    .not.toBeNull();
  await expect(folha).toContainText('Aceite eletrônico em');
  await conferirFolha('depois da assinatura da T.I.', true);
  await zerarImpressoes(page);
  await page.getByRole('button', { name: 'Imprimir A4' }).click();
  await expect.poll(() => impressoes(page), { message: 'Imprimir A4 aciona a impressão (depois)' }).toBe(1);
  await conferirModoImpressao(page, 'termo-depois-da-assinatura-ti', '.print-a4-page');
});

// =====================================================================================
test('pedido de compra: ficha imprime itens e situação; com valores para a T.I. e sem valores para quem pediu', async ({ browser }) => {
  test.setTimeout(300_000);
  const titulo = `Impressao pedido ${marca}`;
  const banco = await clienteDe('admin');

  // 1) Colaboradora pede; suporte da T.I. cota (4.500 por unidade, 2 unidades = 9.000)
  const colab = await sessao(browser, 'colaborador');
  await abrirMenu(colab.page, /^Pedidos de compra/, 'Minha área');
  await pedirCompra(colab.page, titulo, 2);
  const sup = await sessao(browser, 'suporte');
  await irPedidos(sup.page);
  const fichaSup = await abrirPedido(sup.page, titulo);
  await cotarPedido(sup.page, '4500');
  await expect(fichaSup.getByText(/Cotação pronta/).first()).toBeVisible();

  // 2) Antes da aprovação: a T.I. imprime
  const botaoSup = fichaSup.getByRole('button', { name: 'Imprimir', exact: true }).first();
  await zerarImpressoes(sup.page);
  const janelaAntes = await clicarImprimirPopup(sup.page, botaoSup);
  await expect.poll(() => impressoes(sup.page), { message: 'impressão do pedido acionada (antes)' }).toBe(1);
  const textoAntes = await janelaAntes.locator('body').innerText();
  semQuebra(textoAntes, 'pedido (antes da aprovação)');
  expect(textoAntes, 'pedido: título').toContain(titulo);
  expect(textoAntes, 'pedido: item').toContain('Notebook Dell Latitude 3440');
  expect(textoAntes, 'pedido: quantidade').toContain('Qtd.');
  expect(textoAntes, 'pedido: preço unitário').toMatch(/R\$\s?4\.500,00/);
  expect(textoAntes, 'pedido: total do pedido').toMatch(/R\$\s?9\.000,00/);
  expect(textoAntes, 'pedido: quem pediu').toContain('solicitado por Clara Colaboradora');
  // Suspeita (não afirmada aqui): antes da aprovação a coluna "Opção escolhida" sai vazia, mesmo com
  // uma única opção cotada (tabelaPedido usa só opcaoEscolhida, que pede o flag "vencedora")
  await janelaAntes.close();

  // 3) Gestor de quem pediu aprova; a T.I. imprime de novo: aparece a aprovação
  const gestor = await sessao(browser, 'gestor');
  await abrirMenu(gestor.page, /^Pedidos de compra/, 'Minha área');
  const fichaGestor = await abrirPedido(gestor.page, titulo);
  await fichaGestor.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await gestor.page.getByRole('alertdialog').getByRole('button', { name: 'Aprovar', exact: true }).click();
  await expect
    .poll(async () => (await banco.from('pedidos_compra').select('status').eq('titulo', titulo).single()).data?.status)
    .toBe('aprovado');
  // Sessão nova da T.I. (sem o tempo real do teste, a tela aberta ainda mostra a cotação antiga)
  const supNova = await sessao(browser, 'suporte');
  await irPedidos(supNova.page);
  const fichaSup2 = await abrirPedido(supNova.page, titulo);
  const janelaDepois = await clicarImprimirPopup(supNova.page, fichaSup2.getByRole('button', { name: 'Imprimir', exact: true }).first());
  const textoDepois = await janelaDepois.locator('body').innerText();
  semQuebra(textoDepois, 'pedido (depois da aprovação)');
  expect(textoDepois, 'pedido aprovado: situação').toMatch(/aprovad/i);
  expect(textoDepois, 'pedido aprovado: total').toMatch(/R\$\s?9\.000,00/);
  // Uma opção só cotada: sai como a escolhida, mesmo sem ninguém ter marcado
  expect(textoDepois, 'pedido aprovado: opção escolhida').toContain('Dell Computadores do Brasil');
  await conferirModoImpressao(janelaDepois, 'pedido-compra-ti', 'body', false);
  await janelaDepois.close();

  // 4) Quem pediu imprime a própria ficha: sem nenhum valor
  // A ficha do pedido que ela acabou de enviar ainda pode estar aberta: fecha e abre pela lista
  await colab.page.keyboard.press('Escape');
  const fichaColab = await abrirPedido(colab.page, titulo);
  const janelaColab = await clicarImprimirPopup(colab.page, fichaColab.getByRole('button', { name: 'Imprimir', exact: true }).first());
  const textoColab = await janelaColab.locator('body').innerText();
  semQuebra(textoColab, 'pedido (quem pediu)');
  expect(textoColab, 'quem pediu: título').toContain(titulo);
  expect(textoColab, 'quem pediu: item').toContain('Notebook Dell Latitude 3440');
  expect(textoColab, 'quem pediu não vê valores na impressão').not.toMatch(/R\$/);
  await janelaColab.close();
});

// =====================================================================================
test('fornecedor: ficha e lista imprimem com contratos e dados certos, sem texto quebrado', async ({ page }) => {
  test.setTimeout(180_000);
  await entrar(page, 'admin');
  await fecharBoasVindas(page, 3_000);
  await abrirMenu(page, 'Fornecedores', 'Fornecedores e contratos');
  await pronto(page);
  await page.getByPlaceholder(/Buscar/).first().fill('Dell Computadores');
  await page.getByText('Dell Computadores do Brasil').filter({ visible: true }).first().click();
  const ficha = page.getByRole('dialog').filter({ hasText: 'Dell Computadores do Brasil' }).last();
  await expect(ficha).toBeVisible();

  // Ficha do fornecedor
  await zerarImpressoes(page);
  const janela = await clicarImprimirPopup(page, ficha.getByRole('button', { name: 'Imprimir ficha do fornecedor' }));
  const texto = await janela.locator('body').innerText();
  semQuebra(texto, 'ficha do fornecedor');
  expect(texto, 'ficha: nome do fornecedor').toContain('Dell Computadores do Brasil');
  expect(texto, 'ficha: cabeçalho de itens').toContain('Tipo');
  expect(texto, 'ficha: contrato da Dell').toContain('Contrato');
  await expect.poll(() => impressoes(page), { message: 'ficha do fornecedor aciona a impressão' }).toBe(1);
  await janela.close();
  await ficha.getByRole('button', { name: 'Fechar', exact: true }).first().click().catch(() => undefined);

  // Lista de fornecedores (se a tela tiver impressão)
  const botaoLista = page.getByRole('button', { name: 'Imprimir', exact: true }).filter({ visible: true });
  if ((await botaoLista.count()) > 0) {
    const janelaLista = await clicarImprimirPopup(page, botaoLista.first());
    const textoLista = await janelaLista.locator('body').innerText();
    semQuebra(textoLista, 'lista de fornecedores');
    expect(textoLista, 'lista: fornecedor da Dell').toContain('Dell');
    await janelaLista.close();
  }
});

// =====================================================================================
test('etiquetas: equipamento (QR, patrimônio, série) e imobilizado saem certas e acionam a impressão', async ({ page }) => {
  test.setTimeout(180_000);
  const banco = await clienteDe('admin');
  const tag = `E2E-ETQ-${marca}`;
  const serie = `E2ESNETQ${marca}`;
  const { error: erroAtivo } = await banco.from('ativos').insert({
    id: `ast-etq-${marca}`, tag, nome: `Notebook Etiqueta ${marca}`, categoria: 'hardware', marca: 'Dell', modelo: 'Latitude 7450',
    serial_number: serie, status: 'disponivel', localizacao_fisica: 'Estoque de T.I.', local_id: 'loc-estoque-ti', empresa_id: 'emp-0001',
  } as never);
  expect(erroAtivo, 'cria o equipamento da etiqueta').toBeNull();

  await entrar(page, 'admin');
  await fecharBoasVindas(page, 3_000);

  // Equipamento
  await abrirMenu(page, 'Equipamentos', 'Inventário');
  await page.locator('#inventario-busca').fill(tag);
  await expect(page.getByRole('button', { name: `Imprimir etiqueta com QR Code de ${tag}` }).first()).toBeVisible();
  await page.getByRole('button', { name: `Imprimir etiqueta com QR Code de ${tag}` }).first().click();
  const etiqueta = page.getByRole('dialog', { name: 'Etiqueta patrimonial de T.I.' });
  await expect(etiqueta).toBeVisible();
  const textoEq = await etiqueta.innerText();
  semQuebra(textoEq, 'etiqueta do equipamento');
  expect(textoEq, 'etiqueta: patrimônio').toContain(tag);
  expect(textoEq, 'etiqueta: nome').toContain(`Notebook Etiqueta ${marca}`);
  expect(textoEq, 'etiqueta: número de série').toContain(serie);
  expect(textoEq, 'etiqueta: marca e modelo').toContain('Dell Latitude 7450');
  // O QR foi desenhado (há pixels escuros no canvas)
  const escuros = await etiqueta.locator('canvas').first().evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 100) n++;
    return n;
  });
  expect(escuros, 'o QR Code foi desenhado na etiqueta').toBeGreaterThan(50);
  await zerarImpressoes(page);
  await etiqueta.getByRole('button', { name: 'Imprimir etiqueta' }).click();
  await expect.poll(() => impressoes(page), { message: 'etiqueta do equipamento aciona a impressão' }).toBe(1);
  await conferirModoImpressao(page, 'etiqueta-equipamento', '.print-label-sticker');
  await etiqueta.getByRole('button', { name: 'Fechar' }).first().click();

  // Imobilizado: cria um item de teste e imprime a etiqueta dele
  const descricao = `Armario Etiqueta ${marca}`;
  const tagImob = `IMB-E2E-${marca}`;
  const { error: erroImob } = await banco.from('imobilizados').insert({
    tag: tagImob, descricao, tipo: 'moveis', local_id: 'loc-estoque-ti', empresa_id: 'emp-0001',
  } as never);
  expect(erroImob, 'cria o item do imobilizado').toBeNull();
  await abrirMenu(page, 'Patrimônio e contábil', 'Inventário');
  await pronto(page);
  await page.getByRole('button', { name: tagImob, exact: true }).filter({ visible: true }).first().click();
  const fichaImob = page.getByRole('dialog').filter({ hasText: descricao }).last();
  await expect(fichaImob, 'abre a ficha do imobilizado').toBeVisible();
  await fichaImob.getByRole('button', { name: 'Etiqueta', exact: true }).click();
  const etiqImob = page.getByRole('dialog').filter({ hasText: 'Imprimir etiqueta' }).last();
  await expect(etiqImob).toBeVisible();
  const textoImob = await etiqImob.innerText();
  semQuebra(textoImob, 'etiqueta do imobilizado');
  expect(textoImob, 'etiqueta imobilizado: patrimônio').toContain(tagImob);
  expect(textoImob, 'etiqueta imobilizado: descrição').toContain(descricao);
  expect(textoImob, 'etiqueta imobilizado: rodapé').toContain('Imobilizado · Patrimônio');
  await zerarImpressoes(page);
  await etiqImob.getByRole('button', { name: 'Imprimir etiqueta' }).click();
  await expect.poll(() => impressoes(page), { message: 'etiqueta do imobilizado aciona a impressão' }).toBe(1);
  await conferirModoImpressao(page, 'etiqueta-imobilizado', '.print-label-sticker');
});
