// Por perfil: o menu certo, o que vê e a recusa do que não pode (na tela e no banco).
import { expect, test } from '@playwright/test';
import { clienteDe, entrar, menu, type Perfil } from '../apoio/comum';

const MENUS: Record<Exclude<Perfil, 'plataforma'>, { tem: string[]; naoTem: string[] }> = {
  admin: {
    tem: ['Chamados', 'Equipamentos', 'Contratos', 'Gastos e notas fiscais', 'Visão geral', 'Pessoas e acessos', 'Empresa e configurações'],
    naoTem: ['Plataforma', 'Meus chamados'],
  },
  suporte: {
    tem: ['Chamados', 'Equipamentos', 'Softwares e licenças', 'Linhas telefônicas', 'Pedidos de compra'],
    naoTem: ['Gastos e notas fiscais', 'Visão geral', 'Pessoas e acessos', 'Empresa e configurações', 'Imobilizado', 'Inventário físico'],
  },
  rh: { tem: ['Admissões e desligamentos', 'Colaboradores', 'Meus chamados'], naoTem: ['Chamados', 'Equipamentos', 'Gastos e notas fiscais', 'Pessoas e acessos', 'Imobilizado'] },
  compras: {
    tem: ['Pedidos de compra', 'Gastos e notas fiscais', 'Fornecedores', 'Orçamento e projeção', 'Equipamentos de T.I.', 'Imobilizado', 'Relatório contábil'],
    naoTem: ['Chamados', 'Equipamentos', 'Pessoas e acessos', 'Softwares e licenças'],
  },
  gestor: { tem: ['Meus equipamentos', 'Meus chamados', 'Pedidos de compra', 'Custos do meu setor'], naoTem: ['Chamados', 'Equipamentos', 'Colaboradores'] },
  colaborador: { tem: ['Meus equipamentos', 'Meus chamados', 'Pedidos de compra'], naoTem: ['Custos do meu setor', 'Chamados', 'Equipamentos', 'Colaboradores'] },
  externo: { tem: ['Meus equipamentos', 'Meus chamados'], naoTem: ['Chamados', 'Equipamentos', 'Colaboradores', 'Custos do meu setor'] },
  multi: { tem: ['Chamados', 'Equipamentos'], naoTem: ['Pessoas e acessos', 'Visão geral'] },
};

test.describe('Menu de cada perfil', () => {
  for (const [perfil, esperado] of Object.entries(MENUS) as [keyof typeof MENUS, (typeof MENUS)[keyof typeof MENUS]][]) {
    test(perfil, async ({ page }) => {
      await entrar(page, perfil);
      const m = menu(page);
      await expect(m).toBeVisible();
      for (const item of esperado.tem) await expect(m.getByRole('button', { name: item, exact: true }), `${perfil} deve ver "${item}"`).toBeVisible();
      for (const item of esperado.naoTem) await expect(m.getByRole('button', { name: item, exact: true }), `${perfil} não deve ver "${item}"`).toHaveCount(0);
    });
  }

  test('dono da plataforma: só o painel da plataforma, sem dados dos clientes', async ({ page }) => {
    await entrar(page, 'plataforma');
    await expect(page.getByRole('tab', { name: /Contas/ })).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
    const banco = await clienteDe('plataforma');
    const { data } = await banco.from('ativos').select('id');
    expect(data ?? [], 'plataforma não lê ativos de cliente').toHaveLength(0);
  });
});

test.describe('Recusa no banco (a tela não é a única barreira)', () => {
  test('colaborador vê só o próprio equipamento e não se promove', async ({ page }) => {
    await entrar(page, 'colaborador');
    await menu(page).getByRole('button', { name: 'Meus equipamentos', exact: true }).click();
    await expect(page.getByText('E2E-NB-003').first()).toBeVisible();
    await expect(page.getByText('E2E-NB-001')).toHaveCount(0);
    const banco = await clienteDe('colaborador');
    const { data: ativos } = await banco.from('ativos').select('id');
    expect(ativos ?? [], 'a tabela de ativos é só da T.I.').toHaveLength(0);
    const { data: alterado } = await banco.from('colaboradores').update({ role: 'ti_admin' }).eq('id', 'e2e-colab').select('id');
    expect(alterado ?? [], 'update do próprio papel não pode passar').toHaveLength(0);
    const { data: papel } = await banco.rpc('meu_papel');
    expect(papel).toBe('colaborador');
  });

  test('compras não cadastra equipamento', async () => {
    const banco = await clienteDe('compras');
    const { error } = await banco.from('ativos').insert({
      id: 'e2e-invasor', tag: 'X-1', nome: 'x', categoria: 'hardware', marca: 'x', modelo: 'x', serial_number: 'X-1', status: 'disponivel', localizacao_fisica: 'x',
    });
    expect(error, 'insert de ativo por Compras deve ser recusado').not.toBeNull();
  });

  test('RH e colaborador não leem faturas', async () => {
    for (const p of ['rh', 'colaborador', 'externo'] as Perfil[]) {
      const { data } = await (await clienteDe(p)).from('faturas').select('id');
      expect(data ?? [], `${p} não lê faturas`).toHaveLength(0);
    }
  });

  test('suporte não muda papel de ninguém', async () => {
    const banco = await clienteDe('suporte');
    const { data } = await banco.from('colaboradores').update({ role: 'ti_admin' }).eq('id', 'e2e-colab').select('id');
    expect(data ?? []).toHaveLength(0);
  });

  test('isolamento: a Demo Ltda nunca lê a Filial Norte', async () => {
    for (const p of ['admin', 'suporte', 'colaborador'] as Perfil[]) {
      const { data } = await (await clienteDe(p)).from('ativos').select('id').eq('id', 'ast-norte-1');
      expect(data ?? [], `${p} não pode ver ativo da outra empresa`).toHaveLength(0);
    }
  });
});
