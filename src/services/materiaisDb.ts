// =============================================================================
// Material de apoio · acesso ao banco e ao Storage (tabelas materiais_apoio e
// materiais_vinculos, migração 20270104000000). As regras de quem vê e edita
// ficam no banco (RLS); aqui só se chama o que o banco permite.
// =============================================================================
import { supabase, isSupabaseConfigured } from './supabase';
import { caminhosDeImagem, extrairVinculos, type NoDoc, type TipoVinculo } from '../utils/materiaisConteudo.ts';

export interface MaterialResumo {
  id: string;
  titulo: string;
  categoria: string;
  publicado: boolean;
  autorId: string;
  atualizadoEm: string;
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
  is(coluna: string, valor: null): Consulta;
  order(coluna: string, opcoes: { ascending: boolean }): Consulta;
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
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

const paraResumo = (l: Linha): MaterialResumo => ({
  id: String(l.id),
  titulo: String(l.titulo),
  categoria: String(l.categoria),
  publicado: Boolean(l.publicado),
  autorId: String(l.autor_id),
  atualizadoEm: String(l.atualizado_em),
});

/** Lista os materiais que o banco deixa este login ver (sem arquivados) */
export async function listarMateriais(): Promise<MaterialResumo[]> {
  const db = cliente();
  const linhas = semErro(
    await (db.from('materiais_apoio').select('id,titulo,categoria,publicado,autor_id,atualizado_em').is('arquivado_em', null).order('atualizado_em', { ascending: false }) as unknown as PromiseLike<Resposta<Linha[]>>)
  );
  return (linhas ?? []).map(paraResumo);
}

export async function lerMaterial(id: string): Promise<MaterialCompleto> {
  const db = cliente();
  const linha = semErro(await (db.from('materiais_apoio').select('id,titulo,categoria,publicado,autor_id,atualizado_em,conteudo').eq('id', id).single() as unknown as Promise<Resposta<Linha>>));
  return { ...paraResumo(linha), conteudo: (linha.conteudo as NoDoc) ?? { type: 'doc', content: [] } };
}

/** Quem pode editar (autor ou T.I.), conferido pelo próprio banco */
export async function podeEditar(id: string): Promise<boolean> {
  const db = cliente();
  const r = await db.rpc('pode_editar_material', { p_material: id });
  return r.error ? false : Boolean(r.data);
}

async function empresaDoLogin(): Promise<string> {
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
  };
  let id = m.id;
  if (id) {
    semErro(await (db.from('materiais_apoio').update(campos).eq('id', id) as unknown as PromiseLike<Resposta<Linha[]>>));
  } else {
    const user = (await db.auth.getUser()).data.user;
    if (!user) throw new Error('Entre de novo para salvar.');
    const criado = semErro(
      await (db.from('materiais_apoio').insert({ ...campos, empresa_id: await empresaDoLogin(), autor_id: user.id }).select('id').single() as unknown as Promise<Resposta<Linha>>)
    );
    id = String(criado.id);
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
  return id;
}

/** Arquivar em vez de apagar (o banco não permite excluir o material) */
export async function arquivarMaterial(id: string): Promise<void> {
  const db = cliente();
  semErro(await (db.from('materiais_apoio').update({ arquivado_em: new Date().toISOString() }).eq('id', id) as unknown as PromiseLike<Resposta<Linha[]>>));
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
  const caminho = `${empresa}/materiais/${crypto.randomUUID()}-${nome}`;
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
