// 22/12 · PR combinado: destino real x sugestão do RH, 360 de quem recebeu, sino do gestor,
// textos ("Comercial · Comercial", "sua aprovação", "Aguardando solicitante") e ícone por tipo.
import { describe, expect, it } from 'vitest';
import { CalendarDays, Headphones, Keyboard, KeyRound, Laptop, Monitor, Package, PcCase, Phone, Smartphone, Wallet } from 'lucide-react';
import { IconeDado, iconeDoDado } from '../components/ui/iconesDado.ts';
import type { ProcessoItem } from '../types/index.ts';
import { destinoTrocado, recebidosNaSaida, sugestaoDoRh } from './processos.ts';
import { pendenciasDesdeVisita, vistosDe } from './notificacoes.ts';
import { juntarSemRepetir } from './usoGeral.ts';
import { descreverEvento, motivosAnteriores } from './atendimento.ts';
import { descricaoVezPedido, proximoPasso } from './compras.ts';
import { iconeDoAtivo, iconeDoEquipamento } from '../components/ui/iconeEquipamento.ts';
import { iconeDoAtivo as iconeDoAtivoAntigo } from '../components/comum/ItemPatrimonio.tsx';
import { menuDoPapel } from './navegacao.ts';

const off = { redirecionarEmail: true, redirecionarEmailParaId: 'gustavo', transferirDrive: true, transferirDriveParaId: 'gustavo' };
const passo = (p: Partial<ProcessoItem>): ProcessoItem =>
  ({ id: 'i1', chamadoId: 'ch1', tipo: 'dados_drive', titulo: 'Arquivos do Google Drive', status: 'pendente', sugeridoPor: 'rh', ordem: 1, ...p }) as ProcessoItem;

describe('desligamento: sugestão do RH x destino real da T.I.', () => {
  it('a sugestão vem do pedido do RH, por tipo de passo', () => {
    expect(sugestaoDoRh({ tipo: 'dados_drive' }, off)).toBe('gustavo');
    expect(sugestaoDoRh({ tipo: 'email' }, { ...off, redirecionarEmailParaId: 'ana' })).toBe('ana');
    expect(sugestaoDoRh({ tipo: 'dados_drive' }, { ...off, transferirDrive: false })).toBeUndefined();
    expect(sugestaoDoRh({ tipo: 'encerrar_recurso' }, off)).toBeUndefined();
  });
  it('"RH sugeriu Gustavo · T.I. transferiu para Clara" só quando a T.I. escolheu outra pessoa', () => {
    expect(destinoTrocado(passo({ status: 'feito', destino: 'transferir', destinoColaboradorId: 'clara' }), off)).toEqual({
      sugeridoId: 'gustavo',
      realId: 'clara',
      verbo: 'transferiu para',
    });
    expect(destinoTrocado(passo({ tipo: 'email', status: 'feito', destino: 'redirecionar', destinoColaboradorId: 'clara' }), off)?.verbo).toBe('encaminhou para');
    expect(destinoTrocado(passo({ status: 'feito', destino: 'transferir', destinoColaboradorId: 'gustavo' }), off)).toBeNull();
    expect(destinoTrocado(passo({ status: 'pendente' }), off)).toBeNull();
  });
  it('360: só quem DE FATO recebeu ganha o registro; o sugerido não', () => {
    const itens = [
      passo({ id: 'drive', status: 'feito', destino: 'transferir', destinoColaboradorId: 'clara', concluidoEm: '2026-12-20T10:00:00Z' }),
      passo({ id: 'mail', tipo: 'email', titulo: 'Caixa de e-mail (Google Workspace)', status: 'feito', destino: 'redirecionar', destinoColaboradorId: 'clara', concluidoEm: '2026-12-21T10:00:00Z' }),
      passo({ id: 'pend', status: 'pendente', destinoColaboradorId: 'clara' }),
      passo({ id: 'excl', status: 'feito', destino: 'excluir', destinoColaboradorId: 'clara' }),
    ];
    const chamados = [{ id: 'ch1', tipo: 'offboarding' as const, colaboradorId: 'olga', offboarding: { ...off, colaboradorId: 'olga', dataDesligamento: '2026-12-20', recolhimentoInstrucoes: '', checklist: [] } }];
    const clara = recebidosNaSaida('clara', itens, chamados);
    expect(clara.map((r) => r.texto)).toEqual(['Recebe os e-mails encaminhados', 'Recebeu os arquivos do Google Drive']);
    expect(clara.every((r) => r.deId === 'olga')).toBe(true);
    expect(recebidosNaSaida('gustavo', itens, chamados)).toEqual([]);
  });
});

