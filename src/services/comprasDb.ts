/**
 * Fase 11 · Orçamento e pedidos de compra no banco.
 * Tabelas novas (fora do database.types gerado): cliente sem tipo, mapeamento aqui.
 * Toda gravação confere o erro e lança DbError; leitura que falha devolve null
 * (antes da migration as tabelas não existem: as telas seguem vazias).
 * Sem Supabase (modo demonstração) as funções não fazem nada.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { lerTudo } from './lerTudo.ts';
import { supabase } from './supabase.ts';
import { DbError } from './supabaseDb.ts';
import type {
  AssetCategory,
  CategoriaDespesa,
  CobrancaLicenca,
  CotacaoPedido,
  EventoPedido,
  FormaAprovacao,
  FormaPagamento,
  ItemPedido,
  MensagemPedido,
  Orcamento,
  PedidoCompra,
  StatusPedido,
  TipoItemPedido,
  TipoPedido,
} from '../types/index.ts';

type Linha = Record<string, unknown>;
const bd = () => supabase as unknown as SupabaseClient;
const txt = (v: unknown) => (v == null || v === '' ? undefined : String(v));
const num = (v: unknown) => (v == null || v === '' ? undefined : Number(v));

async function checar<T>(op: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await op;
  if (error) throw new DbError(error.message, error.code);
  return data;
}

/** Atualização que precisa afetar 1 linha (a RLS recusa em silêncio) */
async function atualizar(tabela: string, id: string, campos: Linha) {
  if (!supabase || Object.keys(campos).length === 0) return;
  const data = await checar(bd().from(tabela).update(campos).eq('id', id).select('id'));
  if (!data || (data as unknown[]).length === 0) throw new DbError('Sem permissão para alterar este registro, ou ele não existe mais.', '42501');
}

async function ler<T>(op: PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>): Promise<T | null> {
  const { data, error } = await op;
  if (error) {
    console.warn('Fase 11: leitura indisponível', error.message);
    return null;
  }
  return data;
}

// -----------------------------------------------------------------------------
// Orçamento
// -----------------------------------------------------------------------------
const deOrcamento = (r: Linha): Orcamento => ({
  id: String(r.id),
  ano: Number(r.ano),
  categoria: r.categoria as CategoriaDespesa,
  area: String(r.area || ''),
  valorAnual: Number(r.valor_anual) || 0,
  meses: Array.isArray(r.meses) ? (r.meses as unknown[]).map((v) => Number(v) || 0) : [],
  observacoes: txt(r.observacoes),
  natureza: (txt(r.natureza) as Orcamento['natureza']) || undefined,
  departamentoId: txt(r.departamento_id),
  origem: (txt(r.origem) as Orcamento['origem']) || undefined,
});

export async function fetchOrcamentosDb(): Promise<Orcamento[] | null> {
  if (!supabase) return null;
  const data = await ler(lerTudo(() => bd().from('orcamentos').select('*').order('ano', { ascending: false }).order('id')));
  return data ? (data as Linha[]).map(deOrcamento) : null;
}

/** Grava (cria ou atualiza) as linhas do orçamento numa chamada */
export async function salvarOrcamentosDb(linhas: Orcamento[]) {
  if (!supabase || linhas.length === 0) return;
  await checar(
    bd()
      .from('orcamentos')
      .upsert(
        linhas.map((o) => ({
          id: o.id,
          ano: o.ano,
          categoria: o.categoria,
          area: o.area.trim(),
          meses: o.meses,
          observacoes: o.observacoes || null,
          // Seção 17: só vão quando preenchidos (funciona antes da migration)
          ...(o.natureza ? { natureza: o.natureza } : {}),
          ...(o.departamentoId ? { departamento_id: o.departamentoId } : {}),
          ...(o.origem ? { origem: o.origem } : {}),
        })),
        { onConflict: 'id' }
      )
      .select('id')
  );
}

export async function excluirOrcamentoDb(id: string) {
  if (!supabase) return;
  const data = await checar(bd().from('orcamentos').delete().eq('id', id).select('id'));
  if (!data || (data as unknown[]).length === 0) throw new DbError('Só o administrador exclui uma linha do orçamento.', '42501');
}

