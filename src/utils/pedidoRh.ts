// 22/12 · Achados do teste "como usuário" (RH): editar/cancelar o pedido, tipo do
// desligamento, cartão "Pedido do RH" depois do recolhimento e conclusão antecipada.
// As regras de editar/cancelar são as mesmas do banco (editar_pedido_processo e
// cancelar_processo, migration 20270135000000_achados_usuario_rh.sql).
import type {
  Asset,
  ColaboradorRecurso,
  OnboardingData,
  OffboardingData,
  ProcessoItem,
  SoftwareLicense,
  Ticket,
  TipoDesligamento,
  UserRole,
} from '../types/index.ts';
import { passosAReverter } from './atendimento.ts';
import { formatDate } from './formatters.ts';

export const ROTULO_TIPO_DESLIGAMENTO: Record<TipoDesligamento, string> = {
  sem_justa_causa: 'Dispensa sem justa causa',
  pedido_demissao: 'Pedido de demissão',
  justa_causa: 'Dispensa por justa causa',
  termino_contrato: 'Término de contrato (experiência/prazo)',
  acordo: 'Acordo entre as partes',
  outro: 'Outro',
};
export const TIPOS_DESLIGAMENTO = Object.keys(ROTULO_TIPO_DESLIGAMENTO) as TipoDesligamento[];

const aberto = (t: Pick<Ticket, 'status'>) => t.status !== 'resolvido' && t.status !== 'cancelado';
const ehProcessoRh = (t: Pick<Ticket, 'tipo'>) => t.tipo === 'onboarding' || t.tipo === 'offboarding';

type ItemMin = Pick<ProcessoItem, 'tipo' | 'status' | 'titulo'>;

/** RH (ou o administrador da T.I.) altera o pedido enquanto o processo está aberto */
export const podeEditarPedido = (t: Pick<Ticket, 'tipo' | 'status'>, papel: UserRole) =>
  ehProcessoRh(t) && aberto(t) && (papel === 'rh' || papel === 'ti_admin');

/** RH cancela enquanto a T.I. não fez passo que mude cadastro/acesso/inventário */
export const rhPodeCancelar = (t: Pick<Ticket, 'tipo' | 'status'>, papel: UserRole, itens: ItemMin[]) =>
  papel === 'rh' && ehProcessoRh(t) && aberto(t) && passosAReverter(itens).length === 0;

export type CampoAdmissao = keyof OnboardingData;
export type CampoDesligamento = Exclude<keyof OffboardingData, 'colaboradorId' | 'checklist'>;

/**
 * Campos que não mudam mais pelo pedido (mesma regra do banco):
 * checklist montado → o que virou passo; cadastro feito → dados do cadastro.
 */
export function camposTravados(
  t: Pick<Ticket, 'tipo' | 'colaboradorId'>,
  itens: Pick<ProcessoItem, 'tipo' | 'status'>[]
): Set<string> {
  const travados = new Set<string>();
  const montado = itens.length > 0;
  if (t.tipo === 'onboarding') {
    if (montado) ['tipoComputador', 'perifericos', 'acessosSoftwares', 'selecaoDefinida', 'gruposEmail'].forEach((c) => travados.add(c));
    if (t.colaboradorId || itens.some((i) => i.tipo === 'cadastro' && i.status === 'feito'))
      ['nomeColaborador', 'emailColaborador', 'cargo', 'setorId', 'gestorId', 'dataAdmissao', 'papelAcessoSugerido'].forEach((c) => travados.add(c));
  } else if (montado) {
    travados.add('redirecionarEmail');
    travados.add('transferirDrive');
  }
  return travados;
}

/** Só o que mudou (null/"" = vazio), para mandar ao banco e mostrar "nada mudou" */
export function diferencasPedido<T extends object>(antes: T, depois: Partial<T>): Partial<T> {
  const vazio = (v: unknown) => v === undefined || v === null || v === '';
  const igual = (a: unknown, b: unknown) => (vazio(a) && vazio(b)) || JSON.stringify(a) === JSON.stringify(b);
  const saida: Partial<T> = {};
  for (const k of Object.keys(depois) as (keyof T)[]) {
    if (!igual(antes[k], depois[k])) saida[k] = (vazio(depois[k]) ? null : depois[k]) as T[keyof T];
  }
  return saida;
}

/**
 * Achado 18: concluir o desligamento antes do último dia corta o login HOJE.
 * Devolve o aviso (ou null se hoje já é o último dia ou depois).
 */
export function avisoConclusaoAntecipada(dataDesligamento: string | undefined, hojeIso: string, nome = 'A pessoa'): string | null {
  if (!dataDesligamento || dataDesligamento <= hojeIso) return null;
  return `Atenção: o último dia de ${nome} é ${formatDate(dataDesligamento)}. Concluir agora bloqueia o login no Nexus HOJE, antes do último dia. Se a pessoa ainda vai trabalhar, espere até ${formatDate(dataDesligamento)} para concluir.`;
}

export interface LinhaPedido {
  id: string;
  texto: string;
  /** pendente = ainda com a pessoa; feito = recolhido/encerrado; nao_se_aplica = dispensado */
  situacao?: ProcessoItem['status'];
  ativoId?: string;
}

/**
 * Achado 17: o cartão "Pedido do RH" mostrava o que está com a pessoa AGORA — depois do
 * recolhimento ficava "Equipamentos (0) / Softwares (0)". Com o checklist montado, a
 * lista vem dos passos (o que foi pedido/recolhido, com a situação de cada um); antes
 * disso, do que está com a pessoa.
 */
export function resumoPedidoDesligamento(
  pessoaId: string | undefined,
  itens: ProcessoItem[],
  dados: {
    ativos: Pick<Asset, 'id' | 'tag' | 'nome' | 'custodianteId'>[];
    licencas: Pick<SoftwareLicense, 'id' | 'nome' | 'colaboradoresIds'>[];
    recursos: Pick<ColaboradorRecurso, 'id' | 'tipo'>[];
  }
): { equipamentos: LinhaPedido[]; softwares: LinhaPedido[]; doChecklist: boolean } {
  const doChecklist = itens.length > 0;
  if (!doChecklist) {
    return {
      doChecklist,
      equipamentos: pessoaId
        ? dados.ativos.filter((a) => a.custodianteId === pessoaId).map((a) => ({ id: a.id, texto: `${a.tag} · ${a.nome}`, ativoId: a.id }))
        : [],
      softwares: pessoaId ? dados.licencas.filter((l) => l.colaboradoresIds.includes(pessoaId)).map((l) => ({ id: l.id, texto: l.nome })) : [],
    };
  }
  const ordenados = [...itens].sort((a, b) => a.ordem - b.ordem);
  const ehAcessorio = (i: ProcessoItem) => i.tipo === 'encerrar_recurso' && dados.recursos.find((r) => r.id === i.recursoId)?.tipo === 'acessorio';
  const equipamentos = ordenados
    .filter((i) => i.tipo === 'devolver_equipamento' || ehAcessorio(i))
    .map((i) => {
      const a = i.ativoId ? dados.ativos.find((x) => x.id === i.ativoId) : undefined;
      return { id: i.id, texto: a ? `${a.tag} · ${a.nome}` : i.identificador ? `${i.identificador} · ${i.titulo}` : i.titulo, situacao: i.status, ativoId: a?.id };
    });
  const softwares = ordenados
    .filter((i) => i.tipo === 'liberar_licenca' || (i.tipo === 'encerrar_recurso' && !ehAcessorio(i)))
    .map((i) => ({ id: i.id, texto: i.titulo, situacao: i.status }));
  return { doChecklist, equipamentos, softwares };
}
