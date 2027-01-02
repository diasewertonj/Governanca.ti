// Editor do material de apoio · modelo Mix A+B: barra enxuta no topo, vínculo com
// "Vincular" ou colando um link (pergunta a forma de exibir) e faixa à direita.
// Lote 2: audiência ao publicar, categorias fixas, blocos de estilo fechado,
// autosave de rascunho, colar/arrastar imagem e colar de Word/web avisando o
// que foi simplificado. Lote 3 (item 5, opção A): barra agrupada por intenção
// com separadores e pílula só para vínculo interno (link comum é link).
import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import {
  Bold, Code, CodeXml, Heading2, Heading3, ImageIcon, Italic, Link2, List, ListChecks, ListOrdered,
  Minus, Quote, Redo2, Search, Strikethrough, Table as TableIcon, Underline, Undo2, Users, X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { arquivosColados } from '../../utils/arquivosColados.ts';
import { extensoesMaterial } from './extensoesMaterial.ts';
import { ligarBotoesCopiar, useResolverVinculos } from './resolverVinculos.ts';
import {
  atualizarRotulosVinculos, categoriaConhecida, CATEGORIAS_MATERIAL, dominioDe, exibicaoEfetivaLink, extrairVinculos,
  hrefInterno, lerHrefInterno, LIMITE_TITULO_MATERIAL, limparHtmlColado, podeAutosave, urlSegura,
  validarMaterial, type AudienciaMaterial, type ExibicaoLink, type NoDoc, type TipoVinculo, type VinculoExtraido,
} from '../../utils/materiaisConteudo.ts';
import { enviarImagem, salvarMaterial, type MaterialCompleto } from '../../services/materiaisDb.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import './materiais.css';

const DOC_VAZIO: NoDoc = { type: 'doc', content: [{ type: 'paragraph' }] };
const ROTULO_VINCULO: Record<TipoVinculo, string> = { equipamento: 'Equipamento', colaborador: 'Colaborador', licenca: 'Licença', link: 'Link' };

interface Props {
  /** Material já com as imagens com link novo (ou nada, para um material novo) */
  inicial: MaterialCompleto | null;
  onVoltar: () => void;
  onSalvo: (id: string) => void;
}

interface Selecao {
  podeDesfazer: boolean;
  podeRefazer: boolean;
  tabela: boolean;
  link: { href: string; exibicao: ExibicaoLink; interno: boolean } | null;
  imagem: { chave: string; legenda: string; alt: string } | null;
  ativos: Record<string, boolean>;
}

const SELECAO_VAZIA: Selecao = { podeDesfazer: false, podeRefazer: false, tabela: false, link: null, imagem: null, ativos: {} };

export const EditorMaterial: React.FC<Props> = ({ inicial, onVoltar, onSalvo }) => {
  const { assets, employees, licenses, currentRole } = useApp();
  // 01/01/2027: só T.I. e RH publicam para toda a empresa (o banco confere); os demais enviam para a T.I.
  const publicaParaEmpresa = currentRole === 'ti_admin' || currentRole === 'ti_suporte' || currentRole === 'rh';
  const [audienciaInicial] = useState<AudienciaMaterial>(publicaParaEmpresa ? inicial?.audiencia ?? 'empresa' : 'ti');
  const resolver = useResolverVinculos();
  // Rótulo do vínculo já entra atualizado (alvo renomeado) e sem pílula se o
  // alvo não for encontrado; salvar grava o rótulo novo e refaz os vínculos.
  const [conteudoInicial] = useState<NoDoc>(() => atualizarRotulosVinculos(inicial?.conteudo ?? DOC_VAZIO, resolver));
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [categoria, setCategoria] = useState(inicial?.categoria ?? CATEGORIAS_MATERIAL[0]);
  const [audiencia, setAudiencia] = useState<AudienciaMaterial>(audienciaInicial);
  const [publicadoAtual] = useState(inicial?.publicado ?? false);
  const [vinculos, setVinculos] = useState<VinculoExtraido[]>(() => extrairVinculos(conteudoInicial));
  const [painel, setPainel] = useState<null | 'link' | 'vincular'>(null);
  const [linkEditando, setLinkEditando] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitulo, setLinkTitulo] = useState('');
  const [linkExibicao, setLinkExibicao] = useState<ExibicaoLink>('pilula');
  const [busca, setBusca] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoColagem, setAvisoColagem] = useState<string | null>(null);
  const [selecao, setSelecao] = useState<Selecao>(SELECAO_VAZIA);
  const [alterado, setAlterado] = useState(false);
  const [statusAutosave, setStatusAutosave] = useState('');
  const [versaoConteudo, setVersaoConteudo] = useState(0);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const idRef = useRef<string | undefined>(inicial?.id);
  const salvandoRef = useRef(false);

  const snapshotDe = (t: string, c: string, a: AudienciaMaterial, conteudo: NoDoc) =>
    JSON.stringify({ t: t.trim(), c, a, conteudo });
  const snapshotSalvoRef = useRef(snapshotDe(inicial?.titulo ?? '', inicial?.categoria ?? CATEGORIAS_MATERIAL[0], audienciaInicial, conteudoInicial));

  const atualizarSelecao = (e: Editor) => {
    const linkAttrs = e.getAttributes('link') as { href?: string; exibicao?: string };
    const imagemAttrs = e.getAttributes('image') as { src?: string; caminho?: string; legenda?: string; alt?: string };
    setSelecao({
      podeDesfazer: e.can().undo(),
      podeRefazer: e.can().redo(),
      tabela: e.isActive('table'),
      link: e.isActive('link') && linkAttrs.href
        ? {
            href: linkAttrs.href,
            exibicao: exibicaoEfetivaLink(linkAttrs.href, linkAttrs.exibicao),
            interno: lerHrefInterno(linkAttrs.href) !== null,
          }
        : null,
      imagem: e.isActive('image')
        ? { chave: `${imagemAttrs.caminho ?? ''}|${imagemAttrs.src ?? ''}`, legenda: imagemAttrs.legenda ?? '', alt: imagemAttrs.alt ?? '' }
        : null,
      ativos: {
        bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'), code: e.isActive('code'),
        h2: e.isActive('heading', { level: 2 }), h3: e.isActive('heading', { level: 3 }),
        blockquote: e.isActive('blockquote'), codeBlock: e.isActive('codeBlock'),
        bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), task: e.isActive('taskList'),
      },
    });
  };

  const enviarArquivos = async (arquivos: File[]) => {
    const imagens = arquivos.filter((f) => f.type.startsWith('image/'));
    if (!imagens.length || !editorRef.current) return;
    setOcupado(true);
    setErro(null);
    try {
      for (const arquivo of imagens) {
        const { caminho, url } = await enviarImagem(arquivo);
        editorRef.current.chain().focus().insertContent({ type: 'image', attrs: { src: url, caminho } }).run();
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a imagem.');
    } finally {
      setOcupado(false);
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  };
  const enviarArquivosRef = useRef(enviarArquivos);
  useEffect(() => {
    enviarArquivosRef.current = enviarArquivos;
  });

  const editor = useEditor({
    extensions: extensoesMaterial('Escreva o passo a passo. Cole um link ou use Vincular.'),
    content: conteudoInicial,
    immediatelyRender: false,
    onCreate: ({ editor: e }) => {
      editorRef.current = e;
      atualizarSelecao(e);
    },
    onUpdate: ({ editor: e }) => {
      setVinculos(extrairVinculos(e.getJSON() as NoDoc));
      setVersaoConteudo((v) => v + 1);
      atualizarSelecao(e);
    },
    onSelectionUpdate: ({ editor: e }) => atualizarSelecao(e),
    onTransaction: ({ editor: e }) => atualizarSelecao(e),
    editorProps: {
      attributes: { class: 'material-texto min-h-[320px] outline-none px-1 py-2' },
      handlePaste: (view, event) => {
        // Word/Excel mandam uma imagem junto do texto: havendo texto, vale o texto
        const arquivos = arquivosColados(event.clipboardData);
        if (arquivos.some((f) => f.type.startsWith('image/'))) {
          event.preventDefault();
          void enviarArquivosRef.current(arquivos);
          return true;
        }
        const texto = event.clipboardData?.getData('text/plain') ?? '';
        const url = urlSegura(texto);
        // Só um link colado sozinho (sem espaços) abre a pergunta; o resto cola normal
        if (url && !/\s/.test(texto.trim()) && view.state.selection.empty) {
          event.preventDefault();
          setLinkEditando(false);
          setLinkUrl(url);
          setLinkTitulo(dominioDe(url));
          setLinkExibicao('pilula');
          setPainel('link');
          return true;
        }
        const html = event.clipboardData?.getData('text/html') ?? '';
        if (html && /<[a-z][\s\S]*>/i.test(html)) {
          // Word/web: estrutura conhecida entra, estilo livre sai — com aviso
          event.preventDefault();
          const { html: limpo, avisos } = limparHtmlColado(html);
          editorRef.current?.chain().focus().insertContent(limpo).run();
          setAvisoColagem(avisos.length ? `Colagem simplificada: ${avisos.join('; ')}.` : null);
          return true;
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const arquivos = [...(event.dataTransfer?.files ?? [])];
        if (!arquivos.some((f) => f.type.startsWith('image/'))) return false;
        event.preventDefault();
        void enviarArquivosRef.current(arquivos);
        return true;
      },
    },
  });
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Alterado = diferente do último snapshot salvo (manual ou autosave)
  useEffect(() => {
    if (!editor) return;
    const atual = snapshotDe(titulo, categoria, audiencia, editor.getJSON() as NoDoc);
    setAlterado(atual !== snapshotSalvoRef.current);
  }, [editor, titulo, categoria, audiencia, versaoConteudo]);

  // Aviso ao sair sem salvar (trocar de tela, sair da conta, fechar a aba)
  useRegistrarPendencias('material-apoio', alterado ? ['Material de apoio com alterações não salvas'] : []);

  // Código copiável também no editor
  useEffect(() => {
    ligarBotoesCopiar(mainRef.current);
  }, [versaoConteudo]);

  // Autosave de rascunho (publicado não se republica sozinho)
  useEffect(() => {
    if (!editor || !podeAutosave({ publicado: publicadoAtual, titulo, alterado })) return;
    const timer = window.setTimeout(() => {
      if (salvandoRef.current) return;
      salvandoRef.current = true;
      setStatusAutosave('Salvando rascunho…');
      const conteudo = editor.getJSON() as NoDoc;
      const snapshot = snapshotDe(titulo, categoria, audiencia, conteudo);
      salvarMaterial({ id: idRef.current, titulo, categoria, conteudo, publicado: false, audiencia })
        .then((id) => {
          idRef.current = id;
          snapshotSalvoRef.current = snapshot;
          const agora = snapshotDe(titulo, categoria, audiencia, editor.getJSON() as NoDoc);
          setAlterado(agora !== snapshot);
          setStatusAutosave(`Rascunho salvo às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`);
        })
        .catch((e: unknown) => {
          setStatusAutosave('Autosave falhou — salve manualmente.');
          setErro(e instanceof Error ? e.message : 'Não foi possível salvar o rascunho.');
        })
        .finally(() => {
          salvandoRef.current = false;
        });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [editor, titulo, categoria, audiencia, alterado, versaoConteudo, publicadoAtual]);

  const inserirTexto = (texto: string, marca: { href: string; exibicao: ExibicaoLink }) => {
    editor
      ?.chain()
      .focus()
      .insertContent({ type: 'text', text: texto || 'link', marks: [{ type: 'link', attrs: { href: marca.href, exibicao: marca.exibicao } }] })
      .insertContent(' ')
      .run();
    setPainel(null);
    setLinkEditando(false);
  };

  const abrirEditarLink = () => {
    if (!editor || !selecao.link) return;
    editor.chain().focus().extendMarkRange('link').run();
    const { from, to } = editor.state.selection;
    setLinkTitulo(editor.state.doc.textBetween(from, to));
    setLinkUrl(selecao.link.href);
    setLinkExibicao(selecao.link.exibicao);
    setLinkEditando(true);
    setPainel('link');
  };

  const confirmarLink = () => {
    const interno = lerHrefInterno(linkUrl);
    if (linkEditando && editor) {
      // Vínculo interno: o texto vem do alvo; só a exibição muda aqui
      const href = interno ? linkUrl : urlSegura(linkUrl);
      if (!href) return setErro('Esse endereço não é um link web válido.');
      editor.chain().focus().extendMarkRange('link').run();
      const { from, to } = editor.state.selection;
      const texto = interno ? editor.state.doc.textBetween(from, to) : linkTitulo.trim() || dominioDe(href);
      editor
        .chain()
        .focus()
        .insertContentAt({ from, to }, { type: 'text', text: texto, marks: [{ type: 'link', attrs: { href, exibicao: exibicaoEfetivaLink(href, linkExibicao) } }] })
        .run();
      setPainel(null);
      setLinkEditando(false);
      return;
    }
    const url = urlSegura(linkUrl);
    if (!url) return setErro('Esse endereço não é um link web válido.');
    inserirTexto(linkTitulo.trim() || dominioDe(url), { href: url, exibicao: linkExibicao });
    setLinkUrl('');
  };

  const removerLink = () => {
    editor?.chain().focus().extendMarkRange('link').unsetLink().run();
    setPainel(null);
    setLinkEditando(false);
  };

  const salvar = async (publicado: boolean) => {
    if (!editor) return;
    if (salvandoRef.current) return setErro('Aguarde o autosave do rascunho terminar e tente de novo.');
    const conteudo = editor.getJSON() as NoDoc;
    const problema = validarMaterial(titulo, conteudo, publicado);
    if (problema) return setErro(problema);
    setOcupado(true);
    setErro(null);
    // O autosave já agendado não pode gravar por cima (duplicaria ou despublicaria)
    salvandoRef.current = true;
    try {
      const id = await salvarMaterial({ id: idRef.current, titulo, categoria, conteudo, publicado, audiencia });
      idRef.current = id;
      snapshotSalvoRef.current = snapshotDe(titulo, categoria, audiencia, conteudo);
      setAlterado(false);
      onSalvo(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      salvandoRef.current = false;
      setOcupado(false);
    }
  };

  const voltar = async () => {
    if (alterado && !(await confirmarDescarte(['Material de apoio com alterações não salvas']))) return;
    onVoltar();
  };

  const termo = busca.trim().toLowerCase();
  const achar = (texto: string) => !termo || texto.toLowerCase().includes(termo);
  const listaEquipamentos = assets.filter((a) => achar(`${a.tag} ${a.nome}`)).slice(0, 6);
  const listaColaboradores = employees.filter((p) => achar(p.nome)).slice(0, 6);
  const listaLicencas = licenses.filter((l) => achar(l.nome)).slice(0, 6);

  const botao = 'inline-flex min-h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40';
  const botaoAtivo = (ativo?: boolean) => (ativo ? `${botao} border-blue-600 bg-blue-50 font-semibold text-blue-800` : botao);
  const separador = <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-slate-200" />;
  const internoEditando = linkEditando && lerHrefInterno(linkUrl) !== null;
  const tituloLongo = titulo.trim().length > LIMITE_TITULO_MATERIAL;

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-slate-200 bg-white px-3 py-3 sm:px-5">
        <button type="button" onClick={voltar} className="text-sm text-slate-500 hover:text-slate-800">← Materiais de apoio</button>
        <span className="order-3 w-full text-xs text-slate-400 sm:order-none sm:w-auto" role="status">
          {alterado
            ? publicadoAtual
              ? 'Alterações não salvas (material publicado não salva sozinho)'
              : statusAutosave || 'Alterações não salvas'
            : statusAutosave}
        </span>
        <div className="flex gap-2">
          <button type="button" disabled={ocupado} onClick={() => salvar(false)} className={botao}>Salvar rascunho</button>
          <button type="button" disabled={ocupado} onClick={() => salvar(true)} className="btn btn-primario">
            {publicaParaEmpresa ? 'Publicar' : 'Enviar para a T.I.'}
          </button>
        </div>
      </header>

      {/* Barra agrupada por intenção (Lote 3, item 5 opção A):
          desfazer/refazer · seção/subtítulo · B/I/U/S · blocos · link/imagem/vincular */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-3 py-2 sm:px-5" role="toolbar" aria-label="Formatação do material">
        <button type="button" title="Desfazer" aria-label="Desfazer" disabled={!selecao.podeDesfazer} onClick={() => editor?.chain().focus().undo().run()} className={botao}><Undo2 size={15} /></button>
        <button type="button" title="Refazer" aria-label="Refazer" disabled={!selecao.podeRefazer} onClick={() => editor?.chain().focus().redo().run()} className={botao}><Redo2 size={15} /></button>
        {separador}
        <button type="button" title="Título de seção" onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} className={botaoAtivo(selecao.ativos.h2)}><Heading2 size={15} /> Seção</button>
        <button type="button" title="Subtítulo" onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()} className={botaoAtivo(selecao.ativos.h3)}><Heading3 size={15} /> Subtítulo</button>
        {separador}
        <button type="button" title="Negrito" aria-label="Negrito" onClick={() => editor?.chain().focus().toggleBold().run()} className={botaoAtivo(selecao.ativos.bold)}><Bold size={15} /></button>
        <button type="button" title="Itálico" aria-label="Itálico" onClick={() => editor?.chain().focus().toggleItalic().run()} className={botaoAtivo(selecao.ativos.italic)}><Italic size={15} /></button>
        <button type="button" title="Sublinhado" aria-label="Sublinhado" onClick={() => editor?.chain().focus().toggleUnderline().run()} className={botaoAtivo(selecao.ativos.underline)}><Underline size={15} /></button>
        <button type="button" title="Tachado" aria-label="Tachado" onClick={() => editor?.chain().focus().toggleStrike().run()} className={botaoAtivo(selecao.ativos.strike)}><Strikethrough size={15} /></button>
        <button type="button" title="Código no texto" aria-label="Código no texto" onClick={() => editor?.chain().focus().toggleCode().run()} className={botaoAtivo(selecao.ativos.code)}><Code size={15} /></button>
        {separador}
        <button type="button" title="Lista" onClick={() => editor?.chain().focus().toggleBulletList().run()} className={botaoAtivo(selecao.ativos.bullet)}><List size={15} /> Lista</button>
        <button type="button" title="Passos numerados" aria-label="Passos numerados" onClick={() => editor?.chain().focus().toggleOrderedList().run()} className={botaoAtivo(selecao.ativos.ordered)}><ListOrdered size={15} /></button>
        <button type="button" title="Checklist" onClick={() => editor?.chain().focus().toggleTaskList().run()} className={botaoAtivo(selecao.ativos.task)}><ListChecks size={15} /> Checklist</button>
        <button type="button" title="Aviso / citação" onClick={() => editor?.chain().focus().toggleBlockquote().run()} className={botaoAtivo(selecao.ativos.blockquote)}><Quote size={15} /> Aviso</button>
        <button type="button" title="Bloco de código (copiável)" onClick={() => editor?.chain().focus().toggleCodeBlock().run()} className={botaoAtivo(selecao.ativos.codeBlock)}><CodeXml size={15} /> Código</button>
        <button type="button" title="Tabela simples" onClick={() => editor?.chain().focus().insertTable({ rows: 2, cols: 3, withHeaderRow: true }).run()} className={botao}><TableIcon size={15} /> Tabela</button>
        {selecao.tabela && (
          <>
            <button type="button" title="Adicionar linha abaixo" onClick={() => editor?.chain().focus().addRowAfter().run()} className={botao}>+ Linha</button>
            <button type="button" title="Adicionar coluna à direita" onClick={() => editor?.chain().focus().addColumnAfter().run()} className={botao}>+ Coluna</button>
            <button type="button" title="Excluir tabela" onClick={() => editor?.chain().focus().deleteTable().run()} className={botao}>Excluir tabela</button>
          </>
        )}
        <button type="button" title="Divisor" aria-label="Divisor" onClick={() => editor?.chain().focus().setHorizontalRule().run()} className={botao}><Minus size={15} /></button>
        {separador}
        <button type="button" title="Link para um site (pílula ou link simples)" onClick={() => { setPainel(painel === 'link' ? null : 'link'); setLinkEditando(false); setLinkExibicao('pilula'); setLinkTitulo(''); setLinkUrl(''); }} className={botao}><Link2 size={15} /> Link</button>
        <button type="button" title="Imagem (ou cole/arraste)" disabled={ocupado} onClick={() => arquivoRef.current?.click()} className={botao}><ImageIcon size={15} /> Imagem</button>
        <input ref={arquivoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void enviarArquivos([...(e.target.files ?? [])])} />
        <button type="button" title="Vincular equipamento, colaborador ou licença (aparece como pílula)" onClick={() => setPainel(painel === 'vincular' ? null : 'vincular')} className={`${botao} border-blue-600 text-blue-700`}><Users size={15} /> Vincular</button>
        <span className="ml-auto hidden text-xs text-slate-400 md:inline">Cole um link ou uma imagem · Vincular liga equipamento, colaborador ou licença</span>
      </div>

      {selecao.link && painel !== 'link' && (
        <div className="mx-3 mt-3 sm:mx-5 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <span>{selecao.link.interno ? 'Vínculo interno' : 'Link externo'} ({selecao.link.exibicao === 'pilula' ? 'pílula' : 'link simples'}) selecionado:</span>
          <button type="button" onClick={abrirEditarLink} className={botao}>Editar link</button>
          <button type="button" onClick={removerLink} className={botao}>Remover link</button>
        </div>
      )}

      {painel === 'link' && (
        <div className="mx-3 mt-3 sm:mx-5 max-w-[calc(100vw-1.5rem)] rounded-lg sm:max-w-md border border-slate-300 bg-white p-3 shadow-md">
          <div className="mb-2 text-sm font-semibold text-slate-800">{linkEditando ? 'Editar link' : 'Inserir link'}</div>
          <input value={internoEditando ? linkTitulo : linkUrl} disabled={internoEditando} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" className="mb-2 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-50" />
          {!internoEditando && (
            <input value={linkTitulo} onChange={(e) => setLinkTitulo(e.target.value)} placeholder="Texto que aparece" className="mb-3 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
          )}
          {internoEditando && <p className="mb-3 text-xs text-slate-500">Vínculo interno: o texto acompanha o nome do alvo. Aqui só muda a exibição.</p>}
          <div className="mb-2 text-xs text-slate-500">Como exibir?</div>
          <div className="mb-3 flex gap-2 text-sm">
            <button type="button" aria-pressed={linkExibicao === 'pilula'} onClick={() => setLinkExibicao('pilula')} className={`flex-1 rounded-md border px-2 py-1.5 ${linkExibicao === 'pilula' ? 'border-blue-600 bg-blue-50 font-semibold text-blue-800' : 'border-slate-300'}`}>Pílula</button>
            <button type="button" aria-pressed={linkExibicao === 'simples'} onClick={() => setLinkExibicao('simples')} className={`flex-1 rounded-md border px-2 py-1.5 ${linkExibicao === 'simples' ? 'border-blue-600 bg-blue-50 font-semibold text-blue-800' : 'border-slate-300'}`}>Link simples</button>
          </div>
          <div className="flex justify-end gap-2">
            {linkEditando && <button type="button" onClick={removerLink} className={botao}>Remover link</button>}
            <button type="button" onClick={() => { setPainel(null); setLinkEditando(false); }} className={botao}>Cancelar</button>
            <button type="button" onClick={confirmarLink} className="btn btn-primario">{linkEditando ? 'Aplicar' : 'Inserir'}</button>
          </div>
        </div>
      )}

      {painel === 'vincular' && (
        <div className="mx-3 mt-3 sm:mx-5 max-h-80 max-w-md overflow-auto rounded-lg border border-slate-300 bg-white p-3 shadow-md">
          <div className="mb-2 flex items-center gap-2">
            <Search size={14} className="text-slate-400" />
            <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar equipamento, pessoa ou licença" className="w-full text-sm outline-none" />
            <button type="button" aria-label="Fechar" onClick={() => setPainel(null)} className="text-slate-400"><X size={16} /></button>
          </div>
          {[
            { tipo: 'equipamento' as const, titulo: 'Equipamentos', itens: listaEquipamentos.map((a) => ({ id: a.id, texto: `${a.tag} · ${a.nome}` })) },
            { tipo: 'colaborador' as const, titulo: 'Colaboradores', itens: listaColaboradores.map((p) => ({ id: p.id, texto: p.nome })) },
            { tipo: 'licenca' as const, titulo: 'Licenças', itens: listaLicencas.map((l) => ({ id: l.id, texto: l.nome })) },
          ].map((grupo) => (
            <div key={grupo.tipo} className="mb-2">
              <div className="text-[11px] uppercase tracking-wide text-slate-400">{grupo.titulo}</div>
              {grupo.itens.map((item) => (
                <button key={item.id} type="button" onClick={() => inserirTexto(item.texto, { href: hrefInterno(grupo.tipo, item.id), exibicao: 'pilula' })} className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-blue-50">
                  {item.texto}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {erro && <div role="alert" className="mx-3 mt-3 sm:mx-5 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
      {avisoColagem && (
        <div role="status" className="mx-3 mt-3 sm:mx-5 flex items-start justify-between gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <span>{avisoColagem}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setAvisoColagem(null)}><X size={15} /></button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 sm:p-5 lg:flex-row lg:overflow-y-visible">
        <main ref={mainRef} className="min-w-0 shrink-0 overflow-x-hidden rounded-lg border border-slate-200 bg-white p-4 sm:p-6 lg:flex-1 lg:shrink lg:overflow-y-auto lg:p-8">
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título do material" aria-label="Título do material" className="w-full border-0 text-3xl font-bold text-slate-900 outline-none" />
          <div className={`mb-4 text-right text-xs ${tituloLongo ? 'font-semibold text-red-600' : 'text-slate-400'}`}>
            {titulo.trim().length}/{LIMITE_TITULO_MATERIAL}
            {tituloLongo ? ' — título longo demais para salvar' : ''}
          </div>
          <EditorContent editor={editor} />
        </main>

        <aside className="w-full shrink-0 space-y-4 overflow-x-hidden rounded-lg lg:w-72 lg:overflow-y-auto border border-slate-200 bg-white p-4">
          <div>
            {publicaParaEmpresa ? (
              <>
            <label htmlFor="mat-audiencia" className="mb-1 block text-xs uppercase tracking-wide text-slate-500">Quem pode ver ao publicar</label>
            <select id="mat-audiencia" value={audiencia} onChange={(e) => setAudiencia(e.target.value as AudienciaMaterial)} className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
              <option value="empresa">Toda a empresa</option>
              <option value="ti">Só a T.I.</option>
            </select>
            <p className="mt-1 text-xs text-slate-500">
              Rascunho só o autor e a T.I. veem. Publicado para a empresa alcança colaborador, RH e Compras; “só a T.I.” restringe aos demais (o autor mantém acesso ao próprio material).
            </p>
              </>
            ) : (
              <>
                <div className="mb-1 text-xs uppercase tracking-wide text-slate-500">Quem pode ver</div>
                <p className="text-sm text-slate-700">Você e a T.I. Depois de enviado, a T.I. revisa e libera para toda a empresa.</p>
                {inicial?.publicado && inicial.audiencia === 'empresa' && (
                  <p className="mt-1 text-xs text-amber-800">Este material está liberado para toda a empresa. Ao salvar uma alteração, ele volta para a T.I. revisar antes de aparecer de novo para todos.</p>
                )}
              </>
            )}
          </div>
          <div>
            <label htmlFor="mat-categoria" className="mb-1 block text-xs uppercase tracking-wide text-slate-500">Categoria</label>
            <select id="mat-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
              {!categoriaConhecida(categoria) && <option value={categoria}>{categoria} (categoria antiga)</option>}
              {CATEGORIAS_MATERIAL.map((c) => <option key={c}>{c}</option>)}
            </select>
            {!categoriaConhecida(categoria) && (
              <p className="mt-1 text-xs text-slate-500">Categoria antiga mantida. Escolha uma das novas quando quiser recategorizar; salvar sem trocar mantém a atual.</p>
            )}
          </div>
          {selecao.imagem && (
            <div className="space-y-2">
              <div className="text-xs uppercase tracking-wide text-slate-500">Imagem selecionada</div>
              <label className="block text-xs text-slate-500">
                Legenda
                <input
                  value={selecao.imagem.legenda}
                  onChange={(e) => editor?.chain().updateAttributes('image', { legenda: e.target.value || null }).run()}
                  placeholder="Legenda abaixo da imagem"
                  className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs text-slate-500">
                Texto alternativo (alt)
                <input
                  value={selecao.imagem.alt}
                  onChange={(e) => editor?.chain().updateAttributes('image', { alt: e.target.value || null }).run()}
                  placeholder="Descreve a imagem para quem não a vê"
                  className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
            </div>
          )}
          <div>
            <div className="mb-1 text-xs uppercase tracking-wide text-slate-500">Vínculos ({vinculos.length})</div>
            {vinculos.length === 0 && <p className="text-sm text-slate-400">Nenhum ainda. Use Vincular ou cole um link.</p>}
            <ul className="space-y-1.5">
              {vinculos.map((v) => {
                const rotuloAtual = v.tipo !== 'link' && v.alvoId ? resolver(v.tipo, v.alvoId) : v.rotulo;
                return (
                  <li key={`${v.tipo}:${v.alvoId ?? v.url}`} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-slate-700">
                      {rotuloAtual ?? `${v.rotulo || ROTULO_VINCULO[v.tipo]} (não encontrado)`}
                    </span>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{ROTULO_VINCULO[v.tipo]}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
};
