// Multiempresa, permissões por empresa e plataforma, de ponta a ponta trocando de login:
// o responsável da conta (Ana, admin da principal Demo Ltda) cria duas gerenciadas pela tela
// (Dunker e Onkos), dá permissões diferentes por empresa a um colaborador da principal (Pedro),
// tira a permissão, desativa/reativa uma gerenciada; a plataforma separa outra em conta própria.
// Em cada passo: o que a tela mostra e o que o banco (RLS/funções) aceita ou recusa.
// Regras do dono: nenhuma outra conta toma o poder de uma empresa; responsável só da principal;
// separar/desativar leva os dados junto. Qualquer vazamento entre empresas = gravidade ALTA.
// Dados novos nascem aqui (psql no Supabase LOCAL + login pela API de administração local).
import { execFileSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { expandirMenu, mostrarItem, abrirMenu, ambiente, clienteDe, entrar, fecharBoasVindas, menu, usuarios } from '../apoio/comum';
import { exigirLocal } from '../apoio/local.mjs';

const amb = ambiente as unknown as { apiUrl: string; anonKey: string; serviceKey: string; container: string };
exigirLocal(amb.apiUrl);

const psql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', amb.container, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-tA'], {
    input: sql,
    encoding: 'utf8',
  }).trim();
const q = (v: string) => `'${v.replace(/'/g, "''")}'`;

const marca = Date.now();
const DUNKER = `Dunker E2E ${marca}`;
const ONKOS = `Onkos E2E ${marca}`;
const TAG_DNK = `DNK-${marca}`;
const TAG_ONK = `ONK-${marca}`;
const PEDIDO_ONK = `Pedido Onkos ${marca}`;
const PEDIDO_DNK = `Pedido Dunker ${marca}`;
const SENHA = `E2eMulti${marca}x9`;
const pedro = { id: `e2e19-pedro-${marca}`, nome: `Pedro Permissoes ${marca}`, email: `pedro${marca}@demo.e2e.test` };
const dora = { id: `e2e19-dora-${marca}`, nome: `Dora Dunker ${marca}`, email: `dora${marca}@dunker.e2e.test` };
const fabio = { id: `e2e19-fabio-${marca}`, nome: `Fabio Dunker ${marca}` };
const otavio = { id: `e2e19-otavio-${marca}`, nome: `Otavio Onkos ${marca}` };
const ids = { dunker: '', onkos: '' };

async function criarLogin(email: string, nome: string) {
  const adm = createClient(amb.apiUrl, amb.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await adm.auth.admin.createUser({ email, password: SENHA, email_confirm: true, user_metadata: { full_name: nome } });
  expect(error, `login de ${email}`).toBeNull();
  // O banco não liga login pelo e-mail: liga à ficha como a função de servidor faz
  psql(`select public.ligar_login_colaborador(c.id, u.id) from public.colaboradores c
    join auth.users u on lower(u.email) = lower(c.email) where lower(c.email) = lower(${q(email)}) and c.auth_user_id is null limit 1`);
}
async function clienteCom(email: string): Promise<SupabaseClient> {
  const c = createClient(amb.apiUrl, amb.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: SENHA });
  expect(error, `login de ${email} no banco`).toBeNull();
  return c;
}
const loginDe = (p: { email: string; nome: string; id: string }) => ({ email: p.email, senha: SENHA, uid: '', colaboradorId: p.id, nome: p.nome });

async function sessao(browser: Browser, quem: Parameters<typeof entrar>[1]) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, quem);
  return { ctx, page };
}
async function trocarNaTela(page: Page, nome: string) {
  const opcao = page.getByRole('menuitemradio', { name: new RegExp(nome) });
  if (!(await opcao.isVisible())) await page.getByRole('button', { name: 'Trocar de empresa' }).click();
  await opcao.click();
  await expect(page.getByRole('button', { name: 'Trocar de empresa' })).toHaveAttribute('title', `Empresa: ${nome}`, { timeout: 20_000 });
  // 1º acesso do administrador a uma empresa nova: janela de boas-vindas
  await fecharBoasVindas(page, 4_000);
}
const empresasDe = async (c: SupabaseClient) => ((await c.rpc('minhas_empresas')).data as { id: string }[] | null ?? []).map((e) => e.id).sort();
/** Empresas (distintas) dos registros que o login lê agora na tabela. */
async function empresasLidas(c: SupabaseClient, tabela: string): Promise<string[]> {
  const { data, error } = await c.from(tabela).select('empresa_id');
  expect(error, `leitura de ${tabela}`).toBeNull();
  return [...new Set((data ?? []).map((r: { empresa_id: string }) => r.empresa_id))].sort();
}

