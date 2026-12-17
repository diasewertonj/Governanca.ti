import { describe, expect, it } from 'vitest';
import { lerTudo, MAX_PAGINAS } from './lerTudo.ts';

/** Imita o PostgREST: devolve no máximo `teto` linhas por consulta, respeitando o .range() */
function banco(total: number, teto = 1000) {
  const linhas = Array.from({ length: total }, (_, i) => ({ id: i + 1 }));
  const pedidos: Array<[number, number]> = [];
  const montar = () => ({
    range: async (de: number, ate: number) => {
      pedidos.push([de, ate]);
      return { data: linhas.slice(de, Math.min(ate + 1, de + teto)), error: null };
    },
  });
  return { montar, pedidos };
}

describe('lerTudo (leitura em páginas)', () => {
  it('lê mais de 1.000 linhas sem cortar', async () => {
    const { montar, pedidos } = banco(2500);
    const { data, error } = await lerTudo(montar);
    expect(error).toBeNull();
    expect(data).toHaveLength(2500);
    expect(data?.[2499]).toEqual({ id: 2500 });
    expect(pedidos).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it('exatamente 1.000 linhas: pede mais uma página e para no vazio', async () => {
    const { montar, pedidos } = banco(1000);
    const { data } = await lerTudo(montar);
    expect(data).toHaveLength(1000);
    expect(pedidos).toHaveLength(2);
  });

  it('lista pequena ou vazia: uma consulta só', async () => {
    const pequeno = banco(3);
    expect((await lerTudo(pequeno.montar)).data).toHaveLength(3);
    expect(pequeno.pedidos).toHaveLength(1);
    const vazio = banco(0);
    expect((await lerTudo(vazio.montar)).data).toEqual([]);
  });

  it('erro em qualquer página devolve erro (nunca lista pela metade)', async () => {
    let n = 0;
    const montar = () => ({
      range: async () => {
        n++;
        if (n === 2) return { data: null, error: { message: 'falhou', code: '500' } };
        return { data: Array.from({ length: 1000 }, (_, i) => i), error: null };
      },
    });
    const r = await lerTudo(montar);
    expect(r.data).toBeNull();
    expect(r.error?.message).toBe('falhou');
  });

  it('data nula sem erro conta como página vazia', async () => {
    const r = await lerTudo(() => ({ range: async () => ({ data: null, error: null }) }));
    expect(r).toEqual({ data: [], error: null });
  });

  it('trava contra laço sem fim', async () => {
    let n = 0;
    const r = await lerTudo(
      () => ({
        range: async () => {
          n++;
          return { data: [1, 2], error: null };
        },
      }),
      2
    );
    expect(n).toBe(MAX_PAGINAS);
    expect(r.data).toBeNull();
    expect(r.error?.code).toBe('LIMITE_PAGINAS');
  });
});
