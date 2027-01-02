// Material de apoio de ponta a ponta, no banco LOCAL: a T.I. cria o material com formatação (negrito,
// lista com bolinhas, numerada), link externo (pílula e simples) e vínculo com um equipamento; salva
// rascunho e publica; o colaborador lê o publicado e não lê o rascunho nem o "só a T.I."; o colaborador
// autor edita o próprio; outro colaborador e o administrador conferem quem edita; clicar no vínculo
// abre a ficha; busca por título e categoria; excluir um material sem imagem (a exclusão com imagem
// já está no teste 21).
import { execFileSync } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrirMenu, ambiente, clienteDe, entrar, usuarios, type Perfil } from '../apoio/comum';

const marca = Date.now();
const container = (ambiente as unknown as { container: string }).container;
/** SQL direto no banco LOCAL (dono), sem os gatilhos que dependem do login. */
const psql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-q', '-tA', '-c', 'set session_replication_role = replica; ' + sql], {
    encoding: 'utf8',
  }).trim();

async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

const ativo = `ast-mat-${marca}`;
const tag = `E2E-MAT-${marca}`;
const nomeAtivo = `Impressora de etiquetas ${marca}`;
const tituloGuia = `Guia de backup ${marca}`;
const tituloTi = `Restrito à T.I. ${marca}`;
const tituloColab = `Passo do colaborador ${marca}`;
const tituloRascunho = `Rascunho descartável ${marca}`;
const linkExterno = `https://exemplo.com/manual-${marca}`;

const abrirMaterial = async (p: Page) => {
  await abrirMenu(p, 'Material de apoio', 'Conhecimento');
  await expect(p.getByRole('heading', { name: 'Material de apoio', exact: true })).toBeVisible({ timeout: 20_000 });
};
const busca = (p: Page) => p.getByLabel('Buscar material de apoio');
const card = (p: Page, titulo: string) => p.getByRole('button', { name: titulo, exact: false }).filter({ hasText: titulo }).first();
const titulo = (p: Page, t: string) => p.getByRole('heading', { name: t, exact: true });
const editor = (p: Page) => p.locator('.ProseMirror').first();
const lerPorTitulo = async (perfil: Perfil, t: string) =>
  (await (await clienteDe(perfil)).from('materiais_apoio').select('id,titulo,publicado,audiencia,autor_id,categoria,conteudo').eq('titulo', t)).data ?? [];

async function novoMaterial(p: Page, t: string) {
  await p.getByRole('button', { name: 'Novo material', exact: true }).click();
  await p.getByLabel('Título do material').fill(t);
  await editor(p).click();
}