test.describe.serial('multiempresa, permissões por empresa e plataforma', () => {
  test.beforeAll(async () => {
    // Pedro: colaborador da principal (Demo Ltda), com login
    psql(`begin; select set_config('app.empresa', 'emp-0001', true);
      insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, tipo_vinculo, empresa_id)
      values (${q(pedro.id)}, ${q(`P19${marca}`)}, ${q(pedro.nome)}, ${q(pedro.email)}, 'Analista', 'dep-com', 'ativo', 'colaborador', '2025-01-10', 'colaborador', 'emp-0001');
      commit;`);
    await criarLogin(pedro.email, pedro.nome);
    expect(psql(`select count(*) from public.vinculos v join auth.users u on u.id = v.auth_user_id where u.email = ${q(pedro.email)}`)).toBe('1');
  });

  test.afterAll(() => {
    // A rodada seguinte volta à empresa de origem de cada login
    psql(`delete from public.sessao_empresa where auth_user_id in ('${usuarios.admin.uid}', '${usuarios.multi.uid}');`);
  });

  test('responsável cria Dunker e Onkos em Minha conta › Empresas e o seletor mostra a árvore', async ({ page }) => {
    test.setTimeout(180_000);
    await entrar(page, 'admin');
    await abrirMenu(page, 'Minha conta', 'Administração');
    await page.getByRole('tab', { name: 'Empresas', exact: true }).click();
    for (const nome of [DUNKER, ONKOS]) {
      await page.getByRole('button', { name: 'Nova empresa' }).click();
      await page.locator('#empresa-nome').fill(nome);
      await page.getByRole('button', { name: 'Criar empresa' }).click();
      await expect(page.getByRole('status').filter({ hasText: `${nome} criada.` })).toBeVisible({ timeout: 20_000 });
    }
    // Banco: gerenciadas da mesma conta, a principal continua a Demo, e quem criou é admin nelas
    for (const [chave, nome] of [['dunker', DUNKER], ['onkos', ONKOS]] as const) {
      const [id, principal, conta] = psql(`select id || '|' || principal || '|' || conta_id from public.empresas where nome = ${q(nome)}`).split('|');
      expect({ principal, conta }, `${nome} é gerenciada da conta-0001`).toEqual({ principal: 'false', conta: 'conta-0001' });
      ids[chave] = id;
      const papel = psql(`select coalesce(c.role, v.papel) from public.vinculos v left join public.colaboradores c on c.id = v.colaborador_id
        where v.auth_user_id = '${usuarios.admin.uid}' and v.empresa_id = '${id}'`);
      expect(papel, `responsável é Administrador da T.I. em ${nome}`).toBe('ti_admin');
    }
    expect(psql(`select id from public.empresas where principal and conta_id = 'conta-0001'`)).toBe('emp-0001');

    // Dados próprios de cada gerenciada (equipamento, pessoas, chamado, pedido) e a Dora, admin nativa da Dunker
    const setorTi = (emp: string) => `(select id from public.departamentos where empresa_id = '${emp}' and codigo = 'TI' limit 1)`;
    psql(`begin;
      select set_config('app.empresa', '${ids.dunker}', true);
      insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, tipo_vinculo, empresa_id) values
        (${q(dora.id)}, ${q(`D19${marca}`)}, ${q(dora.nome)}, ${q(dora.email)}, 'Coordenadora de T.I.', ${setorTi(ids.dunker)}, 'ativo', 'ti_admin', '2025-01-10', 'colaborador', '${ids.dunker}'),
        (${q(fabio.id)}, ${q(`F19${marca}`)}, ${q(fabio.nome)}, ${q(`fabio${marca}@dunker.e2e.test`)}, 'Vendedor', ${setorTi(ids.dunker)}, 'ativo', 'colaborador', '2025-01-10', 'colaborador', '${ids.dunker}');
      insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, empresa_id) values
        ('ast-dnk-${marca}', ${q(TAG_DNK)}, 'Notebook exclusivo da Dunker', 'hardware', 'Dell', 'Vostro', 'DNKSN${marca}', 'disponivel', 'Dunker', '${ids.dunker}');
      commit;
      begin;
      select set_config('app.empresa', '${ids.onkos}', true);
      insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, tipo_vinculo, empresa_id) values
        (${q(otavio.id)}, ${q(`O19${marca}`)}, ${q(otavio.nome)}, ${q(`otavio${marca}@onkos.e2e.test`)}, 'Médico', ${setorTi(ids.onkos)}, 'ativo', 'colaborador', '2025-01-10', 'colaborador', '${ids.onkos}');
      insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, empresa_id) values
        ('ast-onk-${marca}', ${q(TAG_ONK)}, 'Notebook exclusivo da Onkos', 'hardware', 'Lenovo', 'E14', 'ONKSN${marca}', 'disponivel', 'Onkos', '${ids.onkos}');
      commit;
      set session_replication_role = replica;
      insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id, solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, empresa_id) values
        ('ch-dnk-${marca}', 'DNK-${marca}', 'Chamado da Dunker ${marca}', 'Só da Dunker', 'suporte', 'Hardware / Equipamento', 'media', 'aberto', ${q(fabio.id)}, ${q(fabio.nome)}, 'fabio${marca}@dunker.e2e.test', 'Vendedor', 'TI', '${ids.dunker}'),
        ('ch-onk-${marca}', 'ONK-${marca}', 'Chamado da Onkos ${marca}', 'Só da Onkos', 'suporte', 'Hardware / Equipamento', 'media', 'aberto', ${q(otavio.id)}, ${q(otavio.nome)}, 'otavio${marca}@onkos.e2e.test', 'Médico', 'TI', '${ids.onkos}');
      insert into public.pedidos_compra (id, codigo, titulo, status, empresa_id) values
        ('ped-dnk-${marca}', 'PDNK-${marca}', ${q(PEDIDO_DNK)}, 'em_cotacao', '${ids.dunker}'),
        ('ped-onk-${marca}', 'PONK-${marca}', ${q(PEDIDO_ONK)}, 'em_cotacao', '${ids.onkos}');`);
    await criarLogin(dora.email, dora.nome);

    // Seletor: a principal no topo, as gerenciadas abaixo; a Filial Norte (sem acesso da Ana) não aparece
    await page.reload();
    await page.getByRole('button', { name: 'Trocar de empresa' }).click();
    await expect(page.getByText('Gerenciadas por Demo Ltda').first()).toBeVisible();
    for (const nome of ['Demo Ltda', DUNKER, ONKOS]) await expect(page.getByRole('menuitemradio', { name: new RegExp(nome) })).toBeVisible();
    await expect(page.getByRole('menuitemradio', { name: /Filial Norte/ })).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Na Dunker a tela só mostra os equipamentos da Dunker
    await trocarNaTela(page, DUNKER);
    await abrirMenu(page, 'Equipamentos', 'Inventário');
    await expect(page.getByText(TAG_DNK).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(TAG_ONK)).toHaveCount(0);
    await expect(page.getByText('E2E-NB-001')).toHaveCount(0);
    // Volta à principal
    await trocarNaTela(page, 'Demo Ltda');
    await abrirMenu(page, 'Equipamentos', 'Inventário');
    await expect(page.getByText('E2E-NB-001').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(TAG_DNK)).toHaveCount(0);
  });

  test('permissões por empresa: Pedro é Suporte na Dunker e Compras na Onkos e só vê o concedido', async ({ page, browser }) => {
    test.setTimeout(240_000);
    await entrar(page, 'admin');
    await abrirMenu(page, 'Colaboradores', 'Pessoas');
    await page.getByPlaceholder(/Buscar por nome, matrícula/).fill(pedro.nome);
    await page.getByText(pedro.nome).filter({ visible: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Permissões por empresa' })).toBeVisible();
    // A Filial Norte também é da conta: aparece, sem acesso
    await expect(page.getByLabel(`Permissão de ${pedro.nome} em Filial Norte Ltda`)).toHaveValue('');
    await page.getByLabel(`Permissão de ${pedro.nome} em ${DUNKER}`).selectOption('ti_suporte');
    await page.getByLabel(`Permissão de ${pedro.nome} em ${ONKOS}`).selectOption('compras');
    await page.getByRole('button', { name: 'Salvar permissões' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Salvar e ampliar' }).click();
    const vinculos = () =>
      psql(`select string_agg(v.empresa_id || ':' || coalesce(c.role, v.papel), ',' order by v.empresa_id) from public.vinculos v
        join auth.users u on u.id = v.auth_user_id left join public.colaboradores c on c.id = v.colaborador_id where u.email = ${q(pedro.email)}`);
    await expect.poll(vinculos).toBe([`emp-0001:colaborador`, `${ids.dunker}:ti_suporte`, `${ids.onkos}:compras`].sort().join(','));

    // Pedro entra: na principal é colaborador comum
    const p = await sessao(browser, loginDe(pedro));
    await expect(await mostrarItem(p.page, 'Meus chamados', 'Minha área')).toBeVisible();
    await expandirMenu(p.page);
    await expect(menu(p.page).getByRole('button', { name: 'Equipamentos', exact: true })).toHaveCount(0);
    await p.page.getByRole('button', { name: 'Trocar de empresa' }).click();
    for (const nome of ['Demo Ltda', DUNKER, ONKOS]) await expect(p.page.getByRole('menuitemradio', { name: new RegExp(nome) })).toBeVisible();
    await expect(p.page.getByRole('menuitemradio', { name: /Filial Norte/ })).toHaveCount(0);
    await p.page.keyboard.press('Escape');
    // Dunker: Suporte da T.I. (equipamentos e chamados, sem Pessoas e acessos), só dados da Dunker
    await trocarNaTela(p.page, DUNKER);
    await mostrarItem(p.page, 'Equipamentos', 'Inventário');
    await expandirMenu(p.page);
    await expect(menu(p.page).getByRole('button', { name: 'Pessoas e acessos', exact: true })).toHaveCount(0);
    await abrirMenu(p.page, 'Equipamentos', 'Inventário');
    await expect(p.page.getByText(TAG_DNK).first()).toBeVisible({ timeout: 30_000 });
    await expect(p.page.getByText(TAG_ONK)).toHaveCount(0);
    await expect(p.page.getByText('E2E-NB-001')).toHaveCount(0);
    // Onkos: Compras (pedidos de compra, sem equipamentos)
    await trocarNaTela(p.page, ONKOS);
    await expect(await mostrarItem(p.page, /^Pedidos de compra/)).toBeVisible();
    await expandirMenu(p.page);
    await expect(menu(p.page).getByRole('button', { name: 'Equipamentos', exact: true })).toHaveCount(0);
    await p.ctx.close();

    // Banco: as mesmas fronteiras
    const bp = await clienteCom(pedro.email);
    expect(await empresasDe(bp)).toEqual(['emp-0001', ids.dunker, ids.onkos].sort());
    expect((await bp.rpc('trocar_empresa', { p_empresa: 'emp-0002' })).error?.message ?? '', 'sem acesso à Filial Norte').toMatch(/não tem acesso/);
    expect((await bp.rpc('trocar_empresa', { p_empresa: ids.dunker })).error).toBeNull();
    for (const t of ['ativos', 'chamados', 'colaboradores']) expect(await empresasLidas(bp, t), `${t} na Dunker`).toEqual([ids.dunker]);
    expect((await bp.from('ativos').select('tag').eq('tag', TAG_DNK)).data ?? []).toHaveLength(1);
    expect((await bp.rpc('trocar_empresa', { p_empresa: ids.onkos })).error).toBeNull();
    expect(await empresasLidas(bp, 'pedidos_compra'), 'Compras na Onkos lê só pedidos da Onkos').toEqual([ids.onkos]);
    expect((await bp.from('pedidos_compra').select('id').eq('titulo', PEDIDO_DNK)).data ?? []).toHaveLength(0);
    for (const t of ['ativos', 'chamados', 'colaboradores']) expect((await empresasLidas(bp, t)).filter((e) => e !== ids.onkos), `${t}: nada de fora da Onkos`).toEqual([]);
    // Pedro não se dá mais acesso nem cria empresa
    expect((await bp.rpc('conceder_acesso', { p_colaborador: pedro.id, p_empresa: ids.dunker, p_papel: 'ti_admin' })).error, 'Pedro não se promove').not.toBeNull();
    expect((await bp.rpc('criar_empresa', { p_nome: `Invasora ${marca}` })).error?.message ?? '').toMatch(/Só o administrador da conta/);
    expect(psql(`select count(*) from public.empresas where nome = 'Invasora ${marca}'`)).toBe('0');
    await bp.rpc('trocar_empresa', { p_empresa: 'emp-0001' });
  });

  test('tirar a permissão tira o acesso, mesmo com a sessão aberta naquela empresa', async ({ page, browser }) => {
    test.setTimeout(180_000);
    // Pedro está com a sessão na Dunker
    const bp = await clienteCom(pedro.email);
    expect((await bp.rpc('trocar_empresa', { p_empresa: ids.dunker })).error).toBeNull();
    const p = await sessao(browser, loginDe(pedro));
    await expect(await mostrarItem(p.page, 'Equipamentos', 'Inventário')).toBeVisible();

    await entrar(page, 'admin');
    await abrirMenu(page, 'Colaboradores', 'Pessoas');
    await page.getByPlaceholder(/Buscar por nome, matrícula/).fill(pedro.nome);
    await page.getByText(pedro.nome).filter({ visible: true }).first().click();
    await page.getByLabel(`Permissão de ${pedro.nome} em ${DUNKER}`).selectOption('');
    await page.getByRole('button', { name: 'Salvar permissões' }).click();
    await expect(page.getByRole('button', { name: 'Salvar permissões' })).toHaveCount(0, { timeout: 15_000 });
    await expect
      .poll(() => psql(`select count(*) from public.vinculos v join auth.users u on u.id = v.auth_user_id where u.email = ${q(pedro.email)} and v.empresa_id = '${ids.dunker}'`))
      .toBe('0');

    // Banco: sem a Dunker; o que ele lê agora não é da Dunker
    expect(await empresasDe(bp)).toEqual(['emp-0001', ids.onkos].sort());
    expect((await bp.rpc('trocar_empresa', { p_empresa: ids.dunker })).error?.message ?? '').toMatch(/não tem acesso/);
    for (const t of ['ativos', 'chamados', 'colaboradores', 'pedidos_compra']) expect(await empresasLidas(bp, t), `${t} sem a Dunker`).not.toContain(ids.dunker);
    // Tela: ao recarregar ele não está mais na Dunker
    await p.page.reload();
    await expect(await mostrarItem(p.page, 'Meus chamados', 'Minha área')).toBeVisible();
    await expandirMenu(p.page);
    await expect(menu(p.page).getByRole('button', { name: 'Equipamentos', exact: true })).toHaveCount(0);
    await p.page.getByRole('button', { name: 'Trocar de empresa' }).click();
    await expect(p.page.getByRole('menuitemradio', { name: new RegExp(DUNKER) })).toHaveCount(0);
    await p.ctx.close();
  });

  test('isolamento no banco: responsável, Marta multiempresa e Eduardo externo', async ({ page }) => {
    // Ana tem acesso às gerenciadas, mas na Demo só lê a Demo
    const ba = await clienteDe('admin');
    expect((await ba.rpc('trocar_empresa', { p_empresa: 'emp-0001' })).error).toBeNull();
    for (const t of ['ativos', 'chamados', 'colaboradores', 'pedidos_compra']) expect((await empresasLidas(ba, t)).filter((e) => e !== 'emp-0001'), `admin na Demo: ${t}`).toEqual([]);
    expect((await ba.from('ativos').select('id').eq('tag', TAG_DNK)).data ?? []).toHaveLength(0);
    const { data: mexeu } = await ba.from('ativos').update({ nome: 'invadido' }).eq('tag', TAG_DNK).select('id');
    expect(mexeu ?? [], 'não altera equipamento de outra empresa').toHaveLength(0);
    await ba.from('ativos').insert({
      id: `ast-invasor-${marca}`, tag: `INV-${marca}`, nome: 'x', categoria: 'hardware', marca: 'x', modelo: 'x', serial_number: `INV${marca}`,
      status: 'disponivel', localizacao_fisica: 'x', empresa_id: ids.onkos,
    });
    expect(psql(`select count(*) from public.ativos where tag = 'INV-${marca}' and empresa_id <> 'emp-0001'`), 'não grava em outra empresa').toBe('0');
    expect(psql(`select nome from public.ativos where tag = ${q(TAG_DNK)}`)).toBe('Notebook exclusivo da Dunker');
    psql(`delete from public.ativos where tag = 'INV-${marca}';`);

    // Marta: Suporte na Demo e Admin na Filial Norte; cada troca muda os dados lidos
    const bm = await clienteDe('multi');
    expect(await empresasDe(bm)).toEqual(['emp-0001', 'emp-0002']);
    expect((await bm.rpc('trocar_empresa', { p_empresa: 'emp-0001' })).error).toBeNull();
    for (const t of ['ativos', 'chamados', 'colaboradores']) expect((await empresasLidas(bm, t)).filter((e) => e !== 'emp-0001'), `Marta na Demo: ${t}`).toEqual([]);
    expect((await bm.rpc('trocar_empresa', { p_empresa: 'emp-0002' })).error).toBeNull();
    for (const t of ['ativos', 'colaboradores']) expect(await empresasLidas(bm, t), `Marta na Filial Norte: ${t}`).toEqual(['emp-0002']);
    expect((await bm.from('ativos').select('id').eq('id', 'ast-norte-1')).data ?? []).toHaveLength(1);
    expect((await bm.rpc('trocar_empresa', { p_empresa: ids.dunker })).error?.message ?? '', 'Marta não entra na Dunker').toMatch(/não tem acesso/);
    await bm.rpc('trocar_empresa', { p_empresa: 'emp-0001' });

    // Eduardo (externo): uma empresa só, sem seletor e sem dados de outra empresa
    const be = await clienteDe('externo');
    expect(await empresasDe(be)).toEqual(['emp-0001']);
    for (const t of ['ativos', 'pedidos_compra', 'faturas']) expect(await empresasLidas(be, t), `externo: ${t}`).toEqual([]);
    for (const t of ['chamados', 'colaboradores']) expect((await empresasLidas(be, t)).filter((e) => e !== 'emp-0001'), `externo: ${t}`).toEqual([]);
    expect((await be.rpc('trocar_empresa', { p_empresa: ids.onkos })).error).not.toBeNull();
    await entrar(page, 'externo');
    await expect(await mostrarItem(page, 'Meus chamados', 'Minha área')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Trocar de empresa' })).toHaveCount(0);
  });

  test('regras do dono: a admin da gerenciada não toma o poder e o responsável é só da principal', async () => {
    const bd = await clienteCom(dora.email);
    expect(await empresasDe(bd)).toEqual([ids.dunker]);
    for (const t of ['ativos', 'chamados', 'colaboradores']) expect(await empresasLidas(bd, t), `Dora: ${t}`).toEqual([ids.dunker]);
    expect((await bd.rpc('criar_empresa', { p_nome: `Da Dora ${marca}` })).error?.message ?? '').toMatch(/Só o administrador da conta/);
    expect((await bd.rpc('conceder_acesso', { p_colaborador: dora.id, p_empresa: ids.onkos, p_papel: 'ti_admin' })).error, 'Dora não entra na Onkos').not.toBeNull();
    expect((await bd.rpc('definir_admin_conta', { p_colaborador: dora.id, p_admin: true })).error, 'Dora não vira responsável').not.toBeNull();
    // O perfil da Ana dentro da Dunker não é mexido pela Dora (papel, desligamento, acesso)
    const perfilAna = psql(`select colaborador_id from public.vinculos where auth_user_id = '${usuarios.admin.uid}' and empresa_id = '${ids.dunker}'`);
    expect(perfilAna).not.toBe('');
    await bd.from('colaboradores').update({ role: 'colaborador' }).eq('id', perfilAna);
    await bd.from('colaboradores').update({ status: 'desligado' }).eq('id', perfilAna);
    expect((await bd.rpc('remover_acesso', { p_colaborador: perfilAna, p_empresa: ids.dunker })).error, 'Dora não tira o acesso da Ana').not.toBeNull();
    expect(psql(`select role || '|' || status from public.colaboradores where id = ${q(perfilAna)}`), 'perfil da Ana intacto na Dunker').toBe('ti_admin|ativo');
    expect(psql(`select count(*) from public.vinculos where auth_user_id = '${usuarios.admin.uid}' and empresa_id = '${ids.dunker}'`)).toBe('1');

    // Nem a Ana nem a plataforma tornam a Dora responsável (ela não é da principal)
    const ba = await clienteDe('admin');
    expect((await ba.rpc('trocar_empresa', { p_empresa: ids.dunker })).error).toBeNull();
    expect((await ba.rpc('definir_admin_conta', { p_colaborador: dora.id, p_admin: true })).error?.message ?? '').toMatch(/empresa principal/);
    expect((await ba.rpc('definir_situacao_empresa', { p_empresa: 'emp-0001', p_ativa: false })).error?.message ?? '', 'a principal não se desativa').toMatch(/principal não se desativa/);
    expect((await ba.rpc('trocar_empresa', { p_empresa: 'emp-0001' })).error).toBeNull();
    const bpl = await clienteDe('plataforma');
    expect((await bpl.rpc('plataforma_definir_admin_conta', { p_colaborador: dora.id, p_admin: true })).error?.message ?? '').toMatch(/empresa principal/);
    expect(psql(`select count(*) from public.conta_admins a join auth.users u on u.id = a.auth_user_id where u.email = ${q(dora.email)}`)).toBe('0');
    expect(psql(`select situacao from public.empresas where id = 'emp-0001'`)).toBe('ativa');
  });

  test('desativar a Onkos: ninguém entra, os dados ficam; reativar devolve o acesso', async ({ browser }) => {
    test.setTimeout(150_000);
    // Mesma função do botão "Desativar" de Minha conta › Empresas (o botão é testado no próximo teste)
    const ba = await clienteDe('admin');
    expect((await ba.rpc('trocar_empresa', { p_empresa: 'emp-0001' })).error).toBeNull();
    expect((await ba.rpc('definir_situacao_empresa', { p_empresa: ids.onkos, p_ativa: false })).error).toBeNull();

    const bp = await clienteCom(pedro.email);
    expect(await empresasDe(bp), 'Onkos sai do seletor do Pedro').toEqual(['emp-0001']);
    expect((await bp.rpc('trocar_empresa', { p_empresa: ids.onkos })).error?.message ?? '').toMatch(/não tem acesso/);
    expect(psql(`select count(*) from public.ativos where empresa_id = '${ids.onkos}'`), 'os dados da Onkos ficam guardados').toBe('1');
    expect(psql(`select count(*) from public.pedidos_compra where empresa_id = '${ids.onkos}'`)).toBe('1');
    // Na tela do Pedro a Onkos some do seletor
    const p = await sessao(browser, loginDe(pedro));
    await expect(await mostrarItem(p.page, 'Meus chamados', 'Minha área')).toBeVisible();
    await expect(p.page.getByRole('button', { name: 'Trocar de empresa' })).toHaveCount(0);
    await p.ctx.close();

    expect((await ba.rpc('definir_situacao_empresa', { p_empresa: ids.onkos, p_ativa: true })).error).toBeNull();
    expect(await empresasDe(bp), 'acesso do Pedro volta com a reativação').toEqual(['emp-0001', ids.onkos].sort());
  });

  // Achado 21/12 (corrigido neste PR): em 1280×720 a coluna Ações de Minha conta › Empresas ficava
  // cortada (overflow: clip) e o botão Desativar não era clicável.
  test('tela: Desativar e Reativar em Minha conta › Empresas ficam acessíveis em 1280×720', async ({ page }) => {
    await entrar(page, 'admin');
    await abrirMenu(page, 'Minha conta', 'Administração');
    await page.getByRole('tab', { name: 'Empresas', exact: true }).click();
    // Avisos (canto inferior direito) podem cobrir a última linha: a pessoa fecha e segue
    await page.waitForTimeout(1_500);
    while (await page.getByRole('button', { name: 'Fechar aviso' }).count()) await page.getByRole('button', { name: 'Fechar aviso' }).first().click();
    await page.getByTitle(`Desativar ${ONKOS}`).click({ timeout: 5_000 });
    await page.getByRole('alertdialog').getByRole('button', { name: 'Desativar', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: `${ONKOS} desativada.` })).toBeVisible({ timeout: 15_000 });
    await page.getByTitle(`Reativar ${ONKOS}`).click({ timeout: 5_000 });
    await expect(page.getByRole('status').filter({ hasText: `${ONKOS} reativada.` })).toBeVisible({ timeout: 15_000 });
  });

  test('plataforma separa a Dunker em conta própria: a empresa leva os dados e a conta antiga perde o acesso', async ({ page }) => {
    test.setTimeout(150_000);
    await entrar(page, 'plataforma');
    await page.getByRole('tab', { name: /Contas/ }).click();
    await page.getByText('Conta Demo').first().click();
    const ficha = page.getByRole('dialog', { name: /Conta Demo/ });
    await ficha.getByRole('tab', { name: /^Empresas/ }).click();
    const linha = ficha.locator('div').filter({ has: page.getByText(DUNKER, { exact: true }) }).filter({ has: page.getByRole('button', { name: 'Mais ações' }) }).last();
    await linha.getByRole('button', { name: 'Mais ações' }).click();
    await page.getByRole('menuitem', { name: 'Separar em conta própria' }).click();
    const dlg = page.getByRole('alertdialog');
    await dlg.locator('#dialogo-texto').fill('Saiu do contrato da MSP e vira cliente direto');
    await dlg.getByRole('button', { name: 'Separar empresa' }).click();
    await expect.poll(() => psql(`select conta_id <> 'conta-0001' and principal from public.empresas where id = '${ids.dunker}'`), { timeout: 20_000 }).toBe('t');

    const novaConta = psql(`select conta_id from public.empresas where id = '${ids.dunker}'`);
    // A empresa leva os dados
    expect(psql(`select count(*) from public.ativos where empresa_id = '${ids.dunker}'`)).toBe('1');
    expect(psql(`select count(*) from public.chamados where empresa_id = '${ids.dunker}'`)).toBe('1');
    expect(psql(`select count(*) from public.colaboradores where id in (${q(dora.id)}, ${q(fabio.id)}) and empresa_id = '${ids.dunker}'`)).toBe('2');
    // A conta antiga perde o acesso; a admin da Dunker vira responsável da conta nova
    expect(psql(`select count(*) from public.vinculos where auth_user_id = '${usuarios.admin.uid}' and empresa_id = '${ids.dunker}'`)).toBe('0');
    expect(psql(`select count(*) from public.conta_admins a join auth.users u on u.id = a.auth_user_id where u.email = ${q(dora.email)} and a.conta_id = ${q(novaConta)}`)).toBe('1');
    const ba = await clienteDe('admin');
    expect((await ba.rpc('trocar_empresa', { p_empresa: ids.dunker })).error?.message ?? '').toMatch(/não tem acesso/);
    expect((await ba.from('ativos').select('id').eq('tag', TAG_DNK)).data ?? []).toHaveLength(0);
    const bd = await clienteCom(dora.email);
    expect(await empresasDe(bd)).toEqual([ids.dunker]);
    expect((await bd.from('ativos').select('tag').eq('tag', TAG_DNK)).data ?? []).toHaveLength(1);
    expect((await bd.rpc('trocar_empresa', { p_empresa: 'emp-0001' })).error, 'a Dunker não entra na antiga MSP').not.toBeNull();
    // Nenhuma outra conta toma o poder: nem a plataforma põe a Ana (da conta antiga) como admin da Dunker
    const bpl = await clienteDe('plataforma');
    expect((await bpl.rpc('plataforma_assumir_empresa', { p_empresa: ids.dunker, p_colaborador: 'e2e-admin' })).error?.message ?? '').toMatch(/não encontrada nesta conta/);
    expect(psql(`select count(*) from public.vinculos where auth_user_id = '${usuarios.admin.uid}' and empresa_id = '${ids.dunker}'`)).toBe('0');
  });

  test('plataforma vê contas e planos mas não entra nos dados; usuário comum não usa o painel', async ({ page }) => {
    await entrar(page, 'plataforma');
    await expect(page.getByRole('tab', { name: /Contas/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Planos/ })).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Trocar de empresa' })).toHaveCount(0);
    const bpl = await clienteDe('plataforma');
    for (const t of ['ativos', 'chamados', 'colaboradores', 'pedidos_compra', 'faturas']) expect(await empresasLidas(bpl, t), `plataforma não lê ${t}`).toEqual([]);
    expect(await empresasDe(bpl)).toEqual([]);
    expect((await bpl.rpc('trocar_empresa', { p_empresa: 'emp-0001' })).error, 'plataforma não entra numa empresa').not.toBeNull();
    const { data: contas, error } = await bpl.rpc('plataforma_contas');
    expect(error).toBeNull();
    expect(JSON.stringify(contas)).toContain('conta-0001');

    for (const perfil of ['admin', 'colaborador'] as const) {
      const b = await clienteDe(perfil);
      expect((await b.rpc('plataforma_contas')).error, `${perfil} não lê o painel`).not.toBeNull();
      expect((await b.rpc('plataforma_separar_empresa', { p_empresa: ids.onkos })).error, `${perfil} não separa empresa`).not.toBeNull();
      expect((await b.rpc('plataforma_definir_situacao_empresa', { p_empresa: ids.onkos, p_ativa: false })).error).not.toBeNull();
    }
    expect(psql(`select conta_id || '|' || situacao from public.empresas where id = '${ids.onkos}'`)).toBe('conta-0001|ativa');
  });
});
