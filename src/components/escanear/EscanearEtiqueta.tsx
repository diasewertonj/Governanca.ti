/**
 * 23/12 · Escanear etiqueta (modelo A+B, sem Conferência).
 * Câmera em tela cheia no celular (janela no computador) com mira, lanterna quando o aparelho
 * tem, fechar e "Digitar o código". O resultado sobe numa folha por cima da câmera:
 * achou 1 → Abrir ficha / Ler outro; vários → lista; nenhum → código lido e, para quem pode
 * editar, Vincular a um item ou Cadastrar novo com o código.
 * A câmera só liga com a permissão do navegador e para ao fechar, ao trocar de aba ou de tela.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CircleCheck, Flashlight, FlashlightOff, Keyboard, ScanLine, Search, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { isSupabaseConfigured } from '../../services/supabase.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { gravarCodigoEtiquetaImobilizadoDb } from '../../services/imobilizadoDb.ts';
import { avisarImobilizadoAlterado } from '../../hooks/useImobilizado.ts';
import { ROTULO_MOTIVO, casaBusca, itemComCodigo, mensagemCodigoRepetido, normalizarCodigo, resolverCodigo, type Achado } from '../../utils/escanear.ts';
import { ondeFica, rotuloSituacao } from '../../utils/usoGeral.ts';
import { ROTULO_SITUACAO_IMOBILIZADO } from '../../utils/imobilizado.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { nomeDoLocal } from '../imobilizado/ComboLocal.tsx';
import { criarDetector, MENSAGEM_FALHA, tipoDeFalha, type Detector, type FalhaCamera } from './leitorCodigo.ts';
import { useEscaneaveis } from './dadosEscanear.ts';
import type { Asset, AssetStatus, Imobilizado } from '../../types/index.ts';

const SELO_ATIVO: Record<AssetStatus, string> = { disponivel: 'selo-ok', em_uso: 'selo-info', manutencao: 'selo-atencao', descartado: 'selo-neutro' };
const SELO_IMOBILIZADO: Record<Imobilizado['situacao'], string> = { em_uso: 'selo-info', guardado: 'selo-neutro', baixado: 'selo-problema' };

export interface EscanearProps {
  onFechar: () => void;
  /** Código já lido (bipador ou Enter na busca do topo): abre direto no resultado */
  codigoInicial?: string;
  onAbrirImobilizado: (id: string) => void;
  onCadastrar: (tipo: 'ativo' | 'imobilizado', codigo: string) => void;
}

type Leitura = { codigo: string; vinculado?: boolean };
type Candidato = { tipo: 'ativo' | 'imobilizado'; id: string; tag: string; nome: string; aux: string; codigo?: string };

