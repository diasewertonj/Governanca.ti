import { describe, expect, it } from 'vitest';
import { situacaoProcesso } from './pendenciaProcesso.ts';
import type { ProcessoItem } from '../../types/index.ts';

const passo = (tipo: ProcessoItem['tipo'], status: ProcessoItem['status']): Pick<ProcessoItem, 'tipo' | 'status' | 'recursoId'> => ({
  tipo,
  status,
});

// Desligamento com o checklist completo (8/8) e equipamento recolhido
const desligamentoCompleto = [
  passo('devolver_equipamento', 'feito'),
  ...Array.from({ length: 7 }, () => passo('tarefa', 'feito')),
];

describe('situacaoProcesso (lista de admissões e desligamentos)', () => {
  it('checklist 8/8 sem assinatura do recibo sinaliza a pendência real, não "Aguardando a T.I."', () => {
    const s = situacaoProcesso({
      tipo: 'offboarding',
      status: 'aberto',
      itens: desligamentoCompleto,
      termo: { formaAssinatura: 'pendente' },
    });
    expect(s).toMatchObject({ rotulo: 'Falta assinatura do recibo', pendencia: true });
  });

  it('checklist completo e recibo nem gerado: falta gerar', () => {
    const s = situacaoProcesso({ tipo: 'offboarding', status: 'em_andamento', itens: desligamentoCompleto, termo: null });
    expect(s.rotulo).toBe('Falta gerar o recibo');
  });

  it('recibo assinado (ou dispensado) com checklist completo: pronto para concluir', () => {
    for (const formaAssinatura of ['eletronica', 'documento', 'dispensada'] as const) {
      const s = situacaoProcesso({
        tipo: 'offboarding',
        status: 'aberto',
        itens: desligamentoCompleto,
        termo: { formaAssinatura },
      });
      expect(s).toMatchObject({ rotulo: 'Pronto para concluir', pendencia: false });
    }
  });

  it('passos pendentes contam com plural certo e vêm antes da assinatura', () => {
    const um = situacaoProcesso({
      tipo: 'offboarding',
      status: 'aberto',
      itens: [passo('devolver_equipamento', 'pendente')],
      termo: null,
    });
    expect(um.rotulo).toBe('Falta 1 passo do checklist');
    const tres = situacaoProcesso({
      tipo: 'onboarding',
      status: 'aberto',
      itens: [passo('tarefa', 'pendente'), passo('conta', 'pendente'), passo('licenca', 'pendente'), passo('tarefa', 'feito')],
    });
    expect(tres.rotulo).toBe('Faltam 3 passos do checklist');
  });

  it('sem checklist montado e processo encerrado mantêm rótulo próprio', () => {
    expect(situacaoProcesso({ tipo: 'onboarding', status: 'aberto', itens: [] }).rotulo).toBe('Checklist não montado');
    expect(situacaoProcesso({ tipo: 'offboarding', status: 'resolvido', itens: [] }).rotulo).toBe('Concluído');
    expect(situacaoProcesso({ tipo: 'offboarding', status: 'cancelado', itens: [] }).rotulo).toBe('Cancelado');
  });

  it('admissão sem equipamento entregue não exige termo para concluir', () => {
    const s = situacaoProcesso({ tipo: 'onboarding', status: 'aberto', itens: [passo('tarefa', 'feito')], termo: null });
    expect(s.rotulo).toBe('Pronto para concluir');
  });
});
