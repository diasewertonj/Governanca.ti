/**
 * Início (08/12, modelo Mix A+B escolhido pelo dono): 4 indicadores no topo, uma faixa discreta
 * com os números do inventário e, lado a lado e sempre da mesma altura (rolam por dentro), a
 * Agenda de prazos (o único "precisa de atenção", em abas Agora / Esta semana / Próximas) e a
 * Fila de hoje. No fim, recolhidas, as médias do atendimento. Sem lista repetida.
 */
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { formatDate, isoLocal, plural, rotuloStatus } from '../../utils/formatters.ts';
import { esperaPorMim } from '../../utils/compras.ts';
import { comAba } from '../../utils/navegacao.ts';
import { useCompras } from '../../context/ComprasContext.tsx';
import { garantiaVencendo } from '../../utils/contratos.ts';
import { totalLembretesParaHoje } from '../../utils/lembretes.ts';
import { licencaAtiva } from '../../utils/licencas.ts';
import { ROTULO_ESCOPO_CHAMADOS } from '../../utils/sla.ts';
import { chamadoDeSuporteEmAberto } from '../../utils/atendimento.ts';
import { ROTULO_CONTAGEM_EQUIPAMENTOS, contagemEquipamentos } from '../../utils/usoGeral.ts';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { termosAguardandoAssinatura } from '../../utils/termos.ts';
import { IndicadoresAtendimento } from './IndicadoresAtendimento.tsx';
import { ConfiguracaoInicial } from './ConfiguracaoInicial.tsx';
import { useAgendaInicio, type ItemAgenda, type QuandoAgir, type TipoAgenda } from './agendaInicio.ts';
import { Vazio } from '../ui/Tela.tsx';
import { CartoesMonitoramento } from '../monitoramento/CartoesMonitoramento.tsx';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Boxes,
  CalendarX,
  CheckCircle2,
  ChevronRight,
  FileSignature,
  FileText,
  FileWarning,
  KeyRound,
  Laptop,
  LifeBuoy,
  ListChecks,
  MonitorSpeaker,
  PackageMinus,
  Plus,
  ShieldAlert,
  ShoppingCart,
  UserCheck,
  UserMinus,
  UserX,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

interface DashboardViewProps {
  onNavigate: (view: string) => void;
  /** Abre a janela de novo chamado */
  onAbrirChamado?: () => void;
}

const SELO_STATUS: Record<string, string> = {
  aberto: 'selo-info',
  em_andamento: 'selo-atencao',
  aguardando_terceiro: 'selo-atencao',
  cancelado: 'selo-neutro',
};

interface Indicador {
  rotulo: string;
  valor: string;
  detalhe: string;
  cor: string;
  icone: LucideIcon;
  vista: string;
}

/** Ícone pequeno de cada assunto da agenda (sem bolha: visual médio) */
const ICONE_AGENDA: Record<TipoAgenda, LucideIcon> = {
  processo_prazo: ArrowLeftRight,
  passo_agendado: ListChecks,
  desligado_com_recurso: UserMinus,
  termo_contestado: FileWarning,
  termo_desatualizado: FileSignature,
  cancelamento: CalendarX,
  contrato: FileText,
  licenca: KeyRound,
  sem_contrato: KeyRound,
  garantia: ShieldAlert,
  garantia_vencida: ShieldAlert,
  pedido_compra: ShoppingCart,
  orcamento: Wallet,
  lembrete: Bell,
  fatura: FileText,
  estoque: PackageMinus,
};

const ABAS_AGENDA: { id: QuandoAgir; rotulo: string; vazio: string }[] = [
  { id: 'agora', rotulo: 'Agora', vazio: 'Nada atrasado ou para hoje.' },
  { id: 'semana', rotulo: 'Esta semana', vazio: 'Nenhum prazo nos próximos 7 dias.' },
  { id: 'proximas', rotulo: 'Próximas', vazio: 'Nenhum prazo entre 8 e 30 dias.' },
];