// -----------------------------------------------------------------------------
// Pedidos de compra
// -----------------------------------------------------------------------------
const deItem = (r: Linha): ItemPedido => ({
  id: String(r.id),
  tipo: r.tipo as TipoItemPedido,
  descricao: String(r.descricao || ''),
  categoriaAtivo: txt(r.categoria_ativo) as AssetCategory | undefined,
  marca: txt(r.marca),
  modelo: txt(r.modelo),
  especificacao: txt(r.especificacao),
  estoqueItemId: txt(r.estoque_item_id),
  licencaId: txt(r.licenca_id),
  licencaCobranca: (txt(r.licenca_cobranca) as CobrancaLicenca | undefined) || undefined,
  licencaPrecoAssento: r.licenca_preco_assento == null ? undefined : !!r.licenca_preco_assento,
  licencaRenovacaoAuto: r.licenca_renovacao_auto == null ? undefined : !!r.licenca_renovacao_auto,
  quantidade: Number(r.quantidade) || 1,
  valorUnitario: num(r.valor_unitario),
  valorTotalPago: num(r.valor_total_pago),
  ordem: Number(r.ordem) || 0,
  link: txt(r.link),
  valorReferencia: num(r.valor_referencia),
  imagemUrl: txt(r.imagem_url),
  quantidadeRecebida: num(r.quantidade_recebida),
  // 23/12: quem não lê as opções (quem pediu) sabe só que o item já foi cotado (pedidos_visiveis, sem preço)
  temOpcao: r.tem_opcao === true ? true : undefined,
  divergencia: txt(r.divergencia),
});

const deCotacao = (r: Linha): CotacaoPedido => ({
  id: String(r.id),
  itemId: txt(r.item_id),
  fornecedorId: txt(r.fornecedor_id) || '',
  fornecedorNome: txt(r.fornecedor_nome),
  loja: txt(r.loja),
  link: txt(r.link),
  marca: txt(r.marca),
  modelo: txt(r.modelo),
  descricao: txt(r.descricao),
  imagemUrl: txt(r.imagem_url),
  criadoPor: txt(r.criado_por),
  valor: Number(r.valor) || 0,
  prazoDias: num(r.prazo_dias),
  validade: txt(r.validade),
  observacoes: txt(r.observacoes),
  arquivoCaminho: txt(r.arquivo_caminho),
  vencedora: !!r.vencedora,
});

const deEvento = (r: Linha): EventoPedido => ({
  de: txt(r.de) as StatusPedido | undefined,
  para: r.para as StatusPedido,
  motivo: txt(r.motivo),
  por: txt(r.por),
  porNome: txt(r.por_nome),
  campo: txt(r.campo),
  em: String(r.em),
});

