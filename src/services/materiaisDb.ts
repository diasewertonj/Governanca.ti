// =============================================================================
// Material de apoio · acesso ao banco e ao Storage (tabelas materiais_apoio e
// materiais_vinculos, migração 20270104000000). As regras de quem vê e edita
// ficam no banco (RLS); aqui só se chama o que o banco permite.
// =============================================================================
import { supabase, isSupabaseConfigured } from './supabase';
import { caminhosDeImagem, extrairVinculos, textoDoConteudo, type AudienciaMaterial, type NoDoc, type TipoVinculo } from '../utils/materiaisConteudo.ts';
import { empresaDaTela } from './empresaDaTela.ts';

export interface MaterialResumo {
  id: string;
  titulo: string;
  categoria: string;
  publicado: boolean;
  /** Quem alcança publicado; antes da migration do Lote 2, tudo é 'empresa' */
  audiencia: AudienciaMaterial;
  autorId: string;
  atualizadoEm: string;
  /** Arquivado: fora da lista, das fichas e das sugestões; dá para restaurar */
  arquivado: boolean;
  /** Texto corrido do conteúdo, para busca na lista e sugestão no chamado */
  textoBusca: string;
}

export interface MaterialCompleto extends MaterialResumo {
  conteudo: NoDoc;
}

export interface NovoMaterial {
  id?: string;
  titulo: string;
  categoria: string;
  conteudo: NoDoc;
  publicado: boolean;
  audiencia: AudienciaMaterial;
}

const BUCKET = 'documentos';
const LIMITE_IMAGEM_BYTES = 5 * 1024 * 1024;
const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp'];

/** Cliente sem tipagem para as tabelas novas (ainda fora de database.types.ts) */
type Linha = Record<string, unknown>;
interface Resposta<T> {
  data: T | null;
  error: { message: string } | null;
}
interface Consulta extends PromiseLike<Resposta<Linha[]>> {
  eq(coluna: string, valor: unknown): Consulta;
  in(coluna: string, valores: unknown[]): Consulta;
  is(coluna: string, valor: null): Consulta;
  not(coluna: string, operador: string, valor: null): Consulta;
  order(coluna: string, opcoes: { ascending: boolean }): Consulta;
  limit(n: number): Consulta;
  single(): Promise<Resposta<Linha>>;
  select(colunas?: string): Consulta;
}
interface TabelaSemTipo {
  select(colunas: string): Consulta;
  insert(valor: Linha | Linha[]): { select(colunas: string): { single(): Promise<Resposta<Linha>> } } & PromiseLike<Resposta<Linha[]>>;
  update(valor: Linha): Consulta;
  delete(): Consulta;
}

function cliente(): { from(tabela: string): TabelaSemTipo; rpc(nome: string, args: Linha): PromiseLike<Resposta<unknown>>; auth: { getUser(): Promise<{ data: { user: { id: string } | null } }> }; storage: { from(b: string): { upload(c: string, f: File, o: Linha): PromiseLike<Resposta<unknown>>; createSignedUrl(c: string, s: number): PromiseLike<Resposta<{ signedUrl: string }>>; remove(c: string[]): PromiseLike<Resposta<unknown>> } } } {
  if (!isSupabaseConfigured || !supabase) throw new Error('Banco não configurado.');
  return supabase as unknown as ReturnType<typeof cliente>;
}

const semErro = <T>(r: Resposta<T>): T => {
  if (r.error) {
    if (/audiencia/.test(r.error.message))
      throw new Error('A audiência "só a T.I." precisa da migration do Lote 2 no banco. Nada foi publicado para a empresa no lugar.');
    throw new Error(r.error.message);
  }
  return r.data as T;
};

