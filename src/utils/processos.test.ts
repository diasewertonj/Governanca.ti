import { describe, expect, it } from 'vitest';
import type { ColaboradorRecurso, ProcessoItem, Ticket } from '../types/index.ts';
import {
  CATALOGO_PADRAO,
  SEM_TOMBO,
  bloqueioDoEncerramento,
  etapaDoItem,
  itensDoTermo,
  montarOffboarding,
  montarOnboarding,
  normalizar,
  podeReabrir,
  progresso,
  termoObrigatorio,
} from './processos.ts';

const onb = (perifericos: string[], acessos: string[], grupos: string[] = []): Pick<Ticket, 'onboarding'> => ({
  onboarding: {
    nomeColaborador: 'Ana Teste',
    emailColaborador: 'ana@empresa.test',
    cargo: 'Analista',
    setorId: 'dep-1',
    dataAdmissao: '2026-12-01',
    tipoComputador: 'Notebook Padrão',
    perifericos,
    acessosSoftwares: acessos,
    gruposEmail: grupos,
  },
});

const titulos = (itens: { tipo: string; titulo: string }[], tipo: string) =>
  itens.filter((i) => i.tipo === tipo).map((i) => i.titulo);

describe('montarOnboarding', () => {
  it('licença de uma plataforma com conta no checklist vira um passo só (conta já com a licença)', () => {
    const itens = montarOnboarding(onb([], ['Microsoft 365', 'Microsoft 365 E5 Enterprise', 'GitHub Enterprise']), CATALOGO_PADRAO, [
      { id: 'lic-e5', nome: 'Microsoft 365 E5 Enterprise' },
      { id: 'lic-gh', nome: 'GitHub Enterprise' },
    ]);
    const conta = itens.find((i) => i.tipo === 'conta' && i.titulo === 'Microsoft 365');
    expect(conta?.licencaId).toBe('lic-e5');
    expect(titulos(itens, 'licenca')).toEqual(['GitHub Enterprise']);
  });

  it('celular pedido pelo RH: aparelho como equipamento + passo de entregar a linha', () => {
    const itens = montarOnboarding(onb(['Celular corporativo'], []), [], []);
    expect(titulos(itens, 'equipamento')).toContain('Celular corporativo');
    expect(titulos(itens, 'entregar_linha')).toEqual(['Entregar linha de celular']);
    expect(titulos(itens, 'acessorio')).not.toContain('Celular corporativo');
  });

  it('celular descrito no campo do equipamento: aparelho como passo próprio + linha', () => {
    const pedido = onb([], []);
    pedido.onboarding!.tipoComputador = 'Celular corporativo';
    const itens = montarOnboarding(pedido, [], []);
    expect(titulos(itens, 'equipamento')).toEqual(['Celular corporativo']);
    expect(titulos(itens, 'entregar_linha')).toHaveLength(1);
  });

  it('só a linha (chip): passo de entregar a linha, sem acessório', () => {
    const itens = montarOnboarding(onb(['Chip / linha'], []), [], []);
    expect(titulos(itens, 'entregar_linha')).toHaveLength(1);
    expect(titulos(itens, 'acessorio')).toHaveLength(0);
    expect(titulos(montarOnboarding(onb(['Mouse'], []), [], []), 'entregar_linha')).toHaveLength(0);
  });

  it('pedido antigo (nomes livres): entram os sugeridos do catálogo + os pedidos do RH', () => {
    const itens = montarOnboarding(onb(['Monitor 27"'], ['Figma']), CATALOGO_PADRAO, [{ id: 'lic-f', nome: 'Figma' }]);
    expect(itens[0].tipo).toBe('cadastro');
    expect(titulos(itens, 'conta')).toEqual(['Microsoft 365', 'Google Workspace', 'Slack']);
    expect(titulos(itens, 'licenca')).toEqual(['Figma']);
    expect(itens.find((i) => i.tipo === 'licenca')?.licencaId).toBe('lic-f');
    // Fone tem patrimônio (equipamento); fonte do notebook está desativada (vai com o notebook)
    expect(titulos(itens, 'equipamento')).toEqual(['Notebook', 'Fone de ouvido']);
    expect(titulos(itens, 'acessorio')).toEqual(['Suporte para notebook', 'Monitor 27"']);
    // O termo saiu dos passos: tem faixa própria no fim do checklist
    expect(itens.some((i) => i.tipo === 'termo')).toBe(false);
    expect(itens.some((i) => i.tipo === 'acesso_nexus')).toBe(true);
  });

  it('pedido pelo formulário novo: vale exatamente o que o RH marcou (desmarcar remove)', () => {
    const itens = montarOnboarding(
      onb(['Notebook', 'Monitor extra', 'Fone de ouvido'], ['Microsoft 365', 'Slack'], ['comercial@empresa.test']),
      CATALOGO_PADRAO
    );
    expect(titulos(itens, 'conta')).toEqual(['Microsoft 365', 'Slack']);
    expect(titulos(itens, 'equipamento')).toEqual(['Notebook', 'Monitor extra', 'Fone de ouvido']);
    expect(titulos(itens, 'acessorio')).toEqual([]);
    expect(itens.filter((i) => i.tipo !== 'cadastro' && i.sugeridoPor === 'rh').length).toBeGreaterThan(0);
    const grupo = itens.find((i) => i.tipo === 'grupo_email');
    expect(grupo).toMatchObject({ titulo: 'comercial@empresa.test', identificador: 'comercial@empresa.test' });
  });

  it('ignora itens inativos do catálogo e gera chaves únicas', () => {
    const cat = CATALOGO_PADRAO.map((c) => (c.nome === 'Slack' ? { ...c, ativo: false } : c));
    const itens = montarOnboarding(onb([], []), cat);
    expect(titulos(itens, 'conta')).not.toContain('Slack');
    expect(new Set(itens.map((i) => i.chave)).size).toBe(itens.length);
  });
});

