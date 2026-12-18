/**
 * Seção 47 · Rodapé da landing e das páginas legais: links legais, contato e o aviso de
 * armazenamento no navegador (sem banner: só itens necessários, sem rastreamento).
 */
import React from 'react';
import { LogIn } from 'lucide-react';
import { LogoNexus } from './Landing.tsx';

const LINKS: [string, string][] = [
  ['/guia', 'Guia rápido'],
  ['/termos', 'Termos de uso'],
  ['/privacidade', 'Política de privacidade'],
  ['/dpa', 'Acordo de tratamento de dados'],
  ['/#contato', 'Contato'],
];

export const Rodape: React.FC = () => (
  <footer className="border-t border-slate-200 dark:border-slate-800">
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-10 text-sm text-slate-500 sm:grid-cols-[1fr_auto] dark:text-slate-400">
      <div>
        <LogoNexus className="h-7 w-auto" />
        <p className="mt-2">Cada pessoa, equipamento e licença no lugar certo.</p>
        <nav aria-label="Documentos e contato" className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
          {LINKS.map(([href, rotulo]) => (
            <a key={href} href={href} className="font-medium text-slate-700 hover:text-blue-700 hover:underline dark:text-slate-300 dark:hover:text-blue-400">
              {rotulo}
            </a>
          ))}
        </nav>
        <p id="privacidade" className="mt-4 max-w-2xl">
          Este site não usa cookies de publicidade nem de rastreamento: o navegador guarda só a sessão de login e as escolhas de tela, como o tema.{' '}
          <a href="/privacidade" className="underline hover:text-slate-800 dark:hover:text-white">
            Detalhes na Política de privacidade
          </a>
          .
        </p>
      </div>
      <a href="/app/" className="inline-flex items-center gap-1.5 self-start font-semibold text-blue-700 hover:underline dark:text-blue-400">
        <LogIn className="h-4 w-4" /> Entrar no sistema
      </a>
    </div>
  </footer>
);
