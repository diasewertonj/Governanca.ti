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
    nome: 'Empresa',
    descricao: 'Para a empresa que cuida da própria T.I.',
    preco_assento: null,
    minimo_assentos: 30,
    limite_empresas: 1,
    inclui: ['1 empresa', 'Todo o sistema: inventário, licenças, contratos, chamados, admissão e desligamento', 'Custos da T.I. e relatórios', 'Suporte por e-mail em horário comercial'],
    destaque: false,
  },
  {
    id: 'profissional',
    nome: 'Multiempresa',
    descricao: 'Para grupos, holdings e prestadoras que cuidam da T.I. de várias empresas ou clientes.',
    preco_assento: null,
    minimo_assentos: 100,
    limite_empresas: null,
    inclui: ['Várias empresas na mesma conta', 'Todo o sistema: inventário, licenças, contratos, chamados, admissão e desligamento', 'Custos da T.I. e relatórios', 'Suporte por e-mail em horário comercial'],
    destaque: true,
  },
];

/** `compacto`: versão menor para dentro do sistema (Minha assinatura); a landing usa a grande */
/** O sistema já troca a escala de cinzas no escuro (index.css); a landing não. Dentro do sistema, dark: inverteria duas vezes. */
const CORES_SITE = { fundo: 'dark:bg-slate-900', borda: 'dark:border-slate-700', titulo: 'dark:text-white', texto: 'dark:text-slate-300', apoio: 'dark:text-slate-400', item: 'dark:text-slate-200' };
const CORES_SISTEMA: typeof CORES_SITE = { fundo: '', borda: '', titulo: '', texto: '', apoio: '', item: '' };

export const CartaoPlano: React.FC<{ plano: PlanoSite; atual?: boolean; acao?: React.ReactNode; compacto?: boolean }> = ({ plano, atual, acao, compacto }) => {
  const cor = compacto ? CORES_SISTEMA : CORES_SITE;
  return (
  <div
    className={`relative flex h-full flex-col border bg-white ${cor.fundo} ${compacto ? 'rounded-xl p-4' : 'rounded-3xl p-7'} ${
      atual && compacto
        ? 'border-emerald-500 ring-1 ring-emerald-500'
        : plano.destaque
          ? `border-blue-500 ring-1 ring-blue-500 dark:border-blue-500 ${compacto ? '' : 'shadow-xl shadow-blue-600/15'}`
          : `border-slate-200 ${cor.borda}`
    }`}
  >
    {(plano.destaque || atual) && (
      <span
        className={`absolute -top-3 rounded-full px-3 text-xs font-semibold text-white ${compacto ? 'left-4 py-0.5' : 'left-7 py-1'} ${atual ? 'bg-[#047857]' : 'bg-gradient-to-r from-blue-600 to-teal-500'}`}
      >
        {atual ? 'Seu plano' : plano.limite_empresas == null ? 'Para várias empresas' : 'Plano em destaque'}
      </span>
    )}
    <h3 className={`${compacto ? 'text-lg' : 'text-2xl'} font-bold text-slate-900 ${cor.titulo}`}>{plano.nome}</h3>
    {plano.descricao && <p className={`mt-1 text-slate-600 ${cor.texto} ${compacto ? 'text-sm' : ''}`}>{plano.descricao}</p>}
    <div className={compacto ? 'mt-3' : 'mt-5'}>
      {plano.preco_assento != null ? (
        <>
          <p className={`${compacto ? 'text-2xl' : 'text-4xl'} font-bold tracking-tight text-slate-900 ${cor.titulo}`}>
            {precoTexto(plano.preco_assento)}
            <span className={`${compacto ? 'text-sm' : 'text-base'} font-medium text-slate-500 ${cor.apoio}`}> por pessoa/mês</span>
          </p>
          <p className={`mt-1 text-sm text-slate-500 ${cor.apoio}`}>
            {plano.minimo_assentos > 1 ? `A partir de ${plano.minimo_assentos} pessoas` : 'Sem mínimo de pessoas'}
          </p>
          {!compacto && (
            <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">
              Ex.: {Math.max(plano.limite_empresas == null ? 50 : 10, plano.minimo_assentos)} pessoas ={' '}
              {precoTexto(plano.preco_assento * Math.max(plano.limite_empresas == null ? 50 : 10, plano.minimo_assentos))}/mês
            </p>
          )}
        </>
      ) : (
        <>
          <p className={`${compacto ? 'text-2xl' : 'text-4xl'} font-bold tracking-tight text-slate-900 ${cor.titulo}`}>Sob consulta</p>
          <p className={`mt-1 text-sm text-slate-500 ${cor.apoio}`}>
            {plano.minimo_assentos > 1 ? `A partir de ${plano.minimo_assentos} pessoas · ` : ''}preço por pessoa gerenciada
          </p>
        </>
      )}
    </div>
    <ul className={`flex-1 ${compacto ? 'mt-3 space-y-1.5 text-sm' : 'mt-6 space-y-2.5'}`}>
      {plano.inclui.map((x) => (
        <li key={x} className={`flex items-start gap-2 text-slate-700 ${cor.item}`}>
          <CheckCircle2 className={`mt-0.5 shrink-0 text-teal-500 ${compacto ? 'h-4 w-4' : 'h-5 w-5'}`} /> {x}
        </li>
      ))}
    </ul>
    {acao && <div className={compacto ? 'mt-4' : 'mt-7'}>{acao}</div>}
  </div>
  );
};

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
                  {p.preco_assento == null ? 'Falar com a gente' : 'Começar teste grátis'} <ArrowRight className="h-4 w-4" />
                </a>
              }
            />
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
        Pessoa gerenciada é cada colaborador cadastrado e não desligado, com ou sem login, somando todas as empresas da conta. Externos não contam. O preço
        contratado fica congelado por 12 meses. O suporte por e-mail, em horário comercial, é o mesmo nos dois planos.
      </p>
    </>
  );
};
