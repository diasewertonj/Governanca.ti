/**
 * Seção 47 · Dados públicos lidos pela landing e pelas páginas legais, com a chave pública
 * (anon): planos do site e dados do fornecedor. Sem login e sem o cliente do Supabase,
 * para a landing continuar leve.
 */
export const URL_BANCO = import.meta.env.VITE_SUPABASE_URL as string | undefined;
export const CHAVE_PUBLICA = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Versão dos Termos de uso, da Política de privacidade e do Acordo de tratamento (sobem juntas) */
export const VERSAO_TERMOS = '1.0';
export const VIGENTE_DESDE = '2026-12-03';

export interface PlanoSite {
  id: string;
  nome: string;
  descricao: string | null;
  /** null = sem preço definido ("Sob consulta") */
  preco_assento: number | null;
  minimo_assentos: number;
  limite_empresas: number | null;
  inclui: string[];
  destaque: boolean;
}

export interface Fornecedor {
  razao_social: string | null;
  nome_fantasia: string | null;
  cnpj: string | null;
  endereco: string | null;
  foro: string | null;
  encarregado_nome: string | null;
  encarregado_email: string | null;
  suporte_email: string | null;
}

async function rpc<T>(fn: string): Promise<T> {
  if (!URL_BANCO || !CHAVE_PUBLICA) throw new Error('sem banco');
  const r = await fetch(`${URL_BANCO}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${CHAVE_PUBLICA}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()) as T;
}

export const normalizarPlano = (p: PlanoSite): PlanoSite => ({
  ...p,
  preco_assento: p.preco_assento == null || Number(p.preco_assento) <= 0 ? null : Number(p.preco_assento),
  minimo_assentos: Number(p.minimo_assentos) || 1,
  limite_empresas: p.limite_empresas == null ? null : Number(p.limite_empresas),
  inclui: p.inclui || [],
});

export const planosSite = async (): Promise<PlanoSite[]> => (await rpc<PlanoSite[]>('planos_site')).map(normalizarPlano);

export const fornecedorPublico = async (): Promise<Fornecedor | null> => rpc<Fornecedor | null>('fornecedor_publico');

export const precoTexto = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const dataBr = (iso: string) => iso.split('-').reverse().join('/');
