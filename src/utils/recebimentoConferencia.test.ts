import { describe, expect, it } from 'vitest';
import type { Asset } from '../types/index.ts';
import { customFieldsDaConfig, garantiaDeAtivoIgual, nomeDivergente, tipoDoNome } from './itemPedido.ts';
import { lerEspecificacoes } from './especificacoes.ts';

describe('recebimento com conferência (seção 36)', () => {
  it('grava a configuração nas chaves do cadastro de ativo', () => {
    const cf = customFieldsDaConfig({ Processador: 'Core i5-1135G7', 'Memória': '16 GB', Armazenamento: 'SSD 512 GB', Tela: '15,6"' }, 'Notebook');
    expect(cf).toMatchObject({
      tipoEquipamento: 'Notebook',
      processador: 'Intel Core i5-1135G7',
      processadorFabricante: 'Intel',
      processadorLinha: 'Core i5',
      memoriaRam: '16',
      armazenamento: 'SSD 512 GB',
      armazenamentoCapacidade: '512 GB',
      tela: '15,6"',
    });
    // "SSD" sem NVMe/SATA: o tipo não é inventado
    expect(cf.armazenamentoTipo).toBeUndefined();
    // O cadastro de ativo lê de volta as partes
    expect(lerEspecificacoes(cf)).toMatchObject({ cpuFabricante: 'Intel', cpuLinha: 'Core i5', memoriaGb: '16' });
  });
  it('mantém o texto quando não reconhece e ignora campos vazios', () => {
    const cf = customFieldsDaConfig({ Processador: 'Snapdragon 8 Gen 3', 'Memória': '8 GB LPDDR5', Armazenamento: '' });
    expect(cf).toMatchObject({ processador: 'Qualcomm Snapdragon 8 Gen 3', memoriaRam: '8', memoriaTipo: 'LPDDR5' });
    expect(cf.armazenamento).toBeUndefined();
    expect(customFieldsDaConfig({})).toEqual({});
  });
  it('acusa nome diferente de marca e modelo', () => {
    expect(nomeDivergente('Notebook Gamer Alienware 15', 'Dell', 'Vostro 2501')).toBe(true);
    expect(nomeDivergente('Notebook Dell Vostro 2501 · i5', 'Dell', 'Vostro 2501')).toBe(false);
    expect(nomeDivergente('Notebook', 'Dell', '')).toBe(false);
    expect(tipoDoNome('Notebook Gamer Alienware 15')).toBe('Notebook');
    expect(tipoDoNome('Mouse sem fio', 'periferico')).toBe('Mouse');
  });
  it('usa o prazo de garantia de um ativo igual', () => {
    const a = { tag: '#PAT-1', marca: 'Dell', modelo: 'Vostro 2501', fiscal: { dataAquisicao: '2025-01-10', dataGarantia: '2028-01-10' } } as unknown as Asset;
    expect(garantiaDeAtivoIgual([a], 'dell', 'Vostro 2501')).toEqual({ meses: 36, tag: '#PAT-1' });
    expect(garantiaDeAtivoIgual([a], 'Dell', 'Latitude')).toBeUndefined();
  });
});
