// =============================================================================
// 17/12 · Ponto ÚNICO de registro de erros da tela (ErrorBoundary, erros soltos e
// promessas rejeitadas sem tratamento). Hoje só vai para o console. Para plugar o
// Sentry (ou outro serviço) depois, basta chamar definirRegistrador() no main.tsx,
// sem mexer em quem registra. Nunca mostra detalhe técnico ao usuário.
// =============================================================================

export interface ContextoErro {
  /** Onde aconteceu: "global", "tela", "janela"... */
  area?: string;
  /** Pilha de componentes do React (quando vem de um ErrorBoundary) */
  componentes?: string;
  [chave: string]: unknown;
}

type Registrador = (erro: unknown, contexto: ContextoErro) => void;

let registradorExterno: Registrador | null = null;

/** Liga um serviço externo (ex.: Sentry.captureException). null desliga. */
export function definirRegistrador(fn: Registrador | null) {
  registradorExterno = fn;
}

export function registrarErro(erro: unknown, contexto: ContextoErro = {}) {
  console.error('[Nexus] erro na tela', contexto.area ? `(${contexto.area})` : '', erro, contexto);
  if (!registradorExterno) return;
  try {
    registradorExterno(erro, contexto);
  } catch (falha) {
    // O registro nunca pode derrubar a tela
    console.error('[Nexus] falha ao enviar o erro ao registrador', falha);
  }
}

let ouvindo = false;

/** Erros fora do React (scripts e promessas sem .catch) também passam pelo registro */
export function ouvirErrosGlobais() {
  if (ouvindo || typeof window === 'undefined') return;
  ouvindo = true;
  window.addEventListener('error', (e) => registrarErro(e.error ?? e.message, { area: 'janela-global' }));
  window.addEventListener('unhandledrejection', (e) => registrarErro(e.reason, { area: 'promessa-sem-tratamento' }));
}
