import { describe, expect, it } from 'vitest';
import type { Asset, Orcamento, PedidoCompra } from '../types/index.ts';
import { ativoDoCodigo, depreciacao, grupoDoAtivo, mesesEntre, proximasTags, somarMeses } from './patrimonio.ts';
import {
  alertasOrcamento,
  copiarOrcamentos,
  distribuirMensal,
  impactoNoOrcamento,
  somaMeses,
  type LinhaOrcamento,
  valorDoPedido,
  esperaPorMim,
  vezDoPedido,
  rotuloStatusPedido,
  cotacaoPronta,
  podeRegistrarAprovacao,
  acaoPrimariaPedido,
  descricaoVezPedido,
  itensSemEscolha,
  quemEhAvisado,
  proximoPasso,
  recebimentoCompleto,
  totalDaCompra,
} from './compras.ts';
import { listarVencimentos, valorPatrimonio } from './financeiro.ts';

const fiscal = (valorCompra: number, dataAquisicao: string) => ({ numeroNF: '', chaveAcesso44: '', valorCompra, fornecedor: '', dataAquisicao, dataGarantia: '' });
const ativo = (p: Partial<Asset>): Asset => ({
  id: 'a1',
  tag: '#PAT-0001',
  nome: 'Notebook',
  categoria: 'hardware',
  marca: 'Dell',
  modelo: 'X',
  serialNumber: 'SN1',
  localizacaoFisica: 'Sala 1',
  status: 'disponivel',
  fiscal: fiscal(6000, '2024-01-10'),
  historicoCustodia: [],
  historicoManutencao: [],
  ...p,
});
const pedido = (p: Partial<PedidoCompra>): PedidoCompra => ({
  id: 'p1',
  codigo: 'PC-2026-0001',
  titulo: 'Notebook',
  categoria: 'hardware',
  area: 'TI',
  status: 'aguardando',
  tipoPedido: 'ti',
  criadoEm: '2026-11-01T10:00:00Z',
  itens: [{ id: 'i1', tipo: 'equipamento', descricao: 'Notebook', quantidade: 2, valorUnitario: 5000, ordem: 1 }],
  cotacoes: [],
  eventos: [],
  ...p,
});

describe('Fase 11 · depreciação linear', () => {
  it('conta só meses completos e soma meses no fim do mês', () => {
    expect(mesesEntre('2024-01-10', '2024-02-09')).toBe(0);
    expect(mesesEntre('2024-01-10', '2024-02-10')).toBe(1);
    expect(mesesEntre('2024-01-10', '2023-01-10')).toBe(0);
    expect(somarMeses('2024-01-31', 1)).toBe('2024-02-29');
  });

  it('computador de 5 anos perde 1/60 por mês e zera em 60 meses', () => {
    const d = depreciacao(ativo({}), undefined, '2025-01-10');
    expect(d.grupo).toBe('computadores');
    expect(d.mesesDecorridos).toBe(12);
    expect(d.acumulada).toBe(1200);
    expect(d.valorAtual).toBe(4800);
    expect(d.zeraEm).toBe('2029-01-10');
    expect(depreciacao(ativo({}), undefined, '2035-01-01').valorAtual).toBe(0);
  });

  it('respeita a vida útil configurada e o valor residual', () => {
    const d = depreciacao(ativo({}), { computadores: 4, residualPct: 10 }, '2026-01-10');
    // (6000 − 600) × 24/48 = 2700
    expect(d.acumulada).toBe(2700);
    expect(d.valorAtual).toBe(3300);
    expect(depreciacao(ativo({}), { computadores: 4, residualPct: 10 }, '2040-01-01').valorAtual).toBe(600);
  });

  it('grupo automático pela categoria e pelo nome; escolhido na ficha prevalece', () => {
    expect(grupoDoAtivo(ativo({ categoria: 'telefonia' }))).toBe('celulares');
    expect(grupoDoAtivo(ativo({ nome: 'Switch 24 portas' }))).toBe('servidores');
    expect(grupoDoAtivo(ativo({ nome: 'Cadeira ergonômica' }))).toBe('moveis');
    expect(grupoDoAtivo(ativo({ categoria: 'software' }))).toBe('nao_deprecia');
    expect(grupoDoAtivo(ativo({ nome: 'Switch', grupoDepreciacao: 'moveis' }))).toBe('moveis');
    // Infraestrutura: grupo pelo tipo (rede/CFTV = servidores; TV/impressora = periféricos)
    expect(grupoDoAtivo(ativo({ categoria: 'rede', customFields: { tipoEquipamento: 'Câmera IP' } }))).toBe('servidores');
    expect(grupoDoAtivo(ativo({ categoria: 'rede', customFields: { tipoEquipamento: 'TV' } }))).toBe('perifericos');
    expect(grupoDoAtivo(ativo({ categoria: 'rede', customFields: { tipoEquipamento: 'Multifuncional' } }))).toBe('perifericos');
    expect(grupoDoAtivo(ativo({ categoria: 'audiovisual', nome: 'TV LG' }))).toBe('perifericos');
    expect(depreciacao(ativo({ grupoDepreciacao: 'moveis' }), undefined, '2025-01-10').acumulada).toBe(600);
  });

  it('sem valor ou data de compra fica sem cálculo; "não deprecia" mantém o valor', () => {
    expect(depreciacao(ativo({ fiscal: fiscal(0, '2024-01-01') })).semDados).toBe(true);
    const nd = depreciacao(ativo({ grupoDepreciacao: 'nao_deprecia' }), undefined, '2030-01-01');
    expect(nd.semDados).toBe(false);
    expect(nd.valorAtual).toBe(6000);
  });

  it('valor do patrimônio mostra compra, atual e depreciado', () => {
    const vp = valorPatrimonio([ativo({}), ativo({ id: 'a2', status: 'descartado' })], [], undefined, new Date(2025, 0, 10));
    expect(vp.equipamentos).toBe(6000);
    expect(vp.equipamentosAtual).toBe(4800);
    expect(vp.depreciacaoAcumulada).toBe(1200);
    expect(vp.totalAtual).toBe(4800);
  });
});

