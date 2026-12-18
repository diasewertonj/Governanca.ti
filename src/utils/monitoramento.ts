// =============================================================================
// 14/12 · Monitoramento (MeshCentral): tipos e regras de tela.
// O banco aplica as regras dos alertas (monitor_avaliar); aqui ficam os rótulos,
// a vigilância sugerida (igual à do banco), os links do MeshCentral e os números.
// =============================================================================
import type { Asset } from '../types/index.ts';

export type Vigilancia = 'sempre_ligado' | 'expediente' | 'pessoal';
export type GravidadeAlerta = 'critico' | 'atencao' | 'info';
export type StatusAlerta = 'aberto' | 'fechado' | 'silenciado';
export type TipoAlerta = 'offline' | 'queda_geral' | 'instavel' | 'sem_contato' | 'disco' | 'memoria' | 'antivirus' | 'windows' | 'sem_ficha' | 'nome_repetido' | 'bitlocker' | 'bateria';
export type ModoRemoto = 'desktop' | 'terminal' | 'arquivos';
export type TipoEquipamentoMonitor = 'notebook' | 'desktop' | 'servidor' | 'outro';
export type EstadoBitlocker = 'protegido' | 'desligado' | 'suspenso';
export type TipoConta = 'entra' | 'dominio' | 'local';
export type VinculoUsuario = 'responsavel' | 'outro' | 'sem_vinculo';

export interface RegrasMonitor {
  tolSempreMin: number;
  tolExpedienteMin: number;
  expedienteInicio: number;
  expedienteFim: number;
  /** 1 = segunda … 7 = domingo */
  expedienteDias: number[];
  semContatoDias: number;
  quedaPct: number;
  instavelQuedas: number;
  instavelJanelaMin: number;
  discoAbrePct: number;
  discoFechaPct: number;
  memAbrePct: number;
  memFechaPct: number;
  memLeiturasSeguidas: number;
  leiturasSeguidas: number;
  windowsDias: number;
  /** Bateria com saúde abaixo disto (%) abre alerta */
  bateriaMinPct: number;
  criticoAbreChamado: boolean;
}

export interface ConfigMonitor extends RegrasMonitor {
  meshUrl?: string;
  /** Link do instalador do agente (do grupo no servidor de acesso remoto); opcional */
  agenteLink?: string;
  temChave: boolean;
  chavePrefixo?: string;
  chaveGeradaEm?: string;
  ultimoRecebimento?: string;
}

export interface DispositivoMonitor {
  id: string;
  /** Empresa da máquina (na principal a lista traz as gerenciadas também) */
  empresaId?: string;
  nodeId: string;
  nome: string;
  hostname?: string;
  grupo?: string;
  ativoId?: string;
  localId?: string;
  /** A que vale (escolhida na ficha ou sugerida pela categoria) */
  vigilancia: Vigilancia;
  vigilanciaManual: boolean;
  so?: string;
  ip?: string;
  cpu?: string;
  ramGb?: number;
  discoPct?: number;
  /** Uso de memória e CPU (%) lido pelo agente; usoLidoEm = quando */
  ramPct?: number;
  cpuPct?: number;
  usoLidoEm?: string;
  antivirusOk?: boolean;
  ultimaAtualizacaoWindows?: string;
  online: boolean | null;
  ultimoContato?: string;
  offlineDesde?: string;
  ultimoEvento?: string;
  // Dados da máquina para o cadastro (o agente informa quando sabe)
  fabricante?: string;
  modelo?: string;
  serie?: string;
  mac?: string;
  bateria?: boolean;
  discoGb?: number;
  // Da ficha vinculada (vêm do banco: na visão da conta a ficha pode ser de outra empresa)
  ativoTag?: string;
  ativoNome?: string;
  pessoa?: string;
  setor?: string;
  localNome?: string;
  /** Responsável de férias, afastado ou desligado: "sem contato" é ignorado */
  responsavelAusente?: boolean;
  // Monitoramento ampliado (resumo para a lista; o detalhe vem de FichaMaquina)
  tipoEquipamento?: TipoEquipamentoMonitor;
  ligadoDesde?: string;
  bitlockerEstado?: EstadoBitlocker;
  atualizacoesPendentes?: number;
  bateriaSaudePct?: number;
  bateriaCargaPct?: number;
  usuarioAtual?: string;
  usuarioTipo?: TipoConta;
  usuarioVinculo?: VinculoUsuario;
  usuarioColaborador?: string;
  ampliadoEm?: string;
  /** Registro órfão arquivado pela T.I. (decisão 10): fora de lista, contadores e alertas; histórico preservado */
  arquivadoEm?: string;
}

