/**
 * Textos do login: os mesmos no cartão da landing (LoginRapido) e na página do app que aparece
 * quando o login não pode continuar (LoginView). Um lugar só para não divergirem.
 */
export const LOGIN_TITULO = 'Entrar';
export const LOGIN_SUBTITULO = 'Use seu e-mail e a senha que a T.I. enviou.';

/** Pessoa desligada (login bloqueado ou cadastro desligado) */
export const ACESSO_ENCERRADO = 'Seu acesso foi encerrado. Fale com o RH ou a T.I. da empresa.';
/** Login existe, mas nenhum cadastro de pessoa ativo tem este e-mail */
export const SEM_PERFIL =
  'Seu login ainda não foi liberado. Peça à T.I. da empresa para criar o seu acesso (Pessoas e acessos › Criar acesso).';

/**
 * 22/12: o motivo de o login não continuar (acesso encerrado, sem perfil, conta suspensa)
 * sobrevive ao redirecionamento para o login da landing: guardado nesta aba e lido uma vez.
 */
const CHAVE_MOTIVO_LOGIN = 'nexus_motivo_login';
export function guardarMotivoLogin(motivo: string | null) {
  try {
    if (motivo) sessionStorage.setItem(CHAVE_MOTIVO_LOGIN, motivo);
    else sessionStorage.removeItem(CHAVE_MOTIVO_LOGIN);
  } catch {
    /* navegador sem armazenamento: a mensagem aparece só na tela do app */
  }
}
/** Lê o motivo guardado; `apagar` = a mensagem aparece uma vez só (padrão) */
export function lerMotivoLogin(apagar = true): string {
  try {
    const m = sessionStorage.getItem(CHAVE_MOTIVO_LOGIN) || '';
    if (apagar) sessionStorage.removeItem(CHAVE_MOTIVO_LOGIN);
    return m;
  } catch {
    return '';
  }
}

/** Erro do Supabase Auth em português, sem texto técnico */
export function erroDeLogin(erro: string): string {
  if (/invalid login|invalid credentials|invalid/i.test(erro)) return 'E-mail ou senha incorretos. Se era a senha provisória, ela vence em 72 h: peça outra à T.I. ou use "Esqueci minha senha".';
  if (/banned|user is banned|bloquead/i.test(erro)) return ACESSO_ENCERRADO;
  if (/email not confirmed/i.test(erro)) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
  if (/rate limit|too many/i.test(erro)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
  if (/fetch|network/i.test(erro)) return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
  return 'Não foi possível entrar agora. Tente de novo em alguns minutos.';
}
