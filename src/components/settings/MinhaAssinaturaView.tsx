/**
 * Fase 13.5 · Minha conta (Administração, só o responsável pela conta). Seção 64: abas Assinatura e Empresas.
 * Modelo escolhido pelo dono (A + B): cards de resumo no topo, linha do tempo do ciclo,
 * a "fatura" do mês por empresa e os botões grandes (Quero assinar, Exportar, Cancelar).
 * O pagamento é registrado pelo suporte do Nexus no painel; aqui o cliente pede e acompanha.
 */
import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Ban, CalendarClock, CheckCircle2, CreditCard, Download, Send, Tag, Users, Wallet, type LucideIcon } from 'lucide-react';
import { Numero } from '../gestao/pecas.tsx';
import { CabecalhoTela, Carregando } from '../ui/Tela.tsx';
import { Abas } from '../ui/Abas.tsx';
import { EmpresasDaConta } from './EmpresasView.tsx';
import { confirmar, pedirTexto } from '../ui/dialogo.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters.ts';
import { pedirNavegacao } from '../../utils/navegacao.ts';
import { arquivosDaExportacao, montarZip, nomeDaExportacao } from '../../utils/exportacao.ts';
import {
  ROTULO_FORMA,
  ROTULO_SITUACAO,
  SELO_SITUACAO,
  exportarDadosConta,
  minhaAssinatura,
  pedirAssinatura,
  trocarMeuPlano,
  type MinhaAssinatura,
  type SituacaoConta,
} from '../../services/plataformaDb.ts';
import { CartaoPlano } from '../../landing/Planos.tsx';
import { VERSAO_TERMOS } from '../../landing/publico.ts';

/** Etapas da linha do tempo e em qual delas cada situação está */
const ETAPAS = ['Teste grátis', 'Só leitura', 'Ativa até a data paga', 'Em atraso'] as const;
const ETAPA_DA_SITUACAO: Record<SituacaoConta, number> = {
  teste: 0,
  teste_vencido: 1,
  ativa: 2,
  em_atraso: 3,
  atraso_so_leitura: 3,
  suspensa: 3,
  cancelada: 3,
};

// 07/12: mesmo cartão com ícone das outras telas; a borda de alerta vira o tom do cartão
const Card: React.FC<{ rotulo: string; valor: string; aux?: React.ReactNode; tom?: string; icone?: LucideIcon }> = ({ rotulo, valor, aux, tom = '', icone }) => (
  <Numero rotulo={rotulo} valor={valor} detalhe={aux} icone={icone} tom={tom.includes('red') ? 'problema' : tom.includes('amber') ? 'atencao' : undefined} />
);

