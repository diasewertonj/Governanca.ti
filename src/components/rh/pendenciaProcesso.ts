/**
 * Situação real do processo na lista de Admissões e desligamentos, derivada do
 * estado na fonte (checklist + termo/recibo), sem conta paralela: usa o mesmo
 * progresso() e o mesmo termoObrigatorio() que travam a conclusão no checklist.
 * Antes a lista mostrava só o status do chamado ("Aguardando a T.I.") mesmo com
 * o checklist 8/8 e faltando a assinatura do recibo.
 */
import { progresso, termoObrigatorio } from '../../utils/processos.ts';
import type { ColaboradorRecurso, ProcessoItem, ResponsibilityTerm, Ticket } from '../../types/index.ts';

export interface SituacaoProcesso {
  rotulo: string;
  selo: string;
  /** true quando falta algo de verdade (passo, checklist ou assinatura) */
  pendencia: boolean;
}

export function situacaoProcesso({
  tipo,
  status,
  itens,
  recursos = [],
  termo,
}: {
  tipo: Ticket['tipo'];
  status: Ticket['status'];
  itens: Pick<ProcessoItem, 'tipo' | 'status' | 'recursoId'>[];
  recursos?: Pick<ColaboradorRecurso, 'id' | 'tipo'>[];
  /** Termo/recibo do processo ainda válido (não cancelado), se já gerado */
  termo?: Pick<ResponsibilityTerm, 'formaAssinatura'> | null;
}): SituacaoProcesso {
  if (status === 'resolvido') return { rotulo: 'Concluído', selo: 'selo-ok', pendencia: false };
  if (status === 'cancelado') return { rotulo: 'Cancelado', selo: 'selo-neutro', pendencia: false };

  const prog = progresso(itens);
  if (prog.total === 0) return { rotulo: 'Checklist não montado', selo: 'selo-atencao', pendencia: true };
  if (prog.pendentes > 0) {
    return {
      rotulo: prog.pendentes === 1 ? 'Falta 1 passo do checklist' : `Faltam ${prog.pendentes} passos do checklist`,
      selo: 'selo-atencao',
      pendencia: true,
    };
  }

  // Checklist completo: o que pode faltar é o termo (admissão) ou o recibo
  // (desligamento) gerado e assinado — a mesma trava da conclusão.
  const ehOnb = tipo === 'onboarding';
  const documento = ehOnb ? 'termo' : 'recibo';
  const exigido = termoObrigatorio(ehOnb ? 'entrega' : 'devolucao', itens, recursos) || prog.termoPendente;
  const assinado = !!termo && !!termo.formaAssinatura && termo.formaAssinatura !== 'pendente';
  if (exigido && !assinado) {
    return {
      rotulo: termo ? `Falta assinatura do ${documento}` : `Falta gerar o ${documento}`,
      selo: 'selo-problema',
      pendencia: true,
    };
  }
  return { rotulo: 'Pronto para concluir', selo: 'selo-ok', pendencia: false };
}
