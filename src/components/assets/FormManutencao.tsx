import React, { useState } from 'react';
import { CheckCircle2, ClipboardList, Save, Wrench, XCircle } from 'lucide-react';
import { IconeDado } from '../ui/iconesDado.ts';
import { COR_ASSUNTO, TituloSecao } from '../ui/CartaoInfo.tsx';
import { useApp } from '../../context/AppContext.tsx';
import type { Asset, CategoriaAnexoAtivo, DadosManutencao, Manutencao, TipoManutencao } from '../../types/index.ts';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { Janela } from '../ui/Janela.tsx';
import { contratosVigentesDoAtivo, nomeContrato } from '../../utils/contratos.ts';
import { ROTULO_TIPO_MANUTENCAO, statusAposManutencao } from '../../utils/cicloVida.ts';
import { formatCurrency, formatDate, isoLocal } from '../../utils/formatters.ts';
import { ArquivosParaEnviar, enviarArquivos, type ArquivoParaEnviar } from './ArquivosParaEnviar.tsx';
import { chamadoEmAberto, chamadosDaPessoa, chamadosDoAtivo } from '../../utils/vinculos.ts';
import { CampoMoeda } from '../ui/Campos.tsx';

/** abrir = "Enviar para manutenção"; feita = histórico sem mudar o status; concluir/cancelar = encerrar a aberta */
export type ModoManutencao = 'abrir' | 'feita' | 'concluir' | 'cancelar';

const TITULO: Record<ModoManutencao, string> = {
  abrir: 'Enviar para manutenção',
  feita: 'Registrar manutenção já feita',
  concluir: 'Concluir manutenção',
  cancelar: 'Cancelar manutenção',
};

const CATEGORIAS_ABERTURA: CategoriaAnexoAtivo[] = ['orcamento', 'os', 'laudo', 'foto', 'outro'];
const CATEGORIAS_CONCLUSAO: CategoriaAnexoAtivo[] = ['os', 'laudo', 'orcamento', 'foto', 'outro'];

const ROTULO_RETORNO = { em_uso: 'Em uso', disponivel: 'Disponível' } as const;

interface FormManutencaoProps {
  asset: Asset;
  modo: ModoManutencao;
  /** A manutenção em andamento (concluir ou cancelar) */
  manutencao?: Manutencao;
  /** Fase 9: aberto pelo botão do chamado, já ligado a ele */
  chamadoInicial?: string;
  onClose: () => void;
}

/**
 * Fase 8: formulário de manutenção em tela cheia no celular (modal-tela).
 * Nada grava antes do clique no botão; os anexos sobem só depois que a
 * manutenção existe, ligados a ela.
 */