function baixar(bytes: Uint8Array, nome: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type AbaConta = 'assinatura' | 'empresas';

/** Seção 64: Minha conta = Assinatura + Empresas da conta (antes aba de Pessoas e acessos) */
export const MinhaAssinaturaView: React.FC<{ abaInicial?: string }> = ({ abaInicial }) => {
  const [aba, setAba] = useState<AbaConta>(abaInicial === 'empresas' ? 'empresas' : 'assinatura');
  const abas = (
    <Abas
      rotulo="Minha conta"
      ativa={aba}
      onMudar={setAba}
      itens={[
        { id: 'assinatura', rotulo: 'Assinatura' },
        { id: 'empresas', rotulo: 'Empresas' },
      ]}
    />
  );
  if (aba === 'empresas')
    return (
      <div className="space-y-4">
        <CabecalhoTela titulo="Minha conta" subtitulo="Empresas atendidas pela conta: criar, editar, desativar e entrar" abas={abas} />
        <EmpresasDaConta />
      </div>
    );
  return <AbaAssinatura abas={abas} />;
};

const AbaAssinatura: React.FC<{ abas: React.ReactNode }> = ({ abas }) => {
  const { empresas, trocarEmpresa } = useApp();
  const [m, setM] = useState<MinhaAssinatura | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState<'' | 'assinar' | 'exportar' | 'cancelar' | 'plano'>('');
  const [aceite, setAceite] = useState(false);

  useEffect(() => {
    let vivo = true;
    minhaAssinatura().then(
      (x) => vivo && setM(x),
      (err: unknown) => vivo && setErro(/PGRST202|minha_assinatura/i.test(mensagemDeErro(err)) ? 'Rode o SQL da 13.5 (assinatura por assento) para ver esta tela.' : mensagemDeErro(err))
    );
    return () => {
      vivo = false;
    };
  }, []);

  if (!m)
    return (
      <div className="space-y-4">
        <CabecalhoTela titulo="Minha conta" abas={abas} />
        {erro ? <p className="erro">{erro}</p> : <Carregando linhas={4} formato="painel" />}
      </div>
    );

  const s = m.situacao;
  const v = m.valor;
  const pedidoAberto = (tipo: 'assinar' | 'cancelar') => m.pedidos.find((p) => p.tipo === tipo && !p.atendido_em);
  const regularizar = s === 'em_atraso' || s === 'atraso_so_leitura' || s === 'suspensa';
  const podeAssinar = s === 'teste' || s === 'teste_vencido' || regularizar;

  const recarregar = async () => setM(await minhaAssinatura());
  const fazer = async (qual: typeof ocupado, fn: () => Promise<unknown>, texto: string | (() => string)) => {
    setOcupado(qual);
    setErro('');
    setAviso('');
    try {
      await fn();
      setAviso(typeof texto === 'function' ? texto() : texto);
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setOcupado('');
    }
  };

  const assinar = async () => {
    const ok = await confirmar({
      titulo: regularizar ? 'Regularizar a assinatura' : 'Quero assinar',
      mensagem: `O suporte do Nexus recebe o pedido e combina a forma de pagamento com você. Valor estimado hoje: ${formatCurrency(v.valor)}/mês (${v.cobrados} ${v.cobrados === 1 ? 'assento' : 'assentos'} × ${formatCurrency(v.preco_faixa)}). Assim que o pagamento for registrado, a conta fica ativa até a data paga.`,
      confirmar: 'Enviar pedido',
      cancelar: 'Voltar',
    });
    if (ok) void fazer('assinar', async () => { await pedirAssinatura('assinar', undefined, VERSAO_TERMOS); await recarregar(); }, 'Pedido enviado ao suporte do Nexus.');
  };

  // 07/12: troca de plano (na hora sem preço travado; com preço travado, pedido ao suporte)
  const trocaAberta = m.pedidos.find((p) => p.tipo === 'trocar_plano' && !p.atendido_em);
  const trocarPlano = async (plano: string, nome: string) => {
    const ok = await confirmar({
      titulo: `Mudar para o plano ${nome}`,
      mensagem: v.preco_travado
        ? `O suporte do Nexus recebe o pedido, confirma o novo preço com você e aplica a troca. Até lá, nada muda na conta.`
        : `A conta passa para o plano ${nome} agora. Você pode voltar ao plano anterior quando quiser, enquanto a assinatura não começar.`,
      confirmar: v.preco_travado ? 'Enviar pedido' : `Mudar para o ${nome}`,
      cancelar: 'Voltar',
    });
    if (!ok) return;
    let resultado: 'trocado' | 'pedido' = 'pedido';
    await fazer(
      'plano',
      async () => {
        resultado = await trocarMeuPlano(plano);
        await recarregar();
      },
      () => (resultado === 'trocado' ? `Pronto: a conta agora está no plano ${nome}.` : `Pedido de troca para o plano ${nome} enviado ao suporte do Nexus.`)
    );
  };

  const exportar = () =>
    fazer(
      'exportar',
      async () => {
        const dados = await exportarDadosConta();
        baixar(montarZip(arquivosDaExportacao(dados as unknown as Parameters<typeof arquivosDaExportacao>[0])), nomeDaExportacao(m.conta_nome));
      },
      'Arquivo gerado: dados.json com tudo e um CSV por tabela.'
    );

  const cancelar = async () => {
    const motivo = await pedirTexto({
      titulo: 'Pedir cancelamento',
      mensagem: 'O suporte do Nexus recebe o pedido e confirma com você. Antes, exporte os dados: depois do cancelamento eles ficam guardados por até 90 dias e então são excluídos.',
      rotulo: 'Motivo do cancelamento',
      minimo: 3,
      confirmar: 'Enviar pedido de cancelamento',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (motivo) void fazer('cancelar', async () => { await pedirAssinatura('cancelar', motivo); await recarregar(); }, 'Pedido de cancelamento enviado ao suporte do Nexus.');
  };

  // Empresa da lista: a atual abre Colaboradores; outra empresa da conta, troca para ela
  const abrirEmpresa = (id: string) => {
    if (empresas.find((e) => e.atual)?.id === id) pedirNavegacao('collaborators');
    else void trocarEmpresa(id);
  };
  const temAcesso = (id: string) => empresas.some((e) => e.id === id);

  const situacaoCard = () => {
    if (s === 'teste') return { rotulo: 'Teste grátis até', valor: m.teste_ate ? formatDate(m.teste_ate) : 'Sem prazo', aux: m.dias_restantes != null ? (m.dias_restantes <= 0 ? 'Termina hoje' : `Faltam ${m.dias_restantes} ${m.dias_restantes === 1 ? 'dia' : 'dias'}`) : undefined };
    if (s === 'teste_vencido') return { rotulo: 'Teste grátis terminou em', valor: m.teste_ate ? formatDate(m.teste_ate) : 'Sem data', aux: 'Sistema só para leitura', tom: 'border-amber-300' };
    if (s === 'cancelada') return { rotulo: 'Conta cancelada', valor: m.exclusao_prevista ? formatDate(m.exclusao_prevista) : 'Sem data', aux: 'Exclusão prevista dos dados', tom: 'border-red-300' };
    return {
      rotulo: 'Pago até',
      valor: m.pago_ate ? formatDate(m.pago_ate) : 'Sem pagamento',
      aux: m.dias_atraso ? `Atrasado há ${m.dias_atraso} ${m.dias_atraso === 1 ? 'dia' : 'dias'}` : s === 'ativa' ? 'Assinatura em dia' : undefined,
      tom: regularizar ? 'border-red-300' : '',
    };
  };
  const sc = situacaoCard();
  const etapa = ETAPA_DA_SITUACAO[s];

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Minha conta"
        abas={abas}
        subtitulo={
          <>
            {m.conta_nome} · plano {m.plano_nome || m.plano} · <span className={`selo ${SELO_SITUACAO[s]}`}>{ROTULO_SITUACAO[s]}</span>
          </>
        }
      />
      {aviso && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
          {aviso}
        </p>
      )}
      {erro && <p className="erro">{erro}</p>}
      {m.motivo && (s === 'suspensa' || s === 'cancelada') && <p className="texto-aux">Motivo: {m.motivo}</p>}

      {/* Linha do tempo do ciclo */}
      <ol aria-label="Ciclo da assinatura" className="flex flex-wrap items-center gap-2 text-sm">
        {ETAPAS.map((e, i) => (
          <li key={e} className="flex items-center gap-2">
            <span
              aria-current={i === etapa ? 'step' : undefined}
              className={`rounded-full px-3 py-1 ${
                i === etapa ? (i === 3 || i === 1 ? 'bg-amber-100 font-semibold text-amber-900 ring-1 ring-amber-300' : 'bg-blue-100 font-semibold text-blue-900 ring-1 ring-blue-300') : i < etapa ? 'bg-slate-100 text-slate-600' : 'bg-slate-50 text-slate-500'
              }`}
            >
              {i === etapa && s === 'teste' && m.dias_restantes != null ? `${e} · faltam ${Math.max(m.dias_restantes, 0)} dias` : i === 3 && etapa === 3 ? ROTULO_SITUACAO[s] : e}
            </span>
            {i < ETAPAS.length - 1 && <span aria-hidden="true" className="text-slate-400">→</span>}
          </li>
        ))}
      </ol>

      {/* Cards de resumo */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card rotulo={sc.rotulo} valor={String(sc.valor)} aux={sc.aux} tom={sc.tom} icone={CalendarClock} />
        <Card icone={Users} rotulo="Assentos em uso" valor={v.assentos.toLocaleString('pt-BR')} aux={v.cobrados > v.assentos ? `Mínimo cobrado: ${v.minimo}` : 'Pessoas gerenciadas'} />
        <Card icone={Tag} rotulo="Preço da faixa" valor={formatCurrency(v.preco_faixa)} aux={v.desconto_volume ? `Com ${v.desconto_volume}% por volume` : 'Por assento/mês'} />
        <Card icone={Wallet} rotulo="Estimado do mês" valor={formatCurrency(v.valor)} aux={v.desconto_conta ? `Com ${v.desconto_conta}% de desconto` : undefined} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-4">
          {/* Fatura estimada do mês */}
          <section className="cartao p-4">
            <h3 className="secao-titulo">Estimativa do mês</h3>
            <ul className="mt-2 divide-y divide-slate-100">
              {m.empresas.map((e) => (
                <li key={e.id}>
                  {temAcesso(e.id) ? (
                    <button type="button" onClick={() => abrirEmpresa(e.id)} className="flex w-full justify-between py-2 text-left hover:text-blue-700" title="Ver as pessoas desta empresa">
                      <span>{e.nome}</span>
                      <span className="num">{e.assentos.toLocaleString('pt-BR')} {e.assentos === 1 ? 'assento' : 'assentos'}</span>
                    </button>
                  ) : (
                    <span className="flex justify-between py-2">
                      <span>
                        {e.nome} <span className="texto-aux">· sem acesso seu nesta empresa</span>
                      </span>
                      <span className="num">{e.assentos.toLocaleString('pt-BR')} {e.assentos === 1 ? 'assento' : 'assentos'}</span>
                    </span>
                  )}
                </li>
              ))}
              {m.empresas.length > 1 && (
                <li className="texto-aux py-2" data-testid="nota-assento-unico">
                  Cada pessoa com login conta um assento só na conta, na primeira empresa em que foi cadastrada. Por isso uma empresa pode mostrar menos assentos (até 0) do que pessoas.
                </li>
              )}
              <li className="flex justify-between py-2">
                <span>
                  {v.cobrados.toLocaleString('pt-BR')} × {formatCurrency(v.preco_faixa)}
                  {v.cobrados > v.assentos && <span className="texto-aux"> (mínimo do plano)</span>}
                </span>
                <span className="num">{formatCurrency(v.cobrados * v.preco_faixa)}</span>
              </li>
              {v.desconto_conta > 0 && (
                <li className="flex justify-between py-2">
                  <span>Desconto da conta ({v.desconto_conta}%)</span>
                  <span className="num">− {formatCurrency(v.cobrados * v.preco_faixa - v.valor)}</span>
                </li>
              )}
              <li className="flex justify-between py-2 font-bold text-slate-900">
                <span>Total estimado</span>
                <span className="num">{formatCurrency(v.valor)}</span>
              </li>
            </ul>
            <p className="texto-aux mt-1">Assento é cada pessoa gerenciada: colaborador cadastrado e não desligado, com ou sem login. Externos não contam.</p>
          </section>

          {/* Seção 47: os dois planos, com o atual marcado */}
          {m.planos.length > 0 && (
            <section className="cartao p-4">
              <h3 className="secao-titulo">Planos</h3>
              {trocaAberta && (
                <p role="status" className="mt-2 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
                  <CheckCircle2 className="ico-sm mt-0.5 shrink-0" />
                  <span>
                    {trocaAberta.observacao || 'Troca de plano pedida'} em {formatDateTime(trocaAberta.criado_em)}. O suporte do Nexus confirma o novo preço e aplica a troca.
                  </span>
                </p>
              )}
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {m.planos.map((p) => (
                  <CartaoPlano
                    key={p.id}
                    compacto
                    plano={p}
                    atual={p.id === m.plano}
                    acao={
                      p.id !== m.plano &&
                      s !== 'cancelada' && (
                        <button
                          type="button"
                          disabled={!!ocupado || trocaAberta?.observacao?.endsWith(` ${p.nome}`)}
                          onClick={() => void trocarPlano(p.id, p.nome)}
                          className={`btn btn-sm w-full justify-center ${p.destaque ? 'btn-primario' : 'btn-secundario'}`}
                        >
                          <ArrowLeftRight /> {ocupado === 'plano' ? 'Enviando…' : v.preco_travado ? `Pedir troca para o ${p.nome}` : `Mudar para o ${p.nome}`}
                        </button>
                      )
                    }
                  />
                ))}
              </div>
              <p className="texto-aux mt-3">
                {v.preco_travado
                  ? `Seu preço está travado desde a assinatura: ${formatCurrency(v.preco_assento)} por pessoa, mínimo de ${v.minimo}. Reajustes da tabela valem só para novas assinaturas. Trocar de plano passa ao preço de hoje do plano novo, com confirmação do suporte do Nexus.`
                  : 'Enquanto a assinatura não começa, você troca de plano na hora. O preço por pessoa fica travado na conta quando a assinatura começa.'}
                {m.termos_aceitos_em && ` Termos aceitos: versão ${m.termos_versao} em ${formatDateTime(m.termos_aceitos_em)}.`}
              </p>
            </section>
          )}

          {/* Pagamentos */}
          <section className="cartao p-4">
            <h3 className="secao-titulo">Pagamentos registrados</h3>
            {m.pagamentos.length === 0 ? (
              <p className="texto-aux mt-2">Nenhum pagamento ainda. Ao assinar, cada pagamento confirmado pelo suporte do Nexus aparece aqui com o período pago.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {m.pagamentos.map((p) => (
                  <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>
                      <span className="num font-semibold text-slate-900">{formatCurrency(p.valor)}</span> · {ROTULO_FORMA[p.forma]}
                    </span>
                    <span className="texto-aux">
                      {formatDate(p.periodo_de)} a {formatDate(p.periodo_ate)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Botões grandes */}
        <aside className="space-y-3">
          {podeAssinar &&
            (pedidoAberto('assinar') ? (
              <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-4 text-blue-900">
                <CheckCircle2 className="ico-sm mt-0.5 shrink-0" />
                <span>Pedido enviado em {formatDateTime(pedidoAberto('assinar')!.criado_em)}. O suporte do Nexus vai combinar o pagamento com você.</span>
              </div>
            ) : (
              <>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5" />
                <span>
                  Li e aceito os{' '}
                  <a href="/termos" target="_blank" rel="noopener" className="link">Termos de uso</a> (com o{' '}
                  <a href="/dpa" target="_blank" rel="noopener" className="link">Acordo de tratamento de dados</a>) e a{' '}
                  <a href="/privacidade" target="_blank" rel="noopener" className="link">Política de privacidade</a>
                </span>
              </label>
              <button type="button" disabled={!!ocupado || !aceite} title={aceite ? undefined : 'Marque o aceite dos termos para assinar'} onClick={() => void assinar()} className="btn btn-primario w-full justify-center py-3 text-base">
                {regularizar ? <CreditCard /> : <Send />} {ocupado === 'assinar' ? 'Enviando…' : regularizar ? 'Quero regularizar' : 'Quero assinar'}
              </button>
              </>
            ))}
          {s === 'ativa' && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
              <CheckCircle2 className="ico-sm mt-0.5 shrink-0" />
              <span>Assinatura em dia{m.pago_ate ? ` até ${formatDate(m.pago_ate)}` : ''}.</span>
            </div>
          )}
          <button type="button" disabled={!!ocupado} onClick={() => void exportar()} className="btn btn-secundario w-full justify-center py-3 text-base">
            <Download /> {ocupado === 'exportar' ? 'Gerando arquivo…' : 'Exportar dados (ZIP)'}
          </button>
          {s !== 'cancelada' &&
            (pedidoAberto('cancelar') ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-slate-700">Pedido de cancelamento enviado em {formatDateTime(pedidoAberto('cancelar')!.criado_em)}.</p>
            ) : (
              <button type="button" disabled={!!ocupado} onClick={() => void cancelar()} className="btn btn-perigo w-full justify-center py-3 text-base">
                <Ban /> {ocupado === 'cancelar' ? 'Enviando…' : 'Pedir cancelamento'}
              </button>
            ))}
          <p className="texto-aux">O arquivo traz todas as tabelas das empresas da conta: dados.json com tudo e um CSV por tabela, que abre no Excel.</p>
        </aside>
      </div>
    </div>
  );
};
