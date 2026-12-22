// 22/12 · Achados do teste "como usuário" (chamados): feriados no prazo, edição/cancelamento
// por quem abriu, "aguardando você", "respondeu" e os avisos do sino desde a última visita.
import { describe, expect, it, vi } from 'vitest';
import type { Ticket } from '../types/index.ts';
import { ehDiaUtil, ehFeriado, minutosUteisEntre, normalizarFeriados, pascoa, PRAZOS_PADRAO, prazosEfetivos, situacaoSla, somarMinutosUteis } from './sla.ts';
import {
  aguardandoSolicitante,
  erroEdicaoChamado,
  pendenciaDoSolicitante,
  podeCancelar,
  podeEditarMeuChamado,
  solicitanteRespondeu,
} from './atendimento.ts';
import { pendenciasDesdeVisita, vistosDe, type ChamadoFoto } from './notificacoes.ts';
import { guardarMotivoLogin, lerMotivoLogin } from './mensagensLogin.ts';

const d = (s: string) => new Date(s); // horário local (sem "Z")

describe('feriados no prazo (SLA)', () => {
  it('nacionais fixos e Sexta-feira Santa não são dias úteis', () => {
    expect(ehFeriado(d('2026-12-25T10:00'))).toBe(true);
    expect(ehFeriado(d('2026-11-20T10:00')), 'Consciência Negra').toBe(true);
    expect(pascoa(2026).getDate()).toBe(5); // 05/04/2026
    expect(ehFeriado(d('2026-04-03T10:00')), 'Sexta-feira Santa 2026').toBe(true);
    expect(ehFeriado(d('2026-04-02T10:00'))).toBe(false);
    expect(ehDiaUtil(d('2026-12-24T10:00'))).toBe(true);
    expect(ehDiaUtil(d('2026-12-25T10:00'))).toBe(false);
  });

  it('feriado da empresa: "MM-DD" todo ano e "AAAA-MM-DD" só naquele ano', () => {
    const fer = normalizarFeriados(['01-25', '2026-07-09', 'lixo', '2026-13-01', '01-25']);
    expect(fer).toEqual(['01-25', '2026-07-09']);
    expect(ehFeriado(d('2027-01-25T10:00'), fer)).toBe(true);
    expect(ehFeriado(d('2026-07-09T10:00'), fer)).toBe(true);
    expect(ehFeriado(d('2027-07-09T10:00'), fer)).toBe(false);
    expect(normalizarFeriados(undefined)).toEqual([]);
  });

  it('o prazo pula o feriado: quinta 24/12 17h + 2h úteis vence segunda 28/12 às 9h', () => {
    expect(somarMinutosUteis(d('2026-12-24T17:00'), 120)).toEqual(d('2026-12-28T09:00'));
    // Sem feriado, 2 dias úteis inteiros entre segunda e quarta
    expect(minutosUteisEntre(d('2026-12-21T08:00'), d('2026-12-23T08:00'))).toBe(1200);
    // Feriado da empresa numa terça conta como dia parado
    expect(minutosUteisEntre(d('2026-12-21T08:00'), d('2026-12-23T08:00'), ['12-22'])).toBe(600);
  });

  it('situacaoSla usa os feriados da empresa guardados junto dos prazos', () => {
    const prazos = prazosEfetivos({ feriados: ['2026-12-28'] });
    expect(prazos.feriados).toEqual(['2026-12-28']);
    expect(prazos.alta).toEqual(PRAZOS_PADRAO.alta);
    const t = {
      tipo: 'suporte',
      status: 'aberto',
      prioridade: 'alta',
      dataCriacao: '2026-12-24T17:00:00',
    } as Pick<Ticket, 'tipo' | 'status' | 'prioridade' | 'dataCriacao' | 'primeiraRespostaEm' | 'resolucao'>;
    // alta = 1 dia útil (600 min): 24/12 17h→18h (60) · 25 Natal · 26/27 fim de semana · 28 feriado da empresa · 29/12 até 17h (540)
    const s = situacaoSla(t, [], prazos, d('2026-12-24T17:30'));
    expect(s?.solucao.vence).toEqual(d('2026-12-29T17:00'));
  });
});

