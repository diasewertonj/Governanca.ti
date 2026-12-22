// Ajustes da admissão: descrição curta do pedido e casamento conta ↔ licença.
import type { SoftwareLicense } from '../types/index.ts';
import { licencaAtiva } from './licencas.ts';

/** Descrição curta do chamado de admissão (o resto já fica organizado no pedido) */
export function descricaoAdmissao(d: { nome: string; cargo: string; setor?: string; gestor?: string; inicio: string }): string {
  const partes = [`Admissão de ${d.nome.trim()}`, d.cargo.trim(), d.setor].filter(Boolean).join(' · ');
  // 22/12: "Gestor(a): X" em frase própria (antes "; gestor: X" colado no início confundia)
  return `${partes}. Início em ${d.inicio}.${d.gestor ? ` Gestor(a): ${d.gestor}.` : ''}`;
}

/** Minúsculas, sem acentos e sem pontuação: "Microsoft 365" = "microsoft-365" */
export const normalizarNome = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Licença cadastrada que corresponde à conta pedida ("Microsoft 365" casa com
 * "Microsoft 365 E5 Enterprise"). Prefere o nome exato; senão, o nome da licença
 * que começa com o da conta (ou o contrário). Mais de uma candidata: nenhuma
 * (quem escolhe o plano é a pessoa, na lista de licenças da admissão).
 */
export function licencaDaConta<T extends { nome: string }>(nomeConta: string, licencas: T[]): T | undefined {
  const alvo = normalizarNome(nomeConta);
  if (!alvo) return undefined;
  const exata = licencas.find((l) => normalizarNome(l.nome) === alvo);
  if (exata) return exata;
  const parecidas = licencas.filter((l) => {
    const n = normalizarNome(l.nome);
    return n.startsWith(`${alvo} `) || alvo.startsWith(`${n} `);
  });
  return parecidas.length === 1 ? parecidas[0] : undefined;
}

export const assentosLivres = (l: Pick<SoftwareLicense, 'assentosTotais' | 'assentosAlocados'>) =>
  Math.max(0, l.assentosTotais - l.assentosAlocados);

/**
 * Licenças que a admissão oferece como sugestão: cadastradas, ativas e com
 * assento livre, em ordem alfabética. Licença inativa ou lotada não entra —
 * pedir o que não dá para alocar só gera passo travado no checklist.
 */
export function sugestoesLicencasAdmissao(licencas: SoftwareLicense[]): SoftwareLicense[] {
  return licencas
    .filter((l) => licencaAtiva(l) && assentosLivres(l) > 0)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Licenças oferecidas fora da lista de contas da admissão: a licença que já é
 * a da conta do catálogo (Microsoft 365 → plano cadastrado) não aparece de
 * novo como item separado — marcar a conta já ocupa o assento dela. Com mais
 * de um plano da plataforma, os planos ficam na lista para escolha.
 */
export function licencasSemConta<T extends { id: string; nome: string }>(
  sugestoes: T[],
  nomesContas: string[],
  licencasAtivas: T[]
): T[] {
  const jaNaConta = new Set(
    nomesContas.map((nome) => licencaDaConta(nome, licencasAtivas)?.id).filter((id): id is string => !!id)
  );
  return sugestoes.filter((l) => !jaNaConta.has(l.id));
}

/**
 * Último dia padrão do desligamento: daqui a 5 dias, mas nunca antes da
 * admissão (pessoa admitida no futuro não pode sair antes de entrar — o
 * formulário nascia com erro e o calendário não selecionava).
 */
export function ultimoDiaPadrao(dataAdmissao: string | undefined, hojeIso: string): string {
  const daquiA5 = new Date(`${hojeIso}T12:00:00`);
  daquiA5.setDate(daquiA5.getDate() + 5);
  const padrao = `${daquiA5.getFullYear()}-${String(daquiA5.getMonth() + 1).padStart(2, '0')}-${String(daquiA5.getDate()).padStart(2, '0')}`;
  return dataAdmissao && dataAdmissao > padrao ? dataAdmissao : padrao;
}
