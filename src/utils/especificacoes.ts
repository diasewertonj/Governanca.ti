// =============================================================================
// Seção 9.3 · Cadastro de equipamento padronizado.
// Especificações estruturadas (com sugestões) gravadas nos campos atuais do
// ativo (customFields): nada muda no banco. As chaves antigas continuam
// preenchidas (processador, memoriaRam, armazenamento, macAddress) para quem
// já lê esses campos; as novas guardam as partes para editar depois.
// =============================================================================
import type { AssetCategory, CustomFieldDefinition } from '../types/index.ts';
import { CAMPOS_POR_CHAVE, TIPOS_EQUIPAMENTO, fabricantesDoTipo, valorCampo } from './categoriasAtivo.ts';

/** Fabricantes sugeridos (a lista aceita qualquer outro nome digitado) */
export const FABRICANTES: Record<'equipamento' | 'telefonia' | 'acessorio' | 'software', string[]> = {
  equipamento: ['Dell', 'Lenovo', 'HP', 'Apple', 'Samsung', 'LG', 'Acer', 'Asus', 'Positivo', 'Multilaser', 'Microsoft', 'Vaio', 'AOC', 'Philips', 'BenQ', 'Epson', 'Brother', 'APC', 'SMS'],
  telefonia: ['Apple', 'Samsung', 'Motorola', 'Xiaomi', 'Realme', 'Asus', 'Nokia', 'Intelbras', 'Cisco', 'Ubiquiti', 'TP-Link', 'Mikrotik', 'Huawei', 'Grandstream', 'Yealink'],
  acessorio: ['Logitech', 'Microsoft', 'Dell', 'HP', 'Lenovo', 'Multilaser', 'C3Tech', 'JBL', 'Jabra', 'Plantronics (Poly)', 'Razer', 'Redragon', 'Philips', 'Samsung', 'LG', 'AOC', 'Ugreen', 'Baseus', 'Anker', 'Intelbras'],
  software: ['Microsoft', 'Google', 'Adobe', 'Autodesk', 'Atlassian', 'Salesforce', 'Oracle', 'SAP', 'TOTVS', 'Slack', 'Zoom', 'OpenAI', 'Anthropic', 'Figma', 'Notion', 'GitHub', 'AWS', 'Kaspersky', 'ESET', 'Sophos', 'Fortinet', 'Bitdefender', 'TeamViewer', 'AnyDesk'],
};

/** Só os fabricantes do tipo (switch → marcas de rede; projetor → marcas de projetor). Sem tipo: os da categoria */
export const fabricantesDaCategoria = (c: AssetCategory, tipo = '') => (c === 'software' ? FABRICANTES.software : fabricantesDoTipo(c, tipo));
/** Celular/smartphone: tem IMEI, memória, armazenamento e sistema (Android/iOS) */
export const ehSmartphone = (c: AssetCategory, tipo = '') => c === 'telefonia' && (!tipo || /smartphone|celular|iphone/i.test(tipo));

/** Sistema operacional sugerido pela categoria, tipo e marca (só sugestão: aceita qualquer valor) */
export const ehTablet = (c: AssetCategory, tipo = '') => c === 'hardware' && /tablet|ipad/i.test(tipo);

export function soSugerido(c: AssetCategory, tipo = '', marca = ''): string {
  const apple = /apple/i.test(marca);
  if (c === 'telefonia') return ehSmartphone(c, tipo) ? (apple ? 'iOS' : 'Android') : '';
  if (c !== 'hardware') return '';
  // Tablet antes da regra Apple: iPad roda iPadOS, não macOS
  if (ehTablet(c, tipo)) return apple ? 'iPadOS' : 'Android';
  if (apple) return 'macOS Sequoia 15.x';
  if (/servidor/i.test(tipo)) return 'Windows Server 2022';
  return 'Windows 11 Pro 64-bit';
}

/** Fabricante do processador pela linha digitada ("Core i7" → Intel; "M3" → Apple) */
export function fabricanteDaLinha(linha: string): string | undefined {
  const l = linha.trim().toLowerCase();
  if (!l) return undefined;
  return Object.entries(CPU_LINHAS).find(([, linhas]) => linhas.some((x) => x.toLowerCase() === l))?.[0];
}

/** Fim de garantia sugerido: aquisição + meses (padrão de fábrica: 12) */
export function garantiaSugerida(aquisicao: string, meses = 12): string {
  const m = aquisicao.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1 + meses, Number(m[3]));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Periféricos simples: a tag de patrimônio identifica; número de série é opcional */
