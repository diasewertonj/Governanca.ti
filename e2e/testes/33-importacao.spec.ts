// Importação por planilha (ImportarCadastros: colaboradores e equipamentos; ImportarLicencas:
// softwares do Microsoft 365). Os arquivos são gerados aqui, com acentos, sem ler disco.
// Fluxo: baixar modelo → arquivo com linhas boas e ruins → prévia aponta os erros sem gravar →
// importa só as prontas → confere no banco → importa o mesmo arquivo de novo e não duplica.
import { expect, test, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, entrar } from '../apoio/comum';

const csv = (linhas: string[]) => Buffer.from('\uFEFF' + linhas.join('\n'), 'utf8');

async function abrirPessoas(page: Page) {
  await entrar(page, 'admin');
  await abrirMenu(page, 'Colaboradores', 'Pessoas');
  await page.getByRole('button', { name: 'Importar planilha', exact: true }).click();
  const janela = page.getByRole('dialog', { name: 'Importar colaboradores' });
  await expect(janela).toBeVisible();
  return janela;
}

test('colaboradores: modelo, prévia com erros apontados, importa só as prontas, confere no banco e não duplica', async ({ page }) => {
  test.setTimeout(180_000);
  const ts = Date.now();
  const emailAna = `ana.${ts}@demo.e2e.test`;
  const emailLuiza = `luiza.${ts}@demo.e2e.test`;
  const emailRuim = `ruim.${ts}@demo.e2e.test`;
  const janela = await abrirPessoas(page);

  // Modelo para baixar
  const [download] = await Promise.all([page.waitForEvent('download'), janela.getByRole('button', { name: /Baixar modelo CSV/ }).click()]);
  expect(download.suggestedFilename()).toBe('modelo-colaboradores.csv');

  const cabecalho = 'nome;email;cargo;setor_codigo;matricula;gestor_email;data_admissao;telefone';
  const arquivo = csv([
    cabecalho,
    `Ana Conceição Álvares;${emailAna};Analista de Vendas;COM;;gestor@demo.e2e.test;02/01/2027;(16) 99999-0001`,
    `Luíza Müller Ração;${emailLuiza};Coordenação Técnica;TI;;;;`,
    `;${emailRuim};Sem nome;COM;;;;`, // falta o nome
    `Bruno Sem Data ${ts};bruno.${ts}@demo.e2e.test;Assistente;ADM;;;31/02/2027;`, // data que não existe
    `Carla Setor Errado;carla.${ts}@demo.e2e.test;Assistente;SETORINEXISTENTE;;;;`, // setor que não existe
    `Ana Repetida;${emailAna};Outro cargo;COM;;;;`, // e-mail repetido no arquivo: duplicada
  ]);
  await janela.locator('input[type=file]').setInputFiles({ name: 'colaboradores.csv', mimeType: 'text/csv', buffer: arquivo });

  // Prévia: 2 prontas, 1 duplicada (e-mail repetido), 3 com erro; nada gravado ainda
  await expect(janela.getByRole('status')).toContainText(/2 pronta\(s\) para entrar, 1 duplicada\(s\) que pulam, 3 com erro/);
  await expect(janela.getByText('falta o nome')).toBeVisible();
  await expect(janela.getByText(/data de admissão inválida/)).toBeVisible();
  await expect(janela.getByText(/setor "SETORINEXISTENTE" não existe/)).toBeVisible();
  await expect(janela.getByText(/e-mail repetido no arquivo/)).toBeVisible();
  await expect(janela.getByText('Erro — não entra')).toHaveCount(3);
  const banco = await clienteDe('admin');
  expect((await banco.from('colaboradores').select('id').in('email', [emailAna, emailLuiza])).data ?? [], 'a prévia não grava').toHaveLength(0);

  // Importa só as prontas
  await janela.getByRole('button', { name: /^Importar 2 pessoa/ }).click();
  await expect(janela.getByText(/2 pessoa\(s\) importado\(s\)/)).toBeVisible({ timeout: 30_000 });
  await expect(janela.getByText(/1 duplicado pulado, 3 linhas com erro fora/)).toBeVisible();
  await janela.getByRole('button', { name: 'Concluir', exact: true }).click();

  // Banco: as duas pessoas, com acentos e setor certo; nenhuma linha com erro entrou
  const { data: gravadas } = await banco.from('colaboradores').select('nome, email, cargo, status, role, matricula, gestor_id').in('email', [emailAna, emailLuiza]);
  expect(gravadas, 'quantidade gravada').toHaveLength(2);
  const ana = gravadas!.find((c) => c.email === emailAna)!;
  expect(ana).toMatchObject({ nome: 'Ana Conceição Álvares', cargo: 'Analista de Vendas', status: 'ativo', role: 'colaborador' });
  expect(ana.matricula, 'matrícula gerada').toMatch(/^NX-\d+$/);
  expect(gravadas!.find((c) => c.email === emailLuiza)).toMatchObject({ nome: 'Luíza Müller Ração', cargo: 'Coordenação Técnica' });
  const { data: ruins } = await banco.from('colaboradores').select('id').or(`email.eq.${emailRuim},email.like.bruno.${ts}%,email.like.carla.${ts}%`);
  expect(ruins ?? [], 'linhas com erro não entram').toHaveLength(0);
  // O gestor da planilha ficou ligado
  expect(ana.gestor_id).toBe('e2e-gestor');

  // Mesmo arquivo de novo: tudo duplicado, nada a importar, nada duplicado no banco
  const janela2 = await abrirPessoas(page);
  await janela2.locator('input[type=file]').setInputFiles({ name: 'colaboradores.csv', mimeType: 'text/csv', buffer: arquivo });
  // Ana, Luíza e a repetida viram duplicadas; as três linhas ruins continuam com erro
  await expect(janela2.getByRole('status')).toContainText(/0 pronta\(s\) para entrar, 3 duplicada\(s\) que pulam, 3 com erro/);
  await expect(janela2.getByText(/e-mail já cadastrado para Ana Conceição Álvares/).first()).toBeVisible();
  await expect(janela2.getByRole('button', { name: /^Importar/ })).toBeDisabled();
  await janela2.getByRole('button', { name: 'Cancelar', exact: true }).click();
  const { data: depois } = await banco.from('colaboradores').select('id').in('email', [emailAna, emailLuiza]);
  expect(depois, 'reimportar não duplica').toHaveLength(2);
});

