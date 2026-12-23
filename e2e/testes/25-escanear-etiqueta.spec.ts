// 23/12 · Escanear etiqueta (busca do topo + leitor). O robô não tem câmera: cobre pelo
// "Digitar o código" do leitor e pelo bipador USB (digitar muito rápido + Enter na busca do topo).
//   - acha por patrimônio, por número de série e pelo QR do Nexus (…/app/#asset/<id>)
//   - bipador: código exato abre o resultado; código desconhecido abre "Código não encontrado"
//   - não achou → Vincular a um equipamento → ler de novo abre a ficha (com o código na ficha e no banco)
//   - colaborador: só "Código não encontrado" e "Ler outro" (sem vincular nem cadastrar)
import { expect, test, type Page } from '@playwright/test';
import { clienteDe, entrar, fecharBoasVindas } from '../apoio/comum';

const marca = Date.now();

async function novoNotebook(sufixo: string) {
  const bSup = await clienteDe('suporte');
  const id = `ast-esc-${sufixo}-${marca}`;
  const tag = `E2E-ESC-${sufixo}-${marca}`;
  const nome = `Notebook Escanear ${sufixo} ${marca}`;
  const serie = `SNESC${sufixo}${marca}`;
  const { error } = await bSup.from('ativos').insert({
    id, tag, nome, categoria: 'hardware', marca: 'Dell', modelo: 'Latitude', serial_number: serie,
    status: 'disponivel', localizacao_fisica: 'Sala da T.I.', local_id: 'loc-estoque-ti', empresa_id: 'emp-0001',
  } as never);
  expect(error, 'suporte cadastra o notebook').toBeNull();
  return { id, tag, nome, serie };
}

const leitor = (page: Page) => page.getByRole('dialog', { name: 'Escanear etiqueta' });

/** Ícone "Escanear etiqueta" da busca do topo → "Digitar o código" → Buscar */
async function digitarNoLeitor(page: Page, codigo: string) {
  if (!(await leitor(page).isVisible())) {
    await page.getByRole('banner').getByRole('button', { name: 'Escanear etiqueta' }).click();
    await expect(leitor(page)).toBeVisible();
    await leitor(page).getByRole('button', { name: 'Digitar o código' }).click();
  }
  const campo = leitor(page).getByLabel('Código', { exact: true });
  await campo.fill(codigo);
  await leitor(page).getByRole('button', { name: 'Buscar' }).click();
}

/** Na folha do resultado: confere o item e abre a ficha */
async function abrirFichaPelaFolha(page: Page, tag: string) {
  await expect(leitor(page).getByText(tag, { exact: false }).first()).toBeVisible();
  await leitor(page).getByRole('button', { name: 'Abrir ficha' }).click();
  await expect(leitor(page)).toBeHidden();
  const ficha = page.getByRole('dialog').filter({ hasText: tag }).last();
  await expect(ficha).toBeVisible();
  return ficha;
}

async function fecharFicha(page: Page, tag: string) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog').filter({ hasText: tag })).toHaveCount(0);
}

/** Bipador USB: foco na busca do topo, código "digitado" de uma vez e Enter */
async function bipar(page: Page, codigo: string) {
  await page.locator('#busca-topo').click();
  await page.keyboard.type(codigo);
  await page.keyboard.press('Enter');
}

