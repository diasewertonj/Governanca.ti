/**
 * 14/12 · Monitoramento (MeshCentral): funções do banco (monitor_*).
 * Tudo passa por funções que conferem o papel; a tela não lê nem grava as tabelas direto.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase.ts';
import { DbError } from './supabaseDb.ts';
import {
  REGRAS_PADRAO,
  type AlertaMonitor,
  type ConfigMonitor,
  type DispositivoMonitor,
  type EventoMonitor,
  type FichaMaquina,
  type EstadoBitlocker,
  type TipoConta,
  type TipoEquipamentoMonitor,
  type VinculoUsuario,
  type PainelMonitor,
  type RegrasMonitor,
  type SilencioMonitor,
  type Vigilancia,
} from '../utils/monitoramento.ts';

type Linha = Record<string, unknown>;
const bd = () => supabase as unknown as SupabaseClient;
const txt = (v: unknown) => (v == null || v === '' ? undefined : String(v));
const num = (v: unknown) => (v == null || v === '' ? undefined : Number(v));
const lista = (v: unknown) => (Array.isArray(v) ? (v as Linha[]) : []);

async function rpc<T>(nome: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new DbError('Sem conexão com o banco');
  const { data, error } = await bd().rpc(nome, args);
  if (error) throw new DbError(error.message, error.code);
  return data as T;
}

const deConfig = (c: Linha): ConfigMonitor => ({
  meshUrl: txt(c.mesh_url),
  agenteLink: txt(c.agente_link),
  temChave: c.tem_chave === true,
  chavePrefixo: txt(c.chave_prefixo),
  chaveGeradaEm: txt(c.chave_gerada_em),
  ultimoRecebimento: txt(c.ultimo_recebimento),
  tolSempreMin: num(c.tol_sempre_min) ?? REGRAS_PADRAO.tolSempreMin,
  tolExpedienteMin: num(c.tol_expediente_min) ?? REGRAS_PADRAO.tolExpedienteMin,
  expedienteInicio: num(c.expediente_inicio) ?? REGRAS_PADRAO.expedienteInicio,
  expedienteFim: num(c.expediente_fim) ?? REGRAS_PADRAO.expedienteFim,
  expedienteDias: Array.isArray(c.expediente_dias) ? (c.expediente_dias as number[]).map(Number) : REGRAS_PADRAO.expedienteDias,
  semContatoDias: num(c.sem_contato_dias) ?? REGRAS_PADRAO.semContatoDias,
  quedaPct: num(c.queda_pct) ?? REGRAS_PADRAO.quedaPct,
  instavelQuedas: num(c.instavel_quedas) ?? REGRAS_PADRAO.instavelQuedas,
  instavelJanelaMin: num(c.instavel_janela_min) ?? REGRAS_PADRAO.instavelJanelaMin,
  discoAbrePct: num(c.disco_abre_pct) ?? REGRAS_PADRAO.discoAbrePct,
  discoFechaPct: num(c.disco_fecha_pct) ?? REGRAS_PADRAO.discoFechaPct,
  memAbrePct: num(c.mem_abre_pct) ?? REGRAS_PADRAO.memAbrePct,
  memFechaPct: num(c.mem_fecha_pct) ?? REGRAS_PADRAO.memFechaPct,
  memLeiturasSeguidas: num(c.mem_leituras_seguidas) ?? REGRAS_PADRAO.memLeiturasSeguidas,
  leiturasSeguidas: num(c.leituras_seguidas) ?? REGRAS_PADRAO.leiturasSeguidas,
  windowsDias: num(c.windows_dias) ?? REGRAS_PADRAO.windowsDias,
  bateriaMinPct: num(c.bateria_min_pct) ?? REGRAS_PADRAO.bateriaMinPct,
  criticoAbreChamado: c.critico_abre_chamado !== false,
});

const deDispositivo = (r: Linha): DispositivoMonitor => ({
  id: String(r.id),
  nodeId: String(r.node_id),
  nome: String(r.nome || r.hostname || r.node_id),
  hostname: txt(r.hostname),
  grupo: txt(r.grupo),
  ativoId: txt(r.ativo_id),
  localId: txt(r.local_id),
  vigilancia: (txt(r.vigilancia) as Vigilancia) || 'pessoal',
  vigilanciaManual: r.vigilancia_manual === true,
  so: txt(r.so),
  ip: txt(r.ip),
  cpu: txt(r.cpu),
  ramGb: num(r.ram_gb),
  discoPct: num(r.disco_pct),
  ramPct: num(r.ram_pct),
  cpuPct: num(r.cpu_pct),
  usoLidoEm: txt(r.uso_lido_em),
  antivirusOk: typeof r.antivirus_ok === 'boolean' ? r.antivirus_ok : undefined,
  ultimaAtualizacaoWindows: txt(r.ultima_atualizacao_windows),
  online: typeof r.online === 'boolean' ? r.online : null,
  ultimoContato: txt(r.ultimo_contato),
  offlineDesde: txt(r.offline_desde),
  ultimoEvento: txt(r.ultimo_evento),
  empresaId: txt(r.empresa_id),
  fabricante: txt(r.fabricante),
  modelo: txt(r.modelo),
  serie: txt(r.serie),
  mac: txt(r.mac),
  bateria: typeof r.bateria === 'boolean' ? r.bateria : undefined,
  discoGb: num(r.disco_gb),
  ativoTag: txt(r.ativo_tag),
  ativoNome: txt(r.ativo_nome),
  pessoa: txt(r.pessoa),
  setor: txt(r.setor),
  localNome: txt(r.local_nome),
  responsavelAusente: r.responsavel_ausente === true,
  // Ausente antes da migration do arquivar: undefined = ativo (front tolerante sem o SQL)
  arquivadoEm: txt(r.arquivado_em),
});

const deAlerta = (r: Linha): AlertaMonitor => ({
  id: String(r.id),
  empresaId: txt(r.empresa_id),
  localNome: txt(r.local_nome),
  dispositivoId: txt(r.dispositivo_id),
  localId: txt(r.local_id),
  tipo: r.tipo as AlertaMonitor['tipo'],
  gravidade: r.gravidade as AlertaMonitor['gravidade'],
  status: r.status as AlertaMonitor['status'],
  titulo: String(r.titulo),
  detalhe: txt(r.detalhe),
  ocorrencias: Number(r.ocorrencias || 1),
  abertoEm: String(r.aberto_em),
  fechadoEm: txt(r.fechado_em),
  chamadoId: txt(r.chamado_id),
});

const deEvento = (r: Linha): EventoMonitor => ({
  id: String(r.id),
  empresaId: txt(r.empresa_id),
  dispositivoId: txt(r.dispositivo_id),
  localId: txt(r.local_id),
  tipo: String(r.tipo),
  detalhe: txt(r.detalhe),
  ignorado: r.ignorado === true,
  em: String(r.em),
});

const deSilencio = (r: Linha): SilencioMonitor => ({
  id: String(r.id),
  empresaId: txt(r.empresa_id),
  dispositivoId: txt(r.dispositivo_id),
  localId: txt(r.local_id),
  ate: String(r.ate),
  motivo: txt(r.motivo),
});

/** Resumo do monitoramento ampliado por máquina (monitor_ampliado); some em silêncio se a migration ainda não rodou */
async function lerAmpliado(): Promise<{ bateriaMinPct?: number; porId: Map<string, Partial<DispositivoMonitor>> } | null> {
  try {
    const a = await rpc<Linha>('monitor_ampliado');
    const porId = new Map<string, Partial<DispositivoMonitor>>();
    for (const r of lista(a.dispositivos)) {
      const v = (r.usuario_vinculo as Linha | null) || null;
      porId.set(String(r.id), {
        tipoEquipamento: txt(r.tipo_equipamento) as TipoEquipamentoMonitor | undefined,
        ligadoDesde: txt(r.ligado_desde),
        bitlockerEstado: txt(r.bitlocker_estado) as EstadoBitlocker | undefined,
        atualizacoesPendentes: num(r.atualizacoes_pendentes),
        bateriaSaudePct: num(r.bateria_saude_pct),
        bateriaCargaPct: num(r.bateria_carga_pct),
        usuarioAtual: txt(r.usuario_atual),
        usuarioTipo: txt(r.usuario_tipo) as TipoConta | undefined,
        usuarioVinculo: txt(v?.vinculo) as VinculoUsuario | undefined,
        usuarioColaborador: txt(v?.colaborador_nome),
        ampliadoEm: txt(r.ampliado_em),
      });
    }
    return { bateriaMinPct: num((a.config as Linha | undefined)?.bateria_min_pct), porId };
  } catch {
    return null;
  }
}

