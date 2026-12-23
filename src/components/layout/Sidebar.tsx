import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { isoLocal } from '../../utils/formatters.ts';
import { CHAVE_MENU_ABERTOS } from '../../services/supabase.ts';
import {
  Activity,
  ArrowLeftRight,
  Bell,
  FileBarChart,
  Target,
  ChevronDown,
  FileSignature,
  Rocket,
  BookOpen,
  KeyRound,
  Phone,
  Wallet,
  Briefcase,
  Building2,
  Globe,
  Armchair,
  Calculator,
  CreditCard,
  ShoppingCart,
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
import { termosParaVoceAssinar } from '../../utils/termos.ts';
import { textoLembretesParaHoje, totalLembretesParaHoje } from '../../utils/lembretes.ts';
import { useCompras } from '../../context/ComprasContext.tsx';
import { useAgendaInicio } from '../dashboard/agendaInicio.ts';
import { esperaPorMim } from '../../utils/compras.ts';
import { useQtdAlertasConta } from '../../hooks/useMonitoramento.ts';
import { useTemMaterial } from '../../hooks/useTemMaterial.ts';
import { ROTULO_ESCOPO_MONITOR } from '../../utils/monitoramento.ts';
import { contarChamadosDeSuporteEmAberto } from '../../utils/atendimento.ts';

const ICONES: Record<Icone, LucideIcon> = {
  inicio: House,
  chamados: LifeBuoy,
  monitoramento: Activity,
  lembretes: Bell,
  colaboradores: Users,
  admissoes: ArrowLeftRight,
  ativos: Laptop,
  fornecedores: Handshake,
  softwares: KeyRound,
  contratos: FileSignature,
  linhas: Phone,
  meus_equipamentos: Briefcase,
  meus_chamados: Ticket,
  configuracoes: Settings,
  implantacao: Rocket,
  materiais: BookOpen,
  compras: ShoppingCart,
  imobilizado: Armchair,
  contabil: Calculator,
  orcamento: Target,
  visao_financeira: Wallet,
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
  const { currentRole, tickets, currentUser, lembretes, terms, processoItens, souAdminDaConta, souPlataforma } = useApp();
  // Enquanto consulta, o grupo Conhecimento (fora da T.I.) não aparece: só surge se houver material
  const temMaterialConsulta = useTemMaterial();
  const temMaterial = temMaterialConsulta === null ? false : temMaterialConsulta;
  const { podePedirCompra, ehGestor, pedidos } = useCompras();
  // Seção 13: pedidos que esperam uma ação desta pessoa (cotar, aprovar, comprar, receber)
  const pedidosParaMim = useMemo(() => pedidos.filter((p) => esperaPorMim(p, currentRole, currentUser?.id)), [pedidos, currentRole, currentUser?.id]);
  // 08/12: o contador do Início é a aba "Agora" da Agenda de prazos (a mesma lista da tela)
  const agenda = useAgendaInicio();
  const qtdVencimentos = agenda.filter((i) => i.quando === 'agora').length;
  // 14/12: alertas abertos do monitoramento (crítico e atenção; na principal, a conta inteira)
  const qtdAlertas = useQtdAlertasConta(currentRole === 'ti_admin' || currentRole === 'ti_suporte');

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
    alertas: qtdAlertas,
    // A RLS já limita o que cada perfil enxerga (RH: os próprios e os de admissão/desligamento)
    // Fonte única de "chamado em aberto" (atendimento): mesmo número da lista e do hub
    chamados: contarChamadosDeSuporteEmAberto(tickets),
    processos: tickets.filter((t) => t.tipo !== 'suporte' && emAberto(t.status)).length,
    // Um total só de lembretes em todo lugar: para hoje (vencidos ou vencendo hoje)
    lembretes: totalLembretesParaHoje(lembretes, hoje, processoItens),
    meus_chamados: tickets.filter((t) => t.solicitanteId === currentUser?.id && emAberto(t.status)).length,
    // Contexto "para você assinar" (utils/termos.ts): só os termos desta pessoa
    termos_para_assinar: termosParaVoceAssinar(terms, currentUser?.id).length,
    vencimentos: qtdVencimentos,
    pedidos: pedidosParaMim.length,
  };
  // Seção 19: contadores por classe (neutro, atenção ou alerta)
  const corContador: Record<Contador, string> = {
    alertas: 'contador-alerta',
    chamados: '',
    meus_chamados: '',
    lembretes: 'contador-alerta',
    termos_para_assinar: 'contador-atencao',
    vencimentos: 'contador-atencao',
    pedidos: 'contador-atencao',
    processos: '',
  };
  // Dica do contador já com número e plural certo ("1 lembrete para hoje",
  // não "1 lembretes"); o selo de lembretes é só os de hoje, rotulado como tal
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
  const dicaContador: Record<Contador, (n: number) => string> = {
    alertas: (n) => `${plural(n, 'alerta do monitoramento aberto', 'alertas do monitoramento abertos')} · ${ROTULO_ESCOPO_MONITOR.conta_inteira}`,
    chamados: (n) => plural(n, 'chamado em aberto', 'chamados em aberto'),
    meus_chamados: (n) => plural(n, 'chamado seu em aberto', 'chamados seus em aberto'),
    lembretes: textoLembretesParaHoje,
    termos_para_assinar: (n) => plural(n, 'termo para você assinar', 'termos para você assinar'),
    vencimentos: (n) => plural(n, 'pendência de hoje', 'pendências de hoje'),
    pedidos: (n) => plural(n, 'pedido de compra esperando por você', 'pedidos de compra esperando por você'),
    processos: (n) => plural(n, 'admissão ou desligamento em andamento', 'admissões e desligamentos em andamento'),
  };

  // 22/12: no login os grupos começam FECHADOS (só o da tela atual fica aberto).
  // Os que a pessoa abre ficam lembrados só durante a sessão (sessionStorage),
  // e a lista é apagada ao sair (signOutSupabase).
  const [abertos, setAbertos] = useState<string[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(CHAVE_MENU_ABERTOS) || "[]");
    } catch {
      return [];
    }
  });
  const alternarGrupo = (titulo: string) =>
    setAbertos((prev) => {
      const novo = prev.includes(titulo) ? prev.filter((x) => x !== titulo) : [...prev, titulo];
      try {
        sessionStorage.setItem(CHAVE_MENU_ABERTOS, JSON.stringify(novo));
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
            {menuDoPapel(currentRole, { pedeCompra: podePedirCompra, gestor: ehGestor, adminConta: souAdminDaConta, plataforma: souPlataforma, temMaterial: temMaterial ?? undefined }).map((grupo, gi) => {
              // Grupos recolhíveis: o do item atual fica sempre aberto (sem soma de contadores no grupo fechado)
              const temAtual = grupo.itens.some((it) => it.vista === itemDoMenu(currentView));
              const fechado = !estreito && !!grupo.titulo && !temAtual && !abertos.includes(grupo.titulo);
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
                      // Título sempre: rótulo longo (ex.: "Admissões e desligamentos")
                      // trunca na barra e o nome inteiro aparece ao passar o mouse
                      title={it.rotulo}
                      className={`nav-item relative ${estreito ? 'justify-center px-0 py-2' : 'gap-3 px-3 py-1.5'}`}
                    >
                      <Icon aria-hidden="true" />
                      {/* Em 1024 px o rótulo longo quebra em até 2 linhas, em vez de cortar com "…" */}
                      {!estreito && <span className="min-w-0 flex-1 text-left leading-snug line-clamp-2">{it.rotulo}</span>}
                      {estreito && it.contador && n > 0 && (
                        <span className={`absolute right-1.5 top-1 h-2 w-2 rounded-full ${corContador[it.contador] === 'contador-alerta' ? 'bg-red-500' : corContador[it.contador] ? 'bg-amber-500' : 'bg-blue-500'}`} aria-hidden="true" />
                      )}
                      {!estreito && it.contador && n > 0 && (
                        <span
                          className={`contador ${corContador[it.contador]}`}
                          title={dicaContador[it.contador](n)}
                        >
                          {n}
                          <span className="sr-only"> {dicaContador[it.contador](n)}</span>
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
