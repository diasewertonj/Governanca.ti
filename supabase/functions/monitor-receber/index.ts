// =============================================================================
// 14/12 · monitor-receber: recebe o que o conector do MeshCentral envia.
// O conector não tem login: autentica pela chave da empresa (header x-conector-chave),
// gerada em Configurações › Monitoramento e guardada no banco só como hash.
// A função SQL monitor_receber confere a chave, grava dispositivos/eventos e roda as regras.
// verify_jwt = false (supabase/config.toml): o conector não tem JWT.
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

const LIMITE_BYTES = 2_000_000;
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'Use POST' });

  const chave = req.headers.get('x-conector-chave')?.trim() || '';
  if (chave.length < 20 || chave.length > 200) return json(401, { erro: 'Chave do conector ausente ou inválida' });

  const tamanho = Number(req.headers.get('content-length') || '0');
  if (tamanho > LIMITE_BYTES) return json(413, { erro: 'Envio grande demais' });

  let texto: string;
  try {
    texto = await req.text();
  } catch {
    return json(400, { erro: 'Corpo ilegível' });
  }
  if (texto.length > LIMITE_BYTES) return json(413, { erro: 'Envio grande demais' });

  let dados: unknown;
  try {
    dados = JSON.parse(texto);
  } catch {
    return json(400, { erro: 'JSON inválido' });
  }
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return json(400, { erro: 'Esperado um objeto' });

  const url = Deno.env.get('SUPABASE_URL');
  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !servico) return json(500, { erro: 'Função sem configuração' });
  const admin = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data, error } = await admin.rpc('monitor_receber', { p_chave: chave, p_dados: dados });
  if (error) {
    if (error.code === '42501') return json(401, { erro: 'Chave do conector inválida' });
    if (error.code === '22023' || error.code === 'P0001') return json(400, { erro: error.message });
    console.error('monitor_receber', error.code, error.message);
    return json(500, { erro: 'Falha ao gravar' });
  }
  return json(200, data);
});
