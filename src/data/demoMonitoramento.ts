/**
 * 14/12 · Monitoramento na demonstração (sem banco): parque pequeno e coerente com os
 * equipamentos de exemplo. Servidor de arquivos crítico, queda geral na recepção, disco
 * cheio num desktop, switch em manutenção (silenciado), reinícios ignorados e um sem ficha.
 * Horários relativos ao momento em que a página abre.
 */
import { REGRAS_PADRAO, type AlertaMonitor, type DispositivoMonitor, type FichaMaquina, type PainelMonitor } from '../utils/monitoramento.ts';

/** Na demonstração a empresa ativa é a principal de uma conta com uma gerenciada */
export const EMPRESA_DEMO = 'emp-demo';
export const GERENCIADA_DEMO = 'emp-demo-clinica';

export function montarDemoMonitor(agora: number = Date.now()): PainelMonitor {
  const ha = (min: number) => new Date(agora - min * 60000).toISOString();
  const no = (h: number) => new Date(agora + h * 3600000).toISOString();
  const base = { grupo: 'Matriz', vigilanciaManual: false, empresaId: EMPRESA_DEMO };
  const clinica = { grupo: 'Clínica', vigilanciaManual: false, empresaId: GERENCIADA_DEMO };
  const montado: PainelMonitor = {
    empresaAtual: EMPRESA_DEMO,
    principal: true,
    empresas: [
      { id: EMPRESA_DEMO, nome: 'Matriz', meshUrl: 'https://mesh.exemplo.com.br', temChave: true },
      { id: GERENCIADA_DEMO, nome: 'Clínica Bem-Estar', meshUrl: 'https://mesh.exemplo.com.br', temChave: true },
    ],
    config: { ...REGRAS_PADRAO, meshUrl: 'https://mesh.exemplo.com.br', agenteLink: 'https://exemplo.test/mesh/agente-instalador', temChave: true, chavePrefixo: 'nxm_3f9a2c', chaveGeradaEm: ha(60 * 24 * 12), ultimoRecebimento: ha(1) },
    dispositivos: [
      { ...base, id: 'md-srv', nodeId: 'node//demoSrvArquivos', nome: 'SRV-ARQUIVOS', hostname: 'SRV-ARQUIVOS', ativoId: 'ug-10', vigilancia: 'sempre_ligado', so: 'Windows Server 2022', ip: '10.0.0.10', cpu: 'Intel Xeon E-2314', ramGb: 32, discoPct: 64, antivirusOk: true, online: false, offlineDesde: ha(14), ultimoContato: ha(14), ultimoEvento: 'desligou' },
      { ...base, id: 'md-rt', nodeId: 'node//demoRoteador', nome: 'RT-MIKROTIK', ativoId: 'ug-5', vigilancia: 'sempre_ligado', so: 'RouterOS 7.16', ip: '10.0.0.1', online: true, ultimoContato: ha(1) },
      { ...base, id: 'md-ap', nodeId: 'node//demoAp2andar', nome: 'AP-2ANDAR', ativoId: 'ug-8', vigilancia: 'sempre_ligado', so: 'UniFi OS', ip: '10.0.0.20', online: true, ultimoContato: ha(1) },
      { ...base, id: 'md-sw', nodeId: 'node//demoSwitch24', nome: 'SW-CPD-24P', ativoId: 'ug-4', vigilancia: 'sempre_ligado', so: 'UniFi Switch 7.1', ip: '10.0.0.2', online: false, offlineDesde: ha(180), ultimoContato: ha(180), ultimoEvento: 'desligou' },
      { ...base, id: 'md-imp', nodeId: 'node//demoImpressora', nome: 'IMP-RECEPCAO', ativoId: 'ug-6', localId: 'loc-recepcao', localNome: 'Recepção', vigilancia: 'expediente', ip: '10.0.0.50', online: false, offlineDesde: ha(7), ultimoContato: ha(7), ultimoEvento: 'desligou' },
      { ...base, id: 'md-rec', nodeId: 'node//demoPcRecepcao', nome: 'PC-RECEPCAO', ativoId: 'ug-11', localId: 'loc-recepcao', localNome: 'Recepção', vigilancia: 'expediente', so: 'Windows 11 Pro', ip: '10.0.1.30', cpu: 'Intel Core i3-12100T', ramGb: 8, discoPct: 48, antivirusOk: true, online: false, offlineDesde: ha(6), ultimoContato: ha(6), ultimoEvento: 'desligou' },
      { ...base, id: 'md-tot', nodeId: 'node//demoTotem', nome: 'TOTEM-01', ativoId: 'ug-12', localId: 'loc-recepcao', localNome: 'Recepção', vigilancia: 'expediente', so: 'Windows 10 IoT', ip: '10.0.1.31', cpu: 'Intel Celeron J4125', ramGb: 4, discoPct: 37, antivirusOk: true, online: false, offlineDesde: ha(6), ultimoContato: ha(6), ultimoEvento: 'desligou' },
      { ...base, id: 'md-opt', ramPct: 94, cpuPct: 38, usoLidoEm: ha(1), nodeId: 'node//demoOptiplex38', nome: 'PAT-1138', ativoId: 'ast-38', vigilancia: 'pessoal', so: 'Windows 11 Pro 23H2', ip: '10.0.1.88', cpu: 'Intel Core i5-13500T', ramGb: 16, discoPct: 93, antivirusOk: true, ultimaAtualizacaoWindows: ha(60 * 24 * 80).slice(0, 10), online: true, ultimoContato: ha(1) },
      { ...base, id: 'md-opt2', ramPct: 62, cpuPct: 18, usoLidoEm: ha(2), nodeId: 'node//demoOptiplex41', nome: 'PAT-1141', ativoId: 'ast-41', vigilancia: 'pessoal', so: 'Windows 11 Pro 23H2', ip: '10.0.1.91', cpu: 'Intel Core i5-13500T', ramGb: 16, discoPct: 41, antivirusOk: true, online: true, ultimoContato: ha(2) },
      { ...base, id: 'md-nb1', nodeId: 'node//demoNotebook1042', nome: 'PAT-1042', ativoId: 'ast-1', vigilancia: 'pessoal', so: 'Windows 11 Pro 23H2', ip: '10.0.1.42', cpu: 'Intel Core i7-1365U', ramGb: 16, discoPct: 71, antivirusOk: true, ultimaAtualizacaoWindows: ha(60 * 24 * 6).slice(0, 10), online: true, ultimoContato: ha(2), ultimoEvento: 'ligou' },
      { ...base, id: 'md-nb2', nodeId: 'node//demoNotebook1050', nome: 'PAT-1050', ativoId: 'ast-4', vigilancia: 'pessoal', so: 'macOS 14 Sonoma', ip: '192.168.0.14', ramGb: 16, discoPct: 55, online: false, offlineDesde: ha(60 * 26), ultimoContato: ha(60 * 26), ultimoEvento: 'desligou' },
      { ...base, id: 'md-nb3', nodeId: 'node//demoNotebook1115', nome: 'PAT-1115', ativoId: 'ast-15', vigilancia: 'pessoal', so: 'Windows 11 Pro', ip: '10.0.1.55', ramGb: 16, discoPct: 62, antivirusOk: true, online: true, ultimoContato: ha(3) },
      { ...base, id: 'md-vis', nodeId: 'node//demoVisitante', nome: 'NOTE-VISITANTE', hostname: 'NOTE-VISITANTE', vigilancia: 'pessoal', so: 'Windows 10 Home', ip: '10.0.9.12', cpu: 'Intel(R) Core(TM) i5-8250U CPU @ 1.60GHz', ramGb: 8, bateria: true, online: true, ultimoContato: ha(4) },
      // Máquinas novas (sem ficha): uma com todos os dados, outra parcial
      { ...base, id: 'md-novo', nodeId: 'node//demoNovo', nome: 'PC-COMPRAS-02', hostname: 'PC-COMPRAS-02', vigilancia: 'pessoal', so: 'Windows 11 Pro 23H2', ip: '10.0.1.52', cpu: '13th Gen Intel(R) Core(TM) i5-13500T', ramGb: 16, discoPct: 22, discoGb: 476.9, antivirusOk: true, fabricante: 'LENOVO', modelo: 'ThinkCentre M70q Gen 4', serie: 'MJ0KX2PL', mac: '8C:16:45:3A:9B:02', bateria: false, online: true, ultimoContato: ha(1), ultimoEvento: 'ligou' },
      { ...base, id: 'md-sala', ramPct: 91, cpuPct: 77, usoLidoEm: ha(1), nodeId: 'node//demoSala', nome: 'PC-SALA-REUNIAO', hostname: 'PC-SALA-REUNIAO', vigilancia: 'pessoal', so: 'Windows 11 Pro', ip: '10.0.1.77', cpu: 'AMD Ryzen 5 5600G with Radeon Graphics', ramGb: 8, discoGb: 238.5, discoPct: 31, online: true, ultimoContato: ha(2) },
      // Empresa gerenciada (a principal vê as máquinas de todas as empresas da conta)
      { ...clinica, id: 'md-cli1', nodeId: 'node//demoCliRecepcao', nome: 'CLI-RECEPCAO', hostname: 'CLI-RECEPCAO', ativoId: 'cli-ast-1', ativoTag: '#CLI-001', ativoNome: 'Desktop Dell OptiPlex 3000', localNome: 'Recepção da clínica', setor: 'Atendimento', vigilancia: 'expediente', so: 'Windows 11 Pro', ip: '192.168.10.20', cpu: 'Intel Core i3-12100', ramGb: 8, discoPct: 58, antivirusOk: true, online: true, ultimoContato: ha(1) },
      { ...clinica, id: 'md-cli2', nodeId: 'node//demoCliNb', nome: 'CLI-NB-02', hostname: 'CLI-NB-02', ativoId: 'cli-ast-2', ativoTag: '#CLI-002', ativoNome: 'Notebook Lenovo ThinkPad E14', pessoa: 'Dra. Paula Reis', setor: 'Consultórios', vigilancia: 'pessoal', so: 'Windows 11 Pro', ip: '192.168.10.31', ramGb: 16, discoPct: 44, antivirusOk: true, online: false, offlineDesde: ha(60 * 24 * 17), ultimoContato: ha(60 * 24 * 17), responsavelAusente: true, ultimoEvento: 'desligou' },
    ],
    alertas: [
      { id: 'ma-srv', dispositivoId: 'md-srv', tipo: 'offline', gravidade: 'critico', status: 'aberto', titulo: '#PAT-2110 · Servidor de arquivos Dell offline', detalhe: 'Sempre ligado · tolerância de 10 min vencida', ocorrencias: 1, abertoEm: ha(4) },
      { id: 'ma-queda', localId: 'loc-recepcao', tipo: 'queda_geral', gravidade: 'atencao', status: 'aberto', titulo: 'Queda geral em Recepção', detalhe: '3 de 3 equipamentos offline', ocorrencias: 1, abertoEm: ha(1) },
      { id: 'ma-disco', dispositivoId: 'md-opt', tipo: 'disco', gravidade: 'atencao', status: 'aberto', titulo: '#PAT-1138 · Desktop Dell OptiPlex 7010 Micro com disco 93%', detalhe: 'Disco com 93% de uso', ocorrencias: 1, abertoEm: ha(120) },
      { id: 'ma-mem', dispositivoId: 'md-opt', tipo: 'memoria', gravidade: 'atencao', status: 'aberto', titulo: '#PAT-1138 · Desktop Dell OptiPlex 7010 Micro com memória em 94%', detalhe: 'Memória com 94% de uso há 4 leituras seguidas', ocorrencias: 1, abertoEm: ha(25) },
      { id: 'ma-bl', dispositivoId: 'md-opt', tipo: 'bitlocker', gravidade: 'atencao', status: 'aberto', titulo: '#PAT-1138 · Desktop Dell OptiPlex 7010 Micro sem BitLocker', detalhe: 'Criptografia de disco (BitLocker) desligada', ocorrencias: 1, abertoEm: ha(300) },
      { id: 'ma-win', dispositivoId: 'md-opt', tipo: 'windows', gravidade: 'atencao', status: 'aberto', titulo: '#PAT-1138 · Desktop Dell OptiPlex 7010 Micro sem atualização do Windows', detalhe: 'Última atualização há 80 dias', ocorrencias: 1, abertoEm: ha(240) },
      { id: 'ma-bat', dispositivoId: 'md-nb1', tipo: 'bateria', gravidade: 'atencao', status: 'aberto', titulo: '#PAT-1042 · Notebook Dell Latitude 7440 com bateria fraca (48%)', detalhe: 'Saúde da bateria em 48% (limite 60%)', ocorrencias: 1, abertoEm: ha(200) },
      { id: 'ma-sw', dispositivoId: 'md-sw', tipo: 'offline', gravidade: 'critico', status: 'silenciado', titulo: '#PAT-2104 · Switch Ubiquiti 24 portas offline', detalhe: 'Em manutenção', ocorrencias: 1, abertoEm: ha(170) },
      { id: 'ma-vis', dispositivoId: 'md-vis', tipo: 'sem_ficha', gravidade: 'info', status: 'aberto', titulo: 'NOTE-VISITANTE sem ficha no Nexus', detalhe: 'Vincule a um equipamento', ocorrencias: 1, abertoEm: ha(60 * 5) },
      { id: 'ma-novo', dispositivoId: 'md-novo', tipo: 'sem_ficha', gravidade: 'info', status: 'aberto', titulo: 'PC-COMPRAS-02 sem ficha no Nexus', detalhe: 'Vincule a um equipamento', ocorrencias: 1, abertoEm: ha(50) },
      { id: 'ma-sala', dispositivoId: 'md-sala', tipo: 'sem_ficha', gravidade: 'info', status: 'aberto', titulo: 'PC-SALA-REUNIAO sem ficha no Nexus', detalhe: 'Vincule a um equipamento', ocorrencias: 1, abertoEm: ha(90) },
    ].map((a) => ({ ...a, empresaId: EMPRESA_DEMO, localNome: a.localId === 'loc-recepcao' ? 'Recepção' : undefined }) as AlertaMonitor),
    eventos: [
      { id: 'me-1', dispositivoId: 'md-srv', tipo: 'desligou', ignorado: false, em: ha(14) },
      { id: 'me-2', dispositivoId: 'md-srv', tipo: 'alerta_aberto', detalhe: 'Offline há 10 min · crítico', ignorado: false, em: ha(4) },
      { id: 'me-3', localId: 'loc-recepcao', tipo: 'alerta_aberto', detalhe: 'Queda geral em Recepção', ignorado: false, em: ha(1) },
      { id: 'me-4', dispositivoId: 'md-rec', tipo: 'suprimido_queda', detalhe: 'Offline junto com o local (queda geral)', ignorado: true, em: ha(1) },
      { id: 'me-5', dispositivoId: 'md-tot', tipo: 'suprimido_queda', detalhe: 'Offline junto com o local (queda geral)', ignorado: true, em: ha(1) },
      { id: 'me-6', dispositivoId: 'md-opt', tipo: 'alerta_aberto', detalhe: 'Disco 93% (2ª leitura)', ignorado: false, em: ha(120) },
      { id: 'me-7', dispositivoId: 'md-opt', tipo: 'ligou', ignorado: false, em: ha(240) },
      { id: 'me-8', dispositivoId: 'md-nb1', tipo: 'reinicio_ignorado', detalhe: 'Voltou em 3 min (atualização do Windows)', ignorado: true, em: ha(95) },
      { id: 'me-9', dispositivoId: 'md-nb1', tipo: 'ligou', ignorado: false, em: ha(300) },
      { id: 'me-10', dispositivoId: 'md-nb2', tipo: 'desligou', detalhe: 'Pessoal: desligar não gera alerta', ignorado: true, em: ha(60 * 26) },
      { id: 'me-11', dispositivoId: 'md-rt', tipo: 'reinicio_ignorado', detalhe: 'Voltou em 2 min (tolerância de 10 min)', ignorado: true, em: ha(200) },
      { id: 'me-12', dispositivoId: 'md-sw', tipo: 'silencio', detalhe: 'Silenciado: em manutenção (troca das portas 13 a 16)', ignorado: false, em: ha(175) },
      { id: 'me-13', dispositivoId: 'md-imp', tipo: 'desligou', ignorado: false, em: ha(7) },
      { id: 'me-14', dispositivoId: 'md-novo', tipo: 'ligou', detalhe: 'Agente instalado', ignorado: false, em: ha(50) },
      { id: 'me-15', dispositivoId: 'md-novo', tipo: 'alerta_aberto', detalhe: 'Máquina nova sem ficha no Nexus', ignorado: false, em: ha(50) },
      { id: 'me-16', dispositivoId: 'md-sala', tipo: 'alerta_aberto', detalhe: 'Máquina nova sem ficha no Nexus', ignorado: false, em: ha(90) },
      { id: 'me-17', dispositivoId: 'md-cli2', empresaId: GERENCIADA_DEMO, tipo: 'ausente_ignorado', detalhe: 'Sem contato, mas a responsável está de férias', ignorado: true, em: ha(60 * 20) },
    ],
    silencios: [{ id: 'ms-sw', dispositivoId: 'md-sw', ate: no(20), motivo: 'Manutenção' }],
    ignoradosHoje: 27,
  };
  // Monitoramento ampliado: bateria fraca, sem BitLocker, usuário Entra ID que não é o responsável, atualizações atrasadas
  const resumo: Record<string, Partial<DispositivoMonitor>> = {
    'md-nb1': { tipoEquipamento: 'notebook', ligadoDesde: ha(60 * 30), bitlockerEstado: 'protegido', atualizacoesPendentes: 2, bateriaSaudePct: 48, bateriaCargaPct: 76, usuarioAtual: 'AzureAD\\ana.souza', usuarioTipo: 'entra', usuarioVinculo: 'responsavel', usuarioColaborador: 'Ana Souza', ampliadoEm: ha(2), fabricante: 'Dell Inc.', modelo: 'Latitude 7440', serie: '5JH8K73' },
    'md-opt': { tipoEquipamento: 'desktop', ligadoDesde: ha(60 * 24 * 21), bitlockerEstado: 'desligado', atualizacoesPendentes: 14, usuarioAtual: 'AzureAD\\bruno.lima', usuarioTipo: 'entra', usuarioVinculo: 'responsavel', usuarioColaborador: 'Bruno Lima', ampliadoEm: ha(1) },
    'md-opt2': { tipoEquipamento: 'desktop', ligadoDesde: ha(60 * 8), bitlockerEstado: 'protegido', atualizacoesPendentes: 0, ultimaAtualizacaoWindows: ha(60 * 24 * 4).slice(0, 10), usuarioAtual: 'AzureAD\\marina.alves', usuarioTipo: 'entra', usuarioVinculo: 'responsavel', usuarioColaborador: 'Marina Alves', ampliadoEm: ha(2) },
    'md-nb3': { tipoEquipamento: 'notebook', ligadoDesde: ha(60 * 5), bitlockerEstado: 'suspenso', atualizacoesPendentes: 1, ultimaAtualizacaoWindows: ha(60 * 24 * 12).slice(0, 10), bateriaSaudePct: 82, bateriaCargaPct: 54, usuarioAtual: 'AzureAD\\carlos.mendes', usuarioTipo: 'entra', usuarioVinculo: 'outro', usuarioColaborador: 'Carlos Mendes', ampliadoEm: ha(3) },
    'md-srv': { tipoEquipamento: 'servidor', bitlockerEstado: 'protegido', atualizacoesPendentes: 0, ultimaAtualizacaoWindows: ha(60 * 24 * 20).slice(0, 10), usuarioAtual: 'CORP\\svc-backup', usuarioTipo: 'dominio', usuarioVinculo: 'sem_vinculo', ampliadoEm: ha(14) },
    'md-rec': { tipoEquipamento: 'desktop', bitlockerEstado: 'protegido', atualizacoesPendentes: 3, ultimaAtualizacaoWindows: ha(60 * 24 * 10).slice(0, 10), usuarioAtual: 'RECEPCAO\\atendimento', usuarioTipo: 'local', usuarioVinculo: 'sem_vinculo', ampliadoEm: ha(6) },
    'md-vis': { tipoEquipamento: 'notebook', ligadoDesde: ha(60 * 3), bitlockerEstado: 'desligado', atualizacoesPendentes: 7, bateriaSaudePct: 71, bateriaCargaPct: 33, usuarioAtual: 'NOTE-VISITANTE\\visitante', usuarioTipo: 'local', usuarioVinculo: 'sem_vinculo', ampliadoEm: ha(4) },
  };
  montado.dispositivos = montado.dispositivos.map((d) => (resumo[d.id] ? { ...d, ...resumo[d.id] } : d));
  return montado;
}

