/**
 * Seção 47 · Páginas /termos, /privacidade e /dpa (mesmo pacote da landing, sem o sistema).
 * Topo: "Versão X · vigente desde DD/MM/AAAA"; dados do fornecedor lidos do banco.
 */
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { LogoNexus } from '../Landing.tsx';
import { Rodape } from '../Rodape.tsx';
import { VERSAO_TERMOS, VIGENTE_DESDE, dataBr, fornecedorPublico, type Fornecedor } from '../publico.ts';
import { TITULOS, secoes, type DocLegal } from './textos.tsx';

export const ROTAS_LEGAIS: Record<string, DocLegal> = { '/termos': 'termos', '/privacidade': 'privacidade', '/dpa': 'dpa' };

export const PaginaLegal: React.FC<{ doc: DocLegal }> = ({ doc }) => {
  const [f, setF] = useState<Fornecedor | null>(null);
  useEffect(() => {
    document.title = `${TITULOS[doc]} · Nexus`;
    fornecedorPublico().then(setF, () => undefined);
  }, [doc]);

  return (
    <div className="min-h-screen bg-white text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
          <a href="/" aria-label="Nexus — início">
            <LogoNexus />
          </a>
          <a href="/" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            <ArrowLeft className="h-4 w-4" /> Voltar ao site
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-10">
        <nav aria-label="Documentos" className="flex flex-wrap gap-2 print:hidden">
          {(Object.keys(TITULOS) as DocLegal[]).map((d) => (
            <a
              key={d}
              href={`/${d}`}
              aria-current={d === doc ? 'page' : undefined}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
                d === doc ? 'bg-blue-600 text-white' : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900'
              }`}
            >
              {TITULOS[d]}
            </a>
          ))}
        </nav>
        <h1 className="mt-8 text-3xl font-bold tracking-tight sm:text-4xl">{TITULOS[doc]}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <span>
            Versão {VERSAO_TERMOS} · vigente desde {dataBr(VIGENTE_DESDE)}
          </span>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 hover:text-slate-800 print:hidden dark:hover:text-white">
            <Printer className="h-4 w-4" /> Imprimir
          </button>
        </p>
        <div className="mt-8 space-y-8">
          {secoes(doc, f).map((s) => (
            <section key={s.titulo}>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">{s.titulo}</h2>
              {s.corpo.map((c, i) => (
                <p key={i} className="mt-3 leading-relaxed text-slate-700 dark:text-slate-300">
                  {c}
                </p>
              ))}
            </section>
          ))}
        </div>
      </main>
      <Rodape />
    </div>
  );
};
