/**
 * Itens do pedido de compra em lista compacta (modelo B): cada item é uma linha de
 * resumo; só o item em edição fica aberto, em dois blocos — "O que é" (tipo, marca,
 * modelo, quantidade, valor e configuração) e "Links e cotações" (cada link é uma
 * opção de compra). O preenchimento segue a lógica do cadastro de ativos: um campo "Tipo",
 * marcas do tipo, modelos já cadastrados e descrição montada (tudo editável).
 */
import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Paperclip, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { CotacaoPedido, ItemPedido, PedidoCompra } from '../../types/index.ts';
import { brl } from '../../utils/financeiro.ts';
import { opcoesDoItem } from '../../utils/compras.ts';
import { fabricantesDaCategoria } from '../../utils/especificacoes.ts';
import { camposEspec, descricaoSugerida, lerEspecItem, montarEspecItem, opcoesTipoItem, tipoEquipDoItem, valorTipoItem } from '../../utils/itemPedido.ts';
import { CampoMoeda, CampoSugestoes } from '../ui/Campos.tsx';
import { AbrirArquivo } from '../comum/AbrirArquivo.tsx';

interface Props {
  pedido: PedidoCompra;
  setP: React.Dispatch<React.SetStateAction<PedidoCompra>>;
  /** true = RH/gestor (sem valores, fornecedor nem cotação formal) */
  simples: boolean;
  id: (c: string) => string;
  anexar: (c: CotacaoPedido, arquivo?: File) => Promise<void>;
  enviandoArquivo: string | null;
  /** Excluir com confirmação (cotação); sem ele, remove direto (rascunho) */
  onExcluir?: (i: ItemPedido) => void;
  novoItem: (ordem: number) => ItemPedido;
}

export const ItensDoPedido: React.FC<Props> = ({ pedido: p, setP, simples, id, anexar, enviandoArquivo, onExcluir, novoItem }) => {
  const [aberto, setAberto] = useState<string | null>(() => (p.itens.length === 1 ? p.itens[0].id : null));
  const mudarItem = (iid: string, mud: Partial<ItemPedido>) => setP((x) => ({ ...x, itens: x.itens.map((i) => (i.id === iid ? { ...i, ...mud } : i)) }));
  const outros = p.tipoPedido === 'outros';

  const adicionar = () => {
    const novo = novoItem(p.itens.length + 1);
    setP((x) => ({ ...x, itens: [...x.itens, novo] }));
    setAberto(novo.id);
  };
  const excluir = (i: ItemPedido) => {
    if (onExcluir) return onExcluir(i);
    setP((x) => ({ ...x, itens: x.itens.filter((y) => y.id !== i.id), cotacoes: x.cotacoes.filter((c) => c.itemId !== i.id) }));
  };

  return (
    <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
      {p.itens.map((i, n) => {
        const estaAberto = aberto === i.id;
        const qtdOpcoes = opcoesDoItem(p, i.id).length;
        const total = i.quantidade * (i.valorUnitario || 0);
        const resumo = [
          `${i.quantidade} ${i.quantidade === 1 ? 'unid.' : 'unids.'}`,
          !simples && total ? brl(total) : '',
          qtdOpcoes ? `${qtdOpcoes} ${qtdOpcoes === 1 ? 'opção' : 'opções'}` : '',
        ].filter(Boolean);
        return (
          <div key={i.id} className={estaAberto ? 'bg-slate-50/60' : ''}>
            <div className="flex items-center gap-2 px-3 py-2">
              <button
                type="button"
                onClick={() => setAberto(estaAberto ? null : i.id)}
                aria-expanded={estaAberto}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                {estaAberto ? <ChevronDown className="ico shrink-0" /> : <ChevronRight className="ico shrink-0" />}
                <span className="shrink-0 font-semibold text-slate-500">{n + 1}</span>
                <span className={`truncate font-semibold ${i.descricao.trim() ? 'text-slate-900' : 'text-slate-500 italic'}`}>{i.descricao.trim() || 'Item sem descrição'}</span>
                {i.imagemUrl && !estaAberto && (
                  <img src={i.imagemUrl} alt="" referrerPolicy="no-referrer" className="h-6 w-6 shrink-0 rounded border border-slate-200 bg-white object-contain" />
                )}
              </button>
              <span className="texto-aux hidden shrink-0 sm:inline">{resumo.join(' · ')}</span>
              <button
                type="button"
                disabled={p.itens.length === 1}
                onClick={() => excluir(i)}
                aria-label={`Remover o item ${n + 1}`}
                title={p.itens.length === 1 ? 'O pedido precisa de pelo menos um item' : 'Remover item'}
                className="btn-icone btn-icone-perigo shrink-0"
              >
                <Trash2 />
              </button>
            </div>
            {estaAberto && (
              <div className="space-y-3 px-3 pb-3">
                <CamposDoItem pedido={p} item={i} n={n} simples={simples} outros={outros} id={id} mudarItem={mudarItem} />
                <ProdutoDoItem pedido={p} item={i} n={n} simples={simples} id={id} mudarItem={mudarItem} setP={setP} anexar={anexar} enviandoArquivo={enviandoArquivo} />
              </div>
            )}
          </div>
        );
      })}
      <button type="button" onClick={adicionar} className="flex w-full items-center gap-2 px-3 py-2 text-left font-semibold text-blue-700 hover:bg-slate-50">
        <Plus className="ico" /> Adicionar item
      </button>
    </div>
  );
};

