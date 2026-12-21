/**
 * Visão financeira: funde a antiga Saúde financeira com o resumo do Planejamento
 * numa tela só. Topo com os 4 números do ano; abaixo, o planejamento numa conta
 * só (orçado, comprometido, a pagar, disponível e fechamento estimado único,
 * incluindo as trocas de equipamentos). O detalhe editável continua nas telas
 * donas (Orçamento e Projeção) — cada cartão leva para lá, nunca para o Início.
 * Custo por pessoa mora em Relatórios. Tudo lê do mesmo livro (useGestao).
 *
 * Aba inicial (links antigos e atalhos): 'saude' é esta visão; 'planejamento'
 * monta o Orçamento detalhado; 'projecao' monta a Projeção; 'gastos' abre
 * Gastos e notas fiscais (financeiro). Compras alcança a vista, mas vê só
 * planejamento e gastos — a saúde completa é do administrador da T.I.
 */
import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarClock,
  PieChart,
  ReceiptText,
  Repeat,
  Target,
  TrendingUp,
} from 'lucide-react';
import { GastoMensal, MedidorOrcamento, RoscaCategorias } from '../gestao/graficos.tsx';
import { JanelaGastos } from '../gestao/JanelaGastos.tsx';
import { useApp } from '../../context/AppContext.tsx';
import type { CategoriaDespesa } from '../../types/index.ts';
import { ROTULO_CATEGORIA, brl, fonteCustoLicenca, formaCobrancaDe } from '../../utils/financeiro.ts';
import { diasAte, formatDate, isoLocal, plural } from '../../utils/formatters.ts';
import { DIAS_VENCIMENTO_PROXIMO, vencimentoProximo } from '../../utils/licencas.ts';
import { contratoQueCobreLicenca, nomeContrato, situacaoContrato } from '../../utils/contratos.ts';
import type { Lancamento } from '../../utils/gestaoFinanceira.ts';
import { dadosFaltando, reposicoesNoPeriodo } from '../../utils/custosTi.ts';
import { comAba } from '../../utils/navegacao.ts';
import { useGestao } from '../gestao/useGestao.ts';
import { LinkFicha, Numero, pct } from '../gestao/pecas.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CabecalhoTela } from '../ui/Tela.tsx';

// Tela dona do planejamento (Orçamento + Projeção), sob demanda: import direto
// fecharia o ciclo GestaoViews → CustosViews → esta tela.
const OrcamentoGestaoView = lazy(() => import('../gestao/GestaoViews.tsx').then((m) => ({ default: m.OrcamentoGestaoView })));

export type AbaVisaoFinanceira = 'saude' | 'planejamento' | 'projecao' | 'gastos';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloMes = (aaaamm: string) => `${MESES[Number(aaaamm.slice(5, 7)) - 1]}/${aaaamm.slice(2, 4)}`;
const ANO_ATUAL = new Date().getFullYear();
const mesIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
// Critério único ≤30 dias (inclusive): utils/licencas › vencimentoProximo
const DIAS_VENCIMENTO = DIAS_VENCIMENTO_PROXIMO;

const TituloSecao: React.FC<{ icone: React.ReactNode; children: React.ReactNode }> = ({ icone, children }) => (
  <h3 className="secao-titulo flex items-center gap-1.5">
    {icone}
    <span>{children}</span>
  </h3>
);

