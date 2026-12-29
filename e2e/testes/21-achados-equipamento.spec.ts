// Achados do teste "como usuário" (22/12) · equipamento, termo, manutenção e licença.
// Cada cenário cria os próprios dados (marca única) e confere na tela e no banco:
//   1  termo: a T.I. que assina vira o responsável do documento (não quem gerou)
//   3  Atendimento: manutenção aberta com Gustavo mostra "Com: Clara" depois do repasse
//   4  baixado: a ficha diz "Baixado", sem empréstimo/entrega
//   5  cadastro sem aba Fiscal: sem data de compra e sem garantia inventadas
//   6/7 linha do tempo: devolução antes da nova entrega, justificativa e "por quem"
//   8  "Dar baixa" no ⋯ da lista: o suporte recebe o motivo
//   45 manutenção concluída: corrigir e desfazer
//   47 licença: valor no Resumo
//   48 baixa por venda com R$ 0,00 é recusada (tela e banco)
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, type Perfil } from '../apoio/comum';

const marca = Date.now();

async function sessao(browser: Browser, perfil: Perfil) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await entrar(page, perfil);
  return { ctx, page };
}

async function abrirFichaEquipamento(page: Page, tag: string, nome: string, status?: string) {
  await abrirMenu(page, 'Equipamentos', 'Inventário');
  // baixado não aparece no filtro padrão: o usuário escolhe "Baixados"
  if (status) await page.getByLabel('Filtrar por status').selectOption(status);
  await page.locator('#inventario-busca').fill(tag);
  await page.getByRole('button', { name: nome, exact: true }).filter({ visible: true }).first().click();
  const ficha = page.getByRole('dialog').filter({ hasText: tag }).last();
  await expect(ficha).toBeVisible();
  return ficha;
}

/** Cria um notebook em estoque pela API da T.I. (suporte), sem NF */
async function novoNotebook(sufixo: string) {
  const bSup = await clienteDe('suporte');
  const id = `ast-ach-${sufixo}-${marca}`;
  const tag = `E2E-ACH-${sufixo}-${marca}`;
  const nome = `Notebook Achados ${sufixo} ${marca}`;
  const { error } = await bSup.from('ativos').insert({
    id, tag, nome, categoria: 'hardware', marca: 'Dell', modelo: 'Latitude', serial_number: `SNACH${sufixo}${marca}`,
    status: 'disponivel', localizacao_fisica: 'Sala da T.I.', local_id: 'loc-estoque-ti', empresa_id: 'emp-0001',
  } as never);
  expect(error, 'suporte cadastra o notebook').toBeNull();
  return { id, tag, nome };
}

