/**
 * 09/12 · Imobilizado, locais compartilhados e visão contábil dos equipamentos de T.I.
 * Tabelas novas (fora do database.types gerado): cliente sem tipo, mapeamento aqui.
 * Gravação confere o erro e lança DbError. Sem Supabase (demonstração) as telas usam os dados de exemplo.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { lerTudo } from './lerTudo.ts';
import { supabase } from './supabase.ts';
import { DbError } from './supabaseDb.ts';
import type {
  AssetCategory,
  AssetStatus,
  AtivoContabil,
  BaixaAtivo,
  BaixaImobilizado,
  DestinoBaixa,
  EstadoImobilizado,
  FiscalData,
  GrupoDepreciacao,
  Imobilizado,
  LocalFisico,
  MotivoBaixa,
  SituacaoImobilizado,
  TipoImobilizado,
} from '../types/index.ts';
import type { RegraTag } from '../utils/patrimonio.ts';
import { numeroFiscal } from '../utils/ativoFiscal.ts';

type Linha = Record<string, unknown>;
const bd = () => supabase as unknown as SupabaseClient;
const txt = (v: unknown) => (v == null || v === '' ? undefined : String(v));
const num = (v: unknown) => (v == null || v === '' ? undefined : Number(v));

async function checar<T>(op: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await op;
  if (error) throw new DbError(error.message, error.code);
  return data;
}

// -----------------------------------------------------------------------------
// Locais
// -----------------------------------------------------------------------------
export async function listarLocaisDb(): Promise<LocalFisico[]> {
  if (!supabase) return [];
  const data = (await checar(bd().rpc('listar_locais'))) as Linha[] | null;
  return (data || []).map((r) => ({
    id: String(r.id),
    nome: String(r.nome),
    unidadeId: txt(r.unidade_id),
    unidadeNome: txt(r.unidade_nome),
    ativo: r.ativo !== false,
  }));
}

export async function listarUnidadesParaLocaisDb(): Promise<{ id: string; nome: string }[]> {
  if (!supabase) return [];
  const data = (await checar(bd().rpc('unidades_para_locais'))) as Linha[] | null;
  return (data || []).map((r) => ({ id: String(r.id), nome: String(r.nome) }));
}

/** Cria o local (ou devolve o id do que já existe com o mesmo nome na unidade) */
export async function criarLocalDb(nome: string, unidadeId?: string): Promise<string> {
  if (!supabase) return `loc-${crypto.randomUUID()}`;
  return String(await checar(bd().rpc('criar_local', { p_nome: nome, p_unidade: unidadeId || null })));
}

// -----------------------------------------------------------------------------
// Imobilizado
// -----------------------------------------------------------------------------
export const deImobilizado = (r: Linha): Imobilizado => {
  const baixa: BaixaImobilizado | undefined =
    r.situacao === 'baixado' && r.baixa_data
      ? {
          data: String(r.baixa_data),
          motivo: r.baixa_motivo as MotivoBaixa,
          destino: r.baixa_destino as DestinoBaixa,
          valorVenda: num(r.baixa_valor_venda),
          observacao: txt(r.baixa_observacao),
        }
      : undefined;
  return {
    id: String(r.id),
    tag: String(r.tag),
    descricao: String(r.descricao),
    tipo: r.tipo as TipoImobilizado,
    fabricante: txt(r.fabricante),
    localId: String(r.local_id),
    setorId: txt(r.setor_id),
    estado: r.estado as EstadoImobilizado,
    situacao: r.situacao as SituacaoImobilizado,
    observacao: txt(r.observacao),
    fotos: Array.isArray(r.fotos) ? (r.fotos as unknown[]).map(String) : [],
    valorUnitario: num(r.valor_unitario),
    dataCompra: txt(r.data_compra),
    fornecedorId: txt(r.fornecedor_id),
    fornecedorNome: txt(r.fornecedor_nome),
    numeroNf: txt(r.numero_nf),
    chaveAcesso: txt(r.chave_acesso),
    garantiaAte: txt(r.garantia_ate),
    anexoCaminho: txt(r.anexo_caminho),
    anexoNome: txt(r.anexo_nome),
    vidaUtilAnos: Number(r.vida_util_anos) || 10,
    loteId: txt(r.lote_id),
    codigoEtiqueta: txt(r.codigo_etiqueta),
    baixa,
    criadoPor: txt(r.criado_por),
    criadoEm: String(r.criado_em || ''),
  };
};

/** Colunas gravadas pela tela (a baixa vai por baixarImobilizadoDb) */
export const linhaImobilizado = (i: Omit<Imobilizado, 'id' | 'criadoEm' | 'criadoPor' | 'baixa' | 'situacao'> & { situacao?: SituacaoImobilizado }): Linha => ({
  tag: i.tag.trim(),
  descricao: i.descricao.trim(),
  tipo: i.tipo,
  fabricante: i.fabricante?.trim() || null,
  local_id: i.localId,
  setor_id: i.setorId || null,
  estado: i.estado,
  ...(i.situacao && i.situacao !== 'baixado' ? { situacao: i.situacao } : {}),
  observacao: i.observacao?.trim() || null,
  fotos: i.fotos,
  valor_unitario: i.valorUnitario || null,
  data_compra: i.dataCompra || null,
  fornecedor_id: i.fornecedorId || null,
  fornecedor_nome: i.fornecedorNome?.trim() || null,
  numero_nf: i.numeroNf?.trim() || null,
  chave_acesso: i.chaveAcesso ? i.chaveAcesso.replace(/\D/g, '') || null : null,
  garantia_ate: i.garantiaAte || null,
  anexo_caminho: i.anexoCaminho || null,
  anexo_nome: i.anexoNome || null,
  vida_util_anos: i.vidaUtilAnos || 10,
  lote_id: i.loteId || null,
  // 23/12: código da etiqueta de gráfica (só vai quando informado; '' = limpar). O banco normaliza.
  ...(i.codigoEtiqueta !== undefined ? { codigo_etiqueta: i.codigoEtiqueta || null } : {}),
});

