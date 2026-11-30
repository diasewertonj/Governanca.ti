import { describe, expect, it } from 'vitest';
import { ativosParaPeca, ehKit, pecasDoPasso, sugerirPecaSeguinte, tagsEmSequencia, tagVizinha } from './perifericos.ts';

const ativo = (id: string, tag: string, nome: string, extra: Partial<{ status: string; custodianteId: string }> = {}) => ({
  id,
  tag,
  nome,
  modelo: '',
  categoria: 'periferico' as const,
  status: (extra.status || 'disponivel') as 'disponivel',
  custodianteId: extra.custodianteId,
});

describe('periféricos', () => {
  it('reconhece kit e peças pelo nome do passo', () => {
    expect(pecasDoPasso('Kit teclado e mouse').map((p) => p.rotulo)).toEqual(['Teclado', 'Mouse']);
    expect(ehKit('Kit teclado e mouse')).toBe(true);
    expect(ehKit('Mouse')).toBe(false);
    expect(pecasDoPasso('Fone de ouvido')).toHaveLength(1);
    expect(pecasDoPasso('Impressora')[0].padrao).toBeUndefined();
  });

  it('separa os ativos do tipo certo (fone casa com headset)', () => {
    const lista = [ativo('1', '#0201', 'Headset Logitech'), ativo('2', '#0101', 'Mouse USB'), ativo('3', '#0102', 'Mouse sem fio', { custodianteId: 'x' })];
    const r = ativosParaPeca(lista, pecasDoPasso('Fone de ouvido')[0]);
    expect(r.sugeridos.map((a) => a.id)).toEqual(['1']);
    expect(r.outros.map((a) => a.id)).toEqual(['2']);
  });

  it('tag vizinha mantém prefixo e zeros', () => {
    expect(tagVizinha('#0101')).toBe('#0102');
    expect(tagVizinha('TI-099')).toBe('TI-100');
    expect(tagVizinha('#0101', -1)).toBe('#0100');
    expect(tagVizinha('SEM')).toBeUndefined();
  });

  it('sugere o mouse com a tag seguinte à do teclado', () => {
    const lista = [ativo('t', '#0101', 'Teclado USB'), ativo('m', '#0102', 'Mouse USB'), ativo('m2', '#0110', 'Mouse USB')];
    const [, mouse] = pecasDoPasso('Kit teclado e mouse');
    expect(sugerirPecaSeguinte(lista, { tag: '#0101' }, mouse)?.id).toBe('m');
    expect(sugerirPecaSeguinte(lista, { tag: '#0150' }, mouse)).toBeUndefined();
  });

  it('gera tags em sequência para cadastro em lote', () => {
    expect(tagsEmSequencia('#0101', 3)).toEqual(['#0101', '#0102', '#0103']);
    expect(tagsEmSequencia('SEM', 2)).toBeNull();
  });
});
