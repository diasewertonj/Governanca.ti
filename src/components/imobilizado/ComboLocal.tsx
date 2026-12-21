/**
 * 09/12 · Combo de local com busca e "+ Criar «texto»" (lista de locais da empresa, ligada à unidade).
 * Usado no Imobilizado e no local exato dos equipamentos de T.I.
 */
import React, { useId, useMemo, useRef, useState } from 'react';
import { MapPin, Plus } from 'lucide-react';
import { IconeDado } from '../ui/iconesDado.ts';
import type { LocalFisico } from '../../types/index.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { chaveLocal, localParecido } from '../../utils/locais.ts';

export const nomeDoLocal = (l?: LocalFisico, comUnidade = true) => (l ? (comUnidade && l.unidadeNome ? `${l.unidadeNome} › ${l.nome}` : l.nome) : '');

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const ComboLocal: React.FC<{
  valor?: string;
  onMudar: (local: LocalFisico | undefined) => void;
  locais: LocalFisico[];
  unidades: { id: string; nome: string }[];
  onCriar: (nome: string, unidadeId?: string) => Promise<LocalFisico>;
  /** Unidade sugerida para criar (ex.: a escolhida no formulário) */
  unidadePadrao?: string;
  id?: string;
  rotulo?: string;
  obrigatorio?: boolean;
  invalido?: boolean;
}> = ({ valor, onMudar, locais, unidades, onCriar, unidadePadrao, id, rotulo = 'Local', obrigatorio, invalido }) => {
  const autoId = useId();
  const campoId = id || `local-${autoId}`;
  // 14/12: o local recém-criado vale na hora, mesmo que a lista ainda não o traga (recarga em andamento)
  const [criado, setCriado] = useState<LocalFisico | undefined>(undefined);
  const lista = useMemo(() => (criado && !locais.some((l) => l.id === criado.id) ? [...locais, criado] : locais), [locais, criado]);
  const escolhido = lista.find((l) => l.id === valor);
  const [texto, setTexto] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [unidade, setUnidade] = useState(unidadePadrao || (unidades.length === 1 ? unidades[0].id : ''));
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // 21/12: nome quase igual a um local que já existe ("Estoque T.I." x "Estoque de T.I."): avisa antes de criar
  const [confirmarParecido, setConfirmarParecido] = useState<string | null>(null);
  const fechar = useRef<number | undefined>(undefined);

  const busca = texto ?? '';
  const opcoes = useMemo(() => {
    const t = sem(busca.trim());
    return lista
      .filter((l) => l.ativo || l.id === valor)
      .filter((l) => !t || sem(nomeDoLocal(l)).includes(t) || chaveLocal(l.nome) === chaveLocal(busca))
      .sort((a, b) => nomeDoLocal(a).localeCompare(nomeDoLocal(b), 'pt-BR'))
      .slice(0, 50);
  }, [lista, busca, valor]);
  const exato = opcoes.some((l) => sem(l.nome) === sem(busca.trim()) && (l.unidadeId || '') === (unidade || ''));

  const escolher = (l: LocalFisico | undefined) => {
    window.clearTimeout(fechar.current);
    onMudar(l);
    setTexto(null);
    setAberto(false);
    setErro(null);
  };

  const criar = async () => {
    const nome = busca.trim();
    if (!nome) return;
    const parecido = localParecido(nome, lista.filter((l) => l.ativo));
    if (parecido && confirmarParecido !== nome) {
      setConfirmarParecido(nome);
      setErro(`Já existe o local "${nomeDoLocal(parecido)}", com nome quase igual. Escolha-o na lista ou clique de novo em Criar para criar "${nome}" mesmo assim.`);
      return;
    }
    setConfirmarParecido(null);
    setCriando(true);
    setErro(null);
    try {
      const novo = await onCriar(nome, unidade || undefined);
      setCriado(novo);
      escolher(novo);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setCriando(false);
    }
  };

  return (
    <div className="space-y-1">
      <label htmlFor={campoId} className="rotulo">
        <IconeDado rotulo={rotulo} className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />{rotulo}
        {obrigatorio && ' *'}
      </label>
      <div className="flex flex-wrap gap-2">
        {unidades.length > 1 && (
          <select aria-label="Unidade do local" value={unidade} onChange={(e) => setUnidade(e.target.value)} className="campo w-auto">
            <option value="">Sem unidade</option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </select>
        )}
        <div className="relative min-w-[12rem] flex-1">
          <input
            id={campoId}
            role="combobox"
            aria-expanded={aberto}
            aria-controls={`${campoId}-lista`}
            aria-invalid={invalido || undefined}
            autoComplete="off"
            value={texto ?? nomeDoLocal(escolhido)}
            placeholder="Buscar ou criar local…"
            onChange={(e) => {
              setTexto(e.target.value);
              setAberto(true);
            }}
            onFocus={() => {
              window.clearTimeout(fechar.current);
              setTexto('');
              setAberto(true);
            }}
            onBlur={() => {
              fechar.current = window.setTimeout(() => {
                setAberto(false);
                setTexto(null);
              }, 150);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (opcoes.length === 1 && busca.trim()) escolher(opcoes[0]);
                else if (!exato && busca.trim()) void criar();
              }
            }}
            className="campo pl-8"
          />
          <MapPin className="ico-sm pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          {aberto && (
            <ul id={`${campoId}-lista`} role="listbox" tabIndex={-1} className="cartao absolute z-30 mt-1 max-h-64 w-full overflow-y-auto p-1 shadow-lg">
              {opcoes.map((l) => (
                <li key={l.id} role="option" aria-selected={l.id === valor}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => escolher(l)}
                    className={`w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100 ${l.id === valor ? 'font-semibold' : ''}`}
                  >
                    {l.nome}
                    {l.unidadeNome && <span className="texto-aux"> · {l.unidadeNome}</span>}
                  </button>
                </li>
              ))}
              {busca.trim() && !exato && (
                <li role="option" aria-selected={false}>
                  <button
                    type="button"
                    disabled={criando}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void criar()}
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    <Plus className="ico-sm" aria-hidden="true" /> {confirmarParecido === busca.trim() ? 'Criar mesmo assim' : 'Criar'} «{busca.trim()}»
                    {unidade && <span className="texto-aux font-normal"> em {unidades.find((u) => u.id === unidade)?.nome}</span>}
                  </button>
                </li>
              )}
              {opcoes.length === 0 && !busca.trim() && <li className="texto-aux px-2 py-1.5">Nenhum local ainda. Digite o nome para criar.</li>}
            </ul>
          )}
        </div>
      </div>
      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
};
