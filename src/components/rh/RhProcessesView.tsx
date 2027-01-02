import React, { useEffect, useState } from 'react';
import { formularioRhPedido, limparFormularioRh } from './formularioRh.ts';
import { HistoricoProcessos, type FiltroSituacaoProcesso, type FiltroTipoProcesso } from './HistoricoProcessos.tsx';
import { Busca, CabecalhoTela } from '../ui/Tela.tsx';
import { CampoData } from '../ui/CampoData.tsx';
import { CampoPessoa } from '../ui/CampoPessoa.tsx';
import { avisar } from '../ui/dialogo.tsx';
import { CampoSugestoes } from '../ui/Campos.tsx';
import { cargosExistentes } from '../../utils/cargos.ts';
import { sugerirEmail } from '../../utils/emailEmpresa.ts';
import { useApp } from '../../context/AppContext.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { formatDate, isoLocal, plural, rotuloPrioridade } from '../../utils/formatters.ts';
import {
  assentosLivres,
  descricaoAdmissao,
  licencaDaConta,
  licencasSemConta,
  normalizarNome,
  sugestoesLicencasAdmissao,
  ultimoDiaPadrao,
} from '../../utils/admissao.ts';
import { licencaAtiva } from '../../utils/licencas.ts';
import { brl, custoMensalPorAssento, fonteCustoLicenca } from '../../utils/financeiro.ts';
import { SoftwareFormModal } from '../assets/SoftwareFormModal.tsx';
import { chamadoEncerrado } from '../../utils/atendimento.ts';
import type { CatalogoItem, SoftwareLicense, TicketPriority, TipoDesligamento } from '../../types/index.ts';
import { ROTULO_TIPO_DESLIGAMENTO, TIPOS_DESLIGAMENTO } from '../../utils/pedidoRh.ts';

const RECOLHIMENTO_PADRAO = 'Entrega presencial à T.I. ou ao gestor direto no último dia de trabalho.';
import { ROTULO_PAPEL } from '../../utils/papeis.ts';
import { ehColaboradorDaEmpresa } from '../../types/index.ts';
import {
  UserPlus,
  UserMinus,
  Laptop,
  Mail,
  HardDrive,
  Truck,
  CheckCircle2,
  ExternalLink,
  Plus,
  Send,
} from 'lucide-react';

const daquiA = (dias: number) => isoLocal(new Date(Date.now() + dias * 24 * 60 * 60 * 1000));

