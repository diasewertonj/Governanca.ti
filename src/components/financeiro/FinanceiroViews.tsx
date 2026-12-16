/**
 * Gastos e notas fiscais: a lista única de gastos (contratos, licenças, pedidos
 * e avulsos) com a nota fiscal de cada um. Abre de dentro da Visão financeira
 * (admin e Compras). Tudo calculado a partir da fonte única (utils/financeiro.ts).
 */
import React, { useEffect, useState } from 'react';
import { contratosResumo, licencasResumo, type ContratoResumo } from '../../services/financeiroDb.ts';
import { Download, Printer } from 'lucide-react';
import { Busca, CabecalhoTela } from '../ui/Tela.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { Fatura } from '../../types/index.ts';
import { nomeContrato } from '../../utils/contratos.ts';
import { ROTULO_SITUACAO_GASTO, situacaoDoGasto, type SituacaoGasto } from '../../utils/custosTi.ts';
import { baixarCsv, buscaGasto, brl, paraCsv, valorEfetivo } from '../../utils/financeiro.ts';
import { FaturasSecao } from './FaturasSecao.tsx';
import { AvisoFeedback, useFeedbackExportacao } from '../gestao/pecas.tsx';
import { imprimirTabela } from '../../utils/imprimirTabela.ts';

/** Abre a ficha do contrato a partir de outras telas */
const ContratoFichaLazy = React.lazy(() => import('../fornecedores/ContratoFicha.tsx').then((m) => ({ default: m.ContratoFicha })));
export const ContratoPorId: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { contratos } = useApp();
  const contrato = contratos.find((c) => c.id === id);
  if (!contrato) return null;
  return (
    <React.Suspense fallback={null}>
      <ContratoFichaLazy contratoId={contrato.id} onClose={onClose} />
    </React.Suspense>
  );
};

// -----------------------------------------------------------------------------
// Gastos e notas fiscais (o Nexus não controla pagamento: só gasto, nota e situação)
// -----------------------------------------------------------------------------
export const ContasView: React.FC<{ abaInicial?: 'pagar' | 'receber'; competenciaInicial?: string; abas?: React.ReactNode }> = ({
  competenciaInicial,
  abas,
}) => <ContasPagarView competenciaInicial={competenciaInicial} abas={abas} />;

