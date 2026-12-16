/**
 * 07/12 · Relatório de chamados (mix A + B): filtros numa linha (período, empresa, técnico),
 * números do período no topo e a tabela cruzada (empresa, técnico ou categoria) — cada linha
 * abre a quebra seguinte e cada número abre a lista dos chamados. Soma todas as empresas em
 * que o login é da T.I.; exporta para Excel.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileSpreadsheet, ListChecks } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { relatorioChamadosDb } from '../../services/relatorioChamadosDb.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { baixarExcel, paraExcelAbas } from '../../utils/financeiro.ts';
import { formatDate } from '../../utils/formatters.ts';
import { ROTULO_ESCOPO_CHAMADOS, prazosEfetivos } from '../../utils/sla.ts';
import {
  ESCOPO_RELATORIO_CHAMADOS,
  QUEBRA,
  ROTULO_AGRUPAR,
  ROTULO_PERIODO,
  SEM_TECNICO,
  agrupar,
  chaveDe,
  datasDoPeriodo,
  resumir,
  tempoCurto,
  type AgruparPor,
  type ChamadoRelatorio,
  type LinhaRelatorio,
  type Periodo,
  type Resumo,
} from '../../utils/relatorioChamados.ts';
import { LinkFicha, Numero, pct } from '../gestao/pecas.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CabecalhoTela, Carregando, Vazio } from '../ui/Tela.tsx';

const ROTULO_STATUS: Record<string, string> = {
  aberto: 'Aberto',
  em_andamento: 'Em andamento',
  aguardando_terceiro: 'Aguardando',
  resolvido: 'Resolvido',
  cancelado: 'Cancelado',
};

const fmtNota = (n?: number) => (n === undefined ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

export const RelatorioChamadosView: React.FC = () => {
  const { tickets, settings, isSupabaseConnected, employees, empresas } = useApp();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [datas, setDatas] = useState(() => datasDoPeriodo('mes'));
  const [empresa, setEmpresa] = useState('');
  const [tecnico, setTecnico] = useState('');
  const [por, setPor] = useState<AgruparPor>('empresa');
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  const [lista, setLista] = useState<{ titulo: string; chamados: ChamadoRelatorio[] } | null>(null);
  const atual = empresas.find((e) => e.atual);

  const mudarPeriodo = (p: Periodo) => {
    setPeriodo(p);
    if (p !== 'personalizado') setDatas(datasDoPeriodo(p));
  };

  // Banco: todas as empresas em que sou da T.I. (relido a cada período); demonstração: os
  // chamados da empresa na tela
  const chave = `${datas.inicio}|${datas.fim}`;
  const valido = !!datas.inicio && !!datas.fim && datas.inicio <= datas.fim;
  const [remoto, setRemoto] = useState<{ chave: string; dados: ChamadoRelatorio[]; erro: string } | null>(null);
  useEffect(() => {
    if (!isSupabaseConnected || !valido) return;
    let vivo = true;
    const [inicio, fim] = chave.split('|');
    relatorioChamadosDb(inicio, fim).then(
      (l) => vivo && setRemoto({ chave, dados: l, erro: '' }),
      (e: unknown) => vivo && setRemoto({ chave, dados: [], erro: mensagemDeErro(e) })
    );
    return () => {
      vivo = false;
    };
  }, [chave, valido, isSupabaseConnected]);

  const demo = useMemo<ChamadoRelatorio[] | null>(() => {
    if (isSupabaseConnected) return null;
    const prazos = prazosEfetivos(settings.sla);
    const emailDe = new Map(employees.map((e) => [e.id, e.email?.toLowerCase()]));
    return tickets
      .filter((t) => t.dataCriacao.slice(0, 10) >= datas.inicio && t.dataCriacao.slice(0, 10) <= datas.fim)
      .map((t) => ({
        id: t.id,
        codigo: t.codigo,
        titulo: t.titulo,
        empresaId: atual?.id || 'demo',
        empresaNome: atual?.nome || settings.nomeFantasia || 'Empresa',
        tipo: t.tipo,
        categoria: t.categoria,
        prioridade: t.prioridade,
        status: t.status,
        dataCriacao: t.dataCriacao,
        primeiraRespostaEm: t.primeiraRespostaEm,
        resolvidoEm: t.resolucao?.resolvidoEm || t.dataResolucao,
        tecnicoNome: t.tecnicoResponsavelNome,
        tecnicoEmail: t.tecnicoResponsavelId ? emailDe.get(t.tecnicoResponsavelId) : undefined,
        avaliacao: t.avaliacao?.nota,
        reaberturas: t.reaberturas || 0,
        prazos,
        eventos: [],
      }));
  }, [isSupabaseConnected, tickets, settings.sla, settings.nomeFantasia, employees, atual?.id, atual?.nome, datas.inicio, datas.fim]);

  const dados = isSupabaseConnected ? (remoto?.chave === chave ? remoto.dados : valido ? null : []) : demo;
  const erro = isSupabaseConnected && remoto?.chave === chave ? remoto.erro : '';
  // Opções dos filtros (do que veio do banco)
  const opcoesEmpresa = useMemo(() => agrupar(dados || [], 'empresa').map((l) => ({ chave: l.chave, rotulo: l.rotulo })).sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')), [dados]);
  const opcoesTecnico = useMemo(() => agrupar(dados || [], 'tecnico').map((l) => ({ chave: l.chave, rotulo: l.rotulo })), [dados]);

  const filtrados = useMemo(
    () => (dados || []).filter((c) => (!empresa || c.empresaId === empresa) && (tecnico === '' || chaveDe(c, 'tecnico').chave === (tecnico === '__sem' ? '' : tecnico))),
    [dados, empresa, tecnico]
  );
  const total = useMemo(() => resumir(filtrados), [filtrados]);
  const linhas = useMemo(() => agrupar(filtrados, por), [filtrados, por]);

  const alternar = (chave: string) =>
    setAbertas((s) => {
      const n = new Set(s);
      if (n.has(chave)) n.delete(chave);
      else n.add(chave);
      return n;
    });

  const abrir = (titulo: string, chamados: ChamadoRelatorio[]) => chamados.length && setLista({ titulo, chamados });

  const exportar = () => {
    const cab = [ROTULO_AGRUPAR[por], 'Abertos no período', 'Resolvidos', 'Em aberto', 'No prazo', '1ª resposta (útil)', 'Resolução (útil)', 'Nota'];
    const linhaX = (rotulo: string, r: Resumo) => [rotulo, r.total, r.resolvidos, r.emAberto, pct(r.pctNoPrazo), tempoCurto(r.primeiraRespostaMin), tempoCurto(r.resolucaoMin), fmtNota(r.nota)];
    baixarExcel(
      `relatorio-chamados-${datas.inicio}-a-${datas.fim}.xls`,
      paraExcelAbas([
        { nome: 'Resumo', cabecalho: cab, linhas: [...linhas.map((l) => linhaX(l.rotulo, l.resumo)), linhaX('Total', total)] },
        {
          nome: 'Chamados',
          cabecalho: ['Código', 'Título', 'Empresa', 'Técnico', 'Categoria', 'Prioridade', 'Situação', 'Aberto em', 'Resolvido em', 'Nota'],
          linhas: filtrados.map((c) => [
            c.codigo,
            c.titulo,
            c.empresaNome,
            c.tecnicoNome || SEM_TECNICO,
            c.categoria,
            c.prioridade,
            ROTULO_STATUS[c.status] || c.status,
            formatDate(c.dataCriacao),
            c.resolvidoEm ? formatDate(c.resolvidoEm) : '',
            c.avaliacao,
          ]),
        },
      ])
    );
  };

  const subtitulo = `Chamados abertos de ${formatDate(datas.inicio)} a ${formatDate(datas.fim)} · escopo: ${ROTULO_ESCOPO_CHAMADOS[ESCOPO_RELATORIO_CHAMADOS]}${opcoesEmpresa.length > 1 ? ` (${opcoesEmpresa.length} empresas)` : ''} · prazos e tempos em horário útil`;

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Relatório de chamados"
        subtitulo={subtitulo}
        acoes={
          <button type="button" onClick={exportar} disabled={!filtrados.length} className="btn btn-secundario">
            <FileSpreadsheet /> Exportar Excel
          </button>
        }
      />

      <div className="cartao flex flex-wrap items-end gap-3 p-3">
        <div>
          <label htmlFor="rc-periodo" className="rotulo">
            Período
          </label>
          <select id="rc-periodo" value={periodo} onChange={(e) => mudarPeriodo(e.target.value as Periodo)} className="campo">
            {(Object.keys(ROTULO_PERIODO) as Periodo[]).map((p) => (
              <option key={p} value={p}>
                {ROTULO_PERIODO[p]}
              </option>
            ))}
          </select>
        </div>
        {periodo === 'personalizado' && (
          <>
            <div>
              <label htmlFor="rc-de" className="rotulo">
                De
              </label>
              <input id="rc-de" type="date" value={datas.inicio} max={datas.fim} onChange={(e) => setDatas({ ...datas, inicio: e.target.value })} className="campo" />
            </div>
            <div>
              <label htmlFor="rc-ate" className="rotulo">
                Até
              </label>
              <input id="rc-ate" type="date" value={datas.fim} min={datas.inicio} onChange={(e) => setDatas({ ...datas, fim: e.target.value })} className="campo" />
            </div>
          </>
        )}
        {opcoesEmpresa.length > 1 && (
          <div>
            <label htmlFor="rc-empresa" className="rotulo">
              Empresa
            </label>
            <select id="rc-empresa" value={empresa} onChange={(e) => setEmpresa(e.target.value)} className="campo">
              <option value="">Todas as empresas</option>
              {opcoesEmpresa.map((o) => (
                <option key={o.chave} value={o.chave}>
                  {o.rotulo}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="rc-tecnico" className="rotulo">
            Técnico
          </label>
          <select id="rc-tecnico" value={tecnico} onChange={(e) => setTecnico(e.target.value)} className="campo">
            <option value="">Todos os técnicos</option>
            {opcoesTecnico.map((o) => (
              <option key={o.chave || '__sem'} value={o.chave || '__sem'}>
                {o.rotulo}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rc-por" className="rotulo">
            Agrupar por
          </label>
          <select id="rc-por" value={por} onChange={(e) => { setPor(e.target.value as AgruparPor); setAbertas(new Set()); }} className="campo">
            {(Object.keys(ROTULO_AGRUPAR) as AgruparPor[]).map((p) => (
              <option key={p} value={p}>
                {ROTULO_AGRUPAR[p]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {erro && <p className="erro">{erro}</p>}

      {!dados ? (
        <Carregando formato="painel" />
      ) : !filtrados.length ? (
        <Vazio titulo="Nenhum chamado aberto no período" icone={<ListChecks className="ico-lg" />}>
          Mude o período ou os filtros.
        </Vazio>
      ) : (
        <>
          <div className="grade-numeros">
            <Numero rotulo="Abertos no período" valor={String(total.total)} detalhe={`${total.emAberto} ainda em aberto · ver a lista`} onAbrir={() => abrir('Abertos no período', filtrados)} />
            <Numero rotulo="Resolvidos" valor={String(total.resolvidos)} detalhe={`${total.cancelados} cancelados · ${total.reabertos} reabertos`} onAbrir={() => abrir('Resolvidos', filtrados.filter((c) => c.status === 'resolvido'))} />
            <Numero
              rotulo="No prazo"
              valor={pct(total.pctNoPrazo)}
              detalhe={total.medidos ? `${total.noPrazo} de ${total.medidos} chamados de suporte` : 'sem chamado de suporte medido'}
              tom={total.pctNoPrazo !== undefined && total.pctNoPrazo < 0.7 ? 'problema' : total.pctNoPrazo !== undefined && total.pctNoPrazo < 0.85 ? 'atencao' : undefined}
            />
            <Numero rotulo="Tempo médio" valor={tempoCurto(total.resolucaoMin)} detalhe={`para resolver · 1ª resposta em ${tempoCurto(total.primeiraRespostaMin)}`} />
            <Numero rotulo="Nota média" valor={fmtNota(total.nota)} detalhe={total.avaliados ? `${total.avaliados} avaliações` : 'sem avaliação no período'} />
          </div>

          {/* No celular a tabela rola de lado (as colunas de números não somem). No computador
              não pode haver rolagem aqui: o cabeçalho fixo se perderia e cairia no meio das linhas */}
          <div className="cartao-tabela max-md:overflow-x-auto">
            <table className="tabela max-md:min-w-[44rem] max-md:[&_th]:static">
              <thead>
                <tr>
                  <th>{ROTULO_AGRUPAR[por]}</th>
                  <th className="num">Abertos</th>
                  <th className="num">Resolvidos</th>
                  <th className="num">Em aberto</th>
                  <th className="num">No prazo</th>
                  <th className="num">1ª resposta</th>
                  <th className="num">Resolução</th>
                  <th className="num">Nota</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => {
                  const aberta = abertas.has(l.chave);
                  const sub = aberta ? agrupar(l.chamados, QUEBRA[por]) : [];
                  return (
                    <React.Fragment key={l.chave || '__sem'}>
                      <LinhaTabela
                        linha={l}
                        rotulo={
                          <button type="button" onClick={() => alternar(l.chave)} aria-expanded={aberta} className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                            {aberta ? <ChevronDown className="ico-sm" aria-hidden="true" /> : <ChevronRight className="ico-sm" aria-hidden="true" />}
                            {l.rotulo}
                          </button>
                        }
                        onAbrir={abrir}
                      />
                      {sub.map((s) => (
                        <LinhaTabela
                          key={`${l.chave}-${s.chave}`}
                          linha={s}
                          rotulo={
                            <span className="block pl-6 text-slate-700" title={ROTULO_AGRUPAR[QUEBRA[por]]}>
                              {s.rotulo}
                            </span>
                          }
                          onAbrir={(t, c) => abrir(`${l.rotulo} · ${t}`, c)}
                        />
                      ))}
                    </React.Fragment>
                  );
                })}
                <LinhaTabela linha={{ chave: '__total', rotulo: 'Total', chamados: filtrados, resumo: total }} rotulo={<span className="font-semibold text-slate-900">Total</span>} onAbrir={abrir} total />
              </tbody>
            </table>
          </div>
        </>
      )}

      {lista && (
        <Janela titulo={lista.titulo} subtitulo={`${lista.chamados.length} ${lista.chamados.length === 1 ? 'chamado' : 'chamados'}`} icone={<ListChecks />} tamanho="g" onFechar={() => setLista(null)}>
          <div className="cartao-tabela">
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th className="w-[45%]">Chamado</th>
                  <th>Empresa</th>
                  <th>Técnico</th>
                  <th>Situação</th>
                  <th>Aberto em</th>
                </tr>
              </thead>
              <tbody>
                {lista.chamados.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Chamado">
                      {/* A ficha abre na empresa em uso; nas outras, troque de empresa no topo */}
                      <LinkFicha ficha={c.empresaId === (atual?.id || 'demo') ? { tipo: 'chamado', id: c.id } : undefined} className="block min-w-0 truncate">
                        <span className="num">{c.codigo}</span> · {c.titulo}
                      </LinkFicha>
                    </td>
                    <td data-label="Empresa" className="whitespace-nowrap">{c.empresaNome}</td>
                    <td data-label="Técnico" className="whitespace-nowrap">{c.tecnicoNome || <span className="texto-aux">{SEM_TECNICO}</span>}</td>
                    <td data-label="Situação" className="whitespace-nowrap">{ROTULO_STATUS[c.status] || c.status}</td>
                    <td data-label="Aberto em" className="whitespace-nowrap">
                      {formatDate(c.dataCriacao)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Janela>
      )}
    </div>
  );
};

