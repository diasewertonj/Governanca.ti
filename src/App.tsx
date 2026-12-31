/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { DialogoHost } from './components/ui/dialogo.tsx';
import { LogoNexus } from './landing/Landing.tsx';
import { NavegacaoProvider } from './components/ui/navegacao.tsx';
import { AvisoTrocaEmpresa } from './components/layout/AvisoTrocaEmpresa.tsx';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { RecursosProvider } from './context/RecursosContext.tsx';
import { ComprasProvider, useCompras } from './context/ComprasContext.tsx';
import { NotificacoesProvider } from './context/NotificacoesContext.tsx';
import { PopupsNotificacoes } from './components/layout/Notificacoes.tsx';
import { vistaPermitida } from './utils/permissoes.ts';
import { useTemMaterial } from './hooks/useTemMaterial.ts';
import { EVENTO_NAVEGAR, normalizarPedido, separarAba } from './utils/navegacao.ts';
import { avisoDaConta } from './services/plataformaDb.ts';
import { ehSessaoVencida } from './services/supabaseDb.ts';
import { avisarAlteracaoProcesso, ouvirAlteracoesProcesso, processoDestaJanela } from './utils/janelaProcesso.ts';

// Seção 19: esta aba é a janela própria de um processo (aberta pelo sistema)
const JANELA_DO_PROCESSO = processoDestaJanela();
import { Header } from './components/layout/Header.tsx';
import { ErrorBoundary } from './components/comum/ErrorBoundary.tsx';
import { Sidebar } from './components/layout/Sidebar.tsx';
import { LoginView } from './components/auth/LoginView.tsx';
import { DefinirSenhaView } from './components/auth/DefinirSenhaView.tsx';
import { Carregando as CarregandoLista } from './components/ui/Tela.tsx';

