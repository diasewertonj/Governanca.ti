/**
 * Valores da licença que precisam andar juntos (achados A2-03 e A2-10).
 * Preço por assento: sempre que o total muda, o valor do assento muda junto — o ajuste de
 * assentos e o recebimento de compra recalculam o total a partir dele.
 */
import type { SoftwareLicense } from '../types/index.ts';

const centavos = (v: number) => Math.round(v * 100) / 100;

export function valorDoAssentoNoTotal(total: number, assentos: number): number | undefined {
  return assentos > 0 ? centavos(total / assentos) : undefined;
}

/** Dados de pagamento com o preço por assento acertado ao novo total (valor fechado: sem mudança) */
export function pagamentoComTotal(pagamento: SoftwareLicense['pagamento'], total: number, assentos: number): SoftwareLicense['pagamento'] {
  const valorAssento = valorDoAssentoNoTotal(total, assentos);
  return pagamento?.precoPorAssento && valorAssento !== undefined ? { ...pagamento, valorAssento } : pagamento;
}

/**
 * Valor na moeda depois de mudar o total de assentos (o banco faz a mesma conta): por assento
 * acompanha os assentos; valor fechado não muda sozinho. Em reais, não há.
 */
export function valorMoedaNoAjuste(pagamento: SoftwareLicense['pagamento'], antes: number, total: number): number | undefined {
  if (!pagamento?.moeda || pagamento.moeda === 'BRL') return undefined;
  const { precoPorAssento, valorMoeda } = pagamento;
  return precoPorAssento && valorMoeda != null && antes > 0 && total > 0 ? centavos((valorMoeda / antes) * total) : valorMoeda;
}

export interface GravacaoImportada {
  /** Total de assentos que a licença passa a ter */
  assentos: number;
  /** Indefinidos = não mudam */
  valor?: number;
  valorMoeda?: number;
  cobranca?: 'mensal' | 'anual';
  /** O total mudou e não dá para ajustá-lo: nem assentos nem valor mudam */
  semAjuste: boolean;
  /** Preencher na prévia antes de importar */
  falta: 'valor' | 'valorMoeda' | null;
}

/**
 * O que a importação grava sobre uma licença já cadastrada. Os assentos nunca ficam abaixo dos em
 * uso; só a cobrança própria tem valor; por assento, o total acompanha os assentos. Sem valor novo,
 * a periodicidade (mensal/anual) continua a atual, para o valor não mudar de sentido.
 */
export function importacaoDeExistente(
  licenca: Pick<SoftwareLicense, 'assentosTotais' | 'assentosAlocados' | 'valorMensal' | 'pagamento'>,
  { propria, podeAjustar }: { propria: boolean; podeAjustar: boolean },
  importado: { assentos: number; cobranca: 'mensal' | 'anual'; valor?: number; valorMoeda?: number }
): GravacaoImportada {
  const atuais = licenca.assentosTotais;
  const assentos = Math.max(importado.assentos, licenca.assentosAlocados) || atuais;
  if (assentos !== atuais && !podeAjustar) return { assentos: atuais, semAjuste: true, falta: null };
  const nada = { assentos, semAjuste: false, falta: null };
  if (!propria) return nada;

  const p = licenca.pagamento;
  const estrangeira = !!p?.moeda && p.moeda !== 'BRL';
  if (importado.valor !== undefined)
    return {
      ...nada,
      valor: importado.valor,
      valorMoeda: estrangeira ? importado.valorMoeda : undefined,
      cobranca: importado.cobranca,
      falta: estrangeira && importado.valorMoeda === undefined ? 'valorMoeda' : null,
    };
  if (p?.precoPorAssento && p.valorAssento != null) {
    if (assentos === atuais) return nada;
    return { ...nada, valor: centavos(p.valorAssento * assentos), valorMoeda: valorMoedaNoAjuste(p, atuais, assentos) };
  }
  // Valor fechado com mais assentos: o preço do plano muda e precisa ser informado (como no recebimento)
  return assentos > atuais && licenca.valorMensal > 0 ? { ...nada, falta: 'valor' } : nada;
}

/** O que a licença passa a ser quando o contrato que a paga é salvo: o valor fica no contrato */
export const PAGA_PELO_CONTRATO = {
  formaCobranca: 'contrato',
  valorMensal: 0,
  tipoCobranca: 'mensal',
  dataRenovacao: '',
  pagamento: undefined,
} satisfies Partial<SoftwareLicense>;

export type ResultadoContratoNaHora =
  | 'sem_mudanca'
  | 'contrato'
  | 'nao_salvo'
  | 'sem_o_software'
  | { falha: 'software' | 'faturas'; mensagem: string };

/**
 * "Criar contrato agora", depois da janela do contrato: só o contrato salvo com o software tira o
 * custo dele; aí as faturas próprias nascidas nesse meio-tempo são canceladas (senão o mês sai em dobro).
 */
export async function concluirContratoNaHora(d: {
  /** O software foi gravado com cobrança própria à espera do contrato */
  provisoria: boolean;
  licencaId: string;
  /** Itens do contrato salvo; null = o contrato não foi salvo */
  itens: { licencaId?: string }[] | null;
  passarAoContrato: () => Promise<string | null>;
  cancelarFaturas: () => Promise<string | null>;
}): Promise<ResultadoContratoNaHora> {
  if (!d.provisoria) return 'sem_mudanca';
  if (!d.itens) return 'nao_salvo';
  if (!d.itens.some((i) => i.licencaId === d.licencaId)) return 'sem_o_software';
  // Uma segunda tentativa antes de avisar
  const tentar = async (f: () => Promise<string | null>) => ((await f()) ? f() : null);
  const software = await tentar(d.passarAoContrato);
  if (software) return { falha: 'software', mensagem: software };
  const faturas = await tentar(d.cancelarFaturas);
  return faturas ? { falha: 'faturas', mensagem: faturas } : 'contrato';
}