const dePedido = (r: Linha, itens: ItemPedido[], cotacoes: CotacaoPedido[], eventos: EventoPedido[], semValores = false): PedidoCompra => ({
  id: String(r.id),
  codigo: String(r.codigo || ''),
  titulo: String(r.titulo || ''),
  justificativa: txt(r.justificativa),
  categoria: (r.categoria || 'hardware') as CategoriaDespesa,
  area: String(r.area || ''),
  status: r.status as StatusPedido,
  tipoPedido: (r.tipo_pedido || 'ti') as TipoPedido,
  solicitanteId: txt(r.solicitante_id),
  solicitanteNome: txt(r.solicitante_nome),
  gestorId: txt(r.gestor_id),
  gestorNome: txt(r.gestor_nome),
  destinoNome: txt(r.destino_nome),
  aprovadoGestorPor: txt(r.aprovado_gestor_por),
  aprovadoGestorEm: txt(r.aprovado_gestor_em),
  nfChave: txt(r.nf_chave),
  nfArquivo: txt(r.nf_arquivo),
  fornecedorTrocaMotivo: txt(r.fornecedor_troca_motivo),
  lojaCompra: txt(r.loja_compra),
  linkCompra: txt(r.link_compra),
  aprovadorId: txt(r.aprovador_id),
  aprovadorNome: txt(r.aprovador_nome),
  aprovacaoForma: txt(r.aprovacao_forma) as FormaAprovacao | undefined,
  aprovacaoObs: txt(r.aprovacao_obs),
  colaboradorDestinoId: txt(r.colaborador_destino_id),
  chamadoId: txt(r.chamado_id),
  processoItemId: txt(r.processo_item_id),
  necessarioEm: txt(r.necessario_em),
  fornecedorId: txt(r.fornecedor_id),
  numeroNf: txt(r.numero_nf),
  dataCompra: txt(r.data_compra),
  vencimento: txt(r.vencimento),
  formaPagamento: txt(r.forma_pagamento) as FormaPagamento | undefined,
  valorFinal: num(r.valor_final),
  faturaId: txt(r.fatura_id),
  motivo: txt(r.motivo),
  aprovadoPor: txt(r.aprovado_por),
  aprovadoEm: txt(r.aprovado_em),
  recebidoPor: txt(r.recebido_por),
  cotacaoReaberta: !!r.cotacao_reaberta,
  editavelSolicitante: !!r.editavel_solicitante,
  compraFrete: num(r.compra_frete),
  compraDesconto: num(r.compra_desconto),
  compraParcelas: num(r.compra_parcelas),
  recebimentoObs: txt(r.recebimento_obs),
  recebimentoAnexo: txt(r.recebimento_anexo),
  recebidoEm: txt(r.recebido_em),
  criadoEm: String(r.criado_em),
  atualizadoEm: txt(r.atualizado_em),
  itens: itens.sort((a, b) => a.ordem - b.ordem),
  cotacoes,
  eventos: eventos.sort((a, b) => a.em.localeCompare(b.em)),
  semValores,
});

/** T.I.: a tabela completa (valores, cotações, histórico) */
export async function fetchPedidosDb(): Promise<PedidoCompra[] | null> {
  if (!supabase) return null;
  const [p, i, c, e] = await Promise.all([
    ler(lerTudo(() => bd().from('pedidos_compra').select('*').order('criado_em', { ascending: false }).order('id'))),
    ler(lerTudo(() => bd().from('pedido_itens').select('*').order('id'))),
    ler(lerTudo(() => bd().from('pedido_cotacoes').select('*').order('criado_em').order('id'))),
    ler(lerTudo(() => bd().from('pedido_eventos').select('*').order('id'))),
  ]);
  // Leitura pela metade pareceria pedido sem itens ou cotações, e salvar apagaria os do banco
  if (!p || !i || !c || !e) return null;
  const itens = ((i || []) as Linha[]).map((r) => ({ pedido: String(r.pedido_id), v: deItem(r) }));
  const cots = ((c || []) as Linha[]).map((r) => ({ pedido: String(r.pedido_id), v: deCotacao(r) }));
  const evs = ((e || []) as Linha[]).map((r) => ({ pedido: String(r.pedido_id), v: deEvento(r) }));
  return (p as Linha[]).map((r) =>
    dePedido(
      r,
      itens.filter((x) => x.pedido === r.id).map((x) => x.v),
      cots.filter((x) => x.pedido === r.id).map((x) => x.v),
      evs.filter((x) => x.pedido === r.id).map((x) => x.v)
    )
  );
}

/** Seção 13: quem não é T.I./Compras (e nomes para todos), pela função do banco, sem valores */
export async function fetchPedidosVisiveisDb(): Promise<PedidoCompra[] | null> {
  if (!supabase) return null;
  const data = await ler(bd().rpc('pedidos_visiveis'));
  if (!data) return null;
  return (data as Linha[]).map((r) => {
    const itens = (r.itens || []) as Linha[];
    // Opções: as de quem pediu (valor só para ele) e a escolhida
    const opcoes = itens.flatMap((x) => ((x.opcoes || []) as Linha[]).map((o) => deCotacao({ ...o, item_id: x.id })));
    return dePedido(r, itens.map((x, n) => deItem({ ...x, ordem: n })), opcoes, ((r.eventos || []) as Linha[]).map(deEvento), true);
  });
}

