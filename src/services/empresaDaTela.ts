/**
 * A empresa que ESTA aba está mostrando (achado A5-02).
 *
 * A "empresa atual" é uma só por login, no banco: se outra aba (ou aparelho) troca,
 * esta continua mostrando a anterior. Aqui, num só lugar por onde passam todas as
 * chamadas ao Supabase:
 * - todo insert/upsert leva o `empresa_id` da tela (o banco recusa a divergência);
 * - antes de qualquer gravação (inclusive PATCH, DELETE, funções, arquivos) a
 *   empresa do banco é conferida com a da tela; se mudou, nada é enviado;
 * - cada requisição ao banco leva o cabeçalho x-nexus-empresa, que o próprio banco
 *   confere na gravação (sem intervalo entre a conferência e a escrita).
 */

export const MENSAGEM_TROCOU_EMPRESA = 'A empresa ativa deste login mudou (em outra aba ou por um administrador). Recarregue esta página para continuar.';
export const CODIGO_TROCOU_EMPRESA = 'NXEMP';
const CANAL = 'nexus-empresa';
export const CABECALHO_EMPRESA = 'x-nexus-empresa';

let tela: string | null = null;
let divergiu = false;
const ouvintes = new Set<() => void>();

function marcar(valor: boolean) {
  if (divergiu === valor) return;
  divergiu = valor;
  ouvintes.forEach((f) => f());
}

export const empresaDaTela = () => tela;
export const trocouEmOutraAba = () => divergiu;
export function ouvirTrocaDeEmpresa(f: () => void) {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
}

/** Compara a empresa informada pelo banco (ou por outra aba) com a da tela. Sem um dos dois, não conclui nada. */
export function conferirEmpresa(atual: string | null | undefined): boolean {
  if (!tela || !atual) return true;
  marcar(atual !== tela);
  return atual === tela;
}

/** A primeira empresa lida é a da tela; releituras só conferem (nunca "adotam" a de outra aba) */
export function fixarEmpresaDaTela(id: string | null | undefined) {
  if (!id) return;
  if (tela) conferirEmpresa(id);
  else tela = id;
}

/** Saiu da conta (ou entrou outro login) */
export function soltarEmpresaDaTela() {
  tela = null;
  marcar(false);
}

let canal: BroadcastChannel | null | undefined;
function abrirCanal(): BroadcastChannel | null {
  if (canal === undefined) {
    canal = typeof window === 'undefined' || typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CANAL);
    if (canal) canal.onmessage = (e: MessageEvent) => conferirEmpresa(String(e.data || ''));
  }
  return canal;
}

/** Ouve as outras abas (chamar uma vez, ao montar o aviso) */
export function escutarOutrasAbas() {
  abrirCanal();
}

/** Troca feita NESTA aba: passa a ser a da tela e avisa as demais */
export function trocouNestaAba(id: string) {
  tela = id;
  marcar(false);
  abrirCanal()?.postMessage(id);
}

// ---------------------------------------------------------------------------
// Interceptação das chamadas ao Supabase
// ---------------------------------------------------------------------------

/** Tabelas com empresa_id em que o navegador insere (guarda de linha ou RLS por empresa) */
const TABELAS_POR_EMPRESA = new Set([
  'ativo_anexos', 'ativo_baixas', 'ativos', 'ativos_segredos', 'cadastro_eventos', 'catalogo_itens',
  'chamado_eventos', 'chamado_mensagens', 'chamados', 'colaborador_recursos', 'colaboradores',
  'configuracoes_empresa', 'contrato_anexos', 'contrato_itens', 'contratos', 'departamentos',
  'estoque_itens', 'estoque_movimentos', 'faturas', 'fornecedores', 'historico_custodia',
  'imobilizado_config', 'imobilizado_fechamentos', 'imobilizados', 'inventario_itens', 'inventarios_fisicos',
  'lembretes', 'licenca_atribuicoes', 'licenca_eventos', 'licencas_segredos', 'licencas_software',
  'linha_atribuicoes', 'linhas_telefonicas', 'locais', 'manutencoes', 'materiais_apoio', 'materiais_vinculos',
  'orcamentos', 'pedido_cotacoes', 'pedido_eventos', 'pedido_itens', 'pedido_mensagens', 'pedidos_compra',
  'processo_eventos', 'processo_itens', 'rateios', 'recebimentos', 'termos_responsabilidade', 'unidades',
]);

/** Funções só de leitura, ou que não dependem da empresa atual (troca e painel da plataforma) */
const RPC_LIVRE =
  /^(plataforma_.*|trocar_empresa|empresa_atual|minha_.*|meu_.*|minhas_.*|meus_.*|sou_.*|pode_.*|listar_.*|previa_.*|.*_visiveis|.*_resumo|.*_ler|acessos_da_pessoa|equipe_da_conta|exportar_dados_conta|pedidos_solicitados|pessoas_para_aprovacao|unidades_para_locais|ativos_contabeis|custos_area_gestor|fornecedor_publico|empresas_principais|usuarios_da_empresa|monitor_painel|monitor_painel_conta|monitor_ampliado|monitor_ficha)$/;

