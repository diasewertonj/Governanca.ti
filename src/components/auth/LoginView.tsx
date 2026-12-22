import React, { useEffect, useLayoutEffect, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { aplicarTemaDoLogin } from '../../utils/tema.ts';
import '../../landing/login.css';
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
  // 22/12: decide só ao ABRIR. Antes, ao tentar entrar daqui o erro era limpo, a tela
  // mandava para a landing no meio do login e a pessoa caía na inicial vazia.
  const [irParaLanding] = useState(semErro);
  // 22/12: título da aba; o motivo mostrado aqui não se repete no login da landing
  useEffect(() => {
    document.title = 'Entrar · Nexus';
    if (authError) guardarMotivoLogin(null);
  }, [authError]);
  // 22/12: o login segue o tema do site (site escuro → login escuro), sem botão
  useLayoutEffect(() => aplicarTemaDoLogin(), []);
  if (irParaLanding) {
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
    'login-campo mt-1 w-full rounded-lg border px-3 py-2.5 focus:outline-none focus:ring-4 focus:ring-blue-500/15';
  const erroVisivel =
    errorMessage || authError || (erroLinkAuth ? `O link do e-mail não é mais válido (${erroLinkAuth}). Peça um novo em "Esqueci minha senha".` : null);
  const confirmando = recuperacao.fase === 'confirmando' || recuperacao.fase === 'enviando';

  return (
    <div className="login-fundo flex min-h-screen items-center justify-center p-4">
      <div className="login-cartao surgir relative w-full max-w-sm rounded-2xl border p-7 shadow-2xl shadow-blue-900/20">
        <div className="flex items-center justify-between gap-3">
          <LogoNexus className="h-8 w-auto" />
          {settings.logoUrl && <img src={settings.logoUrl} alt="" className="h-8 w-auto max-w-[7rem] object-contain" referrerPolicy="no-referrer" />}
        </div>
        <h2 className="login-titulo mt-5 text-xl font-bold">{LOGIN_TITULO}</h2>
        <p className="login-texto text-sm">{LOGIN_SUBTITULO}</p>
        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <label htmlFor="login-email" className="login-rotulo block text-sm font-medium">
            E-mail
            <input id="login-email" name="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={campo} />
          </label>
          <label htmlFor="login-senha" className="login-rotulo block text-sm font-medium">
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
            <p role="alert" className="login-alerta rounded-lg border px-3 py-2 text-sm font-medium">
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
            <div className="login-caixa mt-3 space-y-2 rounded-lg border p-3 text-sm">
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
                  className="login-secundario rounded-lg border px-3 py-1.5 font-semibold disabled:opacity-60"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={esqueci} className="login-link mt-3 text-sm hover:underline">
              Esqueci minha senha
            </button>
          ))}
        {msgRecuperacao && <p className="login-aviso mt-2 text-sm">{msgRecuperacao}</p>}
        <p className="mt-4 flex justify-between text-sm">
          <a href="/" className="login-link hover:underline">
            Conhecer o Nexus
          </a>
          <button type="button" onClick={() => setMostrarPolitica(true)} className="login-link hover:underline">
            Aviso de privacidade
          </button>
        </p>
      </div>
      {mostrarPolitica && <PoliticaPrivacidadeModal settings={settings} onClose={() => setMostrarPolitica(false)} />}
    </div>
  );
};
