import { describe, expect, it } from 'vitest';
import { novidades, tempoRelativo, type Foto } from './notificacoes.ts';

const vazio: Foto = { chamados: [], termosParaAssinar: [], pedidosParaMim: [] };
const q = '2026-11-30T12:00:00Z';

describe('notificações', () => {
  it('chamado novo só para a T.I. e não para quem abriu', () => {
    const agora: Foto = { ...vazio, chamados: [{ id: 'c1', codigo: '#CH-1', titulo: 'Impressora', tipo: 'suporte', solicitanteId: 'e1' }] };
    expect(novidades(vazio, agora, { id: 'e9', papel: 'ti_suporte' }, q).map((n) => n.titulo)).toEqual(['Novo chamado #CH-1']);
    expect(novidades(vazio, agora, { id: 'e1', papel: 'ti_suporte' }, q)).toEqual([]);
    expect(novidades(vazio, agora, { id: 'e9', papel: 'colaborador' }, q)).toEqual([]);
  });
  it('admissão nova para RH e T.I.', () => {
    const agora: Foto = { ...vazio, chamados: [{ id: 'c2', codigo: '#CH-2', titulo: 'Admissão Ana', tipo: 'onboarding', solicitanteId: 'rh2' }] };
    expect(novidades(vazio, agora, { id: 'rh1', papel: 'rh' }, q)[0]).toMatchObject({ titulo: 'Nova admissão #CH-2', acao: { tipo: 'processo', id: 'c2' } });
  });
  it('resposta no meu chamado; nota interna não chega ao colaborador', () => {
    const base = { id: 'c1', codigo: '#CH-1', titulo: 'Mouse', tipo: 'suporte', solicitanteId: 'eu' };
    const antes: Foto = { ...vazio, chamados: [{ ...base, ultimaMsg: { id: 'm1', autorId: 'eu', autorNome: 'Eu', interna: false } }] };
    const resp: Foto = { ...vazio, chamados: [{ ...base, ultimaMsg: { id: 'm2', autorId: 'ti', autorNome: 'Carlos', interna: false } }] };
    const nota: Foto = { ...vazio, chamados: [{ ...base, ultimaMsg: { id: 'm3', autorId: 'ti', autorNome: 'Carlos', interna: true } }] };
    expect(novidades(antes, resp, { id: 'eu', papel: 'colaborador' }, q)[0].titulo).toBe('Resposta no seu chamado #CH-1');
    expect(novidades(antes, nota, { id: 'eu', papel: 'colaborador' }, q)).toEqual([]);
  });
  it('termo para assinar e pedido esperando por mim', () => {
    const agora: Foto = { ...vazio, termosParaAssinar: [{ id: 't1', codigo: '#TR-1' }], pedidosParaMim: [{ id: 'p1', codigo: 'PC-1', titulo: 'Notebook', status: 'aguardando' }] };
    expect(novidades(vazio, agora, { id: 'eu', papel: 'compras' }, q).map((n) => n.id)).toEqual(['termo:t1', 'pedido:p1:aguardando']);
  });
  it('tempo relativo', () => {
    expect(tempoRelativo('2026-11-30T11:55:00Z', new Date(q))).toBe('5 min');
    expect(tempoRelativo('2026-11-30T09:00:00Z', new Date(q))).toBe('3 h');
  });
});
