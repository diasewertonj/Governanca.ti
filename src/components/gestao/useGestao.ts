/**
 * Seção 17 · Dados da Gestão de T.I. num lugar só: premissas, recorrente de hoje,
 * livro do ano (comprometido · a pagar · realizado), orçamento de gestão e o
 * fechamento estimado único (com trocas). Todas as telas (Saúde financeira,
 * Orçamento, Projeção, Relatórios) leem daqui — nenhum número é somado à parte.
 * Sem motor de projeção invisível: a simulação do ano seguinte é a da tela
 * (utils/custosTi), que delega para utils/gestaoFinanceira.
 */
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import { recorrenteResumo, type RecorrenteResumo } from '../../services/financeiroDb.ts';
import type { CategoriaDespesa, Orcamento, PedidoCompra } from '../../types/index.ts';
import { ehColaboradorDaEmpresa } from '../../types/index.ts';
import { CATEGORIA_DO_TIPO, despesasRecorrentes, type LinhaDespesa } from '../../utils/financeiro.ts';
import { alertasOrcamento, comprometidoNoOrcamento, valorDoPedido, type AlertaOrcamento, type LinhaOrcamento } from '../../utils/compras.ts';
import {
  type ComponenteFechamento,
  type ItemRecorrente,
  LIMITE_CAPITALIZACAO_PADRAO,
  fechamentoEstimado,
  gastoAnoPorPessoa,
  lancamentosDoLivro,
  orcamentoDeGestao,
  orcamentoPorMes,
  pctDoOrcamento,
  anuaisSemFatura,
  recorrentesDoResumo,
  recorrentesParaProjecao,
  recorrenteRestante,
  reposicoesNoPeriodo,
  usadoDoOrcamento,
  type Premissas,
} from '../../utils/gestaoFinanceira.ts';

/** Mês de competência do pedido para o livro (aprovação; sem ela, criação) */
const competenciaDoPedido = (p: PedidoCompra) => p.aprovadoEm || p.dataCompra || p.criadoEm;

/** Departamento de um texto de área antigo, pelo mapa das premissas (decisão 7) */
const depDoTexto = (mapa: Record<string, string> | undefined, texto?: string) => (texto && mapa ? mapa[texto.trim().toLowerCase()] : undefined);

/** Área do orçamento: departamento (decisão 7); sem ele, o mapa; sem mapa, o texto antigo */
export const areaDoOrcamento = (o: Pick<Orcamento, 'area' | 'departamentoId'>, departamentos: { id: string; nome: string }[], mapa?: Record<string, string>) => {
  const dep = o.departamentoId || depDoTexto(mapa, o.area);
  return (dep && departamentos.find((d) => d.id === dep)?.nome) || o.area.trim();
};

/** Linha de custo recorrente; `departamentoId` vem do resumo do banco (Compras) */
type RecorrenteGestao = LinhaDespesa & { departamentoId?: string };

/**
 * @deprecated O regime caixa saiu (sem uso): o livro é sempre por competência.
 * O 2º argumento antigo ('competencia') é aceito e ignorado até as telas
 * chamarem useGestao(ano) ou useGestao(ano, agora).
 */
export type Regime = 'competencia';

