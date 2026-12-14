// =============================================================================
// 14/12 · Monitoramento (MeshCentral): tipos e regras de tela.
// O banco aplica as regras dos alertas (monitor_avaliar); aqui ficam os rótulos,
// a vigilância sugerida (igual à do banco), os links do MeshCentral e os números.
// =============================================================================
import type { Asset } from '../types/index.ts';

export type Vigilancia = 'sempre_ligado' | 'expediente' | 'pessoal';
export type GravidadeAlerta = 'critico' | 'atencao' | 'info';
export type StatusAlerta = 'aberto' | 'fechado' | 'silenciado';
export type TipoAlerta = 'offline' | 'queda_geral' | 'instavel' | 'sem_contato' | 'disco' | 'antivirus' | 'windows' | 'sem_ficha';
export type ModoRemoto = 'desktop' | 'terminal' | 'arquivos';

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
  leiturasSeguidas: number;
  windowsDias: number;
  criticoAbreChamado: boolean;
}

export interface ConfigMonitor extends RegrasMonitor {
  meshUrl?: string;
  temChave: boolean;
  chavePrefixo?: string;
  chaveGeradaEm?: string;
  ultimoRecebimento?: string;
}

export interface DispositivoMonitor {
  id: string;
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
  antivirusOk?: boolean;
  ultimaAtualizacaoWindows?: string;
  online: boolean | null;
  ultimoContato?: string;
  offlineDesde?: string;
  ultimoEvento?: string;
}

export interface AlertaMonitor {
  id: string;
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
  dispositivoId?: string;
  localId?: string;
  tipo: string;
  detalhe?: string;
  ignorado: boolean;
  em: string;
}

export interface SilencioMonitor {
  id: string;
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
  leiturasSeguidas: 2,
  windowsDias: 45,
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
  vigilancia: 'vigilância',
  silencio: 'silêncio',
};
export const rotuloEvento = (tipo: string) => ROTULO_EVENTO[tipo] || tipo;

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
  if (asset.categoria === 'rede') return 'sempre_ligado';
  if (asset.categoria === 'hardware' && (tipo === 'Servidor' || tipo === 'Storage / NAS' || /(servidor|server|\bnas\b)/i.test(asset.nome)))
    return 'sempre_ligado';
  if (asset.categoria === 'impressao' || asset.categoria === 'audiovisual' || asset.usoGeral) return 'expediente';
  return 'pessoal';
}

const VIEWMODE: Record<ModoRemoto, number> = { desktop: 11, terminal: 12, arquivos: 13 };
/**
 * Link do MeshCentral direto no dispositivo (desktop/terminal/arquivos), sem os menus dele.
 * O técnico precisa estar logado no MeshCentral nesse navegador.
 */
export function linkMesh(meshUrl: string | undefined, nodeId: string, modo: ModoRemoto): string | null {
  if (!meshUrl || !/^https:\/\//i.test(meshUrl)) return null;
  const curto = (nodeId.split('/')[2] ?? nodeId).replace(/[^A-Za-z0-9@$_-]/g, '');
  if (!curto) return null;
  return `${meshUrl.replace(/\/+$/, '')}/?gotonode=${curto}&viewmode=${VIEWMODE[modo]}&hide=31`;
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
  const abertos = p.alertas.filter((a) => a.status === 'aberto' && a.gravidade !== 'info');
  return {
    online: p.dispositivos.filter((d) => d.online).length,
    total: p.dispositivos.length,
    abertos: abertos.length,
    criticos: abertos.filter((a) => a.gravidade === 'critico').length,
    ignoradosHoje: p.ignoradosHoje,
  };
}

/** Fila: crítico primeiro, depois o mais recente */
export const ordenarAlertas = (lista: AlertaMonitor[]) =>
  [...lista].sort((a, b) => ORDEM_GRAVIDADE[a.gravidade] - ORDEM_GRAVIDADE[b.gravidade] || b.abertoEm.localeCompare(a.abertoEm));

export type PrazoSilencio = '1d' | '7d' | 'data';
/** Até quando silenciar: 1 dia, 7 dias ou até o fim da data escolhida */
export function ateDoSilencio(prazo: PrazoSilencio, data?: string, agora: Date = new Date()): Date | null {
  if (prazo === '1d') return new Date(agora.getTime() + 86400000);
  if (prazo === '7d') return new Date(agora.getTime() + 7 * 86400000);
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
  const fim = new Date(`${data}T23:59:00`);
  return fim.getTime() > agora.getTime() ? fim : null;
}
