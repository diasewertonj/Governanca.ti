// Por perfil: o menu certo, o que vê e a recusa do que não pode (na tela e no banco).
import { expect, test } from '@playwright/test';
import { abrirMenu, clienteDe, entrar, expandirMenu, menu, mostrarItem, type Perfil } from '../apoio/comum';

// (a Olga, "desligada", é colaboradora comum usada só no desligamento completo — spec 16)
const MENUS: Record<Exclude<Perfil, 'plataforma' | 'desligada'>, { tem: string[]; naoTem: string[] }> = {
  // A fonte da verdade é src/utils/navegacao.ts (menuDoPapel). O admin é também o responsável pela conta.
  // Lote 3 (item 1): Imobilizado, inventário e relatório contábil viraram uma tela só, "Patrimônio e contábil"
  admin: {
    tem: ['Chamados', 'Equipamentos', 'Patrimônio e contábil', 'Contratos', 'Visão financeira', 'Relatórios', 'Empresa e configurações', 'Pessoas e acessos', 'Minha conta'],
    naoTem: ['Plataforma', 'Meus chamados', 'Inventário físico', 'Saúde financeira', 'Planejamento', 'Gastos e notas fiscais', 'Imobilizado'],
  },
  suporte: {
    tem: ['Chamados', 'Equipamentos', 'Softwares e licenças', 'Linhas telefônicas', 'Pedidos de compra', 'Material de apoio'],
    naoTem: ['Visão financeira', 'Relatórios', 'Pessoas e acessos', 'Empresa e configurações', 'Patrimônio e contábil', 'Minha conta'],
  },
  rh: {
    tem: ['Admissões e desligamentos', 'Colaboradores', 'Pedidos de compra', 'Meus chamados'],
    naoTem: ['Chamados', 'Equipamentos', 'Gastos e notas fiscais', 'Pessoas e acessos', 'Patrimônio e contábil'],
  },
  compras: {
    tem: ['Pedidos de compra', 'Visão financeira', 'Fornecedores', 'Relatórios', 'Patrimônio e contábil'],
    naoTem: ['Chamados', 'Equipamentos', 'Pessoas e acessos', 'Softwares e licenças', 'Gastos e notas fiscais', 'Planejamento', 'Admissões e desligamentos'],
  },
  gestor: { tem: ['Meu perfil', 'Meus chamados', 'Pedidos de compra', 'Custos do meu setor'], naoTem: ['Chamados', 'Equipamentos', 'Colaboradores'] },
  colaborador: { tem: ['Meu perfil', 'Meus chamados', 'Pedidos de compra'], naoTem: ['Custos do meu setor', 'Chamados', 'Equipamentos', 'Colaboradores'] },
  externo: { tem: ['Meu perfil', 'Meus chamados'], naoTem: ['Chamados', 'Equipamentos', 'Colaboradores', 'Custos do meu setor'] },
  multi: { tem: ['Chamados', 'Equipamentos'], naoTem: ['Pessoas e acessos', 'Visão financeira'] },
};

test.describe('Menu de cada perfil', () => {
  for (const [perfil, esperado] of Object.entries(MENUS) as [keyof typeof MENUS, (typeof MENUS)[keyof typeof MENUS]][]) {
    test(perfil, async ({ page }) => {
      await entrar(page, perfil);
      const m = menu(page);
      await expect(m).toBeVisible();
      for (const item of esperado.tem) await expect(await mostrarItem(page, item), `${perfil} deve ver "${item}"`).toBeVisible();
      // Todos os grupos abertos: o que não aparece não está só escondido
      await expandirMenu(page);
      for (const item of esperado.naoTem) await expect(m.getByRole('button', { name: item, exact: true }), `${perfil} não deve ver "${item}"`).toHaveCount(0);
    });
  }

  test('grupos: fechados no login, lembrados na sessão e fechados de novo depois de sair', async ({ page }) => {
    await entrar(page, 'admin');
    const titulo = (nome: string) => menu(page).getByRole('button', { name: nome, exact: true });
    // O Início não tem grupo: nenhum título aberto
    await expect(titulo('Atendimento')).toHaveAttribute('aria-expanded', 'false');
    await expect(menu(page).locator('nav button[aria-expanded="true"]')).toHaveCount(0);
    await expect(titulo('Chamados')).toHaveCount(0);

    await titulo('Pessoas').click();
    await expect(titulo('Pessoas')).toHaveAttribute('aria-expanded', 'true');
    await page.reload();
    await expect(titulo('Pessoas')).toHaveAttribute('aria-expanded', 'true');
    await expect(titulo('Atendimento')).toHaveAttribute('aria-expanded', 'false');

    await page.getByRole('button', { name: 'Abrir menu da conta' }).click();
    await page.getByRole('menuitem', { name: 'Sair' }).click();
    await expect(menu(page)).toHaveCount(0);
    await entrar(page, 'admin');
    await expect(titulo('Pessoas')).toHaveAttribute('aria-expanded', 'false');
  });

  test('grupos: no login só o da tela atual vem aberto', async ({ page }) => {
    await entrar(page, 'colaborador');
    await expect(menu(page).getByRole('button', { name: 'Minha área', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await expect(menu(page).getByRole('button', { name: 'Conhecimento', exact: true })).toHaveAttribute('aria-expanded', 'false');
  });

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
    await abrirMenu(page, 'Meu perfil', 'Minha área');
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
