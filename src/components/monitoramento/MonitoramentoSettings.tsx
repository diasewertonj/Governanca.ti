/**
 * 14/12 · Configurações › Monitoramento (só ti_admin): endereço do MeshCentral, chave do conector
 * (aparece uma vez), regras dos alertas e dispositivos sem ficha para vincular.
 */
import React, { useState } from 'react';
import { Copy, KeyRound, Link2, Save } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useMonitoramento } from '../../hooks/useMonitoramento.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { Vazio } from '../ui/Tela.tsx';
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
      ['leiturasSeguidas', 'Leituras seguidas para abrir', 'leituras', 1, 10],
      ['windowsDias', 'Windows sem atualizar há', 'dias', 1, 365],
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

export const MonitoramentoSettings: React.FC = () => {
  const { assets } = useApp();
  const { painel, erro, salvarConfig, gerarChave, vincular } = useMonitoramento();
  const [url, setUrl] = useState('');
  const [regras, setRegras] = useState<RegrasMonitor>(REGRAS_PADRAO);
  const [chave, setChave] = useState<string | null>(null);
  const [copiada, setCopiada] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const config = painel?.config;

  // Preenche o formulário quando o retrato chega (uma vez: a releitura de cada minuto não apaga o que está sendo editado)
  const [preenchido, setPreenchido] = useState(false);
  if (config && !preenchido) {
    setPreenchido(true);
    setUrl(config.meshUrl || '');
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
      leiturasSeguidas: config.leiturasSeguidas,
      windowsDias: config.windowsDias,
      criticoAbreChamado: config.criticoAbreChamado,
    });
  }

  if (!painel || !config) return erro ? <p className="erro cartao p-4">{erro}</p> : <div className="cartao p-6 texto-aux">Carregando…</div>;

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (url.trim() && !/^https:\/\/[^\s/]+/i.test(url.trim())) return setMsg({ ok: false, texto: 'O endereço precisa começar com https://' });
    if (regras.discoFechaPct >= regras.discoAbrePct) return setMsg({ ok: false, texto: 'O disco precisa fechar abaixo do valor que abre.' });
    if (regras.expedienteFim <= regras.expedienteInicio) return setMsg({ ok: false, texto: 'O expediente precisa terminar depois de começar.' });
    if (regras.expedienteDias.length === 0) return setMsg({ ok: false, texto: 'Escolha ao menos um dia de expediente.' });
    setSalvando(true);
    try {
      await salvarConfig(url, regras);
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

  const vinculados = new Set(painel.dispositivos.map((d) => d.ativoId).filter(Boolean));
  const semFicha = painel.dispositivos.filter((d) => !d.ativoId);
  const candidatos = assets
    .filter((a) => !vinculados.has(a.id) && a.status !== 'descartado' && ['hardware', 'rede', 'impressao', 'audiovisual'].includes(a.categoria))
    .sort((a, b) => a.tag.localeCompare(b.tag));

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

      <section className="cartao space-y-3 p-4">
        <h3 className="secao-titulo">Dispositivos sem ficha ({semFicha.length})</h3>
        {semFicha.length === 0 ? (
          <Vazio titulo="Todos os dispositivos têm ficha">
            {painel.dispositivos.length === 0 ? 'Assim que o conector enviar, os dispositivos aparecem aqui.' : 'O vínculo é automático pelo nome da máquina.'}
          </Vazio>
        ) : (
          <ul className="divide-y divide-slate-100">
            {semFicha.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-2">
                <div className="min-w-0 flex-[1_1_14rem]">
                  <span className="font-medium">{d.nome}</span>
                  <span className="texto-aux block">{[d.so, d.ip, d.grupo].filter(Boolean).join(' · ')}</span>
                </div>
                <select
                  value={escolha[d.id] || ''}
                  onChange={(e) => setEscolha({ ...escolha, [d.id]: e.target.value })}
                  className="campo campo-sm w-auto max-w-xs"
                  aria-label={`Equipamento de ${d.nome}`}
                >
                  <option value="">Escolha o equipamento…</option>
                  {candidatos.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.tag} · {a.nome}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!escolha[d.id]}
                  onClick={() => void vincular(d.id, escolha[d.id]).catch((x) => setMsg({ ok: false, texto: mensagemDeErro(x) }))}
                  className="btn btn-sm btn-primario"
                >
                  <Link2 /> Vincular
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
