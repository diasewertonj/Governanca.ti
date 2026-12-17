import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Pencil, Plus, Power, RotateCcw } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import type { Fatura, PeriodicidadeContrato } from '../../types/index.ts';
import { formatCurrency, formatDate } from '../../utils/formatters.ts';
import { ROTULO_TIPO_CONTRATO, nomeContrato, resumoVinculos, vinculosDoFornecedor } from '../../utils/contratos.ts';
import { rotuloSituacao } from '../../utils/usoGeral.ts';
import { ROTULO_FORMA_COBRANCA, buscaGasto, despesasRecorrentes, formaCobrancaDe, valorDaFatura, valorEfetivo } from '../../utils/financeiro.ts';
import { rotuloCompetencia } from '../../utils/faturas.ts';
import { ROTULO_SITUACAO_GASTO, situacaoDoGasto } from '../../utils/custosTi.ts';
import { BotaoArquivo, SELO_SITUACAO } from '../financeiro/FaturasSecao.tsx';
import { SeloContrato } from './ContratoFicha.tsx';
import { ContratoFormModal } from './ContratoFormModal.tsx';
import { FornecedorFormModal } from './FornecedorFormModal.tsx';
import { SoftwareFormModal } from '../assets/SoftwareFormModal.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { Dado, Janela } from '../ui/Janela.tsx';
import { Abas, type ItemAba } from '../ui/Abas.tsx';
import { Busca, Vazio } from '../ui/Tela.tsx';
import { CartaoInfo, GradeInfo } from '../ui/CartaoInfo.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import { ROTULO_STATUS_PEDIDO, SELO_STATUS_PEDIDO } from '../../utils/compras.ts';
import { imprimirTabela } from '../../utils/imprimirTabela.ts';
import { Printer } from 'lucide-react';

type AbaFicha = 'resumo' | 'contratos' | 'softwares' | 'equipamentos' | 'pedidos' | 'faturas';

const SUFIXO_PERIODICIDADE: Record<PeriodicidadeContrato, string> = { mensal: '/mês', anual: '/ano', unico: ' (único)' };
const SELO_STATUS_ATIVO: Record<string, string> = { disponivel: 'selo-ok', em_uso: 'selo-info', manutencao: 'selo-atencao', descartado: 'selo-neutro' };
const ROTULO_ORIGEM: Record<'licenca' | 'contrato' | 'linha', string> = { licenca: 'Software', contrato: 'Contrato', linha: 'Linha' };

/** Seção 21: a linha inteira abre a ficha — o botão do nome cobre a linha (teclado e leitor de tela) */
const LINHA_CLICAVEL = 'relative hover:bg-slate-50/70';
const BOTAO_LINHA = "text-left font-semibold text-slate-900 after:absolute after:inset-0 after:content-[''] hover:text-blue-700";

/**
 * Seção 6 · Ficha do fornecedor (só a T.I.): resumo com o custo mensal de hoje,
 * contratos (abre a ficha do contrato), softwares, equipamentos e faturas
 * de tudo o que ele cobra. Editar abre o cadastro; Desativar/Reativar muda a situação.
 */
