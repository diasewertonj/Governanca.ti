// Varredura de telas por perfil: celular (375px), modo escuro e rótulos dos campos.
// Não falha por detalhe: grava os achados em e2e/achados/*.json (fora do git) e só
// reprova se alguma tela quebrar (erro do app) ou se o celular não conseguir abrir o menu.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { entrar, type Perfil } from '../apoio/comum';

const PERFIS: Perfil[] = ['admin', 'suporte', 'rh', 'compras', 'gestor', 'colaborador', 'externo'];
const pasta = path.resolve(import.meta.dirname, '../achados');
fs.mkdirSync(pasta, { recursive: true });

type Achado = { perfil: string; modo: string; tela: string; tipo: string; detalhe: string };

/** Abre (no celular) o menu e expande todos os grupos recolhidos. */
async function expandirGrupos(page: Page, mobile: boolean) {
  if (mobile) await page.getByRole('button', { name: 'Abrir menu', exact: true }).click({ timeout: 3000 }).catch(() => undefined);
  const grupos = page.getByRole('complementary', { name: 'Menu principal' }).locator('button[aria-expanded=false]');
  for (let i = (await grupos.count()) - 1; i >= 0; i--) await grupos.nth(i).click({ timeout: 3000 }).catch(() => undefined);
}

/** Nomes dos itens do menu lateral (sem o contador). */
async function itensDoMenu(page: Page): Promise<string[]> {
  const lateral = page.getByRole('complementary', { name: 'Menu principal' });
  await lateral.getByRole('button').nth(3).waitFor({ state: 'attached', timeout: 15_000 });
  const nomes = await lateral.getByRole('button').evaluateAll((bs) =>
    bs
      .filter((b) => !b.hasAttribute('aria-expanded'))
      .map((b) => (b.getAttribute('aria-label') || b.childNodes[0]?.textContent || b.textContent || '').trim())
      .filter((t) => t && !/^(Abrir chamado|Fechar menu)$/.test(t))
  );
  return nomes;
}