// =====================================================================================
test('repasse com manutenção aberta: "Com" atual, linha do tempo em ordem com justificativa e autor, corrigir e desfazer a conclusão', async ({ browser }) => {
  test.setTimeout(240_000);
  const banco = await clienteDe('admin');
  const bSup = await clienteDe('suporte');
  const { id, tag, nome } = await novoNotebook('REP');

  // Entrega a Gustavo, abre manutenção com ele, repassa a Clara com justificativa
  expect((await bSup.rpc('transferir_custodia', { p_ativo: id, p_para: 'e2e-gestor' })).error).toBeNull();
  const desc = `Teclado falhando (E2E ${marca})`;
  const { data: manutId, error: abriu } = await bSup.rpc('abrir_manutencao', { p_ativo: id, p_dados: { tipo: 'corretiva', descricao: desc, custo: 100 } });
  expect(abriu).toBeNull();
  expect(
    (await bSup.rpc('transferir_custodia', { p_ativo: id, p_para: 'e2e-colab', p_motivo: 'Repasse (E2E)', p_observacao: 'Troca de função aprovada (E2E)' })).error
  ).toBeNull();
  // O banco carimba quem entregou e quem registrou a devolução
  const { data: hist } = await banco.from('historico_custodia').select('colaborador_id, entregue_por, devolvido_por, devolvido_em').eq('ativo_id', id);
  expect(hist).toEqual(expect.arrayContaining([
    expect.objectContaining({ colaborador_id: 'e2e-gestor', entregue_por: 'e2e-suporte', devolvido_por: 'e2e-suporte' }),
    expect.objectContaining({ colaborador_id: 'e2e-colab', entregue_por: 'e2e-suporte', devolvido_por: null }),
  ]));

  // 3) Atendimento: "Com: Clara" (e quem estava na abertura)
  const sup = await sessao(browser, 'suporte');
  let ficha = await abrirFichaEquipamento(sup.page, tag, nome);
  await ficha.getByRole('tab', { name: /Atendimento/ }).click();
  await expect(ficha.getByText(/Com:\s*Clara Colaboradora/).first()).toBeVisible();
  // (troca no mesmo dia: o histórico do dia fica com quem recebeu, então "na abertura estava com…" não aparece aqui)

  // 6/7) Linha do tempo: devolução de Gustavo antes da entrega a Clara; justificativa e autor
  await ficha.getByRole('tab', { name: /Custódia e histórico/ }).click();
  const linhas = ficha.getByRole('listitem');
  const textos = await linhas.allInnerTexts();
  const iDev = textos.findIndex((t) => t.includes('Devolvido por Gustavo Gestor'));
  const iClara = textos.findIndex((t) => t.includes('Entregue a Clara Colaboradora'));
  expect(iDev, 'devolução de Gustavo aparece').toBeGreaterThanOrEqual(0);
  expect(iClara, 'entrega a Clara aparece').toBeGreaterThanOrEqual(0);
  // a lista é cronológica (mais antigo em cima ou mais novo em cima): as duas ficam lado a lado, devolução primeiro no tempo
  const entregaClara = linhas.filter({ hasText: 'Entregue a Clara Colaboradora' });
  await expect(entregaClara.getByText('Justificativa: Troca de função aprovada (E2E)')).toBeVisible();
  await expect(entregaClara.getByText('por Sergio Suporte')).toBeVisible();
  await expect(linhas.filter({ hasText: 'Devolvido por Gustavo Gestor' }).getByText('por Sergio Suporte')).toBeVisible();
  expect(Math.abs(iDev - iClara), 'devolução e nova entrega em sequência').toBe(1);

  // 45) Concluir, corrigir o custo e desfazer a conclusão pela tela
  expect((await bSup.rpc('encerrar_manutencao', { p_manutencao: manutId as string, p_status: 'concluida', p_dados: { custo: 100 } })).error).toBeNull();
  await sup.page.reload();
  ficha = await abrirFichaEquipamento(sup.page, tag, nome);
  await ficha.getByRole('tab', { name: /Atendimento/ }).click();
  await ficha.getByRole('button', { name: 'Corrigir', exact: true }).click();
  await sup.page.locator(`#corrigir-man-${manutId}-os`).fill(`OS-${marca}`);
  await sup.page.locator(`#corrigir-man-${manutId}-custo`).fill('250,00');
  await sup.page.getByRole('button', { name: 'Salvar correção' }).click();
  await expect
    .poll(async () => (await banco.from('manutencoes').select('custo, numero_os').eq('id', manutId as string).single()).data)
    .toEqual({ custo: 250, numero_os: `OS-${marca}` });
  await ficha.getByRole('button', { name: 'Desfazer conclusão' }).click();
  await sup.page.locator('#dialogo-texto').fill('Defeito voltou no dia seguinte (E2E)');
  await sup.page.getByRole('alertdialog').getByRole('button').last().click();
  await expect
    .poll(async () => (await banco.from('manutencoes').select('status').eq('id', manutId as string).single()).data?.status)
    .toBe('em_andamento');
  expect((await banco.from('ativos').select('status').eq('id', id).single()).data?.status).toBe('manutencao');
  // Colaborador não corrige nem desfaz (banco)
  const bColab = await clienteDe('colaborador');
  expect((await bColab.rpc('reabrir_manutencao', { p_manutencao: manutId as string, p_motivo: 'Tentativa indevida' })).error?.message ?? '').toMatch(/Apenas a T\.I\./);
  await sup.ctx.close();
});

