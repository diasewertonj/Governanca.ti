import React from 'react';
import { corBarraUso } from '../../utils/monitoramento.ts';

/** Barra de uso (disco, memória, CPU): verde, âmbar acima do que fecha o alerta, vermelha acima do que abre */
export function BarraUso({ pct, rotulo, abre, fecha }: { pct: number; rotulo: string; abre: number; fecha: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={rotulo}>
        <span className={`block h-full ${corBarraUso(pct, abre, fecha)}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </span>
      <span className="w-10 text-right font-medium">{Math.round(pct)}%</span>
    </span>
  );
}