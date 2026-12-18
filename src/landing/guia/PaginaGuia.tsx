/**
 * Mini Manual: /guia (guia rápido, 1 página, imprime em A4) e /manual (manual completo:
 * apresentação, módulos com exemplos, ligação entre setores e perfis; é a fonte do PDF
 * em public/manual-nexus.pdf — npm run manual:pdf).
 */
import React, { useEffect } from 'react';
import { ArrowLeft, ArrowRight, Check, Download, Printer, X } from 'lucide-react';
import { LogoNexus } from '../Landing.tsx';
import { Rodape } from '../Rodape.tsx';
import { ANTES_DEPOIS, DIA_A_DIA, LIGACOES, MODULOS, PARA_QUEM, PERFIS, PRIMEIROS_PASSOS, VENDA, type Setor } from './conteudo.ts';

export type PaginaMini = 'guia' | 'manual';
export const ROTAS_GUIA: Record<string, PaginaMini> = { '/guia': 'guia', '/manual': 'manual' };
export const PDF_MANUAL = '/manual-nexus.pdf';

const COR_SETOR: Record<Setor, string> = {
  'T.I.': 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
  RH: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
  Compras: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  Gestor: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200',
  Colaborador: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
};

const SeloSetor: React.FC<{ setor: Setor }> = ({ setor }) => (
  <span className={`inline-flex shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${COR_SETOR[setor]}`}>{setor}</span>
);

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

const Rotulo: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-sm font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">{children}</p>
);

