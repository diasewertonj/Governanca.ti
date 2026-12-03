import { describe, expect, it } from 'vitest';
import { arquivosDaExportacao, crc32, montarZip, nomeDaExportacao, paraCsv } from './exportacao.ts';

describe('13.5 · exportação dos dados da conta', () => {
  it('CRC32 conhecido', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('ZIP com assinatura, diretório central e quantidade de arquivos', () => {
    const zip = montarZip([
      { nome: 'dados.json', conteudo: '{}' },
      { nome: 'csv/ação.csv', conteudo: 'a;b' },
    ]);
    const v = new DataView(zip.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    const fim = zip.length - 22;
    expect(v.getUint32(fim, true)).toBe(0x06054b50);
    expect(v.getUint16(fim + 10, true)).toBe(2);
    const inicioCentral = v.getUint32(fim + 16, true);
    expect(v.getUint32(inicioCentral, true)).toBe(0x02014b50);
  });
  it('CSV com ponto e vírgula, aspas e todas as colunas', () => {
    const csv = paraCsv([{ nome: 'Ana; Silva', idade: 30 }, { nome: 'Bia "B"', setor: { id: 1 } }]);
    expect(csv).toBe('﻿nome;idade;setor\r\n"Ana; Silva";30;\r\n"Bia ""B""";;"{""id"":1}"');
  });
  it('um CSV por tabela além do JSON e nome do arquivo sem acento', () => {
    const arquivos = arquivosDaExportacao({ tabelas: { colaboradores: [{ id: 1 }], ativos: [{ id: 2 }] } });
    expect(arquivos.map((a) => a.nome)).toEqual(['dados.json', 'csv/colaboradores.csv', 'csv/ativos.csv']);
    expect(nomeDaExportacao('Ação & Cia Ltda', new Date('2026-12-03T12:00:00Z'))).toBe('nexus-dados-acao-cia-ltda-2026-12-03.zip');
  });
});
