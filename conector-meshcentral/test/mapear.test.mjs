import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  antivirusOk,
  cabecalhoMesh,
  discoPct,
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
      windows: {
        cpu: [{ Name: 'Intel(R) Core(TM) i7-1365U' }],
        memory: [{ Capacity: '8589934592' }, { Capacity: '8589934592' }],
        volumes: { 'C:': { size: 500000000000, sizeremaining: 50000000000 }, 'D:': { size: 1000, sizeremaining: 900 } },
      },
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
  const d = mapearDispositivo(windows, agora);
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
    online: true,
    ultimo_contato: agora.toISOString(),
  });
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
  assert.equal(r.length, 6);
  assert.ok(r.every((d) => d.node_id.startsWith('node//') && typeof d.online === 'boolean'));
  const [e] = sim.eventos();
  assert.ok(['conectou', 'desconectou'].includes(e.tipo));
});
