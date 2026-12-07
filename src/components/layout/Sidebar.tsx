import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { isoLocal } from '../../utils/formatters.ts';
import {
  ArrowLeftRight,
  Bell,
  ChartLine,
  FileBarChart,
  Gauge,
  HandCoins,
  Landmark,
  Target,
  CalendarClock,
  ChevronDown,
  FileSignature,
  GitMerge,
  Rocket,
  BookOpen,
  KeyRound,
  PieChart,
  Phone,
  Wallet,
  Briefcase,
  Building2,
  Globe,
  ClipboardCheck,
  CreditCard,
  ShoppingCart,
  FileText,
  Handshake,
  House,
  Laptop,
  LifeBuoy,
  Settings,
  Ticket,
  Users,
  UserCog,
  X,
  ChevronsLeft,
  ChevronsRight,
  type LucideIcon,
} from 'lucide-react';
import { itemDoMenu, menuDoPapel, type Contador, type Icone } from '../../utils/navegacao.ts';
import { termoAberto, termoContestadoAberto } from '../../utils/termos.ts';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import { useOrcamentoAtual } from '../gestao/useGestao.ts';
import { listarVencimentos } from '../../utils/financeiro.ts';
import { esperaPorMim } from '../../utils/compras.ts';
import { pendenciasTermo } from '../../utils/inventario.ts';

const ICONES: Record<Icone, LucideIcon> = {
  inicio: House,
  chamados: LifeBuoy,
  lembretes: Bell,
  colaboradores: Users,
  admissoes: ArrowLeftRight,
  termos: FileText,
  ativos: Laptop,
  fornecedores: Handshake,
  softwares: KeyRound,
  contratos: FileSignature,
  vencimentos: CalendarClock,
  contas_pagar: Wallet,
  despesas: PieChart,
  conciliar: GitMerge,
  linhas: Phone,
  meus_equipamentos: Briefcase,
  meus_chamados: Ticket,
  configuracoes: Settings,
  implantacao: Rocket,
  materiais: BookOpen,
  compras: ShoppingCart,
  conferencia: ClipboardCheck,
  recebimentos: HandCoins,
  painel: Gauge,
  orcamento: Target,
  projecao: ChartLine,
  patrimonio: Landmark,
  relatorios: FileBarChart,
  empresas: Building2,
  acessos: UserCog,
  plataforma: Globe,
  assinatura: CreditCard,
};

interface SidebarProps {
  currentView: string;
  onNavigate: (view: string) => void;
  /** Seção 51: no computador, o menu recolhido mostra só os ícones */
  recolhido?: boolean;
  /** Setinha no rodapé do menu: recolhe ou mostra (só no computador) */
  onAlternarRecolhido?: () => void;
  /** Fase 7: no celular/tablet o menu é uma gaveta */
  aberto: boolean;
  onFechar: () => void;
}

/**
 * Fase 7: menu único por perfil (utils/navegacao.ts). No computador fica fixo
 * à esquerda; abaixo de 1024px vira gaveta aberta pelo botão do cabeçalho.
 */
