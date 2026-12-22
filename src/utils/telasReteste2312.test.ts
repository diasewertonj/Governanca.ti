// Reteste 23/12 · regras de texto e contraste que valem para o código das telas.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = join(__dirname, '..');
const arquivos = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? arquivos(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });

describe('reteste 23/12 · telas', () => {
  it('I: o produto se chama "Nexus" nas telas (sem "Nexus IT & HR")', () => {
    const com = arquivos(raiz).filter((f) => readFileSync(f, 'utf8').includes('Nexus IT & HR') && !f.endsWith(join('types', 'index.ts')));
    expect(com).toEqual([]);
  });
  it('19: login sem variantes dark: (o tema escuro já troca a paleta; dark:text-slate-300 virava texto escuro sobre fundo escuro)', () => {
    for (const f of ['components/auth/LoginView.tsx', 'landing/LoginRapido.tsx', 'landing/BotaoGoogle.tsx'])
      expect(readFileSync(join(raiz, f), 'utf8'), f).not.toMatch(/\bdark:/);
  });
});
