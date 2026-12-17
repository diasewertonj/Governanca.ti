// =============================================================================
// 14/12 · monitor-receber: recebe o que o conector do MeshCentral envia.
// O conector não tem login: autentica pela chave da empresa (header x-conector-chave),
// gerada em Configurações › Monitoramento e guardada no banco só como hash.
// A função SQL monitor_receber confere a chave, grava dispositivos/eventos e roda as regras.
// verify_jwt = false (supabase/config.toml): o conector não tem JWT.
//
// 17/12 · Limites (risco zero; migration 20270120000000_limite_monitor.sql):
// - por IP e por chave, janela de 1 minuto -> 429 com Retry-After;
// - 5 chaves erradas seguidas do mesmo IP -> IP bloqueado por 30 min (429);
// - corpo de no máximo 2 MB, lido em partes e cortado ao passar (não confia no Content-Length);
// - se a conferência do limite falhar (ex.: SQL não rodado), recusa (503): nunca libera sem limite.
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

const LIMITE_BYTES = 2_000_000;
const json = (status: number, corpo: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json', ...extra } });
const muitos = (segundos: unknown, erro: string) => {
  const s = Math.max(1, Math.ceil(Number(segundos) || 60));
  return json(429, { erro }, { 'Retry-After': String(s) });
};

/**
 * IP de quem chamou. Preferência pelo cabeçalho que a borda (Cloudflare) sobrescreve e o cliente
 * não consegue forjar; o x-forwarded-for fica por último (o primeiro item pode vir do cliente).
 */
function ipDe(req: Request): string {
  const ip =
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '';
  return ip.slice(0, 100) || 'desconhecido';
}

/** Lê o corpo em partes e para ao passar do limite (null = grande demais) */
async function lerCorpo(req: Request): Promise<string | null> {
  if (!req.body) return '';
  const leitor = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITE_BYTES) {
      await leitor.cancel().catch(() => {});
      return null;
    }
    partes.push(value);
  }
  const tudo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    tudo.set(p, pos);
    pos += p.byteLength;
  }
  return new TextDecoder().decode(tudo);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'Use POST' });

  const url = Deno.env.get('SUPABASE_URL');
  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !servico) return json(500, { erro: 'Função sem configuração' });
  const admin = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });

  const ip = ipDe(req);
  const chave = req.headers.get('x-conector-chave')?.trim() || '';

  // Chave errada conta para o bloqueio do IP
  const recusarChave = async () => {
    const { data, error } = await admin.rpc('monitor_limite_falha', { p_ip: ip });
    if (error) console.error('monitor_limite_falha', error.code, error.message);
    const r = (data || {}) as { bloqueado?: boolean; retry_after?: number };
    if (r.bloqueado) return muitos(r.retry_after, 'Muitas tentativas com chave inválida. Tente mais tarde.');
    return json(401, { erro: 'Chave do conector ausente ou inválida' });
  };

  // 1) Limite antes de qualquer outra coisa (IP bloqueado, IP e chave por minuto)
  const { data: lim, error: limErro } = await admin.rpc('monitor_limite_conferir', { p_ip: ip, p_chave: chave });
  if (limErro) {
    console.error('monitor_limite_conferir', limErro.code, limErro.message);
    return json(503, { erro: 'Recebimento indisponível no momento' }, { 'Retry-After': '60' });
  }
  const limite = (lim || {}) as { permitido?: boolean; motivo?: string; retry_after?: number };
  if (limite.permitido !== true) {
    return muitos(limite.retry_after, limite.motivo === 'bloqueado'
      ? 'Muitas tentativas com chave inválida. Tente mais tarde.'
      : 'Envios demais em pouco tempo. Aguarde e envie de novo.');
  }

  if (chave.length < 20 || chave.length > 200) return recusarChave();

  // 2) Tamanho: pelo cabeçalho (barato) e pelo que chega de fato
  const tamanho = Number(req.headers.get('content-length') || '0');
  if (tamanho > LIMITE_BYTES) return json(413, { erro: 'Envio grande demais' });
  let texto: string | null;
  try {
    texto = await lerCorpo(req);
  } catch {
    return json(400, { erro: 'Corpo ilegível' });
  }
  if (texto === null) return json(413, { erro: 'Envio grande demais' });

  let dados: unknown;
  try {
    dados = JSON.parse(texto);
  } catch {
    return json(400, { erro: 'JSON inválido' });
  }
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return json(400, { erro: 'Esperado um objeto' });

  // 3) Grava (a função do banco confere a chave)
  const { data, error } = await admin.rpc('monitor_receber', { p_chave: chave, p_dados: dados });
  if (error) {
    if (error.code === '42501') return recusarChave();
    if (error.code === '22023' || error.code === 'P0001') return json(400, { erro: error.message });
    console.error('monitor_receber', error.code, error.message);
    return json(500, { erro: 'Falha ao gravar' });
  }
  const { error: okErro } = await admin.rpc('monitor_limite_sucesso', { p_ip: ip });
  if (okErro) console.error('monitor_limite_sucesso', okErro.code, okErro.message);
  return json(200, data);
});
