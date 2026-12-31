/**
 * Ficha do pedido de compra (modelo B, revisão 04/12): faixa "Sua vez / Aguardando" com a ação,
 * cartões no topo, conteúdo à esquerda e etapas (com histórico) ao lado.
 * Fluxo: rascunho → em cotação → aprovado → comprado → recebido (devolvido e cancelado no caminho).
 * Quem pediu vê sem valores; o gestor de quem pediu vê os valores para aprovar.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { custoDosItens, dividirEmPecas } from '../../utils/custoCompra.ts';
import { Ban, Check, ExternalLink, PackageCheck, Paperclip, Pencil, Printer, Send, ShoppingCart, Undo2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import { useOrcamentoAtual } from '../gestao/useGestao.ts';
import type { AssetCategory, CobrancaLicenca, FormaAprovacao, FormaPagamento, PedidoCompra, StatusPedido } from '../../types/index.ts';
import {
  ROTULO_COBRANCA,
  custoRecorrente,
  dadosLicencaDoItem,
  licencaDepois,
  renovacaoSugerida,
  fatorDoItem,
  rotuloValorLicenca,
  sufixoCobranca,
  totalDoItem,
  totalCompradoDoItem,
  totalFechadoDaLicenca,
  valorFechado,
  type DadosLicencaItem,
} from '../../utils/licencaPedido.ts';
import { ROTULO_CATEGORIA, ROTULO_FORMA_PAGAMENTO, brl } from '../../utils/financeiro.ts';
import {
  ROTULO_FORMA_APROVACAO,
  opcaoEscolhida,
  opcoesDoItem,
  ETAPAS_PEDIDO,
  ROTULO_ETAPA_PEDIDO,
  etapaAtualDoPedido,
  indiceEtapa,
  minhaVez,
  acaoPrimariaPedido,
  descricaoVezPedido,
  vezDoPedido,
  cotacaoPronta,
  unitarioDoItem,
  ROTULO_STATUS_PEDIDO,
  rotuloStatusPedido,
  ROTULO_TIPO_ITEM,
  impactoNoOrcamento,
  proximoPasso,
  quemEhAvisado,
  totalDaCompra,
  valorDoPedido,
  podeRegistrarAprovacao,
  nomeDaOpcao,
  sugestaoDaCompra,
  cotacaoConcluidaEm,
  CAMINHO_GASTOS,
  dadosConferidosRecebimento,
} from '../../utils/compras.ts';
import { padraoValido, proximasTagsDoTipo, tagsPeloPadrao } from '../../utils/patrimonio.ts';
import {
  camposEspec,
  customFieldsDaConfig,
  descricaoSugerida,
  garantiaDeAtivoIgual,
  lerEspecItem,
  nomeDivergente,
  patrimoniosDoItem,
  pecasDoItemPedido,
  rotuloTipoDoItem,
  tipoDoNome,
  tipoEquipDoItem,
  tipoECategoriaDaDescricao,
} from '../../utils/itemPedido.ts';
import { SISTEMAS_OPERACIONAIS, ehSmartphone, fabricantesDaCategoria, garantiaSugerida, serieOpcional, soSugerido } from '../../utils/especificacoes.ts';
import { normalizarCategoria } from '../../utils/categoriasAtivo.ts';
import { formatChaveNFe, formatDate, plural } from '../../utils/formatters.ts';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { DadoLinha, Janela } from '../ui/Janela.tsx';
import { CartaoInfo, GradeInfo } from '../ui/CartaoInfo.tsx';
import { CampoMoeda, CampoSugestoes } from '../ui/Campos.tsx';
import { confirmar, pedirTexto } from '../ui/dialogo.tsx';
import { AbrirArquivo } from '../comum/AbrirArquivo.tsx';
import { FormPedido } from './FormPedido.tsx';
import { PainelCotacao } from './PainelCotacao.tsx';
import { CampoPreco } from './CampoPreco.tsx';
import { localParecido } from '../../utils/locais.ts';
import { ConversaPedido } from './ConversaPedido.tsx';
import { tabelaPedido } from './imprimirPedido.ts';
import { imprimirTabela } from '../../utils/imprimirTabela.ts';
import { CampoMascara } from '../ui/Campos.tsx';

/**
 * Tipo e categoria do equipamento recebido: o item de pedido costuma vir como "hardware" mesmo sendo
 * monitor ou periférico, então vale o que a descrição diz ("Monitor 24…" → Monitor, periférico:
 * sem sistema operacional e com a série de patrimônio dos monitores).
 */
function tipoECategoriaDoItem(i: Parameters<typeof tipoEquipDoItem>[0]): { tipo: string; categoria: AssetCategory } {
  const declarado = tipoEquipDoItem(i);
  if (declarado) return { tipo: declarado, categoria: normalizarCategoria(i.categoriaAtivo || 'hardware') };
  const achado = tipoECategoriaDaDescricao(i.descricao || '');
  return achado ?? { tipo: '', categoria: normalizarCategoria(i.categoriaAtivo || 'hardware') };
}

/** Opção escolhida do item ou, se houver só uma, essa */
const opcaoDoItem = (p: PedidoCompra, itemId: string) => opcaoEscolhida(p, itemId) || (opcoesDoItem(p, itemId).length === 1 ? opcoesDoItem(p, itemId)[0] : undefined);