const meu = 'colab-1';
const base = (extra: Partial<Ticket> = {}) =>
  ({
    id: 't1',
    codigo: 'CH-1',
    titulo: 'Mouse falhando',
    tipo: 'suporte',
    status: 'em_andamento',
    solicitanteId: meu,
    tecnicoResponsavelId: 'sup-1',
    mensagens: [],
    ...extra,
  }) as unknown as Ticket;

describe('quem abriu: editar, cancelar, aguardando você', () => {
  it('edita título e descrição enquanto não encerrado; só o próprio', () => {
    expect(podeEditarMeuChamado(base(), meu)).toBe(true);
    expect(podeEditarMeuChamado(base({ status: 'aguardando_terceiro' }), meu)).toBe(true);
    expect(podeEditarMeuChamado(base({ status: 'resolvido' }), meu)).toBe(false);
    expect(podeEditarMeuChamado(base({ status: 'cancelado' }), meu)).toBe(false);
    expect(podeEditarMeuChamado(base(), 'outro')).toBe(false);
    expect(podeEditarMeuChamado(base({ tipo: 'onboarding' }), meu)).toBe(false);
  });

  it('mesmas regras do banco para título e descrição', () => {
    expect(erroEdicaoChamado('ab', 'descrição ok')).toMatch(/3 a 150/);
    expect(erroEdicaoChamado('x'.repeat(151), 'descrição ok')).toMatch(/3 a 150/);
    expect(erroEdicaoChamado('Título bom', '1234')).toMatch(/pelo menos 5/);
    expect(erroEdicaoChamado('Título bom', 'Descrição boa')).toBeNull();
  });

  it('cancela mesmo depois de assumido, enquanto não encerrado', () => {
    expect(podeCancelar(base(), 'colaborador', meu)).toBe(true);
    expect(podeCancelar(base({ status: 'resolvido' }), 'colaborador', meu)).toBe(false);
  });

  it('"aguardando você" e "avalie" para quem abriu', () => {
    const aguardando = base({ status: 'aguardando_terceiro', aguardandoMotivo: 'solicitante' } as Partial<Ticket>);
    expect(aguardandoSolicitante(aguardando)).toBe(true);
    expect(pendenciaDoSolicitante(aguardando, meu)).toBe('responder');
    expect(pendenciaDoSolicitante(aguardando, 'outro')).toBeNull();
    expect(pendenciaDoSolicitante(base({ status: 'aguardando_terceiro', aguardandoMotivo: 'peca' } as Partial<Ticket>), meu)).toBeNull();
    expect(pendenciaDoSolicitante(base({ status: 'resolvido' }), meu)).toBe('avaliar');
    expect(pendenciaDoSolicitante(base({ status: 'resolvido', avaliacao: { nota: 5 } } as unknown as Partial<Ticket>), meu)).toBeNull();
  });

  it('a T.I. vê "Respondeu" quando a última mensagem pública é de quem abriu', () => {
    const msgs = (autores: [string, boolean][]) => autores.map(([autorId, ehNotaInterna], i) => ({ id: `m${i}`, autorId, ehNotaInterna }));
    expect(solicitanteRespondeu(base({ mensagens: msgs([['sup-1', false], [meu, false]]) } as Partial<Ticket>))).toBe(true);
    expect(solicitanteRespondeu(base({ mensagens: msgs([[meu, false], ['sup-1', false]]) } as Partial<Ticket>))).toBe(false);
    // Nota interna da T.I. depois não esconde a resposta
    expect(solicitanteRespondeu(base({ mensagens: msgs([[meu, false], ['sup-1', true]]) } as Partial<Ticket>))).toBe(true);
    expect(solicitanteRespondeu(base({ status: 'resolvido', mensagens: msgs([[meu, false]]) } as Partial<Ticket>))).toBe(false);
  });
});