/** Ficha completa de uma máquina (abas Hardware, Segurança, Usuários, Programas, Atualizações, Bateria) */
export async function lerFichaDb(dispositivoId: string): Promise<FichaMaquina> {
  const f = await rpc<Linha>('monitor_ficha', { p_dispositivo: dispositivoId });
  const hw = (f.hardware as Linha) || {};
  const seg = (f.seguranca as Linha) || {};
  const av = (seg.antivirus as Linha) || null;
  const atu = (f.atualizacoes as Linha) || {};
  const bat = (f.bateria as Linha) || {};
  const textos = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : []);
  return {
    id: String(f.id),
    ampliadoEm: txt(f.ampliado_em),
    tipoEquipamento: txt(f.tipo_equipamento) as TipoEquipamentoMonitor | undefined,
    ligadoDesde: txt(f.ligado_desde),
    hardware: {
      soVersao: txt(hw.so_versao),
      arquitetura: txt(hw.arquitetura),
      ultimoBoot: txt(hw.ultimo_boot),
      fuso: txt(hw.fuso),
      tipo: txt(hw.tipo) as TipoEquipamentoMonitor | undefined,
      placaMae: txt(hw.placa_mae),
      bios: txt(hw.bios),
      biosData: txt(hw.bios_data),
      video: textos(hw.video),
      monitores: textos(hw.monitores),
      agenteVersao: txt(hw.agente_versao),
      particoes: lista(hw.particoes).map((p) => ({
        unidade: String(p.unidade || ''),
        rotulo: txt(p.rotulo),
        totalGb: Number(p.total_gb || 0),
        usadoGb: Number(p.usado_gb || 0),
        sistemaArquivos: txt(p.sistema_arquivos),
      })),
    },
    bitlocker: lista(seg.bitlocker).map((b) => ({ unidade: String(b.unidade || ''), estado: b.estado as EstadoBitlocker, pct: num(b.pct) })),
    bitlockerEstado: txt(f.bitlocker_estado) as EstadoBitlocker | undefined,
    antivirus: av
      ? { nome: txt(av.nome), ativo: typeof av.ativo === 'boolean' ? av.ativo : undefined, atualizado: typeof av.atualizado === 'boolean' ? av.atualizado : undefined }
      : typeof f.antivirus_ok === 'boolean'
        ? { ativo: f.antivirus_ok }
        : undefined,
    atualizacoes: { pendentes: num(atu.pendentes), ultimaInstalada: txt(atu.ultima_instalada) || txt(f.ultima_atualizacao_windows) },
    bateria: { cargaPct: num(bat.carga_pct) ?? num(f.bateria_carga_pct), saudePct: num(bat.saude_pct) ?? num(f.bateria_saude_pct) },
    usuarios: lista(f.usuarios).map((u) => {
      const v = (u.vinculo as Linha | null) || null;
      return {
        conta: String(u.conta),
        atual: u.atual === true,
        em: txt(u.em),
        tipo: txt(u.tipo) as TipoConta | undefined,
        vinculo: txt(v?.vinculo) as VinculoUsuario | undefined,
        colaboradorNome: txt(v?.colaborador_nome),
      };
    }),
    programas: lista(f.programas).map((p) => ({ nome: String(p.nome), versao: txt(p.versao), editor: txt(p.editor), instaladoEm: txt(p.instalado_em) })),
  };
}

