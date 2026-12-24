// Login de UMA ficha (A5-03/A5-04): o banco não liga mais login a cadastro pelo e-mail; só a
// função de servidor liga, com a chave de serviço, e apenas a ficha pedida.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0';

export const JA_TEM_ACESSO = 'Este colaborador já tem acesso.';
export const EMAIL_EM_USO =
  'Este e-mail é o login de outra ficha ou empresa no Nexus. Use outro e-mail neste cadastro ou, se for a mesma pessoa em outra empresa da sua conta, use "Acesso em outra empresa" em Pessoas e acessos.';

export type ResultadoNovoLogin =
  | { ok: true; uid: string }
  | { ok: false; status: number; codigo: 'ja_tem_acesso' | 'email_em_uso' | 'erro'; erro: string };

const falha = (erro: string): ResultadoNovoLogin => ({ ok: false, status: 500, codigo: 'erro', erro });

export async function criarLoginDaFicha(
  admin: SupabaseClient,
  colaboradorId: string,
  dados: { email: string; password: string; user_metadata: Record<string, unknown> }
): Promise<ResultadoNovoLogin> {
  const criar = () => admin.auth.admin.createUser({ ...dados, email_confirm: true });
  let { data, error } = await criar();

  if (error && /already|registered|exists/i.test(error.message)) {
    const { data: linhas, error: erroLogin } = await admin.rpc('login_da_ficha', { p_colaborador: colaboradorId });
    const login = Array.isArray(linhas) ? (linhas[0] as { uid: string; situacao: string } | undefined) : undefined;
    if (erroLogin || !login) return falha('Não foi possível conferir o login deste e-mail. Tente de novo.');
    if (login.situacao === 'deste') {
      // O login já entra por esta ficha: só acerta a ligação (a senha não muda)
      await admin.rpc('ligar_login_colaborador', { p_colaborador: colaboradorId, p_uid: login.uid });
      return { ok: false, status: 409, codigo: 'ja_tem_acesso', erro: JA_TEM_ACESSO };
    }
    if (login.situacao !== 'orfao') return { ok: false, status: 409, codigo: 'email_em_uso', erro: EMAIL_EM_USO };
    // Login solto (criado fora da T.I. ou sobra de cadastro antigo): não entra em lugar nenhum.
    // Sai e nasce de novo, para nenhuma senha, sessão ou identidade anterior continuar valendo.
    const { error: erroApagar } = await admin.auth.admin.deleteUser(login.uid);
    if (erroApagar) return { ok: false, status: 409, codigo: 'email_em_uso', erro: EMAIL_EM_USO };
    ({ data, error } = await criar());
  }

  if (error) return falha(`Não foi possível criar o acesso: ${error.message}`);
  const uid = data.user?.id;
  if (!uid) return falha('Não foi possível criar o acesso.');
  const { error: erroLigar } = await admin.rpc('ligar_login_colaborador', { p_colaborador: colaboradorId, p_uid: uid });
  if (erroLigar) {
    await admin.auth.admin.deleteUser(uid); // não deixa login solto para trás
    return { ok: false, status: 409, codigo: 'erro', erro: erroLigar.message };
  }
  return { ok: true, uid };
}
