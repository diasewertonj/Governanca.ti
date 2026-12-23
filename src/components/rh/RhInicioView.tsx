import React from 'react';
import { UserMinus, UserPlus } from 'lucide-react';
import { pedirFormularioRh } from './formularioRh.ts';
import { useApp } from '../../context/AppContext.tsx';
import { diasAte, formatDate } from '../../utils/formatters.ts';
import { entregaDeDesligado, termoAberto } from '../../utils/termos.ts';
import { progresso } from '../../utils/processos.ts';
import { CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { Numero } from '../gestao/pecas.tsx';

/**
 * Fase 7: Início do RH. Mostra o que está em andamento (admissões e
 * desligamentos, com o progresso da T.I.) e os termos ainda sem assinatura.
 */
export const RhInicioView: React.FC<{ onNavigate: (view: string) => void }> = ({ onNavigate }) => {
  const { currentUser, tickets, processoItens, terms, employees, setSelectedTicketIdForDetail, setSelectedTermForPrint } =
    useApp();

  const emAndamento = tickets
    .filter((t) => (t.tipo === 'onboarding' || t.tipo === 'offboarding') && t.status !== 'resolvido' && t.status !== 'cancelado')
    .sort((a, b) => a.dataCriacao.localeCompare(b.dataCriacao));
  const admissoes = emAndamento.filter((t) => t.tipo === 'onboarding');
  const desligamentos = emAndamento.filter((t) => t.tipo === 'offboarding');
  const termosPendentes = terms.filter((t) => termoAberto(t) && !entregaDeDesligado(t, employees));
  // 17/12: separar o que é meu do acompanhamento da empresa (função do RH)
  const meusTermos = termosPendentes.filter((t) => t.colaboradorId === currentUser?.id);

  const pessoa = (t: (typeof emAndamento)[number]) =>
    t.onboarding?.nomeColaborador ||
    employees.find((e) => e.id === (t.colaboradorId || t.offboarding?.colaboradorId))?.nome ||
    t.titulo;
  // Data passou e a T.I. ainda não terminou o checklist
  const atrasado = (t: (typeof emAndamento)[number]) => {
    const data = t.onboarding?.dataAdmissao || t.offboarding?.dataDesligamento;
    if (!data || diasAte(data) >= 0) return false;
    const p = progresso(processoItens.filter((i) => i.chamadoId === t.id));
    return !(p.total > 0 && p.pendentes === 0);
  };
  const dataPrevista = (t: (typeof emAndamento)[number]) =>
    (atrasado(t) ? 'Atrasado · ' : '') +
    (t.onboarding?.dataAdmissao
      ? `Início em ${formatDate(t.onboarding.dataAdmissao)}`
      : t.offboarding?.dataDesligamento
        ? `Último dia ${formatDate(t.offboarding.dataDesligamento)}`
        : '');

  const abrirNovo = (tipo: 'onboarding' | 'offboarding') => {
    pedirFormularioRh(tipo);
    onNavigate('rh_processes');
  };

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo={`Olá, ${currentUser?.nome.split(' ')[0] || 'RH'}`}
        subtitulo="Acompanhe as admissões e os desligamentos que a T.I. está executando. Os termos abaixo são pendências da empresa, para o RH acompanhar — não são seus."
        acoes={
          // Abre direto o formulário escolhido (sem passar pela lista)
          <span className="flex flex-wrap gap-2">
            <button type="button" onClick={() => abrirNovo('onboarding')} className="btn btn-primario">
              <UserPlus aria-hidden="true" /> Nova admissão
            </button>
            <button type="button" onClick={() => abrirNovo('offboarding')} className="btn btn-secundario">
              <UserMinus aria-hidden="true" /> Novo desligamento
            </button>
          </span>
        }
      />

      {/* Seção 50: contadores no mesmo padrão compacto do Início da T.I. */}
      <div className="grade-numeros">
        <Numero rotulo="Admissões em andamento" valor={String(admissoes.length)} onAbrir={() => onNavigate('rh_processes')} />
        <Numero rotulo="Desligamentos em andamento" valor={String(desligamentos.length)} onAbrir={() => onNavigate('rh_processes')} />
        <Numero
          rotulo="Meus termos sem assinatura"
          valor={String(meusTermos.length)}
          tom={meusTermos.length ? 'atencao' : undefined}
          onAbrir={() => onNavigate('my_assets')}
        />
        <Numero
          rotulo="Termos sem assinatura na empresa"
          valor={String(termosPendentes.length)}
          tom={termosPendentes.length ? 'atencao' : undefined}
          onAbrir={() => document.getElementById('rh-termos')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        />
      </div>
      <section className="space-y-2">
        <h3 className="secao-titulo">Processos em andamento</h3>
        {emAndamento.length === 0 ? (
          <Vazio>Nenhuma admissão ou desligamento em andamento.</Vazio>
        ) : (
          <ul className="space-y-2">
            {emAndamento.map((t) => {
              const itens = processoItens.filter((i) => i.chamadoId === t.id);
              const p = progresso(itens);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedTicketIdForDetail(t.id)}
                    className="cartao w-full text-left p-3 hover:border-blue-300 transition-colors flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4"
                  >
                    {/* 23/12: mesma largura nos dois selos (em "em": acompanha o tamanho da letra) */}
                    <span className={`selo self-start sm:self-center shrink-0 justify-center min-w-[9em] ${t.tipo === 'onboarding' ? 'selo-info' : 'selo-atencao'}`}>
                      {t.tipo === 'onboarding' ? 'Admissão' : 'Desligamento'}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold text-slate-900 truncate">{pessoa(t)}</span>
                      <span className="block texto-aux">
                        {t.codigo}
                        {dataPrevista(t) && ` · ${dataPrevista(t)}`}
                      </span>
                    </span>
                    <span className="sm:w-48">
                      {itens.length === 0 ? (
                        <span className="texto-aux">A T.I. ainda não montou o checklist</span>
                      ) : (
                        <>
                          <span className="block text-slate-700 mb-1">
                            T.I.: {p.feitos + p.naoSeAplica} de {p.total} passos
                          </span>
                          <span className="block h-1.5 bg-slate-100 rounded-full overflow-hidden" aria-hidden="true">
                            <span className="block h-full bg-blue-600" style={{ width: `${p.percentual}%` }} />
                          </span>
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="rh-termos" className="scroll-mt-4 space-y-2">
        <h3 className="secao-titulo">Termos sem assinatura na empresa <span className="texto-aux font-normal">(acompanhamento do RH)</span></h3>
        {termosPendentes.length === 0 ? (
          <Vazio>Todos os termos estão assinados.</Vazio>
        ) : (
          <ul className="space-y-2">
            {termosPendentes.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setSelectedTermForPrint(t)}
                  className="cartao w-full text-left p-3 hover:border-blue-300 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4"
                >
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-slate-900 truncate">{t.colaboradorNome}</span>
                    <span className="block texto-aux">
                      {t.docCodigo || t.codigo} · {t.tipo === 'entrega' ? 'Entrega' : 'Devolução'} · {formatDate(t.dataEmissao)}
                    </span>
                  </span>
                  <span className="selo selo-atencao">
                    Falta: {[!t.aceiteColaboradorEm && 'colaborador', !t.aceiteTiEm && 'T.I.'].filter(Boolean).join(' e ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
