/**
 * Mini Manual: /guia (guia rápido, 1 página, imprime em A4) e /manual (manual por
 * perfil; é a fonte do PDF em public/manual-nexus.pdf — npm run manual:pdf).
 */
import React, { useEffect } from 'react';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import { LogoNexus } from '../Landing.tsx';
import { Rodape } from '../Rodape.tsx';
import { DIA_A_DIA, MODULOS, PERFIS, PRIMEIROS_PASSOS } from './conteudo.ts';

export type PaginaMini = 'guia' | 'manual';
export const ROTAS_GUIA: Record<string, PaginaMini> = { '/guia': 'guia', '/manual': 'manual' };
export const PDF_MANUAL = '/manual-nexus.pdf';

const Topo: React.FC = () => (
  <header className="border-b border-slate-200 print:hidden dark:border-slate-800">
    <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
      <a href="/" aria-label="Nexus — início">
        <LogoNexus />
      </a>
      <a href="/" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
        <ArrowLeft className="h-4 w-4" /> Voltar ao site
      </a>
    </div>
  </header>
);

const Numero: React.FC<{ n: number }> = ({ n }) => (
  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white print:h-6 print:w-6">{n}</span>
);

/** Modelo A: o que o Nexus faz e os primeiros passos */
const GuiaRapido: React.FC = () => (
  <main className="mx-auto max-w-4xl px-4 py-10 print:max-w-none print:px-0 print:py-0">
    <div className="hidden print:mb-4 print:block">
      <LogoNexus className="h-7 w-auto" />
    </div>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl print:text-2xl">Guia rápido do Nexus</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-300 print:mt-1 print:text-sm">Governança de T.I. e RH num só lugar: o que o sistema faz e como começar.</p>
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
        >
          <Printer className="h-4 w-4" /> Imprimir ou salvar em PDF
        </button>
        <a href={PDF_MANUAL} download className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          <Download className="h-4 w-4" /> Manual por perfil (PDF)
        </a>
      </div>
    </div>

    <section aria-labelledby="guia-faz" className="mt-10 print:mt-5">
      <h2 id="guia-faz" className="text-xl font-semibold print:text-base">O que o Nexus faz</h2>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 print:mt-2 print:grid-cols-3 print:gap-2">
        {MODULOS.map((m) => (
          <li key={m.titulo} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 print:p-2.5">
            <p className="font-semibold text-slate-900 dark:text-white print:text-sm">{m.titulo}</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300 print:text-xs">{m.texto}</p>
          </li>
        ))}
      </ul>
    </section>

    <section aria-labelledby="guia-passos" className="mt-10 print:mt-5">
      <h2 id="guia-passos" className="text-xl font-semibold print:text-base">Primeiros passos</h2>
      <ol className="mt-4 space-y-3 print:mt-2 print:space-y-2">
        {PRIMEIROS_PASSOS.map((p, i) => (
          <li key={p.titulo} className="flex gap-3">
            <Numero n={i + 1} />
            <span>
              <span className="block font-semibold text-slate-900 dark:text-white print:text-sm">{p.titulo}</span>
              <span className="block text-sm leading-relaxed text-slate-600 dark:text-slate-300 print:text-xs">{p.texto}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>

    <section aria-labelledby="guia-dia" className="mt-10 rounded-xl bg-slate-50 p-5 dark:bg-slate-900 print:mt-5 print:p-3">
      <h2 id="guia-dia" className="font-semibold print:text-sm">No dia a dia</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300 print:text-xs">
        {DIA_A_DIA.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 print:hidden">
        O que cada perfil (T.I., RH, Compras e Colaborador) faz está no{' '}
        <a href={PDF_MANUAL} download className="font-semibold text-blue-700 hover:underline dark:text-blue-400">
          manual por perfil em PDF
        </a>
        .
      </p>
    </section>
  </main>
);

/** Modelo B: uma seção por perfil, cada uma começa numa página nova no PDF */
const ManualPerfis: React.FC = () => (
  <main className="mx-auto max-w-4xl px-4 py-10 print:max-w-none print:px-0 print:py-0">
    <section className="print:flex print:min-h-[250mm] print:flex-col print:items-start print:justify-center">
      <LogoNexus className="h-9 w-auto" />
      <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl">Manual de uso por perfil</h1>
      <p className="mt-3 max-w-2xl leading-relaxed text-slate-600 dark:text-slate-300">
        Cada pessoa entra no Nexus com um perfil e vê no menu só o que é dela. Leia a parte do seu perfil: o que aparece no menu, os primeiros passos e as tarefas mais comuns.
      </p>
      <nav aria-label="Perfis" className="mt-6 flex flex-wrap gap-2">
        {PERFIS.map((p) => (
          <a key={p.id} href={`#${p.id}`} className="rounded-full border border-slate-300 px-4 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900">
            {p.perfil}
          </a>
        ))}
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm text-slate-500 hover:text-slate-800 print:hidden dark:hover:text-white">
          <Printer className="h-4 w-4" /> Imprimir
        </button>
      </nav>
      <div className="mt-8 rounded-xl bg-slate-50 p-5 dark:bg-slate-900">
        <p className="font-semibold">Primeiros passos da empresa</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
          {PRIMEIROS_PASSOS.map((p) => (
            <li key={p.titulo}>
              <span className="font-semibold text-slate-800 dark:text-slate-100">{p.titulo}.</span> {p.texto}
            </li>
          ))}
        </ol>
      </div>
    </section>

    {PERFIS.map((p) => (
      <section key={p.id} id={p.id} aria-labelledby={`perfil-${p.id}`} className="mt-14 break-before-page print:mt-0">
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">Perfil</p>
        <h2 id={`perfil-${p.id}`} className="mt-1 border-b border-slate-200 pb-3 text-2xl font-bold dark:border-slate-800">
          {p.perfil}
        </h2>
        <p className="mt-4 leading-relaxed text-slate-700 dark:text-slate-300">{p.resumo}</p>

        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 print:grid-cols-2">
          <div>
            <h3 className="font-semibold">O que aparece no menu</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
              {p.menu.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-semibold">Primeiros passos</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
              {p.primeiros.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ol>
          </div>
        </div>

        <h3 className="mt-8 font-semibold">Tarefas do dia a dia</h3>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
          {p.rotinas.map((r) => (
            <div key={r.titulo} className="break-inside-avoid rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <p className="font-semibold text-slate-900 dark:text-white">{r.titulo}</p>
              <ol className="mt-2 space-y-2">
                {r.passos.map((s, i) => (
                  <li key={s} className="flex gap-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-blue-700 dark:text-blue-400">{i + 1}.</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>
    ))}
  </main>
);

export const PaginaGuia: React.FC<{ pagina: PaginaMini }> = ({ pagina }) => {
  useEffect(() => {
    document.title = pagina === 'guia' ? 'Guia rápido · Nexus' : 'Manual de uso por perfil · Nexus';
  }, [pagina]);
  // Impressão sempre no tema claro (o tema escuro volta depois)
  useEffect(() => {
    const raiz = document.documentElement;
    let estavaEscuro = false;
    const antes = () => {
      estavaEscuro = raiz.classList.contains('dark');
      raiz.classList.remove('dark');
    };
    const depois = () => raiz.classList.toggle('dark', estavaEscuro);
    window.addEventListener('beforeprint', antes);
    window.addEventListener('afterprint', depois);
    return () => {
      window.removeEventListener('beforeprint', antes);
      window.removeEventListener('afterprint', depois);
    };
  }, []);
  return (
    <div className="min-h-screen bg-white text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100 print:bg-white print:text-slate-900">
      <Topo />
      {pagina === 'guia' ? <GuiaRapido /> : <ManualPerfis />}
      <div className="print:hidden">
        <Rodape />
      </div>
    </div>
  );
};
