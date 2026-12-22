import { describe, expect, it } from 'vitest';
import { depreciacao, erroDuplicadoAtivo, proximaTag, proximasTagsDoTipo, somarValorAtual, tagsPeloPadrao, textoForaDoValorAtual, valorAtualDepreciado } from './patrimonio.ts';

describe('patrimônio sugerido conforme o tipo (achado 12)', () => {
  const por_tipo = [
    { tag: 'E2E-NB-001', tipo: 'Notebook' },
    { tag: 'E2E-NB-005', tipo: 'Notebook' },
    { tag: 'E2E-MON-001', tipo: 'Monitor' },
  ];
  it('monitor segue a série dos monitores, notebook a dos notebooks', () => {
    expect(proximasTagsDoTipo(por_tipo, 2, 'Monitor')).toEqual(['E2E-MON-002', 'E2E-MON-003']);
    expect(proximasTagsDoTipo(por_tipo, 1, 'Notebook')).toEqual(['E2E-NB-006']);
  });
  it('tipo sem equipamento ganha a própria série pela sigla (achado 9 de 22/12), sem o código de outro tipo', () => {
    const [tag] = proximasTagsDoTipo(por_tipo, 1, 'Webcam');
    expect(tag).toBe('E2E-CAM-001');
    expect(tag).not.toContain('NB');
    expect(proximasTagsDoTipo(por_tipo, 1, 'Fone de ouvido')).toEqual(['E2E-FON-001']);
    expect(proximasTagsDoTipo(por_tipo, 1, 'Desktop')).toEqual(['E2E-DT-001']);
    // Só notebooks cadastrados (uma série): o fone não herda o NB
    expect(proximasTagsDoTipo(por_tipo.slice(0, 2), 2, 'Headset')).toEqual(['E2E-FON-001', 'E2E-FON-002']);
  });
  it('tipo sem sigla conhecida usa a base comum, como antes', () => {
    expect(proximasTagsDoTipo(por_tipo, 1, 'Leitor biométrico')).toEqual(['E2E-001']);
  });
  it('série única continua igual', () => {
    const unica = [{ tag: '#PAT-1041', tipo: 'Notebook' }, { tag: '#PAT-1050', tipo: 'Monitor' }];
    expect(proximasTagsDoTipo(unica, 2, 'Mouse')).toEqual(['#PAT-1051', '#PAT-1052']);
    expect(proximasTagsDoTipo([], 1, 'Mouse')).toEqual(['#PAT-0001']);
  });
});

describe('depreciação após a baixa', () => {
  const fiscal = { valorCompra: 1200, dataAquisicao: '2025-01-01' } as never;
  const baixa = { id: 'b1', ativoId: 'a', dataBaixa: '2025-07-01', motivo: 'defeito', destino: 'descarte', criadoEm: '2025-07-01' } as never;
  it('para na data da baixa; ativo em uso segue até hoje; baixa estornada não conta', () => {
    const ativo = { fiscal, categoria: 'hardware' as const };
    const emUso = depreciacao(ativo, undefined, '2026-01-01').acumulada;
    const baixado = depreciacao({ ...ativo, status: 'descartado', baixas: [baixa] }, undefined, '2026-01-01').acumulada;
    const estornado = depreciacao({ ...ativo, status: 'disponivel', baixas: [{ ...(baixa as object), estornadaEm: '2025-08-01' } as never] }, undefined, '2026-01-01').acumulada;
    expect(baixado).toBeLessThan(emUso);
    expect(baixado).toBe(depreciacao(ativo, undefined, '2025-07-01').acumulada);
    expect(estornado).toBe(emUso);
  });
});

describe('tag de patrimônio', () => {
  it('próxima = maior número + 1, mesmo com buracos e fora de ordem', () => {
    expect(proximaTag([{ tag: '#PAT-1041' }, { tag: '#PAT-1050' }, { tag: '#PAT-1043' }])).toBe('#PAT-1051');
    expect(proximaTag([{ tag: 'NB-009' }])).toBe('NB-010');
    expect(proximaTag([])).toBe('#PAT-0001');
    expect(proximaTag([{ tag: 'sem número' }])).toBe('#PAT-0001');
  });
  it('recusa tag ou série repetidas (ignora o próprio ativo na edição)', () => {
    const ativos = [{ id: 'a1', tag: '#PAT-1', serialNumber: 'SN 123' }];
    expect(erroDuplicadoAtivo(ativos, '#pat-1', 'X', undefined)).toMatch(/patrimônio/);
    expect(erroDuplicadoAtivo(ativos, '#pat-1', 'sn123', undefined)).toMatch(/patrimônio.*série/);
    expect(erroDuplicadoAtivo(ativos, '#PAT-2', 'sn123', undefined)).toMatch(/série/);
    expect(erroDuplicadoAtivo(ativos, '#PAT-1', 'SN 123', 'a1')).toBeNull();
  });
});