/** O suporte (Sergio) gera o termo de Gustavo pela ficha da pessoa, marcando os itens como "Novo" */
async function gerarTermoPeloSuporte(browser: Browser, banco: Awaited<ReturnType<typeof clienteDe>>, id: string) {
  const sup = await sessao(browser, 'suporte');
  await abrirMenu(sup.page, 'Colaboradores', 'Pessoas');
  // pelo botão da lista: o nome solto também aparece nos cartões do Início enquanto a tela troca
  await sup.page.getByRole('button', { name: 'Abrir a ficha de Gustavo Gestor', exact: true }).filter({ visible: true }).first().click();
  await sup.page.getByRole('button', { name: /^Gerar termo (de entrega|atualizado)$/ }).click();
  const condicoes = sup.page.getByRole('combobox', { name: /^Condição de/ });
  await expect(condicoes.first()).toBeVisible();
  await expect(condicoes.first().locator('option', { hasText: 'Novo (sem uso)' })).toHaveCount(1);
  for (let i = 0; i < (await condicoes.count()); i++) await condicoes.nth(i).selectOption('novo');
  const motivoSubst = sup.page.locator('#conferencia-motivo');
  if (await motivoSubst.isVisible().catch(() => false)) await motivoSubst.fill('Entrou o notebook dos achados (E2E)');
  await sup.page.getByRole('checkbox', { name: /Conferi os itens/ }).check();
  await sup.page.getByRole('button', { name: /^Gerar (termo|novo termo e substituir)$/ }).click();
  let termoId = '';
  await expect
    .poll(async () => {
      const { data } = await banco.from('termos_responsabilidade').select('id, ativo_ids, responsavel_ti_id').eq('colaborador_id', 'e2e-gestor').eq('tipo', 'entrega').order('data_emissao', { ascending: false });
      const t = (data ?? []).find((x) => JSON.stringify(x.ativo_ids).includes(id));
      termoId = t?.id ?? '';
      return t?.responsavel_ti_id ?? null;
    }, { timeout: 20_000 })
    .toBe('e2e-suporte');
  await sup.ctx.close();
  return termoId;
}

// =====================================================================================
test('termo: condição "Novo" na entrega e a T.I. que assina vira o responsável do documento', async ({ browser }) => {
  test.setTimeout(180_000);
  const banco = await clienteDe('admin');
  const { id } = await novoNotebook('TRM');
  const bSup = await clienteDe('suporte');
  expect((await bSup.rpc('transferir_custodia', { p_ativo: id, p_para: 'e2e-gestor' })).error).toBeNull();

  const termoId = await gerarTermoPeloSuporte(browser, banco, id);

  // Ana (administradora) assina como T.I.: o documento passa a ter Ana como responsável
  const { error: assinou } = await banco.rpc('aceitar_termo', { p_termo: termoId });
  expect(assinou).toBeNull();
  expect((await banco.from('termos_responsabilidade').select('aceite_ti_por, responsavel_ti_id, responsavel_ti_nome').eq('id', termoId).single()).data).toEqual({
    aceite_ti_por: 'e2e-admin', responsavel_ti_id: 'e2e-admin', responsavel_ti_nome: 'Ana Admin',
  });
  // Ninguém troca o nome por fora depois
  await bSup.from('termos_responsabilidade').update({ responsavel_ti_nome: 'Sergio Suporte' }).eq('id', termoId);
  expect((await banco.from('termos_responsabilidade').select('responsavel_ti_nome').eq('id', termoId).single()).data?.responsavel_ti_nome).toBe('Ana Admin');
});

