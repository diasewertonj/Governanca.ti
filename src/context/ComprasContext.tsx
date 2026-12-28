/**
 * Fase 11 + seção 13 · Orçamento e pedidos de compra.
 * Fluxo: qualquer colaborador pede → T.I. cota (pedido "T.I.") → gestor de quem pediu
 * aprova (se houver) → Compras ou admin da T.I. aprova → Compras compra (NF) → T.I.
 * recebe (Compras recebe pedido "Outros"). T.I. e Compras leem tudo; os demais, pela
 * função pedidos_visiveis() (sem valores). Gravações esperam o banco e devolvem a
 * mensagem de erro ou null. Modo demonstração: dados de exemplo só em memória.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useApp } from './AppContext.tsx';
import { totalCompradoDoItem, totalFechadoDaLicenca } from '../utils/licencaPedido.ts';
import { custoDosItens } from '../utils/custoCompra.ts';
import { chamadoEncerrado } from '../utils/atendimento.ts';
import { useRecursos } from './RecursosContext.tsx';
import { isSupabaseConfigured } from '../services/supabase.ts';
import { mensagemDeErro, enviarAnexoPedidoDb, enviarAnexoConversaPedidoDb } from '../services/supabaseDb.ts';
import {
  corrigirNfPedidoDb,
  editarPedidoSolicitanteDb,
  registrarCotacaoConcluidaDb,
  enviarMensagemPedidoDb,
  excluirOrcamentoDb,
  fetchMensagensPedidoDb,
  fetchOrcamentosDb,
  fetchPedidosDb,
  fetchPedidosVisiveisDb,
  souGestorDb,
  mudarStatusPedidoDb,
  receberPedidoDb,
  registrarCompraDb,
  estornarCompraDb,
  salvarOrcamentosDb,
  salvarPedidoDb,
  solicitarCompraDb,
  lerDadosDoLinkDb,
  aprovarPedidoDb,
  fetchPessoasAprovacaoDb,
  type DadosDoLink,
  type DadosCompra,
  type DadosRecebimento,
} from '../services/comprasDb.ts';
import type { Employee, EventoPedido, FormaAprovacao, MensagemPedido, Orcamento, PedidoCompra, StatusPedido } from '../types/index.ts';
import { distribuirMensal, opcaoEscolhida, vezDoPedido } from '../utils/compras.ts';
import { patrimoniosDoItem } from '../utils/itemPedido.ts';
import { valorMoedaNoAjuste } from '../utils/licencaValores.ts';

export type AcaoPedido = 'enviar' | 'devolver' | 'aprovar' | 'recusar' | 'cancelar';

interface ComprasContextType {
  orcamentos: Orcamento[];
  pedidos: PedidoCompra[];
  /** Qualquer colaborador ativo pede compra (seção 13) */
  podePedirCompra: boolean;
  /** Seção 17 (decisão 10): tem equipe (vê os custos da própria área) */
  ehGestor: boolean;
  /** T.I. ou Compras: leem tudo, com valores */
  equipeCompras: boolean;
  mensagens: Record<string, MensagemPedido[]>;
  carregarMensagens: (pedidoId: string) => Promise<void>;
  enviarMensagem: (pedidoId: string, texto: string, interna: boolean, arquivo?: File) => Promise<string | null>;
  salvarOrcamentos: (linhas: Orcamento[]) => Promise<string | null>;
  excluirOrcamento: (id: string) => Promise<string | null>;
  salvarPedido: (p: PedidoCompra, enviar?: boolean) => Promise<{ item?: PedidoCompra; erro?: string }>;
  solicitarCompra: (p: PedidoCompra) => Promise<{ item?: PedidoCompra; erro?: string }>;
  mudarStatusPedido: (id: string, acao: AcaoPedido, motivo?: string) => Promise<string | null>;
  registrarCompra: (id: string, dados: DadosCompra) => Promise<string | null>;
  /** A3-06: desfaz a compra ainda sem recebimento; o pedido volta para Aprovado ou é cancelado */
  estornarCompra: (id: string, motivo: string, destino: 'aprovado' | 'cancelado') => Promise<string | null>;
  receberPedido: (id: string, dados: DadosRecebimento) => Promise<string | null>;
  anexarCotacao: (pedidoId: string, arquivo: File) => Promise<{ caminho?: string; erro?: string }>;
  recarregarCompras: () => Promise<void>;
  /** Seção 14: dados públicos do produto pelo link (função no servidor) */
  lerDadosDoLink: (url: string) => Promise<{ dados?: DadosDoLink; erro?: string }>;
  registrarAprovacao: (id: string, aprovadorId: string, forma: FormaAprovacao, obs?: string, escolhidas?: Record<string, string>) => Promise<string | null>;
  /** Quem pode constar como "Aprovado por" (T.I. e Compras) */
  pessoasAprovacao: { id: string; nome: string; cargo?: string }[];
  /** Achado 22/12 (23): quem pediu edita o pedido enquanto ninguém cotou */
  editarPedidoSolicitante: (p: PedidoCompra) => Promise<{ item?: PedidoCompra; erro?: string }>;
  /** Achado 22/12 (20): cotação concluída no histórico (data e quem) */
  concluirCotacao: (id: string) => Promise<string | null>;
  /** Achados 21/44: anexar ou corrigir a NF depois da compra */
  corrigirNf: (id: string, d: { numeroNf?: string; nfChave?: string; nfArquivo?: string }) => Promise<string | null>;
}

const ComprasContext = createContext<ComprasContextType | undefined>(undefined);
const novoId = (prefixo: string) => `${prefixo}-${crypto.randomUUID()}`;
const agoraIso = () => new Date().toISOString();
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Gestor de quem pede: ativo e diferente da própria pessoa (o banco faz igual) */
const gestorDe = (pessoas: Employee[], id?: string) => {
  const p = pessoas.find((e) => e.id === id);
  const g = pessoas.find((e) => e.id === p?.gestorId && e.status !== 'desligado');
  return g && g.id !== id ? g.id : undefined;
};

