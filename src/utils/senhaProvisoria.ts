/**
 * Senha provisória (criada pela T.I.): o aviso de troca e a validade ficam em app_metadata, que só o
 * servidor altera. Quem garante é o banco; aqui é só o que a tela mostra.
 */
export const SENHA_PROVISORIA_VENCIDA = 'Sua senha provisória venceu. Peça à T.I. uma nova.';

export type SituacaoSenha = 'ok' | 'trocar' | 'vencida';

export function situacaoSenha(
  usuario: { app_metadata?: Record<string, unknown>; user_metadata?: Record<string, unknown> },
  agora = Date.now()
): SituacaoSenha {
  const app = usuario.app_metadata || {};
  // user_metadata: só para logins criados antes de a função de servidor gravar em app_metadata
  const pendente =
    app.precisa_trocar_senha === undefined ? usuario.user_metadata?.precisa_trocar_senha === true : app.precisa_trocar_senha === true;
  if (!pendente) return 'ok';
  const ate = typeof app.senha_provisoria_ate === 'string' ? Date.parse(app.senha_provisoria_ate) : NaN;
  return ate <= agora ? 'vencida' : 'trocar';
}
