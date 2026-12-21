// Ciclo de vida do equipamento e das licenças/contratos, trocando de login entre os perfis.
// Equipamento: cadastro (NF, garantia, local) → entrega com termo → repasse entre pessoas →
// manutenção (abrir/retornar) → ficha 360 com o histórico → baixa (o banco recusa alterar o baixado)
// → patrimônio e contábil (Compras só lê) → exportação. Uso geral por local.
// Licenças e contratos: assentos (atribuir, limite, liberar, ajustar) → renovação da licença e do
// contrato → faturas previstas → "Custos do meu setor" do gestor.
// Os valores esperados (depreciação, faturas, totais) são calculados à mão aqui no teste.
// Tudo o que o teste usa é criado nele (marca única): não depende da ordem das outras specs.
import fs from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { clienteDe, entrar, menu, type Perfil } from '../apoio/comum';

const marca = Date.now();

// ---------------------------------------------------------------- datas e valores (à mão)
/** Hoje no fuso do banco (America/Sao_Paulo), 'AAAA-MM-DD' */
const hojeSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const [ANO, MES] = hojeSP.split('-').map(Number);
const iso = (a: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.toISOString().slice(0, 10);
};
/** 1º dia do mês, deslocado k meses a partir do mês atual */
const inicioMes = (k: number) => iso(ANO, MES + k, 1);
const ultimoDiaDoMes = (primeiro: string) => {
  const [a, m] = primeiro.split('-').map(Number);
  return iso(a, m + 1, 0);
};
const somarDias = (data: string, n: number) => {
  const [a, m, d] = data.split('-').map(Number);
  return iso(a, m, d + n);
};
/** dia_no_mes() do banco: o dia de vencimento no mês, sem passar do último dia */
const diaNoMes = (primeiro: string, dia: number) => {
  const ultimo = Number(ultimoDiaDoMes(primeiro).slice(8));
  return `${primeiro.slice(0, 8)}${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
};
/** Competências que gerar_faturas_previstas cria: do mês atual até o vencimento passar de hoje + 30 dias */
function competenciasPrevistas(dia: number, inicio?: string): string[] {
  const limite = somarDias(hojeSP, 30);
  const saida: string[] = [];
  for (let k = 0; k <= 12; k++) {
    const comp = inicioMes(k);
    if (diaNoMes(comp, dia) > limite) break;
    if (inicio && comp < `${inicio.slice(0, 8)}01`) continue;
    saida.push(comp);
  }
  return saida;
}
const dataBR = (d: string) => d.split('-').reverse().join('/');
/** "R$ 1.234,56" como a tela formata (o espaço pode ser NBSP) */
const reais = (v: number) =>
  new RegExp(`R\\$\\s?${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, '\\.')}`);
const soma = (l: number[]) => Math.round(l.reduce((s, v) => s + v, 0) * 100) / 100;

// ---------------------------------------------------------------- telas
async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

/** Abre a ficha 360 do equipamento pela lista de Equipamentos (busca pela tag, clica no nome). */
async function abrirFichaEquipamento(page: Page, tag: string, nome: string) {
  await menu(page).getByRole('button', { name: 'Equipamentos', exact: true }).click();
  await page.locator('#inventario-busca').fill(tag);
  await page.getByRole('button', { name: nome, exact: true }).filter({ visible: true }).first().click();
  const ficha = page.getByRole('dialog').filter({ hasText: tag }).last();
  await expect(ficha).toBeVisible();
  return ficha;
}

/** Confirmação "de → para": preenche a justificativa se a pessoa já tem outro do mesmo tipo e confirma. */
async function confirmarMovimento(page: Page, botao: string) {
  const just = page.locator('#movimento-justificativa');
  if (await just.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false))
    await just.fill('Equipamento de teste do ciclo de vida (E2E)');
  const confirmar = page.getByRole('button', { name: botao, exact: true }).last();
  await confirmar.click();
  await expect(confirmar).toBeHidden({ timeout: 10_000 });
}

// =====================================================================================
test('equipamento: cadastro com NF → entrega com termo → repasse → manutenção → ficha 360 → baixa → contábil → exportação', async ({ browser }) => {
  test.setTimeout(420_000);
  const id = `ast-ciclo-${marca}`;
  const tag = `E2E-CIC-${marca}`;
  const nome = `Notebook Ciclo E2E ${marca}`;
  const nf = `NF-CIC-${marca}`;
  // Compra há exatamente 12 meses (dia 1): 12 meses completos de depreciação
  const aquisicao = inicioMes(-12);
  const garantia = iso(ANO + 2, MES, 1);
  // À mão: computador, vida útil 5 anos (60 meses), sem residual → 6000 × 12/60 = 1200; contábil 4800
  const VALOR = 6000;
  const DEPRECIACAO = 1200;
  const CONTABIL = 4800;
  const banco = await clienteDe('admin');
  const bSup = await clienteDe('suporte');
  const bColab = await clienteDe('colaborador');
  const bGestor = await clienteDe('gestor');
  const bCompras = await clienteDe('compras');
  const bRh = await clienteDe('rh');

  // 1) Cadastro pela T.I. (suporte): NF, garantia, fornecedor, setor e local do estoque
  const { error: cad } = await bSup.from('ativos').insert({
    id, tag, nome, categoria: 'hardware', marca: 'Dell', modelo: 'Latitude 7450', serial_number: `SNCIC${marca}`,
    status: 'disponivel', localizacao_fisica: 'Sala da T.I. — armário 1', local_id: 'loc-estoque-ti', fornecedor_id: 'forn-dell',
    setor_id: 'dep-com', empresa_id: 'emp-0001',
    fiscal: { numeroNF: nf, serieNF: '1', chaveAcesso44: '3526'.padEnd(44, '7'), valorCompra: VALOR, fornecedor: 'Dell Computadores do Brasil', dataAquisicao: aquisicao, dataGarantia: garantia, suporteContato: '0800 E2E' },
  } as never);
  expect(cad, 'suporte cadastra o equipamento').toBeNull();
  // Quem não é da T.I. não cadastra
  for (const p of ['compras', 'rh', 'gestor'] as Perfil[]) {
    const { error } = await (await clienteDe(p)).from('ativos').insert({ id: `${id}-${p}`, tag: `${tag}-${p}`, nome: 'x', categoria: 'hardware', marca: 'x', modelo: 'x', serial_number: `X${marca}${p}`, status: 'disponivel', localizacao_fisica: 'x', empresa_id: 'emp-0001' } as never);
    expect(error, `${p} não cadastra equipamento`).not.toBeNull();
  }
  // Fora da T.I. a tabela não aparece; a função devolve só o que é da pessoa, sem valores
  expect((await bCompras.from('ativos').select('id').eq('id', id)).data ?? [], 'Compras não lê a tabela de ativos').toHaveLength(0);
  expect((await bGestor.from('ativos').select('id').eq('id', id)).data ?? []).toHaveLength(0);
  const rhVe = ((await bRh.rpc('ativos_visiveis')).data ?? []) as { id: string; fiscal: object; fornecedor_id: string | null }[];
  const doRh = rhVe.find((a) => a.id === id);
  expect(doRh, 'o RH vê o equipamento (consulta)').toBeTruthy();
  expect(doRh!.fiscal, 'o RH não vê NF nem valor').toEqual({});
  expect(doRh!.fornecedor_id).toBeNull();
  expect(rhVe.some((a) => a.id === 'ast-norte-1'), 'nada da Filial Norte').toBe(false);
  const { error: rhContabil } = await bRh.rpc('ativos_contabeis');
  expect(rhContabil?.message ?? '', 'o RH não vê o contábil').toMatch(/Sem permissão/);

  // 2) Entrega pela ficha (suporte) a Gustavo e termo de entrega
  const sup = await sessao(browser, 'suporte');
  let ficha = await abrirFichaEquipamento(sup.page, tag, nome);
  await expect(ficha.getByText(dataBR(garantia)).first(), 'garantia na ficha').toBeVisible();
  await expect(ficha.getByText(reais(VALOR)).first(), 'valor de compra para a T.I.').toBeVisible();
  await ficha.getByRole('button', { name: 'Transferir custódia' }).click();
  await sup.page.locator(`#destino-${id}`).selectOption({ label: 'Gustavo Gestor (Gerente comercial)' });
  await ficha.getByRole('button', { name: 'Continuar', exact: true }).click();
  await confirmarMovimento(sup.page, 'Entregar');
  await expect
    .poll(async () => (await banco.from('ativos').select('status, custodiante_id').eq('id', id).single()).data)
    .toEqual({ status: 'em_uso', custodiante_id: 'e2e-gestor' });

  // Termo pela ficha da pessoa: conferência item a item e geração
  await sup.page.reload();
  await menu(sup.page).getByRole('button', { name: 'Colaboradores', exact: true }).click();
  await sup.page.getByText('Gustavo Gestor').filter({ visible: true }).first().click();
  await sup.page.getByRole('button', { name: /^Gerar termo (de entrega|atualizado)$/ }).click();
  const condicoes = sup.page.getByRole('combobox', { name: /^Condição de/ });
  await expect(condicoes.first()).toBeVisible();
  for (let i = 0; i < (await condicoes.count()); i++) await condicoes.nth(i).selectOption('bom');
  const motivoSubst = sup.page.locator('#conferencia-motivo');
  if (await motivoSubst.isVisible().catch(() => false)) await motivoSubst.fill('Entrou o notebook do ciclo de vida (E2E)');
  await sup.page.getByRole('checkbox', { name: /Conferi os itens/ }).check();
  await sup.page.getByRole('button', { name: /^Gerar (termo|novo termo e substituir)$/ }).click();
  let termoId = '';
  await expect
    .poll(async () => {
      const { data } = await banco.from('termos_responsabilidade').select('id, ativo_ids, status_assinatura').eq('colaborador_id', 'e2e-gestor').eq('tipo', 'entrega').order('data_emissao', { ascending: false });
      const t = (data ?? []).find((x) => JSON.stringify(x.ativo_ids).includes(id));
      termoId = t?.id ?? '';
      return Boolean(t);
    }, { timeout: 20_000 })
    .toBe(true);

  // Gustavo entra, vê o notebook em Meu perfil e assina o termo
  const gestor = await sessao(browser, 'gestor');
  await menu(gestor.page).getByRole('button', { name: /^Meu perfil/ }).click();
  await expect(gestor.page.getByText(tag).first(), 'o gestor vê o notebook que está com ele').toBeVisible({ timeout: 15_000 });
  await gestor.page.getByRole('button', { name: 'Ler e assinar' }).first().click();
  await gestor.page.getByRole('button', { name: 'Li e concordo' }).click();
  await gestor.page.getByRole('alertdialog').getByRole('button').last().click();
  await expect
    .poll(async () => (await banco.from('termos_responsabilidade').select('aceite_colaborador_em').eq('id', termoId).single()).data?.aceite_colaborador_em ?? null)
    .not.toBeNull();
  // O gestor não altera o equipamento nem muda a custódia (banco)
  const { error: gestorTransf } = await bGestor.rpc('transferir_custodia', { p_ativo: id, p_para: 'e2e-colab' });
  expect(gestorTransf?.message ?? '').toMatch(/Apenas a T\.I\./);

  // 3) Repasse de Gustavo para Clara (com o motivo da devolução)
  await sup.page.reload();
  ficha = await abrirFichaEquipamento(sup.page, tag, nome);
  await ficha.getByRole('button', { name: 'Transferir custódia' }).click();
  await sup.page.locator(`#destino-${id}`).selectOption({ label: 'Clara Colaboradora (Vendedora)' });
  await sup.page.locator(`#motivo-${id}`).fill('Repasse para a vendedora (E2E)');
  await ficha.getByRole('button', { name: 'Continuar', exact: true }).click();
  await confirmarMovimento(sup.page, 'Transferir');
  await expect.poll(async () => (await banco.from('ativos').select('custodiante_id').eq('id', id).single()).data?.custodiante_id).toBe('e2e-colab');
  const { data: hist } = await banco.from('historico_custodia').select('colaborador_id, data_devolucao, motivo_devolucao').eq('ativo_id', id);
  expect(hist, 'duas custódias').toHaveLength(2);
  expect(hist, 'a de Gustavo fechada com o motivo, a de Clara aberta').toEqual(expect.arrayContaining([
    expect.objectContaining({ colaborador_id: 'e2e-gestor', data_devolucao: hojeSP, motivo_devolucao: 'Repasse para a vendedora (E2E)' }),
    expect.objectContaining({ colaborador_id: 'e2e-colab', data_devolucao: null }),
  ]));
  // Clara passa a ver (sem valores); Gustavo deixa de ver
  const daClara = (((await bColab.rpc('ativos_visiveis')).data ?? []) as { id: string; fiscal: object }[]).find((a) => a.id === id);
  expect(daClara?.fiscal, 'a colaboradora vê o equipamento, sem NF nem valor').toEqual({});
  expect((((await bGestor.rpc('ativos_visiveis')).data ?? []) as { id: string }[]).some((a) => a.id === id), 'depois do repasse o gestor não vê mais').toBe(false);

  // 4) Manutenção: abrir (enviar), recusar a segunda, retornar com custo
  const { error: colabManut } = await bColab.rpc('abrir_manutencao', { p_ativo: id, p_dados: { descricao: 'x' } });
  expect(colabManut?.message ?? '', 'colaborador não abre manutenção').toMatch(/Apenas a T\.I\./);
  const descManut = `Tela piscando (E2E ${marca})`;
  const { data: manutId, error: abriu } = await bSup.rpc('abrir_manutencao', { p_ativo: id, p_dados: { tipo: 'corretiva', descricao: descManut, fornecedor_id: 'forn-dell', numero_os: `OS-${marca}`, custo: 300 } });
  expect(abriu).toBeNull();
  expect((await banco.from('ativos').select('status, custodiante_id').eq('id', id).single()).data, 'em manutenção, continua com a Clara').toEqual({ status: 'manutencao', custodiante_id: 'e2e-colab' });
  const { error: deNovo } = await bSup.rpc('abrir_manutencao', { p_ativo: id, p_dados: { descricao: 'outra' } });
  expect(deNovo?.message ?? '').toMatch(/já está em manutenção/);
  // Status não sai de "manutenção" por fora da função
  await bSup.from('ativos').update({ status: 'disponivel' }).eq('id', id);
  expect((await banco.from('ativos').select('status').eq('id', id).single()).data?.status, 'status preso enquanto a manutenção está aberta').toBe('manutencao');
  // A baixa não passa com manutenção aberta
  const { error: baixaComManut } = await banco.rpc('baixar_ativo', { p_ativo: id, p_dados: { motivo: 'defeito', destino: 'reciclagem' } });
  expect(baixaComManut?.message ?? '').toMatch(/Conclua ou cancele a manutenção/);
  const { error: encerrou } = await bSup.rpc('encerrar_manutencao', { p_manutencao: manutId as string, p_status: 'concluida', p_dados: { custo: 350, observacoes: 'Trocado o cabo flat' } });
  expect(encerrou).toBeNull();
  expect((await banco.from('ativos').select('status').eq('id', id).single()).data?.status, 'volta em uso com a Clara').toBe('em_uso');
  expect((await banco.from('manutencoes').select('status, custo, concluida_em').eq('id', manutId as string).single()).data).toEqual({ status: 'concluida', custo: 350, concluida_em: hojeSP });

  // Devolução ao estoque antes da baixa (com motivo)
  const { error: devolveu } = await bSup.rpc('transferir_custodia', { p_ativo: id, p_para: null, p_motivo: 'Defeito na placa-mãe (E2E)' });
  expect(devolveu).toBeNull();
  expect((await banco.from('ativos').select('status, custodiante_id').eq('id', id).single()).data).toEqual({ status: 'disponivel', custodiante_id: null });

  // 5) Ficha 360 (administrador): o histórico completo na linha do tempo
  const adm = await sessao(browser, 'admin');
  ficha = await abrirFichaEquipamento(adm.page, tag, nome);
  await ficha.getByRole('tab', { name: /Custódia e histórico/ }).click();
  const linha = ficha.getByRole('listitem');
  await expect(linha.filter({ hasText: `Comprado de Dell Computadores do Brasil · NF ${nf}` })).toHaveCount(1);
  await expect(linha.filter({ hasText: 'Entregue a Gustavo Gestor' })).toHaveCount(1);
  await expect(linha.filter({ hasText: 'Devolvido por Gustavo Gestor' }).filter({ hasText: 'Repasse para a vendedora (E2E)' })).toHaveCount(1);
  await expect(linha.filter({ hasText: 'Entregue a Clara Colaboradora' })).toHaveCount(1);
  await expect(linha.filter({ hasText: 'Devolvido por Clara Colaboradora' }).filter({ hasText: 'Defeito na placa-mãe (E2E)' })).toHaveCount(1);
  await expect(linha.filter({ hasText: `Corretiva aberta: ${descManut}` })).toHaveCount(1);
  await expect(linha.filter({ hasText: `Manutenção concluída: ${descManut}` })).toHaveCount(1);

  // 6) Baixa pela tela (só o administrador): o valor contábil na data da baixa, calculado à mão
  const { error: supBaixa } = await bSup.rpc('baixar_ativo', { p_ativo: id, p_dados: { motivo: 'defeito', destino: 'reciclagem' } });
  expect(supBaixa?.message ?? '', 'suporte não dá baixa').toMatch(/Apenas o administrador/);
  await ficha.getByRole('button', { name: 'Dar baixa' }).click();
  const formBaixa = adm.page.getByRole('dialog').filter({ hasText: 'Confirmar baixa' }).last();
  await expect(formBaixa.getByText(/Valor contábil em/), 'valor contábil = compra − depreciação').toContainText(reais(CONTABIL));
  await expect(formBaixa.getByText(/Valor contábil em/)).toContainText(reais(VALOR));
  await expect(formBaixa.getByText(/Valor contábil em/)).toContainText(reais(DEPRECIACAO));
  await adm.page.locator(`#baixa-${id}-motivo`).selectOption('defeito');
  await adm.page.locator(`#baixa-${id}-destino`).selectOption('reciclagem');
  await formBaixa.getByRole('button', { name: 'Confirmar baixa' }).click();
  await adm.page.getByRole('alertdialog').getByRole('button', { name: 'Dar baixa', exact: true }).click();
  await expect.poll(async () => (await banco.from('ativos').select('status').eq('id', id).single()).data?.status).toBe('descartado');
  const { data: baixas } = await banco.from('ativo_baixas').select('motivo, destino, data_baixa, estornada_em').eq('ativo_id', id);
  expect(baixas).toEqual([{ motivo: 'defeito', destino: 'reciclagem', data_baixa: hojeSP, estornada_em: null }]);

  // O banco recusa alterar o equipamento baixado (por qualquer caminho)
  const { error: editaBaixado } = await bSup.from('ativos').update({ nome: 'Tentando renomear' }).eq('id', id);
  expect(editaBaixado?.message ?? '', 'editar o baixado').toMatch(/está baixado/);
  const { error: admEdita } = await banco.from('ativos').update({ localizacao_fisica: 'Outro lugar' }).eq('id', id);
  expect(admEdita?.message ?? '', 'nem o administrador edita sem estornar').toMatch(/está baixado/);
  const { error: transfBaixado } = await bSup.rpc('transferir_custodia', { p_ativo: id, p_para: 'e2e-colab' });
  expect(transfBaixado?.message ?? '').toMatch(/está baixado/);
  const { error: manutBaixado } = await bSup.rpc('abrir_manutencao', { p_ativo: id, p_dados: { descricao: 'x' } });
  expect(manutBaixado?.message ?? '').toMatch(/está baixado/);
  const { error: baixaDupla } = await banco.rpc('baixar_ativo', { p_ativo: id, p_dados: { motivo: 'obsoleto', destino: 'descarte' } });
  expect(baixaDupla?.message ?? '').toMatch(/já está baixado/);
  const { error: comprasBaixa } = await bCompras.rpc('baixar_ativo', { p_ativo: id, p_dados: { motivo: 'obsoleto', destino: 'descarte' } });
  expect(comprasBaixa, 'Compras não dá baixa').not.toBeNull();

  // 7) Exportação do inventário (administrador): sem baixados por padrão; com a opção, entra
  await adm.page.reload();
  await menu(adm.page).getByRole('button', { name: 'Equipamentos', exact: true }).click();
  const exportar = async (comBaixados: boolean) => {
    await adm.page.getByRole('button', { name: 'Exportar inventário' }).click();
    const jan = adm.page.getByRole('dialog').filter({ hasText: 'Escolha o que entra' });
    await expect(jan).toBeVisible();
    if (comBaixados) await jan.getByRole('checkbox', { name: /Incluir baixados/ }).first().check();
    const [arq] = await Promise.all([adm.page.waitForEvent('download'), jan.getByRole('button', { name: 'Exportar', exact: true }).click()]);
    return fs.readFileSync((await arq.path())!, 'utf8');
  };
  const sem = await exportar(false);
  expect(sem, 'o inventário exportado traz os equipamentos vigentes').toContain('E2E-NB-001');
  expect(sem, 'baixado fica fora do padrão').not.toContain(tag);
  const com = await exportar(true);
  expect(com, 'com "incluir baixados" o equipamento baixado entra').toContain(tag);

  // 8) Patrimônio e contábil (Compras): só leitura, valores batendo com a conta feita à mão
  const { data: contabeis, error: erroContabil } = await bCompras.rpc('ativos_contabeis');
  expect(erroContabil).toBeNull();
  const lista = (contabeis ?? []) as { id: string; tag: string; fiscal: Record<string, unknown>; baixas: unknown[] }[];
  const meu = lista.find((a) => a.id === id);
  expect(meu?.fiscal, 'Compras vê NF, valor e fornecedor').toMatchObject({ numeroNF: nf, valorCompra: VALOR, fornecedor: 'Dell Computadores do Brasil', dataAquisicao: aquisicao });
  expect(meu?.fiscal, 'sem o contato de suporte (dado da T.I.)').not.toHaveProperty('suporteContato');
  expect(meu?.baixas).toHaveLength(1);
  expect(lista.some((a) => a.tag === 'NORTE-NB-001'), 'nada da Filial Norte no contábil').toBe(false);
  const { data: comprasAltera } = await bCompras.from('ativos').update({ nome: 'Compras mexendo' }).eq('id', 'ast-nb-1').select('id');
  expect(comprasAltera ?? [], 'Compras não altera equipamento').toHaveLength(0);

  const compras = await sessao(browser, 'compras');
  await menu(compras.page).getByRole('button', { name: 'Patrimônio e contábil', exact: true }).click();
  await compras.page.locator('#busca-contabil-ti').fill(tag);
  const linhaContabil = compras.page.getByRole('row').filter({ hasText: tag });
  await expect(linhaContabil).toHaveCount(1);
  await expect(linhaContabil, 'vida útil de computador: 5 anos, 20% ao ano').toContainText('5 anos · 20%');
  await expect(linhaContabil, 'depreciação acumulada de 12 meses').toContainText(reais(DEPRECIACAO));
  await expect(linhaContabil, 'valor contábil na baixa').toContainText(reais(CONTABIL));
  await expect(linhaContabil).toContainText(`Baixado em ${dataBR(hojeSP)}`);
  await linhaContabil.getByRole('button', { name: tag }).click();
  const fichaContabil = compras.page.getByRole('dialog').filter({ hasText: 'só consulta' }).last();
  await expect(fichaContabil).toBeVisible();
  await expect(fichaContabil.getByText(reais(100)).first(), 'R$ 100,00 por mês (6000 / 60)').toBeVisible();
  await expect(fichaContabil.getByRole('button', { name: /^(Editar|Dar baixa|Transferir custódia|Estornar)/ }), 'Compras só consulta').toHaveCount(0);

  await Promise.all([sup.ctx.close(), gestor.ctx.close(), adm.ctx.close(), compras.ctx.close()]);
});