/** Uma linha da tabela; os números de chamados abrem a lista */
const LinhaTabela: React.FC<{
  linha: LinhaRelatorio;
  rotulo: React.ReactNode;
  onAbrir: (titulo: string, chamados: ChamadoRelatorio[]) => void;
  total?: boolean;
}> = ({ linha, rotulo, onAbrir, total }) => {
  const r = linha.resumo;
  const contagem = (n: number, titulo: string, filtro: (c: ChamadoRelatorio) => boolean) =>
    n ? (
      <button type="button" onClick={() => onAbrir(`${linha.rotulo} · ${titulo}`, linha.chamados.filter(filtro))} className="link num">
        {n}
      </button>
    ) : (
      <span className="texto-aux">0</span>
    );
  return (
    <tr className={total ? 'border-t-2 border-slate-300 bg-slate-50' : ''}>
      <td>{rotulo}</td>
      <td className="num">{contagem(r.total, 'abertos no período', () => true)}</td>
      <td className="num">{contagem(r.resolvidos, 'resolvidos', (c) => c.status === 'resolvido')}</td>
      <td className="num">{contagem(r.emAberto, 'em aberto', (c) => c.status !== 'resolvido' && c.status !== 'cancelado')}</td>
      <td className={`num ${r.pctNoPrazo !== undefined && r.pctNoPrazo < 0.7 ? 'font-semibold text-red-700' : ''}`}>{pct(r.pctNoPrazo)}</td>
      <td className="num">{tempoCurto(r.primeiraRespostaMin)}</td>
      <td className="num">{tempoCurto(r.resolucaoMin)}</td>
      <td className="num">{fmtNota(r.nota)}</td>
    </tr>
  );
};
