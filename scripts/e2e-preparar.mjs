#!/usr/bin/env node
// Prepara o ambiente do teste automático (E2E) — SÓ LOCAL.
//
// 1. Sobe o Supabase local (Docker) com Auth, Realtime, Storage, edge functions e
//    a caixa de e-mail falsa (Mailpit), nas portas 553xx (supabase/config.toml).
// 2. Zera o banco local e aplica supabase-schema.sql + todas as migrations.
// 3. Grava .env.e2e.local (lido pelo `vite --mode e2e`), nunca commitado.
// 4. Roda a carga fictícia (e2e/seed.mjs), com senhas geradas na hora e
//    guardadas só em e2e/.auth/ (ignorado pelo git).
//
// Uso: npm run e2e:preparar   (precisa do Docker em execução)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exigirLocal } from '../e2e/apoio/local.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8');
const bin = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function supabase(args, opcoes = {}) {
  return execFileSync(bin, ['supabase', ...args], { cwd: raiz, encoding: 'utf8', shell: process.platform === 'win32', ...opcoes });
}

function lerStatus() {
  try {
    const saida = supabase(['status', '-o', 'json'], { stdio: ['ignore', 'pipe', 'ignore'] });
    return JSON.parse(saida.slice(saida.indexOf('{')));
  } catch {
    return null;
  }
}

let status = lerStatus();
if (!status?.API_URL) {
  console.log('> Subindo o Supabase local (primeira vez baixa as imagens)...');
  supabase(['start', '-x', 'vector,logflare,studio,imgproxy,postgres-meta,supavisor'], { stdio: 'inherit' });
  status = lerStatus();
}
if (!status?.API_URL) throw new Error('Supabase local não respondeu ao status');
exigirLocal(status.API_URL);
exigirLocal(status.DB_URL);

const container = `supabase_db_${/project_id\s*=\s*"([^"]+)"/.exec(ler('supabase/config.toml'))[1]}`;
function psql(sql, rotulo) {
  try {
    return execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-tA'], {
      input: sql,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (err) {
    throw new Error(`Falha em ${rotulo}:\n${err.stderr || err.stdout}`, { cause: err });
  }
}

console.log('> Zerando o banco local...');
// Apaga só o que o app cria; auth.users e storage.objects voltam vazios.
psql(
  `drop schema if exists public cascade; create schema public;
   grant usage on schema public to postgres, anon, authenticated, service_role;
   grant all on schema public to postgres, service_role;
   alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
   alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
   alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;
   set storage.allow_delete_query = 'true';
   delete from storage.objects; delete from storage.buckets;
   delete from auth.users;`,
  'limpeza'
);

const migrations = fs.readdirSync(path.join(raiz, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort();
psql(ler('supabase-schema.sql'), 'schema original');
for (const m of migrations) psql(ler(`supabase/migrations/${m}`), m);
psql("notify pgrst, 'reload schema';", 'recarregar API');
console.log(`> Schema + ${migrations.length} migrations aplicados`);

fs.writeFileSync(
  path.join(raiz, '.env.e2e.local'),
  `# Gerado por scripts/e2e-preparar.mjs — Supabase LOCAL, não commitar\nVITE_SUPABASE_URL="${status.API_URL}"\nVITE_SUPABASE_ANON_KEY="${status.ANON_KEY}"\n`
);
fs.mkdirSync(path.join(raiz, 'e2e/.auth'), { recursive: true });
fs.writeFileSync(
  path.join(raiz, 'e2e/.auth/ambiente.json'),
  JSON.stringify(
    { apiUrl: status.API_URL, anonKey: status.ANON_KEY, serviceKey: status.SERVICE_ROLE_KEY, mailpitUrl: status.MAILPIT_URL || status.INBUCKET_URL, container },
    null,
    2
  )
);

const { semear } = await import('../e2e/seed.mjs');
await semear();
console.log('✓ Ambiente E2E pronto. Agora: npm run test:e2e');
