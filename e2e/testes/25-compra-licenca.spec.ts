// Compra de software/licença (23/12), pela tela, trocando de login a cada perfil:
// - quem pede (colaboradora) escolhe "Software / licença" e informa os assentos;
// - a T.I. cota: licença nova com cobrança mensal e preço por assento, ou a sugestão
//   "Usar a licença existente (+N assentos)" quando o nome bate com uma cadastrada;
// - Compras registra com "1º vencimento" (sem frete em pedido só de software);
// - a T.I. recebe: a nova é criada sozinha (assento para quem pediu) e a existente soma os
//   assentos com o novo valor (valor fechado: pedido no recebimento, já sugerido);
// - confere em Softwares e licenças e em Custos da T.I. › Relatórios (custo recorrente).
// SQL: 20270139000000_compra_licenca.sql (test:db compra_licenca).
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, salvarCotacao, type Perfil } from '../apoio/comum';

const marca = Date.now();
const reais = (v: number) => new RegExp(`R\\$\\s?${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, '\\.')}`);
const periodo = (v: number, suf: string) => new RegExp(reais(v).source + suf);

// Datas no fuso de São Paulo: compra hoje, 1º vencimento dia 10 do mês que vem, renovação 1 mês depois
const hojeSP = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const [ANO, MES] = hojeSP.split('-').map(Number);
const dia10 = (mais: number) => {
  const d = new Date(Date.UTC(ANO, MES - 1 + mais, 10));
  return d.toISOString().slice(0, 10);
};
const VENC = dia10(1);
const RENOVA = dia10(2);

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

/** A colaboradora pede um software (o tipo "Software / licença" agora aparece para quem pede). */
async function pedirSoftware(browser: Browser, titulo: string, nome: string, assentos: number): Promise<string> {
  const colab = await sessao(browser, 'colaborador');
  const page = colab.page;
  await page.getByRole('button', { name: 'Novo pedido de compra' }).first().click();
  const form = page.getByRole('dialog', { name: 'Novo pedido de compra' });
  await form.getByLabel('O que precisa ser comprado *').fill(titulo);
  await form.getByLabel(/Para que é/).fill('Software para a equipe comercial trabalhar com os clientes.');
  await form.getByLabel(/^Setor/).selectOption({ label: 'Comercial' });
  await form.getByLabel('Tipo', { exact: true }).first().selectOption({ label: 'Software / licença' });
  await form.getByLabel('Nome do software / plano').first().fill(nome);
  await form.getByLabel('Assentos (usuários)').first().fill(String(assentos));
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(form).toBeHidden();
  await colab.ctx.close();
  const banco = await clienteDe('admin');
  const { data } = await banco.from('pedidos_compra').select('id').eq('titulo', titulo).single();
  const { data: itens } = await banco.from('pedido_itens').select('tipo, quantidade').eq('pedido_id', data!.id);
  expect(itens, 'item gravado como licença com os assentos').toEqual([{ tipo: 'licenca', quantidade: assentos }]);
  return data!.id as string;
}

