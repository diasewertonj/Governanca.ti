/**
 * Seção 50 · Ícone discreto (cinza) ao lado do rótulo dos dados das fichas, escolhido pelo
 * próprio rótulo — vale também para as especificações personalizadas dos equipamentos.
 * Sem regra que case, o dado fica sem ícone. A primeira regra que casa vale.
 */
import React from 'react';
import {
  BatteryMedium,
  Box,
  Briefcase,
  Building2,
  CalendarDays,
  CircleDot,
  Coins,
  Cpu,
  CreditCard,
  Globe,
  HardDrive,
  KeyRound,
  Layers,
  LifeBuoy,
  Lock,
  Mail,
  MapPin,
  MemoryStick,
  Monitor,
  Network,
  Phone,
  Receipt,
  RefreshCw,
  Shield,
  Smartphone,
  StickyNote,
  Tag,
  User,
  Wallet,
  Wifi,
  type LucideIcon,
} from 'lucide-react';

const REGRAS: [RegExp, LucideIcon][] = [
  [/bitlocker|criptograf|senha|recupera/i, Lock],
  [/processador|cpu/i, Cpu],
  [/mem[óo]ria|\bram\b/i, MemoryStick],
  [/armazenamento|disco|ssd|\bhd\b/i, HardDrive],
  [/sistema operacional|\bso\b|tela|monitor|polegada|resolu/i, Monitor],
  [/bateria/i, BatteryMedium],
  [/imei|celular|chip/i, Smartphone],
  [/telefone|ramal|linha/i, Phone],
  [/wi-?fi|wireless/i, Wifi],
  [/\bmac\b|\bip\b|rede|hostname|dom[íi]nio/i, Network],
  [/chave|licen[çc]a|assento|id do contrato/i, KeyRound],
  [/s[ée]rie|service tag|patrim|etiqueta|c[óo]digo|n[úu]mero/i, Tag],
  [/marca|modelo|fabricante/i, Box],
  [/categoria|tipo/i, Layers],
  [/situa[çc][ãa]o|status/i, CircleDot],
  [/e-?mail/i, Mail],
  [/site|painel|url/i, Globe],
  [/nota fiscal|\bnf\b|fatura/i, Receipt],
  [/reajuste|renova/i, RefreshCw],
  [/[úu]ltimo dia|data|admiss|cadastrad|desde|validade|garantia|vig[êe]ncia|in[íi]cio|fim|prazo|aviso/i, CalendarDays],
  [/pagamento|cart[ãa]o/i, CreditCard],
  [/moeda|c[âa]mbio/i, Coins],
  [/valor|pre[çc]o|custo|multa|total|unit[áa]rio/i, Wallet],
  [/fornecedor|cnpj|empresa|loja/i, Building2],
  [/setor|local|unidade|filial|centro de custo/i, MapPin],
  [/cargo|fun[çc][ãa]o/i, Briefcase],
  [/perfil|acesso|permiss/i, Shield],
  [/sla|suporte/i, LifeBuoy],
  [/observa|nota\b|coment/i, StickyNote],
  [/quem sai|pessoa|gestor|respons|contato|titular|solicitante|pedido por|aprovad|para quem|colaborador|equipe/i, User],
];

export const iconeDoDado = (rotulo: string): LucideIcon | undefined => REGRAS.find(([r]) => r.test(rotulo))?.[1];

/** Ícone do dado (ou nada), sem criar componente durante o render */
export const IconeDado: React.FC<{ rotulo: string; className?: string }> = ({ rotulo, className = 'h-3.5 w-3.5 shrink-0 text-slate-400' }) => {
  const icone = iconeDoDado(rotulo);
  return icone ? React.createElement(icone, { className, 'aria-hidden': true }) : null;
};