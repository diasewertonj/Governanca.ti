// Estoque de acessórios (Equipamentos › Acessórios em estoque) e linhas telefônicas (Inventário › Linhas telefônicas).
// Estoque (T.I. admin): cria os tipos novos (hub USB, suporte, HD externo), entrada, entrega para uma pessoa,
// saída maior que o saldo (recusada), devolução, ajuste com alerta de estoque baixo, histórico, exclusão recusada
// com movimento; o saldo final é conferido contra a conta feita à mão e contra o banco.
// Linhas (T.I. suporte, que não é admin): cria, repete o número (recusa), entrega, troca de pessoa, libera,
// suspende, cancela e confere o histórico de atribuições. Quem não é T.I. não vê as telas.
// Tudo o que o teste usa é criado nele (sufixo Date.now()); não depende da ordem das outras specs.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, expandirMenu, fecharBoasVindas, menu, type Perfil, escolherPessoa } from '../apoio/comum';

const ts = Date.now();

/** Abre Equipamentos › Acessórios em estoque e espera a lista carregar */
async function abrirAcessorios(page: Page) {
  await abrirMenu(page, 'Equipamentos', 'Inventário');
  await page.getByRole('tab', { name: /Acessórios em estoque/ }).click();
  await expect(page.getByText('Carregando', { exact: false })).toHaveCount(0, { timeout: 20_000 });
}

const linhaDoItem = (page: Page, nome: string) => page.getByRole('row').filter({ hasText: nome });
const saldoNaLinha = async (linha: Locator) => Number((await linha.locator('td[data-label="Em estoque"] .font-mono').innerText()).trim());

/** Cadastra um acessório pelo botão "Novo acessório" e espera a janela fechar e a linha aparecer */
async function cadastrarItem(page: Page, nome: string, tipoRotulo: string, qtdInicial?: string, minimo?: string) {
  await page.getByRole('button', { name: 'Novo acessório', exact: true }).first().click();
  const janela = page.getByRole('dialog', { name: /Novo acessório/ });
  await janela.getByLabel('Nome *').fill(nome);
  await janela.getByLabel('Tipo', { exact: true }).selectOption({ label: tipoRotulo });
  await janela.getByLabel('Local', { exact: true }).fill('Armário E2E');
  if (qtdInicial) await janela.getByLabel('Quantidade inicial').fill(qtdInicial);
  if (minimo) await janela.getByLabel('Estoque mínimo (alerta)').fill(minimo);
  await janela.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(janela).toBeHidden();
  await expect(linhaDoItem(page, nome)).toBeVisible();
}

