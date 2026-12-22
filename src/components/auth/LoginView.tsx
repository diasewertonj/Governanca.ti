import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { PoliticaPrivacidadeModal } from '../lgpd/PoliticaPrivacidadeModal.tsx';
import { ArrowRight, Loader2 } from 'lucide-react';
import { LOGIN_SUBTITULO, LOGIN_TITULO, guardarMotivoLogin } from '../../utils/mensagensLogin.ts';
import { BotaoGoogle } from '../../landing/BotaoGoogle.tsx';
import { LogoNexus } from '../../landing/Landing.tsx';
import {
  MENSAGEM_RECUPERACAO,
  cancelarRecuperacao,
  concluirRecuperacao,
  confirmarRecuperacao,
  pedirRecuperacao,
  recuperacaoInicial,
  type EstadoRecuperacao,
} from '../../utils/recuperacaoSenha.ts';

export const LoginView: React.FC = () => {
  const { login, loginWithGoogle, settings, authError, isSupabaseConnected, erroLinkAuth, solicitarRecuperacaoSenha } = useApp();
  const [msgRecuperacao, setMsgRecuperacao] = useState<string | null>(null);
  // Lote 2: confirmação mostrando o e-mail antes de disparar (utils/recuperacaoSenha.ts)
  const [recuperacao, setRecuperacao] = useState<EstadoRecuperacao>(recuperacaoInicial);
  const [mostrarPolitica, setMostrarPolitica] = useState(false);

  const esqueci = () => {
    if (!email.trim()) return setErrorMessage('Informe seu e-mail acima para receber o link.');
    setErrorMessage(null);
    setMsgRecuperacao(null);
    setRecuperacao((r) => pedirRecuperacao(r, email));
  };
  const confirmarRecuperar = async () => {
    if (recuperacao.fase !== 'confirmando') return;
    const alvo = recuperacao.email;
    setRecuperacao((r) => confirmarRecuperacao(r));
    const res = await solicitarRecuperacaoSenha(alvo);
    setRecuperacao((r) => concluirRecuperacao(r, res.success));
    // Mesma mensagem exista ou não o e-mail (não revela quem tem conta)
    setMsgRecuperacao(res.success ? MENSAGEM_RECUPERACAO : res.error || 'Não foi possível enviar agora. Tente novamente em alguns minutos.');
  };
  // Credenciais de exemplo só no modo demonstração local (dev sem Supabase);
  // fora do `npm run dev` elas não entram no bundle.
  const demo = import.meta.env.DEV && !isSupabaseConnected;
  const [email, setEmail] = useState(demo ? 'admin.ti@nexuscorp.com.br' : '');
  const [password, setPassword] = useState(demo ? 'nexus@2026' : '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  // Um só login: sem erro para mostrar, vai para a landing com o login (fundo desfocado) já aberto
  const semErro = isSupabaseConnected && !authError && !erroLinkAuth;
  // 22/12: título da aba; o motivo mostrado aqui não se repete no login da landing
  useEffect(() => {
    document.title = 'Entrar · Nexus';
    if (authError) guardarMotivoLogin(null);
  }, [authError]);
  if (semErro) {
    window.location.replace('/#entrar');
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    const res = await login(email, password);
    setSubmitting(false);
    if (!res.success && res.error) {
      setErrorMessage(res.error);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setGoogleLoading(true);
    const res = await loginWithGoogle();
    setGoogleLoading(false);
    if (!res.success && res.error) {
      setErrorMessage(res.error);
    }
  };

  // 21/12: mesmo cartão do login da landing (LoginRapido): logo, textos, campos e botões iguais
  const campo =
    'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15 dark:border-slate-600 dark:bg-slate-800 dark:text-white';
  const erroVisivel =
    errorMessage || authError || (erroLinkAuth ? `O link do e-mail não é mais válido (${erroLinkAuth}). Peça um novo em "Esqueci minha senha".` : null);
  const confirmando = recuperacao.fase === 'confirmando' || recuperacao.fase === 'enviando';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950/55 p-4">
      <div className="surgir relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-2xl shadow-blue-900/20 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <LogoNexus className="h-8 w-auto" />
          {settings.logoUrl && <img src={settings.logoUrl} alt="" className="h-8 w-auto max-w-[7rem] object-contain" referrerPolicy="no-referrer" />}
        </div>
        <h2 className="mt-5 text-xl font-bold text-slate-900 dark:text-white">{LOGIN_TITULO}</h2>
        <p className="text-sm text-slate-700 dark:text-slate-300">{LOGIN_SUBTITULO}</p>
        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <label htmlFor="login-email" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
            E-mail
            <input id="login-email" name="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={campo} />
          </label>
          <label htmlFor="login-senha" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
            Senha
            <input
              id="login-senha"
              name="senha"
              type="password"
              aria-label="Senha"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              className={campo}
            />
          </label>
          {/* 22/12: motivo em destaque (acesso encerrado, sem perfil...) — antes era uma linha clara fácil de perder */}
          {erroVisivel && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
              {erroVisivel}
            </p>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-teal-500 px-5 py-3 font-semibold text-white shadow-lg shadow-blue-600/25 hover:brightness-110 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Entrar <ArrowRight className="h-4 w-4" /></>}
          </button>
        </form>
        <BotaoGoogle onClick={() => void handleGoogleLogin()} carregando={googleLoading} className="mt-3" />
        {isSupabaseConnected &&
          (confirmando ? (
            <div className="mt-3 space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100">
              <p>
                Enviar o link para definir uma nova senha para <strong className="break-all">{recuperacao.email}</strong>?
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void confirmarRecuperar()}
                  disabled={recuperacao.fase === 'enviando'}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {recuperacao.fase === 'enviando' ? 'Enviando…' : 'Enviar link'}
                </button>
                <button
                  type="button"
                  onClick={() => setRecuperacao((r) => cancelarRecuperacao(r))}
                  disabled={recuperacao.fase === 'enviando'}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-white disabled:opacity-60 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={esqueci} className="mt-3 text-sm text-blue-700 hover:underline dark:text-blue-400">
              Esqueci minha senha
            </button>
          ))}
        {msgRecuperacao && <p className="mt-2 text-sm text-blue-700 dark:text-blue-300">{msgRecuperacao}</p>}
        <p className="mt-4 flex justify-between text-sm">
          <a href="/" className="link">
            Conhecer o Nexus
          </a>
          <button type="button" onClick={() => setMostrarPolitica(true)} className="link">
            Aviso de privacidade
          </button>
        </p>
      </div>
      {mostrarPolitica && <PoliticaPrivacidadeModal settings={settings} onClose={() => setMostrarPolitica(false)} />}
    </div>
  );
};
