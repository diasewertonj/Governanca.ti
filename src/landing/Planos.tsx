/**
 * Seção 47 · Planos (modelo B aprovado): faixa "14 dias grátis" e dois cartões grandes.
 * Preço por pessoa, mínimo e a lista do que inclui vêm do banco (Plataforma › Planos);
 * sem preço definido, o cartão mostra "Sob consulta". Administração › Minha assinatura usa o
 * cartão pequeno (CartaoPlano).
 */
import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Ic } from './desenhos.tsx';
import { planosSite, precoTexto, type PlanoSite } from './publico.ts';

/** Enquanto o banco não responde (ou sem banco): os mesmos nomes do banco, sem preço nem mínimo */
export const PLANOS_PADRAO: PlanoSite[] = [
  {
    id: 'essencial',
    nome: 'Essencial',
    descricao: 'Para a empresa que cuida da própria T.I.',
    preco_assento: null,
    minimo_assentos: 1,
    limite_empresas: 1,
    inclui: ['1 empresa', 'Todo o sistema: inventário, licenças, contratos, chamados, admissão e desligamento', 'Custos da T.I. e relatórios', 'Suporte por e-mail em horário comercial'],
    destaque: false,
  },
  {
    id: 'profissional',
    nome: 'Profissional',
    descricao: 'Para grupos, holdings e prestadoras que cuidam da T.I. de várias empresas ou clientes.',
    preco_assento: null,
    minimo_assentos: 1,
    limite_empresas: null,
    inclui: ['Várias empresas na mesma conta', 'Todo o sistema: inventário, licenças, contratos, chamados, admissão e desligamento', 'Custos da T.I. e relatórios', 'Suporte por e-mail em horário comercial'],
    destaque: true,
  },
];

/** Cartão pequeno, de Administração › Minha assinatura. O sistema já troca a escala de cinzas no escuro (index.css). */
export const CartaoPlano: React.FC<{ plano: PlanoSite; atual?: boolean; acao?: React.ReactNode }> = ({ plano, atual, acao }) => (
  <div
    className={`relative flex h-full flex-col rounded-xl border bg-white p-4 ${
      atual ? 'border-emerald-500 ring-1 ring-emerald-500' : plano.destaque ? 'border-blue-500 ring-1 ring-blue-500 dark:border-blue-500' : 'border-slate-200'
    }`}
  >
    {(plano.destaque || atual) && (
      <span className={`absolute -top-3 left-4 rounded-full px-3 py-0.5 text-xs font-semibold text-white ${atual ? 'bg-[#047857]' : 'bg-gradient-to-r from-blue-600 to-teal-500'}`}>
        {atual ? 'Seu plano' : plano.limite_empresas == null ? 'Para várias empresas' : 'Plano em destaque'}
      </span>
    )}
    <h3 className="text-lg font-bold text-slate-900">{plano.nome}</h3>
    {plano.descricao && <p className="mt-1 text-sm text-slate-600">{plano.descricao}</p>}
    <div className="mt-3">
      {plano.preco_assento != null ? (
        <>
          <p className="text-2xl font-bold tracking-tight text-slate-900">
            {precoTexto(plano.preco_assento)}
            <span className="text-sm font-medium text-slate-500"> por pessoa/mês</span>
          </p>
          <p className="mt-1 text-sm text-slate-500">{plano.minimo_assentos > 1 ? `A partir de ${plano.minimo_assentos} pessoas` : 'Sem mínimo de pessoas'}</p>
        </>
      ) : (
        <>
          <p className="text-2xl font-bold tracking-tight text-slate-900">Sob consulta</p>
          <p className="mt-1 text-sm text-slate-500">{plano.minimo_assentos > 1 ? `A partir de ${plano.minimo_assentos} pessoas · ` : ''}preço por pessoa gerenciada</p>
        </>
      )}
    </div>
    <ul className="mt-3 flex-1 space-y-1.5 text-sm">
      {plano.inclui.map((x) => (
        <li key={x} className="flex items-start gap-2 text-slate-700">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-500" /> {x}
        </li>
      ))}
    </ul>
    {acao && <div className="mt-4">{acao}</div>}
  </div>
);

/** Cartão grande do site */
const CartaoSite: React.FC<{ plano: PlanoSite }> = ({ plano }) => {
  const minimo = plano.minimo_assentos;
  const exemplo = Math.max(plano.limite_empresas == null ? 50 : 10, minimo);
  const semPreco = plano.preco_assento == null;
  return (
    <div className={`plano ${plano.destaque ? 'destaque' : ''}`}>
      {plano.destaque && <span className="selo">{plano.limite_empresas == null ? 'Para várias empresas' : 'Plano em destaque'}</span>}
      <h3>{plano.nome}</h3>
      {plano.descricao && <p>{plano.descricao}</p>}
      {plano.preco_assento == null ? (
        <>
          <div className="valor">Sob consulta</div>
          <p>{minimo > 1 ? `A partir de ${minimo} pessoas · ` : ''}preço por pessoa gerenciada</p>
        </>
      ) : (
        <>
          <div className="valor">
            {precoTexto(plano.preco_assento)}
            <small> por pessoa/mês</small>
          </div>
          <p>{minimo > 1 ? `A partir de ${minimo} pessoas` : 'Sem mínimo de pessoas'}</p>
          <p>
            Ex.: {exemplo} pessoas = {precoTexto(plano.preco_assento * exemplo)}/mês
          </p>
        </>
      )}
      <ul>
        {plano.inclui.map((x) => (
          <li key={x}>
            <Ic n="ok" pequeno /> {x}
          </li>
        ))}
      </ul>
      <a href={semPreco ? '#contato' : '#teste-gratis'} className={`botao ${plano.destaque ? 'cheio' : ''}`}>
        {semPreco ? 'Falar com a gente' : 'Começar teste grátis'} <span className="seta" aria-hidden="true">→</span>
      </a>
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
      <div className="gratis">
        <span>14 dias grátis em qualquer plano, sem cartão</span>
        <a href="#teste-gratis" className="botao cheio menor">
          Começar teste grátis <span className="seta" aria-hidden="true">→</span>
        </a>
      </div>
      <div className="lista-planos">
        {planos.map((p) => (
          <CartaoSite key={p.id} plano={p} />
        ))}
      </div>
      <p className="nota">
        Pessoa gerenciada é cada colaborador cadastrado e não desligado, com ou sem login, somando todas as empresas da conta. Externos não contam. O preço
        contratado fica congelado por 12 meses. O suporte por e-mail, em horário comercial, é o mesmo nos dois planos.
      </p>
    </>
  );
};