export interface EmpresaMonitor {
  id: string;
  nome: string;
  meshUrl?: string;
  temChave: boolean;
}

export interface AlertaMonitor {
  id: string;
  empresaId?: string;
  localNome?: string;
  dispositivoId?: string;
  localId?: string;
  tipo: TipoAlerta;
  gravidade: GravidadeAlerta;
  status: StatusAlerta;
  titulo: string;
  detalhe?: string;
  ocorrencias: number;
  abertoEm: string;
  fechadoEm?: string;
  chamadoId?: string;
}

export interface EventoMonitor {
  id: string;
  empresaId?: string;
  dispositivoId?: string;
  localId?: string;
  tipo: string;
  detalhe?: string;
  ignorado: boolean;
  em: string;
}

export interface SilencioMonitor {
  id: string;
  empresaId?: string;
  dispositivoId?: string;
  localId?: string;
  ate: string;
  motivo?: string;
}

export interface PainelMonitor {
  config: ConfigMonitor;
  dispositivos: DispositivoMonitor[];
  alertas: AlertaMonitor[];
  eventos: EventoMonitor[];
  silencios: SilencioMonitor[];
  ignoradosHoje: number;
  /** Empresa ativa quando o retrato foi lido */
  empresaAtual?: string;
  /** Empresa principal da conta: o retrato traz todas as empresas da conta */
  principal?: boolean;
  /** Empresas do retrato (a ativa primeiro) */
  empresas?: EmpresaMonitor[];
}

/**
 * Escopo dos alertas (documentado na fonte de dados): menu, Início e a tela
 * Monitoramento leem a CONTA INTEIRA (painelConta; na principal, todas as
 * empresas); a aba Alertas de Chamados, a ficha e Configurações leem só a
 * EMPRESA ATIVA (daEmpresa). A conta de "alertas abertos" é uma só
 * (alertasAbertos); a tela rotula o escopo que está mostrando.
 */
export type EscopoMonitor = 'conta_inteira' | 'empresa_ativa';
export const ROTULO_ESCOPO_MONITOR: Record<EscopoMonitor, string> = {
  conta_inteira: 'conta inteira (todas as empresas)',
  empresa_ativa: 'empresa ativa',
};

/** Registro arquivado (órfão/sem ficha aposentado pela T.I.): não conta, não lista, não alerta */
export const dispositivoArquivado = (d: Pick<DispositivoMonitor, 'arquivadoEm'>) => Boolean(d.arquivadoEm);
/** FONTE ÚNICA das máquinas que contam: só as ativas (não arquivadas) */
export const dispositivosAtivos = (lista: DispositivoMonitor[]) => lista.filter((d) => !dispositivoArquivado(d));
export const dispositivosArquivados = (lista: DispositivoMonitor[]) => lista.filter(dispositivoArquivado);
/** Só registro órfão/sem ficha pode ser arquivado (com ficha, o caminho é desvincular/baixar o equipamento) */
export const podeArquivar = (d: Pick<DispositivoMonitor, 'ativoId' | 'arquivadoEm'>) => !d.ativoId && !d.arquivadoEm;
/** Alertas que a tela mostra: os de registro arquivado ficam só no histórico do banco */
export function alertasVisiveis(alertas: AlertaMonitor[], dispositivos?: DispositivoMonitor[]): AlertaMonitor[] {
  if (!dispositivos?.some(dispositivoArquivado)) return alertas;
  const arquivados = new Set(dispositivosArquivados(dispositivos).map((d) => d.id));
  return alertas.filter((a) => !a.dispositivoId || !arquivados.has(a.dispositivoId));
}

/** A ÚNICA conta de alertas abertos: abertos, sem os informativos e sem os de registro arquivado */
export const alertasAbertos = (alertas: AlertaMonitor[], dispositivos?: DispositivoMonitor[]) =>
  alertasVisiveis(alertas, dispositivos).filter((a) => a.status === 'aberto' && a.gravidade !== 'info');

