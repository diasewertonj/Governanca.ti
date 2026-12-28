import { describe, expect, it, vi } from 'vitest';
import { ipDaBorda, ipOuBalde } from '../../supabase/functions/_shared/ip.ts';
import type { AdminDeLogin } from '../../supabase/functions/_shared/apagarLogin.ts';
import { desfazerCadastro, respostaDoErro } from '../../supabase/functions/cadastrar-conta/regras.ts';

describe('cadastro pelo site', () => {
  it('usa cf-connecting-ip, depois x-real-ip, e nunca x-forwarded-for', () => {
    const todos = new Headers({ 'x-forwarded-for': '1.1.1.1', 'x-real-ip': '8.8.8.8', 'cf-connecting-ip': '9.9.9.9' });
    expect(ipDaBorda(todos)).toBe('9.9.9.9');
    expect(ipDaBorda(new Headers({ 'x-forwarded-for': '1.1.1.1', 'x-real-ip': ' 8.8.8.8 ' }))).toBe('8.8.8.8');
    expect(ipDaBorda(new Headers({ 'x-forwarded-for': '1.1.1.1' }))).toBeNull();
    // o monitoramento nunca recusa: sem endereço, um balde só
    expect(ipOuBalde(new Headers({ 'x-forwarded-for': '1.1.1.1' }))).toBe('desconhecido');
    expect(ipOuBalde(todos)).toBe('9.9.9.9');
  });

  it('só libera o e-mail se o login convidado não ficou vivo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const inicio = Date.now();
    const caso = async (erroApagar: { message: string } | null, livre = true) => {
      const admin: AdminDeLogin = {
        auth: {
          admin: {
            getUserById: async () => ({ data: { user: { created_at: new Date(inicio).toISOString() } }, error: null }),
            deleteUser: async () => ({ error: erroApagar }),
          },
        },
        rpc: async () => ({ data: livre, error: null }),
      };
      const cancelar = vi.fn<(liberar: boolean) => Promise<{ error: null }>>(async () => ({ error: null }));
      await desfazerCadastro(admin, cancelar, 'u', 'c', inicio);
      return cancelar.mock.calls;
    };
    expect(await caso(null)).toEqual([[true]]);
    expect(await caso({ message: 'indisponível' })).toEqual([[false]]);
    expect(await caso(null, false)).toEqual([[true]]); // login de outra pessoa: preservado, o banco decide
  });

  it('orienta quem já tem o e-mail no Nexus', () => {
    const r = respostaDoErro({ code: '23505', message: 'Este e-mail já está em uso no Nexus. Entre com ele ou use outro e-mail.' });
    expect(r.status).toBe(409);
    expect(r.erro).toContain('Esqueci minha senha');
  });

  it('repassa limite e validação, e esconde erro interno', () => {
    expect(respostaDoErro({ code: '54000', message: 'Muitas tentativas' })).toMatchObject({ status: 429, erro: 'Muitas tentativas' });
    expect(respostaDoErro({ code: '22023', message: 'Informe seu nome.' })).toMatchObject({ status: 400, erro: 'Informe seu nome.' });
    const interno = respostaDoErro({ code: '23505', message: 'duplicate key value violates unique constraint "x"' });
    expect(interno).toMatchObject({ status: 500, interno: true });
    expect(interno.erro).not.toContain('duplicate');
  });
});
