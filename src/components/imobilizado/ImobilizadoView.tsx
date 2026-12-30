/**
 * 09/12 · Imobilizado (Compras e o dono da conta): móveis, máquinas e equipamentos que não são de T.I.
 * Modelo Mix A+B: 3 números no topo; à esquerda Todos, Locais e Atenção; barra com busca, tipos e
 * "+ Cadastrar"; tabela Tag · Item · Local · Valor contábil; a linha abre a ficha do item.
 * Cadastro em 2 passos (item; nota fiscal opcional), em lote com tags seguidas.
 */
import React, { useMemo, useState } from 'react';
import { itemComCodigo, mensagemCodigoRepetido, normalizarCodigo } from '../../utils/escanear.ts';
import { IconeDado } from '../ui/iconesDado.ts';
import { AlertTriangle, Armchair, FileSpreadsheet, Hash, Plus, Printer, Undo2 } from 'lucide-react';
import { EtiquetaImobilizadoModal } from '../assets/QrCodeLabelModal.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { isSupabaseConfigured } from '../../services/supabase.ts';
import { enviarArquivoImobilizadoDb, linkTemporarioDb, mensagemDeErro } from '../../services/supabaseDb.ts';
import { alterarImobilizadoDb, baixarImobilizadoDb, cadastrarImobilizadoDb, linhaImobilizado, salvarPadraoTagImobilizadoDb } from '../../services/imobilizadoDb.ts';
import { avisarImobilizadoAlterado, useImobilizado, useLocais } from '../../hooks/useImobilizado.ts';
import type { BaixaImobilizado, DestinoBaixa, EstadoImobilizado, Imobilizado, LocalFisico, MotivoBaixa, SituacaoImobilizado, TipoImobilizado } from '../../types/index.ts';
import {
  COR_ESTADO,
  ROTULO_ESTADO,
  ROTULO_SITUACAO_IMOBILIZADO,
  ROTULO_TIPO_CURTO,
  ROTULO_TIPO_IMOBILIZADO,
  TIPOS_IMOBILIZADO,
  VIDA_UTIL_IMOBILIZADO,
  chaveValida,
  depreciacaoImobilizado,
  proximasTagsImobilizado,
  resumoDepreciacao,
  semNf,
  semValor,
} from '../../utils/imobilizado.ts';
import { ROTULO_DESTINO_BAIXA, ROTULO_MOTIVO_BAIXA } from '../../utils/cicloVida.ts';
import { ROTULO_AQUISICOES_RECENTES, exemploTag, somarValorAtual, textoForaDoValorAtual, type RegraTag } from '../../utils/patrimonio.ts';
import { baixarExcel, brl, paraExcelAbas } from '../../utils/financeiro.ts';
import { formatDate, isoLocal } from '../../utils/formatters.ts';
import { CabecalhoTela, Busca, Vazio, Carregando } from '../ui/Tela.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CampoMoeda, CampoSugestoes } from '../ui/Campos.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { Numero } from '../gestao/pecas.tsx';
import { ComboLocal, nomeDoLocal } from './ComboLocal.tsx';

const demo = !isSupabaseConfigured;
type Filtro = { tipo: 'todos' } | { tipo: 'local'; id: string } | { tipo: 'sem_nf' } | { tipo: 'ruim' } | { tipo: 'baixados' };

const Ponto: React.FC<{ estado: EstadoImobilizado }> = ({ estado }) => (
  <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COR_ESTADO[estado] }} title={`Estado: ${ROTULO_ESTADO[estado]}`} aria-label={`Estado ${ROTULO_ESTADO[estado]}`} />
);

