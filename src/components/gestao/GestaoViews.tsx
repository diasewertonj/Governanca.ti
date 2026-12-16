/**
 * Seção 17 · Gestão de T.I.: Painel executivo, Orçamento (acompanhamento e
 * planejamento), Projeção, Patrimônio (imobilizado por ano, com fechamento) e
 * Relatórios/exportações. Tudo lê do mesmo livro (useGestao) — nada é somado à parte.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Building2, Check, Copy, Download, FileSpreadsheet, Pencil, Plus, Printer, RotateCcw, Search, Split, Target, Trash2, TrendingUp, User, Wallet, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { CategoriaDespesa, Orcamento, Rateio } from '../../types/index.ts';
import { baixarCsv, baixarExcel, brl, brlOuTraco, paraCsv, paraExcel, ROTULO_CATEGORIA } from '../../utils/financeiro.ts';
import { distribuirMensal } from '../../utils/compras.ts';
import { SEM_SETOR, csvLancamentos, custoPorSetor, lancamentosDaLinha, orcamentoPorMes, rotuloSetor, type Lancamento, type LinhaGestao } from '../../utils/gestaoFinanceira.ts';
import { listarRateios, salvarRateioDe } from '../../services/financeiroDb.ts';
import { supabase } from '../../services/supabase.ts';
import { areaDoOrcamento, useGestao } from './useGestao.ts';
import { AvisoFeedback, LinkFicha, Numero, pct, useFeedbackExportacao } from './pecas.tsx';
import { imprimirTabela } from '../../utils/imprimirTabela.ts';
import { CopiarOrcamento, FormOrcamento } from '../compras/OrcamentoView.tsx';
import { copiarOrcamentos } from '../../utils/compras.ts';
import { ABAS_ANALISE, AnalisesView, type AbaAnalise } from './AnalisesView.tsx';
import { DespesasMesView } from './DespesasMes.tsx';
import { JanelaGastos } from './JanelaGastos.tsx';
import { ProjecaoCustosView } from '../custos/CustosViews.tsx';
import { Abas } from '../ui/Abas.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { CLASSE_CAMPO } from '../comum/campos.ts';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ANO_ATUAL = new Date().getFullYear();

const ROTULO_NATUREZA = { opex: 'Custo do dia a dia', capex: 'Investimento (equipamentos)' } as const;

const SeletorAno: React.FC<{ ano: number; onMudar: (a: number) => void; anos?: number[] }> = ({ ano, onMudar, anos }) => {
  const lista = anos?.length ? anos : [ANO_ATUAL + 1, ANO_ATUAL, ANO_ATUAL - 1, ANO_ATUAL - 2, ANO_ATUAL - 3];
  return (
    <select aria-label="Ano" value={ano} onChange={(e) => onMudar(Number(e.target.value))} className="campo campo-sm">
      {lista.map((a) => (
        <option key={a} value={a}>{a}</option>
      ))}
    </select>
  );
};


// -----------------------------------------------------------------------------
// Orçamento: acompanhamento (orçado · comprometido · previsto · realizado) e planejamento
// -----------------------------------------------------------------------------
export type AbaOrcamento = 'acompanhamento' | 'projecao';

// Seção 23: Orçamento e Projeção num item só do menu. Seção 27: o Planejamento entrou no
// Orçamento (edição na própria linha) — duas abas, uma conta só.
export const OrcamentoGestaoView: React.FC<{ abaInicial?: AbaOrcamento }> = ({ abaInicial = 'acompanhamento' }) => {
  const [aba, setAba] = useState<AbaOrcamento>(abaInicial);
  const abas = (
    <Abas
      rotulo="Orçamento e projeção"
      ativa={aba}
      onMudar={setAba}
      itens={[
        { id: 'acompanhamento' as const, rotulo: 'Orçamento', icone: <Target className="ico-sm" aria-hidden="true" /> },
        { id: 'projecao' as const, rotulo: 'Projeção', icone: <TrendingUp className="ico-sm" aria-hidden="true" /> },
      ]}
    />
  );
  if (aba === 'projecao') return <ProjecaoCustosView abas={abas} />;
  return <AcompanhamentoOrcamento abas={abas} />;
};

const naturezaDoOrcamento = (o: Pick<Orcamento, 'natureza' | 'categoria'>) => o.natureza || (o.categoria === 'hardware' ? 'capex' : 'opex');

const AcompanhamentoOrcamento: React.FC<{ abas: React.ReactNode }> = ({ abas }) => {
  const { currentRole, departments, settings, contratos, licenses } = useApp();
  const { orcamentos, salvarOrcamentos, excluirOrcamento } = useCompras();
  const isAdmin = currentRole === 'ti_admin';
  const [ano, setAno] = useState(ANO_ATUAL);
  const [natureza, setNatureza] = useState<'' | 'capex' | 'opex'>('');
  const [visao, setVisao] = useState<'linhas' | 'meses'>('linhas');
  const [editando, setEditando] = useState<Orcamento | null>(null);
  const [copiando, setCopiando] = useState(false);
  const [erro, setErro] = useState('');
  const g = useGestao(ano);
  // Base "o que foi gasto" da cópia: o ano anterior na mesma conta
  const gAnterior = useGestao(ano - 1);
  const mapa = settings.premissasFinanceiras?.mapaAreas;
  const linhas = g.linhasGestao.filter((l) => !natureza || l.natureza === natureza);
  const areas = useMemo(
    () => [...new Set([...departments.map((d) => d.nome), ...orcamentos.map((o) => o.area), ...contratos.map((c) => c.centroCusto || ''), ...licenses.map((l) => l.centroCusto || '')].filter(Boolean))].sort(),
    [departments, orcamentos, contratos, licenses]
  );
  // Linha da tabela → orçamento cadastrado (mesma natureza, categoria e área)
  const orcamentoDaLinha = (l: LinhaGestao) =>
    orcamentos.find(
      (o) => o.ano === ano && o.categoria === l.categoria && naturezaDoOrcamento(o) === l.natureza && areaDoOrcamento(o, departments, mapa).toLowerCase() === l.area.trim().toLowerCase()
    );
  const editar = (l: LinhaGestao) => {
    const o = orcamentoDaLinha(l);
    setEditando(
      o
        ? { ...o, meses: o.meses.length === 12 ? [...o.meses] : distribuirMensal(o.valorAnual) }
        : { id: `orc-${crypto.randomUUID()}`, ano, categoria: l.categoria, area: l.area, natureza: l.natureza, valorAnual: 0, meses: Array(12).fill(0) }
    );
  };
  const nova = () => setEditando({ id: `orc-${crypto.randomUUID()}`, ano, categoria: 'hardware', area: '', valorAnual: 0, meses: Array(12).fill(0) });
  const excluir = async (l: LinhaGestao) => {
    const o = orcamentoDaLinha(l);
    if (!o) return;
    const ok = await confirmar({
      titulo: `Excluir o orçamento de ${ROTULO_CATEGORIA[l.categoria]}${l.area ? ` · ${l.area}` : ''} em ${ano}?`,
      mensagem: 'O orçado desta linha deixa de existir; os gastos continuam aparecendo, sem orçado. Não dá para desfazer: cadastre de novo se precisar.',
      confirmar: 'Excluir',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (!ok) return;
    setErro((await excluirOrcamento(o.id)) || '');
  };
  // Mês a mês: orçado de cada mês (orcamentoPorMes: meses cadastrados, com o
  // fallback anual÷12 só sem cadastro mensal) × gasto (realizado + previsto)
  const orcadoMeses = natureza ? orcamentoPorMes(g.orcamentoDoAno.filter((o) => naturezaDoOrcamento(o) === natureza)) : g.orcamentoMeses;
  const porMes = MESES.map((_, i) => {
    const usado = g.lancamentos.filter((x) => x.mes === i && x.situacao !== 'comprometido' && (!natureza || x.natureza === natureza)).reduce((s, x) => s + x.valor, 0);
    return { previsto: orcadoMeses[i] || 0, usado };
  });
  const soma = (ls: LinhaGestao[]) => ({
    previsto: ls.reduce((s, l) => s + l.previsto, 0),
    comprometido: ls.reduce((s, l) => s + l.comprometido, 0),
    aPagar: ls.reduce((s, l) => s + l.aPagar, 0),
    realizado: ls.reduce((s, l) => s + l.realizado, 0),
    disponivel: ls.reduce((s, l) => s + l.disponivel, 0),
    projecaoDezembro: ls.reduce((s, l) => s + l.projecaoDezembro, 0),
  });
  const grupos = (['opex', 'capex'] as const).map((n) => ({ n, ls: linhas.filter((l) => l.natureza === n) })).filter((x) => x.ls.length);
  const total = soma(linhas);
  // Coluna sem nenhum dado some (ex.: nenhuma linha com área)
  const comArea = linhas.some((l) => l.area);
  const [aberta, setAberta] = useState<LinhaGestao | null>(null);
  const passado = ano < ANO_ATUAL;

  const { feedback, exportarComFeedback } = useFeedbackExportacao();
  const cabExportacao = ['Tipo de gasto', 'Categoria', 'Setor', 'Orçado', 'Comprometido', 'Gasto', 'Disponível', 'Fechamento estimado', '% usado'];
  const linhasExportacao = () =>
    linhas.map((l) => [ROTULO_NATUREZA[l.natureza], ROTULO_CATEGORIA[l.categoria], rotuloSetor(l.area), l.previsto, l.comprometido, l.realizado + l.aPagar, l.disponivel, l.projecaoDezembro, l.pct !== undefined ? Math.round(l.pct * 100) : undefined]);
  const exportar = (excel: boolean) =>
    exportarComFeedback(excel ? 'Excel do orçamento' : 'CSV do orçamento', () =>
      excel
        ? baixarExcel(`orcamento-${ano}.xls`, paraExcel(`Orçamento ${ano}`, cabExportacao, linhasExportacao()))
        : baixarCsv(`orcamento-${ano}.csv`, paraCsv(cabExportacao, linhasExportacao()))
    );
  const imprimir = () =>
    exportarComFeedback('Impressão do orçamento', () =>
      imprimirTabela(
        `Orçamento ${ano}`,
        settings.nomeFantasia || settings.razaoSocial || '',
        cabExportacao,
        linhasExportacao().map((l) => l.map((v, i) => (typeof v === 'number' ? (i === 8 ? `${v}%` : brl(v)) : String(v ?? ''))))
      )
    );

  const pctDe = (s: SomaGestao) => (s.previsto ? (s.realizado + s.aPagar + s.comprometido) / s.previsto : undefined);

  const linha = (l: LinhaGestao) => (
    <tr key={l.chave} className="cursor-pointer hover:bg-slate-50" onClick={() => setAberta(l)}>
      <td data-label="Categoria">
        <button type="button" onClick={(e) => { e.stopPropagation(); setAberta(l); }} className="link text-left">{ROTULO_CATEGORIA[l.categoria]}</button>
      </td>
      {comArea && <td data-label="Setor">{rotuloSetor(l.area)}</td>}
      <ValoresGestao s={l} pctUso={l.pct} />
      {isAdmin && (
        <td data-label="Ações" className="col-acoes" onClick={(e) => e.stopPropagation()}>
          <span className="acoes-linha">
            <button type="button" onClick={() => editar(l)} className="btn btn-sm btn-secundario">
              {orcamentoDaLinha(l) ? <><Pencil /> Editar</> : <><Plus /> Orçar</>}
            </button>
            {orcamentoDaLinha(l) && (
              <button type="button" onClick={() => excluir(l)} aria-label={`Excluir o orçamento de ${ROTULO_CATEGORIA[l.categoria]} ${l.area}`} title="Excluir" className="btn-icone btn-icone-perigo">
                <Trash2 />
              </button>
            )}
          </span>
        </td>
      )}
    </tr>
  );

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Orçamento"
        subtitulo={`Comprometido = pedido aprovado sem nota · gasto = realizado + previsto já lançado · setor = o do contrato/licença ou do gasto (não o da pessoa); com rateio, o custo por setor usa a porcentagem de cada setor · clique na linha para ver os gastos${isAdmin ? '' : ' · só o administrador edita o orçado'}`}
        abas={abas}
        acoes={
          <>
            {isAdmin && (
              <>
                <button type="button" onClick={() => setCopiando(true)} className="btn btn-secundario"><Copy /> Copiar do ano anterior</button>
                <button type="button" onClick={nova} className="btn btn-primario"><Plus /> Nova linha</button>
              </>
            )}
            <button type="button" onClick={imprimir} className="btn btn-secundario"><Printer /> Imprimir</button>
            <button type="button" onClick={() => exportar(false)} className="btn btn-secundario"><Download /> CSV</button>
            <button type="button" onClick={() => exportar(true)} className="btn btn-secundario"><FileSpreadsheet /> Excel</button>
          </>
        }
        filtros={
          <>
            <SeletorAno ano={ano} onMudar={setAno} />
            <select aria-label="Tipo de gasto" value={natureza} onChange={(e) => setNatureza(e.target.value as typeof natureza)} className="campo campo-sm">
              <option value="">Todos os gastos</option>
              <option value="opex">Só custo do dia a dia</option>
              <option value="capex">Só investimento</option>
            </select>
            <select aria-label="Visão" value={visao} onChange={(e) => setVisao(e.target.value as typeof visao)} className="campo campo-sm">
              <option value="linhas">Por categoria e setor</option>
              <option value="meses">Mês a mês</option>
            </select>
          </>
        }
      />
      {erro && <p role="alert" className="erro">{erro}</p>}
      <AvisoFeedback feedback={feedback} />
      <div className="grade-numeros">
        <Numero rotulo="Orçado" valor={brl(total.previsto)} />
        <Numero rotulo="Comprometido" valor={brl(total.comprometido)} detalhe="pedido aprovado sem nota" />
        <Numero rotulo="Gasto" valor={brl(total.realizado + total.aPagar)} detalhe={`realizado ${brl(total.realizado)}`} />
        <Numero
          rotulo="Disponível"
          valor={total.previsto ? brl(total.disponivel) : '—'}
          detalhe={total.previsto ? 'orçado − (gasto + comprometido)' : 'sem orçamento cadastrado'}
          tom={total.previsto && total.disponivel < 0 ? 'problema' : undefined}
        />
        <Numero
          rotulo="Fechamento estimado"
          valor={brl(total.projecaoDezembro)}
          detalhe={passado ? 'ano encerrado: igual ao gasto' : 'gasto + comprometido + recorrente e trocas que faltam até 31/12'}
          tom={total.previsto && total.projecaoDezembro > total.previsto ? 'atencao' : undefined}
        />
      </div>
      {visao === 'meses' ? (
        <div className="cartao-tabela">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Mês</th>
                <th className="num">Orçado</th>
                <th className="num">Gasto</th>
                <th className="num">Diferença</th>
                <th className="num" title="Sem os pedidos comprometidos (eles ainda não têm nota)">Acumulado (gasto ÷ orçado)</th>
              </tr>
            </thead>
            <tbody>
              {porMes.map((m, i) => {
                const prevAc = porMes.slice(0, i + 1).reduce((s, x) => s + x.previsto, 0);
                const usoAc = porMes.slice(0, i + 1).reduce((s, x) => s + x.usado, 0);
                const dif = m.previsto - m.usado;
                return (
                  <tr key={MESES[i]}>
                    <td data-label="Mês">{MESES[i]}/{ano}</td>
                    <td data-label="Orçado" className="num">{brlOuTraco(m.previsto)}</td>
                    <td data-label="Gasto" className="num">{brlOuTraco(m.usado)}</td>
                    <td data-label="Diferença" className={`num ${dif < 0 ? 'text-red-700' : ''}`}>{brlOuTraco(dif)}</td>
                    <td data-label="Acumulado" className="num">{prevAc > 0 ? pct(usoAc / prevAc) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : linhas.length === 0 ? (
        <Vazio acao={isAdmin ? <button type="button" onClick={nova} className="btn btn-sm btn-primario"><Plus /> Nova linha</button> : undefined}>
          Sem orçamento nem gastos em {ano}. {isAdmin ? 'Cadastre uma linha, copie do ano anterior ou gere a partir da Projeção.' : 'O administrador cadastra o orçamento.'}
        </Vazio>
      ) : (
        <div className="cartao-tabela">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Categoria</th>
                {comArea && <th>Setor</th>}
                <th className="num">Orçado</th>
                <th className="num">Comprometido</th>
                <th className="num">Gasto</th>
                <th className="num">Disponível</th>
                <th className="num">Fechamento estimado</th>
                <th className="num">% usado</th>
                {isAdmin && <th className="col-acoes">Ações</th>}
              </tr>
            </thead>
            {grupos.map(({ n, ls }) => {
              const s = soma(ls);
              return (
                <tbody key={n}>
                  <tr className="bg-slate-50">
                    <td colSpan={comArea ? 2 : 1} className="font-semibold text-slate-900">{ROTULO_NATUREZA[n]}</td>
                    <ValoresGestao s={s} pctUso={pctDe(s)} forte />
                    {isAdmin && <td />}
                  </tr>
                  {ls.map(linha)}
                </tbody>
              );
            })}
            <tfoot>
              <tr>
                <td colSpan={comArea ? 2 : 1} className="font-semibold text-slate-900">Total</td>
                <ValoresGestao s={total} pctUso={pctDe(total)} forte />
                {isAdmin && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {aberta && <JanelaRecorte linha={aberta} lancamentos={lancamentosDaLinha(g.lancamentos, aberta.chave)} ano={ano} onFechar={() => setAberta(null)} />}
      {editando && (
        <FormOrcamento
          inicial={editando}
          areas={areas}
          onClose={() => setEditando(null)}
          onSalvar={async (o) => {
            const r = await salvarOrcamentos([o]);
            if (!r) setEditando(null);
            return r;
          }}
        />
      )}
      {copiando && (
        <CopiarOrcamento
          anoDestino={ano}
          onClose={() => setCopiando(false)}
          onCopiar={async (origem, reajuste, base) => {
            // Base "gasto": realizado + previsto do ano anterior, mês a mês, na mesma conta do Orçamento
            const fonte: Orcamento[] =
              base === 'previsto'
                ? orcamentos
                : gAnterior.linhasGestao.map((l) => {
                    const meses = Array(12).fill(0) as number[];
                    lancamentosDaLinha(gAnterior.lancamentos, l.chave)
                      .filter((x) => x.situacao !== 'comprometido')
                      .forEach((x) => (meses[x.mes] += x.valor));
                    return { id: l.chave, ano: origem, categoria: l.categoria, area: l.area, natureza: l.natureza, valorAnual: l.realizado + l.aPagar, meses };
                  });
            const existentes = new Set(orcamentos.filter((o) => o.ano === ano).map((o) => `${o.categoria}|${naturezaDoOrcamento(o)}|${o.area.trim().toLowerCase()}`));
            const novas = copiarOrcamentos(fonte, origem, ano, reajuste)
              .filter((o) => o.valorAnual > 0 && !existentes.has(`${o.categoria}|${naturezaDoOrcamento(o)}|${o.area.trim().toLowerCase()}`))
              .map((o) => ({ ...o, id: `orc-${crypto.randomUUID()}` }));
            if (novas.length === 0) return `Nada para copiar: ${ano - 1} não tem ${base === 'previsto' ? 'orçamento' : 'gasto'} ou ${ano} já tem as mesmas linhas.`;
            const r = await salvarOrcamentos(novas);
            if (!r) setCopiando(false);
            return r;
          }}
        />
      )}
    </div>
  );
};

type SomaGestao = Pick<LinhaGestao, 'previsto' | 'comprometido' | 'aPagar' | 'realizado' | 'disponivel' | 'projecaoDezembro'>;

/** Colunas de valor do orçamento; vermelho só para o que estourou (disponível negativo), projeção acima do previsto é aviso */
const ValoresGestao: React.FC<{ s: SomaGestao; pctUso?: number; forte?: boolean }> = ({ s, pctUso, forte }) => {
  const peso = forte ? 'font-semibold' : '';
  return (
    <>
      <td data-label="Orçado" className={`num ${peso}`}>{brlOuTraco(s.previsto)}</td>
      <td data-label="Comprometido" className={`num ${peso}`}>{brlOuTraco(s.comprometido)}</td>
      <td data-label="Gasto" className={`num ${peso}`}>{brlOuTraco(s.realizado + s.aPagar)}</td>
      <td
        data-label="Disponível"
        title={s.previsto ? undefined : 'sem orçamento cadastrado'}
        className={`num ${peso} ${s.previsto && s.disponivel < 0 ? 'text-red-700' : ''}`}
      >
        {s.previsto ? brlOuTraco(s.disponivel) : '—'}
      </td>
      <td data-label="Fechamento estimado" className={`num ${peso} ${s.previsto && s.projecaoDezembro > s.previsto ? 'text-amber-800' : ''}`}>{brlOuTraco(s.projecaoDezembro)}</td>
      <td data-label="% usado" className="num">{pct(pctUso)}</td>
    </>
  );
};


