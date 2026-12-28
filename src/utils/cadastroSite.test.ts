import { describe, expect, it } from 'vitest';
import { ipDe, respostaDoErro } from '../../supabase/functions/cadastrar-conta/regras';

describe('cadastro pelo site', () => {
  it('não deixa o x-forwarded-for do cliente mudar o endereço', () => {
    expect(ipDe(new Headers({ 'x-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '9.9.9.9' }))).toBe('9.9.9.9');
    expect(ipDe(new Headers({ 'x-forwarded-for': '1.1.1.1', 'x-real-ip': '8.8.8.8' }))).toBe('8.8.8.8');
    expect(ipDe(new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }))).toBe('1.1.1.1');
    expect(ipDe(new Headers())).toBe('desconhecido');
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
