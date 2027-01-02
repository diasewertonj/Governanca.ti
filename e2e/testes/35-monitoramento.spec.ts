// Monitoramento de ponta a ponta, só no banco LOCAL: as máquinas e os alertas são inseridos direto
// nas tabelas (como o teste 18 faz), sem o servidor MeshCentral nem os contêineres do conector.
// Fluxo: máquina nova aparece → vincula → troca → silencia/reativa → desvincula → alerta aberto e
// fechado (suporte) → arquiva e desarquiva → passa a ficha para outra máquina → exporta Excel/CSV →
// configurações (só o administrador) → colaborador não vê o menu nem lê as máquinas.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { abrirMenu, ambiente, clienteDe, entrar, expandirMenu, menu, type Perfil } from '../apoio/comum';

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

const admin = () => clienteDe('admin');
const lerDisp = async (id: string) => (await (await admin()).from('monitor_dispositivos').select('*').eq('id', id).single()).data!;

// Equipamentos e máquinas de teste (só deste arquivo)
const ativo1 = `ast-m1-${marca}`;
const tag1 = `E2E-M1-${marca}`;
const ativo2 = `ast-m2-${marca}`;
const tag2 = `E2E-M2-${marca}`;
const ativo3 = `ast-m3-${marca}`;
const tag3 = `E2E-M3-${marca}`;
const nome1 = `PC-NOVO-${marca}`; // máquina nova, sem ficha
const nome2 = `PC-ARQ-${marca}`; // órfã offline: alerta, arquivar
const nomeDup = `PC-DUP-${marca}`; // duas máquinas com o mesmo nome: passar a ficha
const disp1 = `disp-m1-${marca}`;
const disp2 = `disp-m2-${marca}`;
const disp4 = `disp-m4-${marca}`; // a máquina que recebe a ficha
const disp5 = `disp-m5-${marca}`; // a que tem a ficha hoje
const alerta2 = `al-m2-${marca}`;
const tituloAlerta2 = `Máquina offline sem ficha ${marca}`;
const alerta4 = `al-m4-${marca}`;