/** Só o que é da empresa ativa (aba Alertas, ficha, Configurações) */
export function daEmpresa(p: PainelMonitor): PainelMonitor {
  const e = p.empresaAtual;
  if (!e || !p.principal) return p;
  const minha = <T extends { empresaId?: string }>(l: T[]) => l.filter((x) => !x.empresaId || x.empresaId === e);
  return { ...p, dispositivos: minha(p.dispositivos), alertas: minha(p.alertas), eventos: minha(p.eventos), silencios: minha(p.silencios) };
}

/** Os mesmos padrões do banco (monitor_config) */
export const REGRAS_PADRAO: RegrasMonitor = {
  tolSempreMin: 10,
  tolExpedienteMin: 30,
  expedienteInicio: 8,
  expedienteFim: 18,
  expedienteDias: [1, 2, 3, 4, 5],
  semContatoDias: 15,
  quedaPct: 30,
  instavelQuedas: 3,
  instavelJanelaMin: 60,
  discoAbrePct: 90,
  discoFechaPct: 85,
  memAbrePct: 90,
  memFechaPct: 80,
  memLeiturasSeguidas: 3,
  leiturasSeguidas: 2,
  windowsDias: 45,
  bateriaMinPct: 60,
  criticoAbreChamado: true,
};

export const ROTULO_VIGILANCIA: Record<Vigilancia, string> = {
  sempre_ligado: 'Sempre ligado',
  expediente: 'Expediente',
  pessoal: 'Pessoal',
};

export const ROTULO_GRAVIDADE: Record<GravidadeAlerta, string> = { critico: 'Crítico', atencao: 'Atenção', info: 'Informativo' };
export const SELO_GRAVIDADE: Record<GravidadeAlerta, string> = { critico: 'selo-problema', atencao: 'selo-atencao', info: 'selo-info' };
const ORDEM_GRAVIDADE: Record<GravidadeAlerta, number> = { critico: 0, atencao: 1, info: 2 };

const ROTULO_EVENTO: Record<string, string> = {
  ligou: 'ligou',
  desligou: 'desligou',
  reinicio_ignorado: 'reinício ignorado',
  ausente_ignorado: 'responsável ausente, ignorado',
  suprimido_queda: 'queda geral do local, ignorado',
  silenciado: 'silenciado, ignorado',
  alerta_aberto: 'alerta',
  alerta_fechado: 'alerta fechado',
  chamado_aberto: 'chamado aberto',
  vinculado: 'ficha',
  reinstalado: 'agente reinstalado',
  vigilancia: 'vigilância',
  silencio: 'silêncio',
  arquivado: 'registro arquivado',
  desarquivado: 'registro desarquivado',
};
export const rotuloEvento = (tipo: string) => ROTULO_EVENTO[tipo] || tipo;

/** Detalhe do evento para a tela: troca códigos de vigilância (sempre_ligado…) pelo rótulo */
export const detalheEvento = (detalhe?: string | null) =>
  (detalhe || '').replace(/\b(sempre_ligado|expediente|pessoal)\b/g, (v) => ROTULO_VIGILANCIA[v as Vigilancia]);

const DIAS = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
/** "seg–sex 8h–18h" */
export function textoExpediente(r: Pick<RegrasMonitor, 'expedienteDias' | 'expedienteInicio' | 'expedienteFim'>): string {
  const d = [...r.expedienteDias].sort((a, b) => a - b);
  const seguidos = d.length > 1 && d.every((v, i) => i === 0 || v === d[i - 1] + 1);
  const dias = seguidos ? `${DIAS[d[0]]}–${DIAS[d[d.length - 1]]}` : d.map((x) => DIAS[x]).join(', ');
  return `${dias} ${r.expedienteInicio}h–${r.expedienteFim}h`;
}

/** O que a vigilância faz, em uma linha */
export function descricaoVigilancia(v: Vigilancia, r: RegrasMonitor): string {
  if (v === 'sempre_ligado') return `Offline após ${r.tolSempreMin} min · crítico`;
  if (v === 'expediente') return `${textoExpediente(r)} · após ${r.tolExpedienteMin} min`;
  return `Sem alerta de offline · só sem contato há ${r.semContatoDias} dias`;
}

