// =============================================================================
// 07/12 · Catálogo das categorias de equipamento: tipos, fabricantes e os campos
// técnicos de cada tipo. Os campos ficam em customFields (sem coluna nova): o
// cadastro mostra só o que importa para o tipo escolhido.
//
// 17/12 · "Infraestrutura" funde Rede + Salas e TVs + Impressão: o critério é a
// custódia (fica no local, uso geral), não o assunto. O id interno continua
// 'rede' para não exigir migration destrutiva; itens legados gravados como
// 'audiovisual'/'impressao' são lidos como Infraestrutura (normalizarCategoria)
// e passam a 'rede' quando forem editados/salvos.
// =============================================================================
import type { AssetCategory } from '../types/index.ts';

/** Categorias de equipamento vigentes (software fica fora; audiovisual/impressao são legado) */
export type CategoriaEquipamento = 'hardware' | 'telefonia' | 'periferico' | 'rede';

/** Categoria legada → vigente: audiovisual e impressao viraram Infraestrutura ('rede') */
export const normalizarCategoria = (c: AssetCategory): CategoriaEquipamento | 'software' =>
  c === 'audiovisual' || c === 'impressao' ? 'rede' : c;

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
  { id: 'rede', rotulo: 'Infraestrutura', curto: 'Infraestrutura', singular: 'Infraestrutura', exemplos: 'switch, TV, impressora, câmera, nobreak', usoGeral: true },
];

export const infoCategoria = (c: AssetCategory): InfoCategoria | undefined =>
  CATEGORIAS_ATIVO.find((x) => x.id === normalizarCategoria(c));

