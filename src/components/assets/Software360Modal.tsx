import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { formatCurrency, formatDate, isoLocal } from '../../utils/formatters.ts';
import { Key, ExternalLink, Pencil, RefreshCw, Paperclip, UserPlus, UserMinus, CheckCircle2, AlertCircle, Ban, ChevronRight, Minus, Plus } from 'lucide-react';
import { CampoMoeda } from '../ui/Campos.tsx';
import { CampoData } from '../ui/CampoData.tsx';
import { FaturasSecao } from '../financeiro/FaturasSecao.tsx';
import { chamadosDoSoftware } from '../../utils/vinculos.ts';
import { pagamentoComTotal, valorDoAssentoNoTotal, valorMoedaNoAjuste } from '../../utils/licencaValores.ts';
import { ChamadosVinculados } from '../servicedesk/ChamadosVinculados.tsx';
import { contratoQuePagaLicenca, nomeContrato } from '../../utils/contratos.ts';
import { ROTULO_FORMA_COBRANCA, ROTULO_FORMA_PAGAMENTO, custoMensalPorAssento, dataLimiteCancelamento, fonteCustoLicenca } from '../../utils/financeiro.ts';
import { HistoricoAlteracoes } from '../comum/HistoricoAlteracoes.tsx';
import { LembreteLicenca } from './LembreteLicenca.tsx';
import { ContratoPorId } from '../financeiro/FinanceiroViews.tsx';
import { PODE_AJUSTAR_ASSENTOS, historicoAssentos, licencaAtiva, quantidadeContratadaDaLicenca } from '../../utils/licencas.ts';
import { avisar, confirmar, confirmarMovimento, pedirTexto } from '../ui/dialogo.tsx';
import { chamadoEncerrado } from '../../utils/atendimento.ts';
import { Janela, Dado } from '../ui/Janela.tsx';
import { Abas, type ItemAba } from '../ui/Abas.tsx';
import { Busca, Vazio } from '../ui/Tela.tsx';
import { CartaoInfo, GradeInfo } from '../ui/CartaoInfo.tsx';
import { ArtigosVinculados } from '../materiais/ArtigosVinculados.tsx';
import type { DadosPagamento, EventoLicenca, SoftwareLicense } from '../../types/index.ts';

interface Software360ModalProps {
  softwareId: string;
  /** Seção 28: abre já em Pessoas e assentos com esta pessoa escolhida (atalho da ficha da pessoa) */
  entregarPara?: string;
  onClose: () => void;
}

type AbaSoftware = 'resumo' | 'pessoas' | 'custo' | 'chamados' | 'historico';

type FonteCusto = ReturnType<typeof fonteCustoLicenca>;

/** Texto do botão some no celular (fica só o ícone, com o nome no title/aria-label) */
const Rotulo: React.FC<{ texto: string }> = ({ texto }) => <span className="hidden sm:inline">{texto}</span>;

