/**
 * 23/12 · Busca do topo com "Escanear" (modelo A+B).
 * - Computador: campo de busca no cabeçalho com o ícone de escanear dentro (abre a webcam numa
 *   janela, com "Digitar o código"). Celular: ícones de buscar e de escanear (abre a câmera cheia).
 * - Digitar mostra equipamentos, itens do imobilizado e pessoas que o perfil vê.
 * - Enter: se o texto bate exatamente com um código (QR do Nexus, patrimônio, série, tag do
 *   imobilizado ou código da etiqueta), abre a folha do resultado; o bipador USB "digita" o código
 *   e manda Enter — mesmo sem achar, a folha abre (para vincular). Senão, segue a busca por texto.
 */
import React, { lazy, Suspense, useId, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Armchair, Laptop, ScanLine, Search, UserRound, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { casaBusca, decidirEnterBusca, pareceBipador, resolverCodigo } from '../../utils/escanear.ts';
import { rotuloSituacao } from '../../utils/usoGeral.ts';
import { useEscaneaveis } from './dadosEscanear.ts';

const EscanearEtiqueta = lazy(() => import('./EscanearEtiqueta.tsx').then((m) => ({ default: m.EscanearEtiqueta })));
const NewAssetModal = lazy(() => import('../assets/NewAssetModal.tsx').then((m) => ({ default: m.NewAssetModal })));
const ImobilizadoAvulso = lazy(() => import('../imobilizado/ImobilizadoView.tsx').then((m) => ({ default: m.ImobilizadoAvulso })));

type Opcao = { chave: string; grupo: 'Equipamentos' | 'Imobilizado' | 'Pessoas'; titulo: string; aux: string; abrir: () => void };

export const BuscaTopo: React.FC = () => {
  const { abrirFicha, employees, currentRole } = useApp();
  const [termo, setTermo] = useState('');
  const [focado, setFocado] = useState(false);
  const [abertaCelular, setAbertaCelular] = useState(false);
  const [ativa, setAtiva] = useState(-1);
  const [leitor, setLeitor] = useState<{ codigo?: string } | null>(null);
  const [cadastroAtivo, setCadastroAtivo] = useState<string | null>(null);
  const [imobilizado, setImobilizado] = useState<{ fichaId?: string; novoComCodigo?: string } | null>(null);
  const [instantes, setInstantes] = useState<number[]>([]);
  const caixa = useRef<HTMLDivElement>(null);
  // Celular: o campo já existe (escondido), então o autoFocus não dispara; mostra na hora e foca
  // ainda no toque (o teclado do iPhone só abre com o foco dentro do gesto)
  const abrirNoCelular = () => {
    flushSync(() => {
      setAbertaCelular(true);
      setFocado(true);
    });
    document.getElementById('busca-topo')?.focus();
  };
  const idLista = useId();
  const { ativos, imobilizados } = useEscaneaveis(focado || !!leitor);
  const vePessoas = currentRole === 'ti_admin' || currentRole === 'ti_suporte' || currentRole === 'rh';

  const fecharBusca = () => {
    setTermo('');
    setAtiva(-1);
    setFocado(false);
    setAbertaCelular(false);
    setInstantes([]);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const opcoes: Opcao[] = useMemo(() => {
    const t = termo.trim();
    if (t.length < 2) return [];
    const nomePessoa = (id?: string) => employees.find((e) => e.id === id)?.nome;
    const equipamentos = ativos
      .filter((a) => casaBusca(t, a.tag, a.nome, a.serialNumber, a.codigoEtiqueta, a.marca, a.modelo, nomePessoa(a.custodianteId)))
      .slice(0, 6)
      .map(
        (a): Opcao => ({
          chave: `a:${a.id}`,
          grupo: 'Equipamentos',
          titulo: `${a.tag} · ${a.nome}`,
          aux: [nomePessoa(a.custodianteId) ? `Com ${nomePessoa(a.custodianteId)}` : '', rotuloSituacao(a)].filter(Boolean).join(' · '),
          abrir: () => abrirFicha({ tipo: 'ativo', id: a.id }),
        })
      );
    const itens = imobilizados
      .filter((i) => casaBusca(t, i.tag, i.descricao, i.fabricante, i.codigoEtiqueta))
      .slice(0, 4)
      .map((i): Opcao => ({ chave: `i:${i.id}`, grupo: 'Imobilizado', titulo: `${i.tag} · ${i.descricao}`, aux: i.fabricante || '', abrir: () => setImobilizado({ fichaId: i.id }) }));
    const pessoas = vePessoas
      ? employees
          .filter((e) => casaBusca(t, e.nome, e.email, e.matricula, e.cargo))
          .slice(0, 4)
          .map((e): Opcao => ({ chave: `p:${e.id}`, grupo: 'Pessoas', titulo: e.nome, aux: [e.cargo, e.status === 'desligado' ? 'Desligado' : ''].filter(Boolean).join(' · '), abrir: () => abrirFicha({ tipo: 'colaborador', id: e.id }) }))
      : [];
    return [...equipamentos, ...itens, ...pessoas];
  }, [termo, ativos, imobilizados, employees, vePessoas, abrirFicha]);

  const escolher = (o: Opcao) => {
    fecharBusca();
    o.abrir();
  };

  const abrirLeitor = (codigo?: string) => {
    fecharBusca();
    setLeitor({ codigo });
  };

  const aoTeclar = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && opcoes.length) {
      e.preventDefault();
      setAtiva((i) => (i + 1) % opcoes.length);
      return;
    }
    if (e.key === 'ArrowUp' && opcoes.length) {
      e.preventDefault();
      setAtiva((i) => (i <= 0 ? opcoes.length - 1 : i - 1));
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      fecharBusca();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (ativa >= 0 && opcoes[ativa]) return escolher(opcoes[ativa]);
      const texto = termo.trim();
      const decisao = decidirEnterBusca(texto, resolverCodigo(texto, ativos, imobilizados), pareceBipador(instantes));
      if (decisao === 'resultado') abrirLeitor(texto);
      else if (opcoes.length === 1) escolher(opcoes[0]);
      return;
    }
    // Instante de cada tecla desde o campo vazio (o bipador digita muito mais rápido que uma pessoa)
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const alvo = e.currentTarget;
      const tudoSelecionado = alvo.selectionStart === 0 && alvo.selectionEnd === alvo.value.length;
      const agora = performance.now();
      setInstantes((l) => (!alvo.value || tudoSelecionado ? [agora] : [...l, agora]));
    }
  };

  const mostrarLista = focado && termo.trim().length >= 2;
  const grupos = ['Equipamentos', 'Imobilizado', 'Pessoas'] as const;
  const iconeGrupo = { Equipamentos: Laptop, Imobilizado: Armchair, Pessoas: UserRound };

  return (
    <>
      {/* Celular: ícones; a busca abre por cima do cabeçalho */}
      <div className={`items-center sm:hidden ${abertaCelular ? 'hidden' : 'flex'}`}>
        <button type="button" className="btn-icone p-2" aria-label="Buscar" title="Buscar" onClick={abrirNoCelular}>
          <Search className="ico-lg" aria-hidden="true" />
        </button>
        <button type="button" className="btn-icone p-2" aria-label="Escanear etiqueta" title="Escanear etiqueta" onClick={() => abrirLeitor()}>
          <ScanLine className="ico-lg" aria-hidden="true" />
        </button>
      </div>

      <div
        ref={caixa}
        className={`${abertaCelular ? 'fixed inset-x-0 top-0 z-40 flex h-16 items-center gap-2 border-b px-3' : 'hidden'} sm:relative sm:inset-auto sm:z-auto sm:flex sm:h-auto sm:w-full sm:max-w-md sm:border-0 sm:px-0`}
        style={abertaCelular ? { background: 'var(--cor-superficie)', borderColor: 'var(--cor-borda)' } : undefined}
        onBlur={(e) => {
          if (!caixa.current?.contains(e.relatedTarget as Node)) {
            setFocado(false);
            setAtiva(-1);
            if (abertaCelular && !termo) setAbertaCelular(false);
          }
        }}
      >
        <div className="relative min-w-0 flex-1">
          <label htmlFor="busca-topo" className="sr-only">
            Buscar equipamento, patrimônio, série ou pessoa
          </label>
          <Search className="ico-sm pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          <input
            id="busca-topo"
            type="search"
            role="combobox"
            aria-expanded={mostrarLista}
            aria-controls={idLista}
            aria-autocomplete="list"
            aria-activedescendant={ativa >= 0 && opcoes[ativa] ? `${idLista}-${ativa}` : undefined}
            value={termo}
            onChange={(e) => {
              setTermo(e.target.value);
              setAtiva(-1);
              if (!e.target.value) setInstantes([]);
            }}
            onFocus={() => setFocado(true)}
            onKeyDown={aoTeclar}
            placeholder="Buscar patrimônio, série, pessoa…"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            className="campo campo-sm pr-10 pl-8"
          />
          <button
            type="button"
            onClick={() => abrirLeitor()}
            aria-label="Escanear etiqueta"
            title="Escanear etiqueta"
            className="btn-icone absolute top-1/2 right-1 hidden -translate-y-1/2 sm:inline-flex"
          >
            <ScanLine className="ico" aria-hidden="true" />
          </button>
          {mostrarLista && (
            <div id={idLista} role="listbox" aria-label="Resultados da busca" className="cartao absolute inset-x-0 top-full z-50 mt-1 max-h-[70dvh] overflow-y-auto py-1 shadow-lg">
              {opcoes.length === 0 ? (
                <div className="space-y-1 px-3 py-2">
                  <p className="texto-aux">Nada encontrado.</p>
                  {!/\s/.test(termo.trim()) && (
                    <button type="button" className="link inline-flex items-center gap-1.5 text-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => abrirLeitor(termo.trim())}>
                      <ScanLine className="ico-sm" aria-hidden="true" /> Ler “{termo.trim()}” como código
                    </button>
                  )}
                </div>
              ) : (
                grupos.map((g) => {
                  const doGrupo = opcoes.map((o, i) => ({ o, i })).filter(({ o }) => o.grupo === g);
                  if (!doGrupo.length) return null;
                  const Icone = iconeGrupo[g];
                  return (
                    <div key={g} role="group" aria-label={g}>
                      <p className="texto-aux px-3 pt-1.5 pb-0.5 font-semibold">{g}</p>
                      {doGrupo.map(({ o, i }) => (
                        <button
                          key={o.chave}
                          id={`${idLista}-${i}`}
                          type="button"
                          role="option"
                          aria-selected={i === ativa}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => escolher(o)}
                          className={`nav-item px-3 py-1.5 ${i === ativa ? 'nav-item-ativo' : ''}`}
                        >
                          <Icone aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{o.titulo}</span>
                            {o.aux && <span className="texto-aux block truncate">{o.aux}</span>}
                          </span>
                        </button>
                      ))}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
        {abertaCelular && (
          <>
            <button type="button" className="btn-icone p-2 sm:hidden" aria-label="Escanear etiqueta" title="Escanear etiqueta" onClick={() => abrirLeitor()}>
              <ScanLine className="ico-lg" aria-hidden="true" />
            </button>
            <button type="button" className="btn-icone p-2 sm:hidden" aria-label="Fechar busca" title="Fechar busca" onClick={fecharBusca}>
              <X className="ico-lg" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {/* Fora do topo (portal): o cabeçalho cria o próprio empilhamento e os avisos ficariam por cima */}
      {createPortal(
      <Suspense fallback={null}>
        {leitor && (
          <EscanearEtiqueta
            codigoInicial={leitor.codigo}
            onFechar={() => setLeitor(null)}
            onAbrirImobilizado={(id) => {
              setLeitor(null);
              setImobilizado({ fichaId: id });
            }}
            onCadastrar={(tipo, codigo) => {
              setLeitor(null);
              if (tipo === 'ativo') setCadastroAtivo(codigo);
              else setImobilizado({ novoComCodigo: codigo });
            }}
          />
        )}
        {cadastroAtivo !== null && <NewAssetModal inicial={{ codigoEtiqueta: cadastroAtivo }} onClose={() => setCadastroAtivo(null)} />}
        {imobilizado && <ImobilizadoAvulso fichaId={imobilizado.fichaId} novoComCodigo={imobilizado.novoComCodigo} onFechar={() => setImobilizado(null)} />}
      </Suspense>,
      document.body
      )}
    </>
  );
};
