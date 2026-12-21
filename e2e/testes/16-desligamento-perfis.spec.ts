// Desligamento de ponta a ponta trocando de login a cada perfil (Olga, da carga fictícia:
// conta Microsoft 365, licença Microsoft 365 Business Standard e notebook com ela).
// RH pede → suporte da T.I.: bloquear acessos primeiro → destino da caixa e dos arquivos
// (com AGENDAMENTO: encerrar a conta e liberar a licença continuam travados) → encerrar conta
// → liberar licença por último → devolução do notebook → recibo (trava até as duas
// assinaturas) → Olga assina antes de perder o login → administrador conclui.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { clienteDe, entrar, escolherData, menu, semRealtime, usuarios, type Perfil } from '../apoio/comum';
import { abrirProcessoDe, assinarComoTI, escolherOpcao, passo, pedirDesligamento } from '../apoio/processo';

async function logar(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

/** Janela "confirmar movimento": marca as confirmações e clica no botão final. */
async function confirmarMovimento(page: Page, botao: string) {
  const janela = page.getByRole('alertdialog').last();
  const caixas = janela.getByRole('checkbox');
  for (let i = 0; i < (await caixas.count()); i++) await caixas.nth(i).check();
  await janela.getByRole('button', { name: botao, exact: true }).click();
}

const isoDaqui = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test('desligamento: RH pede, T.I. segue a ordem segura com agendamento, Olga assina o recibo e o administrador conclui', async ({ browser }) => {
  test.setTimeout(300_000);
  const banco = await clienteDe('admin');
  const olga = usuarios.desligada;

  // O administrador da T.I. já está no sistema (notificação ao vivo do pedido do RH)
  const adm = await logar(browser, 'admin');

  // 1) RH: pede o desligamento com redirecionamento do e-mail e dos arquivos para o gestor
  const rh = await logar(browser, 'rh');
  await pedirDesligamento(rh.page, /Olga Offboarding/, '2026-12-30', { redirecionarPara: /Gustavo Gestor/, drivePara: /Gustavo Gestor/ });
  const fichaRh = rh.page.getByRole('dialog').filter({ hasText: /Offboarding & Desligamento: Olga/ });
  await expect(fichaRh).toBeVisible({ timeout: 15_000 });
  await expect(rh.page.getByRole('button', { name: 'Montar checklist' })).toHaveCount(0);
  await rh.ctx.close();

  if (!semRealtime) {
    await adm.page.getByRole('button', { name: /^Notificações: \d+ não lida/ }).click({ timeout: 20_000 });
    await expect(adm.page.getByText(/^Novo desligamento/).first()).toBeVisible();
    await adm.page.keyboard.press('Escape');
  }

  const { data: chamado } = await banco.from('chamados').select('id').eq('tipo', 'offboarding').ilike('titulo', '%Olga%').single();
  expect(chamado?.id).toBeTruthy();

  // 2) Suporte da T.I.: monta o checklist na ordem segura
  const sup = await logar(browser, 'suporte');
  const pop = await abrirProcessoDe(sup.page, 'Olga Offboarding');
  await pop.getByRole('button', { name: 'Montar checklist' }).click();
  await expect(pop.getByText(/^0 de 6/).first()).toBeVisible();
  const ordem = ['Bloquear acessos', 'Caixa de e-mail (Microsoft 365)', 'Arquivos do OneDrive', 'Microsoft 365', 'Microsoft 365 Business Standard', 'Notebook Lenovo ThinkPad E14'];
  const { data: itens } = await banco.from('processo_itens').select('titulo, tipo, ordem').eq('chamado_id', chamado!.id).order('ordem');
  expect(itens!.map((i) => i.titulo), 'ordem dos passos: bloqueio, dados, conta, licença por último, equipamento').toEqual(ordem);
  // O RH sugeriu o destino: aparece no passo
  await expect(passo(pop, 'Caixa de e-mail (Microsoft 365)')).toContainText(/RH sugere .* Gustavo Gestor/);

  // Encerrar a conta e liberar a licença estão travados enquanto o destino dos dados não sai
  await expect(passo(pop, 'Microsoft 365')).toContainText(/Antes de encerrar a conta/);
  await expect(passo(pop, 'Microsoft 365 Business Standard')).toContainText(/Antes de liberar a licença/);
  await passo(pop, 'Microsoft 365 Business Standard').getByRole('button', { name: 'Liberar assento' }).click();
  await expect(passo(pop, 'Microsoft 365 Business Standard').getByRole('alert')).toContainText(/Antes de liberar a licença/);
  await expect(passo(pop, 'Microsoft 365 Business Standard').getByRole('button', { name: /^Desfazer/ })).toHaveCount(0);
  // O aviso diz exatamente quais passos faltam
  await expect(passo(pop, 'Microsoft 365 Business Standard')).toContainText('"Caixa de e-mail (Microsoft 365)" e "Arquivos do OneDrive"');

  // A trava vale também NO BANCO: marcar pelo cliente do banco (sem a tela) é recusado
  const bancoSup = await clienteDe('suporte');
  const { data: passosBanco } = await bancoSup.from('processo_itens').select('id, tipo').eq('chamado_id', chamado!.id);
  const idConta = passosBanco!.find((i) => i.tipo === 'encerrar_recurso')!.id;
  const idLicenca = passosBanco!.find((i) => i.tipo === 'liberar_licenca')!.id;
  const direto = await bancoSup.from('processo_itens').update({ status: 'feito' }).eq('id', idConta).select('id');
  expect(direto.error?.message, 'banco recusa encerrar a conta antes do destino dos dados').toMatch(/^Antes de encerrar a conta do Microsoft 365/);
  const pelaFuncao = await bancoSup.rpc('registrar_item_processo', { p_item: idLicenca, p_status: 'feito' });
  expect(pelaFuncao.error?.message, 'banco recusa liberar a licença antes do destino dos dados').toMatch(/^Antes de liberar a licença do Microsoft 365/);
  expect((await banco.from('licencas_software').select('colaboradores_ids').eq('id', 'lic-m365').single()).data?.colaboradores_ids).toContain('e2e-off');

  // Bloquear acessos primeiro (feito no painel de cada plataforma e confirmado aqui)
  const bloquear = passo(pop, 'Bloquear acessos');
  await expect(bloquear.getByRole('link', { name: 'Microsoft 365 admin' })).toBeVisible();
  await bloquear.getByRole('button', { name: 'Feito' }).click();
  await expect(bloquear.getByRole('button', { name: /^Desfazer/ })).toBeVisible();
  // 1º passo da T.I.: quem fez vira o técnico do processo e sai de "Aguardando a T.I."
  await expect
    .poll(async () => (await banco.from('chamados').select('status, tecnico_responsavel_nome').eq('id', chamado!.id).single()).data)
    .toMatchObject({ status: 'em_andamento', tecnico_responsavel_nome: expect.any(String) });

  // AGENDAR o destino da caixa: o passo continua pendente e o encerramento segue travado
  const dataAgenda = isoDaqui(3);
  const [a, m, d] = dataAgenda.split('-');
  await pop.getByRole('button', { name: 'Mais ações do passo Caixa de e-mail (Microsoft 365)' }).click();
  await sup.page.getByRole('menuitem', { name: /^Agendar/ }).click();
  const agenda = sup.page.getByRole('dialog', { name: 'Agendar passo' });
  // Mesmo calendário do resto do sistema (CampoData)
  await escolherData(sup.page, agenda.locator('#agenda-data'), dataAgenda);
  await agenda.locator('#agenda-obs').fill('Aguardando o gestor dizer quem fica com a caixa (E2E)');
  await agenda.getByRole('button', { name: 'Agendar', exact: true }).click();
  await expect(agenda).toBeHidden();
  await expect(passo(pop, 'Caixa de e-mail (Microsoft 365)')).toContainText(`Agendado para ${d}/${m}`);
  await expect(passo(pop, 'Microsoft 365')).toContainText(/Aguardando o destino dos dados \(agendado para/);
  await expect(passo(pop, 'Microsoft 365 Business Standard')).toContainText(/Aguardando o destino dos dados/);
  await passo(pop, 'Microsoft 365 Business Standard').getByRole('button', { name: 'Liberar assento' }).click();
  await expect(passo(pop, 'Microsoft 365 Business Standard').getByRole('alert')).toContainText(/Aguardando o destino dos dados|Antes de liberar/);
  const { data: lembrete } = await banco.from('lembretes').select('vence_em, status').eq('chamado_id', chamado!.id).eq('status', 'aberto');
  expect(lembrete?.some((l) => l.vence_em === `${a}-${m}-${d}`), 'o agendamento vira lembrete').toBe(true);
  // A licença continua ocupada pela Olga
  expect((await banco.from('licencas_software').select('colaboradores_ids').eq('id', 'lic-m365').single()).data?.colaboradores_ids).toContain('e2e-off');

  // Resolve o destino: caixa e arquivos transferidos para o gestor
  for (const titulo of ['Caixa de e-mail (Microsoft 365)', 'Arquivos do OneDrive']) {
    const p = passo(pop, titulo);
    await p.getByRole('combobox', { name: 'Destino' }).selectOption({ label: 'Transferir para outra pessoa' });
    await escolherOpcao(p.getByRole('combobox', { name: 'Quem recebe' }), /Gustavo Gestor/);
    await p.getByRole('button', { name: 'Registrar' }).click();
    await expect(p.getByRole('button', { name: /^Desfazer/ })).toBeVisible();
  }
  // Destino resolvido: o lembrete do agendamento sai da fila
  await expect
    .poll(async () => (await banco.from('lembretes').select('id').eq('chamado_id', chamado!.id).eq('status', 'aberto')).data?.length ?? -1)
    .toBe(0);

  // Encerrar a conta (destino Suspender) e, por último, liberar a licença
  const conta = passo(pop, 'Microsoft 365');
  await expect(conta).not.toContainText(/Antes de encerrar a conta/);
  await conta.getByRole('combobox', { name: 'Destino' }).selectOption({ label: 'Suspender' });
  await conta.getByRole('button', { name: 'Registrar' }).click();
  await confirmarMovimento(sup.page, 'Registrar');
  await expect(conta.getByRole('button', { name: /^Desfazer/ })).toBeVisible();

  await passo(pop, 'Microsoft 365 Business Standard').getByRole('button', { name: 'Liberar assento' }).click();
  await confirmarMovimento(sup.page, 'Liberar assento');
  await expect(passo(pop, 'Microsoft 365 Business Standard').getByRole('button', { name: /^Desfazer/ })).toBeVisible();

  // Devolução do notebook em bom estado: volta ao estoque
  await passo(pop, 'Notebook Lenovo ThinkPad E14').getByRole('button', { name: 'Devolvido em bom estado' }).click();
  await expect(passo(pop, 'Notebook Lenovo ThinkPad E14').getByRole('button', { name: /^Desfazer/ })).toBeVisible();
  await expect
    .poll(async () => (await banco.from('ativos').select('status, custodiante_id').eq('id', 'ast-nb-olga').single()).data)
    .toMatchObject({ status: 'disponivel', custodiante_id: null });

  // Recibo de devolução: sem gerar, concluir bloqueado; gerado e não assinado, continua bloqueado
  await expect(pop.getByRole('button', { name: 'Concluir desligamento' })).toBeDisabled();
  // (a condição de cada item já veio da devolução registrada no passo)
  await pop.getByRole('button', { name: /^Conferir itens e gerar/ }).click();
  await pop.getByRole('checkbox', { name: /Conferi os itens/ }).check();
  await pop.getByRole('button', { name: 'Gerar recibo', exact: true }).click();
  await expect(pop.getByRole('button', { name: /^Abrir (termo|recibo)$/ }).first()).toBeVisible();
  await expect(pop.getByRole('button', { name: 'Concluir desligamento' })).toBeDisabled();
  await expect(pop.getByText(/o recibo de devolução precisa estar gerado e assinado/)).toBeVisible();
  await sup.ctx.close();

  // 3) Olga ainda entra (o login só cai na conclusão) e assina o recibo
  const ctxOlga = await browser.newContext();
  const pOlga = await ctxOlga.newPage();
  await entrar(pOlga, 'desligada');
  await menu(pOlga).getByRole('button', { name: /^Meu perfil/ }).click();
  await expect(pOlga.getByText(/Você tem \d+ termos? para ler e assinar/)).toBeVisible();
  await pOlga.getByRole('button', { name: 'Ler e assinar' }).click();
  await pOlga.getByRole('button', { name: 'Li e concordo' }).click();
  await pOlga.getByRole('alertdialog').getByRole('button').last().click();
  await expect(pOlga.getByText(/colaborador ✓/)).toBeVisible({ timeout: 15_000 });
  // Olga não vê o processo dela nem o checklist (só RH e T.I.)
  const bancoOlga = await clienteDe('desligada');
  expect((await bancoOlga.from('chamados').select('id').eq('id', chamado!.id)).data ?? []).toHaveLength(0);
  await ctxOlga.close();

  // 4) Quem não é RH/T.I. não lê o desligamento; o RH lê mas não altera
  for (const perfil of ['colaborador', 'gestor', 'compras'] as const) {
    const c = await clienteDe(perfil);
    expect((await c.from('chamados').select('id').eq('id', chamado!.id)).data ?? [], `${perfil} não lê o desligamento`).toHaveLength(0);
    expect((await c.from('processo_itens').select('id').eq('chamado_id', chamado!.id)).data ?? [], `${perfil} não lê o checklist`).toHaveLength(0);
  }
  const rhBanco = await clienteDe('rh');
  const { data: alteradoRh } = await rhBanco.from('chamados').update({ status: 'resolvido' }).eq('id', chamado!.id).select('id');
  expect(alteradoRh ?? [], 'o RH não conclui o processo pelo banco').toHaveLength(0);

  // 5) Administrador: assina o recibo como T.I. e conclui
  await adm.page.reload();
  const pop2 = await abrirProcessoDe(adm.page, 'Olga Offboarding');
  await expect(pop2.getByRole('button', { name: 'Concluir desligamento' })).toBeDisabled();
  await assinarComoTI(adm.page);
  await expect(pop2.getByRole('button', { name: 'Concluir desligamento' })).toBeEnabled({ timeout: 15_000 });
  await pop2.getByRole('button', { name: 'Concluir desligamento' }).click();
  await pop2.getByRole('alertdialog').getByRole('button', { name: /Concluir/ }).click();
  await expect(pop2.getByText('Concluído').first()).toBeVisible({ timeout: 15_000 });

  // Conferências finais: pessoa desligada, licença liberada, conta encerrada, notebook no estoque
  await expect
    .poll(async () => (await banco.from('colaboradores').select('status').eq('id', 'e2e-off').single()).data?.status)
    .not.toBe('ativo');
  const { data: licFinal } = await banco.from('licencas_software').select('colaboradores_ids').eq('id', 'lic-m365').single();
  expect(licFinal?.colaboradores_ids ?? [], 'assento liberado').not.toContain('e2e-off');
  const { data: atrib } = await banco.from('licenca_atribuicoes').select('fim').eq('licenca_id', 'lic-m365').eq('colaborador_id', 'e2e-off');
  expect(atrib?.every((x) => x.fim), 'atribuição da licença encerrada no histórico de assentos').toBe(true);
  const { data: rec } = await banco.from('colaborador_recursos').select('status').eq('id', 'rec-olga-m365').single();
  expect(rec?.status, 'conta Microsoft 365 encerrada').not.toBe('ativo');
  const { data: custodia } = await banco.from('historico_custodia').select('data_devolucao').eq('ativo_id', 'ast-nb-olga').eq('colaborador_id', 'e2e-off');
  expect(custodia?.some((h) => h.data_devolucao), 'histórico de custódia fechado na devolução').toBe(true);
  const { data: recibo } = await banco.from('termos_responsabilidade').select('status_assinatura').eq('chamado_id', chamado!.id).eq('tipo', 'devolucao').single();
  expect(recibo?.status_assinatura).toBe('assinado');

  // O login da Olga deixa de entrar
  const ctxDepois = await browser.newContext();
  const bloqueado = await ctxDepois.newPage();
  await bloqueado.goto('/#entrar');
  const dlg = bloqueado.getByRole('dialog', { name: 'Entrar no Nexus' });
  await dlg.getByLabel('E-mail').fill(olga.email);
  await dlg.getByLabel('Senha').fill(olga.senha);
  await dlg.getByRole('button', { name: 'Entrar', exact: true }).click();
  // Achado 7: a pessoa desligada não entra e lê "acesso encerrado" (não "peça à T.I. para
  // cadastrar seu e-mail"), venha a recusa do login (cartão da landing) ou do cadastro (página de login)
  await expect(bloqueado.getByRole('alert').filter({ hasText: 'Seu acesso foi encerrado. Fale com o RH ou a T.I. da empresa.' })).toBeVisible({ timeout: 15_000 });
  await expect(menu(bloqueado), 'não entra no sistema').toHaveCount(0);
  await Promise.all([ctxDepois.close(), adm.ctx.close()]);
});