export const RhProcessesView: React.FC = () => {
  const {
    employees,
    departments,
    assets,
    licenses,
    contratos,
    catalogo,
    tickets,
    currentUser,
    currentRole,
    settings,
    createTicket,
    setSelectedTicketIdForDetail,
    abrirProcesso,
    setSelectedAssetIdFor360,
  } = useApp();
  // Perfis de T.I. só a própria T.I. sugere (o RH escolhe entre colaborador e RH)
  const sugereTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const sugereAdmin = currentRole === 'ti_admin';
  // Solicitante é quem está abrindo, com o papel real: T.I. abrindo o processo
  // não vira setor Recursos Humanos. 23/12: só o nome do cadastro (como o banco grava e
  // como o pedido de compra mostra); o setor vai em solicitanteSetorNome, não colado no nome
  const solicitante = {
    solicitanteId: currentUser?.id || 'emp-2',
    solicitanteNome: currentUser?.nome || ROTULO_PAPEL[currentRole],
    solicitanteEmail: currentUser?.email || (currentRole === 'rh' ? 'rh@nexuscorp.com.br' : ''),
    solicitanteCargo: currentUser?.cargo || ROTULO_PAPEL[currentRole],
    solicitanteSetorNome:
      departments.find((d) => d.id === currentUser?.setorId)?.nome ||
      (currentRole === 'rh' ? 'Recursos Humanos' : ROTULO_PAPEL[currentRole]),
  };

  // Abre no histórico; os formulários só aparecem em Nova admissão / Novo desligamento
  // (vindo do Início do RH, abre direto o formulário escolhido)
  const [activeTab, setActiveTab] = useState<'lista' | 'offboarding' | 'onboarding'>(() => formularioRhPedido() || 'lista');
  useEffect(() => limparFormularioRh(), []);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  // Filtros do histórico (ficam no cabeçalho da tela)
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipoProcesso>('todos');
  const [filtroSituacao, setFiltroSituacao] = useState<FiltroSituacaoProcesso>('andamento');
  const [filtroBusca, setFiltroBusca] = useState('');
  const processos = tickets.filter((t) => t.tipo === 'onboarding' || t.tipo === 'offboarding');
  const qtdAndamento = processos.filter((t) => t.status !== 'resolvido' && t.status !== 'cancelado').length;

  // Estados do Offboarding
  const [selectedColabId, setSelectedColabId] = useState('');
  const [dataDesligamento, setDataDesligamento] = useState(() =>
    isoLocal(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000))
  );
  const [redirecionarEmail, setRedirecionarEmail] = useState(true);
  const [destinatarioEmailId, setDestinatarioEmailId] = useState('');
  const [transferirDrive, setTransferirDrive] = useState(true);
  const [destinatarioDriveId, setDestinatarioDriveId] = useState('');
  // 22/12: texto padrão sem "filial central" (nem toda empresa tem filial); o RH ajusta se precisar
  const [recolhimentoInstrucoes, setRecolhimentoInstrucoes] = useState(RECOLHIMENTO_PADRAO);
  // 22/12 (achado 42): tipo do desligamento (o banco confere os valores)
  const [tipoDesligamento, setTipoDesligamento] = useState<TipoDesligamento | ''>('');
  const [observacoesOff, setObservacoesOff] = useState('');
  const [prioridadeOff, setPrioridadeOff] = useState<TicketPriority>('alta');

  // Estados do Onboarding
  const [onbNome, setOnbNome] = useState('');
  const [onbEmail, setOnbEmail] = useState('');
  const [onbCargo, setOnbCargo] = useState('');
  // 31/12: e-mail sugerido pelo nome (igual ao cadastro de pessoa), até o RH mexer nele
  const [onbEmailTocado, setOnbEmailTocado] = useState(false);
  const mudarNomeAdmissao = (v: string) => {
    setOnbNome(v);
    if (!onbEmailTocado && settings.padraoEmail !== 'nenhum')
      setOnbEmail(sugerirEmail(v, settings.padraoEmail, settings.dominiosEmail?.[0], employees.map((e) => e.email)));
  };
  // Sem setor pré-escolhido: antes vinha o primeiro da lista e a pessoa entrava no setor errado sem perceber
  const [onbSetorId, setOnbSetorId] = useState('');
  const [onbGestorId, setOnbGestorId] = useState('');
  const [onbPapelAcesso, setOnbPapelAcesso] = useState<'colaborador' | 'rh' | 'ti_suporte' | 'ti_admin'>('colaborador');
  const [onbDataInicio, setOnbDataInicio] = useState(() =>
    isoLocal(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
  );
  // Observação livre sobre o equipamento (o RH não escolhe modelo)
  const [onbTipoComputador, setOnbTipoComputador] = useState('');
  // Fase 6: kit e acessos vêm do catálogo da T.I. Os sugeridos já vêm marcados;
  // o RH marca/desmarca e a T.I. decide o pacote final no checklist.
  const [kitEscolha, setKitEscolha] = useState<Record<string, boolean>>({});
  const [onbGruposEmail, setOnbGruposEmail] = useState('');
  // Licenças cadastradas escolhidas na admissão (substituem o antigo texto livre
  // "Outros sistemas"): o nome vai em acessosSoftwares, como antes, e o checklist
  // transforma em passo de licença (ou liga na conta da mesma plataforma).
  const [licencasEscolhidas, setLicencasEscolhidas] = useState<Record<string, boolean>>({});
  const [licencasNovas, setLicencasNovas] = useState<SoftwareLicense[]>([]);
  const [novaLicenca, setNovaLicenca] = useState(false);
  const [onbObservacoes, setOnbObservacoes] = useState('');
  // Trava o clique duplo / Enter repetido enquanto o pedido grava
  const [enviando, setEnviando] = useState(false);
  // Trocar de tela ou fechar a aba não pode apagar o pedido sem perguntar
  useRegistrarPendencias('rh-formulario', [
    ...(onbNome.trim() ? ['Pedido de admissão não enviado'] : []),
    ...(selectedColabId ? ['Pedido de desligamento não enviado'] : []),
  ]);

  const separarLista = (texto: string) =>
    texto
      .split(/[,;\n]/)
      .map((x) => x.trim())
      .filter(Boolean);
  const catalogoAtivo = catalogo.filter((c) => c.ativo).sort((a, b) => a.ordem - b.ordem);
  const itensKit = catalogoAtivo.filter((c) => c.tipo === 'equipamento' || c.tipo === 'acessorio');
  const itensAcesso = catalogoAtivo.filter((c) => c.tipo === 'conta');
  const todasLicencas = [...licenses, ...licencasNovas.filter((n) => !licenses.some((l) => l.id === n.id))];
  // Conta marcada já ocupa o assento da licença correspondente (quando inequívoca)
  const licencaDaContaMarcada = (nomeConta: string) => licencaDaConta(nomeConta, todasLicencas.filter(licencaAtiva));
  const marcado = (c: CatalogoItem) => {
    if (kitEscolha[c.id] !== undefined) return kitEscolha[c.id];
    if (!c.sugeridoOnboarding) return false;
    // Conta cuja licença está lotada não nasce marcada: geraria passo travado
    // ("sem assento livre") sem ninguém ter pedido. Marcar continua possível.
    const lic = c.tipo === 'conta' ? licencaDaContaMarcada(c.nome) : undefined;
    return !(lic && assentosLivres(lic) === 0);
  };
  const alternar = (c: CatalogoItem) => setKitEscolha((p) => ({ ...p, [c.id]: !marcado(c) }));
  const onbPerifericos = itensKit.filter(marcado).map((c) => c.nome);
  // Lista única: a licença que já é a da conta do catálogo não se repete como
  // item separado; aqui ficam só as demais licenças com assento livre.
  const sugestoesLicencas = licencasSemConta(
    sugestoesLicencasAdmissao(todasLicencas),
    itensAcesso.map((c) => c.nome),
    todasLicencas.filter(licencaAtiva)
  );
  const contasMarcadas = itensAcesso.filter(marcado).map((c) => c.nome);
  const licencasMarcadas = sugestoesLicencas.filter((l) => licencasEscolhidas[l.id]);
  const onbAcessos = [...contasMarcadas, ...licencasMarcadas.map((l) => l.nome).filter((n) => !contasMarcadas.includes(n))];
  const temPlanoDaConta = (nomeConta: string) =>
    todasLicencas.some((l) => licencaAtiva(l) && normalizarNome(l.nome).startsWith(`${normalizarNome(nomeConta)} `));
  const custoAssento = (l: SoftwareLicense): string => {
    const fonte = fonteCustoLicenca(l, contratos, new Date(), todasLicencas);
    if (fonte.semContratoVigente) return 'custo pelo contrato (sem contrato vigente)';
    if (fonte.forma === 'sem_custo') return 'sem custo';
    // Reteste 23/12 (G): o RH não recebe os valores (o banco esconde, licencas_visiveis); valor 0
    // aqui é "não informado para você", não "sem custo"
    if (fonte.mensalDaLicenca <= 0) return 'valor com a T.I.';
    const porAssento = custoMensalPorAssento(l, contratos, new Date(), todasLicencas);
    return `${brl(Math.round(porAssento * 100) / 100)}/mês por assento`;
  };

  const activeEmployees = employees.filter((e) => e.status === 'ativo' && ehColaboradorDaEmpresa(e));
  // Gestor e destinatário podem estar de férias; desligado não
  const gestores = employees.filter((e) => e.status !== 'desligado' && ehColaboradorDaEmpresa(e));
  const selectedColaborador = employees.find((e) => e.id === selectedColabId);
  // Lote 1: um desligamento aberto por pessoa (o banco também recusa)
  const desligamentoAberto = (colabId: string) =>
    tickets.find(
      (t) =>
        t.tipo === 'offboarding' &&
        !chamadoEncerrado(t) &&
        (t.colaboradorId || t.offboarding?.colaboradorId) === colabId
    );
  const desligamentoJaAberto = selectedColabId ? desligamentoAberto(selectedColabId) : undefined;
  const destinatarios = gestores.filter((e) => e.id !== selectedColabId && !desligamentoAberto(e.id));
  const ehGestorSugerido = (id: string) => id === selectedColaborador?.gestorId && destinatarios.some((e) => e.id === id);

  // O botão desabilitado diz o que falta (achado 14)
  const ultimoDiaAntesDaAdmissao =
    !!selectedColaborador?.dataAdmissao && !!dataDesligamento && dataDesligamento < selectedColaborador.dataAdmissao;
  const faltasDesligamento = [
    !selectedColaborador ? 'escolher quem sai' : '',
    ultimoDiaAntesDaAdmissao
      ? `o último dia (${formatDate(dataDesligamento)}) não pode ser antes da admissão (${formatDate(selectedColaborador!.dataAdmissao)})`
      : '',
    desligamentoJaAberto ? `já existe o desligamento ${desligamentoJaAberto.codigo} em andamento para esta pessoa` : '',
    selectedColaborador && redirecionarEmail && !destinatarioEmailId ? 'escolher quem recebe os e-mails (ou desmarcar o redirecionamento)' : '',
    selectedColaborador && transferirDrive && !destinatarioDriveId ? 'escolher quem recebe os arquivos do Drive (ou desmarcar a transferência)' : '',
    selectedColaborador && !tipoDesligamento ? 'escolher o tipo de desligamento' : '',
  ].filter(Boolean);

  // INVENTÁRIO INSTANTÂNEO do colaborador selecionado no Offboarding
  const colabAssets = assets.filter((a) => a.custodianteId === selectedColabId);
  const colabLicenses = licenses.filter((l) => l.colaboradoresIds.includes(selectedColabId));

  // Submissão do Offboarding Inteligente
  const handleOffboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedColaborador || desligamentoJaAberto || ultimoDiaAntesDaAdmissao || !tipoDesligamento || enviando) return;
    setEnviando(true);

    // Fase 6: o checklist é montado pela T.I. no chamado, a partir do inventário
    // real da pessoa (contas, grupos, equipamentos, acessórios e licenças).
    const ticket = await createTicket({
      colaboradorId: selectedColaborador.id,
      tipo: 'offboarding',
      ...solicitante,
      titulo: `Offboarding & Desligamento: ${selectedColaborador.nome} (${selectedColaborador.matricula})`,
      categoria: 'Offboarding de Colaborador',
      prioridade: prioridadeOff,
      status: 'aberto',
      // Descrição curta: o restante fica organizado no pedido
      descricao: `Desligamento de ${selectedColaborador.nome} · ${selectedColaborador.cargo}. Último dia: ${formatDate(dataDesligamento)}.`,
      anexos: [],
      offboarding: {
        colaboradorId: selectedColaborador.id, // Fase 3: usado na conclusão automática
        dataDesligamento,
        tipoDesligamento,
        redirecionarEmail,
        redirecionarEmailParaId: destinatarioEmailId || undefined,
        transferirDrive,
        transferirDriveParaId: destinatarioDriveId || undefined,
        recolhimentoInstrucoes,
        observacoes: observacoesOff,
        checklist: [],
      },
    });
    setEnviando(false);
    if (!ticket) return; // o erro já aparece no aviso global

    setSuccessMessage(`Requisição de Offboarding aberta com sucesso (${ticket.codigo})!`);
    setSelectedColabId('');
    setDataDesligamento(daquiA(5));
    setTipoDesligamento('');
    setRedirecionarEmail(true);
    setDestinatarioEmailId('');
    setTransferirDrive(true);
    setDestinatarioDriveId('');
    setObservacoesOff('');
    setPrioridadeOff('alta');
    setTimeout(() => {
      setSuccessMessage(null);
      // 22/12: abre a tela do processo direto (pela lista de chamados o novo ainda não
      // aparecia e caía na ficha de chamado, sem "Editar pedido"/"Cancelar")
      abrirProcesso(ticket.id);
    }, 1500);
  };

  // Submissão do Onboarding
  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    if (!onbNome.trim() || !onbEmail.trim()) return void avisar({ titulo: 'Falta preencher', mensagem: 'Informe o nome e o e-mail de quem vai entrar.' });
    setEnviando(true);

    const setor = departments.find((d) => d.id === onbSetorId);
    const gestor = employees.find((e) => e.id === onbGestorId);

    const ticket = await createTicket({
      tipo: 'onboarding',
      ...solicitante,
      titulo: `Admissão & Kit de Entrada: ${onbNome} (${onbCargo})`,
      categoria: 'Onboarding de Colaborador',
      prioridade: 'alta',
      status: 'aberto',
      // Ajuste da admissão: descrição curta; acessos e periféricos já ficam organizados no pedido
      descricao: descricaoAdmissao({
        nome: onbNome,
        cargo: onbCargo,
        setor: setor?.nome,
        gestor: gestor?.nome,
        inicio: formatDate(onbDataInicio),
      }),
      anexos: [],
      onboarding: {
        nomeColaborador: onbNome,
        emailColaborador: onbEmail,
        cargo: onbCargo,
        setorId: onbSetorId,
        gestorId: onbGestorId || undefined,
        dataAdmissao: onbDataInicio,
        papelAcessoSugerido: onbPapelAcesso,
        tipoComputador: onbTipoComputador.trim(),
        perifericos: onbPerifericos,
        acessosSoftwares: onbAcessos,
        // Kit/contas escolhidos item a item: o checklist reflete os toggles,
        // mesmo se tudo foi desmarcado (sem remontar os sugeridos)
        selecaoDefinida: true,
        gruposEmail: separarLista(onbGruposEmail),
        observacoes: onbObservacoes,
      },
    });
    setEnviando(false);
    if (!ticket) return; // o erro já aparece no aviso global

    setSuccessMessage(`Requisição de Onboarding ${ticket.codigo} enviada para a equipe de T.I.!`);
    setOnbNome('');
    setOnbEmail('');
    setOnbEmailTocado(false);
    setOnbCargo('');
    setKitEscolha({});
    setOnbGruposEmail('');
    setLicencasEscolhidas({});
    setOnbSetorId('');
    setOnbGestorId('');
    setOnbDataInicio(daquiA(7));
    setOnbPapelAcesso('colaborador');
    setOnbTipoComputador('');
    setOnbObservacoes('');
    setTimeout(() => {
      setSuccessMessage(null);
      setActiveTab('lista');
      abrirProcesso(ticket.id);
    }, 1500);
  };

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo={activeTab === 'lista' ? 'Admissões e desligamentos' : activeTab === 'onboarding' ? 'Nova admissão' : 'Novo desligamento'}
        subtitulo={activeTab === 'lista' ? 'Histórico e andamento de todos os processos' : 'Preencha o pedido; a T.I. recebe e monta o checklist'}
        filtros={
          activeTab === 'lista' ? (
            <>
              <Busca id="processos-busca" valor={filtroBusca} onMudar={setFiltroBusca} placeholder="Buscar pessoa ou código..." />
              <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value as FiltroTipoProcesso)} aria-label="Tipo" className="campo campo-sm">
                <option value="todos">Admissões e desligamentos</option>
                <option value="onboarding">Só admissões</option>
                <option value="offboarding">Só desligamentos</option>
              </select>
              <select value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value as FiltroSituacaoProcesso)} aria-label="Situação" className="campo campo-sm">
                <option value="andamento">Em andamento ({qtdAndamento})</option>
                <option value="concluidos">Concluídos</option>
                <option value="cancelados">Cancelados</option>
                <option value="todos">Todos ({processos.length})</option>
              </select>
            </>
          ) : undefined
        }
        acoes={
          // Com um formulário aberto, só o caminho de volta (o envio fica no rodapé do formulário)
          activeTab !== 'lista' ? (
            <button type="button" onClick={() => setActiveTab('lista')} className="btn btn-secundario">
              Voltar ao histórico
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setActiveTab('onboarding')} className="btn btn-primario">
                <UserPlus /> Nova admissão
              </button>
              <button type="button" onClick={() => setActiveTab('offboarding')} className="btn btn-secundario">
                <UserMinus /> Novo desligamento
              </button>
            </>
          )
        }
      />
      {successMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="ico text-emerald-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {activeTab === 'lista' && <HistoricoProcessos tipo={filtroTipo} situacao={filtroSituacao} busca={filtroBusca} />}

      {/* MÓDULO 1: OFFBOARDING INTELIGENTE & CONDICIONAL */}
      {activeTab === 'offboarding' && (
        <form onSubmit={handleOffboardingSubmit} className="space-y-6">
          <div className="cartao p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="secao-titulo flex items-center gap-2">
                <UserMinus className="ico text-red-700" />
                Dados do Desligamento
              </h3>
              <p className="texto-aux mt-0.5">
                Escolha a pessoa para ver o que está com ela
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="rh-campo-1" className="rotulo">
                  Quem sai<span aria-hidden="true"> *</span>
                </label>
                <CampoPessoa
                id="rh-campo-1"
                  value={selectedColabId}
                  onChange={(novoId) => {
                    setSelectedColabId(novoId);
                    const colab = employees.find((emp) => emp.id === novoId);
                    // Último dia padrão nunca antes da admissão (admissão futura
                    // fazia o formulário nascer com erro)
                    if (colab?.dataAdmissao) {
                      setDataDesligamento((atual) =>
                        atual < colab.dataAdmissao! ? ultimoDiaPadrao(colab.dataAdmissao, isoLocal(new Date())) : atual
                      );
                    }
                    // Sugerir o gestor como destinatário; sem gestor válido, zera
                    // (antes ficava o da pessoa escolhida antes)
                    const gestorValido =
                      colab?.gestorId !== novoId && gestores.some((g) => g.id === colab?.gestorId && !desligamentoAberto(g.id));
                    const sugerido = gestorValido ? colab!.gestorId! : '';
                    setDestinatarioEmailId(sugerido);
                    setDestinatarioDriveId(sugerido);
                  }}
                  required
                  className="campo w-full"
                pessoas={activeEmployees}
                apoio={(p) => [p.cargo || 'sem cargo', desligamentoAberto(p.id) ? 'desligamento em andamento' : ''].filter(Boolean).join(' · ')}
              />
                {(() => {
                  const sel = activeEmployees.find((emp) => emp.id === selectedColabId);
                  return sel ? (
                    <p className="texto-aux mt-1">
                      {[sel.cargo, sel.matricula ? `Matrícula ${sel.matricula}` : '', departments.find((d) => d.id === sel.setorId)?.nome].filter(Boolean).join(' · ')}
                    </p>
                  ) : null;
                })()}
                {desligamentoJaAberto && (
                  <div role="alert" className="mt-2 text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    Já existe um desligamento em andamento para esta pessoa ({desligamentoJaAberto.codigo}).{' '}
                    <button
                      type="button"
                      onClick={() => setSelectedTicketIdForDetail(desligamentoJaAberto.id)}
                      className="font-semibold underline hover:text-amber-900"
                    >
                      Abrir o processo
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="rh-campo-2" className="rotulo">
                  Data do Último Dia de Trabalho
                </label>
                <CampoData
                  id="rh-campo-2"
                  required
                  min={selectedColaborador?.dataAdmissao || undefined}
                  valor={dataDesligamento}
                  onMudar={setDataDesligamento}
                />
                {selectedColaborador?.dataAdmissao && (
                  <p className={ultimoDiaAntesDaAdmissao ? 'erro' : 'ajuda'}>
                    Admissão em {formatDate(selectedColaborador.dataAdmissao)}: o último dia não pode ser antes disso.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="off-tipo" className="rotulo">
                  Tipo de desligamento *
                </label>
                <select
                  id="off-tipo"
                  required
                  value={tipoDesligamento}
                  onChange={(e) => setTipoDesligamento(e.target.value as TipoDesligamento | '')}
                  className="campo w-full"
                >
                  <option value="">Selecione o tipo...</option>
                  {TIPOS_DESLIGAMENTO.map((t) => (
                    <option key={t} value={t}>
                      {ROTULO_TIPO_DESLIGAMENTO[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="off-prioridade" className="rotulo">
                  Prioridade
                </label>
                <select
                  id="off-prioridade"
                  value={prioridadeOff}
                  onChange={(e) => setPrioridadeOff(e.target.value as TicketPriority)}
                  className="campo w-full"
                >
                  {(['baixa', 'media', 'alta', 'critica'] as TicketPriority[]).map((p) => (
                    <option key={p} value={p}>
                      {rotuloPrioridade(p)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* INVENTÁRIO INSTANTÂNEO CARREGADO AUTOMATICAMENTE */}
            {selectedColaborador && (
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-4 animate-in fade-in duration-200">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <Laptop className="ico text-blue-600" />
                    <h4 className="secao-titulo">
                      Equipamentos e softwares com {selectedColaborador.nome} (a T.I. recolhe e desvincula)
                    </h4>
                  </div>
                  <span className="texto-aux font-mono">
                    {plural(colabAssets.length, 'equipamento')} · {plural(colabLicenses.length, 'licença')}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Equipamentos Físicos */}
                  <div className="space-y-2">
                    <span className="font-semibold text-slate-700 block">
                      Equipamentos
                    </span>
                    {colabAssets.length > 0 ? (
                      <div className="space-y-2">
                        {colabAssets.map((asset) => (
                          <div
                            key={asset.id}
                            className="p-3 bg-white border border-slate-200 rounded-lg flex items-center justify-between"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-semibold text-blue-700">{asset.tag}</span>
                                <span className="font-semibold text-slate-900">{asset.nome}</span>
                              </div>
                              <p className="texto-aux mt-0.5">
                                {asset.marca} {asset.modelo} · S/N: <span className="font-mono">{asset.serialNumber}</span>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedAssetIdFor360(asset.id)}
                              className="link flex items-center gap-0.5"
                            >
                              Ver ficha
                              <ExternalLink className="ico-sm" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="texto-aux italic py-2">
                        Nenhum equipamento físico registrado sob a posse deste colaborador.
                      </p>
                    )}
                  </div>

                  {/* Licenças & Acessos */}
                  <div className="space-y-2">
                    <span className="font-semibold text-slate-700 block">
                      Softwares e licenças
                    </span>
                    {colabLicenses.length > 0 ? (
                      <div className="space-y-2">
                        {colabLicenses.map((lic) => (
                          <div
                            key={lic.id}
                            className="p-3 bg-white border border-slate-200 rounded-lg flex items-center justify-between"
                          >
                            <span className="font-semibold text-slate-800">{lic.nome}</span>
                            <span className="texto-aux bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                              A T.I. desvincula
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="texto-aux italic py-2">
                        Nenhuma licença corporativa individual atribuída.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* REGRAS CONDICIONAIS COM DROPDOWNS DINÂMICOS */}
            <div className="space-y-4 pt-2">
              <h4 className="secao-titulo">
                Regras de transição
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Regra 1: Redirecionamento de E-mail */}
              <div className="border border-slate-200 rounded-lg p-4 space-y-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={redirecionarEmail}
                    onChange={(e) => setRedirecionarEmail(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div className="flex items-center gap-2">
                    <Mail className="ico text-slate-600" />
                    <span className="font-semibold text-slate-900">
                      Redirecionar e-mails (Exchange / Google Workspace)
                    </span>
                  </div>
                </label>

                {redirecionarEmail && (
                  <div className="pl-6 pt-1">
                    <label htmlFor="rh-campo-3" className="rotulo">
                      Quem recebe os e-mails
                    </label>
                    <CampoPessoa
                      id="rh-campo-3"
                      value={destinatarioEmailId}
                      onChange={setDestinatarioEmailId}
                      required={redirecionarEmail}
                      disabled={!selectedColabId}
                      className="campo campo-sm w-full"
                      placeholder={selectedColabId ? 'Digite o nome…' : 'Escolha primeiro quem sai...'}
                      pessoas={destinatarios}
                      apoio={(p) => [p.cargo, p.id === selectedColaborador?.gestorId ? 'gestor direto' : ''].filter(Boolean).join(' · ')}
                    />
                    {ehGestorSugerido(destinatarioEmailId) && (
                      <p className="ajuda">Sugerido: o gestor direto de quem sai. Troque se for outra pessoa.</p>
                    )}
                  </div>
                )}
              </div>

              {/* Regra 2: Transferência de Google Drive / Pastas */}
              <div className="border border-slate-200 rounded-lg p-4 space-y-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={transferirDrive}
                    onChange={(e) => setTransferirDrive(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div className="flex items-center gap-2">
                    <HardDrive className="ico text-slate-600" />
                    <span className="font-semibold text-slate-900">
                      Passar os arquivos do Drive para outra pessoa
                    </span>
                  </div>
                </label>

                {transferirDrive && (
                  <div className="pl-6 pt-1">
                    <label htmlFor="rh-campo-4" className="rotulo">
                      Quem recebe os arquivos
                    </label>
                    <CampoPessoa
                      id="rh-campo-4"
                      value={destinatarioDriveId}
                      onChange={setDestinatarioDriveId}
                      required={transferirDrive}
                      disabled={!selectedColabId}
                      className="campo campo-sm w-full"
                      placeholder={selectedColabId ? 'Digite o nome…' : 'Escolha primeiro quem sai...'}
                      pessoas={destinatarios}
                      apoio={(p) => [p.cargo, p.id === selectedColaborador?.gestorId ? 'gestor direto' : ''].filter(Boolean).join(' · ')}
                    />
                    {ehGestorSugerido(destinatarioDriveId) && (
                      <p className="ajuda">Sugerido: o gestor direto de quem sai. Troque se for outra pessoa.</p>
                    )}
                  </div>
                )}
              </div>
              </div>

              {/* Regra 3: Logística de Recolhimento */}
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Truck className="ico text-slate-600" />
                  <label htmlFor="off-recolhimento" className="font-semibold text-slate-900">
                    Como o equipamento será recolhido
                  </label>
                </div>
                <input
                  id="off-recolhimento"
                  type="text"
                  value={recolhimentoInstrucoes}
                  onChange={(e) => setRecolhimentoInstrucoes(e.target.value)}
                  placeholder="Ex: Entrega presencial ao gestor, portaria central ou código reverso dos Correios"
                  className="campo w-full"
                />
              </div>

              {/* Observações Livres */}
              <div>
                <label htmlFor="rh-campo-5" className="rotulo">
                  Observações Operacionais do Desligamento
                </label>
                <textarea id="rh-campo-5"
                  rows={2}
                  value={observacoesOff}
                  onChange={(e) => setObservacoesOff(e.target.value)}
                  placeholder="Particularidades do encerramento contratual, data de corte de acesso ou prazos..."
                  className="campo w-full"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
              <button type="button" onClick={() => setActiveTab('lista')} className="btn btn-secundario">
                Cancelar
              </button>
              {faltasDesligamento.length > 0 && (
                <span id="desligamento-faltas" className="mr-auto self-center texto-aux">
                  Falta: {faltasDesligamento.join(', ')}.
                </span>
              )}
              <button
                type="submit"
                disabled={faltasDesligamento.length > 0 || enviando}
                aria-describedby={faltasDesligamento.length > 0 ? 'desligamento-faltas' : undefined}
                title={faltasDesligamento.length > 0 ? `Falta: ${faltasDesligamento.join(', ')}` : undefined}
                className="btn btn-primario"
              >
                <Send />
                <span>{enviando ? 'Enviando…' : 'Enviar pedido de desligamento'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* MÓDULO 2: SOLICITAÇÃO DE ONBOARDING */}
      {activeTab === 'onboarding' && (
        /* Lote 3 (4a): largura de leitura até xl; em tela grande ocupa a página
           com 3 colunas (antes sobrava metade da tela vazia à direita) */
        <form onSubmit={handleOnboardingSubmit} className="w-full max-w-4xl space-y-6 xl:max-w-none">
          <div className="cartao p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="secao-titulo flex items-center gap-2">
                <UserPlus className="ico text-blue-600" />
                Solicitação de admissão e kit de trabalho
              </h3>
              <p className="texto-aux mt-0.5">
                Informe os dados de quem vai entrar e o que ele precisa
              </p>
            </div>

            <div className="space-y-3">
            <h4 className="secao-titulo">Dados do admitido</h4>
            {/* Em pares até xl; em tela grande, 3 por linha */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              <div>
                <label htmlFor="rh-campo-6" className="rotulo">
                  Nome completo<span aria-hidden="true"> *</span>
                </label>
                <input id="rh-campo-6"
                  type="text"
                  required
                  value={onbNome}
                  onChange={(e) => mudarNomeAdmissao(e.target.value)}
                  placeholder="Ex: Gustavo Henrique Ribeiro"
                  className="campo w-full"
                />
              </div>

              <div>
                <label htmlFor="rh-campo-7" className="rotulo">
                  E-mail corporativo<span aria-hidden="true"> *</span>
                </label>
                <input id="rh-campo-7"
                  type="email"
                  required
                  value={onbEmail}
                  onChange={(e) => {
                    setOnbEmail(e.target.value);
                    setOnbEmailTocado(e.target.value.trim() !== '');
                  }}
                  placeholder="nome@empresa.com.br"
                  className="campo w-full"
                />
                {!onbEmailTocado && onbEmail && <p className="ajuda">Sugerido pelo nome. Troque se for outro.</p>}
              </div>

              <div>
                <label htmlFor="rh-campo-8" className="rotulo">
                  Cargo / função<span aria-hidden="true"> *</span>
                </label>
                <CampoSugestoes
                  id="rh-campo-8"
                  required
                  value={onbCargo}
                  onChange={setOnbCargo}
                  sugestoes={cargosExistentes(employees)}
                  placeholder="Ex: Desenvolvedor Front-end"
                  className="campo w-full"
                />
              </div>

              <div>
                <label htmlFor="rh-campo-9" className="rotulo">
                  Setor *
                </label>
                <select id="rh-campo-9"
                  value={onbSetorId}
                  onChange={(e) => setOnbSetorId(e.target.value)}
                  required
                  className="campo w-full"
                >
                  <option value="">Escolha o setor…</option>
                  {departments
                    .filter((d) => d.ativo)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nome}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="rh-campo-10" className="rotulo">
                  Gestor(a) direto(a)
                </label>
                <CampoPessoa
                  id="rh-campo-10"
                  value={onbGestorId}
                  onChange={setOnbGestorId}
                  className="campo w-full"
                  pessoas={gestores}
                  // 22/12: cargo + setor, para não confundir homônimos/cargos iguais
                  apoio={(p) => [p.cargo, departments.find((d) => d.id === gestores.find((e) => e.id === p.id)?.setorId)?.nome].filter(Boolean).join(' · ')}
                  vazio="Sem gestor definido"
                />
              </div>

              <div>
                <label htmlFor="rh-campo-11" className="rotulo">
                  Data de início prevista
                </label>
                <CampoData id="rh-campo-11" required valor={onbDataInicio} onMudar={setOnbDataInicio} />
              </div>
            </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-slate-100">
              <h4 className="secao-titulo">Equipamento</h4>
              {/* Ajuste da admissão: o RH não escolhe modelo; no máximo descreve uma necessidade */}
              <div>
                <label htmlFor="onb-obs-equipamento" className="rotulo">
                  Observação sobre o equipamento <span className="font-normal text-slate-500">(opcional)</span>
                </label>
                <input
                  id="onb-obs-equipamento"
                  type="text"
                  value={onbTipoComputador}
                  onChange={(e) => setOnbTipoComputador(e.target.value)}
                  placeholder="Ex.: precisa de dois monitores; trabalha com edição de vídeo"
                  className="campo w-full"
                />
                <span className="texto-aux mt-0.5 block">A T.I. escolhe o equipamento no estoque.</span>
              </div>

            {/* Fase 6: kit sugerido (catálogo da T.I.) */}
            <div>
              <label className="rotulo">Equipamentos e acessórios</label>
              <p className="texto-aux mb-2">
                Sugestão padrão da T.I. — desmarque o que não precisa. A T.I. confirma o kit final.
              </p>
              <div className="flex flex-wrap gap-2">
                {itensKit.map((c) => {
                  const selected = marcado(c);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => alternar(c)}
                      aria-pressed={selected}
                      className={`px-3 py-2 rounded-lg border transition-colors ${
                        selected
                          ? 'bg-blue-50 text-blue-700 border-blue-300'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {selected ? '✓ ' : '+ '}
                      {c.nome}
                    </button>
                  );
                })}
              </div>
            </div>

            </div>

            <div className="space-y-3 pt-3 border-t border-slate-100">
              <h4 className="secao-titulo">Acessos</h4>
              <div>
                <label htmlFor="rh-campo-12" className="rotulo">
                  Perfil de acesso
                </label>
                <select id="rh-campo-12"
                  value={onbPapelAcesso}
                  onChange={(e) => setOnbPapelAcesso(e.target.value as 'colaborador' | 'rh' | 'ti_suporte' | 'ti_admin')}
                  className="campo w-full"
                >
                  <option value="colaborador">{ROTULO_PAPEL.colaborador}</option>
                  <option value="rh">{ROTULO_PAPEL.rh}</option>
                  {sugereTI && <option value="ti_suporte">{ROTULO_PAPEL.ti_suporte}</option>}
                  {sugereAdmin && <option value="ti_admin">{ROTULO_PAPEL.ti_admin}</option>}
                </select>
                <span className="texto-aux mt-0.5 block">
                  Define o acesso inicial da pessoa ao sistema
                </span>
              </div>

            {/* Lista única de contas e licenças: a conta do catálogo já carrega a
                licença real correspondente (marcar ocupa o assento); abaixo ficam
                só as licenças que não são de nenhuma conta. */}
            <div>
              <label className="rotulo">Contas e licenças</label>
              <p className="texto-aux mb-2">
                Marque o que a pessoa vai usar. Conta com licença cadastrada já ocupa o assento dela ao ser registrada no checklist.
              </p>
              <div className="flex flex-wrap gap-2">
                {itensAcesso.map((c) => {
                  const selected = marcado(c);
                  const lic = licencaDaContaMarcada(c.nome);
                  const detalhe = lic
                    ? assentosLivres(lic) > 0
                      ? `inclui a licença ${lic.nome} · ${custoAssento(lic)} · ${plural(assentosLivres(lic), 'livre')} de ${lic.assentosTotais}`
                      : `licença ${lic.nome} · ${custoAssento(lic)} · sem assento livre (0 de ${lic.assentosTotais})`
                    : temPlanoDaConta(c.nome)
                      ? 'mais de um plano: escolha o plano abaixo'
                      : 'sem licença cadastrada';
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => alternar(c)}
                      aria-pressed={selected}
                      className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'bg-blue-50 text-blue-700 border-blue-300'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="block font-medium">
                        {selected ? '✓ ' : '+ '}
                        {c.nome}
                      </span>
                      <span className="texto-aux block">{detalhe}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Demais licenças com assento livre (as das contas acima não se repetem) */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Lote 3 (item 7): era o único rótulo de campo com ícone do formulário;
                    conformidade = nenhum da fileira, como os demais rótulos da admissão */}
                <label className="rotulo">Outras licenças disponíveis</label>
                {sugereTI && (
                  <button type="button" onClick={() => setNovaLicenca(true)} className="btn btn-sm btn-secundario">
                    <Plus aria-hidden="true" /> Nova licença
                  </button>
                )}
              </div>
              {sugestoesLicencas.length === 0 ? (
                <p className="texto-aux italic">
                  Nenhuma outra licença cadastrada com assento livre.
                  {sugereTI ? ' Cadastre em "Nova licença" ou peça para a T.I. liberar um assento.' : ' Peça para a T.I. cadastrar ou liberar um assento.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {sugestoesLicencas.map((l) => {
                    const selected = !!licencasEscolhidas[l.id];
                    return (
                      <button
                        key={l.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setLicencasEscolhidas((p) => ({ ...p, [l.id]: !selected }))}
                        className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'bg-blue-50 text-blue-700 border-blue-300'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span className="block font-medium">
                          {selected ? '✓ ' : '+ '}
                          {l.nome}
                        </span>
                        <span className="texto-aux block">
                          {custoAssento(l)} · {plural(assentosLivres(l), 'livre')} de {l.assentosTotais}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="rh-campo-14" className="rotulo">
                Grupos de e-mail sugeridos (opcional)
              </label>
              <input id="rh-campo-14"
                value={onbGruposEmail}
                onChange={(e) => setOnbGruposEmail(e.target.value)}
                placeholder="Ex.: comercial@empresa.com.br, todos@..."
                className="campo w-full"
              />
            </div>
            </div>

            <div>
              <label htmlFor="rh-campo-15" className="rotulo">
                Instruções de entrega (endereço de envio ou retirada no 1º dia)
              </label>
              <textarea id="rh-campo-15"
                rows={2}
                value={onbObservacoes}
                onChange={(e) => setOnbObservacoes(e.target.value)}
                placeholder="Endereço de envio residencial ou retirada no primeiro dia no escritório..."
                className="campo w-full"
              />
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
              <button type="button" onClick={() => setActiveTab('lista')} className="btn btn-secundario">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={enviando}
                className="btn btn-primario"
              >
                <Send />
                <span>{enviando ? 'Enviando…' : 'Enviar pedido de admissão'}</span>
              </button>
            </div>
          </div>
        </form>
      )}
      {novaLicenca && (
        <SoftwareFormModal
          onClose={() => setNovaLicenca(false)}
          onSalvo={(lic) => {
            setLicencasNovas((p) => [...p.filter((x) => x.id !== lic.id), lic]);
            setLicencasEscolhidas((p) => ({ ...p, [lic.id]: true }));
            // Se a licença nova é a de uma conta do catálogo, ela some da lista
            // separada e quem fica marcado é a conta (que ocupa o assento)
            const conta = itensAcesso.find(
              (c) => licencaDaConta(c.nome, [...todasLicencas.filter(licencaAtiva), lic])?.id === lic.id
            );
            if (conta) setKitEscolha((p) => ({ ...p, [conta.id]: true }));
          }}
        />
      )}
    </div>
  );
};
