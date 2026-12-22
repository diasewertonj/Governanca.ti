import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, ExternalLink, Pencil, Plus, ShieldCheck, Undo2, XCircle } from 'lucide-react';
import { corrigirManutencaoDb, erroCorrecaoManutencao, reabrirManutencaoDb, type CorrecaoManutencao } from '../../services/manutencaoDb.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { pedirTexto } from '../ui/dialogo.tsx';
import { CampoMoeda } from '../ui/Campos.tsx';
import { comQuemEstava } from '../../utils/vinculos.ts';
import { useApp } from '../../context/AppContext.tsx';
import type { Asset, Manutencao, StatusManutencao } from '../../types/index.ts';
import { formatCurrency, formatDate } from '../../utils/formatters.ts';
import { nomeContrato } from '../../utils/contratos.ts';
import {
  ROTULO_STATUS_MANUTENCAO,
  ROTULO_TIPO_MANUTENCAO,
  custoAcumulado,
  manutencoesOrdenadas,
  totalGastoManutencoes,
} from '../../utils/cicloVida.ts';
import { AbrirArquivo } from '../comum/AbrirArquivo.tsx';
import { ROTULO_CATEGORIA_ANEXO } from './AnexosAtivo.tsx';
import { FormManutencao, type ModoManutencao } from './FormManutencao.tsx';
import { Dado, Janela } from '../ui/Janela.tsx';

const SELO_STATUS: Record<StatusManutencao, string> = {
  em_andamento: 'selo-atencao',
  concluida: 'selo-ok',
  cancelada: 'selo-neutro',
};

/** Fase 9: chamado e pessoas da manutenção abrem a ficha por cima */
const LINK = 'link inline-flex items-center gap-0.5';

/**
 * Fase 8: manutenções do ativo (só a T.I.), da mais recente para a mais antiga,
 * com total gasto e custo acumulado. A manutenção em andamento tem "Concluir"
 * e "Cancelar"; "Registrar manutenção já feita" lança histórico sem mudar o status.
 */
