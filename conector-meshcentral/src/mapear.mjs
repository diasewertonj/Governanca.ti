// Mapeamento puro (sem rede): dados do MeshCentral -> formato do Nexus (monitor-receber).
// Testado em test/mapear.test.mjs (node --test).

const GB = 1024 ** 3;

/** Texto limpo, curto, ou null */
const texto = (v, max = 200) => {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};

/** "8192 MB", "8 GB", 8589934592 -> GB (1 casa) */
export function paraGb(valor) {
  if (valor == null || valor === '') return null;
  if (typeof valor === 'number') return valor > 1024 * 1024 ? valor / GB : null;
  const m = String(valor).trim().match(/^([\d.,]+)\s*(B|KB|MB|GB|TB)?$/i);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const unidade = (m[2] || 'B').toUpperCase();
  const fator = { B: 1 / GB, KB: 1 / (1024 * 1024), MB: 1 / 1024, GB: 1, TB: 1024 }[unidade];
  return n * fator;
}

const arred = (n, casas = 1) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10 ** casas) / 10 ** casas);

/** Memória total em GB (Windows: memory[].Capacity em bytes; Linux: Memory_Device[].Size) */
export function memoriaGb(sys) {
  const hw = sys?.hardware;
  if (!hw) return null;
  let total = 0;
  const win = hw.windows?.memory;
  if (Array.isArray(win)) for (const m of win) total += Number(m?.Capacity) / GB || 0;
  const lin = hw.linux?.memory?.Memory_Device;
  if (!total && Array.isArray(lin)) for (const m of lin) total += paraGb(m?.Size) || 0;
  return total > 0 ? arred(total) : null;
}

/** Uso do disco do sistema (C: no Windows; senão o volume mais cheio) em % */
export function discoPct(sys) {
  const vols = sys?.hardware?.windows?.volumes;
  if (!vols || typeof vols !== 'object') return null;
  const pct = (v) => {
    const total = Number(v?.size);
    const livre = Number(v?.sizeremaining);
    if (!(total > 0) || !(livre >= 0) || livre > total) return null;
    return ((total - livre) / total) * 100;
  };
  const sistema = vols['C:'] || vols.C || null;
  if (sistema && pct(sistema) != null) return arred(pct(sistema), 0);
  const todos = Object.values(vols).map(pct).filter((x) => x != null);
  return todos.length ? arred(Math.max(...todos), 0) : null;
}

/** Antivírus: Central de Segurança do Windows (wsc) ou lista av[]; null quando não se aplica (Linux) */
export function antivirusOk(node) {
  const wsc = node?.wsc?.antiVirus;
  if (wsc === 'OK') return true;
  if (wsc === 'PROBLEM') return false;
  if (Array.isArray(node?.av) && node.av.length) return node.av.some((a) => a?.enabled === true);
  return null;
}

/**
 * Data da última atualização do Windows, se o agente informar (o MeshCentral padrão não coleta:
 * fica null e a regra "Windows sem atualizar" não dispara).
 */
export function ultimaAtualizacaoWindows(node, sys) {
  const candidatos = [node?.lastWindowsUpdate, sys?.hardware?.windows?.lastUpdate];
  const hotfixes = sys?.hardware?.windows?.hotfixes;
  if (Array.isArray(hotfixes)) for (const h of hotfixes) candidatos.push(h?.InstalledOn);
  let maior = null;
  for (const c of candidatos) {
    if (!c) continue;
    const d = new Date(typeof c === 'number' && c < 1e12 ? c * 1000 : c);
    if (!Number.isNaN(d.getTime()) && (!maior || d > maior)) maior = d;
  }
  return maior ? maior.toISOString().slice(0, 10) : null;
}

/** Agente conectado: bit 1 do conn */
export const agenteOnline = (conn) => (Number(conn) & 1) !== 0;

/** Um item da resposta de getDeviceDetails ({ node, sys, net, lastConnect }) -> dispositivo do Nexus */
export function mapearDispositivo(item, agora = new Date()) {
  const node = item?.node;
  if (!node || typeof node._id !== 'string' || !node._id.startsWith('node/')) return null;
  const online = agenteOnline(node.conn);
  const ultimo = item.lastConnect?.time ? new Date(Number(item.lastConnect.time)) : null;
  const hw = item.sys?.hardware;
  return {
    node_id: node._id.slice(0, 200),
    nome: texto(node.name) || texto(node.rname) || node._id.split('/')[2]?.slice(0, 12) || 'dispositivo',
    hostname: texto(node.rname) || texto(node.host),
    grupo: texto(node.groupname, 120),
    so: texto(node.osdesc) || texto(hw?.windows?.osinfo?.Caption),
    ip: texto(node.ip, 100) || texto(String(item.lastConnect?.addr || '').replace(/:\d+$/, ''), 100),
    cpu: texto(hw?.windows?.cpu?.[0]?.Name) || texto(hw?.identifiers?.cpu_name),
    ram_gb: memoriaGb(item.sys),
    disco_pct: discoPct(item.sys),
    antivirus_ok: antivirusOk(node),
    ultima_atualizacao_windows: ultimaAtualizacaoWindows(node, item.sys),
    online,
    ultimo_contato: online ? agora.toISOString() : ultimo && !Number.isNaN(ultimo.getTime()) ? ultimo.toISOString() : null,
  };
}

/** Resposta de getDeviceDetails (data = texto JSON) -> lista de dispositivos */
export function mapearDetalhes(msg, agora = new Date()) {
  let lista = msg?.data;
  if (typeof lista === 'string') {
    try {
      lista = JSON.parse(lista);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(lista)) return [];
  return lista.map((i) => mapearDispositivo(i, agora)).filter(Boolean);
}

/** Evento do MeshCentral -> evento do Nexus (só conexão do agente); null = ignorar */
export function mapearEvento(msg, agora = new Date()) {
  const ev = msg?.action === 'event' ? msg.event : null;
  if (!ev || ev.action !== 'nodeconnect' || typeof ev.nodeid !== 'string' || ev.conn == null) return null;
  return { node_id: ev.nodeid.slice(0, 200), tipo: agenteOnline(ev.conn) ? 'conectou' : 'desconectou', em: agora.toISOString() };
}

/** Eventos que pedem um retrato novo (dispositivo criado, renomeado, removido) */
export const pedeRetrato = (msg) => msg?.action === 'event' && ['addnode', 'changenode', 'removenode'].includes(msg.event?.action);

/** Cabeçalho de login do MeshCentral: x-meshauth = base64(usuário),base64(senha/token) */
export function cabecalhoMesh(usuario, token) {
  const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
  return `${b64(usuario)},${b64(token)}`;
}

/** https://host[:porta][/caminho] -> wss://host[:porta][/caminho]/control.ashx */
export function urlControle(meshUrl) {
  const u = new URL(meshUrl);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('MESH_URL precisa ser https://');
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = `${u.pathname.replace(/\/+$/, '')}/control.ashx`;
  u.search = '';
  u.hash = '';
  return u.toString();
}

/** Divide em lotes (o Nexus aceita até 5000 itens por envio) */
export function emLotes(lista, tamanho = 1000) {
  const lotes = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes.length ? lotes : [[]];
}
