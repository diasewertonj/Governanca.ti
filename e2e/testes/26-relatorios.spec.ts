// Relatórios: passa por todas as telas do menu (e pelas abas de cada uma), clica em cada botão de
// Excel, CSV e Imprimir e confere o que saiu. Só lê: não cria nem altera dados.
import fs from 'node:fs';
import { expect, test, type Download, type Page } from '@playwright/test';
import { abrirMenu, entrar, expandirMenu, fecharBoasVindas, menu, usuarios } from '../apoio/comum';

const QUEBRADO = /\b(undefined|null|NaN|Invalid Date)\b|\[object Object\]|Ã[§£¡©³ª­µ]/;
const BOTAO = /^(Imprimir|Excel|CSV|Exportar CSV|Exportar Excel|Relatório em (PDF|Excel))$/;

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    window.print = () => {};
  });
});

/** Devolve o problema do arquivo, ou null se está certo */
async function problemaDoArquivo(page: Page, d: Download): Promise<string | null> {
  const texto = fs.readFileSync((await d.path())!, 'utf8');
  const quebrado = texto.match(QUEBRADO);
  if (quebrado) return `texto quebrado: ${texto.slice(Math.max(0, quebrado.index! - 60), quebrado.index! + 40)}`;
  if (d.suggestedFilename().endsWith('.csv')) {
    if (!texto.startsWith('\uFEFF')) return 'CSV sem a marca de acentos do Excel';
    return texto.split('\n').length < 2 ? 'CSV sem linhas' : null;
  }
  const r = await page.evaluate((t) => {
    const x = new DOMParser().parseFromString(t, 'application/xml');
    return { erro: x.getElementsByTagName('parsererror').length, linhas: x.getElementsByTagName('Row').length };
  }, texto);
  return r.erro ? 'Excel mal formado' : r.linhas < 2 ? 'Excel sem linhas' : null;
}

interface Resultado {
  onde: string;
  saida: string;
  problema: string | null;
}

/** Clica em cada botão de relatório visível em `raiz` */
async function conferirBotoes(page: Page, raiz: ReturnType<Page['locator']>, onde: string, feitos: Map<string, Resultado>) {
  const botoes = raiz.getByRole('button', { name: BOTAO }).filter({ visible: true });
  const total = await botoes.count();
  for (let i = 0; i < total; i++) {
    const b = botoes.nth(i);
    const nome = (await b.getAttribute('aria-label')) || (await b.innerText()).trim();
    const chave = `${onde} · ${nome} ${i + 1}`;
    if (feitos.has(chave)) continue;
    if (await b.isDisabled()) {
      feitos.set(chave, { onde: chave, saida: 'desabilitado (sem dados)', problema: null });
      continue;
    }
    const baixou: Promise<Download | Page | null> = page.waitForEvent('download', { timeout: 10_000 }).catch(() => null);
    const abriu: Promise<Download | Page | null> = page.waitForEvent('popup', { timeout: 10_000 }).catch(() => null);
    await b.click();
    const saida = await Promise.race([baixou.then((d) => d ?? abriu), abriu.then((p) => p ?? baixou)]);
    if (!saida) {
      feitos.set(chave, { onde: chave, saida: 'nada', problema: 'o botão não gerou arquivo nem janela' });
    } else if ('suggestedFilename' in saida) {
      feitos.set(chave, { onde: chave, saida: saida.suggestedFilename(), problema: await problemaDoArquivo(page, saida) });
    } else {
      await saida.waitForLoadState('domcontentloaded').catch(() => undefined);
      await expect(saida.locator('body')).not.toBeEmpty();
      const texto = await saida.locator('body').innerText();
      const quebrado = texto.match(QUEBRADO);
      const problema = quebrado
        ? `texto quebrado: ${texto.slice(Math.max(0, quebrado.index! - 60), quebrado.index! + 40)}`
        : (await saida.title()).trim()
          ? null
          : 'janela sem título';
      feitos.set(chave, { onde: chave, saida: `janela "${await saida.title()}"`, problema });
      await saida.close();
    }
  }
}

function concluir(feitos: Map<string, Resultado>) {
  const lista = [...feitos.values()];
  lista.forEach((r) => console.log(`${r.problema ? 'RUIM' : 'ok  '} ${r.onde} → ${r.saida}${r.problema ? ` | ${r.problema}` : ''}`));
  expect(lista.filter((r) => r.problema)).toEqual([]);
  return lista;
}

const pronto = async (page: Page) => {
  await expect(page.locator('main')).not.toContainText('Carregando…', { timeout: 30_000 });
  await page.waitForTimeout(400);
};

test('relatórios: todo Excel, CSV e impressão das telas e abas sai certo', async ({ page }) => {
  test.setTimeout(15 * 60_000);
  await entrar(page, 'admin');
  await fecharBoasVindas(page, 3_000);
  await expandirMenu(page);
  const itens = await menu(page)
    .locator('nav button:not([aria-expanded])')
    .evaluateAll((bs) => bs.map((b) => (b.getAttribute('aria-label') || b.childNodes[0]?.textContent || b.textContent || '').trim()).filter(Boolean));
  const feitos = new Map<string, Resultado>();
  const main = page.locator('main');

  const conferirTela = async (onde: string) => {
    await conferirBotoes(page, main, onde, feitos);
    const abas = main.getByRole('tab').filter({ visible: true });
    const n = await abas.count();
    for (let i = 0; i < n; i++) {
      const aba = abas.nth(i);
      if (!(await aba.isVisible().catch(() => false)) || (await aba.isDisabled())) continue;
      const nome = (await aba.innerText()).split('\n')[0].trim();
      await aba.click();
      await pronto(page);
      await conferirBotoes(page, main, `${onde} › ${nome}`, feitos);
    }
  };
  const abrir = async (item: string) => {
    await expandirMenu(page);
    await menu(page).locator('nav button:not([aria-expanded])').filter({ hasText: item }).first().click();
    await pronto(page);
  };

  for (const item of itens) {
    await abrir(item);
    await conferirTela(item);
    // Central de relatórios: cada cartão "Abrir …" leva a um relatório
    if (item !== 'Relatórios') continue;
    const inicio = async () => {
      await abrir(item);
      await main.getByRole('tab').first().click();
      await pronto(page);
    };
    await inicio();
    const cartoes = main.getByRole('button', { name: /^Abrir / });
    const nomes = await cartoes.evaluateAll((bs) => bs.map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim()));
    for (const [i, nome] of nomes.entries()) {
      await inicio();
      await cartoes.nth(i).click();
      await pronto(page);
      await conferirTela(`${item} › ${nome}`);
    }
  }
  expect(concluir(feitos).filter((r) => !r.saida.startsWith('desabilitado')).length, 'relatórios gerados').toBeGreaterThan(10);
});

test('relatórios: ficha do colaborador em PDF e Excel', async ({ page }) => {
  await entrar(page, 'admin');
  await abrirMenu(page, 'Colaboradores', 'Pessoas');
  await page.getByPlaceholder(/Buscar por nome, matrícula/).fill(usuarios.colaborador.nome);
  await page.getByText(usuarios.colaborador.nome).filter({ visible: true }).first().click();
  const ficha = page.getByRole('dialog').filter({ hasText: usuarios.colaborador.nome }).last();
  await expect(ficha.getByRole('button', { name: 'Relatório em Excel' })).toBeVisible();
  const feitos = new Map<string, Resultado>();
  await conferirBotoes(page, ficha, 'Ficha do colaborador', feitos);
  expect(concluir(feitos)).toHaveLength(2);
});