export const ManutencoesAtivo: React.FC<{ asset: Asset; podeEditar: boolean }> = ({ asset, podeEditar }) => {
  const { fornecedores, contratos, tickets, employees, setSelectedTicketIdForDetail, setSelectedEmployeeIdFor360, refreshSupabaseData } = useApp();
  const [form, setForm] = useState<{ modo: ModoManutencao; manutencao?: Manutencao } | null>(null);
  const [corrigindo, setCorrigindo] = useState<Manutencao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // Desfazer só quando não há outra em andamento (o banco garante uma aberta por ativo)
  const podeReabrir = !(asset.historicoManutencao || []).some((x) => x.status === 'em_andamento');

  const desfazer = async (m: Manutencao) => {
    const motivo = await pedirTexto(
      `${m.status === 'concluida' ? 'Desfazer a conclusão' : 'Desfazer o cancelamento'} de "${m.descricao}"?\n\n` +
        'A manutenção volta a "em andamento" e o equipamento a "em manutenção". Informe o motivo (fica registrado na observação).'
    );
    if (!motivo) return;
    setErro(null);
    try {
      await reabrirManutencaoDb(m.id, motivo);
      await refreshSupabaseData();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  const lista = manutencoesOrdenadas(asset.historicoManutencao);
  const nomeFornecedor = (id?: string) => (id ? fornecedores.find((f) => f.id === id)?.nome || 'Fornecedor removido' : 'T.I. interna');
  const contrato = (id?: string) => contratos.find((c) => c.id === id);
  const chamado = (id?: string) => tickets.find((t) => t.id === id);

  return (
    <div className="space-y-4">
      <section className="cartao space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="secao-titulo">Custos de manutenção</h3>
          {podeEditar && (
            <button type="button" onClick={() => setForm({ modo: 'feita' })} className="btn btn-sm btn-secundario">
              <Plus aria-hidden="true" /> Registrar manutenção já feita
            </button>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Dado rotulo="Manutenções">{lista.length}</Dado>
          <Dado rotulo="Total gasto">
            <span className="num">{formatCurrency(totalGastoManutencoes(lista))}</span>
          </Dado>
          <Dado rotulo="Custo acumulado (compra + manutenções)">
            <span className="num">{formatCurrency(custoAcumulado(asset))}</span>
          </Dado>
        </dl>
      </section>

      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {lista.length === 0 ? (
        <p className="cartao px-4 py-3 texto-aux">Nenhuma manutenção registrada.</p>
      ) : (
        <ul className="space-y-3">
          {lista.map((m) => {
            const ct = contrato(m.contratoId);
            const tk = chamado(m.chamadoId);
            const arquivos = (asset.anexos || []).filter((a) => a.manutencaoId === m.id);
            // Fase 9: com quem estava o equipamento no dia e quem abriu (ambos abrem a ficha da pessoa)
            const comQuem = comQuemEstava(asset, m.abertaEm);
            const abriu = m.criadoPor ? employees.find((e) => e.id === m.criadoPor) : undefined;
            // 22/12 (achado 3): manutenção em andamento mostra com quem o equipamento está AGORA;
            // se mudou de mãos depois da abertura, quem estava com ele na abertura fica ao lado
            const atual = m.status === 'em_andamento' && asset.custodianteId ? employees.find((e) => e.id === asset.custodianteId) : undefined;
            const naAbertura = atual && comQuem && comQuem.colaboradorId !== atual.id ? comQuem : undefined;
            const editavel = podeEditar && m.status !== 'em_andamento';
            return (
              <li key={m.id} className="cartao space-y-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-700">{ROTULO_TIPO_MANUTENCAO[m.tipo]}</span>
                      <span className={`selo ${SELO_STATUS[m.status]}`}>{ROTULO_STATUS_MANUTENCAO[m.status]}</span>
                      {m.cobertoGarantia && (
                        <span className="selo selo-ok">
                          <ShieldCheck aria-hidden="true" /> Coberto pela garantia
                        </span>
                      )}
                    </p>
                    <p className="font-semibold break-words text-slate-900">{m.descricao}</p>
                  </div>
                  <span className={`text-right font-mono font-semibold text-slate-800 ${m.status === 'cancelada' ? 'text-slate-500 line-through' : ''}`}>
                    {formatCurrency(m.custo)}
                    {m.status === 'em_andamento' && <span className="block font-sans font-normal text-slate-500">estimado</span>}
                  </span>
                </div>

                <p className="break-words text-slate-600">
                  {nomeFornecedor(m.fornecedorId)}
                  {m.numeroOs && (
                    <>
                      {' '}
                      · OS <span className="font-mono">{m.numeroOs}</span>
                    </>
                  )}
                  {' · '}Aberta em {formatDate(m.abertaEm)}
                  {m.status === 'concluida' && ` · Concluída em ${formatDate(m.concluidaEm)}`}
                  {m.status === 'em_andamento' && m.previsao && ` · Previsão ${formatDate(m.previsao)}`}
                  {m.status === 'cancelada' && m.encerradoEm && ` · Cancelada em ${formatDate(m.encerradoEm)}`}
                </p>
                {(ct || tk) && (
                  <p className="break-words text-slate-600">
                    {ct && <>Contrato: {nomeContrato(ct)}</>}
                    {ct && tk && ' · '}
                    {tk && (
                      <>
                        Chamado:{' '}
                        <button type="button" onClick={() => setSelectedTicketIdForDetail(tk.id)} className={LINK}>
                          <span className="font-mono">{tk.codigo}</span>
                          <ExternalLink className="ico-sm" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </p>
                )}
                {(comQuem || abriu || atual) && (
                  <p className="break-words text-slate-600">
                    {atual ? (
                      <>
                        Com:{' '}
                        <button type="button" onClick={() => setSelectedEmployeeIdFor360(atual.id)} className={LINK}>
                          {atual.nome}
                          <ExternalLink className="ico-sm" aria-hidden="true" />
                        </button>
                        {naAbertura && ` (na abertura estava com ${naAbertura.colaboradorNome})`}
                      </>
                    ) : comQuem && (
                      <>
                        {comQuem.devolvidoEm ? 'Último a usar' : 'Com'}:{' '}
                        <button type="button" onClick={() => setSelectedEmployeeIdFor360(comQuem.colaboradorId)} className={LINK}>
                          {comQuem.colaboradorNome}
                          <ExternalLink className="ico-sm" aria-hidden="true" />
                        </button>
                        {comQuem.devolvidoEm && ` (devolvido em ${formatDate(comQuem.devolvidoEm)})`}
                      </>
                    )}
                    {(atual || comQuem) && abriu && ' · '}
                    {abriu && (
                      <>
                        Aberta por:{' '}
                        <button type="button" onClick={() => setSelectedEmployeeIdFor360(abriu.id)} className={LINK}>
                          {abriu.nome}
                          <ExternalLink className="ico-sm" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </p>
                )}
                {m.observacoes && <p className="break-words whitespace-pre-wrap text-slate-700">{m.observacoes}</p>}
                {arquivos.length > 0 && (
                  <ul className="flex flex-wrap gap-x-2 gap-y-1">
                    {arquivos.map((a) => (
                      <li key={a.id} className="min-w-0">
                        <AbrirArquivo caminho={a.caminho} rotulo={`${ROTULO_CATEGORIA_ANEXO[a.categoria]}: ${a.nome}`} />
                      </li>
                    ))}
                  </ul>
                )}

                {podeEditar && m.status === 'em_andamento' && (
                  <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                    <button type="button" onClick={() => setForm({ modo: 'cancelar', manutencao: m })} className="btn btn-sm btn-perigo">
                      <XCircle aria-hidden="true" /> Cancelar
                    </button>
                    <button type="button" onClick={() => setForm({ modo: 'concluir', manutencao: m })} className="btn btn-sm btn-secundario">
                      <CheckCircle2 aria-hidden="true" /> Concluir
                    </button>
                  </div>
                )}
                {/* 22/12 (achado 45): encerrada também se corrige (valor, data, OS) ou se desfaz */}
                {editavel && (
                  <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => void desfazer(m)}
                      className="btn btn-sm btn-secundario"
                      title={podeReabrir ? undefined : 'Já há outra manutenção em andamento neste equipamento'}
                      disabled={!podeReabrir}
                    >
                      <Undo2 aria-hidden="true" /> {m.status === 'concluida' ? 'Desfazer conclusão' : 'Desfazer cancelamento'}
                    </button>
                    <button type="button" onClick={() => setCorrigindo(m)} className="btn btn-sm btn-secundario">
                      <Pencil aria-hidden="true" /> Corrigir
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* No body: dentro da ficha (fundo com backdrop-filter e rolagem própria) a janela abriria
          fora da tela no celular, no alto da rolagem da ficha */}
      {form &&
        createPortal(
          <FormManutencao asset={asset} modo={form.modo} manutencao={form.manutencao} onClose={() => setForm(null)} />,
          document.body
        )}
      {corrigindo &&
        createPortal(
          <CorrigirManutencao
            manutencao={corrigindo}
            onFechar={() => setCorrigindo(null)}
            onSalvo={async () => {
              setCorrigindo(null);
              await refreshSupabaseData();
            }}
          />,
          document.body
        )}
    </div>
  );
};

/** 22/12 (achado 45): corrige a manutenção encerrada (o banco recusa se o ativo estiver baixado) */
const CorrigirManutencao: React.FC<{ manutencao: Manutencao; onFechar: () => void; onSalvo: () => void | Promise<void> }> = ({
  manutencao: m,
  onFechar,
  onSalvo,
}) => {
  const [dados, setDados] = useState<CorrecaoManutencao>({
    descricao: m.descricao,
    numeroOs: m.numeroOs || '',
    custo: Number(m.custo) || 0,
    concluidaEm: m.concluidaEm || '',
    observacoes: m.observacoes || '',
  });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const concluida = m.status === 'concluida';
  const salvar = async () => {
    const problema = erroCorrecaoManutencao(dados, m.abertaEm, concluida);
    if (problema) return setErro(problema);
    setSalvando(true);
    setErro(null);
    try {
      await corrigirManutencaoDb(m.id, dados);
      await onSalvo();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  };
  const id = (c: string) => `corrigir-man-${m.id}-${c}`;
  return (
    <Janela
      tamanho="m"
      titulo="Corrigir manutenção"
      subtitulo={`${ROTULO_TIPO_MANUTENCAO[m.tipo]} · ${ROTULO_STATUS_MANUTENCAO[m.status]}`}
      onFechar={onFechar}
      rodape={
        <>
          <button type="button" onClick={onFechar} disabled={salvando} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="button" onClick={() => void salvar()} disabled={salvando} className="btn btn-primario">
            {salvando ? 'Salvando...' : 'Salvar correção'}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="md:col-span-2">
          <label htmlFor={id('descricao')} className="rotulo">Descrição *</label>
          <input id={id('descricao')} value={dados.descricao} onChange={(e) => setDados({ ...dados, descricao: e.target.value })} className="campo" />
        </div>
        <div>
          <label htmlFor={id('os')} className="rotulo">Nº da OS</label>
          <input id={id('os')} value={dados.numeroOs} onChange={(e) => setDados({ ...dados, numeroOs: e.target.value })} className="campo" />
        </div>
        <div>
          <label htmlFor={id('custo')} className="rotulo">Custo</label>
          <CampoMoeda id={id('custo')} valor={dados.custo} onMudar={(v) => setDados({ ...dados, custo: v ?? 0 })} />
        </div>
        {concluida && (
          <div>
            <label htmlFor={id('conclusao')} className="rotulo">Data de conclusão *</label>
            <input id={id('conclusao')} type="date" value={dados.concluidaEm} onChange={(e) => setDados({ ...dados, concluidaEm: e.target.value })} className="campo" />
          </div>
        )}
        <div className="md:col-span-2">
          <label htmlFor={id('obs')} className="rotulo">Observações</label>
          <textarea id={id('obs')} rows={3} value={dados.observacoes} onChange={(e) => setDados({ ...dados, observacoes: e.target.value })} className="campo" />
        </div>
        {erro && (
          <p className="erro md:col-span-2" role="alert">
            {erro}
          </p>
        )}
      </div>
    </Janela>
  );
};
