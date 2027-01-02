// Formulários mais fáceis (31/12): pessoa por busca, print colado ou arrastado no chamado, telefone de quem
// pediu, e-mail e cargo sugeridos na admissão, endereço pelo CEP, orçamento dividido sozinho e avisos do estoque.
import { expect, test, type Locator } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, escolherPessoa, fecharBoasVindas } from '../apoio/comum';

const ts = Date.now();

/** Simula colar (Ctrl+V) ou soltar um arquivo no elemento */
const mandarArquivo = (alvo: Locator, tipo: 'paste' | 'drop', nome: string, texto = '') =>
  alvo.evaluate(
    (el, a) => {
      const dt = new DataTransfer();
      dt.items.add(new File(['conteudo'], a.nome, { type: a.nome.endsWith('.png') ? 'image/png' : 'text/plain' }));
      if (a.texto) dt.setData('text/plain', a.texto);
      el.dispatchEvent(
        a.tipo === 'paste'
          ? new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
          : new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })
      );
    },
    { tipo, nome, texto }
  );

test('chamado: T.I. acha a pessoa digitando, cola o print, arrasta arquivo e vê o telefone', async ({ page }) => {
  test.setTimeout(120_000);
  const titulo = `Print colado ${ts}`;
  const banco = await clienteDe('admin');
  const { data: antes } = await banco.from('colaboradores').select('telefone').eq('id', 'e2e-colab').single();
  expect((await banco.from('colaboradores').update({ telefone: '(11) 98888-7777' }).eq('id', 'e2e-colab')).error).toBeNull();
  try {
    await entrar(page, 'suporte');
    await fecharBoasVindas(page);
    await abrirMenu(page, /^Chamados\b/, 'Atendimento');
    await page.getByRole('main').getByRole('button', { name: /Abrir chamado|Novo chamado/ }).first().click();
    const novo = page.getByRole('dialog', { name: 'Abrir chamado' });
    const pessoa = novo.locator('#novo-chamado-solicitante');

    // Só pelo teclado: digita parte do nome, Enter escolhe o único e não envia o formulário
    await pessoa.click();
    await pessoa.fill('clara col');
    await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
    await pessoa.press('Enter');
    await expect(pessoa).toHaveValue('Clara Colaboradora');
    await expect(novo.getByText('Registrado pela T.I. em nome desta pessoa')).toBeVisible();
    // Texto que não é ninguém não vale: volta para quem estava escolhido
    await pessoa.fill('zzzz');
    await expect(page.getByText('Ninguém encontrado com esse nome.')).toBeVisible();
    await pessoa.press('Escape');
    await expect(pessoa).toHaveValue('Clara Colaboradora');
    await expect(novo, 'o Esc só fechou a lista').toBeVisible();

    await novo.locator('#novo-chamado-titulo-campo').fill(titulo);
    const descricao = novo.locator('#novo-chamado-descricao');
    await descricao.fill('Erro ao abrir o sistema.');
    await mandarArquivo(descricao, 'paste', 'image.png');
    await expect(novo.getByText(/^print-\d\d-\d\d-\d\d\.png$/)).toBeVisible();
    // Texto do Word/Excel (vem com imagem junto) não vira anexo
    await mandarArquivo(descricao, 'paste', 'image.png', 'texto copiado');
    await expect(novo.getByText(/^print-\d\d-\d\d-\d\d\.png$/)).toHaveCount(1);
    await mandarArquivo(novo.locator('form'), 'drop', `log-${ts}.txt`);
    await expect(novo.getByText(`log-${ts}.txt`)).toBeVisible();
    await page.locator('button[form="novo-chamado-form"]').click();

    const ficha = page.getByRole('dialog', { name: titulo });
    await expect(ficha).toBeVisible({ timeout: 20_000 });
    await expect(ficha.getByRole('link', { name: '(11) 98888-7777' })).toHaveAttribute('href', 'tel:11988887777');
    const { data } = await banco.from('chamados').select('id, anexos, solicitante_id').eq('titulo', titulo).single();
    expect(data!.anexos as unknown[]).toHaveLength(2);
    expect(data!.solicitante_id).toBe('e2e-colab');

    // Na conversa também
    const resposta = page.locator(`#resposta-${data!.id}`);
    await mandarArquivo(resposta, 'paste', 'image.png');
    await expect(ficha.getByRole('button', { name: /^Tirar print-/ })).toHaveCount(1);
  } finally {
    await banco.from('colaboradores').update({ telefone: antes?.telefone ?? null }).eq('id', 'e2e-colab');
  }
});

