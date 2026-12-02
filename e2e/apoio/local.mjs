// Trava de segurança: todo passo que escreve em banco confere antes que o alvo é
// esta máquina. Qualquer outro endereço (inclusive o Supabase de produção)
// interrompe o teste na hora.
const LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]', '::1', 'host.docker.internal']);

export function exigirLocal(endereco) {
  let host = '';
  try {
    host = new URL(endereco).hostname;
  } catch {
    throw new Error(`Endereço inválido para o teste: ${endereco}`);
  }
  if (!LOCAIS.has(host) || /supabase\.co/i.test(endereco)) {
    throw new Error(`BLOQUEADO: o teste só escreve em banco local, recebeu ${host}`);
  }
}
