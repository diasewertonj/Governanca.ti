// Login de UMA ficha (A5-03/A5-04): o banco não liga mais login a cadastro pelo e-mail; só a
// função de servidor liga, com a chave de serviço, e apenas a ficha pedida.
// A senha provisória vale 72 h e o aviso de troca fica em app_metadata (só o servidor altera);
// quem garante a troca é o banco (migration 20270143000000).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0';
import { apagarLoginDoCadastro } from './apagarLogin.ts';

export { apagarLoginDoCadastro };

export const JA_TEM_ACESSO = 'Este colaborador já tem acesso.';
export const EMAIL_EM_USO =
  "Este e-mail não pode ser usado neste cadastro. Use outro e-mail ou, se a pessoa já trabalha em outra empresa da sua conta, use 'Acesso em outra empresa'.";
export const ENTRA_POR_OUTRA_EMPRESA = 'Esta pessoa entra por outra empresa da conta; o acesso é gerido na empresa principal.';

const VALIDADE_PROVISORIA_MS = 72 * 60 * 60 * 1000;

const avisoDeTroca = () => ({
  precisa_trocar_senha: true,
  provisoria_vencida: false,
  senha_provisoria_ate: new Date(Date.now() + VALIDADE_PROVISORIA_MS).toISOString(),
});

/**
 * Troca a senha de um login existente por uma provisória e encerra as sessões abertas.
 * Devolve a mensagem de erro, ou o usuário atualizado.
 */
export async function definirSenhaProvisoria(
  admin: SupabaseClient,
  uid: string,
  password: string,
  user_metadata: Record<string, unknown>
): Promise<{ erro: string } | { email: string | undefined }> {
  const app_metadata = avisoDeTroca();
  const { data, error } = await admin.auth.admin.updateUserById(uid, { password, user_metadata, app_metadata });
  if (error) return { erro: `Não foi possível gerar nova senha: ${error.message}` };
  // De novo, sozinho: o gatilho da troca de senha não pode apagar o aviso que acabou de nascer
  const { error: erroAviso } = await admin.auth.admin.updateUserById(uid, { app_metadata });
  if (erroAviso) return { erro: 'Não foi possível exigir a troca da senha. Gere a senha de novo.' };
  const { error: erroSessoes } = await admin.rpc('encerrar_sessoes', { p_uid: uid });
  if (erroSessoes) return { erro: 'Não foi possível encerrar as sessões abertas. Gere a senha de novo.' };
  return { email: data.user?.email };
}

export type ResultadoNovoLogin =
  | { ok: true; uid: string }
  | { ok: false; status: number; codigo: 'ja_tem_acesso' | 'email_em_uso' | 'erro'; erro: string };

const falha = (erro: string): ResultadoNovoLogin => ({ ok: false, status: 500, codigo: 'erro', erro });

export async function criarLoginDaFicha(
  admin: SupabaseClient,
  colaboradorId: string,
  dados: { email: string; password: string; user_metadata: Record<string, unknown> }
): Promise<ResultadoNovoLogin> {
  const criar = () => admin.auth.admin.createUser({ ...dados, app_metadata: avisoDeTroca(), email_confirm: true });
  let inicio = Date.now();
  let { data, error } = await criar();

  if (error && /already|registered|exists/i.test(error.message)) {
    const { data: linhas, error: erroLogin } = await admin.rpc('login_da_ficha', { p_colaborador: colaboradorId });
    const login = Array.isArray(linhas) ? (linhas[0] as { uid: string; situacao: string } | undefined) : undefined;
    if (erroLogin || !login) return falha('Não foi possível conferir o login deste e-mail. Tente de novo.');
    if (login.situacao === 'deste') {
      // O login já entra por esta ficha: só acerta a ligação (a senha não muda)
      const { error: erroLigar } = await admin.rpc('ligar_login_colaborador', { p_colaborador: colaboradorId, p_uid: login.uid });
      if (erroLigar) return { ok: false, status: 409, codigo: 'email_em_uso', erro: ENTRA_POR_OUTRA_EMPRESA };
      return { ok: false, status: 409, codigo: 'ja_tem_acesso', erro: JA_TEM_ACESSO };
    }
    if (login.situacao !== 'orfao') return { ok: false, status: 409, codigo: 'email_em_uso', erro: EMAIL_EM_USO };
    // Login solto (criado fora da T.I. ou sobra de cadastro antigo): não entra em lugar nenhum.
    // Sai e nasce de novo, para nenhuma senha, sessão ou identidade anterior continuar valendo.
    const { error: erroApagar } = await admin.auth.admin.deleteUser(login.uid);
    if (erroApagar) {
      console.error('login solto não apagado', login.uid, erroApagar.message);
      return { ok: false, status: 409, codigo: 'email_em_uso', erro: EMAIL_EM_USO };
    }
    inicio = Date.now();
    ({ data, error } = await criar());
  }

  if (error) return falha(`Não foi possível criar o acesso: ${error.message}`);
  const uid = data.user?.id;
  if (!uid) return falha('Não foi possível criar o acesso.');
  const { error: erroLigar } = await admin.rpc('ligar_login_colaborador', { p_colaborador: colaboradorId, p_uid: uid });
  if (erroLigar) {
    await apagarLoginDoCadastro(admin, uid, colaboradorId, inicio); // não deixa login solto para trás
    return { ok: false, status: 409, codigo: 'erro', erro: erroLigar.message };
  }
  return { ok: true, uid };
}