/** Orçamento: a linha (categoria · área) abre os lançamentos daquele recorte, cada um com link para a origem */
const JanelaRecorte: React.FC<{ linha: LinhaGestao; lancamentos: Lancamento[]; ano: number; onFechar: () => void }> = ({ linha, lancamentos, ano, onFechar }) => (
  <JanelaGastos
    titulo={`${ROTULO_CATEGORIA[linha.categoria]} · ${rotuloSetor(linha.area)}`}
    subtitulo={`${ROTULO_NATUREZA[linha.natureza]} · ${ano} · ${lancamentos.length} gasto(s)`}
    lancamentos={lancamentos}
    ano={ano}
    vazio={`Nenhum lançamento em ${ano} nesta linha${linha.previsto ? ' (só o orçado)' : ''}.`}
    rodape={
      (linha.faltaRecorrente > 0.004 || linha.faltaTrocas > 0.004) && (
        <div className="space-y-0.5">
          {linha.faltaRecorrente > 0.004 && (
            <p className="texto-aux">Recorrente que falta até 31/12 (ainda sem gasto lançado): <span className="num">{brl(linha.faltaRecorrente)}</span></p>
          )}
          {linha.faltaTrocas > 0.004 && (
            <p className="texto-aux">Trocas de equipamentos que faltam até 31/12: <span className="num">{brl(linha.faltaTrocas)}</span></p>
          )}
        </div>
      )
    }
    onFechar={onFechar}
  />
);