// =====================================================================================
test('equipamento de uso geral: fica no local, não vai para pessoa e todos da empresa veem sem valores', async ({ browser }) => {
  test.setTimeout(180_000);
  const id = `ast-sala-${marca}`;
  const tag = `E2E-SALA-${marca}`;
  const nome = `TV da sala de reunião E2E ${marca}`;
  const banco = await clienteDe('admin');
  const bSup = await clienteDe('suporte');

  const { error } = await bSup.from('ativos').insert({
    id, tag, nome, categoria: 'hardware', marca: 'LG', modelo: '55UR', serial_number: `SNSALA${marca}`, status: 'em_uso', uso_geral: true,
    unidade_id: 'uni-sp', localizacao_fisica: 'Sala de reunião 2 (E2E)', empresa_id: 'emp-0001',
    fiscal: { numeroNF: `NF-SALA-${marca}`, valorCompra: 3200, dataAquisicao: inicioMes(-1), fornecedor: 'Dell Computadores do Brasil' },
  } as never);
  expect(error).toBeNull();

  // Não fica com uma pessoa: nem pela função, nem direto na tabela
  const { error: entrega } = await bSup.rpc('transferir_custodia', { p_ativo: id, p_para: 'e2e-colab' });
  expect(entrega?.message ?? '').toMatch(/uso geral e não fica com uma pessoa/);
  const { error: direto } = await bSup.from('ativos').update({ custodiante_id: 'e2e-colab' }).eq('id', id);
  expect(direto?.message ?? '').toMatch(/uso geral/);
  // Unidade de outra empresa é recusada
  const { error: outraUnidade } = await bSup.from('ativos').update({ unidade_id: 'uni-inexistente' }).eq('id', id);
  expect(outraUnidade, 'unidade fora da empresa').not.toBeNull();

  // Todos da empresa veem o equipamento de uso geral, sem NF nem valor
  for (const p of ['colaborador', 'gestor', 'compras'] as Perfil[]) {
    const ve = (((await (await clienteDe(p)).rpc('ativos_visiveis')).data ?? []) as { id: string; fiscal: object }[]).find((a) => a.id === id);
    expect(ve, `${p} vê o uso geral`).toBeTruthy();
    expect(ve!.fiscal, `${p} não vê valores`).toEqual({});
  }

  // Manutenção do uso geral: volta "em uso" (no local), não "disponível"
  const { data: mId } = await bSup.rpc('abrir_manutencao', { p_ativo: id, p_dados: { tipo: 'preventiva', descricao: 'Limpeza e atualização (E2E)' } });
  expect((await banco.from('ativos').select('status').eq('id', id).single()).data?.status).toBe('manutencao');
  await bSup.rpc('encerrar_manutencao', { p_manutencao: mId as string, p_status: 'concluida', p_dados: {} });
  expect((await banco.from('ativos').select('status, custodiante_id').eq('id', id).single()).data).toEqual({ status: 'em_uso', custodiante_id: null });

  // Na tela (suporte): filtro "só uso geral", ficha com "Local e histórico" e sem "Transferir custódia"
  const sup = await sessao(browser, 'suporte');
  await menu(sup.page).getByRole('button', { name: 'Equipamentos', exact: true }).click();
  await sup.page.getByLabel('Filtrar por com quem fica').selectOption('uso_geral');
  await sup.page.locator('#inventario-busca').fill(tag);
  await sup.page.getByRole('button', { name: nome, exact: true }).filter({ visible: true }).first().click();
  const ficha = sup.page.getByRole('dialog').filter({ hasText: tag }).last();
  await expect(ficha.getByText('De uso de todos').first()).toBeVisible();
  await expect(ficha.getByRole('tab', { name: /Local e histórico/ })).toBeVisible();
  await expect(ficha.getByRole('button', { name: 'Transferir custódia' }), 'uso geral não muda de mãos').toHaveCount(0);
  await ficha.getByRole('tab', { name: /Local e histórico/ }).click();
  await expect(ficha.getByText('Sala de reunião 2 (E2E)').filter({ visible: true }).first()).toBeVisible();
  await expect(ficha.getByText('Matriz São Paulo').filter({ visible: true }).first()).toBeVisible();
  await sup.ctx.close();
});