async function abrirItem(page: Page, nome: string, mobile: boolean) {
  const menu = page.getByRole('complementary', { name: 'Menu principal' });
  if (mobile) await page.getByRole('button', { name: 'Abrir menu', exact: true }).click({ timeout: 4000 }).catch(() => undefined);
  const botao = menu.getByRole('button', { name: new RegExp(`^${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first();
  if (!(await botao.isVisible().catch(() => false))) await expandirGrupos(page, false);
  if (!(await botao.isVisible().catch(() => false))) return false;
  await botao.click();
  await page.waitForTimeout(400);
  return true;
}

/** Mede a tela atual: rolagem lateral, campos sem rótulo e (no escuro) texto de baixo contraste. */
async function medir(page: Page, escuro: boolean) {
  return page.evaluate((verContraste) => {
    const vis = (e: Element) => {
      const r = (e as HTMLElement).getBoundingClientRect();
      const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const nomeDe = (e: Element) => {
      const el = e as HTMLInputElement;
      return (
        e.getAttribute('aria-label') ||
        e.getAttribute('aria-labelledby') ||
        e.getAttribute('title') ||
        (el.labels && el.labels.length ? 'label' : '') ||
        (e.closest('label') ? 'label' : '')
      );
    };
    const semRotulo = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea')]
      .filter(vis)
      .filter((e) => !nomeDe(e))
      .map((e) => `${e.tagName.toLowerCase()}[${e.getAttribute('placeholder') || e.getAttribute('type') || ''}]`);
    const larguraJanela = document.documentElement.clientWidth;
    const rolagemLateral = document.documentElement.scrollWidth - larguraJanela;
    const estourados = [...document.querySelectorAll('main *')]
      .filter(vis)
      .filter((e) => (e as HTMLElement).getBoundingClientRect().right > larguraJanela + 2 && !e.closest('[class*="overflow-x"], table, pre, code'))
      .slice(0, 3)
      .map((e) => `${e.tagName.toLowerCase()}:${(e.textContent || '').trim().slice(0, 40)}`);
    const baixoContraste: string[] = [];
    if (verContraste) {
      const lum = (c: number[]) => {
        const f = c.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
      };
      const rgba = (s: string) => (s.match(/[\d.]+/g) || []).map(Number);
      const fundoDe = (e: Element | null): number[] => {
        let a: Element | null = e;
        while (a) {
          const c = rgba(getComputedStyle(a).backgroundColor);
          if (c.length >= 3 && (c[3] === undefined || c[3] > 0.5)) return c;
          a = a.parentElement;
        }
        return [255, 255, 255];
      };
      for (const e of document.querySelectorAll('main *')) {
        if (!vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 2)) continue;
        const fg = rgba(getComputedStyle(e).color);
        if (fg.length < 3) continue;
        const bg = fundoDe(e);
        const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
        const razao = (l1 + 0.05) / (l2 + 0.05);
        if (razao < 3) baixoContraste.push(`${razao.toFixed(1)}:1 "${(e.textContent || '').trim().slice(0, 40)}"`);
      }
    }
    const quebrou = /Algo deu errado|Something went wrong/i.test(document.body.innerText);
    return { semRotulo, rolagemLateral, estourados, baixoContraste: baixoContraste.slice(0, 5), nContraste: baixoContraste.length, quebrou };
  }, escuro);
}

test.use({ actionTimeout: 20_000 });
test.describe.configure({ retries: 1 }); // varredura longa: uma falha de rede passageira não deve reprovar
const modos = [
  { nome: 'desktop', viewport: { width: 1280, height: 720 }, escuro: false, mobile: false },
  { nome: 'celular', viewport: { width: 375, height: 812 }, escuro: false, mobile: true },
  { nome: 'escuro', viewport: { width: 1280, height: 720 }, escuro: true, mobile: false },
] as const;
// Modo escuro mede só o contraste (componentes compartilhados): 3 perfis cobrem as telas da
// T.I., de Compras e da Minha área e poupam ~2 min no CI
const PERFIS_ESCURO: Perfil[] = ['admin', 'compras', 'colaborador'];

for (const modo of modos) {
  test(`telas — ${modo.nome}: ${modo.escuro ? PERFIS_ESCURO.join(', ') : 'todos os perfis'}`, async ({ browser }) => {
    test.setTimeout(600_000);
    const achados: Achado[] = [];
    for (const perfil of modo.escuro ? PERFIS_ESCURO : PERFIS) {
      const ctx = await browser.newContext({ viewport: modo.viewport, colorScheme: modo.escuro ? 'dark' : 'light', hasTouch: modo.mobile });
      const page = await ctx.newPage();
      await entrar(page, perfil);
      if (modo.escuro) await page.evaluate(() => document.documentElement.classList.add('dark'));
      await expandirGrupos(page, modo.mobile);
      const itens = await itensDoMenu(page);
      expect(itens.length, `itens do menu de ${perfil}`).toBeGreaterThan(2);
      for (const item of itens) {
        try {
          if (!(await abrirItem(page, item, modo.mobile))) continue;
        } catch (e) {
          achados.push({ perfil, modo: modo.nome, tela: item, tipo: 'não abriu', detalhe: String(e).slice(0, 120) });
          continue;
        }
        const m = await medir(page, modo.escuro);
        expect(m.quebrou, `${perfil}/${item} quebrou`).toBe(false);
        if (modo.nome === 'desktop' && m.semRotulo.length) achados.push({ perfil, modo: modo.nome, tela: item, tipo: 'campo sem rótulo', detalhe: [...new Set(m.semRotulo)].join(', ') });
        if (modo.mobile && (m.rolagemLateral > 2 || m.estourados.length)) achados.push({ perfil, modo: modo.nome, tela: item, tipo: 'corte/rolagem lateral', detalhe: `${m.rolagemLateral}px; ${m.estourados.join(' | ')}` });
        if (modo.escuro && m.nContraste) achados.push({ perfil, modo: modo.nome, tela: item, tipo: 'contraste baixo', detalhe: `${m.nContraste}: ${m.baixoContraste.join(' | ')}` });
        if (modo.mobile) await page.screenshot({ path: path.join(pasta, `${modo.nome}-${perfil}-${item.replace(/\W+/g, '_')}.png`) });
      }
      await ctx.close();
    }
    fs.writeFileSync(path.join(pasta, `telas-${modo.nome}.json`), JSON.stringify(achados, null, 1));
    console.log(`ACHADOS ${modo.nome}: ${achados.length}`);
  });
}
