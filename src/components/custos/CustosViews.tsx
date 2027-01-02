/**
 * Seção 42 · Custos da T.I.: Projeção do ano atual e do seguinte (com simulador) e
 * Imobilizado e inventário (agrupando por tipo, setor ou unidade). A antiga Saúde
 * financeira virou a Visão financeira (VisaoFinanceiraView), que também resume o
 * planejamento. Tudo lê do mesmo livro (useGestao) e das regras de utils/custosTi.
 */
import React, { useMemo, useState } from 'react';
import { Building2, CalendarRange, Download, FileSpreadsheet, FileText, Laptop, Layers, MapPin, PackageCheck, PackageX, SlidersHorizontal, Sparkles, TrendingUp } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { CampoMoeda } from '../ui/Campos.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { Orcamento } from '../../types/index.ts';
import { naturezaDoOrcamento } from '../../utils/compras.ts';
import { baixarExcel, brl, brlOuTraco, paraExcelAbas, ROTULO_CATEGORIA } from '../../utils/financeiro.ts';
import { formatDate, plural } from '../../utils/formatters.ts';
import { ROTULO_AQUISICOES_RECENTES, ROTULO_GRUPO_DEPRECIACAO, textoForaDoValorAtual } from '../../utils/patrimonio.ts';
import { ROTULO_MOTIVO_BAIXA } from '../../utils/cicloVida.ts';
import { DEFINICOES_CUSTO_PESSOA, LIMITE_CAPITALIZACAO_PADRAO, gastosAvulsos, linhasGeradasDaProjecao } from '../../utils/gestaoFinanceira.ts';
import { custoMedioPorPessoa, projecaoAnoSeguinte, valorDoInventario, type GrupoValor } from '../../utils/custosTi.ts';
import { useGestao } from '../gestao/useGestao.ts';
import { AvisoFeedback, AvisosAnuais, LinkFicha, Numero, pct, useFeedbackExportacao } from '../gestao/pecas.tsx';
export { VisaoFinanceiraView, VisaoFinanceiraView as VisaoGeralCustosView } from './VisaoFinanceiraView.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CabecalhoTela, Vazio } from '../ui/Tela.tsx';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloMes = (aaaamm: string) => `${MESES[Number(aaaamm.slice(5, 7)) - 1]}/${aaaamm.slice(2, 4)}`;
const ANO_ATUAL = new Date().getFullYear();

