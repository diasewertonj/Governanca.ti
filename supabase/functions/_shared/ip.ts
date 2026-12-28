// IP de quem chamou, para os limites. Só o cabeçalho que a borda (Cloudflare) sobrescreve e o
// cliente não consegue forjar: sem ele, quem chama recusa o pedido (nada de x-forwarded-for).
export function ipDe(cabecalhos: Headers): string | null {
  return cabecalhos.get('cf-connecting-ip')?.trim().slice(0, 100) || null;
}

/** Para conferir nos logs o que a borda entrega, sem registrar nenhum endereço */
export function cabecalhosDeIp(cabecalhos: Headers): string {
  return ['cf-connecting-ip', 'x-real-ip', 'x-forwarded-for'].map((n) => `${n}=${cabecalhos.has(n) ? 'sim' : 'não'}`).join(' ');
}
