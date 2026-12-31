import React, { useState } from 'react';
import { Plus, Tag, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { exemploTag, padraoValido, tagsPeloPadrao, type PadraoTag } from '../../utils/patrimonio.ts';
import { TIPOS_EQUIPAMENTO } from '../../utils/especificacoes.ts';
import { COR_ASSUNTO, TituloSecao } from '../ui/CartaoInfo.tsx';

type Linha = { tipo: string; prefixo: string; digitos: string };

/** Tipos de equipamento do catálogo (sem repetir e sem "Outro") */
const TIPOS = [...new Set(Object.values(TIPOS_EQUIPAMENTO).flat())].filter((t) => t && t !== 'Outro');

const paraRascunho = (p?: PadraoTag | null) => ({
  prefixo: p?.prefixo ?? '',
  digitos: String(p?.digitos ?? 4),
  porTipo: (p?.porTipo ?? []).map((r) => ({ tipo: r.tipo, prefixo: r.prefixo, digitos: String(r.digitos) })) as Linha[],
});

const dig = (v: string) => Math.min(8, Math.max(1, Math.round(Number(v) || 4)));

/** 08/12: padrão da tag de patrimônio (geral + séries próprias por tipo, opcionais) */
export const PatrimonioSettings: React.FC = () => {
  const { settings, updateSettings, currentRole, assets } = useApp();
  const podeEditar = currentRole === 'ti_admin';
  const salvoTxt = JSON.stringify(paraRascunho(settings.padraoTag));
  const [rascunho, setRascunho] = useState(() => paraRascunho(settings.padraoTag));
  const [base, setBase] = useState(salvoTxt);
  // O salvo mudou (carga do banco, outra aba): a tela acompanha
  if (base !== salvoTxt) {
    setBase(salvoTxt);
    setRascunho(paraRascunho(settings.padraoTag));
  }
  const [porTipoAberto, setPorTipoAberto] = useState(() => (settings.padraoTag?.porTipo?.length ?? 0) > 0);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  const alterado = JSON.stringify(rascunho) !== salvoTxt;
  useRegistrarPendencias('padrao-tag', alterado ? ['Padrão da tag de patrimônio não salvo'] : []);

  const montar = (): PadraoTag | null =>
    rascunho.prefixo.trim()
      ? {
          prefixo: rascunho.prefixo.trim().toUpperCase(),
          digitos: dig(rascunho.digitos),
          porTipo: rascunho.porTipo
            .filter((l) => l.tipo && l.prefixo.trim())
            .map((l) => ({ tipo: l.tipo, prefixo: l.prefixo.trim().toUpperCase(), digitos: dig(l.digitos) })),
        }
      : null;
  const padrao = montar();

  const mudar = (campo: 'prefixo' | 'digitos', v: string) => {
    setSalvo(false);
    setRascunho((r) => ({ ...r, [campo]: v }));
  };
  const mudarLinha = (i: number, campo: keyof Linha, v: string) => {
    setSalvo(false);
    setRascunho((r) => ({ ...r, porTipo: r.porTipo.map((l, k) => (k === i ? { ...l, [campo]: v } : l)) }));
  };
  const usados = new Set(rascunho.porTipo.map((l) => l.tipo));

  const salvar = async () => {
    const tipos = rascunho.porTipo.filter((l) => l.tipo).map((l) => l.tipo);
    if (new Set(tipos).size !== tipos.length) return setErro('Cada tipo pode ter só uma série.');
    if (rascunho.porTipo.some((l) => l.tipo && !l.prefixo.trim())) return setErro('Informe o prefixo de cada tipo (ou remova a linha).');
    if (!rascunho.prefixo.trim() && rascunho.porTipo.length) return setErro('Informe também o padrão geral (vale para os demais tipos).');
    setErro(null);
    // Sem prefixo geral = volta à regra antiga (maior tag + 1)
    if (await updateSettings({ padraoTag: montar() })) setSalvo(true);
  };

  // Próxima tag de cada série, pelo inventário atual (o número continua do maior já usado)
  const exemplos = padraoValido(padrao)
    ? [
        { rotulo: 'Geral', tag: tagsPeloPadrao(assets, padrao, '', 1)[0] },
        ...(padrao.porTipo ?? []).map((r) => ({ rotulo: r.tipo, tag: tagsPeloPadrao(assets, padrao, r.tipo, 1)[0] })),
      ]
    : [];

  return (
    <div className="cartao space-y-4 p-4">
      <div>
        <TituloSecao icone={Tag} cor={COR_ASSUNTO.equipamento}>
          Padrão da tag de patrimônio
        </TituloSecao>
        <p className="ajuda">
          A tag sugerida no cadastro segue este padrão. O número continua do maior já usado na série, sem repetir. Em branco, segue a
          maior tag cadastrada + 1.
        </p>
      </div>

      <div className="grid max-w-xl grid-cols-2 gap-3">
        <div>
          <label htmlFor="tag-prefixo" className="rotulo">Prefixo geral</label>
          <input
            id="tag-prefixo"
            value={rascunho.prefixo}
            disabled={!podeEditar}
            onChange={(e) => mudar('prefixo', e.target.value.toUpperCase())}
            placeholder="PAT-"
            className="campo font-mono"
          />
        </div>
        <div>
          <label htmlFor="tag-digitos" className="rotulo">Dígitos do número</label>
          <input
            id="tag-digitos"
            type="number"
            min={1}
            max={8}
            value={rascunho.digitos}
            disabled={!podeEditar}
            onChange={(e) => mudar('digitos', e.target.value)}
            className="campo"
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={porTipoAberto || rascunho.porTipo.length > 0}
          disabled={!podeEditar || rascunho.porTipo.length > 0}
          onChange={(e) => setPorTipoAberto(e.target.checked)}
        />
        Séries separadas para alguns tipos (ex.: notebook NB-, servidor SRV-)
      </label>

      {(porTipoAberto || rascunho.porTipo.length > 0) && (
        <div className="max-w-xl space-y-2">
          {rascunho.porTipo.map((l, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_7rem_5rem_auto] items-center gap-2">
              <select
                aria-label="Tipo de equipamento"
                value={l.tipo}
                disabled={!podeEditar}
                onChange={(e) => mudarLinha(i, 'tipo', e.target.value)}
                className="campo campo-sm"
              >
                <option value="">Escolha o tipo</option>
                {TIPOS.filter((t) => t === l.tipo || !usados.has(t)).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                aria-label={`Prefixo de ${l.tipo || 'tipo'}`}
                value={l.prefixo}
                disabled={!podeEditar}
                onChange={(e) => mudarLinha(i, 'prefixo', e.target.value.toUpperCase())}
                placeholder="NB-"
                className="campo campo-sm font-mono"
              />
              <input
                aria-label={`Dígitos de ${l.tipo || 'tipo'}`}
                type="number"
                min={1}
                max={8}
                value={l.digitos}
                disabled={!podeEditar}
                onChange={(e) => mudarLinha(i, 'digitos', e.target.value)}
                className="campo campo-sm"
              />
              {podeEditar && (
                <button
                  type="button"
                  aria-label={`Remover série de ${l.tipo || 'tipo'}`}
                  onClick={() => {
                    setSalvo(false);
                    setRascunho((r) => ({ ...r, porTipo: r.porTipo.filter((_, k) => k !== i) }));
                  }}
                  className="btn btn-sm btn-secundario"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
          {podeEditar && (
            <button
              type="button"
              onClick={() => {
                setSalvo(false);
                setRascunho((r) => ({ ...r, porTipo: [...r.porTipo, { tipo: '', prefixo: '', digitos: r.digitos || '4' }] }));
              }}
              className="link inline-flex items-center gap-1 text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Adicionar tipo
            </button>
          )}
        </div>
      )}

      {exemplos.length > 0 && (
        <p className="text-sm text-slate-600">
          Próximas tags:{' '}
          {exemplos.map((e) => (
            <span key={e.rotulo} className="mr-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5">
              {e.rotulo}: <strong className="font-mono">{e.tag}</strong>
            </span>
          ))}
        </p>
      )}
      {!padrao && rascunho.prefixo === '' && <p className="texto-aux">Exemplo com prefixo "PAT-" e 4 dígitos: {exemploTag({ prefixo: 'PAT-', digitos: 4 })}</p>}

      {erro && <p role="alert" className="erro">{erro}</p>}
      {salvo && !alterado && <p className="text-emerald-700">Padrão salvo.</p>}
      {podeEditar && (
        <button type="button" onClick={salvar} disabled={!alterado} className="btn btn-primario">
          Salvar padrão
        </button>
      )}
    </div>
  );
};
