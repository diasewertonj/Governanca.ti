/**
 * Seção 48 · Gráficos leves da Visão geral de Custos (SVG próprio, sem biblioteca):
 * gasto mês a mês contra o orçamento e gasto por categoria. Cada barra e cada fatia
 * leva à lista de gastos; o detalhe aparece ao passar o mouse.
 */
import React, { useId, useState } from 'react';
import { brl } from '../../utils/financeiro.ts';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * Barras dos 12 meses; a linha tracejada é o orçamento de cada mês
 * (orcamentoMeses do useGestao: meses cadastrados, com o fallback anual÷12
 * só quando não há cadastro mensal — nunca um anual÷12 calculado na tela).
 */
export const GastoMensal: React.FC<{ valores: number[]; orcadoMeses?: number[]; mesAtual: number; onAbrir: (mes: number) => void }> = ({ valores, orcadoMeses, mesAtual, onAbrir }) => {
  const id = useId();
  const [foco, setFoco] = useState<number>();
  const orcadoDoMes = (i: number) => orcadoMeses?.[i] || 0;
  const temOrcado = (orcadoMeses || []).some((v) => v > 0);
  const max = Math.max(...valores, ...(orcadoMeses || []), 1) * 1.12;
  const A = 150; // altura útil
  const y = (v: number) => 10 + A - (v / max) * A;
  const L = 44; // largura de cada mês
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${12 * L + 8} ${A + 34}`} className="w-full" role="img" aria-label="Gasto de cada mês do ano contra o orçamento">
        <defs>
          <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3b82f6" />
            <stop offset="1" stopColor="#1d4ed8" />
          </linearGradient>
          <linearGradient id={`${id}v`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f87171" />
            <stop offset="1" stopColor="#b91c1c" />
          </linearGradient>
        </defs>
        <line x1="4" x2={12 * L + 4} y1={10 + A} y2={10 + A} className="stroke-slate-300" />
        {valores.map((v, i) => {
          const acima = orcadoDoMes(i) > 0 && v > orcadoDoMes(i);
          const futuro = i > mesAtual;
          const x = 4 + i * L + 9;
          return (
            <g key={i} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(undefined)} onClick={() => onAbrir(i)} className="cursor-pointer">
              <rect x={4 + i * L} y="0" width={L} height={A + 34} fill="transparent" />
              {v > 0 && (
                <rect
                  x={x}
                  y={y(v)}
                  width={L - 18}
                  height={10 + A - y(v)}
                  rx="5"
                  fill={`url(#${id}${acima ? 'v' : 'a'})`}
                  opacity={futuro ? 0.35 : foco === undefined || foco === i ? 1 : 0.55}
                  className="transition-opacity"
                />
              )}
              <text x={x + (L - 18) / 2} y={A + 28} textAnchor="middle" className={`text-[11px] ${i === mesAtual ? 'fill-slate-900 font-semibold' : 'fill-slate-500'}`}>
                {MESES[i]}
              </text>
            </g>
          );
        })}
        {temOrcado && (
          <polyline
            points={valores.map((_, i) => `${4 + i * L + L / 2},${y(orcadoDoMes(i))}`).join(' ')}
            fill="none"
            stroke="#ef4444"
            strokeWidth="1.5"
            strokeDasharray="6 5"
            pointerEvents="none"
          />
        )}
      </svg>
      {foco !== undefined && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
          style={{ left: `${((4 + foco * L + L / 2) / (12 * L + 8)) * 100}%` }}
        >
          <b className="font-semibold">{MESES[foco]}</b> · {brl(valores[foco])}
          {orcadoDoMes(foco) > 0 ? <span className="block text-gray-300">orçamento do mês {brl(orcadoDoMes(foco))}</span> : null}
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-4 texto-aux">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-blue-600" /> Gasto do mês</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-red-600" /> Acima do orçamento</span>
        {temOrcado ? <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-red-500" /> Orçamento de cada mês</span> : null}
      </div>
    </div>
  );
};

