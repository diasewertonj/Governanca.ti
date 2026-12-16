import { describe, expect, it } from 'vitest';
import type { Contrato } from '../types/index.ts';
import { garantiaVencendo, garantiaVencidaEmUso } from './contratos.ts';
import { listarVencimentos } from './financeiro.ts';
import { totalLembretesParaHoje } from './lembretes.ts';
import { termosAguardandoAssinatura, termosParaVoceAssinar } from './termos.ts';

describe('lembretes: um total só ("para hoje")', () => {
  const hoje = '2026-12-16';
  const lembretes = [
    { status: 'aberto' as const, venceEm: '2026-12-10' }, // vencido: conta
    { status: 'aberto' as const, venceEm: '2026-12-16' }, // hoje: conta
    { status: 'aberto' as const, venceEm: '2026-12-20' }, // futuro: não conta
    { status: 'feito' as const, venceEm: '2026-12-10' }, // encerrado: não conta
    { status: 'aberto' as const, venceEm: '2026-12-10', itemId: 'passo-feito' }, // fantasma: não conta
    { status: 'aberto' as const, venceEm: '2026-12-10', itemId: 'passo-pendente' }, // conta
  ];
  const passos = [
    { id: 'passo-feito', status: 'feito' as const },
    { id: 'passo-pendente', status: 'pendente' as const },
  ];
  it('vencidos + vencendo hoje, sem encerrados nem fantasmas', () => {
    expect(totalLembretesParaHoje(lembretes, hoje, passos)).toBe(3);
  });
});

describe('termos a assinar: definição por contexto', () => {
  const termo = (p: Record<string, unknown>) => ({
    statusAssinatura: 'gerado' as const,
    formaAssinatura: 'pendente' as const,
    tipo: 'entrega' as const,
    colaboradorId: 'p1',
    ...p,
  });
  const pessoas = [
    { id: 'p1', status: 'ativo' },
    { id: 'p2', status: 'ativo' },
    { id: 'p3', status: 'desligado' },
  ];
  const terms = [
    termo({}), // meu, falta minha assinatura
    termo({ aceiteColaboradorEm: 'x' }), // meu, falta a T.I.
    termo({ colaboradorId: 'p2' }), // de outra pessoa
    termo({ colaboradorId: 'p3' }), // entrega de desligado
    termo({ colaboradorId: 'p2', contestacaoEm: 'x' }), // contestado
  ];
  it('"para você assinar" é só o que falta você assinar', () => {
    expect(termosParaVoceAssinar(terms, 'p1')).toHaveLength(1);
  });
  it('"aguardando assinatura" é a empresa toda, sem contestados nem desligados', () => {
    expect(termosAguardandoAssinatura(terms, pessoas)).toHaveLength(3);
  });
});

describe('garantia vencendo: mesma regra no resumo e na Agenda (só em uso)', () => {
  const agora = new Date(2026, 11, 16);
  const ativo = (p: Record<string, unknown>) => ({ id: 'a1', fiscal: { dataGarantia: '2026-12-26' }, status: 'em_uso' as const, usoGeral: false, ...p });
  it('em uso vencendo em 10 dias conta; em estoque, manutenção e baixado não', () => {
    expect(garantiaVencendo(ativo({}), [], agora)).toBe(true);
    expect(garantiaVencendo(ativo({ status: 'disponivel' }), [], agora)).toBe(false);
    expect(garantiaVencendo(ativo({ status: 'manutencao' }), [], agora)).toBe(false);
    expect(garantiaVencendo(ativo({ usoGeral: true, status: 'disponivel' }), [], agora)).toBe(false);
    expect(garantiaVencendo(ativo({ usoGeral: true }), [], agora)).toBe(true);
  });
  it('vencida em uso é o agregado da Agenda', () => {
    const vencido = ativo({ fiscal: { dataGarantia: '2026-11-01' } });
    expect(garantiaVencidaEmUso(vencido, [], agora)).toBe(true);
    expect(garantiaVencendo(vencido, [], agora)).toBe(false);
  });
});

describe('agenda: contrato não duplica (fim + cancelamento = um item)', () => {
  const agora = new Date(2026, 11, 16);
  const base = { ativos: [], licencas: [], faturas: [], estoque: [], linhas: [], pessoas: [] };
  const contrato = (p: Partial<Contrato>): Contrato =>
    ({ id: 'c1', descricao: 'Suporte Dell', status: 'vigente', itens: [], ...p }) as Contrato;
  it('fim e limite de cancelamento dentro do horizonte viram um item com as duas datas', () => {
    const v = listarVencimentos(
      { ...base, contratos: [contrato({ fim: '2027-01-10', pagamento: { avisoCancelamentoDias: 10 } })] },
      30,
      agora
    );
    expect(v).toHaveLength(1);
    expect(v[0].tipo).toBe('contrato');
    expect(v[0].data).toBe('2026-12-31'); // a data de agir é o limite de cancelamento
    expect(v[0].detalhe).toContain('fim em 10/01/2027');
    expect(v[0].detalhe).toContain('último dia para cancelar 31/12/2026');
  });
  it('só o limite no horizonte continua sendo o item de cancelamento', () => {
    const v = listarVencimentos(
      { ...base, contratos: [contrato({ fim: '2027-01-25', pagamento: { avisoCancelamentoDias: 20 } })] },
      30,
      agora
    );
    expect(v).toHaveLength(1);
    expect(v[0].tipo).toBe('cancelamento');
  });
});
