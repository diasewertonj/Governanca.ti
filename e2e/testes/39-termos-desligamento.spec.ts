// Termos de responsabilidade (contestar, dispensar, cancelar) e desligamento/estoque/linhas em casos de borda.
// Cada teste cria os próprios dados (sufixo Date.now()), não depende da carga fictícia nem da ordem dos arquivos.
//  1. Termo: a pessoa contesta (com motivo); a T.I. vê a contestação e responde; assinaturas ficam bloqueadas.
//  2. Termo: a T.I. dispensa a assinatura; sem motivo recusa; o motivo aparece no termo.
//  3. Termo: a T.I. cancela (motivo curto recusado); o já assinado também pode ser cancelado e fica no histórico.
//  4. RH cancela um desligamento sem nenhum passo; depois a pessoa (com acesso) entra de novo pela tela de login.
//  5. Acessório do estoque: desativar e reativar pela edição; o que o sistema diz com saldo.
//  6. Linha telefônica: sem histórico, exclui; com histórico, o sistema recusa a exclusão.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, criarAcessoPelaFicha, entrar, fecharBoasVindas, type Login } from '../apoio/comum';
import { abrirProcessoDe, pedirDesligamento } from '../apoio/processo';

const ts = Date.now();

/** Pessoa de teste com um notebook em uso com ela (criados pelo banco da T.I.) */
async function criarPessoa(k: string, comNotebook = true) {
  const admin = await clienteDe('admin');
  const id = `e2e-t39-${k}-${ts}`;
  const nome = `Teresa T39 ${k} ${ts}`;
  const email = `teresa.${k.toLowerCase()}.${ts}@demo.e2e.test`;
  const { error: erroColab } = await admin.from('colaboradores').insert({
    id,
    matricula: `E2E39${k}${ts}`,
    nome,
    email,
    cargo: 'Analista de teste',
    setor_id: 'dep-com',
    status: 'ativo',
    role: 'colaborador',
    data_admissao: '2025-01-10',
    gestor_id: 'e2e-gestor',
    tipo_vinculo: 'colaborador',
    empresa_id: 'emp-0001',
  } as never);
  expect(erroColab, 'a T.I. cria a pessoa de teste').toBeNull();
  const ativoId = `ast-t39-${k}-${ts}`;
  const tag = `E2E39-${k}-${ts}`;
  const serie = `E2E39SN${k}${ts}`;
  if (comNotebook) {
    const { error: erroAtivo } = await admin.from('ativos').insert({
      id: ativoId,
      tag,
      nome: `Notebook T39 ${k}`,
      categoria: 'hardware',
      marca: 'Dell',
      modelo: 'Latitude 5440',
      serial_number: serie,
      status: 'em_uso',
      localizacao_fisica: 'Comercial',
      custodiante_id: id,
      empresa_id: 'emp-0001',
    } as never);
    expect(erroAtivo, 'a T.I. cria o notebook com a pessoa').toBeNull();
  }
  return { id, nome, email, ativoId, tag, serie, admin };
}

async function logar(browser: Browser, perfil: Login | 'admin' | 'rh' | 'suporte') {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil as never);
  // Senha provisória: o primeiro acesso pede a troca antes de entrar (fluxo normal, não defeito)
  if (typeof perfil !== 'string') {
    const troca = page.getByText('Primeiro acesso: troque a senha provisória');
    if (await troca.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true, () => false)) {
      await page.getByLabel(/^Nova senha/).fill('Teste39-Nova-2026');
      await page.getByLabel(/Confirme a senha/).fill('Teste39-Nova-2026');
      await page.getByRole('button', { name: 'Salvar senha e entrar' }).click();
      await expect(troca).toBeHidden({ timeout: 20_000 });
    }
  }
  return { ctx, page };
}

/** Abre a ficha da pessoa (T.I.) pelo menu Colaboradores */
async function abrirFicha(page: Page, nome: string) {
  // Se a ficha da pessoa já está aberta (ex.: logo após criar o acesso), não mexe no menu por baixo dela
  if (await page.getByRole('dialog').filter({ hasText: nome }).last().isVisible().catch(() => false)) return;
  await abrirMenu(page, 'Colaboradores', 'Pessoas');
  await page.getByPlaceholder(/Buscar por nome, matrícula/).fill(nome);
  await page.getByText(nome).filter({ visible: true }).first().click();
}

