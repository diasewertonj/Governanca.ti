import React, { useState } from 'react';
import { FileSignature } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { ItemTermo, Ticket } from '../../types/index.ts';
import { termoCancelado } from '../../utils/termos.ts';
import { termoVigente } from '../../utils/inventario.ts';
import { DOC_DEVOLUCAO_PADRAO, DOC_ENTREGA_PADRAO, itensDoTermo } from '../../utils/processos.ts';
import { ConferenciaTermo } from '../terms/ConferenciaTermo.tsx';
import { COR_ASSUNTO } from '../ui/CartaoInfo.tsx';

const ROTULO_FORMA: Record<string, string> = {
  pendente: 'aguardando assinatura',
  eletronica: 'assinado eletronicamente',
  documento: 'assinado (documento anexado)',
  dispensada: 'assinatura dispensada',
};

/**
 * Termo do processo (entrega na admissão, recibo de devolução no desligamento).
 * Antes era um passo do checklist; agora é uma faixa no fim dele: o botão abre a
 * conferência direto. Com equipamento entregue/recolhido, bloqueia a conclusão
 * até estar assinado (ou com assinatura dispensada).
 */
export function useTermoDoProcesso(ticket: Ticket) {
  const { terms, processoItens, assets, recursos } = useApp();
  const doProcesso = terms.filter((t) => t.chamadoId === ticket.id);
  const termo = doProcesso.find((t) => !termoCancelado(t));
  const ok = !!termo && !!termo.formaAssinatura && termo.formaAssinatura !== 'pendente';
  const tipo = ticket.tipo === 'onboarding' ? 'entrega' : 'devolucao';
  /** Linhas do termo: equipamentos/acessórios entregues (admissão) ou a devolver (desligamento) */
  const linhas = itensDoTermo(tipo, processoItens.filter((i) => i.chamadoId === ticket.id), assets, recursos);
  return { termo, cancelados: doProcesso.filter((t) => termoCancelado(t)), ok, tipo, linhas } as const;
}

