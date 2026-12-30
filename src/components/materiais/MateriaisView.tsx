// Tela "Material de apoio": lista, visualização (modelo A, documento) e edição.
import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { Archive, ArchiveRestore, Link2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { extensoesMaterial } from './extensoesMaterial.ts';
import { aplicarImagens, atualizarRotulosVinculos, exibicaoEfetivaLink, extrairVinculos, hrefInterno, lerHrefInterno, dominioDe, materialCombinaBusca, ROTULO_AUDIENCIA, type TipoVinculo, type VinculoExtraido } from '../../utils/materiaisConteudo.ts';
import { podeAbrirFicha } from '../../utils/vinculos.ts';
import { ligarBotoesCopiar, useResolverVinculos } from './resolverVinculos.ts';
import { arquivarMaterial, excluirMaterial, listarArquivados, listarMateriais, lerMaterial, podeEditar, resolverImagens, type MaterialCompleto, type MaterialResumo } from '../../services/materiaisDb.ts';
import type { TipoFicha } from '../../utils/fichas.ts';
import { EditorMaterial } from './EditorMaterial.tsx';
import { avisar, confirmar } from '../ui/dialogo.tsx';
import './materiais.css';

/** Tipo do vínculo no banco → tipo da ficha que abre */
const FICHA_DO_VINCULO: Record<Exclude<TipoVinculo, 'link'>, TipoFicha> = { equipamento: 'ativo', colaborador: 'colaborador', licenca: 'software' };
const ROTULO: Record<TipoVinculo, string> = { equipamento: 'Equipamento', colaborador: 'Colaborador', licenca: 'Licença', link: 'Link' };

type Modo = { tipo: 'lista' } | { tipo: 'ver'; material: MaterialCompleto; podeEditar: boolean } | { tipo: 'editar'; material: MaterialCompleto | null };

/** Carrega o material com os links das imagens já assinados para mostrar */
async function carregarCompleto(id: string): Promise<MaterialCompleto> {
  const m = await lerMaterial(id);
  const mapa = await resolverImagens(m.conteudo);
  return { ...m, conteudo: aplicarImagens(m.conteudo, mapa) };
}

export const MateriaisView: React.FC<{ materialInicial?: string }> = ({ materialInicial }) => {
  const { abrirFicha, currentRole } = useApp();
  const ehTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const [modo, setModo] = useState<Modo>({ tipo: 'lista' });
  const [lista, setLista] = useState<MaterialResumo[] | null>(null);
  const [arquivados, setArquivados] = useState<MaterialResumo[]>([]);
  const [verArquivados, setVerArquivados] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');

  // Trocar "versao" pede a lista de novo (depois de salvar, arquivar ou voltar)
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    let cancelado = false;
    Promise.all([listarMateriais(), listarArquivados(ehTI)])
      .then(([l, arq]) => {
        if (!cancelado) {
          setErro(null);
          setLista(l);
          setArquivados(arq);
          if (arq.length === 0) setVerArquivados(false);
        }
      })
      .catch((e: unknown) => {
        if (!cancelado) {
          setErro(e instanceof Error ? e.message : 'Não foi possível carregar os materiais.');
          setLista([]);
        }
      });
    return () => {
      cancelado = true;
    };
  }, [versao, ehTI]);

  const abrir = async (id: string) => {
    try {
      const [material, editavel] = await Promise.all([carregarCompleto(id), podeEditar(id)]);
      setModo({ tipo: 'ver', material, podeEditar: editavel });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir o material.');
    }
  };

  // Vindo da ficha (pessoa/equipamento/licença) ou da sugestão no chamado
  const abriuInicial = useRef(false);
  useEffect(() => {
    if (!materialInicial || abriuInicial.current) return;
    abriuInicial.current = true;
    void abrir(materialInicial);
  }, [materialInicial]);

  const abrirEdicao = async (id: string | null) => {
    if (!id) return setModo({ tipo: 'editar', material: null });
    try {
      setModo({ tipo: 'editar', material: await carregarCompleto(id) });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir o material.');
    }
  };

  if (modo.tipo === 'editar')
    return (
      <div className="h-[calc(100vh-7rem)]">
        <EditorMaterial
          inicial={modo.material}
          onVoltar={() => { setModo({ tipo: 'lista' }); recarregar(); }}
          onSalvo={async (id) => { await abrir(id); recarregar(); }}
        />
      </div>
    );

  if (modo.tipo === 'ver')
    return (
      <VisualizarMaterial
        material={modo.material}
        podeEditar={modo.podeEditar}
        onVoltar={() => { setModo({ tipo: 'lista' }); recarregar(); }}
        onEditar={() => abrirEdicao(modo.material.id)}
        onAbrirFicha={(tipo, id) => abrirFicha({ tipo, id })}
        onArquivar={async () => {
          const arquivar = !modo.material.arquivado;
          if (
            arquivar &&
            !(await confirmar({
              titulo: 'Arquivar este material?',
              mensagem: 'Ele sai da lista, das fichas e das sugestões, para todos. Nada é apagado: dá para restaurar em "Arquivados".',
              confirmar: 'Arquivar',
              cancelar: 'Voltar',
            }))
          )
            return;
          try {
            await arquivarMaterial(modo.material.id, arquivar);
          } catch (e) {
            await avisar({ titulo: arquivar ? 'Não foi possível arquivar' : 'Não foi possível restaurar', mensagem: e instanceof Error ? e.message : 'Tente de novo.' });
            return;
          }
          if (arquivar) setModo({ tipo: 'lista' });
          else await abrir(modo.material.id);
          recarregar();
        }}
        onExcluir={async () => {
          if (
            !(await confirmar({
              titulo: 'Excluir este material?',
              mensagem: 'O material, os vínculos e as imagens dele são apagados de vez. Não dá para desfazer.',
              confirmar: 'Excluir',
              cancelar: 'Voltar',
            }))
          )
            return;
          try {
            await excluirMaterial(modo.material.id);
          } catch (e) {
            await avisar({ titulo: 'Não foi possível excluir', mensagem: e instanceof Error ? e.message : 'Tente de novo.' });
            return;
          }
          setModo({ tipo: 'lista' });
          recarregar();
        }}
      />
    );

  const base = verArquivados ? arquivados : lista;
  const listaFiltrada = (base ?? []).filter((m) => materialCombinaBusca(m, busca));

  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Material de apoio</h1>
          <p className="text-sm text-slate-500">Passo a passo e documentação. Rascunho só o autor e a T.I. veem; publicado conforme a audiência.</p>
        </div>
        <button type="button" onClick={() => abrirEdicao(null)} className="btn btn-primario">
          <Plus size={16} /> Novo material
        </button>
      </div>
      {erro && <div role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex w-full max-w-md items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2">
          <Search size={16} className="shrink-0 text-slate-400" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por título, conteúdo ou categoria"
            aria-label="Buscar material de apoio"
            className="w-full text-sm outline-none"
          />
        </div>
        {(arquivados.length > 0 || verArquivados) && (
          <button type="button" aria-pressed={verArquivados} onClick={() => setVerArquivados((v) => !v)} className="btn btn-secundario">
            <Archive size={15} /> {verArquivados ? 'Voltar aos materiais' : `Arquivados (${arquivados.length})`}
          </button>
        )}
      </div>
      {lista === null && <p className="text-sm text-slate-400">Carregando…</p>}
      {!verArquivados && lista?.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Nenhum material ainda.</p>}
      {base !== null && base.length > 0 && listaFiltrada.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Nenhum material combina com “{busca}”.</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {listaFiltrada.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => abrir(m.id)} className="w-full rounded-lg border border-slate-200 bg-white p-4 text-left hover:border-blue-300">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs uppercase tracking-wide text-slate-500">{m.categoria}</span>
                <span className="flex gap-1">
                  {m.arquivado && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-700">Arquivado</span>}
                  {!m.publicado && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">Rascunho</span>}
                  {m.publicado && m.audiencia === 'ti' && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-700">{ROTULO_AUDIENCIA.ti}</span>}
                </span>
              </div>
              <div className="mt-1 font-semibold text-slate-900">{m.titulo}</div>
              <div className="mt-1 text-xs text-slate-400">Atualizado em {new Date(m.atualizadoEm).toLocaleDateString('pt-BR')}</div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

interface VisualizarProps {
  material: MaterialCompleto;
  podeEditar: boolean;
  onVoltar: () => void;
  onEditar: () => void;
  /** Arquiva, ou restaura se já estiver arquivado */
  onArquivar: () => void;
  onExcluir: () => void;
  onAbrirFicha: (tipo: TipoFicha, id: string) => void;
}

/** Modelo A (documento): texto de leitura, vínculos ao lado. Links internos abrem a ficha. */
const VisualizarMaterial: React.FC<VisualizarProps> = ({ material, podeEditar: editavel, onVoltar, onEditar, onArquivar, onExcluir, onAbrirFicha }) => {
  const { assets, currentRole, currentUser } = useApp();
  const resolver = useResolverVinculos();
  const artigoRef = useRef<HTMLElement>(null);
  // Rótulo acompanha o alvo renomeado; alvo não encontrado vira texto simples
  const [conteudo] = useState(() => atualizarRotulosVinculos(material.conteudo, resolver));
  const editor = useEditor({
    extensions: extensoesMaterial('', false),
    content: conteudo,
    editable: false,
    immediatelyRender: false,
    editorProps: { attributes: { class: 'material-texto outline-none' } },
  });
  const vinculos: VinculoExtraido[] = extrairVinculos(material.conteudo);

  useEffect(() => {
    ligarBotoesCopiar(artigoRef.current);
  }, [editor]);

  // A ficha só abre para quem pode abri-la (colaborador: a própria e o seu
  // equipamento; RH: sem software). Sem permissão, o vínculo é só leitura.
  const podeAbrir = (v: VinculoExtraido) => {
    if (v.tipo === 'link' || !v.alvoId) return false;
    if (resolver(v.tipo, v.alvoId) === null) return false;
    return podeAbrirFicha(currentRole, FICHA_DO_VINCULO[v.tipo], {
      meuId: currentUser?.id,
      colaboradorId: v.tipo === 'colaborador' ? v.alvoId : undefined,
      custodianteId: v.tipo === 'equipamento' ? assets.find((a) => a.id === v.alvoId)?.custodianteId : undefined,
    });
  };

  // Links internos (nexus:...) abrem a ficha em vez de navegar
  const cliqueNoTexto = (evento: React.MouseEvent<HTMLDivElement>) => {
    const link = (evento.target as HTMLElement).closest('a');
    const href = link?.getAttribute('href') ?? '';
    const interno = lerHrefInterno(href);
    if (!interno) return;
    evento.preventDefault();
    const vinculo = vinculos.find((v) => v.tipo === interno.tipo && v.alvoId === interno.alvoId);
    if (vinculo && podeAbrir(vinculo))
      onAbrirFicha(FICHA_DO_VINCULO[interno.tipo as Exclude<TipoVinculo, 'link'>], interno.alvoId);
  };

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-4 p-3 sm:p-6">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onVoltar} className="text-sm text-slate-500 hover:text-slate-800">← Materiais de apoio</button>
        <div className="flex gap-2">
          {editavel && (
            <button type="button" onClick={onExcluir} className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
              <Trash2 size={15} /> Excluir
            </button>
          )}
          {editavel && (
            <button type="button" onClick={onArquivar} className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
              {material.arquivado ? <ArchiveRestore size={15} /> : <Archive size={15} />} {material.arquivado ? 'Restaurar' : 'Arquivar'}
            </button>
          )}
          {editavel && !material.arquivado && (
            <button type="button" onClick={onEditar} className="btn btn-primario">
              <Pencil size={15} /> Editar
            </button>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto lg:flex-row lg:overflow-y-visible">
        <article ref={artigoRef} className="min-w-0 shrink-0 overflow-x-hidden rounded-lg border border-slate-200 bg-white p-4 sm:p-6 lg:flex-1 lg:shrink lg:overflow-y-auto lg:p-10">
          <div className="mb-1 text-xs uppercase tracking-wide text-slate-500">
            {material.categoria}
            {material.arquivado ? ' · Arquivado' : ''}
            {!material.publicado ? ' · Rascunho' : material.audiencia === 'ti' ? ` · ${ROTULO_AUDIENCIA.ti}` : ''}
          </div>
          <h1 className="mb-2 text-3xl font-bold text-slate-900">{material.titulo}</h1>
          <div className="mb-6 border-b border-slate-200 pb-4 text-sm text-slate-500">Atualizado em {new Date(material.atualizadoEm).toLocaleDateString('pt-BR')}</div>
          <div onClick={cliqueNoTexto}>
            <EditorContent editor={editor} />
          </div>
        </article>

        <aside className="w-full shrink-0 overflow-x-hidden rounded-lg lg:w-72 lg:overflow-y-auto border border-slate-200 bg-white p-4">
          <div className="mb-3 text-xs uppercase tracking-wide text-slate-500">Vinculado a</div>
          {vinculos.length === 0 && <p className="text-sm text-slate-400">Nenhum vínculo.</p>}
          <ul className="space-y-3">
            {vinculos.map((v) => {
              // Regra única (a mesma do texto): vale a escolha guardada
              const href = v.tipo === 'link' ? (v.url ?? '') : hrefInterno(v.tipo, v.alvoId ?? '');
              const pilula = exibicaoEfetivaLink(href, v.exibicao) === 'pilula';
              const rotulo = v.tipo === 'link' ? '' : resolver(v.tipo, v.alvoId ?? '');
              return (
                <li key={`${v.tipo}:${v.alvoId ?? v.url}`} className="min-w-0">
                  <div className="mb-1 text-[11px] uppercase tracking-wide text-slate-400">{ROTULO[v.tipo]}</div>
                  {v.tipo === 'link' ? (
                    <a href={v.url} target="_blank" rel="noopener noreferrer" className={
                        pilula
                          ? 'inline-flex max-w-full items-start gap-1 rounded-full border border-blue-200 bg-blue-50 px-3 py-0.5 text-sm text-blue-800 hover:bg-blue-100'
                          : 'inline-flex max-w-full items-start gap-1 text-sm text-blue-700 underline'
                      }>
                      <Link2 size={14} className="mt-0.5 shrink-0" />
                      <span className="min-w-0 [overflow-wrap:anywhere]">{v.rotulo || dominioDe(v.url ?? '')}</span>
                    </a>
                  ) : rotulo === null ? (
                    <span className="text-sm text-slate-500 [overflow-wrap:anywhere]">{v.rotulo || ROTULO[v.tipo]} (não encontrado)</span>
                  ) : podeAbrir(v) ? (
                    <button
                      type="button"
                      onClick={() => onAbrirFicha(FICHA_DO_VINCULO[v.tipo as Exclude<TipoVinculo, 'link'>], v.alvoId ?? '')}
                      className={
                        pilula
                          ? 'inline-block max-w-full whitespace-normal rounded-full border border-blue-200 bg-blue-50 px-3 py-0.5 text-left align-top text-sm text-blue-800 [overflow-wrap:anywhere] hover:bg-blue-100'
                          : 'max-w-full text-left text-sm text-blue-700 underline underline-offset-2 [overflow-wrap:anywhere]'
                      }
                    >
                      {rotulo}
                    </button>
                  ) : (
                    <span
                      className={
                        pilula
                          ? 'inline-block max-w-full whitespace-normal rounded-full border border-slate-200 bg-slate-50 px-3 py-0.5 align-top text-sm text-slate-700 [overflow-wrap:anywhere]'
                          : 'text-sm text-slate-700 underline underline-offset-2 [overflow-wrap:anywhere]'
                      }
                    >
                      {rotulo}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
};
