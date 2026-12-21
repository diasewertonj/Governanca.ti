/**
 * Lote 3 (item 2) · Relatórios como hub enxuto: análise rápida que aponta
 * para a fonte, sem recalcular. Cada cartão mostra o número da fonte única
 * (useGestao, lista de chamados, custo por pessoa, valor do inventário)
 * e o link "Abrir em … →" para a tela dona do número. Cartão só aparece
 * para quem já podia ver aquele recorte/fonte (cartoesRelatorios).
 * As análises e exportações que só existem em Relatórios continuam nas abas
 * (custo por pessoa, desperdício, custo por setor, exportações e rateio).
 */
import React, { useMemo } from 'react';
import { ArrowRight, Building2, Download, ListChecks, ReceiptText, User, type LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { brl } from '../../utils/financeiro.ts';
import { DEFINICOES_CUSTO_PESSOA, custoPorPessoa } from '../../utils/analises.ts';
import { LIMITE_CAPITALIZACAO_PADRAO, mediaMensalLicencasLinhas } from '../../utils/gestaoFinanceira.ts';
import { valorDoInventario } from '../../utils/custosTi.ts';
import { ROTULO_GRUPO_DEPRECIACAO } from '../../utils/patrimonio.ts';
import { pessoasDaBase } from '../../utils/pessoas.ts';
import { datasDoPeriodo, resumir, tempoCurto } from '../../utils/relatorioChamados.ts';
import { contarChamadosDeSuporteEmAberto } from '../../utils/atendimento.ts';
import { cartoesRelatorios, comAba, linksExportacaoRelatorios, type AbaRelatorios } from '../../utils/navegacao.ts';
import { useGestao } from './useGestao.ts';
import { useDadosRelatorioChamados } from '../servicedesk/useRelatorioChamados.ts';
import { CabecalhoTela } from '../ui/Tela.tsx';
import { plural } from '../../utils/formatters.ts';

const ANO_ATUAL = new Date().getFullYear();

interface Props {
  onNavigate: (v: string) => void;
  onAbrirAba: (aba: AbaRelatorios) => void;
  abas?: React.ReactNode;
}

const Cartao: React.FC<{
  titulo: string;
  icone: LucideIcon;
  valor?: React.ReactNode;
  detalhe?: React.ReactNode;
  children: React.ReactNode;
}> = ({ titulo, icone: Icone, valor, detalhe, children }) => (
  <section className="cartao space-y-2 p-4" aria-label={titulo}>
    <h3 className="secao-titulo flex items-center gap-1.5">
      <Icone className="ico-sm" aria-hidden="true" /> {titulo}
    </h3>
    {valor !== undefined && <p className="num text-lg font-semibold text-slate-900">{valor}</p>}
    {detalhe && <p className="texto-aux">{detalhe}</p>}
    <div className="flex flex-wrap gap-x-4 gap-y-1">{children}</div>
  </section>
);

const Abrir: React.FC<{ rotulo: string; onAbrir: () => void }> = ({ rotulo, onAbrir }) => (
  <button type="button" onClick={onAbrir} className="link inline-flex items-center gap-1">
    {rotulo} <ArrowRight className="ico-sm" aria-hidden="true" />
  </button>
);

/** Custos do ano: realizado e fechamento estimado do mesmo livro da Visão financeira */
const CartaoCustos: React.FC<{ onNavigate: Props['onNavigate'] }> = ({ onNavigate }) => {
  const g = useGestao(ANO_ATUAL);
  return (
    <Cartao
      titulo={`Custos de ${ANO_ATUAL}`}
      icone={ReceiptText}
      valor={brl(g.fechamento.gastoAno)}
      detalhe={`gasto do ano (realizado ${brl(g.fechamento.realizado)} + a pagar ${brl(g.fechamento.previstoLancado)}) · projeção de fechamento ${brl(g.fechamento.fechamento)}`}
    >
      <Abrir rotulo="Abrir em Gastos e notas fiscais" onAbrir={() => onNavigate('financeiro')} />
      <Abrir rotulo="Abrir a Visão financeira" onAbrir={() => onNavigate('visao-financeira')} />
    </Cartao>
  );
};

/**
 * Chamados em aberto: o MESMO número da lista de Chamados — fonte única
 * atendimento › contarChamadosDeSuporteEmAberto sobre os tickets da empresa
 * ativa, sem recorte de período (suporte antigo conta; processo, não).
 * O detalhe é outro recorte, rotulado como tal: o mês do relatório de
 * chamados (todas as empresas da conta, todos os tipos).
 */
const CartaoChamados: React.FC<{ onNavigate: Props['onNavigate'] }> = ({ onNavigate }) => {
  const { tickets } = useApp();
  const emAberto = useMemo(() => contarChamadosDeSuporteEmAberto(tickets), [tickets]);
  const datas = useMemo(() => datasDoPeriodo('mes'), []);
  const { dados, erro } = useDadosRelatorioChamados(datas);
  const total = useMemo(() => (dados ? resumir(dados) : null), [dados]);
  return (
    <Cartao
      titulo="Chamados"
      icone={ListChecks}
      valor={`${emAberto} em aberto`}
      detalhe={
        total
          ? `nesta empresa, sem recorte de período · recorte do mês (todas as empresas, incl. admissões e desligamentos): ${total.total} abertos no mês · tempo médio de resolução ${tempoCurto(total.resolucaoMin)}`
          : erro
            ? 'nesta empresa, sem recorte de período · não foi possível carregar o recorte do mês agora'
            : 'nesta empresa, sem recorte de período · carregando o recorte do mês…'
      }
    >
      <Abrir rotulo="Abrir chamados" onAbrir={() => onNavigate('servicedesk')} />
      <Abrir rotulo="Abrir relatório de chamados" onAbrir={() => onNavigate('relatorio_chamados')} />
    </Cartao>
  );
};

/** Custo por pessoa: a média mensal da própria análise (mesma base e mesma conta) */
const CartaoPessoas: React.FC<{ onAbrirAba: Props['onAbrirAba'] }> = ({ onAbrirAba }) => {
  const { employees, assets, licenses, contratos } = useApp();
  const { linhas } = useRecursos();
  const base = useMemo(() => pessoasDaBase(employees), [employees]);
  const media = useMemo(
    () => mediaMensalLicencasLinhas(custoPorPessoa(base, { ativos: assets, licencas: licenses, linhas, contratos })),
    [base, assets, licenses, linhas, contratos]
  );
  return (
    <Cartao
      titulo="Custo por pessoa"
      icone={User}
      valor={media !== undefined ? `${brl(media)}/pessoa/mês` : '—'}
      detalhe={`${DEFINICOES_CUSTO_PESSOA.mensalLicencasLinhas.descricao} · ${plural(base.length, 'pessoa')} na base`}
    >
      <Abrir rotulo="Abrir custo por pessoa" onAbrir={() => onAbrirAba('pessoas')} />
    </Cartao>
  );
};

/** Patrimônio: total investido em uso, do mesmo valor do inventário da aba Valor contábil */
const CartaoPatrimonio: React.FC<{ onNavigate: Props['onNavigate'] }> = ({ onNavigate }) => {
  const { assets, departments, settings } = useApp();
  const limite = settings.premissasFinanceiras?.limiteCapitalizacao ?? LIMITE_CAPITALIZACAO_PADRAO;
  const v = useMemo(
    () =>
      valorDoInventario(assets, ANO_ATUAL, {
        vida: settings.vidaUtil,
        limite,
        nomeSetor: (id) => departments.find((d) => d.id === id)?.nome || 'Sem setor',
        nomeTipo: (gr) => ROTULO_GRUPO_DEPRECIACAO[gr],
      }),
    [assets, departments, settings.vidaUtil, limite]
  );
  return (
    <Cartao
      titulo="Patrimônio e contábil"
      icone={Building2}
      valor={brl(v.investido)}
      detalhe={`total investido em uso · ${plural(v.emUso, 'equipamento')}`}
    >
      <Abrir rotulo="Abrir em Patrimônio e contábil" onAbrir={() => onNavigate(comAba('patrimonio-contabil', 'valor-contabil'))} />
    </Cartao>
  );
};

/** Exportações: na tela de origem; aqui ficam só as oficiais (gastos do ano, custo por setor e rateio) */
const CartaoExportacoes: React.FC<{ onNavigate: Props['onNavigate']; onAbrirAba: Props['onAbrirAba'] }> = ({ onNavigate, onAbrirAba }) => {
  const { currentRole, souAdminDaConta } = useApp();
  const origens = linksExportacaoRelatorios(currentRole, { adminConta: souAdminDaConta });
  return (
    <Cartao
      titulo="Exportações"
      icone={Download}
      detalhe="Colaboradores, contratos e patrimônio exportam na tela de origem. Os gastos do ano, o custo por setor oficial e o rateio entre setores ficam na aba Exportações."
    >
      {origens.map((o) => (
        <Abrir key={o.id} rotulo={`Exportar em ${o.rotulo}`} onAbrir={() => onNavigate(o.vista)} />
      ))}
      <Abrir rotulo="Abrir exportações e rateio" onAbrir={() => onAbrirAba('exportacoes')} />
    </Cartao>
  );
};

export const RelatoriosHub: React.FC<Props> = ({ onNavigate, onAbrirAba, abas }) => {
  const { currentRole, souAdminDaConta } = useApp();
  const cartoes = cartoesRelatorios(currentRole, { adminConta: souAdminDaConta });
  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Relatórios"
        subtitulo="Análise rápida; o número oficial mora na tela de origem, um clique daqui"
        abas={abas}
      />
      <div className="grid items-start grid-cols-1 gap-3 sm:grid-cols-2">
        {cartoes.includes('custos') && <CartaoCustos onNavigate={onNavigate} />}
        {cartoes.includes('chamados') && <CartaoChamados onNavigate={onNavigate} />}
        {cartoes.includes('pessoas') && <CartaoPessoas onAbrirAba={onAbrirAba} />}
        {cartoes.includes('patrimonio') && <CartaoPatrimonio onNavigate={onNavigate} />}
        {cartoes.includes('exportacoes') && <CartaoExportacoes onNavigate={onNavigate} onAbrirAba={onAbrirAba} />}
      </div>
    </div>
  );
};
