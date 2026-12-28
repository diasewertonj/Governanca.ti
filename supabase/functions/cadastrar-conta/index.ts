// =============================================================================
// Edge Function: cadastrar-conta (Fase 13.4)
// -----------------------------------------------------------------------------
// Dois usos:
//
// 1) Cadastro pelo site (sem login) — "Começar teste grátis" da landing:
//    corpo { nome, email, empresa, cnpj?, telefone?, site? }
//    - "site" é o campo isca: preenchido = robô (responde ok e não cria nada);
//    - limite por endereço: o banco recusa o 4º cadastro do mesmo IP em 24 h (o IP é
//      guardado só como resumo SHA-256, nunca em texto);
//    - cria a conta em teste (14 dias), a empresa e o administrador (cadastrar_conta_site)
//      e manda o convite por e-mail: a pessoa define a senha pelo link e entra.
//
// 2) Painel da plataforma (só o dono) — login do administrador de um cliente:
//    corpo { acao: "admin_conta", colaborador_id, operacao?, email? }
//    - confere no banco que quem chama é dono da plataforma (sou_plataforma);
//    - operacao "senha" (padrão): cria o login com SENHA PROVISÓRIA (ou gera uma nova);
//      "link": manda o link de redefinição de senha por e-mail; "bloquear"/"desbloquear":
//      impede ou libera a entrada (nada é apagado); "email": troca o e-mail do login;
//    - registra cada ação na trilha da plataforma (plataforma_eventos).
//
// A chave service_role só existe aqui no servidor do Supabase.
// Variáveis opcionais: ORIGENS_PERMITIDAS, URL_APP (para onde o convite leva),
// CADASTRO_SAL (sal do resumo do IP).
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { apagarLoginDoCadastro, criarLoginDaFicha, definirSenhaProvisoria } from '../_shared/login.ts';

const ORIGENS = (Deno.env.get('ORIGENS_PERMITIDAS') ||
  'https://governanca-ti-psi.vercel.app,http://localhost:3000,http://localhost:3010')
  .split(',')
  .map((o) => o.trim());
const URL_APP = Deno.env.get('URL_APP') || 'https://governanca-ti-psi.vercel.app/app/';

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

