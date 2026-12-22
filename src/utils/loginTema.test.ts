// 22/12 · O login segue o tema do site e fica legível nos dois temas
// (inclusive a mensagem "Seu acesso foi encerrado").
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHAVE_TEMA_SITE, aplicarTemaDoLogin, temaDoSite } from './tema.ts';

const raiz = join(__dirname, '..');
const css = readFileSync(join(raiz, 'landing/login.css'), 'utf8');

/** Cor de uma propriedade numa regra exata do login.css (ex.: ".dark .login-alerta", "color") */
function cor(seletor: string, prop: string): string {
  const bloco = css.match(new RegExp(`(^|\\n)${seletor.replace(/\./g, '\\.')} \\{([^}]*)\\}`));
  const valor = bloco?.[2].match(new RegExp(`(^|\\s)${prop}:\\s*(#[0-9a-f]{6})`, 'i'))?.[2];
  if (!valor) throw new Error(`sem ${prop} em ${seletor}`);
  return valor;
}
function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

describe('login: legível nos dois temas (WCAG AA, 4,5:1)', () => {
  for (const tema of ['', '.dark '] as const) {
    const nome = tema ? 'escuro' : 'claro';
    const fundoCartao = cor(`${tema}.login-cartao`, 'background-color');
    const pares: [string, string, string][] = [
      ['título', fundoCartao, cor(`${tema}.login-titulo`, 'color')],
      ['subtítulo', fundoCartao, cor(`${tema}.login-texto`, 'color')],
      ['rótulos', fundoCartao, cor(`${tema}.login-rotulo`, 'color')],
      ['campo', cor(`${tema}.login-campo`, 'background-color'), cor(`${tema}.login-campo`, 'color')],
      ['"Seu acesso foi encerrado" (alerta)', cor(`${tema}.login-alerta`, 'background-color'), cor(`${tema}.login-alerta`, 'color')],
      ['aviso do link', fundoCartao, cor(`${tema}.login-aviso`, 'color')],
      ['confirmação do link', cor(`${tema}.login-caixa`, 'background-color'), cor(`${tema}.login-caixa`, 'color')],
      ['links', fundoCartao, cor(`${tema}.login-link`, 'color')],
      ['botão Cancelar', fundoCartao, cor(`${tema}.login-secundario`, 'color')],
      ['botão Google', cor(`${tema}.login-google`, 'background-color'), cor(`${tema}.login-google`, 'color')],
      ['fechar (X)', fundoCartao, cor(`${tema}.login-fechar`, 'color')],
    ];
    for (const [o, fundo, texto] of pares)
      it(`${nome}: ${o} (${texto} sobre ${fundo})`, () => expect(contraste(fundo, texto)).toBeGreaterThanOrEqual(4.5));
  }
  it('o cartão escuro é escuro de fato (site escuro → login escuro)', () => {
    expect(luminancia(cor('.dark .login-cartao', 'background-color'))).toBeLessThan(0.05);
    expect(luminancia(cor('.login-cartao', 'background-color'))).toBeGreaterThan(0.9);
  });
});

describe('login: as telas usam as cores do login.css (nada de "dark:" que inverte no /app)', () => {
  const arquivos = ['components/auth/LoginView.tsx', 'landing/LoginRapido.tsx', 'landing/BotaoGoogle.tsx'];
  for (const f of arquivos) {
    const fonte = readFileSync(join(raiz, f), 'utf8');
    it(`${f}: importa login.css e não usa dark: nem cor fixa de texto/fundo do Tailwind`, () => {
      expect(fonte).toMatch(/login\.css'/);
      expect(fonte).not.toMatch(/\bdark:/);
      expect(fonte).not.toMatch(/\b(bg-white|text-slate-\d+|bg-red-50|text-red-\d+|text-blue-\d+)\b/);
    });
  }
  it('a mensagem de erro (acesso encerrado) usa login-alerta nas duas telas de login', () => {
    for (const f of ['components/auth/LoginView.tsx', 'landing/LoginRapido.tsx'])
      expect(readFileSync(join(raiz, f), 'utf8'), f).toMatch(/role="alert" className="login-alerta/);
  });
});

describe('login: segue o tema do site, sem botão', () => {
  afterEach(() => vi.unstubAllGlobals());
  const preparar = (salvo: string | null, sistemaEscuro = false, temaApp: string | null = null) => {
    const classes = new Set<string>();
    const html = { classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) }, style: {} as Record<string, string> };
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === CHAVE_TEMA_SITE ? salvo : k === 'nexus_tema' ? temaApp : null), setItem: () => undefined });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: sistemaEscuro }) });
    vi.stubGlobal('document', { documentElement: html });
    return classes;
  };
  it('site escuro → login escuro, e volta ao tema do sistema ao sair do login', () => {
    const classes = preparar('escuro', false, 'claro');
    const voltar = aplicarTemaDoLogin();
    expect(classes.has('dark')).toBe(true);
    voltar();
    expect(classes.has('dark')).toBe(false);
  });
  it('site claro → login claro, mesmo com o sistema escuro', () => {
    const classes = preparar('claro', true);
    aplicarTemaDoLogin();
    expect(classes.has('dark')).toBe(false);
  });
  it('sem escolha no site → segue o sistema (como a landing)', () => {
    preparar(null, true);
    expect(temaDoSite()).toBe('escuro');
    preparar(null, false);
    expect(temaDoSite()).toBe('claro');
  });
});