const paraResumo = (l: Linha, audiencia?: unknown): MaterialResumo => ({
  id: String(l.id),
  titulo: String(l.titulo),
  categoria: String(l.categoria),
  publicado: Boolean(l.publicado),
  audiencia: (audiencia ?? l.audiencia) === 'ti' ? 'ti' : 'empresa',
  autorId: String(l.autor_id),
  atualizadoEm: String(l.atualizado_em),
  arquivado: Boolean(l.arquivado_em),
  textoBusca: textoDoConteudo(l.conteudo as NoDoc | undefined),
});

/**
 * Audiência em consulta à parte: antes da migration do Lote 2 a coluna não
 * existe e a lista segue funcionando (tudo 'empresa', como era). Depois dela,
 * o valor vem do banco — a RLS é quem decide o que cada papel alcança.
 */
async function audiencias(db: ReturnType<typeof cliente>): Promise<Map<string, unknown>> {
  const r = await (db.from('materiais_apoio').select('id,audiencia') as unknown as PromiseLike<Resposta<Linha[]>>);
  return new Map((r.data ?? []).map((l) => [String(l.id), l.audiencia]));
}

/** Avisa o app (menu) que materiais foram criados, publicados ou excluídos */
export const EVENTO_MATERIAIS = 'nexus:materiais';
const avisarMateriais = () => window.dispatchEvent(new Event(EVENTO_MATERIAIS));

/**
 * 22/12: há ao menos 1 material que este login vê? Fora da T.I. a RLS só
 * devolve o publicado para a empresa e o de autoria da pessoa. Busca 1 id.
 */
export async function temMaterialVisivel(): Promise<boolean> {
  const db = cliente();
  const linhas = semErro(await (db.from('materiais_apoio').select('id').is('arquivado_em', null).limit(1) as unknown as PromiseLike<Resposta<Linha[]>>));
  return (linhas ?? []).length > 0;
}

/** Lista os materiais que o banco deixa este login ver (sem arquivados) */
export async function listarMateriais(): Promise<MaterialResumo[]> {
  const db = cliente();
  const [linhas, mapa] = await Promise.all([
    (async () =>
      semErro(
        await (db.from('materiais_apoio').select('id,titulo,categoria,publicado,autor_id,atualizado_em,conteudo').is('arquivado_em', null).order('atualizado_em', { ascending: false }) as unknown as PromiseLike<Resposta<Linha[]>>)
      ))(),
    audiencias(db),
  ]);
  return (linhas ?? []).map((l) => paraResumo(l, mapa.get(String(l.id))));
}

/** Arquivados que este login pode restaurar: a T.I. vê todos; os demais, só os próprios */
export async function listarArquivados(ehTI: boolean): Promise<MaterialResumo[]> {
  const db = cliente();
  let consulta = db.from('materiais_apoio').select('id,titulo,categoria,publicado,autor_id,atualizado_em,arquivado_em,conteudo').not('arquivado_em', 'is', null);
  if (!ehTI) {
    const user = (await db.auth.getUser()).data.user;
    if (!user) return [];
    consulta = consulta.eq('autor_id', user.id);
  }
  const [linhas, mapa] = await Promise.all([
    (async () => semErro(await (consulta.order('arquivado_em', { ascending: false }) as unknown as PromiseLike<Resposta<Linha[]>>)))(),
    audiencias(db),
  ]);
  return (linhas ?? []).map((l) => paraResumo(l, mapa.get(String(l.id))));
}

/** Arquiva ou restaura (autor ou T.I.; a RLS decide). Nada é apagado. */
export async function arquivarMaterial(id: string, arquivar: boolean): Promise<void> {
  const db = cliente();
  const linhas = semErro(
    await (db.from('materiais_apoio').update({ arquivado_em: arquivar ? new Date().toISOString() : null }).eq('id', id).select('id') as unknown as PromiseLike<Resposta<Linha[]>>)
  );
  // Sem permissão a RLS não dá erro: só não altera nada
  if (!linhas?.length) throw new Error('Só quem escreveu o material ou a T.I. pode fazer isso.');
  avisarMateriais();
}

