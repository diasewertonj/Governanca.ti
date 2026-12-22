/**
 * Seção 19: cada item que está com a pessoa num cartãozinho próprio, com o
 * ícone do tipo (notebook, monitor, celular, acessório…) — mais fácil de ver
 * o que a pessoa tem de relance. O cartão inteiro é clicável quando há ficha.
 */
import React from 'react';
import {
  BatteryCharging,
  Cable,
  HardDrive,
  Headphones,
  Keyboard,
  type LucideIcon,
  Monitor,
  Mouse,
  Package,
  Plug,
  Usb,
  Webcam,
} from 'lucide-react';
import type { TipoAcessorio } from '../../types/index.ts';

/** 22/12: o ícone do equipamento tem uma fonte só (ui/iconeEquipamento.ts) */
export { iconeDoAtivo } from '../ui/iconeEquipamento.ts';

const ICONE_ACESSORIO: Record<TipoAcessorio, LucideIcon> = {
  monitor: Monitor,
  mouse: Mouse,
  teclado: Keyboard,
  cabo: Cable,
  headset: Headphones,
  adaptador: Plug,
  carregador: BatteryCharging,
  webcam: Webcam,
  hub_usb: Usb,
  suporte: Monitor,
  hd_externo: HardDrive,
  outro: Package,
};
export const iconeDoAcessorio = (tipo?: TipoAcessorio): LucideIcon => ICONE_ACESSORIO[tipo || 'outro'] || Package;

/** Cartão de um item: ícone à esquerda, identificação e detalhes; clicável quando abre a ficha */
export const CartaoItem: React.FC<{
  icone: LucideIcon;
  titulo: React.ReactNode;
  codigo?: React.ReactNode;
  detalhes?: React.ReactNode[];
  extra?: React.ReactNode;
  onAbrir?: () => void;
  rotuloAbrir?: string;
}> = ({ icone: Icone, titulo, codigo, detalhes = [], extra, onAbrir, rotuloAbrir }) => {
  const conteudo = (
    <>
      {/* 22/12 (reteste): ícone do tipo discreto, cinza (sem cor por tipo) */}
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500" aria-hidden="true">
        <Icone className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        {codigo && <span className="texto-aux block font-mono">{codigo}</span>}
        <span className="block font-semibold break-words text-slate-900">{titulo}</span>
        {detalhes.filter(Boolean).map((d, i) => (
          <span key={i} className="texto-aux block break-words">
            {d}
          </span>
        ))}
      </span>
      {extra && <span className="shrink-0 self-start">{extra}</span>}
    </>
  );
  return onAbrir ? (
    <button
      type="button"
      onClick={onAbrir}
      aria-label={rotuloAbrir}
      className="cartao flex w-full items-start gap-3 p-3 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40"
    >
      {conteudo}
    </button>
  ) : (
    <div className="cartao flex items-start gap-3 p-3">{conteudo}</div>
  );
};