/** Assentos usados/livres com a barra de ocupação */
const BarraAssentos: React.FC<{ license: SoftwareLicense }> = ({ license }) => {
  const livres = Math.max(0, license.assentosTotais - license.assentosAlocados);
  const ocupacao = Math.round((license.assentosAlocados / (license.assentosTotais || 1)) * 100);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="texto-aux">
          <span className="font-mono text-base font-semibold text-slate-900">
            {license.assentosAlocados} / {license.assentosTotais}
          </span>{' '}
          assentos em uso ({ocupacao}%)
        </p>
        <span className={`selo ${livres === 0 ? 'selo-problema' : livres <= 3 ? 'selo-atencao' : 'selo-ok'}`}>
          {livres} livre{livres === 1 ? '' : 's'}
        </span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-label="Ocupação dos assentos"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, ocupacao)}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            ocupacao >= 100 ? 'bg-red-500' : ocupacao >= 85 ? 'bg-amber-500' : 'bg-blue-600'
          }`}
          style={{ width: `${Math.min(100, ocupacao)}%` }}
        />
      </div>
    </div>
  );
};

/** Valor, por assento, renovação/fim e prazo para cancelar (fonte única do custo) */
const ValoresCusto: React.FC<{ fonte: FonteCusto; license: SoftwareLicense; porAssento: number; pg?: DadosPagamento; limite?: string }> = ({
  fonte,
  porAssento,
  pg,
  limite,
}) => (
  <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    <Dado rotulo="Valor">
      <span className="font-mono">
        {formatCurrency(fonte.valor)}
        {fonte.periodicidade === 'anual' ? '/ano' : fonte.periodicidade === 'unico' ? ' (único)' : '/mês'}
      </span>
      <span className="block font-normal text-slate-500">{fonte.origem}</span>
    </Dado>
    <Dado rotulo="Por assento">
      <span className="num">{formatCurrency(porAssento)}/mês</span>
      {(fonte.licencasNoContrato || 0) > 1 && (
        <span className="block font-normal text-slate-500">
          {formatCurrency(fonte.mensalDaLicenca)}/mês deste software (contrato dividido entre {fonte.licencasNoContrato} softwares, pelos assentos de cada um)
        </span>
      )}
    </Dado>
    <Dado rotulo={fonte.forma === 'contrato' ? 'Fim do contrato' : 'Renovação'}>
      {fonte.renovacao ? formatDate(fonte.renovacao) : '—'}
      {pg?.renovacaoAutomatica && <span className="block font-normal text-slate-500">renova sozinho</span>}
    </Dado>
    <Dado rotulo="Cancelar até">{limite ? formatDate(limite) : '—'}</Dado>
  </dl>
);

export const Software360Modal: React.FC<Software360ModalProps> = ({ softwareId, entregarPara, onClose }) => {
  const {
    licenses,
    employees,
    departments,
    allocateLicense,
    revokeLicense,
    ajustarAssentosLicenca,
    eventosDaLicenca,
    setSelectedEmployeeIdFor360,
    setSelectedTicketIdForDetail,
    setSoftwareToEdit,
    setSoftwareModalOpen,
    currentRole,
    fornecedores,
    podeDescartarPendencias,
    tickets,
    contratos,
    atribuicoesLicenca,
    mudarSituacaoLicenca,
    editarLicenca,
    faturas,
    abrirFicha,
  } = useApp();
  const [aba, setAba] = useState<AbaSoftware>(entregarPara ? 'pessoas' : 'resumo');
  // Seção 6: contrato aberto por cima da ficha (renovar, ver faturas)
  const [contratoAberto, setContratoAberto] = useState<string | null>(null);

  const [selectedColabToAssign, setSelectedColabToAssign] = useState(entregarPara || '');
  const [alocando, setAlocando] = useState(false);
  const [colabFilterSearch, setColabFilterSearch] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [isEditingSeats, setIsEditingSeats] = useState(false);
  const [newTotalSeats, setNewTotalSeats] = useState<number>(0);
  const [motivoAjuste, setMotivoAjuste] = useState('');
  const [novoValor, setNovoValor] = useState<number | undefined>(undefined);
  const [erroAjuste, setErroAjuste] = useState<string | null>(null);
  // Valor fechado em outra moeda: o valor na moeda é informado no ajuste
  const [novoValorMoeda, setNovoValorMoeda] = useState<number | undefined>(undefined);
  const [salvandoAjuste, setSalvandoAjuste] = useState(false);
  const [eventos, setEventos] = useState<EventoLicenca[]>([]);
  // 17/12: renovar com escolha de data (+1/+12 meses), valor e observação
  const [renovacao, setRenovacao] = useState<{ data: string; valor: number | undefined; valorMoeda?: number; obs: string } | null>(null);
  const [renovando, setRenovando] = useState(false);

  const license = licenses.find((l) => l.id === softwareId);
  const podeAjustar = PODE_AJUSTAR_ASSENTOS.includes(currentRole);
  const podeVerCapacidade = podeAjustar || currentRole === 'ti_suporte';
  const totalAtual = license?.assentosTotais;
  const valorAtual = license?.valorMensal;

  useEffect(() => {
    if (!podeVerCapacidade) return;
    let vivo = true;
    eventosDaLicenca(softwareId)
      .then((lista) => vivo && setEventos(lista))
      .catch(() => vivo && setEventos([]));
    return () => {
      vivo = false;
    };
    // eventosDaLicenca muda a cada render do provedor; recarrega quando total ou valor mudam
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [softwareId, totalAtual, valorAtual, podeVerCapacidade]);

  if (!license) return null;

  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  // Lote 1: situação, contrato que paga e histórico de assentos
  const ativa = licencaAtiva(license);
  const contratoPagador = contratoQuePagaLicenca(license.id, contratos);
  const historico = historicoAssentos(atribuicoesLicenca, { licencaId: license.id });
  // Último contrato que cobriu a licença (para renovar quando nenhum está vigente)
  const ultimoContrato = contratos
    .filter((c) => c.itens.some((i) => i.licencaId === license.id))
    .sort((a, b) => (b.fim || '9999').localeCompare(a.fim || '9999'))[0];
  // Seção 6: custo e renovação vêm da fonte única (contrato, licença ou sem custo)
  const fonte = fonteCustoLicenca(license, contratos, undefined, licenses);
  const pg = fonte.forma === 'contrato' ? fonte.contrato?.pagamento : license.pagamento;
  const limite = dataLimiteCancelamento(fonte.renovacao, pg?.avisoCancelamentoDias);
  const chamados = chamadosDoSoftware(tickets, license.id);

  const onEditar = () => {
    setSoftwareToEdit(license);
    setSoftwareModalOpen(true);
  };
  const nomePessoa = (id: string) => employees.find((e) => e.id === id)?.nome || 'Pessoa removida';

  // Lote 1 (L3): inativar com motivo (a licença fica no histórico); antes, liberar os assentos
  const inativar = async () => {
    const explicacao =
      'A licença não é excluída: fica no histórico e sai das listas de atribuição. Dá para desfazer: o administrador de T.I. reativa quando quiser.';
    if (license.colaboradoresIds.length > 0) {
      setAba('pessoas');
      await avisar({
        titulo: `Antes de inativar, libere ${license.colaboradoresIds.length === 1 ? 'o assento' : `os ${license.colaboradoresIds.length} assentos`} em uso.`,
        mensagem: explicacao,
      });
      return;
    }
    const motivo = await pedirTexto({
      titulo: `Inativar ${license.nome}?`,
      mensagem: `${explicacao}\n\nEx.: contrato encerrado; trocado pelo Google Workspace.`,
      rotulo: 'Motivo da inativação',
      minimo: 5,
      confirmar: 'Inativar',
      perigo: true,
    });
    if (!motivo) return;
    const falha = await mudarSituacaoLicenca(license.id, false, motivo);
    if (falha) return setFeedbackMsg({ text: falha, type: 'error' });
    setFeedbackMsg({ text: 'Licença inativada. Ela sai das listas de atribuição.', type: 'success' });
  };
  const reativar = async () => {
    if (!(await confirmar(`Reativar ${license.nome}?\n\nEla volta às listas de atribuição. Dá para inativar de novo depois, com motivo.`))) return;
    const falha = await mudarSituacaoLicenca(license.id, true);
    setFeedbackMsg(falha ? { text: falha, type: 'error' } : { text: 'Licença reativada.', type: 'success' });
  };
  // Renovar (cobrança própria): diálogo com nova data (atalhos +1/+12 meses),
  // valor e observação; o lembrete acompanha sozinho ao salvar
  const somarMeses = (iso: string, meses: number) => {
    const d = new Date(`${iso}T12:00:00`);
    d.setMonth(d.getMonth() + meses);
    return isoLocal(d);
  };
  const abrirRenovacao = () => {
    const atual = license.dataRenovacao;
    const base = atual && atual >= isoLocal(new Date()) ? atual : isoLocal(new Date());
    setRenovacao({
      data: somarMeses(base, license.tipoCobranca === 'anual' ? 12 : 1),
      valor: license.valorMensal,
      valorMoeda: license.pagamento?.valorMoeda,
      obs: '',
    });
  };
  const confirmarRenovacao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renovacao?.data) return;
    const outraMoeda = !!license.pagamento?.moeda && license.pagamento.moeda !== 'BRL';
    if (outraMoeda && renovacao.valorMoeda === undefined) return setFeedbackMsg({ text: `Informe o valor em ${license.pagamento?.moeda}: é ele que gera as faturas.`, type: 'error' });
    setRenovando(true);
    const falha = await editarLicenca(license.id, {
      dataRenovacao: renovacao.data,
      // Preço por assento acompanha o novo total (senão o ajuste de assentos volta ao preço velho)
      ...(renovacao.valor !== undefined
        ? {
            valorMensal: renovacao.valor,
            pagamento: license.pagamento && {
              ...pagamentoComTotal(license.pagamento, renovacao.valor, license.assentosTotais)!,
              ...(outraMoeda ? { valorMoeda: renovacao.valorMoeda } : {}),
            },
          }
        : {}),
      ...(renovacao.obs.trim()
        ? { observacoes: [license.observacoes, `Renovação em ${formatDate(isoLocal(new Date()))}: ${renovacao.obs.trim()}`].filter(Boolean).join('\n') }
        : {}),
    });
    setRenovando(false);
    if (falha) return setFeedbackMsg({ text: falha, type: 'error' });
    setRenovacao(null);
    setFeedbackMsg({ text: `Renovada: próxima renovação em ${formatDate(renovacao.data)}.`, type: 'success' });
  };
  // Fase 8: nome do cadastro de fornecedores; sem vínculo, o texto antigo
  const nomeFornecedor = fornecedores.find((f) => f.id === license.fornecedorId)?.nome || license.fornecedor;
  // Fecha perguntando se houver fatura em digitação
  const fechar = () => {
    void podeDescartarPendencias().then((ok) => ok && onClose());
  };
  const freeSeats = Math.max(0, license.assentosTotais - license.assentosAlocados);

  // Colaboradores ativos que NÃO possuem esta licença
  const unassignedEmployees = employees.filter((emp) => emp.status === 'ativo' && !license.colaboradoresIds.includes(emp.id));

  // Colaboradores que POSSUEM esta licença (filtrados por busca)
  const termo = colabFilterSearch.toLowerCase();
  const assignedEmployees = employees
    .filter((emp) => license.colaboradoresIds.includes(emp.id))
    .filter(
      (emp) => emp.nome.toLowerCase().includes(termo) || emp.email.toLowerCase().includes(termo) || emp.cargo.toLowerCase().includes(termo)
    );

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedColabToAssign || alocando) return;

    if (freeSeats <= 0) {
      setFeedbackMsg({
        text: 'Não há assentos livres disponíveis neste contrato. Aumente o total de assentos antes de alocar.',
        type: 'error',
      });
      setTimeout(() => setFeedbackMsg(null), 4000);
      return;
    }

    const colab = employees.find((emp) => emp.id === selectedColabToAssign);
    setAlocando(true);
    const erroAlocar = await allocateLicense(license.id, selectedColabToAssign);
    setAlocando(false);
    if (erroAlocar) {
      setFeedbackMsg({ text: erroAlocar, type: 'error' });
      setTimeout(() => setFeedbackMsg(null), 5000);
      return;
    }
    setSelectedColabToAssign('');
    setFeedbackMsg({
      text: `Assento alocado com sucesso para ${colab?.nome || 'o colaborador'}!`,
      type: 'success',
    });
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  const handleRevoke = async (empId: string, empNome: string) => {
    // Seção 9.1: com desligamento em andamento, a liberação é feita pelo passo do checklist
    const desligamento = tickets.find(
      (t) => t.tipo === 'offboarding' && !chamadoEncerrado(t) && (t.colaboradorId || t.offboarding?.colaboradorId) === empId
    );
    if (desligamento) {
      const ir = await confirmar({
        titulo: `${empNome} está em desligamento (${desligamento.codigo})`,
        mensagem: `Libere o assento pelo passo "Liberar licença" do checklist: assim o desligamento registra quem fez, quando e a confirmação de que o acesso foi removido no painel do fornecedor.\n\nNada é alterado aqui.`,
        confirmar: 'Abrir o desligamento',
      });
      if (ir) setSelectedTicketIdForDetail(desligamento.id);
      return;
    }
    const primeiro = empNome.split(' ')[0];
    const r = await confirmarMovimento({
      titulo: `Liberar o assento de ${empNome}`,
      item: license.nome,
      de: empNome,
      para: 'Saldo livre da licença',
      efeitos: [
        `A vaga volta ao saldo livre na hora (${license.assentosAlocados - 1} de ${license.assentosTotais} em uso)`,
        'A saída fica no histórico de assentos, com o motivo',
      ],
      foraDoNexus: [`Remover o acesso de ${primeiro} no painel do fornecedor (o Nexus não mexe na conta lá)`],
      motivos: ['Desligamento', 'Troca de licença / plano', 'Não usa mais'],
      confirmacoes: [
        {
          texto: `Removi o acesso de ${primeiro} a ${license.nome} no painel do fornecedor`,
          link: license.urlPainel ? { url: license.urlPainel, rotulo: `Abrir o painel de ${license.nome}` } : undefined,
        },
      ],
      desfazer: 'Dá para desfazer alocando o assento de novo; o histórico guarda as duas movimentações.',
      confirmar: 'Liberar assento',
      perigo: true,
    });
    if (!r) return;
    revokeLicense(license.id, empId, r.motivo);
    setFeedbackMsg({
      text: `Assento de ${empNome} liberado com sucesso. Saldo livre atualizado!`,
      type: 'success',
    });
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  // Mesma fonte do custo mostrado na lista e na ficha (licença antiga sem forma gravada, mas paga por contrato, é 'contrato')
  const formaCobranca = fonte.forma;
  const contratada = formaCobranca === 'contrato' ? quantidadeContratadaDaLicenca(license.id, contratos) : null;
  const nomeQuem = (id?: string) => (id ? employees.find((e) => e.id === id)?.nome || 'Pessoa removida' : 'Sistema');

  const abrirAjuste = () => {
    setNewTotalSeats(license.assentosTotais);
    setNovoValor(license.valorMensal ?? 0);
    setNovoValorMoeda(license.pagamento?.valorMoeda);
    setMotivoAjuste('');
    setErroAjuste(null);
    setIsEditingSeats(true);
  };

  // Preço por assento: o total acompanha os assentos. Valor fechado: o total não muda sozinho
  const porAssentoLic = !!license.pagamento?.precoPorAssento;
  const valorDoAssento =
    license.pagamento?.valorAssento ?? (license.assentosTotais > 0 ? (license.valorMensal || 0) / license.assentosTotais : 0);
  const totalPorAssento = (n: number) => Math.round(valorDoAssento * n * 100) / 100;
  // O valor guardado é do período da cobrança (mensal ou anual): mostrar sempre a unidade
  const sufixoPeriodo = license.tipoCobranca === 'anual' ? '/ano' : '/mês';
  const difAssentos = newTotalSeats - license.assentosTotais;
  const moedaLic = license.pagamento?.moeda && license.pagamento.moeda !== 'BRL' ? license.pagamento.moeda : null;
  const simboloMoeda = moedaLic === 'USD' ? 'US$' : '€';
  const difValor = formaCobranca === 'propria' ? Math.round(((novoValor ?? 0) - (license.valorMensal || 0)) * 100) / 100 : 0;
  const mudarTotalAjuste = (v: number) => {
    setNewTotalSeats(v);
    if (formaCobranca === 'propria' && porAssentoLic && Number.isFinite(v) && v >= 0) setNovoValor(totalPorAssento(v));
  };

  const handleSaveTotalSeats = async () => {
    if (salvandoAjuste) return;
    setErroAjuste(null);
    setSalvandoAjuste(true);
    const valor = formaCobranca === 'propria' ? novoValor : undefined;
    const pedeMoeda = formaCobranca === 'propria' && !!moedaLic && !porAssentoLic;
    if (pedeMoeda && novoValorMoeda === undefined) {
      setSalvandoAjuste(false);
      return setErroAjuste(`Informe o valor em ${moedaLic}: é ele que gera as faturas.`);
    }
    const falha = await ajustarAssentosLicenca(license.id, newTotalSeats, valor, motivoAjuste, pedeMoeda ? novoValorMoeda : undefined);
    setSalvandoAjuste(false);
    if (falha) return setErroAjuste(falha);
    setIsEditingSeats(false);
    setFeedbackMsg({
      text: `Quantidade total de assentos atualizada para ${newTotalSeats}!`,
      type: 'success',
    });
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  const abas: ItemAba<AbaSoftware>[] = [
    { id: 'resumo', rotulo: 'Resumo' },
    { id: 'pessoas', rotulo: 'Pessoas e assentos', contador: license.colaboradoresIds.length },
    { id: 'custo', rotulo: 'Custo e faturas' },
    { id: 'chamados', rotulo: 'Chamados', contador: chamados.length },
    ...(isTI ? [{ id: 'historico' as const, rotulo: 'Histórico' }] : []),
  ];
  const abaAtual = abas.some((a) => a.id === aba) ? aba : 'resumo';
  // Painéis ficam montados (escondidos) para não perder o que está em digitação (ex.: fatura)
  const painel = (id: AbaSoftware) => (abaAtual === id ? 'space-y-4' : 'hidden');

  const linkContrato = (id: string, nome: string) => (
    <button type="button" onClick={() => setContratoAberto(id)} className="link">
      {nome}
    </button>
  );

  // 23/12: licença criada por compra: a fatura do pedido de origem (é do pedido, não da licença: chk_fatura_alvo)
  const compraOrigem = license.pedidoId ? faturas.filter((f) => f.pedidoId === license.pedidoId) : [];

  // Gastos no lugar certo: software pago por contrato mostra (e lança) os do contrato
  const secaoFaturas = (() => {
    if (fonte.forma === 'contrato' && fonte.contrato) {
      return (
        <div className="space-y-2">
          <p className="texto-aux">Gastos do contrato {nomeContrato(fonte.contrato)} (que paga este software):</p>
          <FaturasSecao alvo={{ contratoId: fonte.contrato.id }} periodicidade={fonte.contrato.periodicidade} valorPadrao={fonte.contrato.valor} />
          {faturas.some((f) => f.licencaId === license.id) && (
            <FaturasSecao alvo={{ licencaId: license.id }} bloqueioLancamento="Gastos antigos, de quando a cobrança era no próprio software." />
          )}
        </div>
      );
    }
    if (fonte.forma === 'sem_custo' && !faturas.some((f) => f.licencaId === license.id)) return null;
    return (
      <FaturasSecao
        alvo={{ licencaId: license.id }}
        periodicidade={license.tipoCobranca || 'mensal'}
        valorPadrao={license.valorMensal}
        bloqueioLancamento={fonte.forma === 'sem_custo' ? 'Software sem custo: não recebe gastos novos.' : undefined}
      />
    );
  })();

  const avisoSemContrato = (
    <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
      <p>Este software é pago por contrato, mas nenhum contrato vigente o cobre.</p>
      {isTI && (
        <div className="flex flex-wrap gap-2">
          {ultimoContrato && (
            <button type="button" onClick={() => setContratoAberto(ultimoContrato.id)} className="btn btn-sm btn-secundario">
              Renovar o contrato {nomeContrato(ultimoContrato)}
            </button>
          )}
          <button type="button" onClick={() => onEditar()} className="btn btn-sm btn-secundario">
            Passar a cobrar no software
          </button>
        </div>
      )}
    </div>
  );


  return (
    <>
      <Janela
        tamanho="ficha"
        icone={<Key className="ico" />}
        rotuloCaminho={license.nome}
        titulo={
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate">{license.nome}</span>
            {!ativa && <span className="selo selo-neutro shrink-0">Inativa</span>}
          </span>
        }
        subtitulo={
          <>
            {nomeFornecedor || 'Sem fornecedor'}
            {contratoPagador && ` · paga pelo contrato ${nomeContrato(contratoPagador)}`}
          </>
        }
        onFechar={fechar}
        acoes={
          <>
            {isTI && (
              <button
                type="button"
                title="Editar"
                aria-label="Editar"
                onClick={async () => {
                  // Fase 8: a ficha fecha; pergunta antes se há fatura em digitação
                  if (!(await podeDescartarPendencias())) return;
                  setSoftwareToEdit(license);
                  setSoftwareModalOpen(true);
                  onClose();
                }}
                className="btn btn-sm btn-secundario"
              >
                <Pencil />
                <Rotulo texto="Editar" />
              </button>
            )}
            {/* Lote 1 (L3): inativar com motivo; reativar só o administrador */}
            {currentRole === 'ti_admin' && !ativa && (
              <button type="button" title="Reativar" aria-label="Reativar" onClick={reativar} className="btn btn-sm btn-secundario">
                <CheckCircle2 />
                <Rotulo texto="Reativar" />
              </button>
            )}
            {isTI && ativa && fonte.forma === 'propria' && (
              <button type="button" title="Renovar" aria-label="Renovar" onClick={abrirRenovacao} className="btn btn-sm btn-secundario">
                <RefreshCw />
                <Rotulo texto="Renovar" />
              </button>
            )}
            {isTI && ativa && (
              <button type="button" title="Inativar" aria-label="Inativar" onClick={inativar} className="btn btn-sm btn-perigo">
                <Ban />
                <Rotulo texto="Inativar" />
              </button>
            )}
          </>
        }
        faixa={<Abas<AbaSoftware> rotulo="Seções da ficha do software" itens={abas} ativa={abaAtual} onMudar={setAba} />}
      >
        {feedbackMsg && (
          <p
            role="status"
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
              feedbackMsg.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {feedbackMsg.type === 'success' ? <CheckCircle2 className="ico" /> : <AlertCircle className="ico" />}
            <span>{feedbackMsg.text}</span>
          </p>
        )}

        {/* ---------------- Resumo ---------------- */}
        <div role="tabpanel" aria-label="Resumo" className={painel('resumo')}>
          {!ativa && (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
              Inativada{license.inativadaEm ? ` em ${formatDate(license.inativadaEm)}` : ''}
              {license.inativadaPor ? ` por ${nomePessoa(license.inativadaPor)}` : ''}: {license.inativacaoMotivo || 'sem motivo'}
            </p>
          )}

          {/* Seção 50: o principal em cartões (mesmo padrão do topo do chamado) */}
          <GradeInfo>
            <CartaoInfo
              rotulo="Assentos em uso"
              tom={license.assentosTotais > 0 && license.assentosAlocados >= license.assentosTotais ? 'problema' : license.assentosTotais > 0 && license.assentosAlocados / license.assentosTotais >= 0.85 ? 'atencao' : undefined}
            >
              <button type="button" onClick={() => setAba('pessoas')} className="link text-left">
                {license.assentosAlocados} de {license.assentosTotais}
              </button>
            </CartaoInfo>
            <CartaoInfo rotulo="Fornecedor">{nomeFornecedor || license.fabricante || 'Não informado'}</CartaoInfo>
            {/* 22/12 (achado 47): o valor sempre aparece no Resumo para a T.I. (sem custo / não informado também) */}
            {isTI && (
              <CartaoInfo rotulo="Valor" tom={fonte.forma !== 'sem_custo' && !(fonte.valor > 0) ? 'atencao' : undefined}>
                {fonte.forma === 'sem_custo' ? (
                  'Sem custo'
                ) : fonte.valor > 0 ? (
                  <>
                    {formatCurrency(fonte.valor)}
                    {fonte.periodicidade === 'anual' ? '/ano' : fonte.periodicidade === 'unico' ? ' (único)' : '/mês'}
                  </>
                ) : (
                  'Não informado'
                )}
                {fonte.forma === 'contrato' && <span className="block texto-aux font-normal">pelo contrato</span>}
                {fonte.forma !== 'sem_custo' && !(fonte.valor > 0) && <span className="block texto-aux font-normal">informe em Editar</span>}
              </CartaoInfo>
            )}
            {fonte.renovacao && (
              <CartaoInfo rotulo={fonte.forma === 'contrato' ? 'Fim do contrato' : 'Renovação'}>
                {formatDate(fonte.renovacao)}
                {limite && <span className="block texto-aux font-normal">cancelar até {formatDate(limite)}</span>}
              </CartaoInfo>
            )}
          </GradeInfo>

          {/* Lote 2: artigos de apoio que citam esta licença (some se não houver) */}
          <ArtigosVinculados tipo="licenca" alvoId={license.id} />

          <section className="cartao space-y-3 p-4">
            <h3 className="secao-titulo">Dados do software</h3>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Dado rotulo="Situação">
                <span className={`selo ${ativa ? 'selo-ok' : 'selo-neutro'}`}>{ativa ? 'Ativa' : 'Inativa'}</span>
              </Dado>
              <Dado rotulo="Fabricante">{license.fabricante || '—'}</Dado>
              <Dado rotulo="Tipo de licenciamento">
                {license.tipoLicenciamento === 'dispositivo' ? 'Por dispositivo' : license.tipoLicenciamento === 'ilimitada' ? 'Ilimitada' : 'Por assento (pessoa)'}
              </Dado>
              <Dado rotulo="Responsável pelo aviso">
                {employees.find((e) => e.id === license.responsavelId)?.nome || 'T.I.'}
              </Dado>
              {license.anexoCaminho && (
                <Dado rotulo="Anexo">
                  <button
                    type="button"
                    className="link inline-flex items-center gap-1"
                    onClick={async () => {
                      try {
                        const { linkTemporarioDb } = await import('../../services/supabaseDb.ts');
                        window.open(await linkTemporarioDb(license.anexoCaminho as string), '_blank', 'noopener');
                      } catch (err) {
                        setFeedbackMsg({ text: `Não foi possível abrir o anexo: ${err instanceof Error ? err.message : 'tente de novo'}`, type: 'error' });
                      }
                    }}
                  >
                    <Paperclip className="ico-sm" aria-hidden="true" /> {license.anexoNome || 'Abrir anexo'}
                  </button>
                </Dado>
              )}
              {isTI && (
                <Dado rotulo="Chave / ID do contrato">
                  {license.chaveContrato ? <span className="font-mono break-all">{license.chaveContrato}</span> : '—'}
                </Dado>
              )}
              {license.urlPainel && (
                <Dado rotulo="Painel de administração">
                  <a href={license.urlPainel} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1">
                    Abrir painel
                    <ExternalLink className="ico-sm" aria-hidden="true" />
                  </a>
                </Dado>
              )}
            </dl>
          </section>

          <section className="cartao space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="secao-titulo">Assentos</h3>
              <button type="button" onClick={() => setAba('pessoas')} className="btn btn-sm btn-discreto">
                Ver pessoas
                <ChevronRight />
              </button>
            </div>
            <BarraAssentos license={license} />
          </section>

          {/* Custo e pagamento ficam só na aba própria; aqui só o alerta, se houver */}
          {fonte.semContratoVigente && avisoSemContrato}

          {license.observacoes && (
            <section className="cartao space-y-2 p-4">
              <h3 className="secao-titulo">Observações</h3>
              <p className="whitespace-pre-line text-slate-700">{license.observacoes}</p>
            </section>
          )}
        </div>

        {/* ---------------- Pessoas e assentos ---------------- */}
        <div role="tabpanel" aria-label="Pessoas e assentos" className={painel('pessoas')}>
          <section className="cartao space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="secao-titulo">Capacidade</h3>
              {podeAjustar && ativa && !isEditingSeats && (
                <button type="button" onClick={abrirAjuste} className="btn btn-sm btn-secundario">
                  <Pencil />
                  Ajustar total de assentos
                </button>
              )}
            </div>

            {contratada != null && (
              <p className="texto-aux">
                Contratado: <span className="font-mono font-semibold text-slate-900">{contratada}</span> {contratada === 1 ? 'assento' : 'assentos'} no contrato.
              </p>
            )}
            {isTI && !podeAjustar && (
              <p className="ajuda">O total de assentos é ajustado pelo administrador da T.I.; aqui você aloca e libera pessoas.</p>
            )}

            {podeAjustar && isEditingSeats && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSaveTotalSeats();
                }}
                className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                {/* Ajuste em uma linha: assentos de → para, e o valor no mesmo período da cobrança (mês ou ano) */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`total-assentos-${license.id}`} className="rotulo">
                      Total de assentos
                    </label>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => mudarTotalAjuste(Math.max(license.assentosAlocados, newTotalSeats - 1))} disabled={newTotalSeats <= license.assentosAlocados} aria-label="Um assento a menos" className="btn btn-sm btn-secundario !px-2.5">
                        <Minus />
                      </button>
                      <input
                        id={`total-assentos-${license.id}`}
                        type="number"
                        min={license.assentosAlocados}
                        value={Number.isFinite(newTotalSeats) ? newTotalSeats : ''}
                        onChange={(e) => mudarTotalAjuste(e.target.value === '' ? NaN : Math.trunc(Number(e.target.value)))}
                        className="campo campo-sm w-20 text-center font-mono"
                      />
                      <button type="button" onClick={() => mudarTotalAjuste((Number.isFinite(newTotalSeats) ? newTotalSeats : license.assentosTotais) + 1)} aria-label="Um assento a mais" className="btn btn-sm btn-secundario !px-2.5">
                        <Plus />
                      </button>
                      <span className="texto-aux">
                        hoje {license.assentosTotais}
                        {difAssentos !== 0 && Number.isFinite(difAssentos) && (
                          <strong className={difAssentos > 0 ? 'text-emerald-700' : 'text-amber-700'}> ({difAssentos > 0 ? '+' : ''}{difAssentos})</strong>
                        )}
                      </span>
                    </div>
                    <p className="ajuda">Mínimo: os {license.assentosAlocados} em uso.{formaCobranca === 'contrato' && contratada != null ? ` Máximo: o contratado (${contratada}).` : ''}</p>
                  </div>
                  {formaCobranca === 'propria' && (
                    <div>
                      {porAssentoLic ? (
                        <>
                          <p className="rotulo">Valor da licença</p>
                          <p className="font-mono text-slate-900">
                            {Number.isFinite(newTotalSeats) ? newTotalSeats : 0} × {formatCurrency(valorDoAssento)} = <strong>{formatCurrency(novoValor ?? 0)}</strong>
                            {sufixoPeriodo}
                          </p>
                          {moedaLic && (
                            <p className="font-mono text-slate-900">
                              Na moeda: {simboloMoeda} {(valorMoedaNoAjuste(license.pagamento, license.assentosTotais, newTotalSeats) ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              {sufixoPeriodo}
                            </p>
                          )}
                          <p className="ajuda">Preço por assento: o valor acompanha os assentos. Para mudar o preço do assento, edite o software.</p>
                        </>
                      ) : (
                        <>
                          <label htmlFor={`valor-assentos-${license.id}`} className="rotulo">
                            Valor do plano ({sufixoPeriodo === '/ano' ? 'por ano' : 'por mês'})
                          </label>
                          <CampoMoeda id={`valor-assentos-${license.id}`} valor={novoValor} onMudar={setNovoValor} className="campo campo-sm w-40 font-mono" />
                          <p className="ajuda">Valor fechado: não muda com os assentos. Altere só se o preço do plano mudou.</p>
                          {moedaLic && (
                            <div className="mt-2">
                              <label htmlFor={`moeda-assentos-${license.id}`} className="rotulo">
                                Valor em {moedaLic} ({sufixoPeriodo === '/ano' ? 'por ano' : 'por mês'}) *
                              </label>
                              <CampoMoeda id={`moeda-assentos-${license.id}`} simbolo={simboloMoeda} valor={novoValorMoeda} onMudar={setNovoValorMoeda} className="campo campo-sm w-40 font-mono" />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
                {(difAssentos !== 0 || difValor !== 0) && Number.isFinite(difAssentos) && (
                  <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-700">
                    De <strong>{license.assentosTotais}</strong> para <strong>{newTotalSeats}</strong> {newTotalSeats === 1 ? 'assento' : 'assentos'}
                    {formaCobranca === 'propria' && (
                      <>
                        {' '}· valor de <strong>{formatCurrency(license.valorMensal || 0)}</strong> para <strong>{formatCurrency(novoValor ?? 0)}</strong>
                        {sufixoPeriodo}
                        {difValor !== 0 && <span className={difValor > 0 ? 'text-amber-700' : 'text-emerald-700'}> ({difValor > 0 ? '+' : '−'}{formatCurrency(Math.abs(difValor))})</span>}
                      </>
                    )}
                  </p>
                )}                <div>
                  <label htmlFor={`motivo-assentos-${license.id}`} className="rotulo">
                    Motivo do ajuste *
                  </label>
                  <input
                    id={`motivo-assentos-${license.id}`}
                    value={motivoAjuste}
                    onChange={(e) => setMotivoAjuste(e.target.value)}
                    placeholder="Ex.: nova equipe de vendas"
                    className="campo"
                  />
                </div>
                <p className="ajuda">Fica registrado no histórico.</p>
                {erroAjuste && (
                  <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                    <AlertCircle className="ico text-red-600" />
                    <span>{erroAjuste}</span>
                  </div>
                )}
                <div className="flex gap-2">
                  <button type="submit" disabled={salvandoAjuste} className="btn btn-sm btn-primario">
                    {salvandoAjuste ? 'Salvando...' : 'Salvar'}
                  </button>
                  <button type="button" onClick={() => setIsEditingSeats(false)} className="btn btn-sm btn-secundario">
                    Cancelar
                  </button>
                </div>
              </form>
            )}

            <BarraAssentos license={license} />

            {podeVerCapacidade && (
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <h4 className="secao-titulo">Histórico de capacidade e valor</h4>
                {eventos.length === 0 ? (
                  <p className="texto-aux">Nenhuma mudança registrada ainda.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {eventos.map((ev) => (
                      <li key={ev.id} className="space-y-0.5 py-2">
                        <p className="text-slate-900">
                          <span className="font-semibold">{formatDate(ev.em)}</span>
                          {ev.totalDepois != null && (
                            <>
                              {' · '}
                              Assentos:{' '}
                              <span className="font-mono">
                                {ev.totalAntes != null && ev.totalAntes !== ev.totalDepois ? `${ev.totalAntes} → ${ev.totalDepois}` : ev.totalDepois}
                              </span>
                            </>
                          )}
                          {ev.valorDepois != null && (ev.valorAntes ?? null) !== ev.valorDepois && (
                            <>
                              {' · '}
                              Valor:{' '}
                              <span className="font-mono">
                                {ev.valorAntes != null ? `${formatCurrency(ev.valorAntes)} → ` : ''}
                                {formatCurrency(ev.valorDepois)}
                                {sufixoPeriodo}
                              </span>
                            </>
                          )}
                        </p>
                        <p className="texto-aux">
                          {ev.motivo} · {nomeQuem(ev.por)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Alocação de assento (licença inativa não recebe assento) */}
            {isTI && ativa && (
              <form onSubmit={handleAllocate} className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <label htmlFor={`alocar-assento-${license.id}`} className="rotulo">
                    Alocar assento para
                  </label>
                  <select
                    id={`alocar-assento-${license.id}`}
                    value={selectedColabToAssign}
                    onChange={(e) => setSelectedColabToAssign(e.target.value)}
                    disabled={freeSeats <= 0}
                    className="campo"
                  >
                    <option value="">
                      {freeSeats <= 0 ? 'Nenhum assento livre (limite atingido)' : 'Selecione um colaborador ativo sem esta licença...'}
                    </option>
                    {unassignedEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nome} ({emp.cargo} · {departments.find((d) => d.id === emp.setorId)?.nome || 'TI'})
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" disabled={!selectedColabToAssign || freeSeats <= 0 || alocando} className="btn btn-primario">
                  <UserPlus />
                  Alocar assento
                </button>
              </form>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="secao-titulo">Pessoas com assento em uso ({license.colaboradoresIds.length})</h3>
                <p className="tela-subtitulo">Liberar o assento devolve a vaga ao saldo livre na hora.</p>
              </div>
              <Busca
                id={`busca-assentos-${license.id}`}
                valor={colabFilterSearch}
                onMudar={setColabFilterSearch}
                placeholder="Buscar pessoa neste software"
              />
            </div>

            {assignedEmployees.length === 0 ? (
              <Vazio>
                {colabFilterSearch
                  ? 'Nenhum colaborador encontrado com os termos de busca.'
                  : 'Nenhum colaborador alocado neste software no momento.'}
              </Vazio>
            ) : (
              <div className="cartao-tabela">
                <table className="tabela tabela-cartoes">
                  <thead>
                    <tr>
                      <th>Pessoa</th>
                      <th>E-mail</th>
                      <th>Cargo e setor</th>
                      <th className="col-acoes">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignedEmployees.map((emp) => {
                      const dep = departments.find((d) => d.id === emp.setorId);
                      return (
                        <tr key={emp.id}>
                          <td data-label="Pessoa">
                            <button
                              type="button"
                              onClick={() => setSelectedEmployeeIdFor360(emp.id)}
                              className="link text-left"
                            >
                              {emp.nome}
                            </button>
                          </td>
                          <td data-label="E-mail" className="font-mono break-all">
                            {emp.email}
                          </td>
                          <td data-label="Cargo e setor">
                            <span className="block font-semibold text-slate-800">{emp.cargo}</span>
                            <span className="text-slate-500">{dep?.nome || '-'}</span>
                          </td>
                          <td data-label="Ações" className="col-acoes">
                            {isTI ? (
                              <span className="acoes-linha">
                                <button type="button" onClick={() => handleRevoke(emp.id, emp.nome)} className="btn btn-sm btn-perigo">
                                  <UserMinus />
                                  Liberar assento
                                </button>
                              </span>
                            ) : (
                              <span className="selo selo-ok">Ativo</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Lote 1 (L4): quem teve assento, de quando a quando */}
          {isTI && (
            <section className="space-y-2">
              <h3 className="secao-titulo">Histórico de assentos</h3>
              {historico.length === 0 ? (
                <Vazio>Nenhuma atribuição registrada ainda.</Vazio>
              ) : (
                <div className="cartao-tabela">
                  <table className="tabela tabela-cartoes">
                    <thead>
                      <tr>
                        <th>Pessoa</th>
                        <th>Entrou</th>
                        <th>Saiu</th>
                        <th className="num">Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historico.map((a) => (
                        <tr key={a.id}>
                          <td data-label="Pessoa">
                            <button type="button" onClick={() => setSelectedEmployeeIdFor360(a.colaboradorId)} className="link text-left">
                              {nomePessoa(a.colaboradorId)}
                            </button>
                          </td>
                          <td data-label="Entrou">
                            {a.inicio ? formatDate(a.inicio) : 'antes do histórico'}
                            {a.atribuidoPor && <span className="block text-slate-500">por {nomePessoa(a.atribuidoPor)}</span>}
                          </td>
                          <td data-label="Saiu">
                            {a.fim ? formatDate(a.fim) : '—'}
                            {a.fim && a.removidoPor && <span className="block text-slate-500">por {nomePessoa(a.removidoPor)}</span>}
                            {a.fim && a.motivoRemocao && <span className="block text-slate-500">motivo: {a.motivoRemocao}</span>}
                          </td>
                          <td data-label="Situação" className="num">
                            <span className={`selo ${a.fim ? 'selo-neutro' : 'selo-ok'}`}>{a.fim ? 'Encerrado' : 'Em uso'}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>

        {/* ---------------- Custo e faturas ---------------- */}
        <div role="tabpanel" aria-label="Custo e faturas" className={painel('custo')}>
          <section className="cartao space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="secao-titulo">Forma de cobrança</h3>
              <span className={`selo ${fonte.semContratoVigente ? 'selo-problema' : fonte.forma === 'sem_custo' ? 'selo-neutro' : 'selo-info'}`}>
                {ROTULO_FORMA_COBRANCA[fonte.forma]}
              </span>
            </div>
            {fonte.contrato && (
              <p className="texto-aux">
                Pago pelo contrato {linkContrato(fonte.contrato.id, nomeContrato(fonte.contrato))}
                {fonte.contrato.fim ? `, vigente até ${formatDate(fonte.contrato.fim)}` : ''}.
              </p>
            )}
            {fonte.semContratoVigente ? (
              avisoSemContrato
            ) : fonte.forma === 'sem_custo' ? (
              <p className="texto-aux">Software sem custo.</p>
            ) : (
              <ValoresCusto fonte={fonte} license={license} porAssento={custoMensalPorAssento(license, contratos, new Date(), licenses)} pg={pg} limite={limite} />
            )}
          </section>

          {fonte.forma !== 'sem_custo' && !fonte.semContratoVigente && (
            <section className="cartao space-y-3 p-4">
              <h3 className="secao-titulo">Dados de pagamento</h3>
              {pg?.formaPagamento || pg?.titular || pg?.avisoCancelamentoDias || (pg?.moeda && pg.moeda !== 'BRL') ? (
                <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Dado rotulo="Forma de pagamento">
                    {pg?.formaPagamento ? ROTULO_FORMA_PAGAMENTO[pg.formaPagamento] : '—'}
                    {pg?.cartaoFinal && currentRole !== 'ti_suporte' ? ` final ${pg.cartaoFinal}` : ''}
                  </Dado>
                  {/* Seção 17 (decisão 2): o suporte não vê cartão nem titular */}
                  {currentRole !== 'ti_suporte' && <Dado rotulo="Titular">{pg?.titular || '—'}</Dado>}
                  <Dado rotulo="Moeda">
                    {pg?.moeda && pg.moeda !== 'BRL' && pg.valorMoeda != null ? (
                      <span className="font-mono">
                        {pg.moeda} {pg.valorMoeda.toFixed(2)}
                      </span>
                    ) : (
                      pg?.moeda || 'BRL'
                    )}
                  </Dado>
                  <Dado rotulo="Aviso para cancelar">
                    {pg?.avisoCancelamentoDias ? `${pg.avisoCancelamentoDias} dias antes` : '—'}
                    {pg?.renovacaoAutomatica && <span className="block font-normal text-slate-500">renova sozinho</span>}
                  </Dado>
                </dl>
              ) : (
                <p className="texto-aux">
                  Nenhum dado de pagamento informado{fonte.forma === 'contrato' ? ' no contrato' : ''}.
                </p>
              )}
            </section>
          )}

          {isTI && <LembreteLicenca licenca={license} />}
          {isTI && compraOrigem.length > 0 && (
            <section className="cartao space-y-2 p-4" aria-label="Compra de origem">
              <h3 className="secao-titulo">Compra de origem</h3>
              <p className="texto-aux">Licença criada pelo pedido de compra: o 1º pagamento é o gasto do pedido (as faturas da licença começam depois dele).</p>
              <ul className="space-y-1">
                {compraOrigem.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onClick={() => abrirFicha({ tipo: 'pedido', id: f.pedidoId as string })} className="link text-left">
                      {f.descricao || 'Pedido de compra'}
                    </button>
                    <span className="num font-semibold text-slate-900">
                      {formatCurrency(f.valor)}
                      {f.vencimento && <span className="texto-aux font-normal"> · vence {formatDate(f.vencimento)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {isTI && secaoFaturas}
        </div>

        {/* ---------------- Chamados ---------------- */}
        <div role="tabpanel" aria-label="Chamados" className={painel('chamados')}>
          {/* Fase 9: chamados ligados a este software */}
          <ChamadosVinculados chamados={chamados} vazio="Nenhum chamado ligado a este software." />
        </div>

        {/* ---------------- Histórico (só a T.I.; carrega ao abrir a aba) ---------------- */}
        {isTI && abaAtual === 'historico' && (
          <div role="tabpanel" aria-label="Histórico" className="space-y-4">
            <HistoricoAlteracoes entidade="licencas_software" registro={license.id} semBotao />
          </div>
        )}
      </Janela>
      {renovacao && (
        <Janela
          tamanho="p"
          titulo={`Renovar ${license.nome}`}
          subtitulo={license.dataRenovacao ? `Renovação atual em ${formatDate(license.dataRenovacao)}` : undefined}
          icone={<RefreshCw className="ico" />}
          idTitulo="janela-renovar-licenca"
          onFechar={() => setRenovacao(null)}
          rodape={
            <div className="ml-auto flex items-center gap-2">
              <button type="button" onClick={() => setRenovacao(null)} className="btn btn-secundario">
                Cancelar
              </button>
              <button type="submit" form="form-renovar-licenca" disabled={renovando || !renovacao.data} className="btn btn-primario">
                <RefreshCw aria-hidden="true" />
                {renovando ? 'Renovando…' : 'Renovar'}
              </button>
            </div>
          }
        >
          <form id="form-renovar-licenca" onSubmit={confirmarRenovacao} noValidate className="space-y-3">
            <div>
              <label htmlFor="ren-lic-data" className="rotulo">
                Nova data de renovação *
              </label>
              <CampoData id="ren-lic-data" required valor={renovacao.data} onMudar={(data) => setRenovacao({ ...renovacao, data })} />
              <div className="mt-2 flex gap-2">
                {[1, 12].map((meses) => (
                  <button
                    key={meses}
                    type="button"
                    className="btn btn-sm btn-secundario"
                    onClick={() =>
                      setRenovacao({
                        ...renovacao,
                        data: somarMeses(
                          license.dataRenovacao && license.dataRenovacao >= isoLocal(new Date())
                            ? license.dataRenovacao
                            : isoLocal(new Date()),
                          meses
                        ),
                      })
                    }
                  >
                    +{meses} {meses === 1 ? 'mês' : 'meses'}
                  </button>
                ))}
              </div>
              <p className="ajuda">O lembrete de renovação é reagendado automaticamente.</p>
            </div>
            <div>
              <label htmlFor="ren-lic-valor" className="rotulo">
                Valor do plano ({license.tipoCobranca === 'anual' ? 'por ano' : 'por mês'})
              </label>
              <CampoMoeda id="ren-lic-valor" valor={renovacao.valor} onMudar={(valor) => setRenovacao({ ...renovacao, valor })} className="campo w-full" />
              {license.pagamento?.precoPorAssento && renovacao.valor !== undefined && license.assentosTotais > 0 && (
                <p className="ajuda">
                  = {(valorDoAssentoNoTotal(renovacao.valor, license.assentosTotais) ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} por assento × {license.assentosTotais}
                </p>
              )}
            </div>
            {license.pagamento?.moeda && license.pagamento.moeda !== 'BRL' && (
              <div>
                <label htmlFor="ren-lic-moeda" className="rotulo">
                  Valor em {license.pagamento.moeda} ({license.tipoCobranca === 'anual' ? 'por ano' : 'por mês'}) *
                </label>
                <CampoMoeda
                  id="ren-lic-moeda"
                  simbolo={license.pagamento.moeda === 'USD' ? 'US$' : '€'}
                  valor={renovacao.valorMoeda}
                  onMudar={(valorMoeda) => setRenovacao({ ...renovacao, valorMoeda })}
                  className="campo w-full"
                />
                <p className="ajuda">As faturas usam este valor convertido pelo câmbio.</p>
              </div>
            )}
            <div>
              <label htmlFor="ren-lic-obs" className="rotulo">
                Observação (opcional)
              </label>
              <textarea
                id="ren-lic-obs"
                rows={2}
                value={renovacao.obs}
                onChange={(e) => setRenovacao({ ...renovacao, obs: e.target.value })}
                placeholder="Ex.: reajuste de 5% negociado; assentos mantidos"
                className="campo"
              />
            </div>
          </form>
        </Janela>
      )}
      {contratoAberto && <ContratoPorId id={contratoAberto} onClose={() => setContratoAberto(null)} />}
    </>
  );
};
