import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { LogOut, ChevronDown, Menu, Check, Building2, KeyRound, Landmark, UserRound, BookOpen } from 'lucide-react';
import { TrocarSenhaModal } from '../auth/TrocarSenhaModal.tsx';
import { RESPONSAVEL_CONTA, ROTULO_PAPEL } from '../../utils/papeis.ts';
import { termosParaVoceAssinar } from '../../utils/termos.ts';
import { comAba, TITULO_VISTA, type Vista } from '../../utils/navegacao.ts';
import { SeletorTema } from '../ui/Tela.tsx';
import { SinoNotificacoes } from './Notificacoes.tsx';
import { BuscaTopo } from '../escanear/BuscaTopo.tsx';
import { arvoreEmpresas } from '../../utils/empresas.ts';
import type { EmpresaDoLogin } from '../../services/empresasDb.ts';
import { plural } from '../../utils/formatters.ts';
import { trocouEmOutraAba } from '../../services/empresaDaTela.ts';

interface HeaderProps {
  currentView: string;
  /** Fase 7: abre o menu (gaveta) no celular/tablet */
  onAbrirMenu: () => void;
  menuAberto: boolean;
  /** Seção 51: menu recolhido no computador (só ícones) */
  menuRecolhido?: boolean;
  /** Abre Meu perfil (dados, equipamentos e termos) pelo menu da conta */
  onNavigate?: (view: string) => void;
}

/** Nome padronizado do papel (utils/papeis.ts) */
const nomePapel = (papel: string) => ROTULO_PAPEL[papel as keyof typeof ROTULO_PAPEL] || ROTULO_PAPEL.colaborador;

/** Logo da empresa (Configurações › Empresa) ou as iniciais do nome fantasia */
export const LogoEmpresa: React.FC<{ tamanho?: string }> = ({ tamanho = 'w-8 h-8' }) => {
  const { settings } = useApp();
  const [falhou, setFalhou] = useState(false);
  if (settings.logoUrl && !falhou) {
    return (
      <img
        src={settings.logoUrl}
        alt={settings.nomeFantasia}
        onError={() => setFalhou(true)}
        className={`${tamanho} rounded-lg object-contain bg-white`}
        referrerPolicy="no-referrer"
      />
    );
  }
  const iniciais =
    (settings.nomeFantasia || 'Nexus')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || 'N';
  return (
    <div className={`${tamanho} rounded-lg bg-blue-600 text-white flex items-center justify-center font-semibold`} aria-hidden="true">
      {iniciais}
    </div>
  );
};

/**
 * 13.2 · Seletor de empresa (modelo A): no topo, ao lado do logo, para quem tem acesso a 2 ou mais
 * empresas. Trocar grava a empresa ativa no banco e relê tudo; alteração não salva pede confirmação.
 */
