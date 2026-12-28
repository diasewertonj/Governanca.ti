// Regras do cadastro público sem Deno, para poderem ser testadas (A5-07 e A5-09).

/**
 * IP de quem chamou (mesma ordem do monitor-receber): primeiro o cabeçalho que a borda sobrescreve;
 * o x-forwarded-for fica por último porque o primeiro item pode vir do cliente.
 */
export function ipDe(cabecalhos: Headers): string {
  const ip =
    cabecalhos.get('cf-connecting-ip')?.trim() ||
    cabecalhos.get('x-real-ip')?.trim() ||
    cabecalhos.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '';
  return ip.slice(0, 100) || 'desconhecido';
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
