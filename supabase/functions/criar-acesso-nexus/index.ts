// =============================================================================
// Edge Function: criar-acesso-nexus (Fase 6c)
// -----------------------------------------------------------------------------
// Cria o login do colaborador no Nexus com SENHA PROVISÓRIA (ou gera uma nova),
// sem depender de envio de e-mail. A senha volta UMA vez para a TI repassar e
// não é guardada em lugar nenhum; no primeiro login a pessoa é obrigada a
// trocá-la (app_metadata.precisa_trocar_senha; o banco não libera nada antes disso e a senha
// provisória vence em 72 h). Redefinir encerra as sessões abertas e fica registrado na trilha.
//
// Segurança:
// - exige login (JWT) de quem chama e confere no banco que é ti_admin/ti_suporte;
// - lê o e-mail DO CADASTRO (nunca do pedido): não dá para criar conta para um
//   e-mail qualquer;
// - a chave service_role só existe aqui no servidor do Supabase;
// - o papel de acesso continua sendo o do cadastro (protegido pelo trigger de
//   guarda: só ti_admin define papéis de gestão);
// - registra o evento na trilha de auditoria do processo;
// - Fase 13.1: cria o vínculo (login × empresa do cadastro × papel);
// - é aqui (e em cadastrar-conta) que o login é ligado à ficha: o banco não liga pelo e-mail;
// - "criar" nunca troca a senha de quem já tem acesso (responde codigo "ja_tem_acesso").
//
// Corpo: { "colaborador_id": "emp-...", "acao": "criar" | "redefinir", "chamado_id"?: "tkt-..." }
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { JA_TEM_ACESSO, criarLoginDaFicha, definirSenhaProvisoria } from '../_shared/login.ts';

const ORIGENS = (Deno.env.get('ORIGENS_PERMITIDAS') ||
  'https://governanca-ti-psi.vercel.app,http://localhost:3000,http://localhost:3010')
  .split(',')
  .map((o) => o.trim());

function cabecalhos(origem: string | null) {
  return {
    'Access-Control-Allow-Origin': origem && ORIGENS.includes(origem) ? origem : ORIGENS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  };
}

