import { describe, expect, it } from 'vitest';
import {
  CATEGORIAS_ATIVO,
  camposDoTipo,
  categoriaDoTipo,
  fabricantesDoTipo,
  grupoDoTipo,
  gruposDeTipos,
  normalizarCategoria,
  rotuloCategoria,
  temMacDoTipo,
  valorCampo,
} from './categoriasAtivo.ts';
import { fabricantesDaCategoria, resumoEspecificacoes, serieOpcional, soSugerido } from './especificacoes.ts';

describe('07/12 · categorias de equipamento', () => {
  it('fabricantes só do tipo: switch mostra marcas de rede, não de notebook', () => {
    const rede = fabricantesDaCategoria('rede', 'Switch');
    expect(rede).toContain('Cisco');
    expect(rede).not.toContain('Dell');
    expect(fabricantesDaCategoria('rede', 'Projetor')).toContain('Epson');
    expect(fabricantesDaCategoria('rede', 'Projetor')).not.toContain('Cisco');
    expect(fabricantesDoTipo('rede', 'Multifuncional')).toContain('Brother');
  });

  it('campos técnicos do tipo', () => {
    expect(camposDoTipo('rede', 'Switch').map((c) => c.chave)).toContain('portas');
    expect(camposDoTipo('rede', 'Projetor').map((c) => c.chave)).toContain('lumens');
    expect(camposDoTipo('rede', 'Nobreak').map((c) => c.chave)).toEqual([
      'potenciaVa',
      'autonomiaMin',
      'tensaoNobreak',
      'quantidadeBaterias',
      'trocaBateria',
    ]);
    expect(camposDoTipo('hardware', 'Notebook').map((c) => c.chave)).toEqual(['tela']);
    expect(camposDoTipo('hardware', 'Desktop')).toEqual([]);
  });

  it('MAC só em quem vai para a rede', () => {
    expect(temMacDoTipo('rede', 'Switch')).toBe(true);
    expect(temMacDoTipo('rede', 'Nobreak')).toBe(false);
    expect(temMacDoTipo('rede', 'TV')).toBe(true);
    expect(temMacDoTipo('telefonia', 'Telefone IP')).toBe(true);
  });

  it('categoria pelo tipo e valores na ficha', () => {
    expect(categoriaDoTipo('Access point')).toBe('rede');
    expect(categoriaDoTipo('Multifuncional')).toBe('rede');
    expect(valorCampo('potenciaVa', '3000')).toBe('3000 VA');
    expect(valorCampo('trocaBateria', '2026-03-15')).toBe('15/03/2026');
    expect(resumoEspecificacoes({ tipoEquipamento: 'Switch', portas: '24', poe: 'Sim' })).toEqual([
      { rotulo: 'Tipo', valor: 'Switch' },
      { rotulo: 'Portas', valor: '24' },
      { rotulo: 'PoE', valor: 'Sim' },
    ]);
  });
});

