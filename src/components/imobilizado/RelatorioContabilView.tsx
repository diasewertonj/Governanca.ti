/**
 * 09/12 · Relatório contábil (Compras e o dono da conta): equipamentos de T.I. + Imobilizado no período.
 * (a) resumo por grupo contábil, (b) movimento (entradas e baixas), (c) pendências. Excel (uma aba por bloco) e PDF com o logo.
 */
import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useAtivosContabeis, useImobilizado } from '../../hooks/useImobilizado.ts';
import { bensDeTi, bensDoImobilizado, periodoDoMes, relatorioContabil, type ResumoGrupo } from '../../utils/imobilizado.ts';
import { baixarExcel, brl, paraExcelAbas } from '../../utils/financeiro.ts';
import { formatDate, isoLocal } from '../../utils/formatters.ts';
import { CabecalhoTela, Carregando } from '../ui/Tela.tsx';
import { Numero } from '../gestao/pecas.tsx';

type Celula = string | number | undefined;
type Bloco = { nome: string; cabecalho: string[]; linhas: Celula[][]; dinheiro: number[] };

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] as string);

/** PDF pelo diálogo de impressão do navegador, com o logo e o nome da empresa */
function imprimir(titulo: string, empresa: string, logo: string | undefined, periodo: string, blocos: Bloco[]) {
  const cel = (x: Celula, dinheiro: boolean) =>
    typeof x === 'number' ? `<td class="n">${esc(dinheiro ? brl(x) : String(x))}</td>` : `<td>${esc(String(x ?? ''))}</td>`;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
body{font:11px system-ui,sans-serif;color:#0f172a;margin:14mm}h1{font-size:18px;margin:0}h2{font-size:13px;margin:16px 0 6px}
.topo{display:flex;align-items:center;gap:12px;margin-bottom:8px}.topo img{max-height:40px;max-width:160px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e2e8f0;padding:3px 5px;text-align:left}.n{text-align:right;white-space:nowrap}
.meta{color:#475569}@page{size:A4 landscape;margin:10mm}tr{break-inside:avoid}tr.total td{font-weight:700;border-top:1px solid #94a3b8}</style></head><body>
<div class="topo">${logo ? `<img src="${esc(logo)}" alt="">` : ''}<div><div class="meta">${esc(empresa)}</div><h1>${esc(titulo)}</h1>
<div class="meta">${esc(periodo)} · emitido em ${esc(formatDate(new Date().toISOString()))}</div></div></div>
${blocos
  .map(
    (b) =>
      `<h2>${esc(b.nome)}</h2>${
        b.linhas.length
          ? `<table><thead><tr>${b.cabecalho.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.linhas
              .map((l) => `<tr${l[0] === 'Total' ? ' class="total"' : ''}>${l.map((x, i) => cel(x, b.dinheiro.includes(i))).join('')}</tr>`)
              .join('')}</tbody></table>`
          : '<p class="meta">Nada no período.</p>'
      }`
  )
  .join('')}
</body></html>`;
  const janela = window.open('', '_blank');
  if (!janela) return;
  janela.opener = null;
  janela.document.write(html);
  janela.document.close();
  janela.focus();
  // Espera o logo carregar antes de abrir a impressão
  window.setTimeout(() => janela.print(), logo ? 600 : 0);
}

const mesAtual = () => isoLocal(new Date()).slice(0, 7);

export const RelatorioContabilView: React.FC = () => {
  const { settings } = useApp();
  const { ativos, erro: erroTi } = useAtivosContabeis();
  const { itens, erro: erroImb } = useImobilizado();
  const [modo, setModo] = useState<'mes' | 'intervalo'>('mes');
  const [mes, setMes] = useState(mesAtual);
  const [inicio, setInicio] = useState(() => `${mesAtual().slice(0, 4)}-01-01`);
  const [fim, setFim] = useState(() => isoLocal(new Date()).slice(0, 10));

  const periodo = modo === 'mes' ? periodoDoMes(mes || mesAtual()) : { inicio: inicio <= fim ? inicio : fim, fim: inicio <= fim ? fim : inicio };
  const textoPeriodo = modo === 'mes' ? `Mês ${(mes || mesAtual()).split('-').reverse().join('/')}` : `De ${formatDate(periodo.inicio)} a ${formatDate(periodo.fim)}`;

  const r = useMemo(() => {
    if (!ativos || !itens) return null;
    return relatorioContabil([...bensDeTi(ativos, settings.vidaUtil), ...bensDoImobilizado(itens)], periodo.inicio, periodo.fim);
  }, [ativos, itens, settings.vidaUtil, periodo.inicio, periodo.fim]);

  const blocos = (): Bloco[] => {
    if (!r) return [];
    const linhaResumo = (g: ResumoGrupo): Celula[] => [g.grupo, g.quantidade, g.valorCompra, g.depreciacaoPeriodo, g.acumulada, g.valorContabil];
    return [
      {
        nome: 'Resumo por grupo contábil',
        cabecalho: ['Grupo', 'Quantidade no fim do período', 'Valor de compra (bens no fim)', 'Depreciação do período (inclui baixados no período)', 'Depreciação acumulada (bens no fim)', 'Valor contábil'],
        linhas: [...r.resumo.map(linhaResumo), linhaResumo(r.total)],
        dinheiro: [2, 3, 4, 5],
      },
      {
        nome: 'Movimento',
        cabecalho: ['Tipo', 'Data', 'Tag', 'Descrição', 'Grupo', 'Valor de compra', 'Motivo / destino', 'Valor contábil na baixa', 'Venda', 'Ganho / perda'],
        linhas: r.movimento.map((m) => [m.tipo, formatDate(m.data), m.tag, m.descricao, m.grupo, m.valor, m.motivo, m.valorContabil, m.venda, m.ganhoPerda]),
        dinheiro: [5, 7, 8, 9],
      },
      {
        nome: 'Pendências',
        cabecalho: ['Tag', 'Descrição', 'Grupo', 'O que falta'],
        linhas: r.pendencias.map((p) => [p.tag, p.descricao, p.grupo, p.falta]),
        dinheiro: [],
      },
    ];
  };

  const nomeArquivo = `relatorio-contabil-${periodo.inicio}-a-${periodo.fim}`;
  const excel = () => baixarExcel(`${nomeArquivo}.xls`, paraExcelAbas(blocos().map((b) => ({ nome: b.nome.slice(0, 31), cabecalho: b.cabecalho, linhas: b.linhas }))));
  const pdf = () => imprimir('Relatório contábil do patrimônio', settings.nomeFantasia || settings.razaoSocial || '', settings.logoUrl, textoPeriodo, blocos());

  const entradas = r?.movimento.filter((m) => m.tipo === 'Entrada') || [];
  const baixas = r?.movimento.filter((m) => m.tipo === 'Baixa') || [];
  const erro = erroTi || erroImb;

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Relatório contábil"
        subtitulo="Equipamentos de T.I. e imobilizado: valor, depreciação do período, entradas, baixas e pendências, para a contabilidade"
        acoes={
          <>
            <button type="button" onClick={excel} className="btn btn-secundario" disabled={!r}><FileSpreadsheet /> Excel</button>
            <button type="button" onClick={pdf} className="btn btn-secundario" disabled={!r}><FileText /> PDF</button>
          </>
        }
        filtros={
          <>
            <div className="abas" role="radiogroup" aria-label="Período">
              <button type="button" role="radio" aria-checked={modo === 'mes'} onClick={() => setModo('mes')} className="aba">Um mês</button>
              <button type="button" role="radio" aria-checked={modo === 'intervalo'} onClick={() => setModo('intervalo')} className="aba">Intervalo</button>
            </div>
            {modo === 'mes' ? (
              <input type="month" aria-label="Mês" value={mes} onChange={(e) => setMes(e.target.value)} className="campo campo-sm w-auto" />
            ) : (
              <>
                <input type="date" aria-label="De" value={inicio} onChange={(e) => setInicio(e.target.value)} className="campo campo-sm w-auto" />
                <span className="texto-aux">até</span>
                <input type="date" aria-label="Até" value={fim} onChange={(e) => setFim(e.target.value)} className="campo campo-sm w-auto" />
              </>
            )}
          </>
        }
      />
      {erro && <p role="alert" className="selo-problema rounded-lg border p-3 text-sm">{erro}</p>}

      {!r ? (
        <Carregando />
      ) : (
        <>
          <div className="grade-numeros">
            <Numero rotulo="Valor contábil no fim" valor={brl(r.total.valorContabil)} detalhe={`${r.total.quantidade} bens · compra ${brl(r.total.valorCompra)}`} />
            <Numero rotulo="Depreciação do período" valor={brl(r.total.depreciacaoPeriodo)} detalhe={r.total.depreciacaoBaixadosPeriodo > 0 ? `${textoPeriodo} · inclui ${brl(r.total.depreciacaoBaixadosPeriodo)} de bens baixados no período` : textoPeriodo} />
            <Numero rotulo="Entradas e baixas" valor={`${entradas.length} / ${baixas.length}`} detalhe={`entradas ${brl(entradas.reduce((s, m) => s + m.valor, 0))}`} />
            <Numero rotulo="Pendências" valor={String(r.pendencias.length)} tom={r.pendencias.length ? 'atencao' : undefined} detalhe="sem nota fiscal ou sem data" />
          </div>

          <section className="cartao-tabela overflow-x-auto">
            <h3 className="secao-titulo p-3 pb-0">Resumo por grupo contábil</h3>
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Grupo</th>
                  <th className="num">Quantidade no fim</th>
                  <th className="num">Valor de compra (no fim)</th>
                  <th className="num">Depreciação do período</th>
                  <th className="num">Acumulada (no fim)</th>
                  <th className="num">Valor contábil</th>
                </tr>
              </thead>
              <tbody>
                {[...r.resumo, r.total].map((g) => (
                  <tr key={g.grupo} className={g === r.total ? 'font-semibold' : ''}>
                    <td data-label="Grupo">{g.grupo}</td>
                    <td data-label="Quantidade no fim" className="num">{g.quantidade}</td>
                    <td data-label="Valor de compra (no fim)" className="num">{brl(g.valorCompra)}</td>
                    <td data-label="Depreciação do período" className="num">{brl(g.depreciacaoPeriodo)}</td>
                    <td data-label="Acumulada (no fim)" className="num">{brl(g.acumulada)}</td>
                    <td data-label="Valor contábil" className="num">{brl(g.valorContabil)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {r.total.depreciacaoBaixadosPeriodo > 0 && (
              <p className="ajuda p-3 pt-0">
                A depreciação do período inclui {brl(r.total.depreciacaoBaixadosPeriodo)} de bens baixados no período, que já saíram do saldo: quantidade,
                valor de compra, acumulada e valor contábil são dos bens no fim do período (compra − acumulada = valor contábil).
              </p>
            )}
          </section>

          <section className="cartao-tabela overflow-x-auto">
            <h3 className="secao-titulo p-3 pb-0">Movimento</h3>
            {r.movimento.length === 0 ? (
              <p className="texto-aux p-3">Nenhuma entrada ou baixa no período.</p>
            ) : (
              <table className="tabela tabela-cartoes">
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th>Data</th>
                    <th>Bem</th>
                    <th className="num">Valor de compra</th>
                    <th>Motivo / destino</th>
                    <th className="num">Contábil na baixa</th>
                    <th className="num">Venda</th>
                    <th className="num">Ganho / perda</th>
                  </tr>
                </thead>
                <tbody>
                  {r.movimento.map((m) => (
                    <tr key={`${m.tipo}-${m.origem}-${m.id}`}>
                      <td data-label="Tipo"><span className={`selo ${m.tipo === 'Entrada' ? 'selo-ok' : 'selo-neutro'}`}>{m.tipo}</span></td>
                      <td data-label="Data" className="num">{formatDate(m.data)}</td>
                      <td data-label="Bem"><span className="font-mono">{m.tag}</span> <span className="text-slate-600">{m.descricao}</span><span className="texto-aux block">{m.grupo}</span></td>
                      <td data-label="Valor de compra" className="num">{m.valor ? brl(m.valor) : 'sem valor'}</td>
                      <td data-label="Motivo / destino">{m.motivo || ''}</td>
                      <td data-label="Contábil na baixa" className="num">{m.valorContabil != null ? brl(m.valorContabil) : ''}</td>
                      <td data-label="Venda" className="num">{m.venda != null ? brl(m.venda) : ''}</td>
                      <td data-label="Ganho / perda" className={`num ${m.ganhoPerda != null && m.ganhoPerda < 0 ? 'text-red-700' : ''}`}>{m.ganhoPerda != null ? brl(m.ganhoPerda) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="cartao-tabela overflow-x-auto">
            <h3 className="secao-titulo p-3 pb-0">Pendências</h3>
            {r.pendencias.length === 0 ? (
              <p className="texto-aux p-3">Nenhuma pendência: todos os bens têm nota fiscal e data da compra.</p>
            ) : (
              <table className="tabela tabela-cartoes">
                <thead>
                  <tr>
                    <th>Bem</th>
                    <th>Grupo</th>
                    <th>O que falta</th>
                  </tr>
                </thead>
                <tbody>
                  {r.pendencias.map((p) => (
                    <tr key={`${p.origem}-${p.id}`}>
                      <td data-label="Bem"><span className="font-mono">{p.tag}</span> <span className="text-slate-600">{p.descricao}</span></td>
                      <td data-label="Grupo">{p.grupo}</td>
                      <td data-label="O que falta"><span className="selo selo-atencao">{p.falta}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <p className="ajuda">Depreciação linear mensal pela vida útil de cada bem (T.I.: tabela da Receita; imobilizado: a vida útil do item). Bens sem valor de compra entram na quantidade, fora do valor. 'Sem nota fiscal' = sem valor ou sem o número da nota.</p>
        </>
      )}
    </div>
  );
};