test('equipamentos: notebook com responsável e linhas com erro (série, marca, data) sem gravar; duplicado pula', async ({ page }) => {
  test.setTimeout(180_000);
  const ts = Date.now();
  const serieOk = `SN-ACENTO-${ts}`;
  const serieUso = `SN-USO-${ts}`;
  await entrar(page, 'admin');
  await abrirMenu(page, 'Equipamentos', 'Inventário');
  await page.getByRole('button', { name: 'Importar planilha', exact: true }).click();
  const janela = page.getByRole('dialog', { name: 'Importar equipamentos' });
  await expect(janela).toBeVisible();

  const cab = 'patrimonio;tipo;categoria;marca;modelo;numero_serie;nome;setor_codigo;responsavel_email;local;uso_geral;valor_compra;data_aquisicao;data_garantia';
  const arquivo = csv([
    cab,
    `;Notebook;Computadores;Dell;Latitude Ç 5430;${serieOk};Notebook da Ana Ç;TI;colaborador@demo.e2e.test;;não;4.500,00;10/01/2027;10/01/2030`,
    `;Monitor;Periféricos;LG;24MP400;${serieUso};Monitor da sala;ADM;;Sala de reunião Ó;sim;899,90;;`,
    `;Notebook;Computadores;Dell;Sem Série;;Notebook sem série;TI;;;não;;;`, // falta número de série
    `;Impressora;Impressão;HP;LaserJet;SN-HP-${ts};Impressora;ADM;;;não;;31/02/2027;`, // data inválida (aquisição)
    `E2E-NB-OLGA;Notebook;Computadores;Lenovo;ThinkPad;SN-DUP-${ts};Duplicado de patrimônio;TI;;;não;;;`, // patrimônio já existe
  ]);
  await janela.locator('input[type=file]').setInputFiles({ name: 'equipamentos.csv', mimeType: 'text/csv', buffer: arquivo });

  await expect(janela.getByRole('status')).toContainText(/2 pronta\(s\) para entrar, 1 duplicada\(s\) que pulam, 2 com erro/);
  await expect(janela.getByText('falta o número de série')).toBeVisible();
  await expect(janela.getByText(/data de aquisição inválida/)).toBeVisible();
  await expect(janela.getByText(/Duplicado|E2E-NB-OLGA/).first()).toBeVisible();
  const banco = await clienteDe('admin');
  expect((await banco.from('ativos').select('id').in('serial_number', [serieOk, serieUso])).data ?? [], 'a prévia não grava').toHaveLength(0);

  await janela.getByRole('button', { name: /^Importar 2 equipamento/ }).click();
  await expect(janela.getByText(/2 equipamento\(s\) importado\(s\)/)).toBeVisible({ timeout: 30_000 });
  await janela.getByRole('button', { name: 'Concluir', exact: true }).click();

  const { data: itens } = await banco.from('ativos').select('tag, serial_number, status, custodiante_id, localizacao_fisica, nome, fiscal').in('serial_number', [serieOk, serieUso]);
  expect(itens, 'quantidade de equipamentos gravados').toHaveLength(2);
  const nb = itens!.find((i) => i.serial_number === serieOk)!;
  expect(nb).toMatchObject({ status: 'em_uso', custodiante_id: 'e2e-colab', nome: 'Notebook da Ana Ç' });
  expect(nb.tag, 'patrimônio sugerido pelo padrão').toBeTruthy();
  expect((nb.fiscal as { valorCompra?: number }).valorCompra, 'valor de compra 4.500,00 gravado').toBe(4500);
  expect((nb.fiscal as { dataAquisicao?: string }).dataAquisicao).toBe('2027-01-10');
  // Uso geral entra no local (em uso), sem pessoa: é o que o planejador grava
  expect(itens!.find((i) => i.serial_number === serieUso)).toMatchObject({ status: 'em_uso', custodiante_id: null, localizacao_fisica: 'Sala de reunião Ó' });
  // O duplicado não sobrescreve o patrimônio existente
  expect((await banco.from('ativos').select('nome').eq('id', 'ast-nb-olga').single()).data?.nome).toBe('Notebook Lenovo ThinkPad E14');
  expect((await banco.from('ativos').select('id').eq('serial_number', `SN-DUP-${ts}`)).data ?? []).toHaveLength(0);
});