/** Rótulo no singular (software incluído; legado audiovisual/impressao lê Infraestrutura) */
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
const ipServidor: CampoTecnico = { ...ip, rotulo: 'IP de gerência (iDRAC/iLO)' };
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
const frequenciasWifi: CampoTecnico = { chave: 'frequenciasWifi', rotulo: 'Frequências', tipo: 'opcoes', opcoes: ['2,4 GHz', '2,4 e 5 GHz', '2,4, 5 e 6 GHz'] };
const licencaAte: CampoTecnico = { chave: 'licencaAte', rotulo: 'Licença / assinatura até', tipo: 'data' };
const operadora: CampoTecnico = { chave: 'operadora', rotulo: 'Operadora', tipo: 'texto', sugestoes: ['Vivo', 'Claro', 'TIM', 'Oi', 'Algar', 'Brisanet'] };
const tecnologiaLink: CampoTecnico = { chave: 'tecnologiaLink', rotulo: 'Tecnologia do link', tipo: 'opcoes', opcoes: ['Fibra', 'Cabo', 'Rádio', '4G', '5G', 'ADSL'] };
const numeroCircuito: CampoTecnico = { chave: 'numeroCircuito', rotulo: 'Nº do circuito / contrato', tipo: 'texto', placeholder: 'Ex.: circuito 123456' };
const throughput: CampoTecnico = { chave: 'throughputUsuarios', rotulo: 'Throughput / usuários licenciados', tipo: 'texto', placeholder: 'Ex.: 1 Gbps · 50 usuários' };
const potencia: CampoTecnico = { chave: 'potenciaVa', rotulo: 'Potência', tipo: 'numero', unidade: 'VA', sugestoes: ['600', '1200', '1500', '2200', '3000'] };
const autonomia: CampoTecnico = { chave: 'autonomiaMin', rotulo: 'Autonomia', tipo: 'numero', unidade: 'min' };
const trocaBateria: CampoTecnico = { chave: 'trocaBateria', rotulo: 'Última troca de bateria', tipo: 'data' };
const tensaoNobreak: CampoTecnico = { chave: 'tensaoNobreak', rotulo: 'Tensão entrada/saída', tipo: 'opcoes', opcoes: ['110/110 V', '220/220 V', 'Bivolt automático', '110/220 V', '220/110 V'] };
const quantidadeBaterias: CampoTecnico = { chave: 'quantidadeBaterias', rotulo: 'Quantidade de baterias', tipo: 'numero', sugestoes: ['1', '2', '4', '6'] };
const alturaU: CampoTecnico = { chave: 'alturaU', rotulo: 'Altura', tipo: 'numero', unidade: 'U', sugestoes: ['6', '12', '24', '42', '44'] };
const posicaoRack: CampoTecnico = { chave: 'posicaoRack', rotulo: 'Posição no rack (U)', tipo: 'texto', placeholder: 'Ex.: U12–U13' };
const capacidade: CampoTecnico = { chave: 'capacidadeTotal', rotulo: 'Capacidade total', tipo: 'texto', sugestoes: ['4 TB', '8 TB', '16 TB', '32 TB', '64 TB'] };
const baias: CampoTecnico = { chave: 'baias', rotulo: 'Baias de disco', tipo: 'numero', sugestoes: ['2', '4', '6', '8'] };
const raid: CampoTecnico = { chave: 'raid', rotulo: 'RAID', tipo: 'opcoes', opcoes: ['Sem RAID', 'RAID 0', 'RAID 1', 'RAID 5', 'RAID 6', 'RAID 10'] };
const discosInstalados: CampoTecnico = { chave: 'discosInstalados', rotulo: 'Discos instalados', tipo: 'texto', placeholder: 'Ex.: 4× 4 TB' };
const funcaoServidor: CampoTecnico = {
  chave: 'funcaoServidor',
  rotulo: 'Função do servidor',
  tipo: 'texto',
  sugestoes: ['Arquivos', 'Active Directory / domínio', 'Sistema / ERP', 'Banco de dados', 'Virtualização', 'Backup', 'Impressão'],
};
const telaMonitor: CampoTecnico = { chave: 'tela', rotulo: 'Tamanho da tela', tipo: 'numero', unidade: 'pol.', sugestoes: ['19', '21,5', '23,8', '27', '32', '34'] };
const telaNotebook: CampoTecnico = { ...telaMonitor, sugestoes: ['13,3', '14', '15,6', '16', '17,3'] };
const telaTablet: CampoTecnico = { ...telaMonitor, sugestoes: ['8', '10,9', '11', '12,9'] };
const telaSmartphone: CampoTecnico = { ...telaMonitor, sugestoes: ['6,1', '6,5', '6,7', '6,9'] };
const telaTv: CampoTecnico = { ...telaMonitor, sugestoes: ['32', '43', '50', '55', '65', '75', '85'] };
const telaProjecao: CampoTecnico = { ...telaMonitor, sugestoes: ['80', '100', '120', '150'] };
const armazenamentoMovel: CampoTecnico = { chave: 'armazenamento', rotulo: 'Armazenamento', tipo: 'texto', sugestoes: ['64 GB', '128 GB', '256 GB', '512 GB', '1 TB'] };
const saudeBateria: CampoTecnico = { chave: 'saudeBateria', rotulo: 'Saúde da bateria', tipo: 'numero', unidade: '%', sugestoes: ['100', '95', '90', '85', '80'] };
const placaVideo: CampoTecnico = { chave: 'placaVideo', rotulo: 'Placa de vídeo', tipo: 'texto', placeholder: 'Ex.: NVIDIA RTX A2000 12 GB' };
const resolucao: CampoTecnico = {
  chave: 'resolucao',
  rotulo: 'Resolução',
  tipo: 'opcoes',
  opcoes: ['HD (1366×768)', 'WXGA (1280×800)', 'Full HD (1920×1080)', 'WUXGA (1920×1200)', 'QHD (2560×1440)', '4K (3840×2160)', 'Ultrawide (3440×1440)'],
};
/** Projetor: SVGA/XGA ainda são comuns em sala de reunião (achado 17/12) */
const resolucaoProjetor: CampoTecnico = {
  chave: 'resolucao',
  rotulo: 'Resolução',
  tipo: 'opcoes',
  opcoes: ['SVGA (800×600)', 'XGA (1024×768)', 'WXGA (1280×800)', 'HD (1366×768)', 'Full HD (1920×1080)', 'WUXGA (1920×1200)', '4K (3840×2160)'],
};
const resolucaoCamera: CampoTecnico = { chave: 'resolucao', rotulo: 'Resolução', tipo: 'opcoes', opcoes: ['720p', '1080p', '2K', '4K'] };
const resolucaoCameraIp: CampoTecnico = { chave: 'resolucao', rotulo: 'Resolução', tipo: 'opcoes', opcoes: ['2 MP (1080p)', '4 MP', '5 MP', '8 MP (4K)'] };
const conexoesVideo: CampoTecnico = { chave: 'conexoes', rotulo: 'Conexões de vídeo', tipo: 'texto', sugestoes: ['HDMI', 'HDMI e VGA', 'HDMI e DisplayPort', 'USB-C', 'HDMI, DisplayPort e USB-C'] };
const lumens: CampoTecnico = { chave: 'lumens', rotulo: 'Brilho', tipo: 'numero', unidade: 'lumens', sugestoes: ['3000', '3600', '4000', '5000'] };
const tecnologiaProjetor: CampoTecnico = { chave: 'tecnologiaProjetor', rotulo: 'Tecnologia', tipo: 'opcoes', opcoes: ['Laser', 'LED', 'Lâmpada'] };
const trocaLampada: CampoTecnico = { chave: 'trocaLampada', rotulo: 'Última troca de lâmpada', tipo: 'data' };
/** Legado: projetores antigos guardavam horas da lâmpada; a ficha continua lendo */
const horasLampada: CampoTecnico = { chave: 'horasLampada', rotulo: 'Horas da lâmpada', tipo: 'numero', unidade: 'h' };
const smartTv: CampoTecnico = { chave: 'smartTv', rotulo: 'Smart TV', tipo: 'simnao' };
const sistemaTv: CampoTecnico = { chave: 'sistemaTv', rotulo: 'Sistema da TV', tipo: 'opcoes', opcoes: ['Android TV / Google TV', 'Tizen (Samsung)', 'webOS (LG)', 'Roku TV', 'Fire TV', 'Sem sistema (só monitor)'] };
const conexaoSom: CampoTecnico = { chave: 'conexao', rotulo: 'Conexão', tipo: 'opcoes', opcoes: ['Bluetooth', 'USB', 'P2 (3,5 mm)', 'Wi-Fi', 'Bluetooth e P2', 'XLR'] };
const conexaoPeriferico: CampoTecnico = { chave: 'conexao', rotulo: 'Conexão', tipo: 'opcoes', opcoes: ['USB', 'USB-C', 'Sem fio (receptor USB)', 'Bluetooth', 'P2 (3,5 mm)'] };
const conexaoDock: CampoTecnico = { chave: 'conexao', rotulo: 'Conexão', tipo: 'opcoes', opcoes: ['USB-C', 'Thunderbolt 3', 'Thunderbolt 4', 'USB-A'] };
const potenciaDock: CampoTecnico = { chave: 'potenciaCarregamento', rotulo: 'Potência de carregamento', tipo: 'numero', unidade: 'W', sugestoes: ['65', '90', '100', '130'] };
const telasDock: CampoTecnico = { chave: 'numeroTelas', rotulo: 'Telas externas', tipo: 'numero', sugestoes: ['1', '2', '3', '4'] };
const leituraCodigo: CampoTecnico = { chave: 'leituraCodigo', rotulo: 'Leitura', tipo: 'opcoes', opcoes: ['1D (código de barras)', '2D (QR Code e barras)'] };
const plataforma: CampoTecnico = { chave: 'plataforma', rotulo: 'Plataforma', tipo: 'opcoes', opcoes: ['Microsoft Teams Rooms', 'Zoom Rooms', 'Google Meet', 'Independente (USB)'] };
const tecnologiaImpressao: CampoTecnico = { chave: 'tecnologiaImpressao', rotulo: 'Tecnologia', tipo: 'opcoes', opcoes: ['Laser', 'Jato de tinta', 'Tanque de tinta', 'Térmica', 'Matricial'] };
const corImpressao: CampoTecnico = { chave: 'corImpressao', rotulo: 'Impressão', tipo: 'opcoes', opcoes: ['Monocromática', 'Colorida'] };
const duplex: CampoTecnico = { chave: 'duplex', rotulo: 'Frente e verso automático', tipo: 'simnao' };
const conexaoImpressora: CampoTecnico = { chave: 'conexao', rotulo: 'Conexão', tipo: 'opcoes', opcoes: ['Rede (cabo)', 'Wi-Fi', 'Rede e Wi-Fi', 'USB'] };
const suprimento: CampoTecnico = { chave: 'suprimento', rotulo: 'Suprimento (toner / cartucho)', tipo: 'texto', placeholder: 'Ex.: HP 58A (CF258A)' };
const tipoScanner: CampoTecnico = { chave: 'tipoScanner', rotulo: 'Tipo de scanner', tipo: 'opcoes', opcoes: ['Mesa (flatbed)', 'ADF (alimentador automático)', 'Mesa + ADF', 'Portátil'] };
const resolucaoScanner: CampoTecnico = { chave: 'resolucaoScanner', rotulo: 'Resolução', tipo: 'opcoes', opcoes: ['600 dpi', '1200 dpi', '2400 dpi', '4800 dpi'] };
const ramal: CampoTecnico = { chave: 'ramal', rotulo: 'Ramal', tipo: 'texto', placeholder: 'Ex.: 2140' };
const canaisGravador: CampoTecnico = { chave: 'canais', rotulo: 'Canais', tipo: 'numero', sugestoes: ['4', '8', '16', '32'] };
const armazenamentoGravacao: CampoTecnico = { chave: 'armazenamentoGravacao', rotulo: 'Armazenamento de gravação', tipo: 'texto', sugestoes: ['1 TB', '2 TB', '4 TB', '8 TB'] };
const tipoLeituraAcesso: CampoTecnico = {
  chave: 'tipoLeituraAcesso',
  rotulo: 'Tipo de leitura',
  tipo: 'opcoes',
  opcoes: ['Biometria facial', 'Biometria digital', 'Cartão / tag', 'Senha', 'Facial + cartão', 'Digital + cartão'],
};

