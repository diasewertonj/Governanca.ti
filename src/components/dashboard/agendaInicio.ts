/**
 * 08/12 · Agenda de prazos do Início (modelo Mix A+B): o único "precisa de atenção".
 * Só entra o que pede ação de quem abriu o sistema, agrupado por quando agir:
 * Agora (atrasado, hoje ou sem data), Esta semana (1 a 7 dias) e Próximas (8 a 30 dias).
 * Saíram do Início: faturas (o sistema não controla pagamento), chamados críticos (estão na
 * Fila de hoje), termos aguardando o colaborador (número no inventário), manutenção e estoque
 * baixo (resumo do inventário). O contador do menu usa a mesma lista.
 */
import { useMemo } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { useOrcamentoAtual } from '../gestao/useGestao.ts';
import { esperaPorMim } from '../../utils/compras.ts';
import { contaParaGarantia, garantiaVencidaEmUso } from '../../utils/contratos.ts';
import { lembreteFantasma } from '../../utils/lembretes.ts';
import { listarVencimentos, ROTULO_VENCIMENTO, type TipoVencimento, type Vencimento } from '../../utils/financeiro.ts';
import { diasAte } from '../../utils/formatters.ts';
import { DIAS_VENCENDO } from '../../utils/vencimentos.ts';

export type QuandoAgir = 'agora' | 'semana' | 'proximas';
export type TomAgenda = 'problema' | 'atencao' | 'info';
export type TipoAgenda = TipoVencimento | 'lembrete' | 'garantia_vencida';

export interface ItemAgenda {
  id: string;
  tipo: TipoAgenda;
  rotulo: string;
  quando: QuandoAgir;
  tom: TomAgenda;
  data?: string;
  dias?: number;
  titulo: string;
  detalhe?: string;
  /** Para onde o clique leva */
  alvo: Vencimento['alvo'] | { tipo: 'lembretes' | 'equipamentos'; id: string };
}

/** Horizonte da agenda = janela do "vencendo" (até 30 dias inclusive, utils/vencimentos.ts) */
export const HORIZONTE_AGENDA = DIAS_VENCENDO;

/** Tipos da lista de vencimentos que entram na agenda (o resto ficou fora do Início) */
const TIPOS_AGENDA: TipoVencimento[] = [
  'processo_prazo',
  'passo_agendado',
  'desligado_com_recurso',
  'termo_contestado',
  'cancelamento',
  'contrato',
  'licenca',
  'sem_contrato',
  'garantia',
  'pedido_compra',
  'orcamento',
];
/** Só o pedido de compra e o orçamento valem para quem não é da T.I. */
const TIPOS_FORA_DA_TI: TipoVencimento[] = ['pedido_compra', 'orcamento'];

export const quandoDe = (dias?: number): QuandoAgir => (dias === undefined || dias <= 0 ? 'agora' : dias <= 7 ? 'semana' : 'proximas');

export function useAgendaInicio(): ItemAgenda[] {
  const { assets, contratos, licenses, employees, processoItens, tickets, terms, lembretes, currentRole, currentUser } = useApp();
  const { linhas } = useRecursos();
  const { pedidos } = useCompras();
  const { alertas: alertasOrcamento } = useOrcamentoAtual();
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';

  return useMemo(() => {
    const pedidosParaMim = pedidos.filter((p) => esperaPorMim(p, currentRole, currentUser?.id));
    const vistos = isTI ? TIPOS_AGENDA : TIPOS_FORA_DA_TI;
    // Garantia: mesma regra do resumo do Início — só equipamento em uso (utils/contratos.ts)
    const emUso = new Set(assets.filter(contaParaGarantia).map((a) => a.id));
    const out: ItemAgenda[] = listarVencimentos(
      {
        ativos: assets,
        contratos,
        licencas: licenses,
        faturas: [],
        estoque: [],
        linhas,
        pessoas: employees,
        processoItens,
        chamados: tickets,
        termos: terms,
        pedidos: pedidosParaMim,
        alertasOrcamento,
        papel: currentRole,
      },
      HORIZONTE_AGENDA
    )
      .filter((v) => vistos.includes(v.tipo))
      // Garantia: só as que ainda vão vencer, de equipamento em uso (as vencidas viram uma linha só)
      .filter((v) => v.tipo !== 'garantia' || ((v.dias ?? 0) >= 0 && emUso.has(v.alvo.id)))
      .map((v) => ({
        id: v.id,
        tipo: v.tipo,
        rotulo: ROTULO_VENCIMENTO[v.tipo],
        quando: quandoDe(v.dias),
        tom:
          (v.dias !== undefined && v.dias < 0) || (v.tipo === 'orcamento' && v.detalhe?.startsWith('Acima'))
            ? 'problema'
            : quandoDe(v.dias) === 'agora'
              ? 'atencao'
              : 'info',
        data: v.data,
        dias: v.dias,
        titulo: v.titulo,
        detalhe: v.detalhe,
        alvo: v.alvo,
      }));

    if (isTI) {
      const vencidas = assets.filter((a) => garantiaVencidaEmUso(a, contratos)).length;
      if (vencidas > 0)
        out.push({
          id: 'garantias-vencidas',
          tipo: 'garantia_vencida',
          rotulo: 'Garantia',
          quando: 'agora',
          tom: 'atencao',
          titulo: `${vencidas} ${vencidas === 1 ? 'equipamento em uso com garantia vencida' : 'equipamentos em uso com garantia vencida'}`,
          detalhe: 'avaliar contrato de suporte ou troca',
          alvo: { tipo: 'equipamentos', id: '' },
        });
      const jaListados = new Set(out.map((i) => `${i.alvo.tipo}:${i.alvo.id}`));
      lembretes
        // Lembrete de passo já concluído é fantasma e não entra (mesma regra do total "para hoje").
        // Lembrete do mesmo contrato/licença já listado como vencimento é o mesmo fato: não duplica.
        .filter(
          (l) =>
            l.status === 'aberto' &&
            !lembreteFantasma(l, processoItens) &&
            !(l.contratoId && jaListados.has(`contrato:${l.contratoId}`)) &&
            !(l.licencaId && jaListados.has(`licenca:${l.licencaId}`))
        )
        .forEach((l) => {
          const dias = diasAte(l.venceEm);
          if (dias > HORIZONTE_AGENDA) return;
          out.push({
            id: `lb-${l.id}`,
            tipo: 'lembrete',
            rotulo: 'Lembrete',
            quando: quandoDe(dias),
            tom: dias < 0 ? 'problema' : dias === 0 ? 'atencao' : 'info',
            data: l.venceEm,
            dias,
            titulo: l.titulo,
            detalhe: l.descricao,
            alvo: { tipo: 'lembretes', id: l.id },
          });
        });
    }

    // Atrasados primeiro, depois pela data; sem data logo após os atrasados
    const peso = (i: ItemAgenda) => (i.dias === undefined ? 0.5 : i.dias < 0 ? i.dias - 1000 : i.dias);
    return out.sort((a, b) => peso(a) - peso(b));
  }, [assets, contratos, licenses, employees, processoItens, tickets, terms, lembretes, linhas, pedidos, alertasOrcamento, currentRole, currentUser?.id, isTI]);
}
