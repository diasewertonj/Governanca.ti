import { describe, expect, it } from 'vitest';
import { armazenamentoComUnidade, capacidadeComUnidade, resumoEspecificacoes, textoDisco, textoProcessador } from './especificacoes.ts';

describe('textoProcessador sem duplicar partes sobrepostas (achado 17/12)', () => {
  it('casos normais', () => {
    expect(textoProcessador({ cpuFabricante: 'Intel', cpuLinha: 'Core i7', cpuModelo: '1265U' })).toBe('Intel Core i7-1265U');
    expect(textoProcessador({ cpuFabricante: 'AMD', cpuLinha: 'Ryzen 7', cpuModelo: '7840U' })).toBe('AMD Ryzen 7 7840U');
    expect(textoProcessador({ cpuFabricante: 'Apple', cpuLinha: 'M3 Pro' })).toBe('Apple M3 Pro');
    expect(textoProcessador({ cpuFabricante: 'Intel', cpuLinha: 'Xeon', cpuModelo: 'E-2314' })).toBe('Intel Xeon E-2314');
  });

  it('modelo já traz a linha', () => {
    expect(textoProcessador({ cpuFabricante: 'Intel', cpuLinha: 'Xeon', cpuModelo: 'Xeon E-2314' })).toBe('Intel Xeon E-2314');
    expect(textoProcessador({ cpuFabricante: 'Intel', cpuLinha: 'Core i7', cpuModelo: 'i7-1265U' })).toBe('Intel Core i7-1265U');
    expect(textoProcessador({ cpuFabricante: 'AMD', cpuLinha: 'Ryzen 7', cpuModelo: 'Ryzen 7 7840U' })).toBe('AMD Ryzen 7 7840U');
  });

  it('linha já traz o modelo e fabricante repetido', () => {
    expect(textoProcessador({ cpuFabricante: 'Intel', cpuLinha: 'Xeon E-2314', cpuModelo: 'E-2314' })).toBe('Intel Xeon E-2314');
    expect(textoProcessador({ cpuFabricante: 'Xeon', cpuLinha: 'Xeon', cpuModelo: 'E-2314' })).toBe('Xeon E-2314');
  });

  it('texto legado já duplicado é limpo no resumo', () => {
    const itens = resumoEspecificacoes({ processador: 'Xeon Xeon E-2314 E-2314' });
    expect(itens.find((i) => i.rotulo === 'Processador')?.valor).toBe('Xeon E-2314');
  });
});

describe('capacidade do disco com unidade (achado 17/12)', () => {
  it('número puro ganha GB e unidade colada ganha espaço', () => {
    expect(capacidadeComUnidade('250')).toBe('250 GB');
    expect(capacidadeComUnidade('512GB')).toBe('512 GB');
    expect(capacidadeComUnidade('1TB')).toBe('1 TB');
    expect(capacidadeComUnidade('512 GB')).toBe('512 GB');
    expect(capacidadeComUnidade('')).toBe('');
    expect(textoDisco({ discoTipo: 'SSD NVMe', discoCapacidade: '250' })).toBe('SSD NVMe 250 GB');
  });

  it('texto legado de armazenamento ganha a unidade', () => {
    expect(armazenamentoComUnidade('SSD NVMe 250')).toBe('SSD NVMe 250 GB');
    expect(armazenamentoComUnidade('SSD NVMe 512 GB')).toBe('SSD NVMe 512 GB');
    expect(armazenamentoComUnidade('1TB')).toBe('1 TB');
    const itens = resumoEspecificacoes({ armazenamento: 'SSD NVMe 250' });
    expect(itens.find((i) => i.rotulo === 'Armazenamento')?.valor).toBe('SSD NVMe 250 GB');
  });
});