describe('reteste #216 (B): sino do gestor com o pedido pronto para aprovar', () => {
  const eu = { id: 'g1', papel: 'colaborador' as const };
  it('pedido "em_cotacao" com a vez da aprovação aparece no sino (uma vez)', () => {
    const agora = { chamados: [], pedidosParaMim: [{ id: 'p1', codigo: 'PC-1', titulo: 'Notebook', status: 'em_cotacao', vez: 'aprovacao' }] };
    expect(pendenciasDesdeVisita(null, agora, eu, '2026-12-22T10:00:00Z').map((n) => n.titulo)).toEqual(['Pedido PC-1 esperando sua aprovação']);
    expect(pendenciasDesdeVisita(vistosDe(agora), agora, eu, '2026-12-22T10:05:00Z')).toEqual([]);
  });
  it('a mudança de vez (cotando → aprovação) com o mesmo status avisa de novo', () => {
    const antes = { chamados: [], pedidosParaMim: [{ id: 'p1', codigo: 'PC-1', titulo: 'x', status: 'em_cotacao', vez: 'ti_cotacao' }] };
    const agora = { chamados: [], pedidosParaMim: [{ id: 'p1', codigo: 'PC-1', titulo: 'x', status: 'em_cotacao', vez: 'aprovacao' }] };
    expect(pendenciasDesdeVisita(vistosDe(antes), agora, eu, '2026-12-22T10:00:00Z')).toHaveLength(1);
  });
  it('cotação ainda em andamento não vira aviso de aprovação', () => {
    const agora = { chamados: [], pedidosParaMim: [{ id: 'p1', codigo: 'PC-1', titulo: 'x', status: 'em_cotacao', vez: 'ti_cotacao' }] };
    expect(pendenciasDesdeVisita(null, agora, eu, '2026-12-22T10:00:00Z')).toEqual([]);
  });
});

describe('textos', () => {
  it('"Comercial · Comercial" vira "Comercial" (sem diferenciar maiúsculas)', () => {
    expect(juntarSemRepetir(['Comercial', 'comercial ', undefined, 'Matriz'])).toBe('Comercial · Matriz');
  });
  it('gestor lê "sua aprovação", nunca "aprovação de você"', () => {
    const p = { status: 'em_cotacao', gestorId: 'g1', gestorNome: 'Maria', tipoPedido: 'ti', itens: [{ id: 'i1' }], cotacoes: [{ id: 'o1', itemId: 'i1', fornecedorId: '', valor: 10, vencedora: true }] };
    const pedido = p as unknown as Parameters<typeof proximoPasso>[0];
    expect(proximoPasso(pedido, 'g1')).not.toMatch(/de você/);
    expect(descricaoVezPedido(pedido, 'g1')).toBe('aguardando sua aprovação');
  });
  it('histórico do chamado: "Aguardando solicitante" também no lado de onde saiu', () => {
    const eventos = [
      { id: 'e1', tipo: 'status' as const, de: 'em_andamento', para: 'aguardando_terceiro', detalhe: 'solicitante', criadoEm: '2026-12-22T10:00:00Z' },
      { id: 'e2', tipo: 'status' as const, de: 'aguardando_terceiro', para: 'em_andamento', criadoEm: '2026-12-22T11:00:00Z' },
    ];
    const ant = motivosAnteriores(eventos);
    expect(descreverEvento(eventos[0], ant.e1)).toBe('Status: Em atendimento → Aguardando solicitante');
    expect(descreverEvento(eventos[1], ant.e2)).toBe('Status: Aguardando solicitante → Em atendimento');
  });
});

