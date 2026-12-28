import { describe, expect, it } from 'vitest';
import { comAvisoDeSessao, ouvirSessaoBarrada, sessaoEncerrada, situacaoSenha } from './senhaProvisoria.ts';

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

describe('sessão recusada pelo banco no meio do uso', () => {
  const chamar = async (status: number, corpo: unknown) => {
    let avisos = 0;
    const parar = ouvirSessaoBarrada(() => (avisos += 1));
    const r = await comAvisoDeSessao(async () => new Response(JSON.stringify(corpo), { status }))('http://x/rest/v1/ativos');
    parar();
    expect(await r.json()).toEqual(corpo); // quem chamou ainda lê a resposta
    return avisos;
  };

  it('avisa só na recusa da senha provisória, não em qualquer 42501', async () => {
    expect(await chamar(403, { code: '42501', message: 'Troque a senha provisória ou entre de novo para continuar.' })).toBe(1);
    expect(await chamar(403, { code: '42501', message: 'permission denied for table x' })).toBe(0);
  });
});

describe('sessão encerrada ao voltar para a aba', () => {
  it('só a recusa do servidor tira da tela; falha de rede não', () => {
    expect(sessaoEncerrada({ name: 'AuthSessionMissingError', status: 400 })).toBe(true);
    expect(sessaoEncerrada({ status: 403 })).toBe(true);
    expect(sessaoEncerrada({ name: 'AuthRetryableFetchError', status: 0 })).toBe(false);
    expect(sessaoEncerrada({ status: 500 })).toBe(false);
    expect(sessaoEncerrada(null)).toBe(false);
  });
});