// -----------------------------------------------------------------------------
// Demonstração (ano corrente)
// -----------------------------------------------------------------------------
const ANO = new Date().getFullYear();
const DEMO_ORCAMENTOS: Orcamento[] = [
  { id: 'orc-1', ano: ANO, categoria: 'hardware', area: 'Tecnologia da Informação', valorAnual: 36000, meses: distribuirMensal(36000) },
  { id: 'orc-2', ano: ANO, categoria: 'software', area: '', valorAnual: 9000, meses: distribuirMensal(9000) },
  { id: 'orc-3', ano: ANO, categoria: 'telefonia', area: '', valorAnual: 1500, meses: distribuirMensal(1500) },
  { id: 'orc-4', ano: ANO - 1, categoria: 'hardware', area: 'Tecnologia da Informação', valorAnual: 30000, meses: distribuirMensal(30000) },
  { id: 'orc-5', ano: ANO - 1, categoria: 'software', area: '', valorAnual: 8000, meses: distribuirMensal(8000) },
];
const ev = (para: StatusPedido, dias: number, por: string, de?: StatusPedido, motivo?: string): EventoPedido => ({
  de,
  para,
  por,
  motivo,
  em: new Date(Date.now() - dias * 86400000).toISOString(),
});
const DEMO_PEDIDOS: PedidoCompra[] = [
  {
    id: 'ped-1',
    codigo: `PC-${ANO}-0001`,
    titulo: 'Notebook para nova analista de RH',
    justificativa: 'Admissão prevista para o próximo mês; não há notebook disponível no estoque.',
    categoria: 'hardware',
    area: 'Recursos Humanos',
    status: 'em_cotacao',
    tipoPedido: 'ti',
    solicitanteId: 'emp-2',
    necessarioEm: `${ANO}-12-15`,
    criadoEm: new Date(Date.now() - 3 * 86400000).toISOString(),
    itens: [{ id: 'pit-1', tipo: 'equipamento', descricao: 'Notebook 14" i5 16 GB', categoriaAtivo: 'hardware', quantidade: 1, valorUnitario: 5200, ordem: 1 }],
    cotacoes: [
      { id: 'cot-1', itemId: 'pit-1', fornecedorId: 'forn-1', link: 'https://www.dell.com/pt-br/shop/notebooks', marca: 'Dell', modelo: 'Latitude 3450', valor: 5190, prazoDias: 10, vencedora: true },
      { id: 'cot-2', itemId: 'pit-1', fornecedorId: 'forn-2', loja: 'Lenovo', link: 'https://www.lenovo.com/br/pt/', marca: 'Lenovo', modelo: 'ThinkPad E14', valor: 5480, prazoDias: 5, vencedora: false },
    ],
    eventos: [ev('em_cotacao', 4, 'emp-2')],
  },
  {
    id: 'ped-2',
    codigo: `PC-${ANO}-0002`,
    titulo: 'Monitores para o time de Engenharia',
    justificativa: 'Segunda tela para os desenvolvedores novos.',
    categoria: 'hardware',
    area: 'Tecnologia da Informação',
    status: 'aprovado',
    tipoPedido: 'ti',
    solicitanteId: 'emp-7',
    gestorId: 'emp-1',
    aprovadoGestorPor: 'emp-1',
    aprovadoGestorEm: new Date(Date.now() - 2 * 86400000).toISOString(),
    fornecedorId: 'forn-1',
    aprovadoPor: 'emp-7',
    aprovadorId: 'emp-1',
    aprovacaoForma: 'pessoalmente',
    aprovadoEm: new Date(Date.now() - 1 * 86400000).toISOString(),
    criadoEm: new Date(Date.now() - 6 * 86400000).toISOString(),
    itens: [{ id: 'pit-2', tipo: 'equipamento', descricao: 'Monitor 24" Full HD', categoriaAtivo: 'periferico', marca: 'Dell', modelo: 'P2422H', quantidade: 2, valorUnitario: 1100, ordem: 1 }],
    cotacoes: [{ id: 'cot-3', itemId: 'pit-2', fornecedorId: 'forn-1', marca: 'Dell', modelo: 'P2422H', valor: 1075, prazoDias: 7, vencedora: true }],
    eventos: [ev('rascunho', 6, 'emp-7'), ev('aguardando', 5, 'emp-7', 'rascunho'), ev('em_cotacao', 5, 'emp-7', 'rascunho'), ev('aprovado', 1, 'emp-7', 'em_cotacao', 'Aprovado por Carlos Eduardo Mendes (pessoalmente)')],
  },
  {
    id: 'ped-3',
    codigo: `PC-${ANO}-0003`,
    titulo: 'Mouses para o estoque',
    justificativa: 'Estoque abaixo do mínimo.',
    categoria: 'hardware',
    area: 'Tecnologia da Informação',
    status: 'rascunho',
    tipoPedido: 'ti',
    solicitanteId: 'emp-7',
    gestorId: 'emp-1',
    criadoEm: new Date(Date.now() - 1 * 86400000).toISOString(),
    itens: [{ id: 'pit-3', tipo: 'acessorio', descricao: 'Mouse USB Logitech M90', estoqueItemId: 'est-2', quantidade: 10, valorUnitario: 45, ordem: 1 }],
    cotacoes: [],
    eventos: [ev('rascunho', 1, 'emp-7')],
  },
  {
    id: 'ped-4',
    codigo: `PC-${ANO}-0004`,
    titulo: 'Headset para reuniões',
    justificativa: 'O atual parou de funcionar o microfone.',
    categoria: 'hardware',
    area: 'Engenharia de Software & Produto',
    status: 'em_cotacao',
    tipoPedido: 'ti',
    solicitanteId: 'emp-3',
    gestorId: 'emp-4',
    criadoEm: new Date(Date.now() - 2 * 86400000).toISOString(),
    itens: [{ id: 'pit-4', tipo: 'equipamento', descricao: 'Headset USB-C com cancelamento de ruído', categoriaAtivo: 'periferico', quantidade: 1, valorUnitario: 420, ordem: 1 }],
    cotacoes: [{ id: 'cot-4', itemId: 'pit-4', fornecedorId: 'forn-1', marca: 'Jabra', modelo: 'Evolve2 30', valor: 420, prazoDias: 5, vencedora: true }],
    eventos: [ev('em_cotacao', 2, 'emp-3')],
  },
  {
    id: 'ped-5',
    codigo: `PC-${ANO}-0005`,
    titulo: 'Dock USB-C para o notebook',
    justificativa: 'Ligar dois monitores na mesa.',
    categoria: 'hardware',
    area: 'Engenharia de Software & Produto',
    status: 'em_cotacao',
    tipoPedido: 'ti',
    solicitanteId: 'emp-3',
    gestorId: 'emp-4',
    criadoEm: new Date(Date.now() - 1 * 86400000).toISOString(),
    itens: [{ id: 'pit-5', tipo: 'equipamento', descricao: 'Dock USB-C', categoriaAtivo: 'periferico', quantidade: 1, ordem: 1, marca: 'Dell', modelo: 'WD19S', link: 'https://www.kabum.com.br/busca/dock-dell-wd19s', valorReferencia: 1350 }],
    cotacoes: [{ id: 'cot-5', itemId: 'pit-5', fornecedorId: '', loja: 'Amazon', link: 'https://www.amazon.com.br/s?k=dock+usb-c', marca: 'Baseus', modelo: 'Dock 11 em 1', valor: 420, vencedora: false, criadoPor: 'emp-3' }],
    eventos: [ev('em_cotacao', 1, 'emp-3')],
  },
  {
    id: 'ped-6',
    codigo: `PC-${ANO}-0006`,
    titulo: 'Cadeiras para a sala de reunião',
    justificativa: 'Sala nova do 14º andar.',
    categoria: 'outros',
    area: 'Recursos Humanos',
    status: 'em_cotacao',
    tipoPedido: 'outros',
    solicitanteId: 'emp-2',
    criadoEm: new Date(Date.now() - 1 * 86400000).toISOString(),
    itens: [{ id: 'pit-6', tipo: 'servico', descricao: 'Cadeira ergonômica', quantidade: 6, ordem: 1 }],
    cotacoes: [],
    eventos: [ev('em_cotacao', 1, 'emp-2')],
  },
];
const DEMO_MENSAGENS: Record<string, MensagemPedido[]> = {
  'ped-4': [
    { id: 'msg-1', pedidoId: 'ped-4', autorId: 'emp-3', texto: 'Pode ser sem fio?', interna: false, criadoEm: new Date(Date.now() - 2 * 86400000).toISOString() },
    { id: 'msg-2', pedidoId: 'ped-4', autorId: 'emp-7', texto: 'Cotamos com fio USB-C: o sem fio custa o dobro.', interna: false, criadoEm: new Date(Date.now() - 1 * 86400000).toISOString() },
    { id: 'msg-3', pedidoId: 'ped-4', autorId: 'emp-7', texto: 'Fornecedor 2 não tem em estoque.', interna: true, criadoEm: new Date(Date.now() - 1 * 86400000).toISOString() },
  ],
};

