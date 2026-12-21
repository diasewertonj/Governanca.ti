/**
 * Menu do perfil › Minha conta › Trocar minha senha (fora do primeiro login).
 * Mesmas regras da tela de definir senha; grava pela sessão atual (supabase.auth.updateUser).
 */
import React, { useState } from 'react';
import { CheckCircle2, Circle, KeyRound } from 'lucide-react';
import { Janela } from '../ui/Janela.tsx';
import { CampoSenha } from '../ui/CampoSenha.tsx';
import { definirSenhaSupabase } from '../../services/supabase.ts';

export const TrocarSenhaModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [feito, setFeito] = useState(false);

  const regras = [
    { ok: senha.length >= 10, texto: 'Pelo menos 10 caracteres' },
    { ok: /[a-zA-Z]/.test(senha) && /\d/.test(senha), texto: 'Letras e números' },
    { ok: senha.length > 0 && senha === confirmacao, texto: 'As duas senhas iguais' },
  ];

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (regras.some((r) => !r.ok)) return setErro('A senha ainda não atende a todos os requisitos.');
    setSalvando(true);
    setErro('');
    const r = await definirSenhaSupabase(senha);
    setSalvando(false);
    if (r.error) setErro(r.error);
    else setFeito(true);
  };

  return (
    <Janela
      tamanho="p"
      titulo="Trocar minha senha"
      subtitulo="Vale no próximo login, neste e em outros aparelhos"
      icone={<KeyRound />}
      onFechar={onClose}
      rodape={
        feito ? (
          <button type="button" onClick={onClose} className="btn btn-primario ml-auto">
            Fechar
          </button>
        ) : (
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onClose} className="btn btn-secundario">
              Cancelar
            </button>
            <button type="submit" form="form-trocar-senha" disabled={salvando} className="btn btn-primario">
              {salvando ? 'Salvando…' : 'Trocar senha'}
            </button>
          </div>
        )
      }
    >
      {feito ? (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">
          <CheckCircle2 className="ico text-emerald-600" />
          Senha trocada.
        </p>
      ) : (
        <form id="form-trocar-senha" onSubmit={salvar} className="space-y-3">
          <div>
            <label htmlFor="senha-nova" className="rotulo">Nova senha</label>
            <CampoSenha id="senha-nova" autoComplete="new-password" autoFocus value={senha} onChange={(e) => setSenha(e.target.value)} className="campo" />
          </div>
          <div>
            <label htmlFor="senha-confirmacao" className="rotulo">Repita a nova senha</label>
            <CampoSenha id="senha-confirmacao" autoComplete="new-password" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} className="campo" />
          </div>
          <ul className="space-y-1">
            {regras.map((r) => (
              <li key={r.texto} className={`flex items-center gap-2 ${r.ok ? 'text-emerald-700' : 'texto-aux'}`}>
                {r.ok ? <CheckCircle2 className="ico-sm" /> : <Circle className="ico-sm" />}
                {r.texto}
              </li>
            ))}
          </ul>
          {erro && <p className="erro">{erro}</p>}
        </form>
      )}
    </Janela>
  );
};
