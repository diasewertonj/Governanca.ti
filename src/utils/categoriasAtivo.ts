// =============================================================================
// 07/12 · Catálogo das categorias de equipamento: tipos, fabricantes e os campos
// técnicos de cada tipo. Os campos ficam em customFields (sem coluna nova): o
// cadastro mostra só o que importa para o tipo escolhido.
// =============================================================================
import type { AssetCategory } from '../types/index.ts';

export type CategoriaEquipamento = Exclude<AssetCategory, 'software'>;

export interface InfoCategoria {
  id: CategoriaEquipamento;
  /** Nome completo (plural): cadastro e números */
  rotulo: string;
  /** Nome curto da aba (cabe tudo numa linha) */
  curto: string;
  /** Nome no singular (exportação, ficha) */
  singular: string;
  /** Exemplos (cadastro) */
  exemplos: string;
  /** Novo cadastro já vem como uso geral (sala, rack, recepção) */
  usoGeral: boolean;
}

/** Na ordem das abas do inventário */
export const CATEGORIAS_ATIVO: InfoCategoria[] = [
  { id: 'hardware', rotulo: 'Computadores', curto: 'Computadores', singular: 'Computador ou servidor', exemplos: 'notebook, desktop, servidor, tablet', usoGeral: false },
  { id: 'telefonia', rotulo: 'Celulares e telefones', curto: 'Celulares', singular: 'Celular ou telefone', exemplos: 'smartphone, telefone IP', usoGeral: false },
  { id: 'periferico', rotulo: 'Periféricos', curto: 'Periféricos', singular: 'Periférico', exemplos: 'mouse, teclado, fone, monitor, dock', usoGeral: false },
  { id: 'rede', rotulo: 'Rede e infraestrutura', curto: 'Rede', singular: 'Rede e infraestrutura', exemplos: 'switch, roteador, access point, firewall, nobreak', usoGeral: true },
  { id: 'audiovisual', rotulo: 'Salas e audiovisual', curto: 'Salas e TVs', singular: 'Salas e audiovisual', exemplos: 'projetor, TV, caixa de som, videoconferência', usoGeral: true },
  { id: 'impressao', rotulo: 'Impressão', curto: 'Impressão', singular: 'Impressão', exemplos: 'impressora, multifuncional, scanner', usoGeral: true },
];

export const infoCategoria = (c: AssetCategory): InfoCategoria | undefined => CATEGORIAS_ATIVO.find((x) => x.id === c);

/** Rótulo no singular (software incluído) */
export const rotuloCategoria = (c: AssetCategory): string => (c === 'software' ? 'Software' : infoCategoria(c)?.singular || c);

// -----------------------------------------------------------------------------
// Campos técnicos
// -----------------------------------------------------------------------------
export interface CampoTecnico {
  /** Chave em customFields */
  chave: string;
  rotulo: string;
  tipo: 'texto' | 'numero' | 'opcoes' | 'simnao' | 'data';
  opcoes?: string[];
  sugestoes?: string[];
  unidade?: string;
  placeholder?: string;
  mono?: boolean;
}