/** A T.I. gera o termo de entrega pela ficha; devolve o código do termo gravado */
async function gerarTermo(page: Page, p: { id: string; nome: string; ativoId: string; admin: Awaited<ReturnType<typeof clienteDe>> }): Promise<string> {
  await abrirFicha(page, p.nome);
  await page.getByRole('button', { name: /^Gerar termo (de entrega|atualizado)$/ }).click();
  const condicoes = page.getByRole('combobox', { name: /^Condição de/ });
  await expect(condicoes.first()).toBeVisible();
  for (let i = 0; i < (await condicoes.count()); i++) await condicoes.nth(i).selectOption('bom');
  await page.getByRole('checkbox', { name: /Conferi os itens/ }).check();
  await page.getByRole('button', { name: /^Gerar (termo|novo termo e substituir)$/ }).click();
  let codigo = '';
  await expect
    .poll(async () => {
      const { data } = await p.admin.from('termos_responsabilidade').select('codigo, ativo_ids').eq('colaborador_id', p.id).eq('tipo', 'entrega');
      const t = (data ?? []).find((x) => JSON.stringify(x.ativo_ids).includes(p.ativoId));
      if (t) codigo = t.codigo as string;
      return Boolean(t);
    }, { timeout: 20_000 })
    .toBe(true);
  // A folha do termo abre logo depois de gerar: fecha
  const folha = page.getByRole('dialog').last();
  await expect(folha.getByText(codigo).first()).toBeVisible();
  // Dentro da ficha o botão de fechar vira "Fechar tudo" (Janela.tsx); aceita os dois
  await folha.getByRole('button', { name: /^Fechar( tudo)?$/ }).first().click();
  await expect(folha).toBeHidden();
  return codigo;
}

/** A T.I. abre o termo pela ficha da pessoa ("Ver e imprimir" na linha do código) */
async function abrirTermo(page: Page, nome: string, codigo: string) {
  // A ficha da pessoa pode já estar aberta (depois de gerar o termo): reaproveita
  const ficha = page.getByRole('dialog').filter({ hasText: nome }).last();
  if (!(await ficha.isVisible().catch(() => false))) await abrirFicha(page, nome);
  const linha = page.getByRole('row').filter({ hasText: codigo });
  // Os termos ficam em "Ver detalhes e termos" (dentro de cada equipamento)
  if (!(await linha.first().isVisible().catch(() => false))) await page.getByRole('button', { name: 'Ver detalhes e termos' }).first().click();
  await linha.getByRole('button', { name: /^Ver (e imprimir|termo)$/ }).first().click();
  const janela = page.getByRole('dialog').last();
  await expect(janela.getByText(codigo).first()).toBeVisible();
  return janela;
}

/** Responde a um pedido de texto (contestar, responder, cancelar...) pela janela de confirmação */
async function responderTexto(page: Page, texto: string, botao: string) {
  const pedido = page.getByRole('alertdialog').last();
  await pedido.getByRole('textbox').fill(texto);
  await pedido.getByRole('button', { name: botao, exact: true }).click();
  await expect(pedido).toBeHidden();
}

const bancoTermo = (admin: Awaited<ReturnType<typeof clienteDe>>, codigo: string) =>
  admin.from('termos_responsabilidade').select('*').eq('codigo', codigo).single().then((r) => r.data as Record<string, unknown> | null);