/** (Fase 11, mantida para compatibilidade) RH e gestor sem valores */
export async function fetchPedidosSolicitadosDb(): Promise<PedidoCompra[] | null> {
  if (!supabase) return null;
  const data = await ler(bd().rpc('pedidos_solicitados'));
  if (!data) return null;
  return (data as Linha[]).map((r) =>
    dePedido(r, ((r.itens || []) as Linha[]).map((x, n) => deItem({ ...x, ordem: n })), [], ((r.eventos || []) as Linha[]).map(deEvento), true)
  );
}

/** Existe colaborador ativo com a pessoa logada como gestor (função do banco; a RLS esconde o cadastro) */
export async function souGestorDb(): Promise<boolean> {
  if (!supabase) return false;
  const data = await ler(bd().rpc('sou_gestor'));
  return data === true;
}

export async function podePedirCompraDb(): Promise<boolean> {
  if (!supabase) return false;
  const data = await ler(bd().rpc('pode_pedir_compra'));
  return data === true;
}

// Antes da migration do fluxo de compra a coluna cotacao_reaberta não existe:
// a gravação tenta com ela e, se o banco recusar por coluna ausente, repete sem.
const semColunaNova = (e: unknown) =>
  e instanceof DbError && (e.code === 'PGRST204' || /cotacao_reaberta/.test(e.message));

const linhaPedido = (p: PedidoCompra, comReaberta = true) => ({
  titulo: p.titulo.trim(),
  tipo_pedido: p.tipoPedido || 'ti',
  justificativa: p.justificativa?.trim() || null,
  categoria: p.categoria,
  area: p.area.trim(),
  colaborador_destino_id: p.colaboradorDestinoId || null,
  chamado_id: p.chamadoId || null,
  processo_item_id: p.processoItemId || null,
  necessario_em: p.necessarioEm || null,
  ...(comReaberta ? { cotacao_reaberta: !!p.cotacaoReaberta } : {}),
});

// 23/12: cobrança da licença (migration 20270139). Antes dela as colunas não existem:
// a gravação tenta com elas e, se o banco recusar por coluna ausente, repete sem.
const semColunaLicenca = (e: unknown) => e instanceof DbError && (e.code === 'PGRST204' || /licenca_(cobranca|preco_assento|renovacao_auto)/.test(e.message));

const linhaItem = (pedidoId: string, i: ItemPedido, comLicenca = true) => ({
  ...(comLicenca
    ? {
        licenca_cobranca: i.tipo === 'licenca' ? i.licencaCobranca || null : null,
        // Com a cobrança escolhida, vale o padrão que a tela mostra (por assento, renova sozinha)
        licenca_preco_assento: i.tipo === 'licenca' ? (i.licencaPrecoAssento ?? (i.licencaCobranca ? true : null)) : null,
        licenca_renovacao_auto: i.tipo === 'licenca' ? (i.licencaRenovacaoAuto ?? (i.licencaCobranca ? true : null)) : null,
      }
    : {}),
  id: i.id,
  pedido_id: pedidoId,
  tipo: i.tipo,
  descricao: i.descricao.trim(),
  categoria_ativo: i.tipo === 'equipamento' ? i.categoriaAtivo || 'hardware' : null,
  marca: i.marca?.trim() || null,
  modelo: i.modelo?.trim() || null,
  especificacao: i.especificacao?.trim() || null,
  estoque_item_id: i.tipo === 'acessorio' ? i.estoqueItemId || null : null,
  licenca_id: i.tipo === 'licenca' ? i.licencaId || null : null,
  quantidade: i.quantidade,
  valor_unitario: i.valorUnitario ?? null,
  ordem: i.ordem,
  link: i.link?.trim() || null,
  valor_referencia: i.valorReferencia ?? null,
  imagem_url: i.imagemUrl || null,
});

const linhaCotacao = (pedidoId: string, c: CotacaoPedido) => ({
  id: c.id,
  pedido_id: pedidoId,
  item_id: c.itemId || null,
  fornecedor_id: c.fornecedorId || null,
  loja: c.loja?.trim() || null,
  link: c.link?.trim() || null,
  marca: c.marca?.trim() || null,
  modelo: c.modelo?.trim() || null,
  descricao: c.descricao?.trim() || null,
  imagem_url: c.imagemUrl || null,
  valor: c.valor,
  prazo_dias: c.prazoDias ?? null,
  validade: c.validade || null,
  observacoes: c.observacoes?.trim() || null,
  arquivo_caminho: c.arquivoCaminho || null,
  vencedora: c.vencedora,
});

