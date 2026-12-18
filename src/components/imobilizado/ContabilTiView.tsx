/**
 * 09/12 · Equipamentos de T.I. para a contabilidade (Compras e o dono da conta): só leitura.
 * Vem da função ativos_contabeis() — compra, nota, depreciação e baixa; nada de custódia ou dados sensíveis.
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calculator, FileSpreadsheet, Monitor } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useAtivosContabeis } from '../../hooks/useImobilizado.ts';
import { linkTemporarioDb, mensagemDeErro } from '../../services/supabaseDb.ts';
import type { AtivoContabil, AssetStatus, GrupoDepreciacao } from '../../types/index.ts';
import { ROTULO_AQUISICOES_RECENTES, ROTULO_GRUPO_DEPRECIACAO, grupoDoAtivo, somarValorAtual, textoForaDoValorAtual } from '../../utils/patrimonio.ts';
import { contagemEquipamentos } from '../../utils/usoGeral.ts';
import { baixaVigenteContabil, depreciacaoTi, linhaDoTempo } from '../../utils/imobilizado.ts';
import { ROTULO_DESTINO_BAIXA, ROTULO_MOTIVO_BAIXA } from '../../utils/cicloVida.ts';
import { baixarExcel, brl, paraExcelAbas } from '../../utils/financeiro.ts';
import { formatDate, isoLocal } from '../../utils/formatters.ts';
import { formatarCnpj } from '../../utils/mascaras.ts';
import { linkNotaDrive, numeroFiscal } from '../../utils/ativoFiscal.ts';
import { CabecalhoTela, Busca, Carregando, Vazio } from '../ui/Tela.tsx';
import { DadoLinha, Janela } from '../ui/Janela.tsx';
import { Numero } from '../gestao/pecas.tsx';

const ROTULO_SITUACAO: Record<AssetStatus, string> = { em_uso: 'Em uso', disponivel: 'Disponível', manutencao: 'Em manutenção', descartado: 'Baixado' };
const semNfTi = (a: AtivoContabil) => !(Number(a.fiscal.valorCompra) > 0) || !a.fiscal.numeroNF?.trim();

export const ContabilTiView: React.FC = () => {
  const { departments, settings } = useApp();
  const { ativos, erro } = useAtivosContabeis();
  const [busca, setBusca] = useState('');
  const [grupo, setGrupo] = useState<GrupoDepreciacao | ''>('');
  const [setor, setSetor] = useState('');
  const [situacao, setSituacao] = useState<AssetStatus | ''>('');
  const [nf, setNf] = useState<'' | 'com' | 'sem'>('');
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const vida = settings.vidaUtil;
  const nomeSetor = (id?: string) => departments.find((d) => d.id === id)?.nome || '';

  const linhas = useMemo(
    () =>
      // Mesma base da lista de Equipamentos: software fora (contagemEquipamentos); baixados ficam, para a baixa
      (ativos || []).filter((a) => a.categoria !== 'software').map((a) => ({ a, g: grupoDoAtivo({ fiscal: a.fiscal, categoria: a.categoria, nome: a.nome, modelo: a.modelo, grupoDepreciacao: a.grupoDepreciacao, customFields: a.customFields }), d: depreciacaoTi(a, vida), b: a.status === 'descartado' ? baixaVigenteContabil(a) : undefined })),
    [ativos, vida]
  );
  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return linhas
      .filter(({ g }) => !grupo || g === grupo)
      .filter(({ a }) => !setor || a.setorId === setor)
      .filter(({ a }) => !situacao || a.status === situacao)
      .filter(({ a }) => !nf || (nf === 'sem') === semNfTi(a))
      .filter(({ a }) => !t || `${a.tag} ${a.nome} ${a.marca || ''} ${a.modelo || ''} ${a.fiscal.numeroNF} ${a.fiscal.fornecedor}`.toLowerCase().includes(t));
  }, [linhas, busca, grupo, setor, situacao, nf]);

  // Contagem única, a mesma da lista de Equipamentos e do inventário
  const contagem = contagemEquipamentos(linhas.map(({ a }) => a));
  const vigentes = linhas.filter(({ a }) => a.status !== 'descartado');
  const nSemNf = vigentes.filter(({ a }) => semNfTi(a)).length;
  const somaAtual = somarValorAtual(vigentes.map(({ d }) => d));
  const valorContabil = somaAtual.total;
  const detalheContabil = ['hoje, depreciação linear mensal', textoForaDoValorAtual(somaAtual.semValor, somaAtual.semData), somaAtual.aquisicoesRecentes ? ROTULO_AQUISICOES_RECENTES : ''].filter(Boolean).join(' · ');
  const aberto = linhas.find(({ a }) => a.id === abertoId);
  const grupos = [...new Set(linhas.map(({ g }) => g))];

  const excel = () =>
    baixarExcel(
      `equipamentos-ti-contabil-${isoLocal(new Date()).slice(0, 10)}.xls`,
      paraExcelAbas([
        {
          nome: 'Equipamentos de T.I.',
          cabecalho: ['Tag', 'Descrição', 'Tipo', 'Setor', 'Fornecedor', 'CNPJ do fornecedor', 'Nota fiscal', 'Série', 'Emissão da NF', 'Data da compra', 'Valor', 'IPI', 'Vida útil (anos)', '% ao ano', 'Depreciação acumulada', 'Valor contábil', 'Situação', 'Data da baixa', 'Motivo da baixa', 'Valor de venda'],
          linhas: visiveis.map(({ a, g, d, b }) => [
            a.tag, [a.nome, a.marca, a.modelo].filter(Boolean).join(' '), ROTULO_GRUPO_DEPRECIACAO[g], nomeSetor(a.setorId), a.fiscal.fornecedor,
            a.fiscal.cnpjFornecedor ? formatarCnpj(a.fiscal.cnpjFornecedor) : '', a.fiscal.numeroNF, a.fiscal.serieNF || '',
            a.fiscal.dataEmissaoNF ? formatDate(a.fiscal.dataEmissaoNF.slice(0, 10)) : '',
            a.fiscal.dataAquisicao ? formatDate(a.fiscal.dataAquisicao) : '', a.fiscal.valorCompra || '', numeroFiscal(a.fiscal.ipi) ?? '', d.anos || '', d.anos ? Math.round(10000 / d.anos) / 100 : '',
            d.semDados ? '' : d.acumulada, d.semDados ? '' : d.valorAtual, ROTULO_SITUACAO[a.status], b ? formatDate(b.dataBaixa) : '', b ? ROTULO_MOTIVO_BAIXA[b.motivo] : '', b?.valorVenda,
          ]),
        },
      ])
    );

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Equipamentos de T.I."
        subtitulo="Visão contábil, só para consulta: compra, nota fiscal, depreciação e baixa. Quem altera é a T.I."
        acoes={
          <button type="button" onClick={excel} className="btn btn-secundario" disabled={!visiveis.length}>
            <FileSpreadsheet /> Excel
          </button>
        }
        filtros={
          <>
            <Busca valor={busca} onMudar={setBusca} placeholder="Buscar tag, equipamento, NF ou fornecedor…" id="busca-contabil-ti" />
            <select aria-label="Tipo" value={grupo} onChange={(e) => setGrupo(e.target.value as GrupoDepreciacao | '')} className="campo campo-sm w-auto">
              <option value="">Todos os tipos</option>
              {grupos.map((g) => <option key={g} value={g}>{ROTULO_GRUPO_DEPRECIACAO[g]}</option>)}
            </select>
            <select aria-label="Setor" value={setor} onChange={(e) => setSetor(e.target.value)} className="campo campo-sm w-auto">
              <option value="">Todos os setores</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
            </select>
            <select aria-label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value as AssetStatus | '')} className="campo campo-sm w-auto">
              <option value="">Todas as situações</option>
              {(Object.keys(ROTULO_SITUACAO) as AssetStatus[]).map((s) => <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>)}
            </select>
            <select aria-label="Nota fiscal" value={nf} onChange={(e) => setNf(e.target.value as '' | 'com' | 'sem')} className="campo campo-sm w-auto">
              <option value="">Com e sem NF</option>
              <option value="com">Com nota fiscal</option>
              <option value="sem">Sem nota fiscal</option>
            </select>
          </>
        }
      />
      {erro && <p role="alert" className="selo-problema rounded-lg border p-3 text-sm">{erro}</p>}

      <div className="grade-numeros">
        <Numero rotulo="Equipamentos vigentes (sem baixados)" icone={Monitor} valor={String(contagem.vigentes)} detalhe={`${contagem.emUso} em uso · ${contagem.disponiveis} em estoque · ${contagem.emManutencao} em manutenção · ${contagem.baixados} baixados · ${contagem.cadastrados} no total histórico`} />
        <Numero rotulo="Valor de compra (vigentes)" valor={brl(vigentes.reduce((s, { a }) => s + (Number(a.fiscal.valorCompra) || 0), 0))} detalhe={contagem.semValorCompra ? `${contagem.semValorCompra} sem valor de compra fora da soma` : undefined} />
        <Numero rotulo="Valor contábil (vigentes)" icone={Calculator} valor={brl(valorContabil)} detalhe={detalheContabil} />
        <Numero rotulo="Sem nota fiscal" valor={String(nSemNf)} tom={nSemNf ? 'atencao' : undefined} icone={AlertTriangle} onAbrir={() => { setNf('sem'); setSituacao(''); }} detalhe="clique para ver" />
      </div>

      {ativos === null ? (
        <Carregando />
      ) : (
        <div className="cartao-tabela overflow-x-auto">
          {visiveis.length === 0 ? (
            <Vazio titulo="Nenhum equipamento" icone={<Monitor className="ico-lg" />}>
              {linhas.length ? 'Nada com esse filtro.' : 'A T.I. ainda não cadastrou equipamentos.'}
            </Vazio>
          ) : (
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Tag</th>
                  <th>Descrição</th>
                  <th>Tipo</th>
                  <th>Fornecedor / NF</th>
                  <th>Compra</th>
                  <th className="num">Valor</th>
                  <th className="num">Vida útil</th>
                  <th className="num">Depreciação acumulada</th>
                  <th className="num">Valor contábil</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map(({ a, g, d, b }) => (
                  <tr key={a.id} className="linha-clicavel">
                    <td data-label="Tag" className="font-mono font-semibold text-slate-900">
                      <button type="button" onClick={() => setAbertoId(a.id)} className="abre-linha text-left after:absolute after:inset-0 after:content-['']">
                        {a.tag}
                      </button>
                    </td>
                    <td data-label="Descrição">{[a.nome, a.marca, a.modelo].filter(Boolean).join(' · ')}</td>
                    <td data-label="Tipo">{ROTULO_GRUPO_DEPRECIACAO[g]}</td>
                    <td data-label="Fornecedor / NF">
                      {semNfTi(a) ? <span className="selo selo-atencao">sem NF</span> : <>{a.fiscal.fornecedor || 'Sem fornecedor'} · NF {a.fiscal.numeroNF}</>}
                    </td>
                    <td data-label="Compra">{a.fiscal.dataAquisicao ? formatDate(a.fiscal.dataAquisicao) : '—'}</td>
                    <td data-label="Valor" className="num">{a.fiscal.valorCompra ? brl(a.fiscal.valorCompra) : '—'}</td>
                    <td data-label="Vida útil" className="num">{d.anos ? `${d.anos} anos · ${Math.round(10000 / d.anos) / 100}%` : 'Não deprecia'}</td>
                    <td data-label="Depreciação acumulada" className="num">{d.semDados ? '—' : brl(d.acumulada)}</td>
                    <td data-label="Valor contábil" className="num">{d.semDados ? '—' : brl(d.valorAtual)}</td>
                    <td data-label="Situação">{b ? `Baixado em ${formatDate(b.dataBaixa)}` : ROTULO_SITUACAO[a.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {aberto && <FichaContabilTi linha={aberto} nomeSetor={nomeSetor(aberto.a.setorId)} onFechar={() => setAbertoId(null)} />}
    </div>
  );
};

const FichaContabilTi: React.FC<{
  linha: { a: AtivoContabil; g: GrupoDepreciacao; d: ReturnType<typeof depreciacaoTi>; b?: AtivoContabil['baixas'][number] };
  nomeSetor: string;
  onFechar: () => void;
}> = ({ linha: { a, g, d, b }, nomeSetor, onFechar }) => {
  const tempo = linhaDoTempo(d, a.fiscal.dataAquisicao, b?.dataBaixa?.slice(0, 10));
  const hoje = isoLocal(new Date()).slice(0, 10);
  const abrir = async (caminho: string) => {
    try {
      window.open(await linkTemporarioDb(caminho), '_blank', 'noopener');
    } catch (e) {
      window.alert(mensagemDeErro(e));
    }
  };
  return (
    <Janela titulo={`${a.tag} · ${a.nome}`} subtitulo={`${ROTULO_GRUPO_DEPRECIACAO[g]} · só consulta`} icone={<Monitor />} tamanho="ficha" onFechar={onFechar}>
      <div className="space-y-5">
        <section>
          <h3 className="secao-titulo">Compra</h3>
          {semNfTi(a) && (
            <p className="selo-atencao mb-2 flex items-center gap-2 rounded-lg border p-2 text-sm">
              <AlertTriangle className="ico-sm" aria-hidden="true" /> Sem nota fiscal ou sem valor: peça à T.I. para completar.
            </p>
          )}
          <dl className="resumo grid gap-2 sm:grid-cols-2">
            <DadoLinha rotulo="Equipamento">{[a.marca, a.modelo].filter(Boolean).join(' ')}</DadoLinha>
            <DadoLinha rotulo="Setor">{nomeSetor}</DadoLinha>
            <DadoLinha rotulo="Fornecedor">{a.fiscal.fornecedor}</DadoLinha>
            {a.fiscal.cnpjFornecedor && <DadoLinha rotulo="CNPJ do fornecedor"><span className="font-mono">{formatarCnpj(a.fiscal.cnpjFornecedor)}</span></DadoLinha>}
            <DadoLinha rotulo="Nota fiscal">
              {a.fiscal.numeroNF}
              {a.fiscal.serieNF ? ` · série ${a.fiscal.serieNF}` : ''}
            </DadoLinha>
            {a.fiscal.dataEmissaoNF && <DadoLinha rotulo="Emissão da NF">{formatDate(a.fiscal.dataEmissaoNF.slice(0, 10))}</DadoLinha>}
            {numeroFiscal(a.fiscal.ipi) !== undefined && <DadoLinha rotulo="IPI">{brl(numeroFiscal(a.fiscal.ipi) as number)}</DadoLinha>}
            {linkNotaDrive(a.fiscal.arquivoNFDrive) && (
              <DadoLinha rotulo="Nota no Drive">
                <a href={linkNotaDrive(a.fiscal.arquivoNFDrive) as string} target="_blank" rel="noopener noreferrer" className="link">Ver nota fiscal</a>
              </DadoLinha>
            )}
            <DadoLinha rotulo="Chave de acesso" largo><span className="font-mono text-xs break-all">{a.fiscal.chaveAcesso44}</span></DadoLinha>
            <DadoLinha rotulo="Data da compra">{a.fiscal.dataAquisicao ? formatDate(a.fiscal.dataAquisicao) : ''}</DadoLinha>
            <DadoLinha rotulo="Valor de compra">{a.fiscal.valorCompra ? brl(a.fiscal.valorCompra) : ''}</DadoLinha>
            <DadoLinha rotulo="Garantia até">{a.fiscal.dataGarantia ? formatDate(a.fiscal.dataGarantia) : ''}</DadoLinha>
            {a.notas.length > 0 && (
              <DadoLinha rotulo="Arquivo da NF" largo>
                <span className="flex flex-wrap gap-2">
                  {a.notas.map((n) => (
                    <button key={n.caminho} type="button" onClick={() => void abrir(n.caminho)} className="link">{n.nome}</button>
                  ))}
                </span>
              </DadoLinha>
            )}
          </dl>
        </section>

        <section>
          <h3 className="secao-titulo">Depreciação</h3>
          {d.anos === 0 ? (
            <p className="texto-aux">Este tipo não deprecia.</p>
          ) : d.semDados ? (
            <p className="texto-aux">Sem valor ou sem data da compra: não dá para calcular.</p>
          ) : (
            <>
              <dl className="resumo grid gap-2 sm:grid-cols-2">
                <DadoLinha rotulo="Vida útil">{`${d.anos} anos · ${Math.round(10000 / d.anos) / 100}% ao ano · ${brl((d.valorCompra - d.residual) / (d.anos * 12))}/mês`}</DadoLinha>
                <DadoLinha rotulo="Depreciação acumulada">{brl(d.acumulada)}</DadoLinha>
                <DadoLinha rotulo="Valor contábil">{brl(d.valorAtual)}</DadoLinha>
                <DadoLinha rotulo="Totalmente depreciado em">{d.zeraEm ? formatDate(d.zeraEm) : ''}</DadoLinha>
              </dl>
              {tempo.length > 0 && (
                <table className="tabela mt-3">
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th className="num">Depreciação acumulada</th>
                      <th className="num">Valor contábil</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tempo.map((p) => (
                      <tr key={p.data} className={p.data <= hoje ? '' : 'text-slate-500'}>
                        <td>{formatDate(p.data)}{p.data > hoje && ' (previsto)'}</td>
                        <td className="num">{brl(p.acumulada)}</td>
                        <td className="num">{brl(p.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </section>

        {b && (
          <section>
            <h3 className="secao-titulo">Baixa</h3>
            <dl className="resumo grid gap-2 sm:grid-cols-2">
              <DadoLinha rotulo="Data">{formatDate(b.dataBaixa)}</DadoLinha>
              <DadoLinha rotulo="Motivo">{ROTULO_MOTIVO_BAIXA[b.motivo]}</DadoLinha>
              <DadoLinha rotulo="Destino">{ROTULO_DESTINO_BAIXA[b.destino]}</DadoLinha>
              <DadoLinha rotulo="Valor de venda">{b.valorVenda != null ? brl(b.valorVenda) : ''}</DadoLinha>
              <DadoLinha rotulo="Valor contábil na baixa">{d.semDados ? '' : brl(d.valorAtual)}</DadoLinha>
            </dl>
          </section>
        )}
      </div>
    </Janela>
  );
};