describe('padrão único de patrimônio (16/12)', () => {
  it('prefixo sem separador ganha "-" e a contagem reconhece o formato antigo', () => {
    expect(tagsPeloPadrao([{ tag: 'T.I0003' }, { tag: 'T.I0004' }], { prefixo: 'T.I', digitos: 4 }, 'Mouse', 2)).toEqual(['T.I-0005', 'T.I-0006']);
    expect(tagsPeloPadrao([{ tag: 'T.I-0005' }], { prefixo: 'T.I', digitos: 4 }, 'Mouse', 1)).toEqual(['T.I-0006']);
    expect(tagsPeloPadrao([{ tag: 'PAT-0009' }], { prefixo: 'PAT-', digitos: 4 }, 'Notebook', 1)).toEqual(['PAT-0010']);
  });
});

describe('valor atual depreciado (Lote 1 · Frente C)', () => {
  const comDados = depreciacao({ fiscal: { valorCompra: 6000, dataAquisicao: '2025-01-01' } as never, categoria: 'hardware' }, undefined, '2026-01-01');
  const semData = depreciacao({ fiscal: { valorCompra: 6000 } as never, categoria: 'hardware' }, undefined, '2026-01-01');
  const semValor = depreciacao({ fiscal: { dataAquisicao: '2025-01-01' } as never, categoria: 'hardware' }, undefined, '2026-01-01');
  const naoDeprecia = depreciacao({ fiscal: { valorCompra: 6000, dataAquisicao: '2025-01-01' } as never, grupoDepreciacao: 'nao_deprecia' }, undefined, '2026-01-01');

  it('linear pela vida útil definida (computadores: 5 anos) e "—" sem dado, nunca o custo repetido', () => {
    expect(comDados.anos).toBe(5);
    expect(valorAtualDepreciado(comDados)).toBe(4800); // 12 de 60 meses
    expect(semData.semDados).toBe(true);
    expect(valorAtualDepreciado(semData)).toBeNull();
    expect(valorAtualDepreciado(semValor)).toBeNull();
    expect(valorAtualDepreciado(naoDeprecia)).toBe(6000);
  });

  it('soma exclui os sem dado e conta o motivo separado (sem valor × sem data)', () => {
    expect(somarValorAtual([comDados, semData, semValor, naoDeprecia])).toEqual({ total: 10800, semDados: 2, semValor: 1, semData: 1, aquisicoesRecentes: false });
    expect(textoForaDoValorAtual(2, 1)).toBe('2 sem valor de compra · 1 sem data, fora da soma');
    expect(textoForaDoValorAtual(2, 0, 'fora do valor atual')).toBe('2 sem valor de compra, fora do valor atual');
    expect(textoForaDoValorAtual(0, 3)).toBe('3 sem data, fora da soma');
    expect(textoForaDoValorAtual(0, 0)).toBe('');
  });

  it('aquisição recente: valor atual = custo só até fechar o 1º mês completo', () => {
    const recente = depreciacao({ fiscal: { valorCompra: 6000, dataAquisicao: '2025-12-18' } as never, categoria: 'hardware' }, undefined, '2026-01-01');
    const umMes = depreciacao({ fiscal: { valorCompra: 6000, dataAquisicao: '2025-12-01' } as never, categoria: 'hardware' }, undefined, '2026-01-01');
    expect(somarValorAtual([recente, semValor])).toMatchObject({ total: 6000, aquisicoesRecentes: true });
    expect(somarValorAtual([umMes]).aquisicoesRecentes).toBe(false);
    expect(somarValorAtual([recente, comDados]).aquisicoesRecentes).toBe(false);
    expect(somarValorAtual([naoDeprecia]).aquisicoesRecentes).toBe(false);
  });
});