interface DefTipo {
  tipo: string;
  campos: CampoTecnico[];
  /** Tem endereço MAC (rede) */
  mac?: boolean;
  fabricantes: string[];
  /** Agrupamento no seletor de tipo (Infraestrutura: Rede / Salas e TVs / Impressão / CFTV e acesso) */
  grupo?: string;
}

const F_COMPUTADOR = ['Dell', 'Lenovo', 'HP', 'Apple', 'Acer', 'Asus', 'Positivo', 'Samsung', 'Microsoft', 'Vaio', 'Multilaser'];
const F_PERIFERICO = ['Logitech', 'Microsoft', 'Dell', 'HP', 'Lenovo', 'Multilaser', 'C3Tech', 'Redragon', 'JBL', 'Jabra', 'Ugreen', 'Baseus', 'Anker'];
const F_REDE = ['Cisco', 'Ubiquiti', 'TP-Link', 'Mikrotik', 'Intelbras', 'Fortinet', 'Huawei', 'Aruba (HPE)', 'Juniper', 'D-Link', 'Sophos', 'Netgear', 'Ruckus'];
const F_AUDIOVISUAL = ['Epson', 'BenQ', 'Optoma', 'LG', 'Samsung', 'Sony', 'TCL', 'Philips', 'JBL', 'Bose', 'Logitech', 'Poly', 'Yealink', 'Jabra'];
const F_IMPRESSAO = ['HP', 'Epson', 'Brother', 'Canon', 'Ricoh', 'Kyocera', 'Lexmark', 'Xerox', 'Samsung', 'Zebra', 'Elgin'];
const F_CFTV = ['Intelbras', 'Hikvision', 'Dahua', 'Axis', 'Hanwha', 'TP-Link (VIGI)', 'Ubiquiti'];
const F_ACESSO = ['Control iD', 'ZKTeco', 'Intelbras', 'Henry', 'Hikvision', 'Suprema'];

