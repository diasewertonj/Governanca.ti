import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { TicketStatus, TicketPriority, type Ticket } from '../../types/index.ts';
import {
  chamadoDeSuporteEmAberto,
  chamadoEncerrado,
  contarChamadosDeSuporteEmAberto,
  ROTULO_CAUSA,
  solicitanteRespondeu,
} from '../../utils/atendimento.ts';
import { situacaoSla } from '../../utils/sla.ts';
import { SeloSla } from './SeloSla.tsx';
import { formatDate } from '../../utils/formatters.ts';
import { Plus, User, MessageSquare } from 'lucide-react';
import { Abas } from '../ui/Abas.tsx';
import { Busca, CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { AlertasMonitor, useQtdAlertas } from '../monitoramento/AlertasMonitor.tsx';

interface ServiceDeskViewProps {
  onOpenNewTicketModal: () => void;
}

export const ServiceDeskView: React.FC<ServiceDeskViewProps> = ({ onOpenNewTicketModal }) => {
  const {
    tickets,
    assets,
    employees,
    eventosSla,
    prazosSla,
    currentUser,
    currentRole,
    setSelectedTicketIdForDetail,
    setSelectedEmployeeIdFor360,
  } = useApp();

  const isRH = currentRole === 'rh';
  // 14/12: alertas do monitoramento (MeshCentral), só para a T.I.
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const qtdAlertas = useQtdAlertas(isTI);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [priorityFilter, setPriorityFilter] = useState<string>('todos');
  // Seção 7: os chamados da própria T.I. ficam aqui (sem Meus chamados no menu), destacados e filtráveis
  const [origemFiltro, setOrigemFiltro] = useState<'todos' | 'meus' | 'ti' | 'comigo'>('todos');
  const papelDoSolicitante = (t: Ticket) => employees.find((e) => e.id === t.solicitanteId)?.role;
  const abertoPelaTI = (t: Ticket) => papelDoSolicitante(t) === 'ti_admin' || papelDoSolicitante(t) === 'ti_suporte';
  const seloOrigem = (t: Ticket) =>
    t.solicitanteId === currentUser?.id
      ? { r: 'Aberto por você', cls: 'selo-info' }
      : abertoPelaTI(t)
        ? { r: papelDoSolicitante(t) === 'ti_admin' ? 'Aberto pelo admin' : 'Aberto pela T.I.', cls: 'selo-neutro' }
        : null;

  // Admissões e desligamentos ficam na tela própria (com histórico); aqui só chamados de suporte.
  // RH: só os chamados que ele mesmo abriu.
  const baseTickets = tickets.filter((t) => t.tipo === 'suporte' && (!isRH || t.solicitanteId === currentUser?.id));

  // Fase 10: duas filas — o trabalho em andamento e o histórico de encerrados
  const [fila, setFila] = useState<'atendimento' | 'encerrados' | 'alertas'>('atendimento');
  const naFila = (t: Ticket) => (fila === 'encerrados' ? chamadoEncerrado(t) : chamadoDeSuporteEmAberto(t));
  // Fonte única de "em aberto" (atendimento): mesmo número do cartão do hub,
  // do menu e do Início — empresa ativa, sem período (RH: só os próprios)
  const qtdAtendimento = contarChamadosDeSuporteEmAberto(baseTickets);
  const qtdEncerrados = baseTickets.length - qtdAtendimento;
  const trocarFila = (nova: 'atendimento' | 'encerrados' | 'alertas') => {
    setFila(nova);
    setStatusFilter('todos');
  };

  const filteredTickets = baseTickets.filter((tkt) => {
    const matchesStatus = statusFilter === 'todos' || tkt.status === statusFilter;
    const matchesPriority = priorityFilter === 'todos' || tkt.prioridade === priorityFilter;
    const matchesOrigem =
      origemFiltro === 'todos' ||
      (origemFiltro === 'meus'
        ? tkt.solicitanteId === currentUser?.id
        : origemFiltro === 'comigo'
          ? tkt.tecnicoResponsavelId === currentUser?.id
          : abertoPelaTI(tkt));
    // A busca também acha pelo equipamento, software, causa e solução registrada
    const termo = searchTerm.trim().toLowerCase();
    const textoBusca = [
      tkt.titulo,
      tkt.codigo,
      tkt.solicitanteNome,
      tkt.categoria,
      tkt.softwareNome,
      assets.find((a) => a.id === tkt.ativoId)?.tag,
      tkt.resolucao && ROTULO_CAUSA[tkt.resolucao.causa],
      tkt.resolucao?.solucao,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    const matchesSearch = !termo || textoBusca.includes(termo);

    return naFila(tkt) &&matchesStatus && matchesPriority && matchesOrigem && matchesSearch;
  });
  // Fase 10 C1: na fila de atendimento, o que vence primeiro vem antes
  if (fila === 'atendimento') {
    const vence = (t: Ticket) => situacaoSla(t, eventosSla[t.id] || [], prazosSla)?.solucao.vence.getTime() ?? Infinity;
    filteredTickets.sort((a, b) => vence(a) - vence(b));
  }

  const statusBadges: Record<TicketStatus, { label: string; cls: string }> = {
    aberto: { label: 'Aberto', cls: 'selo-info' },
    em_andamento: { label: 'Em atendimento', cls: 'selo-atencao' },
    aguardando_terceiro: { label: 'Aguardando', cls: 'selo-atencao' },
    resolvido: { label: 'Encerrado', cls: 'selo-ok' },
    cancelado: { label: 'Cancelado', cls: 'selo-neutro' },
  };

  const priorityBadges: Record<TicketPriority, { label: string; cls: string }> = {
    baixa: { label: 'Baixa', cls: 'text-slate-500' },
    media: { label: 'Média', cls: 'text-blue-700' },
    alta: { label: 'Alta', cls: 'text-amber-700 font-semibold' },
    critica: { label: 'Urgente', cls: 'text-red-700 font-semibold' },
  };

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo={isRH ? 'Chamados do RH' : 'Chamados'}
        subtitulo={
          isRH
            ? 'Acompanhe as requisições de admissão, desligamento e chamados técnicos abertos por você'
            : 'Atendimento técnico consolidado com requisições de admissão e desligamento do RH'
        }
        acoes={
          <button type="button" onClick={onOpenNewTicketModal} className="btn btn-primario">
            <Plus /> {isRH ? 'Solicitar suporte técnico' : 'Novo chamado'}
          </button>
        }
        abas={
          <Abas
            rotulo="Filas de chamados"
            ativa={fila}
            onMudar={trocarFila}
            itens={[
              { id: 'atendimento', rotulo: 'Abertos e em atendimento', contador: qtdAtendimento },
              { id: 'encerrados', rotulo: 'Encerrados', contador: qtdEncerrados },
              ...(isTI ? [{ id: 'alertas' as const, rotulo: 'Alertas', contador: qtdAlertas }] : []),
            ]}
          />
        }
        filtros={
          fila === 'alertas' ? undefined : (
          <>
            <Busca
              id="chamados-busca"
              valor={searchTerm}
              onMudar={setSearchTerm}
              placeholder={fila === 'encerrados' ? 'Buscar por equipamento, causa, solução…' : 'Buscar chamado, código ou solicitante…'}
            />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filtrar por situação" className="campo campo-sm">
              <option value="todos">Todas as situações</option>
              {fila === 'atendimento' ? (
                <>
                  <option value="aberto">Aberto</option>
                  <option value="em_andamento">Em atendimento</option>
                  <option value="aguardando_terceiro">Aguardando</option>
                </>
              ) : (
                <>
                  <option value="resolvido">Encerrado com solução</option>
                  <option value="cancelado">Cancelado</option>
                </>
              )}
            </select>
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} aria-label="Filtrar por prioridade" className="campo campo-sm">
              <option value="todos">Todas as prioridades</option>
              <option value="baixa">Baixa</option>
              <option value="media">Média</option>
              <option value="alta">Alta</option>
              <option value="critica">Urgente</option>
            </select>
            {!isRH && (
              <select value={origemFiltro} onChange={(e) => setOrigemFiltro(e.target.value as typeof origemFiltro)} aria-label="Quem abriu" className="campo campo-sm">
                <option value="todos">Todos os solicitantes</option>
                <option value="meus">Abertos por mim</option>
                {isTI && <option value="comigo">Atribuídos a mim</option>}
                <option value="ti">Abertos pela T.I. / admin</option>
              </select>
            )}
          </>
          )
        }
      />

      {fila === 'alertas' ? (
        <AlertasMonitor />
      ) : (
      /* Fila de chamados: tabela que vira cartões no celular */
      <div className="cartao-tabela">
        {/* md+: layout fixo com larguras percentuais somando 100% em cada faixa
            (md/xl sem a coluna do técnico; 2xl com ela) — nenhuma coluna, nem a
            de Ações, é empurrada para fora do .cartao-tabela. O título fica com
            o resto e corta com reticências; o código não quebra. Abaixo de md
            vale o .tabela-cartoes (cartões), sem largura nenhuma daqui. */}
        <table className="tabela tabela-cartoes md:table-fixed">
          <thead>
            <tr>
              <th className="md:w-[18%] md:truncate xl:w-[13%] 2xl:w-[11%]">Código</th>
              <th className="md:w-[20%] md:truncate xl:w-[27%] 2xl:w-[23%]">Título do chamado</th>
              <th className="md:w-[12%] md:truncate xl:w-[15%] 2xl:w-[14%]">Solicitante</th>
              <th className="md:w-[13%] md:truncate xl:w-[14%] 2xl:w-[13%]">Situação</th>
              <th className="md:w-[13%] md:truncate xl:w-[11%] 2xl:w-[9%]">Prioridade</th>
              <th className="hidden 2xl:table-cell 2xl:w-[12%] 2xl:truncate">Técnico T.I.</th>
              <th className="md:w-[13%] md:truncate xl:w-[11%] 2xl:w-[10%]">Abertura</th>
              <th className="col-acoes md:w-[11%] xl:w-[9%] 2xl:w-[8%]">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filteredTickets.length > 0 ? (
              filteredTickets.map((tkt) => {
                const statusInfo = statusBadges[tkt.status];
                const priorityInfo = priorityBadges[tkt.prioridade];
                const origem = seloOrigem(tkt);

                return (
                  <tr key={tkt.id} onClick={() => setSelectedTicketIdForDetail(tkt.id)} className="hover:bg-slate-50/70 cursor-pointer">
                    <td data-label="Código" className="font-mono font-semibold whitespace-nowrap text-slate-800 md:overflow-hidden">
                      {tkt.codigo}
                    </td>

                    <td data-label="Título do chamado" className="md:overflow-hidden">
                      <div className="min-w-0">
                        {/* 22/12: o título quebra em até 2 linhas (antes cortava com "…") */}
                        <span className="font-semibold text-slate-900 block line-clamp-2 break-words" title={tkt.titulo}>
                          {tkt.titulo}
                        </span>
                        <span className="texto-aux flex items-center gap-2 mt-0.5">
                          <span className="capitalize">{tkt.categoria}</span>
                          {tkt.mensagens.length > 1 && (
                            <>
                              <span>·</span>
                              <span className="flex items-center gap-0.5">
                                <MessageSquare className="ico-sm" />
                                {tkt.mensagens.length}
                              </span>
                            </>
                          )}
                        </span>
                      </div>
                    </td>

                    <td data-label="Solicitante" className="md:overflow-hidden">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEmployeeIdFor360(tkt.solicitanteId);
                        }}
                        className="link flex max-w-52 items-center gap-1 md:max-w-full"
                      >
                        <User className="ico-sm shrink-0" />
                        <span className="truncate">{tkt.solicitanteNome}</span>
                      </button>
                      {/* Setor e selo de origem na mesma linha: a linha do chamado não cresce à toa */}
                      <span className="texto-aux flex max-w-52 flex-wrap items-center gap-x-1.5 gap-y-0.5 md:max-w-full">
                        <span className="truncate">{tkt.solicitanteSetorNome}</span>
                        {origem && <span className={`selo ${origem.cls}`}>{origem.r}</span>}
                      </span>
                      {tkt.tipo === 'suporte' && tkt.colaboradorId && tkt.colaboradorId !== tkt.solicitanteId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEmployeeIdFor360(tkt.colaboradorId!);
                          }}
                          className="block texto-aux hover:text-blue-700"
                        >
                          Relacionado: {employees.find((e) => e.id === tkt.colaboradorId)?.nome || 'colaborador'}
                        </button>
                      )}
                    </td>

                    <td data-label="Situação" className="md:overflow-hidden">
                      {/* Situação e prazo lado a lado (quebram só se não couberem), sem empilhar */}
                      <span className="flex flex-wrap items-center gap-1">
                        <span className={`selo ${statusInfo.cls}`}>{statusInfo.label}</span>
                        <SeloSla tkt={tkt} />
                        {/* 22/12: quem abriu respondeu por último — a T.I. vê na fila sem abrir */}
                        {solicitanteRespondeu(tkt) && (
                          <span className="selo selo-info" title="A última mensagem da conversa é de quem abriu">
                            Respondeu
                          </span>
                        )}
                      </span>
                    </td>

                    <td data-label="Prioridade" className="md:overflow-hidden">
                      <span className={priorityInfo.cls}>{priorityInfo.label}</span>
                    </td>

                    <td data-label="Técnico T.I." className="hidden truncate 2xl:table-cell text-slate-600">
                      {tkt.tecnicoResponsavelNome || <span className="text-slate-500 italic">Pendente</span>}
                    </td>

                    <td data-label="Abertura" className="whitespace-nowrap text-slate-500 md:overflow-hidden">
                      {formatDate(tkt.dataCriacao)}
                    </td>

                    <td data-label="Ações" className="col-acoes">
                      <span className="acoes-linha">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedTicketIdForDetail(tkt.id);
                          }}
                          aria-label={`Abrir o chamado ${tkt.codigo}`}
                          className="btn btn-sm btn-secundario"
                        >
                          Abrir
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={8}>
                  <Vazio
                    titulo="Nenhum chamado encontrado"
                    acao={
                      <>
                        <button type="button" onClick={() => { setSearchTerm(''); setStatusFilter('todos'); setPriorityFilter('todos'); setOrigemFiltro('todos'); }} className="btn btn-sm btn-secundario">
                          Limpar filtros
                        </button>
                        <button type="button" onClick={onOpenNewTicketModal} className="btn btn-sm btn-primario">
                          Novo chamado
                        </button>
                      </>
                    }
                  >
                    {!searchTerm.trim() && statusFilter === 'todos' && priorityFilter === 'todos' && origemFiltro === 'todos'
                      ? 'Nenhum chamado ainda.'
                      : 'Nenhum chamado com os filtros selecionados.'}
                  </Vazio>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
};