/** Igual a monitor_vigilancia_sugerida() do banco */
export function vigilanciaSugerida(asset?: Pick<Asset, 'categoria' | 'nome' | 'usoGeral' | 'customFields'>): Vigilancia {
  if (!asset) return 'pessoal';
  const tipo = asset.customFields?.tipoEquipamento || '';
  // 17/12: Infraestrutura ('rede') mistura rede/CFTV (sempre ligado) com salas/impressão (expediente)
  if (/^(switch|roteador|access point|firewall|modem|nobreak|storage \/ nas|câmera ip|dvr\/nvr|controle de acesso)/i.test(tipo)) return 'sempre_ligado';
  if (/^(projetor|tv|caixa de som|câmera de videoconferência|kit de videoconferência|microfone|tela de projeção|impressora|multifuncional|scanner|plotter|rack|patch panel)/i.test(tipo)) return 'expediente';
  if (asset.categoria === 'rede' && !/projetor|\btv\b|televis|impressora|multifuncional|scanner|plotter|caixa de som/i.test(asset.nome)) return 'sempre_ligado';
  if (asset.categoria === 'hardware' && (tipo === 'Servidor' || tipo === 'Storage / NAS' || /(servidor|server|\bnas\b)/i.test(asset.nome)))
    return 'sempre_ligado';
  if (asset.categoria === 'impressao' || asset.categoria === 'audiovisual' || asset.usoGeral) return 'expediente';
  return 'pessoal';
}

const VIEWMODE: Record<ModoRemoto, number> = { desktop: 11, terminal: 12, arquivos: 13 };
/**
 * Link do MeshCentral direto no dispositivo (desktop/terminal/arquivos), sem os menus dele.
 * O técnico precisa estar logado no MeshCentral nesse navegador.
 * voltarUrl (https, opcional) vira &nexus= para o botão "Abrir no Nexus" do tema (meshcentral-tema/).
 */
