// Chamados de ponta a ponta trocando de login a cada perfil:
// colaboradora abre (categoria, prioridade, equipamento e anexo) → suporte vê na fila com o prazo,
// assume, anota passo interno, responde e pede informação (Aguardando solicitante) → colaboradora
// responde → suporte registra a solução → colaboradora avalia e reabre → ficha do equipamento
// mostra o chamado. À parte: prazo atrasado, chamado vindo de alerta do monitoramento, relatório
// de chamados e a outra empresa (Filial Norte), e o que cada perfil NÃO lê/altera no banco (RLS).
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { ambiente, clienteDe, entrar, menu, usuarios, type Perfil } from '../apoio/comum';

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

/** Abre o chamado pela lista do perfil (T.I.: Chamados; demais: Meus chamados). */
async function abrirChamado(page: Page, perfil: Perfil, codigo: string, titulo: string) {
  await page.reload();
  const ti = perfil === 'suporte' || perfil === 'admin';
  if (ti) {
    await menu(page).getByRole('button', { name: /^Chamados\b/ }).click();
    // Encerrado fica na fila "Encerrados"
    const encerrado = ['resolvido', 'cancelado'].includes((await (await admin()).from('chamados').select('status').eq('codigo', codigo).single()).data?.status ?? '');
    if (encerrado) await page.getByRole('tab', { name: /^Encerrados/ }).click();
  }
  else await menu(page).getByRole('button', { name: /^Meus chamados/ }).click();
  await page.getByRole('button', { name: `Abrir o chamado ${codigo}` }).first().click();
  const ficha = page.getByRole('dialog', { name: titulo });
  await expect(ficha).toBeVisible();
  return ficha;
}

/** Escreve na caixa de resposta (conversa) ou de passo interno e envia. */
async function escrever(page: Page, ficha: Locator, caixa: 'resposta' | 'passo', chamadoId: string, texto: string) {
  const campo = page.locator(`#${caixa}-${chamadoId}`);
  await campo.fill(texto);
  await ficha.locator('form', { has: campo }).getByRole('button', { name: caixa === 'passo' ? 'Anotar passo' : 'Enviar' }).click();
  await expect(campo).toHaveValue('');
}

const admin = () => clienteDe('admin');
const lerChamado = async (id: string) => (await (await admin()).from('chamados').select('*').eq('id', id).single()).data!;