/** 23/12 · Escanear etiqueta: grava (ou limpa, com '') o código da etiqueta de um item */
export async function gravarCodigoEtiquetaImobilizadoDb(id: string, codigo: string): Promise<Imobilizado> {
  return alterarImobilizadoDb(id, { codigo_etiqueta: codigo || null });
}

export async function listarImobilizadoDb(): Promise<Imobilizado[]> {
  if (!supabase) return [];
  const data = (await checar(lerTudo(() => bd().from('imobilizados').select('*').order('tag').order('id')))) as Linha[] | null;
  return (data || []).map(deImobilizado);
}

export async function cadastrarImobilizadoDb(linhas: Linha[]): Promise<Imobilizado[]> {
  const data = (await checar(bd().from('imobilizados').insert(linhas).select('*'))) as Linha[] | null;
  return (data || []).map(deImobilizado);
}

export async function alterarImobilizadoDb(id: string, campos: Linha): Promise<Imobilizado> {
  const data = (await checar(bd().from('imobilizados').update(campos).eq('id', id).select('*'))) as Linha[] | null;
  if (!data || data.length === 0) throw new DbError('Sem permissão para alterar este item, ou ele não existe mais.', '42501');
  return deImobilizado(data[0]);
}

/** Baixa (ou, com null, desfaz a baixa e o item volta para "guardado") */
export async function baixarImobilizadoDb(id: string, baixa: BaixaImobilizado | null): Promise<Imobilizado> {
  return alterarImobilizadoDb(
    id,
    baixa
      ? {
          situacao: 'baixado',
          baixa_data: baixa.data,
          baixa_motivo: baixa.motivo,
          baixa_destino: baixa.destino,
          baixa_valor_venda: baixa.destino === 'venda' ? (baixa.valorVenda ?? null) : null,
          baixa_observacao: baixa.observacao?.trim() || null,
        }
      : { situacao: 'guardado' }
  );
}

// -----------------------------------------------------------------------------
// Padrão da tag do Imobilizado (separado do padrão da T.I.)
// -----------------------------------------------------------------------------
export const PADRAO_TAG_IMOBILIZADO: RegraTag = { prefixo: 'IMB-', digitos: 4 };

export async function lerPadraoTagImobilizadoDb(): Promise<RegraTag> {
  if (!supabase) return PADRAO_TAG_IMOBILIZADO;
  const data = (await checar(bd().from('imobilizado_config').select('prefixo, digitos').maybeSingle())) as Linha | null;
  return data ? { prefixo: String(data.prefixo), digitos: Number(data.digitos) || 4 } : PADRAO_TAG_IMOBILIZADO;
}

export async function salvarPadraoTagImobilizadoDb(r: RegraTag): Promise<void> {
  if (!supabase) return;
  // empresa_id vem do padrão da coluna (empresa_atual())
  await checar(
    bd()
      .from('imobilizado_config')
      .upsert({ prefixo: r.prefixo.trim(), digitos: r.digitos, atualizado_em: new Date().toISOString() }, { onConflict: 'empresa_id' })
  );
}

// -----------------------------------------------------------------------------
// Equipamentos de T.I. para a contabilidade (só leitura)
// -----------------------------------------------------------------------------
export async function listarAtivosContabeisDb(): Promise<AtivoContabil[]> {
  if (!supabase) return [];
  const data = (await checar(lerTudo<Linha>(() => bd().rpc('ativos_contabeis').order('id')))) as Linha[] | null;
  return (data || []).map((r) => {
    const f = (r.fiscal || {}) as Linha;
    const fiscal: FiscalData = {
      numeroNF: String(f.numeroNF || ''),
      chaveAcesso44: String(f.chaveAcesso44 || ''),
      valorCompra: Number(f.valorCompra) || 0,
      fornecedor: String(f.fornecedor || ''),
      dataAquisicao: String(f.dataAquisicao || ''),
      dataGarantia: String(f.dataGarantia || ''),
      // 17/12 (planilha ONKOS)
      serieNF: txt(f.serieNF),
      dataEmissaoNF: txt(f.dataEmissaoNF),
      cnpjFornecedor: txt(f.cnpjFornecedor),
      ipi: numeroFiscal(f.ipi),
      arquivoNFDrive: txt(f.arquivoNFDrive),
    };
    const baixas = ((r.baixas || []) as Linha[]).map(
      (b): BaixaAtivo => ({
        id: String(b.id),
        ativoId: String(r.id),
        dataBaixa: String(b.dataBaixa || ''),
        motivo: b.motivo as MotivoBaixa,
        destino: b.destino as DestinoBaixa,
        valorVenda: num(b.valorVenda),
        criadoEm: String(b.criadoEm || ''),
        estornadaEm: txt(b.estornadaEm),
      })
    );
    return {
      id: String(r.id),
      tag: String(r.tag),
      nome: String(r.nome),
      categoria: r.categoria as AssetCategory,
      marca: txt(r.marca),
      modelo: txt(r.modelo),
      setorId: txt(r.setor_id),
      status: r.status as AssetStatus,
      fiscal,
      grupoDepreciacao: (txt(r.grupo_depreciacao) as GrupoDepreciacao | undefined) || '',
      customFields: txt(r.tipo_equipamento) ? { tipoEquipamento: txt(r.tipo_equipamento) as string } : undefined,
      baixas,
      notas: ((r.notas || []) as Linha[]).map((n) => ({ nome: String(n.nome), caminho: String(n.caminho) })),
    };
  });
}