export function linkMesh(meshUrl: string | undefined, nodeId: string, modo: ModoRemoto, voltarUrl?: string, dados?: DadosMeshNexus): string | null {
  if (!meshUrl || !/^https:\/\//i.test(meshUrl)) return null;
  const curto = (nodeId.split('/')[2] ?? nodeId).replace(/[^A-Za-z0-9@$_-]/g, '');
  if (!curto) return null;
  const nexus = voltarUrl && /^https:\/\//i.test(voltarUrl) ? `&nexus=${encodeURIComponent(voltarUrl)}` : '';
  return `${meshUrl.replace(/\/+$/, '')}/?gotonode=${curto}&viewmode=${VIEWMODE[modo]}&hide=31${nexus}${fragmentoNexus(dados)}`;
}

/** Dados que só o Nexus tem, mostrados no tema do MeshCentral (meshcentral-tema/). Vão no fragmento da URL (#nx=), que não chega ao servidor. */
export interface DadosMeshNexus {
  nome?: string;
  modelo?: string;
  pessoa?: string;
  setor?: string;
  local?: string;
  so?: string;
  ip?: string;
  cpu?: number;
  ram?: number;
  disco?: number;
  chamado?: { codigo: string; titulo: string };
}

function fragmentoNexus(dados?: DadosMeshNexus): string {
  if (!dados) return '';
  const limpo = Object.fromEntries(Object.entries(dados).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  if (Object.keys(limpo).length === 0) return '';
  const bytes = new TextEncoder().encode(JSON.stringify(limpo));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return `#nx=${encodeURIComponent(btoa(bin))}`;
}

/** Monta os dados do Nexus a partir do dispositivo (e da ficha, quando houver) */
export function dadosMeshDe(d: DispositivoMonitor, extra: { pessoa?: string; setor?: string; local?: string } = {}): DadosMeshNexus {
  return {
    nome: d.ativoNome || d.nome,
    modelo: [d.fabricante, d.modelo].filter(Boolean).join(' ') || undefined,
    pessoa: extra.pessoa ?? d.pessoa,
    setor: extra.setor ?? d.setor,
    local: extra.local ?? d.localNome,
    so: d.so,
    ip: d.ip,
    disco: d.discoPct,
    cpu: usoAtual(d)?.cpuPct,
    ram: usoAtual(d)?.ramPct,
  };
}

/** "agora", "há 14 min", "há 2 h", "há 3 dias" */
export function tempoRelativo(iso: string | undefined, agora: number = Date.now()): string {
  if (!iso) return '—';
  const min = Math.max(0, Math.floor((agora - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
}

/** Os 3 números do topo da aba Alertas */
export function numerosPainel(p: Pick<PainelMonitor, 'dispositivos' | 'alertas' | 'ignoradosHoje'>) {
  const ativos = dispositivosAtivos(p.dispositivos);
  const abertos = alertasAbertos(p.alertas, p.dispositivos);
  return {
    online: ativos.filter((d) => d.online).length,
    total: ativos.length,
    abertos: abertos.length,
    criticos: abertos.filter((a) => a.gravidade === 'critico').length,
    ignoradosHoje: p.ignoradosHoje,
  };
}

/** Fila: crítico primeiro, depois o mais recente */
export const ordenarAlertas = (lista: AlertaMonitor[]) =>
  [...lista].sort((a, b) => ORDEM_GRAVIDADE[a.gravidade] - ORDEM_GRAVIDADE[b.gravidade] || b.abertoEm.localeCompare(a.abertoEm));

// --- Menu Monitoramento --------------------------------------------------------------------------

/** Offline e sem falar com o servidor há mais de N dias */
export const semContatoHa = (d: Pick<DispositivoMonitor, 'online' | 'ultimoContato'>, dias: number, agora: number = Date.now()) =>
  d.online === false && Boolean(d.ultimoContato) && new Date(d.ultimoContato!).getTime() < agora - dias * 86400000;

/** Os 4 números do topo: online, alertas abertos, sem contato há N dias e sem ficha */
export function numerosMonitoramento(p: Pick<PainelMonitor, 'dispositivos' | 'alertas' | 'config'>, agora: number = Date.now()) {
  const ativos = dispositivosAtivos(p.dispositivos);
  const abertos = alertasAbertos(p.alertas, p.dispositivos);
  const semContato = ativos.filter((d) => semContatoHa(d, p.config.semContatoDias, agora));
  return {
    online: ativos.filter((d) => d.online).length,
    total: ativos.length,
    abertos: abertos.length,
    criticos: abertos.filter((a) => a.gravidade === 'critico').length,
    semContato: semContato.length,
    semContatoIgnorados: semContato.filter((d) => d.responsavelAusente).length,
    semFicha: ativos.filter((d) => !d.ativoId).length,
    arquivados: p.dispositivos.length - ativos.length,
  };
}

/** Lista de máquinas: online primeiro, depois quem falou por último, depois o nome */
export const ordenarMaquinas = (lista: DispositivoMonitor[]) =>
  [...lista].sort(
    (a, b) =>
      Number(Boolean(b.online)) - Number(Boolean(a.online)) ||
      (b.ultimoContato || '').localeCompare(a.ultimoContato || '') ||
      a.nome.localeCompare(b.nome)
  );

/** O que o agente informou para o cadastro: completos = fabricante, modelo e número de série */
export function dadosDaMaquina(d: DispositivoMonitor): { completos: boolean; faltam: string[] } {
  const itens: [string, unknown][] = [
    ['fabricante', d.fabricante],
    ['modelo', d.modelo],
    ['número de série', d.serie],
    ['sistema', d.so],
    ['processador', d.cpu],
    ['memória', d.ramGb],
    ['disco', d.discoGb],
  ];
  const faltam = itens.filter(([, v]) => v == null || v === '').map(([r]) => r);
  return { completos: Boolean(d.fabricante && d.modelo && d.serie), faltam };
}

const NOTEBOOK = /latitude|thinkpad|elitebook|probook|zbook|macbook|ideapad|thinkbook|zenbook|vivobook|aspire|swift|inspiron 1[345]|vostro 1[345]|xps 1[3-7]|pavilion x|surface (laptop|pro|book)|yoga|galaxy book|notebook|laptop|chromebook/i;

/** Tipo sugerido para o cadastro: servidor (SO de servidor ou Linux sem bateria), notebook ou desktop */
export function tipoSugerido(d: Pick<DispositivoMonitor, 'so' | 'bateria' | 'modelo' | 'nome'>): 'Servidor' | 'Notebook' | 'Desktop' {
  const so = d.so || '';
  if (/server|esxi|proxmox|truenas|centos|red hat|rhel|rocky|alma/i.test(so)) return 'Servidor';
  if (d.bateria || NOTEBOOK.test(d.modelo || '')) return 'Notebook';
  if (/linux|debian|ubuntu/i.test(so)) return 'Servidor';
  if (/macbook/i.test(d.nome || '')) return 'Notebook';
  return 'Desktop';
}

/** "Dell Inc." → "Dell", "LENOVO" → "Lenovo", "Hewlett-Packard" → "HP" */
export function fabricanteLimpo(f?: string): string {
  const s = (f || '').trim();
  if (!s) return '';
  if (/hewlett|^hp\b/i.test(s)) return 'HP';
  if (/^dell/i.test(s)) return 'Dell';
  if (/^lenovo/i.test(s)) return 'Lenovo';
  if (/^asus/i.test(s)) return 'Asus';
  if (/^acer/i.test(s)) return 'Acer';
  if (/^apple/i.test(s)) return 'Apple';
  if (/^positivo/i.test(s)) return 'Positivo';
  if (/^samsung/i.test(s)) return 'Samsung';
  if (/^microsoft/i.test(s)) return 'Microsoft';
  if (/supermicro/i.test(s)) return 'Supermicro';
  const sem = s.replace(/[,.]?\s*(inc|ltd|corp(oration)?|co|s\.?a|ltda|gmbh)\.?$/i, '').trim();
  return sem === sem.toUpperCase() && sem.length > 3 ? sem.charAt(0) + sem.slice(1).toLowerCase() : sem;
}

/** "12th Gen Intel(R) Core(TM) i5-1235U @ 1.30GHz" → "Intel Core i5-1235U" */
export const processadorLimpo = (cpu?: string) =>
  (cpu || '')
    .replace(/\((R|TM|C)\)/gi, '')
    .replace(/\b\d+(st|nd|rd|th) Gen\b/i, '')
    .replace(/\bCPU\b|@.*$|\s+with .*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

/** SO como o agente manda, encurtado para a lista: "Microsoft Windows 11 Pro" → "Windows 11 Pro" (o completo vai no title/detalhe) */
export const soCurto = (so?: string) =>
  (so || '').replace(/^microsoft\s+/i, '').replace(/\s*\((64|32)-bit\)\s*$/i, '').replace(/\s+/g, ' ').trim();

const CAPACIDADES = [128, 256, 512, 1024, 2048, 4096];
/** 476,9 GB (o que o Windows mostra de um SSD de 512) → "512 GB"; 931 → "1 TB" */
export function capacidadeDisco(gb?: number): string | undefined {
  if (!gb || gb <= 0) return undefined;
  const perto = CAPACIDADES.find((c) => gb <= c * 1.02 && gb >= c * 0.85);
  const v = perto ?? Math.round(gb);
  return v >= 1024 && v % 1024 === 0 ? `${v / 1024} TB` : `${v} GB`;
}

/** Valores iniciais do cadastro do equipamento com os dados do agente (o técnico revisa e salva) */
export function equipamentoDoDispositivo(d: DispositivoMonitor): Partial<Asset> {
  const tipo = tipoSugerido(d);
  const cf: Record<string, string> = { tipoEquipamento: tipo };
  const nomeMaquina = (d.hostname || d.nome || '').trim();
  if (nomeMaquina) cf.nomeMaquina = nomeMaquina;
  const cpu = processadorLimpo(d.cpu);
  if (cpu) cf.processador = cpu;
  if (d.ramGb) cf.memoriaRam = String(Math.round(d.ramGb));
  const disco = capacidadeDisco(d.discoGb);
  if (disco) cf.armazenamento = disco;
  if (d.mac) cf.macAddress = d.mac;
  if (tipo === 'Servidor' && d.ip) cf.ipGerencia = d.ip;
  return {
    categoria: 'hardware',
    marca: fabricanteLimpo(d.fabricante),
    modelo: d.modelo || '',
    serialNumber: d.serie || '',
    sistemaOperacional: d.so || undefined,
    customFields: cf,
    observacoes: [`Cadastrado pelo monitoramento (agente ${d.nome})`, tipo !== 'Servidor' && d.ip ? `IP no último contato: ${d.ip}` : '']
      .filter(Boolean)
      .join(' · '),
  };
}

/** Tabela "Por local": online, offline e se há queda geral aberta */
export function porLocal(p: Pick<PainelMonitor, 'dispositivos' | 'alertas'>) {
  const mapa = new Map<string, { nome: string; empresaId?: string; online: number; offline: number; queda: boolean }>();
  for (const d of dispositivosAtivos(p.dispositivos)) {
    const chave = `${d.empresaId || ''}|${d.localNome || ''}`;
    const l = mapa.get(chave) || { nome: d.localNome || 'Sem local', empresaId: d.empresaId, online: 0, offline: 0, queda: false };
    if (d.online) l.online++;
    else l.offline++;
    mapa.set(chave, l);
  }
  for (const a of p.alertas)
    if (a.tipo === 'queda_geral' && a.status !== 'fechado') {
      const l = mapa.get(`${a.empresaId || ''}|${a.localNome || ''}`);
      if (l) l.queda = true;
    }
  return [...mapa.values()].sort((a, b) => Number(b.queda) - Number(a.queda) || b.offline - a.offline || a.nome.localeCompare(b.nome));
}

export type PrazoSilencio = '1d' | '7d' | 'data';
/** Até quando silenciar: 1 dia, 7 dias ou até o fim da data escolhida */
export function ateDoSilencio(prazo: PrazoSilencio, data?: string, agora: Date = new Date()): Date | null {
  if (prazo === '1d') return new Date(agora.getTime() + 86400000);
  if (prazo === '7d') return new Date(agora.getTime() + 7 * 86400000);
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
  const fim = new Date(`${data}T23:59:00`);
  return fim.getTime() > agora.getTime() ? fim : null;
}

/** Leitura de memória/CPU vale por 30 min (o conector manda a cada 5); depois disso o agente está mudo ou offline */
export function usoAtual(d: Pick<DispositivoMonitor, 'ramPct' | 'cpuPct' | 'usoLidoEm' | 'online'>, agora = Date.now()): { ramPct?: number; cpuPct?: number } | null {
  if (d.online === false || !d.usoLidoEm) return null;
  const lido = new Date(d.usoLidoEm).getTime();
  if (Number.isNaN(lido) || agora - lido > 30 * 60000) return null;
  if (d.ramPct == null && d.cpuPct == null) return null;
  return { ramPct: d.ramPct, cpuPct: d.cpuPct };
}

/** Cor da barra de uso: vermelho acima do limite que abre o alerta, âmbar acima do que fecha */
export function corBarraUso(pct: number, abre: number, fecha: number): string {
  return pct >= abre ? 'bg-red-500' : pct >= fecha ? 'bg-amber-500' : 'bg-emerald-500';
}

// --- Monitoramento ampliado (hardware, segurança, usuários, programas, atualizações, bateria) -----------

export interface ParticaoMonitor {
  unidade: string;
  rotulo?: string;
  totalGb: number;
  usadoGb: number;
  sistemaArquivos?: string;
}
export interface HardwareMonitor {
  soVersao?: string;
  arquitetura?: string;
  ultimoBoot?: string;
  fuso?: string;
  tipo?: TipoEquipamentoMonitor;
  placaMae?: string;
  bios?: string;
  biosData?: string;
  video: string[];
  monitores: string[];
  agenteVersao?: string;
  particoes: ParticaoMonitor[];
}
export interface DiscoBitlocker {
  unidade: string;
  estado: EstadoBitlocker;
  pct?: number;
}
export interface AntivirusMonitor {
  nome?: string;
  ativo?: boolean;
  atualizado?: boolean;
}
export interface UsuarioMonitor {
  conta: string;
  atual: boolean;
  em?: string;
  tipo?: TipoConta;
  vinculo?: VinculoUsuario;
  colaboradorNome?: string;
}
export interface ProgramaMonitor {
  nome: string;
  versao?: string;
  editor?: string;
  instaladoEm?: string;
}
export interface FichaMaquina {
  id: string;
  ampliadoEm?: string;
  tipoEquipamento?: TipoEquipamentoMonitor;
  ligadoDesde?: string;
  hardware: HardwareMonitor;
  bitlocker: DiscoBitlocker[];
  bitlockerEstado?: EstadoBitlocker;
  antivirus?: AntivirusMonitor;
  atualizacoes: { pendentes?: number; ultimaInstalada?: string };
  bateria: { cargaPct?: number; saudePct?: number };
  usuarios: UsuarioMonitor[];
  programas: ProgramaMonitor[];
}

export const ROTULO_TIPO_EQUIPAMENTO: Record<TipoEquipamentoMonitor, string> = { notebook: 'Notebook', desktop: 'Desktop', servidor: 'Servidor', outro: 'Outro' };
export const ROTULO_BITLOCKER: Record<EstadoBitlocker, string> = { protegido: 'Protegido', desligado: 'Desligado', suspenso: 'Suspenso' };
export const SELO_BITLOCKER: Record<EstadoBitlocker, string> = { protegido: 'selo-ok', desligado: 'selo-atencao', suspenso: 'selo-info' };
export const ROTULO_TIPO_CONTA: Record<TipoConta, string> = { entra: 'Entra ID', dominio: 'Domínio', local: 'Local' };
export const ROTULO_VINCULO: Record<VinculoUsuario, string> = { responsavel: 'É o responsável', outro: 'Não é o responsável', sem_vinculo: 'Sem vínculo' };
export const SELO_VINCULO: Record<VinculoUsuario, string> = { responsavel: 'selo-ok', outro: 'selo-atencao', sem_vinculo: 'selo-neutro' };

/** BitLocker desligado (suspenso não conta: volta sozinho no próximo boot) */
export const semBitlocker = (d: Pick<DispositivoMonitor, 'bitlockerEstado'>) => d.bitlockerEstado === 'desligado';

/** Atualização do Windows atrasada: última instalada há mais de `dias` dias (igual à regra do banco) */
export function atualizacaoAtrasada(d: Pick<DispositivoMonitor, 'ultimaAtualizacaoWindows'>, dias: number, agora: number = Date.now()): boolean {
  if (!d.ultimaAtualizacaoWindows) return false;
  const t = new Date(`${d.ultimaAtualizacaoWindows.slice(0, 10)}T12:00:00`).getTime();
  return Number.isFinite(t) && (agora - t) / 86400000 > dias;
}

/** Saúde da bateria abaixo do limite configurado */
export const bateriaFraca = (d: Pick<DispositivoMonitor, 'bateriaSaudePct'>, minimo: number) => d.bateriaSaudePct != null && d.bateriaSaudePct < minimo;

/** "3 d 4 h", "5 h 20 min", "12 min" a partir do último boot */
export function tempoLigado(ligadoDesde?: string, agora: number = Date.now()): string {
  if (!ligadoDesde) return '';
  const t = new Date(ligadoDesde).getTime();
  if (!Number.isFinite(t) || t > agora) return '';
  const min = Math.floor((agora - t) / 60000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${min % 60} min`;
  return `${min} min`;
}

/** "AzureAD\\ana.souza" -> "ana.souza" (para mostrar); sem prefixo devolve como veio */
export const nomeDaConta = (conta?: string) => (conta ? conta.replace(/^.*\\/, '') : '');

/** Tamanho em GB com 1 casa quando pequeno ("238,5 GB", "1,0 TB") */
export function tamanhoGb(gb?: number): string {
  if (gb == null || !Number.isFinite(gb)) return '';
  if (gb >= 1000) return `${(gb / 1024).toFixed(1).replace('.', ',')} TB`;
  return `${gb >= 100 ? Math.round(gb) : gb.toFixed(1).replace('.', ',')} GB`;
}

/** Uma linha de resumo para a coluna "Atualizações" da lista */
export function resumoAtualizacoes(d: Pick<DispositivoMonitor, 'atualizacoesPendentes' | 'ultimaAtualizacaoWindows'>, dias: number, agora: number = Date.now()) {
  const atrasada = atualizacaoAtrasada(d, dias, agora);
  const pend = d.atualizacoesPendentes;
  if (pend == null && !d.ultimaAtualizacaoWindows) return { texto: '', atrasada: false };
  const partes = [pend != null ? (pend === 0 ? 'Em dia' : `${pend} pendente${pend > 1 ? 's' : ''}`) : '', atrasada ? `última há +${dias} dias` : ''].filter(Boolean);
  return { texto: partes.join(' · '), atrasada };
}