const TIPOS: Record<CategoriaEquipamento, DefTipo[]> = {
  hardware: [
    { tipo: 'Notebook', campos: [telaNotebook], fabricantes: F_COMPUTADOR },
    { tipo: 'Desktop', campos: [], fabricantes: F_COMPUTADOR },
    { tipo: 'All-in-one', campos: [telaNotebook], fabricantes: F_COMPUTADOR },
    { tipo: 'Mini PC', campos: [], fabricantes: F_COMPUTADOR },
    { tipo: 'Workstation', campos: [placaVideo], fabricantes: F_COMPUTADOR },
    { tipo: 'Servidor', campos: [funcaoServidor, raid, posicaoRack, ipServidor], fabricantes: ['Dell', 'HPE', 'Lenovo', 'Supermicro', 'Cisco'] },
    { tipo: 'Tablet', campos: [telaTablet, armazenamentoMovel], fabricantes: ['Apple', 'Samsung', 'Lenovo', 'Multilaser', 'Positivo'] },
  ],
  telefonia: [
    { tipo: 'Smartphone', campos: [telaSmartphone, saudeBateria], fabricantes: ['Apple', 'Samsung', 'Motorola', 'Xiaomi', 'Realme', 'Asus', 'Nokia'] },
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
    { tipo: 'Dock station', campos: [conexaoDock, potenciaDock, telasDock], fabricantes: ['Dell', 'Lenovo', 'HP', 'Anker', 'Ugreen', 'Baseus', 'CalDigit'] },
    { tipo: 'Leitor de código de barras', campos: [conexaoPeriferico, leituraCodigo], fabricantes: ['Zebra', 'Honeywell', 'Elgin', 'Bematech'] },
  ],
  rede: [
    // Rede
    { tipo: 'Switch', grupo: 'Rede', campos: [portas, velocidade, poe, gerenciavel, ip, firmware, posicaoRack], mac: true, fabricantes: F_REDE },
    { tipo: 'Roteador', grupo: 'Rede', campos: [portas, wifi, ip, firmware], mac: true, fabricantes: F_REDE },
    { tipo: 'Access point', grupo: 'Rede', campos: [wifi, frequenciasWifi, poe, ip, firmware], mac: true, fabricantes: ['Ubiquiti', 'TP-Link', 'Aruba (HPE)', 'Cisco', 'Intelbras', 'Ruckus', 'Huawei'] },
    { tipo: 'Firewall', grupo: 'Rede', campos: [portas, throughput, ip, firmware, licencaAte, posicaoRack], mac: true, fabricantes: ['Fortinet', 'Sophos', 'pfSense (Netgate)', 'Palo Alto', 'Cisco', 'SonicWall', 'Mikrotik'] },
    { tipo: 'Modem', grupo: 'Rede', campos: [operadora, tecnologiaLink, numeroCircuito, ip], mac: true, fabricantes: ['Huawei', 'ZTE', 'Nokia', 'Intelbras', 'TP-Link', 'Fiberhome'] },
    { tipo: 'Nobreak', grupo: 'Rede', campos: [potencia, autonomia, tensaoNobreak, quantidadeBaterias, trocaBateria], fabricantes: ['SMS', 'APC', 'Intelbras', 'Ragtech', 'NHS', 'TS Shara'] },
    { tipo: 'Rack', grupo: 'Rede', campos: [alturaU], fabricantes: ['Intelbras', 'Furukawa', 'Nexans', 'Seccon', 'Max Eletron'] },
    { tipo: 'Storage / NAS', grupo: 'Rede', campos: [capacidade, baias, raid, discosInstalados, ip, firmware, posicaoRack], mac: true, fabricantes: ['Synology', 'QNAP', 'Western Digital', 'Dell', 'HPE', 'TerraMaster'] },
    { tipo: 'Patch panel', grupo: 'Rede', campos: [portas], fabricantes: ['Furukawa', 'Nexans', 'Intelbras', 'Commscope'] },
    // CFTV e acesso
    { tipo: 'Câmera IP', grupo: 'CFTV e acesso', campos: [resolucaoCameraIp, ip, poe, firmware], mac: true, fabricantes: F_CFTV },
    { tipo: 'DVR/NVR', grupo: 'CFTV e acesso', campos: [canaisGravador, armazenamentoGravacao, ip, firmware, posicaoRack], mac: true, fabricantes: F_CFTV },
    { tipo: 'Controle de acesso / biometria', grupo: 'CFTV e acesso', campos: [tipoLeituraAcesso, ip], mac: true, fabricantes: F_ACESSO },
    // Salas e TVs
    { tipo: 'Projetor', grupo: 'Salas e TVs', campos: [lumens, resolucaoProjetor, conexoesVideo, tecnologiaProjetor, trocaLampada], fabricantes: ['Epson', 'BenQ', 'Optoma', 'LG', 'ViewSonic', 'Sony'] },
    { tipo: 'TV', grupo: 'Salas e TVs', campos: [telaTv, resolucao, smartTv, sistemaTv, ip], mac: true, fabricantes: ['Samsung', 'LG', 'TCL', 'Philips', 'Sony', 'AOC'] },
    { tipo: 'Caixa de som', grupo: 'Salas e TVs', campos: [conexaoSom], fabricantes: ['JBL', 'Sony', 'Bose', 'Edifier', 'Logitech', 'Philips'] },
    { tipo: 'Câmera de videoconferência', grupo: 'Salas e TVs', campos: [resolucaoCamera, conexaoPeriferico], fabricantes: ['Logitech', 'Poly', 'Yealink', 'Jabra', 'Aver'] },
    { tipo: 'Kit de videoconferência', grupo: 'Salas e TVs', campos: [plataforma, ip], mac: true, fabricantes: ['Logitech', 'Poly', 'Yealink', 'Cisco', 'Microsoft', 'Neat'] },
    { tipo: 'Microfone', grupo: 'Salas e TVs', campos: [conexaoSom], fabricantes: ['Shure', 'Sennheiser', 'Jabra', 'Poly', 'Yealink', 'JBL'] },
    { tipo: 'Tela de projeção', grupo: 'Salas e TVs', campos: [telaProjecao], fabricantes: ['Nardelli', 'Tarkus', 'Epson'] },
    // Impressão
    { tipo: 'Impressora', grupo: 'Impressão', campos: [tecnologiaImpressao, corImpressao, duplex, conexaoImpressora, ip, suprimento], mac: true, fabricantes: F_IMPRESSAO },
    { tipo: 'Multifuncional', grupo: 'Impressão', campos: [tecnologiaImpressao, corImpressao, duplex, conexaoImpressora, ip, suprimento], mac: true, fabricantes: F_IMPRESSAO },
    { tipo: 'Scanner', grupo: 'Impressão', campos: [tipoScanner, resolucaoScanner, conexaoImpressora, ip], mac: true, fabricantes: ['Epson', 'Fujitsu (Ricoh)', 'Canon', 'Brother', 'HP', 'Kodak Alaris'] },
    { tipo: 'Plotter', grupo: 'Impressão', campos: [tecnologiaImpressao, corImpressao, conexaoImpressora, ip, suprimento], mac: true, fabricantes: ['HP', 'Canon', 'Epson'] },
    { tipo: 'Impressora de etiquetas', grupo: 'Impressão', campos: [tecnologiaImpressao, conexaoImpressora, ip, suprimento], mac: true, fabricantes: ['Zebra', 'Elgin', 'Argox', 'Brother', 'Bematech'] },
  ],
};

