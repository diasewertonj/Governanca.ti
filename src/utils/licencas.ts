// Lote 1 (L3–L5): regras da licença, as mesmas na tela e no banco.
import type { AtribuicaoLicenca, Contrato, SoftwareLicense } from '../types/index.ts';
import { DIAS_VENCENDO, vencendoEm30Dias } from './vencimentos.ts';

export const licencaAtiva = (l: Pick<SoftwareLicense, 'status'>) => (l.status || 'ativa') === 'ativa';

export interface DadosLicencaForm {
  nome: string;
  fornecedorId: string;
  assentosTotais: number;
  emUso: number;
  /** Só é validada quando a licença tem custo próprio (sem contrato) */
  dataRenovacao: string;
  /** Na edição, a data antiga pode já ter passado: só valida se mudou */
  renovacaoMudou: boolean;
  pagaPorContrato: boolean;
  /** Seção 6: sem custo dispensa fornecedor e renovação */
  semCusto?: boolean;
}

export function erroLicenca(d: DadosLicencaForm, hoje: string): string | null {
  if (!d.nome.trim()) return 'Informe o nome do software.';
  if (!d.fornecedorId && !d.semCusto) return 'Escolha o fornecedor (ou cadastre um novo).';
  if (!Number.isFinite(d.assentosTotais) || d.assentosTotais < 1) return 'A quantidade de assentos deve ser no mínimo 1.';
  if (d.assentosTotais < d.emUso) {
    return `O total de assentos (${d.assentosTotais}) não pode ser menor que os ${d.emUso} em uso.`;
  }
  if (!d.pagaPorContrato && !d.semCusto) {
    if (!d.dataRenovacao) return 'Informe a data de renovação.';
    // Licença já vencida pode ser registrada (regularização): a tela avisa, não bloqueia.
    void hoje;
  }
  return null;
}

/** Dias entre hoje e a data (negativo = já passou); null sem data válida */
export function diasAte(data: string | undefined, hoje: string): number | null {
  if (!data) return null;
  const a = Date.parse(`${data.slice(0, 10)}T12:00:00`);
  const b = Date.parse(`${hoje.slice(0, 10)}T12:00:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((a - b) / 86400000);
}

/**
 * Vencimento próximo (decisão 2): até 30 dias, inclusive. O critério mora
 * em utils/vencimentos (fonte única); aqui só o nome que as telas já usam.
 */
export const DIAS_VENCIMENTO_PROXIMO = DIAS_VENCENDO;

export function vencimentoProximo(data: string | undefined, hoje: string): boolean {
  return vencendoEm30Dias(data, hoje);
}

export interface SeloRenovacao {
  texto: string;
  classe: 'selo-problema' | 'selo-atencao' | 'selo-info';
  dias: number;
}

/** Selo de vencimento da licença/contrato: vencida, vence hoje ou em X dias (até 90) */
export function seloRenovacao(data: string | undefined, hoje: string): SeloRenovacao | null {
  const dias = diasAte(data, hoje);
  if (dias === null) return null;
  if (dias < 0) return { texto: dias === -1 ? 'Venceu ontem' : `Vencida há ${-dias} dias`, classe: 'selo-problema', dias };
  if (dias === 0) return { texto: 'Vence hoje', classe: 'selo-problema', dias };
  if (dias === 1) return { texto: 'Vence amanhã', classe: 'selo-atencao', dias };
  if (dias <= 30) return { texto: `Vence em ${dias} dias`, classe: 'selo-atencao', dias };
  if (dias <= 90) return { texto: `Vence em ${dias} dias`, classe: 'selo-info', dias };
  return null;
}

/** Quantidade contratada do contrato aberto mais recente que cobre a licença (nula = não informada) */
export function quantidadeContratadaDaLicenca(licencaId: string, contratos: Contrato[]): number | null {
  const candidatos = contratos
    .filter((c) => c.status !== 'encerrado')
    .map((c) => ({ c, item: c.itens.find((i) => i.licencaId === licencaId && i.quantidadeContratada != null) }))
    .filter((x) => x.item)
    .sort((a, b) => b.c.inicio.localeCompare(a.c.inicio));
  return candidatos[0]?.item?.quantidadeContratada ?? null;
}

export const PODE_AJUSTAR_ASSENTOS = ['ti_admin'];

/** Regras do ajuste do total de assentos (o banco repete todas; aqui só dá a resposta rápida e vale no modo demonstração) */
export function erroAjusteAssentos(d: {
  licenca: Pick<SoftwareLicense, 'status' | 'assentosTotais' | 'assentosAlocados' | 'formaCobranca'>;
  total: number;
  valorMensal?: number;
  motivo: string;
  papel?: string;
  quantidadeContratada: number | null;
}): string | null {
  if (!PODE_AJUSTAR_ASSENTOS.includes(d.papel || '')) return 'Só o administrador da T.I. ajusta o total de assentos.';
  if (d.motivo.trim().length < 5) return 'Informe o motivo do ajuste (mínimo 5 caracteres).';
  if (!Number.isInteger(d.total) || d.total < 0) return 'Informe um total de assentos válido.';
  if (!licencaAtiva(d.licenca)) return 'Licença inativa não muda de total. Reative-a antes.';
  if (d.total < d.licenca.assentosAlocados) {
    return `Assentos totais (${d.total}) não podem ser menos que os ${d.licenca.assentosAlocados} em uso.`;
  }
  const mudou = d.total !== d.licenca.assentosTotais;
  if (mudou && d.licenca.formaCobranca === 'contrato' && d.quantidadeContratada != null && d.total > d.quantidadeContratada) {
    return `Acima do contratado (${d.quantidadeContratada}). Faça um aditivo/renovação do contrato com a nova quantidade ou um pedido de compra.`;
  }
  if (mudou && (d.licenca.formaCobranca || 'propria') === 'propria' && (d.valorMensal == null || !(d.valorMensal >= 0))) {
    return 'Informe o novo valor da licença.';
  }
  return null;
}

/** Valor sugerido ao mudar o total na cobrança própria: proporcional ao total antigo, em centavos */
export function valorProporcional(valorAtual: number, totalAntigo: number, totalNovo: number): number {
  if (!(totalAntigo > 0)) return Math.round(valorAtual * 100) / 100;
  return Math.round((valorAtual / totalAntigo) * totalNovo * 100) / 100;
}

/** Histórico de assentos mais recente primeiro (em aberto antes dos encerrados) */
export function historicoAssentos(
  atribuicoes: AtribuicaoLicenca[],
  filtro: { licencaId?: string; colaboradorId?: string }
): AtribuicaoLicenca[] {
  return atribuicoes
    .filter(
      (a) =>
        (!filtro.licencaId || a.licencaId === filtro.licencaId) &&
        (!filtro.colaboradorId || a.colaboradorId === filtro.colaboradorId)
    )
    .sort((a, b) => {
      if (!a.fim !== !b.fim) return a.fim ? 1 : -1;
      return (b.fim || b.inicio || '').localeCompare(a.fim || a.inicio || '');
    });
}