describe('montarOffboarding', () => {
  const recursos: ColaboradorRecurso[] = [
    { id: 'r1', colaboradorId: 'emp-9', tipo: 'conta', nome: 'Microsoft 365', identificador: 'ana@x', status: 'ativo', concedidoEm: '' },
    { id: 'r2', colaboradorId: 'emp-9', tipo: 'acessorio', nome: 'Fone de ouvido', status: 'ativo', concedidoEm: '' },
    { id: 'r3', colaboradorId: 'emp-9', tipo: 'conta', nome: 'Slack', status: 'suspenso', concedidoEm: '' },
    { id: 'r4', colaboradorId: 'emp-1', tipo: 'conta', nome: 'Slack', status: 'ativo', concedidoEm: '' },
  ];
  const ativos = [
    { id: 'a1', nome: 'Notebook Dell', tag: '#PAT-1', custodianteId: 'emp-9' },
    { id: 'a2', nome: 'Monitor', tag: '#PAT-2', custodianteId: 'emp-1' },
  ];
  const licencas = [{ id: 'l1', nome: 'Figma', colaboradoresIds: ['emp-9'] }];

  it('nasce do inventário real, agrupado por plataforma: bloqueio, dados, conta, licença, equipamentos', () => {
    const itens = montarOffboarding(
      { colaboradorId: 'emp-9', offboarding: undefined },
      { recursos, ativos, licencas }
    );
    expect(itens.map((i) => `${i.tipo}:${i.titulo}`)).toEqual([
      'tarefa:Bloquear acessos',
      'email:Caixa de e-mail (Microsoft 365)',
      'dados_drive:Arquivos do OneDrive',
      'encerrar_recurso:Microsoft 365',
      'liberar_licenca:Figma',
      'devolver_equipamento:Notebook Dell',
      'encerrar_recurso:Fone de ouvido',
    ]);
    expect(itens.find((i) => i.tipo === 'devolver_equipamento')).toMatchObject({ ativoId: 'a1', identificador: '#PAT-1' });
  });

  it('Microsoft e Google juntos: cada plataforma com e-mail, arquivos, conta e licença na mesma etapa', () => {
    const itens = montarOffboarding(
      { colaboradorId: 'emp-9', offboarding: undefined },
      {
        recursos: [
          ...recursos,
          { id: 'r5', colaboradorId: 'emp-9', tipo: 'conta', nome: 'Google Workspace', identificador: 'ana@x', status: 'ativo', concedidoEm: '' },
        ],
        ativos: [],
        licencas: [
          { id: 'l2', nome: 'Microsoft 365 Business Standard', colaboradoresIds: ['emp-9'] },
          { id: 'l3', nome: 'Google Workspace Business Starter', colaboradoresIds: ['emp-9'] },
        ],
      }
    );
    expect(itens.map((i) => i.titulo)).toEqual([
      'Bloquear acessos',
      'Caixa de e-mail (Microsoft 365)',
      'Arquivos do OneDrive',
      'Microsoft 365',
      'Microsoft 365 Business Standard',
      'Caixa de e-mail (Google Workspace)',
      'Dados do Meu Drive',
      'Google Workspace',
      'Google Workspace Business Starter',
      'Fone de ouvido',
    ]);
    const etapas = itens.map((i) => etapaDoItem({ ...i, recursoId: i.recursoId, licencaId: i.licencaId }, recursos));
    expect(etapas.slice(1, 5)).toEqual(['Microsoft 365', 'Microsoft 365', 'Microsoft 365', 'Microsoft 365']);
    expect(etapas.slice(5, 9)).toEqual(['Google Workspace', 'Google Workspace', 'Google Workspace', 'Google Workspace']);
  });

  it('pedido do RH sem transferência/redirecionamento não gera passo pendente de dados', () => {
    const itens = montarOffboarding(
      {
        offboarding: {
          colaboradorId: 'emp-9',
          dataDesligamento: '2026-12-01',
          redirecionarEmail: false,
          transferirDrive: false,
          recolhimentoInstrucoes: '',
          checklist: [],
        },
      },
      { recursos, ativos, licencas }
    );
    expect(itens.some((i) => i.tipo === 'dados_drive' || i.tipo === 'email')).toBe(false);
    expect(itens[0].titulo).toBe('Bloquear acessos');
  });

  it('usa a sugestão do RH para drive e e-mail', () => {
    const itens = montarOffboarding(
      {
        offboarding: {
          colaboradorId: 'emp-9',
          dataDesligamento: '2026-12-01',
          redirecionarEmail: true,
          redirecionarEmailParaId: 'emp-1',
          transferirDrive: true,
          transferirDriveParaId: 'emp-1',
          recolhimentoInstrucoes: '',
          checklist: [],
        },
      },
      { recursos: [], ativos: [], licencas: [] },
      (id) => (id === 'emp-1' ? 'Gestor Teste' : undefined)
    );
    expect(itens.find((i) => i.tipo === 'dados_drive')).toMatchObject({ sugeridoPor: 'rh', detalhe: expect.stringContaining('Gestor Teste') });
    expect(itens.find((i) => i.tipo === 'email')?.sugeridoPor).toBe('rh');
  });

  it('sem colaborador identificado não sugere nada', () => {
    expect(montarOffboarding({}, { recursos, ativos, licencas })).toEqual([]);
  });
});

