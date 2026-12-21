// =============================================================================
// Seção 23 · Análises cruzadas (só o admin): custo por pessoa, desperdício e custo
// por setor, com a mesma barra de filtros combinados. Fornecedores e equipamentos
// saíram daqui: o recorte de cada um vive na própria ficha (gastos do fornecedor,
// linha do tempo do equipamento); as contas seguem em utils/analises.
// Equipamento entra pelo valor de compra (sem depreciação).
// =============================================================================
import React, { useMemo, useState } from 'react';
import { Briefcase, FileSpreadsheet, KeyRound, Laptop, PhoneOff, Printer, Trash2, UserX, X, type LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import type { CategoriaDespesa, Employee } from '../../types/index.ts';
import { ehColaboradorDaEmpresa } from '../../types/index.ts';
import { pessoaDaBase, pessoasDaBase } from '../../utils/pessoas.ts';
import { baixarExcel, brl, brlOuTraco, custoMensalPorAssento, paraExcel, rateioCustoLicencas, ROTULO_CATEGORIA } from '../../utils/financeiro.ts';
import { DEFINICOES_CUSTO_PESSOA, SEM_SETOR, areaDoEquipamento, custoPorPessoa, desperdicio, equipamentoVigente, mediaPorCargo } from '../../utils/analises.ts';
import { custoPorSetorPeloUso, mediaMensalLicencasLinhas } from '../../utils/gestaoFinanceira.ts';
import { useGestao } from './useGestao.ts';
import { CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { AvisoFeedback, LinkFicha, Numero, useFeedbackExportacao } from './pecas.tsx';
import { imprimirTabela } from '../../utils/imprimirTabela.ts';
import { plural } from '../../utils/formatters.ts';

export type AbaAnalise = 'pessoas' | 'desperdicio' | 'areas';
export const ABAS_ANALISE: { id: AbaAnalise; rotulo: string }[] = [
  { id: 'pessoas', rotulo: 'Custo por pessoa' },
  { id: 'desperdicio', rotulo: 'Desperdício' },
  // Seção 27: o custo oficial por setor (rateio + departamento) está em Exportações; aqui é a estimativa pelo uso
  { id: 'areas', rotulo: 'Custo por setor' },
];

const ANO_ATUAL = new Date().getFullYear();
type Situacao = 'nao_desligados' | Employee['status'] | 'todas';
const ROTULO_SITUACAO: Record<Situacao, string> = { nao_desligados: 'Ativos e férias', ativo: 'Ativos', ferias: 'Férias', desligado: 'Desligados', todas: 'Todas as situações' };

interface Filtros {
  ano: number;
  area: string;
  cargo: string;
  situacao: Situacao;
  categoria: '' | CategoriaDespesa;
}
const INICIAIS: Filtros = { ano: ANO_ATUAL, area: '', cargo: '', situacao: 'nao_desligados', categoria: '' };

/** Filtros que valem em cada análise */
const USA: Record<AbaAnalise, (keyof Filtros)[]> = {
  pessoas: ['area', 'cargo', 'situacao'],
  desperdicio: ['area'],
  areas: ['ano', 'area', 'categoria'],
};

/** Barra proporcional (visual rápido do peso de cada linha) */
const Barra: React.FC<{ valor: number; maior: number }> = ({ valor, maior }) => (
  <span className="mt-1 block h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
    <span className="block h-full bg-blue-600" style={{ width: `${maior > 0 ? Math.max(1, (valor / maior) * 100) : 0}%` }} />
  </span>
);

/** Bloco de uma lista de desperdício: título, total e itens */
const Bloco: React.FC<{ titulo: string; icone: LucideIcon; valor: string; vazio: string; children: React.ReactNode; n: number }> = ({ titulo, icone: Icone, valor, vazio, children, n }) => (
  <div className="cartao p-3 space-y-2">
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="secao-titulo flex items-center gap-1.5">
        <Icone className="ico-sm" aria-hidden="true" /> {titulo} ({n})
      </h3>
      <span className="num font-semibold text-amber-800">{valor}</span>
    </div>
    {n === 0 ? <p className="texto-aux">{vazio}</p> : <ul className="space-y-1">{children}</ul>}
  </div>
);


export const AnalisesView: React.FC<{ aba: AbaAnalise; abas: React.ReactNode }> = ({ aba, abas }) => {
  const { employees, assets, licenses, contratos, departments, settings } = useApp();
  const { feedback, exportarComFeedback } = useFeedbackExportacao();
  const { linhas } = useRecursos();
  const [f, setF] = useState<Filtros>(INICIAIS);
  const g = useGestao(f.ano);
  const muda = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setF((x) => ({ ...x, [k]: v }));
  const usa = (k: keyof Filtros) => USA[aba].includes(k);

  const pessoasPorId = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const nomeArea = (id?: string) => departments.find((d) => d.id === id)?.nome || SEM_SETOR;
  const cargos = useMemo(() => [...new Set(employees.map((e) => e.cargo?.trim()).filter(Boolean))].sort(), [employees]);

  const lancs = useMemo(() => g.lancamentos.filter((l) => !f.categoria || l.categoria === f.categoria), [g.lancamentos, f.categoria]);

  const passaPessoa = (p: Employee) =>
    (!f.area || p.setorId === f.area) &&
    (!f.cargo || p.cargo?.trim() === f.cargo) &&
    (f.situacao === 'todas' || (f.situacao === 'nao_desligados' ? p.status !== 'desligado' : p.status === f.situacao));

  // Etiquetas dos filtros ligados (só os que valem nesta análise)
  const etiquetas: { rotulo: string; limpar: () => void }[] = [];
  if (usa('area') && f.area) etiquetas.push({ rotulo: `Setor: ${nomeArea(f.area)}`, limpar: () => muda('area', '') });
  if (usa('cargo') && f.cargo) etiquetas.push({ rotulo: `Cargo: ${f.cargo}`, limpar: () => muda('cargo', '') });
  if (usa('situacao') && f.situacao !== INICIAIS.situacao) etiquetas.push({ rotulo: ROTULO_SITUACAO[f.situacao], limpar: () => muda('situacao', INICIAIS.situacao) });
  if (usa('categoria') && f.categoria) etiquetas.push({ rotulo: `Categoria: ${ROTULO_CATEGORIA[f.categoria]}`, limpar: () => muda('categoria', '') });

  // Cada análise devolve o conteúdo e o que vai para o Excel
  let conteudo: React.ReactNode = null;
  let exportar: { nome: string; cab: string[]; linhas: (string | number | undefined)[][] } | null = null;
  let subtitulo = '';

  if (aba === 'pessoas') {
    subtitulo = 'Base: pessoa ativa cadastrada (desligada fica fora) · equipamentos com a pessoa (valor de compra) e o que ela custa por mês: um assento de cada licença (mensal ÷ assentos) e linha telefônica · assento livre é custo ocioso da empresa/T.I., na linha própria abaixo da tabela';
    // Decisões 1+3: base ativa cadastrada e licença rateada por assento
    // ocupado (custoMensalPorAssento, fonte única em utils/financeiro).
    const ativasIds = pessoasDaBase(employees).map((e) => e.id);
    const rateio = rateioCustoLicencas(licenses, contratos, ativasIds);
    const recorrenteMes = g.recorrentes.reduce((s2, r) => s2 + r.mensal, 0);
    const linhasP = custoPorPessoa(
      employees.filter((e) => pessoaDaBase(e) && passaPessoa(e)),
      { ativos: assets, licencas: licenses, linhas, contratos }
    )
      .map((l) => {
        const lics = l.licencas.map((x) => ({ ...x, mensal: custoMensalPorAssento(x.licenca, contratos, undefined, licenses) }));
        const mensalLicencas = Math.round(lics.reduce((s2, x) => s2 + x.mensal, 0) * 100) / 100;
        return { ...l, licencas: lics, mensalLicencas, mensalTotal: Math.round((mensalLicencas + l.mensalLinhas) * 100) / 100 };
      })
      .sort((a, b) => b.valorEquipamentos + b.mensalTotal * 12 - (a.valorEquipamentos + a.mensalTotal * 12));
    const cargosMedia = mediaPorCargo(linhasP);
    const totEq = linhasP.reduce((s, l) => s + l.valorEquipamentos, 0);
    const totMes = linhasP.reduce((s, l) => s + l.mensalTotal, 0);
    const semValorCompra = linhasP.reduce((s, l) => s + l.equipamentos.filter((a) => !a.fiscal?.valorCompra).length, 0);
    exportar = {
      nome: 'custo-por-pessoa',
      cab: ['Pessoa', 'Setor', 'Cargo', 'Situação', 'Equipamentos (qtd)', 'Equipamentos (valor de compra)', 'Licenças (qtd)', 'Licenças por mês', 'Linhas por mês', 'Total por mês'],
      linhas: [
        ...linhasP.map((l) => [l.pessoa.nome, nomeArea(l.pessoa.setorId), l.pessoa.cargo, l.pessoa.status, l.equipamentos.length, l.valorEquipamentos, l.licencas.length, l.mensalLicencas, l.mensalLinhas, l.mensalTotal]),
        ['Assentos livres (custo ocioso da empresa/T.I.)', '', '', '', 0, 0, rateio.semUso.assentos + rateio.livreEmUsada.assentos, rateio.custoOcioso, 0, rateio.custoOcioso],
        ['Assentos ocupados fora da base (desligado/sem pessoa ativa)', '', '', '', 0, 0, 0, rateio.custoOcupadoForaBase, 0, rateio.custoOcupadoForaBase],
      ],
    };
    conteudo = (
      <>
        <div className="grade-numeros">
          <Numero rotulo="Pessoas" valor={String(linhasP.length)} />
          <Numero rotulo="Equipamentos com elas" valor={brl(totEq)} detalhe="valor de compra" />
          <Numero rotulo="Licenças e linhas por mês" valor={brl(totMes)} detalhe={`${brl(totMes * 12)} por ano`} />
          <Numero
            rotulo={DEFINICOES_CUSTO_PESSOA.mensalLicencasLinhas.rotulo}
            valor={mediaMensalLicencasLinhas(linhasP) !== undefined ? brl(mediaMensalLicencasLinhas(linhasP) as number) : '—'}
            detalhe={linhasP.length ? `${DEFINICOES_CUSTO_PESSOA.mensalLicencasLinhas.descricao} · equipamentos ${brl(totEq / linhasP.length)} por pessoa` : undefined}
          />
        </div>
        <p className="texto-aux">
          Reconciliação das licenças (empresa toda, sem filtro): Softwares {brl(rateio.totalSoftwares)}/mês = assentos de pessoas ativas {brl(rateio.custoOcupadoAtivas)} + assentos
          livres (ocioso da empresa/T.I.) {brl(rateio.custoOcioso)} + assentos ocupados fora da base (desligado/sem vínculo) {brl(rateio.custoOcupadoForaBase)}. O custo recorrente
          mensal da Visão financeira ({brl(recorrenteMes)}/mês) é outra conta: licenças próprias + contratos inteiros + linhas telefônicas — por isso difere do total de Softwares,
          que é só licenças (a parte de cada uma no contrato).
        </p>
        {semValorCompra > 0 && (
          <p className="texto-aux">
            {semValorCompra} {semValorCompra === 1 ? 'equipamento sem valor de compra entra' : 'equipamentos sem valor de compra entram'} como R$ 0,00.
          </p>
        )}
        {cargosMedia.length > 0 && (
          <div className="cartao p-3 space-y-2">
            <h3 className="secao-titulo flex items-center gap-1.5"><Briefcase className="ico-sm" aria-hidden="true" /> Quanto custa equipar cada cargo (média)</h3>
            <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
              {cargosMedia.slice(0, 12).map((c) => (
                <li key={c.cargo} className="flex justify-between gap-2">
                  <button type="button" onClick={() => muda('cargo', c.cargo)} className="link text-left truncate">{c.cargo}</button>
                  <span className="num text-slate-700 whitespace-nowrap">{brl(c.equipamentos)} + {brl(c.mensal)}/mês <span className="texto-aux">({c.pessoas})</span></span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {linhasP.length === 0 ? (
          <Vazio>Ninguém com esses filtros.</Vazio>
        ) : (
          <div className="cartao-tabela">
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Pessoa</th>
                  <th>Setor · cargo</th>
                  <th>Equipamentos</th>
                  <th>Licenças</th>
                  <th className="num">Linha/mês</th>
                  <th className="num">Total/mês</th>
                </tr>
              </thead>
              <tbody>
                {linhasP.map((l) => (
                  <tr key={l.pessoa.id}>
                    <td data-label="Pessoa">
                      <LinkFicha className="" ficha={{ tipo: 'colaborador', id: l.pessoa.id }}>{l.pessoa.nome}</LinkFicha>
                      {l.pessoa.status === 'desligado' && <span className="selo selo-problema ml-2">Desligado</span>}
                    </td>
                    <td data-label="Setor · cargo">{nomeArea(l.pessoa.setorId)} · {l.pessoa.cargo || '—'}</td>
                    <td data-label="Equipamentos">
                      {l.equipamentos.length ? (
                        <>
                          <span className="num">{brl(l.valorEquipamentos)}</span>{' '}
                          <span className="texto-aux">
                            {l.equipamentos.map((a, i) => (
                              <React.Fragment key={a.id}>
                                {i > 0 && ', '}
                                <LinkFicha className="" ficha={{ tipo: 'ativo', id: a.id }}>{a.tag}</LinkFicha>
                              </React.Fragment>
                            ))}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td data-label="Licenças">
                      {l.licencas.length ? (
                        <>
                          <span className="num">{brl(l.mensalLicencas)}/mês</span>{' '}
                          <span className="texto-aux">
                            {l.licencas.map((x, i) => (
                              <React.Fragment key={x.licenca.id}>
                                {i > 0 && ', '}
                                <LinkFicha className="" ficha={{ tipo: 'software', id: x.licenca.id }}>{x.licenca.nome}</LinkFicha>
                              </React.Fragment>
                            ))}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td data-label="Linha/mês" className="num">{brlOuTraco(l.mensalLinhas)}</td>
                    <td data-label="Total/mês" className="num font-semibold">{brlOuTraco(l.mensalTotal)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td data-label="Pessoa" className="font-semibold text-slate-900">Assentos livres (custo ocioso da empresa/T.I.)</td>
                  <td data-label="Setor · cargo">{rateio.semUso.assentos} sem nenhum uso · {rateio.livreEmUsada.assentos} livres em licença usada</td>
                  <td data-label="Equipamentos">—</td>
                  <td data-label="Licenças"><span className="num">{brl(rateio.custoOcioso)}/mês</span></td>
                  <td data-label="Linha/mês">—</td>
                  <td data-label="Total/mês" className="num font-semibold">{brlOuTraco(rateio.custoOcioso)}</td>
                </tr>
                {rateio.custoOcupadoForaBase > 0 && (
                  <tr>
                    <td data-label="Pessoa" className="font-semibold text-slate-900">Assentos ocupados fora da base</td>
                    <td data-label="Setor · cargo">desligado ou sem pessoa ativa vinculada</td>
                    <td data-label="Equipamentos">—</td>
                    <td data-label="Licenças"><span className="num">{brl(rateio.custoOcupadoForaBase)}/mês</span></td>
                    <td data-label="Linha/mês">—</td>
                    <td data-label="Total/mês" className="num font-semibold">{brlOuTraco(rateio.custoOcupadoForaBase)}</td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        )}
      </>
    );
  }

  if (aba === 'desperdicio') {
    subtitulo = 'Recursos com custo e sem uso: desligados com recurso, assentos livres (licença sem nenhum uso × assento livre em licença usada), linhas sem pessoa e equipamentos em estoque';
    const pessoasArea = employees.filter((p) => !f.area || p.setorId === f.area);
    const dBruto = desperdicio({
      pessoas: pessoasArea,
      ativos: assets.filter((a) => !f.area || areaDoEquipamento(a, pessoasPorId) === f.area),
      licencas: licenses,
      linhas,
      contratos,
    });
    // Mesmo rateio por assento do custo por pessoa (fonte única): o
    // desligado não carrega a licença inteira.
    const desligados = dBruto.desligados.map((c) => {
      const lics = c.licencas.map((x) => ({ ...x, mensal: custoMensalPorAssento(x.licenca, contratos, undefined, licenses) }));
      const mensalLicencas = Math.round(lics.reduce((s2, x) => s2 + x.mensal, 0) * 100) / 100;
      return { ...c, licencas: lics, mensalLicencas, mensalTotal: Math.round((mensalLicencas + c.mensalLinhas) * 100) / 100 };
    });
    const mensalDesligados = Math.round(desligados.reduce((s2, c) => s2 + c.mensalTotal, 0) * 100) / 100;
    const d = {
      ...dBruto,
      desligados,
      mensal: { ...dBruto.mensal, desligados: mensalDesligados },
      mensalTotal: Math.round((mensalDesligados + dBruto.mensal.assentosLivres + dBruto.mensal.linhasSemPessoa) * 100) / 100,
    };
    exportar = {
      nome: 'desperdicio',
      cab: ['Tipo', 'Item', 'Detalhe', 'Valor por mês', 'Valor de compra'],
      linhas: [
        ...d.desligados.map((c) => ['Desligado com recurso', c.pessoa.nome, [...c.equipamentos.map((a) => a.tag), ...c.licencas.map((l) => l.licenca.nome), ...c.linhas.map((l) => l.numero)].join(', '), c.mensalTotal, c.valorEquipamentos || undefined]),
        ...d.assentosLivres.map((o) => [o.tipo === 'sem_uso' ? 'Licença sem nenhum uso' : 'Assento livre em licença usada', o.licenca.nome, `${plural(o.livres, 'livre')} de ${o.assentos} (${o.ocupados} em uso)`, Math.round(o.custoMensal * 100) / 100, undefined]),
        ...d.linhasSemPessoa.map((l) => ['Linha sem pessoa', l.numero, l.plano || '', l.valorMensal || 0, undefined]),
        ...d.emEstoque.map((a) => ['Em estoque', `${a.tag} · ${a.nome}`, nomeArea(areaDoEquipamento(a, pessoasPorId)), undefined, a.fiscal?.valorCompra || 0]),
      ],
    };
    conteudo = (
      <>
        <div className="grade-numeros">
          <Numero rotulo="Desperdício por mês" valor={brl(d.mensalTotal)} detalhe={`${brl(d.mensalTotal * 12)} por ano`} tom={d.mensalTotal > 0 ? 'atencao' : undefined} />
          <Numero rotulo="Desligados com recurso" valor={String(d.desligados.length)} detalhe={`${brl(d.mensal.desligados)}/mês`} />
          <Numero
            rotulo="Assentos livres"
            valor={String(d.assentosLivres.reduce((s, o) => s + o.livres, 0))}
            detalhe={`${d.assentosLivres.filter((o) => o.tipo === 'sem_uso').reduce((s, o) => s + o.livres, 0)} em licença sem nenhum uso · ${d.assentosLivres.filter((o) => o.tipo === 'livre_em_usada').reduce((s, o) => s + o.livres, 0)} livres em licença usada · ${brl(d.mensal.assentosLivres)}/mês`}
          />
          <Numero rotulo="Equipamentos em estoque" valor={String(d.emEstoque.length)} detalhe={`${brl(d.valorEmEstoque)} parados (compra)`} />
        </div>
        <div className="grid items-start grid-cols-1 xl:grid-cols-2 gap-3">
          <Bloco icone={UserX} titulo="Desligados que ainda têm recurso" valor={`${brl(d.mensal.desligados)}/mês`} vazio="Nenhum." n={d.desligados.length}>
            {d.desligados.map((c) => (
              <li key={c.pessoa.id} className="flex justify-between gap-2">
                <span className="min-w-0">
                  <LinkFicha className="" ficha={{ tipo: 'colaborador', id: c.pessoa.id }}>{c.pessoa.nome}</LinkFicha>{' '}
                  <span className="texto-aux">
                    {[c.equipamentos.length && `${c.equipamentos.length} equip.`, c.licencas.length && plural(c.licencas.length, 'licença'), c.linhas.length && plural(c.linhas.length, 'linha')].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="num">{brl(c.mensalTotal)}</span>
              </li>
            ))}
          </Bloco>
          <Bloco icone={KeyRound} titulo="Licenças com assento livre" valor={`${brl(d.mensal.assentosLivres)}/mês`} vazio="Nenhuma." n={d.assentosLivres.length}>
            {d.assentosLivres.map((o) => (
              <li key={o.licenca.id} className="flex justify-between gap-2">
                <span className="min-w-0">
                  <LinkFicha className="" ficha={{ tipo: 'software', id: o.licenca.id }}>{o.licenca.nome}</LinkFicha> <span className="texto-aux">{plural(o.livres, 'livre')}</span>
                </span>
                <span className="num">{brl(o.custoMensal)}</span>
              </li>
            ))}
          </Bloco>
          <Bloco icone={PhoneOff} titulo="Linhas ativas sem pessoa" valor={`${brl(d.mensal.linhasSemPessoa)}/mês`} vazio="Nenhuma." n={d.linhasSemPessoa.length}>
            {d.linhasSemPessoa.map((l) => (
              <li key={l.id} className="flex justify-between gap-2">
                <span>{l.numero} {l.plano && <span className="texto-aux">{l.plano}</span>}</span>
                <span className="num">{brlOuTraco(l.valorMensal || 0)}</span>
              </li>
            ))}
          </Bloco>
          <Bloco icone={Laptop} titulo="Equipamentos em estoque" valor={brl(d.valorEmEstoque)} vazio="Nenhum." n={d.emEstoque.length}>
            {d.emEstoque.slice(0, 30).map((a) => (
              <li key={a.id} className="flex justify-between gap-2">
                <LinkFicha className="" ficha={{ tipo: 'ativo', id: a.id }}>{a.tag} · {a.nome}</LinkFicha>
                <span className="num">{brlOuTraco(a.fiscal?.valorCompra || 0)}</span>
              </li>
            ))}
          </Bloco>
        </div>
        {f.area && <p className="texto-aux">Com setor: desligados e equipamentos são filtrados pelo setor; licenças e linhas sem pessoa valem para a empresa toda.</p>}
      </>
    );
  }

  if (aba === 'areas') {
    subtitulo = `Estimativa pelo uso em ${f.ano}: investimento (compra de equipamentos) separado do recorrente rateado; licenças e contratos que pagam licenças vão para o setor da pessoa que tem o assento, o resto para o setor do contrato/licença ou do gasto · comprometido (pedido sem nota) fica fora · o custo oficial por setor (com rateio) sai em Exportações`;
    const linhasA = custoPorSetorPeloUso(lancs, {
      pessoas: employees.filter((e) => ehColaboradorDaEmpresa(e) && e.status !== 'desligado'),
      licencas: licenses,
      contratos,
      departamentos: departments,
      equipamentos: assets.filter(equipamentoVigente).map((a) => ({ setorId: areaDoEquipamento(a, pessoasPorId), valor: a.fiscal?.valorCompra || 0 })),
    }).filter((a) => !f.area || a.area === f.area);
    const maior = Math.max(0, ...linhasA.map((a) => a.despesas));
    exportar = {
      nome: `custo-por-area-${f.ano}`,
      cab: ['Setor', `Investimento em ${f.ano} (compra de equipamentos)`, `Recorrente em ${f.ano} (dia a dia)`, 'Pelo uso de licenças (parte do recorrente)', `Total em ${f.ano} (investimento + recorrente)`, 'Pessoas ativas', 'Recorrente por pessoa ativa', 'Equipamentos em uso (valor de compra)'],
      linhas: linhasA.map((a) => [a.areaNome, a.investimento, a.recorrente, a.peloUso, a.despesas, a.pessoas, a.recorrentePorPessoa, a.equipamentos]),
    };
    conteudo = (
      <>
        <div className="grade-numeros">
          <Numero rotulo={`Investimento em ${f.ano}`} valor={brl(linhasA.reduce((s, a) => s + a.investimento, 0))} detalhe="compra de equipamentos (realizado + previsto)" />
          <Numero rotulo={`Recorrente em ${f.ano}`} valor={brl(linhasA.reduce((s, a) => s + a.recorrente, 0))} detalhe="dia a dia (realizado + previsto), sem o investimento" />
          <Numero rotulo="Rateado pelo uso de licenças" valor={brl(linhasA.reduce((s, a) => s + a.peloUso, 0))} detalhe="parte do recorrente" />
          <Numero rotulo="Equipamentos em uso" valor={brl(linhasA.reduce((s, a) => s + a.equipamentos, 0))} detalhe="valor de compra (estoque, não é gasto do ano)" />
        </div>
        {linhasA.length === 0 ? (
          <Vazio>Nada lançado em {f.ano} com esses filtros.</Vazio>
        ) : (
          <div className="cartao-tabela">
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Setor</th>
                  <th className="num">Investimento no ano</th>
                  <th className="num">Recorrente no ano</th>
                  <th className="num">Pelo uso (parte do recorrente)</th>
                  <th className="num">Total no ano</th>
                  <th className="num">Pessoas ativas</th>
                  <th className="num">Recorrente/pessoa</th>
                  <th className="num">Equipamentos em uso (compra)</th>
                </tr>
              </thead>
              <tbody>
                {linhasA.map((a) => (
                  <tr key={a.area || 'sem'}>
                    <td data-label="Setor">
                      {a.area ? (
                        <button type="button" onClick={() => muda('area', a.area)} className="link text-left">{a.areaNome}</button>
                      ) : (
                        a.areaNome
                      )}
                      <Barra valor={a.despesas} maior={maior} />
                    </td>
                    <td data-label="Investimento no ano" className="num">{brlOuTraco(a.investimento)}</td>
                    <td data-label="Recorrente no ano" className="num">{brlOuTraco(a.recorrente)}</td>
                    <td data-label="Pelo uso" className="num">{brlOuTraco(a.peloUso)}</td>
                    <td data-label="Total no ano" className="num font-semibold">{brl(a.despesas)}</td>
                    <td data-label="Pessoas ativas" className="num">{a.pessoas || '—'}</td>
                    <td data-label="Recorrente/pessoa" className="num">{a.recorrentePorPessoa !== undefined ? brl(a.recorrentePorPessoa) : '—'}</td>
                    <td data-label="Equipamentos em uso (compra)" className="num">{brlOuTraco(a.equipamentos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  }

  const exp = exportar;
  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Relatórios"
        subtitulo={subtitulo}
        abas={abas}
        acoes={
          exp && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportarComFeedback('Impressão do relatório', () =>
                    imprimirTabela(
                      exp.nome,
                      settings.nomeFantasia || settings.razaoSocial || '',
                      exp.cab,
                      exp.linhas.map((l) => l.map((v) => (typeof v === 'number' ? brl(v) : String(v ?? ''))))
                    )
                  )
                }
                className="btn btn-secundario"
              >
                <Printer /> Imprimir
              </button>
              <button
                type="button"
                onClick={() => exportarComFeedback('Excel do relatório', () => baixarExcel(`${exp.nome}.xls`, paraExcel(exp.nome, exp.cab, exp.linhas)))}
                className="btn btn-secundario"
              >
                <FileSpreadsheet /> Excel
              </button>
            </>
          )
        }
        filtros={
          <>
            {usa('ano') && (
              <select aria-label="Ano" value={f.ano} onChange={(e) => muda('ano', Number(e.target.value))} className="campo campo-sm w-auto">
                {[ANO_ATUAL, ANO_ATUAL - 1, ANO_ATUAL - 2].map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            )}
            {usa('area') && (
              <select aria-label="Setor" value={f.area} onChange={(e) => muda('area', e.target.value)} className="campo campo-sm w-auto">
                <option value="">Todos os setores</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.nome}</option>
                ))}
              </select>
            )}
            {usa('cargo') && (
              <select aria-label="Cargo" value={f.cargo} onChange={(e) => muda('cargo', e.target.value)} className="campo campo-sm w-auto">
                <option value="">Todos os cargos</option>
                {cargos.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            )}
            {usa('situacao') && (
              <select aria-label="Situação" value={f.situacao} onChange={(e) => muda('situacao', e.target.value as Situacao)} className="campo campo-sm w-auto">
                {(['nao_desligados', 'ativo', 'ferias'] as Situacao[]).map((s) => (
                  <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>
                ))}
              </select>
            )}
            {usa('categoria') && (
              <select aria-label="Categoria" value={f.categoria} onChange={(e) => muda('categoria', e.target.value as Filtros['categoria'])} className="campo campo-sm w-auto">
                <option value="">Todas as categorias</option>
                {(Object.keys(ROTULO_CATEGORIA) as CategoriaDespesa[]).map((c) => (
                  <option key={c} value={c}>{ROTULO_CATEGORIA[c]}</option>
                ))}
              </select>
            )}
            {etiquetas.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 w-full">
                {etiquetas.map((e) => (
                  <button key={e.rotulo} type="button" onClick={e.limpar} className="selo selo-neutro gap-1" aria-label={`Tirar filtro ${e.rotulo}`}>
                    {e.rotulo} <X className="ico-sm" aria-hidden="true" />
                  </button>
                ))}
                {etiquetas.length > 1 && (
                  <button type="button" onClick={() => setF((x) => ({ ...INICIAIS, ano: x.ano }))} className="link inline-flex items-center gap-1 text-sm"><Trash2 className="ico-sm" aria-hidden="true" /> Limpar filtros</button>
                )}
              </div>
            )}
          </>
        }
      />
      <AvisoFeedback feedback={feedback} />
      {conteudo}
    </div>
  );
};