test.describe('Estoque de acessórios · T.I. admin, do cadastro ao saldo conferido', () => {
  test('cria os tipos novos, movimenta, recusa saída maior que o saldo e confere o saldo com a conta à mão', async ({ page }) => {
    const hub = `Hub USB E2E ${ts}`;
    const suporte = `Suporte E2E ${ts}`;
    const hd = `HD externo E2E ${ts}`;

    await entrar(page, 'admin');
    await fecharBoasVindas(page);
    await abrirAcessorios(page);

    // Validação: nome obrigatório (o campo é required; a janela não fecha)
    await page.getByRole('button', { name: 'Novo acessório', exact: true }).first().click();
    const novo = page.getByRole('dialog', { name: /Novo acessório/ });
    await novo.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(novo).toBeVisible();
    await novo.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(novo).toBeHidden();

    // Os três tipos novos: hub USB com saldo inicial 10 e mínimo 3; suporte com 5; HD externo sem saldo
    await cadastrarItem(page, hub, 'Hub USB', '10', '3');
    await cadastrarItem(page, suporte, 'Suporte (monitor/notebook)', '5');
    await cadastrarItem(page, hd, 'HD externo');
    await expect(linhaDoItem(page, hub)).toContainText('Hub USB');
    await expect(linhaDoItem(page, suporte)).toContainText('Suporte (monitor/notebook)');
    await expect(linhaDoItem(page, hd)).toContainText('HD externo');
    expect(await saldoNaLinha(linhaDoItem(page, hub))).toBe(10);
    expect(await saldoNaLinha(linhaDoItem(page, hd))).toBe(0);

    // Nome repetido é recusado com aviso (o banco também não aceita dois iguais)
    await page.getByRole('button', { name: 'Novo acessório', exact: true }).first().click();
    const repetido = page.getByRole('dialog', { name: /Novo acessório/ });
    await repetido.getByLabel('Nome *').fill(hub.toLowerCase());
    await repetido.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(repetido.getByRole('alert')).toContainText('use a entrada nele');
    await repetido.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar e continuar' }).click();
    await expect(repetido).toBeHidden();

    // Entrega de 2 hubs para a Clara (confirmação "de → para") → saldo 8
    await linhaDoItem(page, hub).getByRole('button', { name: 'Entregar', exact: true }).click();
    const saida = page.getByRole('dialog', { name: /^Saída · / });
    await saida.getByLabel('Quantidade *').fill('2');
    await escolherPessoa(saida.getByLabel('Entregue para', { exact: true }), 'Clara Colaboradora');
    await saida.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Entregar', exact: true }).click();
    await expect(saida).toBeHidden();
    await expect.poll(() => saldoNaLinha(linhaDoItem(page, hub))).toBe(8);

    // Saída de 20 com saldo 8: recusada na própria janela, sem gravar
    await linhaDoItem(page, hub).getByRole('button', { name: 'Entregar', exact: true }).click();
    const grande = page.getByRole('dialog', { name: /^Saída · / });
    await grande.getByLabel('Quantidade *').fill('20');
    await escolherPessoa(grande.getByLabel('Entregue para', { exact: true }), 'Clara Colaboradora');
    await grande.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(grande.getByRole('alert')).toHaveText(`Estoque insuficiente: há 8 de ${hub}.`);
    await grande.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar e continuar' }).click();
    await expect(grande).toBeHidden();
    expect(await saldoNaLinha(linhaDoItem(page, hub))).toBe(8);

    // Devolução de 1 pela Clara → saldo 9
    await linhaDoItem(page, hub).getByRole('button', { name: `Mais ações de ${hub}`, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Devolução', exact: true }).click();
    const devolucao = page.getByRole('dialog', { name: /^Devolução · / });
    await devolucao.getByLabel('Quantidade *').fill('1');
    await escolherPessoa(devolucao.getByLabel('Devolvido por', { exact: true }), 'Clara Colaboradora');
    await devolucao.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Devolver', exact: true }).click();
    await expect(devolucao).toBeHidden();
    await expect.poll(() => saldoNaLinha(linhaDoItem(page, hub))).toBe(9);

    // Ajuste de contagem de -6 com motivo → saldo 3 = mínimo → selo "Estoque baixo"
    await linhaDoItem(page, hub).getByRole('button', { name: `Mais ações de ${hub}`, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Ajuste de saldo', exact: true }).click();
    const ajuste = page.getByRole('dialog', { name: /^Ajuste · / });
    await expect(ajuste.getByText(/Digite só a diferença/)).toBeVisible();
  await ajuste.getByLabel(/^Diferença/).fill('-6');
  await expect(ajuste.getByText(/O saldo vai de 9 para 3/)).toBeVisible();
    await ajuste.getByLabel('Motivo *').fill('contagem do inventário E2E');
    await ajuste.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(ajuste).toBeHidden();
    await expect.poll(() => saldoNaLinha(linhaDoItem(page, hub))).toBe(3);
    await expect(linhaDoItem(page, hub).getByText('Estoque baixo', { exact: true })).toBeVisible();

    // Entrada de 4 → saldo 7, acima do mínimo: o selo some
    await linhaDoItem(page, hub).getByRole('button', { name: `Entrada de ${hub}` }).click();
    const entrada = page.getByRole('dialog', { name: /^Entrada · / });
    await entrada.getByLabel('Quantidade *').fill('4');
    await entrada.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(entrada).toBeHidden();
    await expect.poll(() => saldoNaLinha(linhaDoItem(page, hub))).toBe(7);
    await expect(linhaDoItem(page, hub).getByText('Estoque baixo', { exact: true })).toHaveCount(0);

    // Conta à mão: 10 (inicial) − 2 (entrega) + 1 (devolução) − 6 (ajuste) + 4 (entrada) = 7
    const contaAMao = 10 - 2 + 1 - 6 + 4;
    expect(await saldoNaLinha(linhaDoItem(page, hub))).toBe(contaAMao);

    // Histórico: cinco movimentos, com quem recebeu e o motivo
    await linhaDoItem(page, hub).getByRole('button', { name: `Mais ações de ${hub}`, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Histórico', exact: true }).click();
    const itensHist = page.locator('ul li');
    await expect(itensHist.filter({ hasText: 'Saída' })).toHaveCount(1);
    await expect(itensHist.filter({ hasText: 'Saída' })).toContainText('-2');
    await expect(itensHist.filter({ hasText: 'Saída' })).toContainText('Clara Colaboradora');
    await expect(itensHist.filter({ hasText: 'Ajuste' })).toContainText('contagem do inventário E2E');
    await expect(itensHist.filter({ hasText: 'Entrada' })).toHaveCount(2);

    // Recarrega: o saldo continua 7 e o histórico, gravado
    await page.reload();
    await fecharBoasVindas(page, 3_000);
    await abrirAcessorios(page);
    await expect(linhaDoItem(page, hub)).toBeVisible();
    expect(await saldoNaLinha(linhaDoItem(page, hub))).toBe(contaAMao);

    // Banco: o cadastro e o saldo batem com a conta à mão, e os movimentos somam o mesmo saldo
    const cli = await clienteDe('admin');
    const { data: itens, error: eItens } = await cli.from('estoque_itens').select('id, tipo, quantidade').eq('nome', hub);
    expect(eItens).toBeNull();
    expect(itens).toHaveLength(1);
    expect(itens![0].tipo).toBe('hub_usb');
    await expect.poll(async () => (await cli.from('estoque_itens').select('quantidade').eq('id', itens![0].id)).data?.[0]?.quantidade).toBe(contaAMao);
    const { data: movs, error: eMovs } = await cli.from('estoque_movimentos').select('tipo, quantidade').eq('item_id', itens![0].id);
    expect(eMovs).toBeNull();
    expect(movs).toHaveLength(5);
    const somado = (movs ?? []).reduce((s, m) => s + (m.tipo === 'saida' ? -m.quantidade : m.quantidade), 0);
    expect(somado).toBe(contaAMao);

    // Exclusão: com movimento, o aviso recusa antes de pedir confirmação
    await linhaDoItem(page, hub).getByRole('button', { name: `Mais ações de ${hub}`, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Excluir', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('tem movimentos no histórico');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    // Sem movimento, o HD externo sai de vez depois de confirmar
    await linhaDoItem(page, hd).getByRole('button', { name: `Mais ações de ${hd}`, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Excluir', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /^(Excluir|Confirmar)$/ }).click();
    await expect(linhaDoItem(page, hd)).toHaveCount(0);
    const depois = await cli.from('estoque_itens').select('id').eq('nome', hd);
    expect(depois.data ?? []).toHaveLength(0);
  });

  test('T.I. suporte cadastra e movimenta o estoque, mas não vê o botão de excluir', async ({ page }) => {
    const nome = `Suporte TI E2E ${ts}`;
    await entrar(page, 'suporte');
    await fecharBoasVindas(page);
    await abrirAcessorios(page);
    await cadastrarItem(page, nome, 'Suporte (monitor/notebook)', '5');
    expect(await saldoNaLinha(linhaDoItem(page, nome))).toBe(5);

    await linhaDoItem(page, nome).getByRole('button', { name: `Mais ações de ${nome}`, exact: true }).click();
    await expect(page.getByRole('menuitem', { name: 'Ajuste de saldo', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Excluir', exact: true })).toHaveCount(0);
  });
});

test.describe('Linhas telefônicas · T.I. suporte, do cadastro ao histórico', () => {
  test('cria, recusa número repetido, entrega, troca, libera, suspende, cancela e confere o histórico', async ({ page }) => {
    const digitos = `119${String(ts).slice(-8)}`;

    await entrar(page, 'suporte');
    await fecharBoasVindas(page);
    await abrirMenu(page, 'Linhas telefônicas');
    await expect(page.getByText('Carregando', { exact: false })).toHaveCount(0, { timeout: 20_000 });

    // Número curto: recusado com a mensagem da tela
    await page.getByRole('button', { name: 'Nova linha', exact: true }).first().click();
    const nova = page.getByRole('dialog', { name: /^Nova linha/ });
    await nova.getByLabel('Número *').pressSequentially('1234');
    await nova.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(nova.getByRole('alert')).toHaveText('Informe o número completo da linha (com DDD).');

    // Cadastro: número completo, plano e pessoa (entrega confirmada "de → para")
    await nova.getByLabel('Número *').fill('');
    await nova.getByLabel('Número *').pressSequentially(digitos);
    const numero = await nova.getByLabel('Número *').inputValue();
    await nova.getByLabel('Plano', { exact: true }).fill(`Plano E2E ${ts}`);
    await escolherPessoa(nova.getByLabel('Pessoa', { exact: true }), 'Clara Colaboradora');
    await nova.getByRole('button', { name: 'Salvar', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Entregar', exact: true }).click();
    await expect(nova).toBeHidden();
    const linha = page.getByRole('row').filter({ hasText: numero });
    await expect(linha).toBeVisible();
    await expect(linha).toContainText('Clara Colaboradora');

    // Número repetido (mesmos dígitos) é recusado antes de pedir confirmação
    await page.getByRole('button', { name: 'Nova linha', exact: true }).first().click();
    const repetida = page.getByRole('dialog', { name: /^Nova linha/ });
    await repetida.getByLabel('Número *').pressSequentially(digitos);
    await repetida.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(repetida.getByRole('alert')).toContainText('já está cadastrado');
    await repetida.getByRole('button', { name: 'Cancelar', exact: true }).click();
    // 31/12: com dados digitados, fechar pergunta antes de descartar
    await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar e continuar' }).click();
    await expect(repetida).toBeHidden();

    // Troca de pessoa: Clara → Gustavo
    await linha.getByRole('button', { name: `Editar ${numero}`, exact: true }).click();
    const edita = page.getByRole('dialog', { name: /^Editar linha/ });
    await escolherPessoa(edita.getByLabel('Pessoa', { exact: true }), 'Gustavo Gestor');
    await edita.getByRole('button', { name: 'Salvar', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Trocar', exact: true }).click();
    await expect(edita).toBeHidden();
    await expect(linha).toContainText('Gustavo Gestor');
    await expect(linha).not.toContainText('Clara Colaboradora');

    // Histórico: Clara (encerrada) e Gustavo (em uso, até hoje)
    await linha.getByRole('button', { name: `Histórico de uso de ${numero}`, exact: true }).click();
    await expect(page.locator('ul li').filter({ hasText: 'Clara Colaboradora' })).toHaveCount(1);
    await expect(page.locator('ul li').filter({ hasText: 'Gustavo Gestor' })).toContainText('até hoje');

    // Liberar: Gustavo devolve, a linha fica em estoque
    await linha.getByRole('button', { name: `Editar ${numero}`, exact: true }).click();
    const libera = page.getByRole('dialog', { name: /^Editar linha/ });
    await escolherPessoa(libera.getByLabel('Pessoa', { exact: true }), 'Em estoque (sem pessoa)');
    await libera.getByRole('button', { name: 'Salvar', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Devolver', exact: true }).click();
    await expect(libera).toBeHidden();
    await expect(linha).toContainText('Sem pessoa (em estoque)');

    // Suspender: muda só a situação (sem confirmação de pessoa)
    await linha.getByRole('button', { name: `Editar ${numero}`, exact: true }).click();
    const suspende = page.getByRole('dialog', { name: /^Editar linha/ });
    await suspende.getByLabel('Situação', { exact: true }).selectOption({ label: 'Suspensa' });
    await suspende.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(suspende).toBeHidden();
    await expect(linha.getByText('Suspensa', { exact: true })).toBeVisible();

    // Cancelar: pede confirmação, some da lista e aparece só com "Mostrar canceladas"
    await linha.getByRole('button', { name: `Editar ${numero}`, exact: true }).click();
    const cancela = page.getByRole('dialog', { name: /^Editar linha/ });
    await cancela.getByLabel('Situação', { exact: true }).selectOption({ label: 'Cancelada' });
    await cancela.getByRole('button', { name: 'Salvar', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
    await expect(cancela).toBeHidden();
    await expect(page.getByRole('row').filter({ hasText: numero })).toHaveCount(0);
    await page.getByRole('checkbox', { name: /Mostrar canceladas/ }).check();
    const canceladaNaTela = page.getByRole('row').filter({ hasText: numero });
    await expect(canceladaNaTela).toContainText('Cancelada');

    // Quem é T.I. sem ser admin não vê o botão de excluir a linha
    await expect(page.getByRole('button', { name: `Excluir ${numero}`, exact: true })).toHaveCount(0);

    // Banco: linha cancelada, sem pessoa, e o histórico com as duas atribuições (Clara e Gustavo, ambas encerradas)
    const cli = await clienteDe('suporte');
    const { data: ln, error: eLn } = await cli.from('linhas_telefonicas').select('id, status, colaborador_id').eq('numero', numero);
    expect(eLn).toBeNull();
    expect(ln).toHaveLength(1);
    expect(ln![0].status).toBe('cancelada');
    expect(ln![0].colaborador_id).toBeNull();
    const { data: atrib } = await cli.from('linha_atribuicoes').select('colaborador_id, inicio, fim').eq('linha_id', ln![0].id);
    expect(atrib).toHaveLength(2);
    expect((atrib ?? []).every((a) => a.fim !== null)).toBe(true);
  });
});

test.describe('Estoque e linhas · quem não é T.I. não vê as telas', () => {
  for (const perfil of ['rh', 'compras', 'gestor', 'colaborador'] as Perfil[]) {
    test(`${perfil} não vê Equipamentos nem Linhas telefônicas, e o banco não entrega estoque nem linhas`, async ({ page }) => {
      await entrar(page, perfil);
      await fecharBoasVindas(page);
      await expandirMenu(page);
      await expect(menu(page).getByRole('button', { name: 'Equipamentos', exact: true })).toHaveCount(0);
      await expect(menu(page).getByRole('button', { name: 'Linhas telefônicas', exact: true })).toHaveCount(0);

      const cli = await clienteDe(perfil);
      const estoque = await cli.from('estoque_itens').select('id').limit(5);
      expect(estoque.data ?? []).toHaveLength(0);
      const linhas = await cli.from('linhas_telefonicas').select('id').limit(5);
      expect(linhas.data ?? []).toHaveLength(0);
    });
  }
});