describe('progresso e regras', () => {
  it('itens termo antigos não contam no andamento, só avisam', () => {
    expect(progresso([])).toMatchObject({ total: 0, podeConcluir: false });
    const p = progresso([
      { tipo: 'conta', status: 'feito' },
      { tipo: 'tarefa', status: 'nao_se_aplica' },
      { tipo: 'termo', status: 'pendente' },
    ]);
    expect(p).toMatchObject({ total: 2, feitos: 1, naoSeAplica: 1, pendentes: 0, percentual: 100, podeConcluir: true, termoPendente: true });
    expect(progresso([{ tipo: 'conta', status: 'pendente' }]).podeConcluir).toBe(false);
  });

  it('reabrir só o que não mexeu no inventário', () => {
    expect(podeReabrir({ tipo: 'equipamento', status: 'feito' })).toBe(false);
    expect(podeReabrir({ tipo: 'equipamento', status: 'nao_se_aplica' })).toBe(true);
    expect(podeReabrir({ tipo: 'dados_drive', status: 'feito' })).toBe(true);
    expect(podeReabrir({ tipo: 'tarefa', status: 'pendente' })).toBe(false);
  });

  it('etapas e normalização', () => {
    expect(etapaDoItem({ tipo: 'encerrar_recurso', titulo: 'Fone de ouvido', recursoId: 'r2' }, [{ id: 'r2', tipo: 'acessorio' }])).toBe('Equipamentos');
    expect(etapaDoItem({ tipo: 'encerrar_recurso', titulo: 'Slack', recursoId: 'r1' }, [{ id: 'r1', tipo: 'conta', nome: 'Slack' }])).toBe('Contas e acessos');
    expect(etapaDoItem({ tipo: 'encerrar_recurso', titulo: 'Microsoft 365', recursoId: 'r1' }, [{ id: 'r1', tipo: 'conta', nome: 'Microsoft 365' }])).toBe('Microsoft 365');
    expect(etapaDoItem({ tipo: 'dados_drive', titulo: 'Dados do Meu Drive' })).toBe('Google Workspace');
    expect(etapaDoItem({ tipo: 'tarefa', titulo: 'Bloquear acessos' })).toBe('Bloqueio imediato');
    expect(normalizar('  Fone  de OUVIDO ')).toBe(normalizar('fone de ouvido'));
    expect(normalizar('Configuração')).toBe('configuracao');
  });
});

