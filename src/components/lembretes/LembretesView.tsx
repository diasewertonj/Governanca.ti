import React, { useState } from 'react';
import { CheckCircle2, Plus, XCircle, Bell } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import type { Lembrete } from '../../types/index.ts';
import { formatDate, formatDateTime, isoLocal } from '../../utils/formatters.ts';
import { lembreteFantasma, totalLembretesAbertos, totalLembretesParaHoje } from '../../utils/lembretes.ts';
import { Abas } from '../ui/Abas.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CabecalhoTela, Vazio } from '../ui/Tela.tsx';

const hojeISO = () => isoLocal(new Date());

/** Situação do lembrete em aberto: vencido, vence hoje ou futuro */
export function situacaoLembrete(l: Pick<Lembrete, 'status' | 'venceEm'>, hoje = hojeISO()) {
  if (l.status !== 'aberto') return l.status;
  if (l.venceEm < hoje) return 'vencido';
  if (l.venceEm === hoje) return 'hoje';
  return 'futuro';
}

/**
 * Fase 6: lembretes da T.I. (só no painel, por enquanto). Nascem dos passos do
 * checklist (ex.: "excluir a conta em 30 dias", "coletar a assinatura do termo")
 * ou são criados à mão. Concluir pede um registro do que foi feito.
 */
