// Configuração pelo ambiente (.env no docker compose). Nada de senha no código.
import { readFileSync, existsSync } from 'node:fs';

/** Lê um .env simples (CHAVE=valor) se existir, sem sobrescrever o que já veio do ambiente */
function carregarEnv(caminho = '.env') {
  if (!existsSync(caminho)) return;
  for (const linha of readFileSync(caminho, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

export function lerConfig({ simular = false } = {}) {
  carregarEnv();
  const env = process.env;
  const cfg = {
    meshUrl: env.MESH_URL || '',
    meshUsuario: env.MESH_USUARIO || '',
    meshToken: env.MESH_TOKEN || '',
    meshInseguro: env.MESH_INSECURE === '1',
    nexusUrl: (env.NEXUS_URL || '').replace(/\/+$/, ''),
    nexusChave: env.NEXUS_CHAVE || '',
    nexusApikey: env.NEXUS_APIKEY || '',
    retratoMin: Math.max(1, Number(env.RETRATO_MIN) || 5),
    batidaSeg: Math.max(30, Number(env.BATIDA_SEG) || 60),
  };
  const faltando = [];
  if (!cfg.nexusUrl) faltando.push('NEXUS_URL');
  if (!cfg.nexusChave) faltando.push('NEXUS_CHAVE');
  if (!simular) {
    if (!cfg.meshUrl) faltando.push('MESH_URL');
    if (!cfg.meshUsuario) faltando.push('MESH_USUARIO');
    if (!cfg.meshToken) faltando.push('MESH_TOKEN');
  }
  if (faltando.length) throw new Error(`Faltam variáveis no .env: ${faltando.join(', ')}`);
  if (!/^https:\/\//i.test(cfg.nexusUrl) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(cfg.nexusUrl))
    throw new Error('NEXUS_URL precisa ser https:// (http só para localhost)');
  return cfg;
}
