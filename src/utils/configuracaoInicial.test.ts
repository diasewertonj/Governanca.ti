import { describe, expect, it } from 'vitest';
import type { Employee } from '../types/index.ts';
import {
  baseDaConfiguracao,
  empresaZerada,
  equipeConfigurada,
  itensConfiguracaoInicial,
  resumoConfiguracao,
  rotuloCompletarCadastros,
  type DadosConfiguracao,
} from './configuracaoInicial.ts';
import { totalPessoasDaBase } from './pessoas.ts';

const pessoa = (extra: Partial<Employee>): Employee =>
  ({
    id: 'emp-x',
    matricula: 'NX-1',
    nome: 'Pessoa',
    email: 'p@empresa.com.br',
    cargo: 'Cargo',
    setorId: 'dep-ti',
    status: 'ativo',
    dataAdmissao: '2026-01-01',
    role: 'colaborador',
    ...extra,
  }) as Employee;

const admin = pessoa({ id: 'emp-admin', nome: 'Admin', role: 'ti_admin', temLogin: true });

/** Empresa recém-criada: setores semeados, termos do modelo, CNPJ do cadastro */
const empresaNova: DadosConfiguracao = {
  settings: {
    razaoSocial: 'Empresa Nova LTDA',
    cnpj: '12.345.678/0001-90',
    padraoTag: null,
    textoTermoEntrega: 'Termo modelo da plataforma',
  },
  departments: ['TI', 'RH', 'FIN', 'COM', 'OPS', 'ADM'].map((codigo) => ({ ativo: true, codigo }) as never),
  employees: [admin],
  assets: [],
};

describe('Lote 2 · configuração inicial: ordem e critérios', () => {
  it('ordem lógica: dados, setores, tag, primeiro cadastro, equipe, termos', () => {
    expect(itensConfiguracaoInicial(empresaNova).map((i) => i.chave)).toEqual([
      'dados',
      'setores',
      'tag',
      'primeiro',
      'equipe',
      'termos',
    ]);
  });

  it('empresa nova nasce com dados, setores e termos feitos — e só eles', () => {
    const feitos = itensConfiguracaoInicial(empresaNova).filter((i) => i.feito).map((i) => i.chave);
    expect(feitos).toEqual(['dados', 'setores', 'termos']);
  });

  it('primeiro cadastro aponta para a importação de pessoas', () => {
    const primeiro = itensConfiguracaoInicial(empresaNova).find((i) => i.chave === 'primeiro');
    expect(primeiro?.ir).toBe('collaborators#importar');
    expect(primeiro?.feito).toBe(false);
  });

  it('pessoa importada (ativa, colaborador, sem login) fecha o primeiro cadastro, não a equipe', () => {
    const importada = pessoa({ id: 'emp-ana', nome: 'Ana', temLogin: false });
    const itens = itensConfiguracaoInicial({ ...empresaNova, employees: [admin, importada] });
    expect(itens.find((i) => i.chave === 'primeiro')?.feito).toBe(true);
    expect(itens.find((i) => i.chave === 'equipe')?.feito).toBe(false);
    // A mesma pessoa conta na base oficial (Colaboradores/assentos/setores)
    expect(totalPessoasDaBase([admin, importada])).toBe(2);
  });

  it('equipamento importado fecha o primeiro cadastro; software não é equipamento', () => {
    const comNotebook = itensConfiguracaoInicial({ ...empresaNova, assets: [{ categoria: 'hardware' }] });
    expect(comNotebook.find((i) => i.chave === 'primeiro')?.feito).toBe(true);
    const soSoftware = itensConfiguracaoInicial({ ...empresaNova, assets: [{ categoria: 'software' }] });
    expect(soSoftware.find((i) => i.chave === 'primeiro')?.feito).toBe(false);
  });
});

