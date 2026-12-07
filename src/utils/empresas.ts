/**
 * Empresa principal x gerenciadas (07/12, modelo A): a principal no topo, as gerenciadas
 * abaixo dela, em árvore. Sem principal marcada (antes do SQL), a lista fica como veio.
 */
export interface ArvoreEmpresas<T> {
  principal?: T;
  gerenciadas: T[];
}

export function arvoreEmpresas<T extends { id: string; nome: string; principal?: boolean }>(lista: T[]): ArvoreEmpresas<T> {
  const principal = lista.find((e) => e.principal);
  if (!principal) return { gerenciadas: lista };
  return { principal, gerenciadas: lista.filter((e) => e !== principal).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) };
}