export const serieOpcional = (c: AssetCategory, tipo = '') =>
  (c === 'periferico' && /mouse|teclado|kit|fone|headset|webcam/i.test(tipo)) ||
  /telefone fixo|\brack\b|patch panel|tela de proje/i.test(tipo);

/** Tipo de periférico que é o kit teclado + mouse */
export const ehTipoKit = (tipo = '') => /\bkit\b/i.test(tipo) && /teclado/i.test(tipo) && /mouse/i.test(tipo);

/** Tipo do equipamento (primeira palavra do nome sugerido): catálogo em categoriasAtivo.ts */
export { TIPOS_EQUIPAMENTO };

export const MEMORIA_TAMANHOS = ['4', '8', '12', '16', '24', '32', '36', '48', '64', '128'];
export const MEMORIA_TIPOS = ['DDR3', 'DDR4', 'DDR5', 'LPDDR4X', 'LPDDR5', 'LPDDR5X', 'Unificada'];
export const DISCO_TIPOS = ['SSD NVMe', 'SSD SATA', 'HD', 'eMMC'];
export const DISCO_CAPACIDADES = ['128 GB', '256 GB', '512 GB', '1 TB', '2 TB', '4 TB'];
export const CPU_FABRICANTES = ['Intel', 'AMD', 'Apple', 'Qualcomm', 'MediaTek'];
export const CPU_LINHAS: Record<string, string[]> = {
  Intel: ['Core i3', 'Core i5', 'Core i7', 'Core i9', 'Core Ultra 5', 'Core Ultra 7', 'Core Ultra 9', 'Core 3', 'Core 5', 'Core 7', 'Celeron', 'Pentium', 'Xeon'],
  AMD: ['Ryzen 3', 'Ryzen 5', 'Ryzen 7', 'Ryzen 9', 'Ryzen AI 5', 'Ryzen AI 7', 'Ryzen AI 9', 'Athlon', 'Threadripper', 'EPYC'],
  Apple: ['M1', 'M1 Pro', 'M1 Max', 'M2', 'M2 Pro', 'M2 Max', 'M3', 'M3 Pro', 'M3 Max', 'M4', 'M4 Pro', 'M4 Max'],
  Qualcomm: ['Snapdragon X', 'Snapdragon X Plus', 'Snapdragon X Elite', 'Snapdragon 8 Gen 3', 'Snapdragon 8 Elite'],
  MediaTek: ['Dimensity', 'Helio', 'Kompanio'],
};
/** Dica do campo "modelo/geração" do processador, por fabricante */
export const DICA_CPU_MODELO: Record<string, string> = {
  Intel: 'Ex.: 1265U, 1345U, 155H',
  AMD: 'Ex.: 7840U, 5600G',
  Apple: 'Ex.: 10 núcleos',
  Qualcomm: 'Ex.: X1E-78-100',
  MediaTek: 'Ex.: 9000',
};
export const SISTEMAS_OPERACIONAIS = [
  'Windows 11 Pro 64-bit',
  'Windows 11 Home',
  'Windows 10 Pro 64-bit',
  'macOS Sequoia 15.x',
  'macOS Sonoma 14.x',
  'Ubuntu Linux 24.04 LTS',
  'Windows Server 2022',
  'Windows Server 2025',
  'ChromeOS',
  'Android',
  'iOS',
  'iPadOS',
];

export interface Especificacoes {
  tipo?: string;
  memoriaGb?: string;
  memoriaTipo?: string;
  discoTipo?: string;
  discoCapacidade?: string;
  cpuFabricante?: string;
  cpuLinha?: string;
  cpuModelo?: string;
}

/** Onde cada parte fica em customFields */
export const CHAVE: Record<keyof Especificacoes | 'serviceTag' | 'imei' | 'mac' | 'processador' | 'armazenamento' | 'nomeMaquina', string> = {
  tipo: 'tipoEquipamento',
  memoriaGb: 'memoriaRam',
  memoriaTipo: 'memoriaTipo',
  discoTipo: 'armazenamentoTipo',
  discoCapacidade: 'armazenamentoCapacidade',
  cpuFabricante: 'processadorFabricante',
  cpuLinha: 'processadorLinha',
  cpuModelo: 'processadorModelo',
  processador: 'processador',
  armazenamento: 'armazenamento',
  serviceTag: 'serviceTag',
  imei: 'imei',
  mac: 'macAddress',
  // 08/12: nome da máquina (hostname) de computador e servidor; amarrado à tag por padrão
  nomeMaquina: 'nomeMaquina',
};

