import React, { useState } from 'react';
import { Key, Laptop, UserMinus } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { Ticket } from '../../types/index.ts';
import { formatDate } from '../../utils/formatters.ts';
import { IconeDado } from '../ui/iconesDado.ts';
import { ROTULO_TIPO_DESLIGAMENTO, resumoPedidoDesligamento } from '../../utils/pedidoRh.ts';

/**
 * Ajustes do desligamento: o "Pedido do RH" organizado (no lugar do texto
 * montado), com o que está com a pessoa hoje, só para leitura. Quem recolhe e
 * desvincula é a T.I., pelo checklist.
 */
export const PedidoDesligamento: React.FC<{ ticket: Ticket; acoes?: React.ReactNode }> = ({ ticket, acoes }) => {
  const { employees, assets, licenses, recursos, processoItens, setSelectedAssetIdFor360 } = useApp();
  const off = ticket.offboarding;
  if (!off) return null;
  const pessoaId = ticket.colaboradorId || off.colaboradorId;
  const pessoa = employees.find((e) => e.id === pessoaId);
  const nome = (id?: string) => employees.find((e) => e.id === id)?.nome || 'a definir';
  // 22/12 (achado 17): depois do recolhimento a lista vem do checklist (pedido/recolhido), não do "agora" zerado
  const itens = processoItens.filter((i) => i.chamadoId === ticket.id);
  const { equipamentos, softwares, doChecklist } = resumoPedidoDesligamento(pessoaId, itens, { ativos: assets, licencas: licenses, recursos });
  const sufixo = (s?: string) => (s === 'feito' ? ' · recolhido' : s === 'nao_se_aplica' ? ' · não se aplica' : s === 'pendente' ? ' · a recolher' : '');
  const sufixoSw = (s?: string) => (s === 'feito' ? ' · encerrado' : s === 'nao_se_aplica' ? ' · não se aplica' : s === 'pendente' ? ' · a encerrar' : '');
  const linha = (rotulo: string, valor: React.ReactNode) => (
      <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
        <span className="inline-flex items-center gap-1.5 text-slate-500">
          <IconeDado rotulo={rotulo} />
          {rotulo}
        </span>
        <span className="text-slate-900 break-words">{valor}</span>
      </div>
  );

  return (
    <section aria-label="Pedido do RH" className="cartao p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="secao-titulo flex items-center gap-2">
          <UserMinus className="ico" aria-hidden="true" />
          Pedido do RH
        </h3>
        {acoes}
      </div>
      <div className="grid grid-cols-1 gap-y-2">
        {linha('Quem sai', pessoa ? `${pessoa.nome} · ${pessoa.cargo}` : 'colaborador não encontrado')}
        {linha('Último dia', formatDate(off.dataDesligamento))}
        {off.tipoDesligamento && linha('Tipo', ROTULO_TIPO_DESLIGAMENTO[off.tipoDesligamento] || off.tipoDesligamento)}
        {linha('E-mail', off.redirecionarEmail ? `encaminhar/dar acesso para ${nome(off.redirecionarEmailParaId)}` : 'não redirecionar')}
        {linha('Arquivos (Drive/OneDrive)', off.transferirDrive ? `transferir para ${nome(off.transferirDriveParaId)}` : 'não transferir')}
        {off.recolhimentoInstrucoes?.trim() && linha('Recolhimento', off.recolhimentoInstrucoes)}
        {off.observacoes?.trim() && linha('Observações', <span className="whitespace-pre-wrap">{off.observacoes}</span>)}
      </div>

      {/* Equipamentos e softwares como etiquetas que quebram linha; listas longas mostram as 12 primeiras */}
      <div className="space-y-3">
        <ListaEtiquetas
          titulo={`${doChecklist ? 'Equipamentos a recolher' : 'Equipamentos com a pessoa'} (${equipamentos.length})`}
          itens={equipamentos.map((a) => ({
            id: a.id,
            texto: `${a.texto}${sufixo(a.situacao)}`,
            onClick: a.ativoId ? () => setSelectedAssetIdFor360(a.ativoId!) : undefined,
          }))}
          icone={<Laptop aria-hidden="true" />}
        />
        <ListaEtiquetas
          titulo={`${doChecklist ? 'Contas e softwares a encerrar' : 'Softwares com a pessoa'} (${softwares.length})`}
          itens={softwares.map((l) => ({ id: l.id, texto: `${l.texto}${sufixoSw(l.situacao)}` }))}
          icone={<Key aria-hidden="true" />}
        />
      </div>
      <p className="text-slate-500">
        {doChecklist
          ? 'Lista do checklist: fica registrado o que foi recolhido e encerrado, mesmo depois de a pessoa sair.'
          : 'A T.I. recolhe os equipamentos e desvincula contas e softwares pelo checklist.'}
      </p>
    </section>
  );
};

const LIMITE_ETIQUETAS = 12;

/** Etiquetas lado a lado (quebram linha); acima de 12, "mostrar todas" */
const ListaEtiquetas: React.FC<{
  titulo: string;
  itens: { id: string; texto: string; onClick?: () => void }[];
  icone: React.ReactNode;
}> = ({ titulo, itens, icone }) => {
  const [todas, setTodas] = useState(false);
  const visiveis = todas ? itens : itens.slice(0, LIMITE_ETIQUETAS);
  return (
    <div>
      <p className="font-semibold text-slate-700 mb-1">{titulo}</p>
      {itens.length === 0 ? (
        <p className="text-slate-500">Nenhum.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {visiveis.map((i) => {
            const conteudo = (
              <>
                {icone}
                <span className="truncate max-w-[16rem]">{i.texto}</span>
              </>
            );
            return i.onClick ? (
              <button key={i.id} type="button" onClick={i.onClick} title={i.texto} className="btn btn-secundario btn-sm">
                {conteudo}
              </button>
            ) : (
              <span key={i.id} title={i.texto} className="selo selo-neutro">
                {conteudo}
              </span>
            );
          })}
          {itens.length > LIMITE_ETIQUETAS && (
            <button type="button" onClick={() => setTodas(!todas)} className="link px-2 py-0.5">
              {todas ? 'mostrar menos' : `mostrar todas (+${itens.length - LIMITE_ETIQUETAS})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
};