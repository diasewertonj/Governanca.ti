import { describe, expect, it } from 'vitest';
import {
  REGRAS_PADRAO,
  usoAtual,
  ateDoSilencio,
  capacidadeDisco,
  corBarraUso,
  daEmpresa,
  dadosDaMaquina,
  descricaoVigilancia,
  equipamentoDoDispositivo,
  fabricanteLimpo,
  linkMesh,
  numerosMonitoramento,
  numerosPainel,
  ordenarAlertas,
  ordenarMaquinas,
  porLocal,
  processadorLimpo,
  tipoSugerido,
  tempoRelativo,
  textoExpediente,
  vigilanciaSugerida,
  type AlertaMonitor,
} from './monitoramento.ts';
import { GERENCIADA_DEMO, montarDemoMonitor } from '../data/demoMonitoramento.ts';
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
    // Infraestrutura: TV/impressora seguem expediente pelo tipo; câmera/DVR ficam sempre ligados
    expect(vigilanciaSugerida({ categoria: 'rede', nome: 'TV da recepção', usoGeral: true, customFields: { tipoEquipamento: 'TV' } })).toBe('expediente');
    expect(vigilanciaSugerida({ categoria: 'rede', nome: 'Multifuncional', usoGeral: true, customFields: { tipoEquipamento: 'Multifuncional' } })).toBe('expediente');
    expect(vigilanciaSugerida({ categoria: 'rede', nome: 'Câmera portaria', usoGeral: true, customFields: { tipoEquipamento: 'Câmera IP' } })).toBe('sempre_ligado');
    expect(vigilanciaSugerida({ categoria: 'rede', nome: 'DVR', usoGeral: true, customFields: { tipoEquipamento: 'DVR/NVR' } })).toBe('sempre_ligado');
    expect(vigilanciaSugerida({ categoria: 'hardware', nome: 'PC da recepção', usoGeral: true, customFields: { tipoEquipamento: 'Desktop' } })).toBe('expediente');
    expect(vigilanciaSugerida({ categoria: 'hardware', nome: 'Notebook', customFields: { tipoEquipamento: 'Notebook' } })).toBe('pessoal');
    expect(vigilanciaSugerida(undefined)).toBe('pessoal');
  });
});

describe('links do MeshCentral', () => {
  it('abre o dispositivo no modo pedido, sem os menus', () => {
    expect(linkMesh('https://mesh.exemplo.com.br/', 'node//AbC$d@1', 'desktop')).toBe('https://mesh.exemplo.com.br/?gotonode=AbC$d@1&viewmode=11&hide=31');
    expect(linkMesh('https://mesh.exemplo.com.br', 'node//x', 'terminal')).toContain('viewmode=12');
    expect(linkMesh('https://mesh.exemplo.com.br', 'node//x', 'desktop', 'https://app.exemplo.com.br/x?a=1')).toContain('&nexus=https%3A%2F%2Fapp.exemplo.com.br%2Fx%3Fa%3D1');
    expect(linkMesh('https://mesh.exemplo.com.br', 'node//x', 'desktop', 'javascript:alert(1)')).not.toContain('nexus=');
    expect(linkMesh('https://mesh.exemplo.com.br', 'node//x', 'arquivos')).toContain('viewmode=13');
    // dados do Nexus vão no fragmento (#nx=), que não chega ao servidor
    const url = linkMesh('https://mesh.exemplo.com.br', 'node//x', 'desktop', undefined, { nome: 'NB-0142', pessoa: 'Ana Souza', setor: '' })!;
    const frag = url.split('#nx=')[1];
    expect(JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(frag)))))).toEqual({ nome: 'NB-0142', pessoa: 'Ana Souza' });
    expect(linkMesh('https://mesh.exemplo.com.br', 'node//x', 'desktop', undefined, {})).not.toContain('#nx=');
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
    // Só os da empresa ativa: os da gerenciada vêm do banco com tag e nome da ficha
    for (const d of daEmpresa(p).dispositivos) if (d.ativoId) expect(ids.has(d.ativoId), d.ativoId).toBe(true);
    expect(p.dispositivos.some((d) => !d.ativoId)).toBe(true);
  });
  it('máquinas novas: uma com dados completos e uma parcial; a gerenciada aparece só na visão da conta', () => {
    const semFicha = p.dispositivos.filter((d) => !d.ativoId).map(dadosDaMaquina);
    expect(semFicha.some((x) => x.completos)).toBe(true);
    expect(semFicha.some((x) => !x.completos)).toBe(true);
    expect(p.dispositivos.some((d) => d.empresaId === GERENCIADA_DEMO)).toBe(true);
    expect(daEmpresa(p).dispositivos.some((d) => d.empresaId === GERENCIADA_DEMO)).toBe(false);
  });
});

