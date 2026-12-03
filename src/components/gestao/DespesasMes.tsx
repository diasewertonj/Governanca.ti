/**
 * Seção 48 · Relatórios › Despesas por mês: quanto a T.I. gastou em cada plataforma ou tipo
 * (licenças, assinaturas, serviços, nuvem…) mês a mês, no formato da planilha de despesas.
 * Lê o mesmo livro do orçamento (useGestao): realizado + a pagar, sem o comprometido.
 */
import React, { useMemo, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { CategoriaDespesa } from '../../types/index.ts';
import { ROTULO_CATEGORIA, baixarExcel, brl, paraExcelAbas } from '../../utils/financeiro.ts';
import { nomeContrato } from '../../utils/contratos.ts';
import type { FichaAberta } from '../../utils/fichas.ts';
import { useGestao } from './useGestao.ts';
import { CabecalhoTela, Vazio } from '../ui/Tela.tsx';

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
  total: number;
  ficha?: FichaAberta;
}

export const DespesasMesView: React.FC<{ abas?: React.ReactNode }> = ({ abas }) => {
  const { licenses, contratos, assets, abrirFicha } = useApp();
  const [ano, setAno] = useState(ANO_ATUAL);
  const [agrupar, setAgrupar] = useState<'plataforma' | 'tipo'>('plataforma');
  const [tipo, setTipo] = useState<CategoriaDespesa | ''>('');
  const g = useGestao(ano);

  const linhas = useMemo(() => {
    const mapa = new Map<string, Linha>();
    for (const l of g.lancamentos) {
      if (l.situacao === 'comprometido') continue;
      const o = l.origem || {};
      const lic = o.licenca ? licenses.find((x) => x.id === o.licenca) : undefined;
      const ct = !lic && o.contrato ? contratos.find((x) => x.id === o.contrato) : undefined;
      const at = !lic && !ct && o.ativo ? assets.find((x) => x.id === o.ativo) : undefined;
      const nome = lic?.nome || (ct && nomeContrato(ct)) || at?.nome || (o.pedido ? 'Pedidos de compra' : 'Outros lançamentos');
      const ficha: FichaAberta | undefined = lic ? { tipo: 'software', id: lic.id } : ct ? { tipo: 'contrato', id: ct.id } : at ? { tipo: 'ativo', id: at.id } : undefined;
      const chave = agrupar === 'tipo' ? l.categoria : `${l.categoria}|${nome}`;
      const lin = mapa.get(chave) || { chave, nome: agrupar === 'tipo' ? ROTULO_CATEGORIA[l.categoria] : nome, tipo: l.categoria, meses: Array(12).fill(0), total: 0, ficha: agrupar === 'tipo' ? undefined : ficha };
      lin.meses[l.mes] += l.valor;
      lin.total += l.valor;
      mapa.set(chave, lin);
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total);
  }, [g.lancamentos, licenses, contratos, assets, agrupar]);

  const porTipo = useMemo(() => {
    const m = new Map<CategoriaDespesa, number>();
    for (const l of linhas) m.set(l.tipo, (m.get(l.tipo) || 0) + l.total);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [linhas]);
  const totalGeral = porTipo.reduce((s, [, v]) => s + v, 0);
  const visiveis = tipo ? linhas.filter((l) => l.tipo === tipo) : linhas;
  const totMes = MESES.map((_, i) => visiveis.reduce((s, l) => s + l.meses[i], 0));
  const totVis = totMes.reduce((s, v) => s + v, 0);
  const maxCel = Math.max(...visiveis.flatMap((l) => l.meses), 1);

  const excel = () =>
    baixarExcel(
      `despesas-ti-${ano}.xls`,
      paraExcelAbas([
        {
          nome: `Despesas ${ano}`,
          cabecalho: [agrupar === 'tipo' ? 'Tipo' : 'Plataforma', 'Tipo', ...MESES, `Total ${ano}`],
          linhas: [...visiveis.map((l) => [l.nome, ROTULO_CATEGORIA[l.tipo], ...l.meses, l.total]), ['Total geral', '', ...totMes, totVis]],
        },
      ])
    );

  return (
    <div className="space-y-3">
      {abas}
      <CabecalhoTela
        titulo={`Despesas por mês em ${ano}`}
        subtitulo="Quanto a T.I. gastou em cada plataforma e tipo, mês a mês · realizado e a pagar, sem pedidos ainda sem nota"
        acoes={<button type="button" onClick={excel} className="btn btn-secundario"><FileSpreadsheet /> Excel</button>}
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

      {totalGeral === 0 ? (
        <Vazio titulo={`Nenhum gasto lançado em ${ano}`} />
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
              {porTipo.map(([t, v]) => <span key={t} style={{ width: `${(v / totalGeral) * 100}%`, background: COR_TIPO[t] }} className="border-r-2 border-white last:border-0 dark:border-slate-900" />)}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setTipo('')} className={`rounded-full border px-3 py-1 text-sm ${tipo === '' ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-200 hover:border-slate-400 dark:border-slate-700'}`}>
                Todos · {brl(totalGeral)}
              </button>
              {porTipo.map(([t, v]) => (
                <button key={t} type="button" onClick={() => setTipo(tipo === t ? '' : t)} className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${tipo === t ? 'border-slate-900 bg-slate-50 font-semibold dark:border-white dark:bg-slate-800' : 'border-slate-200 hover:border-slate-400 dark:border-slate-700'}`}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: COR_TIPO[t] }} />
                  {ROTULO_CATEGORIA[t]} · {brl(v)} <span className="texto-aux">{Math.round((v / totalGeral) * 100)}%</span>
                </button>
              ))}
            </div>
          </div>

          <div className="cartao overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60">
                  <th className="sticky left-0 bg-slate-50 px-3 py-2 text-left dark:bg-slate-800">{agrupar === 'tipo' ? 'Tipo' : 'Plataforma'}</th>
                  {MESES.map((m) => <th key={m} className="px-2 py-2 text-right font-medium text-slate-500">{m}</th>)}
                  <th className="px-3 py-2 text-right">Total {ano}</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((l) => (
                  <tr key={l.chave} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="sticky left-0 max-w-[220px] bg-white px-3 py-1.5 dark:bg-slate-900">
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COR_TIPO[l.tipo] }} title={ROTULO_CATEGORIA[l.tipo]} />
                        {l.ficha ? (
                          <button type="button" onClick={() => abrirFicha(l.ficha!)} className="link truncate text-left">{l.nome}</button>
                        ) : (
                          <span className="truncate">{l.nome}</span>
                        )}
                      </span>
                    </td>
                    {l.meses.map((v, i) => (
                      <td key={i} className="num px-2 py-1.5 text-right" style={v ? { background: `${COR_TIPO[l.tipo]}${Math.round(12 + (v / maxCel) * 40).toString(16).padStart(2, '0')}` } : undefined}>
                        {v ? brl(v).replace('R$', '').trim() : <span className="text-slate-300">–</span>}
                      </td>
                    ))}
                    <td className="num px-3 py-1.5 text-right font-semibold">{brl(l.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold dark:border-slate-600 dark:bg-slate-800/60">
                  <td className="sticky left-0 bg-slate-50 px-3 py-2 dark:bg-slate-800">Total</td>
                  {totMes.map((v, i) => <td key={i} className="num px-2 py-2 text-right">{v ? brl(v).replace('R$', '').trim() : '–'}</td>)}
                  <td className="num px-3 py-2 text-right">{brl(totVis)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