export const VisaoFinanceiraView: React.FC<{ onNavigate: (v: string) => void; abas?: React.ReactNode; abaInicial?: string }> = ({ onNavigate, abas, abaInicial }) => {
  const { faturas, contratos, licenses, assets, currentRole } = useApp();
  // Compras vê planejamento e gastos; a saúde completa é do administrador
  const ehCompras = currentRole === 'compras';
  const pedida: AbaVisaoFinanceira =
    abaInicial === 'planejamento' || abaInicial === 'projecao' || abaInicial === 'gastos' ? abaInicial : 'saude';
  const aba: AbaVisaoFinanceira = ehCompras && pedida === 'saude' ? 'planejamento' : pedida;
  const g = useGestao(ANO_ATUAL);
  const mes = new Date().getMonth();
  const [recorte, setRecorte] = useState<{ titulo: string; lancamentos: Lancamento[] }>();
  const [janela, setJanela] = useState<'recorrente' | 'vencimentos'>();

  // A conta do ano, uma só, vinda do useGestao: realizado + a pagar = gasto;
  // comprometido é pedido sem nota. O fechamento estimado é o mesmo do
  // Orçamento e da Projeção (recorrente que falta + trocas, sem dupla contagem).
  const fechamento = g.fechamento;
  const realizado = fechamento.realizado;
  const aPagar = fechamento.previstoLancado;
  const comprometido = fechamento.comprometido;
  const gastoAno = fechamento.gastoAno; // realizado + previsto lançado (conta única)
  const orcado = g.orcado;
  const disponivel = orcado - (gastoAno + comprometido);
  const pctUsado = g.pctUsado;
  const hoje = new Date();
  const baseBarra = Math.max(fechamento.fechamento, orcado, 1);

  // Custo recorrente mensal: licenças + contratos + linhas (o que se repete todo mês)
  const recorrenteMes = g.recorrentes.reduce((s, r) => s + r.mensal, 0);
  const recorrentePorOrigem = (origem: string) => g.recorrentes.filter((r) => r.origem === origem).reduce((s, r) => s + r.mensal, 0);
  // Equação com Softwares: lá entram todas as licenças ativas (a parte de cada uma);
  // aqui, licença coberta por contrato conta em contratos, não em licenças.
  const totalSoftwares = licenses
    .filter((l) => l.status !== 'inativa')
    .reduce((s, l) => s + fonteCustoLicenca(l, contratos, new Date(), licenses).mensalDaLicenca, 0);
  const licencasEmContratos = Math.max(0, totalSoftwares - recorrentePorOrigem('licenca'));

  const usados = g.lancamentos.filter((l) => l.situacao !== 'comprometido');
  const porMes = MESES.map((_, i) => usados.filter((l) => l.mes === i).reduce((s, l) => s + l.valor, 0));
  const porCategoria = (Object.keys(ROTULO_CATEGORIA) as CategoriaDespesa[]).map((c) => ({
    chave: c,
    rotulo: ROTULO_CATEGORIA[c],
    valor: usados.filter((l) => l.categoria === c).reduce((s, l) => s + l.valor, 0),
  }));
  const faltando = useMemo(() => dadosFaltando({ ativos: assets, gastos: faturas }), [assets, faturas]);

  // Vencimentos e renovações dos próximos 30 dias: contratos e licenças
  const proximos = useMemo(() => {
    const ct = contratos
      .filter((c) => {
        const s = situacaoContrato(c);
        return s.situacao === 'vencendo' && (s.dias ?? Infinity) <= DIAS_VENCIMENTO;
      })
      .map((c) => ({ chave: `c-${c.id}`, nome: nomeContrato(c), data: c.fim || '', tipo: 'Contrato vence', ficha: { tipo: 'contrato' as const, id: c.id } }));
    const lic = licenses
      // Licença paga por contrato vence pelo contrato (já listado acima):
      // aqui só a de cobrança própria/sem custo, até 30 dias inclusive.
      .filter((l) => l.status !== 'inativa' && formaCobrancaDe(l, contratos) !== 'contrato' && !contratoQueCobreLicenca(l.id, contratos) && vencimentoProximo(l.dataRenovacao, isoLocal(new Date())))
      .map((l) => ({ chave: `l-${l.id}`, nome: l.nome, data: l.dataRenovacao, tipo: 'Licença renova', ficha: { tipo: 'software' as const, id: l.id } }));
    return [...ct, ...lic].sort((a, b) => a.data.localeCompare(b.data));
  }, [contratos, licenses]);
  const trocas = useMemo(
    () => reposicoesNoPeriodo(assets, mesIso(hoje), mesIso(new Date(hoje.getFullYear(), hoje.getMonth() + 3, 1)), g.vida, g.premissas.reposicao).slice(0, 8),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assets, g.vida, g.premissas.reposicao]
  );

  // 'gastos' é a tela Gastos e notas fiscais (item marcado: Visão financeira)
  useEffect(() => {
    if (aba === 'gastos') onNavigate('financeiro');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aba]);

  if (aba === 'gastos')
    return (
      <div className="cartao space-y-2 p-4">
        <TituloSecao icone={<ReceiptText className="ico-sm" aria-hidden="true" />}>Gastos e notas fiscais</TituloSecao>
        <p className="texto-aux">Abrindo os gastos e as notas fiscais…</p>
        <button type="button" onClick={() => onNavigate('financeiro')} className="btn btn-primario">
          <ReceiptText /> Abrir gastos e notas fiscais
        </button>
      </div>
    );

  if (aba === 'planejamento' || aba === 'projecao')
    return (
      <div className="space-y-3">
        <nav aria-label="Visão financeira" className="flex flex-wrap gap-2">
          {!ehCompras && (
            <button type="button" onClick={() => onNavigate(comAba('visao-financeira', 'saude'))} className="btn btn-sm btn-secundario">
              <BarChart3 /> Visão financeira
            </button>
          )}
          <button type="button" onClick={() => onNavigate('financeiro')} className="btn btn-sm btn-secundario">
            <ReceiptText /> Gastos e notas fiscais
          </button>
        </nav>
        <Suspense fallback={<p className="texto-aux">Carregando…</p>}>
          <OrcamentoGestaoView key={aba} abaInicial={aba === 'projecao' ? 'projecao' : 'acompanhamento'} />
        </Suspense>
      </div>
    );

  const listaVencimentos =
    proximos.length === 0 ? (
      <p className="texto-aux">Nenhum contrato vence e nenhuma licença renova nos próximos {DIAS_VENCIMENTO} dias.</p>
    ) : (
      <ul className="space-y-1">
        {proximos.map((p) => (
          <li key={p.chave} className="flex justify-between gap-2">
            <span className="min-w-0 truncate">
              <LinkFicha ficha={p.ficha}>{p.nome}</LinkFicha> <span className="texto-aux">· {p.tipo}</span>
            </span>
            <span className="num shrink-0 text-slate-600">
              {formatDate(p.data)} ({diasAte(p.data)} dias)
            </span>
          </li>
        ))}
      </ul>
    );

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Visão financeira"
        subtitulo={`Quanto a T.I. custa em ${ANO_ATUAL} e como o ano fecha · gasto = realizado + a pagar · cada número abre a tela dona dele`}
        abas={abas}
        acoes={
          <>
            <button type="button" onClick={() => onNavigate(comAba('visao-financeira', 'planejamento'))} className="btn btn-secundario">
              <Target /> Orçamento detalhado
            </button>
            <button type="button" onClick={() => onNavigate(comAba('visao-financeira', 'projecao'))} className="btn btn-secundario">
              <TrendingUp /> Projeção de {ANO_ATUAL + 1}
            </button>
            <button type="button" onClick={() => onNavigate('financeiro')} className="btn btn-secundario">
              <ReceiptText /> Gastos e notas fiscais
            </button>
          </>
        }
      />

      <div className="grade-numeros">
        <Numero
          rotulo={`Gasto em ${ANO_ATUAL}`}
          valor={brl(gastoAno)}
          detalhe={`realizado ${brl(realizado)} · a pagar ${brl(aPagar)}`}
          onAbrir={() => onNavigate('financeiro')}
        />
        <Numero
          rotulo="Orçamento usado"
          valor={pct(pctUsado)}
          detalhe={
            <>
              <span className="block">{orcado ? `de ${brl(orcado)}, com o comprometido` : 'sem orçamento no ano'}</span>
              <span className="mt-1.5 block">
                <MedidorOrcamento usado={pctUsado} />
              </span>
            </>
          }
          tom={pctUsado !== undefined && pctUsado >= 1 ? 'problema' : pctUsado !== undefined && pctUsado >= 0.9 ? 'atencao' : undefined}
          onAbrir={() => onNavigate(comAba('visao-financeira', 'planejamento'))}
        />
        <Numero
          rotulo="Custo recorrente mensal"
          valor={brl(recorrenteMes)}
          icone={Repeat}
          detalhe={`licenças próprias ${brl(recorrentePorOrigem('licenca'))} · contratos ${brl(recorrentePorOrigem('contrato'))} (inclui licenças cobertas) · linhas ${brl(recorrentePorOrigem('linha'))}`}
          onAbrir={() => setJanela('recorrente')}
        />
        <Numero
          rotulo={`Vencimentos próximos (${DIAS_VENCIMENTO} dias)`}
          valor={String(proximos.length)}
          icone={CalendarClock}
          detalhe={proximos.length ? `o próximo em ${formatDate(proximos[0].data)} · contratos e licenças` : 'nenhum contrato ou licença'}
          tom={proximos.length ? 'atencao' : undefined}
          onAbrir={() => setJanela('vencimentos')}
        />
      </div>

      <div className="grid items-stretch grid-cols-1 gap-3 xl:grid-cols-5">
        <div className="cartao space-y-2 p-4 xl:col-span-3">
          <TituloSecao icone={<BarChart3 className="ico-sm" aria-hidden="true" />}>Gasto mês a mês em {ANO_ATUAL}</TituloSecao>
          <GastoMensal
            valores={porMes}
            orcadoMeses={orcado ? g.orcamentoMeses : undefined}
            mesAtual={mes}
            onAbrir={(m) => setRecorte({ titulo: `Gastos de ${MESES[m]}/${String(ANO_ATUAL).slice(2)}`, lancamentos: usados.filter((l) => l.mes === m) })}
          />
        </div>
        <div className="cartao space-y-2 p-4 xl:col-span-2">
          <TituloSecao icone={<PieChart className="ico-sm" aria-hidden="true" />}>Para onde vai o dinheiro</TituloSecao>
          <RoscaCategorias
            fatias={porCategoria}
            onAbrir={(chaves, rotulo) => setRecorte({ titulo: `${rotulo} em ${ANO_ATUAL}`, lancamentos: usados.filter((l) => chaves.includes(l.categoria)) })}
          />
        </div>
      </div>

      <section className="cartao space-y-3 p-4" aria-label={`Planejamento de ${ANO_ATUAL}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TituloSecao icone={<Target className="ico-sm" aria-hidden="true" />}>Planejamento de {ANO_ATUAL}, numa conta só</TituloSecao>
          <button type="button" onClick={() => onNavigate(comAba('visao-financeira', 'planejamento'))} className="link inline-flex items-center gap-1">
            Abrir o orçamento detalhado <ArrowRight className="ico-sm" aria-hidden="true" />
          </button>
        </div>
        <div className="flex h-3 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
          <span className="block h-full bg-blue-700" style={{ width: `${(fechamento.realizado / baseBarra) * 100}%` }} />
          <span className="block h-full bg-blue-300" style={{ width: `${(fechamento.falta / baseBarra) * 100}%` }} />
        </div>
        <div className="grade-numeros">
          <Numero rotulo="Orçado" valor={orcado ? brl(orcado) : 'Sem orçamento'} detalhe={orcado ? undefined : 'cadastre no orçamento detalhado'} onAbrir={() => onNavigate(comAba('visao-financeira', 'planejamento'))} />
          <Numero rotulo="Comprometido" valor={brl(comprometido)} detalhe="pedido aprovado sem nota" onAbrir={() => onNavigate(comAba('visao-financeira', 'planejamento'))} />
          <Numero rotulo="A pagar" valor={brl(aPagar)} detalhe="lançado e ainda não pago" onAbrir={() => onNavigate('financeiro')} />
          <Numero
            rotulo="Disponível"
            valor={orcado ? brl(disponivel) : '—'}
            detalhe={orcado ? 'orçado − (gasto + comprometido)' : 'sem orçamento cadastrado'}
            tom={orcado && disponivel < 0 ? 'problema' : undefined}
            onAbrir={() => onNavigate(comAba('visao-financeira', 'planejamento'))}
          />
          <Numero
            rotulo="Fechamento estimado"
            valor={brl(fechamento.fechamento)}
            detalhe={
            <>
              <span className="block">
                gasto {brl(gastoAno)} + comprometido {brl(comprometido)} + recorrente que falta {brl(fechamento.recorrenteQueFalta)} + trocas{' '}
                {brl(fechamento.trocasQueFaltam)}
                {fechamento.trocasQueFaltam > 0 ? ' (detalhe na Projeção)' : ' (nenhuma troca até dezembro)'}
              </span>
              {orcado ? <span className="block">{pct(fechamento.pctFechamento)} do orçado</span> : null}
            </>
          }
            tom={orcado && fechamento.fechamento > orcado ? 'atencao' : undefined}
            onAbrir={() => onNavigate(comAba('visao-financeira', 'projecao'))}
          />
        </div>
      </section>

      {(faltando.semValorCompra > 0 || faltando.comprasSemNota > 0) && (
        <div className="flex flex-wrap gap-2" role="status">
          {faltando.semValorCompra > 0 && (
            <button type="button" onClick={() => onNavigate('assets')} className="selo selo-atencao">
              <AlertTriangle aria-hidden="true" /> {plural(faltando.semValorCompra, 'equipamento')} sem valor de compra
            </button>
          )}
          {faltando.comprasSemNota > 0 && (
            <button type="button" onClick={() => onNavigate('financeiro')} className="selo selo-atencao">
              <AlertTriangle aria-hidden="true" /> {plural(faltando.comprasSemNota, 'compra')} sem nota
            </button>
          )}
        </div>
      )}

      <div className="grid items-start grid-cols-1 gap-3 xl:grid-cols-2">
        <div className="cartao space-y-2 p-3">
          <TituloSecao icone={<CalendarClock className="ico-sm" aria-hidden="true" />}>Vencimentos e renovações ({DIAS_VENCIMENTO} dias)</TituloSecao>
          {listaVencimentos}
        </div>
        <div className="cartao space-y-2 p-3">
          <TituloSecao icone={<Repeat className="ico-sm" aria-hidden="true" />}>Trocas previstas nos próximos 3 meses</TituloSecao>
          {trocas.length === 0 ? (
            <p className="texto-aux">Nenhum equipamento chega ao tempo de troca nos próximos 3 meses.</p>
          ) : (
            <ul className="space-y-1">
              {trocas.map((r) => (
                <li key={r.ativoId} className="flex justify-between gap-2">
                  <LinkFicha ficha={{ tipo: 'ativo', id: r.ativoId }}>{r.nome}</LinkFicha>
                  <span className="num shrink-0">
                    {rotuloMes(r.mes)} · {brl(r.valor)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => onNavigate(comAba('visao-financeira', 'projecao'))} className="link inline-flex items-center gap-1">
            Ver a projeção <ArrowRight className="ico-sm" aria-hidden="true" />
          </button>
        </div>
      </div>

      {recorte && <JanelaGastos titulo={recorte.titulo} lancamentos={recorte.lancamentos} ano={ANO_ATUAL} onFechar={() => setRecorte(undefined)} />}
      {janela === 'vencimentos' && (
        <Janela
          tamanho="m"
          titulo={`Vencimentos e renovações (${DIAS_VENCIMENTO} dias)`}
          subtitulo="Contratos que vencem e licenças que renovam; clique para abrir a ficha"
          icone={<CalendarClock className="ico" />}
          onFechar={() => setJanela(undefined)}
        >
          {listaVencimentos}
        </Janela>
      )}
      {janela === 'recorrente' && (
        <Janela
          tamanho="m"
          titulo="Custo recorrente mensal"
          subtitulo={`Licenças próprias + contratos inteiros + linhas · ${brl(recorrenteMes)}/mês · Softwares ${brl(totalSoftwares)}/mês = licenças próprias ${brl(recorrentePorOrigem('licenca'))} + ${brl(licencasEmContratos)} de licenças cobertas por contrato, contadas em contratos`}
          icone={<Repeat className="ico" />}
          onFechar={() => setJanela(undefined)}
        >
          {g.recorrentes.length === 0 ? (
            <p className="texto-aux">Nenhuma licença, contrato ou linha com custo recorrente.</p>
          ) : (
            <ul className="space-y-1">
              {[...g.recorrentes]
                .sort((a, b) => b.mensal - a.mensal)
                .map((r) => (
                  <li key={`${r.origem}-${r.id}`} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate">
                      <LinkFicha ficha={r.origem === 'contrato' ? { tipo: 'contrato', id: r.id } : r.origem === 'licenca' ? { tipo: 'software', id: r.id } : undefined}>
                        {r.nome}
                      </LinkFicha>{' '}
                      <span className="texto-aux">· {r.origem === 'contrato' ? 'Contrato' : r.origem === 'licenca' ? 'Licença' : 'Linha'}</span>
                    </span>
                    <span className="num shrink-0">{brl(r.mensal)}/mês</span>
                  </li>
                ))}
            </ul>
          )}
        </Janela>
      )}
    </div>
  );
};