describe('bloqueioDoEncerramento', () => {
  const base = (p: Partial<ProcessoItem>): ProcessoItem => ({
    id: 'x',
    chamadoId: 't',
    tipo: 'tarefa',
    titulo: '',
    sugeridoPor: 'sistema',
    status: 'pendente',
    ordem: 1,
    criadoEm: '',
    ...p,
  });

  it('liberar licença/encerrar conta espera o destino de e-mail e arquivos da plataforma', () => {
    const licenca = base({ id: 'lic', tipo: 'liberar_licenca', titulo: 'Microsoft 365 Business Standard' });
    const caixa = base({ id: 'cx', tipo: 'email', titulo: 'Caixa de e-mail (Microsoft 365)' });
    const driveGoogle = base({ id: 'dr', tipo: 'dados_drive', titulo: 'Dados do Meu Drive' });
    expect(bloqueioDoEncerramento(licenca, [licenca, caixa])).toContain('destino da caixa de e-mail');
    // Dados de outra plataforma não travam
    expect(bloqueioDoEncerramento(licenca, [licenca, driveGoogle])).toBeNull();
    // Confirmado o destino, libera
    expect(bloqueioDoEncerramento(licenca, [licenca, { ...caixa, status: 'feito' }])).toBeNull();
    expect(bloqueioDoEncerramento(licenca, [licenca, { ...caixa, status: 'nao_se_aplica' }])).toBeNull();
    // Licença sem plataforma conhecida não é travada
    const figma = base({ id: 'fig', tipo: 'liberar_licenca', titulo: 'Figma' });
    expect(bloqueioDoEncerramento(figma, [figma, caixa])).toBeNull();
    // Passo de dados agendado não trava: agendar é adiar a decisão (continua pendente)
    expect(bloqueioDoEncerramento(licenca, [licenca, { ...caixa, lembreteEm: '2026-12-17' }])).toBeNull();
  });
});