/**
 * T.I. grava o pedido (rascunho ou em aprovação): cabeçalho, itens e cotações.
 * Itens/cotações que saíram são excluídos. A vencedora é gravada por último
 * (o banco só aceita uma por pedido). Devolve o código gerado pelo banco.
 */
export async function salvarPedidoDb(p: PedidoCompra, novo: boolean): Promise<string | undefined> {
  if (!supabase) return undefined;
  let codigo: string | undefined;
  const gravarCabecalho = async (comReaberta: boolean) => {
    if (novo) {
      try {
        const data = await checar(bd().from('pedidos_compra').insert({ id: p.id, ...linhaPedido(p, comReaberta) }).select('codigo'));
        codigo = (data as Linha[])?.[0]?.codigo as string | undefined;
      } catch (e) {
        // Nova tentativa depois de falhar nos itens: o cabeçalho já existe, continua nele
        if ((e as { code?: string }).code !== '23505') throw e;
        await atualizar('pedidos_compra', p.id, linhaPedido(p, comReaberta));
        const data = await checar(bd().from('pedidos_compra').select('codigo').eq('id', p.id));
        codigo = (data as Linha[])?.[0]?.codigo as string | undefined;
      }
    } else {
      await atualizar('pedidos_compra', p.id, linhaPedido(p, comReaberta));
    }
  };
  try {
    await gravarCabecalho(true);
  } catch (e) {
    if (!semColunaNova(e)) throw e;
    await gravarCabecalho(false);
  }
  const idsItens = p.itens.map((i) => i.id);
  const idsCot = p.cotacoes.map((c) => c.id);
  // Grava primeiro (upsert) e só depois apaga o que saiu: se algo falhar, nada some
  if (p.itens.length) {
    try {
      await checar(bd().from('pedido_itens').upsert(p.itens.map((i) => linhaItem(p.id, i)), { onConflict: 'id' }));
    } catch (e) {
      if (!semColunaLicenca(e)) throw e;
      await checar(bd().from('pedido_itens').upsert(p.itens.map((i) => linhaItem(p.id, i, false)), { onConflict: 'id' }));
    }
  }
  if (p.cotacoes.length) {
    // Primeiro todas sem vencedora; depois marca a escolhida (índice único por pedido)
    await checar(bd().from('pedido_cotacoes').upsert(p.cotacoes.map((c) => ({ ...linhaCotacao(p.id, c), vencedora: false })), { onConflict: 'id' }));
  }
  await checar(bd().from('pedido_cotacoes').delete().eq('pedido_id', p.id).not('id', 'in', `(${idsCot.map((x) => `"${x}"`).join(',') || '""'})`));
  await checar(bd().from('pedido_itens').delete().eq('pedido_id', p.id).not('id', 'in', `(${idsItens.map((x) => `"${x}"`).join(',') || '""'})`));
  if (p.cotacoes.length) {
    // Uma escolhida por item (e a do pedido inteiro, nas cotações antigas)
    for (const v of p.cotacoes.filter((c) => c.vencedora)) await atualizar('pedido_cotacoes', v.id, { vencedora: true });
  }
  return codigo;
}

export async function solicitarCompraDb(p: PedidoCompra): Promise<string | undefined> {
  if (!supabase) return undefined;
  const data = await checar(
    bd().rpc('solicitar_compra', {
      p_pedido: {
        titulo: p.titulo,
        justificativa: p.justificativa,
        categoria: p.categoria,
        area: p.area,
        colaborador_destino_id: p.colaboradorDestinoId,
        chamado_id: p.chamadoId,
        processo_item_id: p.processoItemId,
        necessario_em: p.necessarioEm,
        tipo_pedido: p.tipoPedido || 'ti',
      },
      p_itens: p.itens.map((i) => ({
        tipo: i.tipo,
        descricao: i.descricao,
        categoria_ativo: i.categoriaAtivo,
        especificacao: i.especificacao,
        quantidade: i.quantidade,
        marca: i.marca,
        modelo: i.modelo,
        link: i.link,
        valor_referencia: i.valorReferencia,
        imagem_url: i.imagemUrl,
        opcoes: p.cotacoes
          .filter((c) => c.itemId === i.id)
          .map((c) => ({ link: c.link, loja: c.loja, marca: c.marca, modelo: c.modelo, descricao: c.descricao, valor: c.valor, observacoes: c.observacoes, imagem_url: c.imagemUrl })),
      })),
    })
  );
  return data as string;
}

