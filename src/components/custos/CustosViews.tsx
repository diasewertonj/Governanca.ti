/**
 * Seção 42 · Custos da T.I.: Visão geral (modelo A), Projeção do ano atual e do seguinte
 * (modelo B, com simulador) e Valor do inventário (modelo A, agrupando por tipo, setor ou
 * unidade). Tudo lê do mesmo livro (useGestao) e das regras de utils/custosTi.
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, Archive, CalendarRange, Download, FileSpreadsheet, FileText, Laptop, PackagePlus, PiggyBank, Sparkles, TrendingUp, Users, Wallet } from 'lucide-react';
import { GastoMensal, MedidorOrcamento, RoscaCategorias } from '../gestao/graficos.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { CampoMoeda } from '../ui/Campos.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { CategoriaDespesa, Orcamento } from '../../types/index.ts';
import { ROTULO_CATEGORIA, baixarExcel, brl, brlOuTraco, paraExcelAbas } from '../../utils/financeiro.ts';
import { diasAte, formatDate } from '../../utils/formatters.ts';
import { DIAS_ALERTA_CONTRATO, nomeContrato, situacaoContrato } from '../../utils/contratos.ts';
import { ROTULO_GRUPO_DEPRECIACAO } from '../../utils/patrimonio.ts';
import { ROTULO_MOTIVO_BAIXA } from '../../utils/cicloVida.ts';
import { distribuirMensal } from '../../utils/compras.ts';
import { LIMITE_CAPITALIZACAO_PADRAO, type Lancamento } from '../../utils/gestaoFinanceira.ts';
import {
  custoMedioPorPessoa,
  dadosFaltando,
  fechamentoDoAno,
  projecaoAnoSeguinte,
  reposicoesNoPeriodo,
  valorDoInventario,
  type GrupoValor,
} from '../../utils/custosTi.ts';
import { useGestao } from '../gestao/useGestao.ts';
import { LinkFicha, Numero, pct } from '../gestao/pecas.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CabecalhoTela, Vazio } from '../ui/Tela.tsx';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloMes = (aaaamm: string) => `${MESES[Number(aaaamm.slice(5, 7)) - 1]}/${aaaamm.slice(2, 4)}`;
const ANO_ATUAL = new Date().getFullYear();
const mesIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const DIAS_RENOVACAO = 60;

// -----------------------------------------------------------------------------
// Visão geral
// -----------------------------------------------------------------------------
export const VisaoGeralCustosView: React.FC<{ onNavigate: (v: string) => void }> = ({ onNavigate }) => {
  const { faturas, contratos, licenses, assets } = useApp();
  const g = useGestao(ANO_ATUAL);
  const mes = new Date().getMonth();
  const usados = g.lancamentos.filter((l) => l.situacao !== 'comprometido');
  const doAno = usados.reduce((s, l) => s + l.valor, 0);
  const doMes = usados.filter((l) => l.mes === mes).reduce((s, l) => s + l.valor, 0);
  const comprometido = g.lancamentos.filter((l) => l.situacao === 'comprometido').reduce((s, l) => s + l.valor, 0);
  const orcado = g.orcamentoDoAno.reduce((s, o) => s + o.valorAnual, 0);
  const pctUsado = orcado > 0 ? (doAno + comprometido) / orcado : undefined;
  const porPessoa = g.colaboradoresAtivos > 0 ? doAno / g.colaboradoresAtivos : undefined;
  const porMes = MESES.map((_, i) => usados.filter((l) => l.mes === i).reduce((s, l) => s + l.valor, 0));
  const porCategoria = (Object.keys(ROTULO_CATEGORIA) as CategoriaDespesa[]).map((c) => ({
    rotulo: ROTULO_CATEGORIA[c],
    valor: usados.filter((l) => l.categoria === c).reduce((s, l) => s + l.valor, 0),
  }));
  const faltando = useMemo(() => dadosFaltando({ ativos: assets, gastos: faturas }), [assets, faturas]);

  // Vencimentos e renovações: contratos na janela de alerta e licenças que renovam em 60 dias
  const proximos = useMemo(() => {
    const ct = contratos
      .filter((c) => situacaoContrato(c).situacao === 'vencendo')
      .map((c) => ({ chave: `c-${c.id}`, nome: nomeContrato(c), data: c.fim || '', tipo: 'Contrato vence', ficha: { tipo: 'contrato' as const, id: c.id } }));
    const lic = licenses
      .filter((l) => l.status !== 'inativa' && l.dataRenovacao && diasAte(l.dataRenovacao) >= 0 && diasAte(l.dataRenovacao) <= DIAS_RENOVACAO)
      .map((l) => ({ chave: `l-${l.id}`, nome: l.nome, data: l.dataRenovacao, tipo: 'Licença renova', ficha: { tipo: 'software' as const, id: l.id } }));
    return [...ct, ...lic].sort((a, b) => a.data.localeCompare(b.data)).slice(0, 10);
  }, [contratos, licenses]);
  const trocas = useMemo(() => {
    const hoje = new Date();
    return reposicoesNoPeriodo(assets, mesIso(hoje), mesIso(new Date(hoje.getFullYear(), hoje.getMonth() + 3, 1)), g.vida, g.premissas.reposicao).slice(0, 8);
  }, [assets, g.vida, g.premissas.reposicao]);

  return (
    <div className="space-y-4">
      <CabecalhoTela titulo="Saúde financeira" subtitulo={`Quanto a T.I. custa em ${ANO_ATUAL} · gasto = realizado + previsto já lançado · cada número abre a lista`} />
      <div className="grid items-start grid-cols-2 lg:grid-cols-4 gap-3">
        <Numero icone={Wallet} rotulo={`Gasto em ${MESES[mes]}`} valor={brl(doMes)} detalhe="ver gastos e notas fiscais" onAbrir={() => onNavigate('financeiro')} />
        <Numero icone={CalendarRange} cor="violeta" rotulo={`Gasto em ${ANO_ATUAL}`} valor={brl(doAno)} detalhe={`${brl(comprometido)} comprometido em pedidos`} onAbrir={() => onNavigate('orcamento')} />
        <Numero icone={Users} cor="ciano" rotulo="Custo por pessoa no ano" valor={porPessoa !== undefined ? brl(porPessoa) : 'Sem colaboradores'} detalhe={`${g.colaboradoresAtivos} colaboradores ativos`} onAbrir={() => onNavigate('relatorios')} />
        <Numero
          icone={PiggyBank}
          cor="verde"
          rotulo="Orçamento usado"
          valor={pct(pctUsado)}
          detalhe={
            <>
              <span className="block">{orcado ? `de ${brl(orcado)}, com o comprometido` : 'sem orçamento no ano'}</span>
              <span className="mt-1.5 block"><MedidorOrcamento usado={pctUsado} /></span>
            </>
          }
          tom={pctUsado !== undefined && pctUsado >= 1 ? 'problema' : pctUsado !== undefined && pctUsado >= 0.9 ? 'atencao' : undefined}
          onAbrir={() => onNavigate('orcamento')}
        />
      </div>

      <div className="grid items-stretch grid-cols-1 xl:grid-cols-5 gap-3">
        <div className="cartao p-4 space-y-2 xl:col-span-3">
          <h3 className="secao-titulo">Gasto mês a mês em {ANO_ATUAL}</h3>
          <GastoMensal valores={porMes} orcadoMes={orcado ? orcado / 12 : undefined} mesAtual={mes} onAbrir={() => onNavigate('financeiro')} />
        </div>
        <div className="cartao p-4 space-y-2 xl:col-span-2">
          <h3 className="secao-titulo">Para onde vai o dinheiro</h3>
          <RoscaCategorias fatias={porCategoria} onAbrir={() => onNavigate('financeiro')} />
        </div>
      </div>

      {(faltando.semValorCompra > 0 || faltando.comprasSemNota > 0) && (
        <div className="flex flex-wrap gap-2" role="status">
          {faltando.semValorCompra > 0 && (
            <button type="button" onClick={() => onNavigate('assets')} className="selo selo-atencao">
              <AlertTriangle aria-hidden="true" /> {faltando.semValorCompra} equipamento(s) sem valor de compra
            </button>
          )}
          {faltando.comprasSemNota > 0 && (
            <button type="button" onClick={() => onNavigate('financeiro')} className="selo selo-atencao">
              <AlertTriangle aria-hidden="true" /> {faltando.comprasSemNota} compra(s) sem nota
            </button>
          )}
        </div>
      )}

      <div className="grid items-start grid-cols-1 xl:grid-cols-2 gap-3">
        <div className="cartao p-3 space-y-2">
          <h3 className="secao-titulo">Vencimentos e renovações ({DIAS_ALERTA_CONTRATO} dias)</h3>
          {proximos.length === 0 ? (
            <p className="texto-aux">Nenhum contrato vence e nenhuma licença renova nos próximos {DIAS_RENOVACAO} dias.</p>
          ) : (
            <ul className="space-y-1">
              {proximos.map((p) => (
                <li key={p.chave} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">
                    <LinkFicha ficha={p.ficha}>{p.nome}</LinkFicha> <span className="texto-aux">· {p.tipo}</span>
                  </span>
                  <span className="num text-slate-600">{formatDate(p.data)} ({diasAte(p.data)} dias)</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="cartao p-3 space-y-2">
          <h3 className="secao-titulo">Trocas previstas nos próximos 3 meses</h3>
          {trocas.length === 0 ? (
            <p className="texto-aux">Nenhum equipamento chega ao tempo de troca nos próximos 3 meses.</p>
          ) : (
            <ul className="space-y-1">
              {trocas.map((r) => (
                <li key={r.ativoId} className="flex justify-between gap-2">
                  <LinkFicha ficha={{ tipo: 'ativo', id: r.ativoId }}>{r.nome}</LinkFicha>
                  <span className="num">{rotuloMes(r.mes)} · {brl(r.valor)}</span>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => onNavigate('projecao')} className="link">Ver a projeção</button>
        </div>
      </div>
    </div>
  );
};

// -----------------------------------------------------------------------------
// Projeção: ano atual (fechamento estimado) e ano seguinte (simulador)
// -----------------------------------------------------------------------------
export const ProjecaoCustosView: React.FC<{ abas?: React.ReactNode }> = ({ abas }) => {
  const { assets, faturas, currentRole } = useApp();
  const { orcamentos, salvarOrcamentos } = useCompras();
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

  // Ano atual
  const soma = (s: 'realizado' | 'a_pagar' | 'comprometido') => g.lancamentos.filter((l) => l.situacao === s).reduce((t, l) => t + l.valor, 0);
  const recorrenteQueFalta = g.linhasGestao.reduce((s, l) => s + Math.max(0, l.projecaoDezembro - (l.realizado + l.aPagar + l.comprometido)), 0);
  const hoje = new Date();
  const trocasAteDez = reposicoesNoPeriodo(assets, mesIso(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1)), `${ANO_ATUAL}-12`, g.vida, g.premissas.reposicao);
  const atual = fechamentoDoAno({
    realizado: soma('realizado'),
    previstoLancado: soma('a_pagar'),
    comprometido: soma('comprometido'),
    recorrenteQueFalta,
    reposicoesQueFaltam: trocasAteDez.reduce((s, r) => s + r.valor, 0),
    orcado: g.orcamentoDoAno.reduce((s, o) => s + o.valorAnual, 0),
  });
  const base = Math.max(atual.fechamento, atual.orcado, 1);

  // Ano seguinte: avulsos = gastos sem contrato, licença ou linha e que não são equipamento
  const avulsos = useMemo(() => {
    const deLinha = new Set(faturas.filter((f) => f.linhaId).map((f) => f.id));
    const de = (ls: Lancamento[], ano: number) =>
      ls
        .filter((l) => l.situacao !== 'comprometido' && !l.origem?.contrato && !l.origem?.licenca && !(l.origem?.fatura && deLinha.has(l.origem.fatura)) && l.categoria !== 'hardware')
        .map((l) => ({ mes: `${ano}-${String(l.mes + 1).padStart(2, '0')}`, valor: l.valor }));
    return [...de(gAnterior.lancamentos, ANO_ATUAL - 1), ...de(g.lancamentos, ANO_ATUAL)];
  }, [faturas, g.lancamentos, gAnterior.lancamentos]);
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
    const porCategoria = new Map<CategoriaDespesa, number>();
    const fator = 1 + reajuste / 100;
    g.recorrentesProj.forEach((r) => porCategoria.set(r.categoria, (porCategoria.get(r.categoria) || 0) + r.mensal * fator * 12));
    const existentes = orcamentos.filter((o) => o.ano === proximo && !o.area.trim());
    const ok = await confirmar({
      titulo: `Gerar o orçamento de ${proximo} a partir da projeção`,
      mensagem: `Cria as linhas gerais (sem setor): uma por categoria recorrente, uma de equipamentos (${brl(seguinte.reposicoes + seguinte.novasPessoas)}) e uma de outros gastos (${brl(seguinte.avulsos)}).${existentes.length ? ` As ${existentes.length} linha(s) gerais que ${proximo} já tem nessas categorias são substituídas.` : ''}`,
      confirmar: 'Gerar orçamento',
      cancelar: 'Voltar',
    });
    if (!ok) return;
    const linha = (categoria: CategoriaDespesa, natureza: 'capex' | 'opex', valor: number): Orcamento => {
      const anual = Math.round(valor * 100) / 100;
      return {
        id: existentes.find((o) => o.categoria === categoria)?.id || `orc-${crypto.randomUUID()}`,
        ano: proximo,
        categoria,
        area: '',
        valorAnual: anual,
        meses: distribuirMensal(anual),
        natureza,
        origem: 'projecao',
        observacoes: `Gerado da projeção em ${formatDate(new Date().toISOString())} (reajuste ${reajuste}%)`,
      };
    };
    const linhas: Orcamento[] = [...porCategoria.entries()].filter(([cat]) => cat !== 'hardware' && cat !== 'outros').map(([cat, v]) => linha(cat, 'opex', v));
    linhas.push(linha('hardware', 'capex', seguinte.reposicoes + seguinte.novasPessoas + (porCategoria.get('hardware') || 0)));
    linhas.push(linha('outros', 'opex', seguinte.avulsos + (porCategoria.get('outros') || 0)));
    const validas = linhas.filter((l) => l.valorAnual > 0);
    const falha = await salvarOrcamentos(validas);
    setAviso(falha ? `Não foi possível gerar: ${falha}` : `Orçamento de ${proximo} gerado (${validas.length} linhas). Ajuste na aba Orçamento.`);
  };

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Planejamento"
        subtitulo="Fechamento estimado do ano e o próximo ano, com o reajuste e as contratações que você simular · sem índices externos"
        abas={abas}
        acoes={isAdmin ? <button type="button" onClick={gerarOrcamento} className="btn btn-primario"><Sparkles /> Gerar orçamento de {proximo}</button> : undefined}
      />
      {aviso && <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700" role="status">{aviso}</p>}

      <section className="cartao p-3 space-y-2" aria-label={`Ano atual, ${ANO_ATUAL}`}>
        <h3 className="secao-titulo">{ANO_ATUAL} · fechamento estimado {brl(atual.fechamento)}</h3>
        <div className="flex h-3 rounded-full overflow-hidden bg-slate-100" aria-hidden="true">
          <span className="block h-full bg-blue-700" style={{ width: `${(atual.realizado / base) * 100}%` }} />
          <span className="block h-full bg-blue-300" style={{ width: `${(atual.falta / base) * 100}%` }} />
        </div>
        <div className="grid items-start grid-cols-2 lg:grid-cols-4 gap-3">
          <Numero icone={Wallet} rotulo="Realizado até hoje" valor={brl(atual.realizado)} />
          <Numero
            icone={CalendarRange}
            cor="violeta"
            rotulo="Falta até dezembro"
            valor={brl(atual.falta)}
            detalhe={`recorrentes ${brl(atual.recorrenteQueFalta + atual.previstoLancado)} · trocas ${brl(atual.reposicoesQueFaltam)} · pedidos ${brl(atual.comprometido)}`}
          />
          <Numero icone={PiggyBank} cor="ciano" rotulo="Orçamento do ano" valor={atual.orcado ? brl(atual.orcado) : 'Sem orçamento'} detalhe={atual.orcado ? `${pct(atual.pctOrcamento)} com o fechamento estimado` : 'cadastre na aba Orçamento'} />
          <Numero
            icone={TrendingUp}
            cor="verde"
            rotulo={atual.diferenca < 0 ? 'Acima do orçamento' : 'Sobra estimada'}
            valor={atual.orcado ? brl(Math.abs(atual.diferenca)) : 'Sem orçamento'}
            tom={atual.orcado && atual.diferenca < 0 ? 'problema' : undefined}
          />
        </div>
      </section>

      <section className="grid items-start grid-cols-1 lg:grid-cols-[minmax(0,1fr)_16rem] gap-3" aria-label={`Ano seguinte, ${proximo}`}>
        <div className="cartao p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="secao-titulo">{proximo} · mês a mês</h3>
            <span className="texto-aux">
              <span className="inline-block w-2.5 h-2.5 bg-emerald-600 rounded-sm align-middle" /> Investimento{' '}
              <span className="inline-block w-2.5 h-2.5 bg-blue-600 rounded-sm align-middle ml-2" /> Recorrente{' '}
              <span className="inline-block w-2.5 h-2.5 bg-slate-400 rounded-sm align-middle ml-2" /> Avulsos
            </span>
          </div>
          <div className="flex items-end gap-1 h-32" role="img" aria-label={`Gasto previsto por mês em ${proximo}`}>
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
          <h3 className="secao-titulo">Simulação de {proximo}</h3>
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
            <span>Custo para equipar uma pessoa</span>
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
          <h3 className="secao-titulo flex justify-between"><span>Investimento</span><span className="num">{brl(m.investimento)}</span></h3>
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
  const excel = () => baixarExcel(`valor-do-inventario-${ano}.xls`, paraExcelAbas(abas()));
  const pdf = () => imprimirInventario(`Valor do inventário ${ano}`, settings.nomeFantasia || settings.razaoSocial || '', abas());

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo={abasTela ? 'Relatórios' : 'Valor do inventário'}
        abas={abasTela}
        subtitulo={`Quanto a T.I. tem investido em equipamentos e o que entrou e saiu em ${ano} · imobilizado a partir de ${brl(limite)} (Configurações › Custos)`}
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
      <div className="grid items-start grid-cols-2 lg:grid-cols-4 gap-3">
        <Numero icone={Laptop} rotulo="Total investido em uso" valor={brl(v.investido)} detalhe={`${v.emUso} equipamentos · imobilizado ${brl(v.imobilizado)} · despesa ${brl(v.despesa)}`} />
        <Numero icone={PackagePlus} cor="verde" rotulo={`Adquiridos em ${ano}`} valor={brl(totalAdq)} detalhe={`${v.adquiridos.length} equipamento(s)`} />
        <Numero icone={Archive} cor="violeta" rotulo={`Baixados em ${ano}`} valor={String(v.baixados.length)} detalhe={`valor de compra ${brl(v.baixados.reduce((s, b) => s + b.valor, 0))}`} />
        {comReferencia ? (
          <Numero icone={TrendingUp} cor="ciano" rotulo="Valor atual estimado" valor={brl(v.valorAtual)} detalhe="referência pelo tempo de troca, não é valor contábil" />
        ) : (
          <Numero icone={AlertTriangle} cor="ciano" rotulo="Sem valor de compra" valor={String(v.semValor)} detalhe="equipamentos fora do total" tom={v.semValor ? 'atencao' : undefined} />
        )}
      </div>

      <div className="cartao-tabela">
        <div className="flex gap-1 p-2" role="tablist" aria-label="Agrupar por">
          {(Object.keys(ROTULO_AGRUPAR) as Agrupar[]).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={agrupar === k} onClick={() => setAgrupar(k)} className={`btn btn-sm ${agrupar === k ? 'btn-primario' : 'btn-secundario'}`}>
              {ROTULO_AGRUPAR[k]}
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
          <h3 className="secao-titulo p-3 pb-0">Adquiridos em {ano}</h3>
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
          <h3 className="secao-titulo p-3 pb-0">Baixados em {ano}</h3>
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
function imprimirInventario(titulo: string, empresa: string, abas: { nome: string; cabecalho: string[]; linhas: (string | number | undefined)[][] }[]) {
  const cel = (x: string | number | undefined) => (typeof x === 'number' ? `<td class="n">${esc(brl(x))}</td>` : `<td>${esc(String(x ?? ''))}</td>`);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
body{font:12px system-ui,sans-serif;color:#0f172a;margin:16mm}h1{font-size:18px;margin:0}h2{font-size:14px;margin:16px 0 6px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e2e8f0;padding:3px 6px;text-align:left}.n{text-align:right;white-space:nowrap}
.meta{color:#475569}@page{size:A4;margin:12mm}tr{break-inside:avoid}</style></head><body>
<div class="meta">${esc(empresa)}</div><h1>${esc(titulo)}</h1><div class="meta">Emitido em ${esc(formatDate(new Date().toISOString()))}</div>
${abas.map((a) => `<h2>${esc(a.nome)}</h2>${a.linhas.length ? `<table><thead><tr>${a.cabecalho.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${a.linhas.map((l) => `<tr>${l.map(cel).join('')}</tr>`).join('')}</tbody></table>` : '<p class="meta">Nada no período.</p>'}`).join('')}
</body></html>`;
  const janela = window.open('', '_blank');
  if (!janela) return;
  janela.opener = null;
  janela.document.write(html);
  janela.document.close();
  janela.focus();
  janela.print();
}