const ip: CampoTecnico = { chave: 'ipGerencia', rotulo: 'IP de gerência', tipo: 'texto', placeholder: 'Ex.: 192.168.0.2', mono: true };
const firmware: CampoTecnico = { chave: 'firmware', rotulo: 'Firmware / versão', tipo: 'texto', placeholder: 'Ex.: 7.2.4' };
const poe: CampoTecnico = { chave: 'poe', rotulo: 'PoE', tipo: 'simnao' };
const portas: CampoTecnico = { chave: 'portas', rotulo: 'Portas', tipo: 'numero', sugestoes: ['5', '8', '16', '24', '48'] };
const velocidade: CampoTecnico = {
  chave: 'velocidadePortas',
  rotulo: 'Velocidade das portas',
  tipo: 'opcoes',
  opcoes: ['Fast Ethernet (100 Mbps)', 'Gigabit (1 Gbps)', 'Multi-Gigabit (2,5 Gbps)', '10 Gbps'],
};
const gerenciavel: CampoTecnico = { chave: 'gerenciavel', rotulo: 'Gerenciável', tipo: 'simnao' };
const wifi: CampoTecnico = { chave: 'padraoWifi', rotulo: 'Padrão Wi-Fi', tipo: 'opcoes', opcoes: ['Wi-Fi 4 (802.11n)', 'Wi-Fi 5 (802.11ac)', 'Wi-Fi 6 (802.11ax)', 'Wi-Fi 6E', 'Wi-Fi 7'] };
const licencaAte: CampoTecnico = { chave: 'licencaAte', rotulo: 'Licença / assinatura até', tipo: 'data' };
const operadora: CampoTecnico = { chave: 'operadora', rotulo: 'Operadora', tipo: 'texto', sugestoes: ['Vivo', 'Claro', 'TIM', 'Oi', 'Algar', 'Brisanet'] };
const tecnologiaLink: CampoTecnico = { chave: 'tecnologiaLink', rotulo: 'Tecnologia do link', tipo: 'opcoes', opcoes: ['Fibra', 'Cabo', 'Rádio', '4G', '5G', 'ADSL'] };
const potencia: CampoTecnico = { chave: 'potenciaVa', rotulo: 'Potência', tipo: 'numero', unidade: 'VA', sugestoes: ['600', '1200', '1500', '2200', '3000'] };
const autonomia: CampoTecnico = { chave: 'autonomiaMin', rotulo: 'Autonomia', tipo: 'numero', unidade: 'min' };
const trocaBateria: CampoTecnico = { chave: 'trocaBateria', rotulo: 'Última troca de bateria', tipo: 'data' };
const alturaU: CampoTecnico = { chave: 'alturaU', rotulo: 'Altura', tipo: 'numero', unidade: 'U', sugestoes: ['6', '12', '24', '42', '44'] };
const capacidade: CampoTecnico = { chave: 'capacidadeTotal', rotulo: 'Capacidade total', tipo: 'texto', sugestoes: ['4 TB', '8 TB', '16 TB', '32 TB', '64 TB'] };
const baias: CampoTecnico = { chave: 'baias', rotulo: 'Baias de disco', tipo: 'numero', sugestoes: ['2', '4', '6', '8'] };
const telaMonitor: CampoTecnico = { chave: 'tela', rotulo: 'Tamanho da tela', tipo: 'numero', unidade: 'pol.', sugestoes: ['19', '21,5', '23,8', '27', '32', '34'] };
const telaTv: CampoTecnico = { ...telaMonitor, sugestoes: ['32', '43', '50', '55', '65', '75', '85'] };
const telaProjecao: CampoTecnico = { ...telaMonitor, sugestoes: ['80', '100', '120', '150'] };
const resolucao: CampoTecnico = {
  chave: 'resolucao',
  rotulo: 'Resolução',
  tipo: 'opcoes',
  opcoes: ['HD (1366×768)', 'WXGA (1280×800)', 'Full HD (1920×1080)', 'WUXGA (1920×1200)', 'QHD (2560×1440)', '4K (3840×2160)', 'Ultrawide (3440×1440)'],
};
const resolucaoCamera: CampoTecnico = { chave: 'resolucao', rotulo: 'Resolução', tipo: 'opcoes', opcoes: ['720p', '1080p', '2K', '4K'] };
const conexoesVideo: CampoTecnico = { chave: 'conexoes', rotulo: 'Conexões de vídeo', tipo: 'texto', sugestoes: ['HDMI', 'HDMI e VGA', 'HDMI e DisplayPort', 'USB-C', 'HDMI, DisplayPort e USB-C'] };
const lumens: CampoTecnico = { chave: 'lumens', rotulo: 'Brilho', tipo: 'numero', unidade: 'lumens', sugestoes: ['3000', '3600', '4000', '5000'] };
const horasLampada: CampoTecnico = { chave: 'horasLampada', rotulo: 'Horas da lâmpada', tipo: 'numero', unidade: 'h' };
const smartTv: CampoTecnico = { chave: 'smartTv', rotulo: 'Smart TV', tipo: 'simnao' };
const conexaoSom: CampoTecnico = { chave: 'conexao', rotulo: 'Conexão', tipo: 'opcoes', opcoes: ['Bluetooth', 'USB', 'P2 (3,5 mm)', 'Wi-Fi', 'Bluetooth e P2', 'XLR'] };
const conexaoPeriferico: CampoTecnico = { chave: 'conexao', rotulo: 'Conexão', tipo: 'opcoes', opcoes: ['USB', 'USB-C', 'Sem fio (receptor USB)', 'Bluetooth', 'P2 (3,5 mm)'] };
const conexaoDock: CampoTecnico = { chave: 'conexao', rotulo: 'Conexão', tipo: 'opcoes', opcoes: ['USB-C', 'Thunderbolt 3', 'Thunderbolt 4', 'USB-A'] };
const plataforma: CampoTecnico = { chave: 'plataforma', rotulo: 'Plataforma', tipo: 'opcoes', opcoes: ['Microsoft Teams Rooms', 'Zoom Rooms', 'Google Meet', 'Independente (USB)'] };
const tecnologiaImpressao: CampoTecnico = { chave: 'tecnologiaImpressao', rotulo: 'Tecnologia', tipo: 'opcoes', opcoes: ['Laser', 'Jato de tinta', 'Tanque de tinta', 'Térmica', 'Matricial'] };
const corImpressao: CampoTecnico = { chave: 'corImpressao', rotulo: 'Impressão', tipo: 'opcoes', opcoes: ['Monocromática', 'Colorida'] };
const duplex: CampoTecnico = { chave: 'duplex', rotulo: 'Frente e verso automático', tipo: 'simnao' };
const conexaoImpressora: CampoTecnico = { chave: 'conexao', rotulo: 'Conexão', tipo: 'opcoes', opcoes: ['Rede (cabo)', 'Wi-Fi', 'Rede e Wi-Fi', 'USB'] };
const suprimento: CampoTecnico = { chave: 'suprimento', rotulo: 'Suprimento (toner / cartucho)', tipo: 'texto', placeholder: 'Ex.: HP 58A (CF258A)' };
const ramal: CampoTecnico = { chave: 'ramal', rotulo: 'Ramal', tipo: 'texto', placeholder: 'Ex.: 2140' };