/** Modelo A: o que o Nexus faz, como os setores se ligam e os primeiros passos */
const GuiaRapido: React.FC = () => (
  <main className="mx-auto max-w-4xl px-4 py-10 print:max-w-none print:px-0 print:py-0">
    <div className="hidden print:mb-3 print:block">
      <LogoNexus className="h-7 w-auto" />
    </div>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl print:text-2xl">Guia rápido do Nexus</h1>
        <p className="mt-2 leading-relaxed text-slate-600 dark:text-slate-300 print:mt-1 print:text-xs">{VENDA.texto}</p>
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
          <Download className="h-4 w-4" /> Manual completo (PDF)
        </a>
      </div>
    </div>

    <section aria-labelledby="guia-faz" className="mt-10 print:mt-4">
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

    <section aria-labelledby="guia-ligacoes" className="mt-10 print:mt-4">
      <h2 id="guia-ligacoes" className="text-xl font-semibold print:text-base">Como os setores se conectam</h2>
      <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800 print:mt-2">
        {LIGACOES.map((l) => (
          <li key={l.titulo} className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-[8rem_1fr] sm:items-center print:grid-cols-[6.5rem_1fr] print:gap-1 print:p-2">
            <span className="font-semibold text-slate-900 dark:text-white print:text-sm">{l.titulo}</span>
            <span className="flex flex-wrap items-center gap-1">
              {l.etapas.map((e, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />}
                  <SeloSetor setor={e.setor} />
                </React.Fragment>
              ))}
              <span className="ml-1 text-sm text-slate-600 dark:text-slate-300 print:text-xs">{l.resultado}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>

    <section aria-labelledby="guia-passos" className="mt-10 print:mt-4">
      <h2 id="guia-passos" className="text-xl font-semibold print:text-base">Primeiros passos</h2>
      <ol className="mt-4 space-y-3 print:mt-2 print:space-y-1.5">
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

    <section aria-labelledby="guia-dia" className="mt-10 rounded-xl bg-slate-50 p-5 dark:bg-slate-900 print:hidden">
      <h2 id="guia-dia" className="font-semibold print:text-sm">No dia a dia</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300 print:text-xs">
        {DIA_A_DIA.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 print:hidden">
        Exemplos de cada módulo, o caminho completo entre os setores e o que cada perfil faz estão no{' '}
        <a href={PDF_MANUAL} download className="font-semibold text-blue-700 hover:underline dark:text-blue-400">
          manual completo em PDF
        </a>
        .
      </p>
    </section>
  </main>
);

/** Modelo B: apresentação, módulos, ligações entre setores e uma parte por perfil (cada uma em página nova no PDF) */
const ManualCompleto: React.FC = () => (
  <main className="mx-auto max-w-4xl px-4 py-10 print:max-w-none print:px-0 print:py-0">
    {/* Capa: a venda */}
    <section aria-labelledby="manual-titulo">
      <LogoNexus className="h-9 w-auto" />
      <p className="mt-8 text-sm font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400 print:mt-4">Manual do Nexus</p>
      <h1 id="manual-titulo" className="mt-2 max-w-3xl text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
        {VENDA.titulo}
      </h1>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed text-slate-600 dark:text-slate-300 print:text-base">{VENDA.texto}</p>
      <button type="button" onClick={() => window.print()} className="mt-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden dark:hover:text-white">
        <Printer className="h-4 w-4" /> Imprimir
      </button>

      <h2 className="mt-8 text-xl font-semibold print:mt-5">O que muda no dia a dia</h2>
      <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="grid grid-cols-2 bg-slate-50 text-sm font-semibold dark:bg-slate-900">
          <span className="px-4 py-2 text-slate-500 dark:text-slate-400">Sem o Nexus</span>
          <span className="px-4 py-2 text-blue-700 dark:text-blue-400">Com o Nexus</span>
        </div>
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {ANTES_DEPOIS.map((a) => (
            <li key={a.antes} className="grid grid-cols-2 text-sm leading-relaxed">
              <span className="flex gap-2 px-4 py-2.5 text-slate-500 dark:text-slate-400">
                <X className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
                {a.antes}
              </span>
              <span className="flex gap-2 border-l border-slate-200 px-4 py-2.5 text-slate-800 dark:border-slate-800 dark:text-slate-100">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                {a.depois}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <h2 className="mt-8 text-xl font-semibold print:mt-5">Para quem é</h2>
      <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 print:grid-cols-3">
        {PARA_QUEM.map((p) => (
          <li key={p.titulo} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <p className="font-semibold">{p.titulo}</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{p.texto}</p>
          </li>
        ))}
      </ul>
    </section>

    {/* Módulos com exemplos */}
    <section aria-labelledby="manual-modulos" className="mt-14 break-before-page print:mt-0">
      <Rotulo>O sistema</Rotulo>
      <h2 id="manual-modulos" className="mt-1 border-b border-slate-200 pb-3 text-2xl font-bold dark:border-slate-800">
        O que o Nexus faz, na prática
      </h2>
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
        {MODULOS.map((m) => (
          <div key={m.titulo} className="break-inside-avoid rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <p className="font-semibold text-slate-900 dark:text-white">{m.titulo}</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{m.texto}</p>
            <ul className="mt-3 space-y-1.5">
              {m.exemplos.map((x) => (
                <li key={x} className="flex gap-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                  {x}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>

    {/* Ligações entre setores */}
    <section aria-labelledby="manual-ligacoes" className="mt-14 break-before-page print:mt-0">
      <Rotulo>Trabalho em equipe</Rotulo>
      <h2 id="manual-ligacoes" className="mt-1 border-b border-slate-200 pb-3 text-2xl font-bold dark:border-slate-800">
        Como os setores se conectam
      </h2>
      <p className="mt-4 leading-relaxed text-slate-700 dark:text-slate-300 print:mt-3 print:text-sm">
        Cada tarefa passa de um setor para o outro dentro do sistema, com aviso para quem é a vez. Ninguém precisa cobrar por e-mail nem conferir planilha.
      </p>
      <div className="mt-5 space-y-3 print:mt-3">
        {LIGACOES.map((l) => (
          <div key={l.titulo} className="break-inside-avoid rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold text-slate-900 dark:text-white">{l.titulo}</p>
              <p className="text-sm font-medium text-teal-700 dark:text-teal-300">{l.resultado}</p>
            </div>
            <ol className="mt-2 space-y-1">
              {l.etapas.map((e, i) => (
                <li key={i} className="grid grid-cols-[1.5rem_6.5rem_1fr] items-start gap-2 text-sm leading-snug">
                  <span className="font-semibold text-slate-400">{i + 1}.</span>
                  <span>
                    <SeloSetor setor={e.setor} />
                  </span>
                  <span className="text-slate-700 dark:text-slate-200">{e.acao}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>

    {/* Como começar */}
    <section aria-labelledby="manual-comecar" className="mt-14 break-before-page print:mt-0">
      <Rotulo>Primeiros passos</Rotulo>
      <h2 id="manual-comecar" className="mt-1 border-b border-slate-200 pb-3 text-2xl font-bold dark:border-slate-800">
        Como começar
      </h2>
      <ol className="mt-5 space-y-4">
        {PRIMEIROS_PASSOS.map((p, i) => (
          <li key={p.titulo} className="flex gap-3">
            <Numero n={i + 1} />
            <span>
              <span className="block font-semibold text-slate-900 dark:text-white">{p.titulo}</span>
              <span className="block text-sm leading-relaxed text-slate-600 dark:text-slate-300">{p.texto}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-8 rounded-xl bg-slate-50 p-5 dark:bg-slate-900">
        <p className="font-semibold">No dia a dia</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
          {DIA_A_DIA.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
      <p className="mt-8 font-semibold">Nas próximas páginas, a parte de cada perfil:</p>
      <nav aria-label="Perfis" className="mt-3 flex flex-wrap gap-2">
        {PERFIS.map((p) => (
          <a key={p.id} href={`#${p.id}`} className="rounded-full border border-slate-300 px-4 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900">
            {p.perfil}
          </a>
        ))}
      </nav>
    </section>

    {PERFIS.map((p) => (
      <section key={p.id} id={p.id} aria-labelledby={`perfil-${p.id}`} className="mt-14 break-before-page print:mt-0">
        <Rotulo>Perfil</Rotulo>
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
    document.title = pagina === 'guia' ? 'Guia rápido · Nexus' : 'Manual do Nexus';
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
      {pagina === 'guia' ? <GuiaRapido /> : <ManualCompleto />}
      <div className="print:hidden">
        <Rodape />
      </div>
    </div>
  );
};