// Fase 4: telas e modais carregam sob demanda (bundle inicial menor)
const DashboardView = lazy(() => import('./components/dashboard/DashboardView.tsx').then((m) => ({ default: m.DashboardView })));
const AssetsView = lazy(() => import('./components/assets/AssetsView.tsx').then((m) => ({ default: m.AssetsView })));
const LinhasView = lazy(() => import('./components/fornecedores/LinhasView.tsx').then((m) => ({ default: m.LinhasView })));
const FornecedoresView = lazy(() => import('./components/fornecedores/FornecedoresView.tsx').then((m) => ({ default: m.FornecedoresView })));
const ContasView = lazy(() => import('./components/financeiro/FinanceiroViews.tsx').then((m) => ({ default: m.ContasView })));
const RelatoriosView = lazy(() => import('./components/gestao/GestaoViews.tsx').then((m) => ({ default: m.RelatoriosView })));
const VisaoFinanceiraView = lazy(() => import('./components/custos/VisaoFinanceiraView.tsx').then((m) => ({ default: m.VisaoFinanceiraView })));
const BoasVindas = lazy(() => import('./components/dashboard/BoasVindas.tsx').then((m) => ({ default: m.BoasVindas })));
const CustosMinhaAreaView = lazy(() => import('./components/gestao/GestaoViews.tsx').then((m) => ({ default: m.CustosMinhaAreaView })));
const CollaboratorsView = lazy(() => import('./components/collaborators/CollaboratorsView.tsx').then((m) => ({ default: m.CollaboratorsView })));
const ServiceDeskView = lazy(() => import('./components/servicedesk/ServiceDeskView.tsx').then((m) => ({ default: m.ServiceDeskView })));
const RhProcessesView = lazy(() => import('./components/rh/RhProcessesView.tsx').then((m) => ({ default: m.RhProcessesView })));
const RhInicioView = lazy(() => import('./components/rh/RhInicioView.tsx').then((m) => ({ default: m.RhInicioView })));
const RelatorioChamadosView = lazy(() => import('./components/servicedesk/RelatorioChamadosView.tsx').then((m) => ({ default: m.RelatorioChamadosView })));
const MateriaisView = lazy(() => import('./components/materiais/MateriaisView.tsx').then((m) => ({ default: m.MateriaisView })));
const MonitoramentoView = lazy(() => import('./components/monitoramento/MonitoramentoView.tsx').then((m) => ({ default: m.MonitoramentoView })));
const LembretesView = lazy(() => import('./components/lembretes/LembretesView.tsx').then((m) => ({ default: m.LembretesView })));
const PessoasAcessosView = lazy(() => import('./components/settings/PessoasAcessosView.tsx').then((m) => ({ default: m.PessoasAcessosView })));
const PlataformaShell = lazy(() => import('./components/plataforma/PlataformaShell.tsx').then((m) => ({ default: m.PlataformaShell })));
const PlataformaView = lazy(() => import('./components/plataforma/PlataformaView.tsx').then((m) => ({ default: m.PlataformaView })));
const MinhaAssinaturaView = lazy(() => import('./components/settings/MinhaAssinaturaView.tsx').then((m) => ({ default: m.MinhaAssinaturaView })));
const SettingsView = lazy(() => import('./components/settings/SettingsView.tsx').then((m) => ({ default: m.SettingsView })));
const MyAssetsView = lazy(() => import('./components/collaborators/MyAssetsView.tsx').then((m) => ({ default: m.MyAssetsView })));
const MyTicketsView = lazy(() => import('./components/servicedesk/MyTicketsView.tsx').then((m) => ({ default: m.MyTicketsView })));
const NewTicketModal = lazy(() => import('./components/servicedesk/NewTicketModal.tsx').then((m) => ({ default: m.NewTicketModal })));
const Asset360Modal = lazy(() => import('./components/assets/Asset360Modal.tsx').then((m) => ({ default: m.Asset360Modal })));
const Employee360Modal = lazy(() => import('./components/collaborators/Employee360Modal.tsx').then((m) => ({ default: m.Employee360Modal })));
const TicketDetailModal = lazy(() => import('./components/servicedesk/TicketDetailModal.tsx').then((m) => ({ default: m.TicketDetailModal })));
const PrintableTermModal = lazy(() => import('./components/terms/PrintableTermModal.tsx').then((m) => ({ default: m.PrintableTermModal })));
const QrCodeLabelModal = lazy(() => import('./components/assets/QrCodeLabelModal.tsx').then((m) => ({ default: m.QrCodeLabelModal })));
const Software360Modal = lazy(() => import('./components/assets/Software360Modal.tsx').then((m) => ({ default: m.Software360Modal })));
const SoftwareFormModal = lazy(() => import('./components/assets/SoftwareFormModal.tsx').then((m) => ({ default: m.SoftwareFormModal })));
const PedidosCompraView = lazy(() => import('./components/compras/PedidosCompraView.tsx').then((m) => ({ default: m.PedidosCompraView })));
const PatrimonioContabilView = lazy(() => import('./components/imobilizado/PatrimonioContabilView.tsx').then((m) => ({ default: m.PatrimonioContabilView })));
const ContratoFicha = lazy(() => import('./components/fornecedores/ContratoFicha.tsx').then((m) => ({ default: m.ContratoFicha })));
const FornecedorFicha = lazy(() => import('./components/fornecedores/FornecedorFicha.tsx').then((m) => ({ default: m.FornecedorFicha })));
const FichaPedido = lazy(() => import('./components/compras/FichaPedido.tsx').then((m) => ({ default: m.FichaPedido })));
const TelaProcesso = lazy(() => import('./components/processos/TelaProcesso.tsx').then((m) => ({ default: m.TelaProcesso })));

// Seção 19: enquanto a tela carrega, esqueleto no lugar do conteúdo
const Carregando = () => (
  <div className="space-y-4">
    <div className="cartao space-y-2 p-4" role="status" aria-label="Carregando">
      <div className="esqueleto h-5 w-48" />
      <div className="esqueleto h-3 w-72 max-w-full" />
    </div>
    <CarregandoLista />
  </div>
);

// 13.2: a tela aberta continua a mesma depois de trocar de empresa (se o papel lá permitir)
let vistaAberta = 'dashboard';
let vistaAposTroca: string | null = null;

