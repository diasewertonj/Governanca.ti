// Apoio dos testes E2E: logins da carga fictícia, entrada pela tela e cliente
// direto no Supabase LOCAL (para conferir a recusa na resposta do banco).
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, type Locator, type Page } from '@playwright/test';
import { exigirLocal } from './local.mjs';

const pastaAuth = path.resolve(import.meta.dirname, '../.auth');
const lerJson = <T>(arquivo: string): T => JSON.parse(fs.readFileSync(path.join(pastaAuth, arquivo), 'utf8')) as T;

export type Perfil = 'admin' | 'suporte' | 'rh' | 'compras' | 'gestor' | 'colaborador' | 'externo' | 'multi' | 'desligada' | 'plataforma';
export interface Login {
  email: string;
  senha: string;
  uid: string;
  colaboradorId: string | null;
  nome: string;
}
export const ambiente = lerJson<{ apiUrl: string; anonKey: string; mailpitUrl: string }>('ambiente.json');
exigirLocal(ambiente.apiUrl);
export const usuarios = lerJson<Record<Perfil, Login>>('usuarios.json');
/**
 * Local sem o Realtime do Supabase (no Windows ele não sobe): E2E_SEM_REALTIME=1 pula só
 * as conferências "chega ao vivo, sem recarregar". No CI o Realtime roda e tudo é conferido.
 */
export const semRealtime = process.env.E2E_SEM_REALTIME === '1';

/** Entra pela tela de login da landing (o login real do app). */
export async function entrar(page: Page, perfil: Perfil | Login, senha?: string) {
  const u = typeof perfil === 'string' ? usuarios[perfil] : perfil;
  await page.goto('/#entrar');
  const dialogo = page.getByRole('dialog', { name: 'Entrar no Nexus' });
  await dialogo.getByLabel('E-mail').fill(u.email);
  await dialogo.getByLabel('Senha').fill(senha ?? u.senha);
  await dialogo.getByRole('button', { name: 'Entrar', exact: true }).click();
  // O evento "load" do app em modo dev às vezes demora; "domcontentloaded" basta aqui
  await page.waitForURL('**/app/**', { waitUntil: 'domcontentloaded' });
}

/**
 * Seção 64: no 1º acesso o administrador de uma empresa nova vê a janela de boas-vindas.
 * Fecha com "Pular por agora" se ela aparecer (a carga fictícia já marca a Demo Ltda como vista).
 */
export async function fecharBoasVindas(page: Page, espera = 8_000) {
  const janela = page.getByRole('dialog', { name: /Boas-vindas ao Nexus/ });
  if (await janela.waitFor({ state: 'visible', timeout: espera }).then(() => true, () => false)) {
    await janela.getByRole('button', { name: 'Pular por agora' }).click();
    await expect(janela).toBeHidden();
  }
}

export const menu = (page: Page) => page.getByRole('complementary', { name: 'Menu principal' });

/**
 * Os grupos do menu começam fechados (fora o da tela atual) e os itens deles nem existem
 * na página. Abre o `grupo` (ou todos) só quando está fechado, sem fechar o que já está aberto.
 * Use antes de afirmar que um item NÃO está no menu.
 */
export async function expandirMenu(page: Page, grupo?: string) {
  const titulos = menu(page).locator('nav button[aria-expanded]');
  await expect(menu(page).locator('nav button').first()).toBeAttached();
  const alvo = grupo ? titulos.and(menu(page).getByRole('button', { name: grupo, exact: true })) : titulos;
  const fechados = alvo.and(page.locator('[aria-expanded="false"]'));
  while (await fechados.count()) await fechados.first().click();
}

