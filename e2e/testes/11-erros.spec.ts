// Situações de erro: sessão expirada com formulário aberto, conta suspensa (só leitura)
// e limite do plano (bloqueio no banco). Só no Supabase local (docker exec no container do banco).
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ambiente, clienteDe, entrar, menu } from '../apoio/comum';

const container = (ambiente as unknown as { container: string }).container;
const psql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-q', '-tA', '-c', sql], { encoding: 'utf8' }).trim();

const novoAtivo = (n: string) => ({ id: `lim-${n}`, tag: `LIM-${n}`, nome: `Equipamento de limite ${n}`, categoria: 'hardware', status: 'disponivel', empresa_id: 'emp-0001' });

test('conta suspensa: a T.I. só lê, não grava (recusa no banco)', async () => {
  try {
    psql("update public.contas set situacao='suspensa' where id='conta-0001'");
    const admin = await clienteDe('admin');
    const { error } = await admin.from('ativos').insert(novoAtivo(`s${Date.now()}`));
    expect(error, 'conta suspensa não pode cadastrar equipamento').not.toBeNull();
    const leitura = await admin.from('ativos').select('id').limit(1);
    expect(leitura.error, 'mas continua podendo ler').toBeNull();
  } finally {
    psql("update public.contas set situacao='ativa' where id='conta-0001'");
  }
});

test('limite do plano: ao chegar no limite de equipamentos o banco recusa o próximo', async () => {
  try {
    const total = Number(psql("select count(*) from public.ativos where empresa_id in (select id from public.empresas where conta_id='conta-0001')"));
    psql(`insert into public.planos (id, nome, limite_ativos, limite_empresas, limite_usuarios, ativo, ordem) values ('e2e-mini','E2E mini',${total},5,50,true,99) on conflict (id) do update set limite_ativos=${total}`);
    psql("update public.contas set plano='e2e-mini' where id='conta-0001'");
    const admin = await clienteDe('admin');
    const { error } = await admin.from('ativos').insert(novoAtivo(`p${Date.now()}`));
    expect(error, 'no limite do plano o cadastro é recusado').not.toBeNull();
    console.log('MSG-LIMITE>>>' + (error?.message ?? ''));
  } finally {
    psql("update public.contas set plano='interno' where id='conta-0001'");
    psql("delete from public.planos where id='e2e-mini'");
  }
});

test('sessão expirada com o formulário aberto: o texto digitado não se perde', async ({ page }) => {
  await entrar(page, 'colaborador');
  await page.getByRole('main').getByRole('button', { name: 'Abrir chamado' }).first().click();
  const novo = page.getByRole('dialog', { name: 'Abrir chamado' });
  const titulo = `Chamado com sessão vencida ${Date.now()}`;
  await novo.getByPlaceholder(/Teclado falhando/).fill(titulo);
  await novo.getByPlaceholder(/Descreva quando o problema/).fill('Texto longo que a pessoa não quer perder.');
  // A sessão "vence": toda chamada ao banco passa a responder 401 (JWT expired)
  await page.route(/\/(rest|auth|functions)\/v1\//, (rota) =>
    rota.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST301', message: 'JWT expired' }) })
  );
  await page.locator('button[form="novo-chamado-form"]').click();
  // Achado 10 (corrigido): aviso claro, com caminho para entrar de novo, sem texto técnico
  const aviso = page.getByRole('alert');
  await expect(aviso).toContainText('Sua sessão venceu. Entre de novo; o que você digitou continua aqui.');
  await expect(aviso).not.toContainText('JWT');
  await expect(aviso.getByRole('link', { name: /Entrar de novo/ })).toHaveAttribute('href', '/#entrar');
  // O formulário continua aberto com o que foi digitado
  await expect(novo).toBeVisible();
  await expect(novo.getByPlaceholder(/Teclado falhando/)).toHaveValue(titulo);
});