describe('Fase 11 · patrimônio sugerido e leitura do QR', () => {
  it('sugere tags seguidas a partir da maior', () => {
    expect(proximasTags([{ tag: '#PAT-0041' }, { tag: '#PAT-0007' }], 3)).toEqual(['#PAT-0042', '#PAT-0043', '#PAT-0044']);
  });
  it('acha o ativo pelo link da etiqueta, pelo patrimônio ou pela série', () => {
    const lista = [ativo({}), ativo({ id: 'ast-9', tag: '#PAT-0009', serialNumber: 'ABC 123' })];
    expect(ativoDoCodigo('https://nexus.app/#asset/ast-9', lista)?.tag).toBe('#PAT-0009');
    expect(ativoDoCodigo(' #pat-0001 ', lista)?.id).toBe('a1');
    expect(ativoDoCodigo('PAT-0009', lista)?.id).toBe('ast-9');
    expect(ativoDoCodigo('abc123', lista)?.id).toBe('ast-9');
    expect(ativoDoCodigo('xyz', lista)).toBeUndefined();
  });
});

describe('Fase 11 · orçamento', () => {
  it('distribui em 12 meses com os centavos em dezembro', () => {
    const m = distribuirMensal(1000);
    expect(m).toHaveLength(12);
    expect(m[0]).toBe(83.33);
    expect(somaMeses(m)).toBe(1000);
  });

  it('copia do ano anterior com reajuste mantendo a proporção', () => {
    const o: Orcamento = { id: 'o', ano: 2025, categoria: 'software', area: 'TI', valorAnual: 1200, meses: [200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1000] };
    const [c] = copiarOrcamentos([o], 2025, 2026, 10);
    expect(c.ano).toBe(2026);
    expect(c.meses[0]).toBe(220);
    expect(c.valorAnual).toBe(1320);
  });

  // Seção 27: as linhas vêm do livro (useOrcamentoAtual, mesma conta do Acompanhamento)
  const linhaOrc = (previsto: number, realizado: number): LinhaOrcamento => ({
    chave: 'hardware|ti',
    categoria: 'hardware',
    area: 'TI',
    previstoMeses: [],
    realizadoMeses: [],
    previsto,
    realizado,
    pct: previsto > 0 ? realizado / previsto : undefined,
  });

  it('alertas em 90% (perto) e 100% (estourado) do previsto', () => {
    const [alerta] = alertasOrcamento([linhaOrc(12000, 11500)], 2026);
    expect(alerta.nivel).toBe('perto');
    expect(alertasOrcamento([linhaOrc(12000, 12100)], 2026)[0].nivel).toBe('estourado');
    expect(alertasOrcamento([linhaOrc(12000, 5000)], 2026)).toHaveLength(0);
  });

  it('copiar do ano anterior mantém a natureza (CAPEX/OPEX)', () => {
    const o: Orcamento = { id: 'o', ano: 2025, categoria: 'software', area: 'TI', natureza: 'capex', valorAnual: 1200, meses: distribuirMensal(1200) };
    expect(copiarOrcamentos([o], 2025, 2026, 0)[0].natureza).toBe('capex');
  });

  it('impacto do pedido soma realizado, outros aprovados e este pedido', () => {
    const linhas = [linhaOrc(20000, 5000)];
    const outro = pedido({ id: 'p2', status: 'aprovado', itens: [{ id: 'x', tipo: 'servico', descricao: 's', quantidade: 1, valorUnitario: 3000, ordem: 1 }] });
    const este = pedido({ cotacoes: [{ id: 'c', fornecedorId: 'f', valor: 9000, vencedora: true }] });
    expect(valorDoPedido(este)).toBe(9000);
    const imp = impactoNoOrcamento(este, linhas, [este, outro], [], 2026);
    expect(imp.comprometido).toBe(3000);
    expect(imp.saldoDepois).toBe(3000);
    expect(imp.semOrcamento).toBe(false);
    expect(impactoNoOrcamento(pedido({ area: 'RH' }), linhas, [], [], 2026).semOrcamento).toBe(true);
  });
});