/** Gestor aprova (vendo a licença e o custo recorrente) e Compras registra a compra com o 1º vencimento (sem frete). */
async function aprovarERegistrar(browser: Browser, titulo: string, pedidoId: string, v: { recorrente: RegExp; rotulo: RegExp; totalCompra: number }) {
  const banco = await clienteDe('admin');
  const gestor = await sessao(browser, 'gestor');
  const fichaG = await abrirPedido(gestor.page, titulo);
  // Gestor vê como a licença é cobrada (antes via "Licença nova · cobrança a definir") e o custo que se repete
  await expect(fichaG.getByText(v.rotulo).first(), 'gestor vê a licença e a cobrança').toBeVisible();
  await expect(fichaG.getByText(/Custo recorrente/).first(), 'quem aprova vê o custo recorrente').toContainText(v.recorrente);
  await fichaG.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await gestor.page.getByRole('alertdialog').getByRole('button', { name: 'Aprovar', exact: true }).click();
  await expect.poll(async () => (await banco.from('pedidos_compra').select('status').eq('id', pedidoId).single()).data?.status).toBe('aprovado');
  await gestor.ctx.close();

  const compras = await sessao(browser, 'compras');
  const c = compras.page;
  const ficha = await abrirPedido(c, titulo);
  await ficha.getByRole('button', { name: 'Registrar compra', exact: true }).click();
  await expect(c.getByText('1º vencimento *'), 'com licença o vencimento é o 1º vencimento').toBeVisible();
  await expect(c.locator('#compra-frete'), 'pedido só de software não tem frete').toHaveCount(0);
  // Com fornecedor cadastrado o campo Loja nem aparece; sem ele, o exemplo não é de loja de equipamento
  await expect(c.locator('#compra-loja[placeholder*="Kabum"]')).toHaveCount(0);
  await c.locator('#compra-data').fill(hojeSP);
  await c.locator('#compra-venc').fill(VENC);
  await c.getByLabel('Forma de pagamento').selectOption({ label: 'PIX' });
  await expect(c.getByRole('button', { name: /^Registrar compra \(/ }), `total da compra ${v.totalCompra}`).toHaveText(reais(v.totalCompra));
  await c.getByRole('button', { name: /^Registrar compra \(/ }).click();
  const conf = c.getByRole('alertdialog');
  if (await conf.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await conf.getByRole('button', { name: 'Registrar compra', exact: true }).click();
  await expect.poll(async () => (await banco.from('pedidos_compra').select('status').eq('id', pedidoId).single()).data?.status).toBe('comprado');
  await compras.ctx.close();
}

/** A licença do pedido pelo item (a coluna licencas_software.pedido_id não é lida direto pela tabela: a tela lê pela função) */
async function licencaDoPedido(pedidoId: string): Promise<string> {
  const banco = await clienteDe('admin');
  const { data } = await banco.from('pedido_itens').select('licenca_id').eq('pedido_id', pedidoId).single();
  return (data?.licenca_id as string) || 'sem-licenca';
}

async function abrirRecebimento(page: Page, titulo: string) {
  await page.reload();
  await abrirMenu(page, /^Pedidos de compra/);
  const ficha = await abrirPedido(page, titulo);
  await ficha.getByRole('button', { name: 'Registrar recebimento' }).first().click();
  const rec = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Registrar recebimento', level: 2 }) });
  await expect(rec).toBeVisible();
  await expect(rec.getByRole('region', { name: 'Licenças' })).toBeVisible();
  return { ficha, rec };
}

async function registrarRecebimento(page: Page, rec: Locator) {
  await rec.getByRole('button', { name: 'Registrar recebimento', exact: true }).click();
  const conf = page.getByRole('alertdialog');
  if (await conf.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await conf.getByRole('button', { name: 'Registrar recebimento', exact: true }).click();
  await expect(rec).toBeHidden({ timeout: 15_000 });
}

/** Softwares e licenças (T.I.) e Custos da T.I. › Relatórios (admin) mostram a licença e o valor. */
async function conferirTelas(browser: Browser, nome: string, valor: number, assentos: string) {
  const sup = await sessao(browser, 'suporte');
  await abrirMenu(sup.page, 'Softwares e licenças', 'Inventário');
  await sup.page.locator('#inventario-busca').fill(nome);
  const cartao = sup.page.locator('div.cartao').filter({ has: sup.page.getByRole('button', { name: nome, exact: true }) });
  await expect(cartao).toContainText(assentos);
  await expect(cartao, `valor ${valor} em Softwares e licenças`).toContainText(reais(valor));
  await sup.ctx.close();

  const adm = await sessao(browser, 'admin');
  await abrirMenu(adm.page, 'Relatórios', 'Custos da T.I.');
  await adm.page.getByRole('tab', { name: 'Exportações' }).click();
  await adm.page.getByPlaceholder('Buscar contrato ou software…').fill(nome);
  const linha = adm.page.locator('li').filter({ hasText: nome });
  await expect(linha, `custo recorrente ${valor}/mês em Custos da T.I.`).toContainText(reais(valor));
  await adm.ctx.close();
}

test('licença nova: cotada com cobrança mensal por assento e criada sozinha no recebimento', async ({ browser }) => {
  test.setTimeout(360_000);
  const titulo = `Software novo ${marca}`;
  const nome = `Figma E2E ${marca}`;
  const banco = await clienteDe('admin');
  const pedidoId = await pedirSoftware(browser, titulo, nome, 2);

  // T.I. cota: licença nova, mensal, por assento, R$ 45 o assento
  const sup = await sessao(browser, 'suporte');
  const s = sup.page;
  await abrirPedido(s, titulo);
  await s.getByRole('button', { name: 'Editar cotação' }).first().click();
  await expect(s.getByLabel('Licença', { exact: true })).toHaveValue('');
  await s.getByLabel('Cobrança', { exact: true }).selectOption({ label: 'Mensal' });
  await expect(s.getByLabel('Tipo de preço')).toHaveValue('assento');
  await s.getByLabel('Valor por assento/mês').fill('45');
  await s.getByRole('button', { name: 'Adicionar opção sem link' }).first().click();
  await s.getByLabel('Loja/fornecedor').selectOption({ label: 'Dell Computadores do Brasil' });
  await expect(s.getByLabel('Fabricante'), 'opção de software pede o fabricante, sem modelo').toBeVisible();
  await s.getByLabel('Preço por assento/mês').fill('45');
  await salvarCotacao(s);
  await expect
    .poll(async () => (await banco.from('pedido_itens').select('licenca_cobranca, licenca_preco_assento, licenca_renovacao_auto').eq('pedido_id', pedidoId).single()).data)
    .toEqual({ licenca_cobranca: 'mensal', licenca_preco_assento: true, licenca_renovacao_auto: true });

  await aprovarERegistrar(browser, titulo, pedidoId, { rotulo: /Licença nova · Mensal · preço por assento/, recorrente: periodo(90, '/mês'), totalCompra: 90 });

  // T.I. recebe: cobrança e renovação já vêm da cotação; 1 assento para quem pediu (marcado)
  const { ficha, rec } = await abrirRecebimento(s, titulo);
  await expect(rec.getByLabel('Cobrança *')).toHaveValue('mensal');
  await expect(rec.getByLabel('Renovação *'), 'renovação = 1º vencimento + 1 mês').toHaveValue(RENOVA);
  await expect(rec.getByText(reais(90)).first(), 'total = 2 × R$ 45').toBeVisible();
  await expect(rec.getByRole('checkbox', { name: /^Dar 1 assento a/ })).toBeChecked();
  await expect(rec.getByLabel('Assentos ativados agora'), 'recebimento de software fala em ativação').toBeVisible();
  await expect(rec.getByLabel('Data da ativação *')).toBeVisible();
  await registrarRecebimento(s, rec);

  await expect
    .poll(async () => {
      // Pela função licencas_visiveis, como a tela (a tabela direta só entrega parte das colunas)
      const r = await banco.rpc('licencas_visiveis').select('nome, assentos_totais, valor_mensal, tipo_cobranca, forma_cobranca, preco_por_assento, data_renovacao, colaboradores_ids, status').eq('id', await licencaDoPedido(pedidoId));
      return r.error ? r.error.message : r.data;
    })
    .toEqual([{ nome, assentos_totais: 2, valor_mensal: 90, tipo_cobranca: 'mensal', forma_cobranca: 'propria', preco_por_assento: true, data_renovacao: RENOVA, colaboradores_ids: ['e2e-colab'], status: 'ativa' }]);
  // Pedido de origem ligado: "Licença nova → criada" (não "existente") e o link para a ficha da licença
  await expect(ficha.getByText(/Licença nova → criada/)).toBeVisible();
  await ficha.getByRole('button', { name: 'Abrir a licença' }).first().click();
  await expect(s.getByRole('dialog').filter({ hasText: nome }).last()).toBeVisible();
  await sup.ctx.close();

  await conferirTelas(browser, nome, 90, '1 de 2');
});

test('licença existente com valor fechado: sugestão pelo nome, soma assentos e pede o novo valor', async ({ browser }) => {
  test.setTimeout(360_000);
  const titulo = `Software existente ${marca}`;
  const nome = `Acrobat E2E ${marca}`;
  const licId = `lic-e2e-cl-${marca}`;
  const banco = await clienteDe('admin');
  const { error: cad } = await banco.from('licencas_software').insert({
    id: licId, nome, fornecedor: 'Dell Computadores do Brasil', assentos_totais: 4, valor_mensal: 200, preco_por_assento: false,
    forma_cobranca: 'propria', tipo_cobranca: 'mensal', data_renovacao: VENC, dia_vencimento: 10, departamento_id: 'dep-com', empresa_id: 'emp-0001',
  } as never);
  expect(cad, 'licença existente cadastrada').toBeNull();
  const pedidoId = await pedirSoftware(browser, titulo, `${nome} (assento mensal)`, 2);

  // T.I. cota: nome igual ao de uma licença cadastrada já vem com a existente escolhida
  const sup = await sessao(browser, 'suporte');
  const s = sup.page;
  await abrirPedido(s, titulo);
  await s.getByRole('button', { name: 'Editar cotação' }).first().click();
  await expect(s.getByLabel('Licença', { exact: true }), 'nome igual: existente pré-selecionada').toHaveValue(licId);
  await expect(s.getByText(/o novo valor é informado no recebimento/), 'valor fechado: avisa que o valor vem no recebimento').toBeVisible();
  // Valor fechado: o item é o acréscimo no plano (não o preço por assento × assentos)
  await s.getByLabel('Acréscimo no plano/mês').first().fill('100');
  await s.getByRole('button', { name: 'Adicionar opção sem link' }).first().click();
  await s.getByLabel('Loja/fornecedor').selectOption({ label: 'Dell Computadores do Brasil' });
  await expect(s.getByLabel('Acréscimo no plano/mês').last(), 'a opção nasce com o valor do item').toHaveValue(/100/);
  await salvarCotacao(s);
  await expect.poll(async () => (await banco.from('pedido_itens').select('licenca_id').eq('pedido_id', pedidoId).single()).data?.licenca_id).toBe(licId);

  await aprovarERegistrar(browser, titulo, pedidoId, { rotulo: /Licença existente \(soma assentos\) · Mensal · valor fechado do plano/, recorrente: periodo(100, '/mês'), totalCompra: 100 });

  // T.I. recebe: hoje 4 → depois 6; o novo valor vem sugerido (200 + acréscimo de 100) e é corrigido para 280
  const { rec } = await abrirRecebimento(s, titulo);
  await expect(rec.getByText(/Hoje 4 assentos/)).toBeVisible();
  const novoValor = rec.getByLabel(/^Novo valor da licença/);
  await expect(novoValor).toHaveValue(/300/);
  await novoValor.fill('280');
  await registrarRecebimento(s, rec);
  await expect
    .poll(async () => (await banco.from('licencas_software').select('assentos_totais, valor_mensal, colaboradores_ids').eq('id', licId).single()).data)
    .toEqual({ assentos_totais: 6, valor_mensal: 280, colaboradores_ids: ['e2e-colab'] });
  // O lembrete "Atualizar o valor" não é mais criado (o valor já foi atualizado)
  expect((await banco.from('lembretes').select('id').eq('licenca_id', licId)).data ?? []).toHaveLength(0);
  await sup.ctx.close();

  await conferirTelas(browser, nome, 280, '1 de 6');
});

test('licença nova com valor fechado do plano: R$ 3.000/ano com 5 assentos é R$ 3.000, não R$ 15.000', async ({ browser }) => {
  test.setTimeout(360_000);
  const titulo = `Plano fechado ${marca}`;
  const nome = `Plano E2E ${marca}`;
  const banco = await clienteDe('admin');
  const pedidoId = await pedirSoftware(browser, titulo, nome, 5);

  const sup = await sessao(browser, 'suporte');
  const s = sup.page;
  await abrirPedido(s, titulo);
  await s.getByRole('button', { name: 'Editar cotação' }).first().click();
  await s.getByLabel('Cobrança', { exact: true }).selectOption({ label: 'Anual' });
  await s.getByLabel('Tipo de preço').selectOption('fechado');
  await s.getByLabel('Valor do plano/ano').fill('3000');
  await s.getByRole('button', { name: 'Adicionar opção sem link' }).first().click();
  await s.getByLabel('Loja/fornecedor').selectOption({ label: 'Dell Computadores do Brasil' });
  await expect(s.getByLabel('Preço do plano/ano'), 'opção com o rótulo do plano e o valor do item').toHaveValue(/3\.000/);
  await salvarCotacao(s);
  await expect
    .poll(async () => (await banco.from('pedido_itens').select('licenca_cobranca, licenca_preco_assento').eq('pedido_id', pedidoId).single()).data)
    .toEqual({ licenca_cobranca: 'anual', licenca_preco_assento: false });

  // Quem pediu não lê as opções da T.I., mas vê que o pedido já está aguardando aprovação (não "Em cotação")
  const colab = await sessao(browser, 'colaborador');
  const fichaC = await abrirPedido(colab.page, titulo);
  await expect(fichaC.getByText('Aguardando aprovação').first()).toBeVisible();
  await expect(fichaC.getByText(/a T\.I\. está cotando/)).toHaveCount(0);
  await colab.ctx.close();

  // Gestor vê o plano anual e o custo de R$ 3.000/ano; a compra registra R$ 3.000
  await aprovarERegistrar(browser, titulo, pedidoId, { rotulo: /Licença nova · Anual · valor fechado do plano/, recorrente: periodo(3000, '/ano'), totalCompra: 3000 });
  await expect.poll(async () => (await banco.from('pedidos_compra').select('valor_final').eq('id', pedidoId).single()).data?.valor_final).toBe(3000);

  const { rec } = await abrirRecebimento(s, titulo);
  await expect(rec.getByLabel(/^Valor do plano/), 'recebimento sugere o valor do plano, sem multiplicar').toHaveValue(/3\.000/);
  await registrarRecebimento(s, rec);
  await expect
    .poll(async () => {
      const r = await banco.rpc('licencas_visiveis').select('assentos_totais, valor_mensal, tipo_cobranca, preco_por_assento').eq('id', await licencaDoPedido(pedidoId));
      return r.error ? r.error.message : r.data;
    })
    .toEqual([{ assentos_totais: 5, valor_mensal: 3000, tipo_cobranca: 'anual', preco_por_assento: false }]);
  await sup.ctx.close();
});