// Cancelar um desligamento já iniciado (migration 20270146000000_cancelar_desligamento.sql).
// Cada teste cria a própria pessoa (com um notebook sob a custódia dela), então não depende
// da carga fictícia nem da ordem dos outros arquivos.
//  - T.I. cancela com motivo e com passo já feito (devolução); a pessoa segue ativa, o
//    notebook NÃO volta sozinho (fica disponível) e o lembrete de reverter aparece;
//    a T.I. reverte o passo e o notebook volta para a pessoa; dá para abrir outro desligamento.
//  - Quem não pode cancelar (colaborador, gestor) é recusado pelo banco; o RH não cancela
//    depois que a T.I. já fez passo; sem motivo ou sem ciência do passo feito, não cancela.
import { expect, test, type Browser } from '@playwright/test';
import { clienteDe, entrar, type Perfil } from '../apoio/comum';
import { abrirProcessoDe, passo, pedirDesligamento } from '../apoio/processo';

async function logar(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

const isoDaqui = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Cria, pelo banco da T.I., uma pessoa ativa com um notebook em uso com ela. */
async function criarPessoaComNotebook(ts: number, sufixo: string) {
  const admin = await clienteDe('admin');
  const id = `e2e-canc-${sufixo}-${ts}`;
  const nome = `Caio ${sufixo} ${ts}`;
  const nomeAtivo = `Notebook ${sufixo} ${ts}`;
  const ativoId = `ast-canc-${sufixo}-${ts}`;
  const { error: erroColab } = await admin.from('colaboradores').insert({
    id,
    matricula: `E2EC-${sufixo}-${ts}`,
    nome,
    email: `caio.${sufixo.toLowerCase()}.${ts}@demo.e2e.test`,
    cargo: 'Analista de teste',
    setor_id: 'dep-com',
    status: 'ativo',
    role: 'colaborador',
    data_admissao: '2025-01-10',
    gestor_id: 'e2e-gestor',
    tipo_vinculo: 'colaborador',
    empresa_id: 'emp-0001',
  });
  expect(erroColab, 'a T.I. cria a pessoa de teste').toBeNull();
  const { error: erroAtivo } = await admin.from('ativos').insert({
    id: ativoId,
    tag: `E2EC-${sufixo}-${ts}`,
    nome: nomeAtivo,
    categoria: 'hardware',
    marca: 'Dell',
    modelo: 'Latitude 5430',
    serial_number: `E2EC${sufixo}${ts}`,
    status: 'em_uso',
    localizacao_fisica: 'Comercial',
    custodiante_id: id,
    empresa_id: 'emp-0001',
  });
  expect(erroAtivo, 'a T.I. cria o notebook de teste com a pessoa').toBeNull();
  return { id, nome, nomeAtivo, ativoId, admin };
}

/** O RH pede o desligamento da pessoa; devolve o código do processo criado. */
async function rhPedeDesligamento(browser: Browser, nome: string, colabId: string): Promise<string> {
  const rh = await logar(browser, 'rh');
  await pedirDesligamento(rh.page, new RegExp(nome), isoDaqui(5));
  await expect(rh.page.getByRole('dialog', { name: new RegExp(`Desligamento de ${nome.split(' ')[0]}`) })).toBeVisible({ timeout: 15_000 });
  await rh.ctx.close();
  const banco = await clienteDe('admin');
  const { data, error } = await banco.from('chamados').select('id, codigo').eq('colaborador_id', colabId).eq('tipo', 'offboarding').neq('status', 'cancelado');
  expect(error).toBeNull();
  expect(data).toHaveLength(1);
  return data![0].id;
}

test('T.I. cancela desligamento com passo feito: pessoa segue ativa, notebook fica onde está até reverter, histórico e novo desligamento', async ({ browser }) => {
  test.setTimeout(240_000);
  const ts = Date.now();
  const { id: colabId, nome, nomeAtivo, ativoId, admin } = await criarPessoaComNotebook(ts, 'Um');
  const chamadoId = await rhPedeDesligamento(browser, nome, colabId);

  // T.I. monta o checklist e devolve o notebook em bom estado (passo feito)
  const sup = await logar(browser, 'suporte');
  const pop = await abrirProcessoDe(sup.page, nome);
  await pop.getByRole('button', { name: 'Montar checklist' }).click();
  await expect(pop.getByText(/^0 de \d+/).first()).toBeVisible();
  await passo(pop, nomeAtivo).getByRole('button', { name: 'Devolvido em bom estado' }).click();
  await expect(passo(pop, nomeAtivo).getByRole('button', { name: /^Desfazer/ })).toBeVisible();
  await expect
    .poll(async () => (await admin.from('ativos').select('custodiante_id, status').eq('id', ativoId).single()).data)
    .toMatchObject({ custodiante_id: null, status: 'disponivel' });

  // Cancelar com motivo e descrição; o passo feito precisa ser confirmado para reverter
  await pop.getByRole('button', { name: 'Cancelar desligamento', exact: true }).click();
  const janela = sup.page.getByRole('dialog', { name: /Cancelar desligamento/ }).last();
  await expect(janela).toBeVisible();
  await expect(janela.getByText(/Estes passos já foram feitos/)).toBeVisible();
  await janela.getByRole('combobox').selectOption({ index: 1 });
  await janela.getByRole('textbox', { name: /Descreva o motivo/ }).fill('Gestor pediu para manter a contratação (E2E)');
  // Sem a ciência do passo feito, a tela não cancela
  await janela.getByRole('button', { name: 'Cancelar processo', exact: true }).click();
  await expect(janela.getByText(/Confirme que vai reverter/)).toBeVisible();
  await janela.getByRole('checkbox', { name: /Vou reverter esses itens/ }).check();
  await janela.getByRole('button', { name: 'Cancelar processo', exact: true }).click();
  await expect(janela).toBeHidden({ timeout: 15_000 });

  // Banco: cancelado, com motivo; a pessoa continua ativa; o notebook não volta sozinho
  await expect
    .poll(async () => (await admin.from('chamados').select('status, cancelamento_detalhe').eq('id', chamadoId).single()).data)
    .toMatchObject({ status: 'cancelado', cancelamento_detalhe: 'Gestor pediu para manter a contratação (E2E)' });
  expect((await admin.from('colaboradores').select('status').eq('id', colabId).single()).data?.status).toBe('ativo');
  expect((await admin.from('ativos').select('custodiante_id').eq('id', ativoId).single()).data?.custodiante_id).toBeNull();
  // Lembrete para reverter o que já foi feito
  const { data: lembretes } = await admin.from('lembretes').select('titulo, status').eq('chamado_id', chamadoId);
  expect(lembretes?.some((l) => /^Reverter passos do processo cancelado/.test(l.titulo) && l.status === 'aberto'), 'lembrete de reverter').toBe(true);

  // Tela: cancelado, com o motivo e o que falta reverter
  await expect(pop.getByText('Gestor pediu para manter a contratação (E2E)').first()).toBeVisible({ timeout: 15_000 });
  await expect(pop.getByText(/Processo cancelado: falta reverter 1 passo/)).toBeVisible();

  // T.I. reverte o passo: o notebook volta para a pessoa
  await passo(pop, nomeAtivo).getByRole('button', { name: /^Reverter/ }).click();
  const confirma = sup.page.getByRole('alertdialog').last();
  await confirma.getByRole('textbox').fill('Cancelamento: notebook volta para a pessoa (E2E)');
  await confirma.getByRole('button', { name: 'Reverter', exact: true }).click();
  await expect
    .poll(async () => (await admin.from('ativos').select('custodiante_id, status').eq('id', ativoId).single()).data)
    .toMatchObject({ custodiante_id: colabId, status: 'em_uso' });
  await expect
    .poll(async () => (await admin.from('chamados').select('status').eq('id', chamadoId).single()).data?.status)
    .toBe('cancelado');
  await sup.ctx.close();

  // Depois do cancelamento dá para abrir outro desligamento da mesma pessoa
  const novoChamado = await rhPedeDesligamento(browser, nome, colabId);
  expect(novoChamado).not.toBe(chamadoId);
  expect((await admin.from('chamados').select('status').eq('id', chamadoId).single()).data?.status).toBe('cancelado');
});

test('quem não pode cancelar é recusado; o RH não cancela depois de passo da T.I.; motivo e ciência são exigidos', async ({ browser }) => {
  test.setTimeout(240_000);
  const ts = Date.now();
  const { id: colabId, nome } = await criarPessoaComNotebook(ts, 'Dois');
  const chamadoId = await rhPedeDesligamento(browser, nome, colabId);

  // Colaborador e gestor não cancelam (o banco recusa)
  for (const perfil of ['colaborador', 'gestor'] as const) {
    const c = await clienteDe(perfil);
    const { error } = await c.rpc('cancelar_processo', { p_chamado: chamadoId, p_motivo: 'outro', p_detalhe: 'Tentativa de teste', p_ciente: false });
    expect(error, `${perfil} não cancela o desligamento`).not.toBeNull();
    expect(error?.message).toMatch(/Apenas a T\.I\. ou o RH/);
  }

  // Sem descrição do motivo, nem a T.I. cancela
  const sup = await logar(browser, 'suporte');
  const bancoSup = await clienteDe('suporte');
  const semMotivo = await bancoSup.rpc('cancelar_processo', { p_chamado: chamadoId, p_motivo: 'outro', p_detalhe: '   ', p_ciente: false });
  expect(semMotivo.error?.message ?? '', 'cancelar exige a descrição do motivo').toMatch(/descreva o motivo/i);

  // A T.I. marca a tarefa "Bloquear acessos" como feita (já é um passo feito)
  const pop = await abrirProcessoDe(sup.page, nome);
  await pop.getByRole('button', { name: 'Montar checklist' }).click();
  await expect(pop.getByText(/^0 de \d+/).first()).toBeVisible();
  await passo(pop, 'Bloquear acessos').getByRole('button', { name: 'Feito' }).click();
  await expect(passo(pop, 'Bloquear acessos').getByRole('button', { name: /^Desfazer/ })).toBeVisible();

  // Com passo feito, a T.I. só cancela confirmando a reversão
  const semCiencia = await bancoSup.rpc('cancelar_processo', { p_chamado: chamadoId, p_motivo: 'outro', p_detalhe: 'Sem ciência do passo', p_ciente: false });
  expect(semCiencia.error?.message ?? '', 'passo feito sem ciência não cancela').toMatch(/já foram feitos/);

  // O RH não cancela depois que a T.I. fez passo (pela função: recusado com a mensagem)
  const bancoRh = await clienteDe('rh');
  const rhCancela = await bancoRh.rpc('cancelar_processo', { p_chamado: chamadoId, p_motivo: 'outro', p_detalhe: 'RH tentando cancelar', p_ciente: true });
  expect(rhCancela.error?.message ?? '', 'o RH não cancela com passo da T.I.').toMatch(/A T\.I\. já fez passos/);
  // Também pela tela: o RH não vê o botão de cancelar
  const rh = await logar(browser, 'rh');
  await abrirProcessoDe(rh.page, nome);
  await expect(rh.page.getByRole('button', { name: 'Cancelar desligamento', exact: true })).toHaveCount(0);
  await rh.ctx.close();

  // Sem a ciência explícita, a T.I. cancela pelo banco só com o passo confirmado
  const ok = await bancoSup.rpc('cancelar_processo', { p_chamado: chamadoId, p_motivo: 'outro', p_detalhe: 'Cancelado com ciência (E2E)', p_ciente: true });
  expect(ok.error).toBeNull();
  await expect
    .poll(async () => (await bancoSup.from('chamados').select('status').eq('id', chamadoId).single()).data?.status)
    .toBe('cancelado');
  await sup.ctx.close();
});
