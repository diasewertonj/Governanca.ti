// Item do pedido de compra com a mesma lógica do cadastro de ativos: um campo "Tipo" só
// (equipamento por tipo, acessório do estoque, licença ou serviço), descrição montada com
// tipo + marca + modelo e kit teclado + mouse recebido como duas peças.
import type { AssetCategory, ItemPedido, TipoItemPedido } from '../types/index.ts';
import { TIPOS_EQUIPAMENTO, ehTipoKit } from './especificacoes.ts';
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

/** Total de patrimônios que um item de equipamento gera ao ser recebido */
export const patrimoniosDoItem = (i: Pick<ItemPedido, 'descricao' | 'marca' | 'modelo' | 'quantidade'>) => i.quantidade * pecasDoItemPedido(i).length;
