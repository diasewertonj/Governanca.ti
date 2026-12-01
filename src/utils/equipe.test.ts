import { describe, expect, it } from 'vitest';
import { agruparEquipe, pessoasDaEquipe, type LinhaEquipe } from './equipe.ts';
import type { Employee } from '../types/index.ts';

const linha = (colaborador_id: string, empresa_nome: string, extra: Partial<LinhaEquipe> = {}): LinhaEquipe => ({
  colaborador_id,
  empresa_id: `id-${empresa_nome}`,
  empresa_nome,
  papel: 'ti_suporte',
  propria: false,
  admin_conta: false,
  ...extra,
});
const pessoa = (id: string, nome: string, extra: Partial<Employee> = {}) => ({ id, nome, status: 'ativo', role: 'colaborador', ...extra }) as Employee;

describe('13.3 · agruparEquipe', () => {
  it('agrupa por pessoa com a empresa do cadastro primeiro e as outras por nome', () => {
    const m = agruparEquipe([
      linha('a', 'Onkos'),
      linha('a', 'Lab'),
      linha('a', 'Dunker IT', {
        propria: true,
        papel: 'ti_admin',
        admin_conta: true,
      }),
    ]);
    expect(m.get('a')?.acessos.map((x) => x.empresaNome)).toEqual(['Dunker IT', 'Lab', 'Onkos']);
    expect(m.get('a')?.adminConta).toBe(true);
  });
  it('sem linhas, ninguém', () => {
    expect(agruparEquipe([]).size).toBe(0);
  });
});

describe('13.3 · pessoasDaEquipe', () => {
  const equipe = agruparEquipe([
    linha('adm', 'Dunker IT', {
      propria: true,
      papel: 'ti_admin',
      admin_conta: true,
    }),
    linha('rh', 'Dunker IT', { propria: true, papel: 'rh' }),
    linha('rh', 'Onkos', { papel: 'rh' }),
    linha('colab', 'Dunker IT', { propria: true, papel: 'colaborador' }),
  ]);
  const lista = pessoasDaEquipe(
    [
      pessoa('colab', 'Ana'),
      pessoa('sup', 'Bruna', { role: 'ti_suporte' }),
      pessoa('rh', 'Carla', { role: 'rh' }),
      pessoa('adm', 'Zeca', { role: 'ti_admin' }),
      pessoa('saiu', 'Davi', { role: 'ti_suporte', status: 'desligado' }),
    ],
    equipe
  );
  it('mostra a equipe de T.I. e quem atua em outra empresa; administrador da conta primeiro', () => {
    expect(lista.map((e) => e.id)).toEqual(['adm', 'sup', 'rh']);
  });
  it('deixa de fora colaborador sem acesso a outra empresa e desligado', () => {
    expect(lista.some((e) => e.id === 'colab' || e.id === 'saiu')).toBe(false);
  });
});