export const FornecedorFicha: React.FC<{ fornecedorId: string; onClose: () => void }> = ({ fornecedorId, onClose }) => {
  const { fornecedores, contratos, licenses, assets, faturas, editarFornecedor, abrirFicha, currentRole } = useApp();
  const isTIFicha = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const { linhas } = useRecursos();
  const { pedidos } = useCompras();
  const [aba, setAba] = useState<AbaFicha>('resumo');
  const [editando, setEditando] = useState(false);
  const [novoContrato, setNovoContrato] = useState(false);
  const [novoSoftware, setNovoSoftware] = useState(false);
  const [mudandoSituacao, setMudandoSituacao] = useState(false);
  const [erro, setErro] = useState('');
  const [buscaGastoFicha, setBuscaGastoFicha] = useState('');

  const fornecedor = fornecedores.find((f) => f.id === fornecedorId);
  // Fornecedor excluído (pelo cadastro): fecha a ficha
  useEffect(() => {
    if (!fornecedor) onClose();
  }, [fornecedor, onClose]);
  if (!fornecedor) return null;

  const doFornecedor = (x: { fornecedorId?: string }) => x.fornecedorId === fornecedor.id;
  const seusContratos = contratos.filter(doFornecedor).sort((a, b) => (b.fim || '9999-12-31').localeCompare(a.fim || '9999-12-31'));
  const seusSoftwares = licenses.filter(doFornecedor).sort((a, b) => a.nome.localeCompare(b.nome));
  const seusEquipamentos = assets.filter(doFornecedor).sort((a, b) => a.tag.localeCompare(b.tag));
  const idsContratos = new Set(seusContratos.map((c) => c.id));
  const idsSoftwares = new Set(seusSoftwares.map((l) => l.id));
  const seusPedidos = pedidos.filter((pd) => pd.fornecedorId === fornecedor.id).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  const idsPedidos = new Set(seusPedidos.map((pd) => pd.id));
  const suasFaturas = faturas
    .filter(
      (f) =>
        f.fornecedorId === fornecedor.id ||
        (f.pedidoId && idsPedidos.has(f.pedidoId)) ||
        (f.contratoId && idsContratos.has(f.contratoId)) ||
        (f.licencaId && idsSoftwares.has(f.licencaId))
    )
    .sort((a, b) => b.competencia.localeCompare(a.competencia) || b.vencimento.localeCompare(a.vencimento));
  const custoMensal = despesasRecorrentes({ licencas: licenses, contratos, linhas }).filter(doFornecedor);
  const totalMensal = custoMensal.reduce((s, d) => s + d.mensal, 0);
  const vinculos = vinculosDoFornecedor(fornecedor.id, { contratos, ativos: assets, licencas: licenses });
  const agora = new Date();
  const ano = agora.getFullYear();

  const fechar = () => onClose();

  const origemFatura = (f: Fatura) => {
    if (f.pedidoId) return seusPedidos.find((pd) => pd.id === f.pedidoId)?.codigo || 'Pedido de compra';
    if (f.contratoId) {
      const c = seusContratos.find((x) => x.id === f.contratoId);
      return c ? nomeContrato(c) : 'Contrato';
    }
    return seusSoftwares.find((l) => l.id === f.licencaId)?.nome || f.descricao || 'Gasto';
  };

  const faturasExibidas = suasFaturas.filter((f) =>
    buscaGasto(buscaGastoFicha, [origemFatura(f), fornecedor.nome, f.numeroDocumento, f.descricao, f.competencia.slice(0, 7)], valorEfetivo(f))
  );

  const mudarSituacao = async () => {
    if (mudandoSituacao) return;
    if (
      fornecedor.ativo &&
      !(await confirmar({
        titulo: `Desativar o fornecedor ${fornecedor.nome}?`,
        mensagem: 'Ele sai das listas de escolha de contratos, equipamentos e softwares. O histórico continua e dá para reativar depois.',
        confirmar: 'Desativar',
        cancelar: 'Voltar',
      }))
    )
      return;
    setMudandoSituacao(true);
    const falha = await editarFornecedor(fornecedor.id, { ativo: !fornecedor.ativo });
    setMudandoSituacao(false);
    setErro(falha ? `Não foi possível mudar a situação: ${falha}` : '');
  };

  const abas: ItemAba<AbaFicha>[] = [
    { id: 'resumo', rotulo: 'Resumo' },
    { id: 'contratos', rotulo: 'Contratos', contador: seusContratos.length },
    { id: 'softwares', rotulo: 'Softwares', contador: seusSoftwares.length },
    { id: 'equipamentos', rotulo: 'Equipamentos', contador: seusEquipamentos.length },
    { id: 'pedidos', rotulo: 'Pedidos', contador: seusPedidos.length },
    { id: 'faturas', rotulo: 'Gastos', contador: suasFaturas.length },
  ];

  const site = fornecedor.site?.trim();
  const linkSite = site ? (/^https?:\/\//i.test(site) ? site : `https://${site}`) : '';

  const acoes = (
    <>
      <button
        type="button"
        title="Imprimir"
        aria-label="Imprimir ficha do fornecedor"
        className="btn btn-sm btn-secundario"
        onClick={() =>
          imprimirTabela(
            `Fornecedor · ${fornecedor.nome}`,
            fornecedor.cnpj || '',
            ['Tipo', 'Item', 'Detalhe', 'Valor'],
            [
              ...seusContratos.map((c) => ['Contrato', nomeContrato(c), c.fim ? `até ${formatDate(c.fim)}` : 'sem fim', formatCurrency(c.valor)]),
              ...seusSoftwares.map((l) => ['Software', l.nome, `${l.colaboradoresIds.length}/${l.assentosTotais} assentos`, '']),
              ...seusPedidos.map((pd) => ['Pedido', `${pd.codigo} · ${pd.titulo}`, ROTULO_STATUS_PEDIDO[pd.status], pd.valorFinal ? formatCurrency(pd.valorFinal) : '']),
              ...suasFaturas.map((f) => ['Gasto', origemFatura(f), rotuloCompetencia(f.competencia), valorDaFatura(f)]),
            ]
          )
        }
      >
        <Printer aria-hidden="true" />
        <span className="hidden sm:inline">Imprimir</span>
      </button>
      <button type="button" onClick={() => setEditando(true)} title="Editar" aria-label="Editar fornecedor" className="btn btn-sm btn-secundario">
        <Pencil aria-hidden="true" />
        <span className="hidden sm:inline">Editar</span>
      </button>
      {fornecedor.ativo ? (
        <button
          type="button"
          onClick={mudarSituacao}
          disabled={mudandoSituacao}
          title="Desativar"
          aria-label="Desativar fornecedor"
          className="btn btn-sm btn-perigo"
        >
          <Power aria-hidden="true" />
          <span className="hidden sm:inline">Desativar</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={mudarSituacao}
          disabled={mudandoSituacao}
          title="Reativar"
          aria-label="Reativar fornecedor"
          className="btn btn-sm btn-secundario"
        >
          <RotateCcw aria-hidden="true" />
          <span className="hidden sm:inline">Reativar</span>
        </button>
      )}
    </>
  );

  return (
    <>
      <Janela
        tamanho="ficha"
        titulo={fornecedor.nome}
        subtitulo={
          <>
            <span className={`selo ${fornecedor.ativo ? 'selo-ok' : 'selo-neutro'} mr-2`}>{fornecedor.ativo ? 'Ativo' : 'Inativo'}</span>
            {resumoVinculos(vinculos)}
          </>
        }
        icone={<Building2 className="ico" />}
        idTitulo="ficha-fornecedor-titulo"
        acoes={acoes}
        onFechar={fechar}
        faixa={<Abas itens={abas} ativa={aba} onMudar={setAba} rotulo="Seções do fornecedor" />}
      >
        {erro && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800" role="alert">
            {erro}
          </p>
        )}

        {aba === 'resumo' && (
          <>
            {/* Seção 50: o principal em cartões (mesmo padrão do topo do chamado) */}
            <GradeInfo>
              <CartaoInfo rotulo="Custo mensal hoje">{formatCurrency(totalMensal)}</CartaoInfo>
              <CartaoInfo rotulo="Contato">
                {fornecedor.contato || fornecedor.telefone || fornecedor.email || 'Sem contato informado'}
                {fornecedor.contato && fornecedor.telefone && <span className="block texto-aux font-normal">{fornecedor.telefone}</span>}
              </CartaoInfo>
              {fornecedor.cnpj && <CartaoInfo rotulo="CNPJ"><span className="font-mono">{fornecedor.cnpj}</span></CartaoInfo>}
            </GradeInfo>
            <section className="cartao space-y-3 p-4">
              <h3 className="secao-titulo">Cadastro</h3>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
                <Dado rotulo="Telefone">{fornecedor.telefone || undefined}</Dado>
                <Dado rotulo="E-mail">
                  {fornecedor.email ? (
                    <a href={`mailto:${fornecedor.email}`} className="link break-all">
                      {fornecedor.email}
                    </a>
                  ) : undefined}
                </Dado>
                <Dado rotulo="Site" className="sm:col-span-2">
                  {linkSite ? (
                    <a href={linkSite} target="_blank" rel="noopener noreferrer" className="link break-all">
                      {site}
                    </a>
                  ) : undefined}
                </Dado>
                <Dado rotulo="Endereço">{[fornecedor.endereco, fornecedor.cidade, fornecedor.uf, fornecedor.cep].filter(Boolean).join(' · ') || undefined}</Dado>
                <Dado rotulo="Tipo">{fornecedor.tipo || undefined}</Dado>
                <Dado rotulo="Chave Pix">{fornecedor.chavePix || undefined}</Dado>
                <Dado rotulo="Banco / agência / conta">{[fornecedor.banco, fornecedor.agencia, fornecedor.conta].filter(Boolean).join(' · ') || undefined}</Dado>
                <Dado rotulo="Situação">{fornecedor.ativo ? 'Ativo' : 'Inativo (fora das listas de escolha)'}</Dado>
                <Dado rotulo="Cadastrado em">{formatDate(fornecedor.criadoEm ? fornecedor.criadoEm.slice(0, 10) : undefined)}</Dado>
              </dl>
              {fornecedor.observacoes && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="texto-aux">Observações</p>
                  <p className="whitespace-pre-line text-slate-900">{fornecedor.observacoes}</p>
                </div>
              )}
            </section>

            <section className="cartao space-y-3 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="secao-titulo">De onde vem o custo mensal</h3>
              </div>
              {custoMensal.length === 0 ? (
                <p className="texto-aux">Nenhum contrato vigente nem software com cobrança própria deste fornecedor.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {custoMensal.map((d) => (
                    <li key={`${d.origem}:${d.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="min-w-0 text-slate-700">
                        <span className="text-slate-500">{ROTULO_ORIGEM[d.origem]} · </span>
                        {d.origem === 'linha' ? (
                          d.nome
                        ) : (
                          <button
                            type="button"
                            onClick={() => abrirFicha({ tipo: d.origem === 'contrato' ? 'contrato' : 'software', id: d.id })}
                            className="link text-left"
                          >
                            {d.nome}
                          </button>
                        )}
                      </span>
                      <span className="num text-slate-900">{formatCurrency(d.mensal)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="ajuda">Contratos vigentes e softwares com cobrança própria; anual dividido por 12.</p>
            </section>
          </>
        )}

        {aba === 'contratos' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="texto-aux">Clique no contrato para abrir a ficha.</p>
              <button type="button" onClick={() => setNovoContrato(true)} className="btn btn-sm btn-secundario">
                <Plus aria-hidden="true" /> Novo contrato
              </button>
            </div>
            {seusContratos.length === 0 ? (
              <Vazio>Nenhum contrato deste fornecedor.</Vazio>
            ) : (
              <div className="cartao-tabela">
                <table className="tabela tabela-cartoes">
                  <thead>
                    <tr>
                      <th>Contrato</th>
                      <th>Tipo</th>
                      <th>Vigência</th>
                      <th className="num">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {seusContratos.map((c) => (
                      <tr key={c.id} className={LINHA_CLICAVEL}>
                        <td data-label="Contrato">
                          <button type="button" onClick={() => abrirFicha({ tipo: 'contrato', id: c.id })} className={BOTAO_LINHA}>
                            {c.numero && <span className="mr-2 font-mono">{c.numero}</span>}
                            {c.descricao}
                          </button>
                        </td>
                        <td data-label="Tipo">{ROTULO_TIPO_CONTRATO[c.tipo]}</td>
                        <td data-label="Vigência">
                          <span className="inline-flex flex-wrap items-center gap-2">
                            {c.fim ? `até ${formatDate(c.fim)}` : 'Sem data de fim'}
                            <SeloContrato contrato={c} />
                          </span>
                        </td>
                        <td data-label="Valor" className="num text-slate-800">
                          {formatCurrency(c.valor)}
                          <span className="font-sans text-slate-500">{SUFIXO_PERIODICIDADE[c.periodicidade]}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {aba === 'softwares' && isTIFicha && (
          <div className="flex justify-end">
            <button type="button" onClick={() => setNovoSoftware(true)} className="btn btn-sm btn-secundario">
              <Plus aria-hidden="true" /> Novo software deste fornecedor
            </button>
          </div>
        )}
        {aba === 'softwares' &&
          (seusSoftwares.length === 0 ? (
            <Vazio>Nenhum software com este fornecedor.</Vazio>
          ) : (
            <div className="cartao-tabela">
              <table className="tabela tabela-cartoes">
                <thead>
                  <tr>
                    <th>Software</th>
                    <th>Como é pago</th>
                    <th className="num">Assentos em uso</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {seusSoftwares.map((l) => {
                    const ativa = (l.status || 'ativa') === 'ativa';
                    return (
                      <tr key={l.id} className={ativa ? '' : 'opacity-60'}>
                        <td data-label="Software" className="font-semibold text-slate-900">
                          <button type="button" onClick={() => abrirFicha({ tipo: 'software', id: l.id })} className="link text-left">
                            {l.nome}
                          </button>
                        </td>
                        <td data-label="Como é pago">{ROTULO_FORMA_COBRANCA[formaCobrancaDe(l, contratos)]}</td>
                        <td data-label="Assentos em uso" className="num">
                          {l.colaboradoresIds.length}/{l.assentosTotais}
                        </td>
                        <td data-label="Situação">
                          <span className={`selo ${ativa ? 'selo-ok' : 'selo-neutro'}`}>{ativa ? 'Ativo' : 'Inativo'}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}

        {aba === 'equipamentos' &&
          (seusEquipamentos.length === 0 ? (
            <Vazio>Nenhum equipamento com este fornecedor.</Vazio>
          ) : (
            <div className="cartao-tabela">
              <table className="tabela tabela-cartoes">
                <thead>
                  <tr>
                    <th>Patrimônio</th>
                    <th>Equipamento</th>
                    <th>Marca / modelo</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {seusEquipamentos.map((a) => (
                    <tr key={a.id} className={a.status === 'descartado' ? 'opacity-60' : ''}>
                      <td data-label="Patrimônio" className="font-mono font-semibold">
                        <button type="button" onClick={() => abrirFicha({ tipo: 'ativo', id: a.id })} className="link text-left">
                          {a.tag}
                        </button>
                      </td>
                      <td data-label="Equipamento">{a.nome}</td>
                      <td data-label="Marca / modelo">{`${a.marca} ${a.modelo}`.trim() || '-'}</td>
                      <td data-label="Situação">
                        <span className={`selo ${SELO_STATUS_ATIVO[a.status] || 'selo-neutro'}`}>{rotuloSituacao(a)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {aba === 'pedidos' &&
          (seusPedidos.length === 0 ? (
            <Vazio>Nenhum pedido de compra deste fornecedor.</Vazio>
          ) : (
            <div className="cartao-tabela">
              <table className="tabela tabela-cartoes">
                <thead>
                  <tr>
                    <th>Pedido</th>
                    <th>Situação</th>
                    <th>Compra</th>
                    <th className="num">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {seusPedidos.map((pd) => (
                    <tr key={pd.id} className={LINHA_CLICAVEL}>
                      <td data-label="Pedido">
                        <button type="button" onClick={() => abrirFicha({ tipo: 'pedido', id: pd.id })} className={BOTAO_LINHA}>
                          <span className="mr-2 font-mono">{pd.codigo}</span>
                          {pd.titulo}
                        </button>
                      </td>
                      <td data-label="Situação">
                        <span className={`selo ${SELO_STATUS_PEDIDO[pd.status]}`}>{ROTULO_STATUS_PEDIDO[pd.status]}</span>
                      </td>
                      <td data-label="Compra">{pd.dataCompra ? formatDate(pd.dataCompra) : '—'}{pd.numeroNf ? ` · NF ${pd.numeroNf}` : ''}</td>
                      <td data-label="Valor" className="num">{pd.valorFinal ? formatCurrency(pd.valorFinal) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {aba === 'faturas' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="texto-aux">Gastos dos contratos e softwares deste fornecedor, com a nota fiscal de cada um. Para lançar um gasto, abra o contrato ou o software.</p>
              <span className="texto-aux">
                Realizado em {ano}: <span className="num font-semibold text-slate-900">{formatCurrency(suasFaturas.filter((f) => f.competencia.startsWith(String(ano)) && situacaoDoGasto(f, agora) === 'realizado').reduce((s, f) => s + valorEfetivo(f), 0))}</span>
              </span>
            </div>
            {suasFaturas.length > 0 && (
              <Busca id="fornecedor-gastos-busca" valor={buscaGastoFicha} onMudar={setBuscaGastoFicha} placeholder="Buscar código do pedido, nota fiscal, fornecedor ou valor..." />
            )}
            {suasFaturas.length === 0 ? (
              <Vazio>Nenhum gasto lançado.</Vazio>
            ) : faturasExibidas.length === 0 ? (
              <Vazio>Nenhum gasto encontrado para “{buscaGastoFicha.trim()}”. Confira o código do pedido, o número da nota, o fornecedor ou o valor.</Vazio>
            ) : (
              <div className="cartao-tabela">
                <table className="tabela tabela-cartoes">
                  <thead>
                    <tr>
                      <th>Origem</th>
                      <th>Nota fiscal</th>
                      <th>Data</th>
                      <th className="num">Valor</th>
                      <th>Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {faturasExibidas.map((f) => {
                      const situacao = situacaoDoGasto(f, agora);
                      return (
                        <tr key={f.id} className={situacao === 'cancelado' ? 'opacity-60' : ''}>
                          <td data-label="Origem" className="font-semibold text-slate-900">
                            {f.pedidoId ? (
                              <button type="button" onClick={() => abrirFicha({ tipo: 'pedido', id: f.pedidoId as string })} className="link text-left">
                                {origemFatura(f)}
                              </button>
                            ) : f.contratoId ? (
                              <button type="button" onClick={() => abrirFicha({ tipo: 'contrato', id: f.contratoId as string })} className="link text-left">
                                {origemFatura(f)}
                              </button>
                            ) : f.licencaId ? (
                              <button type="button" onClick={() => abrirFicha({ tipo: 'software', id: f.licencaId as string })} className="link text-left">
                                {origemFatura(f)}
                              </button>
                            ) : (
                              origemFatura(f)
                            )}
                          </td>
                          <td data-label="Nota fiscal">
                            <span className="inline-flex items-center gap-1">
                              <span className="font-mono break-all">{f.numeroDocumento || 'Sem número'}</span>
                              {f.arquivoCaminho ? (
                                <BotaoArquivo caminho={f.arquivoCaminho} rotulo={`Abrir a nota do gasto de ${rotuloCompetencia(f.competencia)}`} onErro={() => undefined} />
                              ) : (
                                <span className="texto-aux">· sem arquivo</span>
                              )}
                            </span>
                          </td>
                          <td data-label="Data">{rotuloCompetencia(f.competencia)}</td>
                          <td data-label="Valor" className="num text-slate-800">
                            {valorDaFatura(f)}
                          </td>
                          <td data-label="Situação">
                            <span className={`selo ${SELO_SITUACAO[situacao]}`}>
                              {situacao === 'realizado' && <CheckCircle2 aria-hidden="true" />}
                              {ROTULO_SITUACAO_GASTO[situacao]}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Janela>

      {/* Janelas por cima da ficha: fora dela, para o fundo desfocado não prender a nova na rolagem */}
      {editando && <FornecedorFormModal fornecedor={fornecedor} onClose={() => setEditando(false)} />}
      {novoContrato && <ContratoFormModal contrato={null} inicial={{ fornecedorId: fornecedor.id }} onClose={() => setNovoContrato(false)} />}
      {novoSoftware && <SoftwareFormModal fornecedorInicial={fornecedor.id} onClose={() => setNovoSoftware(false)} />}
    </>
  );
};
