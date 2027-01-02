/**
 * 14/12 · Monitoramento › Configurar (só ti_admin): endereço do MeshCentral, chave do conector
 * (aparece uma vez) e regras dos alertas. As máquinas sem ficha ficam na lista do Monitoramento.
 */
import React, { useEffect, useState } from 'react';
import { Copy, KeyRound, Save } from 'lucide-react';
import { useMonitoramento } from '../../hooks/useMonitoramento.ts';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { REGRAS_PADRAO, tempoRelativo, type RegrasMonitor } from '../../utils/monitoramento.ts';

type CampoNum = Exclude<keyof RegrasMonitor, 'expedienteDias' | 'criticoAbreChamado'>;
const CAMPOS: { grupo: string; itens: [CampoNum, string, string, number, number][] }[] = [
  {
    grupo: 'Offline',
    itens: [
      ['tolSempreMin', 'Sempre ligado: alerta após', 'min', 1, 1440],
      ['tolExpedienteMin', 'Expediente: alerta após', 'min', 1, 1440],
      ['semContatoDias', 'Pessoal: sem contato há', 'dias', 1, 365],
      ['quedaPct', 'Queda geral: local com mais de', '% offline', 1, 100],
      ['instavelQuedas', 'Instável: quedas', 'vezes', 2, 50],
      ['instavelJanelaMin', 'Instável: dentro de', 'min', 5, 1440],
    ],
  },
  {
    grupo: 'Saúde',
    itens: [
      ['discoAbrePct', 'Disco: abre com', '%', 50, 100],
      ['discoFechaPct', 'Disco: fecha abaixo de', '%', 10, 99],
      ['memAbrePct', 'Memória: abre com', '%', 50, 100],
      ['memFechaPct', 'Memória: fecha abaixo de', '%', 10, 99],
      ['memLeiturasSeguidas', 'Memória: leituras seguidas', 'leituras', 1, 10],
      ['leiturasSeguidas', 'Leituras seguidas para abrir', 'leituras', 1, 10],
      ['windowsDias', 'Windows sem atualizar há', 'dias', 1, 365],
      ['bateriaMinPct', 'Bateria fraca: saúde abaixo de', '%', 20, 90],
      ['expedienteInicio', 'Expediente começa', 'h', 0, 23],
      ['expedienteFim', 'Expediente termina', 'h', 1, 24],
    ],
  },
];
const DIAS: [number, string][] = [
  [1, 'Seg'],
  [2, 'Ter'],
  [3, 'Qua'],
  [4, 'Qui'],
  [5, 'Sex'],
  [6, 'Sáb'],
  [7, 'Dom'],
];

export const PENDENCIA_MONITORAMENTO = 'Configuração do monitoramento não salva';