export const EscanearEtiqueta: React.FC<EscanearProps> = ({ onFechar, codigoInicial, onAbrirImobilizado, onCadastrar }) => {
  const { abrirFicha, employees, departments, editarAtivo } = useApp();
  const { unidades } = useRecursos();
  const { ativos, imobilizados, locais, podeEditarAtivos, podeImobilizado, podeVincular, recarregar } = useEscaneaveis();

  // Base atrás da folha: câmera ou o campo para digitar (bipador/Enter já chegam com o código)
  const [modo, setModo] = useState<'camera' | 'digitar'>(codigoInicial ? 'digitar' : 'camera');
  const [leitura, setLeitura] = useState<Leitura | null>(codigoInicial ? { codigo: codigoInicial.trim() } : null);
  const [vinculando, setVinculando] = useState(false);
  const [escolherCadastro, setEscolherCadastro] = useState(false);
  const [digitado, setDigitado] = useState('');
  const [falha, setFalha] = useState<FalhaCamera | null>(null);
  const [pronta, setPronta] = useState(false);
  const [temLanterna, setTemLanterna] = useState(false);
  const [lanterna, setLanterna] = useState(false);
  const [abaOculta, setAbaOculta] = useState(() => typeof document !== 'undefined' && document.hidden);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trilhaRef = useRef<MediaStreamTrack | null>(null);
  const detectorRef = useRef<Detector | null>(null);
  // Depois de "Ler outro", a mesma etiqueta ainda na frente da câmera não reabre a folha na hora
  const ignorarRef = useRef<{ valor: string; ate: number } | null>(null);

  const achados: Achado[] = useMemo(() => (leitura ? resolverCodigo(leitura.codigo, ativos, imobilizados) : []), [leitura, ativos, imobilizados]);
  const comLeitura = leitura !== null;

  // Imobilizado e locais lidos de novo ao abrir (local criado depois do login aparece na folha)
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  // Rolagem da página travada enquanto o leitor está aberto
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);

  useEffect(() => {
    const ver = () => setAbaOculta(document.hidden);
    document.addEventListener('visibilitychange', ver);
    return () => document.removeEventListener('visibilitychange', ver);
  }, []);

  // Liga a câmera (e o leitor) só no modo câmera, com a aba visível; desliga ao sair
  useEffect(() => {
    // Com a folha aberta a câmera desliga (volta em "Ler outro")
    if (modo !== 'camera' || abaOculta || comLeitura) return;
    let vivo = true;
    let stream: MediaStream | null = null;
    const video = videoRef.current;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw Object.assign(new Error('sem câmera'), { name: window.isSecureContext ? 'NotFoundError' : 'SemHttps' });
        }
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (!vivo) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (video) {
          video.srcObject = s;
          await video.play().catch(() => undefined);
        }
        const trilha = s.getVideoTracks()[0] || null;
        trilhaRef.current = trilha;
        const capacidades = (trilha?.getCapabilities?.() || {}) as MediaTrackCapabilities & { torch?: boolean };
        const detector = await criarDetector();
        if (!vivo) return;
        detectorRef.current = detector;
        setTemLanterna(Boolean(capacidades.torch));
        setFalha(null);
        setPronta(true);
      } catch (e) {
        if (!vivo) return;
        stream?.getTracks().forEach((t) => t.stop());
        stream = null;
        setFalha(tipoDeFalha(e));
      }
    })();
    return () => {
      vivo = false;
      stream?.getTracks().forEach((t) => t.stop());
      if (video) video.srcObject = null;
      trilhaRef.current = null;
      detectorRef.current = null;
      setPronta(false);
      setLanterna(false);
      setTemLanterna(false);
    };
  }, [modo, abaOculta, comLeitura]);

  const ler = useCallback((valor: string) => {
    const codigo = valor.trim();
    if (!codigo) return;
    setVinculando(false);
    setLeitura({ codigo });
  }, []);

  // Procura um código a cada ~180 ms enquanto não há folha aberta
  useEffect(() => {
    if (!pronta || leitura || vinculando) return;
    let parar = false;
    let timer = 0;
    const passo = async () => {
      if (parar) return;
      const v = videoRef.current;
      const d = detectorRef.current;
      if (v && d && v.readyState >= 2) {
        try {
          const lidos = await d.detect(v);
          const valor = lidos.map((l) => l.rawValue?.trim()).find(Boolean);
          const ignorar = ignorarRef.current;
          if (valor && !parar && !(ignorar && ignorar.valor === valor && Date.now() < ignorar.ate)) {
            navigator.vibrate?.(40);
            ler(valor);
            return;
          }
        } catch {
          /* quadro ilegível: tenta o próximo */
        }
      }
      if (!parar) timer = window.setTimeout(() => void passo(), 180);
    };
    void passo();
    return () => {
      parar = true;
      window.clearTimeout(timer);
    };
  }, [pronta, leitura, vinculando, ler]);

  const alternarLanterna = async () => {
    const t = trilhaRef.current;
    if (!t) return;
    try {
      await t.applyConstraints({ advanced: [{ torch: !lanterna } as MediaTrackConstraintSet] });
      setLanterna(!lanterna);
    } catch {
      setTemLanterna(false);
    }
  };

  const lerOutro = () => {
    if (leitura) ignorarRef.current = { valor: leitura.codigo, ate: Date.now() + 2500 };
    setLeitura(null);
    setVinculando(false);
    setEscolherCadastro(false);
    setDigitado('');
  };

  const abrir = (a: Achado) => {
    if (a.tipo === 'ativo') {
      onFechar();
      abrirFicha({ tipo: 'ativo', id: a.id });
    } else onAbrirImobilizado(a.id);
  };

  // ---------------------------------------------------------------------------
  // Descrição curta de cada item (folha e lista)
  // ---------------------------------------------------------------------------
  const descreverAtivo = (a: Asset) => {
    const pessoa = employees.find((e) => e.id === a.custodianteId)?.nome;
    const setor = departments.find((d) => d.id === a.setorId)?.nome;
    const onde = a.usoGeral || !pessoa ? ondeFica(a, unidades) : '';
    return {
      titulo: `${a.tag} · ${a.nome}`,
      aux: [pessoa ? `Com ${pessoa}` : onde, setor].filter(Boolean).filter((v, i, l) => l.indexOf(v) === i).join(' · '),
      situacao: rotuloSituacao(a),
      selo: SELO_ATIVO[a.status],
    };
  };
  const descreverImobilizado = (i: Imobilizado) => ({
    titulo: `${i.tag} · ${i.descricao}`,
    aux: [nomeDoLocal(locais.find((l) => l.id === i.localId)), departments.find((d) => d.id === i.setorId)?.nome].filter(Boolean).join(' · '),
    situacao: ROTULO_SITUACAO_IMOBILIZADO[i.situacao],
    selo: SELO_IMOBILIZADO[i.situacao],
  });
  const descrever = (a: Achado) => {
    if (a.tipo === 'ativo') {
      const x = ativos.find((y) => y.id === a.id);
      return x ? descreverAtivo(x) : null;
    }
    const x = imobilizados.find((y) => y.id === a.id);
    return x ? descreverImobilizado(x) : null;
  };


  // ---------------------------------------------------------------------------
  // Conteúdo da folha
  // ---------------------------------------------------------------------------
  let folha: React.ReactNode = null;
  if (leitura && vinculando) {
    folha = (
      <Vincular
        codigo={leitura.codigo}
        candidatos={[
          ...(podeEditarAtivos
            ? ativos
                .filter((a) => a.status !== 'descartado')
                .map((a): Candidato => ({ tipo: 'ativo', id: a.id, tag: a.tag, nome: a.nome, aux: [a.marca, a.modelo, a.serialNumber && `S/N ${a.serialNumber}`].filter(Boolean).join(' · '), codigo: a.codigoEtiqueta }))
            : []),
          ...(podeImobilizado
            ? imobilizados
                .filter((i) => i.situacao !== 'baixado')
                .map((i): Candidato => ({ tipo: 'imobilizado', id: i.id, tag: i.tag, nome: i.descricao, aux: ['Imobilizado', i.fabricante].filter(Boolean).join(' · '), codigo: i.codigoEtiqueta }))
            : []),
        ]}
        onVoltar={() => setVinculando(false)}
        onGravar={async (c) => {
          const novo = normalizarCodigo(leitura.codigo);
          const outro = itemComCodigo(novo, ativos, imobilizados, { tipo: c.tipo, id: c.id });
          if (outro) return mensagemCodigoRepetido(outro);
          if (c.codigo && c.codigo !== novo) {
            const ok = await confirmar({ titulo: 'Trocar o código da etiqueta?', mensagem: `${c.tag} já tem o código ${c.codigo}. Trocar por ${novo}?`, confirmar: 'Trocar' });
            if (!ok) return null;
          }
          try {
            if (c.tipo === 'ativo') {
              const erro = await editarAtivo(c.id, { codigoEtiqueta: novo });
              if (erro) return erro;
            } else {
              const atual = imobilizados.find((i) => i.id === c.id);
              const salvo = isSupabaseConfigured ? await gravarCodigoEtiquetaImobilizadoDb(c.id, novo) : atual ? { ...atual, codigoEtiqueta: novo } : null;
              if (salvo) avisarImobilizadoAlterado([salvo]);
            }
          } catch (e) {
            return mensagemDeErro(e);
          }
          setVinculando(false);
          setLeitura({ codigo: leitura.codigo, vinculado: true });
          return null;
        }}
      />
    );
  } else if (leitura && achados.length === 1) {
    const d = descrever(achados[0]);
    folha = (
      <div className="space-y-3">
        {leitura.vinculado && (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700" role="status">
            <CircleCheck className="ico-sm" aria-hidden="true" /> Código vinculado
          </p>
        )}
        <div className="min-w-0">
          <p className="truncate font-semibold" style={{ color: 'var(--cor-texto-forte)' }}>{d?.titulo}</p>
          {d?.aux && <p className="texto-aux truncate">{d.aux}</p>}
          <p className="mt-1.5 flex flex-wrap items-center gap-2">
            {d && <span className={`selo ${d.selo}`}>{d.situacao}</span>}
            <span className="texto-aux">{ROTULO_MOTIVO[achados[0].por]}</span>
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-primario" onClick={() => abrir(achados[0])} autoFocus>
            Abrir ficha
          </button>
          <button type="button" className="btn btn-secundario" onClick={lerOutro}>
            Ler outro
          </button>
        </div>
      </div>
    );
  } else if (leitura && achados.length > 1) {
    folha = (
      <div className="space-y-3">
        <p className="font-semibold" style={{ color: 'var(--cor-texto-forte)' }}>
          {achados.length} itens com <span className="font-mono">{leitura.codigo}</span>
        </p>
        <ul className="max-h-[45dvh] space-y-1 overflow-y-auto" aria-label="Itens encontrados">
          {achados.map((a) => {
            const d = descrever(a);
            return (
              <li key={`${a.tipo}:${a.id}`}>
                <button type="button" onClick={() => abrir(a)} className="nav-item items-start px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{d?.titulo}</span>
                    <span className="texto-aux block truncate">{[ROTULO_MOTIVO[a.por], d?.aux].filter(Boolean).join(' · ')}</span>
                  </span>
                  {d && <span className={`selo ${d.selo} shrink-0`}>{d.situacao}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn btn-secundario w-full" onClick={lerOutro}>
          Ler outro
        </button>
      </div>
    );
  } else if (leitura) {
    folha = (
      <div className="space-y-3">
        <div>
          <p className="font-semibold" style={{ color: 'var(--cor-texto-forte)' }}>Código não encontrado</p>
          <p className="mt-1">
            <span className="inline-block max-w-full rounded-md border px-2 py-0.5 font-mono text-sm break-all" style={{ borderColor: 'var(--cor-borda)', background: 'var(--cor-superficie-suave)' }}>
              {leitura.codigo}
            </span>
          </p>
        </div>
        {podeVincular && (
          <div className="space-y-2">
            <button type="button" className="btn btn-primario w-full" onClick={() => setVinculando(true)} autoFocus>
              Vincular a um equipamento
            </button>
            {escolherCadastro ? (
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Cadastrar novo com este código">
                <button type="button" className="btn btn-secundario" onClick={() => onCadastrar('ativo', normalizarCodigo(leitura.codigo))} autoFocus>
                  Equipamento de T.I.
                </button>
                <button type="button" className="btn btn-secundario" onClick={() => onCadastrar('imobilizado', normalizarCodigo(leitura.codigo))}>
                  Imobilizado
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-secundario w-full"
                onClick={() => {
                  // Pode cadastrar nos dois: escolha curta; só em um: vai direto
                  if (podeEditarAtivos && podeImobilizado) setEscolherCadastro(true);
                  else onCadastrar(podeEditarAtivos ? 'ativo' : 'imobilizado', normalizarCodigo(leitura.codigo));
                }}
              >
                Cadastrar novo com este código
              </button>
            )}
          </div>
        )}
        <button type="button" className={`btn w-full ${podeVincular ? 'btn-secundario' : 'btn-primario'}`} onClick={lerOutro} autoFocus={!podeVincular}>
          Ler outro
        </button>
      </div>
    );
  } else if (modo === 'digitar') {
    folha = (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          ler(digitado);
        }}
      >
        <div>
          <label htmlFor="escanear-codigo" className="rotulo">
            Código
          </label>
          <div className="flex gap-2">
            <input
              id="escanear-codigo"
              value={digitado}
              onChange={(e) => setDigitado(e.target.value)}
              className="campo font-mono"
              placeholder="Patrimônio, série ou código"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="search"
              autoFocus
            />
            <button type="submit" className="btn btn-primario" disabled={!digitado.trim()}>
              <Search aria-hidden="true" /> Buscar
            </button>
          </div>
          <p className="ajuda">Leitor USB: clique no campo e leia a etiqueta.</p>
        </div>
        <button type="button" className="btn btn-secundario w-full" onClick={() => setModo('camera')}>
          <Camera aria-hidden="true" /> Usar a câmera
        </button>
      </form>
    );
  }

  // Câmera ao vivo: tela cheia (celular) ou janela alta (computador). Depois de ler, digitando
  // ou sem câmera: a janela encolhe para a altura do conteúdo (sem vazio escuro em cima).
  const compacta = modo === 'digitar' || falha !== null || comLeitura;

  return (
    <div
      className={`modal-tela fixed inset-0 z-[65] bg-black/70 sm:flex sm:items-center sm:justify-center sm:p-4 ${compacta ? 'flex flex-col justify-end' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Escanear etiqueta"
    >
      {compacta ? (
        <div
          className="max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-2xl sm:border"
          style={{ background: 'var(--cor-superficie)', borderColor: 'var(--cor-borda)', color: 'var(--cor-texto)' }}
          aria-live="polite"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--cor-texto-forte)' }}>
              <ScanLine className="ico-sm" aria-hidden="true" /> Escanear etiqueta
            </span>
            <button type="button" onClick={onFechar} aria-label="Fechar leitor" title="Fechar" className="btn-icone">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          {folha ?? (
            <div className="space-y-3">
              <p className="text-sm" role="alert">
                {falha ? MENSAGEM_FALHA[falha] : ''}
              </p>
              <button type="button" className="btn btn-primario w-full" onClick={() => setModo('digitar')} autoFocus>
                <Keyboard aria-hidden="true" /> Digitar o código
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#020617] text-white sm:h-[min(40rem,calc(100dvh-2rem))] sm:max-w-md sm:rounded-2xl sm:shadow-2xl">
          {/* Câmera (fica sempre escura, nos dois temas) */}
          <video ref={videoRef} className={`absolute inset-0 h-full w-full object-cover ${pronta ? '' : 'invisible'}`} playsInline muted aria-hidden="true" />
          <div className="relative z-10 flex items-center justify-between gap-2 p-3">
            <button type="button" onClick={onFechar} aria-label="Fechar leitor" title="Fechar" className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white hover:bg-black/60">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-semibold text-white/90">Escanear etiqueta</span>
            {temLanterna ? (
              <button
                type="button"
                onClick={() => void alternarLanterna()}
                aria-pressed={lanterna}
                aria-label={lanterna ? 'Desligar lanterna' : 'Ligar lanterna'}
                title="Lanterna"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white hover:bg-black/60"
              >
                {lanterna ? <FlashlightOff className="h-5 w-5" aria-hidden="true" /> : <Flashlight className="h-5 w-5" aria-hidden="true" />}
              </button>
            ) : (
              <span className="h-10 w-10" aria-hidden="true" />
            )}
          </div>

          <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-8">
            <div className="relative aspect-[4/3] w-full max-w-xs rounded-2xl border-2 border-white/70 shadow-[0_0_0_100vmax_rgba(2,6,23,0.45)]" aria-hidden="true">
              {pronta && <span className="absolute inset-x-4 top-1/2 h-0.5 -translate-y-1/2 rounded bg-blue-500 shadow-[0_0_10px_rgb(59,130,246)]" />}
            </div>
            <p className="mt-4 text-center text-sm text-white/80" role="status">
              {pronta ? 'Aponte para o QR ou código de barras' : 'Abrindo a câmera…'}
            </p>
          </div>

          <div className="relative z-10 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button type="button" onClick={() => setModo('digitar')} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/30 bg-black/30 px-4 py-3 text-sm font-semibold text-white hover:bg-black/50">
              <Keyboard className="h-4 w-4" aria-hidden="true" /> Digitar o código
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
/** Escolhe o equipamento (ou item do imobilizado) e grava o código lido nele */
const Vincular: React.FC<{
  codigo: string;
  candidatos: Candidato[];
  onVoltar: () => void;
  onGravar: (c: Candidato) => Promise<string | null>;
}> = ({ codigo, candidatos, onVoltar, onGravar }) => {
  const [termo, setTermo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState<string | null>(null);
  const lista = useMemo(() => {
    const t = termo.trim();
    const filtrados = t ? candidatos.filter((c) => casaBusca(t, c.tag, c.nome, c.aux, c.codigo)) : candidatos;
    // Sem código primeiro (os que ainda não têm etiqueta de gráfica)
    return [...filtrados].sort((a, b) => Number(Boolean(a.codigo)) - Number(Boolean(b.codigo)) || a.tag.localeCompare(b.tag, 'pt-BR', { numeric: true })).slice(0, 30);
  }, [termo, candidatos]);
  return (
    <div className="space-y-3">
      <div>
        <p className="font-semibold" style={{ color: 'var(--cor-texto-forte)' }}>
          Vincular <span className="font-mono">{normalizarCodigo(codigo)}</span>
        </p>
        <p className="texto-aux">Escolha o item que tem esta etiqueta.</p>
      </div>
      <div className="relative">
        <label htmlFor="vincular-busca" className="sr-only">
          Buscar item para vincular
        </label>
        <input id="vincular-busca" type="search" value={termo} onChange={(e) => setTermo(e.target.value)} className="campo campo-sm pl-8" placeholder="Patrimônio, nome ou série" autoComplete="off" autoFocus />
        <Search className="ico-sm pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
      </div>
      {erro && (
        <p role="alert" className="selo-problema rounded-lg border p-2 text-sm">
          {erro}
        </p>
      )}
      <ul className="max-h-[40dvh] space-y-1 overflow-y-auto" aria-label="Itens para vincular">
        {lista.length === 0 && <li className="texto-aux px-1 py-2">Nada encontrado.</li>}
        {lista.map((c) => (
          <li key={`${c.tipo}:${c.id}`}>
            <button
              type="button"
              disabled={!!gravando}
              onClick={async () => {
                setErro(null);
                setGravando(c.id);
                const e = await onGravar(c);
                setGravando(null);
                if (e) setErro(e);
              }}
              className="nav-item items-start px-3 py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  <span className="font-mono font-semibold">{c.tag}</span> · {c.nome}
                </span>
                <span className="texto-aux block truncate">{[c.aux, c.codigo ? `código ${c.codigo}` : ''].filter(Boolean).join(' · ')}</span>
              </span>
              {gravando === c.id && <span className="texto-aux shrink-0">Gravando…</span>}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-secundario w-full" onClick={onVoltar}>
        Voltar
      </button>
    </div>
  );
};