export async function lerMaterial(id: string): Promise<MaterialCompleto> {
  const db = cliente();
  const [linha, mapa] = await Promise.all([
    (async () =>
      semErro(await (db.from('materiais_apoio').select('id,titulo,categoria,publicado,autor_id,atualizado_em,arquivado_em,conteudo').eq('id', id).single() as unknown as Promise<Resposta<Linha>>)))(),
    audiencias(db),
  ]);
  return { ...paraResumo(linha, mapa.get(id)), conteudo: (linha.conteudo as NoDoc) ?? { type: 'doc', content: [] } };
}

/** Quem pode editar (autor ou T.I.), conferido pelo próprio banco */
export async function podeEditar(id: string): Promise<boolean> {
  const db = cliente();
  const r = await db.rpc('pode_editar_material', { p_material: id });
  return r.error ? false : Boolean(r.data);
}

async function empresaDoLogin(): Promise<string> {
  const daTela = empresaDaTela();
  if (daTela) return daTela;
  const db = cliente();
  return String(semErro(await (db.rpc('empresa_atual', {}) as unknown as Promise<Resposta<string>>)));
}

/** Salva o material e refaz os vínculos a partir do conteúdo. Devolve o id. */
export async function salvarMaterial(m: NovoMaterial): Promise<string> {
  const db = cliente();
  const campos: Linha = {
    titulo: m.titulo.trim() || 'Sem título',
    categoria: m.categoria,
    conteudo: m.conteudo,
    publicado: m.publicado,
    atualizado_em: new Date().toISOString(),
    audiencia: m.audiencia,
  };
  // Antes da migration a coluna audiencia não existe: 'empresa' grava sem ela
  // (é o comportamento antigo); 'ti' falha com erro claro (semErro), nunca
  // publica para a empresa em silêncio. Depois da migration, os dois valores
  // gravam — inclusive voltar de 'ti' para 'empresa'.
  const semAudiencia = (c: Linha): Linha => Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'audiencia'));
  let id = m.id;
  if (id) {
    const r = await (db.from('materiais_apoio').update(campos).eq('id', id) as unknown as PromiseLike<Resposta<Linha[]>>);
    if (r.error && /audiencia/.test(r.error.message) && m.audiencia === 'empresa')
      semErro(await (db.from('materiais_apoio').update(semAudiencia(campos)).eq('id', id) as unknown as PromiseLike<Resposta<Linha[]>>));
    else semErro(r);
  } else {
    const user = (await db.auth.getUser()).data.user;
    if (!user) throw new Error('Entre de novo para salvar.');
    const base = { empresa_id: await empresaDoLogin(), autor_id: user.id };
    let r = await (db.from('materiais_apoio').insert({ ...campos, ...base }).select('id').single() as unknown as Promise<Resposta<Linha>>);
    if (r.error && /audiencia/.test(r.error.message) && m.audiencia === 'empresa')
      r = await (db.from('materiais_apoio').insert({ ...semAudiencia(campos), ...base }).select('id').single() as unknown as Promise<Resposta<Linha>>);
    id = String(semErro(r).id);
  }

  // Vínculos: troca a lista inteira (o conteúdo é a fonte da verdade)
  semErro(await (db.from('materiais_vinculos').delete().eq('material_id', id) as unknown as PromiseLike<Resposta<Linha[]>>));
  const vinculos = extrairVinculos(m.conteudo);
  if (vinculos.length) {
    const empresa = await empresaDoLogin();
    semErro(
      await (db.from('materiais_vinculos').insert(
        vinculos.map((v) => ({
          material_id: id,
          empresa_id: empresa,
          tipo: v.tipo,
          alvo_id: v.alvoId ?? null,
          url: v.url ?? null,
          rotulo: (v.rotulo ?? '').slice(0, 200) || null,
          exibicao: v.exibicao,
        }))
      ) as unknown as PromiseLike<Resposta<Linha[]>>)
    );
  }
  avisarMateriais();
  return id;
}