// Reteste 23/12 (A): o que o colaborador aceitou fica congelado; a assinatura da T.I. fica à parte
test('termo aceito pelo colaborador: a T.I. assinar depois não troca o responsável nem o hash', async ({ browser }) => {
  test.setTimeout(180_000);
  const banco = await clienteDe('admin');
  const { id } = await novoNotebook('TRA');
  const bSup = await clienteDe('suporte');
  expect((await bSup.rpc('transferir_custodia', { p_ativo: id, p_para: 'e2e-gestor' })).error).toBeNull();
  const termoId = await gerarTermoPeloSuporte(browser, banco, id);

  // Gustavo aceita vendo "Responsável: Sergio Suporte"
  const bGestor = await clienteDe('gestor');
  expect((await bGestor.rpc('aceitar_termo', { p_termo: termoId })).error).toBeNull();
  const antes = (await banco.from('termos_responsabilidade').select('hash_conteudo, responsavel_ti_nome').eq('id', termoId).single()).data;
  expect(antes?.responsavel_ti_nome).toBe('Sergio Suporte');

  // Ana assina como T.I. depois: o documento aceito não muda; quem assinou fica registrado à parte
  expect((await banco.rpc('aceitar_termo', { p_termo: termoId })).error).toBeNull();
  const depois = (await banco.from('termos_responsabilidade').select('hash_conteudo, responsavel_ti_nome, aceite_ti_por, aceite_ti_nome, status_assinatura').eq('id', termoId).single()).data;
  expect(depois).toEqual({
    hash_conteudo: antes?.hash_conteudo, responsavel_ti_nome: 'Sergio Suporte', aceite_ti_por: 'e2e-admin', aceite_ti_nome: 'Ana Admin', status_assinatura: 'assinado',
  });
});
// =====================================================================================
test('sem NF não inventa data/garantia; "Dar baixa" no ⋯ explica ao suporte; venda R$ 0,00 recusada; baixado sem empréstimo', async ({ browser }) => {
  test.setTimeout(180_000);
  const banco = await clienteDe('admin');

  // 5) Janela "Novo equipamento": a etapa Fiscal começa em branco (antes vinha hoje e garantia +1 ano)
  const adm = await sessao(browser, 'admin');
  await abrirMenu(adm.page, 'Equipamentos', 'Inventário');
  await adm.page.getByRole('button', { name: /Novo equipamento/ }).first().click();
  const cadastro = adm.page.getByRole('dialog').last();
  await cadastro.getByRole('tab', { name: /Fiscal e garantia/ }).click();
  await expect(adm.page.locator('#ativo-aquisicao')).toHaveValue('');
  await expect(adm.page.locator('#ativo-garantia')).toHaveValue('');
  await expect(cadastro.getByText('Em branco se não souber.')).toBeVisible();
  await adm.page.keyboard.press('Escape');
  // e o que chega gravado sem NF não ganha data inventada
  const { id, tag, nome } = await novoNotebook('BXA');
  const { data: semFiscal } = await banco.from('ativos').select('fiscal').eq('id', id).single();
  const fiscal = (semFiscal?.fiscal ?? {}) as Record<string, unknown>;
  expect(fiscal.dataAquisicao ?? '', 'sem data de compra inventada').toBe('');
  expect(fiscal.dataGarantia ?? '', 'sem garantia inventada').toBe('');

  // 8) Suporte: "Dar baixa" no ⋯ da lista explica por que não pode
  const sup = await sessao(browser, 'suporte');
  await abrirMenu(sup.page, 'Equipamentos', 'Inventário');
  await sup.page.locator('#inventario-busca').fill(tag);
  await sup.page.getByRole('button', { name: `Mais ações de ${tag}` }).filter({ visible: true }).first().click();
  await sup.page.getByRole('menuitem', { name: 'Dar baixa' }).click();
  await expect(sup.page.getByRole('alertdialog')).toContainText('Só o administrador da T.I.');
  await sup.page.getByRole('alertdialog').getByRole('button', { name: 'Entendi' }).click();
  await sup.ctx.close();

  // 48) Admin: venda com R$ 0,00 é recusada pela tela e pelo banco
  await adm.page.reload(); // o notebook foi criado pela API depois que a tela do admin carregou
  await abrirMenu(adm.page, 'Equipamentos', 'Inventário');
  await adm.page.locator('#inventario-busca').fill(tag);
  await adm.page.getByRole('button', { name: `Mais ações de ${tag}` }).filter({ visible: true }).first().click();
  await adm.page.getByRole('menuitem', { name: 'Dar baixa' }).click();
  const janela = adm.page.getByRole('dialog').filter({ hasText: 'Dar baixa' }).last();
  await expect(janela).toBeVisible();
  // Reteste 23/12 (C): venda sem valor mostra o erro; trocar para Doação limpa o erro
  await janela.locator('select[id$="motivo"]').selectOption('obsoleto');
  await janela.locator('select[id$="destino"]').selectOption('venda');
  await janela.locator('button[type="submit"]').click();
  await expect(janela.getByText(/Informe o valor de venda/).first()).toBeVisible();
  // 22/12: o aviso fica embaixo do campo, que recebe o foco (antes aparecia fora da área visível)
  await expect(janela.getByText(/Informe o valor de venda/).first()).toBeInViewport();
  await expect(janela.getByLabel(/Valor de venda/)).toBeFocused();
  await janela.locator('select[id$="destino"]').selectOption('doacao');
  await expect(janela.getByText(/Informe o valor de venda/)).toHaveCount(0);
  const { error: vendaZero } = await banco.rpc('baixar_ativo', { p_ativo: id, p_dados: { motivo: 'obsoleto', destino: 'venda', valor_venda: 0 } });
  expect(vendaZero?.message ?? '').toMatch(/Informe o valor de venda \(maior que zero\)/);
  await janela.getByRole('button', { name: /Cancelar|Fechar/ }).first().click();

  // 4) Baixado (por doação): a ficha mostra a situação, sem entrega/empréstimo
  expect((await banco.rpc('baixar_ativo', { p_ativo: id, p_dados: { motivo: 'obsoleto', destino: 'doacao' } })).error).toBeNull();
  await adm.page.reload();
  const ficha = await abrirFichaEquipamento(adm.page, tag, nome, 'descartado');
  await expect(ficha.getByText('Baixado (fora do estoque)').first()).toBeVisible();
  await expect(ficha.getByText(/pronto para empréstimo/)).toHaveCount(0);
  // Reteste 23/12: o cartão diz o destino da baixa, não "Estoque de T.I."
  await expect(ficha.getByText('Destino da baixa').first()).toBeVisible();
  await expect(ficha.getByText('Doação', { exact: true }).first()).toBeVisible();
  await ficha.getByRole('tab', { name: /Custódia e histórico/ }).click();
  await expect(ficha.getByText(/fora do estoque, não pode ser entregue nem emprestado/).first()).toBeVisible();
});