export const TermoProcesso: React.FC<{ ticket: Ticket; podeEditar: boolean }> = ({ ticket, podeEditar }) => {
  const { employees, terms, settings, departments, currentUser, createTerm, cancelarTermo, setSelectedTermForPrint } = useApp();
  const { termo, cancelados, ok, tipo, linhas } = useTermoDoProcesso(ticket);
  const [conferencia, setConferencia] = useState<ItemTermo[] | null>(null);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const nomeDoc = tipo === 'entrega' ? 'Termo de entrega' : 'Recibo de devolução';
  // Desligamento: o recibo só depois de recolher tudo (a condição vem do recolhimento)
  const faltamRecolher = tipo === 'devolucao' ? linhas.filter((l) => l.situacao === 'pendente').length : 0;
  // Aguardando assinatura: quem já assinou ("colaborador ✓ · T.I. pendente")
  const assinaturas =
    termo && !ok ? `colaborador ${termo.aceiteColaboradorEm ? '✓' : 'pendente'} · T.I. ${termo.aceiteTiEm ? '✓' : 'pendente'}` : '';
  const situacao = faltamRecolher
    ? `Recolha os equipamentos primeiro (${faltamRecolher === 1 ? 'falta 1' : `faltam ${faltamRecolher}`})`
    : termo
      ? `${termo.codigo} · ${ROTULO_FORMA[termo.formaAssinatura || 'pendente']}${assinaturas ? ` (${assinaturas})` : ''}${!ok && tipo === 'devolucao' ? ' · colha antes de concluir' : ''}`
      : tipo === 'devolucao'
        ? 'Ainda não gerado · gere e colha a assinatura antes de concluir: depois a pessoa perde o acesso'
        : 'Ainda não gerado · gere e colha a assinatura antes de concluir a admissão';
  const colab = employees.find((e) => e.id === (ticket.colaboradorId || ticket.offboarding?.colaboradorId));

  const abrirConferencia = () => {
    setErro(null);
    if (!colab) return setErro('Faça primeiro o passo "Cadastrar colaborador".');
    if (linhas.length === 0) {
      return setErro(
        tipo === 'entrega'
          ? 'Registre primeiro a entrega dos equipamentos/acessórios: eles formam as linhas do termo.'
          : 'Não há equipamentos ou acessórios neste desligamento para constar no recibo.'
      );
    }
    setConferencia(linhas);
  };

  const gerar = async (linhas: ItemTermo[], motivoSubstituicao: string): Promise<string | null> => {
    if (!colab) return 'Faça primeiro o passo "Cadastrar colaborador".';
    const doc = (tipo === 'entrega' ? settings.docEntrega : settings.docDevolucao) || (tipo === 'entrega' ? DOC_ENTREGA_PADRAO : DOC_DEVOLUCAO_PADRAO);
    setGravando(true);
    const novo = await createTerm({
      tipo,
      colaboradorId: colab.id,
      colaboradorNome: colab.nome,
      colaboradorMatricula: colab.matricula,
      colaboradorCargo: colab.cargo,
      colaboradorSetorNome: departments.find((d) => d.id === colab.setorId)?.nome || '—',
      ativoIds: linhas.map((l) => l.ativoId).filter((x): x is string => Boolean(x)),
      statusAssinatura: 'gerado',
      responsavelTIId: currentUser?.id || '',
      responsavelTINome: currentUser?.nome || 'Responsável T.I.',
      chamadoId: ticket.id,
      itens: linhas,
      localUnidade: settings.cidadeUF,
      docCodigo: doc.codigo,
      docVersao: doc.versao,
      docReferencia: doc.referencia,
      docTitulo: doc.titulo,
      textoClausula: tipo === 'entrega' ? settings.textoTermoEntrega : settings.textoTermoDevolucao,
      formaAssinatura: 'pendente',
    });
    if (!novo) {
      setGravando(false);
      return 'O termo não foi gerado. Os itens conferidos continuam aqui; tente de novo.';
    }
    // Substituição: o anterior vira "substituído" (fica no histórico, sem validade)
    if (termo) {
      const falha = await cancelarTermo(termo.id, motivoSubstituicao, novo.id);
      if (falha) {
        setGravando(false);
        setConferencia(null);
        setErro(`O novo termo ${novo.codigo} foi gerado, mas o anterior (${termo.codigo}) não foi cancelado: ${falha}. Cancele-o na tela do termo.`);
        return null;
      }
    }
    // Recibo de devolução: o termo de entrega vigente da pessoa deixa de valer (mesmo padrão da ficha)
    const entrega = tipo === 'devolucao' ? termoVigente(colab.id, terms) : undefined;
    if (entrega) {
      const falha = await cancelarTermo(entrega.id, `Itens devolvidos (recibo ${novo.codigo})`, novo.id);
      if (falha) setErro(`Recibo ${novo.codigo} gerado, mas o termo de entrega ${entrega.codigo} não foi encerrado: ${falha}.`);
    }
    setGravando(false);
    setConferencia(null);
    setSelectedTermForPrint(novo);
    return null;
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: COR_ASSUNTO.pedido }} aria-hidden="true">
            <FileSignature className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-slate-900">{nomeDoc}</p>
            <p className={ok ? 'text-emerald-700' : 'text-slate-500'}>{situacao}</p>
          </div>
        </div>
        {!conferencia && (
          <div className="flex flex-wrap items-center gap-2">
            {termo && (
              <button type="button" onClick={() => setSelectedTermForPrint(termo)} className="btn btn-sm btn-secundario">
                {tipo === 'entrega' ? 'Abrir termo' : 'Abrir recibo'}
              </button>
            )}
            {podeEditar && (
              <button type="button" disabled={gravando || faltamRecolher > 0} onClick={abrirConferencia} className={`btn btn-sm ${termo ? 'btn-secundario' : 'btn-primario'}`}>
                {termo ? 'Substituir' : tipo === 'entrega' ? 'Conferir itens e gerar termo' : 'Conferir itens e gerar recibo'}
              </button>
            )}
          </div>
        )}
      </div>
      {erro && (
        <p role="alert" className="erro">
          {erro}
        </p>
      )}
      {conferencia && (
        <ConferenciaTermo
          tipo={tipo}
          linhasIniciais={conferencia}
          nomePessoa={colab?.nome.split(' ')[0]}
          termoAnterior={termo}
          gravando={gravando}
          onConfirmar={gerar}
          onVoltar={() => setConferencia(null)}
        />
      )}
      {cancelados.length > 0 && (
        <p className="texto-aux">
          Histórico:{' '}
          {cancelados.map((t, i) => (
            <React.Fragment key={t.id}>
              {i > 0 && ', '}
              <button type="button" onClick={() => setSelectedTermForPrint(t)} className="link">
                {t.codigo}
              </button>{' '}
              ({t.substituidoPor ? 'substituído' : 'cancelado'}: {t.cancelamentoMotivo})
            </React.Fragment>
          ))}
        </p>
      )}
    </div>
  );
};
