import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  antivirusOk,
  cabecalhoMesh,
  discoGb,
  discoPct,
  enderecoMac,
  fabricante,
  modelo,
  numeroSerie,
  temBateria,
  emLotes,
  mapearDetalhes,
  mapearDispositivo,
  mapearEvento,
  memoriaGb,
  paraGb,
  pedeRetrato,
  ultimaAtualizacaoWindows,
  urlControle,
} from '../src/mapear.mjs';
import { criarSimulacao } from '../src/simular.mjs';

const agora = new Date('2026-12-14T13:00:00Z');

const windows = {
  node: {
    _id: 'node//AbCdEf123',
    name: 'nb-0142',
    rname: 'NB-0142',
    groupname: 'Matriz',
    ip: '200.10.20.30',
    osdesc: 'Windows 11 Pro',
    conn: 1,
    wsc: { antiVirus: 'OK', autoUpdate: 'OK', firewall: 'OK' },
  },
  sys: {
    hardware: {
      identifiers: {
        bios_vendor: 'Dell Inc.',
        bios_serial: '5JH8K73',
        board_vendor: 'Dell Inc.',
        board_name: '0WKGG9',
        product_name: 'Latitude 7440',
        cpu_name: '13th Gen Intel(R) Core(TM) i7-1365U',
        storage_devices: [{ Caption: 'NVMe KIOXIA', Size: '512105932800' }],
      },
      windows: {
        battery: [{ BatteryStatus: 2 }],
        cpu: [{ Name: 'Intel(R) Core(TM) i7-1365U' }],
        memory: [{ Capacity: '8589934592' }, { Capacity: '8589934592' }],
        volumes: { 'C:': { size: 500000000000, sizeremaining: 50000000000 }, 'D:': { size: 1000, sizeremaining: 900 } },
      },
    },
  },
  net: {
    netif2: {
      'Loopback Pseudo-Interface 1': [{ mac: '00:00:00:00:00:00' }],
      'vEthernet (WSL)': [{ mac: '00-15-5D-AA-BB-CC' }],
      Ethernet: [{ address: '10.0.1.42', family: 'IPv4', mac: 'a4-bb-6d-11-22-33', status: 'up' }],
    },
  },
  lastConnect: { time: Date.parse('2026-12-14T12:59:00Z'), addr: '200.10.20.30:51234' },
};

// Formato real do nó do ambiente de teste (agente Linux em container)
const linux = {
  node: { _id: 'node//JZPuG5xyz', name: 'pc-teste-linux', rname: 'pc-teste-linux', ip: '172.23.0.1', osdesc: 'Debian GNU/Linux 12 (bookworm)' },
  sys: { hardware: { identifiers: { cpu_name: 'AMD Ryzen 7' }, linux: { memory: { Memory_Device: [{ Size: '2048 MB' }] } } } },
  lastConnect: { time: Date.parse('2026-12-10T08:00:00Z'), addr: '172.23.0.1:40000' },
};

test('Windows online: nome, hardware, disco do C:, antivírus e grupo', () => {
  const { ampliado, ...d } = mapearDispositivo(windows, agora);
  assert.ok(ampliado.seguranca.antivirus.ativo);
  assert.deepEqual(d, {
    node_id: 'node//AbCdEf123',
    nome: 'nb-0142',
    hostname: 'NB-0142',
    grupo: 'Matriz',
    so: 'Windows 11 Pro',
    ip: '200.10.20.30',
    cpu: 'Intel(R) Core(TM) i7-1365U',
    ram_gb: 16,
    disco_pct: 90,
    antivirus_ok: true,
    ultima_atualizacao_windows: null,
    fabricante: 'Dell Inc.',
    modelo: 'Latitude 7440',
    serie: '5JH8K73',
    mac: 'A4:BB:6D:11:22:33',
    bateria: true,
    disco_gb: 476.9,
    online: true,
    ultimo_contato: agora.toISOString(),
  });
});