/** Fabricantes da categoria (quando o tipo não foi escolhido ou é "outro") */
const FABRICANTES_CATEGORIA: Record<CategoriaEquipamento, string[]> = {
  hardware: F_COMPUTADOR,
  telefonia: ['Apple', 'Samsung', 'Motorola', 'Xiaomi', 'Realme', 'Asus', 'Nokia', 'Grandstream', 'Yealink', 'Intelbras', 'Cisco', 'Poly'],
  periferico: F_PERIFERICO,
  rede: [...new Set([...F_REDE, ...F_CFTV, ...F_ACESSO, ...F_AUDIOVISUAL, ...F_IMPRESSAO])],
};

/** Tipos da categoria, na ordem do cadastro */
export const TIPOS_EQUIPAMENTO: Record<CategoriaEquipamento, string[]> = {
  hardware: TIPOS.hardware.map((t) => t.tipo),
  telefonia: TIPOS.telefonia.map((t) => t.tipo),
  periferico: TIPOS.periferico.map((t) => t.tipo),
  rede: TIPOS.rede.map((t) => t.tipo),
};

/** Tipos agrupados para o seletor (Infraestrutura: Rede / CFTV e acesso / Salas e TVs / Impressão) */
export function gruposDeTipos(c: AssetCategory): { grupo: string; tipos: string[] }[] {
  const cat = normalizarCategoria(c);
  if (cat === 'software') return [];
  const grupos: { grupo: string; tipos: string[] }[] = [];
  for (const t of TIPOS[cat]) {
    const nome = t.grupo || '';
    const g = grupos.find((x) => x.grupo === nome);
    if (g) g.tipos.push(t.tipo);
    else grupos.push({ grupo: nome, tipos: [t.tipo] });
  }
  return grupos;
}

