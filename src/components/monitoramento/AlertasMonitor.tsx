/**
 * 14/12 · Central de chamados › Alertas (Mix A+B): 3 números, fila por gravidade e as ações
 * Virar chamado / Silenciar / Fechar / abrir a ficha. Silenciados e informativos recolhidos.
 */
import React, { useMemo, useState } from 'react';
import { Activity, BellOff, ChevronDown, ExternalLink, MonitorCheck, ShieldCheck, Ticket as IconeChamado, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useMonitoramento } from '../../hooks/useMonitoramento.ts';
import { useLocais } from '../../hooks/useImobilizado.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { confirmar, avisar } from '../ui/dialogo.tsx';
import { Vazio } from '../ui/Tela.tsx';
import { JanelaSilenciar } from './JanelaSilenciar.tsx';
import { comAba, pedirNavegacao } from '../../utils/navegacao.ts';
import {
  alertasVisiveis,
  dispositivosAtivos,
  numerosPainel,
  ordenarAlertas,
  ROTULO_GRAVIDADE,
  SELO_GRAVIDADE,
  tempoRelativo,
  type AlertaMonitor,
  type GravidadeAlerta,
} from '../../utils/monitoramento.ts';

/** Contador da aba: alertas abertos (crítico e atenção) */
export function useQtdAlertas(ativo: boolean): number {
  const { painel } = useMonitoramento(ativo);
  if (!ativo || !painel) return 0;
  return numerosPainel(painel).abertos;
}

const Numero: React.FC<{ rotulo: string; valor: React.ReactNode; sub?: string; tom?: 'problema' | 'atencao' | 'ok'; icone: React.ReactNode }> = ({
  rotulo,
  valor,
  sub,
  tom,
  icone,
}) => (
  <div
    className="flex items-center gap-3 rounded-xl border px-4 py-3"
    style={{ background: tom ? `var(--${tom}-fundo)` : 'var(--cor-superficie)', borderColor: tom ? `var(--${tom}-borda)` : 'var(--cor-borda)' }}
  >
    <span className="text-slate-500" aria-hidden="true">
      {icone}
    </span>
    <div className="min-w-0">
      <p className="texto-aux">{rotulo}</p>
      <p className="text-xl font-semibold text-slate-900">{valor}</p>
      {sub && <p className="texto-aux">{sub}</p>}
    </div>
  </div>
);

