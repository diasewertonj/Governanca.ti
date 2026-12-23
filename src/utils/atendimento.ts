// Fase 10: atendimento profissional — rótulos e regras (as mesmas do banco).
import type {
  AguardandoMotivo,
  CausaChamado,
  DadosResolucao,
  EventoChamado,
  MotivoCancelamento,
  Ticket,
  TicketStatus,
  TipoSolucao,
  UserRole,
} from '../types/index.ts';
import { rotuloPrioridade, rotuloStatus } from './formatters.ts';

/** Categorias do chamado (abertura e correção pela T.I.) */
export const CATEGORIAS_CHAMADO: { valor: string; rotulo: string }[] = [
  { valor: 'Hardware / Equipamento', rotulo: 'Equipamento' },
  { valor: 'Periféricos / Telas / Cabos', rotulo: 'Periféricos / Telas / Cabos' },
  { valor: 'Softwares & Licenças', rotulo: 'Softwares & Licenças' },
  { valor: 'Rede / VPN / Wi-Fi', rotulo: 'Rede / VPN / Wi-Fi' },
  { valor: 'Telefonia / Linha de celular', rotulo: 'Telefonia / Linha de celular' },
  { valor: 'Acessos & E-mail', rotulo: 'Acessos & E-mail Corporativo' },
  { valor: 'Outros', rotulo: 'Outros' },
];

export const ROTULO_CAUSA: Record<CausaChamado, string> = {
  hardware: 'Defeito de hardware',
  configuracao: 'Configuração',
  software: 'Software / bug',
  rede: 'Rede / conexão',
  acesso: 'Acesso / permissão',
  uso: 'Uso / orientação',
  fornecedor: 'Fornecedor externo',
  outro: 'Outro',
};

export const ROTULO_TIPO_SOLUCAO: Record<TipoSolucao, string> = {
  definitiva: 'Definitiva',
  paliativa: 'Paliativa (contorno)',
};

export const ROTULO_MOTIVO_CANCELAMENTO: Record<MotivoCancelamento, string> = {
  duplicado: 'Duplicado (já existe outro chamado)',
  engano: 'Aberto por engano',
  sem_retorno: 'Sem retorno do solicitante',
  outro: 'Outro',
};

export const ROTULO_AGUARDANDO: Record<AguardandoMotivo, string> = {
  peca: 'peça',
  fornecedor: 'fornecedor',
  solicitante: 'solicitante',
};

/** Status que a T.I. escolhe na lista; encerrar e cancelar têm botões próprios */
export const STATUS_EM_ATENDIMENTO: TicketStatus[] = ['aberto', 'em_andamento', 'aguardando_terceiro'];

export const chamadoEncerrado = (t: Pick<Ticket, 'status'>) => t.status === 'resolvido' || t.status === 'cancelado';

/**
 * Fonte única de "chamado em aberto": chamado de SUPORTE ainda não encerrado,
 * sem recorte de período — suporte antigo continua contando até encerrar.
 * Processo (admissão/desligamento) não conta: tem tela e contador próprios.
 * Quem chama passa os tickets do escopo que quer mostrar (lista de Chamados,
 * cartão do hub de Relatórios, menu e Início leem os da empresa ativa, sem
 * período — o mesmo número em todas essas telas). Não confundir com
 * vinculos › chamadoEmAberto, que é só "não encerrado" para listas de ficha
 * que misturam chamados e processos.
 */
export const chamadoDeSuporteEmAberto = (t: Pick<Ticket, 'tipo' | 'status'>) =>
  t.tipo === 'suporte' && !chamadoEncerrado(t);

/** Quantos chamados de suporte em aberto há na lista (regra acima) */
export const contarChamadosDeSuporteEmAberto = (tickets: readonly Pick<Ticket, 'tipo' | 'status'>[]) =>
  tickets.filter(chamadoDeSuporteEmAberto).length;

/** Rótulo do status, com o motivo da espera ("Aguardando peça") */
export function rotuloSituacao(t: Pick<Ticket, 'status' | 'aguardandoMotivo'>): string {
  if (t.status === 'aguardando_terceiro') {
    return t.aguardandoMotivo ? `Aguardando ${ROTULO_AGUARDANDO[t.aguardandoMotivo]}` : 'Aguardando';
  }
  if (t.status === 'resolvido') return 'Encerrado';
  return rotuloStatus(t.status);
}