/** Cores fixas por posição no ranking da rosca (até 5 fatias; o resto vira "Outros") */
const CORES = ['#2563eb', '#f97316', '#10b981', '#eab308', '#94a3b8'];

/** Rosca do gasto por categoria, com o total no meio */
export const RoscaCategorias: React.FC<{ fatias: { chave: string; rotulo: string; valor: number }[]; onAbrir: (chaves: string[], rotulo: string) => void }> = ({ fatias, onAbrir }) => {
  const [foco, setFoco] = useState<number>();
  const ord = [...fatias].filter((f) => f.valor > 0).sort((a, b) => b.valor - a.valor);
  const top: { chaves: string[]; rotulo: string; valor: number }[] = (ord.length > 5 ? [...ord.slice(0, 4), { chave: '', rotulo: 'Outros', valor: 0 }] : ord).map((f) =>
    f.chave ? { chaves: [f.chave], rotulo: f.rotulo, valor: f.valor } : { chaves: ord.slice(4).map((x) => x.chave), rotulo: 'Outros', valor: ord.slice(4).reduce((s, x) => s + x.valor, 0) }
  );
  const total = top.reduce((s, f) => s + f.valor, 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  const inicio = top.map((_, i) => top.slice(0, i).reduce((s, f) => s + (f.valor / total) * C, 0));
  if (!total) return <p className="texto-aux">Nenhum gasto lançado no ano.</p>;
  const sel = foco !== undefined ? top[foco] : undefined;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 140 140" className="h-40 w-40 shrink-0 drop-shadow-sm" role="img" aria-label="Gasto do ano por categoria">
        <circle cx="70" cy="70" r={R} fill="none" strokeWidth="22" className="stroke-slate-100" />
        <g transform="rotate(-90 70 70)">
          {top.map((f, i) => {
            const len = (f.valor / total) * C;
            return (
              <circle
                key={f.rotulo}
                cx="70"
                cy="70"
                r={R}
                fill="none"
                stroke={CORES[i]}
                strokeWidth={foco === i ? 26 : 22}
                strokeDasharray={`${Math.max(len - 2, 0.5)} ${C}`}
                strokeDashoffset={-inicio[i]}
                className="cursor-pointer transition-all"
                onMouseEnter={() => setFoco(i)}
                onMouseLeave={() => setFoco(undefined)}
                onClick={() => onAbrir(f.chaves, f.rotulo)}
              />
            );
          })}
        </g>
        <text x="70" y="66" textAnchor="middle" className="fill-slate-500 text-[10px]">{sel ? sel.rotulo : 'Total no ano'}</text>
        <text x="70" y="83" textAnchor="middle" className="fill-slate-900 text-[13px] font-semibold">{brl(sel ? sel.valor : total)}</text>
      </svg>
      <ul className="min-w-0 flex-1 space-y-1.5">
        {top.map((f, i) => (
          <li key={f.rotulo}>
            <button
              type="button"
              onClick={() => onAbrir(f.chaves, f.rotulo)}
              onMouseEnter={() => setFoco(i)}
              onMouseLeave={() => setFoco(undefined)}
              className="flex w-full items-center gap-2 rounded-md px-1.5 py-0.5 text-left hover:bg-slate-50"
            >
              <span className="h-3 w-3 shrink-0 rounded" style={{ background: CORES[i] }} />
              <span className="min-w-0 flex-1 truncate">{f.rotulo}</span>
              <span className="num texto-aux">{Math.round((f.valor / total) * 100)}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Barra de orçamento usado: verde até 90%, âmbar até 100%, vermelha acima */
export const MedidorOrcamento: React.FC<{ usado?: number }> = ({ usado }) => {
  if (usado === undefined) return null;
  const cor = usado >= 1 ? 'from-red-500 to-red-700' : usado >= 0.9 ? 'from-amber-400 to-amber-600' : 'from-emerald-400 to-emerald-600';
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" role="meter" aria-valuenow={Math.round(usado * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Orçamento usado">
      <div className={`h-full rounded-full bg-gradient-to-r ${cor}`} style={{ width: `${Math.min(usado, 1) * 100}%` }} />
    </div>
  );
};