/** 08/12: computador e servidor têm nome da máquina (pelo tipo; sem tipo, pelo nome) */
export const temNomeMaquina = (categoria: string, tipo = '', nome = '') =>
  categoria === 'hardware' && /notebook|desktop|all-in-one|workstation|servidor|server|computador|mini ?pc/i.test(tipo || nome);

/** Chaves que o formulário estruturado cuida (não aparecem de novo como campo personalizado) */
export const CHAVES_ESTRUTURADAS = new Set(Object.values(CHAVE));

/** 17/12 (planilha ONKOS): campos próprios gravados em customFields com o nome da coluna */
export const CHAVE_CONSERVACAO = 'Estado de conservação';
export const CHAVE_PATRIMONIO_ANTIGO = 'Patrimônio antigo';
export const ESTADOS_CONSERVACAO = ['Novo', 'Bom', 'Regular', 'Ruim'] as const;
/** 17/12 · Propriedade: próprio/alugado/comodato (+ locadora e fim do contrato), em customFields */
export const CHAVE_PROPRIEDADE = 'propriedade';
export const CHAVE_LOCADORA = 'locadora';
export const CHAVE_FIM_LOCACAO = 'fimContratoLocacao';
export const PROPRIEDADES = ['Próprio', 'Alugado', 'Comodato'] as const;
export type Propriedade = (typeof PROPRIEDADES)[number];

/** Não aparecem soltos no resumo das especificações (têm lugar próprio na ficha) */
const CHAVES_COM_LUGAR = new Set([CHAVE_CONSERVACAO, CHAVE_PATRIMONIO_ANTIGO, CHAVE_PROPRIEDADE, CHAVE_LOCADORA, CHAVE_FIM_LOCACAO]);

/** Rótulos das chaves conhecidas (as outras usam o rótulo do campo personalizado ou a própria chave) */
export const ROTULO_CHAVE: Record<string, string> = {
  tipoEquipamento: 'Tipo',
  processador: 'Processador',
  memoriaRam: 'Memória',
  armazenamento: 'Armazenamento',
  serviceTag: 'Service Tag / código expresso',
  imei: 'IMEI',
  macAddress: 'Endereço MAC',
  nomeMaquina: 'Nome da máquina',
  tela: 'Tela',
};

/** Rótulo para exibir uma chave de customFields */
export function rotuloDaChave(chave: string, definicoes: CustomFieldDefinition[] = []): string {
  return ROTULO_CHAVE[chave] || CAMPOS_POR_CHAVE[chave]?.rotulo || definicoes.find((d) => d.key === chave)?.label || chave;
}

/** Processador em uma linha ("Intel Core i7-1265U", "Apple M3 Pro", "AMD Ryzen 7 7840U") */
/** Remove palavras repetidas em sequência ("Xeon Xeon E-2314 E-2314" → "Xeon E-2314") */
export function deduplicarTexto(texto: string): string {
  const palavras = texto.split(/\s+/).filter(Boolean);
  return palavras.filter((p, i) => i === 0 || p.toLowerCase() !== palavras[i - 1].toLowerCase()).join(' ');
}

/** Linha + modelo ("Core i7-1265U": Intel Core i3–i9 usa hífen antes do número) */
function linhaEModelo(e: Especificacoes): string {
  const linha = (e.cpuLinha || '').trim();
  const modelo = (e.cpuModelo || '').trim();
  if (!linha) return modelo;
  if (!modelo) return linha;
  const linhaL = linha.toLowerCase();
  const modeloL = modelo.toLowerCase();
  // Modelo já traz a linha ("Xeon E-2314", "Ryzen 7 7840U") ou a linha já traz o modelo
  if (modeloL === linhaL || modeloL.startsWith(`${linhaL} `) || modeloL.startsWith(`${linhaL}-`)) return modelo;
  if (linhaL.endsWith(` ${modeloL}`) || linhaL.endsWith(`-${modeloL}`)) return linha;
  // Modelo digitado já com a linha curta ("i7-1265U" para a linha "Core i7"): não repete
  const curto = linha.replace(/^Core /, '').toLowerCase();
  if (curto && modeloL.startsWith(curto)) {
    return `${/^Core /.test(linha) && !/^core /i.test(modelo) ? 'Core ' : ''}${modelo}`;
  }
  const intelCore = e.cpuFabricante === 'Intel' && /^Core (i\d|Ultra \d|\d)$/.test(linha);
  return [linha, modelo].join(intelCore && /^\d/.test(modelo) ? '-' : ' ');
}

