/**
 * Fase 13.4b · Login só da plataforma: o app inteiro é o painel (sem empresa, sem menu de
 * operação, sem seletor nem notificações). No topo: o login, trocar senha e sair.
 */
import React, { useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { LogoNexus } from '../../landing/Landing.tsx';
import { TrocarSenhaModal } from '../auth/TrocarSenhaModal.tsx';
import { DialogoHost } from '../ui/dialogo.tsx';
import { PlataformaView } from './PlataformaView.tsx';

export const PlataformaShell: React.FC = () => {
  const { supabaseUser, logout } = useApp();
  const [trocarSenha, setTrocarSenha] = useState(false);
  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-3 py-2 sm:px-6">
          <LogoNexus className="h-8 w-auto" />
          <span className="selo selo-info">Plataforma</span>
          <span className="texto-aux ml-auto hidden sm:inline">{supabaseUser?.email}</span>
          <button type="button" onClick={() => setTrocarSenha(true)} className="btn btn-sm btn-discreto">
            <KeyRound aria-hidden="true" /> Trocar senha
          </button>
          <button type="button" onClick={() => void logout()} className="btn btn-sm btn-secundario">
            <LogOut aria-hidden="true" /> Sair
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl p-3 sm:p-6 lg:p-8">
        <PlataformaView />
      </main>
      {trocarSenha && <TrocarSenhaModal onClose={() => setTrocarSenha(false)} />}
      <DialogoHost />
    </div>
  );
};