/** Seção 15: registra quem aprovou e como (a opção escolhida vira o produto do item) */
export async function aprovarPedidoDb(id: string, aprovadorId: string, forma: FormaAprovacao, obs?: string, escolhidas?: Record<string, string>) {
  if (!supabase) return;
  try {
    await checar(
      bd().rpc('aprovar_pedido', { p_pedido: id, p_aprovador: aprovadorId, p_forma: forma, p_obs: obs || null, p_escolhidas: escolhidas && Object.keys(escolhidas).length ? escolhidas : null })
    );
  } catch (e) {
    // Antes da migration a função só tem 4 argumentos (sem troca de opção):
    // aprova do jeito antigo em vez de travar o fluxo até o SQL ser rodado.
    const semFuncaoNova = e instanceof DbError && (e.code === 'PGRST202' || /aprovar_pedido/.test(e.message) && /schema cache|Could not find/.test(e.message));
    if (!semFuncaoNova) throw e;
    await checar(bd().rpc('aprovar_pedido', { p_pedido: id, p_aprovador: aprovadorId, p_forma: forma, p_obs: obs || null }));
  }
}

/** Nomes para escolher "Aprovado por" (T.I. e Compras) */
export async function fetchPessoasAprovacaoDb(): Promise<{ id: string; nome: string; cargo?: string }[] | null> {
  if (!supabase) return null;
  const data = await ler(bd().rpc('pessoas_para_aprovacao'));
  return data ? (data as Linha[]).map((r) => ({ id: String(r.id), nome: String(r.nome), cargo: txt(r.cargo) })) : null;
}

export async function mudarStatusPedidoDb(id: string, acao: 'enviar' | 'devolver' | 'aprovar' | 'recusar' | 'cancelar', motivo?: string) {
  if (!supabase) return;
  await checar(bd().rpc('mudar_status_pedido', { p_pedido: id, p_acao: acao, p_motivo: motivo || null }));
}

/** Achado 22/12 (item 23): quem pediu edita o pedido enquanto ninguém cotou (regra no banco) */
export async function editarPedidoSolicitanteDb(p: PedidoCompra) {
  if (!supabase) return;
  await checar(
    bd().rpc('editar_pedido_solicitante', {
      p_pedido: p.id,
      p_dados: { titulo: p.titulo, justificativa: p.justificativa || '', area: p.area, necessario_em: p.necessarioEm || '' },
      p_itens: p.itens.map((i) => ({
        id: i.id,
        tipo: i.tipo,
        descricao: i.descricao,
        categoria_ativo: i.categoriaAtivo || '',
        especificacao: i.especificacao || '',
        quantidade: i.quantidade,
        marca: i.marca || '',
        modelo: i.modelo || '',
        link: i.link || '',
        valor_referencia: i.valorReferencia ?? '',
      })),
    })
  );
}

/** Achado 22/12 (item 20): a cotação concluída entra no histórico com data e quem */
export async function registrarCotacaoConcluidaDb(id: string) {
  if (!supabase) return;
  await checar(bd().rpc('registrar_cotacao_concluida', { p_pedido: id }));
}

/** Achados 21/44: anexar ou corrigir a NF depois de registrar a compra (vazio mantém o gravado) */
export async function corrigirNfPedidoDb(id: string, d: { numeroNf?: string; nfChave?: string; nfArquivo?: string }) {
  if (!supabase) return;
  await checar(
    bd().rpc('corrigir_nf_pedido', { p_pedido: id, p_dados: { numero_nf: d.numeroNf || '', nf_chave: d.nfChave || '', nf_arquivo: d.nfArquivo || '' } })
  );
}

