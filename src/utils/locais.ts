/**
 * Nomes de local quase iguais ("Estoque T.I." x "Estoque de T.I."): mesma chave sem acento,
 * pontuação, espaços extras e as palavras de ligação (de, da, do, das, dos, e).
 */
const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

export const chaveLocal = (nome: string): string =>
  nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((p) => p && !LIGACAO.has(p))
    .join('')
    .trim();

/** Local existente com nome muito parecido (mas não igual) ao que se quer criar */
export function localParecido<T extends { nome: string }>(nome: string, existentes: T[]): T | undefined {
  const chave = chaveLocal(nome);
  if (!chave) return undefined;
  return existentes.find((l) => l.nome.trim().toLowerCase() !== nome.trim().toLowerCase() && chaveLocal(l.nome) === chave);
}