/** Deixa o item visível no menu (abrindo o grupo se preciso) e o devolve, para clicar ou conferir. */
export async function mostrarItem(page: Page, item: string | RegExp, grupo?: string): Promise<Locator> {
  const m = menu(page);
  // Sem os títulos de grupo: "Plataforma" e "Fornecedores e contratos" também casariam
  const botao = m
    .locator('button:not([aria-expanded])')
    .and(typeof item === 'string' ? m.getByRole('button', { name: item, exact: true }) : m.getByRole('button', { name: item }))
    .first();
  // Repete: o menu ainda pode estar carregando (ou trocando de empresa)
  await expect(async () => {
    if (!(await botao.isVisible())) await expandirMenu(page, grupo);
    await expect(botao).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  return botao;
}

/** Abre um item do menu lateral, expandindo o grupo se preciso. */
export async function abrirMenu(page: Page, item: string | RegExp, grupo?: string) {
  await (await mostrarItem(page, item, grupo)).click();
}

/**
 * A T.I. cria o acesso pela ficha do colaborador (Pessoas e acessos lista só a equipe do
 * sistema; os demais funcionários ficam em Colaboradores). Devolve a senha provisória.
 */
export async function criarAcessoPelaFicha(page: Page, nome: string): Promise<string> {
  await abrirMenu(page, 'Colaboradores', 'Pessoas');
  await page.getByPlaceholder(/Buscar por nome, matrícula/).fill(nome);
  await page.getByText(nome).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: 'Criar acesso', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Gerar', exact: true }).click();
  const senha = page.locator('code.select-all').first();
  await expect(senha).toBeVisible({ timeout: 15_000 });
  // 22/12: a ficha atualiza na hora (antes continuava "Sem login" com a senha na tela)
  const ficha = page.getByRole('dialog').filter({ hasText: nome }).last();
  await expect(ficha.getByText('Tem login', { exact: true })).toBeVisible();
  await expect(ficha.getByText('Sem login', { exact: true })).toHaveCount(0);
  return (await senha.innerText()).trim();
}

/**
 * A T.I. cota o pedido (de T.I.) aberto na ficha: estimativa + uma opção "Sem link" com fornecedor e preço.
 * A aprovação só aparece com a cotação pronta (cada item com pelo menos uma opção).
 */
export async function cotarPedido(page: Page, valor: string) {
  // O botão aparece na faixa "Sua vez" e na barra da ficha: qualquer um abre a cotação
  await page.getByRole('button', { name: 'Editar cotação' }).first().click();
  await page.getByLabel('Valor unitário estimado').fill(valor);
  await page.getByRole('button', { name: 'Adicionar opção sem link' }).first().click();
  // Cada opção precisa da loja, do fornecedor ou do link
  await page.getByLabel('Loja/fornecedor').selectOption({ label: 'Dell Computadores do Brasil' });
  await page.getByLabel('Preço unitário').fill(valor);
  await salvarCotacao(page);
}

/**
 * Achado 22/12 (20): com opção em todo item, o botão é "Salvar e enviar para aprovação" e pede
 * confirmação; com item sem opção continua "Salvar cotação" (o pedido fica em cotação).
 */
export async function salvarCotacao(page: Page) {
  const salvar = page.getByRole('button', { name: /^(Salvar cotação|Salvar e enviar para aprovação)$/ });
  const vaiParaAprovacao = (await salvar.innerText()).includes('enviar para aprovação');
  await salvar.click();
  if (vaiParaAprovacao) await page.getByRole('alertdialog').getByRole('button', { name: 'Enviar para aprovação', exact: true }).click();
  await expect(salvar).toBeHidden();
}

/**
 * Seletor de data próprio (CampoData, 17/12): botão que abre um calendário. Navega
 * pelas setas até o mês e clica no dia (rótulo dd/mm/aaaa). `campo` = o botão do campo.
 */
export async function escolherData(page: Page, campo: Locator, iso: string) {
  const [ano, mes, dia] = iso.split('-');
  const rotulo = `${dia}/${mes}/${ano}`;
  await campo.click();
  const cal = page.getByRole('dialog', { name: 'Escolher data' });
  await expect(cal).toBeVisible();
  for (let i = 0; i < 36; i++) {
    const alvo = cal.getByRole('button', { name: rotulo, exact: true });
    if (await alvo.count()) {
      await alvo.click();
      await expect(cal).toBeHidden();
      return;
    }
    // Mês mostrado: pelo rótulo do primeiro dia da grade (01/mm/aaaa)
    const primeiro = (await cal.getByRole('button', { name: /^01\/\d\d\/\d{4}$/ }).getAttribute('aria-label')) || '';
    const [, m, a] = primeiro.split('/');
    const antes = `${a}-${m}` > `${ano}-${mes}`;
    await cal.getByRole('button', { name: antes ? 'Mês anterior' : 'Próximo mês' }).click();
  }
  throw new Error(`Data ${rotulo} não encontrada no calendário`);
}

/** Cliente direto no banco local, logado como o perfil (igual ao navegador, sem a tela). */
export async function clienteDe(perfil: Perfil): Promise<SupabaseClient> {
  const c = createClient(ambiente.apiUrl, ambiente.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email: usuarios[perfil].email, password: usuarios[perfil].senha });
  expect(error, `login de ${perfil} no banco`).toBeNull();
  return c;
}

/** Último e-mail da caixa falsa (Mailpit) para o destinatário. */
export async function ultimoEmail(para: string): Promise<{ assunto: string; html: string }> {
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`${ambiente.mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${para}`)}`);
    const lista = (await r.json()) as { messages?: { ID: string; Subject: string }[] };
    const msg = lista.messages?.[0];
    if (msg) {
      const det = (await (await fetch(`${ambiente.mailpitUrl}/api/v1/message/${msg.ID}`)).json()) as { HTML: string; Text: string };
      return { assunto: msg.Subject, html: det.HTML || det.Text };
    }
    await new Promise((ok) => setTimeout(ok, 500));
  }
  throw new Error(`Nenhum e-mail para ${para} na caixa falsa`);
}

/** Campo de pessoa com busca: abre a lista e escolhe a primeira opção que bate; devolve o texto. */
export async function escolherPessoa(campo: Locator, padrao: RegExp | string): Promise<string> {
  await campo.click();
  const lista = campo.page().locator(`[id="${await campo.getAttribute('aria-controls')}"]`);
  const opcao = lista.getByRole('option').filter({ hasText: padrao }).first();
  await expect(opcao).toBeVisible();
  const texto = await opcao.innerText();
  await opcao.click();
  await expect(lista).toBeHidden();
  return texto;
}
