// Editor do material de apoio · modelo Mix A+B: barra enxuta no topo, vínculo com
// "Vincular" ou colando um link (pergunta a forma de exibir) e faixa à direita.
import { useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { Bold, Heading2, ImageIcon, Italic, Link2, List, ListOrdered, Search, Users, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { extensoesMaterial } from './extensoesMaterial.ts';
import { dominioDe, extrairVinculos, hrefInterno, urlSegura, type ExibicaoLink, type NoDoc, type TipoVinculo, type VinculoExtraido } from '../../utils/materiaisConteudo.ts';
import { enviarImagem, salvarMaterial, type MaterialCompleto } from '../../services/materiaisDb.ts';
import './materiais.css';

const CATEGORIAS = ['Equipamentos', 'Licenças', 'Acessos', 'Compras', 'Geral'];
const DOC_VAZIO: NoDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

const ROTULO_VINCULO: Record<TipoVinculo, string> = { equipamento: 'Equipamento', colaborador: 'Colaborador', licenca: 'Licença', link: 'Link' };

interface Props {
  /** Material já com as imagens com link novo (ou nada, para um material novo) */
  inicial: MaterialCompleto | null;
  onVoltar: () => void;
  onSalvo: (id: string) => void;
}

export const EditorMaterial: React.FC<Props> = ({ inicial, onVoltar, onSalvo }) => {
  const { assets, employees, licenses } = useApp();
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [categoria, setCategoria] = useState(inicial?.categoria ?? 'Geral');
  const [vinculos, setVinculos] = useState<VinculoExtraido[]>(() => extrairVinculos(inicial?.conteudo ?? DOC_VAZIO));
  const [painel, setPainel] = useState<null | 'link' | 'vincular'>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitulo, setLinkTitulo] = useState('');
  const [linkExibicao, setLinkExibicao] = useState<ExibicaoLink>('pilula');
  const [busca, setBusca] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: extensoesMaterial('Escreva o passo a passo. Cole um link ou use Vincular.'),
    content: inicial?.conteudo ?? DOC_VAZIO,
    immediatelyRender: false,
    onUpdate: ({ editor: e }) => setVinculos(extrairVinculos(e.getJSON() as NoDoc)),
    editorProps: {
      attributes: { class: 'material-texto min-h-[320px] outline-none px-1 py-2' },
      handlePaste: (view, event) => {
        const texto = event.clipboardData?.getData('text/plain') ?? '';
        const url = urlSegura(texto);
        // Só um link colado sozinho (sem espaços) abre a pergunta; o resto cola normal
        if (!url || /\s/.test(texto.trim()) || !view.state.selection.empty) return false;
        event.preventDefault();
        setLinkUrl(url);
        setLinkTitulo(dominioDe(url));
        setLinkExibicao('pilula');
        setPainel('link');
        return true;
      },
    },
  });

  const inserirTexto = (texto: string, marca: { href: string; exibicao: ExibicaoLink }) => {
    editor
      ?.chain()
      .focus()
      .insertContent({ type: 'text', text: texto || 'link', marks: [{ type: 'link', attrs: { href: marca.href, exibicao: marca.exibicao } }] })
      .insertContent(' ')
      .run();
    setPainel(null);
  };

  const confirmarLink = () => {
    const url = urlSegura(linkUrl);
    if (!url) return setErro('Esse endereço não é um link web válido.');
    inserirTexto(linkTitulo.trim() || dominioDe(url), { href: url, exibicao: linkExibicao });
    setLinkUrl('');
  };

  const enviarArquivo = async (arquivo: File | undefined) => {
    if (!arquivo || !editor) return;
    setOcupado(true);
    setErro(null);
    try {
      const { caminho, url } = await enviarImagem(arquivo);
      editor.chain().focus().insertContent({ type: 'image', attrs: { src: url, caminho } }).run();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a imagem.');
    } finally {
      setOcupado(false);
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  };

  const salvar = async (publicado: boolean) => {
    if (!editor) return;
    if (!titulo.trim()) return setErro('Dê um título ao material antes de salvar.');
    setOcupado(true);
    setErro(null);
    try {
      const id = await salvarMaterial({ id: inicial?.id, titulo, categoria, conteudo: editor.getJSON() as NoDoc, publicado });
      onSalvo(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setOcupado(false);
    }
  };

  const termo = busca.trim().toLowerCase();
  const achar = (texto: string) => !termo || texto.toLowerCase().includes(termo);
  const listaEquipamentos = assets.filter((a) => achar(`${a.tag} ${a.nome}`)).slice(0, 6);
  const listaColaboradores = employees.filter((p) => achar(p.nome)).slice(0, 6);
  const listaLicencas = licenses.filter((l) => achar(l.nome)).slice(0, 6);

  const botao = 'inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:bg-slate-50';

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-100">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
        <button type="button" onClick={onVoltar} className="text-sm text-slate-500 hover:text-slate-800">← Materiais de apoio</button>
        <div className="flex gap-2">
          <button type="button" disabled={ocupado} onClick={() => salvar(false)} className={botao}>Salvar rascunho</button>
          <button type="button" disabled={ocupado} onClick={() => salvar(true)} className="rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60">
            Publicar
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-5 py-2">
        <button type="button" title="Negrito" onClick={() => editor?.chain().focus().toggleBold().run()} className={botao}><Bold size={15} /></button>
        <button type="button" title="Itálico" onClick={() => editor?.chain().focus().toggleItalic().run()} className={botao}><Italic size={15} /></button>
        <button type="button" title="Título" onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} className={botao}><Heading2 size={15} /></button>
        <button type="button" title="Lista" onClick={() => editor?.chain().focus().toggleBulletList().run()} className={botao}><List size={15} /></button>
        <button type="button" title="Passos numerados" onClick={() => editor?.chain().focus().toggleOrderedList().run()} className={botao}><ListOrdered size={15} /></button>
        <span className="mx-1 h-5 w-px bg-slate-200" />
        <button type="button" title="Imagem" disabled={ocupado} onClick={() => arquivoRef.current?.click()} className={botao}><ImageIcon size={15} /> Imagem</button>
        <input ref={arquivoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => enviarArquivo(e.target.files?.[0])} />
        <button type="button" title="Link externo" onClick={() => { setPainel(painel === 'link' ? null : 'link'); setLinkExibicao('pilula'); setLinkTitulo(''); setLinkUrl(''); }} className={botao}><Link2 size={15} /> Link</button>
        <button type="button" title="Vincular equipamento, colaborador ou licença" onClick={() => setPainel(painel === 'vincular' ? null : 'vincular')} className={`${botao} border-blue-600 text-blue-700`}><Users size={15} /> Vincular</button>
        <span className="ml-auto text-xs text-slate-400">Cole um link para inserir · Vincular liga equipamento, colaborador ou licença</span>
      </div>

      {painel === 'link' && (
        <div className="mx-5 mt-3 max-w-md rounded-lg border border-slate-300 bg-white p-3 shadow-md">
          <div className="mb-2 text-sm font-semibold text-slate-800">Inserir link</div>
          <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" className="mb-2 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
          <input value={linkTitulo} onChange={(e) => setLinkTitulo(e.target.value)} placeholder="Texto que aparece" className="mb-3 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
          <div className="mb-3 text-xs text-slate-500">Como exibir?</div>
          <div className="mb-3 flex gap-2 text-sm">
            <button type="button" onClick={() => setLinkExibicao('pilula')} className={`flex-1 rounded-md border px-2 py-1.5 ${linkExibicao === 'pilula' ? 'border-blue-600 bg-blue-50 font-semibold text-blue-800' : 'border-slate-300'}`}>Pílula</button>
            <button type="button" onClick={() => setLinkExibicao('simples')} className={`flex-1 rounded-md border px-2 py-1.5 ${linkExibicao === 'simples' ? 'border-blue-600 bg-blue-50 font-semibold text-blue-800' : 'border-slate-300'}`}>Link simples</button>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPainel(null)} className={botao}>Cancelar</button>
            <button type="button" onClick={confirmarLink} className="rounded-md bg-blue-700 px-3 py-1.5 text-sm text-white">Inserir</button>
          </div>
        </div>
      )}

      {painel === 'vincular' && (
        <div className="mx-5 mt-3 max-h-80 max-w-md overflow-auto rounded-lg border border-slate-300 bg-white p-3 shadow-md">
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

      {erro && <div role="alert" className="mx-5 mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}

      <div className="flex min-h-0 flex-1 gap-4 p-5">
        <main className="min-w-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white p-8">
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título do material" aria-label="Título do material" className="mb-4 w-full border-0 text-3xl font-bold text-slate-900 outline-none" />
          <EditorContent editor={editor} />
        </main>

        <aside className="w-72 shrink-0 space-y-4 overflow-auto rounded-lg border border-slate-200 bg-white p-4">
          <div>
            <label htmlFor="mat-categoria" className="mb-1 block text-xs uppercase tracking-wide text-slate-500">Categoria</label>
            <select id="mat-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
              {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <div className="mb-1 text-xs uppercase tracking-wide text-slate-500">Vínculos ({vinculos.length})</div>
            {vinculos.length === 0 && <p className="text-sm text-slate-400">Nenhum ainda. Use Vincular ou cole um link.</p>}
            <ul className="space-y-1.5">
              {vinculos.map((v) => (
                <li key={`${v.tipo}:${v.alvoId ?? v.url}`} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-slate-700">{v.rotulo || ROTULO_VINCULO[v.tipo]}</span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{ROTULO_VINCULO[v.tipo]}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
};
