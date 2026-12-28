import { beforeEach, describe, expect, it, vi } from 'vitest';

// A4-10: a carga dos chamados não pode deixar um chamado aberto de fora
type Linha = Record<string, unknown>;
const banco: Record<string, Linha[]> = { chamados: [], chamado_mensagens: [] };

const falhas: Record<string, boolean> = {};
/** Chamado depois de cada leitura paginada de chamados (para mexer no banco no meio da carga) */
let depoisDaPagina: (() => void) | undefined;

/** Separa por vírgula fora de parênteses e aspas */
const partes = (s: string) => s.match(/(?:"[^"]*"|\((?:"[^"]*"|[^()"])*\)|[^,("]+)+/g) ?? [];
/** Um termo do filtro `or` do PostgREST: and(...), col.op.valor ou col.not.in.(a,b) */
function termo(t: string): (l: Linha) => boolean {
  if (t.startsWith('and(')) {
    const todos = partes(t.slice(4, -1)).map(termo);
    return (l) => todos.every((f) => f(l));
  }
  const [c, op, ...resto] = t.split('.');
  if (op === 'not') return (l) => !resto.join('.').slice(4, -1).split(',').includes(String(l[c]));
  const v = resto.join('.').replace(/"/g, '');
  if (op === 'eq') return (l) => String(l[c]) === v;
  if (op === 'gt') return (l) => String(l[c]) > v;
  if (op === 'gte') return (l) => String(l[c]) >= v;
  throw new Error(`operador não imitado: ${op}`);
}

/** Imita o PostgREST no que a carga usa (filtros, ordem, limite, páginas e o teto de 1.000 linhas) */
function consulta(tabela: string) {
  const filtros: ((l: Linha) => boolean)[] = [];
  const ordens: [string, boolean][] = [];
  let limite = Infinity;
  let faixa: [number, number] = [0, 999];
  const q = {
    select: () => q,
    in: (c: string, v: unknown[]) => (filtros.push((l) => v.includes(l[c])), q),
    not: (c: string, _op: string, v: string) => (filtros.push((l) => !v.slice(1, -1).split(',').includes(String(l[c]))), q),
    gte: (c: string, v: string) => (filtros.push((l) => String(l[c]) >= v), q),
    lt: (c: string, v: string) => (filtros.push((l) => String(l[c]) < v), q),
    order: (c: string, o?: { ascending: boolean }) => (ordens.push([c, o?.ascending ?? true]), q),
    limit: (n: number) => ((limite = n), q),
    range: (de: number, ate: number) => ((faixa = [de, ate]), q),
    eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), q),
    or: (s: string) => {
      const algum = partes(s).map(termo);
      filtros.push((l) => algum.some((f) => f(l)));
      return q;
    },
    maybeSingle: () => Promise.resolve({ data: banco[tabela].find((l) => filtros.every((f) => f(l))) ?? null, error: null }),
    then: (ok: (r: { data: Linha[] | null; error: { message: string } | null }) => unknown) => {
      if (falhas[tabela]) return Promise.resolve(ok({ data: null, error: { message: 'sem rede' } }));
      const linhas = banco[tabela]
        .filter((l) => filtros.every((f) => f(l)))
        .sort((a, b) => {
          for (const [c, asc] of ordens) {
            const d = String(a[c]).localeCompare(String(b[c]));
            if (d) return asc ? d : -d;
          }
          return 0;
        });
      const data = linhas.slice(faixa[0], faixa[1] + 1).slice(0, Math.min(limite, 1000));
      if (tabela === 'chamados' && limite === 1000) depoisDaPagina?.();
      return Promise.resolve(ok({ data, error: null }));
    },
  };
  return q;
}

vi.mock('./supabase.ts', () => ({ supabase: { from: consulta }, isSupabaseConfigured: true }));

const { fetchTicketsFromDb, fetchTicketPorIdDb, LIMITE_CHAMADOS } = await import('./supabaseDb.ts');

const dia = (n: number) => new Date(Date.UTC(2025, 0, 1) + n * 3_600_000).toISOString();
const chamado = (id: string, n: number, status: string) => ({ id, status, data_criacao: dia(n), data_atualizacao: dia(n), anexos: [] });
const mensagem = (id: string, chamadoId: string, n: number) => ({ id, chamado_id: chamadoId, data_envio: dia(n), anexos: [] });

describe('fetchTicketsFromDb (A4-10)', () => {
  beforeEach(() => {
    banco.chamados = [];
    banco.chamado_mensagens = [];
    falhas.chamado_mensagens = false;
    depoisDaPagina = undefined;
  });

  it('chamado encerrado no meio da carga não desloca a página: nenhum é pulado nem repetido', async () => {
    banco.chamados = [
      // Datas repetidas em pares: o desempate por id vale na virada da página
      ...Array.from({ length: 1100 }, (_, i) => chamado(`a${String(i).padStart(4, '0')}`, i >> 1, 'aberto')),
      ...Array.from({ length: LIMITE_CHAMADOS }, (_, i) => chamado(`f${i}`, 2000 + i, 'resolvido')),
    ];
    depoisDaPagina = () => {
      banco.chamados[0].status = 'resolvido';
      depoisDaPagina = undefined;
    };
    const ids = (await fetchTicketsFromDb())!.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(1100 + LIMITE_CHAMADOS);
  });

  it('pelo id: traz o chamado com a conversa; o que não existe (ou o RLS esconde) volta null', async () => {
    banco.chamados = [chamado('velho', 1, 'resolvido')];
    banco.chamado_mensagens = [mensagem('m1', 'velho', 2), mensagem('m2', 'outro', 3)];
    expect((await fetchTicketPorIdDb('velho'))!.mensagens.map((m) => m.id)).toEqual(['m1']);
    expect(await fetchTicketPorIdDb('nao-existe')).toBeNull();
  });

  it('falha nas conversas: avisa e devolve os chamados sem nenhuma mensagem', async () => {
    banco.chamados = [chamado('a', 1, 'aberto')];
    falhas.chamado_mensagens = true;
    const aviso = vi.fn();
    const lista = (await fetchTicketsFromDb(aviso))!;
    expect(lista[0].mensagens).toEqual([]);
    expect(aviso).toHaveBeenCalledOnce();
  });

  it('chamado antigo ainda aberto continua na lista depois de 500 mais novos, com as mensagens', async () => {
    banco.chamados = [
      chamado('antigo-aberto', 1, 'aberto'),
      chamado('antigo-fechado', 2, 'resolvido'),
      ...Array.from({ length: LIMITE_CHAMADOS }, (_, i) => chamado(`f${i}`, 10 + i, 'resolvido')),
    ];
    banco.chamado_mensagens = [mensagem('m1', 'antigo-aberto', 3), mensagem('m2', 'antigo-aberto', 600), mensagem('m3', 'f0', 11)];
    const lista = (await fetchTicketsFromDb())!;
    expect(lista).toHaveLength(LIMITE_CHAMADOS + 1);
    expect(lista.some((t) => t.id === 'antigo-fechado')).toBe(false);
    expect(lista.at(-1)!.id).toBe('antigo-aberto');
    expect(lista.at(-1)!.mensagens.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(lista.find((t) => t.id === 'f0')!.mensagens.map((m) => m.id)).toEqual(['m3']);
  });

  it('mais de 1.000 abertos: nenhum é cortado', async () => {
    banco.chamados = Array.from({ length: 1205 }, (_, i) => chamado(`a${i}`, i, 'em_andamento'));
    expect(await fetchTicketsFromDb()).toHaveLength(1205);
  });
});
