import { normalizar } from './processos.ts';
import { soDigitos } from './financeiro.ts';
import { cnpjValido } from './mascaras.ts';

/**
 * Lote 2 · Frente B — validação única de fornecedor, a mesma no cadastro de
 * fornecedores e no "Novo fornecedor" sem sair da cotação e do software
 * (os três abrem o mesmo FornecedorFormModal, que usa esta função).
 * Duplicado não nasce em silêncio: nome repetido (sem caixa/acento, como o
 * índice único do banco por empresa) e CNPJ repetido barram com o nome de
 * quem já existe. Nome apenas parecido avisa na tela, mas não barra.
 */
export interface FornecedorExistente {
  id: string;
  nome: string;
  cnpj?: string;
  ativo?: boolean;
}

export function validarFornecedor(
  fornecedores: FornecedorExistente[],
  dados: { nome: string; cnpj?: string },
  ignorarId?: string
): string | null {
  const nome = dados.nome.trim();
  if (!nome) return 'Informe o nome do fornecedor.';
  const repetido = fornecedores.find((f) => f.id !== ignorarId && normalizar(f.nome) === normalizar(nome));
  if (repetido)
    return repetido.ativo === false
      ? `Já existe um fornecedor com esse nome: ${repetido.nome}, que está inativo. Reative-o em Fornecedores.`
      : `Já existe um fornecedor com esse nome: ${repetido.nome}. Use o cadastro que já existe.`;
  const cnpj = (dados.cnpj || '').trim();
  if (cnpj && !cnpjValido(cnpj)) return 'CNPJ inválido: confira os 14 números.';
  const cnpjRepetido =
    soDigitos(cnpj) && fornecedores.find((f) => f.id !== ignorarId && soDigitos(f.cnpj) === soDigitos(cnpj));
  if (cnpjRepetido) return `O CNPJ já está cadastrado em ${cnpjRepetido.nome}.`;
  return null;
}
