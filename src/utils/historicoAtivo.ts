// =============================================================================
// Ficha do equipamento (17/12): histórico único filtrável e contador de
// atendimento em aberto. A linha do tempo reúne compra, custódia, manutenção
// e baixa; o filtro separa por grupo sem duplicar a tabela de custódia.
// =============================================================================
import type { Asset, Manutencao, Ticket } from '../types/index.ts';
import { ROTULO_MOTIVO_BAIXA, ROTULO_TIPO_MANUTENCAO } from './cicloVida.ts';
import { chamadoEmAberto } from './vinculos.ts';

export type GrupoEventoAtivo = 'compra' | 'custodia' | 'manutencao' | 'baixa';
export type FiltroHistoricoAtivo = 'tudo' | Exclude<GrupoEventoAtivo, 'compra'>;

export interface EventoAtivo {
  id: string;
  data: string;
  /** Desempate no mesmo dia: compra < entrega < manutenção < devolução < baixa */
  ordem: number;
  grupo: GrupoEventoAtivo;
  rotulo: string;
  selo: string;
  texto: string;
  detalhe?: string;
  /** Termo da entrega, quando houver (botão "Ver termo" no evento) */
  termoId?: string;
}

/** Linha do tempo do equipamento: compra, entregas/devoluções, manutenções e baixas */
export function eventosDoAtivo(asset: Asset, nomeFornecedor?: string): EventoAtivo[] {
  const ev: EventoAtivo[] = [];
  if (asset.fiscal?.dataAquisicao) {
    ev.push({
      id: 'compra',
      ordem: 0,
      grupo: 'compra',
      data: asset.fiscal.dataAquisicao,
      rotulo: 'Compra',
      selo: 'selo-info',
      texto: `Comprado${nomeFornecedor ? ` de ${nomeFornecedor}` : ''}${asset.fiscal.numeroNF ? ` · NF ${asset.fiscal.numeroNF}` : ''}`,
    });
  }
  for (const h of asset.historicoCustodia || []) {
    if (h.dataEntrega) {
      ev.push({
        id: `${h.id}-e`,
        ordem: 1,
        grupo: 'custodia',
        data: h.dataEntrega,
        rotulo: 'Entrega',
        selo: 'selo-info',
        texto: `Entregue a ${h.colaboradorNome}`,
        termoId: h.termoId,
      });
    }
    if (h.dataDevolucao) {
      ev.push({
        id: `${h.id}-d`,
        ordem: 3,
        grupo: 'custodia',
        data: h.dataDevolucao,
        rotulo: 'Devolução',
        selo: 'selo-neutro',
        texto: `Devolvido por ${h.colaboradorNome}`,
        detalhe: h.motivoDevolucao,
      });
    }
  }
  for (const m of asset.historicoManutencao || []) {
    ev.push({
      id: `${m.id}-a`,
      ordem: 2,
      grupo: 'manutencao',
      data: m.abertaEm,
      rotulo: 'Manutenção',
      selo: 'selo-atencao',
      texto: `${ROTULO_TIPO_MANUTENCAO[m.tipo]} aberta: ${m.descricao}`,
    });
    if (m.status === 'concluida' && m.concluidaEm) {
      ev.push({
        id: `${m.id}-c`,
        ordem: 2,
        grupo: 'manutencao',
        data: m.concluidaEm,
        rotulo: 'Manutenção',
        selo: 'selo-ok',
        texto: `Manutenção concluída: ${m.descricao}`,
      });
    }
    if (m.status === 'cancelada' && m.encerradoEm) {
      ev.push({
        id: `${m.id}-x`,
        ordem: 2,
        grupo: 'manutencao',
        data: m.encerradoEm,
        rotulo: 'Manutenção',
        selo: 'selo-neutro',
        texto: `Manutenção cancelada: ${m.descricao}`,
      });
    }
  }
  for (const b of asset.baixas || []) {
    ev.push({
      id: `${b.id}-b`,
      ordem: 4,
      grupo: 'baixa',
      data: b.dataBaixa,
      rotulo: 'Baixa',
      selo: 'selo-problema',
      texto: `Baixa patrimonial: ${ROTULO_MOTIVO_BAIXA[b.motivo]}`,
    });
    if (b.estornadaEm) {
      ev.push({
        id: `${b.id}-e`,
        ordem: 5,
        grupo: 'baixa',
        data: b.estornadaEm,
        rotulo: 'Estorno',
        selo: 'selo-neutro',
        texto: 'Baixa estornada',
        detalhe: b.motivoEstorno,
      });
    }
  }
  // Ordem cronológica (do mais antigo ao mais recente), não agrupada por tipo
  return ev.sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem);
}

/** Filtro da linha do tempo: "tudo" inclui a compra; os demais isolam o grupo */
export function filtrarEventosDoAtivo(eventos: EventoAtivo[], filtro: FiltroHistoricoAtivo): EventoAtivo[] {
  return filtro === 'tudo' ? eventos : eventos.filter((e) => e.grupo === filtro);
}

/**
 * Contador da aba Atendimento: só o que está em aberto (chamados não
 * resolvidos/cancelados + manutenções em andamento). Manutenções só contam
 * para a T.I., que é quem as enxerga.
 */
export function contarAtendimentoAberto(
  chamados: Pick<Ticket, 'status'>[],
  manutencoes: Pick<Manutencao, 'status'>[],
  incluirManutencoes: boolean
): number {
  const chamadosAbertos = chamados.filter(chamadoEmAberto).length;
  const manutencoesAbertas = incluirManutencoes ? manutencoes.filter((m) => m.status === 'em_andamento').length : 0;
  return chamadosAbertos + manutencoesAbertas;
}