// =====================================================================================
test('licenças e contratos: assentos, limite, renovação, faturas previstas e custos do setor do gestor', async ({ browser }) => {
  test.setTimeout(300_000);
  const banco = await clienteDe('admin');
  const bSup = await clienteDe('suporte');
  const bColab = await clienteDe('colaborador');
  const bGestor = await clienteDe('gestor');
  const bCompras = await clienteDe('compras');
  const bRh = await clienteDe('rh');
  const licId = `lic-ciclo-${marca}`;
  const licNome = `CRM Vendas E2E ${marca}`;
  const licTiId = `lic-ti-${marca}`;
  const ctrId = `ctr-ciclo-${marca}`;
  const DIA = 10;
  const VALOR_ASSENTO = 50;
  const renovaEm = iso(ANO, MES + 1, 5);

  // Gasto do setor do gestor antes de tudo (o que entrar depois é só deste teste)
  const totalGestor = async () => {
    const { data, error } = await bGestor.rpc('custos_area_gestor', { p_ano: ANO });
    expect(error).toBeNull();
    const ls = (data ?? []) as { area: string; realizado: number; a_pagar: number }[];
    return { area: ls[0]?.area, total: soma(ls.map((l) => Number(l.realizado) + Number(l.a_pagar))) };
  };
  const antes = await totalGestor();
  expect(antes.area ?? 'Comercial', 'o gestor vê o setor dele').toBe('Comercial');

  // 1) Licença com 3 assentos (3 × R$ 50 = R$ 150/mês), cobrança própria, do setor Comercial
  const { error: cadLic } = await banco.from('licencas_software').insert({
    id: licId, nome: licNome, fornecedor: 'Microsoft do Brasil', fornecedor_id: 'forn-ms', assentos_totais: 3, valor_mensal: 3 * VALOR_ASSENTO,
    forma_cobranca: 'propria', tipo_cobranca: 'mensal', data_renovacao: renovaEm, dia_vencimento: DIA, departamento_id: 'dep-com', empresa_id: 'emp-0001',
  } as never);
  expect(cadLic, 'administrador cadastra a licença').toBeNull();
  // Outra licença, do setor de T.I.: não pode entrar nos custos do Comercial
  const { error: cadLicTi } = await banco.from('licencas_software').insert({
    id: licTiId, nome: `Monitoramento T.I. E2E ${marca}`, fornecedor: 'Microsoft do Brasil', assentos_totais: 1, valor_mensal: 99,
    forma_cobranca: 'propria', tipo_cobranca: 'mensal', data_renovacao: renovaEm, dia_vencimento: DIA, departamento_id: 'dep-ti', empresa_id: 'emp-0001',
  } as never);
  expect(cadLicTi).toBeNull();
  const { error: comprasLic } = await bCompras.from('licencas_software').insert({ id: `${licId}-c`, nome: 'x', assentos_totais: 1, data_renovacao: renovaEm, empresa_id: 'emp-0001' } as never);
  expect(comprasLic, 'Compras não cadastra licença').not.toBeNull();

  // Faturas previstas da licença (a conta feita à mão: meses até hoje + 30 dias, dia 10, R$ 150)
  // Geradas já aqui: o app também gera ao entrar um perfil da T.I., com o valor do momento
  const comps = competenciasPrevistas(DIA);
  const faturasDe = async (campo: 'licenca_id' | 'contrato_id', valor: string) =>
    ((await banco.from('faturas').select('competencia, valor, status, vencimento').eq(campo, valor).neq('status', 'cancelada').order('competencia')).data ?? []) as { competencia: string; valor: number; status: string; vencimento: string }[];
  expect((await banco.rpc('gerar_faturas_previstas', { p_hoje: hojeSP })).error).toBeNull();
  const fLic = await faturasDe('licenca_id', licId);
  expect(fLic.map((f) => f.competencia), 'competências da licença').toEqual(comps);
  expect(fLic.every((f) => f.valor === 150 && f.status === 'a_pagar'), 'cada fatura da licença = 3 × R$ 50').toBe(true);
  expect(fLic.every((f) => f.vencimento >= hojeSP), 'vencimento nunca no passado').toBe(true);

  // 2) Assentos: atribuir até o limite; o 4º é recusado; repetido é recusado; colaborador não atribui
  for (const c of ['e2e-colab', 'e2e-gestor', 'e2e-rh']) {
    const { error } = await bSup.rpc('alocar_licenca', { p_licenca: licId, p_colaborador: c });
    expect(error, `assento para ${c}`).toBeNull();
  }
  const { error: quarto } = await bSup.rpc('alocar_licenca', { p_licenca: licId, p_colaborador: 'e2e-compras' });
  expect(quarto?.message ?? '', 'limite de assentos').toMatch(/Não há assentos livres/);
  const { error: repetido } = await bSup.rpc('alocar_licenca', { p_licenca: licId, p_colaborador: 'e2e-colab' });
  expect(repetido?.message ?? '').toMatch(/já possui assento/);
  const { error: colabAloca } = await bColab.rpc('alocar_licenca', { p_licenca: licId, p_colaborador: 'e2e-compras' });
  expect(colabAloca?.message ?? '').toMatch(/Apenas a T\.I\./);
  const { data: atrib } = await banco.from('licenca_atribuicoes').select('colaborador_id').eq('licenca_id', licId).is('fim', null);
  expect((atrib ?? []).map((a) => a.colaborador_id).sort(), 'histórico de atribuições').toEqual(['e2e-colab', 'e2e-gestor', 'e2e-rh']);

  // Visão por perfil: a pessoa vê só o próprio assento, sem valor; Compras não vê licença em que não está
  const doGestor = (((await bGestor.rpc('licencas_visiveis')).data ?? []) as { id: string; valor_mensal: number; colaboradores_ids: string[] }[]).find((l) => l.id === licId);
  expect(doGestor, 'o gestor vê a licença em que tem assento').toMatchObject({ valor_mensal: 0, colaboradores_ids: ['e2e-gestor'] });
  expect((((await bCompras.rpc('licencas_visiveis')).data ?? []) as { id: string }[]).some((l) => l.id === licId)).toBe(false);
  expect((await bColab.from('licencas_software').select('id').eq('id', licId)).data ?? [], 'tabela de licenças é só da T.I.').toHaveLength(0);
  const doRh = (((await bRh.rpc('licencas_visiveis')).data ?? []) as { id: string; valor_mensal: number }[]).find((l) => l.id === licId);
  expect(doRh?.valor_mensal, 'o RH vê sem valor').toBe(0);
  const daAdm = ((await banco.rpc('licencas_visiveis')).data ?? []) as { empresa_id: string }[];
  expect(daAdm.every((l) => l.empresa_id === 'emp-0001'), 'nenhuma licença de outra empresa').toBe(true);

  // Tela (suporte): "3 de 3 assentos em uso" e esgotado
  const sup = await sessao(browser, 'suporte');
  await menu(sup.page).getByRole('button', { name: 'Softwares e licenças', exact: true }).click();
  await sup.page.locator('#inventario-busca').fill(licNome);
  const cartao = sup.page.locator('div.cartao').filter({ has: sup.page.getByRole('button', { name: licNome, exact: true }) });
  await expect(cartao).toContainText('3 de 3');
  await expect(cartao.getByText('Esgotado')).toBeVisible();
  await expect(cartao, 'R$ 150,00 por mês (3 × R$ 50)').toContainText(reais(150));

  // 3) Liberar (com motivo) e ajustar o total (só o administrador; nunca abaixo do que está em uso)
  const { error: semMotivo } = await bSup.rpc('liberar_assento', { p_licenca: licId, p_colaborador: 'e2e-rh', p_motivo: '' });
  expect(semMotivo?.message ?? '').toMatch(/Informe o motivo/);
  const { error: liberou } = await bSup.rpc('liberar_assento', { p_licenca: licId, p_colaborador: 'e2e-rh', p_motivo: 'Mudou de função (E2E)' });
  expect(liberou).toBeNull();
  const { data: fechada } = await banco.from('licenca_atribuicoes').select('fim, motivo_remocao').eq('licenca_id', licId).eq('colaborador_id', 'e2e-rh').single();
  expect(fechada?.fim, 'atribuição fechada').not.toBeNull();
  expect(fechada?.motivo_remocao).toBe('Mudou de função (E2E)');
  const { error: supAjusta } = await bSup.rpc('ajustar_assentos_licenca', { p_licenca: licId, p_total: 5, p_valor_mensal: 250, p_motivo: 'Contratação nova' });
  expect(supAjusta?.message ?? '').toMatch(/Só o administrador/);
  const { error: abaixo } = await banco.rpc('ajustar_assentos_licenca', { p_licenca: licId, p_total: 1, p_valor_mensal: 50, p_motivo: 'Reduzir custo' });
  expect(abaixo?.message ?? '', 'não fica abaixo dos 2 em uso').toMatch(/não podem ser menos que os 2 em uso/);
  const { error: direto } = await banco.from('licencas_software').update({ assentos_totais: 10 }).eq('id', licId);
  expect(direto?.message ?? '', 'total só muda pela ação de ajuste').toMatch(/Ajustar total de assentos/);
  const { error: ajustou } = await banco.rpc('ajustar_assentos_licenca', { p_licenca: licId, p_total: 5, p_valor_mensal: 5 * VALOR_ASSENTO, p_motivo: 'Equipe comercial cresceu (E2E)' });
  expect(ajustou).toBeNull();
  expect((await banco.from('licencas_software').select('assentos_totais, valor_mensal, colaboradores_ids').eq('id', licId).single()).data).toEqual({
    assentos_totais: 5, valor_mensal: 250, colaboradores_ids: ['e2e-colab', 'e2e-gestor'],
  });
  // As previstas de meses futuros acompanham o valor novo; a do mês atual fica (migration 20270133000000)
  const valorLic = (c: string) => (c === inicioMes(0) ? 150 : 250);
  expect((await faturasDe('licenca_id', licId)).map((f) => [f.competencia, f.valor]), 'previstas depois do ajuste').toEqual(comps.map((c) => [c, valorLic(c)]));
  await sup.page.reload();
  await menu(sup.page).getByRole('button', { name: 'Softwares e licenças', exact: true }).click();
  await sup.page.locator('#inventario-busca').fill(licNome);
  await expect(cartao).toContainText('2 de 5');
  await expect(cartao, 'R$ 250,00 por mês (5 × R$ 50)').toContainText(reais(250));

  // 4) Renovação da licença pela ficha: +1 mês sobre a data atual
  await cartao.getByRole('button', { name: licNome, exact: true }).click();
  const fichaLic = sup.page.getByRole('dialog').filter({ hasText: licNome }).last();
  await fichaLic.getByRole('button', { name: 'Renovar', exact: true }).click();
  await sup.page.locator('button[form="form-renovar-licenca"]').click();
  const renovada = iso(ANO, MES + 2, 5);
  await expect.poll(async () => (await banco.from('licencas_software').select('data_renovacao').eq('id', licId).single()).data?.data_renovacao).toBe(renovada);
  await sup.ctx.close();

  // 5) Contrato de suporte do Comercial (R$ 800/mês) cobrindo um equipamento
  const { error: comprasCtr } = await bCompras.rpc('salvar_contrato', { p_contrato: { id: `${ctrId}-c`, fornecedor_id: 'forn-dell', tipo: 'suporte', descricao: 'x', inicio: hojeSP }, p_itens: [] });
  expect(comprasCtr?.message ?? '', 'Compras não cadastra contrato').toMatch(/Apenas a T\.I\./);
  const { error: salvou } = await bSup.rpc('salvar_contrato', {
    p_contrato: { id: ctrId, fornecedor_id: 'forn-dell', tipo: 'suporte', numero: `CT-${marca}`, descricao: `Suporte on-site Comercial ${marca}`, inicio: inicioMes(0), valor: 800, periodicidade: 'mensal', centro_custo: 'Comercial', dia_vencimento: DIA },
    p_itens: [{ ativo_id: 'ast-nb-1' }],
  });
  expect(salvou).toBeNull();
  expect((((await bSup.rpc('contratos_visiveis')).data ?? []) as { id: string }[]).some((c) => c.id === ctrId), 'suporte vê o contrato').toBe(true);
  expect(((await bCompras.rpc('contratos_visiveis')).data ?? []) as unknown[], 'contratos completos são só da T.I.').toHaveLength(0);

  // 6) Faturas previstas do contrato (mesma conta, R$ 800)
  const { error: gerou } = await banco.rpc('gerar_faturas_previstas', { p_hoje: hojeSP });
  expect(gerou).toBeNull();
  const fCtr = await faturasDe('contrato_id', ctrId);
  expect(fCtr.map((f) => f.competencia)).toEqual(comps);
  expect(fCtr.every((f) => f.valor === 800)).toBe(true);
  // Gerar de novo não duplica
  await banco.rpc('gerar_faturas_previstas', { p_hoje: hojeSP });
  expect((await faturasDe('licenca_id', licId)).length, 'sem fatura duplicada').toBe(comps.length);

  // Faturas por perfil: Compras consulta e não lança; suporte não paga; gestor e colaborador não leem
  expect(((await bCompras.from('faturas').select('id').eq('licenca_id', licId)).data ?? []).length, 'Compras consulta as faturas').toBe(comps.length);
  const { error: comprasFat } = await bCompras.from('faturas').insert({ licenca_id: licTiId, competencia: inicioMes(3), valor: 1, vencimento: inicioMes(3), empresa_id: 'emp-0001' } as never);
  expect(comprasFat, 'Compras não lança fatura').not.toBeNull();
  const { data: umaFat } = await banco.from('faturas').select('id').eq('contrato_id', ctrId).limit(1).single();
  const { error: supPaga } = await bSup.from('faturas').update({ status: 'paga', valor_pago: 800, data_pagamento: hojeSP } as never).eq('id', umaFat!.id);
  expect(supPaga, 'suporte não marca fatura como paga').not.toBeNull();
  for (const p of ['gestor', 'colaborador'] as Perfil[]) {
    expect(((await (await clienteDe(p)).from('faturas').select('id').eq('contrato_id', ctrId)).data ?? []).length, `${p} não lê faturas`).toBe(0);
  }

  // 7) Custos do meu setor (gestor): entra a licença do Comercial e o contrato do Comercial; a da T.I. não
  const depois = await totalGestor();
  // A tela é do ano: só as competências deste ano entram (em dezembro, a de janeiro fica para o ano que vem)
  const doAno = (l: string[]) => l.filter((c) => c.startsWith(`${ANO}-`));
  const esperado = soma([antes.total, ...doAno(comps).map(valorLic), ...doAno(comps).map(() => 800)]);
  expect(depois.total, `gasto do Comercial = antes + ${doAno(comps).length} × (150 + 800)`).toBe(esperado);
  for (const p of ['colaborador', 'compras'] as Perfil[]) {
    const { data } = await (await clienteDe(p)).rpc('custos_area_gestor', { p_ano: ANO });
    expect(data ?? [], `${p} não é gestor de equipe: sem custos de setor`).toHaveLength(0);
  }

  // 8) Renovação do contrato: novo valor a partir do mês que vem; o anterior termina na véspera
  const { error: comprasRenova } = await bCompras.rpc('renovar_contrato', { p_contrato: ctrId, p_inicio: inicioMes(1), p_fim: null as never, p_valor: 900 });
  expect(comprasRenova, 'Compras não renova contrato').not.toBeNull();
  const { data: novoId, error: renovou } = await bSup.rpc('renovar_contrato', { p_contrato: ctrId, p_inicio: inicioMes(1), p_fim: null as never, p_valor: 900, p_numero: `CT-${marca}-R1` });
  expect(renovou).toBeNull();
  const { data: velho } = await banco.from('contratos').select('fim').eq('id', ctrId).single();
  expect(velho?.fim, 'o anterior termina no último dia deste mês').toBe(ultimoDiaDoMes(inicioMes(0)));
  const { data: novo } = await banco.from('contratos').select('valor, inicio, renovado_de, status').eq('id', novoId as string).single();
  expect(novo).toEqual({ valor: 900, inicio: inicioMes(1), renovado_de: ctrId, status: 'ativo' });
  expect(((await banco.from('contrato_itens').select('ativo_id').eq('contrato_id', novoId as string)).data ?? []).map((i) => i.ativo_id), 'itens cobertos copiados').toEqual(['ast-nb-1']);
  const { error: renovaDeNovo } = await bSup.rpc('renovar_contrato', { p_contrato: ctrId, p_inicio: inicioMes(2), p_fim: null as never, p_valor: 950 });
  expect(renovaDeNovo?.message ?? '').toMatch(/já foi renovado/);
  await banco.rpc('gerar_faturas_previstas', { p_hoje: hojeSP });
  const fVelho = await faturasDe('contrato_id', ctrId);
  expect(fVelho.map((f) => f.competencia), 'o anterior fica só com este mês (o resto é cancelado)').toEqual([inicioMes(0)]);
  const fNovo = await faturasDe('contrato_id', novoId as string);
  expect(fNovo.map((f) => f.competencia), 'o novo gera a partir do mês de início').toEqual(competenciasPrevistas(DIA, inicioMes(1)));
  expect(fNovo.every((f) => f.valor === 900), 'com o valor renovado').toBe(true);

  // Tela do gestor: "Gasto" é a soma do setor (realizado + a pagar), igual à conta do banco
  const final = await totalGestor();
  const esperadoFinal = soma([antes.total, ...doAno(comps).map(valorLic), 800, ...doAno(competenciasPrevistas(DIA, inicioMes(1))).map(() => 900)]);
  expect(final.total, 'gasto depois da renovação').toBe(esperadoFinal);
  const g = await sessao(browser, 'gestor');
  await menu(g.page).getByRole('button', { name: 'Custos do meu setor', exact: true }).click();
  await expect(g.page.getByText(/Comercial · orçamento de T\.I\./)).toBeVisible();
  await expect(g.page.getByText(reais(final.total)).first(), 'o gasto mostrado bate com a conta').toBeVisible();
  // O gestor não tem as telas da T.I. nem os contratos
  await expect(menu(g.page).getByRole('button', { name: /^(Softwares e licenças|Contratos|Equipamentos)$/ })).toHaveCount(0);
  await g.ctx.close();
});

