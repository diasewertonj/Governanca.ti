/**
 * Ícone do TIPO do equipamento (notebook, monitor, celular, fone…) — fonte única do app.
 * 22/12: juntou o antigo iconeDoAtivo (comum/ItemPatrimonio.tsx) e o iconeDoEquipamento.
 * Escolhido pelo nome (e modelo) e, sem regra que case, pela categoria.
 *
 * Regra visual do dono: ícone só onde ajuda a reconhecer o item, discreto (cinza, no
 * tamanho do texto secundário, sem cor por tipo); em tela densa ou documento, não usar.
 */
import React from 'react';
import {
  BatteryCharging,
  Cable,
  Camera,
  Headphones,
  Keyboard,
  Laptop,
  Monitor,
  Mouse,
  Package,
  PcCase,
  Plug,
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

/** Sem acento e em minúsculas ("Câmera" → "camera") */
const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const POR_NOME: [RegExp, LucideIcon][] = [
  [/notebook|laptop|macbook|ultrabook|chromebook|thinkpad|latitude|elitebook/, Laptop],
  // 07/12: uso geral das salas (TV e caixa de som antes de monitor e fone)
  [/\btv\b|televis|smart tv/, Tv],
  [/caixa de som|soundbar|speaker/, Speaker],
  [/monitor|\btela\b|display/, Monitor],
  [/iphone|celular|smartphone|galaxy|\bmoto\b|redmi|telefone/, Smartphone],
  [/tablet|ipad/, Tablet],
  [/impressora|multifuncional|scanner/, Printer],
  [/teclado|keyboard/, Keyboard],
  [/mouse/, Mouse],
  [/headset|fone|headphone/, Headphones],
  [/servidor|server|\bnas\b|storage/, Server],
  [/switch|roteador|router|firewall|access point|\bap\b|wi-?fi|fortigate/, Router],
  [/desktop|workstation|gabinete|computador|\bpc\b|mini ?pc|optiplex|thinkcentre/, PcCase],
  [/projetor/, Projector],
  [/camera|webcam/, Camera],
  [/cabo|hdmi|displayport/, Cable],
  [/carregador|fonte/, BatteryCharging],
  [/adaptador|\bhub\b|dock/, Plug],
];
const POR_CATEGORIA: Record<AssetCategory, LucideIcon> = {
  hardware: Laptop,
  periferico: Keyboard,
  telefonia: Smartphone,
  rede: Router,
  audiovisual: Projector,
  impressao: Printer,
  software: Package,
};

export const iconeDoEquipamento = (nome: string, categoria?: AssetCategory, modelo?: string): LucideIcon => {
  const texto = semAcento(`${nome} ${modelo || ''}`);
  return POR_NOME.find(([r]) => r.test(texto))?.[1] || (categoria && POR_CATEGORIA[categoria]) || Package;
};

/** Mesmo ícone, a partir do equipamento cadastrado */
export const iconeDoAtivo = (a: { nome: string; categoria?: AssetCategory; modelo?: string }): LucideIcon => iconeDoEquipamento(a.nome, a.categoria, a.modelo);

/** Quadradinho cinza com o ícone do tipo (lista de equipamentos; sem criar componente durante o render) */
export const MarcadorEquipamento: React.FC<{ nome: string; categoria?: AssetCategory }> = ({ nome, categoria }) =>
  React.createElement(
    'span',
    { className: 'grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500', 'aria-hidden': true },
    React.createElement(iconeDoEquipamento(nome, categoria), { className: 'h-4 w-4' })
  );

/** Ícone em linha, discreto: cinza e no tamanho do texto secundário (ao lado do nome do item) */
export const IconeTipo: React.FC<{ nome: string; categoria?: AssetCategory; modelo?: string; className?: string }> = ({ nome, categoria, modelo, className = '' }) =>
  React.createElement(iconeDoEquipamento(nome, categoria, modelo), {
    className: `inline-block h-3.5 w-3.5 shrink-0 -translate-y-px align-middle text-slate-400 ${className}`,
    'aria-hidden': true,
  });
