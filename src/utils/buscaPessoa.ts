/** Busca de pessoa nos formulários: nome, cargo/apoio e matrícula, sem ligar para acento. */
export interface PessoaDaLista {
  id: string;
  nome: string;
  cargo?: string;
  matricula?: string;
}

const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Cada palavra digitada precisa aparecer; quem começa pelo texto vem primeiro */
export function filtrarPessoas<T extends PessoaDaLista>(pessoas: T[], busca: string, apoio: (p: T) => string = (p) => p.cargo || '', limite = 60): { lista: T[]; total: number } {
  const termo = sem(busca.trim());
  const palavras = termo.split(/\s+/).filter(Boolean);
  const achadas = pessoas
    .filter((p) => {
      const alvo = sem(`${p.nome} ${apoio(p)} ${p.matricula || ''}`);
      return palavras.every((x) => alvo.includes(x));
    })
    .sort((a, b) => {
      const peso = (p: T) => (termo && sem(p.nome).startsWith(termo) ? 0 : 1);
      return peso(a) - peso(b) || a.nome.localeCompare(b.nome, 'pt-BR');
    });
  return { lista: achadas.slice(0, limite), total: achadas.length };
}