describe('17/12 · Infraestrutura funde rede + salas e TVs + impressão', () => {
  it('abas: 4 categorias, sem Salas e TVs nem Impressão separadas', () => {
    expect(CATEGORIAS_ATIVO.map((c) => c.curto)).toEqual(['Computadores', 'Celulares', 'Periféricos', 'Infraestrutura']);
    expect(CATEGORIAS_ATIVO.find((c) => c.id === 'rede')?.usoGeral).toBe(true);
  });

  it('legado audiovisual/impressao é lido como Infraestrutura', () => {
    expect(normalizarCategoria('audiovisual')).toBe('rede');
    expect(normalizarCategoria('impressao')).toBe('rede');
    expect(normalizarCategoria('hardware')).toBe('hardware');
    expect(rotuloCategoria('audiovisual')).toBe('Infraestrutura');
    expect(rotuloCategoria('impressao')).toBe('Infraestrutura');
    // campos/fabricantes do tipo funcionam mesmo com a categoria legada gravada
    expect(camposDoTipo('audiovisual', 'Projetor').map((c) => c.chave)).toContain('tecnologiaProjetor');
    expect(fabricantesDoTipo('impressao', 'Multifuncional')).toContain('Brother');
    expect(categoriaDoTipo('TV')).toBe('rede');
    expect(categoriaDoTipo('Câmera IP')).toBe('rede');
  });

  it('tipos da Infraestrutura agrupados para o seletor', () => {
    const grupos = gruposDeTipos('rede');
    expect(grupos.map((g) => g.grupo)).toEqual(['Rede', 'CFTV e acesso', 'Salas e TVs', 'Impressão']);
    expect(grupos[1].tipos).toEqual(['Câmera IP', 'DVR/NVR', 'Controle de acesso / biometria']);
    expect(grupoDoTipo('Multifuncional')).toBe('Impressão');
    expect(gruposDeTipos('hardware')).toEqual([
      { grupo: '', tipos: ['Notebook', 'Desktop', 'All-in-one', 'Mini PC', 'Workstation', 'Servidor', 'Tablet'] },
    ]);
  });

  it('CFTV e acesso têm campos e fabricantes próprios', () => {
    expect(camposDoTipo('rede', 'Câmera IP').map((c) => c.chave)).toEqual(['resolucao', 'ipGerencia', 'poe', 'firmware']);
    expect(camposDoTipo('rede', 'DVR/NVR').map((c) => c.chave)).toContain('canais');
    expect(camposDoTipo('rede', 'Controle de acesso / biometria').map((c) => c.chave)).toEqual(['tipoLeituraAcesso', 'ipGerencia']);
    expect(fabricantesDoTipo('rede', 'Câmera IP')).toContain('Hikvision');
    expect(fabricantesDoTipo('rede', 'Controle de acesso / biometria')).toContain('Control iD');
    expect(temMacDoTipo('rede', 'Câmera IP')).toBe(true);
  });

  it('ajustes de campos por tipo', () => {
    const chaves = (c: Parameters<typeof camposDoTipo>[0], t: string) => camposDoTipo(c, t).map((x) => x.chave);
    expect(chaves('hardware', 'Tablet')).toEqual(['tela', 'armazenamento']);
    expect(chaves('hardware', 'Servidor')).toEqual(['funcaoServidor', 'raid', 'posicaoRack', 'ipGerencia']);
    expect(camposDoTipo('hardware', 'Servidor').find((c) => c.chave === 'ipGerencia')?.rotulo).toContain('iDRAC');
    expect(chaves('telefonia', 'Smartphone')).toEqual(['tela', 'saudeBateria']);
    expect(chaves('periferico', 'Dock station')).toEqual(['conexao', 'potenciaCarregamento', 'numeroTelas']);
    expect(chaves('periferico', 'Leitor de código de barras')).toContain('leituraCodigo');
    expect(chaves('rede', 'Roteador')).toContain('padraoWifi');
    expect(chaves('rede', 'Access point')).toContain('frequenciasWifi');
    expect(chaves('rede', 'Firewall')).toContain('throughputUsuarios');
    expect(chaves('rede', 'Modem')).toContain('numeroCircuito');
    expect(chaves('rede', 'Storage / NAS')).toEqual(expect.arrayContaining(['raid', 'discosInstalados', 'posicaoRack']));
    expect(chaves('rede', 'TV')).toEqual(expect.arrayContaining(['sistemaTv', 'ipGerencia']));
    expect(chaves('rede', 'Projetor')).toEqual(expect.arrayContaining(['tecnologiaProjetor', 'trocaLampada']));
    expect(chaves('rede', 'Projetor')).not.toContain('horasLampada');
    expect(chaves('rede', 'Scanner')).toEqual(expect.arrayContaining(['tipoScanner', 'resolucaoScanner']));
    expect(chaves('rede', 'Impressora de etiquetas')).toContain('ipGerencia');
    expect(temMacDoTipo('rede', 'Impressora de etiquetas')).toBe(true);
    // legado: horas da lâmpada continua legível na ficha
    expect(valorCampo('horasLampada', '1850')).toBe('1850 h');
  });

  it('tablet sugere iPadOS/Android e série opcional ampliada', () => {
    expect(soSugerido('hardware', 'Tablet', 'Apple')).toBe('iPadOS');
    expect(soSugerido('hardware', 'Tablet', 'Samsung')).toBe('Android');
    expect(soSugerido('hardware', 'Notebook', 'Apple')).toBe('macOS Sequoia 15.x');
    expect(serieOpcional('telefonia', 'Telefone fixo / sem fio')).toBe(true);
    expect(serieOpcional('rede', 'Rack')).toBe(true);
    expect(serieOpcional('rede', 'Patch panel')).toBe(true);
    expect(serieOpcional('rede', 'Tela de projeção')).toBe(true);
    expect(serieOpcional('rede', 'Switch')).toBe(false);
    expect(serieOpcional('periferico', 'Mouse')).toBe(true);
  });

  it('propriedade não aparece solta nas especificações', () => {
    const itens = resumoEspecificacoes({
      tipoEquipamento: 'Multifuncional',
      propriedade: 'Alugado',
      locadora: 'Simpress',
      fimContratoLocacao: '2027-12-31',
      suprimento: 'HP 58A',
    });
    expect(itens.map((i) => i.rotulo)).toEqual(['Tipo', 'Suprimento (toner / cartucho)']);
  });
});

describe('22/12 (achado 9): sigla da etiqueta por tipo', () => {
  it('cada tipo tem a própria sigla (fone e desktop não viram notebook)', async () => {
    const { siglaDoTipo } = await import('./categoriasAtivo.ts');
    expect(siglaDoTipo('Notebook')).toBe('NB');
    expect(siglaDoTipo('Desktop')).toBe('DT');
    expect(siglaDoTipo('Fone de ouvido')).toBe('FON');
    expect(siglaDoTipo('Headset')).toBe('FON');
    expect(siglaDoTipo('Webcam')).toBe('CAM');
    expect(siglaDoTipo('')).toBe('');
    expect(siglaDoTipo('Leitor biométrico')).toBe('');
  });
});