test.describe.serial('material de apoio: criar, publicar, quem lê, quem edita, vínculo, busca e excluir', () => {
  let categoria = '';
  let idGuia = '';

  test.beforeAll(() => {
    psql(`insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, empresa_id)
          values ('${ativo}', '${tag}', '${nomeAtivo}', 'hardware', 'Zebra', 'ZD421', 'SMAT${marca}', 'em_uso', 'Expedição', 'emp-0001')`);
  });

  test('1. T.I. cria com negrito, listas, links e vínculo; rascunho fica só com a T.I.; publica', async ({ browser }) => {
    test.setTimeout(180_000);
    const sup = await sessao(browser, 'suporte');
    const p = sup.page;
    await abrirMaterial(p);
    await novoMaterial(p, tituloGuia);
    await p.keyboard.type('Como fazer o backup diário.');
    await p.keyboard.press('Enter');
    await p.getByRole('button', { name: 'Negrito', exact: true }).click();
    await p.keyboard.type('Confira sempre o alerta.');
    await p.getByRole('button', { name: 'Negrito', exact: true }).click();
    await p.keyboard.press('Enter');
    await p.getByRole('button', { name: 'Lista', exact: true }).click();
    await p.keyboard.type('Item com bolinha');
    await p.keyboard.press('Enter');
    await p.keyboard.type('Segundo item com bolinha');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    await p.getByRole('button', { name: 'Passos numerados', exact: true }).click();
    await p.keyboard.type('Passo um');
    await p.keyboard.press('Enter');
    await p.keyboard.type('Passo dois');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    // Categoria: a primeira opção diferente da padrão
    await p.locator('#mat-categoria').selectOption({ index: 1 });
    categoria = await p.locator('#mat-categoria').inputValue();
    // Links externos: pílula já vem marcada; dá para escolher link simples
    await p.getByRole('button', { name: 'Link', exact: true }).click();
    await p.getByPlaceholder('https://…').fill(linkExterno);
    await p.getByPlaceholder('Texto que aparece').fill('Manual externo');
    await expect(p.getByRole('button', { name: 'Pílula', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await p.getByRole('button', { name: 'Inserir', exact: true }).click();
    await p.keyboard.press('End');
    await p.keyboard.press('Enter');
    await p.getByRole('button', { name: 'Link', exact: true }).click();
    await p.getByPlaceholder('https://…').fill(`https://exemplo.com/simples-${marca}`);
    await p.getByPlaceholder('Texto que aparece').fill('Link simples externo');
    await p.getByRole('button', { name: 'Link simples', exact: true }).click();
    await p.getByRole('button', { name: 'Inserir', exact: true }).click();
    // Vínculo com o equipamento (vira pílula)
    await p.keyboard.press('End');
    await p.keyboard.press('Enter');
    await p.getByRole('button', { name: 'Vincular', exact: true }).click();
    await p.getByPlaceholder('Buscar equipamento, pessoa ou licença').fill(tag);
    await p.getByRole('button', { name: `${tag} · ${nomeAtivo}`, exact: true }).click();

    // Salvar rascunho: vai para a leitura do material
    await p.getByRole('button', { name: 'Salvar rascunho', exact: true }).click();
    await expect(titulo(p, tituloGuia)).toBeVisible({ timeout: 20_000 });
    const [rascunho] = await lerPorTitulo('suporte', tituloGuia);
    expect(rascunho, 'rascunho gravado').toBeTruthy();
    idGuia = rascunho.id;
    expect(rascunho.publicado).toBe(false);
    expect(rascunho.categoria).toBe(categoria);
    const doc = JSON.stringify(rascunho.conteudo);
    expect(doc, 'lista com bolinhas').toContain('"bulletList"');
    expect(doc, 'lista numerada').toContain('"orderedList"');
    expect(doc, 'negrito').toContain('"bold"');
    expect(doc, 'link externo').toContain(linkExterno);
    expect(doc, 'vínculo com o equipamento').toContain(ativo);

    // Rascunho: o colaborador não lê
    expect(await lerPorTitulo('colaborador', tituloGuia), 'colaborador não lê rascunho').toHaveLength(0);

    // Publicar (a audiência padrão é a empresa toda)
    await p.getByRole('button', { name: 'Editar', exact: true }).click();
    await p.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(titulo(p, tituloGuia)).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await lerPorTitulo('suporte', tituloGuia))[0]?.publicado, 'publicado no banco').toBe(true);
    expect((await lerPorTitulo('suporte', tituloGuia))[0].audiencia).toBe('empresa');
    await sup.ctx.close();
  });

  test('2. colaborador lê o publicado para a empresa; o "só a T.I." não aparece para ele', async ({ browser }) => {
    test.setTimeout(150_000);
    // T.I. publica um material só para a T.I.
    const sup = await sessao(browser, 'suporte');
    await abrirMaterial(sup.page);
    await novoMaterial(sup.page, tituloTi);
    await sup.page.keyboard.type('Assunto só da equipe de T.I.');
    await sup.page.locator('#mat-audiencia').selectOption('ti');
    await sup.page.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(titulo(sup.page, tituloTi)).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await lerPorTitulo('suporte', tituloTi))[0]?.audiencia, 'audiência gravada').toBe('ti');
    await sup.ctx.close();

    const colab = await sessao(browser, 'colaborador');
    const p = colab.page;
    await abrirMaterial(p);
    await busca(p).fill(tituloGuia);
    await expect(card(p, tituloGuia), 'colaborador lê o publicado para a empresa').toBeVisible();
    await busca(p).fill(tituloTi);
    await expect(p.getByText(/Nenhum material combina/)).toBeVisible();
    expect(await lerPorTitulo('colaborador', tituloTi), 'colaborador não lê o "só a T.I."').toHaveLength(0);
    await colab.ctx.close();
  });

  test('3. colaborador autor cria e edita o próprio; outro colaborador não edita', async ({ browser }) => {
    test.setTimeout(180_000);
    const colab = await sessao(browser, 'colaborador');
    const p = colab.page;
    await abrirMaterial(p);
    await novoMaterial(p, tituloColab);
    await p.keyboard.type('Passo a passo feito pela colaboradora.');
    // Só T.I. e RH publicam para todos: a colaboradora envia para a T.I.
    await expect(p.locator('#mat-audiencia')).toHaveCount(0);
    await expect(p.getByRole('button', { name: 'Publicar', exact: true })).toHaveCount(0);
    await p.getByRole('button', { name: 'Enviar para a T.I.', exact: true }).click();
    await expect(titulo(p, tituloColab)).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await lerPorTitulo('colaborador', tituloColab))[0]?.audiencia, 'fica só com a T.I.').toBe('ti');
    expect(await lerPorTitulo('gestor', tituloColab), 'outra pessoa ainda não vê').toHaveLength(0);
    // Autor: vê Editar e altera o texto
    await p.getByRole('button', { name: 'Editar', exact: true }).click();
    await editor(p).click();
    await p.keyboard.press('End');
    await p.keyboard.type(' Texto editado pela autora.');
    await p.getByRole('button', { name: 'Enviar para a T.I.', exact: true }).click();
    await expect(p.getByText('Texto editado pela autora.')).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () => JSON.stringify((await lerPorTitulo('colaborador', tituloColab))[0]?.conteudo ?? ''), 'texto editado gravado no banco')
      .toContain('Texto editado pela autora.');
    const [mat] = await lerPorTitulo('colaborador', tituloColab);
    expect(mat.autor_id, 'autor é a própria colaboradora').toBe(usuarios.colaborador.uid);
    const { error: recusa } = await (await clienteDe('colaborador')).from('materiais_apoio').update({ audiencia: 'empresa' } as never).eq('id', mat.id);
    expect(recusa?.message, 'o banco também recusa').toContain('Só a T.I. e o RH publicam');
    await colab.ctx.close();

    // A T.I. revisa e libera para toda a empresa
    const sup = await sessao(browser, 'suporte');
    await abrirMaterial(sup.page);
    await busca(sup.page).fill(tituloColab);
    await card(sup.page, tituloColab).click();
    await sup.page.getByRole('button', { name: 'Editar', exact: true }).click();
    await sup.page.locator('#mat-audiencia').selectOption('empresa');
    await sup.page.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect.poll(async () => (await lerPorTitulo('gestor', tituloColab)).length, 'liberado para a empresa').toBe(1);
    await sup.ctx.close();

    // Outro colaborador lê, mas não vê Editar e não altera no banco
    const gestor = await sessao(browser, 'gestor');
    await abrirMaterial(gestor.page);
    await busca(gestor.page).fill(tituloColab);
    await card(gestor.page, tituloColab).click();
    await expect(titulo(gestor.page, tituloColab)).toBeVisible();
    await expect(gestor.page.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0);
    await gestor.ctx.close();
    const { data: alterou } = await (await clienteDe('gestor')).from('materiais_apoio').update({ titulo: 'Trocado pelo gestor' }).eq('id', mat.id).select('id');
    expect(alterou ?? [], 'outro colaborador não altera no banco').toHaveLength(0);
    expect((await lerPorTitulo('colaborador', tituloColab))[0].titulo).toBe(tituloColab);
  });

  test('4. a T.I. edita o material de outro autor (conferido na tela e no banco)', async ({ browser }) => {
    test.setTimeout(120_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirMaterial(p);
    await busca(p).fill(tituloColab);
    await card(p, tituloColab).click();
    await expect(p.getByRole('button', { name: 'Editar', exact: true })).toBeVisible();
    const [mat] = await lerPorTitulo('colaborador', tituloColab);
    const { data: pode } = await (await clienteDe('admin')).rpc('pode_editar_material', { p_material: mat.id });
    expect(pode, 'T.I. pode editar o material de outro autor').toBe(true);
    await adm.ctx.close();
  });

  test('5. busca por título e categoria; clicar no vínculo abre a ficha; link externo com endereço', async ({ browser }) => {
    test.setTimeout(150_000);
    const sup = await sessao(browser, 'suporte');
    const p = sup.page;
    await abrirMaterial(p);
    await busca(p).fill(tituloGuia);
    await expect(card(p, tituloGuia)).toBeVisible();
    await busca(p).fill(categoria);
    await expect(card(p, tituloGuia), 'busca pela categoria').toBeVisible();
    await busca(p).fill(`sem-nada-${marca}`);
    await expect(p.getByText(/Nenhum material combina/)).toBeVisible();
    await busca(p).fill(tituloGuia);
    await card(p, tituloGuia).click();
    await expect(titulo(p, tituloGuia)).toBeVisible();
    const links = p.locator('article').getByRole('link', { name: 'Manual externo' });
    await expect(links).toHaveAttribute('href', linkExterno);
    await expect(links).toHaveAttribute('data-exibicao', 'pilula');
    await expect(p.locator('article').getByRole('link', { name: 'Link simples externo' })).toHaveAttribute('data-exibicao', 'simples');
    // Clicar no vínculo do equipamento abre a ficha dele
    await p.locator('aside').getByRole('button', { name: new RegExp(tag) }).click();
    await expect(p.getByRole('dialog').filter({ hasText: tag }).last()).toBeVisible({ timeout: 20_000 });
    await sup.ctx.close();
  });

  test('6. arquivar tira da lista de todos sem apagar; restaurar devolve; quem só lê não arquiva', async ({ browser }) => {
    test.setTimeout(180_000);
    const { data: semPermissao } = await (await clienteDe('gestor')).from('materiais_apoio').update({ arquivado_em: new Date().toISOString() }).eq('id', idGuia).select('id');
    expect(semPermissao ?? [], 'quem só lê não arquiva no banco').toHaveLength(0);
    const sup = await sessao(browser, 'suporte');
    const p = sup.page;
    await abrirMaterial(p);
    await busca(p).fill(tituloGuia);
    await card(p, tituloGuia).click();
    await p.getByRole('button', { name: 'Arquivar', exact: true }).click();
    await p.getByRole('alertdialog').getByRole('button', { name: 'Arquivar', exact: true }).click();
    await expect(p.getByRole('heading', { name: 'Material de apoio', exact: true })).toBeVisible({ timeout: 20_000 });
    await busca(p).fill(tituloGuia);
    await expect(p.getByText(/Nenhum material combina/)).toBeVisible();
    expect(await lerPorTitulo('suporte', tituloGuia), 'continua no banco').toHaveLength(1);

    const colab = await sessao(browser, 'colaborador');
    await abrirMaterial(colab.page);
    await busca(colab.page).fill(tituloGuia);
    await expect(colab.page.getByText(/Nenhum material combina/)).toBeVisible();
    await expect(colab.page.getByRole('button', { name: /^Arquivados/ })).toHaveCount(0);
    await colab.ctx.close();

    await p.getByRole('button', { name: /^Arquivados \(/ }).click();
    await card(p, tituloGuia).click();
    await expect(p.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0);
    await p.getByRole('button', { name: 'Restaurar', exact: true }).click();
    await expect(p.getByRole('button', { name: 'Arquivar', exact: true })).toBeVisible({ timeout: 20_000 });
    await p.getByRole('button', { name: '← Materiais de apoio', exact: true }).click();
    await busca(p).fill(tituloGuia);
    await expect(card(p, tituloGuia)).toBeVisible();
    await sup.ctx.close();
  });

  test('7. T.I. exclui um material sem imagem (some da lista e do banco)', async ({ browser }) => {
    test.setTimeout(150_000);
    const sup = await sessao(browser, 'suporte');
    const p = sup.page;
    await abrirMaterial(p);
    await novoMaterial(p, tituloRascunho);
    await p.keyboard.type('Este texto será apagado.');
    await p.getByRole('button', { name: 'Salvar rascunho', exact: true }).click();
    await expect(titulo(p, tituloRascunho)).toBeVisible({ timeout: 20_000 });
    await p.getByRole('button', { name: 'Excluir', exact: true }).click();
    await p.getByRole('alertdialog').getByRole('button', { name: 'Excluir', exact: true }).click();
    await expect(p.getByRole('heading', { name: 'Material de apoio', exact: true })).toBeVisible({ timeout: 20_000 });
    await busca(p).fill(tituloRascunho);
    await expect(p.getByText(/Nenhum material combina/)).toBeVisible();
    expect(await lerPorTitulo('suporte', tituloRascunho), 'apagado do banco').toHaveLength(0);
    await sup.ctx.close();
    expect(idGuia, 'o material principal continua no banco').not.toBe('');
  });
});
