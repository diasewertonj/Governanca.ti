import { describe, expect, it } from 'vitest';
import {
  REGRAS_PADRAO,
  ateDoSilencio,
  descricaoVigilancia,
  linkMesh,
  numerosPainel,
  ordenarAlertas,
  tempoRelativo,
  textoExpediente,
  vigilanciaSugerida,
  type AlertaMonitor,
} from './monitoramento.ts';
import { montarDemoMonitor } from '../data/demoMonitoramento.ts';
import { INITIAL_ASSETS } from '../data/initialData.ts';

const alerta = (id: string, gravidade: AlertaMonitor['gravidade'], abertoEm: string, status: AlertaMonitor['status'] = 'aberto'): AlertaMonitor => ({
  id,
  tipo: 'offline',
  gravidade,
  status,
  titulo: id,
  ocorrencias: 1,
  abertoEm,
});

describe('vigilância sugerida (igual ao banco)', () => {
  it('rede e servidor ficam sempre ligados', () => {
    expect(vigilanciaSugerida({ categoria: 'rede', nome: 'Switch', customFields: { tipoEquipamento: 'Switch' } })).toBe('sempre_ligado');
    expect(vigilanciaSugerida({ categoria: 'hardware', nome: 'Dell T150', customFields: { tipoEquipamento: 'Servidor' } })).toBe('sempre_ligado');
    expect(vigilanciaSugerida({ categoria: 'hardware', nome: 'NAS do financeiro' })).toBe('sempre_ligado');
  });
  it('impressão, audiovisual e uso geral seguem o expediente; o resto é pessoal', () => {
    expect(vigilanciaSugerida({ categoria: 'impressao', nome: 'HP' })).toBe('expediente');
    expect(vigilanciaSugerida({ categoria: 'hardware', nome: 'PC da recepção', usoGeral: true, customFields: { tipoEquipamento: 'Desktop' } })).toBe('expediente');
    expect(vigilanciaSugerida({ categoria: 'hardware', nome: 'Notebook', customFields: { tipoEquipamento: 'Notebook' } })).toBe('pessoal');
    expect(vigilanciaSugerida(undefined)).toBe('pessoal');
  });
});

describe('links do MeshCentral', () => {
  it('abre o dispositivo no modo pedido, sem os menus', () => {
    expect(linkMesh('https://mesh.exemplo.com.br/', 'node//AbC$d@1', 'desktop')).toBe('https://mesh.exemplo.com.br/?gotonode=AbC$d@1&viewmode=11&hide=31');
    expect(linkMesh('https://mesh.exemplo.com.br', 'node//x', 'terminal')).toContain('viewmode=12');
    expect(linkMesh('https://mesh.exemplo.com.br', 'node//x', 'arquivos')).toContain('viewmode=13');
  });
  it('sem endereço https não monta link', () => {
    expect(linkMesh(undefined, 'node//x', 'desktop')).toBeNull();
    expect(linkMesh('http://inseguro', 'node//x', 'desktop')).toBeNull();
    expect(linkMesh('javascript:alert(1)', 'node//x', 'desktop')).toBeNull();
  });
});

describe('textos e números', () => {
  it('tempo relativo', () => {
    const agora = Date.parse('2026-12-14T12:00:00Z');
    expect(tempoRelativo('2026-12-14T11:59:40Z', agora)).toBe('agora');
    expect(tempoRelativo('2026-12-14T11:46:00Z', agora)).toBe('há 14 min');
    expect(tempoRelativo('2026-12-14T09:00:00Z', agora)).toBe('há 3 h');
    expect(tempoRelativo('2026-12-13T09:00:00Z', agora)).toBe('há 1 dia');
    expect(tempoRelativo(undefined, agora)).toBe('—');
  });
  it('expediente e vigilância', () => {
    expect(textoExpediente(REGRAS_PADRAO)).toBe('seg–sex 8h–18h');
    expect(descricaoVigilancia('sempre_ligado', REGRAS_PADRAO)).toContain('10 min');
    expect(descricaoVigilancia('pessoal', REGRAS_PADRAO)).toContain('15 dias');
  });
  it('fila: crítico primeiro, depois o mais recente', () => {
    const l = ordenarAlertas([alerta('a', 'atencao', '2026-12-14T10:00Z'), alerta('b', 'critico', '2026-12-14T08:00Z'), alerta('c', 'atencao', '2026-12-14T11:00Z')]);
    expect(l.map((x) => x.id)).toEqual(['b', 'c', 'a']);
  });
  it('silêncio: 1 dia, 7 dias ou até o fim da data (data passada não vale)', () => {
    const agora = new Date('2026-12-14T12:00:00');
    expect(ateDoSilencio('1d', undefined, agora)?.getTime()).toBe(agora.getTime() + 86400000);
    expect(ateDoSilencio('7d', undefined, agora)?.getTime()).toBe(agora.getTime() + 7 * 86400000);
    expect(ateDoSilencio('data', '2026-12-20', agora)?.getDate()).toBe(20);
    expect(ateDoSilencio('data', '2026-12-01', agora)).toBeNull();
  });
});

describe('demonstração', () => {
  const p = montarDemoMonitor(Date.parse('2026-12-14T15:00:00Z'));
  it('tem servidor crítico, queda geral, disco cheio, silenciado e reinícios ignorados', () => {
    const n = numerosPainel(p);
    expect(n.total).toBe(p.dispositivos.length);
    expect(n.online).toBeGreaterThan(0);
    expect(n.criticos).toBe(1);
    expect(p.alertas.some((a) => a.tipo === 'queda_geral' && a.status === 'aberto')).toBe(true);
    expect(p.alertas.some((a) => a.tipo === 'disco')).toBe(true);
    expect(p.alertas.some((a) => a.status === 'silenciado')).toBe(true);
    expect(p.eventos.filter((e) => e.tipo === 'reinicio_ignorado').length).toBeGreaterThan(0);
  });
  it('cada dispositivo vinculado aponta para um equipamento de exemplo que existe', () => {
    const ids = new Set(INITIAL_ASSETS.map((a) => a.id));
    for (const d of p.dispositivos) if (d.ativoId) expect(ids.has(d.ativoId), d.ativoId).toBe(true);
    expect(p.dispositivos.some((d) => !d.ativoId)).toBe(true);
  });
});
