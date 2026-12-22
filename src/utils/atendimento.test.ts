import { describe, expect, it } from 'vitest';
import {
  chamadoDeSuporteEmAberto,
  contarChamadosDeSuporteEmAberto,
  descreverEvento,
  erroCancelamento,
  passosAReverter,
  erroResolucao,
  formatarTempo,
  podeAvaliar,
  podeCancelar,
  podeReabrirChamado,
  rotuloSituacao,
} from './atendimento.ts';

describe('chamado em aberto (fonte única da lista e do cartão do hub)', () => {
  it('processo em aberto não conta (admissão/desligamento têm tela própria)', () => {
    expect(chamadoDeSuporteEmAberto({ tipo: 'onboarding', status: 'aberto' })).toBe(false);
    expect(chamadoDeSuporteEmAberto({ tipo: 'offboarding', status: 'em_andamento' })).toBe(false);
  });
  it('suporte resolvido ou cancelado não conta', () => {
    expect(chamadoDeSuporteEmAberto({ tipo: 'suporte', status: 'resolvido' })).toBe(false);
    expect(chamadoDeSuporteEmAberto({ tipo: 'suporte', status: 'cancelado' })).toBe(false);
  });
  it('suporte antigo conta: não há recorte de período', () => {
    const antigo = { tipo: 'suporte' as const, status: 'aberto' as const, dataCriacao: '2020-01-15' };
    expect(chamadoDeSuporteEmAberto(antigo)).toBe(true);
    expect(chamadoDeSuporteEmAberto({ tipo: 'suporte', status: 'em_andamento' })).toBe(true);
    expect(chamadoDeSuporteEmAberto({ tipo: 'suporte', status: 'aguardando_terceiro' })).toBe(true);
  });
  it('contagem mistura só suporte não encerrado', () => {
    const tickets = [
      { tipo: 'suporte' as const, status: 'aberto' as const, dataCriacao: '2020-01-15' },
      { tipo: 'suporte' as const, status: 'aguardando_terceiro' as const, dataCriacao: '2026-12-20' },
      { tipo: 'suporte' as const, status: 'resolvido' as const, dataCriacao: '2026-12-20' },
      { tipo: 'suporte' as const, status: 'cancelado' as const, dataCriacao: '2026-12-20' },
      { tipo: 'onboarding' as const, status: 'aberto' as const, dataCriacao: '2026-12-20' },
      { tipo: 'offboarding' as const, status: 'em_andamento' as const, dataCriacao: '2026-12-20' },
    ];
    expect(contarChamadosDeSuporteEmAberto(tickets)).toBe(2);
    expect(contarChamadosDeSuporteEmAberto([])).toBe(0);
  });
});

describe('registrar solução', () => {
  const ok = { causa: 'hardware' as const, solucao: 'Troquei o rolo de tração', tipo: 'definitiva' as const };
  it('aceita solução completa', () => expect(erroResolucao(ok)).toBeNull());
  it('exige causa, solução de 10+ caracteres e tipo', () => {
    expect(erroResolucao({ ...ok, causa: undefined })).toMatch(/causa/);
    expect(erroResolucao({ ...ok, solucao: 'ok' })).toMatch(/10 caracteres/);
    expect(erroResolucao({ ...ok, tipo: undefined })).toMatch(/definitiva ou paliativa/);
  });
  it('paliativa exige próximo passo; tempo não pode ser negativo', () => {
    expect(erroResolucao({ ...ok, tipo: 'paliativa' })).toMatch(/próximo passo/);
    expect(erroResolucao({ ...ok, tipo: 'paliativa', proximoPasso: 'Trocar a peça' })).toBeNull();
    expect(erroResolucao({ ...ok, tempoMin: -5 })).toMatch(/Tempo/);
  });
});