// Linhas reais do meshcentral.db do ambiente de teste (agente Linux em container, WSL)
const linuxReal = {
  node: {
    _id: 'node//KGMCCPDduX16v@ljv65@4kPbN4clIQtfnAkfGnB4cnQ85o$RO6Nas$EAV@Kc@llQ',
    name: 'pc-teste-linux',
    rname: 'pc-teste-linux',
    host: '172.23.0.1',
    osdesc: 'Debian GNU/Linux 12 (bookworm)',
    ip: '172.23.0.1',
    conn: 1,
  },
  sys: {
    hardware: {
      identifiers: { bios_vendor: 'Unknown', bios_mode: 'Legacy BIOS (MBR)', cpu_name: '12th Gen Intel(R) Core(TM) i5-1235U', bios_version: 'WSL2' },
      linux: {
        arch: 'x86_64',
        volumes: [
          { size: '1055762868', used: '27504892', available: '974554504', mount_point: '/', type: 'overlay' },
          { size: '248826876', used: '204211548', available: '44615328', mount_point: '/agente', type: '9p' },
        ],
      },
    },
  },
};

test('nó real do teste (Linux): sem fabricante/série ("Unknown" é ignorado), disco do "/" e CPU', () => {
  const d = mapearDispositivo(linuxReal, agora);
  assert.equal(d.fabricante, null);
  assert.equal(d.modelo, null);
  assert.equal(d.serie, null);
  assert.equal(d.mac, null);
  assert.equal(d.bateria, null);
  assert.equal(d.cpu, '12th Gen Intel(R) Core(TM) i5-1235U');
  assert.equal(d.disco_pct, 3);
  assert.equal(d.disco_gb, 1006.9);
});

test('dados da máquina: lixo de fábrica, BIOS genérica, gabinete portátil e MAC', () => {
  const sys = (identifiers) => ({ hardware: { identifiers } });
  assert.equal(fabricante(sys({ sys_vendor: 'To Be Filled By O.E.M.', board_vendor: 'ASUSTeK COMPUTER INC.' })), 'ASUSTeK COMPUTER INC.');
  assert.equal(fabricante(sys({ bios_vendor: 'American Megatrends Inc.' })), null);
  assert.equal(modelo(sys({ product_name: 'System Product Name', board_name: 'PRIME B660M-A' })), 'PRIME B660M-A');
  assert.equal(numeroSerie(sys({ product_serial: 'Default string', board_serial: '220512345678' })), '220512345678');
  assert.equal(temBateria({}, sys({ chassis_type: '10' })), true);
  assert.equal(temBateria({}, sys({ chassis_type: '3' })), false);
  assert.equal(temBateria({}, sys({})), null);
  assert.equal(enderecoMac({ netif: [{ mac: '00:00:00:00:00:00' }, { mac: '10:20:30:40:50:60' }] }), '10:20:30:40:50:60');
  assert.equal(discoGb(sys({})), null);
});

test('Linux offline: último contato do lastConnect, sem antivírus nem disco', () => {
  const d = mapearDispositivo(linux, agora);
  assert.equal(d.online, false);
  assert.equal(d.ultimo_contato, '2026-12-10T08:00:00.000Z');
  assert.equal(d.ram_gb, 2);
  assert.equal(d.cpu, 'AMD Ryzen 7');
  assert.equal(d.antivirus_ok, null);
  assert.equal(d.disco_pct, null);
});

test('resposta de getDeviceDetails vem como texto JSON; lixo é ignorado', () => {
  const msg = { action: 'getDeviceDetails', data: JSON.stringify([windows, linux, { node: { _id: 'mesh//x' } }, null]) };
  assert.equal(mapearDetalhes(msg, agora).length, 2);
  assert.deepEqual(mapearDetalhes({ data: '{quebrado' }), []);
});

test('eventos: conectou/desconectou pelo bit do agente; outros eventos ignorados', () => {
  assert.deepEqual(mapearEvento({ action: 'event', event: { action: 'nodeconnect', nodeid: 'node//a', conn: 1 } }, agora), {
    node_id: 'node//a',
    tipo: 'conectou',
    em: agora.toISOString(),
  });
  assert.equal(mapearEvento({ action: 'event', event: { action: 'nodeconnect', nodeid: 'node//a', conn: 0 } }, agora).tipo, 'desconectou');
  assert.equal(mapearEvento({ action: 'event', event: { action: 'nodeconnect', nodeid: 'node//a', conn: 2 } }, agora).tipo, 'desconectou');
  assert.equal(mapearEvento({ action: 'event', event: { action: 'changenode', nodeid: 'node//a' } }), null);
  assert.equal(pedeRetrato({ action: 'event', event: { action: 'changenode' } }), true);
  assert.equal(pedeRetrato({ action: 'event', event: { action: 'nodeconnect' } }), false);
});