/** Mesmas regras do banco (resolver_chamado), para avisar antes de enviar */
export function erroResolucao(d: Partial<DadosResolucao>): string | null {
  if (!d.causa) return 'Escolha a causa.';
  if ((d.solucao || '').trim().length < 10) return 'Descreva a solução com pelo menos 10 caracteres.';
  if (!d.tipo) return 'Diga se a solução é definitiva ou paliativa.';
  if (d.tipo === 'paliativa' && !(d.proximoPasso || '').trim()) return 'Solução paliativa: informe o próximo passo.';
  if (d.tempoMin !== undefined && (!Number.isFinite(d.tempoMin) || d.tempoMin < 0)) return 'Tempo gasto inválido.';
  return null;
}

export const ehProcesso = (t: Pick<Ticket, 'tipo'>) => t.tipo === 'onboarding' || t.tipo === 'offboarding';

export function erroCancelamento(
  motivo: MotivoCancelamento | '',
  detalhe: string,
  tipo: Ticket['tipo'] = 'suporte'
): string | null {
  if (!motivo) return 'Escolha o motivo.';
  if (ehProcesso({ tipo }) && !detalhe.trim()) return 'Para cancelar uma admissão ou um desligamento, descreva o motivo.';
  if (motivo === 'outro' && !detalhe.trim()) return 'Motivo "outro": descreva o motivo do cancelamento.';
  return null;
}

/**
 * Passos já feitos que mudaram cadastro, acesso ou inventário: para cancelar o
 * processo, a T.I. declara que vai revertê-los (vira lembrete). Mesma lista do banco.
 */
const TIPOS_A_REVERTER = new Set([
  'cadastro', 'conta', 'grupo_email', 'equipamento', 'acessorio', 'licenca', 'acesso_nexus',
  'encerrar_recurso', 'devolver_equipamento', 'liberar_licenca', 'entregar_linha', 'liberar_linha',
]);
export const passosAReverter = <T extends { tipo: string; status: string; titulo: string }>(itens: T[]) =>
  itens.filter((i) => i.status === 'feito' && TIPOS_A_REVERTER.has(i.tipo));

const ehTI = (papel: UserRole) => papel === 'ti_admin' || papel === 'ti_suporte';

/**
 * Suporte: quem abriu cancela (com motivo) enquanto não encerrado, mesmo depois de assumido;
 * a T.I. cancela qualquer um em aberto. Admissão/desligamento: só a T.I. (mesma regra do banco)
 */
export const podeCancelar = (t: Pick<Ticket, 'status' | 'solicitanteId' | 'tipo'>, papel: UserRole, meuId?: string) =>
  !chamadoEncerrado(t) && (ehTI(papel) || (t.tipo === 'suporte' && !!meuId && t.solicitanteId === meuId));

/** 22/12: quem abriu edita título e descrição enquanto o chamado não for encerrado (editar_meu_chamado) */
export const podeEditarMeuChamado = (t: Pick<Ticket, 'status' | 'solicitanteId' | 'tipo'>, meuId?: string) =>
  t.tipo === 'suporte' && !!meuId && t.solicitanteId === meuId && !chamadoEncerrado(t);

/** Mesmas regras do banco (editar_meu_chamado), para avisar antes de enviar */
export function erroEdicaoChamado(titulo: string, descricao: string): string | null {
  const t = titulo.trim();
  if (t.length < 3 || t.length > 150) return 'O título precisa ter de 3 a 150 caracteres.';
  if (descricao.trim().length < 5) return 'Descreva o problema (pelo menos 5 caracteres).';
  return null;
}

/** 22/12: a T.I. pediu uma resposta de quem abriu (destaque "aguardando você") */
export const aguardandoSolicitante = (t: Pick<Ticket, 'status' | 'aguardandoMotivo'>) =>
  t.status === 'aguardando_terceiro' && t.aguardandoMotivo === 'solicitante';

/** 22/12: quem abriu respondeu por último na conversa (a T.I. vê "Respondeu" na fila) */
export function solicitanteRespondeu(t: Pick<Ticket, 'status' | 'solicitanteId' | 'mensagens'>): boolean {
  if (chamadoEncerrado(t)) return false;
  const publicas = (t.mensagens || []).filter((m) => !m.ehNotaInterna);
  const ultima = publicas[publicas.length - 1];
  return !!ultima && ultima.autorId === t.solicitanteId;
}

/** Reabrir: chamado de suporte encerrado; quem abriu ou a T.I. */
export const podeReabrirChamado = (t: Pick<Ticket, 'status' | 'solicitanteId' | 'tipo'>, papel: UserRole, meuId?: string) =>
  t.tipo === 'suporte' && t.status === 'resolvido' && (ehTI(papel) || t.solicitanteId === meuId);

