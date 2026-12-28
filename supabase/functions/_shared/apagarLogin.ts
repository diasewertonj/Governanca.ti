// Desfazer um cadastro que falhou SEM apagar o login de outra pessoa: o convite por e-mail de um
// usuário ainda não confirmado devolve o usuário que JÁ existia, sem erro, e um visitante anônimo
// consegue provocar isso. Sem import do supabase-js: o teste do site (vitest) usa este arquivo.
type Erro = { message: string } | null;
export interface AdminDeLogin {
  auth: {
    admin: {
      getUserById(uid: string): PromiseLike<{ data: { user: { created_at: string; last_sign_in_at?: string | null } | null }; error: Erro }>;
      deleteUser(uid: string): PromiseLike<{ error: Erro }>;
    };
  };
  rpc(nome: 'login_novo_do_cadastro', args: { p_uid: string; p_colaborador: string }): PromiseLike<{ data: unknown; error: Erro }>;
}

/**
 * 'apagado'; 'preservado' (o login não nasceu nesta operação); 'falhou' (não deu para conferir ou
 * apagar: quem chama NÃO libera o e-mail). `inicio` = Date.now() de antes do convite/criação.
 */
export async function apagarLoginDoCadastro(
  admin: AdminDeLogin,
  uid: string,
  colaboradorId: string,
  inicio: number
): Promise<'apagado' | 'preservado' | 'falhou'> {
  const { data, error } = await admin.auth.admin.getUserById(uid);
  if (error || !data.user) {
    console.error('desfazer cadastro: login não conferido', uid, error?.message);
    return 'falhou';
  }
  if (!(Date.parse(data.user.created_at) >= inicio - 5000) || data.user.last_sign_in_at) return 'preservado';
  const { data: novo, error: erroNovo } = await admin.rpc('login_novo_do_cadastro', { p_uid: uid, p_colaborador: colaboradorId });
  if (erroNovo) {
    console.error('desfazer cadastro: vínculos não conferidos', uid, erroNovo.message);
    return 'falhou';
  }
  if (novo !== true) return 'preservado';
  const { error: erroApagar } = await admin.auth.admin.deleteUser(uid);
  if (erroApagar) {
    console.error('desfazer cadastro: login não apagado', uid, erroApagar.message);
    return 'falhou';
  }
  return 'apagado';
}