export function textoProcessador(e: Especificacoes): string {
  const resto = linhaEModelo(e);
  const fabricante = (e.cpuFabricante || '').trim();
  // Fabricante repetido no começo da linha/modelo ("Xeon" + "Xeon E-2314") não duplica
  const texto =
    fabricante && resto.toLowerCase() !== fabricante.toLowerCase() && !resto.toLowerCase().startsWith(`${fabricante.toLowerCase()} `)
      ? `${fabricante} ${resto}`
      : resto || fabricante;
  return deduplicarTexto(texto.trim());
}

/** Forma curta para o nome sugerido ("i7-1265U", "Ryzen 7 7840U", "M3 Pro") */
export function processadorCurto(e: Especificacoes): string {
  return linhaEModelo(e).replace(/^Core (i\d)/, '$1');
}

export const textoMemoria = (e: Especificacoes) =>
  e.memoriaGb ? `${e.memoriaGb} GB${e.memoriaTipo ? ` ${e.memoriaTipo}` : ''}` : '';

/** Capacidade com unidade: legado sem unidade ("250") vira "250 GB"; "512GB"/"1TB" ganham espaço */
export function capacidadeComUnidade(capacidade?: string): string {
  const c = (capacidade || '').trim();
  if (!c) return '';
  if (/^\d+(?:[.,]\d+)?$/.test(c)) return `${c} GB`;
  return c.replace(/^(\d+(?:[.,]\d+)?)\s*(GB|TB)$/i, (_, n: string, u: string) => `${n} ${u.toUpperCase()}`);
}

export const textoDisco = (e: Especificacoes) => [e.discoTipo, capacidadeComUnidade(e.discoCapacidade)].filter(Boolean).join(' ');

/** Texto legado de armazenamento ("SSD NVMe 250") ganha a unidade que falta */
export function armazenamentoComUnidade(texto: string): string {
  const t = texto.trim();
  if (/^\d+(?:[.,]\d+)?$/.test(t)) return `${t} GB`;
  return t.replace(/\s(\d+(?:[.,]\d+)?)$/, ' $1 GB').replace(/(\d+(?:[.,]\d+)?)\s*(GB|TB)$/i, (_, n: string, u: string) => `${n} ${u.toUpperCase()}`);
}

/**
 * Nome sugerido: "Notebook Dell Latitude 5430 · i7-1265U · 16 GB · SSD NVMe 512 GB".
 * A pessoa pode editar; a sugestão só acompanha enquanto o nome não foi mexido.
 */
export function nomeSugerido(d: { tipo?: string; marca?: string; modelo?: string; espec?: Especificacoes }): string {
  const base = [d.tipo, d.marca, d.modelo].map((x) => (x || '').trim()).filter(Boolean).join(' ');
  const e = d.espec || {};
  const partes = [processadorCurto(e), e.memoriaGb ? `${e.memoriaGb} GB` : '', textoDisco(e)].filter(Boolean);
  return [base, ...partes].filter(Boolean).join(' · ');
}

