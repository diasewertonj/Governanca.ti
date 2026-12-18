import { describe, expect, it } from 'vitest';
import {
  MENSAGEM_RECUPERACAO,
  cancelarRecuperacao,
  concluirRecuperacao,
  confirmarRecuperacao,
  pedirRecuperacao,
  recuperacaoInicial,
} from './recuperacaoSenha.ts';

describe('esqueci minha senha: confirmação antes de disparar (Lote 2 · Frente B)', () => {
  it('pedir mostra o e-mail fotografado; sem e-mail não abre a confirmação', () => {
    expect(pedirRecuperacao(recuperacaoInicial, '  ana@empresa.com.br ')).toEqual({
      fase: 'confirmando',
      email: 'ana@empresa.com.br',
    });
    expect(pedirRecuperacao(recuperacaoInicial, '   ')).toBe(recuperacaoInicial);
  });

  it('cancelar volta ao início sem enviar (nada foi disparado)', () => {
    const confirmando = pedirRecuperacao(recuperacaoInicial, 'ana@empresa.com.br');
    expect(cancelarRecuperacao(confirmando)).toEqual(recuperacaoInicial);
    // Cancelar fora da confirmação não mexe em envio em andamento
    const enviando = confirmarRecuperacao(confirmando);
    expect(cancelarRecuperacao(enviando)).toBe(enviando);
  });

  it('confirmar dispara uma vez: repetir enquanto envia ou depois não reenvia', () => {
    const confirmando = pedirRecuperacao(recuperacaoInicial, 'ana@empresa.com.br');
    const enviando = confirmarRecuperacao(confirmando);
    expect(enviando.fase).toBe('enviando');
    expect(confirmarRecuperacao(enviando)).toBe(enviando);
    const enviado = concluirRecuperacao(enviando, true);
    expect(enviado.fase).toBe('enviado');
    expect(confirmarRecuperacao(enviado)).toBe(enviado);
    // Pedir de novo depois de enviado reabre a confirmação (novo e-mail, nova confirmação)
    expect(pedirRecuperacao(enviado, 'outro@empresa.com.br')).toEqual({ fase: 'confirmando', email: 'outro@empresa.com.br' });
  });

  it('falha no envio volta para a confirmação, para tentar de novo conscientemente', () => {
    const enviando = confirmarRecuperacao(pedirRecuperacao(recuperacaoInicial, 'ana@empresa.com.br'));
    expect(concluirRecuperacao(enviando, false).fase).toBe('confirmando');
  });

  it('a mensagem de retorno é genérica: não diz se o e-mail tem conta', () => {
    expect(MENSAGEM_RECUPERACAO).toContain('Se este e-mail tiver acesso');
  });
});
