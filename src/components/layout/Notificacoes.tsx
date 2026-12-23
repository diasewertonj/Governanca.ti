/**
 * Sino de notificações no topo (lista das últimas, não lidas em destaque) e popups no canto
 * inferior direito, que somem sozinhos. "Abrir" leva ao chamado, ao processo ou à tela.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useNotificacoes } from '../../context/NotificacoesContext.tsx';
import { tempoRelativo, type Notificacao } from '../../utils/notificacoes.ts';

function useAbrir(onNavigate?: (v: string) => void) {
  const { setSelectedTicketIdForDetail, abrirProcesso, abrirFicha } = useApp();
  const { marcarLida } = useNotificacoes();
  return (n: Notificacao) => {
    marcarLida(n.id);
    const a = n.acao;
    if (!a) return;
    if (a.tipo === 'chamado') setSelectedTicketIdForDetail(a.id);
    else if (a.tipo === 'processo') abrirProcesso(a.id);
    // 23/12: aviso de pedido abre a ficha do próprio pedido (não a lista)
    else if (a.tipo === 'pedido') abrirFicha({ tipo: 'pedido', id: a.id });
    else onNavigate?.(a.vista);
  };
}

export const SinoNotificacoes: React.FC<{ onNavigate?: (v: string) => void }> = ({ onNavigate }) => {
  const { lista, naoLidas, marcarTodasLidas } = useNotificacoes();
  const abrir = useAbrir(onNavigate);
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        aria-haspopup="true"
        aria-expanded={aberto}
        aria-label={naoLidas ? `Notificações: ${naoLidas} não lidas` : 'Notificações'}
        title="Notificações"
        className="btn-icone relative p-2"
      >
        <Bell className="ico-lg" />
        {naoLidas > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[1.1rem] rounded-full bg-red-600 px-1 text-center text-[11px] font-semibold leading-[1.1rem] text-white">
            {naoLidas > 9 ? '9+' : naoLidas}
          </span>
        )}
      </button>
      {aberto && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-slate-200 bg-white text-left shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
            <span className="font-semibold text-slate-900">Notificações</span>
            {naoLidas > 0 && (
              <button type="button" onClick={marcarTodasLidas} className="link">
                Marcar todas como lidas
              </button>
            )}
          </div>
          {lista.length === 0 ? (
            <p className="px-3 py-6 text-center texto-aux">Nada por aqui. Avisos novos aparecem aqui e no canto da tela.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-auto">
              {lista.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setAberto(false);
                      abrir(n);
                    }}
                    className={`flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-slate-50 ${n.lida ? '' : 'bg-blue-50/60'}`}
                  >
                    {!n.lida && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-label="não lida" />}
                    {/* 23/12: título e texto quebram linha (o "…" escondia o código do pedido) */}
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words ${n.lida ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>{n.titulo}</span>
                      {n.texto && <span className="block break-words texto-aux">{n.texto}</span>}
                    </span>
                    <span className="shrink-0 texto-aux">{tempoRelativo(n.criadaEm)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export const PopupsNotificacoes: React.FC<{ onNavigate?: (v: string) => void }> = ({ onNavigate }) => {
  const { popups, fecharPopup } = useNotificacoes();
  const abrir = useAbrir(onNavigate);
  if (!popups.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" role="status" aria-live="polite">
      {popups.map((n) => (
        <div key={n.id} className="surgir pointer-events-auto rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
          <div className="flex items-start gap-2">
            <Bell className="ico mt-0.5 shrink-0 text-blue-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold text-slate-900">{n.titulo}</p>
              {/* Sem cortar no meio da linha: até 3 linhas, o texto inteiro fica no título ao passar o mouse */}
              {n.texto && (
                <p className="texto-aux line-clamp-3 break-words" title={n.texto}>
                  {n.texto}
                </p>
              )}
              {n.acao && (
                <button
                  type="button"
                  onClick={() => {
                    fecharPopup(n.id);
                    abrir(n);
                  }}
                  className="link mt-1"
                >
                  Abrir
                </button>
              )}
            </div>
            <button type="button" onClick={() => fecharPopup(n.id)} aria-label="Fechar aviso" className="btn-icone -mr-1 -mt-1">
              <X />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