describe('Seção 14 · opções por item', () => {
  it('valor do pedido usa a opção escolhida de cada item; aprovar exige escolha onde há opções', () => {
    const p = pedido({
      itens: [
        { id: 'i1', tipo: 'equipamento', descricao: 'Notebook', quantidade: 2, valorUnitario: 5000, ordem: 1 },
        { id: 'i2', tipo: 'acessorio', descricao: 'Mouse', quantidade: 3, valorUnitario: 50, ordem: 2 },
      ],
      cotacoes: [
        { id: 'o1', itemId: 'i1', fornecedorId: '', loja: 'A', valor: 4800, vencedora: true },
        { id: 'o2', itemId: 'i1', fornecedorId: '', loja: 'B', valor: 4900, vencedora: false },
        { id: 'o3', itemId: 'i2', fornecedorId: '', loja: 'C', valor: 40, vencedora: false },
      ],
    });
    expect(valorDoPedido(p)).toBe(2 * 4800 + 3 * 50);
    expect(itensSemEscolha(p)).toEqual(['Mouse']);
  });
});

describe('Fase 11 · Precisa de atenção', () => {
  const base = { ativos: [], contratos: [], licencas: [], faturas: [], estoque: [], linhas: [], pessoas: [] };
  it('cada um vê o que espera por ele (seção 13)', () => {
    const pedidos = [
      pedido({}),
      pedido({ id: 'p2', status: 'comprado' }),
      pedido({ id: 'p3', status: 'recebido' }),
      pedido({ id: 'p4', status: 'em_cotacao' }),
      pedido({ id: 'p5', gestorId: 'g1' }),
      pedido({ id: 'p6', status: 'comprado', tipoPedido: 'outros' }),
    ];
    const ids = (papel: string, eu?: string) => pedidos.filter((p) => esperaPorMim(p, papel, eu)).map((p) => p.id);
    // Revisão 04/12: a T.I. (suporte incluso) inclui as opções; cotação pronta → admin, Compras ou o gestor
    // de quem pediu registram a aprovação; Compras compra; T.I. recebe (Compras, o pedido Outros)
    expect(ids('ti_suporte')).toEqual(['p2', 'p4']);
    expect(ids('compras')).toEqual(['p1', 'p5', 'p6']);
    expect(ids('ti_admin')).toEqual(['p1', 'p2', 'p4', 'p5', 'p6']);
    expect(ids('colaborador', 'g1')).toEqual(['p5']);
    // Quem pediu nunca aprova o próprio pedido, mesmo sendo o gestor
    expect(esperaPorMim(pedido({ gestorId: 'g1', solicitanteId: 'g1' }), 'colaborador', 'g1')).toBe(false);
    expect(vezDoPedido(pedido({ tipoPedido: 'outros', status: 'em_cotacao' }))).toBe('compras_cotacao');
    expect(vezDoPedido(pedido({ status: 'em_cotacao', cotacoes: [{ id: 'o1', itemId: 'i1', fornecedorId: '', valor: 10, vencedora: false }] }))).toBe('aprovacao');
    expect(vezDoPedido(pedido({ status: 'aprovado' }))).toBe('compras_compra');
    const v = listarVencimentos({ ...base, pedidos: pedidos.filter((p) => esperaPorMim(p, 'compras')) }, 30);
    expect(v.filter((x) => x.tipo === 'pedido_compra')).toHaveLength(3);
  });
  it('orçamento estourado entra como pendência', () => {
    const v = listarVencimentos({ ...base, alertasOrcamento: [{ id: 'orc-x', nivel: 'estourado', titulo: 'Hardware · TI', detalhe: '105%' }] }, 30);
    expect(v[0].tipo).toBe('orcamento');
    expect(v[0].detalhe).toContain('Acima do orçamento');
  });
});

