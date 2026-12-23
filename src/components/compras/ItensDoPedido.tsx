/**
 * Itens do pedido de compra em lista compacta (modelo B): cada item é uma linha de
 * resumo; só o item em edição fica aberto, em dois blocos — "O que é" (tipo, marca,
 * modelo, quantidade, valor e configuração) e "Links e cotações" (cada link é uma
 * opção de compra). O preenchimento segue a lógica do cadastro de ativos: um campo "Tipo",
 * marcas do tipo, modelos já cadastrados e descrição montada (tudo editável).
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Paperclip, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { CobrancaLicenca, CotacaoPedido, ItemPedido, PedidoCompra } from '../../types/index.ts';
import { brl } from '../../utils/financeiro.ts';
import { opcoesDoItem, unitarioDoItem } from '../../utils/compras.ts';
import {
  ROTULO_COBRANCA,
  camposLicencaNova,
  cobrancaDaLicenca,
  dadosLicencaDoItem,
  licencaComMesmoNome,
  licencaDepois,
  nomeLicencaIgual,
  rotuloValorLicenca,
  sufixoCobranca,
  totalDoItem,
  valorFechado,
  valorPorAssento,
} from '../../utils/licencaPedido.ts';
import { fabricantesDaCategoria } from '../../utils/especificacoes.ts';
import { camposEspec, descricaoSugerida, lerEspecItem, montarEspecItem, opcoesTipoItem, tipoEquipDoItem, valorTipoItem } from '../../utils/itemPedido.ts';
import { CampoMoeda, CampoSugestoes } from '../ui/Campos.tsx';
import { CampoPreco } from './CampoPreco.tsx';
import { AbrirArquivo } from '../comum/AbrirArquivo.tsx';
import { FornecedorFormModal } from '../fornecedores/FornecedorFormModal.tsx';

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
        // Unitário: preço da opção recomendada, senão o estimado (utils/compras)
        const unitario = unitarioDoItem(p, i);
        // Licença com valor fechado: o total é o valor do plano (sem × assentos)
        const total = totalDoItem(i, unitario);
        const fechado = valorFechado(i);
        const sufixo = i.tipo === 'licenca' ? sufixoCobranca(i.licencaCobranca) : '';
        const resumo = [
          i.tipo === 'licenca' ? `${i.quantidade} ${i.quantidade === 1 ? 'assento' : 'assentos'}` : `${i.quantidade} ${i.quantidade === 1 ? 'unid.' : 'unids.'}`,
          !simples && total ? `${brl(total)}${sufixo}` : '',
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
                className="btn btn-sm btn-perigo shrink-0"
              >
                <Trash2 /> Remover item
              </button>
            </div>
            {estaAberto && (
              <div className="space-y-3 px-3 pb-3">
                <CamposDoItem pedido={p} item={i} n={n} simples={simples} outros={outros} id={id} mudarItem={mudarItem} />
                <ProdutoDoItem pedido={p} item={i} n={n} simples={simples} id={id} mudarItem={mudarItem} setP={setP} anexar={anexar} enviandoArquivo={enviandoArquivo} />
                {!simples && (
                  <p className="texto-aux text-right">
                    Subtotal do item:{' '}
                    {unitario ? (
                      fechado ? (
                        <>
                          valor do plano <span className="num font-semibold text-slate-900">{brl(total)}</span>
                          {sufixo} ({i.quantidade} {i.quantidade === 1 ? 'assento' : 'assentos'})
                        </>
                      ) : (
                        <>
                          <span className="num">{i.quantidade}</span> × <span className="num">{brl(unitario)}</span> ={' '}
                          <span className="num font-semibold text-slate-900">{brl(total)}</span>
                          {sufixo}
                        </>
                      )
                    ) : (
                      <span className="font-semibold text-slate-900">a cotar</span>
                    )}
                  </p>
                )}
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
  const { assets } = useApp();
  const { estoque } = useRecursos();
  const licenca = i.tipo === 'licenca';
  // Tipo do equipamento: lido da descrição; a descrição segue tipo + marca + modelo até ser editada
  const [tipoEquip, setTipoEquip] = useState(() => tipoEquipDoItem(i));
  // Item novo (equipamento sem tipo nem descrição) começa sem pré-seleção: "Escolha o tipo…"
  const [tipoEscolhido, setTipoEscolhido] = useState(() => !(i.tipo === 'equipamento' && !tipoEquipDoItem(i) && !i.descricao.trim()));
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
    setTipoEscolhido(true);
    setTipoEquip(o.tipoEquip || '');
    atualizar(
      {
        tipo: o.tipo,
        categoriaAtivo: o.tipo === 'equipamento' ? o.categoria : undefined,
        estoqueItemId: undefined,
        licencaId: undefined,
        // Licença nova começa com preço por assento e renovação automática; a cobrança vem do nome ("anual") ou é escolhida
        ...(o.tipo === 'licenca'
          ? { ...camposLicencaNova(i.descricao), marca: undefined, modelo: undefined, especificacao: undefined }
          : { licencaCobranca: undefined, licencaPrecoAssento: undefined, licencaRenovacaoAuto: undefined }),
      },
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
  // Especificações (processador/RAM/etc.) só para computador ou smartphone já escolhido
  const ehSmartphone = /smartphone|celular/i.test(tipoEquip);
  const pedeEspec = equipamento && (/notebook|desktop|all-in-one|mini pc|workstation|servidor|computador/i.test(tipoEquip) || ehSmartphone);
  const espec = lerEspecItem(i.especificacao);
  const mudarEspec = (chave: string, v: string) => mudarItem(i.id, { especificacao: montarEspecItem({ ...espec, [chave]: v }) || undefined });

  return (
    <fieldset className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">1 · O que é</legend>
      {/* Achado 22: em 1024 px a linha de 5 colunas espremia o "Tipo"; as 5 colunas só a partir de xl */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_6rem_10rem]">
        {!outros && (
          <div>
            <label htmlFor={id(`tipo-${n}`)} className="texto-aux">Tipo</label>
            <select id={id(`tipo-${n}`)} value={tipoEscolhido ? valorTipoItem(i, tipoEquip) : ''} onChange={(e) => mudarTipo(e.target.value)} className="campo campo-sm">
              {!tipoEscolhido && <option value="">Escolha o tipo…</option>}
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
          // Software: o nome do plano costuma ser longo — ocupa a linha toda ao lado do Tipo
          <div className={licenca ? 'sm:col-span-2 xl:col-span-4' : 'sm:col-span-2 lg:col-span-2'}>
            <label htmlFor={id(`desc-${n}`)} className="texto-aux">{licenca ? 'Nome do software / plano' : 'Descrição'}</label>
            <input
              id={id(`desc-${n}`)}
              value={i.descricao}
              onChange={(e) => mudarItem(i.id, { descricao: e.target.value })}
              placeholder={i.tipo === 'servico' ? 'Ex.: Instalação de rede no 2º andar' : licenca ? 'Ex.: Microsoft 365 Business Standard' : 'O que é'}
              className="campo campo-sm"
            />
          </div>
        )}
        <div>
          <label htmlFor={id(`qtd-${n}`)} className="texto-aux">{licenca ? 'Assentos (usuários)' : 'Quantidade'}</label>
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
            <label htmlFor={id(`valor-${n}`)} className="texto-aux">
              {licenca ? rotuloValorLicenca(i) : 'Valor unitário estimado'}
            </label>
            <CampoPreco id={id(`valor-${n}`)} valor={i.valorUnitario} onMudar={(v) => mudarItem(i.id, { valorUnitario: v })} />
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
          {camposEspec(ehSmartphone).map((c) => (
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
      {i.tipo === 'licenca' && !simples && <LicencaDoItem item={i} n={n} id={id} mudarItem={mudarItem} />}
      {i.tipo === 'licenca' && simples && <p className="ajuda">A T.I. confere se o software já existe na empresa e cota o plano (mensal, anual ou pagamento único).</p>}
    </fieldset>
  );
};

/** 23/12 · Licença do item: existente (+N assentos) ou nova (cobrança, tipo de preço e renovação) */
const LicencaDoItem: React.FC<{
  item: ItemPedido;
  n: number;
  id: (c: string) => string;
  mudarItem: (id: string, mud: Partial<ItemPedido>) => void;
}> = ({ item: i, n, id, mudarItem }) => {
  const { licenses } = useApp();
  const existente = licenses.find((l) => l.id === i.licencaId);
  const parecida = !existente ? licencaComMesmoNome(i.descricao, licenses) : undefined;
  // "Licença nova" escolhida de propósito: não volta a pré-selecionar a existente
  const escolheuNova = useRef(false);
  const usar = (licencaId: string) => {
    const l = licenses.find((x) => x.id === licencaId);
    if (!l) return mudarItem(i.id, { licencaId: undefined, ...camposLicencaNova(i.descricao) });
    const d = dadosLicencaDoItem({ descricao: l.nome }, l);
    const porAssento = valorPorAssento(l);
    mudarItem(i.id, {
      licencaId: l.id,
      descricao: l.nome,
      licencaCobranca: d.cobranca,
      licencaPrecoAssento: d.precoAssento,
      licencaRenovacaoAuto: d.renovacaoAuto,
      // Valor fechado: o acréscimo no plano (assentos novos pelo valor médio do assento)
      valorUnitario: i.valorUnitario ?? (porAssento != null ? (d.precoAssento ? porAssento : Math.round(porAssento * i.quantidade * 100) / 100) : undefined),
    });
  };
  // 23/12: nome igual ao de uma licença cadastrada — já vem a existente (dá para trocar para "Licença nova")
  const igual = !existente && parecida && nomeLicencaIgual(parecida.nome, i.descricao) ? parecida : undefined;
  useEffect(() => {
    if (igual && !escolheuNova.current) usar(igual.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [igual?.id]);
  const cobranca = i.licencaCobranca;
  const sufixo = sufixoCobranca(cobranca);
  const depois = existente ? licencaDepois(existente, i.quantidade, totalDoItem(i, i.valorUnitario)) : null;
  return (
    <div className="space-y-2 rounded-md border border-slate-300 bg-slate-50 p-3">
      <div>
        <label htmlFor={id(`lic-${n}`)} className="texto-aux">Licença</label>
        <select
          id={id(`lic-${n}`)}
          value={i.licencaId || ''}
          onChange={(e) => {
            escolheuNova.current = !e.target.value;
            usar(e.target.value);
          }}
          className="campo campo-sm sm:w-96"
        >
          <option value="">Licença nova (criada ao receber)</option>
          {licenses
            .filter((l) => l.status !== 'inativa')
            .sort((a, b) => a.nome.localeCompare(b.nome))
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.nome} · {l.assentosTotais} assento(s) — somar assentos
              </option>
            ))}
        </select>
      </div>
      {parecida && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
          Já existe &quot;{parecida.nome}&quot; ({parecida.assentosTotais} assento(s)).
          <button type="button" className="btn btn-sm btn-secundario" onClick={() => usar(parecida.id)}>
            Usar a licença existente (+{i.quantidade} {i.quantidade === 1 ? 'assento' : 'assentos'})
          </button>
        </p>
      )}
      {existente && depois ? (
        <p className="texto-aux">
          {cobranca ? `${ROTULO_COBRANCA[cobranca]} · ` : existente.formaCobranca === 'contrato' ? 'Paga pelo contrato · ' : 'Sem custo próprio · '}
          {existente.pagamento?.precoPorAssento ? 'preço por assento' : 'valor fechado'} · hoje {existente.assentosTotais} assento(s)
          {existente.valorMensal > 0 ? ` · ${brl(existente.valorMensal)}${sufixoCobranca(cobrancaDaLicenca(existente))}` : ''} → depois {depois.assentos} assento(s)
          {depois.automatico
            ? depois.valor
              ? ` · ${brl(depois.valor)}${sufixoCobranca(cobrancaDaLicenca(existente))}`
              : ''
            : ` · o novo valor é informado no recebimento${depois.sugerido ? ` (sugestão ${brl(depois.sugerido)}${sufixoCobranca(cobrancaDaLicenca(existente))})` : ''}`}
          .
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div>
            <label htmlFor={id(`lic-cob-${n}`)} className="texto-aux">Cobrança</label>
            <select
              id={id(`lic-cob-${n}`)}
              value={cobranca || ''}
              onChange={(e) =>
                // Grava também os padrões que a tela mostra (por assento, renova sozinha)
                mudarItem(i.id, {
                  licencaCobranca: (e.target.value || undefined) as CobrancaLicenca | undefined,
                  licencaPrecoAssento: i.licencaPrecoAssento ?? true,
                  licencaRenovacaoAuto: i.licencaRenovacaoAuto ?? true,
                })
              }
              className="campo campo-sm"
              aria-invalid={!cobranca}
            >
              {!cobranca && <option value="">Escolha…</option>}
              {(Object.keys(ROTULO_COBRANCA) as CobrancaLicenca[]).map((c) => (
                <option key={c} value={c}>
                  {ROTULO_COBRANCA[c]}
                </option>
              ))}
            </select>
          </div>
          {cobranca !== 'unico' && (
            <>
              <div>
                <label htmlFor={id(`lic-preco-${n}`)} className="texto-aux">Tipo de preço</label>
                <select
                  id={id(`lic-preco-${n}`)}
                  value={i.licencaPrecoAssento === false ? 'fechado' : 'assento'}
                  onChange={(e) => mudarItem(i.id, { licencaPrecoAssento: e.target.value === 'assento', licencaRenovacaoAuto: i.licencaRenovacaoAuto ?? true })}
                  className="campo campo-sm"
                >
                  <option value="assento">Por assento (o total acompanha os assentos)</option>
                  <option value="fechado">Valor fechado do plano</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 self-end pb-1.5 text-slate-700">
                <input type="checkbox" checked={i.licencaRenovacaoAuto !== false} onChange={(e) => mudarItem(i.id, { licencaRenovacaoAuto: e.target.checked })} />
                Renovação automática
              </label>
            </>
          )}
          <p className="ajuda sm:col-span-3">
            {cobranca === 'unico'
              ? 'Pagamento único: a licença entra sem custo recorrente; o custo fica no gasto do pedido.'
              : !cobranca
                ? 'Escolha a cobrança: sem ela a cotação não é salva.'
                : `O 1º vencimento é informado ao registrar a compra; a renovação é ${cobranca === 'anual' ? '1 ano' : '1 mês'} depois. ${
                    i.licencaPrecoAssento === false ? `Valor fechado: o valor do plano${sufixo}, sem multiplicar pelos assentos.` : `Valor por assento${sufixo}.`
                  }`}
          </p>
        </div>
      )}
    </div>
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
  // Lote 2: fornecedor novo sem sair da cotação (opção que pediu o cadastro)
  const [novoFornecedorPara, setNovoFornecedorPara] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const [novoLink, setNovoLink] = useState('');
  const opcoes = opcoesDoItem(p, i.id);
  const mudarOp = (oid: string, mud: Partial<CotacaoPedido>) => setP((x) => ({ ...x, cotacoes: x.cotacoes.map((c) => (c.id === oid ? { ...c, ...mud } : c)) }));
  const criarOpcao = (link = '') => {
    // 23/12: a opção já nasce com o valor que a T.I. informou no item (antes ficava R$ 0,00)
    const nova: CotacaoPedido = { id: `cot-${crypto.randomUUID()}`, itemId: i.id, fornecedorId: '', valor: simples ? 0 : i.valorUnitario || 0, vencedora: false, link: link || undefined };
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
    <button
      type="button"
      disabled={buscando === alvo || !url}
      onClick={() => buscar(alvo, url)}
      title="Buscar nome, marca, modelo, imagem e preço na página da loja"
      className="btn btn-sm btn-secundario shrink-0"
    >
      <Search /> {buscando === alvo ? 'Buscando…' : 'Buscar dados do link'}
    </button>
  );
  const botaoAbrir = (url?: string) =>
    url && /^https?:\/\//i.test(url) ? (
      <a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secundario shrink-0">
        <ExternalLink /> Abrir link
      </a>
    ) : null;
  // Marcar a recomendada: o valor unitário estimado do item passa a ser o preço dela (alimenta o total)
  const recomendar = (c: CotacaoPedido) => {
    setP((x) => ({ ...x, cotacoes: x.cotacoes.map((o) => (o.itemId === i.id ? { ...o, vencedora: o.id === c.id } : o)) }));
    if (c.valor > 0) mudarItem(i.id, { valorUnitario: c.valor });
  };
  const mudarPreco = (c: CotacaoPedido, v?: number) => {
    mudarOp(c.id, { valor: v || 0 });
    if (c.vencedora && v) mudarItem(i.id, { valorUnitario: v });
  };

  return (
    <fieldset className="space-y-3 rounded-md border border-slate-200 bg-white p-3">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">2 · Links e cotações</legend>

      {/* Link antigo do item (pedidos feitos antes): bloco próprio, como as opções */}
      {i.link && (
        <div className="space-y-2 rounded-md border border-slate-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            {i.imagemUrl && <img src={i.imagemUrl} alt="" referrerPolicy="no-referrer" className="h-8 w-8 shrink-0 rounded border border-slate-200 bg-white object-contain" />}
            <span className="font-semibold text-slate-900">Link de referência de quem pediu</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <div>
              <label htmlFor={id(`link-ref-${n}`)} className="texto-aux">Link</label>
              <input id={id(`link-ref-${n}`)} type="url" value={i.link} onChange={(e) => mudarItem(i.id, { link: e.target.value })} className="campo campo-sm" />
            </div>
            <div>
              <label htmlFor={id(`link-ref-preco-${n}`)} className="texto-aux">Preço que você viu</label>
              {simples ? (
                <CampoMoeda id={id(`link-ref-preco-${n}`)} className="campo campo-sm" valor={i.valorReferencia} onMudar={(v) => mudarItem(i.id, { valorReferencia: v })} />
              ) : (
                <p id={id(`link-ref-preco-${n}`)} className="num py-1.5 font-semibold text-slate-900">
                  {i.valorReferencia != null ? brl(i.valorReferencia) : '—'}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {botaoBuscar('item', i.link)}
            {botaoAbrir(i.link)}
            <span className="ml-auto" />
            <button
              type="button"
              onClick={() => mudarItem(i.id, { link: undefined, valorReferencia: undefined })}
              aria-label="Remover o link de referência"
              className="btn btn-sm btn-perigo"
            >
              <Trash2 /> Remover link de referência
            </button>
          </div>
        </div>
      )}

      {/* Cada opção é um bloco numerado, com borda própria e campos rotulados */}
      {opcoes.map((c, k) => (
        <div key={c.id} className={`space-y-2 rounded-md border p-3 ${c.vencedora ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'}`}>
          <div className="flex flex-wrap items-center gap-2">
            {c.imagemUrl && <img src={c.imagemUrl} alt="" referrerPolicy="no-referrer" className="h-8 w-8 shrink-0 rounded border border-slate-200 bg-white object-contain" />}
            <span className="font-semibold text-slate-900">Opção {k + 1}</span>
            {c.vencedora && !simples && <span className="selo selo-ok">Recomendada</span>}
          </div>
          <div>
            <label htmlFor={id(`op-${n}-${k}-desc`)} className="texto-aux">Título/descrição da opção</label>
            <input
              id={id(`op-${n}-${k}-desc`)}
              value={c.descricao || ''}
              onChange={(e) => mudarOp(c.id, { descricao: e.target.value })}
              placeholder={i.tipo === 'licenca' ? 'Ex.: Microsoft 365 Business Standard (anual)' : 'Ex.: Notebook Dell Inspiron 15, Core i5, 16 GB'}
              className="campo campo-sm"
            />
          </div>
          {i.tipo === 'licenca' ? (
            // Software: só o fabricante (marca/modelo são de equipamento)
            <div>
              <label htmlFor={id(`op-${n}-${k}-marca`)} className="texto-aux">Fabricante</label>
              <input id={id(`op-${n}-${k}-marca`)} value={c.marca || ''} onChange={(e) => mudarOp(c.id, { marca: e.target.value })} placeholder="Ex.: Microsoft, Adobe (opcional)" className="campo campo-sm" />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor={id(`op-${n}-${k}-marca`)} className="texto-aux">Marca</label>
                <input id={id(`op-${n}-${k}-marca`)} value={c.marca || ''} onChange={(e) => mudarOp(c.id, { marca: e.target.value })} placeholder="Opcional" className="campo campo-sm" />
              </div>
              <div>
                <label htmlFor={id(`op-${n}-${k}-modelo`)} className="texto-aux">Modelo</label>
                <input id={id(`op-${n}-${k}-modelo`)} value={c.modelo || ''} onChange={(e) => mudarOp(c.id, { modelo: e.target.value })} placeholder="Opcional" className="campo campo-sm" />
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <div>
              <label htmlFor={id(`op-${n}-${k}-loja`)} className="texto-aux">{simples ? 'Loja' : 'Loja/fornecedor'}</label>
              {simples ? (
                <input id={id(`op-${n}-${k}-loja`)} value={c.loja || ''} onChange={(e) => mudarOp(c.id, { loja: e.target.value })} placeholder="Loja (opcional)" className="campo campo-sm" />
              ) : (
                <select
                  id={id(`op-${n}-${k}-loja`)}
                  title={fornecedores.find((f) => f.id === c.fornecedorId)?.nome || c.loja || undefined}
                  value={c.fornecedorId}
                  onChange={(e) => mudarOp(c.id, { fornecedorId: e.target.value })}
                  aria-invalid={!c.fornecedorId && !(c.loja || '').trim() && !(c.link || '').trim() ? true : undefined}
                  aria-describedby={!c.fornecedorId && !(c.loja || '').trim() && !(c.link || '').trim() ? id(`op-${n}-${k}-loja-erro`) : undefined}
                  className="campo campo-sm"
                >
                  <option value="">{c.loja ? `Loja: ${c.loja} (fora do cadastro)` : 'Escolha a loja/fornecedor'}</option>
                  {fornecedores.filter((f) => f.ativo || f.id === c.fornecedorId).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
              )}
              {!simples && (
                <button type="button" onClick={() => setNovoFornecedorPara(c.id)} className="link mt-1 text-sm">
                  + Novo fornecedor
                </button>
              )}
            </div>
            <div>
              <label htmlFor={id(`op-${n}-${k}-preco`)} className="texto-aux">
                {i.tipo === 'licenca' ? rotuloValorLicenca(i, 'Preço') : 'Preço unitário'}
              </label>
              <CampoPreco id={id(`op-${n}-${k}-preco`)} valor={c.valor || undefined} onMudar={(v) => mudarPreco(c, v)} />
            </div>
          </div>
          {!c.fornecedorId && !(c.loja || '').trim() && !(c.link || '').trim() && (
            <p id={id(`op-${n}-${k}-loja-erro`)} role="alert" className="erro">
              Informe a loja, o fornecedor ou o link desta opção.
            </p>
          )}
          <div>
            <label htmlFor={id(`op-${n}-${k}-link`)} className="texto-aux">Link</label>
            <input
              id={id(`op-${n}-${k}-link`)}
              type="url"
              value={c.link || ''}
              onChange={(e) => mudarOp(c.id, { link: e.target.value })}
              placeholder={i.tipo === 'licenca' ? 'https://site-do-fabricante.com/planos' : 'https://loja.com.br/produto'}
              className="campo campo-sm"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!simples && (
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700" title="Opção recomendada para Compras (opcional)">
                <input type="radio" name={id(`escolhida-${n}`)} checked={c.vencedora} onChange={() => recomendar(c)} />
                Recomendada
              </label>
            )}
            {botaoBuscar(c.id, c.link)}
            {botaoAbrir(c.link)}
            {!simples &&
              (c.arquivoCaminho ? (
                <AbrirArquivo caminho={c.arquivoCaminho} rotulo="Proposta" />
              ) : (
                <label className="btn btn-sm btn-secundario cursor-pointer" aria-label={`Anexar proposta da opção ${k + 1}`}>
                  <Paperclip /> {enviandoArquivo === c.id ? 'Enviando…' : 'Anexar proposta'}
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" className="sr-only" onChange={(e) => anexar(c, e.target.files?.[0])} />
                </label>
              ))}
            <span className="ml-auto" />
            <button
              type="button"
              onClick={() => setP((x) => ({ ...x, cotacoes: x.cotacoes.filter((o) => o.id !== c.id) }))}
              aria-label={`Remover a opção ${k + 1}`}
              className="btn btn-sm btn-perigo"
            >
              <Trash2 /> Remover opção
            </button>
          </div>
        </div>
      ))}

      {/* Colar um link novo vira uma opção; sem link, o botão cria a opção em branco */}
      {opcoes.length < 10 && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor={id(`novo-link-${n}`)} className="texto-aux">Colar link de um produto (vira uma opção)</label>
            <input
              id={id(`novo-link-${n}`)}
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
              placeholder={i.tipo === 'licenca' ? 'https://site-do-fabricante.com/planos' : 'https://loja.com.br/produto'}
              className="campo campo-sm"
            />
          </div>
          <button type="button" onClick={() => criarOpcao()} className="btn btn-sm btn-secundario shrink-0">
            <Plus /> Adicionar opção sem link
          </button>
        </div>
      )}
      {aviso && <p className="ajuda">{aviso}</p>}
      {novoFornecedorPara && (
        <FornecedorFormModal
          nomeInicial={opcoes.find((o) => o.id === novoFornecedorPara)?.loja || undefined}
          onClose={() => setNovoFornecedorPara(null)}
          onSalvo={(f) => mudarOp(novoFornecedorPara, { fornecedorId: f.id, loja: undefined })}
        />
      )}
    </fieldset>
  );
};
