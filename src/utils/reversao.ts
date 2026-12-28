// A1-02 · O que precisa ser desfeito em cada passo feito quando o processo é cancelado.
// Mesmo texto do banco (processo_acao_reversao, migration 20270146000000).
import type { ProcessoItem } from '../types/index.ts';

type Item = Pick<ProcessoItem, 'tipo' | 'titulo' | 'destino'>;

/** p_dados de desfazer_item_processo; ja_ajustado e inativar só em processo cancelado */
export interface DadosDesfazer {
  liberar_licenca_id?: string;
  ja_ajustado?: 'true';
  inativar?: 'true';
}

/** Passos que o Nexus não reverte sozinho: "Reverter" só registra que a T.I. desfez por fora */
export const REVERSAO_SO_REGISTRA: ReadonlySet<string> = new Set(['cadastro', 'acesso_nexus', 'tarefa', 'email', 'dados_drive']);

/** Só nestes erros do banco há saída: inativar a pessoa ou fechar o que a ficha já resolveu */
export function saidaDoImpasse(erro: string): 'inativar' | 'ajustado' | null {
  if (/O login no Nexus ainda está ativo|O cadastro ainda está ativo/.test(erro)) return 'inativar';
  if (/ajuste (pela ficha|por lá)|pela ficha d[oa] |já está desligada|linha foi cancelada|licença não existe mais|foi assinado/.test(erro)) return 'ajustado';
  return null;
}

/** Cadastro e acesso de quem já existia não se revertem: o banco os deixa "Mantido" ao cancelar */
export const notaMantido = (tipo: string) => (tipo === 'cadastro' || tipo === 'acesso_nexus' ? ' (pode ficar Mantido se a pessoa já existia)' : '');

export function acaoDeReversao(item: Item, pessoa?: string, acessorio = false): string {
  const quem = pessoa || 'outra pessoa';
  const d = item.destino;
  switch (item.tipo) {
    case 'cadastro':
      return 'inativar o cadastro em Pessoas';
    case 'conta':
      return 'apagar ou bloquear a conta criada, no sistema de origem';
    case 'grupo_email':
      return 'tirar a pessoa do grupo';
    case 'equipamento':
      return 'recolher o equipamento';
    case 'acessorio':
      return 'recolher o acessório';
    case 'licenca':
      return 'liberar o assento da licença';
    case 'acesso_nexus':
      return 'bloquear o login em Pessoas e acessos';
    case 'entregar_linha':
      return 'recolher a linha';
    case 'tarefa':
      return item.titulo.trim().toLowerCase().startsWith('bloquear acesso') ? 'desbloquear a entrada no Microsoft 365 / Google Workspace' : 'desfazer a tarefa';
    case 'email':
      if (d === 'redirecionar') return `tirar o encaminhamento para ${quem}`;
      if (d === 'compartilhada') return `voltar a caixa ao normal e tirar o acesso de ${quem}`;
      if (d === 'resposta_automatica') return 'desligar a resposta automática';
      if (d === 'transferir') return `desfazer a transferência para ${quem}`;
      if (d === 'excluir') return 'restaurar a caixa excluída';
      return 'conferir a caixa e devolver o acesso à pessoa';
    case 'dados_drive':
      if (d === 'transferir') return `devolver os arquivos e tirar o acesso de ${quem}`;
      if (d === 'excluir') return 'restaurar os arquivos excluídos';
      return 'conferir e devolver os arquivos à pessoa';
    case 'encerrar_recurso': {
      const acao = acessorio
        ? 'entregar o acessório de novo'
        : d === 'suspender'
          ? 'reativar a conta no sistema de origem'
          : d === 'excluir'
            ? 'recriar ou restaurar a conta no sistema de origem'
            : d === 'transferir'
              ? `devolver a conta e tirar o acesso de ${quem}`
              : 'conferir a conta no sistema de origem';
      return `${acao} (a observação da ficha não volta: confira)`;
    }
    case 'devolver_equipamento':
      return 'entregar o equipamento de volta à pessoa';
    case 'liberar_licenca':
      return 'devolver a licença à pessoa';
    case 'liberar_linha':
      return 'devolver a linha à pessoa';
    default:
      return 'desfazer';
  }
}
