/**
 * Seção 47 · Planos (modelo B aprovado): faixa "14 dias grátis" e dois cartões grandes.
 * Preço por pessoa, mínimo e a lista do que inclui vêm do banco (Plataforma › Planos);
 * sem preço definido, o cartão mostra "Sob consulta". O cartão também é usado em
 * Administração › Minha assinatura.
 */
import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Gift } from 'lucide-react';
import { planosSite, precoTexto, type PlanoSite } from './publico.ts';

/** Enquanto o banco não responde (ou sem banco): o modelo aprovado, sem preço */
export const PLANOS_PADRAO: PlanoSite[] = [
  {
    id: 'essencial',
    nome: 'Essencial',
    descricao: 'Para a empresa que cuida da própria T.I.',
    preco_assento: null,
    minimo_assentos: 1,
    limite_empresas: 1,
    inclui: ['1 empresa', 'Todo o sistema: inventário, licenças, contratos, chamados, admissão e desligamento', 'Custos da T.I. e relatórios', 'Suporte por e-mail'],
    destaque: false,
  },
  {
    id: 'profissional',
    nome: 'Profissional',
    descricao: 'Para grupos e para quem cuida da T.I. de várias empresas.',
    preco_assento: null,
    minimo_assentos: 1,
    limite_empresas: null,
    inclui: ['Tudo do Essencial', 'Várias empresas na mesma conta', 'Implantação assistida', 'Suporte prioritário'],
    destaque: true,
  },
];

export const CartaoPlano: React.FC<{ plano: PlanoSite; atual?: boolean; acao?: React.ReactNode }> = ({ plano, atual, acao }) => (
  <div
    className={`relative flex h-full flex-col rounded-3xl border bg-white p-7 dark:bg-slate-900 ${
      plano.destaque ? 'border-blue-500 shadow-xl shadow-blue-600/15 ring-1 ring-blue-500 dark:border-blue-500' : 'border-slate-200 dark:border-slate-700'
    }`}
  >
    {(plano.destaque || atual) && (
      <span
        className={`absolute -top-3 left-7 rounded-full px-3 py-1 text-xs font-semibold text-white ${atual ? 'bg-emerald-600' : 'bg-gradient-to-r from-blue-600 to-teal-500'}`}
      >
        {atual ? 'Seu plano' : 'Mais escolhido'}
      </span>
    )}
    <h3 className="text-2xl font-bold text-slate-900 dark:text-white">{plano.nome}</h3>
    {plano.descricao && <p className="mt-1 text-slate-600 dark:text-slate-300">{plano.descricao}</p>}
    <div className="mt-5">
      {plano.preco_assento != null ? (
        <>
          <p className="text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            {precoTexto(plano.preco_assento)}
            <span className="text-base font-medium text-slate-500 dark:text-slate-400"> por pessoa/mês</span>
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {plano.minimo_assentos > 1 ? `A partir de ${plano.minimo_assentos} pessoas` : 'Sem mínimo de pessoas'}
          </p>
        </>
      ) : (
        <>
          <p className="text-4xl font-bold tracking-tight text-slate-900 dark:text-white">Sob consulta</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {plano.minimo_assentos > 1 ? `A partir de ${plano.minimo_assentos} pessoas · ` : ''}preço por pessoa gerenciada
          </p>
        </>
      )}
    </div>
    <ul className="mt-6 flex-1 space-y-2.5">
      {plano.inclui.map((x) => (
        <li key={x} className="flex items-start gap-2 text-slate-700 dark:text-slate-200">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-500" /> {x}
        </li>
      ))}
    </ul>
    {acao && <div className="mt-7">{acao}</div>}
  </div>
);

export const Planos: React.FC = () => {
  const [planos, setPlanos] = useState<PlanoSite[]>(PLANOS_PADRAO);
  useEffect(() => {
    let vivo = true;
    planosSite().then(
      (l) => vivo && l.length > 0 && setPlanos(l),
      () => undefined
    );
    return () => {
      vivo = false;
    };
  }, []);

  return (
    <>
      <div className="revelar flex flex-col items-start justify-between gap-4 rounded-2xl border border-teal-200 bg-teal-50 px-6 py-5 sm:flex-row sm:items-center dark:border-teal-900 dark:bg-teal-950/40">
        <p className="flex items-center gap-3 text-lg font-semibold text-teal-900 dark:text-teal-200">
          <Gift className="h-6 w-6 shrink-0" /> 14 dias grátis em qualquer plano, sem cartão
        </p>
        <a
          href="#teste-gratis"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-teal-500 px-5 py-2.5 font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110"
        >
          Começar teste grátis <ArrowRight className="h-4 w-4" />
        </a>
      </div>
      <div className={`mt-10 grid grid-cols-1 gap-6 ${planos.length > 1 ? 'md:grid-cols-2' : ''}`}>
        {planos.map((p) => (
          <div key={p.id} className="revelar">
            <CartaoPlano
              plano={p}
              acao={
                <a
                  href={p.preco_assento == null ? '#contato' : '#teste-gratis'}
                  className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 font-semibold transition ${
                    p.destaque
                      ? 'bg-gradient-to-r from-blue-600 to-teal-500 text-white shadow-lg shadow-blue-600/25 hover:brightness-110'
                      : 'border border-slate-300 text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {p.preco_assento == null ? 'Falar com a gente' : 'Testar grátis'} <ArrowRight className="h-4 w-4" />
                </a>
              }
            />
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
        Pessoa gerenciada é cada colaborador cadastrado e não desligado, com ou sem login, somando todas as empresas da conta. Externos não contam. Quem já assina
        mantém o preço contratado.
      </p>
    </>
  );
};
