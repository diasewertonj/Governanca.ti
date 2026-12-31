/**
 * Notificações: escuta o Realtime do Supabase (chamados, mensagens, termos e pedidos), relê
 * os dados e compara o antes e o depois para avisar só as novidades de cada pessoa.
 * A lista (com "lida") fica neste navegador; os popups somem sozinhos.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from './AppContext.tsx';
import { useCompras } from './ComprasContext.tsx';
import { supabase } from '../services/supabase.ts';
import { esperaPorMim, vezDoPedido } from '../utils/compras.ts';
import { termosParaVoceAssinar } from '../utils/termos.ts';
import { novidades, pendenciasDesdeVisita, vistosDe, type Foto, type Notificacao, type VistosChamados } from '../utils/notificacoes.ts';
import { aguardandoSolicitante, pendenciaDoSolicitante } from '../utils/atendimento.ts';
import { pendenciasTermo } from '../utils/inventario.ts';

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
  const { tickets, terms, employees, assets, settings, currentUser, currentRole, refreshSupabaseData } = useApp();
  const { pedidos, recarregarCompras, carregarMensagens } = useCompras();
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
          status: t.status,
          tecnicoId: t.tecnicoResponsavelId,
          aguardandoVoce: aguardandoSolicitante(t),
          avaliar: pendenciaDoSolicitante(t, currentUser?.id) === 'avaliar',
          resolvidoEm: t.resolucao?.resolvidoEm || t.dataResolucao,
        };
      }),
      termosParaAssinar: termosParaVoceAssinar(terms, currentUser?.id).map((t) => ({ id: t.id, codigo: t.codigo })),
      pedidosParaMim: pedidos
        .filter((p) => esperaPorMim(p, currentRole, currentUser?.id))
        .map((p) => ({ id: p.id, codigo: p.codigo, titulo: p.titulo, status: p.status, vez: vezDoPedido(p) })),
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

  // 22/12: o que mudou nos meus chamados desde a última visita (resposta da T.I., "aguardando
  // você", "avalie") — antes o sino só avisava o que chegasse com a pessoa logada
  useEffect(() => {
    const eu = currentUser?.id;
    if (!eu || (foto.chamados.length === 0 && foto.pedidosParaMim.length === 0)) return;
    const chaveVistos = `nexus_notif_vistos_${eu}`;
    const vistos = ((): VistosChamados | null => {
      try {
        const salvo = localStorage.getItem(chaveVistos);
        return salvo ? (JSON.parse(salvo) as VistosChamados) : null;
      } catch {
        return null;
      }
    })();
    const novas = pendenciasDesdeVisita(vistos, foto, { id: eu, papel: currentRole }, new Date().toISOString());
    try {
      localStorage.setItem(chaveVistos, JSON.stringify(vistosDe(foto)));
    } catch {
      /* sem armazenamento: avisa de novo na próxima carga */
    }
    const ja = new Set(listaRef.current.map((n) => n.id));
    const frescas = novas.filter((n) => !ja.has(n.id));
    if (!frescas.length) return;
    const nova = [...frescas, ...listaRef.current].slice(0, MAX_LISTA);
    listaRef.current = nova;
    gravarLista(chave, nova);
    // Sem cancelar na limpeza: os "vistos" já foram gravados, então este é o único aviso
    window.setTimeout(() => {
      setLista(listaRef.current);
      setPopups((p) => [...frescas, ...p].slice(0, 3));
      for (const n of frescas) window.setTimeout(() => setPopups((p) => p.filter((x) => x.id !== n.id)), TEMPO_POPUP_MS);
    }, 0);
  }, [foto, currentUser?.id, currentRole, chave]);

  // Aviso direto (eventos que já trazem o que aconteceu, como a mensagem do pedido)
  const avisarAgora = (n: Notificacao) => {
    if (listaRef.current.some((x) => x.id === n.id)) return;
    const nova = [n, ...listaRef.current].slice(0, MAX_LISTA);
    listaRef.current = nova;
    gravarLista(chave, nova);
    setLista(nova);
    // No máximo 3 avisos de canto ao mesmo tempo (não cobrem a tela); cada um fecha sozinho
    setPopups((p) => [n, ...p].slice(0, 3));
    window.setTimeout(() => setPopups((p) => p.filter((x) => x.id !== n.id)), TEMPO_POPUP_MS);
  };

  // Realtime: qualquer mudança nas tabelas relê os dados (agrupando rajadas)
  const refreshRef = useRef({ refreshSupabaseData, recarregarCompras, carregarMensagens, pedidos, avisarAgora });
  useEffect(() => {
    refreshRef.current = { refreshSupabaseData, recarregarCompras, carregarMensagens, pedidos, avisarAgora };
  });
  // Revisão de usabilidade: pessoa com equipamento e sem nenhum termo gerado avisa a T.I. (uma vez por pessoa)
  const ehTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const semTermoGerado = useMemo(
    () =>
      ehTI
        ? pendenciasTermo(employees, { ativos: assets, termos: terms, chamados: tickets, cfg: settings.termoExige })
            .filter((p) => !p.termoVigente && p.semTermo.length > 0)
            // Quem já saiu (ou está saindo pelo desligamento) não gera aviso de termo de entrega
            .filter((p) => {
              const e = employees.find((x) => x.id === p.colaboradorId);
              return !!e && e.status !== 'desligado';
            })
            .map((p) => ({ id: p.colaboradorId, nome: employees.find((e) => e.id === p.colaboradorId)?.nome || 'Colaborador', itens: p.semTermo.length }))
        : [],
    [ehTI, employees, assets, terms, tickets, settings.termoExige]
  );
  useEffect(() => {
    // Só com a pessoa logada conhecida (a lista de "já avisados" é por pessoa)
    if (!semTermoGerado.length || !currentUser?.id) return;
    const t = window.setTimeout(() => {
      // Um aviso só, agrupado, para quem ainda não foi avisado (antes era um por pessoa e cobria a tela)
      const ja = new Set(listaRef.current.flatMap((n) => (n.id.startsWith('sem-termo:') ? n.id.slice(10).split(',') : [])));
      const novos = semTermoGerado.filter((p) => !ja.has(p.id));
      if (!novos.length) return;
      const um = novos.length === 1 ? novos[0] : null;
      refreshRef.current.avisarAgora({
        id: `sem-termo:${novos.map((p) => p.id).join(',')}`,
        titulo: um ? `Termo a gerar: ${um.nome}` : `Termos a gerar: ${novos.length} pessoas`,
        texto: um
          ? `Está com ${um.itens} ${um.itens === 1 ? 'equipamento' : 'equipamentos'} e ainda não tem termo de responsabilidade.`
          : `${novos.map((p) => p.nome).join(', ')}: com equipamento e sem termo de responsabilidade.`,
        criadaEm: new Date().toISOString(),
        acao: { tipo: 'vista', vista: 'collaborators' },
      });
      // A tela muda antes de o banco confirmar: espera para não avisar de uma entrega que foi recusada e desfeita
    }, 4000);
    return () => window.clearTimeout(t);
  }, [semTermoGerado, currentUser?.id]);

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
      canal.on('postgres_changes', { event: '*', schema: 'public', table: tabela }, () => reler(1500));
    // Conversa do pedido de compra: atualiza a conversa aberta e avisa (a RLS só entrega o que a pessoa pode ler)
    canal.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pedido_mensagens' }, (payload: unknown) => {
      const m = (payload as { new?: { id: string; pedido_id: string; autor_id?: string; texto?: string } }).new;
      if (!m?.pedido_id) return;
      const r = refreshRef.current;
      void r.carregarMensagens(m.pedido_id);
      if (m.autor_id && m.autor_id === meuId) return;
      const ped = r.pedidos.find((p) => p.id === m.pedido_id);
      r.avisarAgora({
        id: `pmsg:${m.id}`,
        titulo: `Nova mensagem no pedido ${ped?.codigo || ''}`.trim(),
        texto: (m.texto || ped?.titulo || '').slice(0, 120),
        criadaEm: new Date().toISOString(),
        acao: { tipo: 'pedido', id: m.pedido_id },
      });
    });
    let caiu = false;
    canal.subscribe((status: string) => {
      if (status === 'SUBSCRIBED') {
        // Voltou depois de cair: o que chegou no intervalo não veio pelo canal
        if (caiu) reler(0);
        caiu = false;
        return;
      }
      caiu = true;
      console.warn('[Nexus] notificações em tempo real:', status);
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