// Achado do E2E (21/12, gravidade ALTA — cálculo), CORRIGIDO na migration 20270133000000: as faturas previstas
// (automáticas, a pagar) de meses futuros não acompanhavam o ajuste de assentos/valor da licença: depois de
// 3 × R$ 50 (R$ 150) → 5 × R$ 50 (R$ 250), a do mês seguinte seguia R$ 150 e os custos ficavam R$ 100/mês abaixo.
// Este teste garante a correção: a do mês seguinte passa a R$ 250.
test('licença: fatura prevista futura acompanha o ajuste de assentos e valor', async () => {
  const banco = await clienteDe('admin');
  const id = `lic-ajuste-${marca}`;
  await banco.from('licencas_software').insert({
    id, nome: `Ajuste E2E ${marca}`, fornecedor: 'Microsoft do Brasil', assentos_totais: 3, valor_mensal: 150,
    forma_cobranca: 'propria', tipo_cobranca: 'mensal', data_renovacao: iso(ANO, MES + 1, 5), dia_vencimento: 1, empresa_id: 'emp-0001',
  } as never);
  await banco.rpc('gerar_faturas_previstas', { p_hoje: hojeSP });
  const { error } = await banco.rpc('ajustar_assentos_licenca', { p_licenca: id, p_total: 5, p_valor_mensal: 250, p_motivo: 'Equipe cresceu (E2E)' });
  expect(error).toBeNull();
  await banco.rpc('gerar_faturas_previstas', { p_hoje: hojeSP });
  const { data } = await banco.from('faturas').select('valor').eq('licenca_id', id).eq('competencia', inicioMes(1)).neq('status', 'cancelada');
  expect(data?.map((f) => f.valor), 'a prevista do mês que vem usa o valor novo').toEqual([250]);
});
