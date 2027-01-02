import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDate, isoLocal } from '../../utils/formatters.ts';

/**
 * Seletor de data próprio (17/12): o calendário nativo do input type=date
 * fechava sem selecionar ao clicar no dia em alguns navegadores. Aqui o
 * clique no dia sempre seleciona; min/max desabilitam os dias fora do limite.
 * O valor continua ISO (aaaa-mm-dd), como no input nativo.
 */
export const CampoData: React.FC<{
  id?: string;
  valor: string;
  onMudar: (iso: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  className?: string;
  ariaLabel?: string;
}> = ({ id, valor, onMudar, min, max, required, className = 'campo w-full', ariaLabel }) => {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const base = valor || min || isoLocal(new Date());
  // Mês navegado nas setas; sem navegação, mostra o mês do valor
  const [mesNavegado, setMesNavegado] = useState<string | null>(null);
  const anoMes = mesNavegado || base.slice(0, 7);
  const setAnoMes = setMesNavegado;

  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Esc fecha só o calendário; sem isto a janela de baixo fechava junto (App.tsx)
      e.preventDefault();
      setAberto(false);
    };
    document.addEventListener('mousedown', fechar);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', fechar);
      document.removeEventListener('keydown', tecla);
    };
  }, [aberto]);

  const [ano, mes] = anoMes.split('-').map(Number);
  const primeiro = new Date(ano, mes - 1, 1);
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const vazios = primeiro.getDay(); // domingo = 0
  const hoje = isoLocal(new Date());
  const nomeMes = primeiro.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  const mudarMes = (delta: number) => {
    const d = new Date(ano, mes - 1 + delta, 1);
    setAnoMes(isoLocal(d).slice(0, 7));
  };
  const foraDoLimite = (iso: string) => Boolean((min && iso < min) || (max && iso > max));

  return (
    <div ref={raiz} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-label={ariaLabel}
        aria-required={required || undefined}
        onClick={() => setAberto((a) => !a)}
        className={`${className} flex items-center justify-between gap-2 text-left`}
      >
        <span className={valor ? '' : 'text-slate-400'}>{valor ? formatDate(valor) : 'Escolha a data'}</span>
        <Calendar className="ico-sm shrink-0 text-slate-400" aria-hidden="true" />
      </button>
      {aberto && (
        <div
          role="dialog"
          aria-label="Escolher data"
          className="absolute left-0 top-full z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="Mês anterior" onClick={() => mudarMes(-1)} className="btn btn-sm btn-discreto">
              <ChevronLeft aria-hidden="true" />
            </button>
            <span className="font-semibold capitalize text-slate-900">{nomeMes}</span>
            <button type="button" aria-label="Próximo mês" onClick={() => mudarMes(1)} className="btn btn-sm btn-discreto">
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-500" aria-hidden="true">
            {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => (
              <span key={i} className="py-1 font-semibold">
                {d}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: vazios }, (_, i) => (
              <span key={`v${i}`} />
            ))}
            {Array.from({ length: diasNoMes }, (_, i) => {
              const dia = i + 1;
              const iso = `${anoMes}-${String(dia).padStart(2, '0')}`;
              const desabilitado = foraDoLimite(iso);
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={desabilitado}
                  aria-label={formatDate(iso)}
                  aria-pressed={iso === valor}
                  onClick={() => {
                    onMudar(iso);
                    setAberto(false);
                  }}
                  className={`rounded-lg py-1.5 text-sm transition-colors ${
                    iso === valor
                      ? 'bg-blue-600 font-semibold text-white'
                      : desabilitado
                        ? 'cursor-not-allowed text-slate-300'
                        : iso === hoje
                          ? 'font-semibold text-blue-700 ring-1 ring-blue-300 hover:bg-blue-50'
                          : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {dia}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between border-t border-slate-100 pt-2">
            <button
              type="button"
              disabled={foraDoLimite(hoje)}
              onClick={() => {
                onMudar(hoje);
                setAberto(false);
              }}
              className="btn btn-sm btn-discreto"
            >
              Hoje
            </button>
            {!required && valor && (
              <button
                type="button"
                onClick={() => {
                  onMudar('');
                  setAberto(false);
                }}
                className="btn btn-sm btn-discreto"
              >
                Limpar
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