export const FormManutencao: React.FC<FormManutencaoProps> = ({ asset, modo, manutencao, chamadoInicial, onClose }) => {
  const {
    fornecedores,
    contratos,
    tickets,
    abrirManutencao,
    registrarManutencaoFeita,
    encerrarManutencao,
    anexarArquivoAtivo,
  } = useApp();
  const hoje = isoLocal(new Date());
  const encerrando = modo === 'concluir' || modo === 'cancelar';

  // Abrir / registrar já feita
  const [tipo, setTipo] = useState<TipoManutencao>(modo === 'feita' ? 'upgrade' : 'corretiva');
  const [fornecedorId, setFornecedorId] = useState('');
  const [descricao, setDescricao] = useState('');
  const [numeroOs, setNumeroOs] = useState('');
  const [contratoId, setContratoId] = useState('');
  const [chamadoId, setChamadoId] = useState(chamadoInicial ?? '');
  const [abertaEm, setAbertaEm] = useState(hoje);
  const [previsao, setPrevisao] = useState('');
  // Vazio = sem valor
  const [custo, setCusto] = useState<number | undefined>(encerrando && manutencao ? manutencao.custo : undefined);
  const [cobertoGarantia, setCobertoGarantia] = useState(false);
  // Conclusão (também a data da manutenção já feita)
  const [concluidaEm, setConcluidaEm] = useState(hoje);
  const [observacoes, setObservacoes] = useState('');
  const [anexos, setAnexos] = useState<ArquivoParaEnviar[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const opcoesFornecedor = fornecedores.filter((f) => f.ativo || f.id === fornecedorId);
  const opcoesContrato = contratosVigentesDoAtivo(asset.id, contratos);
  // Fase 9: primeiro os chamados deste equipamento; depois os em aberto de quem está com ele
  const chamadosDoEquipamento = chamadosDoAtivo(tickets, asset.id);
  const chamadosDoCustodiante = asset.custodianteId
    ? chamadosDaPessoa(tickets, asset.custodianteId).filter((t) => t.ativoId !== asset.id && chamadoEmAberto(t))
    : [];
  const temChamados = chamadosDoEquipamento.length + chamadosDoCustodiante.length > 0;
  const retorno = asset.usoGeral ? 'Em operação' : ROTULO_RETORNO[statusAposManutencao(asset)];

  const valores = JSON.stringify([tipo, fornecedorId, descricao, numeroOs, contratoId, chamadoId, abertaEm, previsao,
    custo, cobertoGarantia, concluidaEm, observacoes]);
  const [valoresIniciais] = useState(valores);
  const itensPendentes = valores !== valoresIniciais || anexos.length ? [`${TITULO[modo]} (${asset.tag}) não salvo`] : [];
  useRegistrarPendencias(`manutencao:${asset.id}:${modo}`, itensPendentes);

  const fechar = () => {
    if (!salvando) void confirmarDescarte(itensPendentes).then((ok) => ok && onClose());
  };

  const mudarTipo = (novo: TipoManutencao) => {
    setTipo(novo);
    // Acionar a garantia é, por definição, coberto por ela
    if (novo === 'garantia') setCobertoGarantia(true);
  };

  const dadosManutencao = (): DadosManutencao => ({
    tipo,
    descricao,
    numeroOs: numeroOs || undefined,
    fornecedorId: fornecedorId || undefined,
    contratoId: contratoId || undefined,
    chamadoId: chamadoId || undefined,
    abertaEm,
    previsao: modo === 'abrir' ? previsao || undefined : undefined,
    custo: custo ?? 0,
    cobertoGarantia,
    observacoes: observacoes || undefined,
  });

  const gravar = async (): Promise<{ id?: string; erro?: string | null }> => {
    if (modo === 'abrir') return abrirManutencao(asset.id, dadosManutencao());
    if (modo === 'feita') return registrarManutencaoFeita(asset.id, { ...dadosManutencao(), concluidaEm });
    if (!manutencao) return { erro: 'Manutenção não encontrada.' };
    const erroEncerrar = await encerrarManutencao(manutencao.id, modo === 'concluir' ? 'concluida' : 'cancelada', {
      concluidaEm: modo === 'concluir' ? concluidaEm : undefined,
      custo: modo === 'concluir' ? custo : undefined,
      observacoes: observacoes || undefined,
    });
    return { id: manutencao.id, erro: erroEncerrar };
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    setErro('');
    setSalvando(true);
    const r = await gravar();
    if (r.erro || !r.id) {
      setErro(r.erro || 'Não foi possível salvar.');
      setSalvando(false);
      return;
    }
    // Os arquivos sobem só agora, ligados à manutenção salva
    await enviarArquivos(anexarArquivoAtivo, asset.id, anexos, { manutencaoId: r.id });
    onClose();
  };

  const id = (campo: string) => `manutencao-${asset.id}-${campo}`;
  const BotaoIcone = modo === 'concluir' ? CheckCircle2 : modo === 'cancelar' ? XCircle : modo === 'abrir' ? Wrench : Save;

  return (
    <Janela
      tamanho="m"
      idTitulo={id('titulo')}
      icone={<BotaoIcone className="ico" aria-hidden="true" />}
      titulo={TITULO[modo]}
      subtitulo={`${asset.tag} · ${asset.nome}`}
      onFechar={fechar}
      rodape={
        <>
          <button type="button" onClick={fechar} disabled={salvando} className="btn btn-secundario">
            {modo === 'cancelar' ? 'Voltar' : 'Cancelar'}
          </button>
          <button type="submit" form={id('form')} disabled={salvando} className={`btn ${modo === 'cancelar' ? 'btn-perigo' : 'btn-primario'}`}>
            {salvando ? 'Salvando...' : TITULO[modo]}
          </button>
        </>
      }
    >
      <form id={id('form')} onSubmit={salvar} className="space-y-4">
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
          {modo === 'abrir' && `O ativo fica "Em manutenção" até a conclusão. A custódia não muda.`}
          {modo === 'feita' && 'Lança no histórico um serviço já concluído (ex.: troca de SSD em março), sem mudar o status do ativo.'}
          {encerrando && `Ao ${modo === 'concluir' ? 'concluir' : 'cancelar'}, o ativo volta para "${retorno}".`}
          {modo === 'cancelar' && ' A manutenção fica no histórico como cancelada. Não dá para reabrir: se precisar, envie para manutenção de novo.'}
        </p>

        {encerrando && manutencao && (
          <div className="space-y-0.5 rounded-lg border border-slate-200 px-3 py-2 text-slate-700">
            <p className="font-semibold break-words text-slate-900">
              {ROTULO_TIPO_MANUTENCAO[manutencao.tipo]} · {manutencao.descricao}
            </p>
            <p className="text-slate-600">
              Aberta em {formatDate(manutencao.abertaEm)}
              {manutencao.previsao ? ` · previsão ${formatDate(manutencao.previsao)}` : ''} · custo estimado{' '}
              {formatCurrency(manutencao.custo)}
            </p>
          </div>
        )}

        {!encerrando && (
          <div className="cartao p-4">
            <TituloSecao icone={ClipboardList} cor={COR_ASSUNTO.equipamento} className="mb-3">Dados da manutenção</TituloSecao>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div>
                <label htmlFor={id('tipo')} className="rotulo"><IconeDado rotulo="Tipo *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Tipo *</label>
                <select id={id('tipo')} value={tipo} onChange={(e) => mudarTipo(e.target.value as TipoManutencao)} className="campo">
                  {(Object.keys(ROTULO_TIPO_MANUTENCAO) as TipoManutencao[]).map((t) => (
                    <option key={t} value={t}>
                      {ROTULO_TIPO_MANUTENCAO[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={id('fornecedor')} className="rotulo"><IconeDado rotulo="Fornecedor" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Fornecedor</label>
                <select id={id('fornecedor')} value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} className="campo">
                  <option value="">T.I. interna (sem fornecedor)</option>
                  {opcoesFornecedor.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2 xl:col-span-2">
                <label htmlFor={id('descricao')} className="rotulo"><IconeDado rotulo="Descrição *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Descrição *</label>
                <textarea
                  id={id('descricao')}
                  rows={1}
                  required
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder={modo === 'abrir' ? 'Ex.: tela piscando, troca do painel LCD' : 'Ex.: troca do SSD por 1 TB'}
                  className="campo"
                />
              </div>
              <div>
                <label htmlFor={id('os')} className="rotulo"><IconeDado rotulo="Nº da OS ou protocolo" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Nº da OS ou protocolo</label>
                <input id={id('os')} type="text" value={numeroOs} onChange={(e) => setNumeroOs(e.target.value)} className="campo font-mono" />
              </div>
              <div>
                <label htmlFor={id('contrato')} className="rotulo"><IconeDado rotulo="Coberto por contrato" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Coberto por contrato</label>
                <select
                  id={id('contrato')}
                  value={contratoId}
                  onChange={(e) => setContratoId(e.target.value)}
                  disabled={opcoesContrato.length === 0}
                  aria-describedby={opcoesContrato.length === 0 ? id('contrato-ajuda') : undefined}
                  className="campo"
                >
                  <option value="">— nenhum —</option>
                  {opcoesContrato.map((c) => (
                    <option key={c.id} value={c.id}>
                      {nomeContrato(c)}
                    </option>
                  ))}
                </select>
                {opcoesContrato.length === 0 && (
                  <p id={id('contrato-ajuda')} className="ajuda">
                    Nenhum contrato vigente cobre este ativo.
                  </p>
                )}
              </div>
              {temChamados && (
                <div className="md:col-span-2 xl:col-span-2">
                  <label htmlFor={id('chamado')} className="rotulo"><IconeDado rotulo="Chamado de origem" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Chamado de origem</label>
                  <select id={id('chamado')} value={chamadoId} onChange={(e) => setChamadoId(e.target.value)} className="campo">
                    <option value="">— nenhum —</option>
                    {chamadosDoEquipamento.length > 0 && (
                      <optgroup label="Deste equipamento">
                        {chamadosDoEquipamento.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.codigo} · {t.titulo}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {chamadosDoCustodiante.length > 0 && (
                      <optgroup label="Em aberto de quem está com ele">
                        {chamadosDoCustodiante.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.codigo} · {t.titulo}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor={id('aberta')} className="rotulo"><IconeDado rotulo="Aberta em *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Aberta em *</label>
                <input id={id('aberta')} type="date" required value={abertaEm} onChange={(e) => setAbertaEm(e.target.value)} className="campo" />
              </div>
              {modo === 'abrir' ? (
                <div>
                  <label htmlFor={id('previsao')} className="rotulo"><IconeDado rotulo="Previsão de retorno" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Previsão de retorno</label>
                  <input
                    id={id('previsao')}
                    type="date"
                    min={abertaEm || undefined}
                    value={previsao}
                    onChange={(e) => setPrevisao(e.target.value)}
                    className="campo"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor={id('concluida')} className="rotulo"><IconeDado rotulo="Concluída em *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Concluída em *</label>
                  <input
                    id={id('concluida')}
                    type="date"
                    required
                    min={abertaEm || undefined}
                    value={concluidaEm}
                    onChange={(e) => setConcluidaEm(e.target.value)}
                    className="campo"
                  />
                </div>
              )}
              <div>
                <label htmlFor={id('custo')} className="rotulo">
                  <IconeDado rotulo="Custo" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />{modo === 'abrir' ? 'Custo estimado' : 'Custo'}
                </label>
                <CampoMoeda id={id('custo')} valor={custo} onMudar={setCusto} />
              </div>
              <div className="flex items-end pb-2.5">
                <label htmlFor={id('garantia')} className="inline-flex items-center gap-2 font-semibold text-slate-700">
                  <input id={id('garantia')} type="checkbox" checked={cobertoGarantia} onChange={(e) => setCobertoGarantia(e.target.checked)} />
                  Coberto pela garantia
                </label>
              </div>
            </div>
          </div>
        )}

        {modo === 'concluir' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <div>
              <label htmlFor={id('concluida')} className="rotulo"><IconeDado rotulo="Concluída em *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Concluída em *</label>
              <input
                id={id('concluida')}
                type="date"
                required
                min={manutencao?.abertaEm}
                value={concluidaEm}
                onChange={(e) => setConcluidaEm(e.target.value)}
                className="campo"
              />
            </div>
            <div>
              <label htmlFor={id('custo')} className="rotulo"><IconeDado rotulo="Custo final" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Custo final</label>
              <CampoMoeda id={id('custo')} valor={custo} onMudar={setCusto} />
            </div>
          </div>
        )}

        <div>
          <label htmlFor={id('obs')} className="rotulo">
            <IconeDado rotulo={modo === 'cancelar' ? 'Motivo' : 'Observações'} className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />{modo === 'cancelar' ? 'Motivo do cancelamento' : 'Observações'}
          </label>
          <textarea
            id={id('obs')}
            rows={2}
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            placeholder={modo === 'concluir' ? 'Ex.: painel trocado, testado com o usuário' : undefined}
            className="campo"
          />
        </div>

        {modo !== 'cancelar' && (
          <ArquivosParaEnviar
            id={id('anexos')}
            rotulo="Anexos (orçamento, OS, laudo, nota de serviço, foto)"
            itens={anexos}
            onChange={setAnexos}
            categorias={modo === 'abrir' ? CATEGORIAS_ABERTURA : CATEGORIAS_CONCLUSAO}
          />
        )}

        {erro && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700" role="alert">
            {erro}
          </p>
        )}
      </form>
    </Janela>
  );
};