export const ContasPagarView: React.FC<{ competenciaInicial?: string; abas?: React.ReactNode }> = ({ competenciaInicial, abas }) => {
  const { faturas, contratos, licenses, fornecedores, currentRole, settings } = useApp();
  const [situacao, setSituacao] = useState<SituacaoGasto | 'todos'>('todos');
  const [fornecedorId, setFornecedorId] = useState('');
  // Quem chega com uma competência (link de gastos do mês) já abre nela
  const [mes, setMes] = useState(competenciaInicial || '');
  const [busca, setBusca] = useState('');
  // Decisão 1: Compras paga todas as faturas e vê só o resumo de contratos e licenças
  const [resumo, setResumo] = useState<{ contratos: ContratoResumo[]; licencas: { id: string; nome: string; fornecedorId?: string }[] }>({ contratos: [], licencas: [] });
  useEffect(() => {
    if (currentRole !== 'compras') return;
    let vivo = true;
    Promise.all([contratosResumo(), licencasResumo()]).then(([c, l]) => {
      if (vivo) setResumo({ contratos: c || [], licencas: l || [] });
    });
    return () => {
      vivo = false;
    };
  }, [currentRole]);

  const { pedidos: pedidosCompra } = useCompras();
  const { linhas: linhasDaConta } = useRecursos();
  const fornecedorDe = (f: Fatura) =>
    f.fornecedorId ||
    (f.pedidoId
      ? pedidosCompra.find((p) => p.id === f.pedidoId)?.fornecedorId
      : f.contratoId
        ? contratos.find((c) => c.id === f.contratoId)?.fornecedorId || resumo.contratos.find((c) => c.id === f.contratoId)?.fornecedorId
        : licenses.find((l) => l.id === f.licencaId)?.fornecedorId || resumo.licencas.find((l) => l.id === f.licencaId)?.fornecedorId);
  const nomeOrigem = (f: Fatura) => {
    const c = contratos.find((x) => x.id === f.contratoId);
    if (f.pedidoId) {
      const p = pedidosCompra.find((x) => x.id === f.pedidoId);
      return p ? `Pedido ${p.codigo} · ${p.titulo}` : 'Pedido de compra';
    }
    if (f.linhaId) return `Linha ${linhasDaConta.find((l) => l.id === f.linhaId)?.numero || ''}`.trim();
    if (!f.contratoId && !f.licencaId) return f.descricao || 'Gasto avulso';
    if (f.contratoId && !c) {
      const r = resumo.contratos.find((x) => x.id === f.contratoId);
      return r ? `Contrato ${fornecedores.find((x) => x.id === r.fornecedorId)?.nome || ''} (${r.tipo})` : 'Contrato';
    }
    return c ? nomeContrato(c) : licenses.find((l) => l.id === f.licencaId)?.nome || resumo.licencas.find((l) => l.id === f.licencaId)?.nome || '';
  };
  const agora = new Date();
  const lista = faturas
    .filter((f) => situacao === 'todos' || situacaoDoGasto(f, agora) === situacao)
    .filter((f) => !fornecedorId || fornecedorDe(f) === fornecedorId)
    .filter((f) => !mes || f.competencia.startsWith(mes))
    // A busca acha origem (código do pedido PC-…), fornecedor, número da nota e valor
    .filter((f) =>
      buscaGasto(
        busca,
        [nomeOrigem(f), fornecedores.find((x) => x.id === fornecedorDe(f))?.nome, f.numeroDocumento, f.descricao, f.competencia.slice(0, 7)],
        valorEfetivo(f)
      )
    )
    .sort((a, b) => b.competencia.localeCompare(a.competencia));
  const total = lista.filter((f) => f.status !== 'cancelada').reduce((s, f) => s + valorEfetivo(f), 0);
  const somaSituacao = (s: SituacaoGasto) => lista.filter((f) => situacaoDoGasto(f, agora) === s).reduce((t, f) => t + valorEfetivo(f), 0);
  const realizado = somaSituacao('realizado');
  const previsto = somaSituacao('previsto');

  const { feedback, exportarComFeedback } = useFeedbackExportacao();
  const linhasExportacao = () =>
    lista.map((f) => [
      nomeOrigem(f),
      fornecedores.find((x) => x.id === fornecedorDe(f))?.nome || '',
      f.competencia.slice(0, 7),
      valorEfetivo(f),
      ROTULO_SITUACAO_GASTO[situacaoDoGasto(f, agora)],
      f.numeroDocumento || '',
    ]);
  const exportar = () =>
    exportarComFeedback('CSV de gastos e notas fiscais', () =>
      baixarCsv(
        'gastos-e-notas-fiscais.csv',
        paraCsv(['Origem', 'Fornecedor', 'Data (competência)', 'Valor (R$)', 'Situação', 'Nota fiscal'], linhasExportacao())
      )
    );
  const imprimir = () =>
    exportarComFeedback('Impressão de gastos e notas fiscais', () =>
      imprimirTabela(
        'Gastos e notas fiscais',
        settings.nomeFantasia || settings.razaoSocial || '',
        ['Origem', 'Fornecedor', 'Competência', 'Valor', 'Situação', 'Nota fiscal'],
        linhasExportacao().map((l) => [String(l[0]), String(l[1]), String(l[2]), brl(Number(l[3])), String(l[4]), String(l[5])])
      )
    );

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Gastos e notas fiscais"
        subtitulo="Todos os gastos: contratos, licenças, pedidos de compra e gastos avulsos, com a nota fiscal de cada um · Previsto = competência ainda não terminou; Realizado = competência encerrada (sem baixa manual)"
        abas={abas}
        acoes={
          <>
            <button type="button" onClick={imprimir} className="btn btn-secundario">
              <Printer /> Imprimir
            </button>
            <button type="button" onClick={exportar} className="btn btn-secundario">
              <Download /> Exportar CSV
            </button>
          </>
        }
        filtros={
          <>
            <Busca id="contas-busca" valor={busca} onMudar={setBusca} placeholder="Buscar código do pedido, origem, fornecedor, nota fiscal ou valor..." />
            <select value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)} aria-label="Situação" className="campo campo-sm">
              <option value="todos">Todas as situações</option>
              {(Object.keys(ROTULO_SITUACAO_GASTO) as SituacaoGasto[]).map((s) => (
                <option key={s} value={s}>{ROTULO_SITUACAO_GASTO[s]}</option>
              ))}
            </select>
            <select value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} aria-label="Fornecedor" className="campo campo-sm">
              <option value="">Todos os fornecedores</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>{f.nome}</option>
              ))}
            </select>
            <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Competência" title="Competência" className="campo campo-sm" />
            <span className="ml-auto texto-aux">
              Total na lista: <span className="num font-semibold text-slate-900">{brl(total)}</span>
              {realizado + previsto > 0 && (
                <>
                  {' · '}realizado <span className="num font-semibold text-slate-900">{brl(realizado)}</span>
                  {' · '}previsto <span className="num font-semibold text-slate-900">{brl(previsto)}</span>
                </>
              )}
            </span>
          </>
        }
      />
      <AvisoFeedback feedback={feedback} />
      <FaturasSecao listaGlobal={lista} nomeOrigem={nomeOrigem} fornecedorDe={fornecedorDe} />
    </div>
  );
};