test.describe.serial('chamado: colaboradora abre, suporte atende, conversa, solução, avaliação e reabertura', () => {
  const titulo = `Wi-Fi caindo na sala comercial ${marca}`;
  const tag = `E2E-CH-${marca}`;
  const ativoId = `ast-ch-${marca}`;
  const notaInterna = `Passo interno: reiniciei o AP do 2º andar ${marca}`;
  const pergunta = `Em qual sala acontece e em que horário? ${marca}`;
  const respostaColab = `Na sala 2, sempre depois do almoço ${marca}`;
  let id = '';
  let codigo = '';

  test.beforeAll(() => {
    // Notebook com a colaboradora (custódia), só deste teste
    psql(`insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, custodiante_id, empresa_id)
          values ('${ativoId}', '${tag}', 'Notebook Dell Vostro 3520', 'hardware', 'Dell', 'Vostro 3520', 'SNCH${marca}', 'em_uso', 'Comercial', 'e2e-colab', 'emp-0001')`);
  });

  test('1. colaboradora abre com categoria, prioridade, equipamento e anexo — só ela e a T.I. veem', async ({ browser }) => {
    test.setTimeout(150_000);
    const colab = await sessao(browser, 'colaborador');
    const p = colab.page;
    await p.getByRole('main').getByRole('button', { name: 'Abrir chamado' }).first().click();
    const novo = p.getByRole('dialog', { name: 'Abrir chamado' });
    await novo.locator('#novo-chamado-titulo-campo').fill(titulo);
    await novo.locator('#novo-chamado-descricao').fill('A conexão cai várias vezes por hora e o notebook perde a VPN.');
    await novo.locator('#novo-chamado-ativo').selectOption({ label: `${tag} · Notebook Dell Vostro 3520 (Dell)` });
    // Escolher o equipamento sugere "Equipamento": a categoria é trocada depois
    await novo.locator('#novo-chamado-categoria').selectOption('Rede / VPN / Wi-Fi');
    await novo.locator('#novo-chamado-prioridade').selectOption('alta');
    await novo.locator('input[type="file"]').setInputFiles({ name: `print-erro-${marca}.txt`, mimeType: 'text/plain', buffer: Buffer.from('Erro: conexão perdida (código 0x80)') });
    await expect(novo.getByText(`print-erro-${marca}.txt`)).toBeVisible();
    await p.locator('button[form="novo-chamado-form"]').click();
    const ficha = p.getByRole('dialog', { name: titulo });
    await expect(ficha, 'depois de abrir, o próprio chamado fica aberto').toBeVisible({ timeout: 20_000 });

    const { data } = await (await admin()).from('chamados').select('*').eq('titulo', titulo).single();
    expect(data).toMatchObject({
      tipo: 'suporte',
      status: 'aberto',
      categoria: 'Rede / VPN / Wi-Fi',
      prioridade: 'alta',
      ativo_id: ativoId,
      solicitante_id: 'e2e-colab',
      tecnico_responsavel_id: null,
      empresa_id: 'emp-0001',
    });
    expect(data!.codigo, 'código gerado pelo banco').toBeTruthy();
    expect(data!.anexos as unknown[], 'anexo gravado no chamado').toHaveLength(1);
    id = data!.id;
    codigo = data!.codigo;

    // Quem abriu vê a previsão (sem o detalhe do prazo da T.I.), o anexo e "Aguardando técnico"
    await expect(ficha.getByText('Previsão', { exact: true })).toBeVisible();
    await expect(ficha.getByText('Aguardando técnico')).toBeVisible();
    await expect(ficha.getByRole('region', { name: 'Anexos do chamado' }).getByText(`print-erro-${marca}.txt`)).toBeVisible();
    // Sem as ações da T.I.: nada de assumir, mudar a situação, passo interno ou registrar solução
    await expect(ficha.getByRole('button', { name: 'Assumir para mim' })).toHaveCount(0);
    await expect(ficha.getByLabel('Situação', { exact: true })).toHaveCount(0);
    await expect(p.locator(`#passo-${id}`)).toHaveCount(0);
    await expect(ficha.getByRole('button', { name: /Registrar solução/ })).toHaveCount(0);
    // Aparece em Meus chamados
    await ficha.getByRole('button', { name: 'Fechar chamado' }).click();
    await menu(p).getByRole('button', { name: /^Meus chamados/ }).click();
    await expect(p.getByRole('button', { name: `Abrir o chamado ${codigo}` })).toBeVisible();
    await colab.ctx.close();

    // Gestor da colaboradora, RH, Compras e o consultor externo NÃO leem o chamado nem o anexo
    for (const perfil of ['gestor', 'rh', 'compras', 'externo'] as Perfil[]) {
      const c = await clienteDe(perfil);
      expect((await c.from('chamados').select('id').eq('id', id)).data ?? [], `${perfil} não lê o chamado`).toHaveLength(0);
      expect((await c.from('chamado_mensagens').select('id').eq('chamado_id', id)).data ?? [], `${perfil} não lê a conversa`).toHaveLength(0);
    }
    // ...e o gestor também não vê na tela (Meus chamados mostra só os dele)
    const gestor = await sessao(browser, 'gestor');
    await menu(gestor.page).getByRole('button', { name: /^Meus chamados/ }).click();
    await expect(gestor.page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();
    await expect(gestor.page.getByText(titulo)).toHaveCount(0);
    await gestor.ctx.close();
  });

  test('2. suporte vê na fila com o prazo, assume, anota passo interno, responde e pede informação', async ({ browser }) => {
    test.setTimeout(150_000);
    const sup = await sessao(browser, 'suporte');
    const p = sup.page;
    await menu(p).getByRole('button', { name: /^Chamados\b/ }).click();
    const linha = p.getByRole('row').filter({ hasText: codigo });
    await expect(linha).toBeVisible();
    await expect(linha.getByText(/Vence em/), 'prazo (SLA) na fila').toBeVisible();
    await expect(linha.getByText('Alta', { exact: true })).toBeVisible();
    await linha.getByRole('button', { name: `Abrir o chamado ${codigo}` }).click();
    const ficha = p.getByRole('dialog', { name: titulo });
    await expect(ficha.getByText('Prazo', { exact: true }), 'a T.I. vê o prazo').toBeVisible();
    await expect(ficha.getByText('Clara Colaboradora').first()).toBeVisible();

    await ficha.getByRole('button', { name: 'Assumir para mim' }).click();
    await expect.poll(async () => (await lerChamado(id)).tecnico_responsavel_id).toBe('e2e-suporte');
    await ficha.getByLabel('Situação', { exact: true }).selectOption('em_andamento');
    await expect.poll(async () => (await lerChamado(id)).status).toBe('em_andamento');

    await escrever(p, ficha, 'passo', id, notaInterna);
    await escrever(p, ficha, 'resposta', id, pergunta);
    // Pede informação: Aguardando · resposta do solicitante (pausa o prazo)
    await ficha.getByLabel('Situação', { exact: true }).selectOption('aguardando_terceiro');
    await ficha.getByLabel('Motivo da espera').selectOption('solicitante');
    await expect
      .poll(async () => {
        const c = await lerChamado(id);
        return { status: c.status, motivo: c.aguardando_motivo, resposta: Boolean(c.primeira_resposta_em) };
      })
      .toEqual({ status: 'aguardando_terceiro', motivo: 'solicitante', resposta: true });
    await sup.ctx.close();

    // Banco: a colaboradora lê a pergunta, mas NÃO a nota interna
    const bancoColab = await clienteDe('colaborador');
    const { data: msgs } = await bancoColab.from('chamado_mensagens').select('texto, eh_nota_interna').eq('chamado_id', id);
    expect(msgs!.map((m) => m.texto)).toContain(pergunta);
    expect(msgs!.filter((m) => m.eh_nota_interna), 'nota interna fora do alcance de quem abriu').toHaveLength(0);
    // E não consegue gravar uma nota interna
    const { error: notaColab } = await bancoColab.from('chamado_mensagens').insert({
      id: crypto.randomUUID(), chamado_id: id, autor_id: 'e2e-colab', autor_nome: 'Clara Colaboradora', autor_papel: 'colaborador', texto: 'nota escondida', eh_nota_interna: true,
    });
    expect(notaColab, 'colaborador não grava nota interna').not.toBeNull();
  });

  test('3. colaboradora vê o pedido de informação (sem a nota interna) e responde', async ({ browser }) => {
    test.setTimeout(120_000);
    const colab = await sessao(browser, 'colaborador');
    const p = colab.page;
    const ficha = await abrirChamado(p, 'colaborador', codigo, titulo);
    await expect(ficha.getByText('Aguardando solicitante').first()).toBeVisible();
    await expect(ficha.getByText(pergunta)).toBeVisible();
    await expect(ficha.getByText('Sergio Suporte').first(), 'vê quem é o técnico').toBeVisible();
    await expect(ficha.getByText(notaInterna)).toHaveCount(0);
    await expect(ficha.getByText(/Passo a passo/)).toHaveCount(0);
    await escrever(p, ficha, 'resposta', id, respostaColab);
    await colab.ctx.close();
    const { data } = await (await admin()).from('chamado_mensagens').select('autor_id, eh_nota_interna').eq('chamado_id', id).eq('texto', respostaColab);
    expect(data).toEqual([{ autor_id: 'e2e-colab', eh_nota_interna: false }]);
  });

  test('4. suporte registra a solução; colaboradora avalia e reabre; a T.I. encerra de novo', async ({ browser }) => {
    test.setTimeout(180_000);
    const sup = await sessao(browser, 'suporte');
    const fichaSup = await abrirChamado(sup.page, 'suporte', codigo, titulo);
    await expect(fichaSup.getByText(respostaColab)).toBeVisible();
    await fichaSup.getByLabel('Situação', { exact: true }).selectOption('em_andamento');
    await expect.poll(async () => (await lerChamado(id)).status).toBe('em_andamento');
    await fichaSup.getByRole('button', { name: /Registrar solução/ }).click();
    const sol = sup.page.getByRole('dialog', { name: /^Registrar solução/ });
    await sol.getByLabel(/^Causa/).selectOption('rede');
    // Solução curta é recusada
    await sol.getByLabel(/^Solução aplicada/).fill('Feito.');
    await sol.getByRole('button', { name: 'Registrar e encerrar' }).click();
    await expect(sol.getByRole('alert')).toHaveText(/pelo menos 10 caracteres/);
    expect((await lerChamado(id)).status).toBe('em_andamento');
    const solucao = `Troquei o canal do access point e atualizei o driver Wi-Fi ${marca}`;
    await sol.getByLabel(/^Solução aplicada/).fill(solucao);
    await sol.getByLabel(/Tempo gasto/).fill('45');
    await sol.getByRole('button', { name: 'Registrar e encerrar' }).click();
    await expect(sol).toBeHidden();
    await expect
      .poll(async () => {
        const c = await lerChamado(id);
        return [c.status, c.resolvido_por, c.resolucao_causa, c.resolucao_tempo_min];
      })
      .toEqual(['resolvido', 'e2e-suporte', 'rede', 45]);
    // Encerrado: sem caixa de passo nem "Registrar solução"
    await expect(fichaSup.getByRole('button', { name: /Registrar solução/ })).toHaveCount(0);
    await expect(sup.page.locator(`#passo-${id}`)).toHaveCount(0);
    // O suporte não avalia o atendimento (só quem abriu)
    const bancoSup = await clienteDe('suporte');
    const { error: supAvalia } = await bancoSup.rpc('avaliar_chamado', { p_chamado: id, p_nota: 5 });
    expect(supAvalia, 'suporte não avalia').not.toBeNull();
    // Chamado encerrado não muda técnico/título direto na tabela
    const { error: mudaEncerrado } = await bancoSup.from('chamados').update({ titulo: 'Outro título' }).eq('id', id);
    expect(mudaEncerrado?.message ?? '').toMatch(/Reabra o chamado/);
    await sup.ctx.close();

    // Colaboradora: vê a solução (sem a causa interna), avalia e depois reabre
    const colab = await sessao(browser, 'colaborador');
    const p = colab.page;
    const ficha = await abrirChamado(p, 'colaborador', codigo, titulo);
    const bloco = ficha.getByRole('region', { name: 'Resolução' });
    await expect(bloco.getByText(solucao)).toBeVisible();
    await expect(bloco.getByText('Rede / conexão'), 'a causa é só da T.I.').toHaveCount(0);
    await expect(ficha.getByText('Encerrado').first()).toBeVisible();
    await bloco.getByRole('radio', { name: '4 de 5' }).click();
    await bloco.getByLabel('Comentário da avaliação').fill('Resolveu, mas demorou um pouco');
    await bloco.getByRole('button', { name: 'Avaliar' }).click();
    await expect.poll(async () => (await lerChamado(id)).avaliacao).toBe(4);
    await expect(bloco.getByText(/Avaliação de quem abriu/)).toBeVisible();
    // Nota fora de 1 a 5 é recusada no banco
    const bancoColab = await clienteDe('colaborador');
    expect((await bancoColab.rpc('avaliar_chamado', { p_chamado: id, p_nota: 6 })).error).not.toBeNull();

    await bloco.getByRole('button', { name: 'Reabrir', exact: true }).click();
    const reabrir = p.getByRole('dialog', { name: /^Reabrir chamado/ });
    await reabrir.getByLabel(/O que continua acontecendo/).fill('Voltou a cair hoje de manhã na mesma sala');
    await reabrir.getByRole('button', { name: 'Reabrir', exact: true }).click();
    await expect(reabrir).toBeHidden();
    await expect
      .poll(async () => {
        const c = await lerChamado(id);
        return [c.status, c.reaberturas, c.avaliacao, c.tecnico_responsavel_id];
      }, 'reaberto volta para o técnico, sem a avaliação antiga')
      .toEqual(['em_andamento', 1, null, 'e2e-suporte']);
    const { data: msgReabre } = await (await admin()).from('chamado_mensagens').select('texto').eq('chamado_id', id).like('texto', 'Reaberto:%');
    expect(msgReabre, 'o motivo da reabertura entra na conversa').toHaveLength(1);
    const fichaReaberta = await abrirChamado(p, 'colaborador', codigo, titulo);
    await expect(fichaReaberta.getByText(/^Reaberto: Voltou a cair/).first(), 'o motivo aparece na conversa').toBeVisible();
    // A solução que falhou continua visível (guardada pelo banco ao reabrir)
    await expect(fichaReaberta.getByRole('region', { name: 'Solução anterior' }).getByText(solucao)).toBeVisible();
    // Reaberto: a colaboradora não cancela (só "aberto" sem técnico) nem resolve
    expect((await bancoColab.rpc('cancelar_chamado', { p_chamado: id, p_motivo: 'engano' })).error).not.toBeNull();
    expect((await bancoColab.rpc('resolver_chamado', { p_chamado: id, p_causa: 'rede', p_solucao: 'Resolvi eu mesma aqui', p_tipo: 'definitiva' })).error?.message ?? '').toMatch(
      /Apenas a T\.I\./
    );
    await colab.ctx.close();

    // A T.I. encerra de novo (solução paliativa exige o próximo passo)
    const bancoSup2 = await clienteDe('suporte');
    const { error: semPasso } = await bancoSup2.rpc('resolver_chamado', { p_chamado: id, p_causa: 'rede', p_solucao: 'Contorno: cabo de rede na sala 2', p_tipo: 'paliativa' });
    expect(semPasso?.message ?? '').toMatch(/próximo passo/);
    const { error: ok } = await bancoSup2.rpc('resolver_chamado', {
      p_chamado: id, p_causa: 'rede', p_solucao: 'Contorno: cabo de rede na sala 2', p_tipo: 'paliativa', p_proximo_passo: 'Trocar o access point quando chegar',
    });
    expect(ok).toBeNull();
    expect((await lerChamado(id)).status).toBe('resolvido');
  });

  test('5. ficha do equipamento mostra o chamado ligado (aba Atendimento)', async ({ browser }) => {
    test.setTimeout(120_000);
    const sup = await sessao(browser, 'suporte');
    const ficha = await abrirChamado(sup.page, 'suporte', codigo, titulo);
    await ficha.getByRole('button', { name: new RegExp(tag) }).first().click();
    await sup.page.getByRole('tab', { name: 'Atendimento', exact: true }).click();
    const painel = sup.page.getByRole('tabpanel', { name: 'Atendimento' });
    await expect(painel.getByRole('button', { name: `Abrir o chamado ${codigo}` })).toBeVisible();
    await expect(painel.getByText(titulo)).toBeVisible();
    await sup.ctx.close();
    // No banco: o chamado aponta para o equipamento
    expect((await lerChamado(id)).ativo_id).toBe(ativoId);
  });

  test('6. perfis: quem não é da T.I. não altera, não encerra e não conversa no chamado de outra pessoa', async () => {
    for (const perfil of ['gestor', 'rh', 'compras', 'externo'] as Perfil[]) {
      const c = await clienteDe(perfil);
      const { data: alterou } = await c.from('chamados').update({ status: 'cancelado' }).eq('id', id).select('id');
      expect(alterou ?? [], `${perfil} não altera`).toHaveLength(0);
      expect((await c.rpc('reabrir_chamado', { p_chamado: id, p_motivo: 'Quero reabrir isso' })).error, `${perfil} não reabre`).not.toBeNull();
      expect((await c.rpc('resolver_chamado', { p_chamado: id, p_causa: 'uso', p_solucao: 'Encerrado por outro perfil', p_tipo: 'definitiva' })).error, `${perfil} não resolve`).not.toBeNull();
      const { error: msg } = await c.from('chamado_mensagens').insert({
        id: crypto.randomUUID(), chamado_id: id, autor_id: usuarios[perfil].colaboradorId, autor_nome: perfil, autor_papel: 'colaborador', texto: 'intrometido', eh_nota_interna: false,
      });
      expect(msg, `${perfil} não escreve na conversa`).not.toBeNull();
    }
    // A colaboradora não muda a própria situação/técnico direto na tabela
    const colab = await clienteDe('colaborador');
    const { data: colabAlterou } = await colab.from('chamados').update({ prioridade: 'critica' }).eq('id', id).select('id');
    expect(colabAlterou ?? []).toHaveLength(0);
    // T.I. lê; o suporte não apaga (só o administrador)
    expect((await (await clienteDe('suporte')).from('chamados').select('id').eq('id', id)).data).toHaveLength(1);
    const { data: apagou } = await (await clienteDe('suporte')).from('chamados').delete().eq('id', id).select('id');
    expect(apagou ?? [], 'suporte não apaga chamado').toHaveLength(0);
    expect((await lerChamado(id)).prioridade).toBe('alta');
  });
});

test('prazo: chamado aberto há 10 dias aparece atrasado para a T.I.; quem abriu vê só a previsão', async ({ browser }) => {
  test.setTimeout(120_000);
  const id = `tkt-sla-${marca}`;
  const codigo = `SLA-${marca}`;
  const titulo = `Impressora sem toner ${marca}`;
  psql(`insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id, solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, empresa_id, data_criacao, data_atualizacao)
        values ('${id}', '${codigo}', '${titulo}', 'Ninguém atendeu ainda.', 'suporte', 'Periféricos / Telas / Cabos', 'alta', 'aberto', 'e2e-colab', 'Clara Colaboradora', 'colaborador@demo.e2e.test', 'Vendedora', 'Comercial', 'emp-0001', now() - interval '10 days', now() - interval '10 days')`);

  const sup = await sessao(browser, 'suporte');
  await menu(sup.page).getByRole('button', { name: /^Chamados\b/ }).click();
  await sup.page.getByLabel('Filtrar por prioridade').selectOption('alta');
  const linha = sup.page.getByRole('row').filter({ hasText: codigo });
  await expect(linha.getByText(/^Atrasado/), 'selo de atraso na fila').toBeVisible();
  await linha.getByRole('button', { name: `Abrir o chamado ${codigo}` }).click();
  const ficha = sup.page.getByRole('dialog', { name: titulo });
  await expect(ficha.getByText(/^atrasado/)).toBeVisible();
  await sup.ctx.close();

  const colab = await sessao(browser, 'colaborador');
  const fichaColab = await abrirChamado(colab.page, 'colaborador', codigo, titulo);
  await expect(fichaColab.getByText('Previsão', { exact: true })).toBeVisible();
  await expect(fichaColab.getByText(/atrasado/i), 'o atraso é informação da T.I.').toHaveCount(0);
  await colab.ctx.close();
});

test('monitoramento: alerta crítico vira chamado com o equipamento; colaborador não vira alerta em chamado', async ({ browser }) => {
  test.setTimeout(120_000);
  const ativo = `ast-mon-${marca}`;
  const tag = `E2E-MON-${marca}`;
  const disp = `disp-${marca}`;
  const alerta = `al-${marca}`;
  const tituloAlerta = `Servidor de arquivos offline ${marca}`;
  psql(`insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, empresa_id)
          values ('${ativo}', '${tag}', 'Servidor de arquivos', 'hardware', 'Dell', 'PowerEdge T150', 'SNMON${marca}', 'em_uso', 'Sala da T.I.', 'emp-0001');
        insert into public.monitor_dispositivos (id, empresa_id, node_id, nome, hostname, ativo_id, online, offline_desde, ultimo_contato)
          values ('${disp}', 'emp-0001', 'node//${marca}', 'SRV-ARQ-${marca}', 'srv-arq', '${ativo}', false, now() - interval '20 minutes', now() - interval '20 minutes');
        insert into public.monitor_alertas (id, empresa_id, dispositivo_id, tipo, gravidade, status, titulo, detalhe)
          values ('${alerta}', 'emp-0001', '${disp}', 'offline', 'critico', 'aberto', '${tituloAlerta}', 'Sem resposta há 20 minutos');`);

  // Colaborador não transforma alerta em chamado (nem lê o alerta)
  const colab = await clienteDe('colaborador');
  expect((await colab.rpc('monitor_virar_chamado', { p_alerta: alerta })).error, 'colaborador barrado').not.toBeNull();
  expect((await colab.from('monitor_alertas').select('id').eq('id', alerta)).data ?? []).toHaveLength(0);

  const sup = await sessao(browser, 'suporte');
  await menu(sup.page).getByRole('button', { name: /^Chamados\b/ }).click();
  await sup.page.getByRole('tab', { name: /^Alertas/ }).click();
  const linha = sup.page.getByRole('listitem').filter({ hasText: tituloAlerta });
  await linha.getByRole('button', { name: /Virar chamado/ }).click();
  const ficha = sup.page.getByRole('dialog', { name: `Alerta: ${tituloAlerta}` });
  await expect(ficha).toBeVisible({ timeout: 20_000 });
  await expect(ficha.getByText(tag).first(), 'o equipamento do alerta já vem ligado').toBeVisible();

  const banco = await admin();
  const { data: al } = await banco.from('monitor_alertas').select('chamado_id').eq('id', alerta).single();
  expect(al?.chamado_id).toBeTruthy();
  const c = await lerChamado(al!.chamado_id!);
  expect(c).toMatchObject({ tipo: 'suporte', status: 'aberto', prioridade: 'critica', ativo_id: ativo, solicitante_id: 'e2e-suporte', empresa_id: 'emp-0001' });
  // Virar de novo devolve o mesmo chamado (não duplica)
  const { data: deNovo } = await (await clienteDe('suporte')).rpc('monitor_virar_chamado', { p_alerta: alerta });
  expect(deNovo).toBe(al!.chamado_id);
  // Na fila do alerta: botão "Chamado" no lugar de "Virar chamado"
  await ficha.getByRole('button', { name: 'Fechar chamado' }).click();
  await expect(linha.getByRole('button', { name: /^Chamado$/ })).toBeVisible();
  await sup.ctx.close();
  // O chamado do alerta não aparece para quem não é da T.I.
  expect((await colab.from('chamados').select('id').eq('id', al!.chamado_id!)).data ?? []).toHaveLength(0);
});

test('relatório de chamados e outra empresa: só a T.I. tira o relatório; a Filial Norte nunca aparece na Demo', async ({ browser }) => {
  test.setTimeout(120_000);
  const idNorte = `tkt-norte-${marca}`;
  const tituloNorte = `Chamado exclusivo da Filial Norte ${marca}`;
  psql(`insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id, solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, empresa_id)
        select '${idNorte}', 'NORTE-${marca}', '${tituloNorte}', 'Só da Filial Norte.', 'suporte', 'Outros', 'media', 'aberto', c.id, c.nome, c.email, c.cargo, 'Operações Norte', 'emp-0002'
          from public.colaboradores c where c.empresa_id = 'emp-0002' limit 1`);
  const { data: existe } = await (await admin()).rpc('relatorio_chamados', { p_inicio: '2000-01-01', p_fim: '2100-01-01' });
  const linhas = (existe ?? []) as { id: string; empresa_id: string }[];
  expect(linhas.length, 'admin tira o relatório').toBeGreaterThan(0);
  expect(linhas.every((l) => l.empresa_id === 'emp-0001'), 'relatório do admin só com a Demo Ltda').toBe(true);
  expect(linhas.map((l) => l.id)).not.toContain(idNorte);

  // Marta é da T.I. nas duas empresas: o relatório dela soma as duas
  const { data: daMarta } = await (await clienteDe('multi')).rpc('relatorio_chamados', { p_inicio: '2000-01-01', p_fim: '2100-01-01' });
  expect(((daMarta ?? []) as { id: string }[]).map((l) => l.id)).toContain(idNorte);

  // Quem não é da T.I. recebe o relatório vazio
  for (const perfil of ['colaborador', 'gestor', 'rh', 'compras'] as Perfil[]) {
    const { data } = await (await clienteDe(perfil)).rpc('relatorio_chamados', { p_inicio: '2000-01-01', p_fim: '2100-01-01' });
    expect((data ?? []) as unknown[], `${perfil} sem relatório`).toHaveLength(0);
  }
  // A Demo Ltda não lê nem encerra o chamado da Filial Norte
  for (const perfil of ['admin', 'suporte'] as Perfil[]) {
    const c = await clienteDe(perfil);
    expect((await c.from('chamados').select('id').eq('id', idNorte)).data ?? [], `${perfil} não lê a Filial Norte`).toHaveLength(0);
    expect((await c.rpc('resolver_chamado', { p_chamado: idNorte, p_causa: 'uso', p_solucao: 'Encerrado por outra empresa', p_tipo: 'definitiva' })).error).not.toBeNull();
  }

  // Na tela: o relatório do admin abre e não cita a Filial Norte; a fila também não
  const adm = await sessao(browser, 'admin');
  await menu(adm.page).getByRole('button', { name: 'Relatórios', exact: true }).click();
  await adm.page.getByRole('button', { name: /Abrir relatório de chamados/ }).click();
  await expect(adm.page.getByRole('heading', { name: 'Relatório de chamados' })).toBeVisible();
  await expect(adm.page.getByRole('main').getByText('Total', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await expect(adm.page.getByText('Filial Norte')).toHaveCount(0);
  await menu(adm.page).getByRole('button', { name: /^Chamados\b/ }).click();
  await adm.page.getByPlaceholder(/Buscar chamado, código ou solicitante/).fill(tituloNorte);
  await expect(adm.page.getByText('Nenhum chamado com os filtros selecionados.')).toBeVisible();
  await adm.ctx.close();
});

// Dados-base de um chamado gravado direto na tabela pela colaboradora (sem a tela)
const chamadoDireto = () => ({
  codigo: '', descricao: 'Inserido direto na tabela', categoria: 'Outros', prioridade: 'media', solicitante_id: 'e2e-colab', solicitante_nome: 'Clara Colaboradora',
  solicitante_email: 'colaborador@demo.e2e.test', solicitante_cargo: 'Vendedora', solicitante_setor_nome: 'Comercial', empresa_id: 'emp-0001',
});

test.describe('banco: o que quem abre o chamado não pode forjar', () => {
  // Achado por este teste em 21/12; corrigido em 20270131000000_chamados_seguranca.sql. Era assim:
  // a política chamado_abrir só confere solicitante_id = eu; não há gatilho de INSERT em chamados.
  // A colaboradora grava, pela API do Supabase com o próprio login, um chamado que já nasce
  // "resolvido", com técnico, causa, solução e resolvido_por = e2e-suporte (solução "da T.I." forjada),
  // e que entra no relatório/indicadores de SLA como resolvido no prazo.
  // Reproduzir: logar como colaborador → supabase.from('chamados').insert({ ...chamado, status: 'resolvido',
  // tecnico_responsavel_id: '<id da T.I.>', resolvido_por: '<id da T.I.>', resolucao_*: ... }) → aceito.
  test('colaborador não abre chamado já resolvido (com técnico e solução da T.I.) direto na tabela', async () => {
    const colab = await clienteDe('colaborador');
    const { error } = await colab.from('chamados').insert({
      ...chamadoDireto(), id: `tkt-forjado-${marca}`, titulo: `Forjado resolvido ${marca}`, tipo: 'suporte', status: 'resolvido',
      resolucao_causa: 'uso', resolucao_solucao: 'Resolvido sem a T.I.', resolucao_tipo: 'definitiva', resolvido_por: 'e2e-suporte', tecnico_responsavel_id: 'e2e-suporte',
    });
    expect(error, 'chamado já nasce resolvido pela T.I.').not.toBeNull();
  });

  // Achado por este teste em 21/12; corrigido em 20270131000000_chamados_seguranca.sql. Era assim:
  // pela mesma brecha (chamado_abrir sem conferir o tipo), a colaboradora grava um chamado do tipo
  // "offboarding" (desligamento) com ela como solicitante; a política chamado_ler libera para o RH
  // os chamados de admissão/desligamento, então o "pedido de desligamento" forjado aparece ao RH,
  // sem passar pelo fluxo do RH (checklist, gestor, datas).
  // Reproduzir: logar como colaborador → supabase.from('chamados').insert({ ...chamado, tipo: 'offboarding',
  // status: 'aberto' }) → aceito; logar como RH → select em chamados → o registro aparece.
  test('colaborador não abre "desligamento" (processo do RH) direto na tabela', async () => {
    const colab = await clienteDe('colaborador');
    const { error } = await colab.from('chamados').insert({ ...chamadoDireto(), id: `tkt-forjado2-${marca}`, titulo: `Forjado desligamento ${marca}`, tipo: 'offboarding', status: 'aberto' });
    expect(error, 'colaborador abre "desligamento" que o RH passa a ver').not.toBeNull();
  });

  // Achado por este teste em 21/12; corrigido em 20270131000000_chamados_seguranca.sql. Era assim:
  // chamado_mensagens grava autor_nome e autor_papel como o navegador manda (a política msg_enviar
  // só confere autor_id). A colaboradora escreve na conversa do próprio chamado como "Ana Admin ·
  // administrador da T.I." — a mensagem aparece para a T.I. como se fosse do admin.
  // Reproduzir: logar como colaborador → supabase.from('chamado_mensagens').insert({ chamado_id: <meu chamado>,
  // autor_id: <meu id>, autor_nome: 'Ana Admin', autor_papel: 'ti_admin', texto: '...', eh_nota_interna: false }) → aceito.
  test('colaborador não escreve na conversa se passando pela T.I.', async () => {
    const colab = await clienteDe('colaborador');
    const { data: meu } = await colab.from('chamados').select('id').eq('solicitante_id', 'e2e-colab').limit(1).single();
    const idMsg = crypto.randomUUID();
    const { error } = await colab.from('chamado_mensagens').insert({
      id: idMsg, chamado_id: meu!.id, autor_id: 'e2e-colab', autor_nome: 'Ana Admin', autor_papel: 'ti_admin', texto: `Pode desconsiderar, já resolvi ${marca}`, eh_nota_interna: false,
    });
    if (!error) {
      const { data } = await (await admin()).from('chamado_mensagens').select('autor_nome, autor_papel').eq('id', idMsg).single();
      expect(data, 'nome e papel do autor vêm do login, não do que o navegador manda').toEqual({ autor_nome: 'Clara Colaboradora', autor_papel: 'colaborador' });
    }
  });
});

// Achado por este teste em 21/12; corrigido em 20270131000000_chamados_seguranca.sql. Era assim:
// a ficha tem o bloco "Solução anterior (chamado reaberto)" (BlocoResolucao com anterior=true, que
// aparece quando reaberturas > 0 e há resolução), mas reabrir_chamado() apaga resolucao_causa/solucao/
// tipo/resolvido_por no banco — então, reaberto, ninguém (T.I. nem quem abriu) vê mais a solução que
// falhou; só sobra o evento no Histórico. A T.I. perde o que já foi tentado.
// Reproduzir: T.I. registra a solução → quem abriu clica "Reabrir" com o motivo → abrir o chamado:
// não há o bloco "Solução anterior".
test('reaberto: a ficha mostra a solução anterior', async ({ browser }) => {
  const id = `tkt-reab-${marca}`;
  const titulo = `Mouse falhando ${marca}`;
  psql(`insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id, solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, tecnico_responsavel_id, tecnico_responsavel_nome, empresa_id)
        values ('${id}', 'REAB-${marca}', '${titulo}', 'Clique duplo sozinho.', 'suporte', 'Periféricos / Telas / Cabos', 'baixa', 'em_andamento', 'e2e-colab', 'Clara Colaboradora', 'colaborador@demo.e2e.test', 'Vendedora', 'Comercial', 'e2e-suporte', 'Sergio Suporte', 'emp-0001')`);
  expect((await (await clienteDe('suporte')).rpc('resolver_chamado', { p_chamado: id, p_causa: 'hardware', p_solucao: 'Troquei o mouse por um novo', p_tipo: 'definitiva' })).error).toBeNull();
  expect((await (await clienteDe('colaborador')).rpc('reabrir_chamado', { p_chamado: id, p_motivo: 'O novo também falha' })).error).toBeNull();
  const sup = await sessao(browser, 'suporte');
  const ficha = await abrirChamado(sup.page, 'suporte', `REAB-${marca}`, titulo);
  const anterior = ficha.getByRole('region', { name: 'Solução anterior' });
  await expect(anterior.getByText(/Solução anterior \(chamado reaberto\)/)).toBeVisible();
  await expect(anterior.getByText('Troquei o mouse por um novo')).toBeVisible();
  await sup.ctx.close();
});