// =====================================================================================
test('licença: valor aparece no Resumo (seed com preço por assento)', async ({ browser }) => {
  const adm = await sessao(browser, 'admin');
  await abrirMenu(adm.page, /^Softwares e licenças/, 'Inventário');
  await adm.page.getByRole('button', { name: 'Microsoft 365 Business Standard', exact: true }).filter({ visible: true }).first().click();
  const ficha = adm.page.getByRole('dialog').filter({ hasText: 'Microsoft 365 Business Standard' }).last();
  await expect(ficha.getByText(/R\$\s?625,00/).first(), 'R$ 62,50 × 10 assentos').toBeVisible();
});

// =====================================================================================
// 49 (pedido do dono em 22/12): "material de apoio não exclui"
test('material de apoio: o autor exclui pela tela e a imagem sai do Storage', async ({ browser }) => {
  const bSup = await clienteDe('suporte');
  const { data: eu } = await bSup.auth.getUser();
  const titulo = `Material para excluir ${marca}`;
  // padrão do Storage: <empresa>/materiais/<login de quem envia>/<arquivo>
  const pasta = `emp-0001/materiais/${eu.user!.id}`;
  const caminho = `${pasta}/e2e-excluir-${marca}.png`;
  // lista como quem enviou: imagem fora de material só aparece para o próprio autor
  const imagens = async () => (await bSup.storage.from('documentos').list(pasta, { search: `e2e-excluir-${marca}` })).data?.length ?? -1;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  expect((await bSup.storage.from('documentos').upload(caminho, png, { contentType: 'image/png' })).error, 'imagem sobe').toBeNull();
  expect(await imagens(), 'imagem está no Storage antes de excluir').toBe(1);
  const { error } = await bSup.from('materiais_apoio').insert({
    id: `mat-e2e-excluir-${marca}`, empresa_id: 'emp-0001', titulo, categoria: 'Procedimentos', autor_id: eu.user!.id, publicado: true, audiencia: 'empresa',
    conteudo: { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Passo único (E2E)' }] },
      { type: 'image', attrs: { caminho } },
    ] },
  } as never);
  expect(error, 'suporte grava o material').toBeNull();

  const sup = await sessao(browser, 'suporte');
  await abrirMenu(sup.page, 'Material de apoio', 'Conhecimento');
  await sup.page.getByRole('button', { name: new RegExp(titulo) }).click();
  await sup.page.getByRole('button', { name: 'Excluir', exact: true }).click();
  await sup.page.getByRole('alertdialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(sup.page.getByRole('heading', { name: 'Material de apoio' })).toBeVisible();
  await expect(sup.page.getByRole('button', { name: new RegExp(titulo) })).toHaveCount(0);

  const banco = await clienteDe('admin');
  const { data: resto } = await banco.from('materiais_apoio').select('id').eq('id', `mat-e2e-excluir-${marca}`);
  expect(resto, 'material apagado no banco').toEqual([]);
  await expect
    .poll(imagens, { message: 'imagem apagada do Storage' })
    .toBe(0);
  await sup.ctx.close();
});
