/**
 * A4-12: "Abrir chamado" de um chamado que não está carregado (encerrado fora da janela).
 * Busca pelo id; achou = abre; não achou = avisa (o RLS decide quem vê).
 */
export async function buscarEAbrirChamado<T>(
  id: string,
  acoes: {
    buscar: (id: string) => Promise<T | null>;
    abrir: (chamado: T) => void;
    avisar: (mensagem: string) => void;
    mensagemDeErro: (erro: unknown) => string;
  }
): Promise<void> {
  let chamado: T | null;
  try {
    chamado = await acoes.buscar(id);
  } catch (erro) {
    return acoes.avisar(`Não foi possível abrir o chamado: ${acoes.mensagemDeErro(erro)}`);
  }
  if (!chamado) return acoes.avisar('Chamado não encontrado ou sem acesso');
  acoes.abrir(chamado);
}

/** Lista recém-lida + os abertos pelo id que já estão na tela e não vieram (inclusive durante a carga) */
export const comAvulsos = <T extends { id: string }>(lidos: T[], antes: T[], avulsos: Set<string>): T[] => [
  ...lidos,
  ...antes.filter((c) => avulsos.has(c.id) && !lidos.some((x) => x.id === c.id)),
];

/** Acrescenta sem duplicar (no fim: o que vem pelo id é mais antigo que a janela) */
export const comChamado = <T extends { id: string }>(lista: T[], chamado: T): T[] =>
  lista.some((c) => c.id === chamado.id) ? lista : [...lista, chamado];