export const Sidebar: React.FC<SidebarProps> = ({ currentView, onNavigate, recolhido = false, onAlternarRecolhido, aberto, onFechar }) => {
  const { currentRole, tickets, currentUser, lembretes, terms, assets, contratos, licenses, faturas, employees, processoItens, settings, souAdminDaConta, souPlataforma } = useApp();
  const { estoque, linhas } = useRecursos();
  const { podePedirCompra, ehGestor, pedidos } = useCompras();
  const { alertas: alertasOrcamento } = useOrcamentoAtual();
  // Seção 13: pedidos que esperam uma ação desta pessoa (cotar, aprovar, comprar, receber)
  const pedidosParaMim = useMemo(() => pedidos.filter((p) => esperaPorMim(p, currentRole, currentUser?.id)), [pedidos, currentRole, currentUser?.id]);
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  // Seção 6: o que vence em 30 dias (e pendências sem data), só para a T.I. — os mesmos
  // dados do "Precisa de atenção" (inclui passos agendados e termos desatualizados)
  const qtdVencimentos = useMemo(() => {
    if (!isTI) return 0;
    const termosDesatualizados = pendenciasTermo(employees, { ativos: assets, termos: terms, chamados: tickets, cfg: settings.termoExige });
    return listarVencimentos(
      { ativos: assets, contratos, licencas: licenses, faturas, estoque, linhas, pessoas: employees, processoItens, chamados: tickets, termosDesatualizados, termos: terms, pedidos: pedidosParaMim, alertasOrcamento, papel: currentRole },
      30
    ).length;
  }, [isTI, assets, contratos, licenses, faturas, estoque, linhas, employees, processoItens, tickets, terms, settings.termoExige, pedidosParaMim, alertasOrcamento, currentRole]);

  // Fecha a gaveta com Esc
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aberto, onFechar]);

  const hoje = isoLocal(new Date());
  const emAberto = (s: string) => s === 'aberto' || s === 'em_andamento' || s === 'aguardando_terceiro';
  const contadores: Record<Contador, number> = {
    // A RLS já limita o que cada perfil enxerga (RH: os próprios e os de admissão/desligamento)
    chamados: tickets.filter((t) => t.tipo === 'suporte' && emAberto(t.status)).length,
    processos: tickets.filter((t) => t.tipo !== 'suporte' && emAberto(t.status)).length,
    lembretes: lembretes.filter((l) => l.status === 'aberto' && l.venceEm <= hoje).length,
    meus_chamados: tickets.filter((t) => t.solicitanteId === currentUser?.id && emAberto(t.status)).length,
    // Lote 1: termo cancelado/substituído não conta (mesma regra de "Meus termos")
    termos_para_assinar: terms.filter(
      (t) => t.colaboradorId === currentUser?.id && termoAberto(t) && !t.aceiteColaboradorEm && !termoContestadoAberto(t)
    ).length,
    vencimentos: qtdVencimentos,
    pedidos: pedidosParaMim.length,
  };
  // Seção 19: contadores por classe (neutro, atenção ou alerta)
  const corContador: Record<Contador, string> = {
    chamados: '',
    meus_chamados: '',
    lembretes: 'contador-alerta',
    termos_para_assinar: 'contador-atencao',
    vencimentos: 'contador-atencao',
    pedidos: 'contador-atencao',
    processos: '',
  };
  const dicaContador: Record<Contador, string> = {
    chamados: 'chamados em aberto',
    meus_chamados: 'chamados seus em aberto',
    lembretes: 'lembretes vencidos ou para hoje',
    termos_para_assinar: 'termos para você assinar',
    vencimentos: 'vencimentos nos próximos 30 dias ou pendências',
    pedidos: 'pedidos de compra esperando por você',
    processos: 'admissões e desligamentos em andamento',
  };

  // Grupos recolhidos ficam guardados neste navegador (só conveniência)
  const [recolhidos, setRecolhidos] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("nexus_menu_recolhidos") || "[]");
    } catch {
      return [];
    }
  });
  const alternarGrupo = (titulo: string) =>
    setRecolhidos((prev) => {
      const novo = prev.includes(titulo) ? prev.filter((x) => x !== titulo) : [...prev, titulo];
      try {
        localStorage.setItem("nexus_menu_recolhidos", JSON.stringify(novo));
      } catch {
        /* sem armazenamento: só não lembra */
      }
      return novo;
    });

  // Seção 51: recolhido só vale na tela larga (no celular o menu é gaveta)
  const [largo, setLargo] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 1024px)').matches);
  useEffect(() => {
    const m = window.matchMedia?.('(min-width: 1024px)');
    if (!m) return;
    const mudou = () => setLargo(m.matches);
    m.addEventListener('change', mudou);
    return () => m.removeEventListener('change', mudou);
  }, []);
  const estreito = recolhido && largo;

  const ir = (vista: string) => {
    onNavigate(vista);
    onFechar();
  };

  return (
    <>
      {aberto && <div className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" onClick={onFechar} aria-hidden="true" />}
      <aside
        id="menu-principal"
        aria-label="Menu principal"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] transform transition-transform duration-200 lg:sticky lg:top-16 lg:z-auto lg:h-[calc(100vh-4rem)] ${estreito ? 'lg:w-16' : 'lg:w-60'} lg:max-w-none lg:translate-x-0 ${
          aberto ? 'translate-x-0' : '-translate-x-full'
        } shrink-0 bg-white border-r border-slate-200 flex flex-col overflow-y-auto`}
      >
        <div className="flex items-center justify-between px-4 pt-4 lg:hidden">
          <span className="font-semibold text-slate-900">Menu</span>
          <button type="button" onClick={onFechar} aria-label="Fechar menu" className="btn-icone -mr-2 p-2">
            <X className="ico-lg" />
          </button>
        </div>

        <div className={`flex-1 ${estreito ? 'px-2 py-3' : 'p-3'}`}>
          <nav className={estreito ? 'space-y-2' : 'space-y-2.5'}>
            {menuDoPapel(currentRole, { pedeCompra: podePedirCompra, gestor: ehGestor, adminConta: souAdminDaConta, plataforma: souPlataforma }).map((grupo, gi) => {
              // Grupos recolhíveis: o do item atual fica sempre aberto; recolhido mostra a soma dos contadores
              const temAtual = grupo.itens.some((it) => it.vista === itemDoMenu(currentView));
              const fechado = !estreito && !!grupo.titulo && !temAtual && recolhidos.includes(grupo.titulo);
              const somaGrupo = grupo.itens.reduce((s, it) => s + (it.contador ? contadores[it.contador] : 0), 0);
              return (
              <div key={grupo.titulo || gi} className={estreito && gi > 0 ? 'space-y-0.5 border-t border-slate-100 pt-2' : 'space-y-0.5'}>
                {grupo.titulo && !estreito && (
                  <button
                    type="button"
                    onClick={() => alternarGrupo(grupo.titulo as string)}
                    aria-expanded={!fechado}
                    className="secao-titulo flex w-full items-center gap-1 rounded-md px-3 pt-1 pb-0.5 hover:text-slate-900"
                  >
                    <ChevronDown className={`ico-sm transition-transform ${fechado ? "-rotate-90" : ""}`} aria-hidden="true" />
                    <span className="flex-1 text-left">{grupo.titulo}</span>
                    {fechado && somaGrupo > 0 && <span className="contador normal-case tracking-normal">{somaGrupo}</span>}
                  </button>
                )}
                {!fechado && grupo.itens.map((it) => {
                  const Icon = ICONES[it.icone];
                  const ativo = itemDoMenu(currentView) === it.vista;
                  const n = it.contador ? contadores[it.contador] : 0;
                  return (
                    <button
                      key={it.vista}
                      type="button"
                      onClick={() => ir(it.vista)}
                      aria-current={ativo ? 'page' : undefined}
                      aria-label={estreito ? it.rotulo : undefined}
                      title={estreito ? it.rotulo : undefined}
                      className={`nav-item relative ${estreito ? 'justify-center px-0 py-2' : 'gap-3 px-3 py-1.5'}`}
                    >
                      <Icon aria-hidden="true" />
                      {!estreito && <span className="flex-1 text-left truncate">{it.rotulo}</span>}
                      {estreito && it.contador && n > 0 && (
                        <span className={`absolute right-1.5 top-1 h-2 w-2 rounded-full ${corContador[it.contador] === 'contador-alerta' ? 'bg-red-500' : corContador[it.contador] ? 'bg-amber-500' : 'bg-blue-500'}`} aria-hidden="true" />
                      )}
                      {!estreito && it.contador && n > 0 && (
                        <span
                          className={`contador ${corContador[it.contador]}`}
                          title={`${n} ${dicaContador[it.contador]}`}
                        >
                          {n}
                          <span className="sr-only"> {dicaContador[it.contador]}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              );
            })}
          </nav>
        </div>
        {/* Setinha para recolher/mostrar o menu (só no computador; no celular o menu é gaveta) */}
        {onAlternarRecolhido && (
          <div className={`sticky bottom-0 hidden border-t border-slate-200 bg-white lg:block ${estreito ? 'px-2 py-2' : 'px-3 py-2'}`}>
            <button
              type="button"
              onClick={onAlternarRecolhido}
              aria-controls="menu-principal"
              aria-expanded={!estreito}
              title={estreito ? 'Mostrar o menu' : 'Recolher o menu'}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 ${estreito ? 'justify-center' : ''}`}
            >
              {estreito ? <ChevronsRight className="ico" aria-hidden="true" /> : <ChevronsLeft className="ico" aria-hidden="true" />}
              {estreito ? <span className="sr-only">Mostrar o menu</span> : <span>Recolher menu</span>}
            </button>
          </div>
        )}
      </aside>
    </>
  );
};