test('admissão: e-mail sugerido pelo nome, cargo em lista e gestor por busca', async ({ page }) => {
  const banco = await clienteDe('admin');
  const { data: antes } = await banco.from('configuracoes_empresa').select('empresa_id, dominios_email, padrao_email').eq('empresa_id', 'emp-0001').single();
  expect((await banco.from('configuracoes_empresa').update({ dominios_email: ['exemplo.test'], padrao_email: 'nome.sobrenome' }).eq('empresa_id', 'emp-0001')).error).toBeNull();
  try {
    await entrar(page, 'rh');
    await abrirMenu(page, /^Admissões e desligamentos/, 'Pessoas');
    await page.getByRole('button', { name: 'Nova admissão' }).click();
    await page.getByLabel('Nome completo').fill('Júlia Prado');
    const email = page.locator('#rh-campo-7');
    await expect(email).toHaveValue('julia.prado@exemplo.test');
    // Mexeu no e-mail: a sugestão não passa mais por cima
    await email.fill('ju@exemplo.test');
    await page.getByLabel('Nome completo').fill('Júlia Prado Lima');
    await expect(email).toHaveValue('ju@exemplo.test');

    const cargo = page.locator('#rh-campo-8');
    await cargo.fill('vended');
    await page.getByRole('listbox').getByRole('option', { name: 'Vendedora', exact: true }).click();
    await expect(cargo).toHaveValue('Vendedora');
    await escolherPessoa(page.locator('#rh-campo-10'), 'Gustavo Gestor');
    await expect(page.locator('#rh-campo-10')).toHaveValue('Gustavo Gestor');
  } finally {
    await banco.from('configuracoes_empresa').update({ dominios_email: antes!.dominios_email, padrao_email: antes!.padrao_email }).eq('empresa_id', 'emp-0001');
  }
});

test('fornecedor: o CEP preenche só o que está vazio', async ({ page }) => {
  // Consulta simulada: o teste não depende do site dos Correios/ViaCEP
  await page.route('**/viacep.com.br/**', (r) =>
    r.fulfill({ json: { logradouro: 'Avenida Paulista', bairro: 'Bela Vista', localidade: 'São Paulo', uf: 'SP' } })
  );
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, 'Fornecedores', 'Fornecedores e contratos');
  await page.getByRole('button', { name: 'Novo fornecedor' }).first().click();
  const janela = page.getByRole('dialog', { name: 'Novo fornecedor' });
  await janela.locator('#forn-cidade').fill('Osasco');
  await janela.locator('#forn-cep').fill('01310100');
  await expect(janela.locator('#forn-endereco')).toHaveValue('Avenida Paulista, Bela Vista');
  await expect(janela.locator('#forn-uf')).toHaveValue('SP');
  await expect(janela.locator('#forn-cidade'), 'o que já estava escrito fica').toHaveValue('Osasco');
});

