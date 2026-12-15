/**
 * 14/12 · Ficha do equipamento › bloco Monitoramento (só T.I.; some se o equipamento não tem agente):
 * status, dados do agente, disco, antivírus, acesso remoto pelo MeshCentral, vigilância, silenciar e eventos.
 */
import React, { useState } from 'react';
import { Activity, BellOff, FolderOpen, Monitor, SquareTerminal } from 'lucide-react';
import { useMonitoramento } from '../../hooks/useMonitoramento.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { avisar } from '../ui/dialogo.tsx';
import { TituloSecao } from '../ui/CartaoInfo.tsx';
import { Dado } from '../ui/Janela.tsx';
import { BarraUso } from './BarraUso.tsx';
import { JanelaSilenciar } from './JanelaSilenciar.tsx';
import type { Asset } from '../../types/index.ts';
import {
  descricaoVigilancia,
  linkMesh,
  dadosMeshDe,
  ROTULO_VIGILANCIA,
  rotuloEvento,
  detalheEvento,
  tempoRelativo,
  usoAtual,
  vigilanciaSugerida,
  type ModoRemoto,
  type Vigilancia,
} from '../../utils/monitoramento.ts';

const CHAVE_DICA = 'nexus-mesh-dica-vista';

export const MonitoramentoAtivo: React.FC<{ asset: Asset }> = ({ asset }) => {
  const { painel, trocarVigilancia, silenciar, removerSilencio } = useMonitoramento();
  const [silenciando, setSilenciando] = useState(false);
  const [dicaVista, setDicaVista] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_DICA) === '1';
    } catch {
      return true;
    }
  });

  const d = painel?.dispositivos.find((x) => x.ativoId === asset.id);
  if (!painel || !d) return null;

  const sugerida = vigilanciaSugerida(asset);
  const silencio = painel.silencios.find((s) => s.dispositivoId === d.id || (d.localId && s.localId === d.localId));
  const eventos = painel.eventos.filter((e) => e.dispositivoId === d.id).slice(0, 8);
  const alertas = painel.alertas.filter((a) => a.dispositivoId === d.id && a.status !== 'fechado');
  const disco = d.discoPct;
  const uso = usoAtual(d);
  const corDisco = disco == null ? '' : disco >= painel.config.discoAbrePct ? 'bg-red-500' : disco >= painel.config.discoFechaPct ? 'bg-amber-500' : 'bg-emerald-500';

  const abrir = (modo: ModoRemoto) => {
    const url = linkMesh(painel.config.meshUrl, d.nodeId, modo, window.location.href, dadosMeshDe(d));
    if (!url) return void avisar({ titulo: 'MeshCentral sem endereço', mensagem: 'O administrador informa o endereço em Monitoramento › Configurar.' });
    window.open(url, '_blank', 'noopener,noreferrer');
    try {
      localStorage.setItem(CHAVE_DICA, '1');
    } catch {
      /* sem armazenamento: a dica volta na próxima */
    }
    setDicaVista(true);
  };

  const mudarVigilancia = async (v: string) => {
    try {
      await trocarVigilancia(d.id, v === 'auto' ? null : (v as Vigilancia), sugerida);
    } catch (e) {
      await avisar({ titulo: 'Não foi possível', mensagem: mensagemDeErro(e) });
    }
  };

  return (
    <section className="cartao space-y-3 p-4" aria-label="Monitoramento">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TituloSecao icone={Activity}>Monitoramento</TituloSecao>
        <span className="flex items-center gap-2 text-sm">
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${d.online ? 'bg-emerald-500' : 'bg-red-500'}`} aria-hidden="true" />
          <span className="font-medium">{d.online ? 'Online' : d.online === false ? 'Offline' : 'Sem leitura'}</span>
          <span className="texto-aux">
            {d.online ? `atualizado ${tempoRelativo(d.ultimoContato)}` : `desde ${tempoRelativo(d.offlineDesde || d.ultimoContato).replace('há ', '')}`}
          </span>
          {silencio && <span className="selo selo-neutro">Silenciado</span>}
          {alertas.map((a) => (
            <span key={a.id} className={`selo ${a.gravidade === 'critico' ? 'selo-problema' : a.gravidade === 'atencao' ? 'selo-atencao' : 'selo-info'}`}>
              {a.tipo === 'disco' ? 'Disco' : a.tipo === 'memoria' ? 'Memória alta' : a.tipo === 'offline' ? 'Offline' : a.tipo === 'antivirus' ? 'Antivírus' : a.tipo === 'windows' ? 'Atualizações' : a.tipo === 'instavel' ? 'Instável' : 'Alerta'}
            </span>
          ))}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Dado rotulo="Sistema">{d.so}</Dado>
        <Dado rotulo="IP">
          <span className="font-mono">{d.ip}</span>
        </Dado>
        <Dado rotulo="Processador / RAM">{[d.cpu, d.ramGb ? `${d.ramGb} GB` : ''].filter(Boolean).join(' · ') || undefined}</Dado>
        <Dado rotulo="Antivírus">
          {d.antivirusOk == null ? undefined : <span className={`selo ${d.antivirusOk ? 'selo-ok' : 'selo-problema'}`}>{d.antivirusOk ? 'Ativo' : 'Desligado'}</span>}
        </Dado>
        {disco != null && (
          <Dado rotulo="Disco" className="col-span-2">
            <span className="flex items-center gap-2">
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200" role="meter" aria-valuenow={disco} aria-valuemin={0} aria-valuemax={100} aria-label="Uso do disco">
                <span className={`block h-full ${corDisco}`} style={{ width: `${Math.min(100, disco)}%` }} />
              </span>
              <span className="w-10 text-right font-medium">{disco}%</span>
            </span>
          </Dado>
        )}
        {uso?.ramPct != null && (
          <Dado rotulo="Memória em uso" className="col-span-2">
            <BarraUso pct={uso.ramPct} rotulo="Uso da memória" abre={painel.config.memAbrePct} fecha={painel.config.memFechaPct} />
          </Dado>
        )}
        {uso?.cpuPct != null && (
          <Dado rotulo="CPU em uso" className="col-span-2">
            <BarraUso pct={uso.cpuPct} rotulo="Uso da CPU" abre={101} fecha={101} />
          </Dado>
        )}
        {d.ultimaAtualizacaoWindows && <Dado rotulo="Última atualização">{new Date(`${d.ultimaAtualizacaoWindows}T12:00:00`).toLocaleDateString('pt-BR')}</Dado>}
        <Dado rotulo="Vigilância">
          <select value={d.vigilanciaManual ? d.vigilancia : 'auto'} onChange={(e) => void mudarVigilancia(e.target.value)} className="campo campo-sm" aria-label="Vigilância">
            <option value="auto">Automática ({ROTULO_VIGILANCIA[sugerida]})</option>
            {(Object.keys(ROTULO_VIGILANCIA) as Vigilancia[]).map((v) => (
              <option key={v} value={v}>
                {ROTULO_VIGILANCIA[v]}
              </option>
            ))}
          </select>
          <span className="texto-aux block">{descricaoVigilancia(d.vigilancia, painel.config)}</span>
        </Dado>
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => abrir('desktop')} className="btn btn-sm btn-primario">
          <Monitor /> Acesso remoto
        </button>
        <button type="button" onClick={() => abrir('terminal')} className="btn btn-sm btn-secundario">
          <SquareTerminal /> Terminal
        </button>
        <button type="button" onClick={() => abrir('arquivos')} className="btn btn-sm btn-secundario">
          <FolderOpen /> Arquivos
        </button>
        {silencio ? (
          <button
            type="button"
            onClick={() => void removerSilencio(silencio.id).catch((e) => avisar({ titulo: 'Não foi possível', mensagem: mensagemDeErro(e) }))}
            className="btn btn-sm btn-secundario"
          >
            Reativar alertas
          </button>
        ) : (
          <button type="button" onClick={() => setSilenciando(true)} className="btn btn-sm btn-secundario">
            <BellOff /> Silenciar
          </button>
        )}
      </div>
      {!dicaVista && <p className="ajuda">Abre o MeshCentral em outra aba: entre nele uma vez neste navegador.</p>}

      {eventos.length > 0 && (
        <div>
          <p className="rotulo">Eventos</p>
          <ul className="mt-1 space-y-1">
            {eventos.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-2 text-sm">
                <span className="texto-aux w-24 shrink-0">{tempoRelativo(e.em)}</span>
                <span className={e.ignorado ? 'text-slate-500' : 'text-slate-800'}>
                  {rotuloEvento(e.tipo)}
                  {e.detalhe && <span className="texto-aux"> · {detalheEvento(e.detalhe)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {silenciando && (
        <JanelaSilenciar alvo={`${asset.tag} · ${asset.nome}`} onSilenciar={(ate, motivo) => silenciar({ dispositivoId: d.id }, ate, motivo)} onFechar={() => setSilenciando(false)} />
      )}
    </section>
  );
};