// ---------------------------------------------------------------------------------------------
test('termo: a pessoa contesta, a T.I. vê a contestação e responde; assinaturas ficam bloqueadas', async ({ browser }) => {
  test.setTimeout(300_000);
  const p = await criarPessoa('Contesta');
  const ti = await logar(browser, 'admin');
  await fecharBoasVindas(ti.page, 3_000);
  const senha = await criarAcessoPelaFicha(ti.page, p.nome);
  const codigo = await gerarTermo(ti.page, p);

  // A pessoa lê o termo na própria tela e contesta com motivo
  const login: Login = { email: p.email, senha, uid: '', colaboradorId: p.id, nome: p.nome };
  const pessoa = await logar(browser, login);
  await fecharBoasVindas(pessoa.page, 3_000);
  await abrirMenu(pessoa.page, /^Meu perfil/, 'Minha área');
  await pessoa.page.getByRole('button', { name: 'Ler e assinar' }).first().click();
  const janelaPessoa = pessoa.page.getByRole('dialog').last();
  await janelaPessoa.getByRole('button', { name: 'Contestar', exact: true }).click();
  const motivo = 'Número de série diferente do notebook entregue (E2E)';
  await responderTexto(pessoa.page, motivo, 'Confirmar');
  await expect(janelaPessoa.getByText('Contestado pelo colaborador')).toBeVisible();
  await expect(janelaPessoa.getByText('Aguardando resposta da T.I.')).toBeVisible();
  // Com contestação aberta, a pessoa não assina (nem o botão "Li e concordo" aparece)
  await expect(janelaPessoa.getByRole('button', { name: 'Li e concordo' })).toHaveCount(0);
  await expect.poll(async () => (await bancoTermo(p.admin, codigo))?.contestacao_motivo).toBe(motivo);
  await pessoa.ctx.close();

  // A T.I. vê a contestação na janela do termo e responde
  const janelaTI = await abrirTermo(ti.page, p.nome, codigo);
  await expect(janelaTI.getByText('Contestado pelo colaborador')).toBeVisible();
  await expect(janelaTI.getByText(motivo)).toBeVisible();
  await janelaTI.getByRole('button', { name: 'Responder contestação', exact: true }).click();
  const resposta = 'Notebook trocado; termo corrigido e gerado de novo (E2E)';
  await responderTexto(ti.page, resposta, 'Confirmar');
  await expect(janelaTI.getByText('Resposta da T.I.')).toBeVisible();
  await expect(janelaTI.getByText(resposta)).toBeVisible();
  await expect(janelaTI.getByText('Aguardando resposta da T.I.')).toHaveCount(0);
  await expect.poll(async () => (await bancoTermo(p.admin, codigo))?.contestacao_resposta).toBe(resposta);
  await ti.ctx.close();
});

// ---------------------------------------------------------------------------------------------
test('termo: a T.I. dispensa a assinatura; sem motivo recusa; o motivo fica visível no termo', async ({ browser }) => {
  test.setTimeout(240_000);
  const p = await criarPessoa('Dispensa');
  const ti = await logar(browser, 'admin');
  await fecharBoasVindas(ti.page, 3_000);
  const codigo = await gerarTermo(ti.page, p);

  const janela = await abrirTermo(ti.page, p.nome, codigo);
  await janela.getByRole('button', { name: 'Dispensar assinatura', exact: true }).click();
  const campo = janela.getByLabel('Motivo da dispensa');
  await expect(campo).toBeVisible();
  // Sem motivo: a tela recusa e não grava
  await janela.getByRole('button', { name: 'Confirmar dispensa', exact: true }).click();
  await expect(janela.getByText('Informe o motivo da dispensa.')).toBeVisible();
  await expect.poll(async () => (await bancoTermo(p.admin, codigo))?.forma_assinatura).toBe('pendente');

  const motivo = 'Colaborador não compareceu para assinar (E2E)';
  await campo.fill(motivo);
  await janela.getByRole('button', { name: 'Confirmar dispensa', exact: true }).click();
  await expect(janela.getByText('Dispensa registrada.')).toBeVisible();
  await expect(janela.getByText(`Motivo: ${motivo}`)).toBeVisible();
  await expect.poll(async () => (await bancoTermo(p.admin, codigo))?.forma_assinatura).toBe('dispensada');
  expect((await bancoTermo(p.admin, codigo))?.motivo_dispensa).toBe(motivo);
  await ti.ctx.close();
});