const SeletorEmpresa: React.FC<{ onNavigate?: (view: string) => void; alinhado?: boolean }> = ({ onNavigate, alinhado }) => {
  const { empresas, trocarEmpresa, souAdminDaConta, settings } = useApp();
  const [aberto, setAberto] = useState(false);
  const [trocando, setTrocando] = useState<string | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const atual = empresas.find((e) => e.atual);
  const nome = atual?.nome || settings.nomeFantasia || 'Empresa';
  // 07/12 (modelo A): a principal no topo, as gerenciadas abaixo dela
  const arvore = arvoreEmpresas(empresas);
  const principal = arvore.principal;

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  const escolher = async (id: string) => {
    setAberto(false);
    if (id === atual?.id && !trocouEmOutraAba()) return;
    setTrocando(id);
    const ok = await trocarEmpresa(id);
    if (!ok) setTrocando(null);
  };

  return (
    // Com o menu aberto no computador, o quadro tem a largura dos itens do menu (alinhado com eles)
    <div ref={caixa} className={`relative min-w-0 shrink ${alinhado ? 'lg:w-[215px] lg:shrink-0' : ''}`}>
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        disabled={!!trocando}
        title={`Empresa: ${nome}`}
        className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-1 pr-2 pl-1 transition-colors hover:bg-slate-100"
      >
        <LogoEmpresa tamanho="w-7 h-7" />
        <span className="min-w-0 flex-1 text-left">
          <span className="texto-aux hidden max-w-[14rem] truncate leading-tight sm:block">
            {principal && atual && !atual.principal ? `Gerenciada por ${principal.nome}` : principal && atual?.principal ? 'Empresa principal' : 'Empresa'}
          </span>
          <span className="block max-w-[9rem] truncate leading-tight font-semibold text-slate-900 sm:max-w-[14rem]">
            {trocando ? 'Trocando…' : nome}
          </span>
        </span>
        <ChevronDown className="ico shrink-0 text-slate-500" aria-hidden="true" />
        <span className="sr-only">Trocar de empresa</span>
      </button>
      {aberto && (
        <div role="menu" className="cartao absolute left-0 z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] py-2 shadow-lg">
          <p className="texto-aux px-4 pb-1">Trocar de empresa</p>
          <div className="max-h-80 space-y-1 overflow-y-auto px-1">
            {principal ? (
              <>
                <OpcaoEmpresa e={principal} onEscolher={escolher} principal />
                {arvore.gerenciadas.length > 0 && (
                  <div className="ml-4 border-l border-slate-200 pl-2">
                    <p className="texto-aux px-2 pt-1 pb-0.5">Gerenciadas por {principal.nome}</p>
                    {arvore.gerenciadas.map((e) => (
                      <OpcaoEmpresa key={e.id} e={e} onEscolher={escolher} />
                    ))}
                  </div>
                )}
              </>
            ) : (
              empresas.map((e) => <OpcaoEmpresa key={e.id} e={e} onEscolher={escolher} />)
            )}
          </div>
          {souAdminDaConta && onNavigate && (
            <div className="mt-1 border-t border-slate-100 px-1 pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAberto(false);
                  onNavigate(comAba('assinatura', 'empresas'));
                }}
                className="nav-item px-3 py-2"
              >
                <Building2 aria-hidden="true" />
                <span>Empresas da conta</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/** Uma empresa no seletor: a principal com ícone de sede e selo; as gerenciadas, com selo cinza */
const OpcaoEmpresa: React.FC<{ e: EmpresaDoLogin; principal?: boolean; onEscolher: (id: string) => void }> = ({ e, principal, onEscolher }) => (
  <button
    type="button"
    role="menuitemradio"
    aria-checked={e.atual}
    onClick={() => onEscolher(e.id)}
    className={`nav-item px-3 py-2 ${e.atual ? 'nav-item-ativo' : ''}`}
  >
    {principal ? <Landmark aria-hidden="true" /> : <Building2 aria-hidden="true" />}
    <span className="min-w-0 flex-1 text-left">
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate">{e.nome}</span>
        {principal ? <span className="selo selo-info shrink-0">Principal</span> : e.principal === false && <span className="selo selo-neutro shrink-0">Gerenciada</span>}
      </span>
      <span className="texto-aux block">{nomePapel(e.papel)}</span>
    </span>
    {e.atual && <Check className="text-blue-600" aria-hidden="true" />}
  </button>
);

/**
 * Cabeçalho do sistema (seção 19): altura fixa de 64px (o cabeçalho das tabelas
 * gruda logo abaixo), ícones de 16px, avatar e contadores por classe.
 */
export const Header: React.FC<HeaderProps> = ({ currentView, onAbrirMenu, menuAberto, menuRecolhido, onNavigate }) => {
  const { currentUser, currentRole, supabaseUser, logout, podeDescartarPendencias, settings, terms, empresas, souAdminDaConta, isSupabaseConnected } = useApp();
  // Meu perfil fica no menu da conta, com o aviso de termos para você assinar (contexto pessoal)
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const termosParaAssinar = termosParaVoceAssinar(terms, currentUser?.id).length;
  const [showSwitchMenu, setShowSwitchMenu] = useState(false);
  const [trocarSenha, setTrocarSenha] = useState(false);
  const caixaConta = useRef<HTMLDivElement>(null);

  // Menu da conta fecha ao clicar fora ou com Esc
  useEffect(() => {
    if (!showSwitchMenu) return;
    const fora = (e: MouseEvent) => {
      if (caixaConta.current && !caixaConta.current.contains(e.target as Node)) setShowSwitchMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setShowSwitchMenu(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [showSwitchMenu]);

  const titulo = TITULO_VISTA[currentView as Vista] || 'Início';
  // 13.2: a aba do navegador mostra a empresa ativa
  const nomeEmpresa = empresas.find((e) => e.atual)?.nome || settings.nomeFantasia;
  useEffect(() => {
    document.title = [titulo, nomeEmpresa, 'Nexus'].filter(Boolean).join(' · ');
  }, [titulo, nomeEmpresa]);

  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const dataHoje = hoje.charAt(0).toUpperCase() + hoje.slice(1);
  const userAvatar = currentUser?.avatarUrl || supabaseUser?.avatarUrl;
  const papel = nomePapel(currentRole);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 sm:px-6 lg:pl-3">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onAbrirMenu}
          aria-label="Abrir menu"
          aria-controls="menu-principal"
          aria-expanded={menuAberto}
          className="btn-icone -ml-1 p-2 lg:hidden"
        >
          <Menu className="ico-lg" />
        </button>
        {empresas.length >= 2 ? (
          <SeletorEmpresa onNavigate={onNavigate} alinhado={!menuRecolhido} />
        ) : (
          <div className="flex shrink-0 items-center gap-2 lg:pl-3">
            <LogoEmpresa />
            <span className="hidden font-semibold tracking-tight whitespace-nowrap text-slate-900 sm:inline">
              Nexus
            </span>
          </div>
        )}
        {/* O título já aparece no topo de cada tela; aqui fica só para leitores de tela */}
        <h1 className="sr-only">{titulo}</h1>
        {/* 07/12: a data do dia fica no topo (saiu da barra do Início) */}
        <span className="hidden whitespace-nowrap text-sm text-slate-500 md:inline">{dataHoje}</span>
      </div>

      {/* 23/12: busca do topo com "Escanear etiqueta" (computador: campo; celular: ícones) */}
      <div className="flex shrink-0 items-center justify-end sm:min-w-0 sm:flex-1 sm:justify-center sm:px-2">
        <BuscaTopo />
      </div>

      <div className="flex shrink-0 items-center gap-1">
      <SinoNotificacoes onNavigate={onNavigate} />
      <div ref={caixaConta} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setShowSwitchMenu(!showSwitchMenu)}
          aria-haspopup="menu"
          aria-expanded={showSwitchMenu}
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 transition-colors hover:bg-slate-100"
        >
          {userAvatar ? (
            <img src={userAvatar} alt="" className="avatar" referrerPolicy="no-referrer" />
          ) : (
            <span className="avatar">{currentUser?.nome.charAt(0) || 'U'}</span>
          )}
          <span className="hidden text-left md:block">
            <span className="block max-w-[160px] truncate leading-tight font-semibold text-slate-900">
              {currentUser?.nome || supabaseUser?.nome || 'Usuário'}
            </span>
            <span className="texto-aux block leading-tight">{papel}</span>
          </span>
          {isTI && termosParaAssinar > 0 && (
            <span className="contador contador-atencao" title={`${plural(termosParaAssinar, 'termo')} para você assinar`}>
              {termosParaAssinar}
            </span>
          )}
          <ChevronDown className="ico text-slate-500" aria-hidden="true" />
          <span className="sr-only">Abrir menu da conta</span>
        </button>

        {showSwitchMenu && (
          <div role="menu" className="cartao absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-1.5rem)] py-2 shadow-lg">
            <div className="border-b border-slate-100 px-4 py-2">
              <p className="truncate font-semibold text-slate-900">{currentUser?.nome || supabaseUser?.nome}</p>
              <p className="texto-aux truncate">{currentUser?.email || supabaseUser?.email}</p>
              <p className="texto-aux mt-1 flex min-w-0 items-center gap-1">
                <Building2 className="ico-sm shrink-0" aria-hidden="true" />
                <span className="truncate">{nomeEmpresa || 'Empresa'}</span>
              </p>
              <span className="mt-2 flex flex-wrap gap-1">
                <span className={`selo ${isTI ? 'selo-info' : 'selo-neutro'}`}>{papel}</span>
                {souAdminDaConta && <span className="selo selo-ok">{RESPONSAVEL_CONTA}</span>}
              </span>
            </div>
            <div className="space-y-1 border-b border-slate-100 px-1 py-1">
              {onNavigate && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowSwitchMenu(false);
                    onNavigate('my_assets');
                  }}
                  className="nav-item px-3 py-2"
                >
                  <UserRound aria-hidden="true" />
                  <span className="flex-1">Meu perfil</span>
                  {termosParaAssinar > 0 && <span className="contador contador-atencao">{termosParaAssinar} para você assinar</span>}
                </button>
              )}
              {isSupabaseConnected && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowSwitchMenu(false);
                    setTrocarSenha(true);
                  }}
                  className="nav-item px-3 py-2"
                >
                  <KeyRound aria-hidden="true" />
                  <span>Trocar minha senha</span>
                </button>
              )}
              {/* Guia rápido (/guia) acessível de dentro do sistema; abre em outra
                  aba para não perder o que a pessoa está fazendo aqui */}
              <a
                href="/guia"
                target="_blank"
                rel="noreferrer"
                role="menuitem"
                onClick={() => setShowSwitchMenu(false)}
                className="nav-item px-3 py-2"
              >
                <BookOpen aria-hidden="true" />
                <span>Guia rápido</span>
              </a>
            </div>
            <div className="space-y-1 border-b border-slate-100 px-4 py-2">
              <p className="texto-aux">Aparência</p>
              <SeletorTema cheio />
            </div>
            <div className="px-1 pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowSwitchMenu(false);
                  void podeDescartarPendencias().then((ok) => ok && logout());
                }}
                className="nav-item nav-item-perigo px-3 py-2"
              >
                <LogOut aria-hidden="true" />
                <span>Sair</span>
              </button>
            </div>
          </div>
        )}
      </div>
      </div>
      {trocarSenha && <TrocarSenhaModal onClose={() => setTrocarSenha(false)} />}
    </header>
  );
};
