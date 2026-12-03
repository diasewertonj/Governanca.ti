// =============================================================================
// 13.5 · Exportação dos dados da conta: um ZIP com dados.json e um CSV por tabela,
// montado no navegador (sem biblioteca: arquivos guardados sem compressão).
// =============================================================================

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dados.length; i++) c = TABELA_CRC[(c ^ dados[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** ZIP sem compressão (método 0), nomes em UTF-8 */
export function montarZip(arquivos: { nome: string; conteudo: string }[], quando = new Date()): Uint8Array {
  const cod = new TextEncoder();
  const hora = (quando.getHours() << 11) | (quando.getMinutes() << 5) | Math.floor(quando.getSeconds() / 2);
  const data = ((Math.max(quando.getFullYear(), 1980) - 1980) << 9) | ((quando.getMonth() + 1) << 5) | quando.getDate();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let pos = 0;
  for (const a of arquivos) {
    const nome = cod.encode(a.nome);
    const corpo = cod.encode(a.conteudo);
    const crc = crc32(corpo);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nome em UTF-8
    local.setUint16(8, 0, true);
    local.setUint16(10, hora, true);
    local.setUint16(12, data, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, corpo.length, true);
    local.setUint32(22, corpo.length, true);
    local.setUint16(26, nome.length, true);
    local.setUint16(28, 0, true);
    partes.push(new Uint8Array(local.buffer), nome, corpo);

    const cab = new DataView(new ArrayBuffer(46));
    cab.setUint32(0, 0x02014b50, true);
    cab.setUint16(4, 20, true);
    cab.setUint16(6, 20, true);
    cab.setUint16(8, 0x0800, true);
    cab.setUint16(10, 0, true);
    cab.setUint16(12, hora, true);
    cab.setUint16(14, data, true);
    cab.setUint32(16, crc, true);
    cab.setUint32(20, corpo.length, true);
    cab.setUint32(24, corpo.length, true);
    cab.setUint16(28, nome.length, true);
    cab.setUint32(42, pos, true);
    central.push(new Uint8Array(cab.buffer), nome);
    pos += 30 + nome.length + corpo.length;
  }
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true);
  fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamCentral, true);
  fim.setUint32(16, pos, true);
  const todas = [...partes, ...central, new Uint8Array(fim.buffer)];
  const saida = new Uint8Array(todas.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of todas) {
    saida.set(p, i);
    i += p.length;
  }
  return saida;
}

const celula = (v: unknown): string => {
  if (v == null) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV com ponto e vírgula (abre direto no Excel em português), BOM e todas as colunas das linhas */
export function paraCsv(linhas: Record<string, unknown>[]): string {
  const colunas = [...new Set(linhas.flatMap((l) => Object.keys(l)))];
  const corpo = linhas.map((l) => colunas.map((c) => celula(l[c])).join(';'));
  return '﻿' + [colunas.join(';'), ...corpo].join('\r\n');
}

/** Arquivos do ZIP: dados.json com tudo e um CSV por tabela */
export function arquivosDaExportacao(dados: { tabelas: Record<string, Record<string, unknown>[]> } & Record<string, unknown>) {
  return [
    { nome: 'dados.json', conteudo: JSON.stringify(dados, null, 2) },
    ...Object.entries(dados.tabelas || {}).map(([tabela, linhas]) => ({ nome: `csv/${tabela}.csv`, conteudo: paraCsv(linhas) })),
  ];
}

/** Nome do arquivo: nexus-dados-acme-ltda-2026-12-03.zip */
export const nomeDaExportacao = (conta: string, quando = new Date()) =>
  `nexus-dados-${
    conta
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'conta'
  }-${quando.toISOString().slice(0, 10)}.zip`;
