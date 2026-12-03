// Achado do teste E2E: no login antigo, os rótulos precisam estar ligados aos campos (leitor de tela).
// A tela só aparece com sessão sem cadastro de pessoa, difícil de alcançar pelo navegador: confere o código.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('LoginView: rótulos ligados aos campos', () => {
  const fonte = readFileSync(new URL('./LoginView.tsx', import.meta.url), 'utf8');
  for (const id of ['login-email', 'login-senha']) {
    it(`o rótulo htmlFor="${id}" tem o campo id="${id}"`, () => {
      expect(fonte).toContain(`htmlFor="${id}"`);
      expect(fonte).toContain(`id="${id}"`);
    });
  }
});
