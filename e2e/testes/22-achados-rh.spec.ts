// 22/12 · Achados do teste "como usuário" (RH): agindo pela tela, perfil a perfil.
// 12/42: o RH edita o pedido já enviado e cancela com motivo (o banco registra na conversa);
//        desligamento pede o TIPO; o RH não cancela depois de a T.I. fazer passo com efeito.
// 16:    destinos coerentes por passo (caixa de e-mail: encaminhar/compartilhada/resposta automática;
//        "Suspender" só para conta).
// 17:    cartão "Pedido do RH" lista o que vai ser recolhido/encerrado, com a situação.
// 14:    Meu perfil mostra contas (Google, Slack...) e acessórios, não só a licença.
// Gestor: o cartão do pedido mostra "Gestor(a)" com nome e cargo.
import { expect, test, type Browser } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, type Perfil } from '../apoio/comum';
import { abrirProcessoDe, escolherOpcao, passo, pedirAdmissao, pedirDesligamento } from '../apoio/processo';

const marca = Date.now();

async function logar(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

test('admissão: RH edita o pedido enviado (com motivo na conversa) e depois cancela', async ({ browser }) => {
  test.setTimeout(180_000);
  const banco = await clienteDe('admin');
  const nome = `Paula Pedido ${marca}`;

  const rh = await logar(browser, 'rh');
  await pedirAdmissao(rh.page, nome, `paula${marca}@demo.e2e.test`, { jaLogado: true, gestor: /Gustavo Gestor/ });
  const ficha = rh.page.getByRole('dialog', { name: `Admissão de ${nome}` });
  await expect(ficha).toBeVisible({ timeout: 15_000 });
  // Gestor no cartão do pedido: nome e cargo
  await expect(ficha.getByRole('region', { name: 'Pedido do RH' })).toContainText('Gustavo Gestor · Gerente comercial');

  // Editar pedido: troca o cargo, com motivo
  await ficha.getByRole('button', { name: 'Editar pedido' }).click();
  const edicao = rh.page.getByRole('dialog', { name: /^Editar pedido de admissão/ });
  await edicao.getByLabel('Cargo').fill('Coordenadora comercial');
  await edicao.getByLabel(/^Motivo da alteração/).fill('Promovida antes de começar (E2E)');
  await edicao.getByRole('button', { name: 'Salvar alterações do pedido' }).click();
  await expect(edicao).toBeHidden({ timeout: 15_000 });

  const { data: chamado } = await banco
    .from('chamados')
    .select('id, titulo, onboarding')
    .eq('tipo', 'onboarding')
    .ilike('titulo', `%${nome}%`)
    .single();
  expect(chamado!.titulo).toBe(`Admissão & Kit de Entrada: ${nome} (Coordenadora comercial)`);
  expect((chamado!.onboarding as { cargo: string }).cargo).toBe('Coordenadora comercial');
  const { data: msgs } = await banco.from('chamado_mensagens').select('texto').eq('chamado_id', chamado!.id);
  expect(msgs!.some((m) => /Pedido alterado: .*cargo.*Motivo: Promovida antes de começar \(E2E\)/.test(m.texto as string)), 'a alteração vai para a conversa').toBe(true);

  // Cancelar com motivo (nenhum passo feito pela T.I.)
  await ficha.getByRole('button', { name: 'Cancelar admissão' }).click();
  const cancelar = rh.page.getByRole('dialog', { name: /^Cancelar admissão/ });
  await cancelar.getByLabel('Motivo *', { exact: true }).selectOption({ index: 1 });
  await cancelar.getByLabel('Descreva o motivo *').fill('Candidata desistiu da vaga (E2E)');
  await cancelar.getByRole('button', { name: 'Cancelar processo' }).click();
  await expect(cancelar).toBeHidden({ timeout: 15_000 });
  await expect
    .poll(async () => (await banco.from('chamados').select('status').eq('id', chamado!.id).single()).data?.status)
    .toBe('cancelado');
  await rh.ctx.close();
});

test('desligamento: tipo obrigatório, destinos coerentes, RH não cancela depois de passo feito e cartão mostra o recolhido', async ({ browser }) => {
  test.setTimeout(240_000);
  const banco = await clienteDe('admin');
  // Paulo recebe uma conta Slack (vira passo "encerrar conta", que tem efeito)
  const idSlack = `r22-paulo-slack-${marca}`;
  expect((await banco.from('colaborador_recursos').insert({ id: idSlack, colaborador_id: 'e2e-sem-login', tipo: 'conta', nome: 'Slack' })).error).toBeNull();

  // RH: o tipo do desligamento é obrigatório (o helper escolhe "Pedido de demissão")
  const rh = await logar(browser, 'rh');
  await pedirDesligamento(rh.page, /Paulo Sem Login/, '2027-01-15', { redirecionarPara: /Gustavo Gestor/, drivePara: /Gustavo Gestor/, tipo: /Pedido de demiss/ });
  const ficha = rh.page.getByRole('dialog', { name: /Desligamento de Paulo Sem Login/ });
  await expect(ficha).toBeVisible({ timeout: 15_000 });
  await expect(ficha.getByRole('region', { name: 'Pedido do RH' })).toContainText('Pedido de demissão');
  await expect(ficha.getByRole('region', { name: 'Pedido do RH' })).toContainText('Arquivos (Drive/OneDrive)');
  const { data: chamado } = await banco
    .from('chamados')
    .select('id, offboarding')
    .eq('tipo', 'offboarding')
    .eq('colaborador_id', 'e2e-sem-login')
    .not('status', 'in', '(resolvido,cancelado)')
    .single();
  expect((chamado!.offboarding as { tipoDesligamento: string }).tipoDesligamento).toBe('pedido_demissao');

  // RH edita o último dia antes do checklist
  await ficha.getByRole('button', { name: 'Editar pedido' }).click();
  const edicao = rh.page.getByRole('dialog', { name: /^Editar pedido de desligamento/ });
  await edicao.getByLabel('Tipo de desligamento').selectOption({ label: 'Acordo entre as partes' });
  await edicao.getByRole('button', { name: 'Salvar alterações do pedido' }).click();
  await expect(edicao).toBeHidden({ timeout: 15_000 });
  await expect
    .poll(async () => ((await banco.from('chamados').select('offboarding').eq('id', chamado!.id).single()).data?.offboarding as { tipoDesligamento?: string })?.tipoDesligamento)
    .toBe('acordo');
  await rh.ctx.close();

  // Suporte: monta o checklist; a caixa de e-mail não oferece "Suspender"
  const sup = await logar(browser, 'suporte');
  const pop = await abrirProcessoDe(sup.page, 'Paulo Sem Login');
  await pop.getByRole('button', { name: 'Montar checklist' }).click();
  await expect(pop.getByText(/^0 de \d+/).first()).toBeVisible();
  const caixa = passo(pop, 'Caixa de e-mail');
  const opcoes = await caixa.getByRole('combobox', { name: 'Destino' }).locator('option').allInnerTexts();
  expect(opcoes).toContain('Encaminhar os e-mails para outra pessoa');
  expect(opcoes).toContain('Converter em caixa compartilhada');
  expect(opcoes).toContain('Resposta automática (avisa quem escrever)');
  expect(opcoes).not.toContain('Suspender');
  // 22/12: a sugestão do RH tem o nome clicável (abre a ficha 360)
  await expect(caixa.getByRole('button', { name: 'Gustavo Gestor', exact: true })).toBeVisible();
  // Encaminhar pede quem recebe; a T.I. escolhe OUTRA pessoa (o RH sugeriu Gustavo)
  await caixa.getByRole('combobox', { name: 'Destino' }).selectOption({ label: 'Encaminhar os e-mails para outra pessoa' });
  await escolherOpcao(caixa.getByRole('combobox', { name: 'Quem recebe' }), /Clara Colaboradora/);
  await caixa.getByRole('button', { name: 'Registrar' }).click();
  await expect(caixa.getByRole('button', { name: /^Desfazer/ })).toBeVisible();
  // 22/12: processo e cartão do pedido mostram a sugestão e o destino real, com os nomes clicáveis
  await expect(caixa).toContainText('RH sugeriu Gustavo Gestor · T.I. encaminhou para Clara Colaboradora');
  const pedidoRh = pop.getByRole('region', { name: 'Pedido do RH' });
  await expect(pedidoRh).toContainText('RH sugeriu Gustavo Gestor · T.I. encaminhou para Clara Colaboradora');
  await expect(pedidoRh.getByRole('button', { name: 'Paulo Sem Login', exact: true })).toBeVisible();
  // Ficha 360 de quem DE FATO recebeu: "Recebe os e-mails encaminhados de Paulo Sem Login"
  await pedidoRh.getByRole('button', { name: 'Clara Colaboradora', exact: true }).click();
  const fichaClara = sup.page.getByRole('dialog').filter({ has: sup.page.getByRole('tablist', { name: 'Seções da ficha da pessoa' }) }).last();
  await expect(fichaClara.getByRole('region', { name: 'Recebido de quem saiu' })).toContainText('Recebe os e-mails encaminhados de Paulo Sem Login');
  await fichaClara.getByRole('button', { name: 'Fechar', exact: true }).first().click();
  // Quem foi só sugerido não ganha nada na própria ficha (Gustavo aparece no e-mail e no Drive)
  await pedidoRh.getByRole('button', { name: 'Gustavo Gestor', exact: true }).first().click();
  const fichaGustavo = sup.page.getByRole('dialog').filter({ has: sup.page.getByRole('tablist', { name: 'Seções da ficha da pessoa' }) }).last();
  await expect(fichaGustavo).toContainText('Gerente comercial');
  await expect(fichaGustavo.getByText(/de Paulo Sem Login/)).toHaveCount(0);
  await fichaGustavo.getByRole('button', { name: 'Fechar', exact: true }).first().click();
  // Encerrar a conta Slack (passo com efeito): a partir daqui o RH não cancela mais sozinho
  const slack = passo(pop, 'Slack');
  const destinosConta = await slack.getByRole('combobox', { name: 'Destino' }).locator('option').allInnerTexts();
  expect(destinosConta).toContain('Suspender');
  await slack.getByRole('combobox', { name: 'Destino' }).selectOption({ label: 'Suspender' });
  await slack.getByRole('button', { name: 'Registrar' }).click();
  const janela = sup.page.getByRole('alertdialog').last();
  if (await janela.isVisible().catch(() => false)) {
    const caixas = janela.getByRole('checkbox');
    for (let i = 0; i < (await caixas.count()); i++) await caixas.nth(i).check();
    await janela.getByRole('button', { name: 'Registrar', exact: true }).click();
  }
  await expect(slack.getByRole('button', { name: /^Desfazer/ })).toBeVisible();
  await sup.ctx.close();

  const rh2 = await logar(browser, 'rh');
  await abrirMenu(rh2.page, /^Admissões e desligamentos/, 'Pessoas');
  await rh2.page.getByPlaceholder(/Buscar pessoa ou código/).fill('Paulo Sem Login');
  await rh2.page.getByRole('button', { name: /^Abrir o processo/ }).first().click();
  const ficha2 = rh2.page.getByRole('dialog').first();
  await expect(ficha2.getByRole('button', { name: 'Editar pedido' })).toBeVisible();
  await expect(ficha2.getByRole('button', { name: 'Cancelar desligamento' })).toHaveCount(0);
  await expect(ficha2.getByText(/Para cancelar, a T\.I\. já fez passos/)).toBeVisible();
  // Redirecionar e-mails já virou passo: travado no formulário
  await ficha2.getByRole('button', { name: 'Editar pedido' }).click();
  const edicao2 = rh2.page.getByRole('dialog', { name: /^Editar pedido de desligamento/ });
  await expect(edicao2.getByRole('checkbox', { name: 'Redirecionar e-mails' })).toBeDisabled();
  await edicao2.getByRole('button', { name: 'Voltar' }).click();
  // O cartão do pedido lista o que a T.I. encerrou, com a situação (não zera depois do passo)
  await expect(ficha2.getByText(/Lista do checklist/)).toBeVisible();
  await expect(ficha2.getByRole('region', { name: 'Pedido do RH' })).toContainText('Slack · encerrado');
  await rh2.ctx.close();

  // A trava vale no banco: o RH não cancela pela função
  const bancoRh = await clienteDe('rh');
  const r = await bancoRh.rpc('cancelar_processo', { p_chamado: chamado!.id, p_motivo: 'outro', p_detalhe: 'Tentativa direta (E2E)', p_ciente: true });
  expect(r.error?.message).toMatch(/^A T\.I\. já fez passos/);

  // Limpeza: a T.I. cancela com ciência (deixa o Paulo como estava para outros testes)
  const bancoAdm = await clienteDe('admin');
  const c = await bancoAdm.rpc('cancelar_processo', { p_chamado: chamado!.id, p_motivo: 'outro', p_detalhe: 'Limpeza do teste E2E', p_ciente: true });
  expect(c.error).toBeNull();
});

test('Meu perfil: mostra contas, grupos e acessórios recebidos, não só a licença', async ({ browser }) => {
  test.setTimeout(120_000);
  const banco = await clienteDe('admin');
  const ids = [`r22-slack-${marca}`, `r22-grupo-${marca}`, `r22-suporte-${marca}`];
  const { error } = await banco.from('colaborador_recursos').insert([
    { id: ids[0], colaborador_id: 'e2e-colab', tipo: 'conta', nome: 'Slack', identificador: 'clara.slack' },
    { id: ids[1], colaborador_id: 'e2e-colab', tipo: 'grupo_email', nome: 'vendas@demo.e2e.test' },
    { id: ids[2], colaborador_id: 'e2e-colab', tipo: 'acessorio', nome: 'Suporte de notebook' },
  ]);
  expect(error).toBeNull();
  try {
    const colab = await logar(browser, 'colaborador');
    await abrirMenu(colab.page, /^Meu perfil/, 'Minha área');
    await expect(colab.page.getByText('Slack', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(colab.page.getByText(/Conta · clara\.slack/)).toBeVisible();
    await expect(colab.page.getByText('vendas@demo.e2e.test', { exact: true })).toBeVisible();
    await expect(colab.page.getByLabel('Acessórios com você')).toContainText('Suporte de notebook');
    await colab.ctx.close();
  } finally {
    await banco.from('colaborador_recursos').delete().in('id', ids);
  }
});
