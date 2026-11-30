/**
 * Notificações: escuta o Realtime do Supabase (chamados, mensagens, termos e pedidos), relê
 * os dados e compara o antes e o depois para avisar só as novidades de cada pessoa.
 * A lista (com "lida") fica neste navegador; os popups somem sozinhos.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from './AppContext.tsx';
import { useCompras } from './ComprasContext.tsx';
import { supabase } from '../services/supabase.ts';
import { esperaPorMim } from '../utils/compras.ts';
import { termoAberto, termoContestadoAberto } from '../utils/termos.ts';
import { novidades, type Foto, type Notificacao } from '../utils/notificacoes.ts';

interface NotificacoesContextType {
  lista: Notificacao[];
  naoLidas: number;
  popups: Notificacao[];
  marcarTodasLidas: () => void;
  marcarLida: (id: string) => void;
  fecharPopup: (id: string) => void;
}

const Ctx = createContext<NotificacoesContextType | null>(null);
const MAX_LISTA = 40;
const TEMPO_POPUP_MS = 8000;

const lerLista = (chave: string): Notificacao[] => {
  try {
    const v = JSON.parse(localStorage.getItem(chave) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const gravarLista = (chave: string, l: Notificacao[]) => {
  try {
    localStorage.setItem(chave, JSON.stringify(l.slice(0, MAX_LISTA)));
  } catch {
    /* navegador sem armazenamento: a lista vale só nesta aba */
  }
};

export const NotificacoesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { tickets, terms, currentUser, currentRole, refreshSupabaseData } = useApp();
  const { pedidos, recarregarCompras } = useCompras();
  const chave = `nexus_notificacoes_${currentUser?.id || 'anon'}`;
  const [lista, setLista] = useState<Notificacao[]>(() => lerLista(chave));
  const [chaveAtual, setChaveAtual] = useState(chave);
  const [popups, setPopups] = useState<Notificacao[]>([]);

  // Trocou de usuário: carrega a lista dele (ajuste durante a renderização, sem efeito)
  if (chaveAtual !== chave) {
    setChaveAtual(chave);
    setLista(lerLista(chave));
  }

  // Foto do que interessa às notificações (o mesmo critério dos contadores do menu)
  const foto: Foto = useMemo(
    () => ({
      chamados: tickets.map((t) => {
        const m = t.mensagens?.[t.mensagens.length - 1];
        return {
          id: t.id,
          codigo: t.codigo,
          titulo: t.titulo,
          tipo: t.tipo,
          solicitanteId: t.solicitanteId,
          ultimaMsg: m ? { id: m.id, autorId: m.autorId, autorNome: m.autorNome, interna: m.ehNotaInterna } : undefined,
        };
      }),
      termosParaAssinar: terms
        .filter((t) => t.colaboradorId === currentUser?.id && termoAberto(t) && !t.aceiteColaboradorEm && !termoContestadoAberto(t))
        .map((t) => ({ id: t.id, codigo: t.codigo })),
      pedidosParaMim: pedidos
        .filter((p) => esperaPorMim(p, currentRole, currentUser?.id))
        .map((p) => ({ id: p.id, codigo: p.codigo, titulo: p.titulo, status: p.status })),
    }),
    [tickets, terms, pedidos, currentRole, currentUser?.id]
  );
  const fotoRef = useRef(foto);
  const listaRef = useRef(lista);
  useEffect(() => {
    listaRef.current = lista;
  }, [lista]);
  // "Antes" de uma atualização vinda do Realtime; enquanto existir, cada nova foto é comparada
  const antesRef = useRef<{ foto: Foto; ate: number } | null>(null);

  useEffect(() => {
    fotoRef.current = foto;
    const antes = antesRef.current;
    if (!antes) return;
    if (Date.now() > antes.ate) {
      antesRef.current = null;
      return;
    }
    const novas = novidades(antes.foto, foto, { id: currentUser?.id, papel: currentRole }, new Date().toISOString());
    const ja = new Set(listaRef.current.map((n) => n.id));
    const frescas = novas.filter((n) => !ja.has(n.id));
    if (!frescas.length) return;
    const nova = [...frescas, ...listaRef.current].slice(0, MAX_LISTA);
    listaRef.current = nova;
    gravarLista(chave, nova);
    // Fora do corpo do efeito (uma vez só por novidade)
    const t = window.setTimeout(() => {
      setLista(nova);
      setPopups((p) => [...frescas, ...p].slice(0, 4));
      for (const n of frescas) window.setTimeout(() => setPopups((p) => p.filter((x) => x.id !== n.id)), TEMPO_POPUP_MS);
    }, 0);
    return () => window.clearTimeout(t);
  }, [foto, currentUser?.id, currentRole, chave]);

  // Realtime: qualquer mudança nas tabelas relê os dados (agrupando rajadas)
  const refreshRef = useRef({ refreshSupabaseData, recarregarCompras });
  useEffect(() => {
    refreshRef.current = { refreshSupabaseData, recarregarCompras };
  }, [refreshSupabaseData, recarregarCompras]);
  // Depende só do id: o objeto da pessoa muda a cada releitura e refazia a inscrição sem parar
  const meuId = currentUser?.id;
  useEffect(() => {
    if (!supabase || !meuId) return;
    let timer: number | undefined;
    let ultimaLeitura = Date.now();
    const reler = (atraso: number) => {
      // Guarda o "antes" uma vez por rajada e relê depois do atraso
      if (!antesRef.current) antesRef.current = { foto: fotoRef.current, ate: Date.now() + 20000 };
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        ultimaLeitura = Date.now();
        void Promise.all([refreshRef.current.refreshSupabaseData(), refreshRef.current.recarregarCompras()]);
      }, atraso);
    };
    // Nome único por montagem: reaproveitar o mesmo nome pegava o canal que estava sendo fechado
    const canal = supabase.channel(`nexus-notificacoes-${meuId}-${Math.random().toString(36).slice(2, 8)}`);
    for (const tabela of ['chamados', 'chamado_mensagens', 'termos_responsabilidade', 'pedidos_compra'])
      canal.on('postgres_changes' as never, { event: '*', schema: 'public', table: tabela } as never, () => reler(1500));
    canal.subscribe((status: string) => {
      if (status !== 'SUBSCRIBED') console.warn('[Nexus] notificações em tempo real:', status);
    });
    // Segurança extra: ao voltar para a aba depois de 1 min, confere se há novidades
    const aoVoltar = () => {
      if (document.visibilityState === 'visible' && Date.now() - ultimaLeitura > 60000) reler(0);
    };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
      void supabase!.removeChannel(canal);
    };
  }, [meuId]);

  const atualizar = useCallback(
    (f: (l: Notificacao[]) => Notificacao[]) =>
      setLista((atual) => {
        const nova = f(atual);
        gravarLista(chave, nova);
        return nova;
      }),
    [chave]
  );

  const valor: NotificacoesContextType = {
    lista,
    naoLidas: lista.filter((n) => !n.lida).length,
    popups,
    marcarTodasLidas: () => atualizar((l) => l.map((n) => ({ ...n, lida: true }))),
    marcarLida: (id) => atualizar((l) => l.map((n) => (n.id === id ? { ...n, lida: true } : n))),
    fecharPopup: (id) => setPopups((p) => p.filter((x) => x.id !== id)),
  };
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
};

export function useNotificacoes(): NotificacoesContextType {
  const c = useContext(Ctx);
  if (!c) throw new Error('useNotificacoes fora do NotificacoesProvider');
  return c;
}
