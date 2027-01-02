// Importação de licenças e equipamentos, monitoramento (PDF, filtros, silenciar alerta, configurações)
// e projeção de custos, pela tela, conferindo o banco LOCAL. O que o teste cria tem sufixo único
// (SUFIXO) e é removido no fim quando o banco deixa. Não altera dados de outros testes.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrirMenu, ambiente, clienteDe, entrar, type Perfil } from '../apoio/comum';

const marca = Date.now();
const SUFIXO = String(marca).slice(-7);
/** Ano atual e o seguinte, no fuso do sistema (America/Sao_Paulo) */
const ANO = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date()));
const PROXIMO = ANO + 1;

const licMsBoa = `Ferramenta MS E2E ${SUFIXO}`;
const licMsSemData = `Sem Renovação E2E ${SUFIXO}`;
const licMsCancelada = `Cancelada E2E ${SUFIXO}`;
const licGoogle = `Google Workspace E2E ${SUFIXO}`;
const serieEq1 = `E40-NB-${SUFIXO}`;
const serieEq2 = `E40-MN-${SUFIXO}`;
const serieEq3 = `E40-TV-${SUFIXO}`;
const licProjId = `lic-e40-proj-${SUFIXO}`;
const licProjNome = `Licença projeção E40 ${SUFIXO}`;

/** Valor em reais de um texto como "R$ 1.050,00" (ou "1.050,00") */
const reaisDoTexto = (s: string) => Number(s.replace(/[^\d,]/g, '').replace(',', '.'));

/** SQL direto no banco LOCAL, só para máquinas e alertas (que na vida real vêm do conector), como no teste 35 */
const container = (ambiente as unknown as { container: string }).container;
const psql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-q', '-tA', '-c', 'set session_replication_role = replica; ' + sql], { encoding: 'utf8' }).trim();
const pcLigado = `PC-ON-E40-${SUFIXO}`;
const pcDesligado = `PC-OFF-E40-${SUFIXO}`;
const alertaId = `al-e40-${SUFIXO}`;
const tituloAlerta = `Máquina offline E40 ${SUFIXO}`;
const limparMonitor = `delete from public.monitor_silencios where dispositivo_id like 'disp-e40-%-${SUFIXO}';
  delete from public.monitor_eventos where dispositivo_id like 'disp-e40-%-${SUFIXO}';
  delete from public.monitor_alertas where dispositivo_id like 'disp-e40-%-${SUFIXO}';
  delete from public.monitor_dispositivos where id like 'disp-e40-%-${SUFIXO}';`;

async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

/** Linhas do CSV baixado (separador ;), sem a marca de acentos */
function lerCsv(caminho: string): string[][] {
  const texto = fs.readFileSync(caminho, 'utf8').replace(/^\uFEFF/, '');
  return texto
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .map((l) => l.split(';'));
}

// Colunas que o importador de equipamentos espera (COLUNAS_EQUIPAMENTOS em src/utils/importacao.ts)
const COLUNAS_ESPERADAS_EQUIPAMENTO = [
  'patrimonio', 'tipo', 'categoria', 'marca', 'modelo', 'numero_serie', 'nome', 'setor_codigo', 'responsavel_email', 'local',
  'uso_geral', 'valor_compra', 'data_aquisicao', 'data_garantia', 'fornecedor', 'numero_nf', 'sistema_operacional', 'observacoes',
];

const abrirTelaMonitor = async (p: Page) => {
  await abrirMenu(p, /^Monitoramento\b/, 'Atendimento');
  await expect(p.getByRole('heading', { name: 'Monitoramento', exact: true }).first()).toBeVisible({ timeout: 20_000 });
};
const filtroMaquina = (p: Page, rotulo: RegExp) => p.getByRole('group', { name: 'Filtrar máquinas' }).getByRole('button', { name: rotulo });

