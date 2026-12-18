// Lote 1 · Frente A — setores padrão (decisão do dono, 18/12/2026).
// O CÓDIGO é a identidade única do setor: nome parecido com código diferente é
// outro setor (era assim que "Operações/OPE" das boas-vindas duplicava o
// "Operações e Logística/OPS" semeado na criação da empresa). Esta lista é a
// mesma que criar_empresa_inicial() semeia no banco — nome e código idênticos —
// e as boas-vindas casam o que já existe só pelo código.

export interface SetorPadrao {
  nome: string;
  codigo: string;
  descricao: string;
}

/** Setores semeados na empresa nova (criar_empresa_inicial) e sugeridos nas boas-vindas */
export const SETORES_PADRAO: SetorPadrao[] = [
  { nome: 'Tecnologia da Informação', codigo: 'TI', descricao: 'Tecnologia da informação' },
  { nome: 'Recursos Humanos', codigo: 'RH', descricao: 'Recursos humanos' },
  { nome: 'Financeiro & Controladoria', codigo: 'FIN', descricao: 'Contas, pagamentos e orçamento' },
  { nome: 'Comercial & Vendas', codigo: 'COM', descricao: 'Vendas e atendimento a clientes' },
  { nome: 'Operações e Logística', codigo: 'OPS', descricao: 'Produção, logística e serviços' },
  { nome: 'Administrativo', codigo: 'ADM', descricao: 'Administração e apoio' },
];

/** Código comparável: sem espaços nas pontas e em maiúsculas */
export const codigoSetor = (codigo: string | undefined | null): string => (codigo || '').trim().toUpperCase();

/** Já existe setor com este código? (identidade é o código, não o nome) */
export const setorJaExiste = (setores: { codigo: string }[], codigo: string): boolean =>
  setores.some((s) => codigoSetor(s.codigo) === codigoSetor(codigo));

/** Nome comparável: sem acento, sem caixa e com espaços únicos (homônimo de verdade) */
export const nomeSetorComparavel = (nome: string): string =>
  nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export interface SetorExistente {
  id: string;
  nome: string;
  codigo: string;
  ativo: boolean;
}

export type ValidacaoSetor =
  | { ok: true; nome: string; codigo: string }
  | { ok: false; erro: string; existente?: SetorExistente };

/**
 * Lote 2 · Frente B — validação única de setor novo, a mesma em Empresa e
 * configurações › Setores e no "Novo setor" dentro do formulário do colaborador.
 * O código é a identidade (único por empresa no banco): código repetido não
 * cria outro setor, aponta o existente. Nome idêntico (sem acento/caixa) com
 * código diferente é homônimo e também não nasce em silêncio; nome apenas
 * parecido com código diferente segue sendo outro setor (Lote 1).
 */
export function validarNovoSetor(setores: SetorExistente[], nomeBruto: string, codigoBruto: string): ValidacaoSetor {
  const nome = nomeBruto.trim().replace(/\s+/g, ' ');
  const codigo = codigoSetor(codigoBruto);
  if (!nome) return { ok: false, erro: 'Informe o nome do setor.' };
  if (!codigo) return { ok: false, erro: 'Informe a sigla do setor.' };
  if (codigo.length > 5) return { ok: false, erro: 'A sigla do setor tem no máximo 5 caracteres.' };
  const mesmoCodigo = setores.find((s) => codigoSetor(s.codigo) === codigo);
  if (mesmoCodigo) {
    return {
      ok: false,
      existente: mesmoCodigo,
      erro: mesmoCodigo.ativo
        ? `A sigla ${codigo} já é do setor ${mesmoCodigo.nome}. Use o setor que já existe.`
        : `A sigla ${codigo} já é do setor ${mesmoCodigo.nome}, que está inativo. Reative-o em Empresa e configurações › Setores.`,
    };
  }
  const homonimo = setores.find((s) => nomeSetorComparavel(s.nome) === nomeSetorComparavel(nome));
  if (homonimo) {
    return {
      ok: false,
      existente: homonimo,
      erro: `Já existe um setor chamado ${homonimo.nome} (${codigoSetor(homonimo.codigo)}). Use o setor que já existe em vez de criar um homônimo.`,
    };
  }
  return { ok: true, nome, codigo };
}