const PROGRAMAS_DEMO = [
  ['Google Chrome', '131.0.6778.86', 'Google LLC', '2026-10-02'],
  ['Microsoft 365 Apps', '16.0.18025', 'Microsoft Corporation', '2026-03-14'],
  ['Microsoft Teams', '24295.605', 'Microsoft Corporation', '2026-03-14'],
  ['Adobe Acrobat Reader', '24.005.20414', 'Adobe Inc.', '2025-11-20'],
  ['7-Zip', '24.08', 'Igor Pavlov', '2025-09-08'],
  ['Zoom Workplace', '6.2.5', 'Zoom Video Communications', '2026-06-17'],
  ['Mozilla Firefox', '133.0', 'Mozilla', '2026-08-01'],
  ['VLC media player', '3.0.21', 'VideoLAN', '2025-05-30'],
  ['Windows Defender Antivírus', '4.18.24090', 'Microsoft Corporation', '2026-01-10'],
  ['MeshAgent', '1.1.0', 'MeshCentral', '2026-01-12'],
] as const;

/** Ficha completa de exemplo (demonstração): monta as abas a partir do resumo da máquina */
export function fichaDemo(d: DispositivoMonitor, agora: number = Date.now()): FichaMaquina {
  const ha = (min: number) => new Date(agora - min * 60000).toISOString();
  const totalGb = d.discoGb || 476.9;
  const portatil = d.tipoEquipamento === 'notebook';
  const usuarios = d.usuarioAtual
    ? [
        { conta: d.usuarioAtual, atual: true, tipo: d.usuarioTipo, vinculo: d.usuarioVinculo, colaboradorNome: d.usuarioColaborador },
        { conta: `${(d.hostname || d.nome).toUpperCase()}\\administrador`, atual: false, em: ha(60 * 24 * 12), tipo: 'local' as const, vinculo: 'sem_vinculo' as const },
        { conta: 'CORP\\suporte.ti', atual: false, em: ha(60 * 24 * 40), tipo: 'dominio' as const, vinculo: 'sem_vinculo' as const },
      ]
    : [];
  return {
    id: d.id,
    ampliadoEm: d.ampliadoEm,
    tipoEquipamento: d.tipoEquipamento,
    ligadoDesde: d.ligadoDesde,
    hardware: {
      soVersao: d.so ? `${d.so} · build 22631` : undefined,
      arquitetura: '64 bits',
      ultimoBoot: d.ligadoDesde,
      fuso: 'E. South America Standard Time',
      tipo: d.tipoEquipamento,
      placaMae: portatil ? 'Dell Inc. 0XYZ12' : 'Dell Inc. 0K1X4D',
      bios: 'Dell Inc. 1.14.0',
      biosData: '2025-08-12',
      video: ['Intel(R) UHD Graphics'],
      monitores: portatil ? ['Tela integrada'] : ['DEL Dell P2422H', 'DEL Dell P2422H'],
      agenteVersao: '1.0.5',
      particoes: [
        { unidade: 'C:', totalGb, usadoGb: Math.round(totalGb * ((d.discoPct ?? 50) / 100) * 10) / 10, sistemaArquivos: 'NTFS' },
        { unidade: 'D:', rotulo: 'Dados', totalGb: 931.5, usadoGb: 212.4, sistemaArquivos: 'NTFS' },
      ],
    },
    bitlocker: d.bitlockerEstado ? [{ unidade: 'C:', estado: d.bitlockerEstado, pct: d.bitlockerEstado === 'desligado' ? 0 : 100 }] : [],
    bitlockerEstado: d.bitlockerEstado,
    antivirus: d.antivirusOk == null ? undefined : { nome: 'Microsoft Defender', ativo: d.antivirusOk, atualizado: d.antivirusOk },
    atualizacoes: { pendentes: d.atualizacoesPendentes, ultimaInstalada: d.ultimaAtualizacaoWindows },
    bateria: { cargaPct: d.bateriaCargaPct, saudePct: d.bateriaSaudePct },
    usuarios,
    programas: d.ampliadoEm ? PROGRAMAS_DEMO.map(([nome, versao, editor, instaladoEm]) => ({ nome, versao, editor, instaladoEm })) : [],
  };
}
