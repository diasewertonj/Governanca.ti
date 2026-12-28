// IP de quem chamou, para os limites. Primeiro o cabeçalho que a borda (Cloudflare) sobrescreve e o
// cliente não consegue forjar; o x-real-ip é a segunda opção. O x-forwarded-for nunca é usado.
export function ipDe(cabecalhos: Headers): string | null {
  return cabecalhos.get('cf-connecting-ip')?.trim().slice(0, 100) || null;
}

/** cf-connecting-ip ou x-real-ip; null = origem desconhecida (o cadastro público recusa) */
export function ipDaBorda(cabecalhos: Headers): string | null {
  return ipDe(cabecalhos) || cabecalhos.get('x-real-ip')?.trim().slice(0, 100) || null;
}

/** Nunca recusa: sem endereço, todos caem no mesmo balde de limite (monitoramento) */
export function ipOuBalde(cabecalhos: Headers): string {
  return ipDaBorda(cabecalhos) || 'desconhecido';
}

/** Para conferir nos logs o que a borda entrega, sem registrar nenhum endereço */
export function cabecalhosDeIp(cabecalhos: Headers): string {
  return ['cf-connecting-ip', 'x-real-ip', 'x-forwarded-for'].map((n) => `${n}=${cabecalhos.has(n) ? 'sim' : 'não'}`).join(' ');
}