export const ComprasProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const app = useApp();
  const { currentRole, currentUser, employees, assets, licenses, fornecedores, departments } = app;
  const { estoque, movimentarEstoque, recarregarRecursos, salvarItemEstoque } = useRecursos();
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const isAdmin = currentRole === 'ti_admin';
  const isCompras = currentRole === 'compras';
  const equipe = isTI || isCompras;
  const demo = !isSupabaseConfigured;
  const eu = currentUser?.id;

  const [orcamentos, setOrcamentos] = useState<Orcamento[]>(demo ? DEMO_ORCAMENTOS : []);
  const [pedidosTodos, setPedidos] = useState<PedidoCompra[]>(demo ? DEMO_PEDIDOS : []);
  // Demonstração: os pedidos extras vêm do chunk da demo (import() sob demanda), fora do pacote de produção
  useEffect(() => {
    if (!demo) return;
    let vivo = true;
    void import('../data/demoExtra.ts').then((d) => {
      if (vivo) setPedidos((prev) => [...prev, ...d.DEMO_PEDIDOS_EXTRA]);
    });
    return () => {
      vivo = false;
    };
  }, [demo]);
  const [mensagens, setMensagens] = useState<Record<string, MensagemPedido[]>>(demo ? DEMO_MENSAGENS : {});
  const podePedirCompra = !!currentUser;
  // Produção: a função do banco (a RLS só mostra ao colaborador a própria linha); demonstração: a lista local
  const [gestorBanco, setGestorBanco] = useState<boolean | null>(null);
  useEffect(() => {
    if (demo || !eu) return;
    let vivo = true;
    souGestorDb().then((v) => {
      if (vivo) setGestorBanco(v);
    });
    return () => {
      vivo = false;
    };
  }, [demo, eu]);
  const ehGestor = useMemo(
    () => !!eu && (gestorBanco === true || employees.some((e) => e.gestorId === eu && e.id !== eu && e.status !== 'desligado') || pedidosTodos.some((p) => p.gestorId === eu)),
    [eu, employees, pedidosTodos, gestorBanco]
  );
  const [pessoasBanco, setPessoasBanco] = useState<{ id: string; nome: string; cargo?: string }[]>([]);
  // Demonstração e T.I.: o cadastro; Compras (produção): pela função do banco
  // Sem usuários externos e sem quem tem desligamento aberto
  const pessoasAprovacao = useMemo(() => {
    const fora = new Set<string>();
    for (const e of employees) if (e.tipoVinculo === 'externo') fora.add(e.id);
    for (const t of app.tickets) if (t.tipo === 'offboarding' && !chamadoEncerrado(t)) fora.add(t.colaboradorId || t.offboarding?.colaboradorId || '');
    const gestores = new Set(employees.filter((e) => e.gestorId && e.gestorId !== e.id && e.status !== 'desligado').map((e) => e.gestorId));
    // A função do banco já filtra quem pode aprovar; antes da migration ela
    // devolvia todo mundo, então aqui filtra de novo quando o cadastro é visível.
    const podeAprovar = (id: string) => {
      const e = employees.find((x) => x.id === id);
      return !employees.length || !e || e.role === 'ti_admin' || e.role === 'compras' || gestores.has(id);
    };
    const base = pessoasBanco.length
      ? pessoasBanco.filter((p) => podeAprovar(p.id))
      : employees
          .filter((e) => e.status !== 'desligado' && (e.role === 'ti_admin' || e.role === 'compras' || gestores.has(e.id)))
          .map((e) => ({ id: e.id, nome: e.nome, cargo: e.cargo }));
    return base.filter((p) => !fora.has(p.id));
  }, [pessoasBanco, employees, app.tickets]);
  useEffect(() => {
    if (demo || !equipe) return;
    let vivo = true;
    fetchPessoasAprovacaoDb().then((l) => {
      if (vivo && l) setPessoasBanco(l);
    });
    return () => {
      vivo = false;
    };
  }, [demo, equipe]);

  const nomeDe = useCallback((id?: string) => employees.find((e) => e.id === id)?.nome, [employees]);

  // Equipe vê tudo; os demais, o que o banco mostraria (sem valores)
  const pedidos = useMemo(() => {
    const comNomes = pedidosTodos.map((p) => ({
      ...p,
      solicitanteNome: p.solicitanteNome || nomeDe(p.solicitanteId),
      gestorNome: p.gestorNome || nomeDe(p.gestorId),
      destinoNome: p.destinoNome || nomeDe(p.colaboradorDestinoId),
    }));
    if (equipe || !demo) return comNomes;
    return comNomes
      .filter((p) => p.solicitanteId === eu || (!!eu && p.gestorId === eu) || (currentRole === 'rh' && p.status !== 'rascunho'))
      // Revisão 04/12: o gestor de quem pediu vê os valores para aprovar (como a função pedidos_visiveis)
      .map((p) => (!!eu && p.gestorId === eu ? { ...p, fornecedorId: undefined, semValores: false } : {
        ...p,
        semValores: true,
        // Opções de quem pediu (valor só para ele) e a escolhida
        cotacoes: p.cotacoes
          .filter((c) => c.itemId && (c.criadoPor === p.solicitanteId || c.vencedora))
          .map((c) => ({ ...c, valor: c.criadoPor === eu ? c.valor : 0, fornecedorId: '' })),
        fornecedorId: undefined,
        valorFinal: undefined,
        itens: p.itens.map((i) => ({ ...i, valorUnitario: undefined, valorReferencia: p.solicitanteId === eu ? i.valorReferencia : undefined })),
      }));
  }, [pedidosTodos, equipe, demo, currentRole, eu, nomeDe]);

  const buscar = useCallback(async () => {
    if (demo || !currentUser) return null;
    if (equipe) {
      const [o, p, nomes] = await Promise.all([fetchOrcamentosDb(), fetchPedidosDb(), fetchPedidosVisiveisDb()]);
      // Nomes de quem pediu e do gestor vêm da função (Compras não lê o cadastro de pessoas)
      const comNomes = p?.map((x) => {
        const n = nomes?.find((y) => y.id === x.id);
        return n ? { ...x, solicitanteNome: n.solicitanteNome, gestorNome: n.gestorNome, destinoNome: n.destinoNome, eventos: n.eventos.length ? n.eventos : x.eventos } : x;
      });
      return { o, p: comNomes || null };
    }
    // O gestor de quem pediu recebe os valores (função do banco): a ficha mostra preços e total
    const visiveis = await fetchPedidosVisiveisDb();
    return { o: null, p: visiveis?.map((x) => (x.gestorId && x.gestorId === currentUser.id ? { ...x, semValores: false } : x)) || null };
  }, [demo, equipe, currentUser]);

  const aplicar = useCallback((r: Awaited<ReturnType<typeof buscar>>) => {
    if (!r) return;
    if (r.o) setOrcamentos(r.o);
    if (r.p) setPedidos(r.p);
  }, []);

  const recarregarCompras = async () => aplicar(await buscar());

  useEffect(() => {
    let vivo = true;
    buscar().then((r) => {
      if (vivo) aplicar(r);
    });
    return () => {
      vivo = false;
    };
  }, [buscar, aplicar]);

  // Seção 27: orçamento do ano (alertas e impacto do pedido) saiu daqui — vem de useOrcamentoAtual (gestao/useGestao.ts),
  // a mesma conta do Acompanhamento e do Painel executivo

  const noBanco = async (op: () => Promise<unknown>): Promise<string | null> => {
    try {
      await op();
      return null;
    } catch (err) {
      console.error(err);
      return mensagemDeErro(err);
    }
  };

  // Demonstração: muda a situação e registra o histórico
  const mudarLocal = (id: string, para: StatusPedido, extra: Partial<PedidoCompra> = {}, motivo?: string, de?: StatusPedido) =>
    setPedidos((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, ...extra, status: para, atualizadoEm: agoraIso(), eventos: [...p.eventos, { de: de ?? p.status, para, motivo, por: eu, em: agoraIso() }] } : p
      )
    );

  // ---------------------------------------------------------------------------
  // Conversa
  // ---------------------------------------------------------------------------
  const carregarMensagens: ComprasContextType['carregarMensagens'] = async (pedidoId) => {
    if (demo) return;
    const lista = await fetchMensagensPedidoDb(pedidoId);
    if (lista) setMensagens((prev) => ({ ...prev, [pedidoId]: lista }));
  };

  const enviarMensagem: ComprasContextType['enviarMensagem'] = async (pedidoId, texto, interna, arquivo) => {
    if (!texto.trim()) return 'Escreva a mensagem.';
    if (interna && !equipe) return 'Só T.I. e Compras escrevem nota interna.';
    let anexoCaminho: string | undefined;
    if (arquivo) {
      // Achado 43: quem vê o pedido também anexa (pasta própria da conversa; o banco confere)
      try {
        anexoCaminho = equipe ? await enviarAnexoPedidoDb(pedidoId, arquivo) : await enviarAnexoConversaPedidoDb(pedidoId, arquivo);
      } catch (err) {
        return mensagemDeErro(err);
      }
    }
    const m: MensagemPedido = { id: novoId('pmsg'), pedidoId, autorId: eu, texto: texto.trim(), interna, anexoCaminho, criadoEm: agoraIso() };
    const erro = await noBanco(() => enviarMensagemPedidoDb(m));
    if (erro) return erro;
    setMensagens((prev) => ({ ...prev, [pedidoId]: [...(prev[pedidoId] || []), m] }));
    return null;
  };

  // ---------------------------------------------------------------------------
  // Orçamento
  // ---------------------------------------------------------------------------
  const salvarOrcamentos: ComprasContextType['salvarOrcamentos'] = async (linhas) => {
    if (!isAdmin) return 'Só o administrador edita o orçamento.';
    const chaves = new Set<string>();
    for (const l of linhas) {
      const chave = `${l.ano}|${l.categoria}|${l.area.trim().toLowerCase()}`;
      if (chaves.has(chave)) return 'Há duas linhas com a mesma categoria e setor no mesmo ano.';
      chaves.add(chave);
      if (l.meses.some((v) => !(v >= 0))) return 'Os valores mensais não podem ser negativos.';
    }
    const erro = await noBanco(() => salvarOrcamentosDb(linhas));
    if (erro) return erro;
    setOrcamentos((prev) => {
      const ids = new Set(linhas.map((l) => l.id));
      return [...prev.filter((o) => !ids.has(o.id)), ...linhas.map((l) => ({ ...l, area: l.area.trim(), valorAnual: l.meses.reduce((s, v) => s + v, 0) }))];
    });
    return null;
  };

  const excluirOrcamento: ComprasContextType['excluirOrcamento'] = async (id) => {
    if (!isAdmin) return 'Só o administrador edita o orçamento.';
    const erro = await noBanco(() => excluirOrcamentoDb(id));
    if (erro) return erro;
    setOrcamentos((prev) => prev.filter((o) => o.id !== id));
    return null;
  };

  // ---------------------------------------------------------------------------
  // Pedidos
  // ---------------------------------------------------------------------------
  const validarPedido = (p: PedidoCompra): string | null => {
    if (p.titulo.trim().length < 3) return 'Diga o que precisa ser comprado.';
    if (p.itens.length === 0) return 'Inclua pelo menos um item.';
    for (const i of p.itens) {
      if (!i.descricao.trim()) return 'Preencha a descrição de cada item.';
      if (!Number.isInteger(i.quantidade) || i.quantidade < 1) return `Quantidade inválida em "${i.descricao}".`;
    }
    // Seção 14: opções por item (até 10, nenhuma obrigatória); cada uma com loja, fornecedor ou link (regra do banco)
    for (const i of p.itens) {
      const ops = p.cotacoes.filter((c) => c.itemId === i.id);
      if (ops.length > 10) return `"${i.descricao}" tem mais de 10 opções.`;
      if (ops.filter((c) => c.vencedora).length > 1) return `Só uma opção pode ser a escolhida em "${i.descricao}".`;
    }
    if (p.cotacoes.some((c) => !c.fornecedorId && !(c.loja || '').trim() && !(c.link || '').trim()))
      return 'Em cada opção, informe a loja, o fornecedor ou o link.';
    if (p.cotacoes.some((c) => c.link && !/^https?:\/\//i.test(c.link.trim()))) return 'O link da opção precisa começar com https://';
    if (p.itens.some((i) => i.link && !/^https?:\/\//i.test(i.link.trim()))) return 'O link do produto precisa começar com https://';
    const gerais = p.cotacoes.filter((c) => !c.itemId);
    if (gerais.length > 3) return 'Cada pedido tem no máximo 3 cotações do pedido inteiro.';
    if (gerais.filter((c) => c.vencedora).length > 1) return 'Só uma cotação pode ser a vencedora.';
    return null;
  };

  const salvarPedido: ComprasContextType['salvarPedido'] = async (dados, enviar) => {
    if (!equipe) return { erro: 'Só a T.I. ou Compras editam o pedido. Use "Novo pedido de compra".' };
    const invalido = validarPedido(dados);
    if (invalido) return { erro: invalido };
    const existente = pedidosTodos.find((p) => p.id === dados.id);
    const novo = !existente;
    let item: PedidoCompra = {
      ...dados,
      itens: dados.itens.map((i, n) => ({ ...i, ordem: n + 1 })),
      status: existente?.status || 'rascunho',
      codigo: existente?.codigo || `PC-${ANO}-${String(pedidosTodos.length + 1).padStart(4, '0')}`,
      solicitanteId: existente?.solicitanteId || eu,
      gestorId: existente ? existente.gestorId : gestorDe(employees, eu),
      criadoEm: existente?.criadoEm || agoraIso(),
      eventos: existente?.eventos || [{ para: 'rascunho', por: eu, em: agoraIso() }],
    };
    let codigo: string | undefined;
    const erro = await noBanco(async () => {
      codigo = await salvarPedidoDb(item, novo);
    });
    if (erro) return { erro };
    if (codigo) item = { ...item, codigo };
    setPedidos((prev) => (novo ? [item, ...prev] : prev.map((p) => (p.id === item.id ? item : p))));
    if (enviar && ['rascunho', 'recusado'].includes(item.status)) {
      const e2 = await mudar(item, 'enviar');
      if (e2) return { item, erro: `Pedido salvo, mas não foi enviado: ${e2}` };
    } else if (!demo) {
      void recarregarCompras();
    }
    return { item };
  };

  const solicitarCompra: ComprasContextType['solicitarCompra'] = async (dados) => {
    if (!podePedirCompra) return { erro: 'Entre com o seu login para pedir compras.' };
    if ((dados.justificativa || '').trim().length < 5) return { erro: 'Explique para que é a compra.' };
    const invalido = validarPedido({ ...dados, semValores: true });
    if (invalido) return { erro: invalido };
    let id: string | undefined;
    const erro = await noBanco(async () => {
      id = await solicitarCompraDb(dados);
    });
    if (erro) return { erro };
    // Seção 15: todo pedido novo vai para a cotação (o banco faz igual)
    const status: StatusPedido = 'em_cotacao';
    const item: PedidoCompra = {
      ...dados,
      id: id || dados.id,
      codigo: `PC-${ANO}-${String(pedidosTodos.length + 1).padStart(4, '0')}`,
      status,
      solicitanteId: eu,
      gestorId: gestorDe(employees, eu),
      criadoEm: agoraIso(),
      itens: dados.itens.map((i, n) => ({ ...i, ordem: n + 1, valorUnitario: undefined, tipo: dados.tipoPedido === 'outros' ? 'servico' : i.tipo })),
      // Seção 16: o link que a pessoa indicou vira a 1ª opção do item
      cotacoes: [
        ...dados.itens
          .filter((i) => i.link)
          .map((i) => ({ id: novoId('cot'), itemId: i.id, fornecedorId: '', link: i.link, loja: (/^https?:\/\/(?:www\.)?([^/:]+)/.exec(i.link || '') || [])[1], marca: i.marca, modelo: i.modelo, valor: i.valorReferencia || 0, observacoes: 'Sugestão de quem pediu', vencedora: false, criadoPor: eu })),
        ...dados.cotacoes.filter((c) => c.itemId).map((c) => ({ ...c, fornecedorId: '', vencedora: false, criadoPor: eu })),
      ],
      eventos: [{ para: status, por: eu, em: agoraIso() }],
    };
    if (demo) {
      setPedidos((prev) => [item, ...prev]);
      return { item };
    }
    // Produção: vale o que o banco devolveu (código, situação, gestor)
    const r = await buscar();
    aplicar(r);
    return { item: r?.p?.find((x) => x.id === id) || item };
  };

  const mudarStatusPedido: ComprasContextType['mudarStatusPedido'] = async (id, acao, motivo) => {
    const p = pedidosTodos.find((x) => x.id === id);
    if (!p) return 'Pedido não encontrado.';
    return mudar(p, acao, motivo);
  };

  // Mesmas regras da função mudar_status_pedido do banco (aqui só para avisar antes)
  async function mudar(p: PedidoCompra, acao: AcaoPedido, motivo?: string): Promise<string | null> {
    const precisaMotivo = acao === 'cancelar' || acao === 'devolver' || acao === 'recusar';
    if (precisaMotivo && (motivo || '').trim().length < 5) return 'Explique o motivo.';
    if (acao === 'aprovar') return 'Use "Registrar aprovação" (com quem aprovou) ou "Devolver".';
    // Achado 22/12: o gestor de quem pediu devolve ou recusa o pedido que aguarda a aprovação dele
    const gestorNaAprovacao = !!eu && p.gestorId === eu && p.solicitanteId !== eu && vezDoPedido(p) === 'aprovacao';
    if (acao === 'recusar' && !((gestorNaAprovacao || ((isCompras || isAdmin) && p.solicitanteId !== eu)) && vezDoPedido(p) === 'aprovacao'))
      return 'Só o gestor de quem pediu, Compras ou o administrador da T.I. recusam o pedido que aguarda aprovação.';
    if (acao === 'devolver' && !gestorNaAprovacao && !(equipe && ['em_cotacao', 'aguardando', 'aprovado'].includes(p.status))) return 'Só a T.I. ou Compras devolvem um pedido em cotação ou aprovado.';
    if (acao === 'devolver' && p.status === 'aprovado' && !(isCompras || isAdmin)) return 'Só Compras ou o administrador da T.I. devolvem um pedido aprovado.';
    if (acao === 'enviar' && !['rascunho', 'recusado'].includes(p.status)) return 'Só um rascunho ou um pedido devolvido vai para cotação.';
    const erro = await noBanco(() => mudarStatusPedidoDb(p.id, acao, motivo));
    if (erro) return erro;
    if (!demo) {
      await recarregarCompras();
      return null;
    }
    const limpaAprov = { aprovadoPor: undefined, aprovadoEm: undefined, aprovadorId: undefined, aprovacaoForma: undefined, aprovacaoObs: undefined, aprovadoGestorPor: undefined, aprovadoGestorEm: undefined };
    if (acao === 'enviar') mudarLocal(p.id, 'em_cotacao', { motivo: undefined, cotacaoReaberta: false, ...limpaAprov });
    else if (acao === 'devolver') {
      const pronta = p.itens.length > 0 && p.itens.every((i) => p.cotacoes.some((c) => c.itemId === i.id));
      const reabre = p.status === 'aprovado' || pronta;
      mudarLocal(p.id, reabre ? 'em_cotacao' : 'recusado', { motivo: motivo?.trim(), cotacaoReaberta: reabre, ...(reabre ? limpaAprov : {}) }, motivo?.trim());
    }
    else {
      const texto = acao === 'recusar' ? `Recusado na aprovação: ${motivo?.trim()}` : motivo?.trim();
      mudarLocal(p.id, 'cancelado', { motivo: texto }, texto);
    }
    return null;
  }

  // Achado 22/12 (23): quem pediu edita enquanto ninguém cotou (o banco confere a regra)
  const editarPedidoSolicitante: ComprasContextType['editarPedidoSolicitante'] = async (dados) => {
    const p = pedidosTodos.find((x) => x.id === dados.id);
    if (!p) return { erro: 'Pedido não encontrado.' };
    if (!eu || p.solicitanteId !== eu) return { erro: 'Só quem pediu edita o pedido por aqui.' };
    if ((dados.justificativa || '').trim().length < 5) return { erro: 'Explique para que é a compra.' };
    const invalido = validarPedido({ ...dados, semValores: true });
    if (invalido) return { erro: invalido };
    const item: PedidoCompra = { ...p, titulo: dados.titulo.trim(), justificativa: dados.justificativa?.trim(), area: dados.area, necessarioEm: dados.necessarioEm, itens: dados.itens.map((i, n) => ({ ...i, ordem: n + 1 })) };
    const erro = await noBanco(() => editarPedidoSolicitanteDb(item));
    if (erro) return { erro };
    if (demo) setPedidos((prev) => prev.map((x) => (x.id === item.id ? item : x)));
    else await recarregarCompras();
    return { item };
  };

  // Achado 22/12 (20): a cotação concluída entra no histórico (data e quem)
  const concluirCotacao: ComprasContextType['concluirCotacao'] = async (id) => {
    const erro = await noBanco(() => registrarCotacaoConcluidaDb(id));
    if (erro) return erro;
    if (demo) setPedidos((prev) => prev.map((p) => (p.id === id ? { ...p, eventos: [...p.eventos, { de: p.status, para: p.status, campo: 'cotacao', motivo: 'Cotação concluída e enviada para aprovação', por: eu, em: agoraIso() }] } : p)));
    else await recarregarCompras();
    return null;
  };

  // Achados 21/44: anexar ou corrigir a NF depois da compra (Compras ou admin da T.I.)
  const corrigirNf: ComprasContextType['corrigirNf'] = async (id, d) => {
    if (!(isCompras || isAdmin)) return 'Só Compras (ou o administrador da T.I.) anexa ou corrige a NF.';
    const chave = (d.nfChave || '').replace(/\D/g, '');
    if (chave && chave.length !== 44) return 'A chave da NF-e tem 44 dígitos.';
    if (!d.numeroNf?.trim() && !chave && !d.nfArquivo) return 'Informe o número, a chave ou o arquivo da NF.';
    const erro = await noBanco(() => corrigirNfPedidoDb(id, { numeroNf: d.numeroNf?.trim(), nfChave: chave, nfArquivo: d.nfArquivo }));
    if (erro) return erro;
    if (demo)
      setPedidos((prev) =>
        prev.map((p) => (p.id === id ? { ...p, numeroNf: d.numeroNf?.trim() || p.numeroNf, nfChave: chave || p.nfChave, nfArquivo: d.nfArquivo || p.nfArquivo } : p))
      );
    else await recarregarCompras();
    return null;
  };

  // Seção 15: aprovação registrada — T.I./Compras registram quem aprovou; o gestor de quem pediu aprova ele mesmo
  const registrarAprovacao: ComprasContextType['registrarAprovacao'] = async (id, aprovadorId, forma, obs, escolhidas) => {
    const p = pedidosTodos.find((x) => x.id === id);
    if (!p) return 'Pedido não encontrado.';
    if (!(isCompras || isAdmin) && !(eu && p.gestorId === eu && aprovadorId === eu)) return 'Só Compras, o administrador da T.I. ou o gestor de quem pediu registram a aprovação.';
    if (eu && eu === p.solicitanteId) return 'Quem pediu não pode registrar a aprovação do próprio pedido.';
    if (!['em_cotacao', 'aguardando'].includes(p.status)) return 'Este pedido não está aguardando aprovação.';
    // Mesma regra de aprovar_pedido: devolvido para ajuste só é aprovado depois de quem cota salvar de novo
    if (p.cotacaoReaberta)
      return `O pedido foi devolvido para ajuste da cotação: ${p.tipoPedido === 'outros' ? 'Compras' : 'a T.I.'} precisa salvar a cotação de novo antes da aprovação.`;
    if (!aprovadorId) return 'Escolha quem aprovou.';
    if (aprovadorId === p.solicitanteId) return 'Quem pediu não pode aprovar o próprio pedido.';
    // Seção 16: recomendar uma opção é opcional (sem recomendação, Compras escolhe na compra)
    const erro = await noBanco(() => aprovarPedidoDb(id, aprovadorId, forma, obs, escolhidas));
    if (erro) return erro;
    if (!demo) {
      await recarregarCompras();
      return null;
    }
    // Troca de opção na aprovação (demo): vale a escolhida agora
    const cotacoes = p.cotacoes.map((c) =>
      c.itemId && escolhidas?.[c.itemId] ? { ...c, vencedora: c.id === escolhidas[c.itemId] } : c
    );
    const pEscolhido = { ...p, cotacoes };
    // A opção escolhida de cada item define o produto (como no banco)
    const itens = p.itens.map((i) => {
      const o = opcaoEscolhida(pEscolhido, i.id);
      return o ? { ...i, marca: o.marca || i.marca, modelo: o.modelo || i.modelo, link: o.link || i.link, imagemUrl: o.imagemUrl || i.imagemUrl, valorUnitario: o.valor > 0 ? o.valor : i.valorUnitario } : i;
    });
    const forn = cotacoes.find((c) => c.vencedora && !c.itemId)?.fornecedorId || cotacoes.find((c) => c.vencedora && c.fornecedorId)?.fornecedorId;
    const nome = employees.find((e) => e.id === aprovadorId)?.nome || 'liderança';
    mudarLocal(
      id,
      'aprovado',
      { itens, cotacoes, cotacaoReaberta: false, aprovadoPor: eu, aprovadoEm: agoraIso(), aprovadorId, aprovadorNome: nome, aprovacaoForma: forma, aprovacaoObs: obs?.trim() || undefined, motivo: undefined, fornecedorId: forn || p.fornecedorId },
      `Aprovado por ${nome} (${forma})${obs?.trim() ? ` — ${obs.trim()}` : ''}`
    );
    return null;
  };
  const registrarCompra: ComprasContextType['registrarCompra'] = async (id, d) => {
    if (!(isCompras || isAdmin)) return 'Só Compras (ou o administrador da T.I.) registra a compra.';
    const p = pedidosTodos.find((x) => x.id === id);
    if (!p || p.status !== 'aprovado') return 'Só um pedido aprovado pode ser registrado como comprado.';
    if (!d.fornecedorId && !(d.loja || '').trim()) return 'Informe o fornecedor ou a loja da compra.';
    if (!d.dataCompra || !d.vencimento) return 'Informe a data da compra e o vencimento.';
    if (d.dataCompra > hoje()) return 'A data da compra não pode ser futura.';
    if (d.vencimento < d.dataCompra) return 'O vencimento não pode ser antes da data da compra.';
    const sugeridos = p.cotacoes.filter((c) => c.vencedora && c.fornecedorId).map((c) => c.fornecedorId);
    const trocou = sugeridos.length > 0 && !sugeridos.includes(d.fornecedorId);
    if (trocou && (d.motivoTroca || '').trim().length < 5) return 'Explique por que a compra foi feita em outro fornecedor.';
    if (d.nfChave && !/^\d{44}$/.test(d.nfChave)) return 'A chave da NF-e tem 44 dígitos.';
    const valores = new Map(d.itens.map((i) => [i.id, i.valorUnitario]));
    const totais = new Map(d.itens.map((i) => [i.id, i.valorTotal]));
    const itens = p.itens.map((i) => ({ ...i, valorUnitario: valores.get(i.id) ?? i.valorUnitario, valorTotalPago: totais.get(i.id), valorUnitarioAntesCompra: i.valorUnitario ?? 0 }));
    const subtotal = Math.round(itens.reduce((s, i) => s + totalCompradoDoItem(i, i.valorUnitario), 0) * 100) / 100;
    const frete = d.frete || 0;
    const desconto = d.desconto || 0;
    const parcelas = Math.max(1, Math.floor(d.parcelas || 1));
    if (frete < 0 || desconto < 0) return 'Frete e desconto não podem ser negativos.';
    if (desconto > subtotal + frete) return 'O desconto não pode ser maior que o subtotal mais o frete.';
    const total = Math.round((subtotal + frete - desconto) * 100) / 100;
    if (itens.some((i) => !((i.valorUnitario || 0) > 0))) return 'Informe o valor pago de cada item (maior que zero).';
    if (!(total > 0)) return 'Informe o valor pago de cada item.';
    const erro = await noBanco(() => registrarCompraDb(id, d));
    if (erro) return erro;
    if (demo) {
      const valorParcela = Math.floor((total / parcelas) * 100) / 100;
      let f: ReturnType<typeof app.lancarFatura> | undefined;
      for (let n = 0; n < parcelas; n++) {
        const venc = new Date(`${d.vencimento}T12:00:00`);
        venc.setMonth(venc.getMonth() + n);
        const lancada = app.lancarFatura({
          pedidoId: id,
          competencia: `${d.dataCompra.slice(0, 7)}-01`,
          valor: n === parcelas - 1 ? Math.round((total - valorParcela * (parcelas - 1)) * 100) / 100 : valorParcela,
          vencimento: venc.toISOString().slice(0, 10),
          status: 'a_pagar',
          numeroDocumento: d.numeroNf,
          formaPagamento: d.formaPagamento,
          observacoes: `Pedido de compra ${p.codigo}${parcelas > 1 ? ` · parcela ${n + 1}/${parcelas}` : ''}`,
        });
        if (!f) f = lancada;
      }
      f = f!;
      if (d.nfArquivo) app.alterarFatura(f.id, { arquivoCaminho: d.nfArquivo });
      mudarLocal(id, 'comprado', {
        itens,
        valorFinal: total,
        faturaId: f.id,
        fornecedorAntesCompra: p.fornecedorId || '',
        fornecedorId: d.fornecedorId || undefined,
        lojaCompra: d.loja?.trim() || undefined,
        linkCompra: d.link?.trim() || undefined,
        numeroNf: d.numeroNf,
        nfChave: d.nfChave,
        nfArquivo: d.nfArquivo,
        fornecedorTrocaMotivo: trocou ? d.motivoTroca : undefined,
        dataCompra: d.dataCompra,
        vencimento: d.vencimento,
        formaPagamento: d.formaPagamento,
        compraFrete: frete || undefined,
        compraDesconto: desconto || undefined,
        compraParcelas: parcelas > 1 ? parcelas : undefined,
      });
    } else {
      await Promise.all([recarregarCompras(), app.refreshSupabaseData()]);
    }
    return null;
  };

  const estornarCompra: ComprasContextType['estornarCompra'] = async (id, motivo, destino) => {
    if (!(isCompras || isAdmin)) return 'Só Compras (ou o administrador da T.I.) desfaz a compra.';
    const p = pedidosTodos.find((x) => x.id === id);
    if (!p || p.status !== 'comprado' || p.recebidoEm || p.itens.some((i) => (i.quantidadeRecebida ?? 0) > 0)) return 'Só uma compra registrada e ainda não recebida pode ser desfeita.';
    if (motivo.trim().length < 5) return 'Explique por que a compra está sendo desfeita.';
    const erro = await noBanco(() => estornarCompraDb(id, motivo.trim(), destino));
    if (erro) return erro;
    if (!demo) {
      await Promise.all([recarregarCompras(), app.refreshSupabaseData()]);
      return null;
    }
    app.faturas.filter((f) => f.pedidoId === id && f.status === 'a_pagar').forEach((f) => app.alterarFatura(f.id, { status: 'cancelada' }));
    mudarLocal(
      id,
      destino,
      {
        itens: p.itens.map((i) => ({
          ...i,
          valorUnitario: i.valorUnitarioAntesCompra == null ? i.valorUnitario : i.valorUnitarioAntesCompra || undefined,
          valorUnitarioAntesCompra: undefined,
          valorTotalPago: undefined,
        })),
        motivo: destino === 'cancelado' ? motivo.trim() : undefined,
        fornecedorId: p.fornecedorAntesCompra == null ? p.fornecedorId : p.fornecedorAntesCompra || undefined,
        fornecedorAntesCompra: undefined,
        valorFinal: undefined,
        faturaId: undefined,
        lojaCompra: undefined,
        linkCompra: undefined,
        numeroNf: undefined,
        nfChave: undefined,
        nfArquivo: undefined,
        fornecedorTrocaMotivo: undefined,
        dataCompra: undefined,
        vencimento: undefined,
        formaPagamento: undefined,
        compraFrete: undefined,
        compraDesconto: undefined,
        compraParcelas: undefined,
      },
      `Compra desfeita: ${motivo.trim()}`
    );
    return null;
  };

  const receberPedido: ComprasContextType['receberPedido'] = async (id, d) => {
    const p = pedidosTodos.find((x) => x.id === id);
    if (!p || p.status !== 'comprado') return 'Só um pedido comprado pode ser recebido.';
    if (!(isTI || (isCompras && p.tipoPedido === 'outros'))) return 'Só a T.I. registra o recebimento.';
    // Recebimento parcial: a quantidade desta entrega por item (sem informar, tudo o que falta)
    const entregaDe = (i: PedidoCompra['itens'][number]) =>
      d.itensRecebimento?.find((x) => x.itemId === i.id)?.quantidade ?? i.quantidade - (i.quantidadeRecebida ?? 0);
    for (const i of p.itens) {
      const q = entregaDe(i);
      if (!Number.isInteger(q) || q < 0 || q > i.quantidade - (i.quantidadeRecebida ?? 0))
        return `Quantidade recebida inválida em "${i.descricao}" (faltam ${i.quantidade - (i.quantidadeRecebida ?? 0)}).`;
    }
    if (p.itens.every((i) => entregaDe(i) === 0) && !d.itensRecebimento?.some((x) => x.divergencia))
      return 'Informe ao menos uma unidade recebida ou registre a divergência.';
    for (const i of p.itens.filter((x) => x.tipo === 'equipamento')) {
      const doItem = d.ativos.filter((a) => a.itemId === i.id);
      const pecasPorUnidade = i.quantidade ? patrimoniosDoItem(i) / i.quantidade : 1;
      if (doItem.length !== entregaDe(i) * pecasPorUnidade || doItem.some((a) => !a.tag.trim()))
        return `Informe o patrimônio de cada unidade recebida de "${i.descricao}".`;
    }
    const tags = d.ativos.map((a) => a.tag.trim().toLowerCase());
    if (new Set(tags).size !== tags.length) return 'Há patrimônios repetidos no recebimento.';
    const repetida = assets.find((a) => tags.includes(a.tag.trim().toLowerCase()));
    if (repetida) return `O patrimônio ${repetida.tag} já está em uso.`;
    const erro = await noBanco(() => receberPedidoDb(id, d));
    if (erro) return erro;
    if (demo) {
      const forn = fornecedores.find((f) => f.id === p.fornecedorId)?.nome || '';
      for (const i of p.itens) {
        if (i.tipo === 'equipamento') {
          d.ativos
            .filter((a) => a.itemId === i.id)
            .forEach((a, n) =>
              app.addAsset({
                tag: a.tag.trim(),
                nome: a.nome || i.descricao,
                customFields: { ...(a.customFields || {}), ...(a.tipoEquipamento ? { tipoEquipamento: a.tipoEquipamento } : {}) },
                sistemaOperacional: a.sistemaOperacional || undefined,
                categoria: i.categoriaAtivo || 'hardware',
                marca: a.marca?.trim() || i.marca || 'A definir',
                modelo: a.modelo?.trim() || i.modelo || 'A definir',
                serialNumber: a.serial?.trim() || (i.categoriaAtivo === 'periferico' ? '' : `A-PREENCHER-${p.codigo}-${i.ordem}-${n + 1}`),
                // Entregue ao colaborador: o local é o setor dele (não o estoque)
                localizacaoFisica: a.colaboradorId
                  ? departments.find((dep) => dep.id === employees.find((e) => e.id === a.colaboradorId)?.setorId)?.nome ||
                    employees.find((e) => e.id === a.colaboradorId)?.nome ||
                    d.localizacao ||
                    'Estoque de T.I.'
                  : d.localizacao || 'Estoque de T.I.',
                status: a.colaboradorId ? 'em_uso' : 'disponivel',
                custodianteId: a.colaboradorId || undefined,
                dataEntregaAtual: a.colaboradorId ? d.dataRecebimento || hoje() : undefined,
                fiscal: {
                  numeroNF: d.numeroNf || p.numeroNf || '',
                  chaveAcesso44: d.nfChave || p.nfChave || '',
                  valorCompra: a.valorCompra ?? i.valorUnitario ?? 0,
                  fornecedor: d.fornecedor || forn,
                  dataAquisicao: d.dataCompra || p.dataCompra || hoje(),
                  dataGarantia: a.dataGarantia || '',
                },
                fornecedorId: p.fornecedorId,
                pedidoId: p.id,
                observacoes: [i.especificacao && `Especificação do pedido: ${i.especificacao}`, i.link && `Produto: ${i.link}`].filter(Boolean).join('\n') || undefined,
                historicoCustodia: a.colaboradorId
                  ? [{ id: novoId('cus'), colaboradorId: a.colaboradorId, colaboradorNome: employees.find((e) => e.id === a.colaboradorId)?.nome || '', dataEntrega: d.dataRecebimento || hoje() }]
                  : [],
                historicoManutencao: [],
              })
            );
        } else if (i.tipo === 'acessorio' && !i.estoqueItemId && d.criarEstoque?.includes(i.id)) {
          // Seção 14: cria o acessório no estoque com a quantidade recebida
          await salvarItemEstoque({ nome: i.descricao, tipo: 'outro', marca: i.marca, modelo: i.modelo, minimo: 0, localizacao: d.localizacao, valorUnitario: i.valorUnitario == null ? undefined : custoDosItens(p)[i.id] / i.quantidade, fornecedorId: p.fornecedorId, ativo: true, quantidadeInicial: entregaDe(i) })
        } else if (i.tipo === 'acessorio' && i.estoqueItemId && estoque.some((e) => e.id === i.estoqueItemId)) {
          await movimentarEstoque({ itemId: i.estoqueItemId, tipo: 'entrada', quantidade: entregaDe(i), motivo: `Recebido do pedido ${p.codigo}` });
        } else if (i.tipo === 'licenca' && i.licencaId) {
          // 23/12: assentos e valor (por assento: automático; fechado: o informado), como no banco
          const l = licenses.find((x) => x.id === i.licencaId);
          const dl = d.licencas?.find((x) => x.itemId === i.id);
          if (l) {
            const assentosTotais = l.assentosTotais + entregaDe(i);
            const porAssento = l.pagamento?.precoPorAssento && l.pagamento.valorAssento != null;
            // Outra moeda por assento: o valor na moeda acompanha os assentos (gatilho de 20270148)
            const valorMoeda = valorMoedaNoAjuste(l.pagamento, l.assentosTotais, assentosTotais);
            app.updateLicense(l.id, {
              assentosTotais,
              ...(valorMoeda !== undefined ? { pagamento: { ...l.pagamento, valorMoeda } } : {}),
              valorMensal: porAssento ? (totalFechadoDaLicenca(p.id, i, l, entregaDe(i)) ?? Math.round(l.pagamento!.valorAssento! * assentosTotais * 100) / 100) : (dl?.valorTotal ?? l.valorMensal),
            });
          }
        } else if (i.tipo === 'licenca' && entregaDe(i) > 0) {
          const dl = d.licencas?.find((x) => x.itemId === i.id);
          const unico = dl?.cobranca === 'unico';
          app.addLicense({
            nome: i.descricao,
            fornecedor: fornecedores.find((f) => f.id === p.fornecedorId)?.nome || p.lojaCompra || '',
            fornecedorId: p.fornecedorId,
            chaveContrato: '',
            assentosTotais: entregaDe(i),
            colaboradoresIds: dl?.atribuir ? [dl.atribuir] : [],
            dataRenovacao: unico ? '' : dl?.renovacao || '',
            valorMensal: unico ? 0 : dl?.valorTotal || 0,
            tipoCobranca: dl?.cobranca === 'anual' ? 'anual' : 'mensal',
            formaCobranca: unico ? 'sem_custo' : 'propria',
            categoriaDespesa: 'software',
            observacoes: `Comprada no pedido ${p.codigo}`,
          });
        }
      }
      const itensAtualizados = p.itens.map((i) => ({
        ...i,
        quantidadeRecebida: (i.quantidadeRecebida ?? 0) + entregaDe(i),
        divergencia: d.itensRecebimento?.find((x) => x.itemId === i.id)?.divergencia || i.divergencia,
      }));
      const completo = itensAtualizados.every((i) => (i.quantidadeRecebida ?? 0) >= i.quantidade);
      mudarLocal(id, completo ? 'recebido' : 'comprado', {
        itens: itensAtualizados,
        recebimentoObs: d.observacao || p.recebimentoObs,
        recebimentoAnexo: d.anexo || p.recebimentoAnexo,
        recebidoPor: eu,
        recebidoEm: agoraIso(),
        ...(d.numeroNf ? { numeroNf: d.numeroNf } : {}),
        ...(d.nfChave ? { nfChave: d.nfChave } : {}),
        ...(d.dataCompra ? { dataCompra: d.dataCompra } : {}),
      });
    } else {
      await Promise.all([recarregarCompras(), app.refreshSupabaseData(), recarregarRecursos()]);
    }
    // 23/12: o valor da licença já é atualizado no recebimento (antes ficava um lembrete para ajustar à mão)
    return null;
  };

  const anexarCotacao: ComprasContextType['anexarCotacao'] = async (pedidoId, arquivo) => {
    try {
      return { caminho: await enviarAnexoPedidoDb(pedidoId, arquivo) };
    } catch (err) {
      return { erro: mensagemDeErro(err) };
    }
  };

  // 09/12: o Inventário físico (conferência por local) saiu; no lugar entrou o Imobilizado
  return (
    <ComprasContext.Provider
      value={{
        orcamentos,
        pedidos,
        podePedirCompra,
        ehGestor,
        equipeCompras: equipe,
        mensagens,
        carregarMensagens,
        enviarMensagem,
        salvarOrcamentos,
        excluirOrcamento,
        salvarPedido,
        solicitarCompra,
        mudarStatusPedido,
        registrarCompra,
        estornarCompra,
        receberPedido,
        anexarCotacao,
        recarregarCompras,
        lerDadosDoLink: lerDadosDoLinkDb,
        registrarAprovacao,
        pessoasAprovacao,
        editarPedidoSolicitante,
        concluirCotacao,
        corrigirNf,
      }}
    >
      {children}
    </ComprasContext.Provider>
  );
};

export const useCompras = () => {
  const ctx = useContext(ComprasContext);
  if (!ctx) throw new Error('useCompras precisa estar dentro de ComprasProvider');
  return ctx;
};
