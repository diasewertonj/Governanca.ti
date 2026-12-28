// =============================================================================
// Edge Function: cadastrar-conta (Fase 13.4)
// -----------------------------------------------------------------------------
// Dois usos:
//
// 1) Cadastro pelo site (sem login) — "Começar teste grátis" da landing:
//    corpo { nome, email, empresa, cnpj?, telefone?, site? }
//    - "site" é o campo isca: preenchido = robô (responde ok e não cria nada);
//    - limites (o IP é guardado só como resumo SHA-256, nunca em texto): toda tentativa conta
//      (registrar_tentativa_cadastro) e o 4º cadastro criado do mesmo IP em 24 h é recusado;
//    - se o convite ou o acesso falhar, o cadastro é cancelado e o e-mail fica livre;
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
// Variáveis: CADASTRO_SAL (obrigatória no teste grátis: sal dos resumos de IP e e-mail);
// opcionais: ORIGENS_PERMITIDAS, URL_APP (para onde o convite leva).
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { criarLoginDaFicha, definirSenhaProvisoria } from '../_shared/login.ts';
import { cabecalhosDeIp, ipDaBorda } from '../_shared/ip.ts';
import { desfazerCadastro, respostaDoErro, TETO_DE_CADASTROS } from './regras.ts';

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

  const sal = Deno.env.get('CADASTRO_SAL');
  if (!sal) {
    console.error('cadastrar-conta: falta o segredo CADASTRO_SAL; o teste grátis fica recusado até ele ser cadastrado');
    return responder(503, { erro: 'Cadastro indisponível no momento. Fale conosco pelo formulário.' });
  }
  console.log('cadastrar-conta: cabeçalhos de origem', cabecalhosDeIp(req.headers));
  const ip = ipDaBorda(req.headers);
  if (!ip) return responder(400, { erro: 'Não foi possível identificar a origem do pedido. Fale conosco pelo formulário.' });
  const ipHash = await resumo(`${sal}|${ip}`);
  const emailHash = await resumo(`${sal}|email|${email}`);

  // Chamada à parte: a tentativa fica contada mesmo que o cadastro falhe
  const { data: tentativa, error: erroTentativa } = await admin.rpc('registrar_tentativa_cadastro', { p_ip_hash: ipHash, p_email_hash: emailHash });
  if (erroTentativa) {
    const r = respostaDoErro(erroTentativa);
    if (r.interno) console.error('registrar_tentativa_cadastro', erroTentativa.code, erroTentativa.message);
    return responder(r.status, { erro: r.erro });
  }
  if (tentativa !== 'ok') return responder(429, { erro: TETO_DE_CADASTROS });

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
    const r = respostaDoErro(erroCadastro);
    if (r.interno) console.error('cadastrar_conta_site', erroCadastro);
    return responder(r.status, { erro: r.erro });
  }
  const { conta_id: contaId, colaborador_id: colaboradorId } = criado as { conta_id: string; colaborador_id: string };

  // Convite: o link leva ao sistema, onde a pessoa define a senha
  const inicio = Date.now();
  const { data: convite, error: erroConvite } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: URL_APP, data: { full_name: nome } });
  const cancelar = (motivo: string, liberar = true) =>
    admin.rpc('cancelar_cadastro_site', { p_conta: contaId, p_motivo: motivo, p_liberar: liberar });
  if (erroConvite) {
    await cancelar(`Convite não enviado: ${erroConvite.message}`);
    return responder(500, { erro: 'Não foi possível enviar o e-mail de acesso agora. Tente de novo em instantes.' });
  }
  // Daqui em diante, falha desfaz o cadastro: só sai o login criado agora e, se ele não sair, o e-mail não é liberado
  const desfazer = async (motivo: string) => {
    await desfazerCadastro(admin, (liberar) => cancelar(motivo, liberar), convite.user?.id, colaboradorId, inicio);
    return responder(500, { erro: 'Não foi possível concluir o cadastro agora. Tente de novo em instantes.' });
  };
  // O convite é a ação autorizada: liga o login convidado à ficha criada agora
  const { error: erroLigar } = await admin.rpc('ligar_login_colaborador', { p_colaborador: colaboradorId, p_uid: convite.user?.id });
  if (erroLigar) {
    console.error('login do cadastro não ligado', erroLigar.message);
    return desfazer(`Login não ligado: ${erroLigar.message}`);
  }
  const { error: erroAdmin } = await admin.rpc('registrar_admin_conta', { p_colaborador: colaboradorId });
  if (erroAdmin) {
    console.error('acesso do cadastro', erroAdmin.code, erroAdmin.message);
    return desfazer(`Acesso não concluído: ${erroAdmin.message}`);
  }
  return responder(200, { ok: true, email });
});
