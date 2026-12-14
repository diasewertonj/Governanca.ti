/**
 * 14/12 · Monitoramento na demonstração (sem banco): parque pequeno e coerente com os
 * equipamentos de exemplo. Servidor de arquivos crítico, queda geral na recepção, disco
 * cheio num desktop, switch em manutenção (silenciado), reinícios ignorados e um sem ficha.
 * Horários relativos ao momento em que a página abre.
 */
import { REGRAS_PADRAO, type PainelMonitor } from '../utils/monitoramento.ts';

export function montarDemoMonitor(agora: number = Date.now()): PainelMonitor {
  const ha = (min: number) => new Date(agora - min * 60000).toISOString();
  const no = (h: number) => new Date(agora + h * 3600000).toISOString();
  const base = { grupo: 'Matriz', vigilanciaManual: false };
  return {
    config: { ...REGRAS_PADRAO, meshUrl: 'https://mesh.exemplo.com.br', temChave: true, chavePrefixo: 'nxm_3f9a2c', chaveGeradaEm: ha(60 * 24 * 12), ultimoRecebimento: ha(1) },
    dispositivos: [
      { ...base, id: 'md-srv', nodeId: 'node//demoSrvArquivos', nome: 'SRV-ARQUIVOS', hostname: 'SRV-ARQUIVOS', ativoId: 'ug-10', vigilancia: 'sempre_ligado', so: 'Windows Server 2022', ip: '10.0.0.10', cpu: 'Intel Xeon E-2314', ramGb: 32, discoPct: 64, antivirusOk: true, online: false, offlineDesde: ha(14), ultimoContato: ha(14), ultimoEvento: 'desligou' },
      { ...base, id: 'md-rt', nodeId: 'node//demoRoteador', nome: 'RT-MIKROTIK', ativoId: 'ug-5', vigilancia: 'sempre_ligado', so: 'RouterOS 7.16', ip: '10.0.0.1', online: true, ultimoContato: ha(1) },
      { ...base, id: 'md-ap', nodeId: 'node//demoAp2andar', nome: 'AP-2ANDAR', ativoId: 'ug-8', vigilancia: 'sempre_ligado', so: 'UniFi OS', ip: '10.0.0.20', online: true, ultimoContato: ha(1) },
      { ...base, id: 'md-sw', nodeId: 'node//demoSwitch24', nome: 'SW-CPD-24P', ativoId: 'ug-4', vigilancia: 'sempre_ligado', so: 'UniFi Switch 7.1', ip: '10.0.0.2', online: false, offlineDesde: ha(180), ultimoContato: ha(180), ultimoEvento: 'desligou' },
      { ...base, id: 'md-imp', nodeId: 'node//demoImpressora', nome: 'IMP-RECEPCAO', ativoId: 'ug-6', localId: 'loc-recepcao', vigilancia: 'expediente', ip: '10.0.0.50', online: false, offlineDesde: ha(7), ultimoContato: ha(7), ultimoEvento: 'desligou' },
      { ...base, id: 'md-rec', nodeId: 'node//demoPcRecepcao', nome: 'PC-RECEPCAO', ativoId: 'ug-11', localId: 'loc-recepcao', vigilancia: 'expediente', so: 'Windows 11 Pro', ip: '10.0.1.30', cpu: 'Intel Core i3-12100T', ramGb: 8, discoPct: 48, antivirusOk: true, online: false, offlineDesde: ha(6), ultimoContato: ha(6), ultimoEvento: 'desligou' },
      { ...base, id: 'md-tot', nodeId: 'node//demoTotem', nome: 'TOTEM-01', ativoId: 'ug-12', localId: 'loc-recepcao', vigilancia: 'expediente', so: 'Windows 10 IoT', ip: '10.0.1.31', cpu: 'Intel Celeron J4125', ramGb: 4, discoPct: 37, antivirusOk: true, online: false, offlineDesde: ha(6), ultimoContato: ha(6), ultimoEvento: 'desligou' },
      { ...base, id: 'md-opt', nodeId: 'node//demoOptiplex38', nome: 'PAT-1138', ativoId: 'ast-38', vigilancia: 'pessoal', so: 'Windows 11 Pro 23H2', ip: '10.0.1.88', cpu: 'Intel Core i5-13500T', ramGb: 16, discoPct: 93, antivirusOk: true, ultimaAtualizacaoWindows: ha(60 * 24 * 9).slice(0, 10), online: true, ultimoContato: ha(1) },
      { ...base, id: 'md-opt2', nodeId: 'node//demoOptiplex41', nome: 'PAT-1141', ativoId: 'ast-41', vigilancia: 'pessoal', so: 'Windows 11 Pro 23H2', ip: '10.0.1.91', cpu: 'Intel Core i5-13500T', ramGb: 16, discoPct: 41, antivirusOk: true, online: true, ultimoContato: ha(2) },
      { ...base, id: 'md-nb1', nodeId: 'node//demoNotebook1042', nome: 'PAT-1042', ativoId: 'ast-1', vigilancia: 'pessoal', so: 'Windows 11 Pro 23H2', ip: '10.0.1.42', cpu: 'Intel Core i7-1365U', ramGb: 16, discoPct: 71, antivirusOk: true, ultimaAtualizacaoWindows: ha(60 * 24 * 6).slice(0, 10), online: true, ultimoContato: ha(2), ultimoEvento: 'ligou' },
      { ...base, id: 'md-nb2', nodeId: 'node//demoNotebook1050', nome: 'PAT-1050', ativoId: 'ast-4', vigilancia: 'pessoal', so: 'macOS 14 Sonoma', ip: '192.168.0.14', ramGb: 16, discoPct: 55, online: false, offlineDesde: ha(60 * 26), ultimoContato: ha(60 * 26), ultimoEvento: 'desligou' },
      { ...base, id: 'md-nb3', nodeId: 'node//demoNotebook1115', nome: 'PAT-1115', ativoId: 'ast-15', vigilancia: 'pessoal', so: 'Windows 11 Pro', ip: '10.0.1.55', ramGb: 16, discoPct: 62, antivirusOk: true, online: true, ultimoContato: ha(3) },
      { ...base, id: 'md-vis', nodeId: 'node//demoVisitante', nome: 'NOTE-VISITANTE', hostname: 'NOTE-VISITANTE', vigilancia: 'pessoal', so: 'Windows 10 Home', ip: '10.0.9.12', online: true, ultimoContato: ha(4) },
    ],
    alertas: [
      { id: 'ma-srv', dispositivoId: 'md-srv', tipo: 'offline', gravidade: 'critico', status: 'aberto', titulo: '#PAT-2110 · Servidor de arquivos Dell offline', detalhe: 'Sempre ligado · tolerância de 10 min vencida', ocorrencias: 1, abertoEm: ha(4) },
      { id: 'ma-queda', localId: 'loc-recepcao', tipo: 'queda_geral', gravidade: 'atencao', status: 'aberto', titulo: 'Queda geral em Recepção', detalhe: '3 de 3 equipamentos offline', ocorrencias: 1, abertoEm: ha(1) },
      { id: 'ma-disco', dispositivoId: 'md-opt', tipo: 'disco', gravidade: 'atencao', status: 'aberto', titulo: '#PAT-1138 · Desktop Dell OptiPlex 7010 Micro com disco 93%', detalhe: 'Disco com 93% de uso', ocorrencias: 1, abertoEm: ha(120) },
      { id: 'ma-sw', dispositivoId: 'md-sw', tipo: 'offline', gravidade: 'critico', status: 'silenciado', titulo: '#PAT-2104 · Switch Ubiquiti 24 portas offline', detalhe: 'Em manutenção', ocorrencias: 1, abertoEm: ha(170) },
      { id: 'ma-vis', dispositivoId: 'md-vis', tipo: 'sem_ficha', gravidade: 'info', status: 'aberto', titulo: 'NOTE-VISITANTE sem ficha no Nexus', detalhe: 'Vincule a um equipamento', ocorrencias: 1, abertoEm: ha(60 * 5) },
    ],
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
    ],
    silencios: [{ id: 'ms-sw', dispositivoId: 'md-sw', ate: no(20), motivo: 'Manutenção' }],
    ignoradosHoje: 27,
  };
}
