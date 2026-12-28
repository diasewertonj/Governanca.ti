import { describe, expect, it, vi } from 'vitest';
import { buscarEAbrirChamado, comAvulsos, comChamado } from './abrirChamado.ts';

const acoes = (achado: { id: string } | null) => ({
  buscar: vi.fn().mockResolvedValue(achado),
  abrir: vi.fn(),
  avisar: vi.fn(),
  mensagemDeErro: () => 'sem rede',
});

describe('buscarEAbrirChamado (A4-12)', () => {
  it('achou pelo id: abre, sem aviso', async () => {
    const a = acoes({ id: 'velho' });
    await buscarEAbrirChamado('velho', a);
    expect(a.abrir).toHaveBeenCalledWith({ id: 'velho' });
    expect(a.avisar).not.toHaveBeenCalled();
  });

  it('não existe ou sem acesso: avisa e não abre', async () => {
    const a = acoes(null);
    await buscarEAbrirChamado('outro', a);
    expect(a.abrir).not.toHaveBeenCalled();
    expect(a.avisar).toHaveBeenCalledWith('Chamado não encontrado ou sem acesso');
  });

  it('falha de leitura: avisa o erro, sem dizer que não existe', async () => {
    const a = acoes(null);
    a.buscar.mockRejectedValue(new Error('x'));
    await buscarEAbrirChamado('velho', a);
    expect(a.avisar).toHaveBeenCalledWith('Não foi possível abrir o chamado: sem rede');
  });

  it('chamado aberto pelo id durante a carga não some quando a carga termina', () => {
    const avulsos = new Set(['velho']);
    const antes = [{ id: 'a' }, { id: 'velho' }, { id: 'apagado' }];
    expect(comAvulsos([{ id: 'a' }], antes, avulsos).map((c) => c.id)).toEqual(['a', 'velho']);
    expect(comAvulsos([{ id: 'a' }, { id: 'velho' }], antes, avulsos).map((c) => c.id)).toEqual(['a', 'velho']);
  });

  it('comChamado não duplica', () => {
    const lista = [{ id: 'a' }];
    expect(comChamado(lista, { id: 'a' })).toBe(lista);
    expect(comChamado(lista, { id: 'b' }).map((c) => c.id)).toEqual(['a', 'b']);
  });
});