describe('ícone do equipamento: fonte única', () => {
  it('reconhece pelo nome (com ou sem acento) e cai na categoria', () => {
    expect(iconeDoEquipamento('Notebook Dell Latitude')).toBe(Laptop);
    expect(iconeDoEquipamento('Fone de ouvido Jabra')).toBe(Headphones);
    expect(iconeDoEquipamento('Monitor 24"')).toBe(Monitor);
    expect(iconeDoEquipamento('Desktop OptiPlex')).toBe(PcCase);
    expect(iconeDoEquipamento('Aparelho X', 'telefonia')).toBe(Smartphone);
    expect(iconeDoEquipamento('Coisa sem tipo')).toBe(Package);
  });
  it('o atalho antigo (ItemPatrimonio) usa a mesma função', () => {
    expect(iconeDoAtivoAntigo).toBe(iconeDoAtivo);
  });
});

describe('menu: Conhecimento por último fora da T.I. (pedido do dono, 22/12)', () => {
  const titulos = (...a: Parameters<typeof menuDoPapel>) => menuDoPapel(...a).map((g) => g.titulo ?? '');
  it.each([
    ['colaborador', {}],
    ['colaborador', { adminConta: true, gestor: true }],
    ['compras', {}],
    ['rh', {}],
    ['rh', { adminConta: true }],
  ] as const)('%s %o: Conhecimento é o último grupo', (papel, opcoes) => {
    const t = titulos(papel, opcoes);
    expect(t.at(-1)).toBe('Conhecimento');
    expect(t.filter((x) => x === 'Conhecimento')).toHaveLength(1);
    expect(t.indexOf('Minha área')).toBeLessThan(t.indexOf('Conhecimento'));
  });
  it('colaborador dono da conta: Minha área, Inventário contábil e por fim Conhecimento', () => {
    expect(titulos('colaborador', { adminConta: true })).toEqual(['Minha área', 'Inventário', 'Conhecimento']);
  });
  it('T.I./admin não muda: Conhecimento logo depois de Atendimento', () => {
    for (const papel of ['ti_admin', 'ti_suporte'] as const) {
      const t = titulos(papel);
      expect(t.indexOf('Conhecimento')).toBe(t.indexOf('Atendimento') + 1);
    }
  });
});
describe('reteste do #217: ícones dos rótulos (discretos, sem vão)', () => {
  it('"Com a pessoa hoje" e "Custo da pessoa": todos os rótulos têm ícone; linha é telefone', () => {
    expect(iconeDoDado('Equipamentos (2)')).toBe(Laptop);
    expect(iconeDoDado('Acessórios (0)')).toBe(Keyboard);
    expect(iconeDoDado('Licenças (8)')).toBe(KeyRound);
    expect(iconeDoDado('Linhas (1)')).toBe(Phone);
    expect(iconeDoDado('Linha')).toBe(Phone);
    expect(iconeDoDado('Total recorrente')).toBe(Wallet);
    expect(iconeDoDado('Linha do processador')).not.toBe(Phone);
  });
  it('"Troca prevista em" tem ícone (sem quadrado vazio)', () => {
    expect(iconeDoDado('Troca prevista em')).toBe(CalendarDays);
  });
  it('rótulo sem ícone não reserva espaço (sem recuo), a não ser em lista de colunas', () => {
    expect(IconeDado({ rotulo: 'Matrícula (opcional)' })).toBeNull();
    expect(IconeDado({ rotulo: 'Matrícula (opcional)', reservar: true })).not.toBeNull();
  });
});