import React, { useLayoutEffect, useState } from 'react';
import { aplicarTemaDoLogin } from '../../utils/tema.ts';
import { useApp } from '../../context/AppContext.tsx';
import { CampoSenha } from '../ui/CampoSenha.tsx';
import { KeyRound, Loader2 } from 'lucide-react';

// Fase 3: tela aberta pelo link de convite ou de recuperação de senha do Supabase
export const DefinirSenhaView: React.FC = () => {
  const { definirNovaSenha, tipoLinkSenha, settings, logout } = useApp();
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [saindo, setSaindo] = useState(false);
  // 22/12: mesma regra do login: segue o tema do site
  useLayoutEffect(() => aplicarTemaDoLogin(), []);
  // 22/12: antes encerrava a sessão mas a tela continuava aqui; agora volta ao login (landing)
  const cancelar = async () => {
    setSaindo(true);
    await logout();
    window.location.replace('/#entrar');
  };

  const regras = [
    { ok: senha.length >= 10, texto: 'Pelo menos 10 caracteres' },
    { ok: /[a-zA-Z]/.test(senha) && /\d/.test(senha), texto: 'Letras e números' },
    { ok: senha.length > 0 && senha === confirmacao, texto: 'As duas senhas iguais' },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (regras.some((r) => !r.ok)) {
      setErro('A senha ainda não atende a todos os requisitos.');
      return;
    }
    setSalvando(true);
    const res = await definirNovaSenha(senha);
    setSalvando(false);
    if (!res.success) setErro(res.error || 'Não foi possível salvar a senha.');
  };

  const titulo =
    tipoLinkSenha === 'invite'
      ? 'Bem-vindo(a)! Crie sua senha de acesso'
      : tipoLinkSenha === 'primeiro_acesso'
        ? 'Primeiro acesso: troque a senha provisória'
        : 'Defina sua nova senha';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex w-12 h-12 rounded-xl bg-blue-600 text-white items-center justify-center shadow-md mb-3">
          <KeyRound className="ico-lg" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">{titulo}</h1>
        <p className="mt-1 texto-aux">{settings.razaoSocial} · Nexus</p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <form onSubmit={handleSubmit} className="bg-white py-8 px-6 shadow-sm border border-slate-200/90 rounded-2xl sm:px-10 space-y-4">
          <div>
            <label htmlFor="nova-senha" className="rotulo">Nova senha</label>
            <CampoSenha
              id="nova-senha"
              autoComplete="new-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              className="campo"
            />
          </div>
          <div>
            <label htmlFor="confirma-senha" className="rotulo">Confirme a senha</label>
            <CampoSenha
              id="confirma-senha"
              autoComplete="new-password"
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.target.value)}
              className="campo"
            />
          </div>

          <ul className="space-y-1">
            {regras.map((r) => (
              <li key={r.texto} className={` ${r.ok ? 'text-emerald-700' : 'text-slate-500'}`}>
                {r.ok ? '✓' : '○'} {r.texto}
              </li>
            ))}
          </ul>

          {erro && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700">{erro}</div>
          )}

          <button
            type="submit"
            disabled={salvando}
            className="btn btn-primario w-full"
          >
            {salvando ? <Loader2 className="animate-spin" /> : 'Salvar senha e entrar'}
          </button>
          <button type="button" onClick={() => void cancelar()} disabled={saindo} className="btn btn-secundario w-full">
            Cancelar e voltar ao login
          </button>
        </form>
      </div>
    </div>
  );
};