const FUNCOES_QUE_GRAVAM = new Set(['criar-acesso-nexus', 'iniciar-uso-real']);

export function ehGravacao(url: string, metodo: string): boolean {
  const m = metodo.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;
  const caminho = new URL(url).pathname;
  const rpc = caminho.match(/\/rest\/v1\/rpc\/([^/]+)$/);
  if (rpc) return !RPC_LIVRE.test(rpc[1]);
  const tabela = caminho.match(/\/rest\/v1\/([^/]+)$/);
  if (tabela) return tabela[1] !== 'contatos_site';
  // Arquivos: assinar link e listar são leitura, apesar de POST
  if (caminho.includes('/storage/v1/object')) return !/\/storage\/v1\/object\/(sign|list)(\/|$)/.test(caminho);
  const funcao = caminho.match(/\/functions\/v1\/([^/]+)/);
  return !!funcao && FUNCOES_QUE_GRAVAM.has(funcao[1]);
}

/**
 * O cabeçalho vai só para o banco (/rest/v1): auth e edge functions têm lista fechada
 * de cabeçalhos no CORS. Fica de fora a troca de empresa e o painel da plataforma,
 * que não dependem da empresa da aba.
 */
export function comCabecalhoDaTela(url: string, cabecalhos: HeadersInit | undefined, empresa: string | null): HeadersInit | undefined {
  const caminho = new URL(url).pathname;
  if (!empresa || !caminho.includes('/rest/v1/') || /\/rpc\/(trocar_empresa|plataforma_[^/]*)$/.test(caminho)) return cabecalhos;
  const h = new Headers(cabecalhos);
  h.set(CABECALHO_EMPRESA, empresa);
  return h;
}

/** Põe o empresa_id da tela em cada linha de um insert/upsert (e na lista `columns` do PostgREST) */
export function comEmpresaDaTela(url: string, metodo: string, corpo: unknown, empresa: string | null): { url: string; corpo: unknown } {
  const igual = { url, corpo };
  if (!empresa || metodo.toUpperCase() !== 'POST' || typeof corpo !== 'string') return igual;
  const u = new URL(url);
  // A edge function repassa a empresa no cabeçalho ao chamar o banco
  const usoReal = u.pathname.endsWith('/functions/v1/iniciar-uso-real');
  const tabela = u.pathname.match(/\/rest\/v1\/([^/]+)$/)?.[1];
  if (!usoReal && (!tabela || !TABELAS_POR_EMPRESA.has(tabela))) return igual;
  let dados: Record<string, unknown> | Record<string, unknown>[];
  try {
    dados = JSON.parse(corpo);
  } catch {
    return igual; // corpo que não é JSON segue como veio
  }
  if (usoReal) return { url, corpo: JSON.stringify({ ...dados, empresa_id: empresa }) };
  const por = (l: Record<string, unknown>) => ({ ...l, empresa_id: empresa });
  const colunas = u.searchParams.get('columns');
  if (colunas && !colunas.split(',').includes('"empresa_id"')) u.searchParams.set('columns', `${colunas},"empresa_id"`);
  return { url: colunas ? u.toString() : url, corpo: JSON.stringify(Array.isArray(dados) ? dados.map(por) : por(dados)) };
}

function recusa(): Response {
  const corpo = { code: CODIGO_TROCOU_EMPRESA, message: MENSAGEM_TROCOU_EMPRESA, error: MENSAGEM_TROCOU_EMPRESA, erro: MENSAGEM_TROCOU_EMPRESA };
  return new Response(JSON.stringify(corpo), { status: 409, headers: { 'Content-Type': 'application/json' } });
}

/** `fetch` usado pelo cliente Supabase */
export function criarFetchDaTela(baseUrl: string, base: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  const bancoAindaNaTela = async (cabecalhos: HeadersInit | undefined) => {
    try {
      const h = new Headers(cabecalhos);
      h.set('Content-Type', 'application/json');
      h.delete('Prefer');
      h.delete('Accept');
      h.delete('Content-Profile');
      const r = await base(`${baseUrl}/rest/v1/rpc/empresa_atual`, { method: 'POST', headers: h, body: '{}' });
      return !r.ok || conferirEmpresa((await r.json()) as string | null);
    } catch {
      return true; // sem conferência: o empresa_id explícito e as regras do banco continuam valendo
    }
  };

  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const metodo = init?.method || (input instanceof Request ? input.method : 'GET');
    const empresa = tela;
    if (!empresa) return base(input, init);
    const headers = comCabecalhoDaTela(url, init?.headers, empresa);
    const comCabecalho = headers === init?.headers ? init : { ...init, headers };
    if (!ehGravacao(url, metodo)) return base(input, comCabecalho);
    if (!(await bancoAindaNaTela(init?.headers))) return recusa();
    const novo = comEmpresaDaTela(url, metodo, init?.body, empresa);
    const resposta = await base(novo.url === url ? input : novo.url, novo.corpo === init?.body ? comCabecalho : { ...comCabecalho, body: novo.corpo as string });
    // A troca pode ter acontecido entre a conferência e a gravação: o banco recusou, explicamos o motivo
    if (!resposta.ok && !(await bancoAindaNaTela(init?.headers))) return recusa();
    return resposta;
  };
}