describe('Fluxo de compra (16/12)', () => {
  it('devolvido para ajuste: a vez volta para quem cota, mesmo com a cotação pronta', () => {
    const pronta = pedido({ status: 'em_cotacao', cotacoes: [{ id: 'o1', itemId: 'i1', fornecedorId: '', valor: 10, vencedora: true }] });
    expect(vezDoPedido(pronta)).toBe('aprovacao');
    expect(vezDoPedido({ ...pronta, cotacaoReaberta: true })).toBe('ti_cotacao');
    expect(vezDoPedido({ ...pronta, cotacaoReaberta: true, tipoPedido: 'outros' })).toBe('compras_cotacao');
    expect(esperaPorMim({ ...pronta, cotacaoReaberta: true }, 'ti_suporte')).toBe(true);
    expect(esperaPorMim({ ...pronta, cotacaoReaberta: true }, 'compras')).toBe(false);
    // 17/12: o rótulo mostra a devolução (não só "Em cotação")
    expect(rotuloStatusPedido({ ...pronta, cotacaoReaberta: true })).toBe('Devolvido para ajuste · Em cotação');
    expect(rotuloStatusPedido(pronta)).toBe('Cotação pronta · aguardando aprovação');
    expect(rotuloStatusPedido(pedido({ status: 'em_cotacao' }))).toBe('Em cotação');
    // Devolvido fora do filtro "Cotação pronta" e dentro de "Montando a cotação"
    // (os filtros da lista são emCotacao && cotacaoPronta / emCotacao && !cotacaoPronta)
    expect(cotacaoPronta(pronta)).toBe(true);
    expect(cotacaoPronta({ ...pronta, cotacaoReaberta: true })).toBe(false);
    expect(cotacaoPronta({ ...pronta, status: 'aguardando', cotacaoReaberta: true })).toBe(false);
    // Devolvido sem podeRegistrar, nem para outro admin/Compras
    expect(podeRegistrarAprovacao({ ...pronta, cotacaoReaberta: true }, 'ti_admin', 'outro')).toBe(false);
    expect(podeRegistrarAprovacao({ ...pronta, cotacaoReaberta: true }, 'compras', 'outro')).toBe(false);
    expect(acaoPrimariaPedido({ ...pronta, cotacaoReaberta: true }, 'ti_suporte', 'sup1')).toBe('editar_cotacao');
    expect(acaoPrimariaPedido({ ...pronta, cotacaoReaberta: true }, 'compras', 'comp1')).toBeNull();
    // Pendências: devolvido pede incluir/ajustar opções, não registrar aprovação
    const v = listarVencimentos({ ativos: [], contratos: [], licencas: [], faturas: [], estoque: [], linhas: [], pessoas: [], pedidos: [{ ...pronta, cotacaoReaberta: true }] }, 30);
    expect(v.find((x) => x.tipo === 'pedido_compra')?.detalhe).toContain('incluir as opções');
    expect(v.find((x) => x.tipo === 'pedido_compra')?.detalhe).not.toContain('registrar a aprovação');
  });
  it('segregação: solicitante não aprova mesmo admin/gestor; outro aprova; ação primária honesta', () => {
    const pronta = pedido({
      status: 'em_cotacao',
      solicitanteId: 'admin1',
      gestorId: 'g1',
      gestorNome: 'Maria Gestora',
      cotacoes: [{ id: 'o1', itemId: 'i1', fornecedorId: '', valor: 10, vencedora: true }],
    });
    // Solicitante admin: não aprova o próprio pedido; primário honesto é editar a cotação
    expect(esperaPorMim(pronta, 'ti_admin', 'admin1')).toBe(false);
    expect(podeRegistrarAprovacao(pronta, 'ti_admin', 'admin1')).toBe(false);
    expect(acaoPrimariaPedido(pronta, 'ti_admin', 'admin1')).toBe('editar_cotacao');
    // Outro admin e Compras registram; o gestor aprova
    expect(podeRegistrarAprovacao(pronta, 'ti_admin', 'admin2')).toBe(true);
    expect(acaoPrimariaPedido(pronta, 'ti_admin', 'admin2')).toBe('registrar_aprovacao');
    expect(acaoPrimariaPedido(pronta, 'compras', 'comp1')).toBe('registrar_aprovacao');
    expect(acaoPrimariaPedido(pronta, 'colaborador', 'g1')).toBe('aprovar');
    // Suporte não registra aprovação
    expect(podeRegistrarAprovacao(pronta, 'ti_suporte', 'sup1')).toBe(false);
    expect(acaoPrimariaPedido(pronta, 'ti_suporte', 'sup1')).toBeNull();
    // Solicitante comum (não cota): acompanhamento, sem botão falso
    const comum = { ...pronta, solicitanteId: 'colab1' };
    expect(podeRegistrarAprovacao(comum, 'colaborador', 'colab1')).toBe(false);
    expect(acaoPrimariaPedido(comum, 'colaborador', 'colab1')).toBeNull();
    // Solicitante que é o gestor também não aprova
    expect(acaoPrimariaPedido({ ...pronta, solicitanteId: 'g1' }, 'colaborador', 'g1')).toBeNull();
    // Subtítulo pela vez, nomeando quem aprova
    expect(descricaoVezPedido(pronta)).toBe('aprovação com Compras, outro admin da T.I. ou gestor Maria Gestora');
    expect(descricaoVezPedido(pedido({ status: 'em_cotacao' }))).toBe('a T.I. está cotando');
    expect(descricaoVezPedido(pedido({ status: 'em_cotacao', tipoPedido: 'outros' }))).toBe('Compras está cotando');
  });
  it('total da compra soma frete e tira o desconto', () => {
    expect(totalDaCompra(99.8, 20, 9.8)).toBe(110);
    expect(totalDaCompra(100)).toBe(100);
  });
  it('recebimento completo só quando tudo chegou', () => {
    const itens = [{ quantidade: 2, quantidadeRecebida: 1 }, { quantidade: 1, quantidadeRecebida: 1 }] as PedidoCompra['itens'];
    expect(recebimentoCompleto({ itens })).toBe(false);
    expect(recebimentoCompleto({ itens: itens.map((i) => ({ ...i, quantidadeRecebida: i.quantidade })) })).toBe(true);
  });
  it('acompanhamento por etapa nomeia quem aprova, sem afirmar aviso (sem SMTP)', () => {
    const p = pedido({ status: 'em_cotacao', gestorId: 'g1', gestorNome: 'Maria Gestora', cotacoes: [{ id: 'o1', itemId: 'i1', fornecedorId: '', valor: 10, vencedora: true }] });
    expect(quemEhAvisado(p)).toBe('Aguardando aprovação de Compras, outro admin da T.I. ou gestor Maria Gestora; acompanhe pelo pedido.');
    // Reteste 23/12 (F): conforme quem lê — quem pediu lê que não aprova; o gestor lê "você"
    expect(quemEhAvisado({ ...p, solicitanteId: 's1' }, 's1')).toContain('— você não aprova o próprio pedido');
    expect(quemEhAvisado({ ...p, solicitanteId: 's1' }, 'suporte')).not.toContain('próprio pedido');
    // 22/12: "sua aprovação", nunca "aprovação de você"
    expect(proximoPasso(p, 'g1')).toContain('sua aprovação, como gestor de quem pediu');
    expect(proximoPasso(p, 'g1')).not.toContain('de você');
    expect(quemEhAvisado(p, 'g1')).toMatch(/^Aguardando sua aprovação/);
    expect(proximoPasso(p, 'g1')).not.toContain('Maria Gestora');
    expect(quemEhAvisado(pedido({ status: 'comprado' }))).toContain('Aguardando a T.I. registrar o recebimento');
    const etapas = [
      pedido({ status: 'rascunho' }),
      pedido({ status: 'recusado' }),
      pedido({ status: 'em_cotacao' }),
      pedido({ status: 'em_cotacao', tipoPedido: 'outros' }),
      p,
      { ...p, cotacaoReaberta: true },
      pedido({ status: 'aprovado' }),
      pedido({ status: 'comprado' }),
      pedido({ status: 'comprado', tipoPedido: 'outros' }),
      pedido({ status: 'recebido' }),
      pedido({ status: 'cancelado' }),
    ];
    for (const etapa of etapas) expect(quemEhAvisado(etapa)).not.toMatch(/avisad/i);
  });
});