// ---------------------------------------------------------------------------------------------
test('termo: cancelar recusa motivo curto; o já assinado também cancela e fica no histórico', async ({ browser }) => {
  test.setTimeout(300_000);
  const p = await criarPessoa('Cancela');
  const ti = await logar(browser, 'admin');
  await fecharBoasVindas(ti.page, 3_000);
  const codigo = await gerarTermo(ti.page, p);

  const janela = await abrirTermo(ti.page, p.nome, codigo);
  await janela.getByRole('button', { name: 'Cancelar termo', exact: true }).click();
  const campo = janela.getByLabel('Motivo do cancelamento');
  await campo.fill('abc');
  await janela.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
  await expect(janela.getByText('Explique o motivo do cancelamento.')).toBeVisible();
  await expect.poll(async () => (await bancoTermo(p.admin, codigo))?.cancelado_em).toBeNull();

  const motivo = 'Patrimônio errado no termo (E2E)';
  await campo.fill(motivo);
  await janela.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
  await expect(janela.getByText(/Cancelado em/)).toBeVisible();
  await expect(janela.getByText(motivo).first()).toBeVisible();
  await expect(janela.getByText(/Documento cancelado — sem validade/)).toBeVisible();
  await expect.poll(async () => (await bancoTermo(p.admin, codigo))?.cancelamento_motivo).toBe(motivo);
  // Cancelado não pode ser assinado: o botão de cancelar some
  await expect(janela.getByRole('button', { name: 'Cancelar termo', exact: true })).toHaveCount(0);

  // Termo já assinado: a pessoa assina ("Li e concordo") e a T.I. assina; depois tenta cancelar
  const p2 = await criarPessoa('Assinado');
  await ti.page.reload(); // fecha a ficha da pessoa anterior
  await fecharBoasVindas(ti.page, 2_000);
  const senha2 = await criarAcessoPelaFicha(ti.page, p2.nome);
  const codigo2 = await gerarTermo(ti.page, p2);
  const pessoa = await logar(browser, { email: p2.email, senha: senha2, uid: '', colaboradorId: p2.id, nome: p2.nome });
  await fecharBoasVindas(pessoa.page, 3_000);
  await abrirMenu(pessoa.page, /^Meu perfil/, 'Minha área');
  await pessoa.page.getByRole('button', { name: 'Ler e assinar' }).first().click();
  const jPessoa = pessoa.page.getByRole('dialog').last();
  await jPessoa.getByRole('button', { name: 'Li e concordo', exact: true }).click();
  await pessoa.page.getByRole('alertdialog').getByRole('button').last().click();
  await expect(jPessoa.getByRole('button', { name: 'Li e concordo', exact: true })).toHaveCount(0, { timeout: 15_000 });
  await pessoa.ctx.close();

  const jTI = await abrirTermo(ti.page, p2.nome, codigo2);
  await jTI.getByRole('button', { name: 'Assinar como T.I.', exact: true }).click();
  await ti.page.getByRole('alertdialog').getByRole('button').last().click();
  await expect(jTI.getByRole('button', { name: 'Assinar como T.I.', exact: true })).toHaveCount(0, { timeout: 15_000 });
  await expect.poll(async () => (await bancoTermo(p2.admin, codigo2))?.status_assinatura).toBe('assinado');

  // Regra do sistema: a T.I. cancela o assinado com motivo; as assinaturas ficam no histórico
  await jTI.getByRole('button', { name: 'Cancelar termo', exact: true }).click();
  await jTI.getByLabel('Motivo do cancelamento').fill('Cancelar termo já assinado (E2E)');
  await jTI.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
  await ti.page.waitForTimeout(2_000);
  const depois = await bancoTermo(p2.admin, codigo2);
  expect(depois?.cancelado_em, 'cancelamento gravado').toBeTruthy();
  expect(depois?.status_assinatura, 'as assinaturas ficam no histórico').toBe('assinado');
  await ti.ctx.close();
});