const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dataHora = (iso?: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

/** A3-06: de Comprado só se volta desfazendo a compra */
const compraDesfeita = (e: PedidoCompra['eventos'][number]) => e.de === 'comprado' && (e.para === 'aprovado' || e.para === 'cancelado');

export const FichaPedido: React.FC<{ pedidoId: string; onClose: () => void }> = ({ pedidoId, onClose }) => {
  const { currentRole, currentUser, employees, fornecedores, assets, licenses, tickets, faturas, abrirFicha, setSelectedTicketIdForDetail, settings } = useApp();
  const { pedidos, mudarStatusPedido, equipeCompras, registrarAprovacao, recarregarCompras, enviarMensagem } = useCompras();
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
  const [editandoPedido, setEditandoPedido] = useState(false);
  const [corrigindoNf, setCorrigindoNf] = useState(false);
  const [comprando, setComprando] = useState(false);
  const [recebendo, setRecebendo] = useState(false);
  const [desfazendo, setDesfazendo] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [painelAlterado, setPainelAlterado] = useState(false);
  const [editandoCotacao, setEditandoCotacao] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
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
  const aberto = ['rascunho', 'em_cotacao', 'aguardando', 'recusado'].includes(p.status);
  // Revisão 04/12: quem cota é a equipe do tipo do pedido (T.I.; no "Outros", Compras); o admin da T.I. pode tudo
  const equipeDoTipo = isAdmin || (p.tipoPedido === 'outros' ? ehCompras : ehTI);
  const podeEditar = equipeDoTipo && aberto;
  const podeCotar = equipeDoTipo && aberto;
  // Achado 22/12: na aprovação, o aprovador elegível (gestor de quem pediu, Compras ou admin) também
  // devolve para ajuste e recusa; "Devolver" não aparece no pedido já devolvido para ajuste nem
  // enquanto a cotação está aberta na tela (ali ele não cabe)
  const aprovadorDaVez = podeRegistrarAprovacao(p, currentRole, eu);
  const gestorDaVez = aprovadorDaVez && !!eu && p.gestorId === eu && !isAdmin && !ehCompras;
  const podeDevolver =
    !p.cotacaoReaberta &&
    !editandoCotacao &&
    ((['em_cotacao', 'aguardando', 'aprovado'].includes(p.status) && (equipeDoTipo || ehCompras || isAdmin) && !(p.status === 'aprovado' && !(ehCompras || isAdmin))) || gestorDaVez);
  const podeRecusar = aprovadorDaVez;
  // Achado 23: quem pediu edita enquanto ninguém cotou (o banco decide: editavelSolicitante)
  const podeEditarComoSolicitante = souSolicitante && !equipeDoTipo && !!p.editavelSolicitante;
  // Ação primária e vez derivadas da fonte única (utils/compras.ts): aprovador elegível
  // registra/aprova, quem pediu e cota edita a cotação, quem pediu sem cotar só acompanha
  const acaoPrimaria = acaoPrimariaPedido(p, currentRole, eu);
  const vezAtual = vezDoPedido(p);
  const podeCancelar = isTI ? ['rascunho', 'em_cotacao', 'aguardando', 'aprovado', 'recusado'].includes(p.status) : souSolicitante && ['rascunho', 'em_cotacao', 'aguardando', 'recusado'].includes(p.status);
  const valor = p.semValores ? undefined : valorDoPedido(p);
  const vez = minhaVez(p, currentRole, eu);
  const passo = proximoPasso(p, eu);
  const semOpcoes = p.cotacoes.length === 0;
  const algumaEscolhida = p.cotacoes.some((c) => c.vencedora) || p.valorFinal != null;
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
    // Já devolvido para ajuste continua ajuste ao devolver de novo (cotacaoPronta é false nele)
    const paraAjuste = aprovado || cotacaoPronta(p) || !!p.cotacaoReaberta;
    const motivo = await pedirTexto({
      titulo: paraAjuste ? `Devolver ${p.codigo} para ajuste da cotação?` : `Devolver ${p.codigo} a quem pediu?`,
      mensagem: paraAjuste
        ? 'Ex.: a opção acabou, o preço mudou, falta uma opção melhor. O pedido volta para a T.I. ajustar itens e opções e precisa de nova aprovação.'
        : 'Ex.: já existe no estoque, falta informação. Quem pediu vê o motivo, responde e reenvia (ou cancela).',
      rotulo: 'Motivo',
      minimo: 5,
      confirmar: 'Devolver',
      cancelar: 'Voltar',
    });
    if (motivo !== null) await agir(() => mudarStatusPedido(p.id, 'devolver', motivo));
  };
  // Achado 22/12 (2/41): recusar na aprovação encerra o pedido com o motivo (quem pediu vê)
  const recusar = async () => {
    const motivo = await pedirTexto({
      titulo: `Recusar ${p.codigo}?`,
      mensagem: 'O pedido é encerrado como recusado e quem pediu vê o motivo. Se só precisa de ajuste (outra opção, outro preço), use "Devolver para ajuste".',
      rotulo: 'Motivo da recusa',
      minimo: 5,
      confirmar: 'Recusar pedido',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (motivo !== null) await agir(() => mudarStatusPedido(p.id, 'recusar', motivo));
  };
  const enviar = async () => {
    if (p.status === 'recusado') {
      // Devolvido: a resposta vai para a conversa e o pedido volta para a cotação
      const resposta = await pedirTexto({
        titulo: `Responder e reenviar ${p.codigo}`,
        mensagem: `Motivo da devolução: ${p.motivo || '—'}. Responda o que foi pedido; a resposta fica na conversa do pedido.`,
        rotulo: 'Sua resposta',
        minimo: 5,
        confirmar: 'Reenviar',
        cancelar: 'Voltar',
      });
      if (resposta === null) return;
      await agir(async () => (await enviarMensagem(p.id, resposta, false)) || mudarStatusPedido(p.id, 'enviar'));
      return;
    }
    const destino = p.tipoPedido === 'outros' ? 'Compras inclui as opções de compra e registra a aprovação.' : 'A T.I. inclui as opções de compra e a aprovação é registrada em seguida.';
    if (!(await confirmar({ titulo: `Enviar ${p.codigo} para cotação?`, mensagem: destino, confirmar: 'Enviar' }))) return;
    await agir(() => mudarStatusPedido(p.id, 'enviar'));
  };
  const aprovarComoGestor = async () => {
    // 23/12: licença mostra o período (o valor se repete por mês ou por ano)
    const lics = p.itens.filter((i) => i.tipo === 'licenca' && i.licencaCobranca && i.licencaCobranca !== 'unico');
    const periodo = lics.length && lics.length === p.itens.length && new Set(lics.map((i) => i.licencaCobranca)).size === 1 ? sufixoCobranca(lics[0].licencaCobranca) : '';
    const recorrente = lics.length
      ? ` Licença com custo recorrente: ${lics.map((i) => `${i.descricao} ${brl(totalDoItem(i, unitarioDoItem(p, i)))}${sufixoCobranca(i.licencaCobranca)}`).join('; ')}.`
      : '';
    if (
      !(await confirmar({
        titulo: `Aprovar ${p.codigo}${valor ? ` (${brl(valor)}${periodo})` : ''}?`,
        mensagem: `Fica registrado "Aprovado por você, no sistema" e o pedido segue para Compras comprar.${recorrente}`,
        confirmar: 'Aprovar',
      }))
    )
      return;
    await agir(() => registrarAprovacao(p.id, eu!, 'sistema'));
  };
  // Achado 20: a cotação pronta aparece como a etapa "Aguardando aprovação" (o status continua em_cotacao)
  const fluxo = ETAPAS_PEDIDO;
  const passoAtual = etapaAtualDoPedido(p);
  const parado = p.status === 'recusado' || p.status === 'cancelado';
  // Onde parou (devolvido/cancelado): a última etapa alcançada antes
  const alcancado = parado ? Math.max(0, ...p.eventos.map((e) => indiceEtapa(e.de as StatusPedido | undefined))) : passoAtual;
  const quandoEtapa = (s: string): { em: string; por: string; soData?: boolean } | null => {
    if (s === 'rascunho') return { em: p.criadoEm, por: nome(p.solicitanteId, p.solicitanteNome) };
    // Achado 20: a cotação pronta não muda o status; a data e quem vêm do evento "cotação concluída"
    if (s === 'aguardando_aprovacao') {
      const c = cotacaoConcluidaEm(p);
      return c ? { em: c.em, por: nome(c.por, c.porNome) } : null;
    }
    const e = [...p.eventos].reverse().find((x) => !x.campo && !compraDesfeita(x) && (x.para === s || (s === 'em_cotacao' && x.para === 'aguardando')));
    // Recebido: vale a data informada da entrega (só o dia; o banco grava meio-dia, que não é horário real)
    if (s === 'recebido' && p.recebidoEm) return { em: p.recebidoEm, por: e ? nome(e.por, e.porNome) : nome(p.recebidoPor), soData: true };
    return e ? { em: e.em, por: nome(e.por, e.porNome) } : null;
  };

  const botoes = (
    <>
      {acaoPrimaria === 'enviar' && (
        <button type="button" disabled={ocupado} onClick={enviar} className="btn btn-sm btn-primario">
          <Send /> {p.status === 'recusado' ? 'Responder e reenviar' : equipeDoTipo ? 'Iniciar cotação' : 'Enviar para cotação'}
        </button>
      )}
      {acaoPrimaria === 'editar_cotacao' && !editandoCotacao && (
        <button type="button" disabled={ocupado} onClick={() => setEditandoCotacao(true)} className="btn btn-sm btn-primario">
          <Pencil /> Editar cotação
        </button>
      )}
      {acaoPrimaria === 'registrar_aprovacao' && (
        <button type="button" disabled={ocupado || painelAlterado} title={painelAlterado ? 'Salve a cotação antes' : undefined} onClick={() => setRegistrando(true)} className="btn btn-sm btn-primario">
          <Check /> Registrar aprovação
        </button>
      )}
      {acaoPrimaria === 'aprovar' && (
        <button type="button" disabled={ocupado} onClick={aprovarComoGestor} className="btn btn-sm btn-primario">
          <Check /> Aprovar
        </button>
      )}
      {/* Achado 2/41: quem aprova também devolve para ajuste ou recusa, ali mesmo */}
      {(acaoPrimaria === 'aprovar' || acaoPrimaria === 'registrar_aprovacao') && podeDevolver && (
        <button type="button" disabled={ocupado} onClick={devolver} className="btn btn-sm btn-secundario">
          <Undo2 /> Devolver para ajuste
        </button>
      )}
      {(acaoPrimaria === 'aprovar' || acaoPrimaria === 'registrar_aprovacao') && podeRecusar && (
        <button type="button" disabled={ocupado} onClick={recusar} className="btn btn-sm btn-secundario text-red-700">
          <Ban /> Recusar
        </button>
      )}
      {acaoPrimaria === 'registrar_compra' && (
        <button type="button" onClick={() => setComprando(true)} className="btn btn-sm btn-primario">
          <ShoppingCart /> Registrar compra
        </button>
      )}
      {acaoPrimaria === 'registrar_recebimento' && (
        <button type="button" onClick={() => setRecebendo(true)} className="btn btn-sm btn-primario">
          <PackageCheck /> Registrar recebimento
        </button>
      )}
    </>
  );
  const temBotao = !!acaoPrimaria && !(acaoPrimaria === 'editar_cotacao' && editandoCotacao);

  return (
    <>
      <Janela
        titulo={`${p.codigo} · ${p.titulo}`}
        rotuloCaminho={p.codigo}
        subtitulo={`${rotuloStatusPedido(p)} · ${descricaoVezPedido(p, eu)}`}
        icone={<ShoppingCart className="ico" />}
        tamanho="g"
        onFechar={onClose}
        acoes={
          <>
            {/* Lote 1 (decisão 11): imprimir o pedido (itens; valores só para quem os vê) */}
            <button
              type="button"
              className="btn btn-sm btn-secundario"
              onClick={() => {
                const t = tabelaPedido(p, (id) => fornecedores.find((f) => f.id === id)?.nome || '');
                imprimirTabela(
                  `Pedido de compra ${p.codigo} · ${p.titulo}`,
                  `${settings.nomeFantasia || settings.razaoSocial || 'Nexus'} · ${rotuloStatusPedido(p)} · solicitado por ${nome(p.solicitanteId, p.solicitanteNome)} em ${formatDate(p.criadoEm)} · setor ${p.area || '—'}`,
                  t.cabecalho,
                  t.linhas,
                  p.itens.length
                );
              }}
            >
              <Printer /> Imprimir
            </button>
            {podeEditar && (
              <button type="button" onClick={() => setEditando(true)} className="btn btn-sm btn-secundario">
                <Pencil /> Editar dados
              </button>
            )}
            {podeEditarComoSolicitante && (
              <button type="button" onClick={() => setEditandoPedido(true)} className="btn btn-sm btn-secundario">
                <Pencil /> Editar pedido
              </button>
            )}
            {/* Na aprovação, "Devolver para ajuste" fica na faixa, junto de Aprovar/Recusar */}
            {podeDevolver && acaoPrimaria !== 'aprovar' && acaoPrimaria !== 'registrar_aprovacao' && (
              <button type="button" disabled={ocupado} onClick={devolver} className="btn btn-sm btn-secundario">
                <Undo2 /> Devolver
              </button>
            )}
            {podeCancelar && (
              <button type="button" disabled={ocupado} onClick={cancelar} className="btn btn-sm btn-secundario">
                <Ban /> Cancelar pedido
              </button>
            )}
          </>
        }
      >
        <div className="space-y-4">
          {erro && (
            <p role="alert" className="erro">
              {erro}
            </p>
          )}
          {sucesso && (
            <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-900">
              <span className="font-semibold">Pronto:</span> {sucesso}
            </p>
          )}

          {/* Modelo B (revisão 04/12): de quem é a vez, com a ação ali mesmo */}
          {p.status === 'cancelado' ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">
              <span className="font-semibold">Cancelado{p.motivo ? ':' : ''}</span> {p.motivo}
            </p>
          ) : (
            (vez || passo || temBotao) && (
              <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${vez ? 'border-blue-200 bg-blue-50 text-blue-900' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
                <p className="min-w-0 flex-1">
                  {vez ? (
                    <>
                      <span className="font-semibold">Sua vez:</span> {vez}
                    </>
                  ) : vezAtual === 'aprovacao' ? (
                    // Faixa nomeia quem aprova (e a segregação), sem afirmar aviso; o gestor lê "você"
                    quemEhAvisado(p, eu)
                  ) : passo ? (
                    <>
                      <span className="font-semibold">Aguardando:</span> {passo}.
                    </>
                  ) : null}
                  {p.status === 'recusado' && p.motivo && <span className="block text-sm">Motivo da devolução: {p.motivo}</span>}
                  {p.cotacaoReaberta && p.motivo && <span className="block text-sm">Devolvido para ajuste: {p.motivo}</span>}
                  {/* Achado 20: sem a 2ª linha "Aguardando…" (repetia a faixa "Sua vez"/"Aguardando") */}
                </p>
                {temBotao && <span className="flex flex-wrap gap-2">{botoes}</span>}
              </div>
            )
          )}

          {/* Cartões no padrão da ficha do chamado */}
          <GradeInfo>
            <CartaoInfo rotulo="Solicitante">
              {nome(p.solicitanteId, p.solicitanteNome)}
              <span className="block texto-aux font-normal">pedido em {formatDate(p.criadoEm)}</span>
            </CartaoInfo>
            {valor !== undefined && valor > 0 && (
              <CartaoInfo rotulo={p.valorFinal != null ? 'Valor final' : algumaEscolhida ? 'Valor' : 'Valor estimado'}>{brl(valor)}</CartaoInfo>
            )}
            {impacto && aberto && !impacto.semOrcamento && (
              <CartaoInfo rotulo="Orçamento depois" tom={impacto.pctDepois !== undefined && impacto.pctDepois > 1 ? 'problema' : impacto.pctDepois !== undefined && impacto.pctDepois > 0.9 ? 'atencao' : undefined}>
                {Math.round((impacto.pctDepois || 0) * 100)}% usado
                <span className="block texto-aux font-normal">saldo {brl(impacto.saldoDepois)}</span>
              </CartaoInfo>
            )}
            {(p.aprovadorId || p.aprovadorNome) && (
              <CartaoInfo rotulo="Aprovado por">
                {nome(p.aprovadorId, p.aprovadorNome)}
                <span className="block texto-aux font-normal">
                  {[p.aprovacaoForma && ROTULO_FORMA_APROVACAO[p.aprovacaoForma], p.aprovadoEm && formatDate(p.aprovadoEm)].filter(Boolean).join(' · ')}
                  {p.aprovadoPor && p.aprovadoPor !== p.aprovadorId ? ` (registrado por ${nome(p.aprovadoPor)})` : ''}
                </span>
              </CartaoInfo>
            )}
            {p.colaboradorDestinoId && p.colaboradorDestinoId !== p.solicitanteId && <CartaoInfo rotulo="Para quem">{nome(p.colaboradorDestinoId, p.destinoNome)}</CartaoInfo>}
            {p.necessarioEm && <CartaoInfo rotulo="Precisa até">{formatDate(p.necessarioEm)}</CartaoInfo>}
          </GradeInfo>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-4">
              <section className="cartao space-y-3 p-4">
                <h3 className="secao-titulo">Resumo</h3>
                {p.justificativa && (
                  <p className="break-words text-slate-900">
                    <span className="texto-aux">Para que serve:</span> {p.justificativa}
                  </p>
                )}
                <dl className="grade-dados border-t border-slate-100 pt-3">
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

              {/* A cotação em leitura (itens e opções); "Editar cotação" abre os campos */}
              {podeCotar && editandoCotacao ? (
                <PainelCotacao pedido={p} onAlterado={setPainelAlterado} onConcluir={fecharCotacao} />
              ) : (
                <section className="cartao overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
                    <h3 className="secao-titulo">
                      {podeCotar ? 'Cotação' : 'Itens'} ({plural(p.itens.length, 'item', 'itens')})
                    </h3>
                    {podeCotar && (
                      <button type="button" onClick={() => setEditandoCotacao(true)} className={`btn btn-sm ${semOpcoes && acaoPrimaria !== 'editar_cotacao' ? 'btn-primario' : 'btn-secundario'}`}>
                        <Pencil /> Editar cotação
                      </button>
                    )}
                  </div>
                  {semOpcoes && !p.semValores && (
                    <p className="texto-aux px-4 pt-1">
                      Ainda sem opções de compra{podeCotar ? ' (inclua em "Editar cotação")' : ''}. Os valores abaixo são a estimativa de quem pediu.
                    </p>
                  )}
                  <table className="tabela tabela-cartoes mt-2">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Tipo</th>
                        <th className="num">Qtd.</th>
                        {!p.semValores && <th className="num">{algumaEscolhida ? 'Unitário' : 'Unitário (estimado)'}</th>}
                        {!p.semValores && <th className="num">Total</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {p.itens.map((i) => {
                        const unit = p.valorFinal != null ? i.valorUnitario : unitarioDoItem(p, i);
                        return (
                          <tr key={i.id}>
                            <td data-label="Item">
                              <span className="font-semibold text-slate-900">{i.descricao}</span>
                              {i.link && /^https?:\/\//i.test(i.link) && (
                                <a href={i.link} target="_blank" rel="noopener noreferrer" className="link ml-2 inline-flex items-center gap-0.5">
                                  <ExternalLink className="ico-sm" aria-hidden="true" /> ver produto
                                </a>
                              )}
                              {(i.marca || i.modelo || i.especificacao) && <span className="block text-slate-500">{[i.marca, i.modelo, i.especificacao].filter(Boolean).join(' · ')}</span>}
                              {i.tipo === 'licenca' && (() => {
                                // Licença criada por este pedido: "Licença nova → criada" (não "existente")
                                const lic = licenses.find((l) => l.id === i.licencaId);
                                const criada = !!lic && lic.pedidoId === p.id;
                                const resto = [
                                  i.licencaCobranca ? ROTULO_COBRANCA[i.licencaCobranca] : 'cobrança a definir',
                                  i.licencaCobranca && i.licencaCobranca !== 'unico' && i.licencaPrecoAssento != null ? (i.licencaPrecoAssento ? 'preço por assento' : 'valor fechado do plano') : '',
                                ].filter(Boolean);
                                return (
                                  <span className="block text-slate-500">
                                    {criada ? (
                                      <>
                                        Licença nova → criada:{' '}
                                        {ehTI ? (
                                          <button type="button" className="link" onClick={() => abrirFicha({ tipo: 'software', id: lic.id })}>
                                            {lic.nome}
                                          </button>
                                        ) : (
                                          lic.nome
                                        )}
                                      </>
                                    ) : i.licencaId ? (
                                      'Licença existente (soma assentos)'
                                    ) : (
                                      'Licença nova'
                                    )}
                                    {' · '}
                                    {resto.join(' · ')}
                                  </span>
                                );
                              })()}
                              {/* 23/12: quem aprova (gestor/admin) vê o custo que se repete, não só a 1ª cobrança */}
                              {i.tipo === 'licenca' && !p.semValores && unit != null && unit > 0 && <CustoRecorrenteItem item={i} unitario={unit} />}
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
                                          // Achado 22/12: o fornecedor (ou a loja), nunca "Opção"
                                          <span className="break-words font-semibold text-slate-900">{nomeDaOpcao(o, fornecedores)}</span>
                                        )}
                                        {marcaModelo && <span className="texto-aux">{marcaModelo}</span>}
                                        {o.valor > 0 && <span className="num text-slate-900">{brl(o.valor)}</span>}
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
                            </td>
                            <td data-label="Tipo">{p.tipoPedido === 'outros' ? 'Fora do inventário' : rotuloTipoDoItem(i, ROTULO_TIPO_ITEM)}</td>
                            <td data-label="Qtd." className="num">{i.quantidade}</td>
                            {/* 23/12: licença mostra o período (/mês, /ano); valor fechado é o valor do plano, sem × assentos */}
                            {!p.semValores && (
                              <td data-label="Unitário" className="num">
                                {unit != null ? `${brl(unit)}${i.tipo === 'licenca' ? sufixoCobranca(i.licencaCobranca) : ''}${valorFechado(i) ? ' (plano)' : ''}` : '—'}
                              </td>
                            )}
                            {!p.semValores && (
                              <td data-label="Total" className="num">
                                {unit != null ? `${brl(totalCompradoDoItem(i, unit))}${i.tipo === 'licenca' ? sufixoCobranca(i.licencaCobranca) : ''}` : '—'}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </section>
              )}

              {!p.semValores && p.cotacoes.some((c) => !c.itemId) && (
                <section className="cartao space-y-2 p-4">
                  <h3 className="secao-titulo">Cotações do pedido inteiro ({p.cotacoes.filter((c) => !c.itemId).length})</h3>
                  <ul className="space-y-2">
                    {p.cotacoes
                      .filter((c) => !c.itemId)
                      .map((c) => (
                        <li key={c.id} className={`flex flex-wrap items-center gap-2 rounded-lg border p-3 ${c.vencedora ? 'border-emerald-300 bg-emerald-50/60' : 'border-slate-200'}`}>
                          <span className="font-semibold text-slate-900">{fornecedor(c.fornecedorId)}</span>
                          <span className="num">{brl(c.valor)}</span>
                          {c.prazoDias != null && <span className="text-slate-600">prazo {plural(c.prazoDias, 'dia')}</span>}
                          {c.validade && <span className="text-slate-600">válida até {formatDate(c.validade)}</span>}
                          {c.vencedora && <span className="selo selo-ok">Vencedora</span>}
                          {c.observacoes && <span className="basis-full text-slate-600">{c.observacoes}</span>}
                          {c.arquivoCaminho && <AbrirArquivo caminho={c.arquivoCaminho} rotulo="Proposta" />}
                        </li>
                      ))}
                  </ul>
                </section>
              )}

              {/* Sem orçamento para a categoria e área, o quadro não aparece */}
              {impacto && aberto && !impacto.semOrcamento && (
                <section className={`cartao space-y-2 p-4 ${impacto.pctDepois !== undefined && impacto.pctDepois > 1 ? 'border-red-300' : ''}`}>
                  <h3 className="secao-titulo">
                    Impacto no orçamento de {ano} · {ROTULO_CATEGORIA[p.categoria]}
                    {p.area ? ` · ${p.area}` : ''}
                  </h3>
                  <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                    {(
                      [
                        ['Orçado no ano', impacto.previsto],
                        ['Já realizado', impacto.realizado],
                        ['Outros pedidos aprovados', impacto.comprometido],
                        ['Este pedido', impacto.pedido],
                        ['Saldo depois', impacto.saldoDepois],
                      ] as const
                    ).map(([r, v]) => (
                      <div key={r} className="min-w-0">
                        <dt className="texto-aux">{r}</dt>
                        <dd className={`num font-semibold ${r === 'Saldo depois' && v < 0 ? 'text-red-700' : 'text-slate-900'}`}>{brl(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}

              {(p.status === 'comprado' || p.status === 'recebido') && !p.semValores && (
                <section className="cartao space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="secao-titulo">Compra</h3>
                    {/* Achados 21/44: a NF chega depois (ou veio errada): Compras anexa/corrige aqui */}
                    {(ehCompras || isAdmin) && (
                      <span className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setCorrigindoNf(true)} className="btn btn-sm btn-secundario">
                          <Paperclip /> {p.nfArquivo || p.numeroNf || p.nfChave ? 'Corrigir NF' : 'Anexar NF'}
                        </button>
                        {p.status === 'comprado' && !p.recebidoEm && p.itens.every((i) => !i.quantidadeRecebida) && (
                          <button type="button" onClick={() => setDesfazendo(true)} className="btn btn-sm btn-secundario">
                            <Undo2 /> Desfazer compra
                          </button>
                        )}
                      </span>
                    )}
                  </div>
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
                    <DadoLinha rotulo="Pagamento">
                      {p.formaPagamento ? ROTULO_FORMA_PAGAMENTO[p.formaPagamento] : null}
                      {p.compraParcelas && p.compraParcelas > 1 ? ` · ${p.compraParcelas} parcelas` : ''}
                      {p.compraFrete ? ` · frete ${brl(p.compraFrete)}` : ''}
                      {p.compraDesconto ? ` · desconto ${brl(p.compraDesconto)}` : ''}
                    </DadoLinha>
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
                      {p.nfChave ? <span className="font-mono break-all">{formatChaveNFe(p.nfChave.replace(/\D/g, ''))}</span> : null}
                    </DadoLinha>
                    <DadoLinha rotulo="Troca de fornecedor" largo>
                      {p.fornecedorTrocaMotivo || null}
                    </DadoLinha>
                  </dl>
                </section>
              )}

              {(p.status === 'comprado' || p.status === 'recebido') && p.itens.some((i) => (i.quantidadeRecebida ?? 0) > 0 || i.divergencia) && (
                <section className="cartao space-y-2 p-4">
                  <h3 className="secao-titulo">Recebimento {p.status === 'comprado' ? 'parcial' : ''}</h3>
                  <ul className="space-y-1 text-slate-700">
                    {p.itens.map((i) => (
                      <li key={i.id}>
                        {i.descricao}: <span className="font-semibold">{i.quantidadeRecebida ?? 0} de {i.quantidade}</span> recebido(s)
                        {i.divergencia && <span className="text-amber-800"> · divergência: {i.divergencia}</span>}
                        {i.tipo === 'licenca' && i.licencaId && (i.quantidadeRecebida ?? 0) > 0 && ehTI && (
                          <button type="button" onClick={() => abrirFicha({ tipo: 'software', id: i.licencaId as string })} className="link ml-2">
                            Abrir a licença
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                  {p.recebimentoObs && <p className="texto-aux">Observação da entrega: {p.recebimentoObs}</p>}
                  {p.recebimentoAnexo && <AbrirArquivo caminho={p.recebimentoAnexo} rotulo="Anexo da entrega" />}
                </section>
              )}
              {/* Achado 22/12: os patrimônios criados aparecem também no recebimento parcial */}
              {(p.status === 'recebido' || (p.status === 'comprado' && ativosRecebidos.length > 0)) && (
                <section className="cartao space-y-2 p-4">
                  <h3 className="secao-titulo">
                    {p.status === 'recebido' ? `Recebimento ${p.recebidoEm ? `em ${formatDate(p.recebidoEm)}` : ''}` : 'Equipamentos já recebidos'}
                    {ativosRecebidos.length > 0 ? ` · ${plural(ativosRecebidos.length, 'patrimônio', 'patrimônios')}` : ''}
                  </h3>
                  {ativosRecebidos.length > 0 ? (
                    <ul className="flex flex-wrap gap-2">
                      {ativosRecebidos.map((a) => {
                        // Unidade no estoque de propósito não é entrega pendente: o selo só
                        // aparece quando nenhuma unidade do pedido chegou à pessoa indicada
                        const jaEntregue = ativosRecebidos.some((x) => x.custodianteId === p.colaboradorDestinoId);
                        const entregar = ehTI && p.colaboradorDestinoId && !jaEntregue && a.status === 'disponivel' && !a.usoGeral && employees.find((e) => e.id === p.colaboradorDestinoId)?.status !== 'desligado';
                        return (
                          <li key={a.id}>
                            <button type="button" className="btn btn-sm btn-secundario" onClick={() => (ehTI ? abrirFicha({ tipo: 'ativo', id: a.id }) : undefined)} disabled={!ehTI}>
                              <span className="font-mono">{a.tag}</span> · {a.nome}
                              {entregar && <span className="selo selo-atencao ml-1">no estoque · falta entregar a {nome(p.colaboradorDestinoId, p.destinoNome)}</span>}
                              {a.serialNumber.startsWith('A-PREENCHER') && ehTI && <span className="selo selo-atencao ml-1">série a preencher</span>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="texto-aux">Sem equipamentos (entrada no estoque, assentos ou serviço).</p>
                  )}
                </section>
              )}

              {/* Conversa: só depois de enviado (no rascunho ninguém mais vê o pedido) */}
              {p.status !== 'rascunho' && <ConversaPedido pedido={p} />}
            </div>

            {/* Etapas com data e quem fez; abaixo, tudo o que aconteceu */}
            <aside className="cartao space-y-3 p-4" aria-label="Etapas do pedido">
              <h3 className="secao-titulo">Etapas</h3>
              <ol className="space-y-2">
                {fluxo.map((s, i) => {
                  const feito = i < alcancado || (!parado && i <= passoAtual && p.status === 'recebido');
                  const atual = !parado && i === passoAtual && p.status !== 'recebido';
                  const q = feito || atual || (parado && i === alcancado) ? quandoEtapa(s) : null;
                  return (
                    <li key={s} className="flex gap-2">
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                          feito || (parado && i === alcancado) ? 'bg-emerald-100 text-emerald-800' : atual ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {feito || (parado && i === alcancado) ? <Check className="h-3 w-3" /> : i + 1}
                      </span>
                      <span className="min-w-0">
                        <span className={atual ? 'font-semibold text-blue-800' : feito ? 'text-slate-900' : 'text-slate-500'}>{ROTULO_ETAPA_PEDIDO[s]}</span>
                        {q && (
                          <span className="block texto-aux">
                            {q.soData ? formatDate(q.em) : dataHora(q.em)} · {q.por}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
                {parado && (
                  <li className="flex gap-2">
                    <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                      <X className="h-3 w-3" />
                    </span>
                    <span className="font-semibold text-red-800">
                      {ROTULO_STATUS_PEDIDO[p.status]} aqui{p.status === 'recusado' ? ' (volta para a cotação ao reenviar)' : ''}
                    </span>
                  </li>
                )}
              </ol>
              {p.eventos.length > 0 && (
                <details className="border-t border-slate-100 pt-2">
                  <summary className="cursor-pointer texto-aux">Tudo o que aconteceu ({p.eventos.length})</summary>
                  <ol className="mt-2 space-y-2">
                    {p.eventos.map((e, n) => (
                      <li key={n} className="text-sm text-slate-700">
                        <span className="block text-slate-500">
                          {dataHora(e.em)} · {nome(e.por, e.porNome)}
                        </span>
                        <span className="font-semibold">
                          {compraDesfeita(e)
                            ? 'Compra desfeita'
                            : e.campo === 'item'
                            ? 'Item alterado'
                            : e.campo === 'cotacao'
                            ? 'Cotação concluída'
                            : e.campo === 'nf'
                            ? 'Nota fiscal'
                            : e.de === 'aguardando' && e.para === 'aguardando'
                              ? 'Aprovação do gestor'
                              : !e.de
                              ? `Criado como ${ROTULO_STATUS_PEDIDO[e.para]}`
                              : e.motivo && (e.para === 'em_cotacao' || e.para === 'aguardando') && e.de !== 'recusado'
                                ? 'Devolvido para ajuste'
                                : ROTULO_STATUS_PEDIDO[e.para]}
                        </span>
                        {e.motivo && <span className="text-slate-600"> — {e.motivo}</span>}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </aside>
          </div>
        </div>
      </Janela>
      {editando && <FormPedido inicial={p} somenteDados onClose={() => setEditando(false)} />}
      {editandoPedido && <FormPedido inicial={p} simples onClose={() => setEditandoPedido(false)} />}
      {corrigindoNf && <FormNf pedido={p} onClose={(msg) => { setCorrigindoNf(false); if (msg) setSucesso(msg); }} />}
      {comprando && <FormCompra pedido={p} onClose={() => setComprando(false)} />}
      {desfazendo && <FormEstorno pedido={p} onClose={(msg) => { setDesfazendo(false); if (msg) setSucesso(msg); }} />}
      {recebendo && <FormRecebimento pedido={p} onClose={(msg) => { setRecebendo(false); if (msg) setSucesso(msg); }} />}
      {registrando && <FormAprovacao pedido={p} impacto={impacto} onClose={() => setRegistrando(false)} />}
    </>
  );
};

/** Fechar sem salvar: avisa só quando algum campo difere de como o formulário abriu */
function useDescarte(origem: string, valores: unknown[], aviso: string, fechar: () => void) {
  const atual = JSON.stringify(valores);
  const [inicial] = useState(atual);
  const pendencias = atual !== inicial ? [aviso] : [];
  useRegistrarPendencias(origem, pendencias);
  return () => void confirmarDescarte(pendencias).then((ok) => ok && fechar());
}

/** A3-06: compra registrada errada ou que não vai acontecer (antes do recebimento) */
const FormEstorno: React.FC<{ pedido: PedidoCompra; onClose: (sucesso?: string) => void }> = ({ pedido: p, onClose }) => {
  const { estornarCompra } = useCompras();
  const { faturas } = useApp();
  // Parcela paga impede (o banco recusa): avisa antes
  const temPaga = faturas.some((f) => f.pedidoId === p.id && f.status === 'paga');
  const [destino, setDestino] = useState<'aprovado' | 'cancelado'>('aprovado');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const cancelar = useDescarte(`estorno:${p.id}`, [destino, motivo], 'Compra não desfeita', onClose);
  const salvar = async () => {
    if (motivo.trim().length < 5) return setErro('Explique por que a compra está sendo desfeita.');
    setSalvando(true);
    const r = await estornarCompra(p.id, motivo, destino);
    setSalvando(false);
    if (r) setErro(r);
    else onClose(`Compra de ${p.codigo} desfeita: o gasto foi cancelado e o pedido ${destino === 'aprovado' ? 'voltou para Aprovado' : 'foi cancelado'}.`);
  };
  return (
    <Janela
      titulo="Desfazer compra"
      subtitulo={`${p.codigo} · ${p.titulo}`}
      tamanho="m"
      onFechar={cancelar}
      rodape={
        <>
          <button type="button" onClick={cancelar} className="btn btn-secundario">
            <X /> Voltar
          </button>
          <button type="button" disabled={salvando || temPaga} onClick={salvar} className={`btn ${destino === 'cancelado' ? 'btn-perigo-cheio' : 'btn-primario'}`}>
            <Undo2 /> {salvando ? 'Desfazendo…' : destino === 'cancelado' ? 'Desfazer e cancelar pedido' : 'Desfazer compra'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-slate-700">Os gastos desta compra são cancelados (ficam no histórico) e os dados da compra e da NF saem do pedido.</p>
        {temPaga && (
          <p role="alert" className="erro">
            Há parcela deste pedido marcada como paga: a T.I. precisa reabrir o pagamento antes de desfazer a compra.
          </p>
        )}
        <fieldset className="space-y-1">
          <legend className="rotulo">O que acontece com o pedido</legend>
          {(
            [
              ['aprovado', 'Volta para Aprovado, para registrar a compra de novo'],
              ['cancelado', 'É cancelado (não vai ser comprado)'],
            ] as const
          ).map(([valor, rotulo]) => (
            <label key={valor} className="flex items-center gap-2 text-slate-700">
              <input type="radio" name="estorno-destino" checked={destino === valor} onChange={() => setDestino(valor)} /> {rotulo}
            </label>
          ))}
        </fieldset>
        <div>
          <label htmlFor="estorno-motivo" className="rotulo">Motivo *</label>
          <input
            id="estorno-motivo"
            maxLength={300}
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              setErro('');
            }}
            placeholder="Ex.: valor digitado errado; o fornecedor cancelou"
            className="campo"
          />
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

/** Comprado: NF, data, vencimento, forma de pagamento e valor pago por item → fatura */
const FormCompra: React.FC<{ pedido: PedidoCompra; onClose: () => void }> = ({ pedido: p, onClose }) => {
  const { fornecedores, licenses } = useApp();
  const { registrarCompra, anexarCotacao } = useCompras();
  const vencedora = p.cotacoes.find((c) => c.vencedora && !c.itemId);
  // Seção 14: fornecedores das opções escolhidas (por item)
  const sugeridos = [...new Set(p.cotacoes.filter((c) => c.vencedora && c.fornecedorId).map((c) => c.fornecedorId))];
  // Achados 21/44: começa com o que foi aprovado (fornecedor ou loja da opção escolhida e o preço de cada item)
  const [sugestao] = useState(() => sugestaoDaCompra(p, fornecedores));
  const [fornecedorId, setFornecedorIdBase] = useState(sugestao.fornecedorId);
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
  const [loja, setLojaBase] = useState(sugestao.loja);
  const [linkCompra, setLinkCompra] = useState(sugestao.link);
  const trocou = sugeridos.length > 0 && !sugeridos.includes(fornecedorId);
  // Achado 22/12: o aviso vermelho some assim que a pessoa corrige o campo
  const setFornecedorId = (v: string) => {
    setFornecedorIdBase(v);
    setErro('');
  };
  const setLoja = (v: string) => {
    setLojaBase(v);
    setErro('');
  };
  const anexarNf = async (arquivo?: File) => {
    if (!arquivo) return;
    setEnviandoNf(true);
    const r = await anexarCotacao(p.id, arquivo);
    setEnviandoNf(false);
    if (r.erro) setErro(`Não foi possível enviar a NF: ${r.erro}`);
    else setNfArquivo(r.caminho);
  };
  // Achados 21/44: o unitário aprovado (gravado na aprovação, a opção escolhida ou a cotação antiga)
  const [valores, setValoresBase] = useState<Record<string, number | undefined>>(sugestao.valores);
  const [erro, setErro] = useState('');
  const setValores = (v: Record<string, number | undefined>) => {
    setValoresBase(v);
    setErro('');
  };
  // A3-08: total digitado no "Total do item" (vale mesmo quando o unitário arredondado não fecha)
  const [totais, setTotais] = useState<Record<string, number | undefined>>({});
  const [tentou, setTentou] = useState(false);
  const [frete, setFrete] = useState<number | undefined>();
  const [desconto, setDesconto] = useState<number | undefined>();
  const [parcelas, setParcelas] = useState(1);
  const [salvando, setSalvando] = useState(false);
  // 23/12: cobrança da licença. Pedido antigo (sem cobrança no item) informa aqui, com sugestão
  // pela licença existente ou pelo nome ("anual"); o valor recorrente fica certo desde a compra.
  const [cobLic, setCobLic] = useState<Record<string, DadosLicencaItem>>(() =>
    Object.fromEntries(p.itens.filter((i) => i.tipo === 'licenca').map((i) => [i.id, dadosLicencaDoItem(i, licenses.find((l) => l.id === i.licencaId))]))
  );
  const itemComCobranca = (i: PedidoCompra['itens'][number]) =>
    i.tipo === 'licenca' ? { ...i, licencaCobranca: cobLic[i.id]?.cobranca, licencaPrecoAssento: cobLic[i.id]?.precoAssento } : i;
  const totalItem = (i: PedidoCompra['itens'][number]) => totais[i.id] ?? totalDoItem(itemComCobranca(i), valores[i.id]);
  const subtotal = Math.round(p.itens.reduce((s, i) => s + totalItem(i), 0) * 100) / 100;
  const total = totalDaCompra(subtotal, frete, desconto);
  // 23/12: com licença, o vencimento da fatura é o 1º vencimento dela; só software/serviço não tem frete
  const temLicenca = p.itens.some((i) => i.tipo === 'licenca');
  const soUnico = temLicenca && p.itens.filter((i) => i.tipo === 'licenca').every((i) => cobLic[i.id]?.cobranca === 'unico');
  const soDigital = p.itens.length > 0 && p.itens.every((i) => i.tipo === 'licenca' || i.tipo === 'servico');
  const perguntaCobranca = p.itens.filter((i) => i.tipo === 'licenca' && !i.licencaCobranca);

  const cancelar = useDescarte(
    `compra:${p.id}`,
    [fornecedorId, numeroNf, dataCompra, vencimento, formaPagamento, nfChave, nfArquivo, motivoTroca, loja, linkCompra, cobLic, valores, totais, frete, desconto, parcelas],
    'Compra não registrada',
    onClose
  );

  // O erro fica no fim da janela: rola até ele
  const avisoErro = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (erro) avisoErro.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [erro]);

  const salvar = async () => {
    setTentou(true);
    setErro('');
    if (!fornecedorId && !loja.trim()) return setErro('Escolha o fornecedor do cadastro ou informe a loja.');
    if (!vencimento) return setErro('Informe o vencimento da fatura.');
    const semCob = p.itens.find((i) => i.tipo === 'licenca' && !i.licencaId && !cobLic[i.id]?.cobranca);
    if (semCob) return setErro(`Informe como "${semCob.descricao}" é cobrada (mensal, anual ou pagamento único).`);
    if ((desconto || 0) > subtotal + (frete || 0)) return setErro('O desconto não pode ser maior que o subtotal mais o frete.');
    if (!(total > 0)) return setErro('Informe o valor pago de cada item.');
    if (trocou && motivoTroca.trim().length < 5) return setErro('Explique por que a compra foi feita em outro fornecedor.');
    const chave = nfChave.replace(/\D/g, '');
    if (chave && chave.length !== 44) return setErro('A chave da NF-e tem 44 dígitos.');
    const ok = await confirmar({
      titulo: `Registrar a compra de ${p.codigo}?`,
      // Achado 22/12: sem "não dá para desfazer… pode ser cancelado" (texto contraditório)
      mensagem: `Gera o gasto de ${brl(total)} em ${CAMINHO_GASTOS} (vence em ${formatDate(vencimento)}) e o pedido passa para Comprado, com os valores fixos.${
        nfArquivo || numeroNf.trim() ? '' : ' A NF pode ser anexada depois, na ficha do pedido.'
      } Se algo estiver errado, dá para usar "Desfazer compra" na ficha, antes do recebimento.`,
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
      itens: p.itens.map((i) => ({
        id: i.id,
        valorUnitario: valores[i.id] || 0,
        ...(totais[i.id] != null && totais[i.id] !== totalDoItem(itemComCobranca(i), valores[i.id]) ? { valorTotal: totais[i.id] } : {}),
        // Pedido antigo: a cobrança informada aqui vai para o item
        ...(i.tipo === 'licenca' && !i.licencaCobranca && cobLic[i.id]?.cobranca
          ? { licencaCobranca: cobLic[i.id].cobranca, licencaPrecoAssento: cobLic[i.id].precoAssento }
          : {}),
      })),
      frete: frete || undefined,
      desconto: desconto || undefined,
      parcelas: parcelas > 1 ? parcelas : undefined,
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
      onFechar={cancelar}
      rodape={
        <>
          <button type="button" onClick={cancelar} className="btn btn-secundario">
            <X /> Cancelar
          </button>
          <button type="button" disabled={salvando} onClick={salvar} className="btn btn-primario">
            <ShoppingCart /> {salvando ? 'Registrando…' : `Registrar compra (${brl(total)})`}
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
            {sugeridos.includes(fornecedorId) && <p className="ajuda">Veio da opção recomendada na cotação — confira se foi mesmo neste fornecedor.</p>}
            {tentou && !fornecedorId && !loja.trim() && <p role="alert" className="erro">Escolha o fornecedor ou informe a loja.</p>}
          </div>
          {!fornecedorId && (
            <>
              <div>
                <label htmlFor="compra-loja" className="rotulo">Loja *</label>
                <input id="compra-loja" value={loja} onChange={(e) => setLoja(e.target.value)} placeholder={soDigital ? 'Ex.: revenda ou site do fabricante' : 'Ex.: Kabum'} className="campo" />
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
                <Paperclip /> {enviandoNf ? 'Enviando…' : 'Anexar NF'}
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="sr-only" onChange={(e) => anexarNf(e.target.files?.[0])} />
              </label>
            )}
            <p className="ajuda">Vai junto com o gasto em {CAMINHO_GASTOS}.</p>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="compra-chave" className="rotulo">Chave de acesso da NF-e (44 dígitos)</label>
            <CampoMascara id="compra-chave" tipo="chave_nfe" value={nfChave} onChange={setNfChave} />
          </div>
          <div>
            <label htmlFor="compra-data" className="rotulo">Data da compra</label>
            <input id="compra-data" type="date" value={dataCompra} max={hoje()} onChange={(e) => setDataCompra(e.target.value)} className="campo" />
            <p className="ajuda">{soDigital ? 'Vira a competência da fatura.' : 'Vira a data de aquisição dos equipamentos e a competência da fatura.'}</p>
          </div>
          <div>
            <label htmlFor="compra-venc" className="rotulo">{temLicenca ? '1º vencimento *' : 'Vencimento da fatura *'}</label>
            <input
              id="compra-venc"
              type="date"
              value={vencimento}
              min={dataCompra}
              aria-invalid={tentou && !vencimento}
              onChange={(e) => {
                setVencimento(e.target.value);
                setErro('');
              }}
              className={`campo${tentou && !vencimento ? ' border-red-400' : ''}`}
            />
            {tentou && !vencimento && <p role="alert" className="erro">Informe o vencimento da fatura.</p>}
            {temLicenca && (
              <p className="ajuda">
                {soUnico
                  ? 'Vence a fatura desta compra (pagamento único: a licença não renova).'
                  : 'Vence a fatura desta compra e é o 1º vencimento da licença; a renovação fica 1 período (mês ou ano) depois.'}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="compra-forma" className="rotulo">Forma de pagamento</label>
            <select id="compra-forma" value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value as FormaPagamento | '')} className="campo">
              <option value="">Selecione (opcional)</option>
              {Object.entries(ROTULO_FORMA_PAGAMENTO).map(([k, r]) => (
                <option key={k} value={k}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className={`grid grid-cols-1 gap-3 ${soDigital ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
          {!soDigital && (
            <div>
              <label htmlFor="compra-frete" className="rotulo">Frete (opcional)</label>
              <CampoMoeda id="compra-frete" className="campo" valor={frete} onMudar={setFrete} />
            </div>
          )}
          <div>
            <label htmlFor="compra-desconto" className="rotulo">Desconto (opcional)</label>
            <CampoMoeda id="compra-desconto" className="campo" valor={desconto} onMudar={setDesconto} />
          </div>
          <div>
            <label htmlFor="compra-parcelas" className="rotulo">Parcelas</label>
            <input id="compra-parcelas" type="number" min={1} max={60} step={1} value={parcelas} onChange={(e) => setParcelas(Math.min(60, Math.max(1, Math.floor(Number(e.target.value) || 1))))} className="campo" />
            <p className="ajuda">Gera uma fatura por parcela, vencendo mês a mês.</p>
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="rotulo">Valor pago por item *</legend>
          {p.itens.map((orig) => {
            const i = itemComCobranca(orig);
            const fator = fatorDoItem(i);
            const sufixo = i.tipo === 'licenca' ? sufixoCobranca(i.licencaCobranca) : '';
            return (
              <div key={i.id} className="space-y-2">
                <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_10rem]">
                  <span className="text-slate-700">
                    {i.descricao}{' '}
                    <span className="text-slate-500">
                      {i.tipo === 'licenca'
                        ? `· ${i.quantidade} ${i.quantidade === 1 ? 'assento' : 'assentos'}${i.licencaCobranca ? ` · ${ROTULO_COBRANCA[i.licencaCobranca]}` : ''} (1ª cobrança)`
                        : `× ${i.quantidade}`}
                    </span>
                  </span>
                  <span>
                    <label htmlFor={`compra-val-${i.id}`} className="texto-aux">{i.tipo === 'licenca' ? rotuloValorLicenca(i) : 'Unitário'}</label>
                    <CampoPreco
                      id={`compra-val-${i.id}`}
                      valor={valores[i.id]}
                      onMudar={(v) => {
                        setValores({ ...valores, [i.id]: v });
                        setTotais({ ...totais, [i.id]: undefined });
                      }}
                    />
                  </span>
                  <span>
                    <label htmlFor={`compra-total-${i.id}`} className="texto-aux">Total do item{sufixo}</label>
                    <CampoMoeda
                      id={`compra-total-${i.id}`}
                      className="campo campo-sm"
                      valor={valores[i.id] != null ? totalItem(orig) : undefined}
                      onMudar={(v) => {
                        setValores({ ...valores, [i.id]: v != null ? Math.round((v / fator) * 100) / 100 : undefined });
                        setTotais({ ...totais, [i.id]: v });
                      }}
                    />
                  </span>
                </div>
                {/* 23/12: pedido antigo sem cobrança — informada aqui (sugestão pela licença existente ou pelo nome) */}
                {perguntaCobranca.some((x) => x.id === i.id) && (
                  <div className="grid grid-cols-1 gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`compra-cob-${i.id}`} className="texto-aux">Cobrança da licença *</label>
                      <select
                        id={`compra-cob-${i.id}`}
                        value={cobLic[i.id]?.cobranca || ''}
                        onChange={(e) => {
                          setCobLic({ ...cobLic, [i.id]: { ...cobLic[i.id], cobranca: (e.target.value || undefined) as CobrancaLicenca | undefined } });
                          setTotais({ ...totais, [i.id]: undefined });
                        }}
                        className="campo campo-sm"
                      >
                        {!cobLic[i.id]?.cobranca && <option value="">Escolha…</option>}
                        {(Object.keys(ROTULO_COBRANCA) as CobrancaLicenca[]).map((c) => (
                          <option key={c} value={c}>
                            {ROTULO_COBRANCA[c]}
                          </option>
                        ))}
                      </select>
                    </div>
                    {cobLic[i.id]?.cobranca !== 'unico' && (
                      <div>
                        <label htmlFor={`compra-preco-${i.id}`} className="texto-aux">Tipo de preço</label>
                        <select
                          id={`compra-preco-${i.id}`}
                          value={cobLic[i.id]?.precoAssento === false ? 'fechado' : 'assento'}
                          onChange={(e) => {
                            setCobLic({ ...cobLic, [i.id]: { ...cobLic[i.id], precoAssento: e.target.value === 'assento' } });
                            setTotais({ ...totais, [i.id]: undefined });
                          }}
                          className="campo campo-sm"
                        >
                          <option value="assento">Por assento</option>
                          <option value="fechado">Valor fechado do plano</option>
                        </select>
                      </div>
                    )}
                    <p className="ajuda sm:col-span-2">Este pedido foi feito antes da cobrança ser pedida na cotação: informe aqui para o custo recorrente ficar certo.</p>
                  </div>
                )}
              </div>
            );
          })}
          <p className="text-right texto-aux">
            Subtotal {brl(subtotal)}{frete ? ` + frete ${brl(frete)}` : ''}{desconto ? ` − desconto ${brl(desconto)}` : ''} · Total{parcelas > 1 ? ` em ${parcelas} parcelas` : ' da fatura'}: <span className="num font-semibold text-slate-900">{brl(total)}</span>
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

/** Achados 21/44: anexar ou corrigir a NF depois de registrar a compra (Compras ou admin da T.I.) */
const FormNf: React.FC<{ pedido: PedidoCompra; onClose: (sucesso?: string) => void }> = ({ pedido: p, onClose }) => {
  const { corrigirNf, anexarCotacao } = useCompras();
  const [numeroNf, setNumeroNf] = useState(p.numeroNf || '');
  const [nfChave, setNfChave] = useState(p.nfChave || '');
  const [nfArquivo, setNfArquivo] = useState<string | undefined>();
  const [enviando, setEnviando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const cancelar = useDescarte(`nf:${p.id}`, [numeroNf, nfChave, nfArquivo], 'NF não salva', onClose);
  const anexar = async (arquivo?: File) => {
    if (!arquivo) return;
    setErro('');
    setEnviando(true);
    const r = await anexarCotacao(p.id, arquivo);
    setEnviando(false);
    if (r.erro) setErro(`Não foi possível enviar a NF: ${r.erro}`);
    else setNfArquivo(r.caminho);
  };
  const salvar = async () => {
    const numero = numeroNf.trim() !== (p.numeroNf || '') ? numeroNf.trim() : '';
    const chave = nfChave.replace(/\D/g, '') !== (p.nfChave || '').replace(/\D/g, '') ? nfChave.replace(/\D/g, '') : '';
    if (!numero && !chave && !nfArquivo) return setErro('Informe o número, a chave ou o arquivo da NF.');
    if (chave && chave.length !== 44) return setErro('A chave da NF-e tem 44 dígitos.');
    setSalvando(true);
    const r = await corrigirNf(p.id, { numeroNf: numero || undefined, nfChave: chave || undefined, nfArquivo });
    setSalvando(false);
    if (r) setErro(r);
    else onClose(`NF de ${p.codigo} ${p.nfArquivo || p.numeroNf || p.nfChave ? 'corrigida' : 'anexada'}: vale também para o gasto em ${CAMINHO_GASTOS}.`);
  };
  return (
    <Janela
      titulo={p.nfArquivo || p.numeroNf || p.nfChave ? 'Corrigir NF' : 'Anexar NF'}
      subtitulo={`${p.codigo} · ${p.titulo}`}
      tamanho="m"
      onFechar={cancelar}
      rodape={
        <>
          <button type="button" onClick={cancelar} className="btn btn-secundario">
            <X /> Cancelar
          </button>
          <button type="button" disabled={salvando || enviando} onClick={salvar} className="btn btn-primario">
            <Check /> {salvando ? 'Salvando…' : 'Salvar NF'}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="nf-numero" className="rotulo">Número da NF</label>
          <input
            id="nf-numero"
            value={numeroNf}
            onChange={(e) => {
              setNumeroNf(e.target.value);
              setErro('');
            }}
            className="campo"
          />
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
              <Paperclip /> {enviando ? 'Enviando…' : p.nfArquivo ? 'Trocar arquivo da NF' : 'Anexar NF'}
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="sr-only" aria-label="Arquivo da NF" onChange={(e) => anexar(e.target.files?.[0])} />
            </label>
          )}
          {p.nfArquivo && !nfArquivo && (
            <p className="ajuda">
              Atual: <AbrirArquivo caminho={p.nfArquivo} rotulo="Abrir NF" />
            </p>
          )}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="nf-chave" className="rotulo">Chave de acesso da NF-e (44 dígitos)</label>
          <CampoMascara
            id="nf-chave"
            tipo="chave_nfe"
            value={nfChave}
            onChange={(v) => {
              setNfChave(v);
              setErro('');
            }}
          />
        </div>
        {erro && (
          <p role="alert" className="erro sm:col-span-2">
            {erro}
          </p>
        )}
      </div>
    </Janela>
  );
};

/** 23/12: dados de uma licença no recebimento */
interface LicencaRecebimento extends DadosLicencaItem {
  /** Licença nova com preço por assento */
  valorAssento?: number;
  /** Licença nova com valor fechado, ou o novo valor da existente com valor fechado */
  valorTotal?: number;
  renovacao: string;
  atribuir: boolean;
}

interface LinhaRecebimento {
  chave: string;
  itemId: string;
  /** Destino da unidade: '' = estoque, senão o colaborador que recebe a custódia */
  colaboradorId: string;
  categoria: AssetCategory;
  tipoEquipamento: string;
  tag: string;
  serial: string;
  marca: string;
  modelo: string;
  nome: string;
}

/** 23/12: o que o recebimento faz com cada licença (resumo antes de confirmar) */
function efeitoLicenca(
  x: { item: PedidoCompra['itens'][number]; licenca?: { nome: string; assentosTotais: number }; dados: LicencaRecebimento; qtd: number; valorFinal?: number | null },
  nomeDestino?: string
): string {
  if (!x.qtd) return `"${x.item.descricao}": nenhum assento nesta entrega`;
  const c = x.dados.cobranca;
  const valor = x.valorFinal ? ` · ${brl(x.valorFinal)}${sufixoCobranca(c)}` : '';
  const assento = x.dados.atribuir && nomeDestino ? ` · 1 assento para ${nomeDestino}` : '';
  if (x.licenca) return `+${plural(x.qtd, 'assento')} em ${x.licenca.nome} (agora ${x.licenca.assentosTotais + x.qtd})${valor}${assento}`;
  if (c === 'unico') return `Cria a licença "${x.item.descricao}" com ${plural(x.qtd, 'assento')} · pagamento único (sem custo recorrente)${assento}`;
  return `Cria a licença "${x.item.descricao}" com ${plural(x.qtd, 'assento')} · ${c ? ROTULO_COBRANCA[c] : 'cobrança a informar'}${valor}${x.dados.renovacao ? ` · renova em ${formatDate(x.dados.renovacao)}` : ''}${assento}`;
}

/** Campos de configuração conferidos por item: computador e celular completos; monitor só a tela */
const camposConfigDoItem = (categoria: AssetCategory, tipo: string) =>
  categoria === 'hardware' ? camposEspec(false) : ehSmartphone(categoria, tipo) ? camposEspec(true) : /monitor/i.test(tipo) ? camposEspec(false).filter((c) => c.chave === 'Tela') : [];

/**
 * Seção 36 · Recebido com conferência: cada unidade (patrimônio, série, marca, modelo e nome),
 * cada item (configuração, garantia, sistema e valor pago) e o pedido (NF, chave, data,
 * fornecedor e local), com alerta de nome divergente e resumo do que será gravado.
 */
const FormRecebimento: React.FC<{ pedido: PedidoCompra; onClose: (sucesso?: string) => void }> = ({ pedido: p, onClose }) => {
  const { assets, licenses, fornecedores, settings, employees } = useApp();
  const { receberPedido, anexarCotacao } = useCompras();
  const equipamentos = p.itens.filter((i) => i.tipo === 'equipamento');
  // Kit teclado + mouse: cada unidade vira duas peças, cada uma com seu patrimônio (tags seguidas)
  const faltam = (i: PedidoCompra['itens'][number]) => Math.max(0, i.quantidade - (i.quantidadeRecebida ?? 0));
  const totalUnidades = equipamentos.reduce((s, i) => s + faltam(i) * (i.quantidade ? patrimoniosDoItem(i) / i.quantidade : 1), 0);
  const [linhas, setLinhas] = useState<LinhaRecebimento[]>(() => {
    // Achado 12: o patrimônio sugerido segue a série do tipo do item (monitor não leva a série dos notebooks)
    const existentes = assets.map((a) => ({ tag: a.tag, tipo: a.customFields?.tipoEquipamento || tipoDoNome(a.nome, a.categoria) }));
    return equipamentos.flatMap((i) => {
      const pecas = pecasDoItemPedido(i);
      const { tipo: tipoEquip, categoria } = tipoECategoriaDoItem(i);
      // 08/12: com padrão da empresa, a série do tipo vem das Configurações › Patrimônio
      const geradas = padraoValido(settings.padraoTag)
        ? tagsPeloPadrao(existentes, settings.padraoTag, tipoEquip, faltam(i) * pecas.length)
        : proximasTagsDoTipo(existentes, faltam(i) * pecas.length, tipoEquip);
      existentes.push(...geradas.map((tag) => ({ tag, tipo: tipoEquip })));
      let n = 0;
      // Revisão 04/12: sem marca/modelo no item, vale o da opção escolhida (ou da única opção) da cotação
      const marca = i.marca || opcaoDoItem(p, i.id)?.marca || '';
      const modelo = i.modelo || opcaoDoItem(p, i.id)?.modelo || '';
      return Array.from({ length: faltam(i) }, (_, k) =>
        pecas.map((peca, j) => {
          const tipoUnidade = peca ? peca.split(' ')[0] : tipoEquip;
          return {
            chave: `${i.id}-${k}-${j}`,
            itemId: i.id,
            // Destino padrão previsível: a 1ª unidade vai para a pessoa do pedido, as demais para o estoque
            colaboradorId: k === 0 && j === 0 ? p.colaboradorDestinoId || '' : '',
            categoria,
            tipoEquipamento: tipoUnidade,
            tag: geradas[n++],
            serial: '',
            marca,
            modelo,
            // Nome já nasce "tipo marca modelo" (sem divergência nem clique em sugestão)
            nome: marca.trim() && modelo.trim() ? descricaoSugerida(tipoUnidade, marca, modelo) : peca || i.descricao,
          };
        })
      ).flat();
    });
  });
  // Nome editado à mão não é mais trocado; enquanto não, ele acompanha "tipo marca modelo" (sem aviso de divergência)
  const [nomeManual, setNomeManual] = useState<string[]>([]);
  const mudarLinha = (chave: string, campo: keyof LinhaRecebimento, valor: string) => {
    // Achado 22/12: o aviso vermelho some ao corrigir (a conferência roda de novo ao salvar)
    setErro('');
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

  // Achado 12: marca, modelo e nome da unidade 1 para as demais unidades do mesmo item
  // (a garantia já é uma só por item: vale para todas as unidades)
  // Achado 22/12: copia do estado mais recente (o 1º clique, logo depois de digitar a marca, falhava)
  const copiarUnidade1 = (itemId: string) => {
    setErro('');
    setLinhas((ls) => {
      const doIt = ls.filter((l) => l.itemId === itemId);
      const primeira = doIt[0];
      if (!primeira) return ls;
      setNomeManual((s) => (s.includes(primeira.chave) ? [...new Set([...s, ...doIt.map((l) => l.chave)])] : s));
      return ls.map((x) => (x.itemId === itemId && x.chave !== primeira.chave ? { ...x, marca: primeira.marca, modelo: primeira.modelo, nome: primeira.nome } : x));
    });
  };

  // Dados do pedido (uma vez só), vindos do registro da compra
  const [numeroNf, setNumeroNf] = useState(p.numeroNf || '');
  const [nfChave, setNfChave] = useState(p.nfChave || '');
  const [dataCompra, setDataCompra] = useState(p.dataCompra || hoje());
  // Achado 12: sem fornecedor na compra, vale o da opção escolhida (ou única) da cotação
  const [fornecedor, setFornecedor] = useState(() => {
    const daCompra = fornecedores.find((f) => f.id === p.fornecedorId)?.nome || p.lojaCompra;
    if (daCompra) return daCompra;
    const opcao = p.itens.map((i) => opcaoDoItem(p, i.id)).find((o) => o && (o.fornecedorId || o.loja));
    return fornecedores.find((f) => f.id === opcao?.fornecedorId)?.nome || opcao?.loja || '';
  });
  const [localizacao, setLocalizacao] = useState('Estoque de T.I.');
  const [localNovo, setLocalNovo] = useState('');
  const locaisConhecidos = [...new Set(['Estoque de T.I.', ...assets.map((a) => a.localizacaoFisica).filter(Boolean)])].sort();
  // Recebimento parcial/divergência: quanto chegou nesta entrega, por item
  const [qtdEntrega, setQtdEntrega] = useState<Record<string, number>>(() => Object.fromEntries(p.itens.map((i) => [i.id, faltam(i)])));
  const [divergencias, setDivergencias] = useState<Record<string, string>>({});
  const [dataRecebimento, setDataRecebimento] = useState(hoje());
  const [obsRecebimento, setObsRecebimento] = useState('');
  const [anexoRecebimento, setAnexoRecebimento] = useState<string | undefined>();
  const [enviandoAnexo, setEnviandoAnexo] = useState(false);
  const anexarEntrega = async (arquivo?: File) => {
    if (!arquivo) return;
    setEnviandoAnexo(true);
    const r = await anexarCotacao(p.id, arquivo);
    setEnviandoAnexo(false);
    if (r.erro) setErro(`Não foi possível enviar o anexo: ${r.erro}`);
    else setAnexoRecebimento(r.caminho);
  };
  // Linhas visíveis: só as unidades desta entrega (kit: peças por unidade)
  const linhasEntrega = linhas.filter((l) => {
    const doItem = linhas.filter((x) => x.itemId === l.itemId);
    const item = p.itens.find((i) => i.id === l.itemId);
    const pecas = item && item.quantidade ? patrimoniosDoItem(item) / item.quantidade : 1;
    return doItem.indexOf(l) < (qtdEntrega[l.itemId] ?? 0) * pecas;
  });
  const tagsRepetidas = new Set(
    linhasEntrega.map((l) => l.tag.trim().toLowerCase()).filter((t, n, todas) => t && todas.indexOf(t) !== n)
  );
  const tagEmUso = (tag: string) => assets.some((a) => a.tag.trim().toLowerCase() === tag.trim().toLowerCase());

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
  // A3-03/A3-10: sem valor digitado, cada peça leva a sua parte do custo do item (frete e desconto rateados)
  const [valores, setValores] = useState<Record<string, number | undefined>>({});
  const custos = custoDosItens(p);
  const pecasPorUnidade = (i: PedidoCompra['itens'][number]) => (i.quantidade ? patrimoniosDoItem(i) / i.quantidade : 1);
  /** Valor da n-ésima peça desta entrega (as já recebidas ficaram com as primeiras partes) */
  const valorDaPeca = (i: PedidoCompra['itens'][number], n: number) =>
    custos[i.id] != null ? dividirEmPecas(custos[i.id], patrimoniosDoItem(i))[(i.quantidadeRecebida ?? 0) * pecasPorUnidade(i) + n] : undefined;

  const [erro, setErro] = useState('');
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const outros = p.itens.filter((i) => i.tipo !== 'equipamento');
  // Seção 14: acessório sem item de estoque vira item novo (marcado por padrão)
  const [criarEstoque, setCriarEstoque] = useState<string[]>(() => outros.filter((i) => i.tipo === 'acessorio' && !i.estoqueItemId).map((i) => i.id));

  // 23/12 · Licenças: existente soma assentos (valor por assento automático; fechado pede o novo valor),
  // nova é criada com cobrança, valor e renovação; pedido antigo sem cobrança informa aqui
  const licItens = p.itens.filter((i) => i.tipo === 'licenca');
  const soLicencasRec = licItens.length > 0 && licItens.length === p.itens.length;
  const destino =employees.find((e) => e.id === p.colaboradorDestinoId && e.status !== 'desligado');
  // A3-04/A3-R1: licença criada por este pedido, ou item que já teve entrega: o valor do plano já inclui a compra
  const acrescimoNoPlano = (i: PedidoCompra['itens'][number], l: { pedidoId?: string }) => l.pedidoId === p.id || (i.quantidadeRecebida ?? 0) > 0;
  const [dadosLic, setDadosLic] = useState<Record<string, LicencaRecebimento>>(() =>
    Object.fromEntries(
      licItens.map((i) => {
        const l = licenses.find((x) => x.id === i.licencaId);
        const d = dadosLicencaDoItem(i, l);
        const qtd = faltam(i);
        return [
          i.id,
          {
            ...d,
            valorAssento: i.valorUnitario,
            // Existente com valor fechado: atual + o acréscimo da compra; nova com valor fechado: o valor do plano
            valorTotal: l
              ? licencaDepois(l, qtd, totalDoItem({ ...i, quantidade: qtd }, i.valorUnitario), acrescimoNoPlano(i, l)).sugerido
              : i.valorUnitario
                ? totalDoItem({ ...i, quantidade: qtd, licencaCobranca: d.cobranca, licencaPrecoAssento: d.precoAssento }, i.valorUnitario)
                : undefined,
            renovacao: renovacaoSugerida(p.vencimento, d.cobranca),
            atribuir: !!destino && !l?.colaboradoresIds.includes(destino.id),
          },
        ];
      })
    )
  );
  const mudarLic = (itemId: string, mud: Partial<LicencaRecebimento>) => {
    setErro('');
    setDadosLic((x) => {
      const atual = { ...x[itemId], ...mud };
      // Trocou a cobrança: a renovação sugerida acompanha (1º vencimento + 1 período)
      if (mud.cobranca !== undefined) atual.renovacao = renovacaoSugerida(p.vencimento, mud.cobranca);
      return { ...x, [itemId]: atual };
    });
  };
  /** O que cada licença vira depois desta entrega (texto do resumo e o que vai para o banco) */
  const planoLic = licItens.map((i) => {
    const l = licenses.find((x) => x.id === i.licencaId);
    const d = dadosLic[i.id];
    const qtd = qtdEntrega[i.id] ?? 0;
    const dep = l ? licencaDepois(l, qtd, totalDoItem({ ...i, quantidade: qtd }, i.valorUnitario), acrescimoNoPlano(i, l)) : null;
    // A3-08: todos os assentos pelo preço da compra = o total pago do item (100 em 3, não 99,99)
    const porAssento = d.valorAssento == null ? undefined : qtd === i.quantidade ? totalCompradoDoItem({ ...i, licencaPrecoAssento: true }, d.valorAssento) : Math.round(d.valorAssento * qtd * 100) / 100;
    const novaTotal = !l && d.cobranca && d.cobranca !== 'unico' ? (d.precoAssento ? porAssento : d.valorTotal) : undefined;
    // Licença por assento criada por este pedido: completando os assentos, vale o total pago
    const fechado = l ? totalFechadoDaLicenca(p.id, i, l, qtd) : undefined;
    return { item: i, licenca: l, dados: d, qtd, depois: dep && fechado != null ? { ...dep, valor: fechado } : dep, valorFinal: l ? (dep?.automatico ? (fechado ?? dep.valor) : d.valorTotal) : novaTotal };
  });

  // Sugestões por item: garantia (ativo igual ou 12 meses) e sistema operacional (pela marca)
  const doItem = equipamentos.map((i) => {
    const ls = linhasEntrega.filter((l) => l.itemId === i.id);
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
  const divergentes = linhasEntrega.filter((l) => nomeDivergente(l.nome, l.marca, l.modelo));
  const faltando = (l: LinhaRecebimento, campo: 'tag' | 'serial' | 'marca' | 'modelo' | 'nome') =>
    tentou && !l[campo].trim() && (campo !== 'serial' || serieObrigatoria(l));
  const classeCampo = (falta: boolean) => `campo campo-sm${falta ? ' border-red-400' : ''}`;

  const unidadesEntrega = linhasEntrega.length;
  const completo = p.itens.every((i) => (i.quantidadeRecebida ?? 0) + (qtdEntrega[i.id] ?? 0) >= i.quantidade);
  const efeitos = [
    ...(unidadesEntrega
      ? [
          `Cria ${plural(unidadesEntrega, 'equipamento')}: ${linhasEntrega.filter((l) => !l.colaboradorId).length} em "${localizacao}" e ${linhasEntrega.filter((l) => l.colaboradorId).length} já ${linhasEntrega.filter((l) => l.colaboradorId).length === 1 ? 'entregue' : 'entregues'} ao colaborador escolhido, ${dadosConferidosRecebimento(!!(numeroNf.trim() || nfChave.replace(/\D/g, '')))}`,
        ]
      : []),
    completo ? 'O pedido passa a Recebido.' : 'Recebimento parcial: o pedido continua Comprado, esperando o restante.',
    ...outros.map((i) =>
      i.tipo === 'acessorio'
        ? i.estoqueItemId
          ? `Entrada de ${qtdEntrega[i.id] ?? 0} em "${i.descricao}" no estoque`
          : criarEstoque.includes(i.id)
            ? `Cria "${i.descricao}"${i.marca ? ` (${[i.marca, i.modelo].filter(Boolean).join(' ')})` : ''} no estoque com ${plural(qtdEntrega[i.id] ?? 0, 'unidade')}`
            : `"${i.descricao}": sem item de estoque ligado (nada muda no estoque)`
        : i.tipo === 'licenca'
          ? efeitoLicenca(planoLic.find((x) => x.item.id === i.id)!, destino?.nome)
          : `"${i.descricao}": serviço (nada entra no inventário)`
    ),
  ];

  const cancelar = useDescarte(
    `recebimento:${p.id}`,
    [linhas, numeroNf, nfChave, dataCompra, fornecedor, localizacao, qtdEntrega, divergencias, dataRecebimento, obsRecebimento, anexoRecebimento, config, garantiaManual, soManual, valores, criarEstoque, dadosLic],
    'Recebimento não registrado',
    onClose
  );

  const salvar = async () => {
    setTentou(true);
    setErro('');
    if (p.itens.every((i) => (qtdEntrega[i.id] ?? 0) === 0) && !Object.values(divergencias).some((d) => d.trim()))
      return setErro('Informe ao menos uma unidade recebida ou registre a divergência.');
    if (tagsRepetidas.size) return setErro('Há patrimônios repetidos nesta entrega. Cada unidade tem o seu.');
    const emUso = linhasEntrega.find((l) => l.tag.trim() && tagEmUso(l.tag));
    if (emUso) return setErro(`O patrimônio ${emUso.tag} já está em uso em outro equipamento.`);
    // Achado 6: todos os campos que faltam, de uma vez (série incluída), e o foco vai ao primeiro
    const faltas: string[] = [];
    const foco = { campo: '' };
    const exigir = (lista: string[], falta: boolean, rotulo: string, campoId: string) => {
      if (!falta) return;
      lista.push(rotulo);
      foco.campo ||= campoId;
    };
    for (const d of doItem) {
      d.linhas.forEach((l, n) => {
        const campos: string[] = [];
        exigir(campos, !l.tag.trim(), 'patrimônio', `rec-tag-${l.chave}`);
        exigir(campos, serieObrigatoria(l) && !l.serial.trim(), 'número de série', `rec-serie-${l.chave}`);
        exigir(campos, !l.marca.trim(), 'marca', `rec-marca-${l.chave}`);
        exigir(campos, !l.modelo.trim(), 'modelo', `rec-modelo-${l.chave}`);
        exigir(campos, !l.nome.trim(), 'nome', `rec-nome-${l.chave}`);
        if (campos.length) faltas.push(`${d.item.descricao}, unidade ${n + 1}${l.tag.trim() ? ` (${l.tag.trim()})` : ''}: ${campos.join(', ')}`);
      });
    }
    exigir(faltas, !!unidadesEntrega && !dataCompra, 'data da compra', 'rec-data');
    exigir(faltas, !dataRecebimento, 'data do recebimento', 'rec-data-recebimento');
    for (const x of planoLic.filter((y) => y.qtd > 0)) {
      const nomeLic = x.licenca?.nome || x.item.descricao;
      if (x.licenca) {
        exigir(faltas, !x.depois?.automatico && !(x.dados.valorTotal && x.dados.valorTotal > 0), `novo valor de ${nomeLic}`, `rec-lic-total-${x.item.id}`);
      } else {
        exigir(faltas, !x.dados.cobranca, `cobrança de ${nomeLic}`, `rec-lic-cob-${x.item.id}`);
        if (x.dados.cobranca && x.dados.cobranca !== 'unico') {
          exigir(faltas, !(x.valorFinal && x.valorFinal > 0), `valor de ${nomeLic}`, x.dados.precoAssento ? `rec-lic-assento-${x.item.id}` : `rec-lic-total-${x.item.id}`);
          exigir(faltas, !x.dados.renovacao, `renovação de ${nomeLic}`, `rec-lic-renova-${x.item.id}`);
        }
      }
    }
    if (faltas.length) {
      setErro(`Falta preencher — ${faltas.join('; ')}.${unidadesEntrega ? ' Só mouse, teclado, fone e webcam podem ficar sem série.' : ''}`);
      if (foco.campo) {
        const alvo = document.getElementById(foco.campo);
        alvo?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        alvo?.focus({ preventScroll: true });
      }
      return;
    }
    const chave = nfChave.replace(/\D/g, '');
    if (chave && chave.length !== 44) return setErro('A chave da NF-e tem 44 dígitos.');
    const garantiaAntes = doItem.find((d) => d.garantia && d.garantia < dataCompra);
    if (garantiaAntes) return setErro(`A garantia de "${garantiaAntes.item.descricao}" termina antes da data da compra.`);
    const ok = await confirmar({
      titulo: `Registrar o recebimento de ${p.codigo}?`,
      mensagem: `${efeitos.join('\n')}${divergentes.length ? `\n\n${plural(divergentes.length, 'equipamento')} com nome diferente da marca e do modelo.` : ''}\n\nDepois de registrado, correções se fazem no cadastro do equipamento, no estoque ou na licença.`,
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
      ativos: linhasEntrega.map((l) => {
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
          valorCompra: valores[l.itemId] ?? (d ? valorDaPeca(d.item, d.linhas.indexOf(l)) : undefined),
          colaboradorId: l.colaboradorId || undefined,
        };
      }),
      criarEstoque,
      licencas: planoLic
        .filter((x) => x.qtd > 0)
        .map((x) => ({
          itemId: x.item.id,
          ...(x.licenca
            ? { valorTotal: x.depois?.automatico ? undefined : x.dados.valorTotal }
            : {
                cobranca: x.dados.cobranca,
                precoAssento: x.dados.precoAssento,
                renovacaoAuto: x.dados.renovacaoAuto,
                valorTotal: x.valorFinal ?? undefined,
                renovacao: x.dados.cobranca === 'unico' ? undefined : x.dados.renovacao || undefined,
              }),
          atribuir: x.dados.atribuir && destino ? destino.id : undefined,
        })),
      itensRecebimento: p.itens.map((i) => ({
        itemId: i.id,
        quantidade: qtdEntrega[i.id] ?? 0,
        divergencia: divergencias[i.id]?.trim() || undefined,
      })),
      dataRecebimento,
      observacao: obsRecebimento.trim() || undefined,
      anexo: anexoRecebimento,
    });
    setSalvando(false);
    if (r) setErro(r);
    else {
      // Achado 22/12: diz quais patrimônios (etiquetas) foram criados
      const tags = linhasEntrega.map((l) => l.tag.trim()).filter(Boolean);
      const etiquetas = tags.length ? ` Patrimônios: ${tags.join(', ')}.` : '';
      const lics = planoLic.filter((x) => x.qtd > 0).length;
      const criadas = planoLic.filter((x) => x.qtd > 0 && !x.licenca).map((x) => `"${x.item.descricao}"`);
      const somadas = planoLic.filter((x) => x.qtd > 0 && x.licenca).map((x) => `"${x.licenca!.nome}"`);
      const textoLic = lics
        ? ` ${[
            criadas.length ? `${criadas.length === 1 ? 'Licença criada' : 'Licenças criadas'}: ${criadas.join(', ')}.` : '',
            somadas.length ? `Assentos somados em ${somadas.join(', ')}.` : '',
          ]
            .filter(Boolean)
            .join(' ')} Veja em Softwares e licenças (link na ficha do pedido).`
        : '';
      onClose(
        completo
          ? `Recebimento de ${p.codigo} registrado: ${unidadesEntrega || !lics ? `${plural(unidadesEntrega, 'equipamento criado', 'equipamentos criados')} e ` : ''}pedido Recebido.${etiquetas}${textoLic}`
          : `Recebimento parcial de ${p.codigo} registrado. O pedido continua aberto esperando o restante.${etiquetas}${textoLic}`
      );
    }
  };

  return (
    <Janela
      titulo="Registrar recebimento"
      subtitulo={`${p.codigo} · ${p.titulo}`}
      tamanho={totalUnidades ? 'g' : 'm'}
      onFechar={cancelar}
      rodape={
        // Achado 6: o erro fica junto do botão (antes ficava no fim do conteúdo, fora da vista)
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {erro && (
            <p role="alert" className="erro mr-auto min-w-0 flex-1 basis-full text-left sm:basis-0">
              {erro}
            </p>
          )}
          <button type="button" onClick={cancelar} className="btn btn-secundario">
            <X /> Cancelar
          </button>
          <button type="button" disabled={salvando} onClick={salvar} className="btn btn-primario">
            <PackageCheck /> {salvando ? 'Registrando…' : completo ? 'Registrar recebimento' : 'Registrar recebimento parcial'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <section className="cartao space-y-3 p-4">
          <h3 className="secao-titulo">Conferência da entrega</h3>
          <p className="ajuda">{soLicencasRec ? 'Informe quantos assentos foram ativados. Se faltou ativar algum ou veio diferente do comprado, registre a divergência: o pedido fica aberto esperando o restante.' : 'Informe quanto chegou nesta entrega. Se faltou, veio errado ou avariado, registre a divergência: o pedido fica aberto esperando o restante.'}</p>
          {p.itens.map((i) => (
            <div key={i.id} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_minmax(0,1.4fr)]">
              <span className="text-slate-700">
                {i.descricao}{' '}
                <span className="texto-aux">
                  {(i.quantidadeRecebida ?? 0) > 0 ? `${i.quantidadeRecebida} de ${i.quantidade} já recebido(s) · ` : ''}
                  {i.tipo === 'licenca' ? 'ativando agora' : 'chegando agora'} {qtdEntrega[i.id] ?? 0} de {faltam(i)} que faltava(m)
                  {faltam(i) - (qtdEntrega[i.id] ?? 0) > 0 ? ` · restam ${faltam(i) - (qtdEntrega[i.id] ?? 0)} depois desta entrega` : ' · completa o pedido'}
                </span>
              </span>
              <span>
                <label htmlFor={`rec-qtd-${i.id}`} className="texto-aux">{i.tipo === 'licenca' ? 'Assentos ativados agora' : 'Chegaram agora'}</label>
                <input
                  id={`rec-qtd-${i.id}`}
                  type="number"
                  min={0}
                  max={faltam(i)}
                  step={1}
                  value={qtdEntrega[i.id] ?? 0}
                  onChange={(e) => setQtdEntrega({ ...qtdEntrega, [i.id]: Math.min(faltam(i), Math.max(0, Math.floor(Number(e.target.value) || 0))) })}
                  className="campo campo-sm"
                />
              </span>
              <span>
                <label htmlFor={`rec-div-${i.id}`} className="texto-aux">Divergência (opcional)</label>
                <input
                  id={`rec-div-${i.id}`}
                  value={divergencias[i.id] || ''}
                  onChange={(e) => setDivergencias({ ...divergencias, [i.id]: e.target.value })}
                  placeholder={i.tipo === 'licenca' ? 'Ex.: só 1 de 2 assentos ativado; plano diferente do comprado' : 'Ex.: chegou 1 de 2; um veio avariado'}
                  className="campo campo-sm"
                />
              </span>
            </div>
          ))}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="rec-data-recebimento" className="rotulo">{soLicencasRec ? 'Data da ativação *' : 'Data do recebimento *'}</label>
              <input id="rec-data-recebimento" type="date" value={dataRecebimento} max={hoje()} onChange={(e) => setDataRecebimento(e.target.value)} className="campo" />
            </div>
            <div>
              <label htmlFor="rec-obs" className="rotulo">Observação (opcional)</label>
              <input id="rec-obs" value={obsRecebimento} onChange={(e) => setObsRecebimento(e.target.value)} placeholder={soLicencasRec ? 'Ex.: chave enviada por e-mail ao responsável' : 'Ex.: caixa amassada, conferir'} className="campo" />
            </div>
            <div>
              <span className="rotulo">Anexo da entrega (opcional)</span>
              {anexoRecebimento ? (
                <span className="inline-flex items-center gap-1">
                  <AbrirArquivo caminho={anexoRecebimento} rotulo="Abrir anexo" />
                  <button type="button" onClick={() => setAnexoRecebimento(undefined)} className="btn btn-sm btn-discreto">
                    Trocar
                  </button>
                </span>
              ) : (
                <label className="btn btn-secundario cursor-pointer">
                  <Paperclip /> {enviandoAnexo ? 'Enviando…' : 'Anexar foto/documento'}
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="sr-only" onChange={(e) => anexarEntrega(e.target.files?.[0])} />
                </label>
              )}
            </div>
          </div>
          <p className="ajuda">Acompanhamento: Compras e quem pediu veem o recebimento no pedido; o colaborador que recebe um equipamento vê a custódia na ficha dele.</p>
        </section>
        {planoLic.length > 0 && (
          <section className="cartao space-y-3 p-4" aria-label="Licenças">
            <h3 className="secao-titulo">Licenças</h3>
            <p className="ajuda">Ao registrar, a licença existente ganha os assentos e a nova é criada em Softwares e licenças, ligada a este pedido.</p>
            {planoLic.map((x) => {
              const i = x.item;
              const d = x.dados;
              const sufixo = sufixoCobranca(d.cobranca);
              return (
                <fieldset key={i.id} className="space-y-2 rounded-md border border-slate-200 p-3">
                  <legend className="px-1 font-semibold text-slate-900">
                    {x.licenca ? `${x.licenca.nome} (licença existente)` : `${i.descricao} (licença nova)`}
                  </legend>
                  {x.licenca ? (
                    <>
                      <p className="text-slate-700">
                        Hoje {plural(x.licenca.assentosTotais, 'assento')}
                        {x.licenca.valorMensal > 0 ? ` · ${brl(x.licenca.valorMensal)}${sufixo}` : ''} → depois {plural(x.licenca.assentosTotais + x.qtd, 'assento')}
                        {x.depois?.automatico && x.depois.valor ? ` · ${brl(x.depois.valor)}${sufixo} (preço por assento)` : ''}
                      </p>
                      {x.depois && !x.depois.automatico && (
                        <div className="sm:w-72">
                          <label htmlFor={`rec-lic-total-${i.id}`} className="rotulo">Novo valor da licença{sufixo} *</label>
                          <CampoMoeda id={`rec-lic-total-${i.id}`} className="campo" valor={d.valorTotal} onMudar={(v) => mudarLic(i.id, { valorTotal: v })} />
                          <p className="ajuda">
                            Valor fechado do plano: confira na fatura do fornecedor.{' '}
                            {acrescimoNoPlano(i, x.licenca) ? 'O valor atual já inclui esta compra: mantenha, a não ser que o plano tenha mudado.' : 'Sugestão: o atual + os assentos novos pelo preço da compra.'}
                          </p>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <label htmlFor={`rec-lic-cob-${i.id}`} className="rotulo">Cobrança *</label>
                        <select
                          id={`rec-lic-cob-${i.id}`}
                          value={d.cobranca || ''}
                          onChange={(e) => mudarLic(i.id, { cobranca: (e.target.value || undefined) as CobrancaLicenca | undefined })}
                          className="campo"
                        >
                          {!d.cobranca && <option value="">Escolha…</option>}
                          {(Object.keys(ROTULO_COBRANCA) as CobrancaLicenca[]).map((c) => (
                            <option key={c} value={c}>
                              {ROTULO_COBRANCA[c]}
                            </option>
                          ))}
                        </select>
                      </div>
                      {d.cobranca && d.cobranca !== 'unico' && (
                        <>
                          <div>
                            <label htmlFor={`rec-lic-preco-${i.id}`} className="rotulo">Tipo de preço</label>
                            <select id={`rec-lic-preco-${i.id}`} value={d.precoAssento ? 'assento' : 'fechado'} onChange={(e) => mudarLic(i.id, { precoAssento: e.target.value === 'assento' })} className="campo">
                              <option value="assento">Por assento</option>
                              <option value="fechado">Valor fechado do plano</option>
                            </select>
                          </div>
                          {d.precoAssento ? (
                            <div>
                              <label htmlFor={`rec-lic-assento-${i.id}`} className="rotulo">Valor por assento{sufixo} *</label>
                              <CampoMoeda id={`rec-lic-assento-${i.id}`} className="campo" valor={d.valorAssento} onMudar={(v) => mudarLic(i.id, { valorAssento: v })} />
                              {x.valorFinal ? <p className="ajuda">Total: {brl(x.valorFinal)}{sufixo}</p> : null}
                            </div>
                          ) : (
                            <div>
                              <label htmlFor={`rec-lic-total-${i.id}`} className="rotulo">Valor do plano{sufixo} *</label>
                              <CampoMoeda id={`rec-lic-total-${i.id}`} className="campo" valor={d.valorTotal} onMudar={(v) => mudarLic(i.id, { valorTotal: v })} />
                            </div>
                          )}
                          <div>
                            <label htmlFor={`rec-lic-renova-${i.id}`} className="rotulo">Renovação *</label>
                            <input id={`rec-lic-renova-${i.id}`} type="date" value={d.renovacao} onChange={(e) => mudarLic(i.id, { renovacao: e.target.value })} className="campo" />
                            <p className="ajuda">1º vencimento{p.vencimento ? ` (${formatDate(p.vencimento)})` : ''} + 1 {d.cobranca === 'anual' ? 'ano' : 'mês'}.</p>
                          </div>
                          <label className="inline-flex items-center gap-2 text-slate-700 lg:col-span-4">
                            <input type="checkbox" checked={d.renovacaoAuto} onChange={(e) => mudarLic(i.id, { renovacaoAuto: e.target.checked })} /> Renovação automática
                          </label>
                        </>
                      )}
                      {d.cobranca === 'unico' && <p className="ajuda sm:col-span-3">Pagamento único: a licença entra sem custo recorrente; o custo fica no gasto deste pedido.</p>}
                    </div>
                  )}
                  {destino && !x.licenca?.colaboradoresIds.includes(destino.id) && (
                    <label className="inline-flex items-center gap-2 text-slate-700">
                      <input type="checkbox" checked={d.atribuir} onChange={(e) => mudarLic(i.id, { atribuir: e.target.checked })} /> Dar 1 assento a {destino.nome} (para quem é o pedido)
                    </label>
                  )}
                </fieldset>
              );
            })}
          </section>
        )}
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
                  <CampoSugestoes id="rec-forn" value={fornecedor} onChange={setFornecedor} sugestoes={fornecedores.filter((f) => f.ativo).map((f) => f.nome)} className="campo" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="rec-local" className="rotulo">Onde ficam os do estoque</label>
                  <select
                    id="rec-local"
                    value={locaisConhecidos.includes(localizacao) ? localizacao : '__novo'}
                    onChange={(e) => setLocalizacao(e.target.value === '__novo' ? localNovo : e.target.value)}
                    className="campo"
                  >
                    {locaisConhecidos.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                    <option value="__novo">Outro local…</option>
                  </select>
                  {!locaisConhecidos.includes(localizacao) && (
                    <input
                      aria-label="Nome do novo local"
                      value={localNovo}
                      onChange={(e) => {
                        setLocalNovo(e.target.value);
                        setLocalizacao(e.target.value);
                      }}
                      placeholder="Nome do local (ex.: Almoxarifado 2)"
                      className="campo mt-2"
                    />
                  )}
                  {/* Item 25: nome quase igual a um local existente — só avisa, não bloqueia */}
                  {!locaisConhecidos.includes(localizacao) && localParecido(localNovo, locaisConhecidos.map((nome) => ({ nome }))) && (
                    <p role="status" className="mt-1 text-sm text-amber-800">
                      Já existe o local &quot;{localParecido(localNovo, locaisConhecidos.map((nome) => ({ nome })))?.nome}&quot;, com nome quase igual. Escolha-o na lista
                      ou mantenha o nome para criar um novo.
                    </p>
                  )}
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
                      <CampoSugestoes
                        id={`rec-cfg-${d.item.id}-${c.chave}`}
                        sugestoes={c.sugestoes}
                        value={config[d.item.id]?.[c.chave] || ''}
                        placeholder={`Ex.: ${c.exemplo}`}
                        onChange={(v) => setConfig({ ...config, [d.item.id]: { ...config[d.item.id], [c.chave]: v } })}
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
                      <CampoSugestoes id={`rec-so-${d.item.id}`} sugestoes={SISTEMAS_OPERACIONAIS} value={d.so} onChange={(v) => setSoManual({ ...soManual, [d.item.id]: v })} className="campo" />
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem] sm:items-center">
                  <span>
                    <label htmlFor={`rec-val-${d.item.id}`} className="text-slate-700">
                      Valor pago por {pecasPorUnidade(d.item) > 1 ? 'peça' : 'unidade'}
                    </label>
                    {valores[d.item.id] === undefined && custos[d.item.id] > 0 && (pecasPorUnidade(d.item) > 1 || !!p.compraFrete || !!p.compraDesconto || d.item.valorTotalPago != null) && (
                      <span className="ajuda block">
                        Item: {brl(custos[d.item.id])}
                        {p.compraFrete || p.compraDesconto ? ' já com frete/desconto rateados' : ''}, dividido por {patrimoniosDoItem(d.item)} {pecasPorUnidade(d.item) > 1 ? 'peças' : 'unidades'}. Sobra de centavos vai nas primeiras.
                      </span>
                    )}
                  </span>
                  <CampoMoeda id={`rec-val-${d.item.id}`} className="campo campo-sm" valor={valores[d.item.id] ?? valorDaPeca(d.item, 0)} onMudar={(v) => setValores({ ...valores, [d.item.id]: v })} />
                </div>
                <fieldset className="space-y-2">
                  <legend className="rotulo">Cada unidade</legend>
                  {d.linhas.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => copiarUnidade1(d.item.id)}
                        disabled={!d.linhas[0].marca.trim() && !d.linhas[0].modelo.trim() && !d.linhas[0].nome.trim()}
                        className="btn btn-sm btn-secundario"
                      >
                        Copiar a unidade 1 para todas
                      </button>
                      <span className="texto-aux">Marca, modelo e nome. Patrimônio, série e destino são de cada unidade; a garantia acima vale para todas.</span>
                    </div>
                  )}
                  {p.colaboradorDestinoId && d.linhas.length > 1 && (
                    <p className="ajuda">Destino padrão: a unidade 1 vai para a pessoa do pedido e as demais para o estoque. Troque abaixo se for diferente.</p>
                  )}
                  {d.linhas.map((l, idxUnidade) => {
                    const divergente = nomeDivergente(l.nome, l.marca, l.modelo);
                    const sugestao = sugestaoNome(l);
                    const obrigatoria = serieObrigatoria(l);
                    return (
                      <div key={l.chave} className={`space-y-2 rounded-lg border p-2 ${divergente ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
                        <p className="texto-aux font-semibold">Unidade {idxUnidade + 1} de {d.linhas.length}</p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[8rem_10rem_8rem_9rem_minmax(0,1fr)] lg:items-end">
                          <div>
                            <label htmlFor={`rec-tag-${l.chave}`} className="texto-aux">Patrimônio<span aria-hidden="true"> *</span></label>
                            <input id={`rec-tag-${l.chave}`} value={l.tag} aria-invalid={faltando(l, 'tag')} onChange={(e) => mudarLinha(l.chave, 'tag', e.target.value)} className={`${classeCampo(faltando(l, 'tag'))} font-mono`} />
                          </div>
                          <div>
                            <label htmlFor={`rec-serie-${l.chave}`} className="texto-aux">
                              {obrigatoria ? (<>Número de série<span aria-hidden="true"> *</span></>) : 'Número de série (opcional)'}
                            </label>
                            <input id={`rec-serie-${l.chave}`} value={l.serial} aria-invalid={faltando(l, 'serial')} onChange={(e) => mudarLinha(l.chave, 'serial', e.target.value)} className={`${classeCampo(faltando(l, 'serial'))} font-mono`} />
                          </div>
                          <div>
                            <label htmlFor={`rec-marca-${l.chave}`} className="texto-aux">Marca<span aria-hidden="true"> *</span></label>
                            <CampoSugestoes id={`rec-marca-${l.chave}`} sugestoes={d.marcas} value={l.marca} aria-invalid={faltando(l, 'marca')} onChange={(v) => mudarLinha(l.chave, 'marca', v)} className={classeCampo(faltando(l, 'marca'))} />
                          </div>
                          <div>
                            <label htmlFor={`rec-modelo-${l.chave}`} className="texto-aux">Modelo<span aria-hidden="true"> *</span></label>
                            <input id={`rec-modelo-${l.chave}`} value={l.modelo} aria-invalid={faltando(l, 'modelo')} onChange={(e) => mudarLinha(l.chave, 'modelo', e.target.value)} className={classeCampo(faltando(l, 'modelo'))} />
                          </div>
                          <div>
                            <label htmlFor={`rec-nome-${l.chave}`} className="texto-aux">Nome</label>
                            <input id={`rec-nome-${l.chave}`} value={l.nome} aria-invalid={faltando(l, 'nome') || divergente} onChange={(e) => mudarLinha(l.chave, 'nome', e.target.value)} className={classeCampo(faltando(l, 'nome'))} />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label htmlFor={`rec-destino-${l.chave}`} className="texto-aux">Destino desta unidade</label>
                          <select
                            id={`rec-destino-${l.chave}`}
                            value={l.colaboradorId}
                            onChange={(e) => mudarLinha(l.chave, 'colaboradorId', e.target.value)}
                            className="campo campo-sm w-auto"
                          >
                            <option value="">Estoque ({localizacao || 'Estoque de T.I.'})</option>
                            {employees
                              .filter((e) => e.status !== 'desligado')
                              .sort((a, b) => a.nome.localeCompare(b.nome))
                              .map((e) => (
                                <option key={e.id} value={e.id}>
                                  Entregar a {e.nome}
                                  {e.id === p.colaboradorDestinoId ? ' (pessoa do pedido)' : ''}
                                </option>
                              ))}
                          </select>
                          {l.colaboradorId && <span className="texto-aux">Nasce em uso, com custódia registrada.</span>}
                        </div>
                        {(tagsRepetidas.has(l.tag.trim().toLowerCase()) || (l.tag.trim() && tagEmUso(l.tag))) && (
                          <p role="alert" className="erro">
                            {tagsRepetidas.has(l.tag.trim().toLowerCase())
                              ? 'Patrimônio repetido nesta entrega: cada unidade tem o seu.'
                              : `O patrimônio ${l.tag} já está em uso em outro equipamento.`}
                          </p>
                        )}
                        {divergente && (
                          <p role="status" className="flex flex-wrap items-center gap-2 text-amber-900">
                            <span>
                              O nome não bate com {l.marca} {l.modelo}. Sugestão: <span className="font-semibold">{sugestao}</span>.
                            </span>
                            <button type="button" onClick={() => mudarLinha(l.chave, 'nome', sugestao)} className="btn btn-sm btn-secundario">
                              <Check /> Usar a sugestão
                            </button>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </fieldset>
              </section>
            ))}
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
                  {plural(divergentes.length, 'equipamento')} com nome diferente da marca e do modelo (destacados acima).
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
      </div>
    </Janela>
  );
};

/** 23/12: quem aprova vê que a licença se repete (por mês ou por ano), não só a 1ª cobrança */
const CustoRecorrenteItem: React.FC<{ item: PedidoCompra['itens'][number]; unitario: number }> = ({ item: i, unitario }) => {
  const c = i.licencaCobranca;
  if (c === 'unico') return <p className="texto-aux">Pagamento único: sem custo recorrente.</p>;
  const r = custoRecorrente(c, totalDoItem(i, unitario));
  if (!c) return <p className="texto-aux">Cobrança da licença ainda não informada (mensal, anual ou único): é pedida no registro da compra.</p>;
  if (!r) return null;
  return (
    <p className="texto-aux">
      Custo recorrente: <span className="num font-semibold text-slate-900">{brl(r.porPeriodo)}{sufixoCobranca(c)}</span>
      {c === 'mensal' ? <> · <span className="num">{brl(r.em12Meses)}</span> em 12 meses</> : ' (renova todo ano)'}
    </p>
  );
};

/** Registrar a aprovação: resumo com item/opção/total, troca de opção e aprovador válido */
const FormAprovacao: React.FC<{ pedido: PedidoCompra; impacto: ReturnType<typeof impactoNoOrcamento> | null; onClose: () => void }> = ({ pedido: p, impacto, onClose }) => {
  const { pessoasAprovacao, registrarAprovacao } = useCompras();
  const { fornecedores } = useApp();
  const [aprovador, setAprovador] = useState(p.gestorId && p.gestorId !== p.solicitanteId ? p.gestorId : '');
  const [forma, setForma] = useState<FormaAprovacao | ''>('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  // Opção escolhida por item (começa na recomendada; dá para trocar aqui)
  const [escolhidas, setEscolhidas] = useState<Record<string, string>>(() =>
    Object.fromEntries(p.itens.map((i) => [i.id, opcaoEscolhida(p, i.id)?.id || opcoesDoItem(p, i.id)[0]?.id || '']).filter(([, v]) => v))
  );
  const total = p.itens.reduce((soma, i) => {
    const o = opcoesDoItem(p, i.id).find((x) => x.id === escolhidas[i.id]);
    return soma + totalDoItem(i, o?.valor || i.valorUnitario || 0);
  }, 0);
  const periodosMistos = new Set(p.itens.map((i) => (i.tipo === 'licenca' ? i.licencaCobranca || 'mensal' : 'unico'))).size > 1;
  const cancelar = useDescarte(`aprovacao:${p.id}`, [aprovador, forma, obs, escolhidas], 'Aprovação não registrada', onClose);
  const salvar = async () => {
    setTentou(true);
    if (!aprovador) return setErro('Escolha quem aprovou.');
    if (!forma) return setErro('Diga como foi a aprovação.');
    setErro('');
    setSalvando(true);
    const r = await registrarAprovacao(p.id, aprovador, forma, obs, escolhidas);
    setSalvando(false);
    if (r) setErro(r);
    else onClose();
  };
  return (
    <Janela
      titulo="Registrar aprovação"
      subtitulo={`${p.codigo} · ${p.titulo}`}
      tamanho="m"
      onFechar={cancelar}
      rodape={
        <>
          <button type="button" onClick={cancelar} className="btn btn-secundario">
            <X /> Cancelar
          </button>
          <button type="button" disabled={salvando} onClick={salvar} className="btn btn-primario">
            <Check /> {salvando ? 'Registrando…' : `Aprovado: seguir para compra (${brl(total)})`}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <section className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3" aria-label="Resumo do que será aprovado">
          <p className="font-semibold text-slate-900">O que será aprovado</p>
          {p.itens.map((i) => (
            <div key={i.id} className="space-y-1">
              <p className="text-slate-800">
                {i.descricao}{' '}
                <span className="texto-aux">
                  {i.tipo === 'licenca' ? `· ${plural(i.quantidade, 'assento')}${i.licencaCobranca ? ` · ${ROTULO_COBRANCA[i.licencaCobranca]}` : ''}${valorFechado(i) ? ' · valor fechado do plano' : ''}` : `× ${i.quantidade}`}
                </span>
              </p>
              {opcoesDoItem(p, i.id).length > 0 ? (
                <ul className="space-y-1">
                  {opcoesDoItem(p, i.id).map((o, k) => {
                    const forn = fornecedores.find((f) => f.id === o.fornecedorId)?.nome || o.loja;
                    const titulo = o.descricao || [o.marca, o.modelo].filter(Boolean).join(' ');
                    return (
                      <li key={o.id}>
                        <label className={`flex flex-wrap items-center gap-2 rounded-md border p-2 ${escolhidas[i.id] === o.id ? 'border-emerald-300 bg-emerald-50/60' : 'border-slate-200 bg-white'}`}>
                          <input type="radio" name={`aprov-opcao-${i.id}`} checked={escolhidas[i.id] === o.id} onChange={() => setEscolhidas({ ...escolhidas, [i.id]: o.id })} />
                          <span className="font-semibold text-slate-900">Opção {k + 1}</span>
                          {titulo && <span>{titulo}</span>}
                          {forn && <span className="texto-aux">{forn}</span>}
                          {o.vencedora && <span className="selo selo-ok">Recomendada</span>}
                          {/* 23/12: opção sem preço mostra o valor do item (antes: R$ 0,00 × N); licença com o período */}
                          {(() => {
                            const v = o.valor || i.valorUnitario || 0;
                            const suf = i.tipo === 'licenca' ? sufixoCobranca(i.licencaCobranca) : '';
                            return (
                              <span className="num ml-auto font-semibold">
                                {valorFechado(i) ? (
                                  <>
                                    {brl(v)}
                                    {suf} <span className="texto-aux font-normal">(valor do plano)</span>
                                  </>
                                ) : (
                                  <>
                                    {brl(v)}
                                    {suf}{' '}
                                    <span className="texto-aux font-normal">
                                      × {i.quantidade} = {brl(totalDoItem(i, v))}
                                      {suf}
                                    </span>
                                  </>
                                )}
                                {!o.valor && <span className="block texto-aux font-normal text-amber-800">opção sem preço: valor estimado do item</span>}
                              </span>
                            );
                          })()}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="texto-aux">Sem opções cotadas{i.valorUnitario ? ` · estimado ${brl(totalDoItem(i, i.valorUnitario))}` : ''}.</p>
              )}
              {i.tipo === 'licenca' && <CustoRecorrenteItem item={i} unitario={opcoesDoItem(p, i.id).find((x) => x.id === escolhidas[i.id])?.valor || i.valorUnitario || 0} />}
            </div>
          ))}
          <p className="border-t border-slate-200 pt-2 text-right">
            Total da 1ª cobrança: <span className="num font-semibold text-slate-900">{brl(total)}</span>
            {periodosMistos && <span className="block texto-aux">Soma itens de períodos diferentes (mensal, anual, único): veja o custo recorrente de cada licença acima.</span>}
          </p>
        </section>
        <div>
          <label htmlFor="aprov-quem" className="rotulo">Aprovado por *</label>
          <select id="aprov-quem" value={aprovador} aria-invalid={tentou && !aprovador} onChange={(e) => setAprovador(e.target.value)} className={`campo${tentou && !aprovador ? ' border-red-400' : ''}`}>
            <option value="">Escolha…</option>
            {pessoasAprovacao
              .filter((x) => x.id !== p.solicitanteId)
              .sort((a, b) => Number(b.id === p.gestorId) - Number(a.id === p.gestorId) || a.nome.localeCompare(b.nome))
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                  {x.id === p.gestorId ? ' (gestor de quem pediu)' : x.cargo ? ` · ${x.cargo}` : ''}
                </option>
              ))}
          </select>
          <p className="ajuda">Só admin da T.I., Compras ou o gestor de quem pediu. Quem pediu não pode aprovar o próprio pedido.</p>
          {tentou && !aprovador && <p role="alert" className="erro">Escolha quem aprovou.</p>}
        </div>
        <div>
          <label htmlFor="aprov-forma" className="rotulo">Como foi a aprovação *</label>
          <select id="aprov-forma" value={forma} aria-invalid={tentou && !forma} onChange={(e) => setForma(e.target.value as FormaAprovacao)} className={`campo${tentou && !forma ? ' border-red-400' : ''}`}>
            <option value="">Escolha…</option>
            {(Object.keys(ROTULO_FORMA_APROVACAO) as FormaAprovacao[]).map((f) => (
              <option key={f} value={f}>
                {ROTULO_FORMA_APROVACAO[f]}
              </option>
            ))}
          </select>
          {tentou && !forma && <p role="alert" className="erro">Diga como foi a aprovação.</p>}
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
