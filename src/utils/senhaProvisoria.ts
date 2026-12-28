/**
 * Senha provisória (criada pela T.I.): o aviso de troca e a validade ficam em app_metadata, que só o
 * servidor altera. Quem garante é o banco; aqui é só o que a tela mostra.
 */
export const SENHA_PROVISORIA_VENCIDA =
  'Sua senha provisória venceu. Peça outra à T.I. ou, daqui a alguns minutos, use "Esqueci minha senha".';

/** O banco recusou a sessão no meio do uso (senha redefinida ou sessão encerrada) */
export const SESSAO_BARRADA = 'Seu acesso foi redefinido ou a sessão foi encerrada. Entre de novo com a senha atual.';

export const ehRecusaDeSessao = (corpo: { code?: unknown; message?: unknown } | null | undefined) =>
  corpo?.code === '42501' && typeof corpo.message === 'string' && corpo.message.startsWith('Troque a senha provisória');

/** Erro do getUser que significa sessão encerrada no servidor (falha de rede não conta) */
export const sessaoEncerrada = (erro: { name?: string; status?: number } | null | undefined) =>
  !!erro && (erro.name === 'AuthSessionMissingError' || erro.status === 401 || erro.status === 403);

const ouvintes = new Set<() => void>();
export function ouvirSessaoBarrada(f: () => void) {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
}

/** Um só lugar por onde passam todas as respostas do banco: avisa quando a recusa é da sessão */
export function comAvisoDeSessao(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const resposta = await base(input, init);
    if (resposta.status === 401 || resposta.status === 403) {
      const corpo = await resposta
        .clone()
        .json()
        .catch(() => null);
      if (ehRecusaDeSessao(corpo)) ouvintes.forEach((f) => f());
    }
    return resposta;
  };
}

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
