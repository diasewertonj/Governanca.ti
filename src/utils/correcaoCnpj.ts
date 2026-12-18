// Lote 2 · Frente A — o que a busca de CNPJ faz com a razão social e o nome
// fantasia da empresa (boas-vindas, Empresa e configurações e Nova empresa).
// Regra única: campo vazio preenche; razão social já preenchida e diferente
// da achada só troca com confirmação de quem está na tela (antes, nas
// boas-vindas e nas configurações ela nunca corrigia, e em Nova empresa
// sobrescrevia sem perguntar). Quem chama mostra o diálogo `confirmar`.

export interface NomeEmpresa {
  razaoSocial?: string;
  nomeFantasia?: string;
}

export interface CorrecaoCnpj {
  /** Preencher direto, sem perguntar (campo estava vazio) */
  razaoSocial?: string;
  nomeFantasia?: string;
  /** Razão social preenchida e diferente da achada: perguntar antes de trocar */
  confirmar?: { atual: string; nova: string };
}

const comparavel = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export function correcaoDoCnpj(atual: NomeEmpresa, achado: NomeEmpresa): CorrecaoCnpj {
  const saida: CorrecaoCnpj = {};
  const razaoAtual = (atual.razaoSocial || '').trim();
  const razaoAchada = (achado.razaoSocial || '').trim();
  if (razaoAchada) {
    if (!razaoAtual) saida.razaoSocial = razaoAchada;
    else if (comparavel(razaoAtual) !== comparavel(razaoAchada)) saida.confirmar = { atual: razaoAtual, nova: razaoAchada };
  }
  const fantasiaAtual = (atual.nomeFantasia || '').trim();
  const fantasiaAchada = (achado.nomeFantasia || '').trim();
  if (fantasiaAchada && !fantasiaAtual) saida.nomeFantasia = fantasiaAchada;
  return saida;
}

/** Texto do diálogo de confirmação da troca da razão social */
export const mensagemCorrecaoCnpj = (c: { atual: string; nova: string }) => ({
  titulo: 'Corrigir a razão social?',
  mensagem: `A busca do CNPJ achou "${c.nova}". Hoje está "${c.atual}". Trocar pela razão social da busca?`,
  confirmar: 'Usar a da busca',
  cancelar: 'Manter a atual',
});
