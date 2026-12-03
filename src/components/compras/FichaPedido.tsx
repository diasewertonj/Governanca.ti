/**
 * Fase 11 · Ficha do pedido de compra: itens, cotações, impacto no orçamento,
 * compra, recebimento e histórico. As ações seguem o fluxo
 * rascunho → aguardando → aprovado/recusado → comprado → recebido (ou cancelado).
 * Só o administrador aprova ou recusa. RH e gestor veem o pedido sem valores.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Check, ExternalLink, PackageCheck, Pencil, Send, ShoppingCart, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import { useOrcamentoAtual } from '../gestao/useGestao.ts';
import type { AssetCategory, FormaAprovacao, FormaPagamento, PedidoCompra } from '../../types/index.ts';
import { ROTULO_CATEGORIA, ROTULO_FORMA_PAGAMENTO, brl } from '../../utils/financeiro.ts';
import {
  ROTULO_FORMA_APROVACAO,
  opcaoEscolhida,
  opcoesDoItem,
  fluxoDoPedido,
  vezDoPedido,
  ROTULO_STATUS_PEDIDO,
  ROTULO_TIPO_ITEM,
  SELO_STATUS_PEDIDO,
  impactoNoOrcamento,
  proximoPasso,
  valorDoPedido,
} from '../../utils/compras.ts';
import { proximasTagsDoTipo } from '../../utils/patrimonio.ts';
import {
  camposEspec,
  customFieldsDaConfig,
  descricaoSugerida,
  garantiaDeAtivoIgual,
  lerEspecItem,
  nomeDivergente,
  patrimoniosDoItem,
  pecasDoItemPedido,
  tipoDoNome,
  tipoEquipDoItem,
  tipoECategoriaDaDescricao,
} from '../../utils/itemPedido.ts';
import { SISTEMAS_OPERACIONAIS, ehSmartphone, fabricantesDaCategoria, garantiaSugerida, serieOpcional, soSugerido } from '../../utils/especificacoes.ts';
import { formatDate } from '../../utils/formatters.ts';
import { Dado, DadoLinha, Janela } from '../ui/Janela.tsx';
import { CartaoInfo, GradeInfo } from '../ui/CartaoInfo.tsx';
import { CampoMoeda } from '../ui/Campos.tsx';
import { confirmar, pedirTexto } from '../ui/dialogo.tsx';
import { AbrirArquivo } from '../comum/AbrirArquivo.tsx';
import { FormPedido } from './FormPedido.tsx';
import { PainelCotacao } from './PainelCotacao.tsx';
import { ConversaPedido } from './ConversaPedido.tsx';
import { CampoMascara } from '../ui/Campos.tsx';

/**
 * Tipo e categoria do equipamento recebido: o item de pedido costuma vir como "hardware" mesmo sendo
 * monitor ou periférico, então vale o que a descrição diz ("Monitor 24…" → Monitor, periférico:
 * sem sistema operacional e com a série de patrimônio dos monitores).
 */
function tipoECategoriaDoItem(i: Parameters<typeof tipoEquipDoItem>[0]): { tipo: string; categoria: AssetCategory } {
  const declarado = tipoEquipDoItem(i);
  if (declarado) return { tipo: declarado, categoria: i.categoriaAtivo || 'hardware' };
  const achado = tipoECategoriaDaDescricao(i.descricao || '');
  return achado ?? { tipo: '', categoria: i.categoriaAtivo || 'hardware' };
}

