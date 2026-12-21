import React, { useEffect, useState } from 'react';
import { Ban, FileSignature, Key, Laptop, Pencil, RefreshCw, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import type { Contrato, LinhaTelefonica, TipoAnexoContrato } from '../../types/index.ts';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { validarArquivo } from '../../services/supabaseDb.ts';
import { formatCurrency, formatDate, isoLocal, plural } from '../../utils/formatters.ts';
import { ROTULO_PERIODICIDADE, ROTULO_TIPO_CONTRATO, contratoComMesmoNumero, nomeContrato, resumoItens, situacaoContrato } from '../../utils/contratos.ts';
import { rotuloSituacao } from '../../utils/usoGeral.ts';
import {
  CAMPOS_DETALHES,
  CATEGORIA_DO_TIPO,
  ROTULO_CATEGORIA,
  ROTULO_FORMA_PAGAMENTO,
  TIPOS_COM_LINHAS,
  TIPOS_COM_UNIDADE,
  dataLimiteCancelamento,
} from '../../utils/financeiro.ts';
import { AbrirArquivo } from '../comum/AbrirArquivo.tsx';
import { CLASSE_ARQUIVO, CLASSE_CAMPO, CLASSE_ROTULO } from '../comum/campos.ts';
import { HistoricoAlteracoes } from '../comum/HistoricoAlteracoes.tsx';
import { FaturasSecao } from '../financeiro/FaturasSecao.tsx';
import { ContratoFormModal } from './ContratoFormModal.tsx';
import { LembreteContrato } from './LembreteContrato.tsx';
import { confirmar, pedirTexto } from '../ui/dialogo.tsx';
import { CampoMoeda } from '../ui/Campos.tsx';
import { DadoLinha, Janela } from '../ui/Janela.tsx';
import { Abas, type ItemAba } from '../ui/Abas.tsx';
import { Vazio } from '../ui/Tela.tsx';
import { CartaoInfo, GradeInfo } from '../ui/CartaoInfo.tsx';

type AbaFicha = 'resumo' | 'itens' | 'linhas' | 'faturas' | 'anexos' | 'historico';

const ROTULO_ANEXO: Record<TipoAnexoContrato, string> = { proposta: 'Proposta', contrato: 'Contrato', aditivo: 'Aditivo', nota: 'Nota fiscal', outro: 'Outro' };
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const ROTULO_STATUS_LINHA: Record<LinhaTelefonica['status'], string> = { ativa: 'Ativa', suspensa: 'Suspensa', cancelada: 'Cancelada' };
const SELO_STATUS_LINHA: Record<LinhaTelefonica['status'], string> = { ativa: 'selo-ok', suspensa: 'selo-atencao', cancelada: 'selo-neutro' };

/** Selo da situação do contrato hoje (vigente, vence em N dias, a iniciar, encerrado) */
export const SeloContrato: React.FC<{ contrato: Pick<Contrato, 'inicio' | 'fim' | 'status'> }> = ({ contrato }) => {
  const { situacao, dias } = situacaoContrato(contrato);
  if (situacao === 'encerrado') return <span className="selo selo-neutro">Encerrado</span>;
  if (situacao === 'vencendo')
    return <span className="selo selo-atencao">{dias === 0 ? 'Vence hoje' : `Vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}`}</span>;
  if (situacao === 'a_iniciar') return <span className="selo selo-info">A iniciar</span>;
  return <span className="selo selo-ok">Vigente</span>;
};

/** Seção 19: bloco do resumo (dentro de um cartão único), rótulo e valor na mesma linha; some quando não tem nenhum dado */
const SecaoResumo: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div className="resumo-bloco space-y-2">
    <h3 className="secao-titulo">{titulo}</h3>
    <dl className="grade-dados">{children}</dl>
  </div>
);