describe('cancelar, reabrir e avaliar', () => {
  const t = { status: 'aberto' as const, solicitanteId: 'emp-1', tipo: 'suporte' as const };
  it('cancelar: quem abriu enquanto não encerrado (22/12: também depois de assumido); T.I. sempre que em aberto', () => {
    expect(podeCancelar(t, 'colaborador', 'emp-1')).toBe(true);
    expect(podeCancelar({ ...t, status: 'em_andamento' }, 'colaborador', 'emp-1')).toBe(true);
    expect(podeCancelar({ ...t, status: 'aguardando_terceiro' }, 'colaborador', 'emp-1')).toBe(true);
    expect(podeCancelar({ ...t, status: 'resolvido' }, 'colaborador', 'emp-1')).toBe(false);
    expect(podeCancelar(t, 'colaborador', 'emp-2'), 'chamado de outra pessoa').toBe(false);
    expect(podeCancelar(t, 'colaborador', undefined)).toBe(false);
    expect(podeCancelar({ ...t, status: 'em_andamento' }, 'ti_suporte', 'emp-9')).toBe(true);
    expect(podeCancelar({ ...t, status: 'resolvido' }, 'ti_admin')).toBe(false);
    expect(erroCancelamento('', '')).toMatch(/motivo/);
    expect(erroCancelamento('outro', ' ')).toMatch(/descreva/);
    expect(erroCancelamento('engano', '')).toBeNull();
  });
  it('processo: só a T.I. cancela, com descrição; passos feitos entram na lista a reverter', () => {
    const adm = { ...t, tipo: 'onboarding' as const };
    expect(podeCancelar(adm, 'rh', 'emp-1')).toBe(false);
    expect(podeCancelar(adm, 'ti_suporte', 'emp-9')).toBe(true);
    expect(erroCancelamento('engano', '', 'onboarding')).toMatch(/descreva o motivo/);
    expect(erroCancelamento('engano', 'Desistiu', 'offboarding')).toBeNull();
    const itens = [
      { tipo: 'cadastro', status: 'feito', titulo: 'Cadastrar' },
      { tipo: 'conta', status: 'feito', titulo: 'M365' },
      { tipo: 'equipamento', status: 'pendente', titulo: 'Notebook' },
    ];
    expect(passosAReverter(itens).map((i) => i.titulo)).toEqual(['Cadastrar', 'M365']);
  });
  it('reabrir: suporte encerrado, por quem abriu ou T.I.', () => {
    const fechado = { ...t, status: 'resolvido' as const };
    expect(podeReabrirChamado(fechado, 'colaborador', 'emp-1')).toBe(true);
    expect(podeReabrirChamado(fechado, 'colaborador', 'emp-2')).toBe(false);
    expect(podeReabrirChamado(fechado, 'ti_suporte')).toBe(true);
    expect(podeReabrirChamado({ ...fechado, tipo: 'onboarding' }, 'ti_suporte')).toBe(false);
    expect(podeReabrirChamado(t, 'colaborador', 'emp-1')).toBe(false);
  });
  it('avaliar: só quem abriu, encerrado', () => {
    expect(podeAvaliar({ status: 'resolvido', solicitanteId: 'emp-1', tecnicoResponsavelId: 'emp-9' }, 'emp-1')).toBe(true);
    expect(podeAvaliar({ status: 'resolvido', solicitanteId: 'emp-1', tecnicoResponsavelId: 'emp-9' }, 'emp-2')).toBe(false);
    expect(podeAvaliar({ status: 'aberto', solicitanteId: 'emp-1', tecnicoResponsavelId: 'emp-9' }, 'emp-1')).toBe(false);
    expect(podeAvaliar({ status: 'resolvido', solicitanteId: 'emp-1' }, 'emp-1')).toBe(false);
    expect(podeAvaliar({ status: 'resolvido', solicitanteId: 'emp-1', tecnicoResponsavelId: 'emp-1' }, 'emp-1')).toBe(false);
  });
});

describe('textos', () => {
  it('situação com o motivo da espera', () => {
    expect(rotuloSituacao({ status: 'aguardando_terceiro', aguardandoMotivo: 'fornecedor' })).toBe('Aguardando fornecedor');
    expect(rotuloSituacao({ status: 'resolvido' })).toBe('Encerrado');
  });
  it('tempo e histórico', () => {
    expect(formatarTempo(80)).toBe('1h 20min');
    expect(formatarTempo(40)).toBe('40min');
    expect(formatarTempo(120)).toBe('2h');
    expect(descreverEvento({ tipo: 'tecnico', para: 'Carlos' })).toBe('Técnico: nenhum → Carlos');
    expect(descreverEvento({ tipo: 'status', de: 'aberto', para: 'aguardando_terceiro', detalhe: 'peca' })).toBe(
      'Status: Aberto → Aguardando peça'
    );
    expect(descreverEvento({ tipo: 'cancelado', detalhe: 'engano' })).toBe('Cancelado: Aberto por engano');
    expect(descreverEvento({ tipo: 'avaliado', para: '5' })).toBe('Avaliado com 5 de 5');
    expect(descreverEvento({ tipo: 'dados', de: 'Impressora', para: 'Impressora não liga', detalhe: 'título' })).toBe('Título corrigido: Impressora → Impressora não liga');
    expect(descreverEvento({ tipo: 'vinculo', para: '(11) 99999-0001', detalhe: 'linha' })).toBe('Linha telefônica: nenhum → (11) 99999-0001');
  });
});
