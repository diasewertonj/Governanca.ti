// Item do pedido de compra com a mesma lógica do cadastro de ativos: um campo "Tipo" só
// (equipamento por tipo, acessório do estoque, licença ou serviço), descrição montada com
// tipo + marca + modelo e kit teclado + mouse recebido como duas peças.
import type { Asset, AssetCategory, ItemPedido, TipoItemPedido } from '../types/index.ts';
import {
  CHAVE,
  CPU_FABRICANTES,
  CPU_LINHAS,
  MEMORIA_TAMANHOS,
  MEMORIA_TIPOS,
  TIPOS_EQUIPAMENTO,
  ehTipoKit,
  gravarEspecificacoes,
  lerEspecificacoes,
} from './especificacoes.ts';
import { normalizar } from './processos.ts';
import { CATEGORIAS_ATIVO, normalizarCategoria, rotuloCategoria, type CategoriaEquipamento } from './categoriasAtivo.ts';

export interface OpcaoTipoItem {
  valor: string;
  rotulo: string;
  grupo: string;
  tipo: TipoItemPedido;
  categoria?: AssetCategory;
  /** Tipo do equipamento ("Mouse", "Notebook"); vazio = outro da categoria */
  tipoEquip?: string;
}

const GRUPO_CAT: Record<CategoriaEquipamento, string> = Object.fromEntries(
  CATEGORIAS_ATIVO.map((c) => [c.id, c.rotulo])
) as Record<CategoriaEquipamento, string>;

/** Opções do campo "Tipo" do item (agrupadas) */
export function opcoesTipoItem(simples: boolean): OpcaoTipoItem[] {
  const equip: OpcaoTipoItem[] = (['periferico', 'hardware', 'telefonia', 'rede'] as const).flatMap((c) => [
    ...TIPOS_EQUIPAMENTO[c]
      .filter((t) => t !== 'Outro')
      .map((t) => ({ valor: `eq:${c}:${t}`, rotulo: t, grupo: GRUPO_CAT[c], tipo: 'equipamento' as const, categoria: c, tipoEquip: t })),
    { valor: `eq:${c}:`, rotulo: `Outro (${GRUPO_CAT[c].toLowerCase()})`, grupo: GRUPO_CAT[c], tipo: 'equipamento' as const, categoria: c },
  ]);
  // 23/12: quem pede (RH, gestor, colaborador) também pede software; a T.I. decide existente x nova na cotação.
  // Fica no topo da lista (grupo próprio), não no fim de "Outros".
  const software: OpcaoTipoItem[] = [{ valor: 'licenca', rotulo: 'Software / licença', grupo: 'Software', tipo: 'licenca' as const }];
  const outros: OpcaoTipoItem[] = [
    ...(simples ? [] : [{ valor: 'acessorio', rotulo: 'Acessório do estoque (por quantidade)', grupo: 'Outros', tipo: 'acessorio' as const }]),
    { valor: 'servico', rotulo: 'Serviço', grupo: 'Outros', tipo: 'servico' },
  ];
  return [...software, ...equip, ...outros];
}

/** Tipo do equipamento lido da descrição ("Mouse Logitech M90" → "Mouse") */
export function tipoEquipDoItem(i: Pick<ItemPedido, 'tipo' | 'descricao' | 'categoriaAtivo'>): string {
  if (i.tipo !== 'equipamento') return '';
  const d = normalizar(i.descricao || '');
  const lista = TIPOS_EQUIPAMENTO[normalizarCategoria(i.categoriaAtivo || 'hardware') as CategoriaEquipamento] || [];
  return [...lista].sort((a, b) => b.length - a.length).find((t) => t !== 'Outro' && d.startsWith(normalizar(t))) || '';
}

/** Valor do campo "Tipo" para o item */
export function valorTipoItem(i: Pick<ItemPedido, 'tipo' | 'descricao' | 'categoriaAtivo'>, tipoEquip?: string): string {
  if (i.tipo !== 'equipamento') return i.tipo;
  return `eq:${normalizarCategoria(i.categoriaAtivo || 'hardware')}:${tipoEquip ?? tipoEquipDoItem(i)}`;
}

/** Descrição montada: tipo + marca + modelo */
export const descricaoSugerida = (tipoEquip: string, marca?: string, modelo?: string) =>
  [tipoEquip, marca, modelo].map((x) => (x || '').trim()).filter(Boolean).join(' ');

