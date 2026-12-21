/**
 * FORA DE USO desde o Lote 3 (item 2): a aba Despesas por mês saiu de
 * Relatórios, que virou hub que aponta para a fonte (Gastos e notas
 * fiscais / Visão financeira), sem recalcular. O componente fica mantido
 * (sem deletar arquivo) caso a matriz plataforma × mês volte um dia como
 * recorte da própria fonte; nenhum número daqui alimenta outra tela.
 *
 * Seção 48 · Relatórios › Despesas por mês: quanto a T.I. gastou em cada plataforma ou tipo
 * (licenças, assinaturas, serviços, nuvem…) mês a mês, no formato da planilha de despesas.
 * Lê o mesmo livro do orçamento (useGestao) pela matriz única
 * (gestaoFinanceira › matrizDespesas): gasto = realizado + previsto lançado
 * (a pagar, incluindo pedido já faturado); comprometido (pedido aprovado
 * sem nota) vai em seção própria, nunca somado ao gasto.
 */
import React, { useMemo, useState } from 'react';
import { BarChart3, FileSpreadsheet, LayoutGrid, Printer } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { CategoriaDespesa } from '../../types/index.ts';
import { ROTULO_CATEGORIA, baixarExcel, brl, paraExcelAbas } from '../../utils/financeiro.ts';
import { nomeContrato } from '../../utils/contratos.ts';
import type { FichaAberta } from '../../utils/fichas.ts';
import { useGestao } from './useGestao.ts';
import { JanelaGastos } from './JanelaGastos.tsx';
import { matrizDespesas, type Lancamento, type LinhaMatrizDespesas } from '../../utils/gestaoFinanceira.ts';
import { CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { AvisoFeedback, useFeedbackExportacao } from './pecas.tsx';
import { imprimirTabela } from '../../utils/imprimirTabela.ts';

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const ANO_ATUAL = new Date().getFullYear();

/** Cor fixa por tipo (a mesma em chips, barras e células) */
const COR_TIPO: Record<CategoriaDespesa, string> = {
  software: '#2563eb',
  ia: '#7c3aed',
  nuvem: '#0891b2',
  internet: '#10b981',
  telefonia: '#f97316',
  hardware: '#eab308',
  servicos: '#db2777',
  outros: '#94a3b8',
};

interface Linha {
  chave: string;
  nome: string;
  tipo: CategoriaDespesa;
  meses: number[];
  mesesRealizado: number[];
  mesesAPagar: number[];
  total: number;
  ficha?: FichaAberta;
  lancamentos: Lancamento[];
}

export const DespesasMesView: React.FC<{ abas?: React.ReactNode }> = ({ abas }) => {
  const { licenses, contratos, assets, abrirFicha, settings } = useApp();
  const { feedback, exportarComFeedback } = useFeedbackExportacao();
  const [ano, setAno] = useState(ANO_ATUAL);
  const [agrupar, setAgrupar] = useState<'plataforma' | 'tipo'>('plataforma');
  const [tipo, setTipo] = useState<CategoriaDespesa | ''>('');
  const g = useGestao(ano);
  const [recorte, setRecorte] = useState<{ titulo: string; lancamentos: Lancamento[] }>();
  const abrir = (l: Linha, mes?: number) =>
    setRecorte({
      titulo: mes === undefined ? `${l.nome} em ${ano}` : `${l.nome} · ${MESES[mes].toLowerCase()}/${String(ano).slice(2)}`,
      lancamentos: mes === undefined ? l.lancamentos : l.lancamentos.filter((x) => x.mes === mes),
    });

  const matriz = useMemo(() => {
    const nomeDe = (l: Lancamento) => {
      const o = l.origem || {};
      const lic = o.licenca ? licenses.find((x) => x.id === o.licenca) : undefined;
      const ct = !lic && o.contrato ? contratos.find((x) => x.id === o.contrato) : undefined;
      const at = !lic && !ct && o.ativo ? assets.find((x) => x.id === o.ativo) : undefined;
      const base =
        lic?.nome ||
        (ct && nomeContrato(ct)) ||
        at?.nome ||
        (o.pedido ? (l.situacao === 'comprometido' ? 'Pedidos aprovados sem nota' : 'Pedidos já faturados') : 'Outros lançamentos');
      return o.adicional ? `${base} (adicional${o.motivoAdicional ? `: ${o.motivoAdicional}` : ''})` : base;
    };
    return matrizDespesas(g.lancamentos, nomeDe, agrupar, (c) => ROTULO_CATEGORIA[c]);
  }, [g.lancamentos, licenses, contratos, assets, agrupar]);
  const comFicha = React.useCallback((ls: LinhaMatrizDespesas[]): Linha[] =>
    ls.map((l) => {
      const o = l.lancamentos[0]?.origem || {};
      const ficha: FichaAberta | undefined =
        agrupar === 'tipo'
          ? undefined
          : o.licenca
            ? { tipo: 'software', id: o.licenca }
            : o.contrato
              ? { tipo: 'contrato', id: o.contrato }
              : o.ativo
                ? { tipo: 'ativo', id: o.ativo }
                : undefined;
      return { ...l, ficha };
    }), [agrupar]);
  const linhas = useMemo(() => comFicha(matriz.gasto), [matriz, comFicha]);
  const linhasComprometido = useMemo(() => comFicha(matriz.comprometido), [matriz, comFicha]);

  const porTipo = useMemo(() => {
    const m = new Map<CategoriaDespesa, number>();
    for (const l of linhas) m.set(l.tipo, (m.get(l.tipo) || 0) + l.total);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [linhas]);
  const totalGeral = porTipo.reduce((s, [, v]) => s + v, 0);
  const visiveis = tipo ? linhas.filter((l) => l.tipo === tipo) : linhas;
  const comprometidoVisivel = tipo ? linhasComprometido.filter((l) => l.tipo === tipo) : linhasComprometido;
  const totMes = MESES.map((_, i) => visiveis.reduce((s, l) => s + l.meses[i], 0));
  const totVis = totMes.reduce((s, v) => s + v, 0);
  const maxCel = Math.max(...visiveis.flatMap((l) => l.meses), 1);

  const excel = () =>
    exportarComFeedback('Excel de despesas por mês', () =>
      baixarExcel(
        `despesas-ti-${ano}.xls`,
        paraExcelAbas([
          {
            nome: `Despesas ${ano}`,
            cabecalho: [agrupar === 'tipo' ? 'Tipo' : 'Plataforma', 'Tipo', ...MESES, `Total ${ano}`],
            linhas: [...visiveis.map((l) => [l.nome, ROTULO_CATEGORIA[l.tipo], ...l.meses, l.total]), ['Total geral (realizado + a pagar)', '', ...totMes, totVis]],
          },
          {
            nome: `Comprometido ${ano}`,
            cabecalho: [agrupar === 'tipo' ? 'Tipo' : 'Plataforma', 'Tipo', ...MESES, `Total ${ano}`],
            linhas: comprometidoVisivel.map((l) => [l.nome, ROTULO_CATEGORIA[l.tipo], ...l.meses, l.total]),
          },
        ])
      )
    );
  const imprimir = () =>
    exportarComFeedback('Impressão de despesas por mês', () =>
      imprimirTabela(
        `Despesas por mês ${ano}`,
        settings.nomeFantasia || settings.razaoSocial || '',
        [agrupar === 'tipo' ? 'Tipo' : 'Plataforma', 'Tipo', ...MESES, `Total ${ano}`],
        [
          ...visiveis.map((l) => [l.nome, ROTULO_CATEGORIA[l.tipo], ...l.meses.map((v) => (v ? brl(v) : '–')), brl(l.total)]),
          ['Total geral', '', ...totMes.map((v) => (v ? brl(v) : '–')), brl(totVis)],
        ]
      )
    );

  const valorCurto = (v: number) => brl(v).replace('R$', '').trim();
  const fixa: React.CSSProperties = { position: 'sticky', left: 0, background: 'var(--cor-superficie)', zIndex: 1 };

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Relatórios"
        subtitulo="Matriz principal: gasto = realizado + previsto lançado (a pagar), incluindo pedidos já faturados · comprometido (pedido aprovado sem nota) vai na seção própria abaixo, sem somar ao gasto · licença faturada no contrato conta uma vez, pelo contrato; gasto adicional da licença aparece rotulado · clique num valor para ver a descrição"
        acoes={
          <>
            <button type="button" onClick={imprimir} className="btn btn-secundario"><Printer /> Imprimir</button>
            <button type="button" onClick={excel} className="btn btn-secundario"><FileSpreadsheet /> Excel</button>
          </>
        }
        abas={abas}
        filtros={
          <>
            <select aria-label="Ano" value={ano} onChange={(e) => setAno(Number(e.target.value))} className="campo campo-sm">
              {[ANO_ATUAL, ANO_ATUAL - 1, ANO_ATUAL - 2].map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <select aria-label="Agrupar" value={agrupar} onChange={(e) => setAgrupar(e.target.value as 'plataforma' | 'tipo')} className="campo campo-sm">
              <option value="plataforma">Por plataforma</option>
              <option value="tipo">Por tipo</option>
            </select>
          </>
        }
      />

      <AvisoFeedback feedback={feedback} />
      {totalGeral === 0 ? (
        <Vazio titulo={`Nenhum gasto lançado em ${ano}`}>Quando houver gastos realizados ou previstos, a matriz mostra cada plataforma mês a mês; clique num valor para ver a descrição do que foi comprado.</Vazio>
      ) : (
        <>
          <p className="texto-aux">
            Em {ano}: realizado <span className="num font-semibold text-slate-900">{brl(matriz.totais.realizado)}</span> + previsto lançado (a pagar){' '}
            <span className="num font-semibold text-slate-900">{brl(matriz.totais.aPagar)}</span> = gasto{' '}
            <span className="num font-semibold text-slate-900">{brl(matriz.totais.gasto)}</span> · comprometido (pedido sem nota, fora do gasto){' '}
            <span className="num font-semibold text-slate-900">{brl(matriz.totais.comprometido)}</span>
          </p>
          <div className="cartao p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="secao-titulo flex items-center gap-1.5"><BarChart3 className="ico-sm" aria-hidden="true" /> Gasto por tipo em {ano} (realizado + a pagar)</h3>
              <span className="font-mono font-semibold">{brl(totalGeral)}</span>
            </div>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
              {porTipo.map(([t, v]) => <span key={t} style={{ width: `${(v / totalGeral) * 100}%`, background: COR_TIPO[t] }} />)}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setTipo('')} aria-pressed={tipo === ''} className={`btn btn-sm ${tipo === '' ? 'btn-primario' : 'btn-secundario'}`}>
                <LayoutGrid /> Todos
              </button>
              {porTipo.map(([t, v]) => (
                <button key={t} type="button" onClick={() => setTipo(tipo === t ? '' : t)} aria-pressed={tipo === t} className={`btn btn-sm ${tipo === t ? 'btn-primario' : 'btn-secundario'}`}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: COR_TIPO[t] }} />
                  {ROTULO_CATEGORIA[t]} · {brl(v)} ({Math.round((v / totalGeral) * 100)}%)
                </button>
              ))}
            </div>
          </div>

          <div className="cartao-tabela overflow-x-auto">
            <table className="tabela tabela-matriz min-w-[980px]">
              <thead>
                <tr>
                  <th style={fixa}>{agrupar === 'tipo' ? 'Tipo' : 'Plataforma'}</th>
                  {MESES.map((m, i) => (
                    <th key={m} className={`num ${ano === ANO_ATUAL && i === new Date().getMonth() ? 'text-slate-900 underline decoration-2 underline-offset-4' : ''}`}>
                      {totMes[i] ? (
                        <button type="button" className="cursor-pointer uppercase hover:underline" title={`Ver todos os gastos de ${m.toLowerCase()}/${String(ano).slice(2)}`} onClick={() => setRecorte({ titulo: `Gastos de ${m.toLowerCase()}/${String(ano).slice(2)}`, lancamentos: visiveis.flatMap((l) => l.lancamentos.filter((x) => x.mes === i)) })}>
                          {m}
                        </button>
                      ) : (
                        m
                      )}
                    </th>
                  ))}
                  <th className="num">Total {ano}</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((l) => (
                  <tr key={l.chave}>
                    <td style={fixa} className="max-w-[240px]">
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COR_TIPO[l.tipo] }} title={ROTULO_CATEGORIA[l.tipo]} />
                        {l.ficha ? (
                          <button type="button" onClick={() => abrirFicha(l.ficha!)} className="link truncate text-left">{l.nome}</button>
                        ) : (
                          <button type="button" onClick={() => abrir(l)} className="link truncate text-left">{l.nome}</button>
                        )}
                      </span>
                    </td>
                    {l.meses.map((v, i) => (
                      <td key={i} className="num" style={v ? { background: `${COR_TIPO[l.tipo]}${Math.round(20 + (v / maxCel) * 50).toString(16).padStart(2, '0')}` } : undefined}>
                        {v ? (
                          <button type="button" onClick={() => abrir(l, i)} className="w-full cursor-pointer rounded px-1 text-right transition-colors hover:bg-white/70 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600" title="Ver os gastos do mês">{valorCurto(v)}</button>
                        ) : (
                          <span className="texto-aux">–</span>
                        )}
                      </td>
                    ))}
                    <td className="num font-semibold"><button type="button" className="w-full cursor-pointer rounded px-1 text-right transition-colors hover:bg-white/70 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600" title={`Ver todos os gastos de ${l.nome} em ${ano}`} onClick={() => abrir(l)}>{brl(l.total)}</button></td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td style={fixa}>Total</td>
                  {totMes.map((v, i) => (
                    <td key={i} className="num">
                      {v ? (
                        <button type="button" className="w-full cursor-pointer rounded px-1 text-right transition-colors hover:bg-white/70 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600" title={`Ver todos os gastos de ${MESES[i].toLowerCase()}/${String(ano).slice(2)}`} onClick={() => setRecorte({ titulo: `Gastos de ${MESES[i].toLowerCase()}/${String(ano).slice(2)}`, lancamentos: visiveis.flatMap((l) => l.lancamentos.filter((x) => x.mes === i)) })}>
                          {valorCurto(v)}
                        </button>
                      ) : (
                        <span className="texto-aux">–</span>
                      )}
                    </td>
                  ))}
                  <td className="num">{brl(totVis)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
      {comprometidoVisivel.length > 0 && (
        <div className="cartao-tabela overflow-x-auto">
          <h3 className="secao-titulo p-3 pb-0">Comprometido em {ano} · pedidos aprovados sem nota (fora do gasto acima)</h3>
          <table className="tabela tabela-matriz min-w-[980px]">
            <thead>
              <tr>
                <th style={fixa}>{agrupar === 'tipo' ? 'Tipo' : 'Plataforma'}</th>
                {MESES.map((m) => (
                  <th key={m} className="num">{m}</th>
                ))}
                <th className="num">Total {ano}</th>
              </tr>
            </thead>
            <tbody>
              {comprometidoVisivel.map((l) => (
                <tr key={l.chave}>
                  <td style={fixa} className="max-w-[240px]">
                    <button type="button" onClick={() => abrir(l)} className="link truncate text-left">{l.nome}</button>
                  </td>
                  {l.meses.map((v, i) => (
                    <td key={i} className="num">
                      {v ? (
                        <button type="button" onClick={() => abrir(l, i)} className="w-full cursor-pointer rounded px-1 text-right hover:underline" title="Ver os pedidos comprometidos do mês">{valorCurto(v)}</button>
                      ) : (
                        <span className="texto-aux">–</span>
                      )}
                    </td>
                  ))}
                  <td className="num font-semibold">{brl(l.total)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td style={fixa}>Total comprometido</td>
                {MESES.map((m, i) => (
                  <td key={m} className="num">{comprometidoVisivel.reduce((s2, l) => s2 + l.meses[i], 0) ? valorCurto(comprometidoVisivel.reduce((s2, l) => s2 + l.meses[i], 0)) : '–'}</td>
                ))}
                <td className="num">{brl(matriz.totais.comprometido)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {recorte && <JanelaGastos titulo={recorte.titulo} lancamentos={recorte.lancamentos} ano={ano} onFechar={() => setRecorte(undefined)} />}
    </div>
  );
};