const defDoTipo = (c: AssetCategory, tipo = '') => {
  const cat = normalizarCategoria(c);
  return cat === 'software' ? undefined : TIPOS[cat].find((t) => t.tipo.toLowerCase() === tipo.trim().toLowerCase());
};

/** Só os fabricantes do tipo (ou da categoria, se o tipo não está na lista) */
export const fabricantesDoTipo = (c: AssetCategory, tipo = ''): string[] => {
  const cat = normalizarCategoria(c);
  return cat === 'software' ? [] : defDoTipo(c, tipo)?.fabricantes || FABRICANTES_CATEGORIA[cat];
};

/** Campos técnicos do tipo (computador e celular têm formulário próprio) */
export const camposDoTipo = (c: AssetCategory, tipo = ''): CampoTecnico[] => defDoTipo(c, tipo)?.campos || [];

/** Tem endereço MAC: computador, celular e os de rede (switch, impressora de rede, telefone IP...) */
export const temMacDoTipo = (c: AssetCategory, tipo = ''): boolean =>
  c === 'hardware' || (c === 'telefonia' && (!tipo || /smartphone/i.test(tipo))) || Boolean(defDoTipo(c, tipo)?.mac);

/** Categoria de um tipo conhecido (ex.: "Switch"/"TV"/"Multifuncional" → rede/Infraestrutura) */
export const categoriaDoTipo = (tipo = ''): CategoriaEquipamento | undefined =>
  (Object.keys(TIPOS) as CategoriaEquipamento[]).find((c) => TIPOS[c].some((t) => t.tipo.toLowerCase() === tipo.trim().toLowerCase()));