/**
 * Retrato da tela: monitor_painel_conta (na principal, a conta inteira). Se o banco ainda não tem
 * a função (migration 20270112 não rodada), cai no monitor_painel só da empresa ativa.
 */
export async function lerPainelMonitorDb(): Promise<PainelMonitor> {
  let p: Linha;
  try {
    p = await rpc<Linha>('monitor_painel_conta');
  } catch (e) {
    if (!(e instanceof DbError) || !/PGRST202|42883/.test(String(e.code))) throw e;
    p = await rpc<Linha>('monitor_painel');
  }
  const amp = await lerAmpliado();
  return {
    empresaAtual: txt(p.empresa_atual),
    principal: p.principal === true,
    empresas: lista(p.empresas).map((e) => ({ id: String(e.id), nome: String(e.nome || ''), meshUrl: txt(e.mesh_url), temChave: e.tem_chave === true })),
    config: { ...deConfig((p.config as Linha) || {}), ...(amp?.bateriaMinPct != null ? { bateriaMinPct: amp.bateriaMinPct } : {}) },
    dispositivos: lista(p.dispositivos).map((r) => {
      const d = deDispositivo(r);
      return amp?.porId.has(d.id) ? { ...d, ...amp.porId.get(d.id) } : d;
    }),
    alertas: lista(p.alertas).map(deAlerta),
    eventos: lista(p.eventos).map(deEvento),
    silencios: lista(p.silencios).map(deSilencio),
    ignoradosHoje: Number(p.ignorados_hoje || 0),
  };
}