interface DefTipo {
  tipo: string;
  campos: CampoTecnico[];
  /** Tem endereço MAC (rede) */
  mac?: boolean;
  fabricantes: string[];
}

const F_COMPUTADOR = ['Dell', 'Lenovo', 'HP', 'Apple', 'Acer', 'Asus', 'Positivo', 'Samsung', 'Microsoft', 'Vaio', 'Multilaser'];
const F_PERIFERICO = ['Logitech', 'Microsoft', 'Dell', 'HP', 'Lenovo', 'Multilaser', 'C3Tech', 'Redragon', 'JBL', 'Jabra', 'Ugreen', 'Baseus', 'Anker'];
const F_REDE = ['Cisco', 'Ubiquiti', 'TP-Link', 'Mikrotik', 'Intelbras', 'Fortinet', 'Huawei', 'Aruba (HPE)', 'Juniper', 'D-Link', 'Sophos', 'Netgear', 'Ruckus'];
const F_AUDIOVISUAL = ['Epson', 'BenQ', 'Optoma', 'LG', 'Samsung', 'Sony', 'TCL', 'Philips', 'JBL', 'Bose', 'Logitech', 'Poly', 'Yealink', 'Jabra'];
const F_IMPRESSAO = ['HP', 'Epson', 'Brother', 'Canon', 'Ricoh', 'Kyocera', 'Lexmark', 'Xerox', 'Samsung', 'Zebra', 'Elgin'];

