// Admissão de ponta a ponta trocando de login a cada perfil:
// RH pede → suporte da T.I. monta e executa o checklist na ordem (Microsoft 365 com licença,
// notebook, acessório, termo) → colaborador novo entra e assina → administrador da T.I. conclui.
// Confere inventário (custódia), licença ocupada, histórico, notificação e o que cada perfil NÃO vê.
import { expect, test, type Browser } from '@playwright/test';
import { expandirMenu, abrirMenu, clienteDe, entrar, menu, semRealtime, type Perfil } from '../apoio/comum';
import { abrirProcessoDe, assinarComoTI, escolherOpcao, passo, pedirAdmissao } from '../apoio/processo';

const marca = Date.now();
const nome = `Helena Admitida ${marca}`;
const email = `helena${marca}@demo.e2e.test`;

async function logar(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

test('admissão: RH pede, suporte executa o checklist, colaborador assina e o administrador conclui', async ({ browser }) => {
  test.setTimeout(300_000);

  // O administrador da T.I. já está no sistema quando o RH pede (recebe a notificação ao vivo)
  const adm = await logar(browser, 'admin');

  // 1) RH: pede a admissão só com Microsoft 365 (Google e Slack desmarcados) e o gestor
  const rh = await logar(browser, 'rh');
  await pedirAdmissao(rh.page, nome, email, {
    jaLogado: true,
    gestor: /Gustavo Gestor/,
    antesDeEnviar: async (p) => {
      for (const conta of ['Google Workspace', 'Slack']) {
        const b = p.getByRole('button', { name: new RegExp(`^. ${conta}`) });
        if ((await b.getAttribute('aria-pressed')) === 'true') await b.click();
        await expect(b).toHaveAttribute('aria-pressed', 'false');
      }
      // A conta Microsoft 365 já traz a licença cadastrada (ocupa o assento ao registrar)
      const m365 = p.getByRole('button', { name: /^. Microsoft 365/ });
      await expect(m365).toHaveAttribute('aria-pressed', 'true');
      await expect(m365).toContainText('Microsoft 365 Business Standard');
    },
  });
  // Depois de enviar, o RH vê a ficha do pedido: acompanha, mas não executa o checklist da T.I.
  const fichaRh = rh.page.getByRole('dialog', { name: `Admissão de ${nome}` });
  await expect(fichaRh).toBeVisible({ timeout: 15_000 });
  await expect(fichaRh.getByText(/A T\.I\. ainda não montou o checklist/)).toBeVisible();
  await expect(rh.page.getByRole('button', { name: 'Montar checklist' })).toHaveCount(0);
  await expect(rh.page.getByRole('button', { name: /^Concluir admissão/ })).toHaveCount(0);

  if (!semRealtime) {
    await adm.page.getByRole('button', { name: /^Notificações: \d+ não lida/ }).click({ timeout: 20_000 });
    await expect(adm.page.getByText(/^Nova admissão/).first()).toBeVisible();
    await adm.page.keyboard.press('Escape');
  }

  // 2) Suporte da T.I.: recebe, monta o checklist e executa na ordem
  const sup = await logar(browser, 'suporte');
  const pop = await abrirProcessoDe(sup.page, nome);
  await pop.getByRole('button', { name: 'Montar checklist' }).click();
  await expect(pop.getByText(/^0 de \d+/).first()).toBeVisible();
  // Etapas na ordem: cadastro, plataforma (Microsoft 365), contas, equipamentos
  // (o contador "0 de 1" vem colado no texto do título: compara pelo começo)
  const titulos = await pop.getByRole('region', { name: 'Checklist de admissão' }).getByRole('heading', { level: 4 }).allTextContents();
  const etapa = (nomeEtapa: string) => titulos.findIndex((t) => t.trim().startsWith(nomeEtapa));
  expect(etapa('Cadastro'), titulos.join(' | ')).toBe(0);
  expect(etapa('Microsoft 365'), titulos.join(' | ')).toBeGreaterThan(etapa('Cadastro'));
  expect(etapa('Equipamentos'), titulos.join(' | ')).toBeGreaterThan(etapa('Microsoft 365'));
  expect(etapa('Google Workspace'), 'Google e Slack não foram pedidos').toBe(-1);

  // Sem termo, a admissão não conclui
  await expect(pop.getByRole('button', { name: 'Concluir admissão' })).toBeDisabled();

  // Cadastro da pessoa: cria também o login com senha provisória
  await pop.getByRole('button', { name: /^Cadastrar Helena/ }).click();
  await pop.getByRole('button', { name: 'Cadastrar e concluir o passo' }).click();
  await expect(pop.getByText('Login criado', { exact: true })).toBeVisible();
  const senhaProvisoria = (await pop.locator('code.select-all').first().innerText()).trim();
  expect(senhaProvisoria.length).toBeGreaterThanOrEqual(10);
  await pop.getByRole('button', { name: 'Pronto' }).click();

  // Conta Microsoft 365 com a licença no mesmo passo
  await expect(passo(pop, 'Microsoft 365')).toContainText(/ocupa 1 assento de Microsoft 365 Business Standard/);
  await passo(pop, 'Microsoft 365').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Microsoft 365').getByRole('button', { name: /^Desfazer/ })).toBeVisible();

  // Notebook do estoque
  await escolherOpcao(passo(pop, 'Notebook').locator('select').first(), /E2E-NB-005/);
  await passo(pop, 'Notebook').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Notebook').getByRole('button', { name: /^Desfazer/ })).toBeVisible();

  // Fone de ouvido: sem item no estoque → "não se aplica" com motivo
  await pop.getByRole('button', { name: 'Mais ações do passo Fone de ouvido' }).click();
  await sup.page.getByRole('menuitem', { name: /Não se aplica/ }).click();
  await sup.page.getByLabel('Motivo').fill('Gestor confirmou que não precisa (E2E)');
  await sup.page.getByRole('button', { name: 'Marcar', exact: true }).click();
  await expect(passo(pop, 'Fone de ouvido').getByRole('button', { name: /^Desfazer/ })).toBeVisible();

  // Acessório sem baixa no estoque
  await passo(pop, 'Suporte para notebook').getByRole('button', { name: 'Registrar' }).click();
  await expect(passo(pop, 'Suporte para notebook').getByRole('button', { name: /^Desfazer/ })).toBeVisible();

  // Termo de entrega: gerado, aguardando assinatura → concluir continua bloqueado
  await pop.getByRole('button', { name: /^Conferir itens e gerar/ }).click();
  const condicoes = pop.getByRole('combobox', { name: /^Condição de/ });
  for (let i = 0; i < (await condicoes.count()); i++) await condicoes.nth(i).selectOption('bom');
  await pop.getByRole('checkbox', { name: /Conferi os itens/ }).check();
  await pop.getByRole('button', { name: 'Gerar termo', exact: true }).click();
  await expect(pop.getByRole('button', { name: 'Abrir termo' }).first()).toBeVisible();
  await expect(pop.getByText(/aguardando assinatura/).first()).toBeVisible();
  await expect(pop.getByRole('button', { name: 'Concluir admissão' })).toBeDisabled();
  await sup.ctx.close();

  // O equipamento já está com a pessoa nova (custódia) e a licença ocupada
  const banco = await clienteDe('admin');
  const { data: nova } = await banco.from('colaboradores').select('id, status').eq('email', email).single();
  expect(nova?.id).toBeTruthy();
  const novaId = nova!.id as string;
  await expect
    .poll(async () => (await banco.from('ativos').select('status, custodiante_id').eq('tag', 'E2E-NB-005').single()).data)
    .toMatchObject({ status: 'em_uso', custodiante_id: novaId });
  const { data: lic } = await banco.from('licencas_software').select('colaboradores_ids').eq('id', 'lic-m365').single();
  expect(lic?.colaboradores_ids as string[]).toContain(novaId);
  const { data: custodia } = await banco.from('historico_custodia').select('colaborador_id, data_devolucao').eq('ativo_id', 'ast-nb-5');
  expect(custodia?.some((h) => h.colaborador_id === novaId && !h.data_devolucao), 'histórico de custódia aberto para a pessoa nova').toBe(true);

  // 3) O que cada perfil NÃO vê/não faz (banco, com o login de cada um)
  const { data: chamado } = await banco.from('chamados').select('id, status').eq('tipo', 'onboarding').ilike('titulo', `%${marca}%`).single();
  expect(chamado?.id).toBeTruthy();
  for (const perfil of ['colaborador', 'gestor', 'compras'] as const) {
    const c = await clienteDe(perfil);
    const { data } = await c.from('chamados').select('id').eq('id', chamado!.id);
    expect(data ?? [], `${perfil} não lê o processo de admissão`).toHaveLength(0);
    const { data: itens } = await c.from('processo_itens').select('id').eq('chamado_id', chamado!.id);
    expect(itens ?? [], `${perfil} não lê o checklist`).toHaveLength(0);
  }
  const rhBanco = await clienteDe('rh');
  const { data: itensRh } = await rhBanco.from('processo_itens').select('id, status').eq('chamado_id', chamado!.id);
  expect(itensRh!.length, 'o RH acompanha o checklist').toBeGreaterThan(0);
  const pendenteRh = itensRh!.find((i) => i.status === 'pendente') ?? itensRh![0];
  const { data: alterado } = await rhBanco.from('processo_itens').update({ observacao: 'RH tentando mexer' }).eq('id', pendenteRh.id).select('id');
  expect(alterado ?? [], 'o RH não altera passo do checklist da T.I.').toHaveLength(0);
  const { data: outraEmpresa } = await rhBanco.from('ativos').select('id').eq('id', 'ast-norte-1');
  expect(outraEmpresa ?? [], 'nada da Filial Norte').toHaveLength(0);

  // 4) Colaborador novo: entra com a senha provisória, troca a senha e assina o termo
  const ctxNova = await browser.newContext();
  const colab = await ctxNova.newPage();
  await entrar(colab, { email, senha: senhaProvisoria, uid: '', colaboradorId: null, nome });
  await expect(colab.getByText('Primeiro acesso: troque a senha provisória')).toBeVisible();
  const definitiva = `Helena${marca}x`;
  await colab.locator('#nova-senha').fill(definitiva);
  await colab.locator('#confirma-senha').fill(definitiva);
  await colab.getByRole('button', { name: 'Salvar senha e entrar' }).click();
  // Colaborador não tem Admissões e desligamentos nem Pedidos da T.I. no menu
  await expandirMenu(colab);
  await expect(menu(colab).getByRole('button', { name: /^Admissões e desligamentos/ })).toHaveCount(0);
  await abrirMenu(colab, /^Meu perfil/, 'Minha área');
  await expect(colab.getByText(/Você tem \d+ termos? para ler e assinar/)).toBeVisible();
  // O notebook entregue aparece para ela
  await expect(colab.getByText('E2E-NB-005').first()).toBeVisible();
  await colab.getByRole('button', { name: 'Ler e assinar' }).click();
  await colab.getByRole('button', { name: 'Li e concordo' }).click();
  await colab.getByRole('alertdialog').getByRole('button').last().click();
  await expect(colab.getByText(/colaborador ✓/)).toBeVisible({ timeout: 15_000 });
  await ctxNova.close();

  // 5) Administrador da T.I.: o termo vale com as duas assinaturas (colaborador + T.I.);
  //    só a da colaboradora ainda não libera a conclusão
  await adm.page.reload();
  const pop2 = await abrirProcessoDe(adm.page, nome);
  await expect(pop2.getByRole('button', { name: 'Concluir admissão' })).toBeDisabled();
  await assinarComoTI(adm.page);
  await expect(pop2.getByRole('button', { name: 'Concluir admissão' })).toBeEnabled({ timeout: 15_000 });
  await pop2.getByRole('button', { name: 'Concluir admissão' }).click();
  await pop2.getByRole('alertdialog').getByRole('button', { name: /Concluir/ }).click();
  await expect(pop2.getByText('Concluído').first()).toBeVisible({ timeout: 15_000 });

  // Histórico do processo: passos registrados por quem fez
  await pop2.getByRole('tab', { name: 'Histórico' }).click();
  const historico = pop2.getByRole('region', { name: 'Atendimento' }).getByRole('listitem');
  await expect(historico.filter({ hasText: 'Chamado aberto' }).filter({ hasText: 'Rita RH' })).toHaveCount(1);
  await expect(historico.filter({ hasText: 'Sergio Suporte' }).first()).toBeVisible();
  await expect(historico.filter({ hasText: /encerrado/ }).filter({ hasText: 'Ana Admin' })).toHaveCount(1);

  await expect
    .poll(async () => (await banco.from('chamados').select('status').eq('id', chamado!.id).single()).data?.status)
    .toBe('resolvido');
  const { data: termo } = await banco
    .from('termos_responsabilidade')
    .select('status_assinatura, forma_assinatura, aceite_colaborador_em, aceite_ti_em')
    .eq('chamado_id', chamado!.id)
    .eq('tipo', 'entrega')
    .single();
  expect(termo, 'termo assinado eletronicamente pelas duas partes').toMatchObject({ status_assinatura: 'assinado', forma_assinatura: 'eletronica' });
  expect(termo?.aceite_colaborador_em && termo?.aceite_ti_em).toBeTruthy();
  const { data: eventos } = await banco.from('processo_eventos').select('acao').eq('chamado_id', chamado!.id);
  expect(eventos!.length, 'histórico do processo gravado no banco').toBeGreaterThan(3);

  // O processo concluído não aceita passo novo (trava do banco)
  const { error: erroNovo } = await banco.from('processo_itens').insert({ chamado_id: chamado!.id, tipo: 'tarefa', titulo: 'Passo depois de concluir', sugerido_por: 'ti', status: 'pendente', ordem: 99 });
  expect(erroNovo?.message ?? '', 'processo encerrado recusa passo novo').toMatch(/encerrado/);

  await Promise.all([adm.ctx.close(), rh.ctx.close()]);
});
