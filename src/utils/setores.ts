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
