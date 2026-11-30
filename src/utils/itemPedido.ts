// Item do pedido de compra com a mesma lógica do cadastro de ativos: um campo "Tipo" só
// (equipamento por tipo, acessório do estoque, licença ou serviço), descrição montada com
// tipo + marca + modelo e kit teclado + mouse recebido como duas peças.
import type { AssetCategory, ItemPedido, TipoItemPedido } from '../types/index.ts';
import { CPU_LINHAS, MEMORIA_TAMANHOS, TIPOS_EQUIPAMENTO, ehTipoKit } from './especificacoes.ts';
import { normalizar } from './processos.ts';

export interface OpcaoTipoItem {
  valor: string;
  rotulo: string;
  grupo: string;
  tipo: TipoItemPedido;
  categoria?: AssetCategory;
  /** Tipo do equipamento ("Mouse", "Notebook"); vazio = outro da categoria */
  tipoEquip?: string;
}

const GRUPO_CAT: Record<Exclude<AssetCategory, 'software'>, string> = {
  hardware: 'Computadores',
  periferico: 'Periféricos',
  telefonia: 'Celulares e redes',
};

/** Opções do campo "Tipo" do item (agrupadas) */
export function opcoesTipoItem(simples: boolean): OpcaoTipoItem[] {
  const equip: OpcaoTipoItem[] = (['periferico', 'hardware', 'telefonia'] as const).flatMap((c) => [
    ...TIPOS_EQUIPAMENTO[c]
      .filter((t) => t !== 'Outro')
      .map((t) => ({ valor: `eq:${c}:${t}`, rotulo: t, grupo: GRUPO_CAT[c], tipo: 'equipamento' as const, categoria: c, tipoEquip: t })),
    { valor: `eq:${c}:`, rotulo: `Outro (${GRUPO_CAT[c].toLowerCase()})`, grupo: GRUPO_CAT[c], tipo: 'equipamento' as const, categoria: c },
  ]);
  const outros: OpcaoTipoItem[] = [
    ...(simples ? [] : [{ valor: 'acessorio', rotulo: 'Acessório do estoque (por quantidade)', grupo: 'Outros', tipo: 'acessorio' as const }]),
    ...(simples ? [] : [{ valor: 'licenca', rotulo: 'Assentos de licença', grupo: 'Outros', tipo: 'licenca' as const }]),
    { valor: 'servico', rotulo: 'Serviço', grupo: 'Outros', tipo: 'servico' },
  ];
  return [...equip, ...outros];
}

/** Tipo do equipamento lido da descrição ("Mouse Logitech M90" → "Mouse") */
export function tipoEquipDoItem(i: Pick<ItemPedido, 'tipo' | 'descricao' | 'categoriaAtivo'>): string {
  if (i.tipo !== 'equipamento') return '';
  const d = normalizar(i.descricao || '');
  const lista = TIPOS_EQUIPAMENTO[i.categoriaAtivo || 'hardware'] || [];
  return [...lista].sort((a, b) => b.length - a.length).find((t) => t !== 'Outro' && d.startsWith(normalizar(t))) || '';
}

/** Valor do campo "Tipo" para o item */
export function valorTipoItem(i: Pick<ItemPedido, 'tipo' | 'descricao' | 'categoriaAtivo'>, tipoEquip?: string): string {
  if (i.tipo !== 'equipamento') return i.tipo;
  return `eq:${i.categoriaAtivo || 'hardware'}:${tipoEquip ?? tipoEquipDoItem(i)}`;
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