/** Só quem pediu avalia, e só se houve um técnico responsável diferente dele */
export const podeAvaliar = (t: Pick<Ticket, 'status' | 'solicitanteId' | 'tecnicoResponsavelId'>, meuId?: string) =>
  t.status === 'resolvido' &&
  !!meuId &&
  t.solicitanteId === meuId &&
  !!t.tecnicoResponsavelId &&
  t.tecnicoResponsavelId !== t.solicitanteId;

/**
 * 22/12: o que pede algo de quem abriu — responder (a T.I. aguarda) ou avaliar (resolvido sem nota).
 * Em "Meus chamados" vem primeiro e com destaque.
 */
export function pendenciaDoSolicitante(
  t: Pick<Ticket, 'status' | 'aguardandoMotivo' | 'solicitanteId' | 'tecnicoResponsavelId' | 'avaliacao'>,
  meuId?: string
): 'responder' | 'avaliar' | null {
  if (!meuId || t.solicitanteId !== meuId) return null;
  if (aguardandoSolicitante(t)) return 'responder';
  if (podeAvaliar(t, meuId) && !t.avaliacao) return 'avaliar';
  return null;
}

/** "1h 20min" a partir de minutos */
export function formatarTempo(min?: number): string {
  if (min === undefined || min === null) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h}h ${m}min` : `${h}h`) : `${m}min`;
}

const ROTULO_VINCULO_EVENTO: Record<string, string> = {
  equipamento: 'Equipamento',
  software: 'Software',
  colaborador: 'Colaborador relacionado',
  linha: 'Linha telefônica',
};

/**
 * 22/12: para cada evento de status que SAI de "aguardando", o motivo com que entrou
 * (o evento de saída não grava o motivo; vem do evento de entrada anterior).
 */
export function motivosAnteriores(eventos: Pick<EventoChamado, 'id' | 'tipo' | 'para' | 'detalhe' | 'criadoEm'>[]): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  let motivo: string | undefined;
  for (const e of [...eventos].filter((x) => x.tipo === 'status').sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))) {
    out[e.id] = motivo;
    motivo = e.para === 'aguardando_terceiro' ? e.detalhe || undefined : undefined;
  }
  return out;
}

/** Frase do histórico ("Status: Aberto → Em andamento") */
export function descreverEvento(e: Pick<EventoChamado, 'tipo' | 'de' | 'para' | 'detalhe'>, motivoAnterior?: string): string {
  const seta = (de?: string, para?: string) => `${de || 'nenhum'} → ${para || 'nenhum'}`;
  switch (e.tipo) {
    case 'aberto':
      return 'Chamado aberto';
    case 'status': {
      const rotulo = (s?: string, motivo?: string) =>
        s === 'aguardando_terceiro'
          ? `Aguardando${motivo ? ` ${ROTULO_AGUARDANDO[motivo as AguardandoMotivo] || motivo}` : ''}`
          : s && rotuloStatus(s);
      // 22/12: o lado "de" também diz por quem esperava ("Aguardando solicitante → Em atendimento")
      return `Status: ${seta(rotulo(e.de, motivoAnterior), rotulo(e.para, e.detalhe))}`;
    }
    case 'tecnico':
      return `Técnico: ${seta(e.de, e.para)}`;
    case 'prioridade':
      return `Prioridade: ${seta(e.de && rotuloPrioridade(e.de), e.para && rotuloPrioridade(e.para))}`;
    case 'dados':
      if (e.detalhe === 'descrição') return 'Descrição atualizada';
      return `${e.detalhe === 'categoria' ? 'Categoria corrigida' : 'Título corrigido'}: ${seta(e.de, e.para)}`;
    case 'vinculo':
      return `${ROTULO_VINCULO_EVENTO[e.detalhe || ''] || 'Vínculo'}: ${seta(e.de, e.para)}`;
    case 'resolvido':
      return 'Solução registrada; chamado encerrado';
    case 'cancelado':
      return `Cancelado: ${ROTULO_MOTIVO_CANCELAMENTO[e.detalhe as MotivoCancelamento] || e.detalhe || 'sem motivo'}`;
    case 'reaberto':
      return `Reaberto${e.detalhe ? `: ${e.detalhe}` : ''}`;
    case 'avaliado':
      return `Avaliado com ${e.para} de 5${e.detalhe ? `: ${e.detalhe}` : ''}`;
  }
}
