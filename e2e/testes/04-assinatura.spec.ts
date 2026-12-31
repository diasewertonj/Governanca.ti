// 13.5 · Assinatura por assento: teste → fim do teste (só leitura) → pedido → pagamento registrado → ativa.
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, fecharBoasVindas, type Login } from '../apoio/comum';

/** Muda datas da conta direto no banco LOCAL do e2e (o painel não volta o tempo) */
function sqlLocal(sql: string) {
  execFileSync('docker', ['exec', '-i', 'supabase_db_nexus-e2e', 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-tA'], { input: sql, encoding: 'utf8' });
}

test('assinatura: fim do teste deixa só leitura e o pagamento registrado pelo dono reativa', async ({ page, browser }) => {
  test.setTimeout(120_000);
  // 1) O dono cria a conta do cliente (teste de 14 dias) e o login do administrador
  const dono = await clienteDe('plataforma');
  const marca = Date.now();
  const nomeConta = `Assinante ${marca}`;
  const email = `assina${marca}@cliente.e2e.test`;
  const { data: criada, error: erroConta } = await dono.rpc('plataforma_criar_conta', {
    p_nome: nomeConta,
    p_plano: 'essencial',
    p_teste: true,
    p_dias: 14,
    p_responsavel: 'Rui Responsável',
    p_email: email,
  });
  expect(erroConta).toBeNull();
  const conta = (criada as { conta_id: string; colaborador_id: string }).conta_id;
  const { data: login, error: erroLogin } = await dono.functions.invoke('cadastrar-conta', {
    body: {
      acao: 'admin_conta',
      colaborador_id: (criada as { colaborador_id: string }).colaborador_id,
      operacao: 'senha',
    },
  });
  expect(erroLogin).toBeNull();
  sqlLocal(`update public.planos set preco_assento = 10, minimo_assentos = 3 where id = 'essencial';`);
  const cliente: Login = {
    email,
    senha: (login as { senha: string }).senha,
    uid: '',
    colaboradorId: null,
    nome: 'Rui Responsável',
  };

  // 2) Faltando 1 dia, o responsável vê a faixa e abre Minha assinatura pelo atalho
  sqlLocal(`update public.contas set teste_ate = current_date + 1 where id = '${conta}';`);
  await entrar(page, cliente);
  // a senha provisória pede troca no primeiro acesso: se a tela aparecer, troca
  const novaSenha = page.locator('#nova-senha');
  if (await novaSenha.isVisible({ timeout: 3_000 }).catch(() => false)) {
    cliente.senha = `Rui${Date.now()}x`;
    await novaSenha.fill(cliente.senha);
    await page.locator('#confirma-senha').fill(cliente.senha);
    await page.getByRole('button', { name: /Salvar senha/ }).click();
  }
  await fecharBoasVindas(page, 15_000);
  await expect(page.getByText('Seu teste grátis termina amanhã.', { exact: false })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Ver minha conta' }).click();
  await expect(page.getByRole('heading', { name: 'Minha conta' })).toBeVisible();
  await expect(page.getByText('R$ 30,00').first()).toBeVisible(); // mínimo de 3 assentos × R$ 10

  // 3) Fim do teste: só leitura (o banco recusa gravar) e o cliente pede para assinar
  sqlLocal(`update public.contas set teste_ate = current_date - 1 where id = '${conta}';`);
  await page.reload();
  // A janela de boas-vindas volta a abrir enquanto a empresa nova não foi configurada
  await fecharBoasVindas(page, 15_000);
  await expect(
    page.getByText('O teste grátis terminou: o sistema está só para leitura.', {
      exact: false,
    })
  ).toBeVisible({ timeout: 20_000 });
  await abrirMenu(page, 'Minha conta', 'Administração');
  // Seção 47: os dois planos aparecem e "Quero assinar" pede o aceite dos termos
  await expect(page.getByText('Profissional', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quero assinar' })).toBeDisabled();
  await page.getByRole('checkbox', { name: /Li e aceito os Termos de uso/ }).check();
  await page.getByRole('button', { name: 'Quero assinar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(page.getByText(/Pedido enviado em/)).toBeVisible();

  // 4) O dono vê o pedido na Visão geral e registra o pagamento na ficha
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await entrar(p2, 'plataforma');
  const pedidos = p2.locator('#pedidos-assinatura');
  await pedidos.getByRole('button', { name: new RegExp(nomeConta) }).click();
  const ficha = p2.getByRole('dialog', { name: new RegExp(nomeConta) });
  await ficha.getByRole('button', { name: 'Registrar pagamento' }).first().click();
  const form = p2.getByRole('dialog', { name: /Registrar pagamento/ });
  await form.getByLabel('Forma *').selectOption('pix');
  await form.getByRole('button', { name: 'Registrar pagamento' }).click();
  // 31/12: não há estorno no painel, então confere conta, valor e período antes
  await p2.getByRole('alertdialog').getByRole('button', { name: 'Confirmar pagamento' }).click();
  await expect(ficha.getByText(/Pagamento registrado\. A conta fica ativa até/)).toBeVisible();
  await expect(ficha.getByText('Ativa', { exact: true }).first()).toBeVisible();
  await ctx.close();

  // 5) O cliente volta a gravar e vê o pagamento no histórico
  await page.reload();
  await expect(page.getByText('O teste grátis terminou', { exact: false })).toHaveCount(0);
  // 22/12: "Pular por agora" fica gravado; com a conta só leitura o banco recusou, então a janela pode voltar
  await fecharBoasVindas(page, 8_000);
  await abrirMenu(page, 'Minha conta', 'Administração');
  await expect(page.getByText(/Assinatura em dia até/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText('Pix', { exact: false }).first()).toBeVisible();
  const situacao = execFileSync('docker', ['exec', '-i', 'supabase_db_nexus-e2e', 'psql', '-U', 'postgres', '-tA', '-c', `select public.situacao_da_conta('${conta}')`], {
    encoding: 'utf8',
  }).trim();
  expect(situacao).toBe('ativa');
});
