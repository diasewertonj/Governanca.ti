import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Paperclip, Pencil, Plus, Receipt, Trash2, Upload, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import type { Asset, CategoriaDespesa, Fatura, PeriodicidadeContrato, StatusFatura } from '../../types/index.ts';
import type { FichaAberta } from '../../utils/fichas.ts';
import { LIMITE_CAPITALIZACAO_PADRAO, naturezaDoLancamento } from '../../utils/gestaoFinanceira.ts';
import { ROTULO_SITUACAO_GASTO, situacaoDoGasto, type SituacaoGasto } from '../../utils/custosTi.ts';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { TIPOS_ARQUIVO_ACEITOS, linkTemporarioDb, mensagemDeErro, validarArquivo } from '../../services/supabaseDb.ts';
import { formatCurrency, isoLocal } from '../../utils/formatters.ts';
import { normalizar } from '../../utils/processos.ts';
import {
  competenciaDe,
  faturasDoAlvo,
  opcoesCompetencia,
  proximaCompetencia,
  rotuloCompetencia,
  validarFatura,
  vencimentoSugerido,
  type AlvoFatura,
} from '../../utils/faturas.ts';
import { CLASSE_ARQUIVO, CLASSE_CAMPO, CLASSE_ROTULO } from '../comum/campos.ts';
import { nomeContrato } from '../../utils/contratos.ts';
import { buscaGasto, formaCobrancaDe, ROTULO_CATEGORIA, valorEfetivo } from '../../utils/financeiro.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { CampoMoeda } from '../ui/Campos.tsx';
import { Janela } from '../ui/Janela.tsx';
import { MenuAcoes } from '../ui/MenuAcoes.tsx';
import { Busca, Vazio } from '../ui/Tela.tsx';

interface FaturasSecaoProps {
  /** Licença OU contrato dono dos gastos. Sem alvo = tela Gastos e notas fiscais (todos, com filtros) */
  alvo?: AlvoFatura;
  /** Cobrança anual sugere a competência do ano seguinte */
  periodicidade?: PeriodicidadeContrato;
  /** Valor cadastrado (licença: valor mensal; contrato: valor), sugerido no gasto novo */
  valorPadrao?: number;
  /** Tela Gastos e notas fiscais: lista já filtrada pela tela */
  listaGlobal?: Fatura[];
  /** Quando informado, não deixa lançar gasto aqui e explica onde lançar */
  bloqueioLancamento?: string;
  /** Nome da origem calculado pela tela (Compras usa o resumo de contratos) */
  nomeOrigem?: (f: Fatura) => string;
  /** Fornecedor do gasto calculado pela tela (Compras usa o resumo de contratos) */
  fornecedorDe?: (f: Fatura) => string | undefined;
}

/** Moeda estrangeira em uma linha só ("US$ 780,00 · R$ 4.300,00") */
const textoValor = (f: Fatura) => {
  const reais = formatCurrency(valorEfetivo(f));
  return f.moeda && f.moeda !== 'BRL' && f.valorMoeda != null ? `${formatCurrency(f.valorMoeda, f.moeda)} · ${reais}` : reais;
};

/** Clipe que abre o arquivo da nota (só aparece quando há arquivo) */
export const BotaoArquivo: React.FC<{ caminho: string; rotulo: string; onErro: (msg: string) => void }> = ({ caminho, rotulo, onErro }) => (
  <button
    type="button"
    title={rotulo}
    aria-label={rotulo}
    className="btn-icone"
    onClick={async () => {
      onErro('');
      try {
        window.open(await linkTemporarioDb(caminho), '_blank', 'noopener');
      } catch (err) {
        onErro(`Não foi possível abrir o arquivo: ${mensagemDeErro(err)}`);
      }
    }}
  >
    <Paperclip aria-hidden="true" />
  </button>
);

/** Selo de situação do gasto (padrão único: ok / atenção / problema / neutro) */
export const SELO_SITUACAO: Record<SituacaoGasto, string> = {
  previsto: 'selo-atencao',
  realizado: 'selo-ok',
  cancelado: 'selo-neutro',
};

/**
 * Gastos de uma licença, de um contrato, de um equipamento ou de um fornecedor (e a tela
 * Gastos e notas fiscais). Mostra nota, data, fornecedor, valor, situação e o arquivo da nota.
 * O Nexus não controla pagamento: a situação é derivada da competência. Compras só consulta.
 */
