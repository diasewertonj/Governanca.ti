import { describe, expect, it } from 'vitest';
import { situacaoSenha } from './senhaProvisoria.ts';

const agora = Date.parse('2026-12-24T12:00:00Z');

describe('senha provisória', () => {
  it('pede a troca enquanto vale e avisa quando venceu', () => {
    const app = { precisa_trocar_senha: true, senha_provisoria_ate: '2026-12-25T12:00:00Z' };
    expect(situacaoSenha({ app_metadata: app }, agora)).toBe('trocar');
    expect(situacaoSenha({ app_metadata: app }, agora + 25 * 3600_000)).toBe('vencida');
  });

  it('o que o usuário apaga em user_metadata não tira o aviso do servidor', () => {
    expect(situacaoSenha({ app_metadata: { precisa_trocar_senha: true }, user_metadata: { precisa_trocar_senha: false } }, agora)).toBe('trocar');
  });

  it('login antigo (só user_metadata) continua pedindo a troca; trocada, libera', () => {
    expect(situacaoSenha({ user_metadata: { precisa_trocar_senha: true } }, agora)).toBe('trocar');
    expect(situacaoSenha({ app_metadata: { precisa_trocar_senha: false }, user_metadata: { precisa_trocar_senha: true } }, agora)).toBe('ok');
  });
});
