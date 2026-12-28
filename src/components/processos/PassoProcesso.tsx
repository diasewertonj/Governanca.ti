/**
 * Seção 9.2 · Um passo do checklist com a ação na própria linha:
 * escolher equipamento/acessório/licença + "Registrar" no mesmo lugar; passos
 * simples com "Feito" de um clique; "Não se aplica" com motivo curto; "Agendar"
 * com data (vira lembrete e entra no Precisa de atenção). O formulário completo
 * (observação, lembrete, termo, outra pessoa) abre em "Mais opções".
 */
import React, { useState } from 'react';
import { Ban, CalendarClock, Check, CheckCircle2, Circle, KeyRound, MinusCircle, Package, Pencil, Plus, RotateCcw, ShoppingCart, SlidersHorizontal, Trash2, UserPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import { FormPedido, pedidoVazio } from '../compras/FormPedido.tsx';
import { FichaPedido } from '../compras/FichaPedido.tsx';
import { ROTULO_STATUS_PEDIDO } from '../../utils/compras.ts';
import type { Asset, AssetCategory, DestinoRecurso, ItemEstoque, PedidoCompra, ProcessoItem, SoftwareLicense, Ticket, TipoAcessorio } from '../../types/index.ts';
import { SoftwareFormModal } from '../assets/SoftwareFormModal.tsx';
import {
  ACAO_DO_TIPO,
  AGUARDANDO_DESTINO,
  ROTULO_DESTINO,
  bloqueioDoEncerramento,
  destinoPedePessoa,
  destinoTrocado,
  destinosDoPasso,
  detalheDoPasso,
  normalizar,
  sugestaoDoRh,
} from '../../utils/processos.ts';
import { REVERSAO_SO_REGISTRA, acaoDeReversao, saidaDoImpasse } from '../../utils/reversao.ts';
import { NomePessoa } from '../servicedesk/NomeFicha.tsx';
import { assentosLivres, licencaDaConta } from '../../utils/admissao.ts';
import { licencaAtiva } from '../../utils/licencas.ts';
import { termoCancelado } from '../../utils/termos.ts';
import { avisoSegundoAcessorio, avisoSegundoAtivo } from '../../utils/inventario.ts';
import { FABRICANTES } from '../../utils/especificacoes.ts';
import { diasAte, formatDate, formatDateTime, isoLocal, plural } from '../../utils/formatters.ts';
import { avisar, confirmar, confirmarMovimento, pedirTexto } from '../ui/dialogo.tsx';
import { MenuAcoes } from '../ui/MenuAcoes.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CampoMoeda, CampoSugestoes } from '../ui/Campos.tsx';
import { CampoData } from '../ui/CampoData.tsx';
import { NewEmployeeModal } from '../collaborators/NewEmployeeModal.tsx';
import { NewAssetModal } from '../assets/NewAssetModal.tsx';
import { FormItemProcesso } from './FormItemProcesso.tsx';
import { usePassoProcesso, type ResultadoLogin } from './usePassoProcesso.ts';
import { EscolhaEquipamento } from './EscolhaEquipamento.tsx';
import { AvisoSemDominio } from '../ui/AvisoSemDominio.tsx';
import { ativosParaPeca, ehKit, pecasDoPasso } from '../../utils/perifericos.ts';
import { comSetorDeQuemRecebe, setorDeQuemRecebe } from '../../utils/novoAtivoProcesso.ts';

const ROTULO_TIPO_ACESSORIO: Record<TipoAcessorio, string> = {
  monitor: 'Monitor',
  mouse: 'Mouse',
  teclado: 'Teclado',
  cabo: 'Cabo',
  headset: 'Fone de ouvido',
  adaptador: 'Adaptador',
  carregador: 'Carregador / fonte',
  webcam: 'Webcam',
  hub_usb: 'Hub USB',
  suporte: 'Suporte (monitor/notebook)',
  hd_externo: 'HD externo',
  outro: 'Outro',
};

/** Tipo de acessório pelo nome do passo ("Fone de ouvido" → headset) */
export function tipoAcessorioDoNome(nome: string): TipoAcessorio {
  const n = normalizar(nome);
  if (/mouse/.test(n)) return 'mouse';
  if (/teclado/.test(n)) return 'teclado';
  if (/fone|headset/.test(n)) return 'headset';
  if (/hub/.test(n)) return 'hub_usb';
  if (/suporte/.test(n)) return 'suporte';
  if (/hd externo|disco externo/.test(n)) return 'hd_externo';
  if (/cabo/.test(n)) return 'cabo';
  if (/adaptador|dock/.test(n)) return 'adaptador';
  if (/carregador|fonte/.test(n)) return 'carregador';
  if (/webcam|camera/.test(n)) return 'webcam';
  if (/monitor/.test(n)) return 'monitor';
  return 'outro';
}

/** Categoria do equipamento pelo nome do passo ("Monitor extra" → periférico) */
const categoriaDoNome = (nome: string): AssetCategory =>
  /impressora|scanner|projetor|\btv\b|caixa de som|câmera ip|switch|roteador|firewall|nobreak/i.test(nome)
    ? 'rede'
      : /monitor|dock|webcam|headset|fone|teclado|mouse/i.test(nome)
        ? 'periferico'
        : /celular|smartphone|iphone|telefone/i.test(nome)
          ? 'telefonia'
          : 'hardware';

const dataCurta = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');

interface Props {
  item: ProcessoItem;
  /** Todos os passos do processo (dependência: dados antes de encerrar/liberar) */
  itensProcesso?: ProcessoItem[];
  ticket: Ticket;
  podeEditar: boolean;
  aberto: boolean;
  onAbrir: () => void;
  onFechar: () => void;
  /** Senha provisória criada (a tela mostra numa janela para copiar) */
  onLogin: (r: ResultadoLogin) => void;
}

export const PassoProcesso: React.FC<Props> = ({ item, itensProcesso = [], ticket, podeEditar, aberto, onAbrir, onFechar, onLogin }) => {
  const { employees, assets, licenses, recursos, terms, currentRole, removerItemProcesso, setSelectedTermForPrint, desfazerItemProcesso, corrigirItemProcesso, abrirManutencao } = useApp();
  const { estoque, linhas, movimentos, recarregarRecursos } = useRecursos();
  const { registrar, criarLogin, redefinirSenha } = usePassoProcesso(ticket);

  const ob = ticket.onboarding;
  const off = ticket.offboarding;
  const colabId = ticket.colaboradorId || off?.colaboradorId;
  const colab = employees.find((e) => e.id === colabId);
  const primeiroNome = colab?.nome.split(' ')[0] || 'a pessoa';
  const nomeDe = (id?: string) => employees.find((e) => e.id === id)?.nome || '—';
  const recurso = recursos.find((r) => r.id === item.recursoId);
  const encerraConta = item.tipo === 'encerrar_recurso' && recurso?.tipo !== 'acessorio';
  const bloqueio = item.status === 'pendente' ? bloqueioDoEncerramento(item, itensProcesso, recursos, licenses) : null;
  const sugestaoDestino = sugestaoDoRh(item, off);
  // 22/12: T.I. escolheu outra pessoa → "RH sugeriu X · T.I. transferiu para Y"
  const trocado = destinoTrocado(item, off);
  const pessoas = employees.filter((e) => e.status !== 'desligado' && e.id !== colabId);

  const alvo = normalizar(item.titulo);
  const casa = (texto: string) => normalizar(texto).includes(alvo) || alvo.includes(normalizar(texto));
  const ativosLivres = assets
    .filter((a) => a.status === 'disponivel' && !a.custodianteId && !a.usoGeral)
    .sort((a, b) => (casa(`${a.nome} ${a.categoria}`) ? 0 : 1) - (casa(`${b.nome} ${b.categoria}`) ? 0 : 1) || a.tag.localeCompare(b.tag));
  const tipoAcessorio = tipoAcessorioDoNome(item.titulo);
  const casaEstoque = (i: ItemEstoque) => casa(i.nome) || (tipoAcessorio !== 'outro' && i.tipo === tipoAcessorio);
  const acessoriosEmEstoque = estoque.filter((i) => i.ativo && i.quantidade > 0).sort((a, b) => (casaEstoque(a) ? 0 : 1) - (casaEstoque(b) ? 0 : 1) || a.nome.localeCompare(b.nome));
  const [licencasNovas, setLicencasNovas] = useState<SoftwareLicense[]>([]);
  const [novaLicenca, setNovaLicenca] = useState(false);
  const todasLicencas = [...licenses, ...licencasNovas.filter((n) => !licenses.some((l) => l.id === n.id))];
  const licencasLivres = todasLicencas.filter(
    (l) => (licencaAtiva(l) && l.assentosAlocados < l.assentosTotais) || l.id === item.licencaId || licencasNovas.some((n) => n.id === l.id)
  );
  const linhasLivres = linhas.filter((l) => l.status === 'ativa' && !l.colaboradorId);
  const linhaDoItem = linhas.find((l) => l.id === item.linhaId);
  const licencaConta =
    item.tipo === 'conta'
      ? (item.licencaId ? licenses.find((l) => l.id === item.licencaId && licencaAtiva(l)) : undefined) || licencaDaConta(item.titulo, licenses.filter(licencaAtiva))
      : undefined;
  // Seção 51: conta e licença num passo só — os planos da mesma plataforma (Microsoft 365 → E3, E5…)
  const planosDaConta =
    item.tipo === 'conta'
      ? todasLicencas.filter(
          (l) =>
            licencaAtiva(l) &&
            (normalizar(l.nome) === alvo ||
              normalizar(l.nome).startsWith(`${alvo} `) ||
              l.id === licencaConta?.id ||
              licencasNovas.some((n) => n.id === l.id))
        )
      : [];
  // Plano sem assento livre não vem pré-selecionado: registrar com ele é recusado
  const [licContaId, setLicContaId] = useState(
    licencaConta && (assentosLivres(licencaConta) > 0 || (colabId && licencaConta.colaboradoresIds.includes(colabId))) ? licencaConta.id : ''
  );
  const licContaEscolhida = todasLicencas.find((l) => l.id === licContaId);
  const colabPorEmail = ob ? employees.find((e) => e.email.toLowerCase() === ob.emailColaborador.trim().toLowerCase()) : undefined;
  const termo = terms.filter((t) => t.chamadoId === ticket.id).find((t) => !termoCancelado(t));
  const termoOk = !!termo && !!termo.formaAssinatura && termo.formaAssinatura !== 'pendente';

  const [erro, setErro] = useState<string | null>(null);
  // Aviso da dependência não fica preso: confirmou o destino, o erro some
  // (o aviso de ordem é o mesmo da linha do passo, que recalcula a cada mudança: some sozinho
  // quando os passos que faltam forem resolvidos, sem recarregar)
  const ehAvisoDeOrdem = !!erro && (erro.startsWith('Antes de ') || erro.startsWith(AGUARDANDO_DESTINO));
  const erroVisivel = ehAvisoDeOrdem ? bloqueio : erro;
  const [gravando, setGravando] = useState(false);
  const [ident, setIdent] = useState(item.identificador || (item.tipo === 'grupo_email' ? item.titulo : ''));
  // Um id por peça (kit teclado + mouse = duas)
  const [ativoIds, setAtivoIds] = useState<string[]>([]);
  const [licencaId, setLicencaId] = useState(item.licencaId || '');
  const [estoqueId, setEstoqueId] = useState(() => (acessoriosEmEstoque.find(casaEstoque)?.id ?? ''));
  const [qtd, setQtd] = useState('1');
  const [linhaId, setLinhaId] = useState('');
  // RH pediu "redirecionar e-mails": a caixa já vem como encaminhar para a pessoa sugerida
  const [destino, setDestino] = useState<DestinoRecurso | ''>(sugestaoDestino ? (item.tipo === 'email' ? 'redirecionar' : 'transferir') : '');
  const [destinoColab, setDestinoColab] = useState(sugestaoDestino || '');
  const [destinoLinha, setDestinoLinha] = useState<'estoque' | 'transferir' | 'cancelar'>('estoque');
  const [cadastrando, setCadastrando] = useState(false);
  const [novoAtivo, setNovoAtivo] = useState(false);
  // Fase 11: passo sem equipamento disponível → pedido de compra já preenchido
  const { pedidos, podePedirCompra } = useCompras();
  const [pedindo, setPedindo] = useState<PedidoCompra | null>(null);
  const [pedidoAberto, setPedidoAberto] = useState<string | null>(null);
  // Pedido feito pelo passo ou, sem passo ligado, pedido deste processo ou para esta pessoa
  const pedidoDoItem =
    pedidos.find((p) => p.processoItemId === item.id && p.status !== 'cancelado') ||
    pedidos.find((p) => !p.processoItemId && p.status !== 'cancelado' && (p.chamadoId === ticket.id || (!!colabId && p.colaboradorDestinoId === colabId)));
  const chegouDoPedido = (a: Asset) => !!pedidoDoItem && a.pedidoId === pedidoDoItem.id;
  // O equipamento que chegou da compra já vem escolhido (a T.I. só confirma)
  const doPedido = item.tipo === 'equipamento' ? ativosLivres.find(chegouDoPedido) : undefined;
  const ativosEscolhidos = ativoIds.length ? ativoIds : doPedido ? [doPedido.id] : [];
  // Peças do passo sem nenhum do tipo no estoque (ex.: nenhum notebook livre): avisa e oferece cadastrar
  const pecasDoItem = item.tipo === 'equipamento' ? pecasDoPasso(item.titulo) : [];
  const pecasSemEstoque = pecasDoItem.filter((p, i) => p.padrao && !ativosEscolhidos[i] && ativosParaPeca(assets, p).sugeridos.length === 0);
  const tipoSemEstoque = pecasSemEstoque.map((p) => p.nomeTipo || p.rotulo.toLowerCase()).join(' e ');
  const pedirCompra = () =>
    setPedindo(
      pedidoVazio({
        titulo: `${item.titulo} para ${colab?.nome || ob?.nomeColaborador || 'nova admissão'}`,
        justificativa: `Admissão ${ticket.codigo}${ob?.dataAdmissao ? ` em ${formatDate(ob.dataAdmissao)}` : ''}: não há equipamento disponível no estoque.`,
        area: '',
        chamadoId: ticket.id,
        processoItemId: item.id,
        colaboradorDestinoId: colab?.id,
        necessarioEm: ob?.dataAdmissao,
        itens: [{ id: `pit-${crypto.randomUUID()}`, tipo: 'equipamento', descricao: item.titulo, categoriaAtivo: categoriaDoNome(item.titulo), quantidade: 1, ordem: 1 }],
      })
    );
  const [novoAcessorio, setNovoAcessorio] = useState(false);
  const [agendando, setAgendando] = useState(false);

  const pendente = item.status === 'pendente';
  const editavel = podeEditar && pendente;
  // A1-02: processo cancelado — a T.I. reverte o que já tinha sido feito
  const cancelado = ticket.status === 'cancelado';
  const podeReverter = cancelado && item.status === 'feito' && item.tipo !== 'termo' && (currentRole === 'ti_admin' || currentRole === 'ti_suporte');

  // O Nexus não deixou reverter: oferece a saída (inativar a pessoa ou fechar o que a ficha já resolveu)
  const [saida, setSaida] = useState<'inativar' | 'ajustado' | null>(null);
  const inativa = saida === 'inativar';

  const executar = async (fn: () => Promise<string | null | undefined>) => {
    setErro(null);
    setGravando(true);
    try {
      const falha = await fn();
      if (falha) setErro(falha);
    } finally {
      setGravando(false);
    }
  };

  const aposLigarPessoa = async (pessoaId: string, temLogin?: boolean) => {
    if (temLogin) return;
    const r = await criarLogin(pessoaId);
    onLogin(r);
  };

  // ---------------------------------------------------------------------------
  // Ação principal de cada tipo de passo
  // ---------------------------------------------------------------------------
  const acaoPrincipal = (): Promise<string | null | undefined> => {
    switch (item.tipo) {
      case 'tarefa':
      case 'termo':
        return registrar(item, 'feito');
      case 'conta':
      case 'grupo_email': {
        const valor = ident.trim() || (item.tipo === 'conta' ? colab?.email || ob?.emailColaborador || '' : '');
        if (!valor) return Promise.resolve(item.tipo === 'conta' ? 'Informe o login ou e-mail criado.' : 'Informe o e-mail do grupo.');
        if (item.tipo === 'grupo_email') return registrar(item, 'feito', { dados: { identificador: valor } });
        // A licença escolhida fica anotada no passo (o item guarda a do pedido do RH)
        return registrar(item, 'feito', {
          dados: { identificador: valor },
          licencaContaId: licContaEscolhida?.id,
          observacao: licContaEscolhida && licContaEscolhida.id !== item.licencaId ? `Licença ${licContaEscolhida.nome}` : undefined,
        });
      }
      case 'licenca':
        if (!licencaId) return Promise.resolve('Escolha a licença.');
        return registrar(item, 'feito', { dados: { licenca_id: licencaId } });
      case 'equipamento':
        return entregarEquipamento();
      case 'acessorio':
        return entregarAcessorio();
      case 'entregar_linha': {
        const l = linhas.find((x) => x.id === linhaId);
        if (!l) return Promise.resolve('Escolha a linha entregue.');
        return registrar(item, 'feito', { dados: { identificador: l.numero }, linha: { linhaId: l.id } });
      }
      case 'liberar_linha':
        return devolverLinha();
      case 'liberar_licenca':
        return liberarLicenca();
      case 'acesso_nexus':
        if (!colabId) return Promise.resolve('Faça primeiro o passo "Cadastrar colaborador".');
        return aposLigarPessoa(colabId).then(() => null);
      case 'encerrar_recurso':
        return encerraConta ? encerrarConta() : registrar(item, 'feito', { observacao: 'Devolvido' });
      case 'dados_drive':
      case 'email':
        return definirDestino();
      default:
        return Promise.resolve(null);
    }
  };

  const entregarEquipamento = async () => {
    const pecas = pecasDoPasso(item.titulo);
    const escolhidos = pecas.map((_, i) => assets.find((x) => x.id === ativosEscolhidos[i]));
    const faltando = pecas.find((_, i) => !escolhidos[i]);
    if (faltando) return pecas.length > 1 ? `Escolha o ${faltando.rotulo.toLowerCase()} entregue.` : 'Escolha o equipamento entregue.';
    const a = escolhidos[0]!;
    const extras = escolhidos.slice(1) as Asset[];
    let observacao: string | undefined;
    const aviso = colabId ? avisoSegundoAtivo(a, colabId, assets) : null;
    if (aviso) {
      const r = await confirmarMovimento({
        titulo: `Entregar ${a.tag} a ${colab?.nome || 'a pessoa'}`,
        item: `${a.tag} · ${a.nome}`,
        de: 'Estoque de T.I.',
        para: colab?.nome,
        efeitos: ['O equipamento fica com a pessoa a partir de hoje', 'Entra no termo de entrega deste processo'],
        justificativa: { aviso },
        confirmar: 'Registrar entrega',
      });
      if (!r) return null;
      observacao = `Justificativa do 2º item: ${r.justificativa}`;
    }
    return registrar(item, 'feito', {
      dados: {
        ativo_id: a.id,
        ativos_extras: extras.length ? extras.map((x) => x.id) : undefined,
        identificador: [a, ...extras].map((x) => x.tag).join(' + '),
      },
      observacao,
    });
  };

  const entregarAcessorio = async () => {
    const est = estoque.find((x) => x.id === estoqueId);
    const q = Math.max(1, Math.round(Number(qtd) || 1));
    if (est && est.quantidade < q) return `Estoque insuficiente: há ${est.quantidade} de ${est.nome}.`;
    let justificativa: string | undefined;
    const aviso = est && colabId ? avisoSegundoAcessorio(est, colabId, movimentos, estoque, q) : null;
    if (aviso && est) {
      const r = await confirmarMovimento({
        titulo: `Entregar ${q > 1 ? `${q} × ` : ''}${est.nome}`,
        de: `Estoque (${est.quantidade} un.)`,
        para: colab?.nome,
        efeitos: [`O saldo vai de ${est.quantidade} para ${est.quantidade - q}`, 'Aparece na ficha da pessoa e no termo deste processo'],
        justificativa: { aviso },
        confirmar: 'Registrar entrega',
      });
      if (!r) return null;
      justificativa = r.justificativa;
    }
    return registrar(item, 'feito', {
      dados: { identificador: est ? `${est.nome}${q > 1 ? ` × ${q}` : ''}` : ident.trim() || undefined },
      observacao: justificativa ? `Justificativa: ${justificativa}` : undefined,
      estoque: est ? { itemId: est.id, quantidade: q, justificativa } : undefined,
    });
  };

  const devolverLinha = async () => {
    if (destinoLinha === 'transferir' && !destinoColab) return 'Escolha quem fica com a linha.';
    const para = destinoLinha === 'transferir' ? nomeDe(destinoColab) : destinoLinha === 'cancelar' ? 'Linha cancelada' : 'Estoque (sem pessoa)';
    const r = await confirmarMovimento({
      titulo: 'Devolver ou cancelar a linha',
      item: `Linha ${linhaDoItem?.numero || item.identificador || ''}`,
      de: colab?.nome,
      para,
      efeitos: [destinoLinha === 'cancelar' ? 'A linha fica cancelada no Nexus e sai do custo recorrente' : `A linha passa para: ${para}`],
      foraDoNexus: ['Recolher o chip/aparelho', destinoLinha === 'cancelar' ? 'Pedir o cancelamento à operadora' : 'Avisar a operadora se mudar o titular'],
      confirmacoes: [{ texto: 'Pedi à operadora o que foi escolhido para a linha' }],
      confirmar: 'Registrar',
      perigo: destinoLinha === 'cancelar',
    });
    if (!r) return null;
    return registrar(item, 'feito', { observacao: `Linha: ${para}`, linha: { destino: destinoLinha, para: destinoColab || undefined } });
  };

  const liberarLicenca = async () => {
    if (bloqueio) return bloqueio;
    const lic = licenses.find((l) => l.id === item.licencaId);
    const r = await confirmarMovimento({
      titulo: `Liberar o assento de ${colab?.nome || 'a pessoa'}`,
      item: lic?.nome || item.titulo,
      de: colab?.nome,
      para: 'Saldo livre da licença',
      efeitos: ['O assento volta ao saldo livre na hora', 'A saída fica no histórico de assentos'],
      confirmacoes: [
        {
          texto: `Removi o acesso de ${primeiroNome} a ${lic?.nome || item.titulo} no painel do fornecedor`,
          link: lic?.urlPainel ? { url: lic.urlPainel, rotulo: `Abrir o painel de ${lic.nome}` } : undefined,
        },
      ],
      confirmar: 'Liberar assento',
      perigo: true,
    });
    if (!r) return null;
    return registrar(item, 'feito', { observacao: 'Acesso removido no painel do fornecedor (desligamento)' });
  };

  const encerrarConta = async () => {
    if (bloqueio) return bloqueio;
    if (!destino) return 'Escolha o destino da conta.';
    if (destino === 'transferir' && !destinoColab) return 'Escolha quem recebe.';
    // "Destino: transferida para …" já vem do destino gravado (sem repetir na observação)
    let observacao: string | undefined;
    if (destino === 'outro') {
      const t = await pedirTexto({ titulo: `O que foi feito com ${item.titulo}?`, rotulo: 'Descreva', minimo: 3, confirmar: 'Continuar' });
      if (!t) return null;
      observacao = t;
    }
    const lic = recurso ? licencaDaConta(recurso.nome, licenses) : undefined;
    const r = await confirmarMovimento({
      titulo: `Encerrar a conta ${item.titulo}`,
      item: recurso?.identificador,
      de: colab?.nome,
      para: destino === 'transferir' ? `Transferida para ${nomeDe(destinoColab)}` : ROTULO_DESTINO[destino],
      efeitos: ['A conta sai do inventário da pessoa no Nexus'],
      confirmacoes: [
        {
          texto: `Desativei a conta ${item.titulo}${recurso?.identificador ? ` (${recurso.identificador})` : ''} no sistema de origem`,
          link: lic?.urlPainel ? { url: lic.urlPainel, rotulo: `Abrir o painel de ${lic.nome}` } : undefined,
        },
      ],
      confirmar: 'Registrar',
      perigo: destino === 'excluir',
    });
    if (!r) return null;
    return registrar(item, 'feito', { dados: { destino, destino_colaborador_id: destino === 'transferir' ? destinoColab : undefined }, observacao });
  };

  const definirDestino = async () => {
    if (!destino) return 'Escolha o destino.';
    if (destinoPedePessoa(destino) && !destinoColab) return 'Escolha quem recebe.';
    let observacao: string | undefined;
    if (destino === 'outro') {
      const t = await pedirTexto({ titulo: 'Descreva o que foi feito', rotulo: 'O que foi feito', minimo: 3, confirmar: 'Registrar' });
      if (!t) return null;
      observacao = t;
    }
    return registrar(item, 'feito', { dados: { destino, destino_colaborador_id: destinoPedePessoa(destino) ? destinoColab : undefined }, observacao });
  };

  const devolverEquipamento = (condicao: 'bom' | 'avaria') =>
    executar(async () => {
      let observacao: string | undefined;
      if (condicao === 'avaria') {
        const t = await pedirTexto({ titulo: 'Descrever a avaria', mensagem: 'O equipamento volta "em manutenção", com a manutenção já aberta na ficha dele.', rotulo: 'O que foi encontrado', minimo: 5, confirmar: 'Registrar' });
        if (!t) return null;
        observacao = t;
      }
      const falha = await registrar(item, 'feito', { dados: { condicao }, observacao });
      if (falha || condicao !== 'avaria' || !item.ativoId) return falha;
      // Avaria: já abre a manutenção (o equipamento não fica parado em manutenção sem registro)
      const r = await abrirManutencao(item.ativoId, {
        tipo: 'corretiva',
        descricao: `Avaria na devolução (desligamento ${ticket.codigo}): ${observacao}`,
        chamadoId: ticket.id,
        abertaEm: isoLocal(new Date()),
        custo: 0,
        cobertoGarantia: false,
      });
      return r.erro ? `Devolução registrada, mas a manutenção não foi aberta: ${r.erro}. Abra pela ficha do equipamento.` : null;
    });

  const naoSeAplica = () =>
    executar(async () => {
      const motivo = await pedirTexto({ titulo: `"${item.titulo}" não se aplica?`, mensagem: 'O passo fica riscado no checklist, com o motivo. Dá para voltar para pendente depois.', rotulo: 'Motivo', minimo: 3, confirmar: 'Marcar' });
      if (!motivo) return null;
      return registrar(item, 'nao_se_aplica', { observacao: motivo });
    });

  // ---------------------------------------------------------------------------
  // Desfazer e corrigir um passo já registrado (o banco reverte o efeito no inventário)
  // ---------------------------------------------------------------------------
  const ativoDoItem = item.ativoId ? assets.find((a) => a.id === item.ativoId) : undefined;
  // Kit: o ativo principal e as demais peças
  const idsDoItem = [item.ativoId, ...(item.ativosExtras || [])].filter((x): x is string => !!x);
  const pecasEntregues = idsDoItem.map((id) => assets.find((a) => a.id === id)).filter((a): a is Asset => !!a);
  const termoTemPeca = !!termo && idsDoItem.some((id) => termo.ativoIds.includes(id));
  const licencaDoItem = item.licencaId ? licenses.find((l) => l.id === item.licencaId) : undefined;
  const termoAssinado = !!termo && (termo.statusAssinatura === 'assinado' || !!termo.aceiteColaboradorEm);
  const termoNaoAssinado = !!termo && !termoAssinado;
  const efeitoDesfazer = (): string => {
    if (item.status === 'nao_se_aplica') return 'O passo volta a pendente.';
    switch (item.tipo) {
      case 'cadastro':
        return `${colab?.nome || 'A pessoa'} deixa de estar ligada a este processo. O cadastro continua em Pessoas. Só funciona se nenhum passo de conta, equipamento, acessório, licença, linha ou acesso estiver feito.`;
      case 'conta':
      case 'grupo_email':
        return `${item.identificador || item.titulo} sai da ficha de ${primeiroNome} e o passo volta a pendente. Se já foi criado no ${item.titulo}, apague lá também.`;
      case 'acessorio':
        return `${item.titulo} volta ao estoque e sai da ficha de ${primeiroNome}.${termoNaoAssinado ? ` O termo ${termo?.codigo} (ainda não assinado) é cancelado: gere outro no passo do termo.` : ''}`;
      case 'equipamento':
        return `${pecasEntregues.length ? pecasEntregues.map((a) => `${a.tag} · ${a.nome}`).join(' e ') : 'O equipamento'} ${pecasEntregues.length > 1 ? 'voltam' : 'volta'} ao estoque como disponível e a custódia de ${primeiroNome} é encerrada com o motivo.${termoTemPeca && termoNaoAssinado ? ` O termo ${termo?.codigo} (ainda não assinado) é cancelado: gere outro no passo do termo.` : ''}`;
      case 'licenca':
        return `O assento de ${licencaDoItem?.nome || item.titulo} volta ao saldo livre.`;
      case 'entregar_linha':
        return `A linha ${item.identificador || ''} fica livre, sem pessoa.`;
      case 'acesso_nexus':
        return 'O passo volta a pendente. O login já criado continua valendo (para bloquear, use Pessoas e acessos › Acesso e perfis).';
      case 'termo':
        return 'O passo volta a pendente. O termo gerado continua como está.';
      case 'encerrar_recurso':
        return `${item.titulo} volta a ficar ativo com ${primeiroNome}. Se já foi suspenso ou excluído no sistema de origem, reative lá.`;
      case 'devolver_equipamento':
        return `${ativoDoItem ? ativoDoItem.tag : 'O equipamento'} volta para ${primeiroNome}, em uso (só se ainda estiver livre no estoque).`;
      case 'liberar_licenca':
        return `O assento de ${licencaDoItem?.nome || item.titulo} volta para ${primeiroNome} (se houver vaga).`;
      case 'liberar_linha':
        return `A linha volta para ${primeiroNome} (se não foi cancelada nem passada a outra pessoa).`;
      default:
        return 'O passo volta a pendente.';
    }
  };
  const desfazer = () =>
    executar(async () => {
      if (item.status === 'feito' && termoAssinado && (item.tipo === 'acessorio' || (item.tipo === 'equipamento' && termoTemPeca))) {
        await avisar({ titulo: 'Termo já assinado', mensagem: `O termo ${termo?.codigo} já foi assinado com este item. Faça a devolução pela ficha ${item.tipo === 'equipamento' ? 'do equipamento' : 'da pessoa'}.` });
        if (cancelado) setSaida('ajustado');
        return null;
      }
      const acao = acaoDeReversao(item, employees.find((e) => e.id === item.destinoColaboradorId)?.nome, recursos.find((r) => r.id === item.recursoId)?.tipo === 'acessorio');
      const motivo = await pedirTexto(
        cancelado
          ? {
              titulo: `Reverter "${item.titulo}"?`,
              mensagem: REVERSAO_SO_REGISTRA.has(item.tipo)
                ? `Antes de confirmar: ${acao}. O Nexus não faz isso sozinho; aqui fica registrado que foi revertido.`
                : efeitoDesfazer(),
              rotulo: 'O que foi feito',
              minimo: 5,
              confirmar: 'Reverter',
            }
          : { titulo: `Desfazer "${item.titulo}"?`, mensagem: efeitoDesfazer(), rotulo: 'Motivo', minimo: 5, confirmar: 'Desfazer' }
      );
      if (!motivo) return null;
      let liberar: string | undefined;
      if (item.status === 'feito' && item.tipo === 'conta' && licencaConta && colabId && licencaConta.colaboradoresIds.includes(colabId)) {
        const sim = await confirmar({
          titulo: `Liberar também o assento de ${licencaConta.nome}?`,
          mensagem: `${primeiroNome} ocupa um assento de ${licencaConta.nome}. Libere se ele foi ocupado por engano junto com a conta.`,
          confirmar: 'Liberar assento',
          cancelar: 'Manter assento',
        });
        if (sim) liberar = licencaConta.id;
      }
      const falha = await desfazerItemProcesso(item.id, motivo, liberar ? { liberar_licenca_id: liberar } : {});
      if (cancelado) setSaida(falha ? saidaDoImpasse(falha) : null);
      if (!falha && ['acessorio', 'entregar_linha', 'liberar_linha'].includes(item.tipo)) await recarregarRecursos();
      return falha;
    });
  const sairDoImpasse = () =>
    executar(async () => {
      const motivo = await pedirTexto(
        inativa
          ? {
              titulo: `Inativar o cadastro de ${colab?.nome || 'esta pessoa'}?`,
              mensagem: 'A pessoa fica como desligada e perde o acesso ao Nexus. Use só se o cadastro foi criado por esta admissão.',
              rotulo: 'Motivo',
              minimo: 5,
              confirmar: 'Inativar cadastro',
            }
          : {
              titulo: `Já ajustou "${item.titulo}" pela ficha?`,
              mensagem: 'O passo é fechado como resolvido. O Nexus confere a situação e não muda o inventário.',
              rotulo: 'O que foi feito',
              minimo: 5,
              confirmar: 'Já ajustei',
            }
      );
      if (!motivo) return null;
      const falha = await desfazerItemProcesso(item.id, motivo, inativa ? { inativar: 'true' } : { ja_ajustado: 'true' });
      if (!falha) setSaida(null);
      return falha;
    });
  const corrigirLogin = () =>
    executar(async () => {
      const novo = await pedirTexto({ titulo: `Corrigir o login de ${item.titulo}`, mensagem: `Acerta o passo e a ficha de ${primeiroNome}, sem desfazer nada.`, rotulo: 'Login ou e-mail correto', inicial: item.identificador || '', minimo: 3, confirmar: 'Corrigir' });
      if (!novo || novo.trim() === item.identificador) return null;
      return corrigirItemProcesso(item.id, novo.trim());
    });
  const corrigirObservacao = () =>
    executar(async () => {
      const nova = await pedirTexto({ titulo: `Corrigir a observação de "${item.titulo}"`, rotulo: 'Observação', inicial: item.observacao || '', minimo: 3, confirmar: 'Corrigir' });
      if (!nova || nova.trim() === item.observacao) return null;
      return corrigirItemProcesso(item.id, undefined, nova.trim());
    });

  const remover = () =>
    executar(async () => {
      if (!(await confirmar({ titulo: `Remover o passo "${item.titulo}"?`, mensagem: 'O passo sai do checklist (fica no histórico do processo). Dá para incluir de novo em "Adicionar passos".', confirmar: 'Remover', perigo: true }))) return null;
      return (await removerItemProcesso(item.id)) ? null : 'Não foi possível remover o passo.';
    });

  // ---------------------------------------------------------------------------
  // Exibição
  // ---------------------------------------------------------------------------
  const icone =
    item.status === 'feito' ? (
      <CheckCircle2 className="ico mt-0.5 text-emerald-600" aria-label="Feito" />
    ) : item.status === 'nao_se_aplica' ? (
      <MinusCircle className="ico mt-0.5 text-slate-500" aria-label="Não se aplica" />
    ) : (
      <Circle className="ico mt-0.5 text-slate-400" aria-label="Pendente" />
    );
  const cadastrada = item.tipo === 'cadastro' ? employees.find((e) => e.id === ticket.colaboradorId) : undefined;
  // 22/12: o nome de quem recebe vira link para a ficha 360 (fora do texto montado)
  const registro = detalheDoPasso(item, { assets, licenses });
  const paraId = item.status === 'feito' && item.destinoColaboradorId ? item.destinoColaboradorId : undefined;
  const linkPessoa = (id: string) => <NomePessoa id={id} nome={nomeDe(id)} className="font-normal" />;
  const partesRegistro: React.ReactNode[] = registro.map((r) => {
    if (!r.startsWith('Destino:') || !paraId) return r;
    if (trocado)
      return (
        <>
          RH sugeriu {linkPessoa(trocado.sugeridoId)} · T.I. {trocado.verbo} {linkPessoa(trocado.realId)}
        </>
      );
    return (
      <>
        {r} para {linkPessoa(paraId)}
      </>
    );
  });
  if (paraId && !registro.some((r) => r.startsWith('Destino:'))) partesRegistro.push(<>Destino: {linkPessoa(paraId)}</>);
  /** Detalhe da linha auxiliar: a sugestão do RH com o nome clicável (some depois de registrado: o registro já diz quem recebeu) */
  const detalheAux = (): React.ReactNode => {
    if (!item.detalhe) return null;
    if (sugestaoDestino && item.status === 'feito') return null;
    const nome = sugestaoDestino ? nomeDe(sugestaoDestino) : undefined;
    if (sugestaoDestino && nome && nome !== '—' && item.detalhe.endsWith(nome))
      return (
        <>
          {' · '}
          {item.detalhe.slice(0, -nome.length)}
          {linkPessoa(sugestaoDestino)}
        </>
      );
    return ` · ${item.detalhe}`;
  };
  const dias = item.lembreteEm ? diasAte(item.lembreteEm) : undefined;
  const seloAgenda =
    pendente && item.lembreteEm ? (
      <span className={`selo ${dias !== undefined && dias < 0 ? 'selo-problema' : dias === 0 ? 'selo-atencao' : 'selo-info'}`}>
        <CalendarClock aria-hidden="true" />
        {dias !== undefined && dias < 0 ? `Atrasado (era ${dataCurta(item.lembreteEm)})` : dias === 0 ? 'Agendado para hoje' : `Agendado para ${dataCurta(item.lembreteEm)}`}
      </span>
    ) : null;

  const campoSm = 'campo campo-sm';
  const botao = (rotulo: string, icone?: React.ReactNode, onClick: () => void = () => void executar(acaoPrincipal)) => (
    <button type="button" disabled={gravando} onClick={onClick} className="btn btn-sm btn-secundario">
      {icone}
      {gravando ? 'Registrando…' : rotulo}
    </button>
  );
  const selectPessoa = (valor: string, mudar: (v: string) => void, rotulo: string) => (
    <select aria-label={rotulo} value={valor} onChange={(e) => mudar(e.target.value)} className={`${campoSm} w-full sm:w-56`}>
      <option value="">{rotulo}…</option>
      {pessoas.map((p) => (
        <option key={p.id} value={p.id}>
          {p.nome}
        </option>
      ))}
    </select>
  );

  /** Destino de conta, Drive ou caixa de e-mail (+ quem recebe) */
  const controlesDestino = () => (
    <>
      <select aria-label="Destino" value={destino} onChange={(e) => setDestino(e.target.value as DestinoRecurso | '')} className={`${campoSm} w-full sm:w-48`}>
        <option value="">{item.tipo === 'dados_drive' ? 'Destino dos arquivos…' : item.tipo === 'email' ? 'Destino da caixa…' : 'Destino da conta…'}</option>
        {/* 22/12 (achado 16): só os destinos que fazem sentido para este passo */}
        {destinosDoPasso(encerraConta ? 'encerrar_recurso' : item.tipo).map((d) => (
          <option key={d} value={d}>
            {ROTULO_DESTINO[d]}
          </option>
        ))}
      </select>
      {destinoPedePessoa(destino) && selectPessoa(destinoColab, setDestinoColab, 'Quem recebe')}
      {botao('Registrar')}
    </>
  );

  /** Controles na linha (só passo pendente e quem pode editar) */
  const controles = (): React.ReactNode => {
    switch (item.tipo) {
      case 'cadastro':
        if (colabPorEmail?.status === 'ativo')
          return botao(`Ligar ${colabPorEmail.nome.split(' ')[0]} (cadastro já existe)`, <UserPlus />, () =>
            executar(async () => {
              const f = await registrar(item, 'feito', { dados: { colaborador_id: colabPorEmail.id }, observacao: 'Pessoa já cadastrada com o e-mail informado pelo RH', colaboradorId: colabPorEmail.id });
              if (f) return f;
              await aposLigarPessoa(colabPorEmail.id, colabPorEmail.temLogin);
              return null;
            })
          );
        if (ob && !colabPorEmail) return botao(`Cadastrar ${ob.nomeColaborador.split(' ')[0]}`, <UserPlus />, () => setCadastrando(true));
        return botao('Escolher a pessoa', undefined, onAbrir);
      case 'conta':
      case 'grupo_email':
        return (
          <>
            <input
              aria-label={item.tipo === 'conta' ? 'Login ou e-mail criado' : 'E-mail do grupo'}
              value={ident}
              onChange={(e) => setIdent(e.target.value)}
              placeholder={item.tipo === 'conta' ? colab?.email || ob?.emailColaborador || 'login criado' : 'grupo@empresa.com.br'}
              className={`${campoSm} w-full sm:w-52`}
            />
            {item.tipo === 'conta' && planosDaConta.length > 0 && !(colabId && licContaEscolhida?.colaboradoresIds.includes(colabId)) && (
              <select aria-label="Licença da conta" value={licContaId} onChange={(e) => setLicContaId(e.target.value)} className={`${campoSm} w-full sm:w-52`}>
                <option value="">Sem licença</option>
                {planosDaConta.map((l) => (
                  <option key={l.id} value={l.id} disabled={assentosLivres(l) === 0}>
                    {l.nome} · {plural(assentosLivres(l), 'livre')}
                  </option>
                ))}
              </select>
            )}
            <button type="button" onClick={() => setNovaLicenca(true)} title="Cadastrar uma licença nova aqui, sem sair do passo" className="btn btn-sm btn-secundario">
              <Plus aria-hidden="true" /> Nova licença
            </button>
            {botao('Registrar')}
          </>
        );
      case 'licenca':
        return (
          <>
            <select aria-label="Licença" value={licencaId} onChange={(e) => setLicencaId(e.target.value)} className={`${campoSm} w-full sm:w-52`}>
              <option value="">Escolha a licença…</option>
              {licencasLivres.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome} · {plural(l.assentosTotais - l.assentosAlocados, 'livre')}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => setNovaLicenca(true)} title="Cadastrar uma licença nova aqui, sem sair do passo" className="btn btn-sm btn-secundario">
              <Plus aria-hidden="true" /> Nova licença
            </button>
            {botao('Registrar')}
          </>
        );
      case 'equipamento':
        return (
          <>
            <EscolhaEquipamento
              titulo={item.titulo}
              assets={assets}
              valor={ativosEscolhidos}
              onChange={(ids) => {
                setAtivoIds(ids);
                // "Escolha o equipamento entregue." some ao escolher
                setErro(null);
              }}
              className={`${campoSm} w-full ${ehKit(item.titulo) ? 'sm:w-60' : 'sm:w-80'}`}
              destaque={(a) => (chegouDoPedido(a) ? 'chegou do pedido' : undefined)}
            />
            <button
              type="button"
              onClick={() => setNovoAtivo(true)}
              title="Cadastrar um equipamento novo aqui, já com o tipo do passo"
              className={`btn btn-sm ${pecasSemEstoque.length ? 'btn-primario' : 'btn-secundario'}`}
            >
              <Plus aria-hidden="true" /> {pecasSemEstoque.length ? `Cadastrar ${tipoSemEstoque}` : 'Novo equipamento'}
            </button>
            {botao('Registrar')}
            {pedidoDoItem ? (
              <button type="button" onClick={() => setPedidoAberto(pedidoDoItem.id)} title="Abrir o pedido de compra deste passo" className="btn btn-sm btn-secundario">
                <ShoppingCart /> {pedidoDoItem.codigo} · {ROTULO_STATUS_PEDIDO[pedidoDoItem.status]}
              </button>
            ) : (
              podePedirCompra && (
                <button
                  type="button"
                  onClick={pedirCompra}
                  title="Abrir um pedido de compra já preenchido para este passo"
                  className={`btn btn-sm ${ativosLivres.length ? 'btn-secundario' : 'btn-primario'}`}
                >
                  <ShoppingCart /> Novo pedido de compra
                </button>
              )
            )}
          </>
        );
      case 'acessorio':
        return (
          <>
            <select aria-label="Sai do estoque" value={estoqueId} onChange={(e) => setEstoqueId(e.target.value)} className={`${campoSm} w-full sm:w-72`}>
              <option value="">Sem baixa no estoque</option>
              {acessoriosEmEstoque.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.nome} · {i.quantidade} em estoque
                </option>
              ))}
            </select>
            {estoqueId && (
              <input aria-label="Quantidade" type="number" min={1} step={1} value={qtd} onChange={(e) => setQtd(e.target.value)} className={`${campoSm} w-16`} />
            )}
            <button type="button" onClick={() => setNovoAcessorio(true)} title="Cadastrar o acessório no estoque aqui" className="btn btn-sm btn-secundario">
              <Plus aria-hidden="true" /> Novo acessório
            </button>
            {botao('Registrar')}
          </>
        );
      case 'entregar_linha':
        return (
          <>
            <select aria-label="Linha" value={linhaId} onChange={(e) => setLinhaId(e.target.value)} className={`${campoSm} w-full sm:w-52`}>
              <option value="">{linhasLivres.length ? 'Escolha a linha…' : 'Nenhuma linha livre'}</option>
              {linhasLivres.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.numero}
                  {l.plano ? ` · ${l.plano}` : ''}
                </option>
              ))}
            </select>
            {botao('Registrar')}
          </>
        );
      case 'liberar_linha':
        return (
          <>
            <select aria-label="O que fazer com a linha" value={destinoLinha} onChange={(e) => setDestinoLinha(e.target.value as typeof destinoLinha)} className={`${campoSm} w-full sm:w-48`}>
              <option value="estoque">Devolver ao estoque</option>
              <option value="transferir">Passar para outra pessoa</option>
              <option value="cancelar">Cancelar a linha</option>
            </select>
            {destinoLinha === 'transferir' && selectPessoa(destinoColab, setDestinoColab, 'Quem fica com a linha')}
            {botao('Registrar')}
          </>
        );
      case 'liberar_licenca':
        return botao('Liberar assento');
      case 'encerrar_recurso':
        return encerraConta ? controlesDestino() : botao('Devolvido', <Check />);
      case 'dados_drive':
      case 'email':
        return controlesDestino();
      case 'devolver_equipamento':
        return (
          <>
            {botao('Devolvido em bom estado', <Check />, () => devolverEquipamento('bom'))}
            <button type="button" disabled={gravando} onClick={() => devolverEquipamento('avaria')} className="btn btn-sm btn-secundario">
              Com avaria
            </button>
          </>
        );
      case 'acesso_nexus':
        // A1-01: quem já tem login não tem a senha trocada; concluir e redefinir são ações separadas
        if (colab?.temLogin)
          return (
            <>
              <span className="selo selo-ok">Já tem login</span>
              {botao('Concluir passo (já tem acesso)', <Check />, () =>
                void executar(() => registrar(item, 'feito', { observacao: 'Acesso já existia (senha não alterada)' }))
              )}
              <button
                type="button"
                disabled={gravando}
                onClick={() =>
                  void executar(async () => {
                    const r = await redefinirSenha(item, colab.id, colab.nome);
                    if (!r) return null;
                    if ('erro' in r) return r.erro;
                    onLogin(r);
                    return ('aviso' in r && r.aviso) || null;
                  })
                }
                className="btn btn-sm btn-secundario"
              >
                <KeyRound aria-hidden="true" /> Redefinir senha
              </button>
            </>
          );
        return (
          <>
            {botao('Criar acesso', <KeyRound />)}
            <AvisoSemDominio />
          </>
        );
      case 'termo':
        return (
          <>
            {termo && (
              <button type="button" onClick={() => setSelectedTermForPrint(termo)} className="btn btn-sm btn-secundario">
                {ticket.tipo === 'offboarding' ? 'Abrir recibo' : 'Abrir termo'}
              </button>
            )}
            {termoOk ? botao('Registrar') : botao(termo ? 'Substituir ou conferir' : 'Conferir e gerar', undefined, onAbrir)}
          </>
        );
      case 'tarefa':
      default:
        return botao('Feito', <Check />);
    }
  };

  return (
    <div className={`rounded-lg border bg-white ${seloAgenda && dias !== undefined && dias <= 0 ? 'border-amber-300' : 'border-slate-200'}`}>
      {/* Seção 19: título em destaque na 1ª linha; tipo e detalhe numa linha auxiliar; ações alinhadas à direita */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 py-2">
        {icone}
        <div className="min-w-[12rem] flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`font-semibold ${item.status === 'nao_se_aplica' ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{item.titulo}</span>
            {seloAgenda}
          </span>
          <span className="texto-aux block">
            {ACAO_DO_TIPO[item.tipo]}
            {item.sugeridoPor === 'rh' ? ' · pedido do RH' : ''}
            {item.tipo === 'cadastro' && item.status === 'feito' && cadastrada
              ? ` · ${cadastrada.nome} · ${cadastrada.email}`
              : detalheAux()}
          </span>
          {item.tipo === 'conta' && pendente && planosDaConta.length === 0 && (
            <span className="texto-aux block">
              Sem licença cadastrada para esta conta: registrar cria só a conta. Cadastre em "Nova licença" para já ocupar o assento.
            </span>
          )}
          {item.tipo === 'conta' && pendente && licContaEscolhida && (
            <span className="texto-aux block">
              {colabId && licContaEscolhida.colaboradoresIds.includes(colabId)
                ? `${primeiroNome} já tem a licença ${licContaEscolhida.nome}.`
                : assentosLivres(licContaEscolhida) > 0
                  ? `E-mail e licença no mesmo passo: ao registrar, ocupa 1 assento de ${licContaEscolhida.nome} (${licContaEscolhida.assentosAlocados}/${licContaEscolhida.assentosTotais} em uso).`
                  : `${licContaEscolhida.nome} está sem assento livre: escolha outro plano ou atribua depois, na ficha do software.`}
            </span>
          )}
          {item.status !== 'pendente' && (
            <span className="texto-aux block">
              {partesRegistro.map((p, n) => (
                <React.Fragment key={n}>{p} · </React.Fragment>
              ))}
              {item.observacao && <>“{item.observacao}” · </>}
              {nomeDe(item.concluidoPor) !== '—' ? nomeDe(item.concluidoPor) : 'T.I.'}
              {item.concluidoEm ? ` em ${formatDateTime(item.concluidoEm)}` : ''}
            </span>
          )}
          {pendente && item.tipo === 'tarefa' && normalizar(item.titulo) === 'bloquear acessos' && (
            <span className="texto-aux block">
              Painéis:{' '}
              <a href="https://admin.microsoft.com/#/users" target="_blank" rel="noopener noreferrer" className="link">
                Microsoft 365 admin
              </a>
              {' · '}
              <a href="https://admin.google.com/ac/users" target="_blank" rel="noopener noreferrer" className="link">
                Google Admin
              </a>
            </span>
          )}
          {pendente && item.lembreteEm && item.observacao && <span className="texto-aux block">“{item.observacao}”</span>}
          {cancelado && pendente && item.observacao?.startsWith('Desfeito: ') && (
            <span className="texto-aux block">Revertido: {item.observacao.slice('Desfeito: '.length)}</span>
          )}
          {cancelado && pendente && /^(Ajustado pela ficha|Não devolvido|Já estava com a pessoa|Mantido)\b/.test(item.observacao || '') && (
            <span className="texto-aux block">{item.observacao}</span>
          )}
          {editavel && pecasSemEstoque.length > 0 && (
            <span className="texto-aux block text-amber-700">
              Não há {tipoSemEstoque} disponível no estoque: cadastre aqui ou abra um pedido de compra.
            </span>
          )}
          {pendente && bloqueio && !erroVisivel && <span className="texto-aux block">{bloqueio}</span>}
        </div>

        {editavel && !aberto && (
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:self-center">
            {controles()}
            <MenuAcoes
              rotulo={`Mais ações do passo ${item.titulo}`}
              acoes={[
                { rotulo: 'Mais opções (observação, lembrete)', icone: <SlidersHorizontal />, onClick: onAbrir },
                { rotulo: item.lembreteEm ? 'Reagendar' : 'Agendar…', icone: <CalendarClock />, onClick: () => setAgendando(true) },
                { rotulo: 'Não se aplica…', icone: <Ban />, onClick: naoSeAplica },
                { rotulo: 'Remover passo', icone: <Trash2 />, perigo: true, onClick: remover },
              ]}
            />
          </div>
        )}
        {podeReverter && (
          <div className="flex flex-wrap items-center justify-end gap-2 sm:self-center">
            {saida && (
              <button type="button" disabled={gravando} onClick={sairDoImpasse} className="btn btn-sm btn-secundario">
                {inativa ? 'Inativar cadastro' : 'Já ajustei pela ficha'}
              </button>
            )}
            <button
              type="button"
              disabled={gravando}
              onClick={desfazer}
              title="Reverter o que este passo fez"
              aria-label={`Reverter o passo ${item.titulo}`}
              className="btn btn-sm btn-secundario"
            >
              <RotateCcw />
              Reverter
            </button>
          </div>
        )}
        {podeEditar && !pendente && (
          <div className="flex items-center gap-1 sm:self-center">
            <button
              type="button"
              disabled={gravando}
              onClick={desfazer}
              title="Desfazer o passo (volta a pendente e reverte o que ele mudou)"
              aria-label={`Desfazer o passo ${item.titulo}`}
              className="btn btn-sm btn-secundario"
            >
              <RotateCcw />
              Desfazer
            </button>
            <MenuAcoes
              rotulo={`Corrigir o passo ${item.titulo}`}
              acoes={[
                ...(item.status === 'feito' && (item.tipo === 'conta' || item.tipo === 'grupo_email')
                  ? [{ rotulo: 'Corrigir login/e-mail…', icone: <Pencil />, onClick: corrigirLogin }]
                  : []),
                { rotulo: item.observacao ? 'Corrigir observação…' : 'Incluir observação…', icone: <Pencil />, onClick: corrigirObservacao },
              ]}
            />
          </div>
        )}
      </div>
      {erroVisivel && (
        <p role="alert" className="erro px-3 pb-2">
          {erroVisivel}
        </p>
      )}
      {aberto && <FormItemProcesso item={item} ticket={ticket} onFechar={onFechar} onLogin={onLogin} />}

      {cadastrando && ob && (
        <NewEmployeeModal
          inicial={{
            nome: ob.nomeColaborador,
            email: ob.emailColaborador,
            cargo: ob.cargo,
            setorId: ob.setorId,
            gestorId: ob.gestorId,
            dataAdmissao: ob.dataAdmissao,
            // Só o admin de T.I. dá papel acima de colaborador (mesma regra do banco)
            papel: currentRole === 'ti_admin' ? ob.papelAcessoSugerido || 'colaborador' : 'colaborador',
          }}
          onCriado={async (id) => {
            await executar(async () => {
              const f = await registrar(item, 'feito', { dados: { colaborador_id: id }, observacao: 'Cadastro criado a partir do pedido do RH', colaboradorId: id });
              if (f) return f;
              // Login automático: a senha provisória aparece já, sem o passo extra
              await aposLigarPessoa(id);
              return null;
            });
          }}
          onClose={() => setCadastrando(false)}
        />
      )}
      {novoAtivo && (
        <NewAssetModal
          inicial={(() => {
            // Kit: cadastra a peça que ainda falta (teclado ou mouse) ou o kit inteiro
            const pecas = pecasDoPasso(item.titulo);
            const peca = pecas.length > 1 ? pecas.find((_, i) => !ativoIds[i]) || pecas[0] : pecas[0];
            const nome = pecas.length > 1 ? peca.rotulo : item.titulo;
            // Tipo do passo já escolhido (o nome segue tipo + marca + modelo); sem tipo conhecido, só o nome
            // (kit inteiro ainda vazio: abre no modo kit, que define o próprio tipo)
            const kitInteiro = pecas.length > 1 && !ativoIds.some(Boolean);
            const base: Partial<Asset> =
              !kitInteiro && peca.tipoCadastro && peca.categoria
                ? { categoria: peca.categoria, customFields: { tipoEquipamento: peca.tipoCadastro } }
                : { nome, categoria: categoriaDoNome(nome) };
            // 23/12 (reteste D): nasce no setor de quem recebe, não no padrão "T.I."
            return comSetorDeQuemRecebe(base, setorDeQuemRecebe(colab, ob));
          })()}
          entregaNoPasso={colab?.nome || ob?.nomeColaborador}
          loteInicial={ehKit(item.titulo) && !ativoIds.some(Boolean) ? 'kit' : undefined}
          onCriadosVarios={(lista: Asset[]) => {
            // Cada peça criada vai para a lista do seu tipo (teclado, mouse)
            const pecas = pecasDoPasso(item.titulo);
            setAtivoIds((atual) =>
              pecas.map((p, i) => lista.find((a) => p.padrao?.test(normalizar(`${a.nome} ${a.modelo || ''}`)))?.id || atual[i] || lista[i]?.id || '')
            );
            setNovoAtivo(false);
          }}
          onCriado={(a: Asset) => {
            // Entra na primeira peça ainda vazia (no kit, a que faltar)
            setAtivoIds((atual) => {
              const n = pecasDoPasso(item.titulo).map((_, i) => atual[i] || '');
              const vazio = n.findIndex((x) => !x);
              n[vazio >= 0 ? vazio : 0] = a.id;
              return n;
            });
            setNovoAtivo(false);
          }}
          onClose={() => setNovoAtivo(false)}
        />
      )}
      {novoAcessorio && (
        <CadastroRapidoAcessorio
          nome={item.titulo}
          tipo={tipoAcessorio}
          onCriado={(id) => {
            setEstoqueId(id);
            setNovoAcessorio(false);
          }}
          onFechar={() => setNovoAcessorio(false)}
        />
      )}
      {novaLicenca && (
        <SoftwareFormModal
          onClose={() => setNovaLicenca(false)}
          onSalvo={(lic) => {
            setLicencasNovas((p) => [...p.filter((x) => x.id !== lic.id), lic]);
            if (item.tipo === 'conta') setLicContaId(lic.id);
            if (item.tipo === 'licenca') setLicencaId(lic.id);
          }}
        />
      )}
      {agendando && <JanelaAgendar item={item} onFechar={() => setAgendando(false)} />}
      {pedindo && (
        <FormPedido
          inicial={pedindo}
          simples={currentRole !== 'ti_admin' && currentRole !== 'ti_suporte'}
          onClose={() => setPedindo(null)}
          onSalvo={(p) => setPedidoAberto(p.id)}
        />
      )}
      {pedidoAberto && <FichaPedido pedidoId={pedidoAberto} onClose={() => setPedidoAberto(null)} />}
    </div>
  );
};