// ---------------------------------------------------------------------------------------------
test('RH cancela o desligamento sem nenhum passo; a pessoa com acesso entra de novo pela tela de login', async ({ browser }) => {
  test.setTimeout(300_000);
  const p = await criarPessoa('Desliga', false);
  const ti = await logar(browser, 'admin');
  await fecharBoasVindas(ti.page, 3_000);
  const senha = await criarAcessoPelaFicha(ti.page, p.nome);
  await ti.ctx.close();
  const login: Login = { email: p.email, senha, uid: '', colaboradorId: p.id, nome: p.nome };

  // RH pede o desligamento
  const rh = await logar(browser, 'rh');
  await pedirDesligamento(rh.page, new RegExp(p.nome), isoDaqui(5));
  await expect(rh.page.getByRole('dialog', { name: new RegExp(`Desligamento de ${p.nome.split(' ')[0]}`) })).toBeVisible({ timeout: 15_000 });
  await rh.ctx.close();
  // Sessão nova do RH (a ficha do pedido fica aberta por cima do menu)
  const rh2 = await logar(browser, 'rh');
  const pop = await abrirProcessoDe(rh2.page, p.nome);
  // Sem nenhum passo feito, o RH cancela com motivo (sem pedir ciência de reversão)
  await pop.getByRole('button', { name: 'Cancelar desligamento', exact: true }).click();
  const janela = rh2.page.getByRole('dialog', { name: /Cancelar desligamento/ }).last();
  await expect(janela).toBeVisible();
  await expect(janela.getByText(/Estes passos já foram feitos/)).toHaveCount(0);
  await janela.getByRole('combobox').selectOption({ index: 1 });
  await janela.getByRole('textbox', { name: /Descreva o motivo/ }).fill('Contratação mantida pelo gestor (E2E)');
  await janela.getByRole('button', { name: 'Cancelar processo', exact: true }).click();
  await expect(janela).toBeHidden({ timeout: 15_000 });
  await rh2.ctx.close();

  const banco = await clienteDe('admin');
  await expect
    .poll(async () => (await banco.from('chamados').select('status').eq('colaborador_id', p.id).eq('tipo', 'offboarding')).data?.[0]?.status)
    .toBe('cancelado');
  expect((await banco.from('colaboradores').select('status').eq('id', p.id).single()).data?.status).toBe('ativo');

  // A pessoa volta a entrar pela tela de login (com a mesma senha)
  const pessoa = await logar(browser, login);
  const menuPessoa = pessoa.page.getByRole('complementary', { name: 'Menu principal' });
  const entrou = await menuPessoa.waitFor({ state: 'visible', timeout: 30_000 }).then(() => true, () => false);
  if (!entrou) {
    // Diagnóstico: o que a tela mostra quando a pessoa não consegue entrar
    const texto = (await pessoa.page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600);
    console.log(`[t39] login depois do cancelamento: sem menu. Tela: ${texto}`);
    test.info().annotations.push({ type: 'observacao', description: `login após cancelar: ${texto}` });
  }
  await expect(menuPessoa, 'a pessoa entra de novo depois de cancelar o desligamento').toBeVisible();
  await pessoa.ctx.close();
});

function isoDaqui(dias: number) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------------------------
test('acessório do estoque: desativa e reativa pela edição; com saldo, o que o sistema diz', async ({ browser }) => {
  test.setTimeout(240_000);
  const nome = `Hub T39 ${ts}`;
  const ti = await logar(browser, 'admin');
  await fecharBoasVindas(ti.page, 3_000);
  await abrirMenu(ti.page, 'Equipamentos', 'Inventário');
  await ti.page.getByRole('tab', { name: /Acessórios em estoque/ }).click();
  await expect(ti.page.getByText('Carregando', { exact: false })).toHaveCount(0, { timeout: 20_000 });

  await ti.page.getByRole('button', { name: 'Novo acessório', exact: true }).first().click();
  const novo = ti.page.getByRole('dialog', { name: /Novo acessório/ });
  await novo.getByLabel('Nome *').fill(nome);
  await novo.getByLabel('Tipo', { exact: true }).selectOption({ label: 'Hub USB' });
  await novo.getByLabel('Local', { exact: true }).fill('Armário E2E');
  await novo.getByLabel('Quantidade inicial').fill('3');
  await novo.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(novo).toBeHidden();
  const linha = ti.page.getByRole('row').filter({ hasText: nome });
  await expect(linha).toBeVisible();

  // Desativar (com saldo 3): o campo "Ativo" sai da edição
  await ti.page.getByRole('button', { name: `Editar ${nome}`, exact: true }).click();
  const edita = ti.page.getByRole('dialog', { name: /Editar|Acessório/ }).last();
  await edita.getByRole('checkbox', { name: /Ativo \(aparece nas listas de entrega\)/ }).uncheck();
  await edita.getByRole('button', { name: 'Salvar', exact: true }).click();
  const aviso = await Promise.race([
    edita.getByRole('alert').first().textContent().then((t) => ({ tipo: 'erro' as const, t })),
    expect(edita).toBeHidden({ timeout: 15_000 }).then(() => ({ tipo: 'salvou' as const, t: '' })),
  ]);
  console.log(`[t39] desativar com saldo 3: ${JSON.stringify(aviso)}`);
  if (aviso.tipo === 'erro') {
    // O sistema recusou: fecha a janela sem gravar e confere o saldo e o banco
    await edita.getByRole('button', { name: 'Cancelar', exact: true }).click();
    const cli = await clienteDe('admin');
    expect((await cli.from('estoque_itens').select('ativo').eq('nome', nome).single()).data?.ativo).toBe(true);
    test.info().annotations.push({ type: 'observacao', description: `desativar com saldo recusado: ${aviso.t}` });
    return;
  }
  await expect(edita).toBeHidden();
  // Some da lista (sem "Mostrar inativos") e reaparece com a caixa marcada
  await expect(linha).toHaveCount(0);
  await ti.page.getByRole('checkbox', { name: /Mostrar desativados/ }).check();
  await expect(ti.page.getByRole('row').filter({ hasText: nome })).toBeVisible();
  const cli = await clienteDe('admin');
  expect((await cli.from('estoque_itens').select('ativo, quantidade').eq('nome', nome).single()).data).toMatchObject({ ativo: false, quantidade: 3 });

  // Reativar pela edição
  await ti.page.getByRole('row').filter({ hasText: nome }).getByRole('button', { name: `Editar ${nome}`, exact: true }).click();
  const reativa = ti.page.getByRole('dialog', { name: /Editar|Acessório/ }).last();
  await reativa.getByRole('checkbox', { name: /Ativo \(aparece nas listas de entrega\)/ }).check();
  await reativa.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(reativa).toBeHidden();
  await expect.poll(async () => (await cli.from('estoque_itens').select('ativo').eq('nome', nome).single()).data?.ativo).toBe(true);
  await ti.page.getByRole('checkbox', { name: /Mostrar desativados/ }).uncheck();
  await expect(ti.page.getByRole('row').filter({ hasText: nome }).getByRole('button', { name: 'Entregar', exact: true })).toBeEnabled();
  await ti.ctx.close();
});