// -----------------------------------------------------------------------------
// Relatórios e exportações para a contabilidade (decisão 12)
// -----------------------------------------------------------------------------
// Relatórios em 5 abas: Despesas por mês, Custo por pessoa, Desperdício, Custo por
// setor e Exportações. Imobilizado e inventário voltou ao grupo Inventário
// (ValorInventarioView, em custos/CustosViews); fornecedores e equipamentos viraram
// recorte nas fichas. Compras vê só as exportações.
type AbaRelatorio = AbaAnalise | 'despesas' | 'exportacoes';
const ABAS_RELATORIO: AbaRelatorio[] = ['despesas', 'pessoas', 'desperdicio', 'areas', 'exportacoes'];
const ICONE_ABA: Record<AbaRelatorio, React.ReactNode> = {
  despesas: <BarChart3 className="ico-sm" aria-hidden="true" />,
  pessoas: <User className="ico-sm" aria-hidden="true" />,
  desperdicio: <Wallet className="ico-sm" aria-hidden="true" />,
  areas: <Building2 className="ico-sm" aria-hidden="true" />,
  exportacoes: <Download className="ico-sm" aria-hidden="true" />,
};
export const RelatoriosView: React.FC<{ abaInicial?: string }> = ({ abaInicial }) => {
  const { currentRole } = useApp();
  const inicial = ABAS_RELATORIO.includes(abaInicial as AbaRelatorio) ? (abaInicial as AbaRelatorio) : 'despesas';
  const [aba, setAba] = useState<AbaRelatorio>(inicial);
  if (currentRole !== 'ti_admin') return <ExportacoesView />;
  const rotuloDe = (id: AbaRelatorio) =>
    id === 'despesas' ? 'Despesas por mês' : id === 'exportacoes' ? 'Exportações' : ABAS_ANALISE.find((a) => a.id === id)!.rotulo;
  const abas = (
    <Abas rotulo="Relatórios" ativa={aba} onMudar={setAba} itens={ABAS_RELATORIO.map((id) => ({ id, rotulo: rotuloDe(id), icone: ICONE_ABA[id] }))} />
  );
  if (aba === 'despesas') return <DespesasMesView abas={abas} />;
  return aba === 'exportacoes' ? <ExportacoesView abas={abas} /> : <AnalisesView aba={aba} abas={abas} />;
};