/** Quantidade de assentos que o contrato cobre (teto do total da licença); o administrador edita */
const QuantidadeContratada: React.FC<{ valor?: number; podeEditar: boolean; aoSalvar: (q: number | undefined) => Promise<void> }> = ({
  valor,
  podeEditar,
  aoSalvar,
}) => {
  const [texto, setTexto] = useState(valor == null ? '' : String(valor));
  const [salvando, setSalvando] = useState(false);
  if (!podeEditar) {
    return <span className="block font-normal text-slate-500">{valor != null ? `Contratado: ${plural(valor, 'assento')}` : 'Quantidade contratada não informada'}</span>;
  }
  const q = texto.trim() === '' ? undefined : Number(texto);
  const valido = q === undefined || (Number.isInteger(q) && q > 0);
  const mudou = q !== valor;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2 font-normal">
      <label className="rotulo m-0">
        Contratado
        <input
          inputMode="numeric"
          value={texto}
          onChange={(e) => setTexto(e.target.value.replace(/\D/g, ''))}
          placeholder="não informado"
          aria-label="Quantidade contratada de assentos"
          className="campo campo-sm ml-2 w-28 font-mono"
        />
      </label>
      {mudou && (
        <button
          type="button"
          disabled={!valido || salvando}
          onClick={async () => {
            setSalvando(true);
            await aoSalvar(q);
            setSalvando(false);
          }}
          className="btn btn-sm btn-secundario"
        >
          {salvando ? 'Salvando...' : 'Salvar'}
        </button>
      )}
    </span>
  );
};

/**
 * Seção 6 · Ficha do contrato (só a T.I.): resumo, itens cobertos, linhas (telefonia),
 * faturas, anexos e histórico. Editar abre o formulário; Renovar cria o contrato
 * seguinte; Encerrar pede o motivo; Reabrir só o administrador.
 */