// -----------------------------------------------------------------------------
// Bloco 1 · O que é
// -----------------------------------------------------------------------------
const CamposDoItem: React.FC<{
  pedido: PedidoCompra;
  item: ItemPedido;
  n: number;
  simples: boolean;
  outros: boolean;
  id: (c: string) => string;
  mudarItem: (id: string, mud: Partial<ItemPedido>) => void;
}> = ({ item: i, n, simples, outros, id, mudarItem }) => {
  const { assets, licenses } = useApp();
  const { estoque } = useRecursos();
  // Tipo do equipamento: lido da descrição; a descrição segue tipo + marca + modelo até ser editada
  const [tipoEquip, setTipoEquip] = useState(() => tipoEquipDoItem(i));
  const [descEditada, setDescEditada] = useState(() => !!i.descricao.trim() && i.descricao.trim() !== descricaoSugerida(tipoEquipDoItem(i), i.marca, i.modelo));
  const opcoes = opcoesTipoItem(simples || outros).filter((o) => !outros || o.tipo === 'servico');
  const grupos = [...new Set(opcoes.map((o) => o.grupo))];
  const equipamento = i.tipo === 'equipamento';
  const categoria = i.categoriaAtivo || 'hardware';

  const atualizar = (mud: Partial<ItemPedido>, novoTipo = tipoEquip) => {
    const prox = { ...i, ...mud };
    const desc = !descEditada && prox.tipo === 'equipamento' ? descricaoSugerida(novoTipo, prox.marca, prox.modelo) : undefined;
    mudarItem(i.id, desc !== undefined && desc ? { ...mud, descricao: desc } : mud);
  };
  const mudarTipo = (valor: string) => {
    const o = opcoes.find((x) => x.valor === valor);
    if (!o) return;
    setTipoEquip(o.tipoEquip || '');
    atualizar(
      { tipo: o.tipo, categoriaAtivo: o.tipo === 'equipamento' ? o.categoria : undefined, estoqueItemId: undefined, licencaId: undefined },
      o.tipoEquip || ''
    );
  };

  // Sugestões que aprendem com o inventário
  const doTipo = (nome: string) => !tipoEquip || nome.toLowerCase().includes(tipoEquip.toLowerCase().split(' ')[0]);
  const marcas = [
    ...new Set([
      ...assets.filter((a) => a.categoria === categoria && doTipo(a.nome)).map((a) => a.marca.trim()),
      ...fabricantesDaCategoria(categoria, tipoEquip),
    ]),
  ].filter(Boolean);
  const mesmaMarca = (x?: string) => !!i.marca?.trim() && (x || '').trim().toLowerCase() === i.marca.trim().toLowerCase();
  const modelos = [...new Set(assets.filter((a) => mesmaMarca(a.marca) && doTipo(a.nome)).map((a) => a.modelo.trim()))].filter(Boolean);
  // Último comprado igual (mesma marca e modelo): valor pago, para estimar
  const ultimo = equipamento && i.modelo?.trim()
    ? assets
        .filter((a) => mesmaMarca(a.marca) && a.modelo.trim().toLowerCase() === i.modelo!.trim().toLowerCase() && a.fiscal?.valorCompra)
        .sort((a, b) => (b.fiscal?.dataAquisicao || '').localeCompare(a.fiscal?.dataAquisicao || ''))[0]
    : undefined;
  const pedeEspec = equipamento && (categoria === 'hardware' || /smartphone|celular/i.test(tipoEquip));
  const espec = lerEspecItem(i.especificacao);
  const mudarEspec = (chave: string, v: string) => mudarItem(i.id, { especificacao: montarEspecItem({ ...espec, [chave]: v }) || undefined });

  return (
    <fieldset className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">1 · O que é</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_6rem_10rem]">
        {!outros && (
          <div>
            <label htmlFor={id(`tipo-${n}`)} className="texto-aux">Tipo</label>
            <select id={id(`tipo-${n}`)} value={valorTipoItem(i, tipoEquip)} onChange={(e) => mudarTipo(e.target.value)} className="campo campo-sm">
              {grupos.map((g) => (
                <optgroup key={g} label={g}>
                  {opcoes.filter((o) => o.grupo === g).map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.rotulo}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        )}
        {equipamento ? (
          <>
            <div>
              <label htmlFor={id(`marca-${n}`)} className="texto-aux">Marca</label>
              <CampoSugestoes id={id(`marca-${n}`)} value={i.marca || ''} onChange={(v) => atualizar({ marca: v })} sugestoes={marcas} placeholder={`Ex.: ${marcas.slice(0, 2).join(', ')}`} className="campo campo-sm" />
            </div>
            <div>
              <label htmlFor={id(`modelo-${n}`)} className="texto-aux">Modelo</label>
              <CampoSugestoes id={id(`modelo-${n}`)} value={i.modelo || ''} onChange={(v) => atualizar({ modelo: v })} sugestoes={modelos} placeholder={modelos[0] ? `Ex.: ${modelos[0]}` : 'Opcional'} className="campo campo-sm" />
            </div>
          </>
        ) : (
          <div className="sm:col-span-2 lg:col-span-2">
            <label htmlFor={id(`desc-${n}`)} className="texto-aux">Descrição</label>
            <input id={id(`desc-${n}`)} value={i.descricao} onChange={(e) => mudarItem(i.id, { descricao: e.target.value })} placeholder={i.tipo === 'servico' ? 'Ex.: Instalação de rede no 2º andar' : 'O que é'} className="campo campo-sm" />
          </div>
        )}
        <div>
          <label htmlFor={id(`qtd-${n}`)} className="texto-aux">Quantidade</label>
          <input
            id={id(`qtd-${n}`)}
            type="number"
            min={1}
            step={1}
            value={i.quantidade}
            onChange={(e) => mudarItem(i.id, { quantidade: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
            className="campo campo-sm"
          />
        </div>
        {!simples && (
          <div>
            <label htmlFor={id(`valor-${n}`)} className="texto-aux">Valor unitário estimado</label>
            <CampoMoeda id={id(`valor-${n}`)} className="campo campo-sm" valor={i.valorUnitario} onMudar={(v) => mudarItem(i.id, { valorUnitario: v })} />
          </div>
        )}
      </div>
      {equipamento && (
        <div>
          <label htmlFor={id(`desc-${n}`)} className="texto-aux">Descrição</label>
          <input
            id={id(`desc-${n}`)}
            value={i.descricao}
            onChange={(e) => {
              setDescEditada(true);
              mudarItem(i.id, { descricao: e.target.value });
            }}
            placeholder="Montada com tipo, marca e modelo"
            className="campo campo-sm"
          />
          {descEditada && descricaoSugerida(tipoEquip, i.marca, i.modelo) && descricaoSugerida(tipoEquip, i.marca, i.modelo) !== i.descricao.trim() && (
            <button
              type="button"
              className="link mt-1 text-left"
              onClick={() => {
                setDescEditada(false);
                mudarItem(i.id, { descricao: descricaoSugerida(tipoEquip, i.marca, i.modelo) });
              }}
            >
              Usar: {descricaoSugerida(tipoEquip, i.marca, i.modelo)}
            </button>
          )}
        </div>
      )}
      {pedeEspec && (
        // Configuração como no cadastro de ativo: cada característica no seu campo (com sugestões)
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          {camposEspec(categoria !== 'hardware').map((c) => (
            <div key={c.chave}>
              <label htmlFor={id(`espec-${n}-${c.chave}`)} className="texto-aux">{c.chave}</label>
              <CampoSugestoes
                id={id(`espec-${n}-${c.chave}`)}
                value={espec[c.chave] || ''}
                onChange={(v) => mudarEspec(c.chave, v)}
                sugestoes={c.sugestoes}
                placeholder={`Ex.: ${c.exemplo}`}
                className="campo campo-sm"
              />
            </div>
          ))}
          <div className="col-span-2 lg:col-span-1">
            <label htmlFor={id(`espec-${n}-outros`)} className="texto-aux">Outros detalhes</label>
            <input
              id={id(`espec-${n}-outros`)}
              value={espec.Outros || ''}
              onChange={(e) => mudarEspec('Outros', e.target.value)}
              placeholder="Opcional"
              className="campo campo-sm"
            />
          </div>
        </div>
      )}
      {ultimo && !simples && (
        <p className="texto-aux">
          Último {ultimo.marca} {ultimo.modelo} comprado ({ultimo.tag}): {brl(ultimo.fiscal!.valorCompra)}.{' '}
          {i.valorUnitario !== ultimo.fiscal!.valorCompra && (
            <button type="button" className="link" onClick={() => mudarItem(i.id, { valorUnitario: ultimo.fiscal!.valorCompra })}>
              Usar como estimativa
            </button>
          )}
        </p>
      )}
      {i.tipo === 'acessorio' && (
        <div>
          <label htmlFor={id(`est-${n}`)} className="texto-aux">Item do estoque (a entrada é feita ao receber)</label>
          <select
            id={id(`est-${n}`)}
            value={i.estoqueItemId || ''}
            onChange={(e) => {
              const it = estoque.find((x) => x.id === e.target.value);
              mudarItem(i.id, { estoqueItemId: e.target.value || undefined, descricao: it?.nome || i.descricao, valorUnitario: i.valorUnitario ?? it?.valorUnitario });
            }}
            className="campo campo-sm sm:w-96"
          >
            <option value="">Novo no estoque (criado ao receber)</option>
            {estoque.filter((x) => x.ativo).map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome} · {x.quantidade} em estoque
              </option>
            ))}
          </select>
        </div>
      )}
      {i.tipo === 'licenca' && (
        <div>
          <label htmlFor={id(`lic-${n}`)} className="texto-aux">Licença (os assentos aumentam ao receber)</label>
          <select
            id={id(`lic-${n}`)}
            value={i.licencaId || ''}
            onChange={(e) => {
              const l = licenses.find((x) => x.id === e.target.value);
              mudarItem(i.id, { licencaId: e.target.value || undefined, descricao: l ? `${l.nome} (assentos)` : i.descricao });
            }}
            className="campo campo-sm sm:w-96"
          >
            <option value="">Licença nova (cadastre ao receber)</option>
            {licenses.filter((l) => l.status !== 'inativa').map((l) => (
              <option key={l.id} value={l.id}>
                {l.nome} · {l.assentosTotais} assento(s)
              </option>
            ))}
          </select>
        </div>
      )}
    </fieldset>
  );
};

// -----------------------------------------------------------------------------
// Bloco 2 · Links e cotações (um lugar só: cada link é uma opção de compra)
// -----------------------------------------------------------------------------
export type PropsProduto = {
  pedido: PedidoCompra;
  item: ItemPedido;
  n: number;
  simples: boolean;
  id: (c: string) => string;
  mudarItem: (id: string, mud: Partial<ItemPedido>) => void;
  setP: React.Dispatch<React.SetStateAction<PedidoCompra>>;
  anexar: (c: CotacaoPedido, arquivo?: File) => Promise<void>;
  enviandoArquivo: string | null;
};

export const ProdutoDoItem: React.FC<PropsProduto> = ({ pedido: p, item: i, n, simples, id, mudarItem, setP, anexar, enviandoArquivo }) => {
  const { fornecedores } = useApp();
  const { lerDadosDoLink } = useCompras();
  const [buscando, setBuscando] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const [novoLink, setNovoLink] = useState('');
  const opcoes = opcoesDoItem(p, i.id);
  const mudarOp = (oid: string, mud: Partial<CotacaoPedido>) => setP((x) => ({ ...x, cotacoes: x.cotacoes.map((c) => (c.id === oid ? { ...c, ...mud } : c)) }));
  const criarOpcao = (link = '') => {
    const nova: CotacaoPedido = { id: `cot-${crypto.randomUUID()}`, itemId: i.id, fornecedorId: '', valor: 0, vencedora: false, link: link || undefined };
    setP((x) => ({ ...x, cotacoes: [...x.cotacoes, nova] }));
    return nova;
  };
  // Busca na página da loja: preenche a opção e, no item, o que ainda está vazio (tudo editável)
  const buscar = async (alvo: 'item' | string, url?: string) => {
    if (!url || !/^https:\/\//i.test(url.trim())) return setAviso('Cole um link que começa com https://');
    setBuscando(alvo);
    const r = await lerDadosDoLink(url.trim());
    setBuscando(null);
    if (r.erro || !r.dados) return setAviso(r.erro || 'Nada encontrado no link.');
    const d = r.dados;
    mudarItem(i.id, {
      descricao: i.descricao || d.nome || '',
      marca: i.marca || d.marca,
      modelo: i.modelo || d.modelo,
      imagemUrl: i.imagemUrl || d.imagem,
      ...(alvo === 'item'
        ? simples
          ? { valorReferencia: i.valorReferencia ?? d.preco }
          : { valorUnitario: i.valorUnitario ?? d.preco }
        : !simples && i.valorUnitario == null && d.preco
          ? { valorUnitario: d.preco }
          : {}),
    });
    if (alvo !== 'item') {
      // Opção recém-criada (ao colar o link) ainda não está na lista desta renderização
      const o = opcoes.find((x) => x.id === alvo);
      mudarOp(alvo, {
        descricao: o?.descricao || d.nome,
        marca: o?.marca || d.marca,
        modelo: o?.modelo || d.modelo,
        loja: o?.loja || d.loja,
        imagemUrl: o?.imagemUrl || d.imagem,
        valor: o?.valor || d.preco || 0,
      });
    }
    setAviso('Dados preenchidos a partir do link. Confira.');
  };
  const botaoBuscar = (alvo: string, url?: string) => (
    <button type="button" disabled={buscando === alvo || !url} onClick={() => buscar(alvo, url)} aria-label="Buscar dados do link" title="Buscar nome, marca, modelo, imagem e preço na página da loja" className="btn-icone shrink-0">
      <Search />
    </button>
  );
  const linha = 'grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(9rem,1fr)_8rem_auto]';

  return (
    <fieldset className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">2 · Links e cotações</legend>
      {/* Cabeçalho das colunas (telas largas) */}
      <div className={`${linha} hidden px-2 sm:grid`}>
        <span className="texto-aux">Link do produto</span>
        <span className="texto-aux">{simples ? 'Loja' : 'Loja / fornecedor'}</span>
        <span className="texto-aux">Preço unitário</span>
        <span />
      </div>

      {/* Link antigo do item (pedidos feitos antes): continua aqui como a primeira linha */}
      {i.link && (
        <div className={`${linha} rounded-md border border-slate-200 p-2`}>
          <div className="flex min-w-0 items-center gap-2">
            {i.imagemUrl && <img src={i.imagemUrl} alt="" referrerPolicy="no-referrer" className="h-8 w-8 shrink-0 rounded border border-slate-200 bg-white object-contain" />}
            <input aria-label="Link do produto" type="url" value={i.link} onChange={(e) => mudarItem(i.id, { link: e.target.value })} className="campo campo-sm min-w-0" />
            {botaoBuscar('item', i.link)}
            {/^https?:\/\//i.test(i.link) && (
              <a href={i.link} target="_blank" rel="noopener noreferrer" aria-label="Abrir o link" className="btn-icone shrink-0">
                <ExternalLink />
              </a>
            )}
          </div>
          <span className="texto-aux">Referência de quem pediu</span>
          {simples ? (
            <CampoMoeda aria-label="Preço que você viu" className="campo campo-sm" valor={i.valorReferencia} onMudar={(v) => mudarItem(i.id, { valorReferencia: v })} />
          ) : (
            <span className="texto-aux">{i.valorReferencia != null ? brl(i.valorReferencia) : '—'}</span>
          )}
          <button type="button" onClick={() => mudarItem(i.id, { link: undefined, valorReferencia: undefined })} aria-label="Remover o link de referência" title="Remover" className="btn-icone btn-icone-perigo">
            <Trash2 />
          </button>
        </div>
      )}

      {opcoes.map((c, k) => (
        <div key={c.id} className={`${linha} rounded-md border p-2 ${c.vencedora ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'}`}>
          <div className="flex min-w-0 items-center gap-2">
            {c.imagemUrl && <img src={c.imagemUrl} alt="" referrerPolicy="no-referrer" className="h-8 w-8 shrink-0 rounded border border-slate-200 bg-white object-contain" />}
            <input aria-label={`Link ${k + 1}`} type="url" value={c.link || ''} onChange={(e) => mudarOp(c.id, { link: e.target.value })} placeholder="https://loja.com.br/produto" className="campo campo-sm min-w-0" />
            {botaoBuscar(c.id, c.link)}
          </div>
          {simples ? (
            <input aria-label={`Loja do link ${k + 1}`} value={c.loja || ''} onChange={(e) => mudarOp(c.id, { loja: e.target.value })} placeholder="Loja (opcional)" className="campo campo-sm" />
          ) : (
            <select
              aria-label={`Fornecedor do link ${k + 1}`}
              title={fornecedores.find((f) => f.id === c.fornecedorId)?.nome || c.loja || undefined}
              value={c.fornecedorId}
              onChange={(e) => mudarOp(c.id, { fornecedorId: e.target.value })}
              className="campo campo-sm"
            >
              <option value="">{c.loja ? `Loja: ${c.loja}` : 'Loja (do link)'}</option>
              {fornecedores.filter((f) => f.ativo || f.id === c.fornecedorId).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          )}
          <CampoMoeda aria-label={`Preço do link ${k + 1}`} className="campo campo-sm" valor={c.valor || undefined} onMudar={(v) => mudarOp(c.id, { valor: v || 0 })} />
          <div className="flex items-center gap-1">
            {!simples && (
              <label className="inline-flex items-center gap-1 text-slate-700" title="Opção recomendada para Compras (opcional)">
                <input type="radio" name={id(`escolhida-${n}`)} checked={c.vencedora} onChange={() => setP((x) => ({ ...x, cotacoes: x.cotacoes.map((o) => (o.itemId === i.id ? { ...o, vencedora: o.id === c.id } : o)) }))} />
                <span className="hidden lg:inline">Recomendada</span>
              </label>
            )}
            {!simples &&
              (c.arquivoCaminho ? (
                <AbrirArquivo caminho={c.arquivoCaminho} rotulo="Proposta" />
              ) : (
                <label className="btn-icone cursor-pointer" title="Anexar proposta" aria-label={`Anexar proposta do link ${k + 1}`}>
                  {enviandoArquivo === c.id ? '…' : <Paperclip />}
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" className="sr-only" onChange={(e) => anexar(c, e.target.files?.[0])} />
                </label>
              ))}
            <button type="button" onClick={() => setP((x) => ({ ...x, cotacoes: x.cotacoes.filter((o) => o.id !== c.id) }))} aria-label={`Remover o link ${k + 1}`} title="Remover" className="btn-icone btn-icone-perigo">
              <Trash2 />
            </button>
          </div>
        </div>
      ))}

      {/* Linha para colar um link novo: vira uma opção ao colar ou digitar */}
      {opcoes.length < 10 && (
        <div className={`${linha} px-2`}>
          <input
            aria-label="Colar link de produto"
            type="url"
            value={novoLink}
            onChange={(e) => setNovoLink(e.target.value)}
            onBlur={() => {
              if (!novoLink.trim()) return;
              const nova = criarOpcao(novoLink.trim());
              setNovoLink('');
              if (/^https:\/\//i.test(nova.link || '')) void buscar(nova.id, nova.link);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder="+ Colar link de um produto (ou cotação)"
            className="campo campo-sm min-w-0"
          />
          <button type="button" onClick={() => criarOpcao()} className="btn btn-sm btn-secundario justify-self-start">
            <Plus /> Sem link
          </button>
        </div>
      )}
      {aviso && <p className="ajuda">{aviso}</p>}
    </fieldset>
  );
};
