// Apoio dos testes E2E: logins da carga fictícia, entrada pela tela e cliente
// direto no Supabase LOCAL (para conferir a recusa na resposta do banco).
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, type Page } from '@playwright/test';
import { exigirLocal } from './local.mjs';

const pastaAuth = path.resolve(import.meta.dirname, '../.auth');
const lerJson = <T>(arquivo: string): T => JSON.parse(fs.readFileSync(path.join(pastaAuth, arquivo), 'utf8')) as T;

export type Perfil = 'admin' | 'suporte' | 'rh' | 'compras' | 'gestor' | 'colaborador' | 'externo' | 'multi' | 'plataforma';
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

export const menu = (page: Page) => page.getByRole('complementary', { name: 'Menu principal' });

/** Abre um item do menu lateral, expandindo o grupo se preciso. */
export async function abrirMenu(page: Page, item: string, grupo?: string) {
  const m = menu(page);
  const botao = m.getByRole('button', { name: item, exact: true });
  if (grupo && !(await botao.isVisible())) await m.getByRole('button', { name: grupo }).click();
  await botao.click();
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