const TIPOS: Record<CategoriaEquipamento, DefTipo[]> = {
  hardware: [
    { tipo: 'Notebook', campos: [], fabricantes: F_COMPUTADOR },
    { tipo: 'Desktop', campos: [], fabricantes: F_COMPUTADOR },
    { tipo: 'All-in-one', campos: [], fabricantes: F_COMPUTADOR },
    { tipo: 'Mini PC', campos: [], fabricantes: F_COMPUTADOR },
    { tipo: 'Workstation', campos: [], fabricantes: F_COMPUTADOR },
    { tipo: 'Servidor', campos: [ip], fabricantes: ['Dell', 'HPE', 'Lenovo', 'Supermicro', 'Cisco'] },
    { tipo: 'Tablet', campos: [], fabricantes: ['Apple', 'Samsung', 'Lenovo', 'Multilaser', 'Positivo'] },
  ],
  telefonia: [
    { tipo: 'Smartphone', campos: [], fabricantes: ['Apple', 'Samsung', 'Motorola', 'Xiaomi', 'Realme', 'Asus', 'Nokia'] },
    { tipo: 'Telefone IP', campos: [ramal, ip, poe], mac: true, fabricantes: ['Grandstream', 'Yealink', 'Intelbras', 'Cisco', 'Poly', 'Fanvil'] },
    { tipo: 'Telefone fixo / sem fio', campos: [ramal], fabricantes: ['Intelbras', 'Panasonic', 'Gigaset', 'Motorola'] },
  ],
  periferico: [
    { tipo: 'Mouse', campos: [conexaoPeriferico], fabricantes: ['Logitech', 'Microsoft', 'Dell', 'HP', 'Lenovo', 'Multilaser', 'C3Tech', 'Redragon'] },
    { tipo: 'Teclado', campos: [conexaoPeriferico], fabricantes: ['Logitech', 'Microsoft', 'Dell', 'HP', 'Lenovo', 'Multilaser', 'C3Tech', 'Redragon'] },
    { tipo: 'Kit teclado + mouse', campos: [conexaoPeriferico], fabricantes: ['Logitech', 'Microsoft', 'Dell', 'HP', 'Lenovo', 'Multilaser', 'C3Tech'] },
    { tipo: 'Fone de ouvido', campos: [conexaoPeriferico], fabricantes: ['JBL', 'Jabra', 'Logitech', 'Plantronics (Poly)', 'HyperX', 'Multilaser', 'Sony'] },
    { tipo: 'Monitor', campos: [telaMonitor, resolucao, conexoesVideo], fabricantes: ['Dell', 'LG', 'Samsung', 'AOC', 'Philips', 'HP', 'Lenovo', 'BenQ'] },
    { tipo: 'Webcam', campos: [resolucaoCamera, conexaoPeriferico], fabricantes: ['Logitech', 'Microsoft', 'Razer', 'Intelbras'] },
    { tipo: 'Dock station', campos: [conexaoDock], fabricantes: ['Dell', 'Lenovo', 'HP', 'Anker', 'Ugreen', 'Baseus', 'CalDigit'] },
    { tipo: 'Leitor de código de barras', campos: [conexaoPeriferico], fabricantes: ['Zebra', 'Honeywell', 'Elgin', 'Bematech'] },
  ],
  rede: [
    { tipo: 'Switch', campos: [portas, velocidade, poe, gerenciavel, ip, firmware], mac: true, fabricantes: F_REDE },
    { tipo: 'Roteador', campos: [portas, ip, firmware], mac: true, fabricantes: F_REDE },
    { tipo: 'Access point', campos: [wifi, poe, ip, firmware], mac: true, fabricantes: ['Ubiquiti', 'TP-Link', 'Aruba (HPE)', 'Cisco', 'Intelbras', 'Ruckus', 'Huawei'] },
    { tipo: 'Firewall', campos: [portas, ip, firmware, licencaAte], mac: true, fabricantes: ['Fortinet', 'Sophos', 'pfSense (Netgate)', 'Palo Alto', 'Cisco', 'SonicWall', 'Mikrotik'] },
    { tipo: 'Modem', campos: [operadora, tecnologiaLink, ip], mac: true, fabricantes: ['Huawei', 'ZTE', 'Nokia', 'Intelbras', 'TP-Link', 'Fiberhome'] },
    { tipo: 'Nobreak', campos: [potencia, autonomia, trocaBateria], fabricantes: ['SMS', 'APC', 'Intelbras', 'Ragtech', 'NHS', 'TS Shara'] },
    { tipo: 'Rack', campos: [alturaU], fabricantes: ['Intelbras', 'Furukawa', 'Nexans', 'Seccon', 'Max Eletron'] },
    { tipo: 'Storage / NAS', campos: [capacidade, baias, ip, firmware], mac: true, fabricantes: ['Synology', 'QNAP', 'Western Digital', 'Dell', 'HPE', 'TerraMaster'] },
    { tipo: 'Patch panel', campos: [portas], fabricantes: ['Furukawa', 'Nexans', 'Intelbras', 'Commscope'] },
  ],
  audiovisual: [
    { tipo: 'Projetor', campos: [lumens, resolucao, conexoesVideo, horasLampada], fabricantes: ['Epson', 'BenQ', 'Optoma', 'LG', 'ViewSonic', 'Sony'] },
    { tipo: 'TV', campos: [telaTv, resolucao, smartTv], fabricantes: ['Samsung', 'LG', 'TCL', 'Philips', 'Sony', 'AOC'] },
    { tipo: 'Caixa de som', campos: [conexaoSom], fabricantes: ['JBL', 'Sony', 'Bose', 'Edifier', 'Logitech', 'Philips'] },
    { tipo: 'Câmera de videoconferência', campos: [resolucaoCamera, conexaoPeriferico], fabricantes: ['Logitech', 'Poly', 'Yealink', 'Jabra', 'Aver'] },
    { tipo: 'Kit de videoconferência', campos: [plataforma, ip], mac: true, fabricantes: ['Logitech', 'Poly', 'Yealink', 'Cisco', 'Microsoft', 'Neat'] },
    { tipo: 'Microfone', campos: [conexaoSom], fabricantes: ['Shure', 'Sennheiser', 'Jabra', 'Poly', 'Yealink', 'JBL'] },
    { tipo: 'Tela de projeção', campos: [telaProjecao], fabricantes: ['Nardelli', 'Tarkus', 'Epson'] },
  ],
  impressao: [
    { tipo: 'Impressora', campos: [tecnologiaImpressao, corImpressao, duplex, conexaoImpressora, ip, suprimento], mac: true, fabricantes: F_IMPRESSAO },
    { tipo: 'Multifuncional', campos: [tecnologiaImpressao, corImpressao, duplex, conexaoImpressora, ip, suprimento], mac: true, fabricantes: F_IMPRESSAO },
    { tipo: 'Scanner', campos: [conexaoImpressora, ip], mac: true, fabricantes: ['Epson', 'Fujitsu (Ricoh)', 'Canon', 'Brother', 'HP', 'Kodak Alaris'] },
    { tipo: 'Plotter', campos: [tecnologiaImpressao, corImpressao, conexaoImpressora, ip, suprimento], mac: true, fabricantes: ['HP', 'Canon', 'Epson'] },
    { tipo: 'Impressora de etiquetas', campos: [tecnologiaImpressao, conexaoImpressora, suprimento], fabricantes: ['Zebra', 'Elgin', 'Argox', 'Brother', 'Bematech'] },
  ],
};

