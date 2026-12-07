/**
 * Seção 50 · Marcador do tipo do equipamento nas listas (só na coluna do nome, em cinza):
 * escolhido pelo nome e, sem regra que case, pela categoria.
 */
import React from 'react';
import {
  Camera,
  Headphones,
  Keyboard,
  Laptop,
  Monitor,
  Mouse,
  Package,
  PcCase,
  Printer,
  Projector,
  Router,
  Server,
  Smartphone,
  Speaker,
  Tablet,
  Tv,
  type LucideIcon,
} from 'lucide-react';
import type { AssetCategory } from '../../types/index.ts';

const POR_NOME: [RegExp, LucideIcon][] = [
  [/notebook|laptop|macbook|ultrabook|chromebook/i, Laptop],
  // 07/12: uso geral das salas (TV e caixa de som antes de monitor e fone)
  [/\btv\b|televis|smart tv/i, Tv],
  [/caixa de som|soundbar|speaker/i, Speaker],
  [/monitor|tela\b|display/i, Monitor],
  [/iphone|celular|smartphone|galaxy|moto\b|telefone/i, Smartphone],
  [/tablet|ipad/i, Tablet],
  [/impressora|multifuncional|scanner/i, Printer],
  [/teclado|keyboard|kit teclado/i, Keyboard],
  [/mouse/i, Mouse],
  [/headset|fone|headphone/i, Headphones],
  [/servidor|server|\bnas\b|storage/i, Server],
  [/switch|roteador|router|firewall|access point|\bap\b|fortigate/i, Router],
  [/desktop|workstation|gabinete|\bpc\b|mini pc|optiplex|thinkcentre/i, PcCase],
  [/projetor/i, Projector],
  [/c[âa]mera|webcam/i, Camera],
];
const POR_CATEGORIA: Record<AssetCategory, LucideIcon> = { hardware: Laptop, periferico: Mouse, telefonia: Smartphone, rede: Router, audiovisual: Projector, impressao: Printer, software: Package };

export const iconeDoEquipamento = (nome: string, categoria?: AssetCategory): LucideIcon =>
  POR_NOME.find(([r]) => r.test(nome))?.[1] || (categoria && POR_CATEGORIA[categoria]) || Package;

/** Quadradinho cinza com o ícone do tipo (sem criar componente durante o render) */
export const MarcadorEquipamento: React.FC<{ nome: string; categoria?: AssetCategory }> = ({ nome, categoria }) =>
  React.createElement(
    'span',
    { className: 'grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500', 'aria-hidden': true },
    React.createElement(iconeDoEquipamento(nome, categoria), { className: 'h-4 w-4' })
  );
