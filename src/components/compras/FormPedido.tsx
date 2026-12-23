/**
 * Fase 11 + seções 13/14 · Formulário do pedido de compra. Cada item pode ter link,
 * marca, modelo e valor de referência, e opções (links de lojas) incluídas pelo \"+\".
 * T.I.: itens com valor estimado e até 3 cotações (anexo e vencedora); salva como
 * rascunho ou já envia para aprovação. RH e gestor: só o que precisa e para quê
 * (sem valores, fornecedor nem cotações) — o pedido vai direto para aprovação.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IconeDado } from '../ui/iconesDado.ts';
import { COR_ASSUNTO, TituloSecao } from '../ui/CartaoInfo.tsx';
import { Paperclip, Save, Send, ShoppingCart, Trash2, ListChecks, Wallet, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { CategoriaDespesa, CotacaoPedido, ItemPedido, PedidoCompra } from '../../types/index.ts';
import { ROTULO_CATEGORIA, brl } from '../../utils/financeiro.ts';
import { setorDeQuemPede, unitarioDoItem } from '../../utils/compras.ts';
import { sufixoCobranca, totalDoItem } from '../../utils/licencaPedido.ts';
import { validarArquivo } from '../../services/supabaseDb.ts';
import { Janela } from '../ui/Janela.tsx';
import { CampoMoeda } from '../ui/Campos.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { AbrirArquivo } from '../comum/AbrirArquivo.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { ItensDoPedido } from './ItensDoPedido.tsx';

const CATEGORIAS = Object.keys(ROTULO_CATEGORIA) as CategoriaDespesa[];

const itemVazio = (n: number): ItemPedido => ({ id: `pit-${crypto.randomUUID()}`, tipo: 'equipamento', descricao: '', categoriaAtivo: 'hardware', quantidade: 1, ordem: n });

export function pedidoVazio(base: Partial<PedidoCompra> = {}): PedidoCompra {
  return {
    id: `ped-${crypto.randomUUID()}`,
    codigo: '',
    titulo: '',
    categoria: 'hardware',
    area: '',
    status: 'rascunho',
    tipoPedido: 'ti',
    criadoEm: new Date().toISOString(),
    itens: [itemVazio(1)],
    cotacoes: [],
    eventos: [],
    ...base,
  };
}

export const FormPedido: React.FC<{
  inicial: PedidoCompra;
  /** true = pedido de RH/gestor (sem valores) */
  simples?: boolean;
  /** Seção 16: editar só o que é e para quem (itens e opções ficam no painel de cotação da ficha) */
  somenteDados?: boolean;
  onClose: () => void;
  onSalvo?: (p: PedidoCompra) => void;
}> = ({ inicial, simples, somenteDados, onClose, onSalvo }) => {
  const { employees, departments, fornecedores, tickets, currentUser, currentRole } = useApp();
  const { salvarPedido, solicitarCompra, anexarCotacao, editarPedidoSolicitante } = useCompras();
  // Achado 22/12: o setor começa com o de quem pede (cadastro), e dá para trocar (continua obrigatório).
  // Consultor externo pede só para si (destino = ele mesmo).
  const externo = currentUser?.tipoVinculo === 'externo';
  // O ponto de partida conta como "sem alteração": Esc fecha sem perguntar
  const [partida] = useState<PedidoCompra>(() =>
    inicial.codigo
      ? inicial
      : { ...inicial, area: inicial.area || setorDeQuemPede(currentUser, departments), ...(externo ? { colaboradorDestinoId: currentUser?.id } : {}) }
  );
  const [p, setP] = useState<PedidoCompra>(partida);
  const [erro, setErro] = useState('');
  // O aviso fica no fim da janela: rola até ele, senão parece que "Enviar" não fez nada
  const avisoErro = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (erro) avisoErro.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [erro]);
  const [salvando, setSalvando] = useState(false);
  const [enviandoArquivo, setEnviandoArquivo] = useState<string | null>(null);
  const novo = !inicial.codigo;
  const alterado = JSON.stringify(p) !== JSON.stringify(partida);
  useRegistrarPendencias(`pedido:${p.id}`, alterado ? ['Pedido de compra não salvo'] : []);

  const setores = useMemo(() => [...departments].sort((a, b) => a.nome.localeCompare(b.nome)), [departments]);
  // Revisão 04/12: RH, T.I. e Compras escolhem qualquer pessoa (ou o estoque) e ligam a uma admissão;
  // o colaborador pede para si e, se for gestor, também para a própria equipe
  const escolheQualquer = !externo && ['rh', 'ti_admin', 'ti_suporte', 'compras'].includes(currentRole);
  const ativos = employees.filter((e) => e.status !== 'desligado');
  const pessoas = (
    escolheQualquer ? ativos : ativos.filter((e) => e.id === currentUser?.id || (!externo && !!currentUser && e.gestorId === currentUser.id))
  ).sort((a, b) => a.nome.localeCompare(b.nome));
  const admissoes = escolheQualquer ? tickets.filter((t) => t.tipo === 'onboarding' && t.status !== 'resolvido' && t.status !== 'cancelado') : [];
  // Estimado pela opção recomendada quando houver (senão o unitário estimado do item)
  const estimado = p.itens.reduce((s, i) => s + totalDoItem(i, unitarioDoItem(p, i)), 0);
  // 23/12: só licenças do mesmo período: o estimado mostra "/mês" ou "/ano"; períodos misturados avisam
  const periodos = new Set(p.itens.map((i) => (i.tipo === 'licenca' ? i.licencaCobranca || 'mensal' : 'unico')));
  const sufixoEstimado = periodos.size === 1 && p.itens.every((i) => i.tipo === 'licenca') ? sufixoCobranca([...periodos][0] as 'mensal' | 'anual' | 'unico') : '';

  // 23/12: pedido só de software — a categoria do gasto passa sozinha de Hardware para Software
  const soLicencas = p.itens.length > 0 && p.itens.every((i) => i.tipo === 'licenca');
  const setPItens: React.Dispatch<React.SetStateAction<PedidoCompra>> = (acao) =>
    setP((x) => {
      const prox = typeof acao === 'function' ? acao(x) : acao;
      return prox.itens.length > 0 && prox.itens.every((i) => i.tipo === 'licenca') && prox.categoria === 'hardware' ? { ...prox, categoria: 'software' } : prox;
    });

  const mudarCot = (id: string, mud: Partial<CotacaoPedido>) => setP((x) => ({ ...x, cotacoes: x.cotacoes.map((c) => (c.id === id ? { ...c, ...mud } : c)) }));

  const fechar = async () => {
    if (alterado && !(await confirmar({ titulo: 'Descartar o pedido?', mensagem: 'O que foi preenchido não será salvo.', confirmar: 'Descartar', cancelar: 'Continuar editando', perigo: true }))) return;
    onClose();
  };

  const anexar = async (cot: CotacaoPedido, arquivo?: File) => {
    if (!arquivo) return;
    const invalido = validarArquivo(arquivo);
    if (invalido) return setErro(invalido);
    setEnviandoArquivo(cot.id);
    const r = await anexarCotacao(p.id, arquivo);
    setEnviandoArquivo(null);
    if (r.erro) return setErro(`Não foi possível enviar o anexo: ${r.erro}`);
    mudarCot(cot.id, { arquivoCaminho: r.caminho });
  };

  const salvar = async (enviar: boolean) => {
    setErro('');
    // Validação própria, junto do botão (antes só aparecia no fim da janela ou vinha do banco)
    const falta = [
      p.titulo.trim().length < 3 && 'o que precisa ser comprado',
      simples && (p.justificativa || '').trim().length < 5 && 'para que é',
      novo && !p.area && 'o setor',
      !somenteDados && p.itens.some((i) => !i.descricao.trim()) && 'a descrição de cada item',
    ].filter(Boolean);
    if (falta.length) return setErro(`Preencha ${falta.join(', ')}.`);
    setSalvando(true);
    // Achado 23: quem pediu edita o próprio pedido (enquanto ninguém cotou) pela mesma janela
    const r = simples ? (novo ? await solicitarCompra(p) : await editarPedidoSolicitante(p)) : await salvarPedido(p, enviar);
    setSalvando(false);
    if (r.erro && !r.item) return setErro(r.erro);
    if (r.erro) setErro(r.erro);
    else {
      onSalvo?.(r.item!);
      onClose();
    }
  };

  const id = (c: string) => `ped-${p.id}-${c}`;

  return (
    <Janela
      titulo={novo ? 'Novo pedido de compra' : `Editar ${p.codigo}`}
      subtitulo={`${p.tipoPedido === 'outros' ? 'Compras cota' : 'A T.I. cota'}, a aprovação é do gestor, de Compras ou do admin da T.I., e Compras compra`}
      icone={<ShoppingCart className="ico" />}
      tamanho="g"
      onFechar={fechar}
      rodape={
        <>
          <button type="button" onClick={fechar} className="btn btn-secundario">
            <X /> Cancelar
          </button>
          {simples ? (
            <button type="button" disabled={salvando} onClick={() => salvar(true)} className="btn btn-primario">
              {novo ? <Send /> : <Save />} {salvando ? (novo ? 'Enviando…' : 'Salvando…') : novo ? 'Enviar pedido' : 'Salvar alterações'}
            </button>
          ) : (
            <>
              <button type="button" disabled={salvando} onClick={() => salvar(false)} className="btn btn-secundario">
                <Save /> {p.status === 'rascunho' || !p.codigo ? 'Salvar rascunho' : 'Salvar'}
              </button>
              {(p.status === 'rascunho' || p.status === 'recusado') && (
                <button type="button" disabled={salvando} onClick={() => salvar(true)} className="btn btn-primario">
                  <Send /> {salvando ? 'Salvando…' : 'Salvar e enviar para cotação'}
                </button>
              )}
              {p.status === 'aguardando' && (
                <button type="button" disabled={salvando} onClick={() => salvar(false)} className="btn btn-primario">
                  <Save /> {salvando ? 'Salvando…' : 'Salvar'}
                </button>
              )}
            </>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <section className="cartao space-y-3 p-4">
          <TituloSecao icone={ShoppingCart} cor={COR_ASSUNTO.pedido}>O que e para quê</TituloSecao>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <fieldset className="md:col-span-2">
              <legend className="rotulo">Tipo de pedido</legend>
              <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
                <label className="inline-flex items-center gap-2 text-slate-700">
                  <input type="radio" name={id('tipo')} disabled={simples && !novo} checked={p.tipoPedido !== 'outros'} onChange={() => setP({ ...p, tipoPedido: 'ti', categoria: p.categoria === 'outros' ? 'hardware' : p.categoria, itens: p.itens.map((i) => (i.tipo === 'servico' ? { ...i, tipo: 'equipamento', categoriaAtivo: 'hardware' } : i)) })} />
                  De T.I. (equipamento, acessório, software) — a T.I. cota
                </label>
                <label className="inline-flex items-center gap-2 text-slate-700">
                  <input type="radio" name={id('tipo')} disabled={simples && !novo} checked={p.tipoPedido === 'outros'} onChange={() => setP({ ...p, tipoPedido: 'outros', categoria: 'outros', itens: p.itens.map((i) => ({ ...i, tipo: 'servico', estoqueItemId: undefined, licencaId: undefined })) })} />
                  Outros (móveis, material, serviços) — Compras cota
                </label>
              </div>
            </fieldset>
            <div className="md:col-span-2">
              <label htmlFor={id('titulo')} className="rotulo"><IconeDado rotulo="O que precisa ser comprado *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />O que precisa ser comprado *</label>
              <input id={id('titulo')} value={p.titulo} onChange={(e) => setP({ ...p, titulo: e.target.value })} placeholder="Ex.: Notebook para nova analista de RH" className="campo" />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={id('just')} className="rotulo"><IconeDado rotulo="Para que é (justificativa)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Para que é (justificativa){simples ? ' *' : ''}</label>
              <textarea id={id('just')} rows={2} value={p.justificativa || ''} onChange={(e) => setP({ ...p, justificativa: e.target.value })} className="campo" />
            </div>
            <div>
              <label htmlFor={id('cat')} className="rotulo"><IconeDado rotulo="Categoria do gasto" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Categoria do gasto</label>
              <select id={id('cat')} value={p.categoria} onChange={(e) => setP({ ...p, categoria: e.target.value as CategoriaDespesa })} className="campo">
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {ROTULO_CATEGORIA[c]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={id('area')} className="rotulo"><IconeDado rotulo="Setor *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Setor *</label>
              <select id={id('area')} value={p.area} onChange={(e) => setP({ ...p, area: e.target.value })} className="campo">
                <option value="">Escolha o setor</option>
                {p.area && !setores.some((d) => d.nome === p.area) && <option value={p.area}>{p.area}</option>}
                {setores.map((d) => (
                  <option key={d.id} value={d.nome}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={id('pessoa')} className="rotulo"><IconeDado rotulo="Para quem" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Para quem</label>
              <select id={id('pessoa')} value={p.colaboradorDestinoId || ''} disabled={pessoas.length <= 1 && !escolheQualquer} onChange={(e) => setP({ ...p, colaboradorDestinoId: e.target.value || undefined })} className="campo">
                {escolheQualquer && <option value="">{soLicencas ? 'Ninguém (assentos livres)' : 'Ninguém (vai para o estoque)'}</option>}
                {pessoas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor={id('quando')} className="rotulo"><IconeDado rotulo="Precisa até (opcional)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Precisa até (opcional)</label>
              <input id={id('quando')} type="date" value={p.necessarioEm || ''} onChange={(e) => setP({ ...p, necessarioEm: e.target.value || undefined })} className="campo" />
            </div>
            {admissoes.length > 0 && (
              <div className="md:col-span-2">
                <label htmlFor={id('adm')} className="rotulo"><IconeDado rotulo="Ligado a uma admissão (opcional)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Ligado a uma admissão (opcional)</label>
                <select id={id('adm')} value={p.chamadoId || ''} onChange={(e) => setP({ ...p, chamadoId: e.target.value || undefined, processoItemId: e.target.value === inicial.chamadoId ? inicial.processoItemId : undefined })} className="campo">
                  <option value="">Nenhuma</option>
                  {admissoes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.codigo} · {t.onboarding?.nomeColaborador || t.titulo}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </section>

        {!somenteDados && (
          <section className="cartao space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TituloSecao icone={ListChecks}>Itens ({p.itens.length})</TituloSecao>
              {!simples && (
                <span className="texto-aux">
                  Estimado: <span className="num font-semibold text-slate-900">{brl(estimado)}{sufixoEstimado}</span>
                  {periodos.size > 1 && ' (1ª cobrança; períodos diferentes)'}
                </span>
              )}
            </div>
            <ItensDoPedido pedido={p} setP={setPItens} simples={!!simples} id={id} anexar={anexar} enviandoArquivo={enviandoArquivo} novoItem={(n) => ({ ...itemVazio(n), ...(p.tipoPedido === 'outros' ? { tipo: 'servico' as const, categoriaAtivo: undefined } : {}) })} />
          </section>
        )}

        {!simples && !somenteDados && p.cotacoes.some((c) => !c.itemId) && (
          <section className="cartao space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TituloSecao icone={Wallet} cor={COR_ASSUNTO.gasto}>Cotações do pedido inteiro (formato antigo)</TituloSecao>
              <p className="texto-aux">Cole o link do produto (ou use «Adicionar opção sem link») para incluir uma opção de preço; recomendar uma é opcional.</p>
            </div>
            {p.cotacoes.filter((c) => !c.itemId).map((c, n) => (
              <div key={c.id} className={`space-y-2 rounded-lg border p-3 ${c.vencedora ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200'}`}>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_9rem_6rem_9rem_auto]">
                  <div>
                    <label htmlFor={id(`cforn-${n}`)} className="texto-aux">Fornecedor</label>
                    <select id={id(`cforn-${n}`)} value={c.fornecedorId} onChange={(e) => mudarCot(c.id, { fornecedorId: e.target.value })} className="campo campo-sm">
                      <option value="">Escolha…</option>
                      {fornecedores.filter((f) => f.ativo || f.id === c.fornecedorId).map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={id(`cval-${n}`)} className="texto-aux">Valor total</label>
                    <CampoMoeda id={id(`cval-${n}`)} className="campo campo-sm" placeholder="Ex.: 4.500,00" title="Em reais, com vírgula nos centavos (ex.: 4.500,00)" valor={c.valor} onMudar={(v) => mudarCot(c.id, { valor: v || 0 })} />
                  </div>
                  <div>
                    <label htmlFor={id(`cprazo-${n}`)} className="texto-aux">Prazo (dias)</label>
                    <input id={id(`cprazo-${n}`)} type="number" min={0} value={c.prazoDias ?? ''} onChange={(e) => mudarCot(c.id, { prazoDias: e.target.value === '' ? undefined : Math.max(0, Math.floor(Number(e.target.value))) })} className="campo campo-sm" />
                  </div>
                  <div>
                    <label htmlFor={id(`cvalid-${n}`)} className="texto-aux">Válida até</label>
                    <input id={id(`cvalid-${n}`)} type="date" value={c.validade || ''} onChange={(e) => mudarCot(c.id, { validade: e.target.value || undefined })} className="campo campo-sm" />
                  </div>
                  <div className="flex items-end gap-1">
                    <button type="button" onClick={() => setP({ ...p, cotacoes: p.cotacoes.filter((x) => x.id !== c.id) })} aria-label={`Remover a cotação ${n + 1}`} title="Remover cotação" className="btn btn-sm btn-perigo">
                      <Trash2 /> Remover cotação
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                    <input type="radio" name={id('vencedora')} checked={c.vencedora} onChange={() => setP({ ...p, cotacoes: p.cotacoes.map((x) => (x.itemId ? x : { ...x, vencedora: x.id === c.id })) })} /> Vencedora
                  </label>
                  {c.arquivoCaminho ? (
                    <span className="inline-flex items-center gap-1">
                      <AbrirArquivo caminho={c.arquivoCaminho} />
                      <button type="button" onClick={() => mudarCot(c.id, { arquivoCaminho: undefined })} className="btn btn-sm btn-discreto">
                        Trocar
                      </button>
                    </span>
                  ) : (
                    <label className="btn btn-sm btn-secundario cursor-pointer">
                      <Paperclip /> {enviandoArquivo === c.id ? 'Enviando…' : 'Anexar proposta'}
                      <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" className="sr-only" onChange={(e) => anexar(c, e.target.files?.[0])} />
                    </label>
                  )}
                  <input aria-label={`Observação da cotação ${n + 1}`} value={c.observacoes || ''} onChange={(e) => mudarCot(c.id, { observacoes: e.target.value })} placeholder="Observação (frete, garantia…)" className="campo campo-sm min-w-0 flex-1" />
                </div>
              </div>
            ))}

          </section>
        )}
        {erro && (
          <p ref={avisoErro} role="alert" className="erro">
            {erro}
          </p>
        )}
      </div>
    </Janela>
  );
};
