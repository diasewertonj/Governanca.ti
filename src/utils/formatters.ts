/**
 * Utilitários de Formatação e Regras de Negócio
 */

// Rótulos de chamados. Os valores seguem os CHECKs do banco (critica,
// aguardando_terceiro); o texto exibido mantém a linguagem da equipe.
const ROTULO_STATUS: Record<string, string> = {
  aberto: 'Aberto',
  em_andamento: 'Em atendimento',
  aguardando_terceiro: 'Aguardando',
  resolvido: 'Encerrado', // Fase 10: encerrado com solução registrada
  cancelado: 'Cancelado',
};

const ROTULO_PRIORIDADE: Record<string, string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  critica: 'Urgente',
};

export const rotuloStatus = (status: string): string => ROTULO_STATUS[status] || status.replace(/_/g, ' ');
export const rotuloPrioridade = (prioridade: string): string => ROTULO_PRIORIDADE[prioridade] || prioridade;

/**
 * "1 termo" / "2 termos": número + palavra no singular ou plural.
 * Sem `forma`, o plural é a palavra + "s" (serve para a maioria; passe a forma
 * quando for irregular: plural(n, 'pedido aguardando', 'pedidos aguardando')).
 */
export const plural = (n: number, singular: string, forma?: string): string =>
  `${n} ${n === 1 || n === -1 ? singular : (forma ?? `${singular}s`)}`;

export const formatCurrency =(val: number, moeda: 'BRL' | 'USD' | 'EUR' = 'BRL'): string => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: moeda,
  }).format(val);
};

/** Meia-noite em UTC: é uma data só-dia que o banco guardou numa coluna timestamptz */
const MEIA_NOITE_UTC = /^(\d{4}-\d{2}-\d{2})[T ]00:00:00(?:\.0+)?(?:Z|[+-]00(?::?00)?)$/;

/**
 * Dia LOCAL ('AAAA-MM-DD') de uma data ou data-hora vinda do app ou do banco.
 * - 'AAAA-MM-DD' fica como está (nunca passa por new Date, que lê em UTC);
 * - 'AAAA-MM-DDT00:00:00+00:00' é uma data só-dia gravada em coluna timestamptz
 *   (ex.: termos.data_emissao): vale o próprio dia, não o dia anterior no Brasil;
 * - qualquer outra data-hora vira o dia no fuso de quem vê.
 */
export const diaLocal = (valor?: string | null): string => {
  if (!valor) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor;
  const m = MEIA_NOITE_UTC.exec(valor);
  if (m) return m[1];
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? valor.slice(0, 10) : isoLocal(d);
};

/** Data para exibir (dd/mm/aaaa) de data só-dia ou data-hora, sempre no dia local certo */
export const formatDate = (dateString?: string | null): string => {
  if (!dateString) return '-';
  const dia = diaLocal(dateString);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return dateString;
  const [year, month, day] = dia.split('-');
  return `${day}/${month}/${year}`;
};

export const formatDateTime = (dateString?: string): string => {
  if (!dateString) return '-';
  try {
    const d = new Date(dateString);
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateString;
  }
};

export interface WarrantyStatus {
  status: 'valida' | 'expirando' | 'expirada' | 'sem_data';
  label: string;
  diasRestantes: number;
}

/** Dias de antecedência do alerta de garantia */
export const DIAS_ALERTA_GARANTIA = 30;

/**
 * 'AAAA-MM-DD' como data local. `new Date('AAAA-MM-DD')` é lido em UTC e,
 * no Brasil, vira o dia anterior (a contagem ficava com 1 dia a menos).
 */
export const dataLocal = (iso: string): Date => {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  return new Date(ano, (mes || 1) - 1, dia || 1);
};

/** Data local como 'AAAA-MM-DD' (toISOString() usa UTC e, à noite no Brasil, já é o dia seguinte) */
export const isoLocal = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Dias de hoje até a data 'AAAA-MM-DD' (negativo se já passou) */
export const diasAte = (iso: string, agora: Date = new Date()): number => {
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  // round: absorve a hora a mais/a menos de um eventual horário de verão
  return Math.round((dataLocal(iso).getTime() - hoje.getTime()) / 86_400_000);
};

/** Data do lembrete: `dias` antes do prazo, mas nunca antes de hoje */
export const dataDoLembrete = (prazo: string, dias: number, agora: Date = new Date()): string => {
  const p = dataLocal(prazo);
  const antes = new Date(p.getFullYear(), p.getMonth(), p.getDate() - dias);
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return isoLocal(antes.getTime() < hoje.getTime() ? hoje : antes);
};

export const getWarrantyStatus = (dataGarantia?: string, agora: Date = new Date()): WarrantyStatus => {
  if (!dataGarantia) {
    return { status: 'sem_data', label: 'Sem data de garantia', diasRestantes: 0 };
  }

  const diffDays = diasAte(dataGarantia, agora);

  if (diffDays < 0) {
    return { status: 'expirada', label: 'Garantia expirada', diasRestantes: diffDays };
  } else if (diffDays <= DIAS_ALERTA_GARANTIA) {
    return {
      status: 'expirando',
      label: `Expira em ${diffDays} dias`,
      diasRestantes: diffDays,
    };
  } else {
    return {
      status: 'valida',
      label: `Em garantia (${diffDays} dias)`,
      diasRestantes: diffDays,
    };
  }
};

export const formatChaveNFe = (chave?: string): string => {
  if (!chave || chave.length !== 44) return chave || '-';
  return chave.replace(/(\d{4})/g, '$1 ').trim();
};
