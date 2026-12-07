/**
 * Seção 19 — Início como painel: indicadores no topo, "Precisa de atenção" com
 * semáforo (só o que pede ação; o que está zerado não aparece), atalhos e, para a
 * T.I., os números do atendimento. Embaixo, os vencimentos e prazos em detalhe.
 */
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { formatDate, isoLocal, rotuloStatus } from '../../utils/formatters.ts';
import { esperaPorMim, proximoPasso } from '../../utils/compras.ts';
import { comAba } from '../../utils/navegacao.ts';
import { useCompras } from '../../context/ComprasContext.tsx';
import { DIAS_ALERTA_CONTRATO, garantiaEfetiva, situacaoContrato } from '../../utils/contratos.ts';
import { DIAS_ALERTA_FATURA, resumoFaturasAPagar } from '../../utils/faturas.ts';
import { listarVencimentos } from '../../utils/financeiro.ts';
import { licencaAtiva } from '../../utils/licencas.ts';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { VencimentosView } from '../financeiro/FinanceiroViews.tsx';
import { entregaDeDesligado, termoAberto, termoContestadoAberto } from '../../utils/termos.ts';
import { IndicadoresAtendimento } from './IndicadoresAtendimento.tsx';
import { CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { ArrowLeftRight, ArrowRight, Bell, CheckCircle2, ChevronRight, FileSignature, Laptop, LifeBuoy, Plus, ShoppingCart, UserCheck, UserX, type LucideIcon } from 'lucide-react';

interface DashboardViewProps {
  onNavigate: (view: string) => void;
  /** Abre a janela de novo chamado */
  onAbrirChamado?: () => void;
}

type Tom = 'problema' | 'atencao' | 'info';
interface Atencao {
  id: string;
  tom: Tom;
  texto: string;
  detalhe?: string;
  acao: string;
  onClick: () => void;
  /** Seção 19: cada item citado abre direto a ficha dele */
  itens?: { id: string; rotulo: string; abrir: () => void }[];
}

const ORDEM_TOM: Record<Tom, number> = { problema: 0, atencao: 1, info: 2 };
const ROTULO_TOM: Record<Tom, string> = { problema: 'Urgente', atencao: 'Atenção', info: 'Para acompanhar' };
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

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate, onAbrirChamado }) => {
  const { assets, tickets, employees, licenses, contratos, faturas, setSelectedTicketIdForDetail, currentRole, terms, abrirFicha, currentUser, lembretes, processoItens } = useApp();
  const { pedidos } = useCompras();
  const { linhas, estoque } = useRecursos();
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';

  // Contestado fica à parte: quem deve a próxima ação é a T.I., não o colaborador
  const termosContestados = terms.filter((t) => termoAberto(t) && termoContestadoAberto(t) && !entregaDeDesligado(t, employees));
  const termosAguardando = terms.filter((t) => termoAberto(t) && !termoContestadoAberto(t) && !entregaDeDesligado(t, employees));
  // 07/12: os de uso geral (sala, rack, recepção) contam à parte: não são "em uso" por pessoas nem estoque
  const totalAssets = assets.filter((a) => a.status !== 'descartado' && !a.usoGeral).length;
  const assetsInUse = assets.filter((a) => a.status === 'em_uso' && !a.usoGeral).length;
  const assetsAvailable = assets.filter((a) => a.status === 'disponivel' && !a.usoGeral).length;
  const assetsUsoGeral = assets.filter((a) => a.status !== 'descartado' && a.usoGeral).length;
  // Mesma regra do contador do menu: só suporte (processos têm tela própria), incluindo "aguardando"
  const emAbertoSuporte = (t: (typeof tickets)[number]) =>
    t.tipo === 'suporte' && (t.status === 'aberto' || t.status === 'em_andamento' || t.status === 'aguardando_terceiro');
  const abertos = tickets.filter(emAbertoSuporte);
  const urgentes = abertos.filter((t) => t.prioridade === 'critica');

  // Garantias efetivas (fábrica ou contrato de suporte/garantia estendida)
  const garantias = assets.filter((a) => a.status !== 'descartado').map((a) => ({ asset: a, w: garantiaEfetiva(a, contratos) }));
  const garantiasVencendo = garantias.filter((g) => g.w.status === 'expirando').sort((x, y) => x.w.diasRestantes - y.w.diasRestantes);
  const vencidasEmUso = garantias.filter((g) => g.w.status === 'expirada' && g.asset.status === 'em_uso');

  const contratosVencendo = contratos.filter((c) => situacaoContrato(c).situacao === 'vencendo');
  // Faturas só para quem tem a tela de contas (admin e Compras); o suporte não vê o financeiro
  const veContas = currentRole === 'ti_admin' || currentRole === 'compras';
  const faturasAPagar = veContas ? resumoFaturasAPagar(faturas) : { vencidas: 0, vencemEmBreve: 0 };
  // Seção 6: renovações/prazos de cancelamento em 30 dias (detalhe em Vencimentos e prazos, abaixo)
  const renovacoes30 = listarVencimentos(
    { ativos: assets, contratos, licencas: licenses, faturas, estoque, linhas, pessoas: employees },
    30
  ).filter((v) => v.tipo === 'contrato' || v.tipo === 'licenca' || v.tipo === 'cancelamento' || v.tipo === 'sem_contrato').length;
  const emManutencao = assets.filter((a) => a.status === 'manutencao').length;
  // Admissão/desligamento com a data chegando (ou vencida) e checklist incompleto
  const prazosProcesso = listarVencimentos(
    { ativos: [], contratos: [], licencas: [], faturas: [], estoque: [], linhas: [], pessoas: employees, processoItens, chamados: tickets },
    30
  ).filter((v) => v.tipo === 'processo_prazo');
  // Seção 27: só softwares ativos contam (como em Softwares e no Painel executivo)
  const ativas = licenses.filter(licencaAtiva);
  const assentosUsados = ativas.reduce((s, l) => s + l.assentosAlocados, 0);
  const assentosTotais = ativas.reduce((s, l) => s + l.assentosTotais, 0);

  const [verVenc, setVerVenc] = useState(false);
  const verVencimentos = () => {
    setVerVenc(true);
    setTimeout(() => document.getElementById('vencimentos-prazos')?.scrollIntoView({ behavior: 'smooth' }), 50);
  };
  const nomeDe = (id: string) => employees.find((e) => e.id === id)?.nome || 'Pessoa';

  // Precisa de atenção: só o que pede ação, do mais urgente para o menos
  const atencao: Atencao[] = [];
  if (faturasAPagar.vencidas > 0)
    atencao.push({ id: 'faturas-vencidas', tom: 'problema', texto: plural(faturasAPagar.vencidas, 'fatura vencida', 'faturas vencidas'), acao: 'Ver contas', onClick: () => onNavigate('financeiro') });
  if (urgentes.length > 0)
    atencao.push({
      id: 'urgentes',
      tom: 'problema',
      texto: plural(urgentes.length, 'chamado com prioridade crítica', 'chamados com prioridade crítica'),
      itens: urgentes.map((t) => ({ id: t.id, rotulo: t.codigo, abrir: () => setSelectedTicketIdForDetail(t.id) })),
      acao: 'Ver chamados',
      onClick: () => onNavigate('servicedesk'),
    });
  if (vencidasEmUso.length > 0)
    atencao.push({
      id: 'garantias-vencidas',
      tom: 'problema',
      texto: plural(vencidasEmUso.length, 'equipamento em uso com garantia vencida', 'equipamentos em uso com garantia vencida'),
      itens: vencidasEmUso.map((g) => ({ id: g.asset.id, rotulo: g.asset.tag, abrir: () => abrirFicha({ tipo: 'ativo', id: g.asset.id }) })),
      acao: 'Ver equipamentos',
      onClick: () => onNavigate('assets'),
    });
  if (isTI && prazosProcesso.length > 0)
    atencao.push({
      id: 'prazos-processo',
      tom: prazosProcesso.some((v) => (v.dias ?? 0) < 0) ? 'problema' : 'atencao',
      texto: plural(prazosProcesso.length, 'admissão ou desligamento com a data chegando e checklist incompleto', 'admissões e desligamentos com a data chegando e checklist incompleto'),
      itens: prazosProcesso.map((v) => ({ id: v.id, rotulo: `${v.titulo} (${v.detalhe})`, abrir: () => setSelectedTicketIdForDetail(v.alvo.id) })),
      acao: 'Ver processos',
      onClick: () => onNavigate('rh_processes'),
    });
  if (faturasAPagar.vencemEmBreve > 0)
    atencao.push({
      id: 'faturas-breve',
      tom: 'atencao',
      texto: `${plural(faturasAPagar.vencemEmBreve, 'fatura vence', 'faturas vencem')} em ${DIAS_ALERTA_FATURA} dias`,
      acao: 'Ver contas',
      onClick: () => onNavigate('financeiro'),
    });
  if (garantiasVencendo.length > 0)
    atencao.push({
      id: 'garantias-breve',
      tom: 'atencao',
      texto: `${plural(garantiasVencendo.length, 'garantia vence', 'garantias vencem')} em 30 dias`,
      itens: garantiasVencendo.map((g) => ({ id: g.asset.id, rotulo: `${g.asset.tag} (${formatDate(g.w.fim)})`, abrir: () => abrirFicha({ tipo: 'ativo', id: g.asset.id }) })),
      acao: 'Ver equipamentos',
      onClick: () => onNavigate('assets'),
    });
  if (termosAguardando.length > 0)
    atencao.push({
      id: 'termos',
      tom: 'atencao',
      texto: plural(termosAguardando.length, 'termo aguardando assinatura', 'termos aguardando assinatura'),
      itens: termosAguardando.map((t) => ({ id: t.id, rotulo: nomeDe(t.colaboradorId), abrir: () => abrirFicha({ tipo: 'colaborador', id: t.colaboradorId }) })),
      // Termos ficam na ficha de cada pessoa (os nomes acima abrem a ficha)
      acao: 'Ver pessoas',
      onClick: () => onNavigate('collaborators'),
    });
  if (termosContestados.length > 0)
    atencao.push({
      id: 'termos-contestados',
      tom: 'atencao',
      texto: plural(termosContestados.length, 'termo contestado — aguardando a T.I.', 'termos contestados — aguardando a T.I.'),
      itens: termosContestados.map((t) => ({ id: t.id, rotulo: nomeDe(t.colaboradorId), abrir: () => abrirFicha({ tipo: 'colaborador', id: t.colaboradorId }) })),
      // A resposta é feita na ficha da pessoa (aba Termos): com um só, abre direto
      acao: 'Responder',
      onClick: () =>
        termosContestados.length === 1 ? abrirFicha({ tipo: 'colaborador', id: termosContestados[0].colaboradorId }) : onNavigate('collaborators'),
    });
  if (contratosVencendo.length > 0)
    atencao.push({
      id: 'contratos',
      tom: 'info',
      texto: `${plural(contratosVencendo.length, 'contrato vence', 'contratos vencem')} em ${DIAS_ALERTA_CONTRATO} dias`,
      acao: 'Ver contratos',
      onClick: () => onNavigate('contratos'),
    });
  if (renovacoes30 > 0)
    atencao.push({ id: 'renovacoes', tom: 'info', texto: `${plural(renovacoes30, 'renovação ou prazo de cancelamento', 'renovações e prazos de cancelamento')} em 30 dias`, acao: 'Ver prazos', onClick: verVencimentos });
  if (emManutencao > 0)
    atencao.push({ id: 'manutencao', tom: 'info', texto: plural(emManutencao, 'equipamento em manutenção', 'equipamentos em manutenção'), acao: 'Ver equipamentos', onClick: () => onNavigate('assets') });
  // Revisão 04/12: pedidos de compra que esperam uma ação desta pessoa
  const pedidosEsperando = pedidos.filter((p) => esperaPorMim(p, currentRole, currentUser?.id));
  if (pedidosEsperando.length > 0)
    atencao.push({
      id: 'pedidos',
      tom: 'atencao',
      texto: plural(pedidosEsperando.length, 'pedido de compra esperando por você', 'pedidos de compra esperando por você'),
      itens: pedidosEsperando.map((p) => ({ id: p.id, rotulo: `${p.codigo} (${proximoPasso(p)})`, abrir: () => abrirFicha({ tipo: 'pedido', id: p.id }) })),
      acao: 'Ver pedidos',
      onClick: () => onNavigate(comAba('pedidos_compra', 'meus')),
    });
  atencao.sort((a, b) => ORDEM_TOM[a.tom] - ORDEM_TOM[b.tom]);
  const urgentesAtencao = atencao.filter((a) => a.tom === 'problema').length;

  // Seção 49 · Meu dia: no topo, o que pede ação de quem abriu o sistema; depois, a situação geral
  const hojeIso = isoLocal(new Date());
  const semResponsavel = abertos.filter((t) => !t.tecnicoResponsavelId);
  const comigo = abertos.filter((t) => currentUser && t.tecnicoResponsavelId === currentUser.id);
  const lembretesHoje = lembretes.filter((l) => l.status === 'aberto' && l.venceEm <= hojeIso);
  const pedidosParaMim = pedidos.filter((p) => esperaPorMim(p, currentRole, currentUser?.id));
  const processosAbertos = tickets.filter((t) => t.tipo !== 'suporte' && (t.status === 'aberto' || t.status === 'em_andamento' || t.status === 'aguardando_terceiro'));

  const indicadores: Indicador[] = [
    ...(isTI
      ? [
          { rotulo: 'Sem responsável', valor: String(semResponsavel.length), detalhe: 'chamados para assumir', cor: semResponsavel.length ? '#dc2626' : '#64748b', icone: UserX, vista: 'servicedesk' },
          { rotulo: 'Comigo', valor: String(comigo.length), detalhe: 'chamados que eu atendo', cor: '#2563eb', icone: UserCheck, vista: 'servicedesk' },
          { rotulo: 'Lembretes de hoje', valor: String(lembretesHoje.length), detalhe: 'vencem hoje ou atrasados', cor: lembretesHoje.length ? '#d97706' : '#64748b', icone: Bell, vista: 'lembretes' },
        ]
      : []),
    ...(pedidosParaMim.length || veContas
      ? [{ rotulo: 'Pedidos para mim', valor: String(pedidosParaMim.length), detalhe: 'cotar, aprovar, comprar ou receber', cor: '#7c3aed', icone: ShoppingCart, vista: comAba('pedidos_compra', 'meus') }]
      : []),
    {
      rotulo: 'Chamados em aberto',
      valor: String(abertos.length),
      detalhe: urgentes.length ? plural(urgentes.length, 'crítico', 'críticos') : 'nenhum crítico',
      cor: urgentes.length ? '#dc2626' : '#0891b2',
      icone: LifeBuoy,
      vista: 'servicedesk',
    },
    { rotulo: 'Admissões e desligamentos', valor: String(processosAbertos.length), detalhe: 'em andamento', cor: '#db2777', icone: ArrowLeftRight, vista: 'rh_processes' },
    {
      rotulo: 'Termos a assinar',
      valor: String(termosAguardando.length),
      detalhe: termosContestados.length ? `${termosContestados.length} contestado(s)` : termosAguardando.length ? 'aguardando o colaborador' : 'tudo assinado',
      cor: termosAguardando.length || termosContestados.length ? '#d97706' : '#64748b',
      icone: FileSignature,
      vista: 'collaborators',
    },
    { rotulo: 'Equipamentos em uso', valor: `${assetsInUse}/${totalAssets}`, detalhe: `${assetsAvailable} em estoque${assetsUsoGeral ? ` · ${assetsUsoGeral} de uso geral` : ''} · ${assentosTotais - assentosUsados} assentos livres`, cor: '#ea580c', icone: Laptop, vista: 'assets' },
  ];

  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  // Fila de hoje: críticos, depois sem responsável, depois os mais antigos
  const peso = (t: (typeof tickets)[number]) => (t.prioridade === 'critica' ? 0 : !t.tecnicoResponsavelId ? 1 : 2);
  const fila = [...abertos].sort((a, b) => peso(a) - peso(b) || new Date(a.dataCriacao).getTime() - new Date(b.dataCriacao).getTime()).slice(0, 6);

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Início"
        subtitulo={hoje.charAt(0).toUpperCase() + hoje.slice(1)}
        acoes={
          onAbrirChamado && (
            <button type="button" onClick={onAbrirChamado} className="btn btn-primario">
              <Plus aria-hidden="true" /> Abrir chamado
            </button>
          )
        }
      />

      {/* Indicadores compactos: cada um leva à tela do assunto */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {indicadores.map((k) => (
          <button key={k.rotulo} type="button" onClick={() => onNavigate(k.vista)} className="cartao flex min-w-0 items-center gap-2.5 p-2.5 text-left transition hover:border-blue-300 hover:shadow-md sm:p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white sm:h-9 sm:w-9" style={{ background: k.cor }} aria-hidden="true">
              <k.icone className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
            </span>
            <span className="min-w-0">
              <span className="block texto-aux leading-tight">{k.rotulo}</span>
              <span className="block text-base font-semibold leading-tight sm:text-lg" style={{ color: 'var(--cor-texto-forte)' }}>{k.valor}</span>
              <span className="hidden truncate texto-aux sm:block">{k.detalhe}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">        {/* Precisa de atenção: a linha inteira leva à tela; cada item citado abre a ficha dele */}
        <section className="cartao min-w-0" aria-labelledby="inicio-atencao">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <h2 id="inicio-atencao" className="secao-titulo">
              Precisa de atenção
            </h2>
            {atencao.length > 0 && (
              <span className={`contador ${urgentesAtencao ? 'contador-alerta' : 'contador-atencao'}`} title={`${atencao.length} assunto(s)`}>
                {atencao.length}
              </span>
            )}
          </div>
          {atencao.length === 0 ? (
            <div className="p-4">
              <Vazio icone={<CheckCircle2 className="ico-lg text-emerald-600" />} titulo="Tudo em dia">
                Nenhuma conta vencida, garantia vencendo ou termo pendente.
              </Vazio>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {atencao.map((a) => (
                <li key={a.id} className="group relative flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors hover:bg-slate-50">
                  <span className={`semaforo semaforo-${a.tom} mt-2`} role="img" aria-label={ROTULO_TOM[a.tom]} />
                  <div className="min-w-0 flex-1">
                    {/* Botão que cobre a linha toda (os links dos itens ficam por cima) */}
                    <button type="button" onClick={a.onClick} className="text-left font-semibold text-slate-900 after:absolute after:inset-0 after:content-['']">
                      {a.texto}
                    </button>
                    {a.itens && a.itens.length > 0 ? (
                      <p className="texto-aux relative z-10 flex flex-wrap gap-x-3 gap-y-1">
                        {a.itens.slice(0, 4).map((i) => (
                          <button key={i.id} type="button" onClick={i.abrir} className="link font-normal">
                            {i.rotulo}
                          </button>
                        ))}
                        {a.itens.length > 4 && <span>e mais {a.itens.length - 4}</span>}
                      </p>
                    ) : (
                      a.detalhe && <p className="texto-aux truncate">{a.detalhe}</p>
                    )}
                  </div>
                  <span className="texto-aux inline-flex shrink-0 items-center gap-1 self-center group-hover:text-blue-700">
                    {a.acao}
                    <ChevronRight className="ico-sm" aria-hidden="true" />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Chamados recentes */}
        <section className="cartao min-w-0" aria-labelledby="inicio-recentes">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <h2 id="inicio-recentes" className="secao-titulo">
              Fila de hoje
            </h2>
            <button type="button" onClick={() => onNavigate('servicedesk')} className="btn btn-sm btn-discreto">
              Ver todos <ArrowRight aria-hidden="true" />
            </button>
          </div>
          {fila.length === 0 ? (
            <div className="p-4">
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
            <ul className="divide-y divide-slate-100">
              {fila.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setSelectedTicketIdForDetail(t.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50">
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block break-words font-semibold text-slate-900">{t.titulo}</span>
                      <span className="texto-aux block truncate">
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

      {/* Seção 49: médias e rankings e a lista completa de prazos abrem sob demanda (não repetem o topo) */}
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
      <details id="vencimentos-prazos" className="cartao group scroll-mt-20" open={verVenc} onToggle={(e) => setVerVenc((e.target as HTMLDetailsElement).open)}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="secao-titulo">Todos os vencimentos e prazos</span>
          <ChevronRight className="ico-sm transition group-open:rotate-90" aria-hidden="true" />
        </summary>
        {verVenc && (
          <div className="border-t border-slate-200 p-2">
            <VencimentosView noInicio />
          </div>
        )}
      </details>
    </div>
  );
};
