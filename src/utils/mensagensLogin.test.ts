import { describe, expect, it } from 'vitest';
import { ACESSO_ENCERRADO, erroDeLogin } from './mensagensLogin.ts';

describe('erroDeLogin', () => {
  it('senha errada', () => expect(erroDeLogin('Invalid login credentials')).toMatch(/^E-mail ou senha incorretos\. Se era a senha provisória/));
  it('pessoa desligada (login bloqueado) recebe a mensagem de acesso encerrado', () => {
    expect(erroDeLogin('User is banned')).toBe(ACESSO_ENCERRADO);
    expect(ACESSO_ENCERRADO).toBe('Seu acesso foi encerrado. Fale com o RH ou a T.I. da empresa.');
  });
  it('erro desconhecido não mostra texto técnico', () => expect(erroDeLogin('AuthApiError: 500 xyz')).not.toMatch(/AuthApiError|500/));
});
