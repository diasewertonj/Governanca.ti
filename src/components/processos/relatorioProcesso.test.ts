import { describe, expect, it } from 'vitest';
import type { Employee, ProcessoItem, Ticket } from '../../types/index.ts';
import { htmlRelatorioProcesso } from './relatorioProcesso.ts';

const pessoa = { id: 'emp-9', nome: 'Ana Teste', cargo: 'Analista', setorId: 'dep-1', email: 'ana@empresa.test' } as unknown as Employee;

const chamado = (tipo: 'onboarding' | 'offboarding') =>
  ({
    id: 'ch-1',
    codigo: '#CH-2026-0001',
    tipo,
    status: 'resolvido',
    colaboradorId: 'emp-9',
    solicitanteNome: 'RH',
    dataCriacao: '2026-12-01T10:00:00.000Z',
    dataAtualizacao: '2026-12-10T10:00:00.000Z',
    offboarding: { colaboradorId: 'emp-9', dataDesligamento: '2026-12-10' },
    onboarding: { nomeColaborador: 'Ana Teste', cargo: 'Analista', acessosSoftwares: ['Microsoft 365 E5'] },
  }) as unknown as Ticket;

const passo = (parcial: Partial<ProcessoItem>) =>
  ({
    id: `i-${parcial.tipo}`,
    chamadoId: 'ch-1',
    ordem: 1,
    titulo: '',
    status: 'feito',
    sugeridoPor: 'sistema',
    ...parcial,
  }) as unknown as ProcessoItem;

describe('relatório do processo', () => {
  it('desligamento lista as licenças liberadas pelo nome', () => {
    const html = htmlRelatorioProcesso(chamado('offboarding'), [pessoa], {
      itens: [
        passo({ tipo: 'liberar_licenca', titulo: 'Microsoft 365 E5', licencaId: 'lic-e5' }),
        passo({ tipo: 'liberar_licenca', titulo: 'Figma Organization', licencaId: 'lic-figma', ordem: 2 }),
        passo({ tipo: 'encerrar_recurso', titulo: 'Slack', ordem: 3 }),
      ],
      setores: [{ id: 'dep-1', nome: 'Operações' }],
      licenses: [
        { id: 'lic-e5', nome: 'Microsoft 365 E5' },
        { id: 'lic-figma', nome: 'Figma Organization' },
      ],
    });
    expect(html).toContain('Licenças liberadas');
    expect(html).toContain('Microsoft 365 E5');
    expect(html).toContain('Figma Organization');
  });

  it('admissão mostra a licença ocupada no passo da conta e no passo de licença', () => {
    const html = htmlRelatorioProcesso(chamado('onboarding'), [pessoa], {
      itens: [
        passo({ tipo: 'conta', titulo: 'Microsoft 365', identificador: 'ana@empresa.test', licencaId: 'lic-e5' }),
        passo({ tipo: 'licenca', titulo: 'Figma Organization', licencaId: 'lic-figma', ordem: 2 }),
      ],
      setores: [{ id: 'dep-1', nome: 'Operações' }],
      licenses: [
        { id: 'lic-e5', nome: 'Microsoft 365 E5' },
        { id: 'lic-figma', nome: 'Figma Organization' },
      ],
    });
    expect(html).toContain('Licença Microsoft 365 E5');
    expect(html).toContain('Licenças');
    expect(html).toContain('Figma Organization');
  });
});