export async function salvarConfigMonitorDb(meshUrl: string, r: RegrasMonitor, agenteLink = ''): Promise<void> {
  await rpc('monitor_salvar_config', {
    p: {
      mesh_url: meshUrl.trim(),
      agente_link: agenteLink.trim(),
      tol_sempre_min: r.tolSempreMin,
      tol_expediente_min: r.tolExpedienteMin,
      expediente_inicio: r.expedienteInicio,
      expediente_fim: r.expedienteFim,
      expediente_dias: r.expedienteDias,
      sem_contato_dias: r.semContatoDias,
      queda_pct: r.quedaPct,
      instavel_quedas: r.instavelQuedas,
      instavel_janela_min: r.instavelJanelaMin,
      disco_abre_pct: r.discoAbrePct,
      disco_fecha_pct: r.discoFechaPct,
      mem_abre_pct: r.memAbrePct,
      mem_fecha_pct: r.memFechaPct,
      mem_leituras_seguidas: r.memLeiturasSeguidas,
      leituras_seguidas: r.leiturasSeguidas,
      windows_dias: r.windowsDias,
      bateria_min_pct: r.bateriaMinPct,
      critico_abre_chamado: r.criticoAbreChamado,
    },
  });
}

export const gerarChaveMonitorDb = () => rpc<string>('monitor_gerar_chave');
export const vincularDispositivoDb = (dispositivoId: string, ativoId: string | null) =>
  rpc<void>('monitor_vincular', { p_dispositivo: dispositivoId, p_ativo: ativoId });
/** "Nome repetido": a ficha sai da máquina gêmea (calculada no banco) e entra nesta, de uma vez (ti_admin) */
export const passarFichaDb = (dispositivoId: string) => rpc<void>('monitor_passar_ficha', { p_dispositivo: dispositivoId });
/** "Criar equipamento com esses dados": liga a ficha recém-criada ao dispositivo (ti_admin e ti_suporte) */
export const vincularFichaNovaDb = (dispositivoId: string, ativoId: string) =>
  rpc<void>('monitor_vincular_ficha_nova', { p_dispositivo: dispositivoId, p_ativo: ativoId });
export const trocarVigilanciaDb = (dispositivoId: string, vigilancia: Vigilancia | null) =>
  rpc<void>('monitor_trocar_vigilancia', { p_dispositivo: dispositivoId, p_vigilancia: vigilancia });
export const silenciarDb = (alvo: { alertaId?: string; dispositivoId?: string; localId?: string }, ate: Date, motivo: string) =>
  rpc<string>('monitor_silenciar', {
    p_alerta: alvo.alertaId || null,
    p_dispositivo: alvo.dispositivoId || null,
    p_local: alvo.localId || null,
    p_ate: ate.toISOString(),
    p_motivo: motivo,
  });
export const removerSilencioDb = (id: string) => rpc<void>('monitor_remover_silencio', { p_silencio: id });
export const virarChamadoDb = (alertaId: string) => rpc<string>('monitor_virar_chamado', { p_alerta: alertaId });
export const fecharAlertaDb = (alertaId: string) => rpc<void>('monitor_fechar_alerta', { p_alerta: alertaId });

/** Arquiva (ou desarquiva) registro órfão/sem ficha: sai de lista, contadores e alertas; histórico fica */
export const arquivarDispositivoDb = (dispositivoId: string, arquivar: boolean) =>
  rpc<void>('monitor_arquivar_dispositivo', { p_dispositivo: dispositivoId, p_arquivar: arquivar });
