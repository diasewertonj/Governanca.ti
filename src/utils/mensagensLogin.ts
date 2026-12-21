/**
 * Textos do login: os mesmos no cartão da landing (LoginRapido) e na página do app que aparece
 * quando o login não pode continuar (LoginView). Um lugar só para não divergirem.
 */
export const LOGIN_TITULO = 'Entrar';
export const LOGIN_SUBTITULO = 'Use seu e-mail e a senha que a T.I. enviou.';

/** Pessoa desligada (login bloqueado ou cadastro desligado) */
export const ACESSO_ENCERRADO = 'Seu acesso foi encerrado. Fale com o RH ou a T.I. da empresa.';
/** Login existe, mas nenhum cadastro de pessoa ativo tem este e-mail */
export const SEM_PERFIL = 'Seu login ainda não tem um perfil liberado no sistema. Peça à T.I. da empresa para cadastrar seu e-mail.';

/** Erro do Supabase Auth em português, sem texto técnico */
export function erroDeLogin(erro: string): string {
  if (/invalid login|invalid credentials|invalid/i.test(erro)) return 'E-mail ou senha incorretos.';
  if (/banned|user is banned|bloquead/i.test(erro)) return ACESSO_ENCERRADO;
  if (/email not confirmed/i.test(erro)) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
  if (/rate limit|too many/i.test(erro)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
  if (/fetch|network/i.test(erro)) return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
  return 'Não foi possível entrar agora. Tente de novo em alguns minutos.';
}