// ---------------------------------------------------------------------------------------------
test('linha telefônica: sem histórico exclui; com histórico o sistema recusa a exclusão', async ({ browser }) => {
  test.setTimeout(240_000);
  const sufixo = String(ts).slice(-7);
  const semHist = `1190${sufixo}`;
  const comHist = `1191${sufixo}`;
  const ti = await logar(browser, 'admin');
  await fecharBoasVindas(ti.page, 3_000);
  await abrirMenu(ti.page, 'Linhas telefônicas');
  await expect(ti.page.getByText('Carregando', { exact: false })).toHaveCount(0, { timeout: 20_000 });

  // Devolve o número como a tela o mostra (formatado), que é o que aparece nas linhas e nos botões
  const criar = async (digitos: string, pessoa?: string): Promise<string> => {
    await ti.page.getByRole('button', { name: 'Nova linha', exact: true }).first().click();
    const nova = ti.page.getByRole('dialog', { name: /^Nova linha/ });
    await nova.getByLabel('Número *').pressSequentially(digitos);
    const numero = await nova.getByLabel('Número *').inputValue();
    await nova.getByLabel('Plano', { exact: true }).fill(`Plano T39 ${sufixo}`);
    if (pessoa) await nova.getByLabel('Pessoa', { exact: true }).selectOption({ label: pessoa });
    await nova.getByRole('button', { name: 'Salvar', exact: true }).click();
    if (pessoa) await ti.page.getByRole('alertdialog').getByRole('button', { name: 'Entregar', exact: true }).click();
    await expect(nova).toBeHidden();
    await expect(ti.page.getByRole('row').filter({ hasText: numero })).toBeVisible();
    return numero;
  };

  const numSem = await criar(semHist);
  const linhaSem = ti.page.getByRole('row').filter({ hasText: numSem });
  await linhaSem.getByRole('button', { name: `Excluir ${numSem}`, exact: true }).click();
  await ti.page.getByRole('alertdialog').getByRole('button', { name: /^(Excluir|Confirmar)$/ }).click();
  await expect(linhaSem).toHaveCount(0);
  const cli = await clienteDe('admin');
  expect((await cli.from('linhas_telefonicas').select('id').eq('numero', numSem)).data ?? []).toHaveLength(0);

  const numCom = await criar(comHist, 'Clara Colaboradora');
  const linhaCom = ti.page.getByRole('row').filter({ hasText: numCom });
  await expect(linhaCom).toContainText('Clara Colaboradora');
  await linhaCom.getByRole('button', { name: `Excluir ${numCom}`, exact: true }).click();
  await expect(ti.page.getByRole('alert')).toContainText('tem histórico de uso');
  await expect(ti.page.getByRole('alertdialog')).toHaveCount(0);
  await expect(linhaCom).toBeVisible();
  expect((await cli.from('linhas_telefonicas').select('id').eq('numero', numCom)).data ?? []).toHaveLength(1);
  await ti.ctx.close();
});