export const ContratoFicha: React.FC<{ contratoId: string; onClose: () => void }> = ({ contratoId, onClose }) => {
  const { contratos, fornecedores, faturas, assets, licenses, employees, currentRole, editarContrato, encerrarContrato, reabrirContrato, renovarContrato, abrirFicha, podeDescartarPendencias } =
    useApp();
  const { linhas, unidades, anexosContrato, anexarContrato, removerAnexoContrato, recarregarRecursos } = useRecursos();
  // Renovar leva à ficha do contrato novo; "Renovação de" volta ao anterior
  const [idAtual, setIdAtual] = useState(contratoId);
  const [aba, setAba] = useState<AbaFicha>('resumo');
  const [editando, setEditando] = useState(false);
  const [renovacao, setRenovacao] = useState<{ inicio: string; fim: string; valor: number | undefined; numero: string } | null>(null);
  const [renovando, setRenovando] = useState(false);
  const [erroRenovacao, setErroRenovacao] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  // Novo anexo: só sobe ao clicar em "Anexar"
  const [anexoTipo, setAnexoTipo] = useState<TipoAnexoContrato>('contrato');
  const [anexoArquivo, setAnexoArquivo] = useState<File | null>(null);
  const [anexoDescricao, setAnexoDescricao] = useState('');
  const [enviandoAnexo, setEnviandoAnexo] = useState(false);
  const [erroAnexo, setErroAnexo] = useState('');
  const [campoArquivo, setCampoArquivo] = useState(0); // troca a key para limpar o campo de arquivo
  useRegistrarPendencias(`anexo-contrato:${idAtual}`, anexoArquivo ? ['Anexo do contrato escolhido e não enviado'] : []);

  const contrato = contratos.find((c) => c.id === idAtual);
  // Contrato excluído (pelo formulário) ou que deixou de existir: fecha a ficha
  useEffect(() => {
    if (!contrato) onClose();
  }, [contrato, onClose]);
  if (!contrato) return null;

  const fechar = () => {
    void podeDescartarPendencias().then((ok) => ok && onClose());
  };

  const irPara = (id: string, mensagem = '') => {
    setIdAtual(id);
    setAba('resumo');
    setErro('');
    setAviso(mensagem);
    setAnexoArquivo(null);
    setAnexoDescricao('');
    setErroAnexo('');
  };

  const fornecedor = fornecedores.find((f) => f.id === contrato.fornecedorId);
  const encerrado = contrato.status === 'encerrado';
  const pg = contrato.pagamento;
  const limiteCancelar = dataLimiteCancelamento(contrato.fim, pg?.avisoCancelamentoDias);
  const anterior = contrato.renovadoDe ? contratos.find((c) => c.id === contrato.renovadoDe) : undefined;
  const seguinte = contratos.find((c) => c.renovadoDe === contrato.id);
  const responsavel = employees.find((e) => e.id === contrato.responsavelId);
  const unidade = unidades.find((u) => u.id === contrato.unidadeId);
  const temLinhas = TIPOS_COM_LINHAS.includes(contrato.tipo);
  const linhasDoContrato = linhas
    .filter((l) => l.contratoId === contrato.id)
    .sort((a, b) => Number(a.status === 'cancelada') - Number(b.status === 'cancelada'));
  const qtdFaturas = faturas.filter((f) => f.contratoId === contrato.id).length;
  const anexos = anexosContrato.filter((a) => a.contratoId === contrato.id);
  const camposDetalhes = CAMPOS_DETALHES[contrato.tipo];

  const abas: ItemAba<AbaFicha>[] = [
    { id: 'resumo', rotulo: 'Resumo' },
    { id: 'itens', rotulo: 'Itens cobertos', contador: contrato.itens.length },
    ...(temLinhas ? [{ id: 'linhas' as const, rotulo: 'Linhas', contador: linhasDoContrato.filter((l) => l.status !== 'cancelada').length }] : []),
    { id: 'faturas', rotulo: 'Gastos', contador: qtdFaturas },
    { id: 'anexos', rotulo: 'Anexos', contador: anexos.length + (contrato.arquivoCaminho ? 1 : 0) },
    { id: 'historico', rotulo: 'Histórico' },
  ];
  const abaAtiva: AbaFicha = aba === 'linhas' && !temLinhas ? 'resumo' : aba;

  const abrirRenovacao = () => {
    // Sugestão: começa no dia seguinte ao fim (ou amanhã) e vale por 1 ano
    const ini = contrato.fim ? isoLocal(new Date(`${contrato.fim}T12:00:00`)) : isoLocal(new Date());
    const d = new Date(`${ini}T12:00:00`);
    d.setDate(d.getDate() + 1);
    const novoFim = new Date(d);
    novoFim.setFullYear(novoFim.getFullYear() + 1);
    novoFim.setDate(novoFim.getDate() - 1);
    setErroRenovacao('');
    setRenovacao({ inicio: isoLocal(d), fim: isoLocal(novoFim), valor: contrato.valor, numero: '' });
  };

  const renovar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renovacao || renovando) return;
    if (!renovacao.inicio) return setErroRenovacao('Informe o novo início.');
    if (renovacao.fim && renovacao.fim < renovacao.inicio) return setErroRenovacao('O novo fim é anterior ao novo início.');
    // Lote 1 (decisão 8): a renovação tem número novo (vinculada ao anterior pelo
    // renovado_de); vazio não mantém mais o número atual, que duplicava o código.
    if (contrato.numero && !renovacao.numero.trim())
      return setErroRenovacao(`Informe o número novo do contrato renovado (o atual, ${contrato.numero}, fica no contrato anterior).`);
    const mesmoNumero = contratoComMesmoNumero(renovacao.numero, contratos);
    if (mesmoNumero) return setErroRenovacao(`Já existe o contrato ${nomeContrato(mesmoNumero)} com esse número nesta empresa. Use outro número.`);
    const valor = renovacao.valor ?? 0;
    if (!Number.isFinite(valor) || valor < 0) return setErroRenovacao('O valor não pode ser negativo.');
    setRenovando(true);
    const r = await renovarContrato(contrato.id, renovacao.inicio, renovacao.fim || undefined, valor, renovacao.numero.trim() || undefined);
    setRenovando(false);
    if (r.erro) return setErroRenovacao(r.erro);
    // O banco move as linhas telefônicas para o contrato novo: relê para a ficha já mostrá-las
    await recarregarRecursos();
    setRenovacao(null);
    if (r.item) irPara(r.item.id, `Contrato renovado. Esta é a ficha do contrato novo; o anterior (${nomeContrato(contrato)}) ficou no histórico.`);
  };

  const encerrar = async () => {
    const motivo = await pedirTexto({
      titulo: `Encerrar o contrato ${nomeContrato(contrato)}?`,
      mensagem:
        'Ele deixa de valer hoje: para de cobrir os itens e de contar no custo recorrente. As faturas e o histórico continuam. Dá para desfazer: o administrador pode reabrir.',
      rotulo: 'Motivo do encerramento',
      minimo: 5,
      confirmar: 'Encerrar',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (motivo === null) return;
    const falha = await encerrarContrato(contrato.id, motivo);
    setAviso('');
    setErro(falha ? `Não foi possível encerrar: ${falha}` : '');
  };

  const reabrir = async () => {
    const falha = await reabrirContrato(contrato.id);
    setAviso('');
    setErro(falha ? `Não foi possível reabrir: ${falha}` : '');
  };

  const anexar = async () => {
    if (!anexoArquivo || enviandoAnexo) return;
    const msg = validarArquivo(anexoArquivo);
    if (msg) return setErroAnexo(msg);
    setEnviandoAnexo(true);
    const falha = await anexarContrato(contrato.id, anexoArquivo, anexoTipo, anexoDescricao);
    setEnviandoAnexo(false);
    if (falha) return setErroAnexo(falha);
    setErroAnexo('');
    setAnexoArquivo(null);
    setAnexoDescricao('');
    setCampoArquivo((n) => n + 1);
  };

  const removerAnexo = async (id: string, nome: string) => {
    const ok = await confirmar({
      titulo: `Remover o anexo ${nome}?`,
      mensagem: 'O arquivo é apagado e sai do contrato. Não dá para desfazer: anexe de novo se precisar.',
      confirmar: 'Remover',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (!ok) return;
    setErroAnexo((await removerAnexoContrato(id)) || '');
  };

  const acoes = (
    <>
      <button type="button" onClick={() => setEditando(true)} title="Editar" aria-label="Editar contrato" className="btn btn-sm btn-secundario">
        <Pencil aria-hidden="true" />
        <span className="hidden sm:inline">Editar</span>
      </button>
      {encerrado ? (
        currentRole === 'ti_admin' && (
          <button type="button" onClick={reabrir} title="Reabrir" aria-label="Reabrir contrato" className="btn btn-sm btn-secundario">
            <RotateCcw aria-hidden="true" />
            <span className="hidden sm:inline">Reabrir</span>
          </button>
        )
      ) : (
        <>
          <button type="button" onClick={abrirRenovacao} title="Renovar" aria-label="Renovar contrato" className="btn btn-sm btn-secundario">
            <RefreshCw aria-hidden="true" />
            <span className="hidden sm:inline">Renovar</span>
          </button>
          <button type="button" onClick={encerrar} title="Encerrar" aria-label="Encerrar contrato" className="btn btn-sm btn-perigo">
            <Ban aria-hidden="true" />
            <span className="hidden sm:inline">Encerrar</span>
          </button>
        </>
      )}
    </>
  );

  return (
    <>
      <Janela
        tamanho="ficha"
        titulo={`Contrato ${nomeContrato(contrato)}`}
        subtitulo={`${fornecedor?.nome || 'Fornecedor não encontrado'} · ${ROTULO_TIPO_CONTRATO[contrato.tipo]}`}
        icone={<FileSignature className="ico" />}
        idTitulo="ficha-contrato-titulo"
        acoes={acoes}
        onFechar={fechar}
        faixa={<Abas itens={abas} ativa={abaAtiva} onMudar={setAba} rotulo="Seções do contrato" />}
      >
        {aviso && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800" role="status">
            {aviso}
          </p>
        )}
        {erro && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800" role="alert">
            {erro}
          </p>
        )}

        {abaAtiva === 'resumo' && (
          <>
            {encerrado && (
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
                Encerrado em <strong className="font-semibold text-slate-900">{formatDate(contrato.encerradoEm)}</strong>
                {contrato.encerramentoMotivo ? ` · ${contrato.encerramentoMotivo}` : ''}
              </p>
            )}

            {/* Seção 50: fornecedor, valor, vigência e responsável em cartões (mesmo padrão do topo do chamado) */}
            <GradeInfo>
              <CartaoInfo rotulo="Fornecedor">
                {fornecedor ? (
                  <button type="button" onClick={() => abrirFicha({ tipo: 'fornecedor', id: fornecedor.id })} className="link text-left">
                    {fornecedor.nome}
                  </button>
                ) : (
                  'Fornecedor não encontrado'
                )}
              </CartaoInfo>
              <CartaoInfo rotulo="Valor">
                {formatCurrency(contrato.valor)}
                <span className="block texto-aux font-normal">{ROTULO_PERIODICIDADE[contrato.periodicidade]}</span>
              </CartaoInfo>
              <CartaoInfo rotulo="Vigência">
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                  {formatDate(contrato.inicio)} a {contrato.fim ? formatDate(contrato.fim) : 'sem data de fim'}
                  <SeloContrato contrato={contrato} />
                </span>
                {limiteCancelar && !encerrado && <span className="block texto-aux font-normal">cancelar até {formatDate(limiteCancelar)}</span>}
                {contrato.fim && <LembreteContrato contrato={contrato} />}
              </CartaoInfo>
              {responsavel && (
                <CartaoInfo rotulo="Responsável interno">
                  <button type="button" onClick={() => abrirFicha({ tipo: 'colaborador', id: responsavel.id })} className="link text-left">
                    {responsavel.nome}
                  </button>
                </CartaoInfo>
              )}
            </GradeInfo>
            <section className="cartao space-y-4 p-4">
            <SecaoResumo titulo="Contrato">
              <DadoLinha rotulo="Tipo">{ROTULO_TIPO_CONTRATO[contrato.tipo]}</DadoLinha>
              <DadoLinha rotulo="Número">{contrato.numero ? <span className="font-mono">{contrato.numero}</span> : undefined}</DadoLinha>
              <DadoLinha rotulo="Itens cobertos">
                {contrato.itens.length > 0 ? (
                  <button type="button" onClick={() => setAba('itens')} className="link text-left">
                    {resumoItens(contrato.itens)}
                  </button>
                ) : undefined}
              </DadoLinha>
              <DadoLinha rotulo="Categoria da despesa">{ROTULO_CATEGORIA[contrato.categoriaDespesa || CATEGORIA_DO_TIPO[contrato.tipo]]}</DadoLinha>
              <DadoLinha rotulo="Setor">{contrato.centroCusto || undefined}</DadoLinha>
              {(TIPOS_COM_UNIDADE.includes(contrato.tipo) || contrato.unidadeId) && (
                <DadoLinha rotulo="Unidade">{unidade ? `${unidade.nome}${unidade.cidade ? ` · ${unidade.cidade}` : ''}` : undefined}</DadoLinha>
              )}
              {contrato.renovadoDe && (
                <DadoLinha rotulo="Renovação de">
                  {anterior ? (
                    <button type="button" onClick={() => irPara(anterior.id)} className="link text-left">
                      {nomeContrato(anterior)}
                    </button>
                  ) : (
                    'Contrato anterior'
                  )}
                </DadoLinha>
              )}
              {seguinte && (
                <DadoLinha rotulo="Renovado por">
                  <button type="button" onClick={() => irPara(seguinte.id)} className="link text-left">
                    {nomeContrato(seguinte)}
                  </button>
                </DadoLinha>
              )}
            </SecaoResumo>

            <SecaoResumo titulo="Pagamento e renovação">
              <DadoLinha rotulo="Forma de pagamento">{pg?.formaPagamento ? ROTULO_FORMA_PAGAMENTO[pg.formaPagamento] : undefined}</DadoLinha>
              {/* Seção 17 (decisão 2): o suporte não vê cartão nem titular */}
              {pg?.formaPagamento === 'cartao' && currentRole !== 'ti_suporte' && (
                <DadoLinha rotulo="Cartão">{pg.cartaoFinal ? <span className="font-mono">final {pg.cartaoFinal}</span> : undefined}</DadoLinha>
              )}
              {currentRole !== 'ti_suporte' && <DadoLinha rotulo="Titular">{pg?.titular || undefined}</DadoLinha>}
              <DadoLinha rotulo="Moeda">
                {!pg?.moeda || pg.moeda === 'BRL' ? (
                  'Real (R$)'
                ) : (
                  <span className="font-mono">
                    {pg.moeda}
                    {pg.valorMoeda != null ? ` ${pg.valorMoeda.toFixed(2)}` : ''}
                  </span>
                )}
              </DadoLinha>
              <DadoLinha rotulo="Renovação automática">{pg?.renovacaoAutomatica ? 'Sim' : 'Não'}</DadoLinha>
              <DadoLinha rotulo="Aviso prévio para cancelar">{pg?.avisoCancelamentoDias != null ? `${pg.avisoCancelamentoDias} dias` : undefined}</DadoLinha>
              <DadoLinha rotulo="Reajuste">
                {[contrato.reajusteIndice, contrato.reajusteMes ? `em ${MESES[contrato.reajusteMes - 1]}` : ''].filter(Boolean).join(' ') || undefined}
              </DadoLinha>
              <DadoLinha rotulo="Multa por cancelamento">{contrato.multaCancelamento || undefined}</DadoLinha>
            </SecaoResumo>

            <SecaoResumo titulo="Atendimento">
              <DadoLinha rotulo="SLA" largo>
                {contrato.sla || undefined}
              </DadoLinha>
              <DadoLinha rotulo="Contato do suporte" largo>
                {contrato.contatoSuporte || undefined}
              </DadoLinha>
            </SecaoResumo>

            {camposDetalhes && (
              <SecaoResumo titulo={`Detalhes · ${ROTULO_TIPO_CONTRATO[contrato.tipo]}`}>
                {camposDetalhes.map((c) => (
                  <DadoLinha key={c.chave} rotulo={c.rotulo}>
                    {contrato.detalhes?.[c.chave] || undefined}
                  </DadoLinha>
                ))}
              </SecaoResumo>
            )}
            </section>

            {contrato.observacoes && (
              <section className="cartao space-y-2 p-4">
                <h3 className="secao-titulo">Observações</h3>
                <p className="whitespace-pre-line text-slate-700">{contrato.observacoes}</p>
              </section>
            )}
          </>
        )}

        {abaAtiva === 'itens' && (
          <>
            <p className="texto-aux">{resumoItens(contrato.itens)}. Para incluir ou tirar itens, use Editar.</p>
            {contrato.itens.length === 0 ? (
              <Vazio>Nenhum equipamento ou software coberto por este contrato.</Vazio>
            ) : (
              <div className="cartao-tabela">
                <table className="tabela tabela-cartoes">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Tipo</th>
                      <th>Detalhe</th>
                      <th>Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contrato.itens.map((i) => {
                      if (i.ativoId) {
                        const a = assets.find((x) => x.id === i.ativoId);
                        return (
                          <tr key={`a:${i.ativoId}`}>
                            <td data-label="Item" className="font-semibold text-slate-900">
                              {a ? (
                                <button type="button" onClick={() => abrirFicha({ tipo: 'ativo', id: a.id })} className="link text-left">
                                  <span className="font-mono">{a.tag}</span> · {a.nome}
                                </button>
                              ) : (
                                'Equipamento não encontrado'
                              )}
                            </td>
                            <td data-label="Tipo">
                              <span className="inline-flex items-center gap-1">
                                <Laptop className="ico-sm text-slate-500" aria-hidden="true" /> Equipamento
                              </span>
                            </td>
                            <td data-label="Detalhe">{a ? `${a.marca} ${a.modelo}`.trim() || '-' : '-'}</td>
                            <td data-label="Situação">{a ? rotuloSituacao(a) : '-'}</td>
                          </tr>
                        );
                      }
                      const l = licenses.find((x) => x.id === i.licencaId);
                      return (
                        <tr key={`l:${i.licencaId}`}>
                          <td data-label="Item" className="font-semibold text-slate-900">
                            {l ? (
                              <button type="button" onClick={() => abrirFicha({ tipo: 'software', id: l.id })} className="link text-left">
                                {l.nome}
                              </button>
                            ) : (
                              'Software não encontrado'
                            )}
                          </td>
                          <td data-label="Tipo">
                            <span className="inline-flex items-center gap-1">
                              <Key className="ico-sm text-slate-500" aria-hidden="true" /> Software
                            </span>
                          </td>
                          <td data-label="Detalhe">
                            {l ? `${l.colaboradoresIds.length} de ${l.assentosTotais} assentos em uso` : '-'}
                            {l && (
                              <QuantidadeContratada
                                key={`${l.id}:${i.quantidadeContratada ?? ''}`}
                                valor={i.quantidadeContratada}
                                podeEditar={currentRole === 'ti_admin' && contrato.status !== 'encerrado'}
                                aoSalvar={async (q) => {
                                  const falha = await editarContrato(contrato.id, {
                                    itens: contrato.itens.map((x) => (x.licencaId === l.id ? { licencaId: l.id, quantidadeContratada: q } : x)),
                                  });
                                  setErro(falha || '');
                                }}
                              />
                            )}
                          </td>
                          <td data-label="Situação">{l ? ((l.status || 'ativa') === 'ativa' ? 'Ativo' : 'Inativo') : '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {abaAtiva === 'linhas' && (
          <>
            <p className="texto-aux">Para incluir, editar ou cancelar linhas, use Inventário › Linhas telefônicas.</p>
            {linhasDoContrato.length === 0 ? (
              <Vazio>Nenhuma linha ligada a este contrato.</Vazio>
            ) : (
              <div className="cartao-tabela">
                <table className="tabela tabela-cartoes">
                  <thead>
                    <tr>
                      <th>Número</th>
                      <th>Pessoa</th>
                      <th>Aparelho</th>
                      <th>Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhasDoContrato.map((l) => {
                      const pessoa = employees.find((e) => e.id === l.colaboradorId);
                      const aparelho = assets.find((a) => a.id === l.ativoId);
                      return (
                        <tr key={l.id} className={l.status === 'cancelada' ? 'opacity-60' : ''}>
                          <td data-label="Número" className="font-mono font-semibold text-slate-900">
                            {l.numero}
                            {(l.plano || l.franquia) && (
                              <span className="block font-sans font-normal text-slate-500">{[l.plano, l.franquia].filter(Boolean).join(' · ')}</span>
                            )}
                          </td>
                          <td data-label="Pessoa">
                            {pessoa ? (
                              <button type="button" onClick={() => abrirFicha({ tipo: 'colaborador', id: pessoa.id })} className="link text-left">
                                {pessoa.nome}
                              </button>
                            ) : (
                              <span className="text-slate-500">Em estoque</span>
                            )}
                          </td>
                          <td data-label="Aparelho">
                            {aparelho ? (
                              <button type="button" onClick={() => abrirFicha({ tipo: 'ativo', id: aparelho.id })} className="link font-mono">
                                {aparelho.tag}
                              </button>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td data-label="Situação">
                            <span className={`selo ${SELO_STATUS_LINHA[l.status]}`}>{ROTULO_STATUS_LINHA[l.status]}</span>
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

        {/* Faturas do contrato (o valor e a periodicidade sugeridos são os já salvos) */}
        {abaAtiva === 'faturas' && <FaturasSecao alvo={{ contratoId: contrato.id }} periodicidade={contrato.periodicidade} valorPadrao={contrato.valor} />}

        {abaAtiva === 'anexos' && (
          <>
            {!contrato.arquivoCaminho && anexos.length === 0 ? (
              <Vazio>Nenhum arquivo neste contrato.</Vazio>
            ) : (
              <div className="cartao-tabela">
                <table className="tabela tabela-cartoes">
                  <thead>
                    <tr>
                      <th>Arquivo</th>
                      <th>Tipo</th>
                      <th>Descrição</th>
                      <th>Data</th>
                      <th className="col-acoes">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contrato.arquivoCaminho && (
                      <tr>
                        <td data-label="Arquivo">
                          <AbrirArquivo caminho={contrato.arquivoCaminho} />
                        </td>
                        <td data-label="Tipo">Arquivo principal</td>
                        <td data-label="Descrição" className="text-slate-500">
                          Troque em Editar › Arquivo e observações
                        </td>
                        <td data-label="Data">-</td>
                        <td data-label="Ações" className="col-acoes" />
                      </tr>
                    )}
                    {anexos.map((a) => (
                      <tr key={a.id}>
                        <td data-label="Arquivo">
                          <AbrirArquivo caminho={a.arquivoCaminho} />
                        </td>
                        <td data-label="Tipo" className="font-semibold text-slate-900">
                          {ROTULO_ANEXO[a.tipo]}
                        </td>
                        <td data-label="Descrição">{a.descricao || '-'}</td>
                        <td data-label="Data">{formatDate(a.criadoEm)}</td>
                        <td data-label="Ações" className="col-acoes">
                          <span className="acoes-linha">
                            <button
                              type="button"
                              onClick={() => removerAnexo(a.id, a.descricao || ROTULO_ANEXO[a.tipo])}
                              title="Remover anexo"
                              aria-label={`Remover o anexo ${a.descricao || ROTULO_ANEXO[a.tipo]}`}
                              className="btn-icone btn-icone-perigo"
                            >
                              <Trash2 aria-hidden="true" />
                            </button>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <section className="cartao space-y-3 p-4">
              <h3 className="secao-titulo">Novo anexo</h3>
              <p className="texto-aux">Proposta, contrato assinado, aditivos e notas. Até 10 MB; só a T.I. abre.</p>
              <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-4">
                <div>
                  <label htmlFor="anx-tipo" className={CLASSE_ROTULO}>
                    Tipo
                  </label>
                  <select id="anx-tipo" value={anexoTipo} onChange={(e) => setAnexoTipo(e.target.value as TipoAnexoContrato)} className={`${CLASSE_CAMPO} campo-sm`}>
                    {Object.entries(ROTULO_ANEXO).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="anx-desc" className={CLASSE_ROTULO}>
                    Descrição
                  </label>
                  <input
                    id="anx-desc"
                    value={anexoDescricao}
                    onChange={(e) => setAnexoDescricao(e.target.value)}
                    className={`${CLASSE_CAMPO} campo-sm`}
                    placeholder="Ex.: 1º aditivo"
                  />
                </div>
                <div>
                  <label htmlFor="anx-arq" className={CLASSE_ROTULO}>
                    Arquivo *
                  </label>
                  <input
                    key={campoArquivo}
                    id="anx-arq"
                    type="file"
                    onChange={(e) => {
                      setErroAnexo('');
                      setAnexoArquivo(e.target.files?.[0] || null);
                    }}
                    className={CLASSE_ARQUIVO}
                  />
                </div>
                <div>
                  <button type="button" disabled={!anexoArquivo || enviandoAnexo} onClick={anexar} className="btn btn-sm btn-primario">
                    <Upload aria-hidden="true" />
                    {enviandoAnexo ? 'Enviando…' : 'Anexar'}
                  </button>
                </div>
              </div>
              {erroAnexo && (
                <p className="erro" role="alert">
                  {erroAnexo}
                </p>
              )}
            </section>
          </>
        )}

        {abaAtiva === 'historico' && <HistoricoAlteracoes entidade="contratos" registro={contrato.id} semBotao />}
      </Janela>

      {/* Janelas por cima da ficha: fora dela, para o fundo desfocado não prender a nova na rolagem */}
      {editando && <ContratoFormModal contrato={contrato} onClose={() => setEditando(false)} />}

      {renovacao && (
        <Janela
          tamanho="p"
          titulo="Renovar contrato"
          subtitulo={nomeContrato(contrato)}
          icone={<RefreshCw className="ico" />}
          idTitulo="janela-renovar-contrato"
          onFechar={() => setRenovacao(null)}
          rodape={
            <div className="ml-auto flex items-center gap-2">
              <button type="button" onClick={() => setRenovacao(null)} className="btn btn-secundario">
                Cancelar
              </button>
              <button type="submit" form="form-renovar-contrato" disabled={renovando} className="btn btn-primario">
                <RefreshCw aria-hidden="true" />
                {renovando ? 'Renovando…' : 'Renovar'}
              </button>
            </div>
          }
        >
          <form id="form-renovar-contrato" onSubmit={renovar} noValidate className="space-y-3">
            <p className="texto-aux">
              Cria um contrato novo com os mesmos itens e linhas; este termina na véspera do novo início e fica no histórico.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ren-ini" className={CLASSE_ROTULO}>
                  Novo início *
                </label>
                <input
                  id="ren-ini"
                  type="date"
                  value={renovacao.inicio}
                  onChange={(e) => setRenovacao({ ...renovacao, inicio: e.target.value })}
                  className={CLASSE_CAMPO}
                />
              </div>
              <div>
                <label htmlFor="ren-fim" className={CLASSE_ROTULO}>
                  Novo fim
                </label>
                <input
                  id="ren-fim"
                  type="date"
                  min={renovacao.inicio || undefined}
                  value={renovacao.fim}
                  onChange={(e) => setRenovacao({ ...renovacao, fim: e.target.value })}
                  className={CLASSE_CAMPO}
                />
              </div>
              <div>
                <label htmlFor="ren-valor" className={CLASSE_ROTULO}>
                  Valor
                </label>
                <CampoMoeda id="ren-valor" valor={renovacao.valor} onMudar={(v) => setRenovacao({ ...renovacao, valor: v })} className={CLASSE_CAMPO} />
              </div>
              <div>
                <label htmlFor="ren-num" className={CLASSE_ROTULO}>
                  Número novo{contrato.numero ? ' *' : ''}
                </label>
                <input
                  id="ren-num"
                  value={renovacao.numero}
                  onChange={(e) => setRenovacao({ ...renovacao, numero: e.target.value })}
                  placeholder="Ex.: CT-2027-0001"
                  className={`${CLASSE_CAMPO} font-mono`}
                />
                <p className="ajuda">
                  {contrato.numero
                    ? `Diferente do atual (${contrato.numero}), que fica no contrato anterior. O novo fica vinculado a ele.`
                    : 'Opcional. Se informar, precisa ser único na empresa.'}
                </p>
              </div>
            </div>
            {erroRenovacao && (
              <p className="erro" role="alert">
                {erroRenovacao}
              </p>
            )}
          </form>
        </Janela>
      )}
    </>
  );
};