test.describe('importação, monitoramento e projeção', () => {
  test.afterAll(async () => {
    const banco = await clienteDe('admin').catch(() => null);
    if (!banco) return;
    // Limpeza só dos registros deste arquivo (padrões de nome únicos). Antes de cada pai, apaga os
    // dependentes criados por ele (faturas geradas pela licença; histórico de custódia do equipamento).
    const erros: string[] = [];
    const padroesLicenca = ['Ferramenta MS E2E %', 'Sem Renovação E2E %', 'Cancelada E2E %', 'Google Workspace E2E %', 'Licença projeção E40 %'];
    for (const padrao of padroesLicenca) {
      const { data } = await banco.from('licencas_software').select('id').like('nome', padrao);
      for (const { id } of data ?? []) {
        const f = await banco.from('faturas').delete().eq('licenca_id', id);
        if (f.error) erros.push(`faturas ${id}: ${f.error.message}`);
        const l = await banco.from('licencas_software').delete().eq('id', id);
        if (l.error) erros.push(`licença ${id}: ${l.error.message}`);
      }
    }
    const { data: equipamentos } = await banco.from('ativos').select('id').like('serial_number', 'E40-%');
    for (const { id } of equipamentos ?? []) {
      const h = await banco.from('historico_custodia').delete().eq('ativo_id', id);
      if (h.error) erros.push(`historico ${id}: ${h.error.message}`);
      const a = await banco.from('ativos').delete().eq('id', id);
      if (a.error) erros.push(`ativo ${id}: ${a.error.message}`);
    }
    if (erros.length) console.log('[limpeza 40] não apagou:', erros.join(' | '));
  });

  // ================================================================ 1. licenças por arquivo e texto
  test('1. licenças: Microsoft 365 por arquivo (linha sem data apontada, cancelada fora, repetir não duplica); Google colado', async ({ browser }) => {
    test.setTimeout(240_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    const banco = await clienteDe('admin');
    await abrirMenu(p, /^Softwares/, 'Inventário');
    await p.getByRole('button', { name: 'Importar do Microsoft 365 / Google', exact: false }).click();
    const janela = p.getByRole('dialog', { name: 'Importar do Microsoft 365 e do Google' });
    await expect(janela).toBeVisible();

    const cab = 'Nome do produto;Licenças atribuídas;Licenças disponíveis;Quantidade comprada;Frequência de cobrança;Perfil de cobrança;Data de renovação;Status da assinatura;Modelo de preço';
    const arquivo = Buffer.from(
      '\uFEFF' +
        [
          cab,
          `${licMsBoa};2;3;5;Mensal;Não disponível;15/03/2027;Ativo;Pago`,
          `${licMsSemData};1;0;1;Mensal;Não disponível;;Ativo;Pago`, // sem data de renovação: a prévia pede
          `${licMsCancelada};0;0;2;Mensal;Não disponível;15/03/2027;Cancelado;Pago`, // cancelado não entra
        ].join('\n'),
      'utf8',
    );
    await janela.locator('input[type=file]').setInputFiles({ name: 'produtos.csv', mimeType: 'text/csv', buffer: arquivo });
    await expect(janela.getByText(licMsBoa).first()).toBeVisible();
    await expect(janela.getByText(licMsCancelada), 'assinatura cancelada não aparece na prévia').toHaveCount(0);
    // Linha ruim: apontada e impede importar com ela marcada
    await expect(janela.getByText(new RegExp(`Informe a data de renovação de: .*${licMsSemData}`)), 'data faltando é apontada').toBeVisible();
    await expect(janela.getByRole('button', { name: /^Importar/ }), 'não importa com a linha sem data marcada').toBeDisabled();
    await janela.getByRole('checkbox', { name: `Importar ${licMsSemData}` }).uncheck();
    await expect(janela.getByRole('button', { name: /^Importar 1$/ })).toBeEnabled();
    await janela.getByRole('button', { name: /^Importar 1$/ }).click();
    await expect(janela.getByText(/1 software criado/)).toBeVisible({ timeout: 30_000 });
    await janela.getByRole('button', { name: 'Concluir', exact: true }).click();

    const { data: boa } = await banco.from('licencas_software').select('id, nome, assentos_totais').eq('nome', licMsBoa);
    expect(boa, 'uma licença criada').toHaveLength(1);
    expect(boa![0].assentos_totais).toBe(5);
    expect((await banco.from('licencas_software').select('id').eq('nome', licMsSemData)).data ?? [], 'linha sem data não entra').toHaveLength(0);
    expect((await banco.from('licencas_software').select('id').eq('nome', licMsCancelada)).data ?? [], 'cancelada não entra').toHaveLength(0);

    // Mesmo arquivo de novo: atualiza o cadastrado, não cria outro
    await p.getByRole('button', { name: 'Importar do Microsoft 365 / Google', exact: false }).click();
    const janela2 = p.getByRole('dialog', { name: 'Importar do Microsoft 365 e do Google' });
    await janela2.locator('input[type=file]').setInputFiles({ name: 'produtos.csv', mimeType: 'text/csv', buffer: arquivo });
    await expect(janela2.getByText('Atualiza o cadastrado')).toBeVisible();
    // A linha sem data continua apontada: desmarca de novo para importar só a pronta
    await janela2.getByRole('checkbox', { name: `Importar ${licMsSemData}` }).uncheck();
    await janela2.getByRole('button', { name: /^Importar/ }).click();
    await expect(janela2.getByText(/0 softwares criados|1 atualizado/)).toBeVisible({ timeout: 30_000 });
    await janela2.getByRole('button', { name: 'Concluir', exact: true }).click();
    expect((await banco.from('licencas_software').select('id').eq('nome', licMsBoa)).data ?? [], 'repetir não duplica').toHaveLength(1);

    // Google Workspace: não é arquivo; a página copiada é colada na janela
    await p.getByRole('button', { name: 'Importar do Microsoft 365 / Google', exact: false }).click();
    const janela3 = p.getByRole('dialog', { name: 'Importar do Microsoft 365 e do Google' });
    await janela3.getByRole('button', { name: 'Google Workspace (colar a página)' }).click();
    const texto = [`[${licGoogle}](https://admin.google.com/ac/billing/subscriptions/e40${SUFIXO})`, 'Ativo', '4 atribuídas · 2 disponíveis', 'Flexible Plan'].join('\n');
    await janela3.locator('#imp-google').fill(texto);
    await janela3.getByRole('button', { name: 'Ler assinaturas' }).click();
    await expect(janela3.getByRole('checkbox', { name: `Importar ${licGoogle}` })).toBeChecked();
    // O Google não envia a data de renovação: a prévia pede
    await expect(janela3.getByText(/o Google não envia essa data/)).toBeVisible();
    await janela3.getByLabel(`Renovação de ${licGoogle}`).fill('2027-06-30');
    await janela3.getByRole('button', { name: /^Importar 1$/ }).click();
    await expect(janela3.getByText(/1 software criado/)).toBeVisible({ timeout: 30_000 });
    await janela3.getByRole('button', { name: 'Concluir', exact: true }).click();
    const { data: g } = await banco.from('licencas_software').select('nome, assentos_totais').eq('nome', licGoogle);
    expect(g, 'licença do Google criada uma vez').toHaveLength(1);
    expect(g![0].assentos_totais, 'assentos = em uso (4) + disponíveis (2)').toBe(6);
    await adm.ctx.close();
  });

  // ================================================================ 2. planilha de equipamentos
  test('2. equipamentos: modelo baixado tem as colunas do importador e o modelo preenchido é aceito', async ({ browser }) => {
    test.setTimeout(240_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    const banco = await clienteDe('admin');
    await abrirMenu(p, 'Equipamentos', 'Inventário');
    await p.getByRole('button', { name: 'Importar planilha', exact: true }).click();
    const janela = p.getByRole('dialog', { name: 'Importar equipamentos' });
    await expect(janela).toBeVisible();

    const [download] = await Promise.all([p.waitForEvent('download'), janela.getByRole('button', { name: /Baixar modelo CSV/ }).click()]);
    expect(download.suggestedFilename()).toBe('modelo-equipamentos.csv');
    const caminho = (await download.path())!;
    const linhas = lerCsv(caminho);
    expect(linhas[0], 'cabeçalho do modelo = colunas que o importador espera').toEqual(COLUNAS_ESPERADAS_EQUIPAMENTO);
    expect(linhas.length - 1, 'modelo traz 3 linhas de exemplo').toBe(3);

    // O modelo preenchido, como a pessoa faria: números de série únicos (o banco não aceita repetido) e o
    // responsável trocado por uma pessoa da carga (o exemplo do modelo, ana.ribeiro@empresa.com.br, não existe aqui)
    const preenchido = fs
      .readFileSync(caminho, 'utf8')
      .replace(/ABC1234567/g, serieEq1)
      .replace(/XYZ987654/g, serieEq2)
      .replace(/TV5550001/g, serieEq3)
      .replace(/ana\.ribeiro@empresa\.com\.br/g, 'colaborador@demo.e2e.test');
    await janela.locator('input[type=file]').setInputFiles({ name: 'modelo-preenchido.csv', mimeType: 'text/csv', buffer: Buffer.from(preenchido, 'utf8') });
    await expect(janela.getByRole('status')).toContainText(/3 pronta\(s\) para entrar, 0 duplicada\(s\) que pulam, 0 com erro/);
    await janela.getByRole('button', { name: /^Importar 3 equipamento/ }).click();
    await expect(janela.getByText(/3 equipamento\(s\) importado\(s\)/)).toBeVisible({ timeout: 30_000 });
    await janela.getByRole('button', { name: 'Concluir', exact: true }).click();
    const { data: itens } = await banco.from('ativos').select('serial_number').in('serial_number', [serieEq1, serieEq2, serieEq3]);
    expect(itens ?? [], 'as 3 linhas do modelo entraram no banco').toHaveLength(3);
    await adm.ctx.close();
  });

  // O modelo traz uma pessoa fictícia de exemplo (responsavel_email ana.ribeiro@empresa.com.br): recusar essa
  // linha é o esperado (src/utils/importacao.ts, MODELO_EQUIPAMENTOS e planejarEquipamentos). Conferido aqui.
  test('2b. equipamentos: o modelo baixado, sem edição, tem 2 prontas e 1 com erro apontando o responsável não cadastrado', async ({ browser }) => {
    test.setTimeout(240_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirMenu(p, 'Equipamentos', 'Inventário');
    await p.getByRole('button', { name: 'Importar planilha', exact: true }).click();
    const janela = p.getByRole('dialog', { name: 'Importar equipamentos' });
    const [download] = await Promise.all([p.waitForEvent('download'), janela.getByRole('button', { name: /Baixar modelo CSV/ }).click()]);
    const original = fs.readFileSync((await download.path())!, 'utf8');
    await janela.locator('input[type=file]').setInputFiles({ name: 'modelo.csv', mimeType: 'text/csv', buffer: Buffer.from(original, 'utf8') });
    await expect(janela.getByRole('status')).toContainText(/2 pronta\(s\) para entrar, 0 duplicada\(s\) que pulam, 1 com erro/);
    const linhaErro = janela.locator('tbody tr').filter({ hasText: 'Erro — não entra' });
    await expect(linhaErro).toHaveCount(1);
    await expect(linhaErro, 'a linha recusada aponta o responsável não cadastrado').toContainText('responsável ana.ribeiro@empresa.com.br não está cadastrado');
    // Nada foi gravado na prévia
    const banco = await clienteDe('admin');
    expect((await banco.from('ativos').select('id').eq('serial_number', 'ABC1234567')).data ?? [], 'a prévia não grava').toHaveLength(0);
    await adm.ctx.close();
  });

  // ================================================================ 3. monitoramento
  test.beforeAll(() => {
    // No uso real a configuração nasce na primeira leitura do conector; sem ela a reavaliação não roda
    psql("insert into public.monitor_config (empresa_id) values ('emp-0001') on conflict (empresa_id) do nothing;");
    psql(`insert into public.monitor_dispositivos (id, empresa_id, node_id, nome, hostname, online, offline_desde, ultimo_contato, vigilancia) values
          ('disp-e40-a-${SUFIXO}', 'emp-0001', 'node//e40a${SUFIXO}', '${pcLigado}', 'pc-on-${SUFIXO}', true, null, now(), 'sempre_ligado'),
          ('disp-e40-b-${SUFIXO}', 'emp-0001', 'node//e40b${SUFIXO}', '${pcDesligado}', 'pc-off-${SUFIXO}', false, now() - interval '1 day', now() - interval '1 day', 'sempre_ligado');
        insert into public.monitor_alertas (id, empresa_id, dispositivo_id, tipo, gravidade, status, titulo, detalhe) values
          ('${alertaId}', 'emp-0001', 'disp-e40-b-${SUFIXO}', 'offline', 'critico', 'aberto', '${tituloAlerta}', 'Sem resposta há 1 dia');`);
  });
  test.afterAll(() => {
    psql(limparMonitor);
    // Sem a configuração, a carga volta ao estado em que o 35 a espera (ele cria alertas à mão)
    psql("delete from public.monitor_config where empresa_id = 'emp-0001';");
  });

  test('3a. monitoramento (lista de máquinas): PDF abre o relatório; filtros mostram só o esperado', async ({ browser }) => {
    test.setTimeout(240_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirTelaMonitor(p);
    await expect(p.getByRole('button', { name: 'Exportar', exact: true })).toBeVisible({ timeout: 20_000 });

    // PDF: pelo menu Exportar da lista
    await p.getByRole('button', { name: 'Exportar', exact: true }).click();
    const [pop] = await Promise.all([
      p.waitForEvent('popup', { timeout: 15_000 }).catch(() => null),
      p.getByRole('button', { name: 'PDF (relatório)', exact: true }).click(),
    ]);
    expect(pop, 'o PDF abre numa janela (não bloqueada)').not.toBeNull();
    await pop!.waitForLoadState('domcontentloaded').catch(() => undefined);
    const relatorio = await pop!.locator('body').innerText();
    expect(relatorio, 'relatório sem texto quebrado').not.toMatch(/\b(undefined|null|NaN)\b/);
    expect(relatorio).toContain(pcLigado);
    expect(relatorio).toContain(pcDesligado);
    await pop!.close();

    // Filtros: o número do botão é o de linhas, e Online/Offline não se misturam
    const linhasDaTabela = p.locator('tbody tr');
    const contagemDoBotao = async (rotulo: RegExp) => Number(((await filtroMaquina(p, rotulo).innerText()).match(/(\d+)\s*$/) || [])[1] ?? NaN);
    const filtros: [RegExp, string | null][] = [
      [/^Todos/, null],
      [/^Online/, 'Offline'],
      [/^Offline/, 'Online'],
      [/^Sem ficha/, null],
      [/^Bateria fraca/, null],
    ];
    for (const [rotulo, proibido] of filtros) {
      await filtroMaquina(p, rotulo).click();
      const n = await contagemDoBotao(rotulo);
      if (n === 0) await expect(p.getByText('Nenhuma máquina com esses filtros')).toBeVisible();
      else await expect(linhasDaTabela, `filtro ${rotulo} mostra as ${n} máquinas do botão`).toHaveCount(n);
      if (proibido) await expect(p.getByRole('row').filter({ hasText: proibido === 'Offline' ? pcLigado : pcDesligado })).toHaveCount(1);
      if (proibido) await expect(p.locator(`tbody [aria-label="${proibido}"]`), `filtro ${rotulo} não mostra ${proibido}`).toHaveCount(0);
    }
    await filtroMaquina(p, /^Todos/).click();
    await adm.ctx.close();
  });

  test('3b. monitoramento: silenciar um alerta pela tela, conferir no banco e devolver ao aberto', async ({ browser }) => {
    test.setTimeout(240_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    const banco = await clienteDe('admin');
    await abrirTelaMonitor(p);

    await p.getByRole('tab', { name: /^Alertas/ }).click();
    await p.getByRole('list', { name: 'Alertas' }).getByRole('button').filter({ hasText: pcDesligado }).click();
    const detalhe = p.getByRole('complementary', { name: `Detalhe do alerta ${tituloAlerta}` });
    await expect(detalhe.getByRole('heading', { name: tituloAlerta })).toBeVisible();
    await detalhe.getByRole('button', { name: 'Silenciar', exact: true }).click();
    const janela = p.getByRole('dialog').filter({ has: p.getByRole('radiogroup', { name: 'Por quanto tempo' }) });
    await expect(janela).toBeVisible();
    await janela.getByRole('button', { name: 'Silenciar', exact: true }).click();
    await expect.poll(async () => (await banco.from('monitor_alertas').select('status').eq('id', alertaId).single()).data?.status, 'alerta silenciado no banco').toBe('silenciado');
    // Sai da lista de abertos e aparece em Silenciados
    await expect(p.getByRole('list', { name: 'Alertas' }).getByRole('button').filter({ hasText: pcDesligado })).toHaveCount(0, { timeout: 15_000 });
    await p.getByRole('group', { name: 'Filtrar alertas' }).getByRole('button', { name: /^Silenciados/ }).click();
    await p.getByRole('list', { name: 'Alertas' }).getByRole('button').filter({ hasText: pcDesligado }).click();
    // Devolve ao estado original: tira o silêncio pela própria tela
    await p.getByRole('complementary', { name: `Detalhe do alerta ${tituloAlerta}` }).getByRole('button', { name: 'Reativar', exact: true }).click();
    await expect.poll(async () => (await banco.from('monitor_alertas').select('status').eq('id', alertaId).single()).data?.status, 'alerta volta a aberto').toBe('aberto');
    await adm.ctx.close();
  });

  test('3c. monitoramento: configurações salvam, recarregam e recusam valor inválido', async ({ browser }) => {
    test.setTimeout(240_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    await abrirTelaMonitor(p);
    const abrirConfig = async () => {
      await p.getByRole('button', { name: 'Configurar o monitoramento' }).click();
      const janela = p.getByRole('dialog', { name: 'Configurar o monitoramento' });
      await expect(janela).toBeVisible();
      return janela;
    };
    let janela = await abrirConfig();
    const urlOriginal = await janela.getByLabel('Endereço do MeshCentral').inputValue();
    const memAbre = Number(await janela.getByLabel(/^Memória: abre com/).inputValue());
    const memFecha = Number(await janela.getByLabel(/^Memória: fecha abaixo de/).inputValue());
    const urlTeste = `https://mesh-e40-${SUFIXO}.e2e.test`;
    try {
      // Valor inválido: endereço sem https é recusado
      await janela.getByLabel('Endereço do MeshCentral').fill('http://inseguro.e2e.test');
      await janela.getByRole('button', { name: 'Salvar', exact: true }).click();
      await expect(janela.getByText('O endereço precisa começar com https://')).toBeVisible();
      // Valor inválido: memória que fecha igual ao que abre é recusada
      await janela.getByLabel('Endereço do MeshCentral').fill(urlTeste);
      await janela.getByLabel(/^Memória: fecha abaixo de/).fill(String(memAbre));
      await janela.getByRole('button', { name: 'Salvar', exact: true }).click();
      await expect(janela.getByText('A memória precisa fechar abaixo do valor que abre.')).toBeVisible();
      // Válido: salva, recarrega e continua salvo
      await janela.getByLabel(/^Memória: fecha abaixo de/).fill(String(memFecha));
      await janela.getByRole('button', { name: 'Salvar', exact: true }).click();
      await expect(janela.getByText('Salvo.')).toBeVisible({ timeout: 15_000 });
      await p.reload();
      await abrirTelaMonitor(p);
      janela = await abrirConfig();
      await expect(janela.getByLabel('Endereço do MeshCentral')).toHaveValue(urlTeste);
      expect(Number(await janela.getByLabel(/^Memória: fecha abaixo de/).inputValue())).toBe(memFecha);
    } finally {
      // Volta ao que estava (o endereço é usado pelos botões de acesso remoto)
      await janela.getByLabel('Endereço do MeshCentral').fill(urlOriginal);
      await janela.getByLabel(/^Memória: fecha abaixo de/).fill(String(memFecha));
      await janela.getByRole('button', { name: 'Salvar', exact: true }).click().catch(() => undefined);
    }
    await adm.ctx.close();
  });

  // ================================================================ 4. projeção
  /** Lê a projeção do ano seguinte: total de cada mês (do gráfico) e o total da tabela */
  async function lerProjecao(p: Page) {
    const sec = p.locator(`section[aria-label="Ano seguinte, ${PROXIMO}"]`);
    await expect(sec).toBeVisible({ timeout: 30_000 });
    const simulacao = (await p.getByRole('complementary', { name: 'Simulação' }).textContent()) || '';
    const reajuste = Number((simulacao.match(/Reajuste estimado\s*([\d.,]+)%/) || [])[1]?.replace(',', '.'));
    const rotulos = await sec.getByRole('img', { name: /^Gasto estimado por mês/ }).getByRole('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || ''));
    const meses = rotulos.map((r) => reaisDoTexto((r.match(/R\$\s?[\d.]+,\d{2}/) || ['0'])[0]));
    const totalTabela = reaisDoTexto((await sec.locator('tfoot td.num').last().innerText()) || '0');
    return { reajuste, meses, totalTabela };
  }

  test('4. projeção: licença de R$ 1.000/mês criada pelo teste soma à mão no mês e no ano seguinte', async ({ browser }) => {
    test.setTimeout(240_000);
    const adm = await sessao(browser, 'admin');
    const p = adm.page;
    const banco = await clienteDe('admin');
    const abrirProjecao = async () => {
      await abrirMenu(p, 'Visão financeira', 'Custos da T.I.');
      await p.getByRole('button', { name: new RegExp(`^Projeção de ${PROXIMO}`) }).click({ timeout: 30_000 });
    };
    await abrirProjecao();
    const antes = await lerProjecao(p);
    expect(antes.meses, 'projeção traz os 12 meses do ano seguinte').toHaveLength(12);
    expect(antes.reajuste, 'reajuste lido da simulação').toBeGreaterThanOrEqual(0);
    const somaAntes = Math.round(antes.meses.reduce((s, v) => s + v, 0) * 100) / 100;
    expect(somaAntes, 'total da tabela = soma dos meses (antes)').toBeCloseTo(antes.totalTabela, 1);

    // Licença de valor conhecido: R$ 1.000/mês, cobrança mensal, renovação automática
    const { error } = await banco.from('licencas_software').insert({
      id: licProjId, nome: licProjNome, fornecedor: 'Microsoft do Brasil', assentos_totais: 1, valor_mensal: 1000,
      forma_cobranca: 'propria', tipo_cobranca: 'mensal', empresa_id: 'emp-0001',
      data_renovacao: `${PROXIMO + 1}-12-31`, renovacao_automatica: true,
    } as never);
    expect(error, 'administrador cadastra a licença de teste').toBeNull();

    await p.reload();
    await abrirProjecao();
    const depois = await lerProjecao(p);
    // À mão: 1.000 × (1 + reajuste) por mês; × 12 no ano
    const porMes = Math.round(1000 * (1 + antes.reajuste / 100) * 100) / 100;
    const porAno = Math.round(porMes * 12 * 100) / 100;
    expect(Math.round((depois.meses[0] - antes.meses[0]) * 100) / 100, `janeiro ${PROXIMO}: diferença = ${porMes.toFixed(2)}`).toBeCloseTo(porMes, 1);
    expect(Math.round((depois.meses[11] - antes.meses[11]) * 100) / 100, `dezembro ${PROXIMO}: diferença = ${porMes.toFixed(2)}`).toBeCloseTo(porMes, 1);
    expect(Math.round((depois.totalTabela - antes.totalTabela) * 100) / 100, `ano ${PROXIMO}: diferença = ${porAno.toFixed(2)}`).toBeCloseTo(porAno, 1);
    const somaDepois = Math.round(depois.meses.reduce((s, v) => s + v, 0) * 100) / 100;
    expect(somaDepois, 'total da tabela = soma dos meses (depois)').toBeCloseTo(depois.totalTabela, 1);
    await adm.ctx.close();
  });
});
