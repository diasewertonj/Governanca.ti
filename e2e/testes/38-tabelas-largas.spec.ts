// 29/12: tabela mais larga que a tela cortava as últimas colunas e os botões (utils/tabelasLargas.ts).
// Em notebook pequeno, a tabela rola para o lado e a coluna de ações fica sempre à vista.
import { expect, test } from '@playwright/test';
import { abrirMenu, entrar } from '../apoio/comum';

for (const largura of [1280, 1024]) {
  test(`orçamento e gastos em ${largura} px: botões à vista e nenhuma coluna perdida`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 768 });
    await entrar(page, 'admin');
    for (const tela of ['Orçamento detalhado', 'Gastos e notas fiscais']) {
      await abrirMenu(page, 'Visão financeira', 'Custos da T.I.');
      await page.getByRole('button', { name: tela, exact: true }).click();
      const caixa = page.locator('.cartao-tabela').first();
      await expect(caixa.locator('td.col-acoes button').first(), tela).toBeVisible();
      await expect
        .poll(
          () =>
            caixa.evaluate((c) => {
              const lim = c.getBoundingClientRect();
              const botao = c.querySelector('td.col-acoes button')!.getBoundingClientRect();
              const cabe = c.scrollWidth <= c.clientWidth + 1;
              return { botaoAVista: botao.right <= lim.right + 1 && botao.left >= lim.left, alcancavel: cabe || getComputedStyle(c).overflowX === 'auto' };
            }),
          { message: `${tela} em ${largura} px` }
        )
        .toEqual({ botaoAVista: true, alcancavel: true });
    }
  });
}