export function useGestao(ano: number, regimeOuAgora: Regime | Date = new Date(), agoraArg?: Date) {
  const agora = regimeOuAgora instanceof Date ? regimeOuAgora : agoraArg || new Date();
  const { faturas, contratos: contratosApp, licenses: licensesApp, assets, departments, employees, settings, currentRole } = useApp();
  const { linhas } = useRecursos();
  const { orcamentos, pedidos } = useCompras();
  const premissas: Premissas = useMemo(() => settings.premissasFinanceiras || {}, [settings.premissasFinanceiras]);
  const limite = premissas.limiteCapitalizacao ?? LIMITE_CAPITALIZACAO_PADRAO;
  const mapa = settings.premissasFinanceiras?.mapaAreas;
  const vida = settings.vidaUtil;
  const anoAtual = agora.getFullYear();
  const mesAtual = agora.getMonth();

  // Compras não lê contratos, licenças nem linhas (RLS): o resumo sem dados de pagamento vem de uma função do banco
  const ehCompras = currentRole === 'compras';
  const [resumo, setResumo] = useState<RecorrenteResumo[] | null>(null);
  useEffect(() => {
    if (!ehCompras) return;
    let vivo = true;
    recorrenteResumo().then((r) => {
      if (vivo) setResumo(r);
    });
    return () => {
      vivo = false;
    };
  }, [ehCompras]);
  const doResumo = ehCompras ? resumo : null;
  const contratos = contratosApp;
  const licenses = licensesApp;

  const recorrentes: RecorrenteGestao[] = useMemo(
    () =>
      doResumo
        ? doResumo
            .filter((r) => r.recorrente)
            .map((r) => ({
              origem: r.origem,
              id: r.id,
              nome: r.nome,
              fornecedorId: r.fornecedorId,
              categoria: ((r.categoriaDespesa || (r.tipo && CATEGORIA_DO_TIPO[r.tipo as keyof typeof CATEGORIA_DO_TIPO])) || (r.origem === 'licenca' ? 'software' : r.origem === 'linha' ? 'telefonia' : 'outros')) as CategoriaDespesa,
              centroCusto: r.centroCusto,
              departamentoId: r.departamentoId,
              mensal: r.mensal,
            }))
        : despesasRecorrentes({ licencas: licenses, contratos, linhas }),
    [doResumo, licenses, contratos, linhas]
  );

  // Recorrente com vigência, renovação e reajuste (alimenta a projeção)
  const recorrentesProj: ItemRecorrente[] = useMemo(
    () =>
      doResumo
        ? recorrentesDoResumo(recorrentes, doResumo)
        : recorrentesParaProjecao(recorrentes, {
            licencas: licenses.map((l) => ({ id: l.id, dataRenovacao: l.dataRenovacao, renovacaoAutomatica: l.pagamento?.renovacaoAutomatica, tipoCobranca: l.tipoCobranca, pedidoId: l.pedidoId, valorAnterior: l.valorAnterior, valorNovoDesde: l.valorNovoDesde, moeda: l.pagamento?.moeda, precoPorAssento: l.pagamento?.precoPorAssento, valorMensal: l.valorMensal })),
            contratos: contratos.map((c) => ({ id: c.id, inicio: c.inicio, fim: c.fim, periodicidade: c.periodicidade, reajusteMes: c.reajusteMes, renovacaoAutomatica: c.pagamento?.renovacaoAutomatica })),
            pedidos,
          }),
    [doResumo, recorrentes, licenses, contratos, pedidos]
  );

  const pedidosEmAberto = useMemo(() => pedidos.filter((p) => comprometidoNoOrcamento(p, faturas)), [pedidos, faturas]);

  // Origens para classificar faturas (categoria e área): as do cadastro; para Compras, as do resumo
  const origensLivro = useMemo(() => {
    const dep = (texto?: string, id?: string) => id || depDoTexto(mapa, texto);
    if (doResumo) {
      const de = (o: 'contrato' | 'licenca') =>
        doResumo.filter((r) => r.origem === o).map((r) => ({ id: r.id, tipo: r.tipo, categoriaDespesa: r.categoriaDespesa as CategoriaDespesa | undefined, centroCusto: r.centroCusto, departamentoId: dep(r.centroCusto, r.departamentoId) }));
      return { contratos: de('contrato'), licencas: de('licenca') };
    }
    return {
      contratos: contratos.map((c) => ({ ...c, departamentoId: depDoTexto(mapa, c.centroCusto) })),
      licencas: licenses.map((l) => ({ ...l, departamentoId: depDoTexto(mapa, l.centroCusto) })),
    };
  }, [doResumo, contratos, licenses, mapa]);

  const lancamentos = useMemo(
    () =>
      lancamentosDoLivro(
        {
          faturas,
          contratos: origensLivro.contratos,
          licencas: origensLivro.licencas,
          pedidos: pedidos.map((p) => ({ id: p.id, status: p.status, categoria: p.categoria, area: p.area, departamentoId: depDoTexto(mapa, p.area), valor: valorDoPedido(p), competencia: competenciaDoPedido(p) })),
          ativos: assets,
          departamentos: departments,
          categoriaDoTipo: (t) => CATEGORIA_DO_TIPO[t as keyof typeof CATEGORIA_DO_TIPO] || 'outros',
        },
        ano,
        limite,
        agora
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [faturas, origensLivro, pedidos, assets, departments, ano, limite, mapa]
  );

  // Fechamento estimado ÚNICO (Orçamento = Projeção): o que falta até 31/12 é
  // recorrente ainda sem fatura + trocas de equipamento, com detalhe aberto.
  // Ano passado: nada falta (fechamento = gasto + comprometido do livro).
  const detalheFechamento: ComponenteFechamento[] = useMemo(() => {
    const nome = (r: RecorrenteGestao) => {
      const dep = r.departamentoId || depDoTexto(mapa, r.centroCusto);
      return (dep && departments.find((d) => d.id === dep)?.nome) || (r.centroCusto || '').trim();
    };
    const porChave = new Map(recorrentes.map((r) => [`${r.origem}|${r.id}`, r]));
    const out: ComponenteFechamento[] = [];
    recorrenteRestante(
      { recorrentes: recorrentesProj, faturas, contratos, reajustePadraoPct: premissas.reajustePadraoPct },
      ano,
      new Date(anoAtual, mesAtual, 15)
    ).forEach(({ recorrente, mes, valor }) => {
      const r = porChave.get(`${recorrente.origem}|${recorrente.id}`);
      if (r) out.push({ tipo: 'recorrente', mes, nome: r.nome, categoria: r.categoria, natureza: 'opex', area: nome(r), valor, origemId: r.id });
    });
    if (ano >= anoAtual) {
      // Do mês corrente (inclusive) até dezembro: a mesma janela das
      // "trocas previstas" da Visão financeira — troca deste mês entra no
      // fechamento e aparece na lista, sem divergir entre as telas.
      const de = ano === anoAtual ? `${ano}-${String(mesAtual + 1).padStart(2, '0')}` : `${ano}-01`;
      reposicoesNoPeriodo(assets, de, `${ano}-12`, vida, premissas.reposicao, limite).forEach((t) =>
        out.push({
          tipo: 'troca',
          mes: t.mes,
          nome: t.nome,
          categoria: 'hardware',
          natureza: t.natureza,
          area: (t.setorId && departments.find((d) => d.id === t.setorId)?.nome) || '',
          valor: t.valor,
          origemId: t.ativoId,
        })
      );
    }
    return out;
  }, [recorrentes, recorrentesProj, faturas, assets, ano, anoAtual, mesAtual, mapa, departments, premissas, vida, limite, contratos]);

  /** Anuais sem fatura na renovação que passou (ou sem data): a tela avisa */
  const avisosAnuais = useMemo(
    () => anuaisSemFatura({ recorrentes: recorrentesProj, faturas, contratos }, new Date(anoAtual, mesAtual, 15)),
    [recorrentesProj, faturas, contratos, anoAtual, mesAtual]
  );

  const orcamentoDoAno = useMemo(() => orcamentos.filter((o) => o.ano === ano), [orcamentos, ano]);
  const orcado = useMemo(() => orcamentoDoAno.reduce((t, o) => t + (Number(o.valorAnual) || 0), 0), [orcamentoDoAno]);
  /** Orçamento mês a mês pelos meses cadastrados (fallback anual÷12 documentado na util) */
  const orcamentoMeses = useMemo(() => orcamentoPorMes(orcamentoDoAno), [orcamentoDoAno]);

  const linhasGestao = useMemo(
    () =>
      orcamentoDeGestao(
        orcamentoDoAno.map((o) => ({ natureza: o.natureza, categoria: o.categoria, area: areaDoOrcamento(o, departments, mapa), valorAnual: o.valorAnual })),
        lancamentos,
        detalheFechamento
      ),
    [orcamentoDoAno, lancamentos, detalheFechamento, departments, mapa]
  );

  /** O fechamento do ano (soma das linhas do Orçamento; a Projeção lê o mesmo) */
  const fechamento = useMemo(
    () => fechamentoEstimado({ lancamentos, detalhe: detalheFechamento, orcado }),
    [lancamentos, detalheFechamento, orcado]
  );
  /** % usado do orçamento do ano (com comprometido; pctDoOrcamento) */
  const pctUsado = pctDoOrcamento(
    usadoDoOrcamento({ realizado: fechamento.realizado, aPagar: fechamento.previstoLancado, comprometido: fechamento.comprometido }),
    orcado
  );

  // Seção 29: usuário externo (só acessa o sistema) não conta como colaborador
  const colaboradoresAtivos = useMemo(() => employees.filter((e) => e.status !== 'desligado' && ehColaboradorDaEmpresa(e)).length, [employees]);
  /** Custo por pessoa no ano (definição rotulada em DEFINICOES_CUSTO_PESSOA) */
  const custoPorPessoaAno = gastoAnoPorPessoa(lancamentos, colaboradoresAtivos);

  return {
    premissas,
    limite,
    vida,
    recorrentes,
    recorrentesProj,
    avisosAnuais,
    lancamentos,
    linhasGestao,
    orcamentoDoAno,
    orcado,
    orcamentoMeses,
    fechamento,
    pctUsado,
    colaboradoresAtivos,
    custoPorPessoaAno,
    pedidosEmAberto,
  };
}

/**
 * Seção 27: orçamento do ano corrente por categoria × área, na MESMA conta do Acompanhamento
 * (realizado + previsto + comprometido). Alimenta os alertas de 90%/100% e o impacto do pedido.
 * `realizado` = realizado + previsto (o impacto soma os comprometidos à parte, sem o próprio pedido).
 */
export function useOrcamentoAtual(agora: Date = new Date()) {
  const ano = agora.getFullYear();
  const { equipeCompras } = useCompras();
  const g = useGestao(ano, agora);
  return useMemo(() => {
    if (!equipeCompras) return { ano, linhas: [] as LinhaOrcamento[], alertas: [] as AlertaOrcamento[] };
    const chave = (l: { categoria: string; area: string }) => `${l.categoria}|${l.area.trim().toLowerCase()}`;
    const m = new Map<string, LinhaOrcamento & { comprometido: number }>();
    g.linhasGestao.forEach((l) => {
      const k = chave(l);
      const x = m.get(k) || { chave: k, categoria: l.categoria, area: l.area, previstoMeses: [], realizadoMeses: [], previsto: 0, realizado: 0, comprometido: 0 };
      x.previsto += l.previsto;
      x.realizado += l.realizado + l.aPagar;
      x.comprometido += l.comprometido;
      m.set(k, x);
    });
    const linhas: LinhaOrcamento[] = [...m.values()].map(({ comprometido, ...x }) => ({ ...x, pct: pctDoOrcamento(x.realizado + comprometido, x.previsto) }));
    const usados = [...m.values()].map(({ comprometido, ...x }) => ({ ...x, realizado: x.realizado + comprometido, pct: pctDoOrcamento(x.realizado + comprometido, x.previsto) }));
    return { ano, linhas, alertas: alertasOrcamento(usados, ano) };
  }, [equipeCompras, g.linhasGestao, ano]);
}
