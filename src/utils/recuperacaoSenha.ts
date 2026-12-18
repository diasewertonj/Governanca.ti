/**
 * Lote 2 · Frente B — "Esqueci minha senha" com confirmação (decisão do dono).
 * Fonte única do fluxo usado no login da landing (LoginRapido) e no login do
 * app (LoginView): pedir mostra o e-mail e espera confirmação; cancelar não
 * envia nada; confirmar dispara uma vez só (clique repetido enquanto envia ou
 * depois de enviado não reenvia); o retorno é sempre a mesma mensagem, exista
 * ou não conta com aquele e-mail (não vaza quem tem acesso).
 */
export type FaseRecuperacao = 'inicio' | 'confirmando' | 'enviando' | 'enviado';

export interface EstadoRecuperacao {
  fase: FaseRecuperacao;
  /** E-mail fotografado ao pedir: é ele que a confirmação mostra e o envio usa */
  email: string;
}

export const recuperacaoInicial: EstadoRecuperacao = { fase: 'inicio', email: '' };

export const MENSAGEM_RECUPERACAO =
  'Se este e-mail tiver acesso ao sistema, você receberá em instantes um link para definir uma nova senha.';

/** Pedir: só sai do início (ou de um envio já concluído) com e-mail preenchido */
export const pedirRecuperacao = (estado: EstadoRecuperacao, email: string): EstadoRecuperacao =>
  (estado.fase === 'inicio' || estado.fase === 'enviado') && email.trim()
    ? { fase: 'confirmando', email: email.trim() }
    : estado;

/** Cancelar a confirmação: volta sem enviar */
export const cancelarRecuperacao = (estado: EstadoRecuperacao): EstadoRecuperacao =>
  estado.fase === 'confirmando' ? recuperacaoInicial : estado;

/** Confirmar: uma vez só — fora da confirmação, não dispara de novo */
export const confirmarRecuperacao = (estado: EstadoRecuperacao): EstadoRecuperacao =>
  estado.fase === 'confirmando' ? { ...estado, fase: 'enviando' } : estado;

export const concluirRecuperacao = (estado: EstadoRecuperacao, sucesso: boolean): EstadoRecuperacao =>
  estado.fase !== 'enviando' ? estado : sucesso ? { ...estado, fase: 'enviado' } : { ...estado, fase: 'confirmando' };