/** A3-06: desfaz a compra ainda sem recebimento (cancela o gasto) */
export async function estornarCompraDb(id: string, motivo: string, destino: 'aprovado' | 'cancelado') {
  if (!supabase) return;
  await checar(bd().rpc('estornar_compra_pedido', { p_pedido: id, p_motivo: motivo, p_destino: destino }));
}

export interface DadosCompra {
  fornecedorId: string;
  numeroNf?: string;
  dataCompra: string;
  vencimento: string;
  formaPagamento?: FormaPagamento;
  /** Seção 13: chave (44 dígitos) e arquivo da NF; motivo quando o fornecedor não é o sugerido pela T.I. */
  nfChave?: string;
  nfArquivo?: string;
  motivoTroca?: string;
  /** Seção 16: compra fora do cadastro */
  loja?: string;
  link?: string;
  /** 23/12: pedido antigo sem cobrança da licença informa aqui */
  itens: { id: string; valorUnitario: number; /** Só quando o unitário arredondado não fecha no total */ valorTotal?: number; licencaCobranca?: CobrancaLicenca; licencaPrecoAssento?: boolean }[];
  frete?: number;
  desconto?: number;
  parcelas?: number;
}

export async function registrarCompraDb(id: string, d: DadosCompra): Promise<string | undefined> {
  if (!supabase) return undefined;
  const data = await checar(
    bd().rpc('registrar_compra_pedido', {
      p_pedido: id,
      p_dados: {
        fornecedor_id: d.fornecedorId || '',
        numero_nf: d.numeroNf || '',
        data_compra: d.dataCompra,
        vencimento: d.vencimento,
        forma_pagamento: d.formaPagamento || '',
        nf_chave: d.nfChave || '',
        nf_arquivo: d.nfArquivo || '',
        motivo_troca: d.motivoTroca || '',
        loja: d.loja || '',
        link: d.link || '',
        itens: d.itens.map((i) => ({
          id: i.id,
          valor_unitario: i.valorUnitario,
          ...(i.valorTotal != null ? { valor_total: i.valorTotal } : {}),
          ...(i.licencaCobranca ? { licenca_cobranca: i.licencaCobranca } : {}),
          ...(i.licencaPrecoAssento != null ? { licenca_preco_assento: i.licencaPrecoAssento } : {}),
        })),
        frete: d.frete || 0,
        desconto: d.desconto || 0,
        parcelas: d.parcelas || 1,
      },
    })
  );
  return data as string;
}

export interface DadosRecebimento {
  localizacao: string;
  /** Kit teclado + mouse: duas linhas por unidade (nome de cada peça) */
  ativos: {
    itemId: string;
    tag: string;
    serial?: string;
    marca?: string;
    modelo?: string;
    nome?: string;
    tipoEquipamento?: string;
    /** Seção 36: configuração conferida (chaves do cadastro de ativo), garantia, sistema e valor pago */
    customFields?: Record<string, string>;
    dataGarantia?: string;
    sistemaOperacional?: string;
    valorCompra?: number;
    /** Destino da unidade: colaborador (custódia) ou vazio = estoque */
    colaboradorId?: string;
  }[];
  /** Recebimento parcial/divergência por item (quantidade desta entrega) */
  itensRecebimento?: { itemId: string; quantidade: number; divergencia?: string; observacao?: string }[];
  dataRecebimento?: string;
  observacao?: string;
  anexo?: string;
  /** Seção 14: acessórios sem item de estoque que viram item novo */
  criarEstoque?: string[];
  /** Seção 36: dados fiscais conferidos no recebimento (vazio = como no registro da compra) */
  numeroNf?: string;
  nfChave?: string;
  dataCompra?: string;
  fornecedor?: string;
  /** 23/12: licenças — cobrança e valor (pedido antigo ou conferência), renovação e o assento de quem pediu */
  licencas?: {
    itemId: string;
    cobranca?: CobrancaLicenca;
    precoAssento?: boolean;
    renovacaoAuto?: boolean;
    /** Valor da licença inteira por período, depois do recebimento */
    valorTotal?: number;
    renovacao?: string;
    /** Colaborador que recebe 1 assento */
    atribuir?: string;
  }[];
}