/** Fabricantes da categoria (quando o tipo não foi escolhido ou é "outro") */
const FABRICANTES_CATEGORIA: Record<CategoriaEquipamento, string[]> = {
  hardware: F_COMPUTADOR,
  telefonia: ['Apple', 'Samsung', 'Motorola', 'Xiaomi', 'Realme', 'Asus', 'Nokia', 'Grandstream', 'Yealink', 'Intelbras', 'Cisco', 'Poly'],
  periferico: F_PERIFERICO,
  rede: F_REDE,
  audiovisual: F_AUDIOVISUAL,
  impressao: F_IMPRESSAO,
};

/** Tipos da categoria, na ordem do cadastro */
export const TIPOS_EQUIPAMENTO: Record<AssetCategory, string[]> = {
  hardware: TIPOS.hardware.map((t) => t.tipo),
  telefonia: TIPOS.telefonia.map((t) => t.tipo),
  periferico: TIPOS.periferico.map((t) => t.tipo),
  rede: TIPOS.rede.map((t) => t.tipo),
  audiovisual: TIPOS.audiovisual.map((t) => t.tipo),
  impressao: TIPOS.impressao.map((t) => t.tipo),
  software: [],
};

const defDoTipo = (c: AssetCategory, tipo = '') =>
  c === 'software' ? undefined : TIPOS[c].find((t) => t.tipo.toLowerCase() === tipo.trim().toLowerCase());

/** Só os fabricantes do tipo (ou da categoria, se o tipo não está na lista) */
export const fabricantesDoTipo = (c: AssetCategory, tipo = ''): string[] =>
  c === 'software' ? [] : defDoTipo(c, tipo)?.fabricantes || FABRICANTES_CATEGORIA[c];

/** Campos técnicos do tipo (computador e celular têm formulário próprio) */
export const camposDoTipo = (c: AssetCategory, tipo = ''): CampoTecnico[] => defDoTipo(c, tipo)?.campos || [];

/** Tem endereço MAC: computador, celular e os de rede (switch, impressora de rede, telefone IP...) */
export const temMacDoTipo = (c: AssetCategory, tipo = ''): boolean =>
  c === 'hardware' || (c === 'telefonia' && (!tipo || /smartphone/i.test(tipo))) || Boolean(defDoTipo(c, tipo)?.mac);

/** Categoria de um tipo conhecido (ex.: "Switch" → rede); undefined se não está no catálogo */
export const categoriaDoTipo = (tipo = ''): CategoriaEquipamento | undefined =>
  (Object.keys(TIPOS) as CategoriaEquipamento[]).find((c) => TIPOS[c].some((t) => t.tipo.toLowerCase() === tipo.trim().toLowerCase()));

/** Todos os campos (para rótulo e formato na ficha), por chave */
export const CAMPOS_POR_CHAVE: Record<string, CampoTecnico> = Object.fromEntries(
  Object.values(TIPOS)
    .flat()
    .flatMap((t) => t.campos)
    .map((c) => [c.chave, c])
);

/** Valor para exibir: data em dd/mm/aaaa e número com a unidade */
export function valorCampo(chave: string, valor: string): string {
  const c = CAMPOS_POR_CHAVE[chave];
  if (!c || !valor) return valor;
  if (c.tipo === 'data') {
    const m = valor.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : valor;
  }
  return c.unidade && /^[\d.,]+$/.test(valor.trim()) ? `${valor.trim()}${c.unidade === 'pol.' ? '"' : ` ${c.unidade}`}` : valor;
}
