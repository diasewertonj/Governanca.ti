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
  /** 22/12 (achado 6): data e hora reais do registro (desempate no mesmo dia) */
  momento?: string;
  /** 22/12 (achado 7): quem fez (id do colaborador) e o rótulo do detalhe (Motivo, Justificativa...) */
  por?: string;
  rotuloDetalhe?: string;
  /** Entrada de custódia de origem (entrega e devolução da mesma pessoa andam juntas) */
  custodiaId?: string;
}

const PREFIXO_JUSTIFICATIVA = 'Entrega pela T.I. — justificativa: ';
const OBS_GENERICA = 'Transferência de custódia realizada pelo setor de TI';

/** Observação da entrega: a justificativa do repasse (2º equipamento) ou a observação gravada */
export function detalheDaEntrega(observacoes?: string): { rotulo: string; texto: string } | undefined {
  const obs = observacoes?.trim();
  if (!obs || obs === OBS_GENERICA) return undefined;
  if (obs.startsWith(PREFIXO_JUSTIFICATIVA)) return { rotulo: 'Justificativa', texto: obs.slice(PREFIXO_JUSTIFICATIVA.length).trim() };
  return { rotulo: 'Obs.', texto: obs };
}

/**
 * 22/12 (achado 6): ordem real da linha do tempo. Dia primeiro; no mesmo dia, a hora gravada
 * pelo banco quando os dois eventos têm; sem hora, a devolução de uma pessoa vem antes da
 * entrega a outra (troca de mãos) e a entrega antes da devolução da mesma pessoa.
 * Último desempate: a ordem do tipo e o id (estável).
 */
export function compararEventos(a: EventoAtivo, b: EventoAtivo): number {
  const dia = a.data.slice(0, 10).localeCompare(b.data.slice(0, 10));
  if (dia) return dia;
  if (a.momento && b.momento && a.momento !== b.momento) return a.momento.localeCompare(b.momento);
  if (a.grupo === 'custodia' && b.grupo === 'custodia' && a.custodiaId !== b.custodiaId && a.ordem !== b.ordem) {
    return a.ordem === 3 ? -1 : 1;
  }
  return a.ordem - b.ordem || a.id.localeCompare(b.id);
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
        momento: h.criadoEm,
        por: h.entreguePor,
        custodiaId: h.id,
        detalhe: detalheDaEntrega(h.observacoes)?.texto,
        rotuloDetalhe: detalheDaEntrega(h.observacoes)?.rotulo,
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
        rotuloDetalhe: 'Motivo',
        momento: h.devolvidoEm,
        por: h.devolvidoPor,
        custodiaId: h.id,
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
      momento: m.criadoEm,
      por: m.criadoPor,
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
        momento: m.encerradoEm,
        por: m.encerradoPor,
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
        momento: m.encerradoEm,
        por: m.encerradoPor,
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
      momento: b.criadoEm,
      por: b.criadoPor,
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
        rotuloDetalhe: 'Motivo',
        momento: b.estornadaEm,
        por: b.estornadaPor,
      });
    }
  }
  // Ordem cronológica (do mais antigo ao mais recente), não agrupada por tipo
  return ev.sort(compararEventos);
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