export const MonitoramentoSettings: React.FC<{ onAlterado?: (alterado: boolean) => void }> = ({ onAlterado }) => {
  const { painel, erro, salvarConfig, gerarChave } = useMonitoramento();
  const [url, setUrl] = useState('');
  const [agenteLink, setAgenteLink] = useState('');
  const [regras, setRegras] = useState<RegrasMonitor>(REGRAS_PADRAO);
  const [chave, setChave] = useState<string | null>(null);
  const [copiada, setCopiada] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const config = painel?.config;

  // Preenche o formulário quando o retrato chega (uma vez: a releitura de cada minuto não apaga o que está sendo editado)
  const [preenchido, setPreenchido] = useState(false);
  if (config && !preenchido) {
    setPreenchido(true);
    setUrl(config.meshUrl || '');
    setAgenteLink(config.agenteLink || '');
    setRegras({
      tolSempreMin: config.tolSempreMin,
      tolExpedienteMin: config.tolExpedienteMin,
      expedienteInicio: config.expedienteInicio,
      expedienteFim: config.expedienteFim,
      expedienteDias: config.expedienteDias,
      semContatoDias: config.semContatoDias,
      quedaPct: config.quedaPct,
      instavelQuedas: config.instavelQuedas,
      instavelJanelaMin: config.instavelJanelaMin,
      discoAbrePct: config.discoAbrePct,
      discoFechaPct: config.discoFechaPct,
      memAbrePct: config.memAbrePct,
      memFechaPct: config.memFechaPct,
      memLeiturasSeguidas: config.memLeiturasSeguidas,
      leiturasSeguidas: config.leiturasSeguidas,
      windowsDias: config.windowsDias,
      bateriaMinPct: config.bateriaMinPct,
      criticoAbreChamado: config.criticoAbreChamado,
    });
  }

  // O que está no banco x o que está na tela: avisa antes de fechar ou recarregar
  const naTela = JSON.stringify([url.trim(), agenteLink.trim(), regras]);
  const [gravado, setGravado] = useState<string | null>(null);
  if (preenchido && gravado === null) setGravado(naTela);
  const alterado = gravado !== null && gravado !== naTela;
  useRegistrarPendencias('monitoramento-config', alterado ? [PENDENCIA_MONITORAMENTO] : []);
  useEffect(() => onAlterado?.(alterado), [alterado, onAlterado]);

  if (!painel || !config) return erro ? <p className="erro cartao p-4">{erro}</p> : <div className="cartao p-6 texto-aux">Carregando…</div>;

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (url.trim() && !/^https:\/\/[^\s/]+/i.test(url.trim())) return setMsg({ ok: false, texto: 'O endereço precisa começar com https://' });
    if (agenteLink.trim() && !/^https?:\/\/[^\s/]+\S*$/i.test(agenteLink.trim())) return setMsg({ ok: false, texto: 'O link do agente precisa começar com http:// ou https://' });
    if (regras.memFechaPct >= regras.memAbrePct) return setMsg({ ok: false, texto: 'A memória precisa fechar abaixo do valor que abre.' });
    if (regras.discoFechaPct >= regras.discoAbrePct) return setMsg({ ok: false, texto: 'O disco precisa fechar abaixo do valor que abre.' });
    if (regras.expedienteFim <= regras.expedienteInicio) return setMsg({ ok: false, texto: 'O expediente precisa terminar depois de começar.' });
    if (regras.expedienteDias.length === 0) return setMsg({ ok: false, texto: 'Escolha ao menos um dia de expediente.' });
    setSalvando(true);
    try {
      await salvarConfig(url, regras, agenteLink);
      setGravado(naTela);
      setMsg({ ok: true, texto: 'Salvo.' });
    } catch (x) {
      setMsg({ ok: false, texto: mensagemDeErro(x) });
    } finally {
      setSalvando(false);
    }
  };

  const novaChave = async () => {
    if (config.temChave && !(await confirmar({ titulo: 'Gerar outra chave?', mensagem: 'A chave atual para de funcionar: troque no .env do conector.', confirmar: 'Gerar', perigo: true }))) return;
    try {
      setChave(await gerarChave());
      setCopiada(false);
    } catch (x) {
      setMsg({ ok: false, texto: mensagemDeErro(x) });
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={salvar} className="space-y-4">
        <section className="cartao space-y-3 p-4">
          <h3 className="secao-titulo">Conector do MeshCentral</h3>
          <label className="block max-w-xl">
            <span className="rotulo">Endereço do MeshCentral</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} className="campo" placeholder="https://mesh.suaempresa.com.br" inputMode="url" />
            <span className="ajuda">Usado nos botões Acesso remoto, Terminal e Arquivos da ficha.</span>
          </label>
          <label className="block max-w-xl">
            <span className="rotulo">Link de instalação do agente (opcional)</span>
            <input value={agenteLink} onChange={(e) => setAgenteLink(e.target.value)} className="campo" placeholder="https://mesh.suaempresa.com.br/agent…" inputMode="url" />
            <span className="ajuda">Para o botão Baixar agente. No servidor de acesso remoto, abra o grupo da empresa e use Adicionar agente (ou Convidar) para copiar o link.</span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void novaChave()} className="btn btn-secundario">
              <KeyRound /> {config.temChave ? 'Gerar nova chave' : 'Gerar chave do conector'}
            </button>
            <span className="texto-aux">
              {config.temChave ? `Chave ${config.chavePrefixo}… · gerada ${tempoRelativo(config.chaveGeradaEm)}` : 'Sem chave: o conector ainda não envia.'}
              {config.ultimoRecebimento && ` · último envio ${tempoRelativo(config.ultimoRecebimento)}`}
            </span>
          </div>
          {chave && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
              <p className="text-sm font-medium text-amber-900">Copie agora: a chave não aparece de novo. Coloque em NEXUS_CHAVE no .env do conector.</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-white px-2 py-1 text-sm">{chave}</code>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(chave).then(() => setCopiada(true))}
                  className="btn btn-sm btn-secundario"
                >
                  <Copy /> {copiada ? 'Copiada' : 'Copiar'}
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="cartao space-y-4 p-4">
          <h3 className="secao-titulo">Regras dos alertas</h3>
          {CAMPOS.map((g) => (
            <div key={g.grupo}>
              <p className="rotulo">{g.grupo}</p>
              <div className="mt-1 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {g.itens.map(([campo, rotulo, unidade, min, max]) => (
                  <label key={campo} className="block">
                    <span className="texto-aux">{rotulo}</span>
                    <span className="flex items-center gap-2">
                      <input
                        type="number"
                        min={min}
                        max={max}
                        required
                        value={regras[campo]}
                        onChange={(e) => setRegras({ ...regras, [campo]: Number(e.target.value) })}
                        className="campo campo-sm w-24"
                      />
                      <span className="texto-aux">{unidade}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Dias de expediente">
            <span className="texto-aux mr-1">Dias de expediente</span>
            {DIAS.map(([n, r]) => {
              const marcado = regras.expedienteDias.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={marcado}
                  onClick={() =>
                    setRegras({ ...regras, expedienteDias: marcado ? regras.expedienteDias.filter((x) => x !== n) : [...regras.expedienteDias, n].sort() })
                  }
                  className={`btn btn-sm ${marcado ? 'btn-primario' : 'btn-secundario'}`}
                >
                  {r}
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={regras.criticoAbreChamado} onChange={(e) => setRegras({ ...regras, criticoAbreChamado: e.target.checked })} />
            <span>Alerta crítico abre chamado sozinho</span>
          </label>
          <p className="ajuda">Reinício que volta antes do prazo, queda geral de um local, responsável de férias e silenciados não abrem alerta: ficam no histórico.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={salvando} className="btn btn-primario">
              <Save /> Salvar
            </button>
            <button type="button" onClick={() => setRegras(REGRAS_PADRAO)} className="btn btn-secundario">
              Voltar aos padrões
            </button>
            {msg && <span className={msg.ok ? 'text-emerald-700' : 'erro'}>{msg.texto}</span>}
          </div>
        </section>
      </form>
      <p className="ajuda">Máquinas sem ficha: na lista do Monitoramento, filtro "Sem ficha" (criar o equipamento com os dados do agente ou vincular).</p>
    </div>
  );
};