export const LembretesView: React.FC = () => {
  const { lembretes, tickets, employees, processoItens, criarLembrete, encerrarLembrete, setSelectedTicketIdForDetail, abrirFicha } = useApp();
  const [filtro, setFiltro] = useState<'abertos' | 'encerrados'>('abertos');
  const [novo, setNovo] = useState<{ titulo: string; descricao: string; venceEm: string } | null>(null);
  const [encerrando, setEncerrando] = useState<{ id: string; status: 'feito' | 'cancelado'; obs: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const hoje = hojeISO();
  const lista = lembretes
    // Lembrete de passo já concluído é fantasma: fora da lista e do total (utils/lembretes.ts)
    .filter((l) => (filtro === 'abertos' ? l.status === 'aberto' && !lembreteFantasma(l, processoItens) : l.status !== 'aberto'))
    .sort((a, b) => (filtro === 'abertos' ? a.venceEm.localeCompare(b.venceEm) : b.venceEm.localeCompare(a.venceEm)));
  // "Para hoje" (vencidos ou vencendo hoje): o mesmo total do selo do menu e do Início,
  // rotulado no subtítulo. O contador da aba "Em aberto" conta a lista inteira
  // (inclui os futuros), para contador e lista terem a mesma base visível.
  const paraHoje = totalLembretesParaHoje(lembretes, hoje, processoItens);
  const abertos = totalLembretesAbertos(lembretes, processoItens);
  const nomeDe = (id?: string) => employees.find((e) => e.id === id)?.nome;
  const chamado = (id?: string) => tickets.find((t) => t.id === id);
  const lembreteEncerrando = encerrando ? lembretes.find((l) => l.id === encerrando.id) : undefined;

  // Trava o clique duplo enquanto grava
  const [gravando, setGravando] = useState(false);
  const rascunho = novo && (novo.titulo.trim() || novo.descricao.trim()) ? ['Lembrete novo não salvo'] : [];
  useRegistrarPendencias('lembrete-novo', rascunho);
  const fecharNovo = () => {
    if (gravando) return;
    void confirmarDescarte(rascunho).then((ok) => {
      if (!ok) return;
      setNovo(null);
      setErro(null);
    });
  };

  const salvarNovo = async () => {
    if (gravando) return;
    if (!novo || !novo.titulo.trim() || !novo.venceEm) return setErro('Informe o título e a data.');
    setGravando(true);
    const falha = await criarLembrete({ titulo: novo.titulo.trim(), descricao: novo.descricao.trim() || undefined, venceEm: novo.venceEm });
    setGravando(false);
    if (falha) return setErro(falha);
    setErro(null);
    setNovo(null);
  };

  const confirmarEncerramento = async () => {
    if (!encerrando || gravando) return;
    if (encerrando.status === 'cancelado' && !encerrando.obs.trim()) return setErro('Informe o motivo do cancelamento.');
    setGravando(true);
    const falha = await encerrarLembrete(encerrando.id, encerrando.status, encerrando.obs.trim() || undefined);
    setGravando(false);
    if (falha) return setErro(falha);
    setErro(null);
    setEncerrando(null);
  };

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Lembretes"
        subtitulo={
          <>
            Lembretes com data para a equipe de T.I.: exclusões programadas, transferência de dados, assinaturas a coletar.
            <span className={`ml-1 font-semibold ${paraHoje ? 'text-red-700' : ''}`}>
              {paraHoje
                ? `${paraHoje} para hoje (vencidos ou vencendo hoje)${abertos > paraHoje ? `, de ${abertos} em aberto no total` : ''}.`
                : abertos
                  ? `Nenhum para hoje; ${abertos} em aberto para os próximos dias.`
                  : 'Nenhum para hoje.'}
            </span>
          </>
        }
        acoes={
          <button type="button" onClick={() => setNovo({ titulo: '', descricao: '', venceEm: hoje })} className="btn btn-primario">
            <Plus /> Novo lembrete
          </button>
        }
        abas={
          <Abas
            rotulo="Lembretes"
            ativa={filtro}
            onMudar={setFiltro}
            itens={[
              { id: 'abertos', rotulo: 'Em aberto', contador: abertos },
              { id: 'encerrados', rotulo: 'Encerrados' },
            ]}
          />
        }
      />

      {erro && !novo && !encerrando && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}

      <div className="cartao-tabela">
        <table className="tabela tabela-cartoes">
          <thead>
            <tr>
              <th>Lembrete</th>
              <th>Vencimento</th>
              <th>Situação</th>
              <th className="col-acoes">Ações</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 ? (
              <tr>
                <td colSpan={4}>
                  {/* Seção 21: "Novo lembrete" fica só no cabeçalho; o vazio só explica */}
                  <Vazio titulo={filtro === 'abertos' ? 'Nenhum lembrete em aberto' : 'Nenhum lembrete encerrado'}>
                    {filtro === 'abertos'
                      ? 'Os lembretes nascem dos passos do checklist ou são criados à mão.'
                      : 'Os lembretes concluídos ou cancelados aparecem aqui.'}
                  </Vazio>
                </td>
              </tr>
            ) : (
              lista.map((l) => {
                const sit = situacaoLembrete(l, hoje);
                const tkt = chamado(l.chamadoId);
                return (
                  <tr key={l.id}>
                    <td data-label="Lembrete">
                      <span className="font-semibold text-slate-900 block">{l.titulo}</span>
                      {l.descricao && <span className="text-slate-600 block">{l.descricao}</span>}
                      <span className="text-slate-500 block">
                        {l.colaboradorId &&
                          (nomeDe(l.colaboradorId) ? (
                            <button type="button" onClick={() => abrirFicha({ tipo: 'colaborador', id: l.colaboradorId as string })} className="link">
                              {nomeDe(l.colaboradorId)}
                            </button>
                          ) : (
                            'colaborador'
                          ))}
                        {tkt && (
                          <>
                            {l.colaboradorId && ' · '}
                            <button type="button" onClick={() => setSelectedTicketIdForDetail(tkt.id)} className="link">
                              {tkt.codigo}
                            </button>
                          </>
                        )}
                      </span>
                      {l.status !== 'aberto' && (
                        <span className="text-slate-500 block">
                          {l.status === 'feito' ? 'Concluído' : 'Cancelado'} por {nomeDe(l.concluidoPor) || 'T.I.'}
                          {l.concluidoEm ? ` em ${formatDateTime(l.concluidoEm)}` : ''}
                          {l.observacaoConclusao ? ` — “${l.observacaoConclusao}”` : ''}
                        </span>
                      )}
                    </td>
                    <td data-label="Vencimento">{formatDate(l.venceEm)}</td>
                    <td data-label="Situação">
                      {sit === 'vencido' && <span className="selo selo-problema">Vencido</span>}
                      {sit === 'hoje' && <span className="selo selo-atencao">Vence hoje</span>}
                      {sit === 'futuro' && <span className="selo selo-info">Em aberto</span>}
                      {sit === 'feito' && <span className="selo selo-ok">Concluído</span>}
                      {sit === 'cancelado' && <span className="selo selo-neutro">Cancelado</span>}
                    </td>
                    <td data-label="Ações" className="col-acoes">
                      {l.status === 'aberto' && (
                        <span className="acoes-linha">
                          <button type="button" onClick={() => setEncerrando({ id: l.id, status: 'feito', obs: '' })} className="btn btn-sm btn-secundario">
                            <CheckCircle2 /> Concluir
                          </button>
                          <button
                            type="button"
                            onClick={() => setEncerrando({ id: l.id, status: 'cancelado', obs: '' })}
                            title="Cancelar lembrete"
                            aria-label={`Cancelar o lembrete ${l.titulo}`}
                            className="btn-icone btn-icone-perigo"
                          >
                            <XCircle />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {novo && (
        <Janela
          tamanho="p"
          titulo="Novo lembrete"
          subtitulo="Lembrete com data para a equipe de T.I."
          icone={<Bell className="ico" />}
          onFechar={fecharNovo}
          idTitulo="janela-novo-lembrete"
          rodape={
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={fecharNovo} className="btn btn-secundario">
                Cancelar
              </button>
              <button type="submit" form="form-lembrete" disabled={gravando} className="btn btn-primario">
                {gravando ? 'Salvando…' : 'Salvar'}
              </button>
            </div>
          }
        >
          <form
            id="form-lembrete"
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void salvarNovo();
            }}
          >
            <div>
              <label htmlFor="lem-titulo" className="rotulo">
                O que precisa ser feito *
              </label>
              <input id="lem-titulo" className="campo" value={novo.titulo} onChange={(e) => setNovo({ ...novo, titulo: e.target.value })} />
            </div>
            <div>
              <label htmlFor="lem-data" className="rotulo">
                Vence em *
              </label>
              <input id="lem-data" type="date" className="campo" value={novo.venceEm} onChange={(e) => setNovo({ ...novo, venceEm: e.target.value })} />
            </div>
            <div>
              <label htmlFor="lem-desc" className="rotulo">
                Detalhes
              </label>
              <textarea id="lem-desc" className="campo" rows={3} placeholder="Opcional" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
            </div>
            {erro && (
              <p className="erro" role="alert">
                {erro}
              </p>
            )}
          </form>
        </Janela>
      )}

      {encerrando && (
        <Janela
          tamanho="p"
          titulo={encerrando.status === 'feito' ? 'Concluir lembrete' : 'Cancelar lembrete'}
          icone={<Bell className="ico" />}
          subtitulo={lembreteEncerrando?.titulo}
          onFechar={() => {
            setEncerrando(null);
            setErro(null);
          }}
          idTitulo="janela-encerrar-lembrete"
          rodape={
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setEncerrando(null);
                  setErro(null);
                }}
                className="btn btn-secundario"
              >
                Voltar
              </button>
              <button type="button" onClick={confirmarEncerramento} disabled={gravando} className={encerrando.status === 'feito' ? 'btn btn-primario' : 'btn btn-perigo'}>
                {encerrando.status === 'feito' ? 'Confirmar conclusão' : 'Confirmar cancelamento'}
              </button>
            </div>
          }
        >
          <div>
            <label htmlFor="lem-obs" className="rotulo">
              {encerrando.status === 'feito' ? 'O que foi feito' : 'Motivo do cancelamento *'}
            </label>
            <textarea
              id="lem-obs"
              className="campo"
              rows={3}
              placeholder={encerrando.status === 'feito' ? 'Opcional' : ''}
              value={encerrando.obs}
              onChange={(e) => setEncerrando({ ...encerrando, obs: e.target.value })}
            />
            {erro && (
              <p className="erro" role="alert">
                {erro}
              </p>
            )}
          </div>
        </Janela>
      )}
    </div>
  );
};