const ItemLado: React.FC<{ ativo: boolean; onClick: () => void; n: number; children: React.ReactNode; tom?: 'atencao' }> = ({ ativo, onClick, n, children, tom }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={ativo}
    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm ${ativo ? 'bg-blue-50 font-semibold text-blue-800' : 'hover:bg-slate-100'}`}
  >
    <span className="min-w-0 truncate">{children}</span>
    <span className={`num text-xs ${tom && n ? 'text-amber-700 font-semibold' : 'text-slate-500'}`}>{n}</span>
  </button>
);

export const ImobilizadoView: React.FC = () => {
  const { departments } = useApp();
  const { itens, padrao, setPadrao, erro } = useImobilizado();
  const locaisApi = useLocais();
  const { locais } = locaisApi;
  const [filtro, setFiltro] = useState<Filtro>({ tipo: 'todos' });
  const [tipo, setTipo] = useState<TipoImobilizado | ''>('');
  const [busca, setBusca] = useState('');
  const [cadastro, setCadastro] = useState<Imobilizado | 'novo' | null>(null);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [padraoAberto, setPadraoAberto] = useState(false);

  const nomeLocal = (id?: string) => nomeDoLocal(locais.find((l) => l.id === id));
  const nomeSetor = (id?: string) => departments.find((d) => d.id === id)?.nome || '';
  const todos = useMemo(() => itens || [], [itens]);
  const ativos = useMemo(() => todos.filter((i) => i.situacao !== 'baixado'), [todos]);
  const contabil = (i: Imobilizado) => depreciacaoImobilizado(i).valorAtual;

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return todos
      .filter((i) => (filtro.tipo === 'baixados' ? i.situacao === 'baixado' : i.situacao !== 'baixado'))
      .filter((i) => filtro.tipo !== 'local' || i.localId === filtro.id)
      .filter((i) => filtro.tipo !== 'sem_nf' || semNf(i))
      .filter((i) => filtro.tipo !== 'ruim' || i.estado === 'ruim')
      .filter((i) => !tipo || i.tipo === tipo)
      .filter((i) => !t || `${i.tag} ${i.descricao} ${i.fabricante || ''} ${i.numeroNf || ''} ${i.codigoEtiqueta || ''}`.toLowerCase().includes(t));
  }, [todos, filtro, tipo, busca]);

  const porLocal = useMemo(() => {
    const m = new Map<string, number>();
    ativos.forEach((i) => m.set(i.localId, (m.get(i.localId) || 0) + 1));
    return locais.filter((l) => m.has(l.id)).map((l) => ({ local: l, n: m.get(l.id) || 0 })).sort((a, b) => nomeDoLocal(a.local).localeCompare(nomeDoLocal(b.local), 'pt-BR'));
  }, [ativos, locais]);

  const valorCompra = ativos.reduce((s, i) => s + (Number(i.valorUnitario) || 0), 0);
  // Valor contábil: quem não tem valor/data de compra fica fora da soma (contado à parte)
  const somaAtual = somarValorAtual(ativos.map((i) => depreciacaoImobilizado(i)));
  const valorContabil = somaAtual.total;
  const detalheContabil = ['hoje, depreciação linear mensal', textoForaDoValorAtual(somaAtual.semValor, somaAtual.semData), somaAtual.aquisicoesRecentes ? ROTULO_AQUISICOES_RECENTES : ''].filter(Boolean).join(' · ');
  const nSemNf = ativos.filter(semNf).length;
  const nSemValor = ativos.filter(semValor).length;
  const nRuim = ativos.filter((i) => i.estado === 'ruim').length;
  const nBaixados = todos.length - ativos.length;
  const fichaItem = todos.find((i) => i.id === fichaId);

  const excel = () => {
    const linhas = todos.map((i) => {
      const d = depreciacaoImobilizado(i);
      return [
        i.tag, i.descricao, ROTULO_TIPO_IMOBILIZADO[i.tipo], i.fabricante, nomeLocal(i.localId), nomeSetor(i.setorId), ROTULO_ESTADO[i.estado], ROTULO_SITUACAO_IMOBILIZADO[i.situacao],
        semValor(i) ? 'Sem valor' : i.valorUnitario, i.dataCompra ? formatDate(i.dataCompra) : '', i.fornecedorNome, i.numeroNf, i.chaveAcesso, i.garantiaAte ? formatDate(i.garantiaAte) : '',
        i.vidaUtilAnos, d.semDados ? '' : d.acumulada, d.semDados ? '' : d.valorAtual,
        i.baixa ? formatDate(i.baixa.data) : '', i.baixa ? ROTULO_MOTIVO_BAIXA[i.baixa.motivo] : '', i.baixa ? ROTULO_DESTINO_BAIXA[i.baixa.destino] : '', i.baixa?.valorVenda, i.observacao,
      ];
    });
    baixarExcel(
      `imobilizado-${isoLocal(new Date()).slice(0, 10)}.xls`,
      paraExcelAbas([
        {
          nome: 'Imobilizado',
          cabecalho: ['Tag', 'Descrição', 'Grupo', 'Fabricante', 'Local', 'Setor', 'Estado', 'Situação', 'Valor de compra', 'Data da compra', 'Fornecedor', 'Nota fiscal', 'Chave de acesso', 'Garantia até', 'Vida útil (anos)', 'Depreciação acumulada', 'Valor contábil', 'Data da baixa', 'Motivo da baixa', 'Destino', 'Valor de venda', 'Observação'],
          linhas,
        },
      ])
    );
  };

  const igual = (f: Filtro) => JSON.stringify(f) === JSON.stringify(filtro);

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Imobilizado"
        subtitulo="Móveis, máquinas e equipamentos que não são de T.I.: onde estão, estado, nota fiscal e valor contábil"
        acoes={
          <>
            <button type="button" onClick={() => setPadraoAberto(true)} className="btn btn-secundario" title="Prefixo e dígitos da tag do Imobilizado">
              <Hash /> Tag {exemploTag(padrao)}
            </button>
            <button type="button" onClick={excel} className="btn btn-secundario" disabled={!todos.length}>
              <FileSpreadsheet /> Excel
            </button>
          </>
        }
      />
      {erro && <p role="alert" className="selo-problema rounded-lg border p-3 text-sm">{erro}</p>}

      <div className="grade-numeros">
        <Numero rotulo="Itens vigentes (sem baixados)" icone={Armchair} valor={String(ativos.length)} detalhe={`${ativos.filter((i) => i.situacao === 'em_uso').length} em uso · ${ativos.filter((i) => i.situacao === 'guardado').length} guardados · ${nBaixados} baixados · ${todos.length} no total histórico`} onAbrir={() => setFiltro({ tipo: 'todos' })} />
        <Numero rotulo="Valor de compra (vigentes)" valor={brl(valorCompra)} detalhe={[nSemValor ? `${nSemValor} sem valor fora da soma` : '', nSemNf ? `${nSemNf} sem nota fiscal` : 'todos com nota fiscal'].filter(Boolean).join(' · ')} />
        <Numero rotulo="Valor contábil (vigentes)" valor={brl(valorContabil)} detalhe={detalheContabil} />
      </div>

      {itens === null ? (
        <Carregando />
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-[15rem_1fr]">
          <nav aria-label="Filtrar o imobilizado" className="cartao space-y-3 p-2">
            <ItemLado ativo={igual({ tipo: 'todos' })} onClick={() => setFiltro({ tipo: 'todos' })} n={ativos.length}>
              Vigentes (sem baixados)
            </ItemLado>
            <div>
              <p className="texto-aux px-2 pb-1 font-semibold uppercase tracking-wide">Locais</p>
              {porLocal.length === 0 && <p className="texto-aux px-2">Nenhum item ainda.</p>}
              {porLocal.map(({ local, n }) => (
                <ItemLado key={local.id} ativo={igual({ tipo: 'local', id: local.id })} onClick={() => setFiltro({ tipo: 'local', id: local.id })} n={n}>
                  {nomeDoLocal(local)}
                </ItemLado>
              ))}
            </div>
            <div>
              <p className="texto-aux px-2 pb-1 font-semibold uppercase tracking-wide">Atenção</p>
              <ItemLado ativo={igual({ tipo: 'sem_nf' })} onClick={() => setFiltro({ tipo: 'sem_nf' })} n={nSemNf} tom="atencao">
                Sem nota fiscal
              </ItemLado>
              <ItemLado ativo={igual({ tipo: 'ruim' })} onClick={() => setFiltro({ tipo: 'ruim' })} n={nRuim} tom="atencao">
                Estado ruim
              </ItemLado>
              {nBaixados > 0 && (
                <ItemLado ativo={igual({ tipo: 'baixados' })} onClick={() => setFiltro({ tipo: 'baixados' })} n={nBaixados}>
                  Baixados
                </ItemLado>
              )}
            </div>
          </nav>

          <div className="space-y-3">
            <div className="cartao flex flex-wrap items-center gap-2 p-3">
              <Busca valor={busca} onMudar={setBusca} placeholder="Buscar tag, item, fabricante ou NF…" id="busca-imobilizado" />
              <div className="abas abas-quebra" role="radiogroup" aria-label="Tipo">
                <button type="button" role="radio" aria-checked={!tipo} onClick={() => setTipo('')} className="aba">
                  Todos
                </button>
                {TIPOS_IMOBILIZADO.map((t) => (
                  <button key={t} type="button" role="radio" aria-checked={tipo === t} onClick={() => setTipo(t)} className="aba">
                    {ROTULO_TIPO_CURTO[t]}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setCadastro('novo')} className="btn btn-primario ml-auto">
                <Plus /> Cadastrar
              </button>
            </div>

            <div className="cartao-tabela">
              {visiveis.length === 0 ? (
                <Vazio
                  titulo={todos.length ? 'Nada com esse filtro' : 'Nenhum item no imobilizado'}
                  icone={<Armchair className="ico-lg" />}
                  acao={
                    todos.length ? (
                      <button type="button" className="btn btn-secundario" onClick={() => { setFiltro({ tipo: 'todos' }); setTipo(''); setBusca(''); }}>
                        Limpar filtros
                      </button>
                    ) : (
                      <button type="button" className="btn btn-primario" onClick={() => setCadastro('novo')}>
                        <Plus /> Cadastrar o primeiro item
                      </button>
                    )
                  }
                >
                  {todos.length ? undefined : 'Cadastre mesas, cadeiras, máquinas e equipamentos de laboratório; a nota fiscal é opcional.'}
                </Vazio>
              ) : (
                <table className="tabela tabela-cartoes">
                  <thead>
                    <tr>
                      <th>Tag</th>
                      <th>Item</th>
                      <th>Local</th>
                      <th className="num">Valor contábil</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiveis.map((i) => (
                      <tr key={i.id} className="linha-clicavel">
                        <td data-label="Tag" className="font-mono font-semibold text-slate-900">
                          <button type="button" onClick={() => setFichaId(i.id)} className="abre-linha text-left after:absolute after:inset-0 after:content-['']">
                            {i.tag}
                          </button>
                        </td>
                        <td data-label="Item">
                          <span className="flex items-center gap-2">
                            <Ponto estado={i.estado} />
                            <span className="min-w-0">
                              {i.descricao}
                              <span className="texto-aux block">
                                {[ROTULO_TIPO_CURTO[i.tipo], i.fabricante, i.situacao !== 'em_uso' ? ROTULO_SITUACAO_IMOBILIZADO[i.situacao] : ''].filter(Boolean).join(' · ')}
                              </span>
                            </span>
                          </span>
                        </td>
                        <td data-label="Local">{nomeLocal(i.localId) || '—'}</td>
                        <td data-label="Valor contábil" className="num">
                          {!semValor(i) && semNf(i) && <span className="selo selo-atencao mr-1">sem NF</span>}
                          {semValor(i) ? <span className="selo selo-atencao">sem valor</span> : depreciacaoImobilizado(i).semDados ? '—' : brl(contabil(i))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {cadastro && (
        <FormImobilizado
          item={cadastro === 'novo' ? undefined : cadastro}
          itens={todos}
          padrao={padrao}
          locaisApi={locaisApi}
          onFechar={() => setCadastro(null)}
          onSalvo={(novos) => {
            avisarImobilizadoAlterado(novos);
            setCadastro(null);
            if (novos.length === 1) setFichaId(novos[0].id);
          }}
        />
      )}
      {fichaItem && !cadastro && (
        <FichaImobilizado item={fichaItem} nomeLocal={nomeLocal(fichaItem.localId)} nomeSetor={nomeSetor(fichaItem.setorId)} onFechar={() => setFichaId(null)} onEditar={() => setCadastro(fichaItem)} onAlterado={(i) => avisarImobilizadoAlterado([i])} />
      )}
      {padraoAberto && (
        <PadraoTag
          atual={padrao}
          onFechar={() => setPadraoAberto(false)}
          onSalvo={(p) => {
            setPadrao(p);
            setPadraoAberto(false);
          }}
        />
      )}
    </div>
  );
};

// -----------------------------------------------------------------------------
// Cadastro em 2 passos (item; nota fiscal)
// -----------------------------------------------------------------------------
type Rascunho = {
  descricao: string;
  tipo: TipoImobilizado;
  fabricante: string;
  quantidade: number;
  localId: string;
  setorId: string;
  estado: EstadoImobilizado;
  situacao: SituacaoImobilizado;
  observacao: string;
  fotos: string[];
  valorUnitario?: number;
  dataCompra: string;
  fornecedor: string;
  numeroNf: string;
  chaveAcesso: string;
  garantiaAte: string;
  anexoCaminho?: string;
  anexoNome?: string;
  vidaUtilAnos: number;
  /** 23/12: código impresso por gráfica (só para 1 item) */
  codigoEtiqueta: string;
};

const FormImobilizado: React.FC<{
  item?: Imobilizado;
  itens: Imobilizado[];
  padrao: RegraTag;
  locaisApi: ReturnType<typeof useLocais>;
  onFechar: () => void;
  onSalvo: (itens: Imobilizado[]) => void;
  /** 23/12: cadastro aberto pelo leitor ("Cadastrar novo com este código") */
  codigoInicial?: string;
}> = ({ item, itens, padrao, locaisApi, onFechar, onSalvo, codigoInicial }) => {
  const { departments, fornecedores } = useApp();
  const [passo, setPasso] = useState<1 | 2>(1);
  const [r, setR] = useState<Rascunho>(() => ({
    descricao: item?.descricao || '',
    tipo: item?.tipo || 'moveis',
    fabricante: item?.fabricante || '',
    quantidade: 1,
    localId: item?.localId || '',
    setorId: item?.setorId || '',
    estado: item?.estado || 'bom',
    situacao: item?.situacao === 'guardado' ? 'guardado' : 'em_uso',
    observacao: item?.observacao || '',
    fotos: item?.fotos || [],
    valorUnitario: item?.valorUnitario,
    dataCompra: item?.dataCompra || '',
    fornecedor: item?.fornecedorNome || fornecedores.find((f) => f.id === item?.fornecedorId)?.nome || '',
    numeroNf: item?.numeroNf || '',
    chaveAcesso: item?.chaveAcesso || '',
    garantiaAte: item?.garantiaAte || '',
    anexoCaminho: item?.anexoCaminho,
    anexoNome: item?.anexoNome,
    vidaUtilAnos: item?.vidaUtilAnos || VIDA_UTIL_IMOBILIZADO,
    codigoEtiqueta: item?.codigoEtiqueta || codigoInicial || '',
  }));
  const [foto, setFoto] = useState<File | null>(null);
  const [anexo, setAnexo] = useState<File | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const mudar = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setR((x) => ({ ...x, [k]: v }));

  // Fechar com algo digitado pergunta antes de descartar
  const [rascunhoInicial] = useState(() => JSON.stringify(r));
  const itensPendentes = JSON.stringify(r) !== rascunhoInicial || foto || anexo ? [item ? `Edição de ${item.tag} não salva` : 'Item novo do imobilizado não cadastrado'] : [];
  useRegistrarPendencias(item ? `imobilizado:${item.id}` : 'novo-imobilizado', itensPendentes);
  const fechar = () => {
    if (!salvando) void confirmarDescarte(itensPendentes).then((ok) => ok && onFechar());
  };

  const qtd = item ? 1 : Math.max(1, Math.min(200, Math.floor(r.quantidade) || 1));
  const tags = item ? [item.tag] : proximasTagsImobilizado(itens, padrao, qtd);
  const fabricantes = useMemo(() => [...new Set(itens.map((i) => i.fabricante).filter(Boolean) as string[])].sort(), [itens]);
  const nomesFornecedores = useMemo(() => [...new Set([...fornecedores.map((f) => f.nome), ...(itens.map((i) => i.fornecedorNome).filter(Boolean) as string[])])].sort(), [fornecedores, itens]);
  const conta = resumoDepreciacao(r.valorUnitario, r.dataCompra, r.vidaUtilAnos);

  const validarPasso1 = () => {
    if (!r.descricao.trim()) return 'Informe a descrição do item.';
    if (!r.localId) return 'Escolha ou crie o local.';
    if (!item && qtd > 1 && r.codigoEtiqueta.trim()) return 'O código da etiqueta vale para 1 item: cadastre com quantidade 1.';
    const outro = itemComCodigo(r.codigoEtiqueta, [], itens, item ? { tipo: 'imobilizado', id: item.id } : undefined);
    if (outro) return mensagemCodigoRepetido(outro);
    return null;
  };
  const validarPasso2 = () => {
    if (!chaveValida(r.chaveAcesso)) return 'A chave de acesso da NF-e tem 44 números.';
    if (r.vidaUtilAnos < 1 || r.vidaUtilAnos > 100) return 'A vida útil vai de 1 a 100 anos.';
    if (r.valorUnitario && !r.dataCompra) return 'Informe a data da compra para calcular a depreciação.';
    return null;
  };

  const salvar = async (comNf: boolean) => {
    // Volta ao passo que tem o problema
    const e1 = validarPasso1();
    const e2 = !e1 && comNf ? validarPasso2() : null;
    if (e1 || e2) {
      setPasso(e1 ? 1 : 2);
      return setErro(e1 || e2);
    }
    const nfDigitada = Boolean(r.valorUnitario || r.dataCompra || r.fornecedor.trim() || r.numeroNf.trim() || r.chaveAcesso.trim() || r.garantiaAte || anexo);
    if (!comNf && nfDigitada && !(await confirmar({ titulo: 'Salvar sem a nota fiscal?', mensagem: 'O que foi digitado no passo da nota fiscal não será gravado.', confirmar: 'Salvar sem NF', cancelar: 'Voltar' }))) return;
    setSalvando(true);
    setErro(null);
    try {
      const pasta = item?.loteId || item?.id || crypto.randomUUID();
      const fotos = foto ? [...r.fotos, await enviarArquivoImobilizadoDb(pasta, foto)] : r.fotos;
      const anexoCaminho = comNf && anexo ? await enviarArquivoImobilizadoDb(pasta, anexo) : r.anexoCaminho;
      const anexoNome = comNf && anexo ? anexo.name : r.anexoNome;
      // Fornecedor não mexido na edição mantém o vínculo, mesmo que o cadastro dele tenha mudado de nome
      const fornecedorId =
        item?.fornecedorId && r.fornecedor === (item.fornecedorNome || fornecedores.find((f) => f.id === item.fornecedorId)?.nome || '')
          ? item.fornecedorId
          : fornecedores.find((f) => f.nome.trim().toLowerCase() === r.fornecedor.trim().toLowerCase())?.id;
      const nf = comNf
        ? {
            valorUnitario: r.valorUnitario || undefined,
            dataCompra: r.dataCompra || undefined,
            fornecedorId,
            fornecedorNome: r.fornecedor.trim() || undefined,
            numeroNf: r.numeroNf.trim() || undefined,
            chaveAcesso: r.chaveAcesso.replace(/\D/g, '') || undefined,
            garantiaAte: r.garantiaAte || undefined,
            anexoCaminho,
            anexoNome,
            vidaUtilAnos: r.vidaUtilAnos,
          }
        : {
            valorUnitario: item?.valorUnitario,
            dataCompra: item?.dataCompra,
            fornecedorId: item?.fornecedorId,
            fornecedorNome: item?.fornecedorNome,
            numeroNf: item?.numeroNf,
            chaveAcesso: item?.chaveAcesso,
            garantiaAte: item?.garantiaAte,
            anexoCaminho: item?.anexoCaminho,
            anexoNome: item?.anexoNome,
            vidaUtilAnos: item?.vidaUtilAnos || VIDA_UTIL_IMOBILIZADO,
          };
      const comum = {
        descricao: r.descricao.trim(),
        tipo: r.tipo,
        fabricante: r.fabricante.trim() || undefined,
        localId: r.localId,
        setorId: r.setorId || undefined,
        estado: r.estado,
        situacao: item?.situacao === 'baixado' ? undefined : r.situacao,
        observacao: r.observacao.trim() || undefined,
        fotos,
        // 23/12: '' limpa o código que existia; sem código e sem antes, nem vai ao banco
        codigoEtiqueta: normalizarCodigo(r.codigoEtiqueta) || (item?.codigoEtiqueta ? '' : undefined),
        ...nf,
      };
      if (item) {
        const linha = linhaImobilizado({ ...comum, tag: item.tag, loteId: item.loteId });
        const salvo = demo ? { ...item, ...comum, situacao: item.situacao } : await alterarImobilizadoDb(item.id, linha);
        return onSalvo([salvo]);
      }
      const loteId = qtd > 1 ? crypto.randomUUID() : undefined;
      if (demo) {
        const agora = new Date().toISOString();
        return onSalvo(tags.map((tag) => ({ ...comum, situacao: r.situacao, id: `imb-${crypto.randomUUID()}`, tag, loteId, criadoEm: agora })));
      }
      onSalvo(await cadastrarImobilizadoDb(tags.map((tag) => linhaImobilizado({ ...comum, tag, loteId }))));
    } catch (er) {
      setErro(mensagemDeErro(er));
    } finally {
      setSalvando(false);
    }
  };

  const proximo = () => {
    const e = validarPasso1();
    if (e) return setErro(e);
    setErro(null);
    setPasso(2);
  };

  return (
    <Janela
      titulo={item ? `Editar ${item.tag}` : 'Cadastrar no imobilizado'}
      subtitulo={passo === 1 ? 'Passo 1 de 2 · o item' : `Passo 2 de 2 · nota fiscal${qtd > 1 ? ` (vale para os ${qtd} itens)` : ''}`}
      icone={<Armchair />}
      onFechar={fechar}
      rodape={
        passo === 1 ? (
          <>
            <button type="button" onClick={fechar} className="btn btn-secundario">Cancelar</button>
            <span className="flex flex-wrap gap-2">
              <button type="button" disabled={salvando} onClick={() => void salvar(Boolean(item))} className="btn btn-secundario">
                {item ? 'Salvar' : 'Salvar sem NF'}
              </button>
              <button type="button" disabled={salvando} onClick={proximo} className="btn btn-primario">Próximo</button>
            </span>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setPasso(1)} className="btn btn-secundario">Voltar</button>
            <button type="button" disabled={salvando} onClick={() => void salvar(true)} className="btn btn-primario">
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {erro && <p role="alert" className="selo-problema rounded-lg border p-2 text-sm">{erro}</p>}
        {passo === 1 ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="imb-descricao" className="rotulo"><IconeDado rotulo="Descrição" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Descrição *</label>
                <input id="imb-descricao" value={r.descricao} onChange={(e) => mudar('descricao', e.target.value)} className="campo" placeholder="Ex.: Cadeira giratória" maxLength={200} />
              </div>
              <div>
                <label htmlFor="imb-tipo" className="rotulo"><IconeDado rotulo="Tipo" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Tipo *</label>
                <select id="imb-tipo" value={r.tipo} onChange={(e) => mudar('tipo', e.target.value as TipoImobilizado)} className="campo">
                  {TIPOS_IMOBILIZADO.map((t) => <option key={t} value={t}>{ROTULO_TIPO_IMOBILIZADO[t]}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="imb-fabricante" className="rotulo"><IconeDado rotulo="Fabricante" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Fabricante</label>
                <CampoSugestoes id="imb-fabricante" value={r.fabricante} onChange={(v) => mudar('fabricante', v)} sugestoes={fabricantes} className="campo" />
              </div>
              {(item || qtd === 1) && (
                <div>
                  <label htmlFor="imb-codigo-etiqueta" className="rotulo"><IconeDado rotulo="Código da etiqueta" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Código da etiqueta</label>
                  <input id="imb-codigo-etiqueta" value={r.codigoEtiqueta} onChange={(e) => mudar('codigoEtiqueta', e.target.value)} className="campo font-mono" maxLength={120} autoComplete="off" />
                  <p className="ajuda">Código impresso por gráfica, se houver</p>
                </div>
              )}
              {!item && (
                <div>
                  <label htmlFor="imb-qtd" className="rotulo"><IconeDado rotulo="Quantidade" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Quantidade</label>
                  <input id="imb-qtd" type="number" min={1} max={200} value={r.quantidade} onChange={(e) => mudar('quantidade', Number(e.target.value))} className="campo" />
                  <p className="ajuda min-h-[1.25em]">{qtd > 1 ? `Tags ${tags[0]} a ${tags[tags.length - 1]}` : `Tag ${tags[0]} · cada unidade ganha uma tag`}</p>
                </div>
              )}
              <div>
                <label htmlFor="imb-setor" className="rotulo"><IconeDado rotulo="Setor" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Setor</label>
                <select id="imb-setor" value={r.setorId} onChange={(e) => mudar('setorId', e.target.value)} className="campo">
                  <option value="">Sem setor</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <ComboLocal
                  id="imb-local"
                  obrigatorio
                  valor={r.localId}
                  onMudar={(l?: LocalFisico) => mudar('localId', l?.id || '')}
                  locais={locaisApi.locais}
                  unidades={locaisApi.unidades}
                  onCriar={locaisApi.criar}
                />
              </div>
              <div>
                <span className="rotulo" id="imb-estado"><IconeDado rotulo="Estado" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Estado</span>
                <div className="abas" role="radiogroup" aria-labelledby="imb-estado">
                  {(['bom', 'regular', 'ruim'] as EstadoImobilizado[]).map((e) => (
                    <button key={e} type="button" role="radio" aria-checked={r.estado === e} onClick={() => mudar('estado', e)} className="aba">
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: COR_ESTADO[e] }} aria-hidden="true" /> {ROTULO_ESTADO[e]}
                    </button>
                  ))}
                </div>
              </div>
              {item?.situacao !== 'baixado' && (
                <div>
                  <span className="rotulo" id="imb-situacao"><IconeDado rotulo="Situação" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Situação</span>
                  <div className="abas" role="radiogroup" aria-labelledby="imb-situacao">
                    {(['em_uso', 'guardado'] as SituacaoImobilizado[]).map((s) => (
                      <button key={s} type="button" role="radio" aria-checked={r.situacao === s} onClick={() => mudar('situacao', s)} className="aba">
                        {ROTULO_SITUACAO_IMOBILIZADO[s]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="sm:col-span-2">
                <label htmlFor="imb-obs" className="rotulo"><IconeDado rotulo="Observação" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Observação</label>
                <textarea id="imb-obs" rows={2} value={r.observacao} onChange={(e) => mudar('observacao', e.target.value)} className="campo" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="imb-foto" className="rotulo"><IconeDado rotulo="Foto" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Foto {r.fotos.length > 0 && <span className="texto-aux">({r.fotos.length} já anexada{r.fotos.length > 1 ? 's' : ''})</span>}</label>
                <input id="imb-foto" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFoto(e.target.files?.[0] || null)} className="campo" />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="imb-valor" className="rotulo"><IconeDado rotulo="Valor unitário" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Valor unitário</label>
                <CampoMoeda id="imb-valor" valor={r.valorUnitario} onMudar={(v) => mudar('valorUnitario', v)} />
                <p className="ajuda min-h-[1.25em]">Vazio ou zero = sem valor (não deprecia).</p>
              </div>
              <div>
                <label htmlFor="imb-data" className="rotulo"><IconeDado rotulo="Data da compra" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Data da compra</label>
                <input id="imb-data" type="date" value={r.dataCompra} onChange={(e) => mudar('dataCompra', e.target.value)} className="campo" />
              </div>
              <div>
                <label htmlFor="imb-fornecedor" className="rotulo"><IconeDado rotulo="Fornecedor" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Fornecedor</label>
                <CampoSugestoes id="imb-fornecedor" value={r.fornecedor} onChange={(v) => mudar('fornecedor', v)} sugestoes={nomesFornecedores} className="campo" />
              </div>
              <div>
                <label htmlFor="imb-nf" className="rotulo"><IconeDado rotulo="Número da NF" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Número da NF</label>
                <input id="imb-nf" value={r.numeroNf} onChange={(e) => mudar('numeroNf', e.target.value)} className="campo" maxLength={30} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="imb-chave" className="rotulo"><IconeDado rotulo="Chave de acesso (44 números)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Chave de acesso (44 números)</label>
                <input id="imb-chave" inputMode="numeric" value={r.chaveAcesso} onChange={(e) => mudar('chaveAcesso', e.target.value.replace(/[^\d ]/g, ''))} className="campo font-mono" maxLength={60} aria-invalid={!chaveValida(r.chaveAcesso) || undefined} />
              </div>
              <div>
                <label htmlFor="imb-garantia" className="rotulo"><IconeDado rotulo="Garantia até" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Garantia até</label>
                <input id="imb-garantia" type="date" value={r.garantiaAte} onChange={(e) => mudar('garantiaAte', e.target.value)} className="campo" />
              </div>
              <div>
                <label htmlFor="imb-vida" className="rotulo"><IconeDado rotulo="Vida útil (anos)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Vida útil (anos)</label>
                <input id="imb-vida" type="number" min={1} max={100} value={r.vidaUtilAnos} onChange={(e) => mudar('vidaUtilAnos', Number(e.target.value))} className="campo" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="imb-anexo" className="rotulo"><IconeDado rotulo="Nota fiscal (PDF ou XML)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Nota fiscal (PDF ou XML) {r.anexoNome && !anexo && <span className="texto-aux">· atual: {r.anexoNome}</span>}</label>
                <input id="imb-anexo" type="file" accept="application/pdf,.xml,application/xml,text/xml" onChange={(e) => setAnexo(e.target.files?.[0] || null)} className="campo" />
              </div>
            </div>
            <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-sm text-slate-700" aria-live="polite">
              {r.valorUnitario ? (
                conta.semDados ? (
                  <>Informe a data da compra para calcular a depreciação.</>
                ) : (
                  <>
                    <strong>{conta.anos} anos</strong> · {brl(conta.mensal)}/mês ({conta.pctAno.toLocaleString('pt-BR')}% ao ano) · hoje <strong>{brl(conta.valorHoje ?? 0)}</strong>
                    {qtd > 1 && <span className="texto-aux"> · por item; {qtd} itens = {brl((conta.valorHoje ?? 0) * qtd)}</span>}
                  </>
                )
              ) : (
                <>Sem valor: o item não soma no valor nem deprecia.</>
              )}
            </p>
          </>
        )}
      </div>
    </Janela>
  );
};

// -----------------------------------------------------------------------------
// Ficha do item: dados, nota fiscal, depreciação e baixa
// -----------------------------------------------------------------------------
const abrirArquivo = async (caminho: string) => {
  try {
    window.open(await linkTemporarioDb(caminho), '_blank', 'noopener');
  } catch (e) {
    window.alert(mensagemDeErro(e));
  }
};

const FichaImobilizado: React.FC<{
  item: Imobilizado;
  nomeLocal: string;
  nomeSetor: string;
  onFechar: () => void;
  onEditar: () => void;
  onAlterado: (i: Imobilizado) => void;
}> = ({ item: i, nomeLocal, nomeSetor, onFechar, onEditar, onAlterado }) => {
  const [baixando, setBaixando] = useState(false);
  const [etiqueta, setEtiqueta] = useState(false);
  // 22/12 (achado 46): etiqueta e quem cadastrou/quando ficam na ficha
  const { employees } = useApp();
  const quemCadastrou = i.criadoPor ? employees.find((e) => e.id === i.criadoPor)?.nome || 'usuário removido' : '';
  const cadastro = [i.criadoEm ? formatDate(i.criadoEm) : '', quemCadastrou ? `por ${quemCadastrou}` : ''].filter(Boolean).join(' ');
  const d = depreciacaoImobilizado(i);
  const mensal = d.anos ? d.valorCompra / (d.anos * 12) : 0;
  const pctDepreciado = d.valorCompra > 0 ? Math.min(100, Math.round((d.acumulada / d.valorCompra) * 100)) : 0;

  const desfazer = async () => {
    if (!(await confirmar({ titulo: `Desfazer a baixa de ${i.tag}?`, mensagem: 'O item volta para o imobilizado como guardado.', confirmar: 'Desfazer baixa' }))) return;
    try {
      onAlterado(demo ? { ...i, situacao: 'guardado', baixa: undefined } : await baixarImobilizadoDb(i.id, null));
    } catch (e) {
      window.alert(mensagemDeErro(e));
    }
  };

  return (
    <>
    <Janela
      titulo={`${i.tag} · ${i.descricao}`}
      subtitulo={
        <span className="inline-flex flex-wrap items-center gap-2">
          {ROTULO_TIPO_IMOBILIZADO[i.tipo]}
          <span className={`selo ${i.situacao === 'baixado' ? 'selo-problema' : i.situacao === 'guardado' ? 'selo-neutro' : 'selo-ok'}`}>{ROTULO_SITUACAO_IMOBILIZADO[i.situacao]}</span>
        </span>
      }
      icone={<Armchair />}
      tamanho="ficha"
      onFechar={onFechar}
      acoes={
        <>
          <button type="button" onClick={onEditar} className="btn btn-secundario">Editar</button>
          {/* Reteste 23/12: etiqueta com QR, como nos equipamentos */}
          <button type="button" onClick={() => setEtiqueta(true)} className="btn btn-secundario"><Printer /> Etiqueta</button>
          {i.situacao === 'baixado' ? (
            <button type="button" onClick={() => void desfazer()} className="btn btn-secundario"><Undo2 /> Desfazer baixa</button>
          ) : (
            <button type="button" onClick={() => setBaixando(true)} className="btn btn-perigo">Registrar baixa</button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {/* 09/12: ficha enxuta — baixa no topo, valores em destaque, só o que foi preenchido */}
        {i.baixa && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-900">
            <span className="font-semibold">Baixado em {formatDate(i.baixa.data)}</span>
            <span>{ROTULO_MOTIVO_BAIXA[i.baixa.motivo]}</span>
            <span>{ROTULO_DESTINO_BAIXA[i.baixa.destino]}</span>
            {i.baixa.valorVenda != null && <span>Vendido por {brl(i.baixa.valorVenda)}</span>}
            {i.baixa.observacao && <span className="w-full text-sm opacity-80">{i.baixa.observacao}</span>}
          </div>
        )}

        {semNf(i) && (
          <p className="selo-atencao flex items-center gap-2 rounded-lg border p-2 text-sm">
            <AlertTriangle className="ico-sm" aria-hidden="true" /> {semValor(i) ? 'Sem nota fiscal e sem valor: não entra no valor nem deprecia.' : 'Sem nota fiscal: falta o número da nota.'}
            <button type="button" onClick={onEditar} className="link ml-auto">Informar NF</button>
          </p>
        )}
        {!semValor(i) && (
          <section className="cartao space-y-3 p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <p className="texto-aux">Valor de compra</p>
                <p className="num text-xl font-semibold text-slate-900">{brl(Number(i.valorUnitario))}</p>
              </div>
              <div>
                <p className="texto-aux">{i.baixa ? 'Valor contábil na baixa' : 'Valor contábil'}</p>
                <p className="num text-xl font-semibold text-slate-900">{d.semDados ? '—' : brl(d.valorAtual)}</p>
              </div>
              <div>
                <p className="texto-aux">Depreciado</p>
                <p className="num text-xl font-semibold text-slate-900">{d.semDados ? '—' : brl(d.acumulada)}</p>
              </div>
            </div>
            {d.semDados ? (
              <p className="texto-aux">Informe a data da compra para calcular a depreciação.</p>
            ) : (
              <div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={pctDepreciado} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-blue-600" style={{ width: `${pctDepreciado}%` }} />
                </div>
                <p className="texto-aux mt-1">
                  {pctDepreciado}% · {d.anos} anos · {brl(mensal)}/mês
                  {!i.baixa && d.zeraEm ? ` · zera em ${formatDate(d.zeraEm)}` : ''}
                </p>
              </div>
            )}
          </section>
        )}

        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
          {(
            [
              ['Etiqueta (patrimônio)', <span key="t" className="font-mono">{i.tag}</span>],
              ['Código da etiqueta', i.codigoEtiqueta ? <span key="c" className="font-mono break-all">{i.codigoEtiqueta}</span> : ''],
              ['Cadastrado em', cadastro],
              ['Local', nomeLocal],
              ['Setor', nomeSetor],
              ['Estado', <span key="e" className="inline-flex items-center gap-1.5"><Ponto estado={i.estado} /> {ROTULO_ESTADO[i.estado]}</span>],
              ['Fabricante', i.fabricante],
              ['Data da compra', i.dataCompra ? formatDate(i.dataCompra) : ''],
              ['Nota fiscal', i.numeroNf],
              ['Fornecedor', i.fornecedorNome],
              ['Garantia até', i.garantiaAte ? formatDate(i.garantiaAte) : ''],
              [
                'Arquivo da NF',
                i.anexoCaminho ? (
                  <button key="a" type="button" onClick={() => void abrirArquivo(i.anexoCaminho!)} className="link">{i.anexoNome || 'Abrir'}</button>
                ) : (
                  ''
                ),
              ],
            ] as [string, React.ReactNode][]
          )
            .filter(([, v]) => v !== '' && v != null)
            .map(([r, v]) => (
              <div key={r}>
                <dt className="texto-aux">{r}</dt>
                <dd className="text-slate-900">{v}</dd>
              </div>
            ))}
          {i.chaveAcesso && (
            <div className="sm:col-span-3">
              <dt className="texto-aux">Chave de acesso</dt>
              <dd className="font-mono text-xs break-all text-slate-900">{i.chaveAcesso}</dd>
            </div>
          )}
          {i.observacao && (
            <div className="sm:col-span-3">
              <dt className="texto-aux">Observação</dt>
              <dd className="text-slate-900">{i.observacao}</dd>
            </div>
          )}
          {i.fotos.length > 0 && (
            <div className="sm:col-span-3">
              <dt className="texto-aux">Fotos</dt>
              <dd className="flex flex-wrap gap-2">
                {i.fotos.map((f, n) => (
                  <button key={f} type="button" onClick={() => void abrirArquivo(f)} className="link">Foto {n + 1}</button>
                ))}
              </dd>
            </div>
          )}
        </dl>
        {i.loteId && <p className="texto-aux">Cadastrado em lote, junto com outros itens da mesma nota.</p>}
      </div>
    </Janela>
      {etiqueta && <EtiquetaImobilizadoModal item={i} onClose={() => setEtiqueta(false)} />}
      {/* 29/12: fora da ficha — dentro dela, a baixa sumia junto quando a ficha se escondia */}
      {baixando && (
        <FormBaixaImobilizado
          item={i}
          onFechar={() => setBaixando(false)}
          onSalvo={(novo) => {
            onAlterado(novo);
            setBaixando(false);
          }}
        />
      )}
    </>
  );
};

const MOTIVOS: MotivoBaixa[] = ['obsoleto', 'defeito', 'perda', 'roubo_furto', 'sinistro', 'outro'];
const DESTINOS: DestinoBaixa[] = ['venda', 'doacao', 'descarte', 'reciclagem', 'nao_se_aplica'];

const FormBaixaImobilizado: React.FC<{ item: Imobilizado; onFechar: () => void; onSalvo: (i: Imobilizado) => void }> = ({ item, onFechar, onSalvo }) => {
  // Motivo e destino começam vazios: quem dá a baixa escolhe
  const [b, setB] = useState<Omit<BaixaImobilizado, 'motivo' | 'destino'> & { motivo: MotivoBaixa | ''; destino: DestinoBaixa | '' }>({
    data: isoLocal(new Date()).slice(0, 10),
    motivo: '',
    destino: '',
  });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    const { motivo, destino } = b;
    if (!b.data) return setErro('Informe a data da baixa.');
    if (!motivo) return setErro('Escolha o motivo da baixa.');
    if (!destino) return setErro('Escolha o destino do item.');
    if (item.dataCompra && b.data < item.dataCompra) return setErro('A baixa não pode ser antes da compra.');
    // 22/12 (achado 48): venda exige valor maior que zero (o banco recusa igual)
    if (b.destino === 'venda' && !(Number(b.valorVenda) > 0)) return setErro('Informe o valor de venda (maior que zero). Se não houve pagamento, use o destino "Doação".');
    const ok = await confirmar({
      titulo: `Dar baixa em ${item.tag}?`,
      mensagem: `${ROTULO_MOTIVO_BAIXA[motivo]} · ${ROTULO_DESTINO_BAIXA[destino]}.\n\nO item sai dos vigentes e do valor do patrimônio.\n\nDá para desfazer na ficha: o item volta como guardado.`,
      confirmar: 'Dar baixa',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (!ok) return;
    setSalvando(true);
    try {
      const baixa: BaixaImobilizado = { ...b, motivo, destino };
      onSalvo(demo ? { ...item, situacao: 'baixado', baixa: { ...baixa, valorVenda: destino === 'venda' ? b.valorVenda : undefined } } : await baixarImobilizadoDb(item.id, baixa));
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  };
  const naBaixa = depreciacaoImobilizado(item, b.data || new Date()).valorAtual;
  return (
    <Janela
      titulo={`Baixa de ${item.tag}`} idTitulo="janela-baixa-imobilizado"
      subtitulo={item.descricao}
      tamanho="m"
      onFechar={onFechar}
      rodape={
        <>
          <button type="button" onClick={onFechar} className="btn btn-secundario">Cancelar</button>
          <button type="button" disabled={salvando} onClick={() => void salvar()} className="btn btn-perigo">Registrar baixa</button>
        </>
      }
    >
      <div className="space-y-3">
        {erro && <p role="alert" className="selo-problema rounded-lg border p-2 text-sm">{erro}</p>}
        <div>
          <label htmlFor="bx-data" className="rotulo"><IconeDado rotulo="Data" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Data *</label>
          <input id="bx-data" type="date" value={b.data} onChange={(e) => setB({ ...b, data: e.target.value })} className="campo" />
        </div>
        <div>
          <label htmlFor="bx-motivo" className="rotulo"><IconeDado rotulo="Motivo" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Motivo *</label>
          <select id="bx-motivo" value={b.motivo} onChange={(e) => setB({ ...b, motivo: e.target.value as MotivoBaixa })} className="campo">
            <option value="">Selecione...</option>
            {MOTIVOS.map((m) => <option key={m} value={m}>{ROTULO_MOTIVO_BAIXA[m]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="bx-destino" className="rotulo"><IconeDado rotulo="Destino" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Destino *</label>
          <select id="bx-destino" value={b.destino} onChange={(e) => setB({ ...b, destino: e.target.value as DestinoBaixa })} className="campo">
            <option value="">Selecione...</option>
            {DESTINOS.map((m) => <option key={m} value={m}>{ROTULO_DESTINO_BAIXA[m]}</option>)}
          </select>
        </div>
        {b.destino === 'venda' && (
          <div>
            <label htmlFor="bx-venda" className="rotulo"><IconeDado rotulo="Valor de venda" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Valor de venda *</label>
            <CampoMoeda id="bx-venda" valor={b.valorVenda} onMudar={(v) => setB({ ...b, valorVenda: v })} />
          </div>
        )}
        <div>
          <label htmlFor="bx-obs" className="rotulo"><IconeDado rotulo="Observação" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Observação</label>
          <textarea id="bx-obs" rows={2} value={b.observacao || ''} onChange={(e) => setB({ ...b, observacao: e.target.value })} className="campo" />
        </div>
        {!semValor(item) && <p className="ajuda">Valor contábil na data da baixa: {brl(naBaixa)}.</p>}
      </div>
    </Janela>
  );
};

const PadraoTag: React.FC<{ atual: RegraTag; onFechar: () => void; onSalvo: (p: RegraTag) => void }> = ({ atual, onFechar, onSalvo }) => {
  const [p, setP] = useState<RegraTag>(atual);
  const [erro, setErro] = useState<string | null>(null);
  const salvar = async () => {
    if (!p.prefixo.trim()) return setErro('Informe o prefixo.');
    try {
      await salvarPadraoTagImobilizadoDb(p);
      onSalvo({ prefixo: p.prefixo.trim(), digitos: p.digitos });
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };
  return (
    <Janela
      titulo="Tag do imobilizado"
      subtitulo="Vale para os próximos cadastros; as tags já usadas não mudam"
      tamanho="p"
      onFechar={onFechar}
      rodape={
        <>
          <button type="button" onClick={onFechar} className="btn btn-secundario">Cancelar</button>
          <button type="button" onClick={() => void salvar()} className="btn btn-primario">Salvar</button>
        </>
      }
    >
      <div className="space-y-3">
        {erro && <p role="alert" className="selo-problema rounded-lg border p-2 text-sm">{erro}</p>}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="tag-prefixo" className="rotulo"><IconeDado rotulo="Prefixo" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Prefixo</label>
            <input id="tag-prefixo" value={p.prefixo} maxLength={12} onChange={(e) => setP({ ...p, prefixo: e.target.value })} className="campo" />
          </div>
          <div>
            <label htmlFor="tag-digitos" className="rotulo"><IconeDado rotulo="Dígitos" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Dígitos</label>
            <input id="tag-digitos" type="number" min={1} max={8} value={p.digitos} onChange={(e) => setP({ ...p, digitos: Math.min(8, Math.max(1, Number(e.target.value) || 4)) })} className="campo" />
          </div>
        </div>
        <p className="ajuda">Exemplo: {exemploTag(p)}</p>
      </div>
    </Janela>
  );
};

/**
 * 23/12 · Escanear etiqueta: a ficha (ou o cadastro com o código lido) do imobilizado aberta de
 * qualquer tela, por cima dela, sem trocar de tela. Gravar avisa a lista e o leitor.
 */
export const ImobilizadoAvulso: React.FC<{ fichaId?: string; novoComCodigo?: string; onFechar: () => void }> = ({ fichaId: fichaInicial, novoComCodigo, onFechar }) => {
  const { departments } = useApp();
  const { itens, padrao } = useImobilizado();
  const locaisApi = useLocais();
  const [fichaId, setFichaId] = useState<string | undefined>(fichaInicial);
  const [cadastro, setCadastro] = useState<Imobilizado | 'novo' | null>(novoComCodigo !== undefined ? 'novo' : null);
  const item = (itens || []).find((i) => i.id === fichaId);
  const nomeLocal = (id?: string) => nomeDoLocal(locaisApi.locais.find((l) => l.id === id));
  if (itens === null) {
    return (
      <Janela titulo="Imobilizado" icone={<Armchair />} onFechar={onFechar} tamanho="p">
        <Carregando />
      </Janela>
    );
  }
  if (cadastro) {
    return (
      <FormImobilizado
        item={cadastro === 'novo' ? undefined : cadastro}
        itens={itens}
        padrao={padrao}
        locaisApi={locaisApi}
        codigoInicial={cadastro === 'novo' ? novoComCodigo : undefined}
        onFechar={() => (cadastro === 'novo' ? onFechar() : setCadastro(null))}
        onSalvo={(novos) => {
          avisarImobilizadoAlterado(novos);
          setCadastro(null);
          setFichaId(novos[0]?.id);
        }}
      />
    );
  }
  if (!item) {
    return (
      <Janela titulo="Imobilizado" icone={<Armchair />} onFechar={onFechar} tamanho="p">
        <p className="texto-aux">Item não encontrado nesta empresa.</p>
      </Janela>
    );
  }
  return (
    <FichaImobilizado
      item={item}
      nomeLocal={nomeLocal(item.localId)}
      nomeSetor={departments.find((d) => d.id === item.setorId)?.nome || ''}
      onFechar={onFechar}
      onEditar={() => setCadastro(item)}
      onAlterado={(i) => avisarImobilizadoAlterado([i])}
    />
  );
};