test.describe.serial('monitoramento: máquina nova, vínculo, silêncio, alertas, arquivar, ficha e exportação', () => {
  test.beforeAll(() => {
    psql(`insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, empresa_id) values
          ('${ativo1}', '${tag1}', 'Desktop Comercial', 'hardware', 'Dell', 'OptiPlex 3000', 'SM1${marca}', 'em_uso', 'Comercial', 'emp-0001'),
          ('${ativo2}', '${tag2}', 'Notebook Reserva', 'hardware', 'Dell', 'Latitude 3440', 'SM2${marca}', 'em_uso', 'Sala da T.I.', 'emp-0001'),
          ('${ativo3}', '${tag3}', 'Desktop Antigo', 'hardware', 'Dell', 'OptiPlex 7010', 'SM3${marca}', 'em_uso', 'Financeiro', 'emp-0001');
        insert into public.monitor_dispositivos (id, empresa_id, node_id, nome, hostname, ativo_id, online, offline_desde, ultimo_contato) values
          ('${disp1}', 'emp-0001', 'node//m1${marca}', '${nome1}', 'pc-novo-${marca}', null, true, null, now()),
          ('${disp2}', 'emp-0001', 'node//m2${marca}', '${nome2}', 'pc-arq-${marca}', null, false, now() - interval '1 day', now() - interval '1 day'),
          ('${disp4}', 'emp-0001', 'node//m4${marca}', '${nomeDup}', 'pc-dup-${marca}', null, true, null, now()),
          ('${disp5}', 'emp-0001', 'node//m5${marca}', '${nomeDup}', 'pc-dup-${marca}', '${ativo3}', false, now() - interval '3 hours', now() - interval '3 hours');
        insert into public.monitor_alertas (id, empresa_id, dispositivo_id, tipo, gravidade, status, titulo, detalhe) values
          ('${alerta2}', 'emp-0001', '${disp2}', 'offline', 'critico', 'aberto', '${tituloAlerta2}', 'Sem resposta há 1 dia'),
          ('${alerta4}', 'emp-0001', '${disp4}', 'nome_repetido', 'atencao', 'aberto', 'Nome repetido: ${nomeDup}', 'Duas máquinas com o mesmo nome no monitoramento');`);
  });

  const abrirTela = async (p: Page) => {
    await abrirMenu(p, /^Monitoramento\b/, 'Atendimento');
    await expect(p.getByRole('heading', { name: 'Monitoramento', exact: true }).first()).toBeVisible({ timeout: 20_000 });
  };
  const filtro = (p: Page, rotulo: RegExp) => p.getByRole('group', { name: 'Filtrar máquinas' }).getByRole('button', { name: rotulo });
  const linha = (p: Page, nome: string) => p.getByRole('row').filter({ hasText: nome });
  const ficha = (p: Page, nome: string) => p.getByRole('dialog').filter({ hasText: nome }).last();
  async function abrirFicha(p: Page, nome: string): Promise<Locator> {
    await linha(p, nome).first().getByRole('button', { name: 'Abrir ficha', exact: true }).click();
    const f = ficha(p, nome);
    await expect(f).toBeVisible();
    return f;
  }
  async function confirmarNaJanela(p: Page, rotulo: string) {
    await p.getByRole('alertdialog').getByRole('button', { name: rotulo, exact: true }).click();
  }

  test('1. administradora: máquina nova aparece em "Sem ficha" e é vinculada a um equipamento', async ({ browser }) => {
    test.setTimeout(150_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirTela(p);
    await filtro(p, /^Sem ficha/).click();
    await expect(linha(p, nome1)).toBeVisible();
    const f = await abrirFicha(p, nome1);
    await expect(f.getByText('Sem ficha no Nexus')).toBeVisible();
    await f.getByLabel(`Vincular a um existente para ${nome1}`).selectOption({ label: `${tag1} · Desktop Comercial` });
    await f.getByRole('button', { name: 'Vincular', exact: true }).click();
    await expect.poll(async () => (await lerDisp(disp1)).ativo_id, 'vínculo gravado no banco').toBe(ativo1);
    await expect(f.getByRole('button', { name: 'Abrir ficha completa' })).toBeVisible();
    await adm.ctx.close();
  });

  test('2. administradora: troca o equipamento, silencia e tira o silêncio, desvincula', async ({ browser }) => {
    test.setTimeout(150_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirTela(p);
    const f = await abrirFicha(p, nome1);
    // Trocar para outro equipamento (pede confirmação)
    await f.getByRole('button', { name: 'Trocar equipamento' }).click();
    await f.getByLabel(`Novo equipamento para ${nome1}`).selectOption({ label: `${tag2} · Notebook Reserva` });
    await f.getByRole('button', { name: 'Trocar', exact: true }).click();
    await confirmarNaJanela(p, 'Trocar');
    await expect.poll(async () => (await lerDisp(disp1)).ativo_id, 'troca gravada').toBe(ativo2);

    // Silenciar por 1 dia (padrão) e tirar o silêncio
    await f.getByRole('button', { name: 'Silenciar', exact: true }).click();
    const janela = p.getByRole('dialog').filter({ has: p.getByRole('radiogroup', { name: 'Por quanto tempo' }) });
    await expect(janela).toBeVisible();
    await janela.getByRole('button', { name: 'Silenciar', exact: true }).click();
    await expect(f.getByText(/^Silenciado até/)).toBeVisible();
    await expect.poll(async () => (await (await admin()).from('monitor_silencios').select('id').eq('dispositivo_id', disp1)).data?.length ?? 0).toBeGreaterThan(0);
    await f.getByRole('button', { name: 'Reativar alertas' }).click();
    await expect(f.getByText(/^Silenciado até/)).toHaveCount(0);
    await expect(f.getByRole('button', { name: 'Silenciar', exact: true })).toBeVisible();

    // Desvincular (pede confirmação): a máquina volta a ficar sem ficha
    await f.getByRole('button', { name: 'Desvincular' }).click();
    await confirmarNaJanela(p, 'Desvincular');
    await expect.poll(async () => (await lerDisp(disp1)).ativo_id, 'desvínculo gravado').toBeNull();
    await adm.ctx.close();
  });

  test('3. suporte: vê o alerta aberto, fecha o alerta e não vê o botão de configurar', async ({ browser }) => {
    test.setTimeout(150_000);
    const sup = await sessao(browser, 'suporte');
    const p = sup.page;
    await abrirTela(p);
    await expect(p.getByRole('button', { name: 'Configurar o monitoramento' })).toHaveCount(0);
    await p.getByRole('tab', { name: /^Alertas/ }).click();
    const item = p.getByRole('list', { name: 'Alertas' }).getByRole('button').filter({ hasText: nome2 });
    await expect(item).toBeVisible();
    await item.click();
    const detalhe = p.getByRole('complementary', { name: `Detalhe do alerta ${tituloAlerta2}` });
    await expect(detalhe.getByRole('heading', { name: tituloAlerta2 })).toBeVisible();
    await detalhe.getByRole('button', { name: 'Fechar', exact: true }).click();
    await confirmarNaJanela(p, 'Fechar');
    await expect.poll(async () => (await (await admin()).from('monitor_alertas').select('status').eq('id', alerta2).single()).data?.status, 'alerta fechado no banco').toBe('fechado');
    await expect(p.getByRole('list', { name: 'Alertas' }).getByRole('button').filter({ hasText: nome2 })).toHaveCount(0);
    await sup.ctx.close();
  });

  test('4. administradora: arquiva a máquina órfã e desarquiva pela lista "Arquivados"', async ({ browser }) => {
    test.setTimeout(150_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirTela(p);
    const f = await abrirFicha(p, nome2);
    await f.getByRole('button', { name: 'Arquivar registro' }).click();
    await confirmarNaJanela(p, 'Arquivar');
    await expect.poll(async () => (await lerDisp(disp2)).arquivado_em, 'arquivado no banco').not.toBeNull();
    await expect(f.getByText(/^Arquivado em/)).toBeVisible();
    await f.getByLabel('Fechar', { exact: true }).click();
    await filtro(p, /^Arquivados/).click();
    await expect(linha(p, nome2)).toBeVisible();
    const f2 = await abrirFicha(p, nome2);
    await f2.getByRole('button', { name: 'Desarquivar registro' }).click();
    await confirmarNaJanela(p, 'Desarquivar');
    await expect.poll(async () => (await lerDisp(disp2)).arquivado_em, 'desarquivado no banco').toBeNull();
    await adm.ctx.close();
  });

  test('5. administradora: passa a ficha da máquina com nome repetido para a outra', async ({ browser }) => {
    test.setTimeout(150_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirTela(p);
    await filtro(p, /^Sem ficha/).click();
    const f = await abrirFicha(p, nomeDup);
    await f.getByRole('button', { name: 'Passar a ficha para esta máquina' }).click();
    await confirmarNaJanela(p, 'Passar a ficha');
    await expect.poll(async () => (await lerDisp(disp4)).ativo_id, 'ficha passou para a máquina nova').toBe(ativo3);
    expect((await lerDisp(disp5)).ativo_id, 'a outra máquina ficou sem ficha').toBeNull();
    await adm.ctx.close();
  });

  test('6. exportação: Excel e CSV da lista trazem as máquinas', async ({ browser }) => {
    test.setTimeout(150_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirTela(p);
    await p.getByRole('button', { name: 'Exportar', exact: true }).click();
    const [excel] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Excel', exact: true }).click()]);
    expect(excel.suggestedFilename()).toMatch(/^maquinas-.*\.xls$/);
    const textoExcel = fs.readFileSync((await excel.path())!, 'utf8');
    expect(textoExcel, 'Excel traz a máquina nova').toContain(nome1);
    expect(textoExcel, 'Excel traz a máquina com a ficha passada').toContain(nomeDup);
    expect(textoExcel).toContain(tag3);

    await p.getByRole('button', { name: 'Exportar', exact: true }).click();
    const [csv] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'CSV', exact: true }).click()]);
    expect(csv.suggestedFilename()).toMatch(/^maquinas-.*\.csv$/);
    const textoCsv = fs.readFileSync((await csv.path())!, 'utf8');
    expect(textoCsv, 'CSV traz a máquina nova').toContain(nome1);
    expect(textoCsv).toContain(tag3);
    await adm.ctx.close();
  });

  test('7. administradora: abre as configurações do monitoramento', async ({ browser }) => {
    test.setTimeout(120_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirTela(p);
    await p.getByRole('button', { name: 'Configurar o monitoramento' }).click();
    const janela = p.getByRole('dialog', { name: 'Configurar o monitoramento' });
    await expect(janela).toBeVisible();
    await janela.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(janela).toBeHidden();
    await adm.ctx.close();
  });

  test('8. perfis: suporte vê as máquinas; colaborador não vê o menu nem lê as máquinas', async ({ browser }) => {
    test.setTimeout(150_000);
    const sup = await sessao(browser, 'suporte');
    await abrirTela(sup.page);
    await expect(linha(sup.page, nome1)).toBeVisible();
    await sup.ctx.close();
    expect((await (await clienteDe('suporte')).from('monitor_dispositivos').select('id').eq('id', disp1)).data ?? []).toHaveLength(1);

    const colab = await sessao(browser, 'colaborador');
    await expandirMenu(colab.page);
    await expect(menu(colab.page).getByRole('button', { name: /^Monitoramento\b/ })).toHaveCount(0);
    await colab.ctx.close();
    const banco = await clienteDe('colaborador');
    expect((await banco.from('monitor_dispositivos').select('id').eq('id', disp1)).data ?? [], 'colaborador não lê as máquinas').toHaveLength(0);
    expect((await banco.from('monitor_alertas').select('id').eq('id', alerta4)).data ?? [], 'colaborador não lê os alertas').toHaveLength(0);
  });
});