/** Quando: "Atrasado 3 d", "Hoje", "Sem data" ou a data */
const quandoTexto = (i: ItemAgenda) =>
  i.dias === undefined ? 'Sem data' : i.dias < 0 ? `Atrasado ${-i.dias} d` : i.dias === 0 ? 'Hoje' : i.dias === 1 ? 'Amanhã' : `Em ${i.dias} dias`;

/** As duas listas lado a lado têm sempre a mesma altura e rolam por dentro */
const ALTURA_LISTAS = 'h-[24rem]';

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate, onAbrirChamado }) => {
  const { assets, tickets, licenses, contratos, setSelectedTicketIdForDetail, currentRole, terms, employees, abrirFicha, currentUser, lembretes, processoItens, setSelectedTermForPrint } = useApp();
  const { pedidos } = useCompras();
  const { estoque } = useRecursos();
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const agenda = useAgendaInicio();

  // Fonte única de "chamado em aberto" (atendimento): mesmo número da lista,
  // do menu e do cartão do hub — só suporte, sem recorte de período
  const abertos = tickets.filter(chamadoDeSuporteEmAberto);
  const urgentes = abertos.filter((t) => t.prioridade === 'critica');

  // Agenda em abas: abre na primeira que tem algo
  const porAba = (q: QuandoAgir) => agenda.filter((i) => i.quando === q);
  const [abaEscolhida, setAbaEscolhida] = useState<QuandoAgir | null>(null);
  const abaAgenda = abaEscolhida || ABAS_AGENDA.find((a) => porAba(a.id).length > 0)?.id || 'agora';
  const itensAba = porAba(abaAgenda);
  const atrasados = agenda.filter((i) => i.tom === 'problema').length;

  const abrir = (i: ItemAgenda) => {
    const a = i.alvo;
    if (a.tipo === 'processo') setSelectedTicketIdForDetail(a.id);
    else if (a.tipo === 'pessoa') abrirFicha({ tipo: 'colaborador', id: a.id });
    else if (a.tipo === 'ativo') abrirFicha({ tipo: 'ativo', id: a.id });
    else if (a.tipo === 'licenca') abrirFicha({ tipo: 'software', id: a.id });
    else if (a.tipo === 'contrato') abrirFicha({ tipo: 'contrato', id: a.id });
    else if (a.tipo === 'pedido') abrirFicha({ tipo: 'pedido', id: a.id });
    else if (a.tipo === 'linha') onNavigate('linhas');
    else if (a.tipo === 'orcamento') onNavigate(comAba('visao-financeira', 'planejamento'));
    else if (a.tipo === 'lembretes') onNavigate('lembretes');
    else onNavigate('assets');
  };

  // Inventário (visual médio): números neutros, cada um leva à tela do assunto.
  // Contagem única (contagemEquipamentos): vigentes = sem baixados e sem software.
  const naoDescartados = assets.filter((a) => a.status !== 'descartado');
  const contagem = contagemEquipamentos(assets);
  // Mesma regra da Agenda: garantia vencendo só de equipamento em uso (utils/contratos.ts)
  const qtdGarantiaVencendo = naoDescartados.filter((a) => garantiaVencendo(a, contratos)).length;
  const estoqueBaixo = estoque.filter((i) => i.ativo && i.minimo > 0 && i.quantidade <= i.minimo).length;
  const ativas = licenses.filter(licencaAtiva);
  const assentosLivres = ativas.reduce((s, l) => s + Math.max(l.assentosTotais - l.assentosAlocados, 0), 0);
  // Contexto do Início: todos os termos aguardando assinatura (colaborador ou T.I.), não só os meus
  const termosPendentes = termosAguardandoAssinatura(terms, employees);
  const termosAguardando = termosPendentes.length;
  const inventario: { rotulo: string; valor: string; icone: LucideIcon; vista: string; tom?: 'atencao'; oculto?: boolean; dica?: string; aoClicar?: () => void }[] = [
    { rotulo: ROTULO_CONTAGEM_EQUIPAMENTOS.emUso.toLowerCase(), valor: `${contagem.emUso}/${contagem.vigentes}`, icone: Laptop, vista: 'assets', dica: ROTULO_CONTAGEM_EQUIPAMENTOS.vigentes },
    { rotulo: ROTULO_CONTAGEM_EQUIPAMENTOS.disponiveis.toLowerCase(), valor: String(contagem.disponiveis), icone: Boxes, vista: 'assets' },
    { rotulo: ROTULO_CONTAGEM_EQUIPAMENTOS.usoGeral.toLowerCase(), valor: String(contagem.usoGeral), icone: MonitorSpeaker, vista: 'assets', oculto: !contagem.usoGeral },
    { rotulo: ROTULO_CONTAGEM_EQUIPAMENTOS.emManutencao.toLowerCase(), valor: String(contagem.emManutencao), icone: Wrench, vista: 'assets', oculto: !contagem.emManutencao },
    { rotulo: 'garantia vencendo em uso', valor: String(qtdGarantiaVencendo), icone: ShieldAlert, vista: 'assets', tom: 'atencao', oculto: !qtdGarantiaVencendo, dica: 'Equipamentos em uso com garantia vencendo nos próximos 30 dias (mesma regra da Agenda de prazos)' },
    { rotulo: 'estoque abaixo do mínimo', valor: String(estoqueBaixo), icone: PackageMinus, vista: 'assets', tom: 'atencao', oculto: !estoqueBaixo },
    { rotulo: assentosLivres === 1 ? 'assento livre' : 'assentos livres', valor: String(assentosLivres), icone: KeyRound, vista: 'softwares' },
    { rotulo: termosAguardando === 1 ? 'termo aguardando assinatura' : 'termos aguardando assinatura', valor: String(termosAguardando), icone: FileSignature, vista: 'collaborators', tom: 'atencao', oculto: !termosAguardando, dica: 'Abre o termo pendente mais recente (termos abertos de colaboradores ativos; contestados não contam)',
      // 17/12: o aviso abre o documento do termo, não a lista de Colaboradores
      aoClicar: () => { const t = [...termosPendentes].sort((a, b) => (b.dataEmissao || '').localeCompare(a.dataEmissao || ''))[0]; if (t) setSelectedTermForPrint(t); } },
  ];

  // Indicadores do topo: o que pede ação de quem abriu o sistema
  const hojeIso = isoLocal(new Date());
  const semResponsavel = abertos.filter((t) => !t.tecnicoResponsavelId);
  const comigo = abertos.filter((t) => currentUser && t.tecnicoResponsavelId === currentUser.id);
  const pedidosParaMim = pedidos.filter((p) => esperaPorMim(p, currentRole, currentUser?.id));
  const veContas = currentRole === 'ti_admin' || currentRole === 'compras';
  const processosAbertos = tickets.filter((t) => t.tipo !== 'suporte' && (t.status === 'aberto' || t.status === 'em_andamento' || t.status === 'aguardando_terceiro'));
  // Um total só de lembretes em todo lugar: para hoje (vencidos ou vencendo hoje)
  const lembretesHoje = totalLembretesParaHoje(lembretes, hojeIso, processoItens);

  const indicadores: Indicador[] = [
    ...(isTI
      ? [
          { rotulo: 'Sem responsável', valor: String(semResponsavel.length), detalhe: `chamados para assumir · ${ROTULO_ESCOPO_CHAMADOS.empresa_ativa}`, cor: semResponsavel.length ? '#dc2626' : '#64748b', icone: UserX, vista: 'servicedesk' },
          { rotulo: 'Comigo', valor: String(comigo.length), detalhe: `chamados que eu atendo · ${ROTULO_ESCOPO_CHAMADOS.empresa_ativa}`, cor: '#2563eb', icone: UserCheck, vista: 'servicedesk' },
          // Lembretes têm cartão próprio (não embutidos no Comigo), com o total único "para hoje"
          { rotulo: 'Lembretes para hoje', valor: String(lembretesHoje), detalhe: 'vencidos ou vencendo hoje', cor: lembretesHoje ? '#d97706' : '#64748b', icone: Bell, vista: 'lembretes' },
        ]
      : [
          {
            rotulo: 'Chamados em aberto',
            valor: String(abertos.length),
            detalhe: `${urgentes.length ? plural(urgentes.length, 'crítico') : 'nenhum crítico'} · ${ROTULO_ESCOPO_CHAMADOS.empresa_ativa}`,
            cor: urgentes.length ? '#dc2626' : '#0891b2',
            icone: LifeBuoy,
            vista: 'servicedesk',
          },
        ]),
    // Pedidos: o número fica no badge do menu e na Agenda; aqui é só atalho, sem contagem nova
    ...(pedidosParaMim.length || veContas || isTI
      ? [{ rotulo: 'Pedidos de compra', valor: String(pedidosParaMim.length), detalhe: pedidosParaMim.length ? 'esperando você: cotar, aprovar, comprar ou receber' : 'nenhum esperando você', cor: '#7c3aed', icone: ShoppingCart, vista: comAba('pedidos_compra', 'meus') }]
      : []),
    { rotulo: 'Admissões e desligamentos', valor: String(processosAbertos.length), detalhe: 'em andamento', cor: '#db2777', icone: ArrowLeftRight, vista: 'rh_processes' },
  ];

  // Fila de hoje: críticos, depois sem responsável, depois os mais antigos
  const peso = (t: (typeof tickets)[number]) => (t.prioridade === 'critica' ? 0 : !t.tecnicoResponsavelId ? 1 : 2);
  const fila = [...abertos].sort((a, b) => peso(a) - peso(b) || new Date(a.dataCriacao).getTime() - new Date(b.dataCriacao).getTime()).slice(0, 12);

  return (
    <div className="space-y-4">
      {/* 07/12: sem a barra de título; a data fica no topo do sistema */}

      {/* Indicadores compactos: cada um leva à tela do assunto */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-5">
        {indicadores.map((k) => (
          <button key={k.rotulo} type="button" onClick={() => onNavigate(k.vista)} className="cartao flex min-w-0 items-center gap-2.5 p-2.5 text-left transition hover:border-blue-300 hover:shadow-md sm:p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white sm:h-9 sm:w-9" style={{ background: k.cor }} aria-hidden="true">
              <k.icone className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
            </span>
            <span className="min-w-0">
              <span className="block texto-aux leading-tight">{k.rotulo}</span>
              <span className="block break-words text-base font-semibold leading-tight sm:text-lg" style={{ color: 'var(--cor-texto-forte)' }}>{k.valor}</span>
              <span className="hidden break-words texto-aux leading-snug sm:block">{k.detalhe}</span>
            </span>
          </button>
        ))}
      </div>

      {/* 14/12: monitoramento (só com conector ou na demonstração); cada cartão abre a lista filtrada */}
      {isTI && <CartoesMonitoramento onNavigate={onNavigate} />}

      {/* Inventário em visual médio: números neutros e clicáveis, só os que importam */}
      {isTI && (
        <nav aria-label="Resumo do inventário" className="cartao flex flex-wrap items-center gap-x-1 gap-y-1 px-2 py-1.5">
          <span className="texto-aux px-2 font-semibold">Inventário</span>
          {inventario
            .filter((c) => !c.oculto)
            .map((c) => (
              <button
                key={c.rotulo}
                type="button"
                title={c.dica}
                onClick={() => (c.aoClicar ? c.aoClicar() : onNavigate(c.vista))}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <c.icone className={`ico-sm ${c.tom ? 'text-amber-600' : 'text-slate-400'}`} aria-hidden="true" />
                <span className="num font-semibold text-slate-900">{c.valor}</span>
                <span>{c.rotulo}</span>
              </button>
            ))}
        </nav>
      )}

      {/* Seção 64: o que falta da configuração inicial (some quando tudo feito) */}
      <ConfiguracaoInicial onNavigate={onNavigate} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Agenda de prazos: o único "precisa de atenção"; cada linha abre o item */}
        <section className={`cartao flex min-w-0 flex-col ${ALTURA_LISTAS}`} aria-labelledby="inicio-agenda">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 pt-3">
            <h2 id="inicio-agenda" className="secao-titulo pb-3">
              Agenda de prazos
            </h2>
            <div role="tablist" aria-label="Quando agir" className="flex gap-1">
              {ABAS_AGENDA.map((a) => {
                const n = porAba(a.id).length;
                const ativa = abaAgenda === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    role="tab"
                    aria-selected={ativa}
                    onClick={() => setAbaEscolhida(a.id)}
                    className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-2.5 pb-2.5 pt-1 text-sm transition ${
                      ativa ? 'border-blue-600 font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {a.rotulo}
                    {n > 0 && <span className={`contador ${a.id === 'agora' ? (atrasados ? 'contador-alerta' : 'contador-atencao') : ''}`}>{n}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          {itensAba.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-4">
              <Vazio icone={<CheckCircle2 className="ico-lg text-emerald-600" />} titulo="Tudo em dia">
                {ABAS_AGENDA.find((a) => a.id === abaAgenda)?.vazio}
              </Vazio>
            </div>
          ) : (
            <ul role="tabpanel" className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
              {itensAba.map((i) => {
                const Icone = ICONE_AGENDA[i.tipo];
                return (
                  <li key={i.id}>
                    <button type="button" onClick={() => abrir(i)} title={i.rotulo} className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50">
                      <span
                        className={`w-20 shrink-0 text-xs font-semibold ${i.tom === 'problema' ? 'text-red-600' : i.tom === 'atencao' ? 'text-amber-600' : 'text-slate-500'}`}
                      >
                        {quandoTexto(i)}
                      </span>
                      <Icone className="ico shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-semibold text-slate-900">{i.titulo}</span>
                        <span className="texto-aux block break-words">
                          {i.rotulo}
                          {i.detalhe ? ` · ${i.detalhe}` : ''}
                        </span>
                      </span>
                      <ChevronRight className="ico-sm shrink-0 text-slate-400 group-hover:text-blue-700" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Fila de hoje: mesma altura da agenda, rola por dentro */}
        <section className={`cartao flex min-w-0 flex-col ${ALTURA_LISTAS}`} aria-labelledby="inicio-recentes">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <h2 id="inicio-recentes" className="secao-titulo">
              Fila de hoje
            </h2>
            <button type="button" onClick={() => onNavigate('servicedesk')} className="btn btn-sm btn-discreto">
              Ver todos <ArrowRight aria-hidden="true" />
            </button>
          </div>
          {fila.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-4">
              <Vazio
                titulo="Nenhum chamado em aberto"
                acao={
                  onAbrirChamado && (
                    <button type="button" onClick={onAbrirChamado} className="btn btn-sm btn-primario">
                      <Plus aria-hidden="true" /> Abrir chamado
                    </button>
                  )
                }
              />
            </div>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
              {fila.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setSelectedTicketIdForDetail(t.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50">
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-semibold text-slate-900">{t.titulo}</span>
                      <span className="texto-aux block break-words">
                        <span className="font-mono">{t.codigo}</span> · {t.solicitanteNome} · aberto em <span className="num">{formatDate(t.dataCriacao)}</span>{t.tecnicoResponsavelNome ? ` · ${t.tecnicoResponsavelNome}` : ''}
                      </span>
                    </span>
                    <span className={`selo ${t.prioridade === 'critica' ? 'selo-problema' : !t.tecnicoResponsavelId ? 'selo-atencao' : SELO_STATUS[t.status] || 'selo-ok'}`}>
                      {t.prioridade === 'critica' ? 'Crítico' : !t.tecnicoResponsavelId ? 'Sem responsável' : rotuloStatus(t.status)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Médias e rankings abrem sob demanda (não repetem o topo) */}
      {isTI && (
        <details className="cartao group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
            <span className="secao-titulo">Atendimento · médias e rankings</span>
            <ChevronRight className="ico-sm transition group-open:rotate-90" aria-hidden="true" />
          </summary>
          <div className="border-t border-slate-200 p-1">
            <IndicadoresAtendimento />
          </div>
        </details>
      )}
    </div>
  );
};