test('auxiliares: GB, disco, antivírus, Windows Update', () => {
  assert.equal(paraGb('8 GB'), 8);
  assert.equal(paraGb('2048 MB'), 2);
  assert.equal(paraGb('lixo'), null);
  assert.equal(memoriaGb(null), null);
  assert.equal(discoPct({ hardware: { windows: { volumes: { 'E:': { size: 100, sizeremaining: 5 } } } } }), 95);
  assert.equal(discoPct({ hardware: { windows: { volumes: { 'C:': { size: 0, sizeremaining: 0 } } } } }), null);
  assert.equal(antivirusOk({ wsc: { antiVirus: 'PROBLEM' } }), false);
  assert.equal(antivirusOk({ av: [{ product: 'Defender', enabled: false }] }), false);
  assert.equal(antivirusOk({ av: [{ enabled: false }, { enabled: true }] }), true);
  assert.equal(ultimaAtualizacaoWindows({}, { hardware: { windows: { hotfixes: [{ InstalledOn: '2026-10-01' }, { InstalledOn: '2026-11-20' }] } } }), '2026-11-20');
});

test('login e endereço do websocket', () => {
  assert.equal(cabecalhoMesh('~t:abc', 'segredo'), `${Buffer.from('~t:abc').toString('base64')},${Buffer.from('segredo').toString('base64')}`);
  assert.equal(urlControle('https://mesh.exemplo.com.br:8443/'), 'wss://mesh.exemplo.com.br:8443/control.ashx');
  assert.equal(urlControle('https://exemplo.com/mesh'), 'wss://exemplo.com/mesh/control.ashx');
  assert.throws(() => urlControle('ftp://x'));
});

test('lotes de no máximo 1000 e simulação coerente', () => {
  assert.deepEqual(emLotes([]).length, 1);
  assert.equal(emLotes(Array.from({ length: 2500 }, (_, i) => i)).length, 3);
  const sim = criarSimulacao(() => agora);
  const r = sim.retrato();
  assert.equal(r.length, 7);
  assert.ok(r.every((d) => d.node_id.startsWith('node//') && typeof d.online === 'boolean'));
  const [e] = sim.eventos();
  assert.ok(['conectou', 'desconectou'].includes(e.tipo));
});

// --- Uso de memória e CPU (resposta cpuinfo do agente) ---
import { mapearUso, criarColetor, comUso } from '../src/uso.mjs';

test('mapearUso lê o percentual de memória e a CPU total', () => {
  const u = mapearUso({ memory: { total: 8000, free: 2000, percentConsumed: 75.04 }, cpu: { cpus: [1], total: 12.34 } });
  assert.deepEqual(u, { memoria_pct: 75, cpu_pct: 12.3 });
});

test('mapearUso calcula pela memória livre e aceita CPU ainda não medida', () => {
  assert.deepEqual(mapearUso({ memory: { total: 1000, free: 100 }, cpu: { total: null } }), { memoria_pct: 90, cpu_pct: null });
  assert.deepEqual(mapearUso({}), { memoria_pct: null, cpu_pct: null });
  assert.equal(mapearUso({ cpu: { total: 250 } }).cpu_pct, 100);
});

test('coletor: respostas por máquina, repete uma vez se a CPU veio vazia e ignora quem não responde', async () => {
  const enviados = [];
  let coletor;
  const enviar = (o) => {
    enviados.push(o.nodeid);
    if (o.nodeid === 'node//mudo') return;
    const primeira = enviados.filter((n) => n === o.nodeid).length === 1;
    setTimeout(() => coletor.tratar({ action: 'msg', type: 'cpuinfo', nodeid: o.nodeid,
      memory: { percentConsumed: 91 }, cpu: { total: primeira && o.nodeid === 'node//a' ? null : 20 } }), 1);
  };
  coletor = criarColetor(enviar, { limite: 2, prazoMs: 60, pausaCpuMs: 5 });
  const uso = await coletor.coletar(['node//a', 'node//b', 'node//mudo', 'node//a']);
  assert.deepEqual(uso, { 'node//a': { memoria_pct: 91, cpu_pct: 20 }, 'node//b': { memoria_pct: 91, cpu_pct: 20 } });
  assert.equal(enviados.filter((n) => n === 'node//a').length, 2);
  assert.equal(coletor.tratar({ action: 'event' }), false);
  assert.deepEqual(comUso([{ node_id: 'node//a' }, { node_id: 'node//x' }], uso)[1], { node_id: 'node//x' });
});
