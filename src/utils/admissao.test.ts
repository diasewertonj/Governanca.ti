import { describe, expect, it } from 'vitest';
import type { SoftwareLicense } from '../types/index.ts';
import { assentosLivres, descricaoAdmissao, licencaDaConta, normalizarNome, sugestoesLicencasAdmissao } from './admissao.ts';

const lic = (id: string, nome: string, total = 10, usados = 3) =>
  ({ id, nome, assentosTotais: total, assentosAlocados: usados, colaboradoresIds: [] }) as unknown as SoftwareLicense;

describe('descrição curta da admissão', () => {
  it('nome, cargo, setor, início e gestor', () => {
    expect(descricaoAdmissao({ nome: 'Tiana de Souza', cargo: 'Analista', setor: 'Faturamento', inicio: '16/11/2026', gestor: 'Ana' })).toBe(
      'Admissão de Tiana de Souza · Analista · Faturamento. Início em 16/11/2026; gestor: Ana.'
    );
    expect(descricaoAdmissao({ nome: 'Bia', cargo: 'Dev', inicio: '01/12/2026' })).toBe('Admissão de Bia · Dev. Início em 01/12/2026.');
  });
});

describe('conta ↔ licença', () => {
  const licencas = [lic('m', 'Microsoft 365 E5 Enterprise'), lic('g', 'Google Workspace Enterprise Plus'), lic('s', 'Slack')];
  it('normaliza acentos e pontuação', () => expect(normalizarNome('Área-Fiscal 365!')).toBe('area fiscal 365'));
  it('casa pelo nome exato ou pelo começo do nome', () => {
    expect(licencaDaConta('Slack', licencas)?.id).toBe('s');
    expect(licencaDaConta('Microsoft 365', licencas)?.id).toBe('m');
    expect(licencaDaConta('google workspace', licencas)?.id).toBe('g');
  });
  it('não chuta: sem correspondência ou ambígua', () => {
    expect(licencaDaConta('VPN', licencas)).toBeUndefined();
    expect(licencaDaConta('Microsoft', [lic('a', 'Microsoft 365'), lic('b', 'Microsoft Teams Rooms')])).toBeUndefined();
    expect(licencaDaConta('', licencas)).toBeUndefined();
  });
  it('assentos livres', () => {
    expect(assentosLivres({ assentosTotais: 5, assentosAlocados: 5 })).toBe(0);
    expect(assentosLivres({ assentosTotais: 5, assentosAlocados: 2 })).toBe(3);
  });
});

describe('sugestões de licenças da admissão', () => {
  it('só ativas com assento livre, em ordem alfabética', () => {
    const lista = [
      lic('1', 'Slack Business+', 10, 3),
      lic('2', 'Figma', 5, 5), // lotada
      { ...lic('3', 'GitHub Enterprise', 10, 2), status: 'inativa' as const },
      lic('4', 'Microsoft 365 E5', 20, 19),
      lic('5', 'Adobe Creative Cloud', 4, 0),
    ];
    expect(sugestoesLicencasAdmissao(lista).map((l) => l.id)).toEqual(['5', '4', '1']);
  });
  it('sem licença disponível: lista vazia (a tela orienta a pedir para a T.I.)', () => {
    expect(sugestoesLicencasAdmissao([])).toEqual([]);
    expect(sugestoesLicencasAdmissao([lic('1', 'Figma', 2, 2)])).toEqual([]);
  });
});