function gerarSenha(tamanho = 14): string {
  // Sem caracteres ambíguos (0/O, 1/l/I); garante letra minúscula, maiúscula e número
  const minus = 'abcdefghijkmnopqrstuvwxyz';
  const maius = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const nums = '23456789';
  const todos = minus + maius + nums;
  const aleatorio = (n: number) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % n;
  };
  const chars = [minus[aleatorio(minus.length)], maius[aleatorio(maius.length)], nums[aleatorio(nums.length)]];
  while (chars.length < tamanho) chars.push(todos[aleatorio(todos.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = aleatorio(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

Deno.serve(async (req) => {
  const h = cabecalhos(req.headers.get('Origin'));
  const responder = (status: number, corpo: Record<string, unknown>) =>
    new Response(JSON.stringify(corpo), { status, headers: h });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST') return responder(405, { erro: 'Use POST' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const autorizacao = req.headers.get('Authorization');
  if (!autorizacao) return responder(401, { erro: 'Login necessário' });

  // Cliente "como quem chamou": respeita a RLS e o papel da pessoa
  const comoUsuario = createClient(url, anon, { global: { headers: { Authorization: autorizacao } } });
  const { data: papel, error: erroPapel } = await comoUsuario.rpc('meu_papel');
  if (erroPapel || !['ti_admin', 'ti_suporte'].includes(String(papel))) {
    return responder(403, { erro: 'Apenas a T.I. libera acesso ao sistema' });
  }
  const { data: quemChamou } = await comoUsuario.rpc('meu_colaborador_id');

  let corpo: { colaborador_id?: string; acao?: string; chamado_id?: string };
  try {
    corpo = await req.json();
  } catch {
    return responder(400, { erro: 'Corpo inválido' });
  }
  const acao = corpo.acao === 'redefinir' ? 'redefinir' : 'criar';
  if (!corpo.colaborador_id) return responder(400, { erro: 'Informe o colaborador' });

  const { data: colab, error: erroColab } = await comoUsuario
    .from('colaboradores')
    .select('id, nome, email, status, auth_user_id, role, empresa_id')
    .eq('id', corpo.colaborador_id)
    .maybeSingle();
  if (erroColab || !colab) return responder(404, { erro: 'Colaborador não encontrado' });
  if (colab.status === 'desligado') return responder(409, { erro: 'Colaborador desligado não recebe acesso' });

  if (acao === 'criar' && colab.auth_user_id) {
    return responder(409, { codigo: 'ja_tem_acesso', erro: JA_TEM_ACESSO });
  }

  // 08/12: hierarquia e senha protegida (dono, quem entra em mais de uma empresa, perfil igual ou acima).
  // A regra mora no banco; sem ela (SQL não aplicado), não libera nada.
  const { data: motivo, error: erroMotivo } = await comoUsuario.rpc('motivo_sem_senha', {
    p_colaborador: colab.id,
    p_acao: acao,
  });
  if (erroMotivo) return responder(500, { erro: 'Não foi possível conferir a permissão. Tente de novo.' });
  if (motivo) return responder(403, { erro: String(motivo) });

  // O chamado vai para a trilha: só um que quem chamou enxerga e que é da empresa da ficha
  if (corpo.chamado_id) {
    const { data: chamado } = await comoUsuario.from('chamados').select('id, empresa_id').eq('id', corpo.chamado_id).maybeSingle();
    if (!chamado || chamado.empresa_id !== colab.empresa_id) return responder(400, { erro: 'Chamado inválido' });
  }

  const admin = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });
  const registrarNaTrilha = (quem: 'criado' | 'alterado', evento: string, email: string) =>
    admin.from('cadastro_eventos').insert({
      empresa_id: colab.empresa_id,
      entidade: 'acesso_nexus',
      registro: colab.id,
      acao: quem,
      depois: { evento, email, chamado_id: corpo.chamado_id ?? null },
      por: quemChamou ?? null,
    });
  const senha = gerarSenha();
  const metadados = { full_name: colab.nome, precisa_trocar_senha: true };
  let loginId: string | null = colab.auth_user_id ?? null;

  let email: string = colab.email;

  if (acao === 'criar') {
    // Fase 13.4: o plano da conta limita os usuários com login (mensagem clara antes de criar)
    const { error: erroLimite } = await comoUsuario.rpc('conferir_limite', { p_recurso: 'usuarios' });
    if (erroLimite && !/PGRST202|42883|Could not find the function/i.test(`${erroLimite.code} ${erroLimite.message}`)) {
      return responder(409, { erro: erroLimite.message });
    }
    const criado = await criarLoginDaFicha(admin, colab.id, { email: colab.email, password: senha, user_metadata: metadados });
    if (!criado.ok) return responder(criado.status, { codigo: criado.codigo, erro: criado.erro });
    loginId = criado.uid;
    const { error: erroTrilha } = await registrarNaTrilha('criado', 'acesso_criado', email);
    if (erroTrilha) console.error('trilha do acesso', erroTrilha);
  } else {
    if (!colab.auth_user_id) return responder(409, { erro: 'Este colaborador ainda não tem acesso. Use "Criar acesso".' });
    // Toda redefinição fica na trilha, com ou sem chamado; sem conseguir registrar, não troca
    const { error: erroTrilha } = await registrarNaTrilha('alterado', 'senha_redefinida', email);
    if (erroTrilha) return responder(500, { erro: 'Não foi possível registrar a redefinição. Tente de novo.' });
    const trocada = await definirSenhaProvisoria(admin, colab.auth_user_id, senha, metadados);
    if ('erro' in trocada) return responder(500, { erro: trocada.erro });
    // O login pode ter um e-mail diferente do da ficha: a tela mostra o que vale para entrar
    email = trocada.email || email;
  }

  // Fase 13.1: vínculo do login com a empresa do cadastro (o banco também o cria ao ligar o
  // login ao colaborador; aqui garante, e com a empresa certa)
  if (loginId) {
    const { error: erroVinculo } = await admin
      .from('vinculos')
      .upsert(
        { auth_user_id: loginId, empresa_id: colab.empresa_id, papel: colab.role, colaborador_id: colab.id },
        { onConflict: 'auth_user_id,empresa_id' }
      );
    if (erroVinculo) return responder(500, { erro: `Acesso criado, mas sem vínculo com a empresa: ${erroVinculo.message}` });
  }

  if (corpo.chamado_id) {
    await admin.from('processo_eventos').insert({
      empresa_id: colab.empresa_id,
      chamado_id: corpo.chamado_id,
      acao: acao === 'criar' ? 'acesso_nexus_criado' : 'acesso_nexus_senha_redefinida',
      detalhe: { colaborador_id: colab.id, email },
      por: quemChamou ?? null,
    });
  }

  return responder(200, { email, senha, acao });
});
