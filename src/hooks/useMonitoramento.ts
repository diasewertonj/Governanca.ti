/**
 * 14/12 · Monitoramento: um retrato só (aba Alertas, ficha do equipamento e Configurações).
 * Com banco: monitor_painel() a cada minuto enquanto alguma tela usa; as ações chamam as funções
 * do banco e releem. Sem banco (demonstração): dados de exemplo em memória até recarregar a página.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { isSupabaseConfigured } from '../services/supabase.ts';
import { mensagemDeErro } from '../services/supabaseDb.ts';
import {
  arquivarDispositivoDb,
  fecharAlertaDb,
  gerarChaveMonitorDb,
  lerFichaDb,
  lerPainelMonitorDb,
  passarFichaDb,
  removerSilencioDb,
  salvarConfigMonitorDb,
  silenciarDb,
  trocarVigilanciaDb,
  vincularDispositivoDb,
  vincularFichaNovaDb,
  virarChamadoDb,
} from '../services/monitorDb.ts';
import { fichaDemo, montarDemoMonitor } from '../data/demoMonitoramento.ts';
import { useApp } from '../context/AppContext.tsx';
import { alertasAbertos, daEmpresa, ROTULO_ESCOPO_MONITOR, type AlertaMonitor, type DispositivoMonitor, type FichaMaquina, type PainelMonitor, type RegrasMonitor, type Vigilancia } from '../utils/monitoramento.ts';

const demo = !isSupabaseConfigured;

let painel: PainelMonitor | null = demo ? montarDemoMonitor() : null;
let erro: string | null = null;
let lidoEm = 0;
let carregando: Promise<void> | null = null;
const ouvintes = new Set<() => void>();
let instantaneo: { painel: PainelMonitor | null; erro: string | null } = { painel, erro };

function publicar(p: PainelMonitor | null, e: string | null = null) {
  painel = p;
  erro = e;
  instantaneo = { painel, erro };
  ouvintes.forEach((f) => f());
}

function recarregar(): Promise<void> {
  if (demo) return Promise.resolve();
  if (!carregando) {
    carregando = lerPainelMonitorDb()
      .then((p) => {
        lidoEm = Date.now();
        publicar(p);
      })
      .catch((e) => publicar(painel, mensagemDeErro(e)))
      .finally(() => {
        carregando = null;
      });
  }
  return carregando;
}

const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};

/** Demonstração: aplica a mudança no retrato em memória */
const mudarDemo = (f: (p: PainelMonitor) => PainelMonitor) => painel && publicar(f(painel));
const idDemo = (prefixo: string) => `${prefixo}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * Contador do menu: alertas abertos da CONTA INTEIRA (o mesmo retrato do
 * Início e da tela Monitoramento). A aba Alertas de Chamados mostra só a
 * empresa ativa — escopos rotulados em utils/monitoramento.
 */
export function useQtdAlertasConta(ativo: boolean): number {
  const { painelConta } = useMonitoramento(ativo);
  if (!ativo || !painelConta) return 0;
  return alertasAbertos(painelConta.alertas, painelConta.dispositivos).length;
}

/** Usa o monitoramento (só para a T.I.: as funções do banco recusam os outros perfis) */
export function useMonitoramento(ativo = true) {
  const estado = useSyncExternalStore(assinar, () => instantaneo);
  const { createTicket, currentUser, departments, refreshSupabaseData, empresas } = useApp();
  const empresaAtiva = empresas.find((e) => e.atual)?.id;
  // Retrato de outra empresa (trocou no seletor): não serve; relê
  const trocouEmpresa = !demo && Boolean(estado.painel?.empresaAtual && empresaAtiva && estado.painel.empresaAtual !== empresaAtiva);

  useEffect(() => {
    if (demo || !ativo) return;
    if (trocouEmpresa) {
      lidoEm = 0;
      publicar(null);
    }
    if (Date.now() - lidoEm > 30000) void recarregar();
    const t = window.setInterval(() => void recarregar(), 60000);
    return () => window.clearInterval(t);
  }, [ativo, trocouEmpresa]);

  const painelConta = trocouEmpresa ? null : estado.painel;
  const painelEmpresa = useMemo(() => (painelConta ? daEmpresa(painelConta) : null), [painelConta]);

  /** Vira chamado e devolve o id do chamado (null se não deu) */
  const virarChamado = useCallback(
    async (alerta: AlertaMonitor): Promise<string | null> => {
      if (!demo) {
        const id = await virarChamadoDb(alerta.id);
        await Promise.all([refreshSupabaseData(), recarregar()]);
        return id;
      }
      if (alerta.chamadoId) return alerta.chamadoId;
      if (!currentUser) return null;
      const dispositivo = painel?.dispositivos.find((d) => d.id === alerta.dispositivoId);
      const criado = await createTicket({
        tipo: 'suporte',
        solicitanteId: currentUser.id,
        solicitanteNome: currentUser.nome,
        solicitanteEmail: currentUser.email,
        solicitanteCargo: currentUser.cargo,
        solicitanteSetorNome: departments.find((d) => d.id === currentUser.setorId)?.nome || 'T.I.',
        ativoId: dispositivo?.ativoId,
        titulo: `Alerta: ${alerta.titulo}`.slice(0, 150),
        categoria: alerta.tipo === 'queda_geral' || alerta.tipo === 'instavel' ? 'Rede / VPN / Wi-Fi' : 'Hardware / Equipamento',
        prioridade: alerta.gravidade === 'critico' ? 'critica' : alerta.gravidade === 'atencao' ? 'alta' : 'media',
        status: 'aberto',
        descricao: `${alerta.detalhe || alerta.titulo}\nAberto pelo monitoramento.`,
        anexos: [],
      });
      if (!criado) return null;
      mudarDemo((p) => ({ ...p, alertas: p.alertas.map((a) => (a.id === alerta.id ? { ...a, chamadoId: criado.id } : a)) }));
      return criado.id;
    },
    [createTicket, currentUser, departments, refreshSupabaseData]
  );

  const fecharAlerta = useCallback(async (alertaId: string) => {
    if (!demo) {
      await fecharAlertaDb(alertaId);
      return recarregar();
    }
    mudarDemo((p) => ({
      ...p,
      alertas: p.alertas.map((a) => (a.id === alertaId ? { ...a, status: 'fechado', fechadoEm: new Date().toISOString() } : a)),
    }));
  }, []);

  const silenciar = useCallback(async (alvo: { alertaId?: string; dispositivoId?: string; localId?: string }, ate: Date, motivo: string) => {
    if (!demo) {
      await silenciarDb(alvo, ate, motivo);
      return recarregar();
    }
    mudarDemo((p) => {
      const alerta = p.alertas.find((a) => a.id === alvo.alertaId);
      const dispositivoId = alvo.dispositivoId || alerta?.dispositivoId;
      const localId = dispositivoId ? undefined : alvo.localId || alerta?.localId;
      return {
        ...p,
        silencios: [...p.silencios, { id: idDemo('ms'), dispositivoId, localId, ate: ate.toISOString(), motivo: motivo || undefined }],
        alertas: p.alertas.map((a) =>
          a.status === 'aberto' && (a.id === alvo.alertaId || (dispositivoId && a.dispositivoId === dispositivoId) || (localId && a.localId === localId))
            ? { ...a, status: 'silenciado' }
            : a
        ),
      };
    });
  }, []);

  const removerSilencio = useCallback(async (silencioId: string) => {
    if (!demo) {
      await removerSilencioDb(silencioId);
      return recarregar();
    }
    mudarDemo((p) => {
      const s = p.silencios.find((x) => x.id === silencioId);
      return {
        ...p,
        silencios: p.silencios.filter((x) => x.id !== silencioId),
        alertas: p.alertas.map((a) =>
          a.status === 'silenciado' && s && ((s.dispositivoId && a.dispositivoId === s.dispositivoId) || (s.localId && a.localId === s.localId))
            ? { ...a, status: 'aberto' }
            : a
        ),
      };
    });
  }, []);

  const trocarVigilancia = useCallback(async (dispositivoId: string, vigilancia: Vigilancia | null, sugerida: Vigilancia) => {
    if (!demo) {
      await trocarVigilanciaDb(dispositivoId, vigilancia);
      return recarregar();
    }
    mudarDemo((p) => ({
      ...p,
      dispositivos: p.dispositivos.map((d) => (d.id === dispositivoId ? { ...d, vigilancia: vigilancia || sugerida, vigilanciaManual: Boolean(vigilancia) } : d)),
    }));
  }, []);

  const vincular = useCallback(async (dispositivoId: string, ativoId: string | null) => {
    if (!demo) {
      await vincularDispositivoDb(dispositivoId, ativoId);
      return recarregar();
    }
    mudarDemo((p) => ({
      ...p,
      dispositivos: p.dispositivos.map((d) => (d.id === dispositivoId ? { ...d, ativoId: ativoId || undefined } : d)),
      alertas: p.alertas.map((a) =>
        a.dispositivoId === dispositivoId && a.tipo === 'sem_ficha' && ativoId ? { ...a, status: 'fechado', fechadoEm: new Date().toISOString() } : a
      ),
    }));
  }, []);

  /** "Nome repetido": a ficha da máquina gêmea passa para esta */
  const passarFicha = useCallback(async (dispositivoId: string) => {
    if (!demo) {
      await passarFichaDb(dispositivoId);
      return recarregar();
    }
    mudarDemo((p) => {
      const nova = p.dispositivos.find((d) => d.id === dispositivoId);
      const gemea = p.dispositivos.find((d) => d.id !== dispositivoId && d.ativoId && d.nome === nova?.nome);
      if (!nova || !gemea) return p;
      return {
        ...p,
        dispositivos: p.dispositivos.map((d) =>
          d.id === nova.id ? { ...d, ativoId: gemea.ativoId } : d.id === gemea.id ? { ...d, ativoId: undefined } : d
        ),
        alertas: p.alertas.map((a) => (a.dispositivoId === nova.id && a.tipo === 'nome_repetido' ? { ...a, status: 'fechado', fechadoEm: new Date().toISOString() } : a)),
      };
    });
  }, []);

  /** Ficha criada com os dados do agente: liga ao dispositivo (o "sem ficha" fecha) */
  const vincularFichaNova = useCallback(async (dispositivoId: string, ativoId: string) => {
    if (!demo) {
      await vincularFichaNovaDb(dispositivoId, ativoId);
      return recarregar();
    }
    mudarDemo((p) => ({
      ...p,
      dispositivos: p.dispositivos.map((d) => (d.id === dispositivoId ? { ...d, ativoId } : d)),
      alertas: p.alertas.map((a) =>
        a.dispositivoId === dispositivoId && a.tipo === 'sem_ficha' ? { ...a, status: 'fechado', fechadoEm: new Date().toISOString() } : a
      ),
      eventos: [{ id: idDemo('me'), dispositivoId, tipo: 'vinculado', detalhe: 'Ficha criada com os dados do agente', ignorado: false, em: new Date().toISOString() }, ...p.eventos],
    }));
  }, []);

  /** Arquiva/desarquiva registro órfão sem ficha (decisão 10): some de lista, contadores e alertas */
  const arquivar = useCallback(async (dispositivoId: string, arquivarRegistro = true) => {
    if (!demo) {
      await arquivarDispositivoDb(dispositivoId, arquivarRegistro);
      return recarregar();
    }
    mudarDemo((p) => ({
      ...p,
      dispositivos: p.dispositivos.map((d) =>
        d.id === dispositivoId ? { ...d, arquivadoEm: arquivarRegistro ? new Date().toISOString() : undefined } : d
      ),
      alertas: arquivarRegistro
        ? p.alertas.map((a) =>
            a.dispositivoId === dispositivoId && a.status !== 'fechado'
              ? { ...a, status: 'fechado' as const, fechadoEm: new Date().toISOString() }
              : a
          )
        : p.alertas,
      eventos: [
        {
          id: idDemo('me'),
          dispositivoId,
          tipo: arquivarRegistro ? 'arquivado' : 'desarquivado',
          detalhe: arquivarRegistro ? 'Registro órfão arquivado pela T.I.' : 'Registro desarquivado pela T.I.',
          ignorado: false,
          em: new Date().toISOString(),
        },
        ...p.eventos,
      ],
    }));
  }, []);

  const salvarConfig = useCallback(async (meshUrl: string, regras: RegrasMonitor, agenteLink = '') => {
    if (!demo) {
      await salvarConfigMonitorDb(meshUrl, regras, agenteLink);
      return recarregar();
    }
    mudarDemo((p) => ({ ...p, config: { ...p.config, ...regras, meshUrl: meshUrl.trim().replace(/\/+$/, '') || undefined, agenteLink: agenteLink.trim() || undefined } }));
  }, []);

  /** A chave aparece uma vez: quem chamou mostra e esquece */
  const gerarChave = useCallback(async (): Promise<string> => {
    if (!demo) {
      const chave = await gerarChaveMonitorDb();
      await recarregar();
      return chave;
    }
    const chave = `nxm_${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;
    mudarDemo((p) => ({ ...p, config: { ...p.config, temChave: true, chavePrefixo: chave.slice(0, 10), chaveGeradaEm: new Date().toISOString() } }));
    return chave;
  }, []);

  return {
    /** Só a empresa ativa (aba Alertas, ficha, Configurações) */
    painel: painelEmpresa,
    /** Na principal, todas as empresas da conta (menu Monitoramento e Início) */
    painelConta,
    /** Alertas abertos por escopo (conta única: alertasAbertos) + rótulos para a tela */
    alertas: {
      contaInteira: painelConta ? alertasAbertos(painelConta.alertas, painelConta.dispositivos).length : 0,
      empresaAtiva: painelEmpresa ? alertasAbertos(painelEmpresa.alertas, painelEmpresa.dispositivos).length : 0,
      rotuloConta: ROTULO_ESCOPO_MONITOR.conta_inteira,
      rotuloEmpresa: ROTULO_ESCOPO_MONITOR.empresa_ativa,
    },
    erro: estado.erro,
    vincularFichaNova,
    recarregar,
    virarChamado,
    fecharAlerta,
    silenciar,
    removerSilencio,
    trocarVigilancia,
    arquivar,
    vincular,
    passarFicha,
    salvarConfig,
    gerarChave,
  };
}

/** Ficha completa da máquina aberta (abas Hardware, Segurança, Usuários…). Relê a cada minuto enquanto aberta. */
export function useFichaMaquina(d: DispositivoMonitor | null): { ficha: FichaMaquina | null; erro: string | null; carregando: boolean } {
  const id = d?.id;
  const [estado, setEstado] = useState<{ id?: string; ficha: FichaMaquina | null; erro: string | null }>({ ficha: null, erro: null });
  useEffect(() => {
    if (!id) return;
    if (demo) return;
    let vivo = true;
    const ler = () =>
      lerFichaDb(id)
        .then((f) => vivo && setEstado({ id, ficha: f, erro: null }))
        .catch((e) => vivo && setEstado({ id, ficha: null, erro: mensagemDeErro(e) }));
    void ler();
    const t = window.setInterval(() => void ler(), 60000);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [id]);
  if (!d) return { ficha: null, erro: null, carregando: false };
  if (demo) return { ficha: fichaDemo(d), erro: null, carregando: false };
  const atual = estado.id === d.id;
  return { ficha: atual ? estado.ficha : null, erro: atual ? estado.erro : null, carregando: !atual };
}