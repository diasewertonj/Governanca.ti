import { describe, expect, it } from 'vitest';
import { agrupar, datasDoPeriodo, resumir, tempoCurto, SEM_TECNICO, type ChamadoRelatorio } from './relatorioChamados.ts';
import { arvoreEmpresas } from './empresas.ts';
import { PRAZOS_PADRAO } from './sla.ts';

const base = (x: Partial<ChamadoRelatorio>): ChamadoRelatorio => ({
  id: 'c',
  codigo: '#CH-1',
  titulo: 't',
  empresaId: 'e1',
  empresaNome: 'Alfa',
  tipo: 'suporte',
  categoria: 'Rede / VPN / Wi-Fi',
  prioridade: 'media',
  status: 'aberto',
  dataCriacao: '2026-12-01T12:00:00Z',
  reaberturas: 0,
  prazos: PRAZOS_PADRAO,
  eventos: [],
  ...x,
});

describe('relatório de chamados', () => {
  const agora = new Date('2026-12-02T12:00:00Z');
  const lista = [
    base({ id: '1', status: 'resolvido', resolvidoEm: '2026-12-01T14:00:00Z', primeiraRespostaEm: '2026-12-01T12:30:00Z', tecnicoNome: 'Júlia', tecnicoEmail: 'j@x', avaliacao: 5 }),
    base({ id: '2', empresaId: 'e2', empresaNome: 'Vida', tecnicoNome: 'Júlia', tecnicoEmail: 'j@x', avaliacao: 4 }),
    base({ id: '3', status: 'cancelado' }),
    base({ id: '4', tipo: 'onboarding', reaberturas: 1 }),
  ];

  it('resume o período', () => {
    const r = resumir(lista, agora);
    expect(r).toMatchObject({ total: 4, resolvidos: 1, emAberto: 2, cancelados: 1, reabertos: 1, avaliados: 2, nota: 4.5 });
    // Regra única com o Início: só resolvido mede (o 1, cumprido); aberto no prazo não infla
    expect(r.medidos).toBe(1);
    expect(r.noPrazo).toBe(1);
    expect(r.abertosAtrasados).toBe(0);
    expect(r.pctNoPrazo).toBe(1);
    expect(r.primeiraRespostaMin).toBe(30);
    expect(r.resolucaoMin).toBe(120);
  });

  it('junta o técnico pelas empresas e deixa "Sem técnico" por último', () => {
    const l = agrupar(lista, 'tecnico', agora);
    expect(l.map((x) => [x.rotulo, x.resumo.total])).toEqual([
      ['Júlia', 2],
      [SEM_TECNICO, 2],
    ]);
    expect(agrupar(lista, 'empresa', agora).map((x) => x.rotulo)).toEqual(['Alfa', 'Vida']);
  });

  it('textos e períodos', () => {
    expect(tempoCurto(undefined)).toBe('—');
    expect(tempoCurto(45)).toBe('45 min');
    expect(tempoCurto(90)).toBe('1,5 h');
    expect(tempoCurto(1200)).toBe('2 dias úteis');
    expect(datasDoPeriodo('mes_passado', new Date(2026, 11, 7))).toEqual({ inicio: '2026-11-01', fim: '2026-11-30' });
    expect(datasDoPeriodo('30dias', new Date(2026, 11, 7))).toEqual({ inicio: '2026-11-08', fim: '2026-12-07' });
  });
});

describe('empresa principal', () => {
  it('principal no topo e gerenciadas em ordem; sem principal, a lista fica como veio', () => {
    const a = arvoreEmpresas([
      { id: '3', nome: 'Vida' },
      { id: '1', nome: 'TecnoServ', principal: true },
      { id: '2', nome: 'Alfa' },
    ]);
    expect(a.principal?.id).toBe('1');
    expect(a.gerenciadas.map((e) => e.nome)).toEqual(['Alfa', 'Vida']);
    expect(arvoreEmpresas([{ id: '1', nome: 'X' }]).principal).toBeUndefined();
  });
});