describe('menu Monitoramento', () => {
  const base = { id: 'd', nodeId: 'node//d', nome: 'PC-01', vigilancia: 'pessoal' as const, vigilanciaManual: false, online: true };
  it('tipo sugerido: servidor, notebook (bateria ou modelo) ou desktop', () => {
    expect(tipoSugerido({ ...base, so: 'Windows Server 2022' })).toBe('Servidor');
    expect(tipoSugerido({ ...base, so: 'Debian GNU/Linux 12 (bookworm)' })).toBe('Servidor');
    expect(tipoSugerido({ ...base, so: 'Windows 11 Pro', bateria: true })).toBe('Notebook');
    expect(tipoSugerido({ ...base, so: 'Windows 11 Pro', modelo: 'ThinkPad E14 Gen 5' })).toBe('Notebook');
    expect(tipoSugerido({ ...base, so: 'Ubuntu 24.04', bateria: true })).toBe('Notebook');
    expect(tipoSugerido({ ...base, so: 'Windows 11 Pro', modelo: 'OptiPlex 7010' })).toBe('Desktop');
  });
  it('cadastro já preenchido com os dados do agente', () => {
    const a = equipamentoDoDispositivo({
      ...base,
      hostname: 'PC-COMPRAS-02',
      fabricante: 'LENOVO',
      modelo: 'ThinkCentre M70q Gen 4',
      serie: 'MJ0KX2PL',
      so: 'Windows 11 Pro',
      cpu: '13th Gen Intel(R) Core(TM) i5-13500T',
      ramGb: 15.7,
      discoGb: 476.9,
      mac: '8C:16:45:3A:9B:02',
      ip: '10.0.1.52',
    });
    expect(a).toMatchObject({ categoria: 'hardware', marca: 'Lenovo', modelo: 'ThinkCentre M70q Gen 4', serialNumber: 'MJ0KX2PL', sistemaOperacional: 'Windows 11 Pro' });
    expect(a.customFields).toMatchObject({
      tipoEquipamento: 'Desktop',
      nomeMaquina: 'PC-COMPRAS-02',
      processador: 'Intel Core i5-13500T',
      memoriaRam: '16',
      armazenamento: '512 GB',
      macAddress: '8C:16:45:3A:9B:02',
    });
    expect(a.observacoes).toContain('10.0.1.52');
  });
  it('fabricante, processador e disco legíveis', () => {
    expect(fabricanteLimpo('Dell Inc.')).toBe('Dell');
    expect(fabricanteLimpo('Hewlett-Packard')).toBe('HP');
    expect(fabricanteLimpo('ASUSTeK COMPUTER INC.')).toBe('Asus');
    expect(processadorLimpo('Intel(R) Xeon(R) CPU E-2314 @ 2.80GHz')).toBe('Intel Xeon E-2314');
    expect(capacidadeDisco(931.5)).toBe('1 TB');
    expect(capacidadeDisco(238.5)).toBe('256 GB');
    expect(capacidadeDisco(undefined)).toBeUndefined();
  });
  it('números do topo: sem contato com quem está de férias, sem ficha; lista com online primeiro', () => {
    const agora = Date.parse('2026-12-14T15:00:00Z');
    const p = montarDemoMonitor(agora);
    const n = numerosMonitoramento(p, agora);
    expect(n.total).toBe(p.dispositivos.length);
    expect(n.semFicha).toBe(3);
    expect(n.semContato).toBeGreaterThanOrEqual(1);
    expect(n.semContatoIgnorados).toBe(1);
    const lista = ordenarMaquinas(p.dispositivos);
    expect(lista.findIndex((d) => !d.online)).toBeGreaterThan(lista.filter((d) => d.online).length - 1);
    const recepcao = porLocal(p).find((l) => l.nome === 'Recepção');
    expect(recepcao).toMatchObject({ offline: 3, queda: true });
    expect(porLocal(p)[0].nome).toBe('Recepção');
  });
});