test('softwares do Microsoft 365: prévia exige a data de renovação; importa uma vez e não duplica', async ({ page }) => {
  test.setTimeout(180_000);
  const ts = Date.now();
  const nome = `Ferramenta Ç E2E ${ts}`;
  await entrar(page, 'admin');
  await abrirMenu(page, /^Softwares/, 'Inventário');
  await page.getByRole('button', { name: 'Importar do Microsoft 365 / Google', exact: false }).click();
  const janela = page.getByRole('dialog', { name: 'Importar do Microsoft 365 e do Google' });
  await expect(janela).toBeVisible();

  const cab = 'Nome do produto;Licenças atribuídas;Licenças disponíveis;Quantidade comprada;Frequência de cobrança;Perfil de cobrança;Data de renovação;Status da assinatura;Modelo de preço';
  const arquivo = csv([cab, `${nome};2;3;5;Mensal;Não disponível;15/03/2027;Ativo;Pago`]);
  await janela.locator('input[type=file]').setInputFiles({ name: 'produtos.csv', mimeType: 'text/csv', buffer: arquivo });
  await expect(janela.getByText(nome).first()).toBeVisible();
  await expect(janela.getByText('Novo', { exact: true })).toBeVisible();

  await janela.getByRole('button', { name: /^Importar 1$/ }).click();
  await expect(janela.getByText(/1 software criado/)).toBeVisible({ timeout: 30_000 });
  await janela.getByRole('button', { name: 'Concluir', exact: true }).click();

  const banco = await clienteDe('admin');
  const { data: lic } = await banco.from('licencas_software').select('id, nome, assentos_totais').eq('nome', nome);
  expect(lic, 'uma licença criada').toHaveLength(1);
  expect(lic![0].assentos_totais).toBe(5);

  // De novo: agora é atualização do cadastrado, sem criar outra
  await page.getByRole('button', { name: 'Importar do Microsoft 365 / Google', exact: false }).click();
  const janela2 = page.getByRole('dialog', { name: 'Importar do Microsoft 365 e do Google' });
  await janela2.locator('input[type=file]').setInputFiles({ name: 'produtos.csv', mimeType: 'text/csv', buffer: arquivo });
  await expect(janela2.getByText('Atualiza o cadastrado')).toBeVisible();
  await janela2.getByRole('button', { name: /^Importar/ }).click();
  await expect(janela2.getByText(/0 softwares criados|1 atualizado/)).toBeVisible({ timeout: 30_000 });
  await janela2.getByRole('button', { name: 'Concluir', exact: true }).click();
  expect((await banco.from('licencas_software').select('id').eq('nome', nome)).data ?? []).toHaveLength(1);
});