test('T.I.: acha por patrimônio, série, QR do Nexus e bipador; vincula código de gráfica e lê de novo', async ({ page }) => {
  test.setTimeout(240_000);
  const n1 = await novoNotebook('A');
  const n2 = await novoNotebook('B');
  await entrar(page, 'admin');
  await fecharBoasVindas(page);

  // Busca do topo com o ícone de escanear (computador)
  const busca = page.locator('#busca-topo');
  await expect(busca).toBeVisible();
  await expect(page.getByRole('banner').getByRole('button', { name: 'Escanear etiqueta' })).toBeVisible();

  // 1) patrimônio pelo "Digitar o código" (sem diferença de caixa)
  await digitarNoLeitor(page, n1.tag.toLowerCase());
  await abrirFichaPelaFolha(page, n1.tag);
  await fecharFicha(page, n1.tag);

  // 2) número de série
  await digitarNoLeitor(page, n2.serie);
  await expect(leitor(page).getByText('Número de série')).toBeVisible();
  await abrirFichaPelaFolha(page, n2.tag);
  await fecharFicha(page, n2.tag);

  // 3) QR do próprio Nexus (link da etiqueta)
  await digitarNoLeitor(page, `http://localhost:3100/app/#asset/${n1.id}`);
  await expect(leitor(page).getByText('Etiqueta do Nexus')).toBeVisible();
  await abrirFichaPelaFolha(page, n1.tag);
  await fecharFicha(page, n1.tag);

  // 4) bipador na busca do topo: código exato abre a folha do resultado
  await bipar(page, n2.tag);
  await expect(leitor(page)).toBeVisible();
  await abrirFichaPelaFolha(page, n2.tag);
  await fecharFicha(page, n2.tag);

  // 5) busca normal por texto continua funcionando (lista, sem abrir o leitor)
  // Parte do patrimônio (não é um código inteiro): só a lista
  await busca.fill(`ESC-A-${marca}`);
  const lista = page.getByRole('listbox', { name: 'Resultados da busca' });
  await expect(lista.getByRole('option', { name: new RegExp(n1.tag) })).toBeVisible();
  await busca.press('Enter');
  await expect(leitor(page)).toBeHidden();
  // Um resultado só: Enter abre a ficha
  await expect(page.getByRole('dialog').filter({ hasText: n1.tag }).last()).toBeVisible();
  await fecharFicha(page, n1.tag);

  // 6) etiqueta de gráfica desconhecida → vincular ao notebook A
  const codigo = `grf ${marca}`;
  const normal = `GRF${marca}`;
  await digitarNoLeitor(page, codigo);
  await expect(leitor(page).getByText('Código não encontrado')).toBeVisible();
  await leitor(page).getByRole('button', { name: 'Vincular a um equipamento' }).click();
  await leitor(page).getByLabel('Buscar item para vincular').fill(n1.tag);
  await leitor(page).getByRole('list', { name: 'Itens para vincular' }).getByRole('button', { name: new RegExp(n1.tag) }).click();
  await expect(leitor(page).getByText('Código vinculado')).toBeVisible();
  await expect(leitor(page).getByText(n1.tag).first()).toBeVisible();
  const banco = await clienteDe('admin');
  await expect.poll(async () => (await banco.from('ativos').select('codigo_etiqueta').eq('id', n1.id).single()).data?.codigo_etiqueta).toBe(normal);

  // Ler de novo (mesmo código) agora abre a ficha, que mostra o código da etiqueta
  await leitor(page).getByRole('button', { name: 'Ler outro' }).click();
  await digitarNoLeitor(page, codigo);
  await expect(leitor(page).getByText('Código da etiqueta')).toBeVisible();
  const ficha = await abrirFichaPelaFolha(page, n1.tag);
  await expect(ficha.getByText(normal)).toBeVisible();
  await fecharFicha(page, n1.tag);

  // 7) o mesmo código não vai para outro equipamento
  const { error: repetido } = await (await clienteDe('suporte')).from('ativos').update({ codigo_etiqueta: normal } as never).eq('id', n2.id);
  expect(repetido?.message).toMatch(/já está em outro item: é o código da etiqueta de E2E-ESC-A-/);
  // ...nem o patrimônio ou a série de OUTRO equipamento vira código da etiqueta (a leitura abriria o outro)
  const { error: tagDeOutro } = await (await clienteDe('suporte')).from('ativos').update({ codigo_etiqueta: n1.tag } as never).eq('id', n2.id);
  expect(tagDeOutro?.message).toContain(`o patrimônio de ${n1.tag} · ${n1.nome}`);
  const { error: serieDeOutro } = await (await clienteDe('suporte')).from('ativos').update({ codigo_etiqueta: n1.serie } as never).eq('id', n2.id);
  expect(serieDeOutro?.message).toContain(`o número de série de ${n1.tag}`);
  // ...e quem não vê o outro item recebe só a mensagem genérica, sem tag nem nome (risco zero)
  const bCompras = await clienteDe('compras');
  const { data: local, error: erroLocal } = await bCompras.rpc('criar_local', { p_nome: `Sala Escanear ${marca}`, p_unidade: null } as never);
  expect(erroLocal, 'Compras cria o local').toBeNull();
  const imob = { tag: `E2E-IMB-${marca}`, descricao: `Mesa Escanear ${marca}`, tipo: 'moveis', local_id: String(local) };
  const { error: imobComTagDeEquip } = await bCompras.from('imobilizados').insert({ ...imob, codigo_etiqueta: n1.tag } as never);
  expect(imobComTagDeEquip?.message).toBe('Este código já está em uso em outro item da empresa.');
  const { error: erroImob } = await bCompras.from('imobilizados').insert(imob as never);
  expect(erroImob, 'Compras cadastra o item do imobilizado').toBeNull();
  const { error: tagDoImob } = await (await clienteDe('suporte')).from('ativos').update({ codigo_etiqueta: imob.tag } as never).eq('id', n2.id);
  expect(tagDoImob?.message).toBe('Este código já está em uso em outro item da empresa.');

  // 8) bipador com código desconhecido: a folha abre em "Código não encontrado"
  await bipar(page, `NAOEXISTE${marca}`);
  await expect(leitor(page).getByText('Código não encontrado')).toBeVisible();
  // Exatamente dois botões para quem edita: Vincular e Cadastrar novo
  await expect(leitor(page).getByRole('button', { name: 'Vincular a um equipamento' })).toBeVisible();
  await expect(leitor(page).getByRole('button', { name: /^Cadastrar/ })).toHaveCount(1);
  await leitor(page).getByRole('button', { name: 'Cadastrar novo com este código' }).click();
  // O administrador da T.I. que é responsável pela conta cadastra nos dois: escolha curta; senão abre o cadastro
  const escolha = leitor(page).getByRole('group', { name: 'Cadastrar novo com este código' });
  const cadastro = page.getByRole('dialog', { name: /Novo ativo/ }).or(page.getByText('Novo ativo patrimonial de T.I.'));
  await expect(escolha.or(cadastro).first()).toBeVisible();
  if (await escolha.isVisible()) await escolha.getByRole('button', { name: 'Equipamento de T.I.' }).click();
  await expect(page.locator('#ativo-codigo-etiqueta')).toHaveValue(`NAOEXISTE${marca}`);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  const descartar = page.getByRole('alertdialog').getByRole('button', { name: 'Descartar e continuar' });
  if (await descartar.waitFor({ state: 'visible', timeout: 1_500 }).then(() => true, () => false)) await descartar.click();
  await expect(page.locator('#ativo-codigo-etiqueta')).toHaveCount(0);
  await expect(leitor(page)).toBeHidden();
});

test('colaborador: código desconhecido só mostra "Código não encontrado" e "Ler outro"', async ({ page }) => {
  await entrar(page, 'colaborador');
  await digitarNoLeitor(page, `GRF-COLAB-${marca}`);
  await expect(leitor(page).getByText('Código não encontrado')).toBeVisible();
  await expect(leitor(page).getByRole('button', { name: 'Ler outro' })).toBeVisible();
  await expect(leitor(page).getByRole('button', { name: /Vincular/ })).toHaveCount(0);
  await expect(leitor(page).getByRole('button', { name: /Cadastrar/ })).toHaveCount(0);
  // "Ler outro" volta para digitar outro código
  await leitor(page).getByRole('button', { name: 'Ler outro' }).click();
  await expect(leitor(page).getByLabel('Código', { exact: true })).toBeVisible();
});