async function resumo(texto: string): Promise<string> {
  const dados = new TextEncoder().encode(texto);
  const h = await crypto.subtle.digest('SHA-256', dados);
  return Array.from(new Uint8Array(h))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

Deno.serve(async (req) => {
  const h = cabecalhos(req.headers.get('Origin'));
  const responder = (status: number, corpo: Record<string, unknown>) => new Response(JSON.stringify(corpo), { status, headers: h });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST') return responder(405, { erro: 'Use POST' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return responder(400, { erro: 'Corpo inválido' });
  }

  // ---------------------------------------------------------------------------
  // 2) Painel da plataforma: login do administrador de um cliente
  // ---------------------------------------------------------------------------
  if (corpo.acao === 'admin_conta') {
    const autorizacao = req.headers.get('Authorization');
    if (!autorizacao) return responder(401, { erro: 'Login necessário' });
    const comoUsuario = createClient(url, anon, { global: { headers: { Authorization: autorizacao } } });
    const { data: dono, error: erroDono } = await comoUsuario.rpc('sou_plataforma');
    if (erroDono || dono !== true) return responder(403, { erro: 'Só o dono da plataforma cria o login do cliente' });

    const colaboradorId = texto(corpo.colaborador_id, 80);
    if (!colaboradorId) return responder(400, { erro: 'Informe o administrador' });
    const { data: linhas, error: erroPessoa } = await comoUsuario.rpc('plataforma_admin_pendente', { p_colaborador: colaboradorId });
    const pessoa = Array.isArray(linhas) ? (linhas[0] as { id: string; nome: string; email: string; auth_user_id: string | null }) : null;
    if (erroPessoa || !pessoa) return responder(404, { erro: 'Administrador do cliente não encontrado' });

    const { data: contaId } = await comoUsuario.rpc('plataforma_conta_do_admin', { p_colaborador: pessoa.id });
    const trilha = (acao: string, detalhe: Record<string, unknown> = {}) =>
      comoUsuario.rpc('plataforma_registrar_evento', { p_conta: contaId, p_acao: acao, p_detalhe: { email: pessoa.email, ...detalhe } });
    const operacao = texto(corpo.operacao, 20) || 'senha';

    if (operacao === 'link' || operacao === 'bloquear' || operacao === 'desbloquear') {
      if (!pessoa.auth_user_id) return responder(409, { erro: 'Esta pessoa ainda não tem login. Use "Criar login".' });
      if (operacao === 'link') {
        const publico = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
        const { error } = await publico.auth.resetPasswordForEmail(pessoa.email, { redirectTo: URL_APP });
        if (error) return responder(500, { erro: `Não foi possível enviar o link: ${error.message}` });
        await trilha('link_senha_enviado');
        return responder(200, { email: pessoa.email, acao: 'link' });
      }
      const { error } = await admin.auth.admin.updateUserById(pessoa.auth_user_id, {
        ban_duration: operacao === 'bloquear' ? '876000h' : 'none',
      });
      if (error) return responder(500, { erro: `Não foi possível ${operacao} o login: ${error.message}` });
      await trilha(operacao === 'bloquear' ? 'login_bloqueado' : 'login_desbloqueado');
      return responder(200, { email: pessoa.email, acao: operacao });
    }

    if (operacao === 'email') {
      const novo = texto(corpo.email, 200).toLowerCase();
      const { error: erroConferir } = await comoUsuario.rpc('plataforma_conferir_email_admin', { p_colaborador: pessoa.id, p_email: novo });
      if (erroConferir) return responder(400, { erro: erroConferir.message });
      if (pessoa.auth_user_id) {
        const { error } = await admin.auth.admin.updateUserById(pessoa.auth_user_id, { email: novo, email_confirm: true });
        if (error) return responder(500, { erro: `Não foi possível trocar o e-mail do login: ${error.message}` });
      }
      const { error: erroTroca } = await comoUsuario.rpc('plataforma_trocar_email_admin', { p_colaborador: pessoa.id, p_email: novo });
      if (erroTroca) return responder(500, { erro: `O login mudou, mas o cadastro não: ${erroTroca.message}` });
      return responder(200, { email: novo, acao: 'email' });
    }

    const senha = gerarSenha();
    const metadados = { full_name: pessoa.nome, precisa_trocar_senha: true };
    if (pessoa.auth_user_id) {
      const trocada = await definirSenhaProvisoria(admin, pessoa.auth_user_id, senha, metadados);
      if ('erro' in trocada) return responder(500, { erro: trocada.erro });
    } else {
      const criado = await criarLoginDaFicha(admin, pessoa.id, { email: pessoa.email, password: senha, user_metadata: metadados });
      if (!criado.ok) return responder(criado.status, { codigo: criado.codigo, erro: criado.erro });
    }
    // Login novo de administrador criado pelo painel: já administra a conta (nova senha não muda isso)
    if (!pessoa.auth_user_id) {
      const { error: erroAdmin } = await admin.rpc('registrar_admin_conta', { p_colaborador: pessoa.id });
      if (erroAdmin) return responder(500, { erro: `Login criado, mas não ficou como administrador da conta: ${erroAdmin.message}` });
    }
    await trilha(pessoa.auth_user_id ? 'senha_provisoria' : 'login_criado');
    return responder(200, { email: pessoa.email, senha, acao: pessoa.auth_user_id ? 'redefinir' : 'criar' });
  }
  // ---------------------------------------------------------------------------
  // 1) Cadastro pelo site (teste grátis)
  // ---------------------------------------------------------------------------
  // Campo isca preenchido = robô: responde como se tivesse dado certo
  if (texto(corpo.site, 200)) return responder(200, { ok: true });

  const nome = texto(corpo.nome, 120);
  const email = texto(corpo.email, 200).toLowerCase();
  const empresa = texto(corpo.empresa, 160);
  const cnpj = texto(corpo.cnpj, 20);
  const telefone = texto(corpo.telefone, 40);
  // Seção 47: versão dos Termos de uso e da Política de privacidade aceita no formulário
  const termos = texto(corpo.aceite_termos, 20);
  if (nome.length < 2 || !empresa || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return responder(400, { erro: 'Informe seu nome, o nome da empresa e um e-mail válido.' });
  }
  if (!termos) return responder(400, { erro: 'Aceite os Termos de uso e a Política de privacidade para continuar.' });

  const ip =
    (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'desconhecido';
  const ipHash = await resumo(`${Deno.env.get('CADASTRO_SAL') || url}|${ip}`);

  const { data: criado, error: erroCadastro } = await admin.rpc('cadastrar_conta_site', {
    p_nome: nome,
    p_email: email,
    p_empresa: empresa,
    p_cnpj: cnpj || null,
    p_telefone: telefone || null,
    p_ip_hash: ipHash,
    p_termos: termos,
  });
  if (erroCadastro) {
    const limite = erroCadastro.code === '54000';
    // Só repassa mensagens escritas por nós no RPC (22023/54000); erro interno do banco fica no log.
    const nossa = limite || erroCadastro.code === '22023';
    if (!nossa) console.error('cadastrar_conta_site', erroCadastro);
    return responder(limite ? 429 : 400, {
      erro: nossa ? erroCadastro.message : 'Não foi possível concluir o cadastro agora. Tente de novo em instantes.',
    });
  }
  const { conta_id: contaId, colaborador_id: colaboradorId } = criado as { conta_id: string; colaborador_id: string };

  // Convite: o link leva ao sistema, onde a pessoa define a senha
  const inicio = Date.now();
  const { data: convite, error: erroConvite } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: URL_APP, data: { full_name: nome } });
  if (erroConvite) {
    await admin.rpc('cancelar_cadastro_site', { p_conta: contaId, p_motivo: `Convite não enviado: ${erroConvite.message}` });
    return responder(500, { erro: 'Não foi possível enviar o e-mail de acesso agora. Tente de novo em instantes.' });
  }
  // O convite é a ação autorizada: liga o login convidado à ficha criada agora
  const { error: erroLigar } = await admin.rpc('ligar_login_colaborador', { p_colaborador: colaboradorId, p_uid: convite.user?.id });
  if (erroLigar) {
    // Sem ligação não fica nada para trás: nem o login convidado agora nem a conta. Um login que já
    // existia é preservado; se não deu para apagar o nosso, o cadastro fica (o e-mail não é liberado)
    console.error('login do cadastro não ligado', erroLigar.message);
    const desfeito = convite.user?.id ? await apagarLoginDoCadastro(admin, convite.user.id, colaboradorId, inicio) : 'preservado';
    if (desfeito !== 'falhou') {
      await admin.rpc('cancelar_cadastro_site', { p_conta: contaId, p_motivo: `Login não ligado: ${erroLigar.message}` });
    }
    return responder(500, { erro: 'Não foi possível concluir o cadastro agora. Tente de novo em instantes.' });
  }
  const { error: erroAdmin } = await admin.rpc('registrar_admin_conta', { p_colaborador: colaboradorId });
  if (erroAdmin) {
    console.error('acesso do cadastro', erroAdmin.code, erroAdmin.message);
    return responder(500, { erro: 'Conta criada, mas o acesso ficou incompleto. Nossa equipe vai falar com você.' });
  }
  return responder(200, { ok: true, email });
});