/** Peças de cada unidade recebida: kit = teclado + mouse; o resto = a própria descrição */
export function pecasDoItemPedido(i: Pick<ItemPedido, 'descricao' | 'marca' | 'modelo'>): string[] {
  if (!ehTipoKit(i.descricao)) return [''];
  const resto = [i.marca, i.modelo].map((x) => (x || '').trim()).filter(Boolean).join(' ');
  return ['Teclado', 'Mouse'].map((p) => [p, resto].filter(Boolean).join(' '));
}

// -----------------------------------------------------------------------------
// Especificação estruturada (como no cadastro de ativos), guardada em texto legível:
// "Processador: Core i5 · Memória: 16 GB · Armazenamento: SSD 512 GB"
// -----------------------------------------------------------------------------
export interface CampoEspec {
  chave: string;
  sugestoes: string[];
  exemplo: string;
}

export function camposEspec(celular: boolean): CampoEspec[] {
  if (celular)
    return [
      { chave: 'Memória', sugestoes: ['4 GB', '6 GB', '8 GB', '12 GB'], exemplo: '8 GB' },
      { chave: 'Armazenamento', sugestoes: ['64 GB', '128 GB', '256 GB', '512 GB'], exemplo: '128 GB' },
    ];
  return [
    { chave: 'Processador', sugestoes: Object.values(CPU_LINHAS).flat(), exemplo: 'Core i5' },
    { chave: 'Memória', sugestoes: MEMORIA_TAMANHOS.map((m) => `${m} GB`), exemplo: '16 GB' },
    { chave: 'Armazenamento', sugestoes: ['SSD 256 GB', 'SSD 512 GB', 'SSD 1 TB', 'SSD 2 TB', 'HD 1 TB'], exemplo: 'SSD 512 GB' },
    { chave: 'Tela', sugestoes: ['13"', '14"', '15,6"', '16"', '24"', '27"'], exemplo: '14"' },
  ];
}

/** Lê o texto da especificação; o que não tem rótulo fica em "Outros" */
export function lerEspecItem(texto?: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (const parte of (texto || '').split(' · ').map((x) => x.trim()).filter(Boolean)) {
    const m = parte.match(/^([^:]{2,20}):\s*(.+)$/);
    if (m) r[m[1].trim()] = m[2].trim();
    else r.Outros = [r.Outros, parte].filter(Boolean).join(', ');
  }
  return r;
}

export function montarEspecItem(campos: Record<string, string>): string {
  return Object.entries(campos)
    .filter(([, v]) => v.trim())
    .map(([k, v]) => (k === 'Outros' ? v.trim() : `${k}: ${v.trim()}`))
    .join(' · ');
}

/** Total de patrimônios que um item de equipamento gera ao ser recebido */
export const patrimoniosDoItem = (i: Pick<ItemPedido, 'descricao' | 'marca' | 'modelo' | 'quantidade'>) => i.quantidade * pecasDoItemPedido(i).length;

// -----------------------------------------------------------------------------
// Seção 36 · Recebimento com conferência
// -----------------------------------------------------------------------------

/**
 * Configuração conferida no recebimento ("Processador", "Memória", "Armazenamento", "Tela")
 * nas mesmas chaves do cadastro de ativo (customFields). O texto digitado é mantido;
 * as partes (fabricante, linha, GB) entram quando dá para reconhecer.
 */
export function customFieldsDaConfig(config: Record<string, string>, tipo = ''): Record<string, string> {
  const proc = (config.Processador || '').trim();
  const mem = (config['Memória'] || '').trim();
  const disco = (config.Armazenamento || '').trim();
  const tela = (config.Tela || '').trim();
  let procCompleto = proc;
  if (proc && !CPU_FABRICANTES.some((f) => new RegExp(`\\b${f}\\b`, 'i').test(proc))) {
    const p = normalizar(proc);
    const fab = Object.entries(CPU_LINHAS).find(([, linhas]) => linhas.some((l) => p.startsWith(normalizar(l))))?.[0];
    if (fab) procCompleto = `${fab} ${proc}`;
  }
  const e = lerEspecificacoes({ [CHAVE.processador]: procCompleto, [CHAVE.armazenamento]: disco });
  e.tipo = tipo.trim() || undefined;
  const m = /^(\d+)\s*GB\s*(.*)$/i.exec(mem);
  if (m) {
    e.memoriaGb = m[1];
    e.memoriaTipo = MEMORIA_TIPOS.find((t) => t.toLowerCase() === m[2].trim().toLowerCase());
  }
  // "SSD" sem NVMe ou SATA: não inventa o tipo
  if (/ssd/i.test(disco) && !/nvme|sata/i.test(disco)) e.discoTipo = undefined;
  const out = gravarEspecificacoes({}, e);
  if (disco) out[CHAVE.armazenamento] = disco;
  if (mem && !m) out[CHAVE.memoriaGb] = mem;
  if (tela) out.tela = tela;
  return out;
}