function MainApp() {
  const {
    currentUser,
    currentRole,
    authLoading,
    semConexao,
    logout,
    pilhaFichas,
    fecharFicha,
    softwareModalOpen,
    setSoftwareModalOpen,
    softwareToEdit,
    setSoftwareToEdit,
    selectedTermForPrint,
    setSelectedTermForPrint,
    selectedAssetForQrCode,
    setSelectedAssetForQrCode,
    dbErro,
    limparDbErro,
    precisaDefinirSenha,
    podeDescartarPendencias,
    processoAberto,
    fecharProcesso,
    processoItens,
    tickets,
    refreshSupabaseData,
    souAdminDaConta,
    souPlataforma,
    modoPlataforma,
    contaAtual,
  } = useApp();
  const { podePedirCompra, ehGestor } = useCompras();

  const [viewSolicitada, setCurrentView] = useState<string>(() => vistaAposTroca || 'dashboard');
  const [showNewTicketModal, setShowNewTicketModal] = useState(false);
  // Fase 10: chamado aberto pelo painel do equipamento já vem com ele escolhido
  const [ativoNovoChamado, setAtivoNovoChamado] = useState<string | undefined>();
  // Ficha do equipamento: "Novo chamado" abre o formulário já com o equipamento
  useEffect(() => {
    const abrir = (e: Event) => {
      setAtivoNovoChamado((e as CustomEvent<{ ativoId?: string }>).detail?.ativoId);
      setShowNewTicketModal(true);
    };
    window.addEventListener('nexus:novo-chamado', abrir);
    return () => window.removeEventListener('nexus:novo-chamado', abrir);
  }, []);
  // Fase 7: menu em gaveta no celular/tablet
  const [menuAberto, setMenuAberto] = useState(false);
  const fecharMenu = useCallback(() => setMenuAberto(false), []);
  // Seção 51: no computador o botão do cabeçalho recolhe o menu (só ícones); a escolha fica neste navegador
  const [menuRecolhido, setMenuRecolhido] = useState(() => {
    try {
      return localStorage.getItem('nexus_menu_recolhido') === '1';
    } catch {
      return false;
    }
  });
  const alternarMenu = () => {
    if (!window.matchMedia?.('(min-width: 1024px)').matches) return setMenuAberto(true);
    setMenuRecolhido((r) => {
      try {
        localStorage.setItem('nexus_menu_recolhido', r ? '0' : '1');
      } catch {
        /* sem armazenamento: vale só nesta visita */
      }
      return !r;
    });
  };

  // Padrão: Esc fecha a janela de cima (pelo botão Fechar dela, que já avisa alterações não salvas)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const janelas = [...document.querySelectorAll<HTMLElement>('.modal-tela')].filter((j) => j.offsetParent !== null || j.getClientRects().length);
      const topo = janelas[janelas.length - 1];
      // No caminho, Esc volta um nível (botão Voltar); sem caminho, fecha a janela
      const fechar =
        topo?.querySelector<HTMLButtonElement>('button[aria-label="Voltar"]') ||
        topo?.querySelector<HTMLButtonElement>('button[aria-label^="Fechar"]:not([aria-label="Fechar tudo"]), button[aria-label^="fechar"]');
      if (fechar) {
        e.preventDefault();
        fechar.click();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  // Seção 19: a janela do processo avisa a principal a cada mudança; a principal recarrega
  const primeiraCarga = useRef(true);
  useEffect(() => {
    if (!JANELA_DO_PROCESSO) return;
    if (primeiraCarga.current) {
      primeiraCarga.current = false;
      return;
    }
    avisarAlteracaoProcesso();
  }, [processoItens, tickets]);
  useEffect(() => {
    if (JANELA_DO_PROCESSO) return;
    return ouvirAlteracoesProcesso(() => void refreshSupabaseData());
  }, [refreshSupabaseData]);

  // RBAC de interface: a tela exibida é calculada a partir do papel (sem efeito
  // e sem renderização extra). A proteção real está no banco (RLS das Fases 0-1).
  // "vista#aba" abre a tela já na aba pedida (atalhos das boas-vindas, da ficha e do Início)
  const pedido = separarAba(normalizarPedido(viewSolicitada));
  // Material: só barra a tela depois de saber que não há nenhum (enquanto consulta, deixa abrir)
  const temMaterial = useTemMaterial() ?? undefined;
  const currentView = vistaPermitida(currentRole, pedido.vista, { pedeCompra: podePedirCompra, gestor: ehGestor, adminConta: souAdminDaConta, plataforma: souPlataforma, temMaterial });
  const abaPedida = currentView === pedido.vista ? pedido.aba : undefined;
  const avisoConta = avisoDaConta(contaAtual);
  useEffect(() => {
    vistaAberta = currentView;
  }, [currentView]);

  // Fase 5: trocar de tela com alterações não salvas pede confirmação
  // Seção 9.2: com a tela de um processo aberta, o menu volta para a tela escolhida
  const navegar = (view: string) => {
    if (view === viewSolicitada && !processoAberto) return setCurrentView(view);
    void podeDescartarPendencias().then((ok) => {
      if (!ok) return;
      fecharProcesso();
      setCurrentView(view);
    });
  };
  // Link de uma ficha para uma tela (ex.: ficha da pessoa → Pessoas e acessos): fecha as fichas e navega
  const navegarRef = useRef(navegar);
  useEffect(() => {
    navegarRef.current = navegar;
  });
  useEffect(() => {
    const ouvir = (e: Event) => {
      const pedido = (e as CustomEvent<string>).detail;
      if (!pedido) return;
      fecharFicha(0);
      navegarRef.current(pedido);
    };
    window.addEventListener(EVENTO_NAVEGAR, ouvir);
    return () => window.removeEventListener(EVENTO_NAVEGAR, ouvir);
  }, [fecharFicha]);

  // Processo só para quem vê processos (T.I. e RH); o colaborador nunca chega aqui
  const mostrarProcesso = processoAberto && currentRole !== 'colaborador';

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <LogoNexus className="h-10 w-auto animate-pulse" />
          <span className="texto-aux">Preparando o seu ambiente…</span>
        </div>
      </div>
    );
  }

  // Fase 3: aberto por link de convite/recuperação -> definir a senha primeiro
  if (precisaDefinirSenha) {
    return <DefinirSenhaView />;
  }

  // 13.4b: login só da plataforma: o painel, sem empresa
  if (modoPlataforma && !currentUser) {
    return (
      <Suspense fallback={<Carregando />}>
        <PlataformaShell />
      </Suspense>
    );
  }

  // Entrou, mas os dados não vieram: não é problema de senha nem de perfil
  if (semConexao && !currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div role="alert" className="flex max-w-sm flex-col items-center gap-3 text-center">
          <LogoNexus className="h-10 w-auto" />
          <h1 className="text-lg font-semibold text-slate-900">Não foi possível carregar os dados</h1>
          <p className="texto-aux">Confira sua internet e tente de novo. Você continua conectado.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void logout()} className="btn btn-secundario">Sair</button>
            <button type="button" onClick={() => window.location.reload()} className="btn btn-primario">Tentar de novo</button>
          </div>
        </div>
      </div>
    );
  }

  // Se não estiver logado, exibe tela de login corporativo
  if (!currentUser) {
    return <LoginView />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900 selection:bg-blue-600 selection:text-white">
      {/* Barra Superior Corporativa (Zone Contract) */}
      {!JANELA_DO_PROCESSO && (
        <Header currentView={currentView} onAbrirMenu={alternarMenu} menuAberto={menuAberto} menuRecolhido={menuRecolhido} onNavigate={navegar} />
      )}

      {/* Fase 2 (CRIT-04): falha de gravação no banco nunca mais passa em silêncio */}
      {dbErro && (
        <div
          role="alert"
          className="selo-problema fixed bottom-4 right-4 z-[60] max-w-md flex items-start gap-3 p-3 rounded-xl border shadow-lg"
        >
          <span className="leading-relaxed flex-1">
            {dbErro}
            {ehSessaoVencida(dbErro) && (
              <>
                {' '}
                <a href="/#entrar" target="_blank" rel="noopener noreferrer" className="link font-semibold">
                  Entrar de novo em outra aba ↗
                </a>
                <span className="block texto-aux">Depois de entrar, volte aqui e envie de novo.</span>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={limparDbErro}
            className="btn btn-sm btn-perigo shrink-0"
            aria-label="Fechar aviso de erro"
          >
            Fechar
          </button>
        </div>
      )}

      {/* 13.4: teste grátis perto do fim, teste vencido (só leitura) ou conta suspensa */}
      {avisoConta && !JANELA_DO_PROCESSO && (
        <div
          role="status"
          className={`border-b px-4 py-2 text-center text-sm ${
            avisoConta.tom === 'problema'
              ? 'border-red-200 bg-red-50 text-red-900'
              : avisoConta.tom === 'atencao'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-blue-200 bg-blue-50 text-blue-900'
          }`}
        >
          {avisoConta.texto}
          {avisoConta.assinatura && souAdminDaConta && currentView !== 'assinatura' && (
            <button type="button" onClick={() => navegar('assinatura')} className="ml-2 font-semibold underline underline-offset-2">
              Ver minha conta
            </button>
          )}
        </div>
      )}

      <div className="flex-1 flex">
        {/* Menu por perfil (Fase 7: gaveta abaixo de 1024px); a janela do processo não tem menu */}
        {!JANELA_DO_PROCESSO && (
          <Sidebar
            currentView={currentView}
            onNavigate={navegar}
            recolhido={menuRecolhido}
            onAlternarRecolhido={alternarMenu}
            aberto={menuAberto}
            onFechar={fecharMenu}
          />
        )}

        <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full overflow-x-clip">
          {/* 17/12: erro numa tela fica só nela (menu e topo continuam); trocar de tela zera o erro */}
          <ErrorBoundary key={currentView} area={`tela:${currentView}`} onVoltarInicio={() => navegar('dashboard')}>
          <Suspense fallback={<Carregando />}>
          {/* Seção 51: o processo abre numa janela por cima da tela atual (sem trocar de tela) */}
          {mostrarProcesso && (
            <div className="janela-fundo" role="presentation">
              <div role="dialog" aria-modal="true" aria-labelledby="processo-titulo" className="janela modal-tela sm:h-[calc(100dvh-2rem)] sm:max-w-7xl">
                <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4" style={{ background: 'var(--cor-fundo)' }}>
                  <TelaProcesso key={processoAberto} chamadoId={processoAberto} onVoltar={fecharProcesso} emJanela />
                </div>
              </div>
            </div>
          )}
          {!(mostrarProcesso && JANELA_DO_PROCESSO) && (
          <>
          {currentView === 'dashboard' &&
            (currentRole === 'rh' ? <RhInicioView onNavigate={navegar} /> : <DashboardView onNavigate={navegar} onAbrirChamado={() => setShowNewTicketModal(true)} />)}
          {currentView === 'assets' && <AssetsView key={abaPedida || 'hardware'} modo="hardware" abaInicial={abaPedida} />}
          {currentView === 'softwares' && <AssetsView key="softwares" modo="softwares" />}
          {currentView === 'linhas' && <LinhasView />}
          {currentView === 'fornecedores' && <FornecedoresView key="fornecedores" modo="fornecedores" />}
          {currentView === 'contratos' && <FornecedoresView key="contratos" modo="contratos" />}
          {/* Custos da T.I.: Visão financeira (saúde + planejamento) e Relatórios;
              Gastos e notas fiscais abre de dentro da Visão, para admin e Compras */}
          {currentView === 'visao-financeira' && <VisaoFinanceiraView key={abaPedida} onNavigate={navegar} abaInicial={abaPedida} />}
          {currentView === 'financeiro' && <ContasView />}
          {currentView === 'relatorios' && <RelatoriosView key={abaPedida} abaInicial={abaPedida} onNavigate={navegar} />}
          {currentView === 'custos_area' && <CustosMinhaAreaView />}
          {currentView === 'collaborators' && <CollaboratorsView key={abaPedida} abaInicial={abaPedida} />}
          {currentView === 'servicedesk' && (
            <ServiceDeskView onOpenNewTicketModal={() => setShowNewTicketModal(true)} />
          )}
          {currentView === 'monitoramento' && <MonitoramentoView key={abaPedida} abaInicial={abaPedida} />}
          {currentView === 'rh_processes' && <RhProcessesView />}
          {currentView === 'lembretes' && <LembretesView />}
          {currentView === 'relatorio_chamados' && <RelatorioChamadosView />}
          {currentView === 'materiais' && <MateriaisView key={abaPedida} materialInicial={abaPedida} />}
          {currentView === 'settings' && <SettingsView key={abaPedida} abaInicial={abaPedida} />}
          {currentView === 'pessoas_acessos' && <PessoasAcessosView />}
          {currentView === 'plataforma' && <PlataformaView />}
          {/* Seção 64: Minha conta (assinatura + empresas); "empresas" (nome antigo) abre a aba Empresas */}
          {(currentView === 'assinatura' || currentView === 'empresas') && (
            <MinhaAssinaturaView key={abaPedida || currentView} abaInicial={abaPedida || (currentView === 'empresas' ? 'empresas' : undefined)} />
          )}
          {currentView === 'pedidos_compra' && <PedidosCompraView key={abaPedida} abaInicial={abaPedida} />}
          {currentView === 'patrimonio-contabil' && <PatrimonioContabilView key={abaPedida} abaInicial={abaPedida} />}
          {currentView === 'my_assets' && (
            <MyAssetsView
              onOpenNewTicketForAsset={(ativoId) => {
                setAtivoNovoChamado(ativoId);
                setShowNewTicketModal(true);
              }}
            />
          )}
          {currentView === 'my_tickets' && (
            <MyTicketsView onOpenNewTicketModal={() => setShowNewTicketModal(true)} />
          )}
          </>
          )}
          </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* Modais Globais de Rastreabilidade Relacional 360° e Impressão */}
      <Suspense fallback={null}>
      {showNewTicketModal && (
        <NewTicketModal
          ativoInicial={ativoNovoChamado}
          onClose={() => {
            setShowNewTicketModal(false);
            setAtivoNovoChamado(undefined);
          }}
        />
      )}

      {/* Fase 9: fichas empilhadas. Só a de cima aparece; as de baixo ficam
          montadas (escondidas) para voltar a elas do jeito que estavam. */}
      {pilhaFichas.map((ficha, posicao) => {
        const fechar = () => fecharFicha(posicao);
        return (
          <div
            key={`${posicao}:${ficha.tipo}:${ficha.id}:${ficha.manutencaoDoChamado ?? ''}:${ficha.entregarPara ?? ''}`}
            className={posicao === pilhaFichas.length - 1 ? undefined : 'hidden'}
          >
            {ficha.tipo === 'ativo' && (
              <Asset360Modal assetId={ficha.id} manutencaoDoChamado={ficha.manutencaoDoChamado} entregarPara={ficha.entregarPara} onClose={fechar} />
            )}
            {ficha.tipo === 'colaborador' && <Employee360Modal employeeId={ficha.id} onClose={fechar} />}
            {ficha.tipo === 'chamado' && <TicketDetailModal ticketId={ficha.id} onClose={fechar} />}
            {ficha.tipo === 'software' && <Software360Modal softwareId={ficha.id} entregarPara={ficha.entregarPara} onClose={fechar} />}
            {ficha.tipo === 'contrato' && <ContratoFicha contratoId={ficha.id} onClose={fechar} />}
            {ficha.tipo === 'fornecedor' && <FornecedorFicha fornecedorId={ficha.id} onClose={fechar} />}
            {ficha.tipo === 'pedido' && <FichaPedido pedidoId={ficha.id} onClose={fechar} />}
          </div>
        );
      })}

      {selectedTermForPrint && (
        <PrintableTermModal
          term={selectedTermForPrint}
          onClose={() => setSelectedTermForPrint(null)}
        />
      )}

      {selectedAssetForQrCode && (
        <QrCodeLabelModal
          asset={selectedAssetForQrCode}
          onClose={() => setSelectedAssetForQrCode(null)}
        />
      )}

      {softwareModalOpen && (
        <SoftwareFormModal
          softwareToEdit={softwareToEdit}
          onClose={() => {
            setSoftwareModalOpen(false);
            setSoftwareToEdit(null);
          }}
        />
      )}

      {/* Seção 64: boas-vindas no 1º acesso de quem administra (uma vez por empresa) */}
      {!JANELA_DO_PROCESSO && (currentRole === 'ti_admin' || souAdminDaConta) && <BoasVindas onNavigate={navegar} />}
      </Suspense>
      <DialogoHost />
      <PopupsNotificacoes onNavigate={navegar} />
    </div>
  );
}

export default function App() {
  // Trocar de empresa monta de novo todos os contextos: dados, recursos, compras e notificações
  const [empresaVersao, setEmpresaVersao] = useState(0);
  const aoTrocarEmpresa = useCallback(() => {
    vistaAposTroca = vistaAberta;
    setEmpresaVersao((v) => v + 1);
  }, []);
  return (
    <>
    <AvisoTrocaEmpresa />
    <AppProvider key={empresaVersao} aoTrocarEmpresa={aoTrocarEmpresa}>
      <RecursosProvider>
        <ComprasProvider>
          <NotificacoesProvider>
            <NavegacaoProvider>
              <MainApp />
            </NavegacaoProvider>
          </NotificacoesProvider>
        </ComprasProvider>
      </RecursosProvider>
    </AppProvider>
    </>
  );
}