// -----------------------------------------------------------------------------
// Projeção: ano atual (fechamento estimado) e ano seguinte (simulador)
// -----------------------------------------------------------------------------
export const ProjecaoCustosView: React.FC<{ abas?: React.ReactNode }> = ({ abas }) => {
  const { assets, faturas, currentRole } = useApp();
  const { orcamentos, pedidos, salvarOrcamentos } = useCompras();
  const g = useGestao(ANO_ATUAL);
  const gAnterior = useGestao(ANO_ATUAL - 1);
  const isAdmin = currentRole === 'ti_admin';
  const proximo = ANO_ATUAL + 1;
  const padrao = g.premissas.reajustePadraoPct ?? 5;
  const [reajuste, setReajuste] = useState<number>(padrao);
  const [contratacoes, setContratacoes] = useState(0);
  const sugestaoPessoa = useMemo(() => custoMedioPorPessoa(assets), [assets]);
  const [custoPessoa, setCustoPessoa] = useState<number | null>(null);
  const [aviso, setAviso] = useState('');
  const [mesAberto, setMesAberto] = useState<string | null>(null);

  // Ano atual: o fechamento estimado único do useGestao (o mesmo da Visão
  // financeira e do Orçamento; recorrente que falta + trocas, sem dupla contagem)
  const atual = g.fechamento;
  const base = Math.max(atual.fechamento, atual.orcado, 1);

  // Ano seguinte: avulsos = gastos sem contrato, licença ou linha, que não são equipamento
  // nem a compra de uma assinatura que já está no recorrente
  const avulsos = useMemo(() => {
    const d = { pedidos, recorrentes: g.recorrentesProj, faturasDeLinha: new Set(faturas.filter((f) => f.linhaId).map((f) => f.id)) };
    return [...gastosAvulsos(gAnterior.lancamentos, ANO_ATUAL - 1, d), ...gastosAvulsos(g.lancamentos, ANO_ATUAL, d)];
  }, [faturas, pedidos, g.recorrentesProj, g.lancamentos, gAnterior.lancamentos]);
  const seguinte = projecaoAnoSeguinte({
    ano: proximo,
    recorrentes: g.recorrentesProj,
    reajustePct: reajuste,
    ativos: assets,
    vida: g.vida,
    custoReposicao: g.premissas.reposicao,
    avulsos,
    contratacoes,
    custoPorPessoa: custoPessoa ?? sugestaoPessoa,
  });
  const maior = Math.max(1, ...seguinte.meses.map((m) => m.total));

  const gerarOrcamento = async () => {
    // Linhas da simulação pela conta única (linhasGeradasDaProjecao): recorrentes
    // mês a mês respeitando o fim da vigência, trocas no mês da troca, novas
    // pessoas e avulsos espalhados por 12 — a soma bate com o total simulado.
    const geradas = linhasGeradasDaProjecao({
      ano: proximo,
      recorrentes: g.recorrentesProj,
      reajustePct: reajuste,
      trocas: seguinte.itensReposicao,
      novasPessoas: seguinte.novasPessoas,
      avulsos: seguinte.avulsos,
    });
    const existentes = orcamentos.filter((o) => o.ano === proximo && !o.area.trim());
    // Linha que a projeção não gera (categoria e tipo de gasto) continua no orçamento e soma ao total
    const mesmaLinha = (o: Orcamento, l: (typeof geradas)[number]) => o.categoria === l.categoria && naturezaDoOrcamento(o) === naturezaDoOrcamento(l);
    const substituidas = existentes.filter((o) => geradas.some((l) => mesmaLinha(o, l)));
    const mantidas = existentes.filter((o) => !substituidas.includes(o));
    const ok = await confirmar({
      titulo: `Gerar o orçamento de ${proximo} a partir da projeção`,
      mensagem: `Cria as linhas gerais (sem setor), uma por categoria, somando ${brl(seguinte.total)} — o total simulado, com os meses de cada linha.${substituidas.length === 1 ? ` A linha geral que ${proximo} já tem nessa categoria é substituída.` : substituidas.length ? ` As ${substituidas.length} linhas gerais que ${proximo} já tem nessas categorias são substituídas.` : ''}${mantidas.length ? ` Continuam como estão, somando ao orçamento: ${mantidas.map((o) => `${ROTULO_CATEGORIA[o.categoria]} (${brl(o.valorAnual)})`).join(', ')}.` : ''}`,
      confirmar: 'Gerar orçamento',
      cancelar: 'Voltar',
    });
    if (!ok) return;
    const validas: Orcamento[] = geradas.map((l) => ({
      id: existentes.find((o) => mesmaLinha(o, l))?.id || `orc-${crypto.randomUUID()}`,
      ano: proximo,
      categoria: l.categoria,
      area: '',
      valorAnual: l.valorAnual,
      meses: l.meses,
      natureza: l.natureza,
      origem: 'projecao',
      observacoes: `Gerado da projeção em ${formatDate(new Date().toISOString())} (reajuste ${reajuste}%)`,
    }));
    const falha = await salvarOrcamentos(validas);
    setAviso(falha ? `Não foi possível gerar: ${falha}` : `Orçamento de ${proximo} gerado (${validas.length} linhas). Ajuste no Orçamento detalhado.`);
  };

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Projeção"
        subtitulo="Fechamento estimado do ano e o próximo ano, com o reajuste e as contratações que você simular · sem índices externos"
        abas={abas}
        acoes={isAdmin ? <button type="button" onClick={gerarOrcamento} className="btn btn-primario"><Sparkles /> Gerar orçamento de {proximo}</button> : undefined}
      />
      {aviso && <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700" role="status">{aviso}</p>}

      <section className="cartao p-3 space-y-2" aria-label={`Ano atual, ${ANO_ATUAL}`}>
        <h3 className="secao-titulo flex items-center gap-1.5"><TrendingUp className="ico-sm" aria-hidden="true" /> {ANO_ATUAL} · fechamento estimado {brl(atual.fechamento)}</h3>
        <div className="flex h-3 rounded-full overflow-hidden bg-slate-100" aria-hidden="true">
          <span className="block h-full bg-blue-700" style={{ width: `${(atual.realizado / base) * 100}%` }} />
          <span className="block h-full bg-blue-300" style={{ width: `${(atual.falta / base) * 100}%` }} />
        </div>
        <div className="grade-numeros">
          <Numero
            rotulo="Realizado até hoje"
            valor={brl(atual.realizado)}
            detalhe={`gasto do ano ${brl(atual.gastoAno)} = realizado + previsto lançado ${brl(atual.previstoLancado)} (a diferença é o previsto de competência ainda não encerrada)`}
          />
          <Numero
            rotulo="Falta até dezembro"
            valor={brl(atual.falta)}
            detalhe={`previsto lançado ${brl(atual.previstoLancado)} · recorrente ainda sem lançamento ${brl(atual.recorrenteQueFalta)} · trocas ${brl(atual.trocasQueFaltam)} · pedidos comprometidos ${brl(atual.comprometido)}`}
          />
          <Numero rotulo="Orçamento do ano" valor={atual.orcado ? brl(atual.orcado) : 'Sem orçamento'} detalhe={atual.orcado ? `${pct(atual.pctFechamento)} com o fechamento estimado` : 'cadastre no Orçamento detalhado'} />
          <Numero
            rotulo={atual.diferenca < 0 ? 'Acima do orçamento' : 'Sobra estimada'}
            valor={atual.orcado ? brl(Math.abs(atual.diferenca)) : 'Sem orçamento'}
            tom={atual.orcado && atual.diferenca < 0 ? 'problema' : undefined}
          />
        </div>
        <p className="texto-aux">
          Fechamento estimado {brl(atual.fechamento)} = gasto do ano {brl(atual.gastoAno)} + comprometido {brl(atual.comprometido)} + recorrente que falta{' '}
          {brl(atual.recorrenteQueFalta)} + trocas {brl(atual.trocasQueFaltam)}.
          {atual.trocasQueFaltam > 0
            ? ' As trocas somadas são as do detalhe abaixo (equipamento que chega ao tempo de troca até dezembro).'
            : ' Nenhum equipamento chega ao tempo de troca até dezembro: trocas somam R$ 0,00.'}
        </p>
        <AvisosAnuais avisos={g.avisosAnuais} />
        {atual.detalhe.length > 0 && (
          <ul className="space-y-1">
            {[...atual.detalhe.reduce((m, d) => {
              const chave = `${d.tipo}|${d.origemId || d.nome}`;
              const x = m.get(chave) || { tipo: d.tipo, nome: d.nome, meses: [] as string[], valor: 0 };
              x.meses.push(d.mes);
              x.valor += d.valor;
              m.set(chave, x);
              return m;
            }, new Map<string, { tipo: string; nome: string; meses: string[]; valor: number }>()).values()].map((d) => (
              <li key={`${d.tipo}-${d.nome}`} className="flex justify-between gap-2">
                <span className="min-w-0 truncate">
                  {d.tipo === 'troca' ? 'Troca' : 'Recorrente que falta'} · {d.nome}{' '}
                  <span className="texto-aux">
                    · {d.meses.length === 1 ? rotuloMes(d.meses[0]) : `${rotuloMes(d.meses[0])} a ${rotuloMes(d.meses[d.meses.length - 1])} (${d.meses.length} meses)`}
                  </span>
                </span>
                <span className="num shrink-0">{brl(d.valor)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid items-start grid-cols-1 lg:grid-cols-[minmax(0,1fr)_16rem] gap-3" aria-label={`Ano seguinte, ${proximo}`}>
        <div className="cartao p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="secao-titulo flex items-center gap-1.5"><CalendarRange className="ico-sm" aria-hidden="true" /> {proximo} · mês a mês</h3>
            <span className="texto-aux">
              <span className="inline-block w-2.5 h-2.5 bg-emerald-600 rounded-sm align-middle" /> Investimento{' '}
              <span className="inline-block w-2.5 h-2.5 bg-blue-600 rounded-sm align-middle ml-2" /> Recorrente{' '}
              <span className="inline-block w-2.5 h-2.5 bg-slate-400 rounded-sm align-middle ml-2" /> Avulsos
            </span>
          </div>
          <div className="flex items-end gap-1 h-32" role="img" aria-label={`Gasto estimado por mês em ${proximo}`}>
            {seguinte.meses.map((m) => (
              <button
                key={m.mes}
                type="button"
                onClick={() => setMesAberto(m.mes)}
                title={`${rotuloMes(m.mes)}: ${brl(m.total)}`}
                className="flex-1 flex flex-col justify-end h-full"
                aria-label={`Abrir ${rotuloMes(m.mes)}, ${brl(m.total)}`}
              >
                <span className="block bg-slate-400" style={{ height: `${(m.avulsos / maior) * 100}%` }} />
                <span className="block bg-blue-600" style={{ height: `${(m.recorrente / maior) * 100}%` }} />
                <span className="block bg-emerald-600 rounded-t-sm" style={{ height: `${(m.investimento / maior) * 100}%` }} />
              </button>
            ))}
          </div>
          <div className="cartao-tabela">
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Mês</th>
                  <th className="num">Investimento (equipamentos)</th>
                  <th className="num">Custo recorrente</th>
                  <th className="num">Avulsos</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {seguinte.meses.map((m) => (
                  <tr key={m.mes} className="cursor-pointer hover:bg-slate-50" onClick={() => setMesAberto(m.mes)}>
                    <td data-label="Mês"><button type="button" className="link" onClick={(e) => { e.stopPropagation(); setMesAberto(m.mes); }}>{rotuloMes(m.mes)}</button></td>
                    <td data-label="Investimento" className="num">{brlOuTraco(m.investimento)}</td>
                    <td data-label="Recorrente" className="num">{brlOuTraco(m.recorrente)}</td>
                    <td data-label="Avulsos" className="num">{brlOuTraco(m.avulsos)}</td>
                    <td data-label="Total" className="num font-semibold">{brl(m.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="font-semibold text-slate-900">Total</td>
                  <td className="num font-semibold">{brl(seguinte.reposicoes + seguinte.novasPessoas)}</td>
                  <td className="num font-semibold">{brl(seguinte.recorrentes)}</td>
                  <td className="num font-semibold">{brl(seguinte.avulsos)}</td>
                  <td className="num font-semibold">{brl(seguinte.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        <aside className="cartao p-3 space-y-3" aria-label="Simulação">
          <h3 className="secao-titulo flex items-center gap-1.5"><SlidersHorizontal className="ico-sm" aria-hidden="true" /> Simulação de {proximo}</h3>
          <label className="block space-y-1">
            <span className="flex justify-between"><span>Reajuste estimado</span><span className="num font-semibold">{reajuste}%</span></span>
            <input type="range" min={0} max={20} step={0.5} value={reajuste} onChange={(e) => setReajuste(Number(e.target.value))} className="w-full" />
            <span className="texto-aux">Padrão das configurações: {padrao}%</span>
          </label>
          <label className="block space-y-1">
            <span>Contratações previstas</span>
            <input type="number" min={0} step={1} value={contratacoes} onChange={(e) => setContratacoes(Math.max(0, Math.round(Number(e.target.value) || 0)))} className="campo campo-sm w-full" />
          </label>
          <label className="block space-y-1">
            <span>{DEFINICOES_CUSTO_PESSOA.equiparPessoa.rotulo}</span>
            <CampoMoeda valor={custoPessoa ?? sugestaoPessoa} onMudar={(v) => setCustoPessoa(Math.max(0, v ?? 0))} className="campo campo-sm w-full" />
            <span className="texto-aux">Média de hoje: {brl(sugestaoPessoa)} por pessoa com equipamento</span>
          </label>
          <dl className="space-y-1 border-t border-slate-100 pt-2">
            <div className="flex justify-between gap-2"><dt>Recorrentes</dt><dd className="num">{brl(seguinte.recorrentes)}</dd></div>
            <div className="flex justify-between gap-2"><dt>Trocas ({seguinte.itensReposicao.length})</dt><dd className="num">{brl(seguinte.reposicoes)}</dd></div>
            <div className="flex justify-between gap-2">
              <dt>Avulsos (média 12 meses)</dt>
              <dd className="num">{brl(seguinte.avulsos)}</dd>
            </div>
            <p className="texto-aux">
              Tendência dos avulsos: {seguinte.tendencia.sentido === 'alta' ? 'em alta' : seguinte.tendencia.sentido === 'queda' ? 'em queda' : 'estável'}
              {seguinte.tendencia.variacao !== undefined ? ` (${seguinte.tendencia.variacao > 0 ? '+' : ''}${Math.round(seguinte.tendencia.variacao * 100)}% no último semestre)` : ''}
            </p>
            <div className="flex justify-between gap-2"><dt>Novas pessoas</dt><dd className="num">{brl(seguinte.novasPessoas)}</dd></div>
            <div className="flex justify-between gap-2 font-semibold text-slate-900 border-t border-slate-100 pt-1"><dt>Total {proximo}</dt><dd className="num">{brl(seguinte.total)}</dd></div>
          </dl>
        </aside>
      </section>
      {mesAberto && <JanelaMes mes={mesAberto} projecao={seguinte} onFechar={() => setMesAberto(null)} />}
    </div>
  );
};

const JanelaMes: React.FC<{ mes: string; projecao: ReturnType<typeof projecaoAnoSeguinte>; onFechar: () => void }> = ({ mes, projecao, onFechar }) => {
  const m = projecao.meses.find((x) => x.mes === mes);
  const trocas = projecao.itensReposicao.filter((r) => r.mes === mes);
  if (!m) return null;
  return (
    <Janela tamanho="m" titulo={`Projeção de ${rotuloMes(mes)}`} subtitulo={`Total ${brl(m.total)}`} icone={<CalendarRange className="ico" />} onFechar={onFechar}>
      <div className="space-y-3">
        <p className="flex justify-between"><span>Custo recorrente (contratos, softwares e linhas, com reajuste)</span><span className="num">{brl(m.recorrente)}</span></p>
        <p className="flex justify-between"><span>Avulsos (média mensal dos últimos 12 meses)</span><span className="num">{brl(m.avulsos)}</span></p>
        <section className="space-y-1">
          <h3 className="secao-titulo flex items-center justify-between"><span className="flex items-center gap-1.5"><Laptop className="ico-sm" aria-hidden="true" /> Investimento</span><span className="num">{brl(m.investimento)}</span></h3>
          {trocas.length === 0 ? (
            <p className="texto-aux">Nenhum equipamento chega ao tempo de troca neste mês.</p>
          ) : (
            <ul className="space-y-1">
              {trocas.map((r) => (
                <li key={r.ativoId} className="flex justify-between gap-2">
                  <LinkFicha ficha={{ tipo: 'ativo', id: r.ativoId }}>{r.nome}</LinkFicha>
                  <span className="num">{brl(r.valor)}</span>
                </li>
              ))}
            </ul>
          )}
          {projecao.novasPessoas > 0 && <p className="texto-aux">Inclui {brl(projecao.novasPessoas / 12)} das novas pessoas (o total do ano dividido por 12).</p>}
        </section>
      </div>
    </Janela>
  );
};

// -----------------------------------------------------------------------------
// Valor do inventário (no lugar do Patrimônio)
// -----------------------------------------------------------------------------
type Agrupar = 'tipo' | 'setor' | 'unidade';
const ROTULO_AGRUPAR: Record<Agrupar, string> = { tipo: 'Tipo', setor: 'Setor', unidade: 'Unidade' };

export const ValorInventarioView: React.FC<{ abas?: React.ReactNode }> = ({ abas: abasTela }) => {
  const { assets, departments, settings, abrirFicha } = useApp();
  const [ano, setAno] = useState(ANO_ATUAL);
  const [agrupar, setAgrupar] = useState<Agrupar>('tipo');
  const [comReferencia, setComReferencia] = useState(false);
  const limite = settings.premissasFinanceiras?.limiteCapitalizacao ?? LIMITE_CAPITALIZACAO_PADRAO;
  const v = useMemo(
    () => valorDoInventario(assets, ano, { vida: settings.vidaUtil, limite, nomeSetor: (id) => departments.find((d) => d.id === id)?.nome || 'Sem setor', nomeTipo: (gr) => ROTULO_GRUPO_DEPRECIACAO[gr] }),
    [assets, ano, settings.vidaUtil, limite, departments]
  );
  const grupos: GrupoValor[] = agrupar === 'tipo' ? v.porTipo : agrupar === 'setor' ? v.porSetor : v.porUnidade;
  const totalAdq = v.adquiridos.reduce((s, a) => s + a.valor, 0);
  const anos = [ANO_ATUAL, ANO_ATUAL - 1, ANO_ATUAL - 2, ANO_ATUAL - 3, ANO_ATUAL - 4];

  const abas = () => [
    { nome: 'Resumo', cabecalho: ['Item', 'Valor'], linhas: [['Total investido em uso', v.investido], ['Imobilizado', v.imobilizado], ['Despesa', v.despesa], ['Adquiridos no ano', totalAdq], ['Baixados no ano (quantidade)', v.baixados.length], ['Valor atual estimado (referência)', v.valorAtual]] as (string | number)[][] },
    { nome: 'Por tipo', cabecalho: ['Tipo', 'Quantidade', 'Investido'], linhas: v.porTipo.map((x) => [x.chave, x.quantidade, x.investido]) },
    { nome: 'Por setor', cabecalho: ['Setor', 'Quantidade', 'Investido'], linhas: v.porSetor.map((x) => [x.chave, x.quantidade, x.investido]) },
    { nome: 'Por unidade', cabecalho: ['Unidade', 'Quantidade', 'Investido'], linhas: v.porUnidade.map((x) => [x.chave, x.quantidade, x.investido]) },
    {
      nome: 'Adquiridos',
      cabecalho: ['Patrimônio', 'Equipamento', 'Nota fiscal', 'Data', 'Fornecedor', 'Valor', 'Classificação'],
      linhas: v.adquiridos.map((a) => [a.tag, a.nome, a.nota, formatDate(a.data), a.fornecedor, a.valor, a.classificacao === 'imobilizado' ? 'Imobilizado' : 'Despesa']),
    },
    { nome: 'Baixados', cabecalho: ['Patrimônio', 'Equipamento', 'Data', 'Motivo', 'Valor de compra'], linhas: v.baixados.map((b) => [b.tag, b.nome, formatDate(b.data), ROTULO_MOTIVO_BAIXA[b.motivo], b.valor]) },
  ];
  const { feedback, exportarComFeedback } = useFeedbackExportacao();
  const excel = () => exportarComFeedback('Excel do imobilizado e inventário', () => baixarExcel(`valor-do-inventario-${ano}.xls`, paraExcelAbas(abas())));
  const pdf = () =>
    exportarComFeedback('Impressão do imobilizado e inventário', () =>
      imprimirInventario(`Imobilizado e inventário ${ano}`, settings.nomeFantasia || settings.razaoSocial || '', abas())
    );

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Imobilizado e inventário"
        abas={abasTela}
        subtitulo={`Quanto a T.I. tem investido em equipamentos e o que entrou e saiu em ${ano} · imobilizado a partir de ${brl(limite)} (limite da legislação do IR)`}
        acoes={
          <>
            <button type="button" onClick={excel} className="btn btn-secundario"><FileSpreadsheet /> Excel</button>
            <button type="button" onClick={pdf} className="btn btn-secundario"><FileText /> PDF</button>
          </>
        }
        filtros={
          <>
            <select aria-label="Ano" value={ano} onChange={(e) => setAno(Number(e.target.value))} className="campo campo-sm">
              {anos.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <label className="flex items-center gap-1 texto-aux">
              <input type="checkbox" checked={comReferencia} onChange={(e) => setComReferencia(e.target.checked)} /> Mostrar valor atual estimado
            </label>
          </>
        }
      />
      <AvisoFeedback feedback={feedback} />
      <div className="grade-numeros">
        <Numero rotulo="Total investido em uso" valor={brl(v.investido)} detalhe={`${plural(v.emUso, 'equipamento')} · imobilizado ${brl(v.imobilizado)} · despesa ${brl(v.despesa)}`} />
        <Numero rotulo={`Adquiridos em ${ano}`} valor={brl(totalAdq)} detalhe={`${plural(v.adquiridos.length, 'equipamento')}`} />
        <Numero rotulo={`Baixados em ${ano}`} valor={String(v.baixados.length)} detalhe={`valor de compra ${brl(v.baixados.reduce((s, b) => s + b.valor, 0))}`} />
        {comReferencia ? (
          <Numero rotulo="Valor atual estimado" valor={brl(v.valorAtual)} detalhe={['referência pelo tempo de troca, não é valor contábil', textoForaDoValorAtual(v.semValor, v.semData, 'fora do valor atual'), v.aquisicoesRecentes ? ROTULO_AQUISICOES_RECENTES : ''].filter(Boolean).join(' · ')} tom={v.semValor || v.semData ? 'atencao' : undefined} />
        ) : (
          <Numero rotulo="Sem valor de compra" valor={String(v.semValor)} detalhe="equipamentos fora do total" tom={v.semValor ? 'atencao' : undefined} />
        )}
      </div>

      <div className="cartao-tabela">
        <div className="flex gap-1 p-2" role="tablist" aria-label="Agrupar por">
          {(Object.keys(ROTULO_AGRUPAR) as Agrupar[]).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={agrupar === k} onClick={() => setAgrupar(k)} className={`btn btn-sm ${agrupar === k ? 'btn-primario' : 'btn-secundario'}`}>
              {k === 'tipo' ? <Layers /> : k === 'setor' ? <MapPin /> : <Building2 />} {ROTULO_AGRUPAR[k]}
            </button>
          ))}
        </div>
        {grupos.length === 0 ? (
          <Vazio>Nenhum equipamento com valor de compra em {ano}.</Vazio>
        ) : (
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>{ROTULO_AGRUPAR[agrupar]}</th>
                <th className="num">Quantidade</th>
                <th className="num">Investido</th>
                {comReferencia && <th className="num">Valor atual estimado</th>}
              </tr>
            </thead>
            <tbody>
              {grupos.map((gr) => (
                <tr key={gr.chave}>
                  <td data-label={ROTULO_AGRUPAR[agrupar]}>{gr.chave}</td>
                  <td data-label="Quantidade" className="num">{gr.quantidade}</td>
                  <td data-label="Investido" className="num">{brl(gr.investido)}</td>
                  {comReferencia && <td data-label="Valor atual estimado" className="num">{brl(gr.valorAtual)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="grid items-start grid-cols-1 xl:grid-cols-2 gap-3">
        <div className="cartao-tabela">
          <h3 className="secao-titulo flex items-center gap-1.5 p-3 pb-0"><PackageCheck className="ico-sm" aria-hidden="true" /> Adquiridos em {ano}</h3>
          {v.adquiridos.length === 0 ? (
            <p className="texto-aux p-3">Nenhum equipamento comprado em {ano}.</p>
          ) : (
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Equipamento</th>
                  <th>Nota e data</th>
                  <th>Fornecedor</th>
                  <th className="num">Valor</th>
                  <th>Classificação</th>
                </tr>
              </thead>
              <tbody>
                {v.adquiridos.map((a) => (
                  <tr key={a.ativoId}>
                    <td data-label="Equipamento"><button type="button" onClick={() => abrirFicha({ tipo: 'ativo', id: a.ativoId })} className="link text-left">{a.tag}</button> <span className="text-slate-600">{a.nome}</span></td>
                    <td data-label="Nota e data">{a.nota ? `NF ${a.nota}` : <span className="text-amber-800">Sem nota</span>} · {formatDate(a.data)}</td>
                    <td data-label="Fornecedor">{a.fornecedor || 'Sem fornecedor'}</td>
                    <td data-label="Valor" className="num">{brlOuTraco(a.valor)}</td>
                    <td data-label="Classificação"><span className={`selo ${a.classificacao === 'imobilizado' ? 'selo-ok' : 'selo-neutro'}`}>{a.classificacao === 'imobilizado' ? 'Imobilizado' : 'Despesa'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="cartao-tabela">
          <h3 className="secao-titulo flex items-center gap-1.5 p-3 pb-0"><PackageX className="ico-sm" aria-hidden="true" /> Baixados em {ano}</h3>
          {v.baixados.length === 0 ? (
            <p className="texto-aux p-3">Nenhuma baixa em {ano}.</p>
          ) : (
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Equipamento</th>
                  <th>Data</th>
                  <th>Motivo</th>
                  <th className="num">Valor de compra</th>
                </tr>
              </thead>
              <tbody>
                {v.baixados.map((b) => (
                  <tr key={b.ativoId}>
                    <td data-label="Equipamento"><button type="button" onClick={() => abrirFicha({ tipo: 'ativo', id: b.ativoId })} className="link text-left">{b.tag}</button> <span className="text-slate-600">{b.nome}</span></td>
                    <td data-label="Data" className="num">{formatDate(b.data)}</td>
                    <td data-label="Motivo">{ROTULO_MOTIVO_BAIXA[b.motivo]}</td>
                    <td data-label="Valor de compra" className="num">{brlOuTraco(b.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <p className="ajuda"><Download className="ico inline" aria-hidden="true" /> O Excel e o PDF levam o resumo, os totais por tipo, setor e unidade, os adquiridos e os baixados do ano, para a contabilidade.</p>
    </div>
  );
};

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] as string);

/** PDF pelo diálogo de impressão do navegador (mesmo jeito dos outros relatórios) */
function imprimirInventario(titulo: string, empresa: string, abas: { nome: string; cabecalho: string[]; linhas: (string | number | undefined)[][] }[]): boolean {
  const cel = (x: string | number | undefined) => (typeof x === 'number' ? `<td class="n">${esc(brl(x))}</td>` : `<td>${esc(String(x ?? ''))}</td>`);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
body{font:12px system-ui,sans-serif;color:#0f172a;margin:16mm}h1{font-size:18px;margin:0}h2{font-size:14px;margin:16px 0 6px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e2e8f0;padding:3px 6px;text-align:left}.n{text-align:right;white-space:nowrap}
.meta{color:#475569}@page{size:A4;margin:12mm}tr{break-inside:avoid}</style></head><body>
<div class="meta">${esc(empresa)}</div><h1>${esc(titulo)}</h1><div class="meta">Emitido em ${esc(formatDate(new Date().toISOString()))}</div>
${abas.map((a) => `<h2>${esc(a.nome)}</h2>${a.linhas.length ? `<table><thead><tr>${a.cabecalho.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${a.linhas.map((l) => `<tr>${l.map(cel).join('')}</tr>`).join('')}</tbody></table>` : '<p class="meta">Nada no período.</p>'}`).join('')}
</body></html>`;
  const janela = window.open('', '_blank');
  if (!janela) return false;
  janela.opener = null;
  janela.document.write(html);
  janela.document.close();
  janela.focus();
  janela.print();
  return true;
}
