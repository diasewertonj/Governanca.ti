import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { formatDate } from '../../utils/formatters.ts';
import { Plus, Laptop } from 'lucide-react';
import { Busca, CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { chamadoEncerrado, pendenciaDoSolicitante, rotuloSituacao } from '../../utils/atendimento.ts';

interface MyTicketsViewProps {
  onOpenNewTicketModal: () => void;
}

const SELO_STATUS: Record<string, string> = {
  aberto: 'selo-info',
  em_andamento: 'selo-atencao',
  aguardando_terceiro: 'selo-atencao',
  resolvido: 'selo-ok',
  cancelado: 'selo-neutro',
};

type FiltroSituacao = 'todos' | 'acao' | 'abertos' | 'encerrados';

export const MyTicketsView: React.FC<MyTicketsViewProps> = ({ onOpenNewTicketModal }) => {
  const { currentUser, tickets, assets, setSelectedTicketIdForDetail } = useApp();
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<FiltroSituacao>('todos');

  if (!currentUser) return null;

  const meus = tickets.filter((t) => t.solicitanteId === currentUser.id);
  const pendentes = meus.filter((t) => pendenciaDoSolicitante(t, currentUser.id)).length;
  const termo = busca.trim().toLowerCase();
  const filtrados = meus
    .filter((t) => {
      if (situacao === 'acao') return !!pendenciaDoSolicitante(t, currentUser.id);
      if (situacao === 'abertos') return !chamadoEncerrado(t);
      if (situacao === 'encerrados') return chamadoEncerrado(t);
      return true;
    })
    .filter((t) => !termo || [t.codigo, t.titulo, t.categoria, t.descricao].some((v) => (v || '').toLowerCase().includes(termo)))
    // O que precisa de você vem primeiro (a ordem do resto não muda)
    .map((t, i) => ({ t, i, p: pendenciaDoSolicitante(t, currentUser.id) ? 0 : 1 }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .map((x) => x.t);

  const getAsset = (assetId?: string) => assets.find((a) => a.id === assetId);
  const filtrando = !!termo || situacao !== 'todos';

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Meus chamados"
        subtitulo={
          pendentes > 0
            ? `${pendentes} ${pendentes === 1 ? 'chamado precisa' : 'chamados precisam'} de você (responder ou avaliar)`
            : 'Chamados abertos por você e a situação de cada um'
        }
        acoes={
          <button type="button" onClick={onOpenNewTicketModal} className="btn btn-primario">
            <Plus /> Novo chamado
          </button>
        }
        filtros={
          meus.length > 0 ? (
            <>
              <Busca id="meus-chamados-busca" valor={busca} onMudar={setBusca} placeholder="Buscar por código, título ou categoria…" />
              <select value={situacao} onChange={(e) => setSituacao(e.target.value as FiltroSituacao)} aria-label="Filtrar meus chamados" className="campo campo-sm">
                <option value="todos">Todos</option>
                <option value="acao">Precisam de você{pendentes ? ` (${pendentes})` : ''}</option>
                <option value="abertos">Em aberto</option>
                <option value="encerrados">Encerrados</option>
              </select>
            </>
          ) : undefined
        }
      />

      <div className="cartao-tabela">
        <table className="tabela tabela-cartoes">
          <thead>
            <tr>
              <th>Código</th>
              <th>Chamado</th>
              <th>Abertura</th>
              <th>Situação</th>
              <th className="col-acoes">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtrados.length > 0 ? (
              filtrados.map((tkt) => {
                const asset = getAsset(tkt.ativoId);
                const pendencia = pendenciaDoSolicitante(tkt, currentUser.id);
                return (
                  <tr
                    key={tkt.id}
                    onClick={() => setSelectedTicketIdForDetail(tkt.id)}
                    className={`cursor-pointer ${pendencia ? 'bg-amber-50/70 hover:bg-amber-50' : 'hover:bg-slate-50/70'}`}
                  >
                    <td data-label="Código" className="font-mono font-semibold text-slate-800">
                      {tkt.codigo}
                    </td>
                    <td data-label="Chamado">
                      <span className="font-semibold text-slate-900 block break-words">{tkt.titulo}</span>
                      <span className="texto-aux flex flex-wrap items-center gap-x-2">
                        <span className="capitalize">{tkt.categoria}</span>
                        {asset && (
                          <span className="text-blue-700 flex items-center gap-1">
                            <Laptop className="ico-sm" />
                            {asset.tag} ({asset.nome})
                          </span>
                        )}
                      </span>
                    </td>
                    <td data-label="Abertura" className="text-slate-600">
                      {formatDate(tkt.dataCriacao)}
                    </td>
                    <td data-label="Situação">
                      <span className="flex flex-wrap items-center gap-1">
                        {pendencia === 'responder' ? (
                          <span className="selo selo-atencao font-semibold">Aguardando você</span>
                        ) : (
                          <span className={`selo ${SELO_STATUS[tkt.status] || 'selo-neutro'}`}>{rotuloSituacao(tkt)}</span>
                        )}
                        {pendencia === 'avaliar' && <span className="selo selo-info">Avalie o atendimento</span>}
                      </span>
                    </td>
                    <td data-label="Ações" className="col-acoes">
                      <span className="acoes-linha">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedTicketIdForDetail(tkt.id);
                          }}
                          aria-label={`Abrir o chamado ${tkt.codigo}`}
                          className={`btn btn-sm ${pendencia ? 'btn-primario' : 'btn-secundario'}`}
                        >
                          {pendencia === 'responder' ? 'Responder' : pendencia === 'avaliar' ? 'Avaliar' : 'Abrir'}
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={5}>
                  {filtrando ? (
                    <Vazio titulo="Nenhum chamado com esse filtro">Mude a busca ou escolha "Todos".</Vazio>
                  ) : (
                    <Vazio
                      titulo="Nenhum chamado aberto"
                      acao={
                        <button type="button" onClick={onOpenNewTicketModal} className="btn btn-sm btn-primario">
                          Abrir chamado
                        </button>
                      }
                    >
                      Precisa de ajuda da T.I.? Abra um chamado.
                    </Vazio>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