test('orçamento: investimento e dia a dia na mesma categoria e setor', async ({ page }) => {
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, 'Visão financeira', 'Custos da T.I.');
  await page.getByRole('button', { name: 'Orçamento detalhado', exact: true }).click({ timeout: 30_000 });
  const setor = `Dois tipos ${Date.now()}`;
  const lancar = async (tipo: string, valor: string) => {
    await page.getByRole('button', { name: 'Nova linha', exact: true }).first().click();
    const nova = page.getByRole('dialog', { name: 'Nova linha do orçamento' });
    await expect(nova.getByLabel('Tipo de gasto', { exact: true }), 'equipamento já vem como investimento').toHaveValue('capex');
    await nova.getByLabel('Tipo de gasto', { exact: true }).selectOption(tipo);
    await nova.getByLabel('Setor', { exact: true }).fill(setor);
    await nova.getByLabel('Valor anual', { exact: true }).fill(valor);
    await nova.getByRole('button', { name: 'Salvar', exact: true }).click();
    return nova;
  };
  await expect(await lancar('capex', '12000')).toBeHidden({ timeout: 20_000 });
  await expect(await lancar('opex', '2400')).toBeHidden({ timeout: 20_000 });
  await expect(page.getByRole('row').filter({ hasText: setor })).toHaveCount(2);
  const repetida = await lancar('opex', '100');
  await expect(repetida.getByRole('alert')).toContainText('Já existe orçamento para esta categoria, tipo de gasto e setor');
});

test('orçamento: o valor anual se divide sozinho até alguém ajustar um mês', async ({ page }) => {
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, 'Visão financeira', 'Custos da T.I.');
  await page.getByRole('button', { name: 'Orçamento detalhado', exact: true }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Nova linha', exact: true }).first().click();
  const nova = page.getByRole('dialog', { name: 'Nova linha do orçamento' });
  const salvar = nova.getByRole('button', { name: 'Salvar', exact: true });
  await expect(salvar).toBeDisabled();
  await expect(nova.getByText('Falta o valor anual ou o valor de algum mês.')).toBeVisible();
  const anual = nova.getByLabel('Valor anual', { exact: true });
  await anual.fill('12000');
  await expect(nova.locator('#orc-mes-11')).toHaveValue(/1\.000,00/);
  await expect(salvar).toBeEnabled();
  await nova.locator('#orc-mes-0').fill('5000');
  await anual.fill('24000');
  await expect(nova.locator('#orc-mes-0'), 'mês ajustado à mão não muda').toHaveValue(/5\.000,00/);
  await expect(nova.locator('#orc-mes-11')).toHaveValue(/1\.000,00/);
});

test('estoque: saída pede uma pessoa ou a marcação "sem pessoa", e desativar com saldo avisa', async ({ page }) => {
  const nome = `Mouse aviso ${ts}`;
  await entrar(page, 'admin');
  await fecharBoasVindas(page);
  await abrirMenu(page, 'Equipamentos', 'Inventário');
  await page.getByRole('tab', { name: /Acessórios em estoque/ }).click();
  await page.getByRole('button', { name: 'Novo acessório', exact: true }).first().click();
  const novo = page.getByRole('dialog', { name: /Novo acessório/ });
  await novo.getByLabel('Nome *').fill(nome);
  await novo.getByLabel('Quantidade inicial').fill('3');
  await novo.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(novo).toBeHidden();
  const linha = page.getByRole('row').filter({ hasText: nome });

  await linha.getByRole('button', { name: 'Entregar', exact: true }).click();
  const saida = page.getByRole('dialog', { name: /^Saída · / });
  await saida.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(saida.getByRole('alert')).toContainText('Escolha quem recebe');
  await saida.getByLabel(/^Saída sem pessoa/).check();
  await saida.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(saida).toBeHidden();
  await expect(linha.locator('td[data-label="Em estoque"]')).toContainText('2');

  await linha.getByRole('button', { name: `Editar ${nome}` }).click();
  const edita = page.getByRole('dialog', { name: `Editar ${nome}` });
  await edita.getByRole('checkbox', { name: /^Ativo/ }).uncheck();
  await edita.getByRole('button', { name: 'Salvar', exact: true }).click();
  const aviso = page.getByRole('alertdialog');
  await expect(aviso).toContainText('Ainda há 2 em estoque');
  await aviso.getByRole('button', { name: 'Voltar' }).click();
  await expect(edita).toBeVisible();
  await edita.getByRole('button', { name: 'Salvar', exact: true }).click();
  await aviso.getByRole('button', { name: 'Desativar assim mesmo' }).click();
  await expect(edita).toBeHidden();
  await expect(linha).toHaveCount(0);
});
