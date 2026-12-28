import { describe, expect, it } from 'vitest';
import type { ProcessoItem } from '../types/index.ts';
import {
  avisoConclusaoAntecipada,
  camposTravados,
  diferencasPedido,
  podeEditarPedido,
  resumoPedidoDesligamento,
  rhPodeCancelar,
  TIPOS_DESLIGAMENTO,
} from './pedidoRh.ts';

const item = (p: Partial<ProcessoItem>): ProcessoItem =>
  ({ id: 'i', chamadoId: 'c', tipo: 'tarefa', titulo: 'x', status: 'pendente', ordem: 1, ...p }) as ProcessoItem;

describe('achado 12/42: editar e cancelar o pedido do RH', () => {
  it('RH e admin editam processo aberto; suporte e colaborador não; encerrado não', () => {
    const off = { tipo: 'offboarding' as const, status: 'em_andamento' as const };
    expect(podeEditarPedido(off, 'rh')).toBe(true);
    expect(podeEditarPedido(off, 'ti_admin')).toBe(true);
    expect(podeEditarPedido(off, 'ti_suporte')).toBe(false);
    expect(podeEditarPedido(off, 'colaborador')).toBe(false);
    expect(podeEditarPedido({ ...off, status: 'resolvido' }, 'rh')).toBe(false);
    expect(podeEditarPedido({ tipo: 'suporte', status: 'aberto' }, 'rh')).toBe(false);
  });

  it('RH cancela só sem passo com efeito feito (igual ao banco)', () => {
    const t = { tipo: 'onboarding' as const, status: 'aberto' as const };
    expect(rhPodeCancelar(t, 'rh', [])).toBe(true);
    // A1-02: tarefa ("Bloquear acessos"), e-mail e arquivos também travam o RH
    for (const tipo of ['tarefa', 'email', 'dados_drive'] as const) expect(rhPodeCancelar(t, 'rh', [item({ tipo, status: 'feito' })])).toBe(false);
    expect(rhPodeCancelar(t, 'rh', [item({ tipo: 'termo', status: 'feito' })])).toBe(true);
    expect(rhPodeCancelar(t, 'rh', [item({ tipo: 'tarefa', status: 'nao_se_aplica' })])).toBe(true);
    expect(rhPodeCancelar(t, 'rh', [item({ tipo: 'conta', status: 'feito' })])).toBe(false);
    expect(rhPodeCancelar(t, 'colaborador', [])).toBe(false);
  });

  it('travas: checklist montado trava kit/acessos; cadastro feito trava os dados da pessoa', () => {
    expect(camposTravados({ tipo: 'onboarding' }, []).size).toBe(0);
    const montado = camposTravados({ tipo: 'onboarding' }, [item({ tipo: 'equipamento' })]);
    expect(montado.has('perifericos')).toBe(true);
    expect(montado.has('nomeColaborador')).toBe(false);
    const cadastrado = camposTravados({ tipo: 'onboarding', colaboradorId: 'emp-1' }, [item({ tipo: 'cadastro', status: 'feito' })]);
    expect(cadastrado.has('nomeColaborador')).toBe(true);
    expect(cadastrado.has('observacoes')).toBe(false);
    const off = camposTravados({ tipo: 'offboarding' }, [item({ tipo: 'email' })]);
    expect([...off].sort()).toEqual(['redirecionarEmail', 'transferirDrive']);
    expect(off.has('dataDesligamento')).toBe(false);
  });

  it('diferenças: só o que mudou; vazio vira null', () => {
    const antes = { cargo: 'Vendedor', observacoes: 'a', perifericos: ['Mouse'] };
    expect(diferencasPedido(antes, { cargo: 'Vendedor', observacoes: '', perifericos: ['Mouse'] })).toEqual({ observacoes: null });
    expect(diferencasPedido(antes, { perifericos: ['Mouse', 'Fone'] })).toEqual({ perifericos: ['Mouse', 'Fone'] });
  });

  it('tipos de desligamento iguais ao check do banco', () => {
    expect(TIPOS_DESLIGAMENTO).toEqual(['sem_justa_causa', 'pedido_demissao', 'justa_causa', 'termino_contrato', 'acordo', 'outro']);
  });
});

describe('achado 18: concluir antes do último dia', () => {
  it('avisa só se o último dia ainda não chegou', () => {
    expect(avisoConclusaoAntecipada('2026-12-30', '2026-12-22', 'Diego')).toMatch(/último dia de Diego é 30\/12\/2026.*login.*HOJE/);
    expect(avisoConclusaoAntecipada('2026-12-22', '2026-12-22')).toBeNull();
    expect(avisoConclusaoAntecipada('2026-12-01', '2026-12-22')).toBeNull();
    expect(avisoConclusaoAntecipada(undefined, '2026-12-22')).toBeNull();
  });
});

describe('achado 17: cartão do pedido mostra o pedido/recolhido', () => {
  const dados = {
    ativos: [{ id: 'a1', tag: 'NB-1', nome: 'Notebook', custodianteId: undefined }],
    licencas: [{ id: 'l1', nome: 'Microsoft 365', colaboradoresIds: [] as string[] }],
    recursos: [
      { id: 'r1', tipo: 'acessorio' as const },
      { id: 'r2', tipo: 'conta' as const },
    ],
  };
  it('sem checklist: o que está com a pessoa agora', () => {
    const r = resumoPedidoDesligamento('p1', [], {
      ...dados,
      ativos: [{ id: 'a1', tag: 'NB-1', nome: 'Notebook', custodianteId: 'p1' }],
      licencas: [{ id: 'l1', nome: 'Microsoft 365', colaboradoresIds: ['p1'] }],
    });
    expect(r.doChecklist).toBe(false);
    expect(r.equipamentos.map((e) => e.texto)).toEqual(['NB-1 · Notebook']);
    expect(r.softwares.map((e) => e.texto)).toEqual(['Microsoft 365']);
  });
  it('depois do recolhimento: continua listando, com a situação de cada passo', () => {
    const itens = [
      item({ id: 'i1', tipo: 'devolver_equipamento', ativoId: 'a1', status: 'feito', ordem: 1 }),
      item({ id: 'i2', tipo: 'encerrar_recurso', recursoId: 'r1', titulo: 'Suporte de notebook', status: 'pendente', ordem: 2 }),
      item({ id: 'i3', tipo: 'encerrar_recurso', recursoId: 'r2', titulo: 'Encerrar Slack', status: 'feito', ordem: 3 }),
      item({ id: 'i4', tipo: 'liberar_licenca', titulo: 'Liberar Microsoft 365', status: 'feito', ordem: 4 }),
      item({ id: 'i5', tipo: 'tarefa', titulo: 'Bloquear acessos', status: 'feito', ordem: 0 }),
    ];
    const r = resumoPedidoDesligamento('p1', itens, dados);
    expect(r.doChecklist).toBe(true);
    expect(r.equipamentos.map((e) => [e.texto, e.situacao])).toEqual([
      ['NB-1 · Notebook', 'feito'],
      ['Suporte de notebook', 'pendente'],
    ]);
    expect(r.softwares.map((e) => e.texto)).toEqual(['Encerrar Slack', 'Liberar Microsoft 365']);
  });
});