describe('itensDoTermo', () => {
  const base = (p: Partial<ProcessoItem>): ProcessoItem => ({
    id: 'x',
    chamadoId: 't',
    tipo: 'tarefa',
    titulo: '',
    sugeridoPor: 'sistema',
    status: 'pendente',
    ordem: 1,
    criadoEm: '',
    ...p,
  });
  const ativos = [{ id: 'a1', nome: 'Notebook Dell', tag: '#PAT-1', serialNumber: 'SN1', marca: 'Dell', modelo: 'Latitude' }];

  it('entrega: equipamentos e acessórios entregues', () => {
    const linhas = itensDoTermo(
      'entrega',
      [
        base({ tipo: 'equipamento', titulo: 'Notebook', status: 'feito', ativoId: 'a1' }),
        base({ tipo: 'equipamento', titulo: 'Kit teclado e mouse', status: 'feito', ativoId: 't1', ativosExtras: ['m1'] }),
        base({ tipo: 'acessorio', titulo: 'Fone de ouvido', status: 'feito' }),
        base({ tipo: 'acessorio', titulo: 'Mouse', status: 'pendente' }),
      ],
      [
        ...ativos,
        { id: 't1', nome: 'Teclado USB', tag: '#0101', serialNumber: 'SNT', marca: '', modelo: '' },
        { id: 'm1', nome: 'Mouse USB', tag: '#0102', serialNumber: 'SNM', marca: '', modelo: '' },
      ]
    );
    expect(linhas).toEqual([
      expect.objectContaining({ descricao: 'Notebook Dell', patrimonio: '#PAT-1 / SN1', marcaModelo: 'Dell Latitude', situacao: 'entregue' }),
      expect.objectContaining({ descricao: 'Teclado USB', patrimonio: '#0101 / SNT', situacao: 'entregue' }),
      expect.objectContaining({ descricao: 'Mouse USB', patrimonio: '#0102 / SNM', situacao: 'entregue' }),
      expect.objectContaining({ descricao: 'Fone de ouvido', patrimonio: SEM_TOMBO, situacao: 'entregue' }),
    ]);
  });

  it('devolução: condição e situação (devolvido, pendente, N/A)', () => {
    const linhas = itensDoTermo(
      'devolucao',
      [
        base({ tipo: 'devolver_equipamento', titulo: 'Notebook Dell', status: 'feito', ativoId: 'a1', condicao: 'avaria', observacao: 'tela riscada' }),
        base({ tipo: 'encerrar_recurso', titulo: 'Fone de ouvido', status: 'pendente', recursoId: 'r2' }),
        base({ tipo: 'encerrar_recurso', titulo: 'Microsoft 365', status: 'feito', recursoId: 'r1' }),
      ],
      ativos,
      [
        { id: 'r1', tipo: 'conta' },
        { id: 'r2', tipo: 'acessorio' },
      ]
    );
    expect(linhas.map((l) => [l.descricao, l.condicao, l.situacao])).toEqual([
      ['Notebook Dell', 'avaria', 'devolvido'],
      ['Fone de ouvido', undefined, 'pendente'],
    ]);
  });
});


describe('termoObrigatorio', () => {
  const base = (p: Partial<ProcessoItem>): ProcessoItem => ({
    id: 'x', chamadoId: 't', tipo: 'tarefa', titulo: '', sugeridoPor: 'sistema',
    status: 'pendente', ordem: 1, criadoEm: '', ...p,
  });
  it('entrega: equipamento/acessório entregue exige termo; nada entregue, não', () => {
    expect(termoObrigatorio('entrega', [base({ tipo: 'equipamento', status: 'feito' })])).toBe(true);
    expect(termoObrigatorio('entrega', [base({ tipo: 'equipamento', status: 'nao_se_aplica' })])).toBe(false);
    expect(termoObrigatorio('entrega', [base({ tipo: 'conta', status: 'feito' })])).toBe(false);
  });
  it('devolução: equipamento recolhido exige recibo; não devolvido (N/A), não', () => {
    expect(termoObrigatorio('devolucao', [base({ tipo: 'devolver_equipamento', status: 'feito' })])).toBe(true);
    expect(termoObrigatorio('devolucao', [base({ tipo: 'devolver_equipamento', status: 'nao_se_aplica' })])).toBe(false);
  });
});