const ExportacoesView: React.FC<{ abas?: React.ReactNode }> = ({ abas }) => {
  const { departments, currentRole, settings } = useApp();
  const [ano, setAno] = useState(ANO_ATUAL);
  const g = useGestao(ano);
  const { feedback, exportarComFeedback } = useFeedbackExportacao();
  const [rateios, setRateios] = useState<Rateio[]>([]);
  const [rateiosErro, setRateiosErro] = useState(false);
  const [tentativaRateios, setTentativaRateios] = useState(0);
  const [rateando, setRateando] = useState<{ tipo: 'contrato' | 'licenca'; id: string; nome: string } | null>(null);
  const [buscaRateio, setBuscaRateio] = useState('');
  const isTI =currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  useEffect(() => {
    if (!isTI) return;
    let vivo = true;
    listarRateios().then((r) => {
      if (!vivo) return;
      if (r) {
        setRateios(r);
        setRateiosErro(false);
      } else setRateiosErro(true);
    });
    return () => {
      vivo = false;
    };
  }, [isTI, tentativaRateios]);
  const nomeDep = (id?: string) => departments.find((d) => d.id === id)?.nome || SEM_SETOR;
  const porSetor = custoPorSetor(g.lancamentos, rateios, nomeDep);

  const baixar = (nome: string, aba: string, cab: string[], ls: (string | number | undefined)[][], excel: boolean) =>
    exportarComFeedback(`${excel ? 'Excel' : 'CSV'} de ${aba}`, () =>
      excel ? baixarExcel(`${nome}.xls`, paraExcel(aba, cab, ls)) : baixarCsv(`${nome}.csv`, paraCsv(cab, ls))
    );
  const cabCustoSetor = ['Setor', 'Gasto (realizado + previsto)', 'Realizado', 'Previsto', 'Comprometido (pedido sem nota)'];
  const imprimirPorSetor = () =>
    exportarComFeedback('Impressão do custo por setor', () =>
      imprimirTabela(
        `Custo por setor ${ano}`,
        settings.nomeFantasia || settings.razaoSocial || '',
        cabCustoSetor,
        porSetor.map((a) => [a.setor, brl(a.valor), brl(a.realizado), brl(a.aPagar), brl(a.comprometido)])
      )
    );

  // Seção 42: o valor do inventário sai da tela Valor do inventário; sem depreciação nem conta contábil
  const relatorios: { titulo: string; descricao: string; gerar: (excel: boolean) => void; so?: 'ti'; bloqueado?: boolean }[] = [
    {
      titulo: `Gastos de ${ano} (tipo, categoria e setor)`,
      descricao: 'Gastos realizados e previstos e pedidos comprometidos, por competência.',
      gerar: (excel) => {
        const r = csvLancamentos(g.lancamentos, ano);
        baixar(`lancamentos-${ano}`, `Lançamentos ${ano}`, r.cabecalho, r.linhas, excel);
      },
    },
    {
      titulo: `Custo por setor de ${ano} (${isTI ? 'com rateio' : 'sem rateio'})`,
      descricao: isTI
        ? 'Gasto (realizado + previsto) de cada setor; comprometido vai à parte. Qual setor entra: o setor do contrato/licença (ou do gasto/pedido); com rateio, vale a porcentagem de cada setor e o restante fica no setor do cadastro. A pessoa só entra na estimativa pelo uso, em Relatórios › Custo por setor.'
        : 'Gasto (realizado + previsto) de cada setor (setor do contrato/licença ou do gasto), sem o rateio de contratos e licenças (o rateio é da T.I.). Comprometido vai à parte.',
      bloqueado: isTI && rateiosErro,
      gerar: (excel) =>
        baixar(
          `custo-por-setor-${ano}`,
          `Custo por setor ${ano}`,
          cabCustoSetor,
          porSetor.map((a) => [a.setor, a.valor, a.realizado, a.aPagar, a.comprometido]),
          excel
        ),
    },
  ];

  // Rateio entre áreas: os de maior custo primeiro, com busca (escala: dezenas de contratos e licenças)
  const termo = buscaRateio.trim().toLowerCase();
  const recorrentesRateaveis = g.recorrentes
    .filter((r) => r.origem !== 'linha' && (!termo || r.nome.toLowerCase().includes(termo)))
    .sort((a, b) => b.mensal - a.mensal);
  const totalPorSetor = porSetor.reduce((s, a) => s + a.valor, 0);
  const AVISO_RATEIO = 'Os rateios não carregaram (falha de conexão ou de permissão). Clique em "Tentar de novo"; se continuar, recarregue a página. Os outros relatórios funcionam normalmente.';

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Relatórios"
        subtitulo="Exportações para a contabilidade (CSV com ; e Excel), sempre com o mesmo layout, e custo por setor"
        abas={abas}
        filtros={<SeletorAno ano={ano} onMudar={setAno} anos={[ANO_ATUAL, ANO_ATUAL - 1, ANO_ATUAL - 2, ANO_ATUAL - 3]} />}
      />
      <AvisoFeedback feedback={feedback} />
      <div className="cartao divide-y divide-slate-100">
        {relatorios
          .filter((r) => !r.so || isTI)
          .map((r) => (
            <div key={r.titulo} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{r.titulo}</p>
                <p className="texto-aux">{r.descricao}</p>
                {r.bloqueado && <p className="erro" role="alert">Este relatório espera os rateios: sem eles, o custo por setor sairia errado. {AVISO_RATEIO}</p>}
              </div>
              <span className="flex gap-2">
                {r.bloqueado && <button type="button" onClick={() => setTentativaRateios((n) => n + 1)} className="btn btn-sm btn-secundario"><RotateCcw /> Tentar de novo</button>}
                <button type="button" disabled={r.bloqueado} onClick={() => r.gerar(false)} className="btn btn-sm btn-secundario"><Download /> CSV</button>
                <button type="button" disabled={r.bloqueado} onClick={() => r.gerar(true)} className="btn btn-sm btn-secundario"><FileSpreadsheet /> Excel</button>
              </span>
            </div>
          ))}
      </div>
      <div className="grid items-start grid-cols-1 xl:grid-cols-2 gap-3">
        {porSetor.length === 0 ? (
          <div className="cartao p-3 space-y-2">
            <h3 className="secao-titulo flex items-center gap-1.5"><Building2 className="ico-sm" aria-hidden="true" /> Custo por setor ({ano})</h3>
            <p className="texto-aux">Nenhum gasto no ano.</p>
          </div>
        ) : (
          <div className="cartao-tabela">
            <div className="flex items-center justify-between gap-2 p-3 pb-0">
              <p className="ajuda">Setor do contrato/licença ou do gasto; com rateio, a porcentagem de cada setor.</p>
              <button type="button" onClick={imprimirPorSetor} className="btn btn-sm btn-secundario shrink-0"><Printer /> Imprimir</button>
            </div>
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Custo por setor ({ano}){isTI && rateiosErro ? ' · sem rateio' : ''}</th>
                  <th className="num">Gasto (realizado + previsto)</th>
                  <th className="num">Realizado</th>
                  <th className="num">Previsto</th>
                </tr>
              </thead>
              <tbody>
                {porSetor.map((a) => (
                  <tr key={a.setor}>
                    <td data-label="Setor">{a.setor}</td>
                    <td data-label="Gasto (realizado + previsto)" className="num font-semibold">{brlOuTraco(a.valor)}</td>
                    <td data-label="Realizado" className="num">{brlOuTraco(a.realizado)}</td>
                    <td data-label="Previsto" className="num">{brlOuTraco(a.aPagar)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="font-semibold text-slate-900">Total</td>
                  <td className="num font-semibold">{brl(totalPorSetor)}</td>
                  <td className="num font-semibold">{brl(porSetor.reduce((s, a) => s + a.realizado, 0))}</td>
                  <td className="num font-semibold">{brl(porSetor.reduce((s, a) => s + a.aPagar, 0))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {isTI && (
          <div className="cartao p-3 space-y-2">
            <h3 className="secao-titulo flex items-center gap-1.5"><Split className="ico-sm" aria-hidden="true" /> Rateio entre setores</h3>
            <p className="ajuda">
              Divide o custo de um contrato ou licença entre os setores que usam. Não é cobrança: só muda o relatório de custo por setor. Sem rateio, entra o setor do
              contrato/licença; a parte não rateada fica nesse setor. Licença faturada no contrato aparece uma vez só, pelo contrato.
            </p>
            {rateiosErro ? (
              <div className="space-y-2" role="alert">
                <p className="erro">{AVISO_RATEIO}</p>
                <button type="button" onClick={() => setTentativaRateios((n) => n + 1)} className="btn btn-sm btn-secundario"><RotateCcw /> Tentar de novo</button>
              </div>
            ) : (
              <>
                <label className="relative block">
                  <span className="sr-only">Buscar contrato ou software</span>
                  <Search className="ico absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input type="search" value={buscaRateio} onChange={(e) => setBuscaRateio(e.target.value)} placeholder="Buscar contrato ou software…" className="campo campo-sm pl-8" />
                </label>
                {recorrentesRateaveis.length === 0 ? (
                  <p className="texto-aux">{termo ? 'Nada encontrado com essa busca.' : 'Nenhum contrato ou software com custo recorrente.'}</p>
                ) : (
                  <ul className="space-y-1 max-h-72 overflow-auto">
                    {recorrentesRateaveis.map((r) => {
                      const partes = rateios.filter((x) => x.origemTipo === r.origem && x.origemId === r.id);
                      return (
                        <li key={r.origem + r.id} className="flex items-center justify-between gap-2">
                          <span className="min-w-0">
                            <LinkFicha ficha={{ tipo: r.origem === 'contrato' ? 'contrato' : 'software', id: r.id }}>{r.nome}</LinkFicha>
                            <span className="block texto-aux">
                              <span className="num">{brl(r.mensal)}/mês</span> · {partes.length ? partes.map((p) => `${nomeDep(p.departamentoId)} ${p.percentual}%`).join(' · ') : 'sem rateio'}
                            </span>
                          </span>
                          <button type="button" onClick={() => setRateando({ tipo: r.origem as 'contrato' | 'licenca', id: r.id, nome: r.nome })} className="btn btn-sm btn-secundario">
                            <Split /> Ratear
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {rateando && (
        <JanelaRateio
          alvo={rateando}
          departamentos={departments}
          atual={rateios.filter((x) => x.origemTipo === rateando.tipo && x.origemId === rateando.id)}
          onFechar={() => setRateando(null)}
          onSalvo={(partes) => {
            setRateios((l) => [
              ...l.filter((x) => !(x.origemTipo === rateando.tipo && x.origemId === rateando.id)),
              ...partes.map((p) => ({ id: `rat-${crypto.randomUUID()}`, origemTipo: rateando.tipo, origemId: rateando.id, ...p })),
            ]);
            setRateando(null);
          }}
        />
      )}
    </div>
  );
};

const JanelaRateio: React.FC<{
  alvo: { tipo: 'contrato' | 'licenca'; id: string; nome: string };
  departamentos: { id: string; nome: string }[];
  atual: Rateio[];
  onFechar: () => void;
  onSalvo: (partes: { departamentoId: string; percentual: number }[]) => void;
}> = ({ alvo, departamentos, atual, onFechar, onSalvo }) => {
  const [partes, setPartes] = useState(atual.length ? atual.map((p) => ({ departamentoId: p.departamentoId, percentual: p.percentual })) : [{ departamentoId: '', percentual: 100 }]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const soma = partes.reduce((s, p) => s + (Number(p.percentual) || 0), 0);
  const salvar = async () => {
    const validas = partes.filter((p) => p.departamentoId && p.percentual > 0);
    if (new Set(validas.map((p) => p.departamentoId)).size !== validas.length) return setErro('Cada setor aparece uma vez só.');
    if (soma > 100.0001) return setErro('O rateio passa de 100%.');
    setSalvando(true);
    try {
      await salvarRateioDe(alvo.tipo, alvo.id, validas);
      onSalvo(validas);
    } catch (e) {
      setErro(`Não foi possível salvar: ${e instanceof Error ? e.message : e}`);
    }
    setSalvando(false);
  };
  return (
    <Janela
      tamanho="p"
      titulo="Rateio entre setores"
      subtitulo={alvo.nome}
      icone={<Split className="ico" />}
      onFechar={onFechar}
      rodape={
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onFechar} className="btn btn-secundario"><X /> Cancelar</button>
          <button type="button" onClick={salvar} disabled={salvando} className="btn btn-primario"><Check /> {salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      }
    >
      <div className="space-y-2">
        {partes.map((p, i) => (
          <div key={i} className="grid grid-cols-[1fr_6rem_auto] gap-2 items-center">
            <select aria-label={`Setor ${i + 1}`} value={p.departamentoId} onChange={(e) => setPartes(partes.map((x, j) => (j === i ? { ...x, departamentoId: e.target.value } : x)))} className={CLASSE_CAMPO}>
              <option value="">Escolha o setor…</option>
              {departamentos.map((d) => (
                <option key={d.id} value={d.id}>{d.nome}</option>
              ))}
            </select>
            <input aria-label={`Porcentagem ${i + 1}`} type="number" min={0} max={100} step="0.01" value={p.percentual} onChange={(e) => setPartes(partes.map((x, j) => (j === i ? { ...x, percentual: Number(e.target.value) } : x)))} className={`${CLASSE_CAMPO} font-mono`} />
            <button type="button" onClick={() => setPartes(partes.filter((_, j) => j !== i))} className="btn btn-sm btn-secundario" aria-label={`Tirar o setor ${i + 1}`}><Trash2 /> Tirar</button>
          </div>
        ))}
        <button type="button" onClick={() => setPartes([...partes, { departamentoId: '', percentual: Math.max(0, 100 - soma) }])} className="btn btn-sm btn-secundario"><Plus /> Mais um setor</button>
        <p className={` ${soma > 100 ? 'text-red-700' : 'text-slate-600'}`}>Total: {soma.toFixed(2)}% {soma < 100 ? `(os ${(100 - soma).toFixed(2)}% restantes ficam no setor do cadastro)` : ''}</p>
        {erro && <p className="erro" role="alert">{erro}</p>}
      </div>
    </Janela>
  );
};

// -----------------------------------------------------------------------------
// Gestor: custos da minha área (decisão 10 — só totais, sem detalhe)
// -----------------------------------------------------------------------------
export const CustosMinhaAreaView: React.FC = () => {
  const [ano, setAno] = useState(ANO_ATUAL);
  const [linhas, setLinhas] = useState<{ area: string; categoria: string; previsto: number; realizado: number; aPagar: number }[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!supabase) return setLinhas([]);
      const { data, error } = await supabase.rpc('custos_area_gestor' as never, { p_ano: ano } as never);
      if (!vivo) return;
      if (error) {
        setErro(true);
        return setLinhas([]);
      }
      setErro(false);
      setLinhas(
        ((data || []) as { area: string; categoria: string; previsto: number; realizado: number; a_pagar?: number }[]).map((l) => ({
          area: l.area,
          categoria: l.categoria,
          previsto: Number(l.previsto) || 0,
          realizado: Number(l.realizado) || 0,
          aPagar: Number(l.a_pagar) || 0,
        }))
      );
    })();
    return () => {
      vivo = false;
    };
  }, [ano, tentativa]);
  const area = linhas?.[0]?.area;
  const previsto = (linhas || []).reduce((s, l) => s + l.previsto, 0);
  const realizado = (linhas || []).reduce((s, l) => s + l.realizado, 0);
  const aPagar = (linhas || []).reduce((s, l) => s + l.aPagar, 0);
  const usado = realizado + aPagar;
  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Custos do meu setor"
        subtitulo={`${area ? `${area} · ` : ''}orçamento de T.I. × gasto em ${ano}, por categoria (só totais)`}
        filtros={<SeletorAno ano={ano} onMudar={(a) => { setLinhas(null); setAno(a); }} anos={[ANO_ATUAL, ANO_ATUAL - 1, ANO_ATUAL - 2]} />}
      />
      {linhas === null ? null : erro ? (
        <div className="cartao p-3 space-y-2" role="alert">
          <p className="erro">Não foi possível carregar os custos do seu setor agora.</p>
          <button type="button" className="btn btn-sm btn-secundario" onClick={() => { setErro(false); setLinhas(null); setTentativa((n) => n + 1); }}><RotateCcw /> Tentar de novo</button>
        </div>
      ) : linhas.length === 0 ? (
        <Vazio>
          Ainda não há orçamento nem gasto de T.I. para o seu setor em {ano}. Peça ao administrador da T.I. para cadastrar o orçamento; o gasto aparece quando houver pedidos ou faturas do setor.
        </Vazio>
      ) : (
        <>
          <div className="grade-numeros">
            <Numero rotulo="Orçado" valor={brl(previsto)} />
            <Numero rotulo="Gasto" valor={brl(usado)} />
            <Numero
              rotulo="Disponível"
              valor={previsto ? brl(previsto - usado) : '—'}
              detalhe={previsto ? undefined : 'sem orçamento cadastrado'}
              tom={previsto && previsto - usado < 0 ? 'problema' : undefined}
            />
          </div>
          <div className="cartao-tabela">
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th className="num">Orçado</th>
                  <th className="num">Gasto</th>
                  <th className="num">% usado</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.categoria}>
                    <td data-label="Categoria">{ROTULO_CATEGORIA[l.categoria as CategoriaDespesa] || l.categoria}</td>
                    <td data-label="Orçado" className="num">{brlOuTraco(l.previsto)}</td>
                    <td data-label="Gasto" className="num">{brlOuTraco(l.realizado + l.aPagar)}</td>
                    <td data-label="% usado" className="num">{l.previsto ? pct((l.realizado + l.aPagar) / l.previsto) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

