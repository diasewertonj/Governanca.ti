import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { ROTULO_PAPEL } from '../../utils/papeis.ts';
import { TicketStatus, type TicketPriority } from '../../types/index.ts';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { formatDateTime, formatDate, rotuloStatus, rotuloPrioridade } from '../../utils/formatters.ts';
import { enviarAnexoDb, linkTemporarioDb, mensagemDeErro, removerArquivosDb, TIPOS_ARQUIVO_ACEITOS, validarArquivo } from '../../services/supabaseDb.ts';
import type { TicketAttachment } from '../../types/index.ts';
import { AlteracoesChamado } from '../../context/AppContext.tsx';
import { BarraAlteracoes, confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { ChecklistProcesso } from '../processos/ChecklistProcesso.tsx';
import { VinculosChamado } from './VinculosChamado.tsx';
import { NewEmployeeModal } from '../collaborators/NewEmployeeModal.tsx';
import { BlocoCancelamento, BlocoResolucao, FormCancelamento, FormResolucao } from './AtendimentoChamado.tsx';
import { imprimirRelatorio } from './relatorioChamado.ts';
import { SELO_PRIORIDADE_CHAMADO, SELO_STATUS_CHAMADO } from './SeloSla.tsx';
import { seloSla, situacaoSla, type EstadoSla } from '../../utils/sla.ts';
import { PedidoDesligamento } from './PedidoDesligamento.tsx';
import { CATEGORIAS_CHAMADO, chamadoEncerrado, podeCancelar, rotuloSituacao, ROTULO_AGUARDANDO } from '../../utils/atendimento.ts';
import type { AguardandoMotivo } from '../../types/index.ts';
import { ConversaChamado } from './ConversaChamado.tsx';
import { mensagensDaConversa } from '../../utils/conversa.ts';
import { RASCUNHO_VAZIO, ROTULO_VINCULO, mudancasVinculos, podeAbrirFicha, type RascunhoVinculos } from '../../utils/vinculos.ts';
import { tempoRelativo } from '../../utils/notificacoes.ts';
import { NomePessoa } from './NomeFicha.tsx';
import {
  X,
  Lock,
  Send,
  CheckCircle2,
  Copy,
  FileCheck,
  MoreHorizontal,
  Printer,
  UserCheck,
  UserPlus,
  ShieldCheck,
  Paperclip,
  User,
  Clock,
  Laptop,
  type LucideIcon,
} from 'lucide-react';

/** Prazo no cabeçalho: texto curto e cor (amarelo vence logo, vermelho atrasado, verde cumprido) */
const COR_PRAZO: Record<EstadoSla, string> = {
  no_prazo: 'text-slate-900',
  vence_logo: 'text-amber-700',
  atrasado: 'text-red-700',
  pausado: 'text-slate-600',
  cumprido: 'text-emerald-700',
  fora_do_prazo: 'text-red-700',
};
import { confirmar } from '../ui/dialogo.tsx';
import { BotaoVoltar, Caminho, useNivelNavegacao } from '../ui/navegacao.tsx';
import { useFocoJanela } from '../ui/foco.ts';

/** Seção 49: ícone e cor de cada cartão do topo (alerta manda na cor) */
const ICONE_CELULA: Record<string, LucideIcon> = { Solicitante: User, Técnico: UserCheck, Prazo: Clock, Previsão: Clock, Item: Laptop };
const COR_CELULA: Record<string, string> = { Solicitante: '#db2777', Técnico: '#2563eb', Prazo: '#4f46e5', Previsão: '#4f46e5', Item: '#ea580c' };

interface TicketDetailModalProps {
  ticketId: string;
  onClose: () => void;
}

export const TicketDetailModal: React.FC<TicketDetailModalProps> = ({ ticketId, onClose }) => {
  const {
    tickets,
    employees,
    departments,
    assets,
    currentUser,
    currentRole,
    processoItens,
    addTicketMessage,
    salvarAlteracoesChamado,
    abrirFicha,
    concluirOffboarding,
    licenses,
    eventosSla,
    prazosSla,
    terms,
    settings,
  } = useApp();

  const [newMessageText, setNewMessageText] = useState('');
  // T.I.: a caixa ao lado é, por padrão, o caderno de anotações do atendimento (nota interna)
  // Seção 49: a caixa segue a aba aberta (Passo a passo = nota interna; Conversa = resposta)
  const [modoResposta, setModoResposta] = useState<'passo' | 'resposta' | null>(null);
  const [anexosNovos, setAnexosNovos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [concluindoOffboarding, setConcluindoOffboarding] = useState(false);
  const [resumoOffboarding, setResumoOffboarding] = useState<string | null>(null);

  // Fase 5: status, técnico e checklist ficam em rascunho até "Salvar alterações"
  const [rascStatus, setRascStatus] = useState<TicketStatus | null>(null);
  const [rascTecnico, setRascTecnico] = useState<string | null>(null);
  const [rascChecklist, setRascChecklist] = useState<Record<string, boolean>>({});
  // Fase 9: vínculos (equipamento, software, colaborador relacionado) também em rascunho
  const [rascVinculos, setRascVinculos] = useState<RascunhoVinculos>(RASCUNHO_VAZIO);
  // Muda a cada "Salvar alterações": recria o bloco de vínculos com os campos recolhidos
  const [salvamentos, setSalvamentos] = useState(0);
  // Fase 10: cadastro do admitido direto pelo chamado de admissão
  const [cadastrandoAdmitido, setCadastrandoAdmitido] = useState(false);
  // Fase 10: motivo da espera (rascunho), registrar solução e cancelar
  const [rascAguardando, setRascAguardando] = useState<AguardandoMotivo | '' | null>(null);
  const [resolvendo, setResolvendo] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  // Entrega A: correção de título, categoria e prioridade pela T.I. (rascunho)
  const [rascDados, setRascDados] = useState<{ titulo: string; categoria: string; prioridade: TicketPriority } | null>(null);
  const [transferindo, setTransferindo] = useState(false);
  const [codigoCopiado, setCodigoCopiado] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const { linhas } = useRecursos();

  const ticket = tickets.find((t) => t.id === ticketId);

  // Técnicos = perfis de TI ativos (antes: quem estava no setor 'dep-1', fixo no código)
  const tecnicosTI = employees.filter(
    (e) => (e.role === 'ti_admin' || e.role === 'ti_suporte') && e.status !== 'desligado'
  );
  const nomeTecnico = (id?: string) => (id ? employees.find((e) => e.id === id)?.nome || 'Técnico' : 'Não atribuído');

  const itensPendentes: string[] = [];
  if (ticket) {
    if (rascStatus !== null && rascStatus !== ticket.status) {
      itensPendentes.push(`Status: ${rotuloStatus(ticket.status)} → ${rotuloStatus(rascStatus)}`);
    }
    if (rascTecnico !== null && rascTecnico !== (ticket.tecnicoResponsavelId || '')) {
      itensPendentes.push(`Técnico: ${nomeTecnico(ticket.tecnicoResponsavelId)} → ${nomeTecnico(rascTecnico || undefined)}`);
    }
    const checklistAlterado = (ticket.offboarding?.checklist || []).filter(
      (i) => i.id in rascChecklist && rascChecklist[i.id] !== i.concluido
    );
    if (checklistAlterado.length > 0) {
      itensPendentes.push(`Checklist: ${checklistAlterado.length} item(ns) marcado(s) ou desmarcado(s)`);
    }
    if (rascAguardando !== null && rascAguardando !== (ticket.aguardandoMotivo || '')) {
      itensPendentes.push(`Aguardando: ${rascAguardando ? ROTULO_AGUARDANDO[rascAguardando] : 'sem motivo'}`);
    }
    if (rascDados) {
      if (rascDados.titulo.trim() && rascDados.titulo.trim() !== ticket.titulo) itensPendentes.push(`Título: ${rascDados.titulo.trim()}`);
      if (rascDados.categoria !== ticket.categoria) itensPendentes.push(`Categoria: ${ticket.categoria} → ${rascDados.categoria}`);
      if (rascDados.prioridade !== ticket.prioridade)
        itensPendentes.push(`Prioridade: ${rotuloPrioridade(ticket.prioridade)} → ${rotuloPrioridade(rascDados.prioridade)}`);
    }
    for (const campo of mudancasVinculos(ticket, rascVinculos)) {
      const rotulo = (id?: string) => {
        if (!id) return 'nenhum';
        if (campo === 'ativoId') return assets.find((a) => a.id === id)?.tag || 'equipamento';
        if (campo === 'softwareId') return licenses.find((l) => l.id === id)?.nome || ticket.softwareNome || 'software';
        if (campo === 'linhaId') return linhas.find((l) => l.id === id)?.numero || 'linha';
        return employees.find((e) => e.id === id)?.nome || 'colaborador';
      };
      itensPendentes.push(
        `${ROTULO_VINCULO[campo]}: ${rotulo(ticket[campo])} → ${rotulo(rascVinculos[campo] || undefined)}`
      );
    }
  }
  useRegistrarPendencias(`chamado:${ticketId}`, itensPendentes);
  // Caminho (seção 8.8): o chamado é um nível como as fichas
  const fecharChamado = () => void confirmarDescarte(itensPendentes).then((ok) => ok && onClose());
  const nav = useNivelNavegacao(ticket ? `Chamado ${ticket.codigo}` : 'Chamado', fecharChamado);
  const foco = useFocoJanela(nav.topo);

  if (!ticket) return null;
  const temAnterior = nav.noCaminho && nav.indice > 0;

  const encerrado = chamadoEncerrado(ticket);
  const statusExibido = rascStatus ?? ticket.status;
  const tecnicoExibido = rascTecnico ?? (ticket.tecnicoResponsavelId || '');
  const concluidoExibido = (item: { id: string; concluido: boolean }) => rascChecklist[item.id] ?? item.concluido;

  const descartarRascunho = () => {
    setRascStatus(null);
    setRascTecnico(null);
    setRascChecklist({});
    setRascVinculos(RASCUNHO_VAZIO);
    setRascAguardando(null);
    setRascDados(null);
    setTransferindo(false);
  };

  const salvarRascunho = () => {
    const mudancas: AlteracoesChamado = {};
    if (rascStatus !== null && rascStatus !== ticket.status) mudancas.status = rascStatus;
    if (rascTecnico !== null && rascTecnico !== (ticket.tecnicoResponsavelId || '')) mudancas.tecnicoId = rascTecnico;
    const marcados = Object.fromEntries(
      Object.entries(rascChecklist).filter(
        ([id, v]) => ticket.offboarding?.checklist.find((i) => i.id === id)?.concluido !== v
      )
    );
    if (Object.keys(marcados).length > 0) mudancas.checklist = marcados;
    for (const campo of mudancasVinculos(ticket, rascVinculos)) mudancas[campo] = rascVinculos[campo] as string;
    if (rascAguardando !== null && rascAguardando !== (ticket.aguardandoMotivo || '')) mudancas.aguardandoMotivo = rascAguardando;
    if (rascDados) {
      if (rascDados.titulo.trim() && rascDados.titulo.trim() !== ticket.titulo) mudancas.titulo = rascDados.titulo.trim();
      if (rascDados.categoria !== ticket.categoria) mudancas.categoria = rascDados.categoria;
      if (rascDados.prioridade !== ticket.prioridade) mudancas.prioridade = rascDados.prioridade;
    }
    salvarAlteracoesChamado(ticket.id, mudancas);
    descartarRascunho();
    setSalvamentos((n) => n + 1);
  };

  const fechar = () => {
    void confirmarDescarte(itensPendentes).then((ok) => ok && onClose());
  };

  // Fase 3: anexos privados abrem por link temporário (5 min).
  // A janela é aberta antes do await para não ser barrada pelo bloqueador de pop-up.
  const abrirAnexo = async (caminhoOuUrl: string) => {
    setErroArquivo(null);
    const janela = window.open('', '_blank');
    try {
      const url = await linkTemporarioDb(caminhoOuUrl);
      if (janela) {
        janela.opener = null;
        janela.location.href = url;
      }
    } catch (err) {
      janela?.close();
      setErroArquivo(`Não foi possível abrir o anexo: ${mensagemDeErro(err)}.`);
    }
  };

  const colaboradorDesligado = ticket.offboarding?.colaboradorId
    ? employees.find((e) => e.id === ticket.offboarding?.colaboradorId)
    : undefined;

  const handleConcluirOffboarding = async () => {
    if (!colaboradorDesligado) return;
    const ok = (await confirmar(
      `Concluir o desligamento de ${colaboradorDesligado.nome}?\n\n` +
        '• Todos os equipamentos voltam ao estoque (custódia fechada hoje)\n' +
        '• Todas as licenças são liberadas\n' +
        '• O acesso ao sistema é encerrado (status "desligado")\n' +
        '• O chamado é resolvido\n\nEssa ação é registrada e não pode ser desfeita pela tela.'
    ));
    if (!ok) return;
    setConcluindoOffboarding(true);
    const resumo = await concluirOffboarding(ticket.id);
    setConcluindoOffboarding(false);
    if (resumo) {
      setResumoOffboarding(
        `Desligamento concluído: ${resumo.ativosDevolvidos} equipamento(s) devolvido(s) ao estoque e ${resumo.licencasLiberadas} licença(s) liberada(s).`
      );
    }
  };

  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';

  const colaboradorDoEmail = ticket.onboarding
    ? employees.find(
        (e) => e.email.toLowerCase() === (ticket.onboarding?.emailColaborador || '').toLowerCase()
      )
    : undefined;
  const isColaboradorJaCadastrado = Boolean(colaboradorDoEmail);

  // Fase 6: chamados antigos de desligamento têm o checklist em JSON (legado);
  // os novos usam o checklist guiado (tabela processo_itens).
  const temChecklistGuiado = processoItens.some((i) => i.chamadoId === ticket.id);
  const usaChecklistLegado =
    ticket.tipo === 'offboarding' && !temChecklistGuiado && (ticket.offboarding?.checklist.length || 0) > 0;

  const isInternalNote = isTI && (modoResposta ?? 'passo') === 'passo';
  const escolherArquivos = (lista: FileList | null) => {
    if (!lista) return;
    const validos: File[] = [];
    const erros: string[] = [];
    for (const arq of Array.from(lista)) {
      const erro = validarArquivo(arq);
      if (erro) erros.push(erro);
      else validos.push(arq);
    }
    setErroArquivo(erros.length ? erros.join(' ') : null);
    setAnexosNovos((a) => [...a, ...validos]);
  };
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!newMessageText.trim() && anexosNovos.length === 0) || enviando) return;
    setEnviando(true);
    const enviados: TicketAttachment[] = [];
    for (const arq of anexosNovos) {
      try {
        enviados.push(await enviarAnexoDb(arq, currentUser?.id));
      } catch (err) {
        setErroArquivo(`Não foi possível enviar "${arq.name}": ${mensagemDeErro(err)}.`);
        await removerArquivosDb(enviados.flatMap((x) => (x.caminho ? [x.caminho] : []))).catch(() => undefined);
        setEnviando(false);
        return;
      }
    }
    addTicketMessage(ticket.id, newMessageText.trim() || (enviados.length === 1 ? 'Anexo' : 'Anexos'), isInternalNote, enviados.length ? enviados : undefined);
    setNewMessageText('');
    setAnexosNovos([]);
    setEnviando(false);
  };

  const handleStatusChange = (newStatus: TicketStatus) => setRascStatus(newStatus);
  const handleTechnicianChange = (techId: string) => setRascTecnico(techId);

  const papelSugerido = ROTULO_PAPEL[ticket.onboarding?.papelAcessoSugerido || 'colaborador'];

  /** Linha "rótulo à esquerda, valor à direita" (igual ao Pedido do RH do desligamento) */
  const linha = (rotulo: string, valor: React.ReactNode) => (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
      <span className="text-slate-500">{rotulo}</span>
      <span className="break-words text-slate-900">{valor}</span>
    </div>
  );

  // Cabeçalho (modelo A): faixa de 4 informações, cada uma num lugar só
  const sla = situacaoSla(ticket, eventosSla[ticket.id] || [], prazosSla);
  const souSolicitante = ticket.solicitanteId === currentUser?.id;
  const ativoDoChamado = assets.find((a) => a.id === ticket.ativoId);
  const softwareDoChamado = licenses.find((l) => l.id === ticket.softwareId);
  const nomeSoftware = softwareDoChamado?.nome || ticket.softwareNome;
  const meuId = currentUser?.id;
  const podeAbrirAtivo =
    !!ativoDoChamado && podeAbrirFicha(currentRole, 'ativo', { meuId, custodianteId: ativoDoChamado.custodianteId });
  const podeAbrirSoftware = !!softwareDoChamado && podeAbrirFicha(currentRole, 'software', { meuId });
  // Assumir grava na hora; com troca de técnico pendente, vale o rascunho
  const podeAssumir = isTI && !encerrado && !tecnicoExibido && rascTecnico === null && !!meuId;
  const assumir = () => meuId && salvarAlteracoesChamado(ticket.id, { tecnicoId: meuId });
  const podeCancelarAqui = podeCancelar(ticket, currentRole, meuId);
  const podeCorrigir = isTI && ticket.tipo === 'suporte' && !encerrado && !rascDados;
  const textoCancelar =
    ticket.tipo === 'suporte' ? 'Cancelar chamado' : ticket.tipo === 'onboarding' ? 'Cancelar admissão' : 'Cancelar desligamento';
  const abertoHa = tempoRelativo(ticket.dataCriacao);
  const gerarRelatorio = () =>
    imprimirRelatorio(ticket, employees, isTI, sla, {
      itens: processoItens.filter((i) => i.chamadoId === ticket.id),
      setores: departments,
      assets,
      licenses,
      termos: terms,
      empresa: { nome: settings.nomeFantasia || settings.razaoSocial, logoUrl: settings.logoUrl },
    });
  const copiarCodigo = () =>
    void navigator.clipboard?.writeText(ticket.codigo).then(() => {
      setCodigoCopiado(true);
      setTimeout(() => setCodigoCopiado(false), 1500);
    });

  const textoPrazo = (() => {
    if (!sla) return null;
    const e = sla.solucao.estado;
    if (!isTI) return e === 'cumprido' || e === 'fora_do_prazo' ? 'resolvido' : `até ${formatDateTime(sla.solucao.vence.toISOString())}`;
    if (e === 'cumprido') return 'cumprido';
    if (e === 'fora_do_prazo') return 'fora do prazo';
    if (e === 'pausado') return 'pausado';
    return seloSla(sla).toLowerCase();
  })();

  const mensagensVisiveis = mensagensDaConversa(ticket, isTI);
  const todosAnexos = [...(ticket.anexos || []), ...mensagensVisiveis.flatMap((m) => m.anexos || [])];
  const chamadosDoSolicitante = tickets.filter((t) => t.solicitanteId === ticket.solicitanteId).length;
  const equipamentosDoSolicitante = assets.filter((a) => a.custodianteId === ticket.solicitanteId && a.status === 'em_uso').length;
  // Seção 49: a célula ganha a cor do alerta (prazo estourado, ninguém atendendo)
  const celulas: { rotulo: string; conteudo: React.ReactNode; tom?: 'problema' | 'atencao' | 'ok' }[] = [];
  if (!souSolicitante) {
    celulas.push({
      rotulo: 'Solicitante',
      conteudo: (
        <>
          <NomePessoa id={ticket.solicitanteId} nome={ticket.solicitanteNome} title={ticket.solicitanteEmail} />
          {ticket.solicitanteSetorNome && <span className="block text-xs text-slate-500">{ticket.solicitanteSetorNome}</span>}
          {isTI && ticket.tipo === 'suporte' && (
            <span className="block text-xs text-slate-500">
              {chamadosDoSolicitante} chamado(s) · {equipamentosDoSolicitante} equipamento(s) com ele(a)
            </span>
          )}
        </>
      ),
    });
  }
  celulas.push({
    rotulo: 'Técnico',
    tom: podeAssumir ? 'atencao' : undefined,
    conteudo: tecnicoExibido ? (
      <>
        {rascTecnico !== null ? (
          <span className="font-semibold text-slate-900">{nomeTecnico(tecnicoExibido)}</span>
        ) : (
          <NomePessoa id={ticket.tecnicoResponsavelId} nome={ticket.tecnicoResponsavelNome || nomeTecnico(tecnicoExibido)} />
        )}
        {rascTecnico !== null && <span className="block text-xs text-slate-500">ao salvar</span>}
      </>
    ) : podeAssumir ? (
      <span className="flex flex-wrap items-center gap-x-2">
        <span className="font-semibold">Ninguém ainda</span>
        <button type="button" onClick={assumir} className="link font-semibold">
          Assumir para mim
        </button>
      </span>
    ) : (
      <span className="text-slate-600">{encerrado ? 'Sem técnico' : 'Aguardando técnico'}</span>
    ),
  });
  if (sla && textoPrazo) {
    celulas.push({
      rotulo: isTI ? 'Prazo' : 'Previsão',
      tom: !isTI ? undefined : sla.solucao.estado === 'atrasado' || sla.solucao.estado === 'fora_do_prazo' ? 'problema' : sla.solucao.estado === 'vence_logo' ? 'atencao' : sla.solucao.estado === 'cumprido' ? 'ok' : undefined,
      conteudo: (
        <span
          title={
            isTI
              ? `1ª resposta ${sla.resposta.respondidaEm ? (sla.resposta.atrasada ? 'fora do prazo' : 'no prazo') : `até ${formatDateTime(sla.resposta.vence.toISOString())}`} · horário comercial; aguardando pausa o prazo`
              : 'Horário comercial'
          }
        >
          <span className={`font-semibold ${isTI ? COR_PRAZO[sla.solucao.estado] : 'text-slate-900'}`}>{textoPrazo}</span>
          {isTI && <span className="block text-xs text-slate-500">{formatDateTime(sla.solucao.vence.toISOString())}</span>}
          {!isTI && textoPrazo !== 'resolvido' && <span className="block text-xs text-slate-500">resposta prevista</span>}
        </span>
      ),
    });
  }
  if (ativoDoChamado || nomeSoftware) {
    const linhaSoftware = nomeSoftware &&
      (podeAbrirSoftware ? (
        <button type="button" onClick={() => abrirFicha({ tipo: 'software', id: softwareDoChamado!.id })} className="link text-left">
          {nomeSoftware}
        </button>
      ) : (
        <span className="font-semibold text-slate-900">{nomeSoftware}</span>
      ));
    celulas.push({
      rotulo: 'Item',
      conteudo: ativoDoChamado ? (
        <>
          {podeAbrirAtivo ? (
            <button type="button" onClick={() => abrirFicha({ tipo: 'ativo', id: ativoDoChamado.id })} className="link text-left font-mono">
              {ativoDoChamado.tag}
            </button>
          ) : (
            <span className="font-mono font-semibold text-slate-900">{ativoDoChamado.tag}</span>
          )}
          <span className="block truncate text-xs text-slate-500" title={ativoDoChamado.nome}>
            {ativoDoChamado.nome}
            {nomeSoftware && ` · ${nomeSoftware}`}
          </span>
        </>
      ) : (
        linhaSoftware
      ),
    });
  }
  
  // Seção 49 (modelo C): o trabalho em primeiro plano. Para a T.I., o passo a passo (nota interna)
  // é a aba e a caixa padrão; anexar e fechar com solução ficam na mesma linha da caixa.
  const podeFecharAqui = isTI && !encerrado && ticket.tipo === 'suporte';
  const atendimento = (
    <div className="flex min-w-0 flex-col gap-4">
      <ConversaChamado
        ticket={ticket}
        podeVerNotas={isTI}
        meuId={currentUser?.id}
        abaInicial={isTI ? 'notas' : 'conversa'}
        onAbrirAnexo={abrirAnexo}
        onMudarAba={(a) => a !== 'historico' && setModoResposta(a === 'notas' ? 'passo' : 'resposta')}
      />

      {encerrado ? (
        <p className="ajuda border-t border-slate-200 pt-4">
          {ticket.tipo === 'suporte' ? 'Chamado' : 'Processo'} {ticket.status === 'cancelado' ? 'cancelado' : 'encerrado'}: o atendimento fica registrado como está.
          {ticket.tipo !== 'suporte' && ' Se faltou algo, abra um chamado novo.'}
        </p>
      ) : (
        <form onSubmit={handleSendMessage} className="space-y-2 rounded-xl border border-slate-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={`resposta-${ticket.id}`} className="rotulo !mb-0 flex items-center gap-1.5">
              {isInternalNote ? (
                <>
                  <Lock className="ico-sm" aria-hidden="true" /> Anotar passo <span className="texto-aux font-normal">· só a T.I. vê</span>
                </>
              ) : (
                isTI ? 'Responder ao solicitante' : 'Responder'
              )}
            </label>
            {isTI && (
              <button type="button" onClick={() => setModoResposta(isInternalNote ? 'resposta' : 'passo')} className="btn btn-sm btn-discreto">
                {isInternalNote ? 'Responder ao solicitante' : 'Anotar passo interno'}
              </button>
            )}
          </div>
          <textarea
            id={`resposta-${ticket.id}`}
            rows={3}
            value={newMessageText}
            onChange={(e) => setNewMessageText(e.target.value)}
            placeholder={isInternalNote ? 'O que foi verificado, testado ou feito…' : 'Escreva uma resposta…'}
            className="campo"
          />
          {anexosNovos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {anexosNovos.map((arq, i) => (
                <span key={`${arq.name}-${i}`} className="selo selo-neutro">
                  <Paperclip aria-hidden="true" /> {arq.name}
                  <button type="button" aria-label={`Tirar ${arq.name}`} onClick={() => setAnexosNovos((l) => l.filter((_, j) => j !== i))} className="ml-1">
                    <X className="ico-sm" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}
          {erroArquivo && <p className="erro">{erroArquivo}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn btn-sm btn-secundario cursor-pointer">
              <Paperclip aria-hidden="true" /> Anexar arquivo
              <input type="file" multiple accept={TIPOS_ARQUIVO_ACEITOS.join(',')} className="sr-only" onChange={(e) => { escolherArquivos(e.target.files); e.target.value = ''; }} />
            </label>
            <span className="flex-1" />
            <button type="submit" disabled={(!newMessageText.trim() && anexosNovos.length === 0) || enviando} className="btn btn-sm btn-secundario">
              <Send aria-hidden="true" />
              {enviando ? 'Enviando…' : isInternalNote ? 'Anotar passo' : 'Enviar'}
            </button>
            {podeFecharAqui && (
              <button type="button" onClick={() => setResolvendo(true)} className="btn btn-sm btn-primario">
                <CheckCircle2 aria-hidden="true" /> Fechar com solução
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );


  return (
    <div className={`janela-fundo modal-tela ${nav.topo ? '' : 'hidden'}`}>
      <div role="dialog" aria-modal="true" aria-labelledby={`chamado-titulo-${ticket.id}`} className="janela janela-ficha outline-none" {...foco}>
        {/* Cabeçalho fixo (modelo A): código e tempo, título em destaque, etiquetas, faixa de 4 informações e ações da T.I. */}
        <div className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            {temAnterior && <BotaoVoltar onClick={fecharChamado} anterior={nav.niveis[nav.indice - 1]?.rotulo} />}
            <button
              type="button"
              onClick={copiarCodigo}
              title={codigoCopiado ? 'Copiado' : 'Copiar código'}
              className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              {ticket.codigo}
              {codigoCopiado ? <CheckCircle2 className="ico-sm text-emerald-600" aria-hidden="true" /> : <Copy className="ico-sm" aria-hidden="true" />}
            </button>
            <span className="flex-1" />
            <time dateTime={ticket.dataCriacao} title={formatDateTime(ticket.dataCriacao)} className="texto-aux">
              aberto {abertoHa === 'agora' ? 'agora' : `há ${abertoHa}`}
            </time>
            <button type="button" onClick={gerarRelatorio} title="Gerar relatório do chamado" className="btn btn-sm btn-secundario">
              <Printer aria-hidden="true" />
              Relatório
            </button>
            {(podeCorrigir || podeCancelarAqui) && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuAberto((v) => !v)}
                aria-expanded={menuAberto}
                aria-haspopup="menu"
                className="btn btn-sm btn-secundario"
              >
                <MoreHorizontal aria-hidden="true" />
                Mais
              </button>
              {menuAberto && (
                <>
                  <button type="button" aria-label="Fechar menu" tabIndex={-1} onClick={() => setMenuAberto(false)} className="fixed inset-0 z-10 cursor-default" />
                  <div role="menu" className="absolute right-0 z-20 mt-1 w-64 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                    {podeCorrigir && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuAberto(false);
                          setRascDados({ titulo: ticket.titulo, categoria: ticket.categoria, prioridade: ticket.prioridade });
                        }}
                        className="block w-full px-3 py-2 text-left hover:bg-slate-50"
                      >
                        Corrigir título, categoria ou prioridade
                      </button>
                    )}
                    {podeCancelarAqui && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuAberto(false);
                          setCancelando(true);
                        }}
                        className="block w-full border-t border-slate-100 px-3 py-2 text-left text-red-700 hover:bg-red-50"
                      >
                        {textoCancelar}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
            )}
            {temAnterior ? (
              <button type="button" onClick={() => void nav.fecharTudo?.()} aria-label="Fechar tudo" title="Fechar tudo" className="btn-icone">
                <X className="ico-lg" />
              </button>
            ) : (
              <button type="button" onClick={fechar} aria-label="Fechar chamado" title="Fechar" className="btn-icone">
                <X className="ico-lg" />
              </button>
            )}
          </div>
          {temAnterior && (
            <div className="mt-1">
              <Caminho niveis={nav.niveis} indice={nav.indice} voltarAte={nav.voltarAte} />
            </div>
          )}
          <h2 id={`chamado-titulo-${ticket.id}`} className="tela-titulo mt-1 break-words">
            {ticket.titulo}
          </h2>
          {/* Seção 49: a descrição logo abaixo do título (era o cartão "Problema relatado") */}
          {ticket.tipo === 'suporte' && ticket.descricao.trim() && (
            <p className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap break-words leading-relaxed text-slate-700">{ticket.descricao}</p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className={SELO_STATUS_CHAMADO[ticket.status]}>{rotuloSituacao(ticket)}</span>
            <span className={SELO_PRIORIDADE_CHAMADO[ticket.prioridade]}>{rotuloPrioridade(ticket.prioridade)}</span>
            <span className="selo selo-neutro">{ticket.categoria}</span>
          </div>
          {rascDados && (
            <div className="mt-2 grid gap-2 rounded-lg border border-slate-200 bg-white p-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <div>
                <label htmlFor={`chamado-${ticket.id}-titulo`} className="rotulo">
                  Título
                </label>
                <input
                  id={`chamado-${ticket.id}-titulo`}
                  value={rascDados.titulo}
                  onChange={(e) => setRascDados({ ...rascDados, titulo: e.target.value })}
                  maxLength={150}
                  className="campo campo-sm"
                />
              </div>
              <div>
                <label htmlFor={`chamado-${ticket.id}-categoria`} className="rotulo">
                  Categoria
                </label>
                <select
                  id={`chamado-${ticket.id}-categoria`}
                  value={rascDados.categoria}
                  onChange={(e) => setRascDados({ ...rascDados, categoria: e.target.value })}
                  className="campo campo-sm"
                >
                  {!CATEGORIAS_CHAMADO.some((c) => c.valor === ticket.categoria) && <option value={ticket.categoria}>{ticket.categoria}</option>}
                  {CATEGORIAS_CHAMADO.map((c) => (
                    <option key={c.valor} value={c.valor}>
                      {c.rotulo}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`chamado-${ticket.id}-prioridade`} className="rotulo" title="Mudar a prioridade muda o prazo">
                  Prioridade
                </label>
                <select
                  id={`chamado-${ticket.id}-prioridade`}
                  value={rascDados.prioridade}
                  onChange={(e) => setRascDados({ ...rascDados, prioridade: e.target.value as TicketPriority })}
                  className="campo campo-sm"
                >
                  <option value="baixa">Baixa</option>
                  <option value="media">Média</option>
                  <option value="alta">Alta</option>
                  <option value="critica">Urgente</option>
                </select>
              </div>
              {!rascDados.titulo.trim() && <p className="erro md:col-span-3">O título não pode ficar vazio.</p>}
            </div>
          )}
          {/* Seção 49: solicitante, técnico, prazo e item em cartões separados (mesmo padrão do Início) */}
          <div className={`mt-3 grid gap-2 ${celulas.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'} ${celulas.length > 2 ? 'lg:grid-cols-3' : ''} ${celulas.length > 3 ? 'xl:grid-cols-4' : ''}`}>
            {celulas.map((c) => {
              const Icone = ICONE_CELULA[c.rotulo] || Laptop;
              const cor = c.tom === 'problema' ? '#dc2626' : c.tom === 'atencao' ? '#d97706' : c.tom === 'ok' ? '#059669' : COR_CELULA[c.rotulo] || '#64748b';
              return (
                <div
                  key={c.rotulo}
                  className="flex min-w-0 items-start gap-2.5 rounded-xl border px-3 py-2.5"
                  style={{ background: c.tom ? `var(--${c.tom}-fundo)` : 'var(--cor-superficie)', borderColor: c.tom ? `var(--${c.tom}-borda)` : 'var(--cor-borda)' }}
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: cor }} aria-hidden="true">
                    <Icone className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="texto-aux leading-tight">{c.rotulo}</p>
                    <div className="min-w-0 break-words">{c.conteudo}</div>
                  </div>
                </div>
              );
            })}
          </div>          {/* Ações da T.I. numa linha: assumir/transferir, situação e registrar solução */}
          {isTI && !encerrado && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {podeAssumir ? null : transferindo || rascTecnico !== null ? (
                <select
                  aria-label="Transferir para"
                  value={tecnicoExibido}
                  onChange={(e) => handleTechnicianChange(e.target.value)}
                  className="campo campo-sm w-auto max-w-56"
                >
                  <option value="">Sem técnico</option>
                  {tecnicosTI.map((tech) => (
                    <option key={tech.id} value={tech.id}>
                      {tech.nome}
                    </option>
                  ))}
                </select>
              ) : (
                <button type="button" onClick={() => setTransferindo(true)} className="btn btn-sm btn-secundario">
                  <UserCheck aria-hidden="true" />
                  Transferir
                </button>
              )}
              <select
                aria-label="Situação"
                title="Situação"
                value={statusExibido}
                onChange={(e) => handleStatusChange(e.target.value as TicketStatus)}
                className="campo campo-sm w-auto"
              >
                <option value="aberto">Aberto (na fila)</option>
                <option value="em_andamento">Em atendimento</option>
                <option value="aguardando_terceiro">Aguardando</option>
              </select>
              {statusExibido === 'aguardando_terceiro' && (
                <select
                  aria-label="Motivo da espera"
                  value={rascAguardando ?? (ticket.aguardandoMotivo || '')}
                  onChange={(e) => setRascAguardando(e.target.value as AguardandoMotivo | '')}
                  className="campo campo-sm w-auto"
                >
                  <option value="">Motivo da espera</option>
                  <option value="peca">Peça</option>
                  <option value="fornecedor">Fornecedor</option>
                  <option value="solicitante">Resposta do solicitante</option>
                </select>
              )}
            </div>
          )}
        </div>

        <div className="sm:min-h-0 sm:flex-1 sm:overflow-y-auto">
          {/* O pedido, o checklist e a solução ocupam 2/3; anotações e conversa ficam ao lado (1/3) */}
          <div className="grid grid-cols-1 items-start gap-0 divide-y divide-slate-200 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
            <div className="min-w-0 space-y-3 p-4 sm:p-6">
              {/* Desligamento: o pedido organizado, com o que está com a pessoa (só leitura) */}
              {ticket.tipo === 'offboarding' && ticket.offboarding && <PedidoDesligamento ticket={ticket} />}
              {/* A solução (ou o cancelamento) logo depois do problema */}
              {ticket.status === 'resolvido' && ticket.resolucao && <BlocoResolucao ticket={ticket} />}
              {ticket.status === 'cancelado' && ticket.cancelamento && <BlocoCancelamento ticket={ticket} />}

              {/* Checklist interativo (chamados antigos de desligamento) */}
              {usaChecklistLegado && ticket.offboarding && (
                <section aria-label="Checklist operacional de desligamento" className="cartao space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="secao-titulo flex items-center gap-2">
                      <FileCheck className="ico" aria-hidden="true" />
                      Checklist operacional de desligamento
                    </h3>
                    <span className="font-semibold whitespace-nowrap text-slate-700">
                      {ticket.offboarding.checklist.filter((c) => concluidoExibido(c)).length}/{ticket.offboarding.checklist.length}{' '}
                      concluídos
                    </span>
                  </div>

                  <div className="space-y-2">
                    {ticket.offboarding.checklist.map((item) => (
                      <label
                        key={item.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 transition-colors hover:bg-slate-50 ${
                          concluidoExibido(item) ? 'text-slate-500 line-through' : 'text-slate-900'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={concluidoExibido(item)}
                          disabled={!isTI}
                          onChange={() => setRascChecklist((p) => ({ ...p, [item.id]: !concluidoExibido(item) }))}
                          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="flex-1 leading-tight">{item.texto}</span>
                      </label>
                    ))}
                  </div>

                  {ticket.offboarding.recolhimentoInstrucoes && (
                    <p className="text-slate-700">
                      <span className="font-semibold">Logística:</span> {ticket.offboarding.recolhimentoInstrucoes}
                    </p>
                  )}

                  {/* Fase 3: conclusão automática (devolve ativos, libera licenças, desliga, resolve) */}
                  {resumoOffboarding && (
                    <span className="selo selo-ok whitespace-normal">
                      <CheckCircle2 aria-hidden="true" />
                      {resumoOffboarding}
                    </span>
                  )}
                  {isTI &&
                    ticket.status !== 'resolvido' &&
                    (colaboradorDesligado ? (
                      <button
                        type="button"
                        onClick={handleConcluirOffboarding}
                        disabled={concluindoOffboarding}
                        className="btn btn-sm btn-primario"
                      >
                        <ShieldCheck aria-hidden="true" />
                        {concluindoOffboarding ? 'Concluindo desligamento...' : `Concluir desligamento de ${colaboradorDesligado.nome}`}
                      </button>
                    ) : (
                      <p className="ajuda">
                        Este chamado foi aberto antes da automação e não identifica o colaborador. Ligue a pessoa em "Vínculos" para poder
                        concluir o desligamento.
                      </p>
                    ))}
                </section>
              )}

              {/* Admissão: o "Pedido do RH" (kit de entrada solicitado), no mesmo formato do desligamento */}
              {ticket.tipo === 'onboarding' && ticket.onboarding && (
                <section aria-label="Pedido do RH" className="cartao space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="secao-titulo flex items-center gap-2">
                      <UserPlus className="ico" aria-hidden="true" />
                      Pedido do RH
                    </h3>
                    {isColaboradorJaCadastrado && colaboradorDoEmail?.status !== 'ativo' ? (
                      // Lote 1 (1.13): admissão só se liga a pessoa ativa (mesma regra do banco)
                      <span className="selo selo-atencao">
                        E-mail de pessoa {colaboradorDoEmail?.status === 'desligado' ? 'desligada' : 'de férias'}
                      </span>
                    ) : isColaboradorJaCadastrado ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="selo selo-ok">
                          <CheckCircle2 aria-hidden="true" />
                          Cadastrado no Sistema
                        </span>
                        {/* Fase 10: cadastrado por fora, mas ainda não ligado a este chamado */}
                        {isTI && !ticket.colaboradorId && colaboradorDoEmail && (
                          <button
                            type="button"
                            onClick={() => salvarAlteracoesChamado(ticket.id, { colaboradorId: colaboradorDoEmail.id })}
                            className="link"
                          >
                            Ligar a este chamado
                          </button>
                        )}
                      </span>
                    ) : isTI && !temChecklistGuiado ? (
                      // Chamados antigos (sem checklist): cadastra a pessoa daqui, com os dados do RH.
                      // Com checklist, o cadastro é o passo "Cadastrar colaborador".
                      <button type="button" onClick={() => setCadastrandoAdmitido(true)} className="btn btn-sm btn-primario">
                        <UserPlus aria-hidden="true" />
                        Cadastrar colaborador
                      </button>
                    ) : (
                      <span className="selo selo-info">Ainda não cadastrado</span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-y-2">
                    {linha('Novo colaborador', ticket.onboarding.nomeColaborador)}
                    {linha('Cargo', ticket.onboarding.cargo)}
                    {linha('E-mail', <span className="font-mono">{ticket.onboarding.emailColaborador}</span>)}
                    {linha('Setor', departments.find((d) => d.id === ticket.onboarding?.setorId)?.nome || 'Não definido')}
                    {linha('Início', formatDate(ticket.onboarding.dataAdmissao))}
                    {linha(
                      'Acesso sugerido',
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="ico-sm text-slate-500" aria-hidden="true" />
                        {papelSugerido}
                      </span>
                    )}
                    {/* Só o que o RH escreveu (chamados antigos: o perfil escolhido vira observação) */}
                    {ticket.onboarding.tipoComputador?.trim() && linha('Equipamento', ticket.onboarding.tipoComputador)}
                    {ticket.onboarding.perifericos.length > 0 &&
                      linha(
                        'Periféricos',
                        <span className="flex flex-wrap gap-2">
                          {ticket.onboarding.perifericos.map((p, idx) => (
                            <span key={idx} className="selo selo-neutro">
                              {p}
                            </span>
                          ))}
                        </span>
                      )}
                    {ticket.onboarding.acessosSoftwares.length > 0 &&
                      linha(
                        'Acessos e licenças',
                        <span className="flex flex-wrap gap-2">
                          {ticket.onboarding.acessosSoftwares.map((a, idx) => (
                            <span key={idx} className="selo selo-neutro">
                              {a}
                            </span>
                          ))}
                        </span>
                      )}
                    {ticket.onboarding.observacoes?.trim() &&
                      linha('Observações', <span className="whitespace-pre-wrap">{ticket.onboarding.observacoes}</span>)}
                  </div>
                </section>
              )}

              {/* Fase 6: checklist guiado (admissão e desligamento) */}
              {(ticket.tipo === 'onboarding' || (ticket.tipo === 'offboarding' && !usaChecklistLegado)) && (
                <ChecklistProcesso ticket={ticket} />
              )}
              <div className="border-t border-slate-200 pt-4">{atendimento}</div>
            </div>

              {/* Vínculos montados uma vez só: no celular vêm antes do problema; no computador, ao lado */}
              <aside className="order-first min-w-0 p-4 empty:hidden sm:p-6 lg:sticky lg:top-0 lg:order-none" aria-label="Vínculos">
                <VinculosChamado
                  key={salvamentos}
                  ticket={ticket}
                  rascunho={rascVinculos}
                  onMudar={(campo, valor) => setRascVinculos((r) => ({ ...r, [campo]: valor }))}
                  embutido
                />
                {/* Seção 49: todos os anexos do chamado (abertura e passos) num lugar só */}
                {todosAnexos.length > 0 && (
                  <section aria-label="Anexos do chamado" className="mt-4 space-y-2 border-t border-slate-200 pt-4">
                    <h3 className="secao-titulo">Anexos ({todosAnexos.length})</h3>
                    <ul className="space-y-1">
                      {todosAnexos.map((att) => (
                        <li key={att.id}>
                          <button type="button" onClick={() => void abrirAnexo(att.caminho || att.url)} className="link flex max-w-full items-center gap-1.5 text-left">
                            <Paperclip className="ico-sm shrink-0" aria-hidden="true" />
                            <span className="truncate">{att.nome}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </aside>
          </div>
        </div>
        <BarraAlteracoes itens={itensPendentes} onCancelar={descartarRascunho} onSalvar={salvarRascunho} />
      </div>
      {resolvendo && <FormResolucao ticket={ticket} onClose={() => setResolvendo(false)} />}
      {cancelando && <FormCancelamento ticket={ticket} onClose={() => setCancelando(false)} />}
      {cadastrandoAdmitido && ticket.onboarding && (
        <NewEmployeeModal
          inicial={{
            nome: ticket.onboarding.nomeColaborador,
            email: ticket.onboarding.emailColaborador,
            cargo: ticket.onboarding.cargo,
            setorId: ticket.onboarding.setorId,
            gestorId: ticket.onboarding.gestorId,
            dataAdmissao: ticket.onboarding.dataAdmissao,
          }}
          onCriado={(id) => salvarAlteracoesChamado(ticket.id, { colaboradorId: id })}
          onClose={() => setCadastrandoAdmitido(false)}
        />
      )}
    </div>
  );
};
