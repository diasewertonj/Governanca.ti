#!/usr/bin/env node
// Confere se uma versao nova do MeshCentral ainda tem o que o tema Nexus usa.
// Uso:
//   node conferir-atualizacao.mjs <pasta-do-meshcentral>        (ex.: .../node_modules/meshcentral)
//   node conferir-atualizacao.mjs --container meshcentral-teste  (le de dentro do container Docker)
// Sai com codigo 0 se esta tudo igual/compativel, 1 se algo mudou ou sumiu.
import { readFileSync, mkdtempSync, existsSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const baseline = join(aqui, 'versao-testada.json');
const args = process.argv.slice(2);
let raiz;
if (args[0] === '--container' && args[1]) {
  raiz = mkdtempSync(join(tmpdir(), 'mesh-'));
  for (const f of ['package.json', 'views/default.handlebars', 'public/scripts/custom.js', 'public/styles/custom.css']) {
    execFileSync('docker', ['cp', `${args[1]}:/opt/meshcentral/meshcentral/${f}`, join(raiz, f.replace(/\//g, '_'))]);
  }
  var ler = (f) => readFileSync(join(raiz, f.replace(/\//g, '_')), 'utf8');
} else if (args[0]) {
  raiz = args[0];
  var ler = (f) => readFileSync(join(raiz, f), 'utf8');
} else {
  console.error('Uso: node conferir-atualizacao.mjs <pasta-do-meshcentral> | --container <nome>');
  process.exit(2);
}

// O que o tema usa da interface do MeshCentral (views/default.handlebars).
const IDS = ['column_l', 'container', 'p11', 'p12', 'p13', 'p11title', 'p12title', 'p13title', 'dialog', 'dialogHeader', 'dialogBody',
  'connectbutton1', 'disconnectbutton1', 'disconnectbutton1span', 'connectbutton2', 'disconnectbutton2', 'p13Connect', 'p13Disconnect',
  'deskarea1', 'deskarea4', 'DeskControl', 'DeskLatency', 'deskstatus', 'DeskMonitorSelectionSpan', 'DeskRecordButton'];
const FUNCOES = ['gotoDevice', 'goBack', 'isWindowsNode', 'p13storeCurrentPath', 'deviceActionFunction', 'toggleKvmControl', 'deskToggleFull',
  'deskClipboardInFunction', 'deskClipboardOutFunction', 'deskRecordSession', 'showDesktopSettings', 'deviceLockFunction', 'deviceToastFunction', 'toggleDeskTools'];
const VARIAVEIS = ['currentNode', 'xxcurrentView', 'meshes', 'nodes', 'terminal', 'files', 'desktop', 'desktopsettings', 'p13targetpath'];

const html = ler('views/default.handlebars');
const problemas = [];
for (const id of IDS) if (!new RegExp(`id=["']?${id}["'\\s>]`).test(html)) problemas.push(`id="${id}" nao foi encontrado`);
for (const f of FUNCOES) if (!new RegExp(`function\\s+${f}\\b`).test(html)) problemas.push(`funcao ${f}() nao foi encontrada`);
for (const v of VARIAVEIS) if (!new RegExp(`\\bvar\\s+${v}\\b`).test(html)) problemas.push(`variavel ${v} nao foi encontrada`);
if (!/customCSSTags/.test(html) || !/customJSTags/.test(html)) problemas.push('a pagina nao carrega mais custom.css/custom.js (customCSSTags/customJSTags)');

const avisos = [];
for (const f of ['public/scripts/custom.js', 'public/styles/custom.css']) {
  try { if (ler(f).trim().length > 0) avisos.push(`${f} agora vem com conteudo no MeshCentral; o tema o substitui`); } catch { /* ausente */ }
}

const versao = JSON.parse(ler('package.json')).version;
const hash = createHash('sha256').update(html.replace(/\r\n/g, '\n')).digest('hex');
let base = existsSync(baseline) ? JSON.parse(readFileSync(baseline, 'utf8')) : null;
console.log(`MeshCentral conferido: ${versao}  (tema testado em: ${base ? base.versao : 'sem registro'})`);
if (base && base.hash !== hash) avisos.push(`views/default.handlebars mudou desde a ${base.versao}: abra as 3 telas (11, 12, 13) e confira a aparencia`);
if (args.includes('--gravar')) {
  writeFileSync(baseline, JSON.stringify({ versao, hash }, null, 2) + '\n');
  console.log('versao-testada.json atualizado.');
}
for (const a of avisos) console.log('AVISO:', a);
for (const p of problemas) console.log('PROBLEMA:', p);
if (!problemas.length && !avisos.length) console.log('OK: nada mudou no que o tema usa.');
process.exit(problemas.length || avisos.length ? 1 : 0);