describe('sino: o que mudou desde a última visita', () => {
  const quando = '2026-12-22T12:00:00.000Z';
  const ch = (extra: Partial<ChamadoFoto> = {}): ChamadoFoto => ({
    id: 'c1',
    codigo: 'CH-1',
    titulo: 'Mouse falhando',
    tipo: 'suporte',
    solicitanteId: meu,
    status: 'em_andamento',
    tecnicoId: 'sup-1',
    ...extra,
  });
  const msgSup = { id: 'm2', autorId: 'sup-1', autorNome: 'Sergio Suporte', interna: false };
  const eu = { id: meu, papel: 'colaborador' as const };

  it('primeira visita: avisa a resposta da T.I. num chamado em aberto', () => {
    const n = pendenciasDesdeVisita(null, { chamados: [ch({ ultimaMsg: msgSup })] }, eu, quando);
    expect(n.map((x) => x.titulo)).toEqual(['Resposta no seu chamado CH-1']);
    expect(n[0].acao).toEqual({ tipo: 'chamado', id: 'c1' });
  });

  it('nada novo desde a última visita: nenhum aviso (e nota interna nunca avisa)', () => {
    const foto = { chamados: [ch({ ultimaMsg: msgSup })] };
    expect(pendenciasDesdeVisita(vistosDe(foto), foto, eu, quando)).toEqual([]);
    const interna = { chamados: [ch({ ultimaMsg: { ...msgSup, id: 'm3', interna: true } })] };
    expect(pendenciasDesdeVisita(vistosDe(foto), interna, eu, quando)).toEqual([]);
  });

  it('a T.I. passou para "aguardando você": avisa a mensagem e o pedido', () => {
    const antes = { chamados: [ch({ ultimaMsg: { ...msgSup, id: 'm1' } })] };
    const agora = { chamados: [ch({ ultimaMsg: msgSup, status: 'aguardando_terceiro', aguardandoVoce: true })] };
    const n = pendenciasDesdeVisita(vistosDe(antes), agora, eu, quando);
    expect(n.map((x) => x.titulo)).toEqual(['Resposta no seu chamado CH-1', 'A T.I. aguarda sua resposta no chamado CH-1']);
  });

  it('resolvido sem avaliação: pede a avaliação (primeira visita só se recente)', () => {
    const recente = { chamados: [ch({ status: 'resolvido', avaliar: true, resolvidoEm: '2026-12-21T12:00:00.000Z' })] };
    expect(pendenciasDesdeVisita(null, recente, eu, quando).map((x) => x.titulo)).toEqual(['Chamado CH-1 resolvido: avalie o atendimento']);
    const antigo = { chamados: [ch({ status: 'resolvido', avaliar: true, resolvidoEm: '2026-11-01T12:00:00.000Z' })] };
    expect(pendenciasDesdeVisita(null, antigo, eu, quando)).toEqual([]);
  });

  it('técnico: avisa quando quem abriu responde no chamado que ele atende; não avisa o de outro técnico', () => {
    const resposta = { id: 'm9', autorId: meu, autorNome: 'Clara', interna: false };
    const foto = { chamados: [ch({ ultimaMsg: resposta }), ch({ id: 'c2', codigo: 'CH-2', tecnicoId: 'sup-2', ultimaMsg: { ...resposta, id: 'm10' } })] };
    const n = pendenciasDesdeVisita({}, foto, { id: 'sup-1', papel: 'ti_suporte' }, quando);
    expect(n.map((x) => x.titulo)).toEqual(['Clara respondeu no chamado CH-1']);
  });

  it('sem login: nenhum aviso', () => {
    expect(pendenciasDesdeVisita(null, { chamados: [ch({ ultimaMsg: msgSup })] }, { papel: 'colaborador' }, quando)).toEqual([]);
  });
});

describe('login: motivo do acesso encerrado sobrevive à volta para a tela inicial', () => {
  it('guarda, lê sem apagar, lê apagando', () => {
    // Ambiente de teste sem navegador: um sessionStorage simples
    const mapa = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => mapa.get(k) ?? null,
      setItem: (k: string, v: string) => void mapa.set(k, v),
      removeItem: (k: string) => void mapa.delete(k),
    });
    guardarMotivoLogin('Seu acesso foi encerrado.');
    expect(lerMotivoLogin(false)).toBe('Seu acesso foi encerrado.');
    expect(lerMotivoLogin()).toBe('Seu acesso foi encerrado.');
    expect(lerMotivoLogin()).toBe('');
    vi.unstubAllGlobals();
  });
});