// -----------------------------------------------------------------------------
// Agendar um passo (data + observação); reagendar cancela o lembrete anterior
// -----------------------------------------------------------------------------
const JanelaAgendar: React.FC<{ item: ProcessoItem; onFechar: () => void }> = ({ item, onFechar }) => {
  const { agendarPasso } = useApp();
  const [data, setData] = useState(item.lembreteEm || '');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const salvar = async (nova: string | null) => {
    if (gravando) return;
    if (nova !== null && !nova) return setErro('Escolha a data.');
    setErro(null);
    setGravando(true);
    const f = await agendarPasso(item.id, nova, obs.trim() || undefined);
    setGravando(false);
    if (f) return setErro(f);
    onFechar();
  };
  return (
    <Janela
      tamanho="p"
      icone={<CalendarClock className="ico" />}
      titulo={item.lembreteEm ? 'Reagendar passo' : 'Agendar passo'}
      subtitulo={`${ACAO_DO_TIPO[item.tipo]}: ${item.titulo}`}
      onFechar={onFechar}
      idTitulo="janela-agendar"
      rodape={
        <>
          {item.lembreteEm ? (
            <button type="button" disabled={gravando} onClick={() => salvar(null)} className="btn btn-perigo">
              Tirar agendamento
            </button>
          ) : (
            <span />
          )}
          <span className="flex gap-2">
            <button type="button" onClick={onFechar} className="btn btn-secundario">
              Cancelar
            </button>
            <button type="button" disabled={gravando} onClick={() => salvar(data)} className="btn btn-primario">
              {gravando ? 'Salvando…' : 'Agendar'}
            </button>
          </span>
        </>
      }
    >
      <div className="space-y-3">
        <p className="texto-aux">
          O passo continua pendente e aparece como "Agendado para…". No dia, entra no Precisa de atenção e nos Lembretes.
          {item.lembreteEm ? ` Hoje está marcado para ${formatDate(item.lembreteEm)}.` : ''}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="agenda-data" className="rotulo">
              Data *
            </label>
            <CampoData
              id="agenda-data"
              min={isoLocal(new Date())}
              valor={data}
              onMudar={(v) => {
                setData(v);
                setErro(null);
              }}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="agenda-obs" className="rotulo">
              Observação
            </label>
            <input id="agenda-obs" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: entregar no 1º dia, na recepção" className="campo" />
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

// -----------------------------------------------------------------------------
// Cadastro rápido de acessório no estoque, sem sair do passo
// -----------------------------------------------------------------------------
const CadastroRapidoAcessorio: React.FC<{ nome: string; tipo: TipoAcessorio; onCriado: (id: string) => void; onFechar: () => void }> = ({ nome, tipo, onCriado, onFechar }) => {
  const { salvarItemEstoque } = useRecursos();
  const [d, setD] = useState({ nome, tipo, marca: '', quantidade: '1', valor: undefined as number | undefined });
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGravando(true);
    const r = await salvarItemEstoque({
      nome: d.nome.trim(),
      tipo: d.tipo,
      marca: d.marca.trim() || undefined,
      minimo: 0,
      ativo: true,
      valorUnitario: d.valor,
      quantidadeInicial: Math.max(0, Math.round(Number(d.quantidade) || 0)),
    });
    setGravando(false);
    if (r.item) return onCriado(r.item.id);
    setErro(r.erro || 'Não foi possível cadastrar.');
  };
  return (
    <Janela
      tamanho="p"
      icone={<Package className="ico" />}
      titulo="Cadastrar acessório no estoque"
      subtitulo="Item controlado por quantidade (sem patrimônio)"
      onFechar={onFechar}
      idTitulo="janela-acessorio-rapido"
      rodape={
        <span className="ml-auto flex gap-2">
          <button type="button" onClick={onFechar} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="submit" form="form-acessorio-rapido" disabled={gravando} className="btn btn-primario">
            {gravando ? 'Salvando…' : 'Cadastrar e usar'}
          </button>
        </span>
      }
    >
      <form id="form-acessorio-rapido" onSubmit={salvar} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="ar-nome" className="rotulo">
            Nome *
          </label>
          <input id="ar-nome" required value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} className="campo" />
        </div>
        <div>
          <label htmlFor="ar-tipo" className="rotulo">
            Tipo
          </label>
          <select id="ar-tipo" value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value as TipoAcessorio })} className="campo">
            {(Object.keys(ROTULO_TIPO_ACESSORIO) as TipoAcessorio[]).map((t) => (
              <option key={t} value={t}>
                {ROTULO_TIPO_ACESSORIO[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ar-marca" className="rotulo">
            Marca
          </label>
          <CampoSugestoes id="ar-marca" value={d.marca} onChange={(v) => setD({ ...d, marca: v })} sugestoes={FABRICANTES.acessorio} />
        </div>
        <div>
          <label htmlFor="ar-qtd" className="rotulo">
            Quantidade que entra agora
          </label>
          <input id="ar-qtd" type="number" min={0} step={1} value={d.quantidade} onChange={(e) => setD({ ...d, quantidade: e.target.value })} className="campo" />
        </div>
        <div>
          <label htmlFor="ar-valor" className="rotulo">
            Valor unitário
          </label>
          <CampoMoeda id="ar-valor" valor={d.valor} onMudar={(v) => setD({ ...d, valor: v })} />
        </div>
        {erro && (
          <p role="alert" className="erro sm:col-span-2">
            {erro}
          </p>
        )}
      </form>
    </Janela>
  );
};

/** Diz o que aconteceu com o login (senha, demonstração ou erro) */
export function avisoDoLogin(r: ResultadoLogin): Promise<void> | null {
  if ('demo' in r) {
    return avisar({
      titulo: 'Na demonstração o login não é criado',
      mensagem: 'Sem banco não há contas de acesso. Em produção, a senha provisória aparece aqui na hora, para copiar, e o passo "Acesso ao Nexus" conclui sozinho.',
    });
  }
  if ('erro' in r) return avisar({ titulo: 'O login não foi criado', mensagem: `${r.erro}\n\nUse o passo "Acesso ao Nexus" para tentar de novo.` });
  return null;
}
