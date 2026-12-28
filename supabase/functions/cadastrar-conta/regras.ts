// Regras do cadastro público sem Deno, para poderem ser testadas (A5-05, A5-07 e A5-09).
import { apagarLoginDoCadastro, type AdminDeLogin } from '../_shared/apagarLogin.ts';

export const TETO_DE_CADASTROS = 'Muitos cadastros neste momento. Tente de novo mais tarde ou fale conosco pelo formulário.';

/**
 * Desfaz um cadastro depois do convite. O login só sai pelo caminho seguro (nascido nesta operação);
 * se não deu para conferir ou apagar, a conta é cancelada SEM liberar o e-mail.
 */
export async function desfazerCadastro(
  admin: AdminDeLogin,
  cancelar: (liberar: boolean) => PromiseLike<{ error: { message: string } | null }>,
  uid: string | undefined,
  colaboradorId: string,
  inicio: number
): Promise<void> {
  const login = uid ? await apagarLoginDoCadastro(admin, uid, colaboradorId, inicio) : 'preservado';
  const { error } = await cancelar(login !== 'falhou');
  if (error) console.error('desfazer cadastro: conta não cancelada', error.message);
}

const GENERICA = 'Não foi possível concluir o cadastro agora. Tente de novo em instantes.';

/** Resposta para o erro do banco: só repassa o que nós escrevemos; o resto é genérico */
export function respostaDoErro(erro: { code?: string; message: string }): { status: number; erro: string; interno: boolean } {
  if (erro.code === '54000') return { status: 429, erro: erro.message, interno: false };
  if (erro.code === '22023') return { status: 400, erro: erro.message, interno: false };
  // E-mail já usado: orienta sem dizer de quem é
  if (erro.code === '23505' && erro.message.startsWith('Este e-mail já está em uso')) {
    return {
      status: 409,
      erro: "Se você já usa o Nexus, entre ou use 'Esqueci minha senha'; se não, use outro e-mail.",
      interno: false,
    };
  }
  return { status: 500, erro: GENERICA, interno: true };
}