const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dataHora = (iso?: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export const FichaPedido: React.FC<{ pedidoId: string; onClose: () => void }> = ({ pedidoId, onClose }) => {
  const { currentRole, currentUser, employees, fornecedores, assets, tickets, faturas, abrirFicha, setSelectedTicketIdForDetail } = useApp();
  const { pedidos, mudarStatusPedido, equipeCompras, registrarAprovacao, recarregarCompras } = useCompras();
  // Achado 16: a ficha aberta acompanha o que outros perfis fazem no pedido (o tempo real já avisa; esta leitura
  // periódica e ao voltar para a aba garante o mesmo se o aviso não chegar)
  useEffect(() => {
    const reler = () => {
      if (document.visibilityState === 'visible') void recarregarCompras();
    };
    const t = window.setInterval(reler, 15000);
    document.addEventListener('visibilitychange', reler);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', reler);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Seção 27: impacto no orçamento pela mesma conta do Acompanhamento
  const { linhas: linhasAnoAtual } = useOrcamentoAtual();
  const p = pedidos.find((x) => x.id === pedidoId);
  const [editando, setEditando] = useState(false);
  const [comprando, setComprando] = useState(false);
  const [recebendo, setRecebendo] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [painelAlterado, setPainelAlterado] = useState(false);
  const [editandoCotacao, setEditandoCotacao] = useState(false);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // T.I. e Compras ("equipe") veem valores e operam; a T.I. recebe; Compras/admin aprovam e compram
  const isTI = equipeCompras;
  const ehTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const isAdmin = currentRole === 'ti_admin';
  const ehCompras = currentRole === 'compras';
  const eu = currentUser?.id;

  const ano = new Date().getFullYear();
  const impacto = useMemo(() => (p && isTI ? impactoNoOrcamento(p, linhasAnoAtual, pedidos, faturas, ano) : null), [p, isTI, linhasAnoAtual, pedidos, faturas, ano]);
  if (!p) return null;

  const nome = (id?: string, reserva?: string) => employees.find((e) => e.id === id)?.nome || reserva || '—';
  const fornecedor = (id?: string) => fornecedores.find((f) => f.id === id)?.nome || '—';
  const admissao = tickets.find((t) => t.id === p.chamadoId);
  const ativosRecebidos = assets.filter((a) => a.pedidoId === p.id).sort((a, b) => a.tag.localeCompare(b.tag));
  const fatura = faturas.find((f) => f.id === p.faturaId || (f.pedidoId === p.id && f.status !== 'cancelada'));
  const souSolicitante = !!eu && p.solicitanteId === eu;
  const vez = vezDoPedido(p);
  const aberto = ['rascunho', 'em_cotacao', 'aguardando', 'recusado'].includes(p.status);
  const podeEditar = isTI && aberto;
  // Seção 15 (fluxo enxuto): quem cota registra a aprovação (com quem aprovou); o gestor de quem pediu pode aprovar ele mesmo
  const podeEnviar = (isTI || souSolicitante) && (p.status === 'rascunho' || p.status === 'recusado');
  const podeDevolver = isTI && ['em_cotacao', 'aguardando', 'aprovado'].includes(p.status) && !(p.status === 'aprovado' && !(ehCompras || isAdmin));
  const souGestor = !!eu && p.gestorId === eu && !souSolicitante;
  // Só Compras e o admin da T.I. registram a aprovação (o suporte não); só com o pedido já em cotação; quem pediu nunca
  const aprovaPelaEquipe = isAdmin || ehCompras;
  const podeRegistrar = ['em_cotacao', 'aguardando'].includes(p.status) && !souSolicitante && (aprovaPelaEquipe || souGestor);
  const podeComprar = p.status === 'aprovado' && (ehCompras || isAdmin);
  const podeReceber = p.status === 'comprado' && (ehTI || (ehCompras && p.tipoPedido === 'outros'));
  const podeCancelar = isTI ? ['rascunho', 'em_cotacao', 'aguardando', 'aprovado', 'recusado'].includes(p.status) : souSolicitante && ['rascunho', 'em_cotacao', 'aguardando'].includes(p.status);
  const valor = p.semValores ? undefined : valorDoPedido(p);
  const esperando = !podeRegistrar && !podeComprar && !podeReceber && !podeEnviar ? proximoPasso(p) : '';
  void vez;
  // Seção 21: cotação em leitura; os campos só aparecem em "Editar cotação"
  const podeCotar = isTI && aberto;
  const semOpcoes = p.cotacoes.length === 0;
  const fecharCotacao = () => {
    setEditandoCotacao(false);
    setPainelAlterado(false);
  };

  const agir = async (fn: () => Promise<string | null>) => {
    setOcupado(true);
    const r = await fn();
    setOcupado(false);
    setErro(r || '');
  };

  const cancelar = async () => {
    const motivo = await pedirTexto({ titulo: `Cancelar ${p.codigo}?`, mensagem: 'O pedido fica no histórico como cancelado. Não dá para desfazer: faça outro pedido se precisar.', rotulo: 'Motivo', minimo: 5, confirmar: 'Cancelar pedido', cancelar: 'Voltar', perigo: true });
    if (motivo !== null) await agir(() => mudarStatusPedido(p.id, 'cancelar', motivo));
  };
  const devolver = async () => {
    const aprovado = p.status === 'aprovado';
    const motivo = await pedirTexto({
      titulo: aprovado ? `Devolver ${p.codigo} para a cotação?` : `Devolver ${p.codigo} a quem pediu?`,
      mensagem: aprovado
        ? 'Ex.: a opção acabou, o preço mudou. O pedido volta para a cotação e precisa de nova aprovação.'
        : 'Ex.: já existe no estoque, não é de T.I., falta informação. Quem pediu vê o motivo e pode ajustar e reenviar.',
      rotulo: 'Motivo',
      minimo: 5,
      confirmar: 'Devolver',
      cancelar: 'Voltar',
    });
    if (motivo !== null) await agir(() => mudarStatusPedido(p.id, 'devolver', motivo));
  };
  const enviar = async () => {
    const destino = p.tipoPedido === 'outros' ? 'Compras cota e registra a aprovação.' : 'A T.I. cota e registra a aprovação com a liderança.';
    if (!(await confirmar({ titulo: `Enviar ${p.codigo} para cotação?`, mensagem: destino, confirmar: 'Enviar' }))) return;
    await agir(() => mudarStatusPedido(p.id, 'enviar'));
  };
  const aprovarComoGestor = async () => {
    if (!(await confirmar({ titulo: `Aprovar ${p.codigo}?`, mensagem: 'Fica registrado "Aprovado por você (pelo sistema)" e o pedido segue para Compras comprar.', confirmar: 'Aprovar' }))) return;
    await agir(() => registrarAprovacao(p.id, eu!, 'sistema'));
  };
  const fluxo = fluxoDoPedido(p);
  const passoAtual = fluxo.indexOf(p.status);

  return (
    <>
      <Janela
        titulo={`${p.codigo} · ${p.titulo}`}
        rotuloCaminho={p.codigo}
        subtitulo={`${ROTULO_STATUS_PEDIDO[p.status]}${proximoPasso(p) ? ` · próximo passo: ${proximoPasso(p)}` : ''}`}
        icone={<ShoppingCart className="ico" />}
        tamanho="g"
        onFechar={onClose}
        acoes={
          <>
            {podeEditar && (
              <button type="button" onClick={() => setEditando(true)} className="btn btn-sm btn-secundario">
                <Pencil /> Editar
              </button>
            )}
            {podeCancelar && (
              <button type="button" disabled={ocupado} onClick={cancelar} className="btn btn-sm btn-secundario">
                <Ban /> Cancelar pedido
              </button>
            )}
          </>
        }
        rodape={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            {esperando && <span className="mr-auto texto-aux">Aguardando: {esperando}.</span>}
            {podeDevolver && (
              <button type="button" disabled={ocupado} onClick={devolver} className="btn btn-secundario">
                <X /> Devolver
              </button>
            )}
            {podeEnviar && (
              <button type="button" disabled={ocupado} onClick={enviar} className="btn btn-primario">
                <Send /> {p.status === 'recusado' ? 'Reenviar para cotação' : 'Enviar para cotação'}
              </button>
            )}
            {podeRegistrar && aprovaPelaEquipe && (
              <button type="button" disabled={ocupado || painelAlterado} title={painelAlterado ? 'Salve a cotação antes' : undefined} onClick={() => setRegistrando(true)} className="btn btn-primario">
                <Check /> Registrar aprovação
              </button>
            )}
            {podeRegistrar && !aprovaPelaEquipe && souGestor && (
              <button type="button" disabled={ocupado} onClick={aprovarComoGestor} className="btn btn-primario">
                <Check /> Aprovar (sou o gestor)
              </button>
            )}            {podeComprar && (
              <button type="button" onClick={() => setComprando(true)} className="btn btn-primario">
                <ShoppingCart /> Registrar compra
              </button>
            )}
            {podeReceber && (
              <button type="button" onClick={() => setRecebendo(true)} className="btn btn-primario">
                <PackageCheck /> Registrar recebimento
              </button>
            )}
          </div>
        }
      >
        <div className="space-y-4">
          {erro && (
            <p role="alert" className="erro">
              {erro}
            </p>
          )}
          {/* Linha do tempo do fluxo */}
          <ol className="flex flex-wrap gap-2" aria-label="Etapas do pedido">
            {fluxo.map((s, i) => (
              <li key={s} className={`selo ${p.status === s ? SELO_STATUS_PEDIDO[s] : passoAtual > i ? 'selo-ok' : 'selo-neutro'}`}>
                {i + 1}. {ROTULO_STATUS_PEDIDO[s]}
              </li>
            ))}
            {(p.status === 'recusado' || p.status === 'cancelado') && <li className={`selo ${SELO_STATUS_PEDIDO[p.status]}`}>{ROTULO_STATUS_PEDIDO[p.status]}</li>}
          </ol>
          {p.motivo && (p.status === 'recusado' || p.status === 'cancelado') && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">
              <span className="font-semibold">{p.status === 'recusado' ? 'Motivo da recusa' : 'Motivo do cancelamento'}:</span> {p.motivo}
            </p>
          )}

          {/* Seção 50: quem pediu, valor, aprovação e prazo em cartões (mesmo padrão do topo do chamado) */}
          <GradeInfo>
            <CartaoInfo rotulo="Solicitante">
              {nome(p.solicitanteId, p.solicitanteNome)}
              <span className="block texto-aux font-normal">pedido em {formatDate(p.criadoEm.slice(0, 10))}</span>
            </CartaoInfo>
            {valor !== undefined && valor > 0 && (
              <CartaoInfo rotulo={p.valorFinal != null ? 'Valor final' : p.cotacoes.some((c) => c.vencedora) ? 'Valor' : 'Valor estimado'}>{brl(valor)}</CartaoInfo>
            )}
            {(p.aprovadorId || p.aprovadorNome) && (
              <CartaoInfo rotulo="Aprovado por">
                {nome(p.aprovadorId, p.aprovadorNome)}
                <span className="block texto-aux font-normal">
                  {[p.aprovacaoForma && ROTULO_FORMA_APROVACAO[p.aprovacaoForma], p.aprovadoEm && formatDate(p.aprovadoEm.slice(0, 10))].filter(Boolean).join(' · ')}
                  {p.aprovadoPor && p.aprovadoPor !== p.aprovadorId ? ` (registrado por ${nome(p.aprovadoPor)})` : ''}
                </span>
              </CartaoInfo>
            )}
            {p.colaboradorDestinoId && <CartaoInfo rotulo="Para quem">{nome(p.colaboradorDestinoId, p.destinoNome)}</CartaoInfo>}
            {p.necessarioEm && <CartaoInfo rotulo="Precisa até">{formatDate(p.necessarioEm)}</CartaoInfo>}
          </GradeInfo>
          {/* Seção 19: resumo compacto — finalidade em destaque, dados em linhas "rótulo valor", vazios escondidos */}
          <section className="cartao space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0 flex-1">
                <h3 className="secao-titulo">Resumo</h3>
                {p.justificativa && (
                  <p className="mt-1 break-words text-slate-900">
                    <span className="texto-aux">Para que serve:</span> {p.justificativa}
                  </p>
                )}
              </div>
            </div>
            <dl className="grade-dados border-t border-slate-100 pt-3">
              <DadoLinha rotulo="Tipo">{p.tipoPedido === 'outros' ? 'Outros (Compras cota)' : 'De T.I. (a T.I. cota)'}</DadoLinha>
              <DadoLinha rotulo="Categoria">{ROTULO_CATEGORIA[p.categoria]}</DadoLinha>
              <DadoLinha rotulo="Setor">{p.area || 'Sem setor'}</DadoLinha>
              <DadoLinha rotulo="Gestor">{p.gestorId ? nome(p.gestorId, p.gestorNome) : null}</DadoLinha>
              <DadoLinha rotulo="Admissão">
                {admissao ? (
                  <button type="button" className="link text-left" onClick={() => setSelectedTicketIdForDetail(admissao.id)}>
                    {admissao.codigo} · {admissao.onboarding?.nomeColaborador || admissao.titulo}
                  </button>
                ) : null}
              </DadoLinha>
            </dl>
          </section>

          {/* Seção 21: a cotação aparece em leitura (itens e opções); "Editar cotação" abre os campos */}
          {podeCotar && editandoCotacao ? (
            <PainelCotacao pedido={p} onAlterado={setPainelAlterado} onConcluir={fecharCotacao} />
          ) : (
          <section className="cartao overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
              <h3 className="secao-titulo">
                {podeCotar ? 'Cotação' : 'Itens'} (<span className="num">{p.itens.length}</span> {p.itens.length === 1 ? 'item' : 'itens'})
              </h3>
              {podeCotar && (
                <button type="button" onClick={() => setEditandoCotacao(true)} className={`btn btn-sm ${semOpcoes ? 'btn-primario' : 'btn-secundario'}`}>
                  <Pencil /> Editar cotação
                </button>
              )}
            </div>
            {podeCotar && semOpcoes && <p className="texto-aux px-4 pt-1">Nenhuma opção de compra ainda. Use "Editar cotação" para incluir.</p>}
            <table className="tabela tabela-cartoes mt-2">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Tipo</th>
                  <th className="num">Qtd.</th>
                  {!p.semValores && <th className="num">Unitário</th>}
                  {!p.semValores && <th className="num">Total</th>}
                </tr>
              </thead>
              <tbody>
                {p.itens.map((i) => (
                  <tr key={i.id}>
                    <td data-label="Item">
                      <span className="font-semibold text-slate-900">{i.descricao}</span>
                      {i.link && /^https?:\/\//i.test(i.link) && (
                        <a href={i.link} target="_blank" rel="noopener noreferrer" className="link ml-2 inline-flex items-center gap-0.5">
                          <ExternalLink className="ico-sm" aria-hidden="true" /> ver produto
                        </a>
                      )}
                      {i.valorReferencia != null && <span className="block text-slate-500">quem pediu viu {brl(i.valorReferencia)}</span>}
                      {opcoesDoItem(p, i.id).length > 0 && (
                        <ul className="mt-1 space-y-1" aria-label={`Opções de compra de ${i.descricao}`}>
                          {opcoesDoItem(p, i.id).map((o) => {
                            const forn = fornecedores.find((f) => f.id === o.fornecedorId);
                            const marcaModelo = [o.marca, o.modelo].filter(Boolean).join(' ');
                            return (
                              <li key={o.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                {o.vencedora && <span className="selo selo-ok">Recomendada</span>}
                                {forn && ehTI ? (
                                  <button type="button" onClick={() => abrirFicha({ tipo: 'fornecedor', id: forn.id })} className="link break-words text-left">
                                    {forn.nome}
                                  </button>
                                ) : (
                                  <span className="break-words font-semibold text-slate-900">{forn?.nome || o.loja || 'Opção'}</span>
                                )}
                                {marcaModelo && <span className="texto-aux">{marcaModelo}</span>}
                                {o.valor > 0 && (
                                  <span className="num text-slate-900">
                                    {brl(o.valor)}
                                    {p.semValores ? ' (o seu)' : ''}
                                  </span>
                                )}
                                {o.link && /^https?:\/\//i.test(o.link) && (
                                  <a href={o.link} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-0.5">
                                    <ExternalLink className="ico-sm" aria-hidden="true" /> ver na loja
                                  </a>
                                )}
                                {o.arquivoCaminho && !p.semValores && <AbrirArquivo caminho={o.arquivoCaminho} rotulo="Proposta" />}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {(i.marca || i.modelo || i.especificacao) && <span className="block text-slate-500">{[i.marca, i.modelo, i.especificacao].filter(Boolean).join(' · ')}</span>}
                    </td>
                    <td data-label="Tipo">{ROTULO_TIPO_ITEM[i.tipo]}</td>
                    <td data-label="Qtd." className="num">{i.quantidade}</td>
                    {!p.semValores && <td data-label="Unitário" className="num">{i.valorUnitario != null ? brl(i.valorUnitario) : '—'}</td>}
                    {!p.semValores && <td data-label="Total" className="num">{i.valorUnitario != null ? brl(i.valorUnitario * i.quantidade) : '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          )}

          {!p.semValores && p.cotacoes.some((c) => !c.itemId) && (
            <section className="cartao space-y-2 p-4">
              <h3 className="secao-titulo">Cotações do pedido inteiro ({p.cotacoes.filter((c) => !c.itemId).length})</h3>
              {p.cotacoes.length === 0 ? (
                <p className="texto-aux">Sem cotações{aberto && isTI ? ': use Editar para incluir até 3.' : '.'}</p>
              ) : (
                <ul className="space-y-2">
                  {p.cotacoes.filter((c) => !c.itemId).map((c) => (
                    <li key={c.id} className={`flex flex-wrap items-center gap-2 rounded-lg border p-3 ${c.vencedora ? 'border-emerald-300 bg-emerald-50/60' : 'border-slate-200'}`}>
                      <span className="font-semibold text-slate-900">{fornecedor(c.fornecedorId)}</span>
                      <span className="num">{brl(c.valor)}</span>
                      {c.prazoDias != null && <span className="text-slate-600">prazo {c.prazoDias} dia(s)</span>}
                      {c.validade && <span className="text-slate-600">válida até {formatDate(c.validade)}</span>}
                      {c.vencedora && <span className="selo selo-ok">Vencedora</span>}
                      {c.observacoes && <span className="basis-full text-slate-600">{c.observacoes}</span>}
                      {c.arquivoCaminho && <AbrirArquivo caminho={c.arquivoCaminho} rotulo="Proposta" />}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* Seção 21: sem orçamento para a categoria e área, o quadro não aparece */}
          {impacto && aberto && !impacto.semOrcamento && (
            <section className={`cartao space-y-2 p-4 ${impacto.pctDepois !== undefined && impacto.pctDepois > 1 ? 'border-red-300' : ''}`}>
              <h3 className="secao-titulo">
                Impacto no orçamento de {ano} · {ROTULO_CATEGORIA[p.categoria]}
                {p.area ? ` · ${p.area}` : ''}
              </h3>
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                  <Dado rotulo="Previsto no ano"><span className="num">{brl(impacto.previsto)}</span></Dado>
                  <Dado rotulo="Já realizado"><span className="num">{brl(impacto.realizado)}</span></Dado>
                  <Dado rotulo="Outros pedidos aprovados"><span className="num">{brl(impacto.comprometido)}</span></Dado>
                  <Dado rotulo="Este pedido"><span className="num">{brl(impacto.pedido)}</span></Dado>
                  <Dado rotulo="Saldo depois">
                    <span className={`font-mono ${impacto.saldoDepois < 0 ? 'text-red-700' : ''}`}>
                      {brl(impacto.saldoDepois)} ({Math.round((impacto.pctDepois || 0) * 100)}% usado)
                    </span>
                  </Dado>
                </dl>
            </section>
          )}

          {(p.status === 'comprado' || p.status === 'recebido') && !p.semValores && (
            <section className="cartao space-y-2 p-4">
              <h3 className="secao-titulo">Compra</h3>
              <dl className="grade-dados">
                <DadoLinha rotulo="Fornecedor">
                  {p.lojaCompra ? (
                    `${p.lojaCompra} (fora do cadastro)`
                  ) : ehTI && p.fornecedorId && fornecedores.some((f) => f.id === p.fornecedorId) ? (
                    <button type="button" onClick={() => abrirFicha({ tipo: 'fornecedor', id: p.fornecedorId as string })} className="link text-left">
                      {fornecedor(p.fornecedorId)}
                    </button>
                  ) : (
                    fornecedor(p.fornecedorId)
                  )}
                </DadoLinha>
                <DadoLinha rotulo="Nota fiscal">{p.numeroNf || null}</DadoLinha>
                <DadoLinha rotulo="Data da compra">{p.dataCompra ? <span className="num">{formatDate(p.dataCompra)}</span> : null}</DadoLinha>
                <DadoLinha rotulo="Pagamento">{p.formaPagamento ? ROTULO_FORMA_PAGAMENTO[p.formaPagamento] : null}</DadoLinha>
                <DadoLinha rotulo="Arquivo da NF">{p.nfArquivo ? <AbrirArquivo caminho={p.nfArquivo} rotulo="Abrir NF" /> : null}</DadoLinha>
                <DadoLinha rotulo="Fatura">
                  {fatura ? (
                    <>
                      <span className="num">{brl(fatura.valor)}</span> · vence <span className="num">{formatDate(fatura.vencimento)}</span> ·{' '}
                      {fatura.status === 'paga' ? 'paga' : fatura.status === 'cancelada' ? 'cancelada' : 'a pagar'}
                    </>
                  ) : null}
                </DadoLinha>
                <DadoLinha rotulo="Chave da NF-e" largo>
                  {p.nfChave ? <span className="font-mono break-all">{p.nfChave}</span> : null}
                </DadoLinha>
                <DadoLinha rotulo="Troca de fornecedor" largo>
                  {p.fornecedorTrocaMotivo || null}
                </DadoLinha>
              </dl>
            </section>
          )}

          {p.status === 'recebido' && (
            <section className="cartao space-y-2 p-4">
              <h3 className="secao-titulo">Recebimento {p.recebidoEm ? `em ${dataHora(p.recebidoEm)}` : ''}</h3>
              {ativosRecebidos.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {ativosRecebidos.map((a) => (
                    <li key={a.id}>
                      <button type="button" className="btn btn-sm btn-secundario" onClick={() => (ehTI ? abrirFicha({ tipo: 'ativo', id: a.id }) : undefined)} disabled={!ehTI}>
                        <span className="font-mono">{a.tag}</span> · {a.nome}
                        {ehTI && p.colaboradorDestinoId && a.status === 'disponivel' && <span className="selo selo-info ml-1">entregar a {nome(p.colaboradorDestinoId, p.destinoNome)}</span>}
                        {a.serialNumber.startsWith('A-PREENCHER') && ehTI && <span className="selo selo-atencao ml-1">série a preencher</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="texto-aux">Sem equipamentos (entrada no estoque, assentos ou serviço).</p>
              )}
            </section>
          )}

          <ConversaPedido pedido={p} />

          <section className="cartao space-y-2 p-4">
            <h3 className="secao-titulo">Histórico</h3>
            {p.eventos.length === 0 ? (
              <p className="texto-aux">Sem registros.</p>
            ) : (
              <ol className="space-y-2">
                {p.eventos.map((e, n) => (
                  <li key={n} className="text-slate-700">
                    <span className="text-slate-500">{dataHora(e.em)}</span> · <span className="">{nome(e.por, e.porNome)}</span> ·{' '}
                    {e.campo || (e.de && e.de === e.para) ? '' : e.de ? `${ROTULO_STATUS_PEDIDO[e.de]} → ` : 'Criado como '}
                    <span className="font-semibold">
                      {e.campo === 'item' ? 'Item alterado' : e.de === 'aguardando' && e.para === 'aguardando' ? 'Aprovação do gestor' : ROTULO_STATUS_PEDIDO[e.para]}
                    </span>
                    {e.motivo && <span className="text-slate-600"> — {e.motivo}</span>}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </Janela>
      {editando && <FormPedido inicial={p} somenteDados onClose={() => setEditando(false)} />}
      {comprando && <FormCompra pedido={p} onClose={() => setComprando(false)} />}
      {recebendo && <FormRecebimento pedido={p} onClose={() => setRecebendo(false)} />}
      {registrando && <FormAprovacao pedido={p} impacto={impacto} onClose={() => setRegistrando(false)} />}
    </>
  );
};

/** Comprado: NF, data, vencimento, forma de pagamento e valor pago por item → fatura */
const FormCompra: React.FC<{ pedido: PedidoCompra; onClose: () => void }> = ({ pedido: p, onClose }) => {
  const { fornecedores } = useApp();
  const { registrarCompra, anexarCotacao } = useCompras();
  const vencedora = p.cotacoes.find((c) => c.vencedora && !c.itemId);
  // Seção 14: fornecedores das opções escolhidas (por item)
  const sugeridos = [...new Set(p.cotacoes.filter((c) => c.vencedora && c.fornecedorId).map((c) => c.fornecedorId))];
  const [fornecedorId, setFornecedorId] = useState(p.fornecedorId || sugeridos[0] || '');
  const [numeroNf, setNumeroNf] = useState('');
  const [dataCompra, setDataCompra] = useState(hoje());
  const [vencimento, setVencimento] = useState('');
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento | ''>('');
  // Seção 13: NF (chave e arquivo) e motivo quando Compras escolhe outro fornecedor
  const [nfChave, setNfChave] = useState('');
  const [nfArquivo, setNfArquivo] = useState<string | undefined>();
  const [enviandoNf, setEnviandoNf] = useState(false);
  const [motivoTroca, setMotivoTroca] = useState('');
  // Seção 16: compra fora do cadastro e fora da lista de opções
  const [loja, setLoja] = useState('');
  const [linkCompra, setLinkCompra] = useState('');
  const trocou = sugeridos.length > 0 && !sugeridos.includes(fornecedorId);
  const anexarNf = async (arquivo?: File) => {
    if (!arquivo) return;
    setEnviandoNf(true);
    const r = await anexarCotacao(p.id, arquivo);
    setEnviandoNf(false);
    if (r.erro) setErro(`Não foi possível enviar a NF: ${r.erro}`);
    else setNfArquivo(r.caminho);
  };
  // Um item só e cotação vencedora: o unitário sai da cotação
  const [valores, setValores] = useState<Record<string, number | undefined>>(() =>
    Object.fromEntries(p.itens.map((i) => [i.id, p.itens.length === 1 && vencedora && !opcaoEscolhida(p, i.id) ? Math.round((vencedora.valor / i.quantidade) * 100) / 100 : i.valorUnitario]))
  );
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const total = p.itens.reduce((s, i) => s + i.quantidade * (valores[i.id] || 0), 0);

  // O erro fica no fim da janela: rola até ele
  const avisoErro = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (erro) avisoErro.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [erro]);

  const salvar = async () => {
    if (!fornecedorId && !loja.trim()) return setErro('Escolha o fornecedor do cadastro ou informe a loja.');
    if (!vencimento) return setErro('Informe o vencimento da fatura.');
    if (!(total > 0)) return setErro('Informe o valor pago de cada item.');
    if (trocou && motivoTroca.trim().length < 5) return setErro('Explique por que a compra foi feita em outro fornecedor.');
    const chave = nfChave.replace(/\D/g, '');
    if (chave && chave.length !== 44) return setErro('A chave da NF-e tem 44 dígitos.');
    const ok = await confirmar({
      titulo: `Registrar a compra de ${p.codigo}?`,
      mensagem: `Gera a fatura de ${brl(total)} em Contas a pagar (vence em ${formatDate(vencimento)}). Os valores do pedido ficam fixos. Não dá para desfazer pela tela: a fatura pode ser cancelada em Contas a pagar.`,
      confirmar: 'Registrar compra',
    });
    if (!ok) return;
    setSalvando(true);
    const r = await registrarCompra(p.id, {
      fornecedorId,
      loja: loja.trim() || undefined,
      link: linkCompra.trim() || undefined,
      numeroNf: numeroNf.trim() || undefined,
      dataCompra,
      vencimento,
      formaPagamento: formaPagamento || undefined,
      nfChave: nfChave.replace(/\D/g, '') || undefined,
      nfArquivo,
      motivoTroca: trocou ? motivoTroca.trim() : undefined,
      itens: p.itens.map((i) => ({ id: i.id, valorUnitario: valores[i.id] || 0 })),
    });
    setSalvando(false);
    if (r) setErro(r);
    else onClose();
  };

  return (
    <Janela
      titulo="Registrar compra"
      subtitulo={`${p.codigo} · ${p.titulo}`}
      tamanho="m"
      onFechar={onClose}
      rodape={
        <>
          <button type="button" onClick={onClose} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="button" disabled={salvando} onClick={salvar} className="btn btn-primario">
            {salvando ? 'Registrando…' : `Registrar compra (${brl(total)})`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="compra-forn" className="rotulo">Fornecedor do cadastro (ou a loja, abaixo) *</label>
            <select id="compra-forn" value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} className="campo">
              <option value="">Fora do cadastro (informe a loja)</option>
              {fornecedores.filter((f) => f.ativo || f.id === fornecedorId).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </div>
          {!fornecedorId && (
            <>
              <div>
                <label htmlFor="compra-loja" className="rotulo">Loja *</label>
                <input id="compra-loja" value={loja} onChange={(e) => setLoja(e.target.value)} placeholder="Ex.: Kabum" className="campo" />
              </div>
              <div>
                <label htmlFor="compra-link" className="rotulo">Link da compra (opcional)</label>
                <input id="compra-link" type="url" value={linkCompra} onChange={(e) => setLinkCompra(e.target.value)} placeholder="https://…" className="campo" />
              </div>
            </>
          )}
          {trocou && (
            <div className="sm:col-span-2">
              <label htmlFor="compra-motivo" className="rotulo">Por que outro fornecedor? (a T.I. sugeriu {sugeridos.map((s) => fornecedores.find((f) => f.id === s)?.nome).filter(Boolean).join(', ') || 'outro'})</label>
              <input id="compra-motivo" value={motivoTroca} onChange={(e) => setMotivoTroca(e.target.value)} placeholder="Ex.: preço menor, entrega no mesmo dia" className="campo" />
            </div>
          )}
          <div>
            <label htmlFor="compra-nf" className="rotulo">Número da NF</label>
            <input id="compra-nf" value={numeroNf} onChange={(e) => setNumeroNf(e.target.value)} className="campo" />
          </div>
          <div>
            <span className="rotulo">Arquivo da NF (PDF ou imagem)</span>
            {nfArquivo ? (
              <span className="inline-flex items-center gap-1">
                <AbrirArquivo caminho={nfArquivo} />
                <button type="button" onClick={() => setNfArquivo(undefined)} className="btn btn-sm btn-discreto">
                  Trocar
                </button>
              </span>
            ) : (
              <label className="btn btn-secundario cursor-pointer">
                {enviandoNf ? 'Enviando…' : 'Anexar NF'}
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="sr-only" onChange={(e) => anexarNf(e.target.files?.[0])} />
              </label>
            )}
            <p className="ajuda">Vai junto com a fatura em Contas a pagar.</p>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="compra-chave" className="rotulo">Chave de acesso da NF-e (44 dígitos)</label>
            <CampoMascara id="compra-chave" tipo="chave_nfe" value={nfChave} onChange={setNfChave} />
          </div>
          <div>
            <label htmlFor="compra-data" className="rotulo">Data da compra</label>
            <input id="compra-data" type="date" value={dataCompra} max={hoje()} onChange={(e) => setDataCompra(e.target.value)} className="campo" />
            <p className="ajuda">Vira a data de aquisição dos equipamentos e a competência da fatura.</p>
          </div>
          <div>
            <label htmlFor="compra-venc" className="rotulo">Vencimento da fatura *</label>
            <input id="compra-venc" type="date" value={vencimento} min={dataCompra} onChange={(e) => setVencimento(e.target.value)} className="campo" />
          </div>
          <div>
            <label htmlFor="compra-forma" className="rotulo">Forma de pagamento</label>
            <select id="compra-forma" value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value as FormaPagamento | '')} className="campo">
              <option value="">Não informada</option>
              {Object.entries(ROTULO_FORMA_PAGAMENTO).map(([k, r]) => (
                <option key={k} value={k}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="rotulo">Valor pago por unidade *</legend>
          {p.itens.map((i) => (
            <div key={i.id} className="grid grid-cols-[minmax(0,1fr)_10rem] items-center gap-2">
              <label htmlFor={`compra-val-${i.id}`} className="text-slate-700">
                {i.descricao} <span className="text-slate-500">× {i.quantidade}</span>
              </label>
              <CampoMoeda id={`compra-val-${i.id}`} className="campo campo-sm" valor={valores[i.id]} onMudar={(v) => setValores({ ...valores, [i.id]: v })} />
            </div>
          ))}
          <p className="text-right texto-aux">
            Total da fatura: <span className="num font-semibold text-slate-900">{brl(total)}</span>
            {vencedora && Math.abs(vencedora.valor - total) > 0.009 && <span className="block text-amber-800">Diferente da cotação vencedora ({brl(vencedora.valor)}).</span>}
          </p>
        </fieldset>
        {erro && (
          <p ref={avisoErro} role="alert" className="erro">
            {erro}
          </p>
        )}
      </div>
    </Janela>
  );
};

interface LinhaRecebimento {
  chave: string;
  itemId: string;
  categoria: AssetCategory;
  tipoEquipamento: string;
  tag: string;
  serial: string;
  marca: string;
  modelo: string;
  nome: string;
}

/** Campos de configuração conferidos por item: computador e celular completos; monitor só a tela */
const camposConfigDoItem = (categoria: AssetCategory, tipo: string) =>
  categoria === 'hardware' ? camposEspec(false) : ehSmartphone(categoria, tipo) ? camposEspec(true) : /monitor/i.test(tipo) ? camposEspec(false).filter((c) => c.chave === 'Tela') : [];

/**
 * Seção 36 · Recebido com conferência: cada unidade (patrimônio, série, marca, modelo e nome),
 * cada item (configuração, garantia, sistema e valor pago) e o pedido (NF, chave, data,
 * fornecedor e local), com alerta de nome divergente e resumo do que será gravado.
 */
const FormRecebimento: React.FC<{ pedido: PedidoCompra; onClose: () => void }> = ({ pedido: p, onClose }) => {
  const { assets, licenses, fornecedores } = useApp();
  const { receberPedido } = useCompras();
  const equipamentos = p.itens.filter((i) => i.tipo === 'equipamento');
  // Kit teclado + mouse: cada unidade vira duas peças, cada uma com seu patrimônio (tags seguidas)
  const totalUnidades = equipamentos.reduce((s, i) => s + patrimoniosDoItem(i), 0);
  const [linhas, setLinhas] = useState<LinhaRecebimento[]>(() => {
    // Achado 12: o patrimônio sugerido segue a série do tipo do item (monitor não leva a série dos notebooks)
    const existentes = assets.map((a) => ({ tag: a.tag, tipo: a.customFields?.tipoEquipamento || tipoDoNome(a.nome, a.categoria) }));
    return equipamentos.flatMap((i) => {
      const pecas = pecasDoItemPedido(i);
      const { tipo: tipoEquip, categoria } = tipoECategoriaDoItem(i);
      const geradas = proximasTagsDoTipo(existentes, i.quantidade * pecas.length, tipoEquip);
      existentes.push(...geradas.map((tag) => ({ tag, tipo: tipoEquip })));
      let n = 0;
      return Array.from({ length: i.quantidade }, (_, k) =>
        pecas.map((peca, j) => ({
          chave: `${i.id}-${k}-${j}`,
          itemId: i.id,
          categoria,
          tipoEquipamento: peca ? peca.split(' ')[0] : tipoEquip,
          tag: geradas[n++],
          serial: '',
          marca: i.marca || '',
          modelo: i.modelo || '',
          nome: peca || i.descricao,
        }))
      ).flat();
    });
  });
  // Nome editado à mão não é mais trocado; enquanto não, ele acompanha "tipo marca modelo" (sem aviso de divergência)
  const [nomeManual, setNomeManual] = useState<string[]>([]);
  const mudarLinha = (chave: string, campo: keyof LinhaRecebimento, valor: string) => {
    if (campo === 'nome') setNomeManual((s) => (s.includes(chave) ? s : [...s, chave]));
    setLinhas((ls) =>
      ls.map((x) => {
        if (x.chave !== chave) return x;
        const novo = { ...x, [campo]: valor };
        if ((campo === 'marca' || campo === 'modelo') && !nomeManual.includes(chave) && novo.marca.trim() && novo.modelo.trim())
          novo.nome = descricaoSugerida(novo.tipoEquipamento || tipoDoNome(novo.nome, novo.categoria), novo.marca, novo.modelo);
        return novo;
      })
    );
  };

  // Dados do pedido (uma vez só), vindos do registro da compra
  const [numeroNf, setNumeroNf] = useState(p.numeroNf || '');
  const [nfChave, setNfChave] = useState(p.nfChave || '');
  const [dataCompra, setDataCompra] = useState(p.dataCompra || hoje());
  const [fornecedor, setFornecedor] = useState(fornecedores.find((f) => f.id === p.fornecedorId)?.nome || p.lojaCompra || '');
  const [localizacao, setLocalizacao] = useState('Estoque de T.I.');

  // Por item: configuração, garantia (null = sugerida), sistema (null = sugerido) e valor pago por unidade
  const [config, setConfig] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(
      equipamentos.map((i) => {
        const lido = lerEspecItem(i.especificacao);
        const ce = tipoECategoriaDoItem(i);
        const campos = camposConfigDoItem(ce.categoria, ce.tipo || i.descricao);
        return [i.id, Object.fromEntries(campos.map((c) => [c.chave, lido[c.chave] || '']))];
      })
    )
  );
  const [garantiaManual, setGarantiaManual] = useState<Record<string, string>>({});
  const [soManual, setSoManual] = useState<Record<string, string>>({});
  const [valores, setValores] = useState<Record<string, number | undefined>>(() => Object.fromEntries(equipamentos.map((i) => [i.id, i.valorUnitario])));

  const [erro, setErro] = useState('');
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const outros = p.itens.filter((i) => i.tipo !== 'equipamento');
  // Seção 14: acessório sem item de estoque vira item novo (marcado por padrão)
  const [criarEstoque, setCriarEstoque] = useState<string[]>(() => outros.filter((i) => i.tipo === 'acessorio' && !i.estoqueItemId).map((i) => i.id));

  // Sugestões por item: garantia (ativo igual ou 12 meses) e sistema operacional (pela marca)
  const doItem = equipamentos.map((i) => {
    const ls = linhas.filter((l) => l.itemId === i.id);
    const primeira = ls[0];
    const ce = tipoECategoriaDoItem(i);
    const categoria: AssetCategory = ce.categoria;
    const tipo = ce.tipo || primeira?.tipoEquipamento || '';
    const igual = garantiaDeAtivoIgual(assets, primeira?.marca || '', primeira?.modelo || '');
    const garantiaSug = garantiaSugerida(dataCompra, igual?.meses ?? 12);
    const temSo = categoria === 'hardware' || ehSmartphone(categoria, tipo);
    const soSug = temSo ? soSugerido(categoria, tipo, primeira?.marca || '') : '';
    return {
      item: i,
      linhas: ls,
      categoria,
      tipo,
      igual,
      garantia: garantiaManual[i.id] ?? garantiaSug,
      garantiaEhSugerida: garantiaManual[i.id] === undefined,
      temSo,
      so: soManual[i.id] ?? soSug,
      campos: camposConfigDoItem(categoria, tipo || i.descricao),
      marcas: fabricantesDaCategoria(categoria, tipo || i.descricao),
    };
  });

  const serieObrigatoria = (l: LinhaRecebimento) => !serieOpcional(l.categoria, l.tipoEquipamento || p.itens.find((i) => i.id === l.itemId)?.descricao || '');
  const sugestaoNome = (l: LinhaRecebimento) => descricaoSugerida(l.tipoEquipamento || tipoDoNome(l.nome, l.categoria), l.marca, l.modelo);
  const divergentes = linhas.filter((l) => nomeDivergente(l.nome, l.marca, l.modelo));
  const faltando = (l: LinhaRecebimento, campo: 'tag' | 'serial' | 'marca' | 'modelo' | 'nome') =>
    tentou && !l[campo].trim() && (campo !== 'serial' || serieObrigatoria(l));
  const classeCampo = (falta: boolean) => `campo campo-sm${falta ? ' border-red-400' : ''}`;

  const efeitos = [
    ...(totalUnidades ? [`Cria ${totalUnidades} equipamento(s) disponível(is) em "${localizacao}", com NF, fornecedor, valor, garantia e configuração conferidos`] : []),
    ...outros.map((i) =>
      i.tipo === 'acessorio'
        ? i.estoqueItemId
          ? `Entrada de ${i.quantidade} em "${i.descricao}" no estoque`
          : criarEstoque.includes(i.id)
            ? `Cria "${i.descricao}"${i.marca ? ` (${[i.marca, i.modelo].filter(Boolean).join(' ')})` : ''} no estoque com ${i.quantidade} unidade(s)`
            : `"${i.descricao}": sem item de estoque ligado (nada muda no estoque)`
        : i.tipo === 'licenca'
          ? i.licencaId
            ? `+${i.quantidade} assento(s) em ${licenses.find((l) => l.id === i.licencaId)?.nome || i.descricao}`
            : `"${i.descricao}": licença nova — cadastre em Softwares e licenças`
          : `"${i.descricao}": serviço (nada entra no inventário)`
    ),
  ];

  const salvar = async () => {
    setTentou(true);
    if (linhas.some((l) => !l.tag.trim())) return setErro('Informe o patrimônio de cada equipamento.');
    if (linhas.some((l) => !l.marca.trim() || !l.modelo.trim() || !l.nome.trim())) return setErro('Informe marca, modelo e nome de cada equipamento.');
    const semSerie = linhas.find((l) => serieObrigatoria(l) && !l.serial.trim());
    if (semSerie) return setErro(`Informe o número de série de "${semSerie.nome}" (${semSerie.tag}). Só mouse, teclado, fone e webcam podem ficar sem série.`);
    const chave = nfChave.replace(/\D/g, '');
    if (chave && chave.length !== 44) return setErro('A chave da NF-e tem 44 dígitos.');
    if (totalUnidades && !dataCompra) return setErro('Informe a data da compra.');
    const garantiaAntes = doItem.find((d) => d.garantia && d.garantia < dataCompra);
    if (garantiaAntes) return setErro(`A garantia de "${garantiaAntes.item.descricao}" termina antes da data da compra.`);
    const ok = await confirmar({
      titulo: `Registrar o recebimento de ${p.codigo}?`,
      mensagem: `${efeitos.join('.\n')}.${divergentes.length ? `\n\n${divergentes.length} equipamento(s) com nome diferente da marca e do modelo.` : ''}${totalUnidades && !numeroNf.trim() ? '\n\nSem número da NF: os equipamentos entram sem nota.' : ''}\n\nNão dá para desfazer pela tela: ajuste o cadastro, o estoque ou a licença se algo vier errado.`,
      confirmar: 'Registrar recebimento',
    });
    if (!ok) return;
    setSalvando(true);
    const porItem = Object.fromEntries(doItem.map((d) => [d.item.id, d]));
    const r = await receberPedido(p.id, {
      localizacao: localizacao.trim(),
      numeroNf: numeroNf.trim() || undefined,
      nfChave: chave || undefined,
      dataCompra: dataCompra || undefined,
      fornecedor: fornecedor.trim() || undefined,
      ativos: linhas.map((l) => {
        const d = porItem[l.itemId];
        return {
          itemId: l.itemId,
          tag: l.tag.trim(),
          serial: l.serial.trim(),
          marca: l.marca.trim(),
          modelo: l.modelo.trim(),
          nome: l.nome.trim(),
          tipoEquipamento: l.tipoEquipamento,
          customFields: customFieldsDaConfig(config[l.itemId] || {}),
          dataGarantia: d?.garantia || undefined,
          sistemaOperacional: d?.temSo ? d.so.trim() || undefined : undefined,
          valorCompra: valores[l.itemId],
        };
      }),
      criarEstoque,
    });
    setSalvando(false);
    if (r) setErro(r);
    else onClose();
  };

  return (
    <Janela
      titulo="Registrar recebimento"
      subtitulo={`${p.codigo} · ${p.titulo}`}
      tamanho={totalUnidades ? 'g' : 'm'}
      onFechar={onClose}
      rodape={
        <>
          <button type="button" onClick={onClose} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="button" disabled={salvando} onClick={salvar} className="btn btn-primario">
            {salvando ? 'Registrando…' : 'Registrar recebimento'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {totalUnidades > 0 && (
          <>
            <section className="cartao space-y-3 p-4">
              <h3 className="secao-titulo">Dados da compra</h3>
              <p className="ajuda">Vindos do registro da compra. Corrija aqui o que estiver diferente da nota: vale para todos os equipamentos do pedido.</p>
              {!numeroNf.trim() && (
                <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-900">
                  Falta o número da NF. Confira a nota que veio com a entrega e informe aqui; sem ela os equipamentos entram sem nota fiscal.
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor="rec-nf" className="rotulo">Número da NF</label>
                  <input id="rec-nf" value={numeroNf} onChange={(e) => setNumeroNf(e.target.value)} className={`campo${!numeroNf.trim() ? ' border-amber-400' : ''}`} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="rec-chave" className="rotulo">Chave de acesso da NF-e (44 dígitos)</label>
                  <CampoMascara id="rec-chave" tipo="chave_nfe" value={nfChave} onChange={setNfChave} />
                </div>
                <div>
                  <label htmlFor="rec-data" className="rotulo">Data da compra</label>
                  <input id="rec-data" type="date" value={dataCompra} max={hoje()} onChange={(e) => setDataCompra(e.target.value)} className="campo" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="rec-forn" className="rotulo">Fornecedor</label>
                  <input id="rec-forn" list="rec-forn-lista" value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} className="campo" />
                  <datalist id="rec-forn-lista">
                    {fornecedores.filter((f) => f.ativo).map((f) => (
                      <option key={f.id} value={f.nome} />
                    ))}
                  </datalist>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="rec-local" className="rotulo">Onde ficam</label>
                  <input id="rec-local" value={localizacao} onChange={(e) => setLocalizacao(e.target.value)} className="campo" />
                </div>
              </div>
            </section>

            {doItem.map((d) => (
              <section key={d.item.id} className="cartao space-y-3 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="secao-titulo">
                    {d.item.descricao} <span className="font-normal text-slate-500">× {d.item.quantidade}</span>
                  </h3>
                  {d.item.especificacao && <span className="texto-aux">Pedido: {d.item.especificacao}</span>}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {d.campos.map((c) => (
                    <div key={c.chave}>
                      <label htmlFor={`rec-cfg-${d.item.id}-${c.chave}`} className="rotulo">{c.chave}</label>
                      <input
                        id={`rec-cfg-${d.item.id}-${c.chave}`}
                        list={`rec-cfg-lista-${c.chave}`}
                        value={config[d.item.id]?.[c.chave] || ''}
                        placeholder={`Ex.: ${c.exemplo}`}
                        onChange={(e) => setConfig({ ...config, [d.item.id]: { ...config[d.item.id], [c.chave]: e.target.value } })}
                        className="campo"
                      />
                    </div>
                  ))}
                  <div>
                    <label htmlFor={`rec-gar-${d.item.id}`} className="rotulo">Garantia até</label>
                    <input
                      id={`rec-gar-${d.item.id}`}
                      type="date"
                      value={d.garantia}
                      min={dataCompra}
                      onChange={(e) => setGarantiaManual({ ...garantiaManual, [d.item.id]: e.target.value })}
                      className="campo"
                    />
                    {d.garantiaEhSugerida && d.garantia && (
                      <p className="ajuda">{d.igual ? `Igual ao ${d.igual.tag}: compra + ${d.igual.meses} meses.` : 'Sugerida: compra + 12 meses.'}</p>
                    )}
                  </div>
                  {d.temSo && (
                    <div>
                      <label htmlFor={`rec-so-${d.item.id}`} className="rotulo">Sistema operacional</label>
                      <input id={`rec-so-${d.item.id}`} list="rec-so-lista" value={d.so} onChange={(e) => setSoManual({ ...soManual, [d.item.id]: e.target.value })} className="campo" />
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem] sm:items-center">
                  <label htmlFor={`rec-val-${d.item.id}`} className="text-slate-700">
                    Valor pago por unidade
                  </label>
                  <CampoMoeda id={`rec-val-${d.item.id}`} className="campo campo-sm" valor={valores[d.item.id]} onMudar={(v) => setValores({ ...valores, [d.item.id]: v })} />
                </div>
                <datalist id={`rec-marcas-${d.item.id}`}>
                  {d.marcas.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
                <fieldset className="space-y-2">
                  <legend className="rotulo">Cada unidade</legend>
                  {d.linhas.map((l) => {
                    const divergente = nomeDivergente(l.nome, l.marca, l.modelo);
                    const sugestao = sugestaoNome(l);
                    const obrigatoria = serieObrigatoria(l);
                    return (
                      <div key={l.chave} className={`space-y-2 rounded-lg border p-2 ${divergente ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[8rem_10rem_8rem_9rem_minmax(0,1fr)] lg:items-end">
                          <div>
                            <label htmlFor={`rec-tag-${l.chave}`} className="texto-aux">Patrimônio</label>
                            <input id={`rec-tag-${l.chave}`} value={l.tag} aria-invalid={faltando(l, 'tag')} onChange={(e) => mudarLinha(l.chave, 'tag', e.target.value)} className={`${classeCampo(faltando(l, 'tag'))} font-mono`} />
                          </div>
                          <div>
                            <label htmlFor={`rec-serie-${l.chave}`} className="texto-aux">
                              {obrigatoria ? 'Número de série' : 'Número de série (opcional)'}
                            </label>
                            <input id={`rec-serie-${l.chave}`} value={l.serial} aria-invalid={faltando(l, 'serial')} onChange={(e) => mudarLinha(l.chave, 'serial', e.target.value)} className={`${classeCampo(faltando(l, 'serial'))} font-mono`} />
                          </div>
                          <div>
                            <label htmlFor={`rec-marca-${l.chave}`} className="texto-aux">Marca</label>
                            <input id={`rec-marca-${l.chave}`} list={`rec-marcas-${d.item.id}`} value={l.marca} aria-invalid={faltando(l, 'marca')} onChange={(e) => mudarLinha(l.chave, 'marca', e.target.value)} className={classeCampo(faltando(l, 'marca'))} />
                          </div>
                          <div>
                            <label htmlFor={`rec-modelo-${l.chave}`} className="texto-aux">Modelo</label>
                            <input id={`rec-modelo-${l.chave}`} value={l.modelo} aria-invalid={faltando(l, 'modelo')} onChange={(e) => mudarLinha(l.chave, 'modelo', e.target.value)} className={classeCampo(faltando(l, 'modelo'))} />
                          </div>
                          <div>
                            <label htmlFor={`rec-nome-${l.chave}`} className="texto-aux">Nome</label>
                            <input id={`rec-nome-${l.chave}`} value={l.nome} aria-invalid={faltando(l, 'nome') || divergente} onChange={(e) => mudarLinha(l.chave, 'nome', e.target.value)} className={classeCampo(faltando(l, 'nome'))} />
                          </div>
                        </div>
                        {divergente && (
                          <p role="status" className="flex flex-wrap items-center gap-2 text-amber-900">
                            <span>
                              O nome não bate com {l.marca} {l.modelo}. Sugestão: <span className="font-semibold">{sugestao}</span>.
                            </span>
                            <button type="button" onClick={() => mudarLinha(l.chave, 'nome', sugestao)} className="btn btn-sm btn-secundario">
                              Usar a sugestão
                            </button>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </fieldset>
              </section>
            ))}
            {[...new Set(doItem.flatMap((d) => d.campos.map((c) => c.chave)))].map((chave) => (
              <datalist key={chave} id={`rec-cfg-lista-${chave}`}>
                {[...new Set(doItem.flatMap((d) => d.campos.filter((c) => c.chave === chave).flatMap((c) => c.sugestoes)))].map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            ))}
            <datalist id="rec-so-lista">
              {SISTEMAS_OPERACIONAIS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </>
        )}
        {outros.some((i) => i.tipo === 'acessorio' && !i.estoqueItemId) && (
          <fieldset className="space-y-1">
            <legend className="rotulo">Acessórios que ainda não estão no estoque</legend>
            {outros
              .filter((i) => i.tipo === 'acessorio' && !i.estoqueItemId)
              .map((i) => (
                <label key={i.id} className="flex items-center gap-2 text-slate-700">
                  <input type="checkbox" checked={criarEstoque.includes(i.id)} onChange={(e) => setCriarEstoque(e.target.checked ? [...criarEstoque, i.id] : criarEstoque.filter((x) => x !== i.id))} />
                  Criar &quot;{i.descricao}&quot; no estoque ({[i.marca, i.modelo].filter(Boolean).join(' ') || 'sem marca'}, {i.quantidade} un.)
                </label>
              ))}
          </fieldset>
        )}
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700">
          {totalUnidades > 0 && (
            <div className="space-y-2">
              <p className="font-semibold text-slate-900">O que será gravado</p>
              <p>
                NF <span className="font-semibold">{numeroNf.trim() || 'sem número'}</span>
                {nfChave.replace(/\D/g, '') && ' · com chave da NF-e'} · compra em {formatDate(dataCompra)} · {fornecedor.trim() || 'fornecedor não informado'} · em
                &quot;{localizacao.trim() || 'Estoque de T.I.'}&quot;
              </p>
              <ul className="space-y-1.5">
                {doItem.flatMap((d) =>
                  [...new Set(d.linhas.map((l) => l.nome.trim()))].map((nome) => {
                    const ls = d.linhas.filter((l) => l.nome.trim() === nome);
                    const cfg = Object.values(config[d.item.id] || {}).filter((v) => v.trim()).join(' · ');
                    return (
                      <li key={`${d.item.id}-${nome}`} className={ls.some((l) => nomeDivergente(l.nome, l.marca, l.modelo)) ? 'text-amber-900' : ''}>
                        <span className="font-semibold text-slate-900">{nome || 'Sem nome'}</span> · {ls.length} un. ·{' '}
                        <span className="font-mono">{ls.map((l) => l.tag.trim() || 'sem patrimônio').join(', ')}</span> · garantia até{' '}
                        {d.garantia ? formatDate(d.garantia) : 'não informada'}
                        {valores[d.item.id] ? ` · ${brl(valores[d.item.id] || 0)} cada` : ''}
                        {cfg && <span className="block text-slate-600">{cfg}{d.temSo && d.so.trim() ? ` · ${d.so.trim()}` : ''}</span>}
                        {!cfg && d.temSo && d.so.trim() && <span className="block text-slate-600">{d.so.trim()}</span>}
                      </li>
                    );
                  })
                )}
              </ul>
              {divergentes.length > 0 && (
                <p className="text-amber-900">
                  {divergentes.length} equipamento(s) com nome diferente da marca e do modelo (destacados acima).
                </p>
              )}
            </div>
          )}
          <div>
            <p className="font-semibold text-slate-900">O que acontece ao confirmar</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {efeitos.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        </div>
        {erro && (
          <p role="alert" className="erro">
            {erro}
          </p>
        )}
      </div>
    </Janela>
  );
};

/** Seção 15: registrar a aprovação — quem aprovou (nunca quem pediu), como e quando */
const FormAprovacao: React.FC<{ pedido: PedidoCompra; impacto: ReturnType<typeof impactoNoOrcamento> | null; onClose: () => void }> = ({ pedido: p, impacto, onClose }) => {
  const { pessoasAprovacao, registrarAprovacao } = useCompras();
  const [aprovador, setAprovador] = useState(p.gestorId && p.gestorId !== p.solicitanteId ? p.gestorId : '');
  const [forma, setForma] = useState<FormaAprovacao>('pessoalmente');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    setSalvando(true);
    const r = await registrarAprovacao(p.id, aprovador, forma, obs);
    setSalvando(false);
    if (r) setErro(r);
    else onClose();
  };
  return (
    <Janela
      titulo="Registrar aprovação"
      subtitulo={`${p.codigo} · ${p.titulo}`}
      tamanho="p"
      onFechar={onClose}
      rodape={
        <>
          <button type="button" onClick={onClose} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="button" disabled={salvando || !aprovador} onClick={salvar} className="btn btn-primario">
            {salvando ? 'Registrando…' : 'Aprovado: seguir para compra'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label htmlFor="aprov-quem" className="rotulo">Aprovado por</label>
          <select id="aprov-quem" value={aprovador} onChange={(e) => setAprovador(e.target.value)} className="campo">
            <option value="">Escolha…</option>
            {pessoasAprovacao
              .filter((x) => x.id !== p.solicitanteId)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                  {x.id === p.gestorId ? ' (gestor de quem pediu)' : x.cargo ? ` · ${x.cargo}` : ''}
                </option>
              ))}
          </select>
          <p className="ajuda">Quem pediu não pode aprovar o próprio pedido.</p>
        </div>
        <div>
          <label htmlFor="aprov-forma" className="rotulo">Como foi a aprovação</label>
          <select id="aprov-forma" value={forma} onChange={(e) => setForma(e.target.value as FormaAprovacao)} className="campo">
            {(Object.keys(ROTULO_FORMA_APROVACAO) as FormaAprovacao[]).map((f) => (
              <option key={f} value={f}>
                {ROTULO_FORMA_APROVACAO[f]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="aprov-obs" className="rotulo">Observação (opcional)</label>
          <input id="aprov-obs" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: conversado na reunião de segunda" className="campo" />
        </div>
        {impacto && (
          <p className={` ${impacto.saldoDepois < 0 ? 'text-red-700' : 'text-slate-600'}`}>
            {impacto.semOrcamento
              ? 'Não há orçamento para esta categoria e setor no ano. Isso não bloqueia a aprovação: o gasto fica registrado sem linha de orçamento. O administrador da T.I. cadastra o orçamento.'
              : `Orçamento depois deste pedido: sobram ${brl(impacto.saldoDepois)} (${Math.round((impacto.pctDepois || 0) * 100)}% usado)${impacto.saldoDepois < 0 ? '. Não bloqueia a aprovação, só avisa que passa do orçamento' : ''}.`}
          </p>
        )}
        {erro && (
          <p role="alert" className="erro">
            {erro}
          </p>
        )}
      </div>
    </Janela>
  );
};