export async function receberPedidoDb(id: string, d: DadosRecebimento) {
  if (!supabase) return;
  await checar(
    bd().rpc('receber_pedido', {
      p_pedido: id,
      p_dados: {
        localizacao: d.localizacao,
        criar_estoque: d.criarEstoque || [],
        numero_nf: d.numeroNf || '',
        nf_chave: d.nfChave || '',
        data_compra: d.dataCompra || '',
        fornecedor: d.fornecedor || '',
        data_recebimento: d.dataRecebimento || '',
        observacao: d.observacao || '',
        anexo: d.anexo || '',
        ...(d.licencas?.length
          ? {
              licencas: d.licencas.map((l) => ({
                item_id: l.itemId,
                cobranca: l.cobranca || '',
                preco_assento: l.precoAssento == null ? '' : String(l.precoAssento),
                renovacao_auto: l.renovacaoAuto == null ? '' : String(l.renovacaoAuto),
                valor_total: l.valorTotal ?? '',
                renovacao: l.renovacao || '',
                atribuir: l.atribuir || '',
              })),
            }
          : {}),
        itens_recebimento: (d.itensRecebimento || []).map((i) => ({
          item_id: i.itemId,
          quantidade: i.quantidade,
          divergencia: i.divergencia || '',
          observacao: i.observacao || '',
        })),
        ativos: d.ativos.map((a) => ({
          custom_fields: a.customFields || {},
          data_garantia: a.dataGarantia || '',
          sistema_operacional: a.sistemaOperacional || '',
          valor_compra: a.valorCompra ?? '',
          item_id: a.itemId,
          tag: a.tag,
          serial_number: a.serial || '',
          marca: a.marca || '',
          modelo: a.modelo || '',
          nome: a.nome || '',
          tipo_equipamento: a.tipoEquipamento || '',
          colaborador_id: a.colaboradorId || '',
        })),
      },
    })
  );
}

// -----------------------------------------------------------------------------
// Seção 13 · Conversa do pedido
// -----------------------------------------------------------------------------
export async function fetchMensagensPedidoDb(pedidoId: string): Promise<MensagemPedido[] | null> {
  if (!supabase) return null;
  const data = await ler(lerTudo(() => bd().from('pedido_mensagens').select('*').eq('pedido_id', pedidoId).order('criado_em').order('id')));
  if (!data) return null;
  return (data as Linha[]).map((r) => ({
    id: String(r.id),
    pedidoId: String(r.pedido_id),
    autorId: txt(r.autor_id),
    texto: String(r.texto || ''),
    interna: !!r.interna,
    anexoCaminho: txt(r.anexo_caminho),
    criadoEm: String(r.criado_em),
  }));
}

export async function enviarMensagemPedidoDb(m: MensagemPedido) {
  if (!supabase) return;
  await checar(
    bd()
      .from('pedido_mensagens')
      .insert({ id: m.id, pedido_id: m.pedidoId, texto: m.texto.trim(), interna: m.interna, anexo_caminho: m.anexoCaminho || null })
      .select('id')
  );
}
// -----------------------------------------------------------------------------
// Seção 14 · Dados do produto pelo link (função no servidor; a página não lê a loja)
// -----------------------------------------------------------------------------
export interface DadosDoLink {
  nome?: string;
  marca?: string;
  modelo?: string;
  preco?: number;
  imagem?: string;
  loja?: string;
}

export async function lerDadosDoLinkDb(url: string): Promise<{ dados?: DadosDoLink; erro?: string }> {
  if (!supabase) return { erro: 'No modo demonstração a busca pelo link não está disponível: preencha à mão.' };
  const { data, error } = await supabase.functions.invoke('dados-do-link', { body: { url } });
  if (error) return { erro: 'Não foi possível ler este link agora. Preencha à mão.' };
  const r = data as { dados?: DadosDoLink; achou?: boolean; erro?: string };
  if (r?.erro) return { erro: r.erro };
  if (!r?.achou) return { erro: 'A loja não publica os dados do produto nesta página. Preencha à mão.' };
  return { dados: r.dados };
}