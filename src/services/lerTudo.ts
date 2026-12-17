// =============================================================================
// 17/12 · Leitura sem corte: o PostgREST do Supabase devolve no máximo 1.000 linhas
// por consulta (max_rows) e corta o resto EM SILÊNCIO. Toda lista que pode passar
// disso é lida aqui, em páginas (.range), até a última.
//
// Regras para quem usa:
// - passe uma FUNÇÃO que monta a consulta (cada página é uma consulta nova);
// - ordene por uma coluna única no fim (ex.: .order('id')), senão linhas com o
//   mesmo valor de ordenação podem pular ou repetir entre uma página e outra.
// =============================================================================

/** Tem de ser <= max_rows do PostgREST (padrão do Supabase: 1000), senão a página curta encerra a leitura antes da hora */
export const TAMANHO_PAGINA = 1000;
/** Trava contra laço sem fim (1.000 páginas = 1 milhão de linhas) */
export const MAX_PAGINAS = 1000;

export type ErroLeitura = { message: string; code?: string };
export type RespostaLista<T> = { data: T[] | null; error: ErroLeitura | null };

interface ConsultaPaginavel<T> {
  range(de: number, ate: number): PromiseLike<{ data: T[] | null; error: ErroLeitura | null }>;
}

export async function lerTudo<T>(
  montar: () => ConsultaPaginavel<T>,
  tamanho = TAMANHO_PAGINA
): Promise<RespostaLista<T>> {
  const todas: T[] = [];
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const de = pagina * tamanho;
    const { data, error } = await montar().range(de, de + tamanho - 1);
    if (error) return { data: null, error };
    const linhas = data ?? [];
    for (const l of linhas) todas.push(l);
    if (linhas.length < tamanho) return { data: todas, error: null };
  }
  return { data: null, error: { message: `Lista grande demais (mais de ${MAX_PAGINAS * tamanho} linhas)`, code: 'LIMITE_PAGINAS' } };
}