/** Lê as partes de customFields; dados antigos (texto livre) são interpretados quando dá */
export function lerEspecificacoes(cf: Record<string, string> = {}): Especificacoes {
  const e: Especificacoes = {
    tipo: cf[CHAVE.tipo] || undefined,
    memoriaGb: (cf[CHAVE.memoriaGb] || '').replace(/\s*GB.*$/i, '').trim() || undefined,
    memoriaTipo: cf[CHAVE.memoriaTipo] || undefined,
    discoTipo: cf[CHAVE.discoTipo] || undefined,
    discoCapacidade: cf[CHAVE.discoCapacidade] || undefined,
    cpuFabricante: cf[CHAVE.cpuFabricante] || undefined,
    cpuLinha: cf[CHAVE.cpuLinha] || undefined,
    cpuModelo: cf[CHAVE.cpuModelo] || undefined,
  };
  // Processador antigo em texto: "Intel Core i7-1265U vPro (10 Cores...)", "Apple Silicon M3 Pro"
  const proc = cf[CHAVE.processador];
  if (proc && !e.cpuFabricante && !e.cpuLinha) {
    const fab = CPU_FABRICANTES.find((f) => new RegExp(`\\b${f}\\b`, 'i').test(proc));
    if (fab) {
      e.cpuFabricante = fab;
      const linhas = [...(CPU_LINHAS[fab] || [])].sort((a, b) => b.length - a.length);
      const linha = linhas.find((l) => proc.toLowerCase().includes(l.toLowerCase()));
      if (linha) {
        e.cpuLinha = linha;
        const depois = proc.slice(proc.toLowerCase().indexOf(linha.toLowerCase()) + linha.length).replace(/^[-\s]+/, '');
        e.cpuModelo = depois.split(/\s*\(/)[0].trim() || undefined;
      } else {
        e.cpuModelo = proc.replace(new RegExp(fab, 'i'), '').trim() || undefined;
      }
    } else {
      e.cpuModelo = proc;
    }
  }
  // Armazenamento antigo: "512GB NVMe PCIe Gen4 M.2 SSD", "1TB Apple Unified SSD", "256GB SSD"
  const disco = cf[CHAVE.armazenamento];
  if (disco && !e.discoTipo && !e.discoCapacidade) {
    e.discoTipo = /nvme/i.test(disco) ? 'SSD NVMe' : /ssd/i.test(disco) ? 'SSD SATA' : /\b(hd|hdd)\b/i.test(disco) ? 'HD' : /emmc/i.test(disco) ? 'eMMC' : undefined;
    const cap = /(\d+(?:[.,]\d+)?)\s*(GB|TB)/i.exec(disco);
    if (cap) e.discoCapacidade = `${cap[1]} ${cap[2].toUpperCase()}`;
    else {
      // Legado sem unidade no fim ("SSD NVMe 250"): o número é a capacidade em GB
      const semUnidade = /\s(\d+(?:[.,]\d+)?)$/.exec(disco.trim());
      if (semUnidade && e.discoTipo) e.discoCapacidade = `${semUnidade[1]} GB`;
    }
  }
  return e;
}

/** Grava as partes (e as chaves antigas compostas) em customFields */
export function gravarEspecificacoes(cf: Record<string, string>, e: Especificacoes): Record<string, string> {
  const out: Record<string, string> = { ...cf };
  const por = (chave: string, valor?: string) => {
    if (valor && valor.trim()) out[chave] = valor.trim();
    else delete out[chave];
  };
  por(CHAVE.tipo, e.tipo);
  por(CHAVE.memoriaGb, e.memoriaGb);
  por(CHAVE.memoriaTipo, e.memoriaTipo);
  por(CHAVE.discoTipo, e.discoTipo);
  por(CHAVE.discoCapacidade, e.discoCapacidade);
  por(CHAVE.cpuFabricante, e.cpuFabricante);
  por(CHAVE.cpuLinha, e.cpuLinha);
  por(CHAVE.cpuModelo, e.cpuModelo);
  por(CHAVE.processador, textoProcessador(e));
  por(CHAVE.armazenamento, textoDisco(e));
  return out;
}

/** Itens do resumo da ficha (rótulo, valor) — partes internas não aparecem soltas */
export function resumoEspecificacoes(cf: Record<string, string> = {}, definicoes: CustomFieldDefinition[] = []): { rotulo: string; valor: string }[] {
  const e = lerEspecificacoes(cf);
  const itens: { rotulo: string; valor: string }[] = [];
  if (e.tipo) itens.push({ rotulo: 'Tipo', valor: e.tipo });
  const proc = textoProcessador(e) || (cf[CHAVE.processador] ? deduplicarTexto(cf[CHAVE.processador]) : '');
  if (proc) itens.push({ rotulo: 'Processador', valor: proc });
  if (e.memoriaGb) itens.push({ rotulo: 'Memória', valor: textoMemoria(e) });
  const disco = textoDisco(e) || (cf[CHAVE.armazenamento] ? armazenamentoComUnidade(cf[CHAVE.armazenamento]) : '');
  if (disco) itens.push({ rotulo: 'Armazenamento', valor: disco });
  for (const [k, v] of Object.entries(cf)) {
    if (!v || CHAVES_COM_LUGAR.has(k) || (CHAVES_ESTRUTURADAS.has(k) && !['serviceTag', 'imei', 'macAddress'].includes(k))) continue;
    itens.push({ rotulo: rotuloDaChave(k, definicoes), valor: valorCampo(k, v) });
  }
  return itens;
}