/**
 * Exclui de vez (autor ou T.I., conferido no banco). O banco devolve as imagens
 * que nenhum outro material usa; elas saem do Storage em seguida. Falha ao
 * apagar imagem não desfaz a exclusão (o material já saiu; a imagem fica órfã).
 */
export async function excluirMaterial(id: string): Promise<void> {
  const db = cliente();
  const imagens = semErro(await db.rpc('excluir_material', { p_material: id })) as string[] | null;
  avisarMateriais();
  if (imagens && imagens.length > 0) await db.storage.from(BUCKET).remove(imagens);
}

/** Envia uma imagem para o bucket privado. Devolve o caminho e um link para mostrar já. */
export async function enviarImagem(arquivo: File): Promise<{ caminho: string; url: string }> {
  if (!TIPOS_IMAGEM.includes(arquivo.type)) throw new Error('Use uma imagem JPG, PNG ou WebP.');
  if (arquivo.size > LIMITE_IMAGEM_BYTES) throw new Error('A imagem passou de 5 MB.');
  const db = cliente();
  const empresa = await empresaDoLogin();
  const nome = arquivo.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  // Padrão do bucket: <empresa>/materiais/... (a policy restritiva espera
  // o id da empresa na primeira pasta; materiais/<empresa> só passava na demo)
  // A pasta do login permite ver a imagem antes de o material existir
  const user = (await db.auth.getUser()).data.user;
  if (!user) throw new Error('Entre de novo para enviar a imagem.');
  const caminho = `${empresa}/materiais/${user.id}/${crypto.randomUUID()}-${nome}`;
  semErro(await (db.storage.from(BUCKET).upload(caminho, arquivo, { contentType: arquivo.type, upsert: false }) as unknown as PromiseLike<Resposta<unknown>>));
  const [url] = Object.values(await resolverImagens({ type: 'doc', content: [{ type: 'image', attrs: { caminho } }] }));
  return { caminho, url: url ?? '' };
}

/** Caminho do bucket → link assinado (dura 1 hora), para mostrar na tela */
export async function resolverImagens(doc: NoDoc): Promise<Record<string, string>> {
  const db = cliente();
  const mapa: Record<string, string> = {};
  for (const caminho of caminhosDeImagem(doc)) {
    const r = await (db.storage.from(BUCKET).createSignedUrl(caminho, 3600) as unknown as PromiseLike<Resposta<{ signedUrl: string }>>);
    if (r.data?.signedUrl) mapa[caminho] = r.data.signedUrl;
  }
  return mapa;
}

export type { TipoVinculo };

/**
 * Vínculo no sentido inverso: artigos que citam esta pessoa/equipamento/
 * licença, para a ficha mostrar. A RLS decide o que volta (rascunho só
 * autor/T.I.; publicado conforme a audiência; outra empresa, nunca).
 */
export async function listarArtigosDoAlvo(
  tipo: Exclude<TipoVinculo, 'link'>,
  alvoId: string
): Promise<MaterialResumo[]> {
  const db = cliente();
  const vinculos = semErro(
    await (db.from('materiais_vinculos').select('material_id').eq('tipo', tipo).eq('alvo_id', alvoId) as unknown as PromiseLike<Resposta<Linha[]>>)
  );
  const ids = [...new Set((vinculos ?? []).map((v) => String(v.material_id)))];
  if (!ids.length) return [];
  const [linhas, mapa] = await Promise.all([
    (async () =>
      semErro(
        await (db.from('materiais_apoio').select('id,titulo,categoria,publicado,autor_id,atualizado_em,conteudo').in('id', ids).is('arquivado_em', null).order('atualizado_em', { ascending: false }) as unknown as PromiseLike<Resposta<Linha[]>>)
      ))(),
    audiencias(db),
  ]);
  return (linhas ?? []).map((l) => paraResumo(l, mapa.get(String(l.id))));
}
