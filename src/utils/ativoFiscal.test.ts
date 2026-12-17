import { describe, expect, it } from 'vitest';
import { erroCnpjFornecedor, linkNotaDrive, numeroFiscal } from './ativoFiscal.ts';
import { aplicarMascara, cnpjValido, formatarCnpj } from './mascaras.ts';
import { formatCurrency, formatDate } from './formatters.ts';
import { CHAVE_CONSERVACAO, CHAVE_PATRIMONIO_ANTIGO, resumoEspecificacoes } from './especificacoes.ts';
import { COLUNAS_EQUIPAMENTO } from './exportarInventario.ts';
import type { Asset } from '../types/index.ts';

describe('CNPJ do fornecedor (máscara e validação)', () => {
  it('formata enquanto digita e aceita o que veio formatado da planilha', () => {
    expect(formatarCnpj('03007331001032')).toBe('03.007.331/0010-32');
    expect(aplicarMascara('cnpj', '03.007.331/0010-32')).toBe('03.007.331/0010-32');
    expect(aplicarMascara('cnpj', '0300733')).toBe('03.007.33');
  });

  it('valida os dígitos verificadores', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true);
    expect(cnpjValido('11.222.333/0001-82')).toBe(false);
  });

  it('bloqueia salvar só quando preenchido, inválido e diferente do gravado', () => {
    expect(erroCnpjFornecedor('')).toBeNull();
    expect(erroCnpjFornecedor('11.222.333/0001-81')).toBeNull();
    expect(erroCnpjFornecedor('11.222.333/0001-82')).toMatch(/dígitos verificadores/);
    expect(erroCnpjFornecedor('11.222.333/0001')).toMatch(/14 caracteres/);
    // Dado importado com dígito errado não trava a edição do resto do equipamento
    expect(erroCnpjFornecedor('11.222.333/0001-82', '11222333000182')).toBeNull();
  });
});

describe('números e links da nota', () => {
  it('lê o IPI em número ou texto', () => {
    expect(numeroFiscal(691.18)).toBe(691.18);
    expect(numeroFiscal('691.18')).toBe(691.18);
    expect(numeroFiscal('2431,18')).toBe(2431.18);
    expect(numeroFiscal('R$ 1.234,56')).toBe(1234.56);
    expect(numeroFiscal('')).toBeUndefined();
    expect(numeroFiscal(undefined)).toBeUndefined();
    expect(numeroFiscal('abc')).toBeUndefined();
  });

  it('mostra BRL e datas dd/mm/aaaa', () => {
    expect(formatCurrency(numeroFiscal('691.18') as number).replace(/\s/g, ' ')).toBe('R$ 691,18');
    expect(formatDate('2023-01-27')).toBe('27/01/2023');
  });

  it('monta o link do Drive só com id válido', () => {
    expect(linkNotaDrive('1_0hGHJum08uWCMVukEP9q1lMwRlquIQT')).toBe('https://drive.google.com/file/d/1_0hGHJum08uWCMVukEP9q1lMwRlquIQT/view');
    expect(linkNotaDrive('')).toBeNull();
    expect(linkNotaDrive(undefined)).toBeNull();
    expect(linkNotaDrive('abc/../x?y=1')).toBeNull();
    expect(linkNotaDrive('javascript:alert(1)')).toBeNull();
  });
});

describe('campos da planilha na ficha e na exportação', () => {
  const ativo = {
    id: 'a1',
    tag: 'ONK-001',
    nome: 'Notebook',
    categoria: 'hardware',
    customFields: { [CHAVE_CONSERVACAO]: 'Bom', [CHAVE_PATRIMONIO_ANTIGO]: '00123' },
    fiscal: {
      numeroNF: '4821',
      chaveAcesso44: '',
      valorCompra: 5299.02,
      fornecedor: 'Fornecedor X',
      dataAquisicao: '2023-01-27',
      dataGarantia: '',
      serieNF: '1',
      dataEmissaoNF: '2023-01-27',
      cnpjFornecedor: '11222333000181',
      ipi: '691.18',
      arquivoNFDrive: '1_0hGHJum08uWCMVukEP9q1lMwRlquIQT',
    },
  } as unknown as Asset;

  it('conservação e patrimônio antigo não aparecem soltos nas especificações', () => {
    expect(resumoEspecificacoes(ativo.customFields).map((e) => e.rotulo)).not.toContain(CHAVE_CONSERVACAO);
    expect(resumoEspecificacoes(ativo.customFields).map((e) => e.rotulo)).not.toContain(CHAVE_PATRIMONIO_ANTIGO);
  });

  it('exportação traz as colunas novas', () => {
    const c = { pessoas: [], areas: [], contratos: [], limite: 1200, veValores: true };
    const valor = (chave: string) => COLUNAS_EQUIPAMENTO.find((col) => col.chave === chave)?.valor(ativo, c);
    expect(valor('conservacao')).toBe('Bom');
    expect(valor('patrimonioAntigo')).toBe('00123');
    expect(valor('serieNf')).toBe('1');
    expect(valor('emissaoNf')).toBe('2023-01-27');
    expect(valor('cnpjFornecedor')).toBe('11.222.333/0001-81');
    expect(valor('ipi')).toBe(691.18);
    expect(valor('linkNf')).toContain('drive.google.com/file/d/');
  });
});
