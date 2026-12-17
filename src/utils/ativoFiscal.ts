// =============================================================================
// 17/12 · Dados fiscais vindos da planilha da ONKOS (série, emissão, CNPJ do
// emitente, IPI e o PDF da nota no Google Drive).
// =============================================================================
import { avisoMascara } from './mascaras.ts';

/** Número de um campo fiscal: aceita número ou texto ("691.18", "691,18", "R$ 1.234,56") */
export function numeroFiscal(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string') return undefined;
  let t = v.replace(/[^\d,.-]/g, '');
  if (!t) return undefined;
  // Com vírgula: padrão brasileiro (ponto = milhar). Sem vírgula: ponto decimal.
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** Id de arquivo do Google Drive: só letras, números, "_" e "-" */
const ID_DRIVE = /^[A-Za-z0-9_-]{10,200}$/;

/** Link para abrir o PDF da nota no Drive; null quando o id não parece válido */
export function linkNotaDrive(id?: string | null): string | null {
  const t = (id || '').trim();
  return ID_DRIVE.test(t) ? `https://drive.google.com/file/d/${t}/view` : null;
}

/**
 * Erro (bloqueia salvar) do CNPJ do fornecedor: só quando preenchido, inválido e
 * diferente do que já estava gravado (dado importado não trava a edição do resto).
 */
export function erroCnpjFornecedor(valor: string, original = ''): string | null {
  if (!valor.trim()) return null;
  const so = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (original && so(valor) === so(original)) return null;
  return avisoMascara('cnpj', valor);
}