export const FaturasSecao: React.FC<FaturasSecaoProps> = ({ alvo, periodicidade = 'mensal', valorPadrao = 0, bloqueioLancamento, listaGlobal, nomeOrigem, fornecedorDe }) => {
  const { faturas, currentRole, cancelarFatura, excluirFatura, contratos, licenses, fornecedores, assets, abrirFicha } = useApp();
  const [editando, setEditando] = useState<Fatura | null>(null);
  const [lancando, setLancando] = useState(false);
  // Nota de um gasto já lançado sem arquivo: janela própria, só sobe ao clicar em "Enviar"
  const [anexando, setAnexando] = useState<Fatura | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const { pedidos: pedidosCompra } = useCompras();
  const { linhas } = useRecursos();

  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  // Compras vê os gastos dos pedidos (a RLS só entrega esses), sem alterar
  if (!isTI && currentRole !== 'compras') return null;

  const lista = alvo ? faturasDoAlvo(faturas, alvo) : listaGlobal || faturas;
  const origem = (f: Fatura) => {
    if (nomeOrigem) return nomeOrigem(f);
    if (f.pedidoId) {
      const p = pedidosCompra.find((x) => x.id === f.pedidoId);
      return p ? `Pedido ${p.codigo}` : 'Pedido de compra';
    }
    if (f.contratoId) {
      const c = contratos.find((x) => x.id === f.contratoId);
      return c ? nomeContrato(c) : 'Contrato';
    }
    if (f.linhaId) return `Linha ${linhas.find((l) => l.id === f.linhaId)?.numero || ''}`.trim();
    if (ehAvulsa(f)) return f.descricao || 'Gasto avulso';
    return licenses.find((l) => l.id === f.licencaId)?.nome || 'Licença';
  };
  const agora = new Date();
  const ano = agora.getFullYear();
  const realizadoNoAno = lista
    .filter((f) => f.competencia.startsWith(String(ano)) && situacaoDoGasto(f, agora) === 'realizado')
    .reduce((s, f) => s + valorEfetivo(f), 0);

  // Fornecedor do gasto (a tela pode calcular; senão, pelo pedido, contrato ou licença)
  const fornecedorDaFatura = (f: Fatura): string | undefined =>
    fornecedorDe
      ? fornecedorDe(f)
      : f.fornecedorId ||
        (f.pedidoId
          ? pedidosCompra.find((p) => p.id === f.pedidoId)?.fornecedorId
          : f.contratoId
            ? contratos.find((c) => c.id === f.contratoId)?.fornecedorId
            : licenses.find((l) => l.id === f.licencaId)?.fornecedorId);

  // Busca dentro da ficha (licença/contrato): pedido, nota, fornecedor ou valor.
  // Na tela Gastos e notas fiscais a busca já vem da tela (listaGlobal filtrada).
  const listaExibida = listaGlobal
    ? lista
    : lista.filter((f) =>
        buscaGasto(
          busca,
          [origem(f), fornecedores.find((x) => x.id === fornecedorDaFatura(f))?.nome, f.numeroDocumento, f.descricao, f.competencia.slice(0, 7)],
          valorEfetivo(f)
        )
      );

  // Tudo leva ao item: a origem abre a ficha do contrato, do software, do pedido ou do equipamento
  const fichaDaOrigem = (f: Fatura): FichaAberta | undefined => {
    if (f.pedidoId) return pedidosCompra.some((p) => p.id === f.pedidoId) ? { tipo: 'pedido', id: f.pedidoId } : undefined;
    if (f.contratoId) return contratos.some((c) => c.id === f.contratoId) ? { tipo: 'contrato', id: f.contratoId } : undefined;
    if (f.licencaId) return licenses.some((l) => l.id === f.licencaId) ? { tipo: 'software', id: f.licencaId } : undefined;
    if (f.ativoId && assets.some((a) => a.id === f.ativoId)) return { tipo: 'ativo', id: f.ativoId };
    return undefined;
  };

  // A linha abre a edição do gasto, quando a pessoa pode editar (Compras só consulta)
  const podeEditar = (f: Fatura) => f.status !== 'cancelada' && !f.pedidoId && isTI;
  const abrirEdicao = (f: Fatura) => {
    setLancando(false);
    setEditando(f);
  };

  const cancelar = async (f: Fatura) => {
    // A3-06: compra registrada errada se desfaz pelo pedido (cancelar só o gasto o deixa como comprado)
    const compra = pedidosCompra.find((p) => p.id === f.pedidoId && p.status === 'comprado' && !p.recebidoEm && p.itens.every((i) => !i.quantidadeRecebida));
    const ok = await confirmar({
      titulo: `Cancelar o gasto de ${rotuloCompetencia(f.competencia)}?`,
      mensagem: `Ele sai dos totais e fica no histórico como cancelado. Não dá para desfazer: lance outro se precisar.${
        compra ? ` O pedido ${compra.codigo} continua como Comprado: se a compra foi registrada errada, use "Desfazer compra" na ficha dele (Compras ou o administrador), que cancela o gasto junto.` : ''
      }`,
      confirmar: 'Cancelar gasto',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (!ok) return;
    const falha = await cancelarFatura(f.id);
    setErro(falha ? `Não foi possível cancelar: ${falha}` : '');
  };

  const excluir = async (f: Fatura) => {
    const ok = await confirmar({
      titulo: `Excluir o gasto de ${rotuloCompetencia(f.competencia)}?`,
      mensagem:
        `Ele é apagado e sai da lista e dos totais${f.arquivoCaminho ? ', junto com a nota anexada' : ''}. Não dá para desfazer.` +
        (f.status !== 'cancelada' ? ' Para só tirar dos totais e manter o registro, prefira Cancelar gasto.' : ''),
      confirmar: 'Excluir',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (ok) excluirFatura(f.id);
  };

  const alvoDaFatura = (f: Fatura): AlvoFatura | undefined =>
    f.contratoId ? { contratoId: f.contratoId } : f.licencaId ? { licencaId: f.licencaId } : undefined;
  const alvoEditando = editando ? alvoDaFatura(editando) : undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="secao-titulo inline-flex items-center gap-2">
          <Receipt className="ico-sm" aria-hidden="true" />
          Gastos ({listaExibida.length}{busca.trim() && listaExibida.length !== lista.length ? ` de ${lista.length}` : ''})
        </h3>
        <div className="flex flex-wrap items-center gap-3">
          {alvo && (
            <span className="texto-aux">
              Realizado em {ano}: <span className="num font-semibold text-slate-900">{formatCurrency(realizadoNoAno)}</span>
            </span>
          )}
          {!bloqueioLancamento && isTI && (
            <button
              type="button"
              onClick={() => {
                setEditando(null);
                setLancando(true);
              }}
              className="btn btn-sm btn-primario"
            >
              <Plus aria-hidden="true" /> Lançar gasto
            </button>
          )}
        </div>
      </div>

      {bloqueioLancamento && <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 texto-aux">{bloqueioLancamento}</p>}

      {!listaGlobal && lista.length > 0 && (
        <Busca id="faturas-busca" valor={busca} onMudar={setBusca} placeholder="Buscar código do pedido, nota fiscal, fornecedor ou valor..." />
      )}

      {lista.length === 0 ? (
        <Vazio>Nenhum gasto lançado.</Vazio>
      ) : listaExibida.length === 0 ? (
        <Vazio>Nenhum gasto encontrado para “{busca.trim()}”. Confira o código do pedido, o número da nota, o fornecedor ou o valor.</Vazio>
      ) : (
        <div className="cartao-tabela">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                {!alvo && <th>Origem</th>}
                <th>Nota fiscal</th>
                <th>Data</th>
                <th>Fornecedor</th>
                <th className="num">Valor</th>
                <th>Situação</th>
                <th className="col-acoes">Ações</th>
              </tr>
            </thead>
            <tbody>
              {listaExibida.map((f) => {
                const situacao = situacaoDoGasto(f, agora);
                const comp = rotuloCompetencia(f.competencia);
                const editavel = podeEditar(f);
                const ficha = !alvo ? fichaDaOrigem(f) : undefined;
                const fornId = fornecedorDaFatura(f);
                const forn = fornId ? fornecedores.find((x) => x.id === fornId) : undefined;
                const nome = origem(f) || 'Gasto avulso';
                return (
                  <tr
                    key={f.id}
                    onClick={(e) => {
                      // Botões, links e caixas da linha fazem a própria ação
                      if (!editavel || (e.target as HTMLElement).closest('button, a, input, select, label, textarea')) return;
                      abrirEdicao(f);
                    }}
                    className={`${editavel ? 'cursor-pointer hover:bg-slate-50/70' : ''} ${situacao === 'cancelado' ? 'opacity-60' : ''}`}
                  >
                    {!alvo && (
                      <td data-label="Origem" className="min-w-64">
                        {ficha ? (
                          <button type="button" onClick={() => abrirFicha(ficha)} className="link text-left">
                            {nome}
                          </button>
                        ) : (
                          <span className="font-semibold text-slate-900">{nome}</span>
                        )}
                      </td>
                    )}
                    <td data-label="Nota fiscal">
                      <span className="inline-flex items-center gap-1">
                        <span className={f.numeroDocumento ? 'font-mono break-all' : 'whitespace-nowrap'}>{f.numeroDocumento || 'Sem número'}</span>
                        {f.arquivoCaminho ? (
                          <BotaoArquivo caminho={f.arquivoCaminho} rotulo={`Abrir a nota do gasto de ${comp}`} onErro={setErro} />
                        ) : (
                          <span className="texto-aux">· sem arquivo</span>
                        )}
                      </span>
                      {f.origemGeracao && f.origemGeracao !== 'manual' && (
                        <span className="mt-1 block font-normal">
                          <SeloGeracao f={f} />
                        </span>
                      )}
                    </td>
                    <td data-label="Data" className="font-semibold text-slate-900">
                      {comp}
                    </td>
                    <td data-label="Fornecedor">
                      {forn ? (
                        <button type="button" onClick={() => abrirFicha({ tipo: 'fornecedor', id: forn.id })} className="link text-left">
                          {forn.nome}
                        </button>
                      ) : (
                        <span className="text-slate-500">Sem fornecedor</span>
                      )}
                    </td>
                    <td data-label="Valor" className="num text-slate-800">
                      {textoValor(f)}
                    </td>
                    <td data-label="Situação">
                      <span className={`selo ${SELO_SITUACAO[situacao]}`}>
                        {situacao === 'realizado' && <CheckCircle2 aria-hidden="true" />}
                        {ROTULO_SITUACAO_GASTO[situacao]}
                      </span>
                    </td>
                    <td data-label="Ações" className="col-acoes">
                      <span className="acoes-linha">
                        <MenuAcoes
                          rotulo={`Mais ações do gasto de ${comp}`}
                          acoes={[
                            { rotulo: 'Editar gasto', icone: <Pencil aria-hidden="true" />, onClick: () => abrirEdicao(f), oculto: !editavel },
                            {
                              rotulo: 'Anexar nota',
                              icone: <Paperclip aria-hidden="true" />,
                              onClick: () => {
                                setErro('');
                                setAnexando(f);
                              },
                              oculto: !!f.arquivoCaminho || !isTI,
                            },
                            {
                              rotulo: 'Cancelar gasto',
                              icone: <XCircle aria-hidden="true" />,
                              onClick: () => void cancelar(f),
                              oculto: !(f.status !== 'cancelada' && isTI),
                            },
                            {
                              rotulo: 'Excluir gasto',
                              icone: <Trash2 aria-hidden="true" />,
                              onClick: () => void excluir(f),
                              perigo: true,
                              oculto: !(currentRole === 'ti_admin' && !f.pedidoId),
                            },
                          ]}
                        />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}

      {/* Lançar / editar em janela própria. Em portal: a seção pode estar dentro de uma ficha
          (janela com fundo desfocado), que prenderia a janela nova na rolagem dela. */}
      {editando
        ? createPortal(
            <FormFatura
              key={editando.id}
              alvo={alvoEditando}
              periodicidade={periodicidade}
              valorPadrao={editando.valor}
              doMesmoAlvo={alvoEditando ? faturasDoAlvo(faturas, alvoEditando) : []}
              editando={editando}
              onFechar={() => setEditando(null)}
            />,
            document.body
          )
        : lancando && !bloqueioLancamento && isTI
          ? createPortal(
              <FormFatura alvo={alvo} periodicidade={periodicidade} valorPadrao={valorPadrao} doMesmoAlvo={lista} onFechar={() => setLancando(false)} />,
              document.body
            )
          : null}
      {anexando && createPortal(<JanelaAnexo fatura={anexando} onFechar={() => setAnexando(null)} />, document.body)}
    </div>
  );
};


/** Anexar a nota de um gasto já lançado (vem do menu de ações) */
const JanelaAnexo: React.FC<{ fatura: Fatura; onFechar: () => void }> = ({ fatura, onFechar }) => {
  const { anexarArquivoFatura } = useApp();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  useRegistrarPendencias(`fatura-arquivo:${fatura.id}`, arquivo ? ['Nota do gasto não enviada'] : []);
  const id = `fatura-arq-${fatura.id}`;

  const escolher = (f: File | undefined) => {
    if (!f) return;
    const msg = validarArquivo(f);
    setErro(msg || '');
    setArquivo(msg ? null : f);
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!arquivo || enviando) return;
    setEnviando(true);
    // Sobe para faturas/<id>/ (nota do gasto) e grava o caminho; se falhar, o aviso de erro explica
    const ok = await anexarArquivoFatura(fatura.id, arquivo);
    setEnviando(false);
    if (ok) onFechar();
    else setErro('Não foi possível enviar o arquivo. Tente de novo.');
  };

  return (
    <Janela
      tamanho="p"
      titulo="Anexar nota"
      subtitulo={`Gasto de ${rotuloCompetencia(fatura.competencia)} · ${formatCurrency(valorEfetivo(fatura))}`}
      icone={<Paperclip className="ico" />}
      onFechar={onFechar}
      rodape={
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={onFechar} disabled={enviando} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="submit" form={id} disabled={!arquivo || enviando} className="btn btn-primario">
            <Upload aria-hidden="true" />
            {enviando ? 'Enviando…' : 'Enviar'}
          </button>
        </div>
      }
    >
      <form id={id} onSubmit={enviar} className="space-y-3">
        <div>
          <label htmlFor={`${id}-campo`} className={CLASSE_ROTULO}>
            Arquivo da nota (PDF ou imagem)
          </label>
          <input id={`${id}-campo`} type="file" accept={TIPOS_ARQUIVO_ACEITOS.join(',')} onChange={(e) => escolher(e.target.files?.[0])} className={CLASSE_ARQUIVO} />
        </div>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
      </form>
    </Janela>
  );
};

/**
 * Seção 17 (decisão 11): equipamento comprado sem pedido e sem conta lançada.
 * Mostra "Lançar gasto" já preenchido (fornecedor, NF, valor, área e mês da compra).
 */
export const BotaoContaDoAtivo: React.FC<{ ativo: Asset; compacto?: boolean }> = ({ ativo, compacto }) => {
  const { faturas, currentRole } = useApp();
  const [aberto, setAberto] = useState(false);
  const valor = Number(ativo.fiscal?.valorCompra) || 0;
  if (currentRole !== 'ti_admin' && currentRole !== 'ti_suporte') return null;
  if (!valor || ativo.pedidoId || faturas.some((f) => f.ativoId === ativo.id && f.status !== 'cancelada')) return null;
  const competencia = ativo.fiscal?.dataAquisicao ? `${ativo.fiscal.dataAquisicao.slice(0, 7)}-01` : undefined;
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className={`btn btn-sm ${compacto ? 'btn-secundario' : 'btn-primario'}`} title="Comprado sem pedido e sem gasto lançado: lance para entrar no orçamento e no inventário">
        <Receipt aria-hidden="true" /> Lançar gasto
      </button>
      {aberto &&
        createPortal(
          <FormFatura
            periodicidade="unico"
            valorPadrao={valor}
            doMesmoAlvo={[]}
            avulsaInicial={{
              ativoId: ativo.id,
              fornecedorId: ativo.fornecedorId,
              descricao: `${ativo.tag} · ${ativo.nome}${ativo.fiscal?.numeroNF ? ` (NF ${ativo.fiscal.numeroNF})` : ''}`,
              categoriaDespesa: 'hardware',
              departamentoId: ativo.setorId,
              valor,
              competencia,
            }}
            onFechar={() => setAberto(false)}
          />,
          document.body
        )}
    </>
  );
};

/** Seção 21: grupos da escolha de origem em "Lançar fatura" */
const GRUPOS_ORIGEM = ['Contratos', 'Licenças', 'Pedidos'] as const;

/** Fatura avulsa: sem contrato, licença ou pedido (seção 17) */
export const ehAvulsa = (f: Pick<Fatura, 'licencaId' | 'contratoId' | 'pedidoId'> & Partial<Pick<Fatura, 'linhaId'>>) =>
  !f.licencaId && !f.contratoId && !f.pedidoId && !f.linhaId;

/** Seção 26: selo de como a fatura nasceu (a lançada à mão "do mês" fica sem selo) */
export const SeloGeracao: React.FC<{ f: Pick<Fatura, 'origemGeracao' | 'motivoAdicional'> }> = ({ f }) =>
  f.origemGeracao === 'automatica' ? (
    <span className="selo selo-info" title="Criada pelo sistema a partir do contrato, software ou linha">Automática</span>
  ) : f.origemGeracao === 'adicional' ? (
    <span className="selo selo-atencao" title={f.motivoAdicional ? `Motivo: ${f.motivoAdicional}` : undefined}>
      Adicional{f.motivoAdicional ? `: ${f.motivoAdicional}` : ''}
    </span>
  ) : null;

/** Dados que já vêm preenchidos na avulsa (ex.: "lançar gasto" da ficha do ativo) */
export type AvulsaInicial = Partial<Pick<Fatura, 'fornecedorId' | 'descricao' | 'categoriaDespesa' | 'departamentoId' | 'ativoId' | 'valor' | 'competencia'>>;

/** Janela de fatura nova (ou edição), já preenchida com a próxima competência, o valor e o vencimento no dia 10 */
export const FormFatura: React.FC<{
  alvo?: AlvoFatura; // sem alvo: Gastos e notas fiscais escolhe licença, contrato ou avulsa
  periodicidade: PeriodicidadeContrato;
  valorPadrao: number;
  doMesmoAlvo: Fatura[];
  editando?: Fatura;
  /** Abre já como avulsa, com estes dados */
  avulsaInicial?: AvulsaInicial;
  onFechar: () => void;
}> = ({ alvo: alvoFixo, periodicidade, valorPadrao, doMesmoAlvo: doMesmoAlvoFixo, editando, avulsaInicial, onFechar }) => {
  const { cadastrarFatura, editarFatura, anexarArquivoFatura, faturas, contratos, licenses, fornecedores, departments, settings } = useApp();
  const [salvando, setSalvando] = useState(false);
  // Seção 6: em Gastos e notas fiscais a pessoa escolhe de quem é a fatura (licença paga por contrato vai para o contrato)
  // Seção 17: ou "avulsa" (fornecedor + descrição), para o que não tem contrato, licença nem pedido
  const [alvoEscolhido, setAlvoEscolhido] = useState(avulsaInicial || (editando && ehAvulsa(editando)) ? 'avulsa' : '');
  const avulsa = !alvoFixo && alvoEscolhido === 'avulsa';
  const [fornecedorId, setFornecedorId] = useState(editando?.fornecedorId || avulsaInicial?.fornecedorId || '');
  const [descricao, setDescricao] = useState(editando?.descricao || avulsaInicial?.descricao || '');
  const [categoria, setCategoria] = useState<CategoriaDespesa>(editando?.categoriaDespesa || avulsaInicial?.categoriaDespesa || 'outros');
  const [departamentoId, setDepartamentoId] = useState(editando?.departamentoId || avulsaInicial?.departamentoId || '');
  const [naturezaManual, setNaturezaManual] = useState<'' | 'capex' | 'opex'>(editando?.naturezaManual && editando.natureza ? editando.natureza : '');
  const [naturezaMotivo, setNaturezaMotivo] = useState(editando?.naturezaMotivo || '');
  const limite = settings.premissasFinanceiras?.limiteCapitalizacao ?? LIMITE_CAPITALIZACAO_PADRAO;
  const alvo: AlvoFatura | undefined =
    alvoFixo ||
    (alvoEscolhido.startsWith('c:')
      ? { contratoId: alvoEscolhido.slice(2) }
      : alvoEscolhido.startsWith('l:')
        ? { licencaId: alvoEscolhido.slice(2) }
        : undefined);
  // Seção 21: pedido comprado cuja fatura foi cancelada pode ganhar fatura nova aqui
  const { pedidos: pedidosCompra } = useCompras();
  const pedidoId = !alvoFixo && alvoEscolhido.startsWith('p:') ? alvoEscolhido.slice(2) : '';
  const pedidoEscolhido = pedidoId ? pedidosCompra.find((p) => p.id === pedidoId) : undefined;
  const doMesmoAlvo = alvoFixo ? doMesmoAlvoFixo : alvo ? faturasDoAlvo(faturas, alvo) : pedidoId ? faturas.filter((f) => f.pedidoId === pedidoId) : [];
  // Seção 21: em Gastos e notas fiscais a competência padrão é o mês atual; na ficha, a próxima da sequência
  const [sugerida] = useState(() => editando?.competencia || (alvoFixo ? proximaCompetencia(doMesmoAlvo, periodicidade) : competenciaDe(isoLocal(new Date()))));
  const [filtroOrigem, setFiltroOrigem] = useState('');
  // Origens possíveis, em grupos: contratos ativos, licenças com cobrança própria e pedidos comprados sem fatura
  const opcoesOrigem: { grupo: (typeof GRUPOS_ORIGEM)[number]; valor: string; nome: string; valorPadrao?: number }[] = [
    ...contratos.filter((c) => c.status !== 'encerrado').map((c) => ({ grupo: 'Contratos' as const, valor: `c:${c.id}`, nome: nomeContrato(c), valorPadrao: c.valor })),
    ...licenses
      .filter((l) => l.status !== 'inativa' && formaCobrancaDe(l, contratos) === 'propria')
      .map((l) => ({ grupo: 'Licenças' as const, valor: `l:${l.id}`, nome: l.nome, valorPadrao: l.valorMensal })),
    ...pedidosCompra
      .filter((p) => (p.status === 'comprado' || p.status === 'recebido') && !p.semValores && !faturas.some((f) => f.pedidoId === p.id && f.status !== 'cancelada'))
      .map((p) => ({ grupo: 'Pedidos' as const, valor: `p:${p.id}`, nome: `${p.codigo} · ${p.titulo}`, valorPadrao: p.valorFinal })),
  ];
  const [competencia, setCompetencia] = useState(avulsaInicial?.competencia || sugerida);
  const [valor, setValor] = useState<number | undefined>(editando?.valor ?? avulsaInicial?.valor ?? valorPadrao);
  const naturezaAuto = naturezaDoLancamento({ categoria, valorUnitario: valor || 0 }, limite);
  const [vencimento, setVencimento] = useState(() => editando?.vencimento || vencimentoSugerido(sugerida));
  // O Nexus não controla pagamento: todo gasto novo nasce previsto e vira realizado sozinho
  const status: Exclude<StatusFatura, 'cancelada'> = 'a_pagar';
  const [numeroDocumento, setNumeroDocumento] = useState(editando?.numeroDocumento || '');
  const [observacoes, setObservacoes] = useState(editando?.observacoes || '');
  const [moeda, setMoeda] = useState(editando?.moeda || 'BRL');
  const [valorMoeda, setValorMoeda] = useState(editando?.valorMoeda != null ? String(editando.valorMoeda) : '');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState('');
  // Seção 26: a fatura do mês nasce sozinha; à mão, o normal é a adicional (multa, ajuste, cobrança extra)
  const [tipoLancamento, setTipoLancamento] = useState<'mes' | 'adicional'>('mes');
  const [motivoAdicional, setMotivoAdicional] = useState('');
  const regulares = doMesmoAlvo.filter((f) => f.origemGeracao !== 'adicional');
  const mesJaTemFatura = regulares.some((f) => f.id !== editando?.id && f.status !== 'cancelada' && f.competencia === competencia);
  const podeSerAdicional = !editando && !avulsa;
  const adicional = podeSerAdicional && (tipoLancamento === 'adicional' || mesJaTemFatura);

  const chave = editando ? `editar:${editando.id}` : avulsaInicial?.ativoId ? `ativo:${avulsaInicial.ativoId}` : alvo?.licencaId ? `licenca:${alvo.licencaId}` : alvo?.contratoId ? `contrato:${alvo.contratoId}` : 'nova';
  const valores = JSON.stringify([competencia, valor, vencimento, numeroDocumento, observacoes, fornecedorId, descricao, categoria, departamentoId, naturezaManual]);
  const [valoresIniciais] = useState(valores);
  const pendenciasFatura = valores !== valoresIniciais || arquivo ? [editando ? 'Edição do gasto não salva' : 'Gasto novo não lançado'] : [];
  useRegistrarPendencias(`fatura:${chave}`, pendenciasFatura);
  const cancelarDigitacao = () => {
    void confirmarDescarte(pendenciasFatura).then((ok) => ok && onFechar());
  };

  const nomeAlvo = (() => {
    if (avulsa) return 'Gasto avulso (sem contrato, licença ou pedido)';
    if (pedidoEscolhido) return `Pedido ${pedidoEscolhido.codigo} · ${pedidoEscolhido.titulo}`;
    if (editando?.linhaId) return 'Linha telefônica';
    if (!alvo) return 'Escolha a origem do gasto';
    if (alvo.contratoId) {
      const c = contratos.find((x) => x.id === alvo.contratoId);
      return c ? `Contrato ${nomeContrato(c)}` : 'Contrato';
    }
    return licenses.find((l) => l.id === alvo.licencaId)?.nome || 'Licença';
  })();

  const mudarCompetencia = (nova: string) => {
    setCompetencia(nova);
    if (!editando) setVencimento(vencimentoSugerido(nova));
  };

  const escolherArquivo = (f: File | undefined) => {
    if (!f) return;
    const msg = validarArquivo(f);
    setErro(msg || '');
    setArquivo(msg ? null : f);
  };

  // Lote 1: só fecha depois do banco confirmar; se recusar, o digitado continua aqui
  const lancar = async (e: React.FormEvent) => {
    e.preventDefault();
    // A janela fica em portal, mas o React ainda propaga o "submit" pela árvore: não deixa chegar a um formulário de fora
    e.stopPropagation();
    if (salvando) return;
    // Na edição a origem já está gravada (a da linha não tem seletor)
    if (!editando && !alvo && !avulsa && !pedidoId) return setErro('Escolha a origem do gasto (contrato, licença, pedido ou avulso).');
    if (avulsa && !fornecedorId) return setErro('Gasto avulso: escolha o fornecedor.');
    if (avulsa && descricao.trim().length < 3) return setErro('Gasto avulso: descreva o que foi comprado ou contratado.');
    if (naturezaManual && naturezaManual !== naturezaAuto && naturezaMotivo.trim().length < 3)
      return setErro('Você trocou a natureza (CAPEX/OPEX) sugerida: informe o motivo.');
    const extrasAvulsa: Partial<Fatura> = avulsa
      ? {
          fornecedorId,
          descricao: descricao.trim(),
          categoriaDespesa: categoria,
          departamentoId: departamentoId || undefined,
          ativoId: editando?.ativoId || avulsaInicial?.ativoId,
          natureza: naturezaManual || naturezaAuto,
          naturezaManual: !!naturezaManual && naturezaManual !== naturezaAuto,
          naturezaMotivo: naturezaManual && naturezaManual !== naturezaAuto ? naturezaMotivo.trim() : undefined,
        }
      : {};
    if (adicional && motivoAdicional.trim().length < 3) return setErro('Gasto adicional: informe o motivo (ex.: multa, hora extra, ajuste).');
    const dados = {
      ...(alvo || {}),
      ...(pedidoId ? { pedidoId } : {}),
      ...extrasAvulsa,
      ...(adicional ? { origemGeracao: 'adicional' as const, motivoAdicional: motivoAdicional.trim() } : {}),
      moeda: moeda as Fatura['moeda'],
      valorMoeda: moeda !== 'BRL' && valorMoeda !== '' ? Number(valorMoeda) : undefined,
      formaPagamento: editando?.formaPagamento,
      competencia,
      valor: valor ?? Number.NaN,
      vencimento,
      status,
      numeroDocumento: numeroDocumento.trim() || undefined,
      observacoes: observacoes.trim() || undefined,
    };
    // Adicional (novo ou em edição) não disputa a competência; a do mês, só com as outras "do mês"
    const semDisputa = adicional || editando?.origemGeracao === 'adicional';
    const problema = validarFatura({ id: editando?.id || '', ...dados }, semDisputa ? [] : regulares.filter((f) => f.id !== editando?.id));
    if (problema) return setErro(problema);
    // Mesmo mês já lançado do outro lado (na licença e no contrato que a paga): seria contado em dobro
    if (!editando && alvo && !adicional) {
      const mesmoMes = (f: Fatura) => f.status !== 'cancelada' && f.competencia === dados.competencia;
      const contrato = alvo.contratoId ? contratos.find((c) => c.id === alvo.contratoId) : undefined;
      const cobertas = new Set((contrato?.itens || []).map((i) => i.licencaId).filter(Boolean));
      const pagadores = new Set(
        alvo.licencaId ? contratos.filter((c) => c.itens.some((i) => i.licencaId === alvo.licencaId)).map((c) => c.id) : []
      );
      const repetidas = faturas.filter(
        (f) => mesmoMes(f) && ((f.licencaId && cobertas.has(f.licencaId)) || (f.contratoId && pagadores.has(f.contratoId)))
      );
      if (repetidas.length) {
        const onde = repetidas
          .map((f) => (f.contratoId ? nomeContrato(contratos.find((c) => c.id === f.contratoId) || { descricao: 'contrato' }) : licenses.find((l) => l.id === f.licencaId)?.nome || 'licença'))
          .join(', ');
        const ok = await confirmar({
          titulo: 'Este mês já tem gasto lançado',
          mensagem: `${rotuloCompetencia(dados.competencia)} já tem gasto em ${onde}, que cobre o mesmo software. Lançar de novo conta o gasto em dobro nas despesas. Lance só se forem cobranças diferentes.`,
          confirmar: 'Lançar assim mesmo',
          cancelar: 'Voltar',
        });
        if (!ok) return;
      }
    }
    setErro('');
    setSalvando(true);
    if (editando) {
      const falhaEd = await editarFatura(editando.id, {
        competencia: dados.competencia,
        valor: dados.valor,
        vencimento: dados.vencimento,
        numeroDocumento: dados.numeroDocumento,
        observacoes: dados.observacoes,
        moeda: dados.moeda,
        valorMoeda: dados.valorMoeda,
        ...extrasAvulsa,
      });
      setSalvando(false);
      if (falhaEd) return setErro(`Não foi possível salvar: ${falhaEd}`);
      return onFechar();
    }
    const { item: nova, erro: falha } = await cadastrarFatura(dados);
    setSalvando(false);
    if (!nova) return setErro(`Não foi possível lançar: ${falha || 'erro desconhecido'}`);
    if (arquivo) void anexarArquivoFatura(nova.id, arquivo);
    onFechar();
  };

  const id = (campo: string) => `fatura-${chave}-${campo}`;

  return (
    <Janela
      tamanho="p"
      titulo={editando ? `Editar gasto de ${rotuloCompetencia(editando.competencia)}` : 'Lançar gasto'}
      subtitulo={nomeAlvo}
      icone={<Receipt className="ico" />}
      idTitulo="janela-fatura-titulo"
      onFechar={cancelarDigitacao}
      rodape={
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={cancelarDigitacao} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="submit" form={id('form')} disabled={salvando} className="btn btn-primario">
            {salvando ? 'Salvando…' : editando ? 'Salvar' : 'Lançar gasto'}
          </button>
        </div>
      }
    >
      <form id={id('form')} onSubmit={lancar} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {!alvoFixo && !editando && !avulsaInicial && (
            <div className="sm:col-span-2">
              <label htmlFor={id('alvo')} className={CLASSE_ROTULO}>
                Origem do gasto *
              </label>
              {/* Seção 21 (escala): com muitas opções, um filtro acima da lista agrupada */}
              {opcoesOrigem.length > 15 && (
                <input
                  type="search"
                  value={filtroOrigem}
                  onChange={(e) => setFiltroOrigem(e.target.value)}
                  aria-label="Filtrar contratos, licenças e pedidos"
                  placeholder="Filtrar contratos, licenças e pedidos…"
                  className={`${CLASSE_CAMPO} mb-2`}
                />
              )}
              <select
                id={id('alvo')}
                value={alvoEscolhido}
                onChange={(e) => {
                  setAlvoEscolhido(e.target.value);
                  const escolhida = opcoesOrigem.find((o) => o.valor === e.target.value);
                  if (escolhida?.valorPadrao !== undefined) setValor(escolhida.valorPadrao);
                }}
                className={CLASSE_CAMPO}
              >
                <option value="">Escolha a origem do gasto</option>
                <option value="avulsa">Gasto avulso (sem contrato, licença ou pedido)</option>
                {GRUPOS_ORIGEM.map((g) => {
                  const doGrupo = opcoesOrigem.filter((o) => o.grupo === g && (o.valor === alvoEscolhido || !filtroOrigem || normalizar(o.nome).includes(normalizar(filtroOrigem))));
                  return doGrupo.length === 0 ? null : (
                    <optgroup key={g} label={g}>
                      {doGrupo.map((o) => (
                        <option key={o.valor} value={o.valor}>
                          {o.nome}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>
          )}
          {avulsa && (
            <>
              <div>
                <label htmlFor={id('forn')} className={CLASSE_ROTULO}>
                  Fornecedor *
                </label>
                <select id={id('forn')} value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} className={CLASSE_CAMPO}>
                  <option value="">Escolha o fornecedor</option>
                  {fornecedores.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={id('cat')} className={CLASSE_ROTULO}>
                  Categoria *
                </label>
                <select id={id('cat')} value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaDespesa)} className={CLASSE_CAMPO}>
                  {Object.entries(ROTULO_CATEGORIA).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor={id('desc')} className={CLASSE_ROTULO}>
                  O que foi comprado ou contratado *
                </label>
                <input id={id('desc')} value={descricao} onChange={(e) => setDescricao(e.target.value)} className={CLASSE_CAMPO} placeholder="Ex.: conserto da impressora do 2º andar" />
              </div>
              <div>
                <label htmlFor={id('dep')} className={CLASSE_ROTULO}>
                  Setor
                </label>
                <select id={id('dep')} value={departamentoId} onChange={(e) => setDepartamentoId(e.target.value)} className={CLASSE_CAMPO}>
                  <option value="">Sem setor (custo geral de T.I.)</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={id('nat')} className={CLASSE_ROTULO}>
                  Natureza
                </label>
                <select id={id('nat')} value={naturezaManual} onChange={(e) => setNaturezaManual(e.target.value as typeof naturezaManual)} className={CLASSE_CAMPO}>
                  <option value="">Automática: {naturezaAuto.toUpperCase()}</option>
                  <option value="capex">CAPEX (investimento, deprecia)</option>
                  <option value="opex">OPEX (despesa do mês)</option>
                </select>
                <p className="ajuda">CAPEX: equipamento ou licença perpétua a partir de {formatCurrency(limite)}.</p>
              </div>
              {naturezaManual && naturezaManual !== naturezaAuto && (
                <div className="sm:col-span-2">
                  <label htmlFor={id('natmot')} className={CLASSE_ROTULO}>
                    Por que trocar a natureza? *
                  </label>
                  <input id={id('natmot')} value={naturezaMotivo} onChange={(e) => setNaturezaMotivo(e.target.value)} className={CLASSE_CAMPO} />
                </div>
              )}
            </>
          )}
          <div>
            <label htmlFor={id('comp')} className={CLASSE_ROTULO}>
              Competência *
            </label>
            <select id={id('comp')} value={competencia} onChange={(e) => mudarCompetencia(e.target.value)} className={CLASSE_CAMPO}>
              {opcoesCompetencia(sugerida).map((c) => (
                <option key={c} value={c}>
                  {rotuloCompetencia(c)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={id('valor')} className={CLASSE_ROTULO}>
              Valor *
            </label>
            <CampoMoeda id={id('valor')} required valor={valor} onMudar={setValor} className={CLASSE_CAMPO} />
          </div>
          <div>
            <label htmlFor={id('doc')} className={CLASSE_ROTULO}>
              Número da nota fiscal
            </label>
            <input
              id={id('doc')}
              type="text"
              value={numeroDocumento}
              onChange={(e) => setNumeroDocumento(e.target.value)}
              placeholder="Nota fiscal, fatura ou invoice"
              className={`${CLASSE_CAMPO} font-mono`}
            />
          </div>

          <div>
            <label htmlFor={id('moeda')} className={CLASSE_ROTULO}>
              Moeda da cobrança
            </label>
            <select id={id('moeda')} value={moeda} onChange={(e) => setMoeda(e.target.value as 'BRL')} className={CLASSE_CAMPO}>
              <option value="BRL">Real (R$)</option>
              <option value="USD">Dólar (US$)</option>
              <option value="EUR">Euro (€)</option>
            </select>
          </div>
          {moeda !== 'BRL' && (
            <div>
              <label htmlFor={id('vmoeda')} className={CLASSE_ROTULO}>
                Valor em {moeda}
              </label>
              <input
                id={id('vmoeda')}
                type="number"
                min={0}
                step="0.01"
                value={valorMoeda}
                onChange={(e) => setValorMoeda(e.target.value)}
                className={`${CLASSE_CAMPO} font-mono`}
              />
              <p className="ajuda">O campo Valor (R$) é o que saiu da conta, já com IOF.</p>
            </div>
          )}
          {!editando && (
            // Em real, o arquivo fica ao lado da moeda (sem campo sozinho na linha)
            <div className={moeda !== 'BRL' ? 'sm:col-span-2' : ''}>
              <label htmlFor={id('arq')} className={CLASSE_ROTULO}>
                Arquivo da nota (PDF ou imagem)
              </label>
              <input
                id={id('arq')}
                type="file"
                accept={TIPOS_ARQUIVO_ACEITOS.join(',')}
                onChange={(e) => escolherArquivo(e.target.files?.[0])}
                className={CLASSE_ARQUIVO}
              />
            </div>
          )}
          {podeSerAdicional && (
            <fieldset className="sm:col-span-2 space-y-2">
              <legend className={CLASSE_ROTULO}>Tipo de lançamento</legend>
              {mesJaTemFatura ? (
                <p className="ajuda">
                  {rotuloCompetencia(competencia)} já tem o gasto do mês (o sistema gera sozinho). Esta entra como <strong>adicional</strong>.
                </p>
              ) : (
                <label className="inline-flex items-center gap-2 text-slate-700">
                  <input type="checkbox" checked={tipoLancamento === 'adicional'} onChange={(e) => setTipoLancamento(e.target.checked ? 'adicional' : 'mes')} />
                  É adicional (multa, ajuste, cobrança extra) — sem marcar, é o gasto do mês
                </label>
              )}
              {adicional && (
                <div>
                  <label htmlFor={id('motivo')} className={CLASSE_ROTULO}>
                    Motivo do adicional *
                  </label>
                  <input
                    id={id('motivo')}
                    type="text"
                    required
                    minLength={3}
                    value={motivoAdicional}
                    onChange={(e) => setMotivoAdicional(e.target.value)}
                    placeholder="Ex.: multa por atraso, horas extras, ajuste de assentos"
                    className={CLASSE_CAMPO}
                  />
                </div>
              )}
            </fieldset>
          )}
          <div className="sm:col-span-2">
            <label htmlFor={id('obs')} className={CLASSE_ROTULO}>
              Observações
            </label>
            <textarea id={id('obs')} rows={2} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} className={CLASSE_CAMPO} />
          </div>
        </div>

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
      </form>
    </Janela>
  );
};