/** O nome não traz a marca e o modelo informados ("Notebook Gamer Alienware 15" com Dell Vostro 2501) */
export function nomeDivergente(nome: string, marca: string, modelo: string): boolean {
  const n = normalizar(nome);
  const ma = normalizar(marca.trim());
  const mo = normalizar(modelo.trim());
  if (!n.trim() || !ma || !mo) return false;
  return !n.includes(ma) || !n.includes(mo);
}

/** Tipo do equipamento pelo começo do nome ("Notebook Gamer…" → "Notebook") */
export function tipoDoNome(nome: string, categoria: AssetCategory = 'hardware'): string {
  const n = normalizar(nome);
  return [...(TIPOS_EQUIPAMENTO[normalizarCategoria(categoria) as CategoriaEquipamento] || [])].sort((a, b) => b.length - a.length).find((t) => t !== 'Outro' && n.startsWith(normalizar(t))) || '';
}

/**
 * Tipo e categoria pelo começo da descrição, em qualquer categoria ("Monitor 24 polegadas" → Monitor, periférico).
 * O item de pedido costuma vir como "hardware" por padrão mesmo sendo monitor ou periférico.
 */
export function tipoECategoriaDaDescricao(descricao: string): { tipo: string; categoria: AssetCategory } | null {
  const d = normalizar(descricao || '');
  let melhor: { tipo: string; categoria: AssetCategory } | null = null;
  for (const [categoria, lista] of Object.entries(TIPOS_EQUIPAMENTO) as [AssetCategory, string[]][])
    for (const t of lista) if (t !== 'Outro' && d.startsWith(normalizar(t)) && (!melhor || t.length > melhor.tipo.length)) melhor = { tipo: t, categoria };
  return melhor;
}

/**
 * 23/12: rótulo do "Tipo" do item na ficha do pedido. Equipamento mostra a categoria escolhida
 * no campo Tipo ("Mouse" → Periférico), não o genérico "Equipamento". A categoria gravada vale;
 * se ela é o "hardware" padrão (ou não veio, como para quem não é da equipe), lê do começo da
 * descrição, que é montada com o tipo escolhido ("Mouse Logitech M90").
 */
export function rotuloTipoDoItem(
  i: Pick<ItemPedido, 'tipo' | 'descricao' | 'categoriaAtivo'>,
  rotulosTipo: Record<TipoItemPedido, string>
): string {
  if (i.tipo !== 'equipamento') return rotulosTipo[i.tipo];
  const gravada = i.categoriaAtivo && normalizarCategoria(i.categoriaAtivo);
  const categoria = gravada && gravada !== 'hardware' ? gravada : tipoECategoriaDaDescricao(i.descricao)?.categoria || gravada || 'hardware';
  return rotuloCategoria(categoria);
}

/** Garantia de um ativo igual (mesma marca e modelo) já no inventário, em meses */
export function garantiaDeAtivoIgual(ativos: Asset[], marca: string, modelo: string): { meses: number; tag: string } | undefined {
  const igual = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase();
  if (!marca.trim() || !modelo.trim()) return undefined;
  const a = ativos
    .filter((x) => igual(x.marca || '', marca) && igual(x.modelo || '', modelo) && x.fiscal?.dataAquisicao && x.fiscal?.dataGarantia)
    .sort((x, y) => (y.fiscal?.dataAquisicao || '').localeCompare(x.fiscal?.dataAquisicao || ''))[0];
  if (!a?.fiscal) return undefined;
  const meses = Math.round((new Date(`${a.fiscal.dataGarantia}T00:00:00`).getTime() - new Date(`${a.fiscal.dataAquisicao}T00:00:00`).getTime()) / (1000 * 60 * 60 * 24 * 30.44));
  return meses > 0 ? { meses, tag: a.tag } : undefined;
}