export const AlertasMonitor: React.FC = () => {
  const { assets, setSelectedAssetIdFor360, setSelectedTicketIdForDetail, currentRole } = useApp();
  const { painel, erro, virarChamado, fecharAlerta, silenciar, removerSilencio } = useMonitoramento();
  const { locais } = useLocais();
  const [local, setLocal] = useState('todos');
  const [gravidade, setGravidade] = useState<'todas' | GravidadeAlerta>('todas');
  const [silenciando, setSilenciando] = useState<AlertaMonitor | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const dispositivo = (id?: string) => painel?.dispositivos.find((d) => d.id === id);
  const ativoDe = (a: AlertaMonitor) => assets.find((x) => x.id === dispositivo(a.dispositivoId)?.ativoId);
  const localDe = (a: AlertaMonitor) => a.localId || dispositivo(a.dispositivoId)?.localId || ativoDe(a)?.localId;
  const nomeLocal = (id?: string) => locais.find((l) => l.id === id)?.nome;

  const alertas = useMemo(() => (painel ? alertasVisiveis(painel.alertas, painel.dispositivos) : []), [painel]);
  const filtrar = (lista: AlertaMonitor[]) =>
    ordenarAlertas(lista.filter((a) => (gravidade === 'todas' || a.gravidade === gravidade) && (local === 'todos' || localDe(a) === local)));
  const abertos = filtrar(alertas.filter((a) => a.status === 'aberto' && a.gravidade !== 'info'));
  const silenciados = filtrar(alertas.filter((a) => a.status === 'silenciado'));
  const informativos = filtrar(alertas.filter((a) => a.status === 'aberto' && a.gravidade === 'info'));
  const locaisComAlerta = [...new Set(alertas.map(localDe).filter(Boolean) as string[])];

  if (!painel) {
    return erro ? <p className="erro cartao p-4">{erro}</p> : <div className="cartao p-6 texto-aux">Carregando o monitoramento…</div>;
  }
  const n = numerosPainel(painel);

  const executar = async (id: string, f: () => Promise<unknown>) => {
    setOcupado(id);
    try {
      await f();
    } catch (e) {
      await avisar({ titulo: 'Não foi possível', mensagem: mensagemDeErro(e) });
    } finally {
      setOcupado(null);
    }
  };

  const linha = (a: AlertaMonitor) => {
    const ativo = ativoDe(a);
    const nomeDoLocal = nomeLocal(localDe(a)) || ativo?.localizacaoFisica;
    const silencio = painel.silencios.find((s) => (a.dispositivoId && s.dispositivoId === a.dispositivoId) || (a.localId && s.localId === a.localId));
    return (
      <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <span className={`selo ${SELO_GRAVIDADE[a.gravidade]} w-20 justify-center`}>{ROTULO_GRAVIDADE[a.gravidade]}</span>
        <div className="min-w-0 flex-[1_1_16rem]">
          {ativo ? (
            <button type="button" onClick={() => setSelectedAssetIdFor360(ativo.id)} className="link text-left font-semibold">
              {a.titulo}
            </button>
          ) : (
            <span className="font-semibold text-slate-900">{a.titulo}</span>
          )}
          <span className="texto-aux block">
            {[nomeDoLocal, a.detalhe, silencio && `silenciado até ${new Date(silencio.ate).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
        <span className="texto-aux w-24">{tempoRelativo(a.abertoEm)}</span>
        <span className="texto-aux w-10" title="Ocorrências">
          {a.ocorrencias > 1 ? `${a.ocorrencias}×` : ''}
        </span>
        <span className="acoes-linha">
          {a.chamadoId ? (
            <button type="button" onClick={() => setSelectedTicketIdForDetail(a.chamadoId!)} className="btn btn-sm btn-secundario">
              <IconeChamado /> Chamado
            </button>
          ) : (
            a.gravidade !== 'info' && (
              <button
                type="button"
                disabled={ocupado === a.id}
                onClick={() =>
                  executar(a.id, async () => {
                    const id = await virarChamado(a);
                    if (id) setSelectedTicketIdForDetail(id);
                  })
                }
                className="btn btn-sm btn-primario"
              >
                <IconeChamado /> Virar chamado
              </button>
            )
          )}
          {a.tipo === 'sem_ficha' && (
            <button type="button" onClick={() => pedirNavegacao(comAba('monitoramento', 'semficha'))} className="btn btn-sm btn-secundario">
              Criar ou vincular a ficha
            </button>
          )}
          {silencio ? (
            <button type="button" disabled={ocupado === a.id} onClick={() => executar(a.id, () => removerSilencio(silencio.id))} className="btn btn-sm btn-secundario">
              Reativar
            </button>
          ) : (
            a.tipo !== 'sem_ficha' && (
              <button type="button" onClick={() => setSilenciando(a)} className="btn btn-sm btn-secundario" aria-label={`Silenciar ${a.titulo}`}>
                <BellOff /> Silenciar
              </button>
            )
          )}
          <button
            type="button"
            disabled={ocupado === a.id}
            onClick={async () => {
              if (await confirmar({ titulo: 'Fechar o alerta?', mensagem: 'Se o problema continuar, ele só volta numa próxima ocorrência.', confirmar: 'Fechar' }))
                void executar(a.id, () => fecharAlerta(a.id));
            }}
            className="btn btn-sm btn-secundario"
            aria-label={`Fechar ${a.titulo}`}
          >
            <X /> Fechar
          </button>
        </span>
      </li>
    );
  };

  const recolhido = (titulo: string, lista: AlertaMonitor[]) =>
    lista.length > 0 && (
      <details className="cartao group">
        <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 font-medium text-slate-700">
          <ChevronDown className="ico-sm transition-transform group-open:rotate-180" />
          {titulo} ({lista.length})
        </summary>
        <ul className="divide-y divide-slate-100 border-t border-slate-100">{lista.map(linha)}</ul>
      </details>
    );

  const semAgente = dispositivosAtivos(painel.dispositivos).length === 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Numero rotulo="Online" valor={`${n.online}/${n.total}`} icone={<MonitorCheck />} sub={painel.config.ultimoRecebimento ? `conector ${tempoRelativo(painel.config.ultimoRecebimento)}` : undefined} />
        <Numero
          rotulo="Alertas abertos"
          valor={n.abertos}
          tom={n.criticos > 0 ? 'problema' : n.abertos > 0 ? 'atencao' : 'ok'}
          sub={n.criticos > 0 ? `${n.criticos} crítico${n.criticos > 1 ? 's' : ''}` : undefined}
          icone={<Activity />}
        />
        <Numero rotulo="Ignorados hoje" valor={n.ignoradosHoje} sub="reinícios, quedas gerais, ausências" icone={<ShieldCheck />} />
      </div>

      {semAgente ? (
        <div className="cartao">
          <Vazio titulo="Nenhum equipamento monitorado" icone={<MonitorCheck className="ico-lg" />}>
            {currentRole === 'ti_admin'
              ? 'Gere a chave do conector em Monitoramento › Configurar e ligue o conector ao lado do MeshCentral.'
              : 'O administrador da T.I. liga o conector em Monitoramento › Configurar.'}
          </Vazio>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <select value={gravidade} onChange={(e) => setGravidade(e.target.value as typeof gravidade)} aria-label="Filtrar por gravidade" className="campo campo-sm w-auto">
              <option value="todas">Todas as gravidades</option>
              <option value="critico">Crítico</option>
              <option value="atencao">Atenção</option>
              <option value="info">Informativo</option>
            </select>
            <select value={local} onChange={(e) => setLocal(e.target.value)} aria-label="Filtrar por local" className="campo campo-sm w-auto">
              <option value="todos">Todos os locais</option>
              {locaisComAlerta.map((id) => (
                <option key={id} value={id}>
                  {nomeLocal(id) || 'Local'}
                </option>
              ))}
            </select>
            {painel.config.meshUrl && (
              <a href={painel.config.meshUrl} target="_blank" rel="noreferrer noopener" className="btn btn-sm btn-secundario ml-auto">
                <ExternalLink /> MeshCentral
              </a>
            )}
          </div>

          <div className="cartao">
            {abertos.length > 0 ? (
              <ul className="divide-y divide-slate-100">{abertos.map(linha)}</ul>
            ) : (
              <Vazio titulo="Nenhum alerta aberto" icone={<ShieldCheck className="ico-lg" />}>
                {gravidade !== 'todas' || local !== 'todos' ? 'Nada com esses filtros.' : 'Tudo em ordem. Quedas curtas e reinícios ficam só no histórico.'}
              </Vazio>
            )}
          </div>
          {recolhido('Silenciados', silenciados)}
          {recolhido('Informativos', informativos)}
        </>
      )}

      {silenciando && (
        <JanelaSilenciar
          alvo={silenciando.titulo}
          onSilenciar={(ate, motivo) => silenciar({ alertaId: silenciando.id }, ate, motivo)}
          onFechar={() => setSilenciando(null)}
        />
      )}
    </div>
  );
};
