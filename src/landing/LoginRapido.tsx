/**
 * Seção 30 · Login por cima da landing: o fundo escurece e desfoca e o cartão aparece.
 * O código do login (Supabase) só carrega ao abrir; ao entrar, vai para /app/ já logado.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, X } from 'lucide-react';
import { LogoNexus } from './Landing.tsx';
import {
  MENSAGEM_RECUPERACAO,
  cancelarRecuperacao,
  concluirRecuperacao,
  confirmarRecuperacao,
  pedirRecuperacao,
  recuperacaoInicial,
  type EstadoRecuperacao,
} from '../utils/recuperacaoSenha.ts';
import { LOGIN_SUBTITULO, LOGIN_TITULO, erroDeLogin, lerMotivoLogin } from '../utils/mensagensLogin.ts';
import { BotaoGoogle } from './BotaoGoogle.tsx';
import './login.css';

type Servico = typeof import('../services/supabase.ts');

export const LoginRapido: React.FC<{ onFechar: () => void }> = ({ onFechar }) => {
  const [servico, setServico] = useState<Servico | null>(null);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  // 22/12: o app mandou para cá porque o login não pôde continuar (ex.: acesso encerrado): mostra o motivo
  const [erro, setErro] = useState(() => lerMotivoLogin(false));
  const [aviso, setAviso] = useState('');
  const [recuperacao, setRecuperacao] = useState<EstadoRecuperacao>(recuperacaoInicial);
  const campoEmail = useRef<HTMLInputElement>(null);

  // Já mostrado: apaga para não aparecer de novo na próxima vez
  useEffect(() => {
    lerMotivoLogin();
  }, []);

  // 22/12 (reteste): ao fechar, a aba volta ao título da página e o endereço sai do #entrar
  useEffect(() => {
    const tituloAnterior = document.title;
    document.title = 'Entrar · Nexus';
    import('../services/supabase.ts').then(setServico, () => setErro('Não foi possível carregar o login. Atualize a página e tente de novo.'));
    campoEmail.current?.focus();
    return () => {
      document.title = tituloAnterior === 'Entrar · Nexus' ? 'Nexus · Cada pessoa, equipamento e licença no lugar certo' : tituloAnterior;
      if (window.location.hash === '#entrar') window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!servico) return;
    setErro('');
    setAviso('');
    setEnviando(true);
    const r = await servico.signInWithPasswordSupabase(email.trim(), senha);
    if (r.error) {
      setEnviando(false);
      return setErro(erroDeLogin(r.error));
    }
    // replace: Voltar na primeira tela não reabre a janela de login de quem já entrou
    window.location.replace('/app/');
  };
  const google = async () => {
    if (!servico) return;
    const r = await servico.signInWithGoogleSupabase();
    if (r?.error) setErro(erroDeLogin(r.error));
  };
  // Lote 2: "Esqueci minha senha" confirma mostrando o e-mail antes de disparar;
  // cancelar não envia e confirmar envia uma vez só (utils/recuperacaoSenha.ts).
  const esqueci = () => {
    if (!email.trim()) return setErro('Informe seu e-mail acima para receber o link.');
    setErro('');
    setAviso('');
    setRecuperacao((r) => pedirRecuperacao(r, email));
  };
  const confirmarEnvio = async () => {
    if (!servico || recuperacao.fase !== 'confirmando') return;
    const alvo = recuperacao.email;
    setRecuperacao((r) => confirmarRecuperacao(r));
    const r = await servico.solicitarRecuperacaoSenhaSupabase(alvo);
    setRecuperacao((atual) => concluirRecuperacao(atual, !r.error));
    if (r.error) setErro(r.error);
    else setAviso(MENSAGEM_RECUPERACAO);
  };

  const campo =
    'login-campo mt-1 w-full rounded-lg border px-3 py-2.5 focus:outline-none focus:ring-4 focus:ring-blue-500/15';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Entrar no Nexus">
      <button type="button" aria-label="Fechar" onClick={onFechar} className="fundo-login login-fundo absolute inset-0 backdrop-blur-md" />
      <div className="login-cartao surgir relative w-full max-w-sm rounded-2xl border p-7 shadow-2xl shadow-blue-900/20">
        <button type="button" onClick={onFechar} aria-label="Fechar" className="login-fechar absolute right-3 top-3 rounded-lg p-1.5">
          <X className="h-5 w-5" />
        </button>
        <LogoNexus className="h-8 w-auto" />
        <h2 className="login-titulo mt-5 text-xl font-bold">{LOGIN_TITULO}</h2>
        <p className="login-texto text-sm">{LOGIN_SUBTITULO}</p>
        <form onSubmit={entrar} className="mt-5 space-y-3">
          <label htmlFor="login-rapido-email" className="login-rotulo block text-sm font-medium">
            E-mail
            <input
              id="login-rapido-email"
              name="email"
              ref={campoEmail}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              className={campo}
            />
          </label>
          <label htmlFor="login-rapido-senha" className="login-rotulo block text-sm font-medium">
            Senha
            <input
              id="login-rapido-senha"
              name="senha"
              type="password"
              aria-label="Senha"
              required
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              autoComplete="current-password"
              className={campo}
            />
          </label>
          {erro && (
            <p role="alert" className="login-alerta rounded-lg border px-3 py-2 text-sm font-medium">
              {erro}
            </p>
          )}
          {aviso && <p className="login-aviso text-sm">{aviso}</p>}
          <button
            type="submit"
            disabled={enviando || !servico}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-teal-500 px-5 py-3 font-semibold text-white shadow-lg shadow-blue-600/25 hover:brightness-110 disabled:opacity-60"
          >
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Entrar <ArrowRight className="h-4 w-4" /></>}
          </button>
        </form>
        <BotaoGoogle onClick={() => void google()} className="mt-3" />
        {recuperacao.fase === 'confirmando' || recuperacao.fase === 'enviando' ? (
          <div className="login-caixa mt-3 space-y-2 rounded-lg border p-3 text-sm">
            <p>
              Enviar o link para definir uma nova senha para <strong className="break-all">{recuperacao.email}</strong>?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void confirmarEnvio()}
                disabled={recuperacao.fase === 'enviando' || !servico}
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
        )}
      </div>
    </div>
  );
};