describe('uso de memória e CPU', () => {
  const agora = Date.parse('2026-12-15T12:00:00Z');
  const lido = (minAtras: number) => new Date(agora - minAtras * 60000).toISOString();

  it('só vale leitura recente de máquina que não está offline', () => {
    expect(usoAtual({ ramPct: 70, cpuPct: 20, usoLidoEm: lido(5), online: true }, agora)).toEqual({ ramPct: 70, cpuPct: 20 });
    expect(usoAtual({ ramPct: 70, usoLidoEm: lido(31), online: true }, agora)).toBeNull();
    expect(usoAtual({ ramPct: 70, usoLidoEm: lido(1), online: false }, agora)).toBeNull();
    expect(usoAtual({ online: true }, agora)).toBeNull();
  });

  it('a cor da barra segue os limites da configuração', () => {
    expect(corBarraUso(95, 90, 80)).toBe('bg-red-500');
    expect(corBarraUso(85, 90, 80)).toBe('bg-amber-500');
    expect(corBarraUso(50, 90, 80)).toBe('bg-emerald-500');
    expect(REGRAS_PADRAO.memAbrePct).toBeGreaterThan(REGRAS_PADRAO.memFechaPct);
  });
});

describe('registro órfão arquivado (decisão 10)', () => {
  const agora = Date.parse('2026-12-18T12:00:00Z');
  const disp = (id: string, extra: Partial<import('./monitoramento.ts').DispositivoMonitor> = {}) => ({
    id,
    nodeId: `node//${id}`,
    nome: id,
    vigilancia: 'pessoal' as const,
    vigilanciaManual: false,
    online: true,
    ...extra,
  });
  // Mesma máquina 2×: a viva com ficha e a órfã offline sem ficha, arquivada
  const viva = disp('viva', { ativoId: 'a1' });
  const orfa = disp('orfa', { online: false, ultimoContato: '2026-11-01T12:00:00Z', arquivadoEm: '2026-12-18T11:00:00Z' });
  const alertas = [
    { ...alerta('sem-ficha-orfa', 'info', '2026-12-01T12:00:00Z'), tipo: 'sem_ficha' as const, dispositivoId: 'orfa' },
    { ...alerta('offline-orfa', 'atencao', '2026-12-01T12:00:00Z'), dispositivoId: 'orfa' },
    { ...alerta('disco-viva', 'atencao', '2026-12-17T12:00:00Z'), tipo: 'disco' as const, dispositivoId: 'viva' },
  ];

  it('contadores só contam máquinas ativas (online/total, sem ficha, sem contato, por local)', async () => {
    const { alertasAbertos, alertasVisiveis, dispositivosArquivados, dispositivosAtivos, podeArquivar, soCurto } = await import('./monitoramento.ts');
    const p = { dispositivos: [viva, orfa], alertas, config: { ...REGRAS_PADRAO, temChave: true }, ignoradosHoje: 0 };
    expect(dispositivosAtivos(p.dispositivos).map((d) => d.id)).toEqual(['viva']);
    expect(dispositivosArquivados(p.dispositivos).map((d) => d.id)).toEqual(['orfa']);
    const n = numerosMonitoramento(p, agora);
    expect(n).toMatchObject({ online: 1, total: 1, semFicha: 0, semContato: 0, arquivados: 1, abertos: 1 });
    expect(numerosPainel(p)).toMatchObject({ online: 1, total: 1, abertos: 1 });
    expect(porLocal(p)).toEqual([{ nome: 'Sem local', empresaId: undefined, online: 1, offline: 0, queda: false }]);
    // Alerta de arquivado não aparece nem conta; sem a lista de dispositivos, a conta antiga se mantém
    expect(alertasVisiveis(alertas, p.dispositivos).map((a) => a.id)).toEqual(['disco-viva']);
    expect(alertasAbertos(alertas, p.dispositivos).map((a) => a.id)).toEqual(['disco-viva']);
    expect(alertasAbertos(alertas)).toHaveLength(2);
    // Só órfão sem ficha e ainda não arquivado pode ser arquivado
    expect(podeArquivar(disp('x'))).toBe(true);
    expect(podeArquivar(viva)).toBe(false);
    expect(podeArquivar(orfa)).toBe(false);
    expect(soCurto('Microsoft Windows 11 Pro')).toBe('Windows 11 Pro');
    expect(soCurto('Windows Server 2022 (64-bit)')).toBe('Windows Server 2022');
    expect(soCurto(undefined)).toBe('');
  });
});