/** Grupo do tipo dentro da Infraestrutura (Rede / CFTV e acesso / Salas e TVs / Impressão) */
export const grupoDoTipo = (tipo = ''): string | undefined =>
  Object.values(TIPOS)
    .flat()
    .find((t) => t.tipo.toLowerCase() === tipo.trim().toLowerCase())?.grupo;

/** Todos os campos (para rótulo e formato na ficha), por chave — inclui legado (horas da lâmpada) */
export const CAMPOS_POR_CHAVE: Record<string, CampoTecnico> = Object.fromEntries(
  [...Object.values(TIPOS).flat().flatMap((t) => t.campos), horasLampada].map((c) => [c.chave, c])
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

// -----------------------------------------------------------------------------
// 22/12 (achado 9): sigla do tipo para a série de patrimônio. Fone e desktop não
// herdam a série dos notebooks (E2E-NB-…): quando a empresa numera por tipo, o tipo
// novo ganha a própria série trocando a sigla (E2E-FON-001, E2E-DT-001).
// -----------------------------------------------------------------------------
const SIGLAS_TIPO: [RegExp, string][] = [
  [/notebook|laptop|ultrabook/, 'NB'],
  [/desktop|all.?in.?one|workstation|computador|mini ?pc/, 'DT'],
  [/servidor/, 'SRV'],
  [/tablet|ipad/, 'TAB'],
  [/smartphone|celular|iphone/, 'CEL'],
  [/telefone/, 'TEL'],
  [/monitor/, 'MON'],
  [/fone|headset|head set/, 'FON'],
  [/webcam|camera de video/, 'CAM'],
  [/kit teclado/, 'KIT'],
  [/teclado/, 'TEC'],
  [/mouse/, 'MOU'],
  [/dock|docking/, 'DOC'],
  [/impressora|multifuncional|scanner/, 'IMP'],
  [/switch/, 'SW'],
  [/roteador|router|access point|^ap$|firewall/, 'RED'],
  [/nobreak|ups/, 'NBK'],
  [/projetor/, 'PRJ'],
  [/\btv\b|televis/, 'TV'],
];

/** Siglas reconhecidas numa série de patrimônio (a parte entre separadores antes do número) */
export const SIGLAS_CONHECIDAS = new Set([...SIGLAS_TIPO.map(([, s]) => s), 'NOTE', 'NTB', 'PC', 'CPU', 'MN', 'HS']);

/** Sigla do tipo do equipamento (vazio = tipo sem sigla conhecida: segue a regra antiga) */
export function siglaDoTipo(tipo = ''): string {
  const t = tipo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  if (!t) return '';
  return SIGLAS_TIPO.find(([re]) => re.test(t))?.[1] || '';
}
