// Volume: carga extra (500 equipamentos, 200 pessoas, 1.000 chamados) e tempo das telas principais.
// Os dados extras entram direto no banco LOCAL e são apagados no fim.
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { abrirMenu, ambiente, entrar, mostrarItem } from '../apoio/comum';

const container = (ambiente as unknown as { container: string }).container;
const psql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-q', '-tA', '-c', sql], { encoding: 'utf8' }).trim();

/** Carga em massa sem os gatilhos que dependem do login (só nesta sessão do psql). */
const carga = (sql: string) => psql('set session_replication_role = replica; ' + sql);

const LIMITE_MS = 8000;

test('volume: listas, busca e Início seguem rápidos com 500 equipamentos, 200 pessoas e 1.000 chamados', async ({ page }) => {
  test.setTimeout(240_000);
  try {
    carga(`insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, empresa_id)
      select 'vol-a'||g, 'VOL-'||lpad(g::text,4,'0'), 'Notebook volume '||g, 'hardware', 'Dell', 'Latitude', 'VOLSN'||g, 'disponivel', 'Estoque de T.I.', 'emp-0001' from generate_series(1,500) g`);
    carga(`insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, tipo_vinculo, empresa_id)
      select 'vol-c'||g, 'VOL'||g, 'Pessoa Volume '||g, 'vol'||g||'@demo.e2e.test', 'Analista', 'dep-com', 'ativo', 'colaborador', '2025-01-10', 'colaborador', 'emp-0001' from generate_series(1,200) g`);
    carga(`insert into public.chamados (id, codigo, titulo, descricao, tipo, categoria, prioridade, status, solicitante_id, solicitante_nome, solicitante_email, solicitante_cargo, solicitante_setor_nome, empresa_id)
      select 'vol-t'||g, 'VOL-'||g, 'Chamado de volume '||g, 'Descrição '||g, 'suporte', 'Hardware / Equipamento', 'media', 'aberto', 'e2e-colab', 'Clara Colaboradora', 'clara@demo.e2e.test', 'Vendedora', 'Comercial', 'emp-0001' from generate_series(1,1000) g`);

    const tempos: Record<string, number> = {};
    const t0 = Date.now();
    await entrar(page, 'admin');
    await expect(await mostrarItem(page, 'Equipamentos', 'Inventário')).toBeVisible();
    tempos['entrar + Início'] = Date.now() - t0;

    const medir = async (nome: string, item: RegExp, grupo: string | undefined, depois: () => Promise<void>) => {
      const t = Date.now();
      await abrirMenu(page, item, grupo);
      await depois();
      tempos[nome] = Date.now() - t;
    };
    await medir('Hardware (lista)', /^Equipamentos/, 'Inventário', () => expect(page.getByText('VOL-0001').first()).toBeVisible({ timeout: 30_000 }));
    const tb = Date.now();
    await page.getByPlaceholder(/Buscar patrimônio/).fill('VOL-0420');
    await expect(page.getByText('VOL-0420').first()).toBeVisible({ timeout: 15_000 });
    tempos['Hardware (busca)'] = Date.now() - tb;
    await medir('Colaboradores (lista)', /^Colaboradores/, 'Pessoas', () => expect(page.getByText('Pessoa Volume 1', { exact: false }).first()).toBeVisible({ timeout: 30_000 }));
    await medir('Chamados (lista)', /^Chamados/, 'Atendimento', () => expect(page.getByText('Chamado de volume').first()).toBeVisible({ timeout: 30_000 }));
    await medir('Início', /^Início/, undefined, () => expect(page.getByText('Fila de hoje', { exact: false }).first()).toBeVisible({ timeout: 30_000 }));

    console.log('TEMPOS>>>' + JSON.stringify(tempos));
    for (const [tela, ms] of Object.entries(tempos)) expect(ms, `${tela} demorou ${ms} ms`).toBeLessThan(LIMITE_MS);
  } finally {
    psql("delete from public.chamados where id like 'vol-t%'");
    psql("delete from public.ativos where id like 'vol-a%'");
    psql("delete from public.colaboradores where id like 'vol-c%'");
  }
});