describe('Lote 2 · Equipe só com pessoa ativa E login criado', () => {
  it('perfil de suporte sem login não conclui', () => {
    expect(equipeConfigurada([admin, pessoa({ role: 'ti_suporte', temLogin: false })])).toBe(false);
    expect(equipeConfigurada([admin, pessoa({ role: 'rh', temLogin: undefined })])).toBe(false);
  });

  it('suporte, RH ou Compras ativo com login conclui', () => {
    for (const role of ['ti_suporte', 'rh', 'compras'] as const) {
      expect(equipeConfigurada([admin, pessoa({ role, temLogin: true })])).toBe(true);
    }
  });

  it('desligado, externo e perfil de outra empresa (EXT-) não concluem, mesmo com login', () => {
    expect(equipeConfigurada([admin, pessoa({ role: 'ti_suporte', temLogin: true, status: 'desligado' })])).toBe(false);
    expect(equipeConfigurada([admin, pessoa({ role: 'ti_suporte', temLogin: true, tipoVinculo: 'externo' })])).toBe(false);
    expect(equipeConfigurada([admin, pessoa({ role: 'ti_suporte', temLogin: true, matricula: 'EXT-123' })])).toBe(false);
  });

  it('segundo administrador só conta com login; o primeiro sozinho não é equipe', () => {
    expect(equipeConfigurada([admin])).toBe(false);
    expect(equipeConfigurada([admin, pessoa({ role: 'ti_admin', temLogin: false })])).toBe(false);
    expect(equipeConfigurada([admin, pessoa({ role: 'ti_admin', temLogin: true })])).toBe(true);
  });

  it('férias entra (pessoa ativa da base)', () => {
    expect(equipeConfigurada([admin, pessoa({ role: 'ti_suporte', temLogin: true, status: 'ferias' })])).toBe(true);
  });
});

describe('Lote 2 · item nascido pronto não infla o checklist', () => {
  it('empresa nova: base sai da conta e o cartão abre 0 de 3, não 3 de 6', () => {
    const itens = itensConfiguracaoInicial(empresaNova);
    const base = baseDaConfiguracao(itens);
    expect(base).toEqual(['dados', 'setores', 'termos']);
    const r = resumoConfiguracao(itens, base);
    expect(r).toMatchObject({ feitos: 0, total: 3, concluida: false });
    expect(r.faltam.map((i) => i.chave)).toEqual(['tag', 'primeiro', 'equipe']);
  });

  it('item feito depois da base conta; item da base desfeito volta como falta', () => {
    const itens = itensConfiguracaoInicial({
      ...empresaNova,
      settings: { ...empresaNova.settings, padraoTag: { prefixo: 'PAT-', digitos: 4 } },
      departments: [{ ativo: true } as never],
    });
    const r = resumoConfiguracao(itens, ['dados', 'setores', 'termos']);
    // tag feita depois conta; setores (da base) apagados voltam a faltar
    expect(r.feitos).toBe(1);
    expect(r.faltam.map((i) => i.chave)).toEqual(['setores', 'primeiro', 'equipe']);
    expect(r.total).toBe(4);
  });

  it('sem base (SQL não rodado ou demonstração) conta todos os 6', () => {
    const itens = itensConfiguracaoInicial(empresaNova);
    expect(resumoConfiguracao(itens, undefined)).toMatchObject({ feitos: 3, total: 6 });
    expect(resumoConfiguracao(itens, null)).toMatchObject({ feitos: 3, total: 6 });
  });

  it('tudo feito depois da base conclui; empresa madura com base completa também', () => {
    const itens = itensConfiguracaoInicial({
      settings: {
        razaoSocial: 'Empresa LTDA',
        cnpj: '12.345.678/0001-90',
        padraoTag: { prefixo: 'PAT-', digitos: 4 },
        textoTermoEntrega: 'Termo',
      },
      departments: [{ ativo: true } as never, { ativo: true } as never],
      employees: [admin, pessoa({ role: 'ti_suporte', temLogin: true }), pessoa({ id: 'emp-ana' })],
      assets: [{ categoria: 'hardware' }],
    });
    expect(resumoConfiguracao(itens, ['dados', 'setores', 'termos'])).toMatchObject({ feitos: 3, total: 3, concluida: true });
    expect(resumoConfiguracao(itens, baseDaConfiguracao(itens))).toMatchObject({ feitos: 0, total: 0, concluida: true });
  });
});

describe('Lote 2 · "Completar cadastros · em dia" não em empresa zerada', () => {
  const zerada = { employees: [admin], assets: [], fornecedores: [], licenses: [], contratos: [] };

  it('empresa zerada: só o administrador e nenhum cadastro', () => {
    expect(empresaZerada(zerada)).toBe(true);
    expect(rotuloCompletarCadastros(0, true)).toBe('Completar cadastros');
  });

  it('com cadastro e nada pendente, em dia; com pendência, a contagem', () => {
    expect(empresaZerada({ ...zerada, employees: [admin, pessoa({})] })).toBe(false);
    expect(empresaZerada({ ...zerada, assets: [{ categoria: 'hardware' }] })).toBe(false);
    expect(empresaZerada({ ...zerada, fornecedores: [{}] })).toBe(false);
    expect(rotuloCompletarCadastros(0, false)).toBe('Completar cadastros · em dia');
    expect(rotuloCompletarCadastros(3, true)).toBe('Completar cadastros (3)');
  });
});
