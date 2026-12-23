/**
 * Seção 16 · Cotação direto na ficha do pedido (T.I.; Compras no pedido "Outros").
 * Cada item é um cartão com quantidade e a lista de opções (a sugestão de quem pediu
 * vem como 1ª opção): + Opção, "Recomendada" (opcional), excluir; + Item e excluir item.
 * Tudo fica em rascunho até "Salvar cotação"; cada mudança entra no histórico do pedido.
 */
import React, { useEffect, useState } from 'react';
import { Save, Undo2, X } from 'lucide-react';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { CotacaoPedido, ItemPedido, PedidoCompra } from '../../types/index.ts';
import { validarArquivo } from '../../services/supabaseDb.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { ItensDoPedido } from './ItensDoPedido.tsx';
import { cotacaoPronta } from '../../utils/compras.ts';

const chave = (p: Pick<PedidoCompra, 'itens' | 'cotacoes'>) => JSON.stringify({ i: p.itens, c: p.cotacoes });

/** Seção 21: abre por "Editar cotação" na ficha; salvar ou fechar (sem mudança) volta à leitura */
export const PainelCotacao: React.FC<{ pedido: PedidoCompra; onAlterado: (alterado: boolean) => void; onConcluir?: () => void }> = ({
  pedido,
  onAlterado,
  onConcluir,
}) => {
  const { salvarPedido, anexarCotacao, concluirCotacao } = useCompras();
  const [p, setP] = useState(pedido);
  const [base, setBase] = useState(chave(pedido));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [enviandoArquivo, setEnviandoArquivo] = useState<string | null>(null);

  // O pedido mudou fora daqui (salvo, recarregado): recomeça do que está gravado
  if (chave(pedido) !== base) {
    setBase(chave(pedido));
    setP(pedido);
  }
  const alterado = chave(p) !== chave(pedido);
  useEffect(() => onAlterado(alterado), [alterado, onAlterado]);
  useRegistrarPendencias(`cotacao:${pedido.id}`, alterado ? ['Cotação do pedido não salva'] : []);

  const id = (c: string) => `cot-${pedido.id}-${c}`;
  const anexar = async (c: CotacaoPedido, arquivo?: File) => {
    if (!arquivo) return;
    const invalido = validarArquivo(arquivo);
    if (invalido) return setErro(invalido);
    setEnviandoArquivo(c.id);
    const r = await anexarCotacao(pedido.id, arquivo);
    setEnviandoArquivo(null);
    if (r.erro) return setErro(`Não foi possível enviar o anexo: ${r.erro}`);
    setP((x) => ({ ...x, cotacoes: x.cotacoes.map((o) => (o.id === c.id ? { ...o, arquivoCaminho: r.caminho } : o)) }));
  };
  const novoItem = (ordem: number): ItemPedido => ({
    id: `pit-${crypto.randomUUID()}`,
    tipo: p.tipoPedido === 'outros' ? 'servico' : 'equipamento',
    categoriaAtivo: p.tipoPedido === 'outros' ? undefined : 'hardware',
    descricao: '',
    quantidade: 1,
    ordem,
  });
  const excluirItem = async (i: ItemPedido) => {
    if (p.itens.length === 1) return setErro('O pedido precisa de pelo menos um item. Para desistir, cancele o pedido.');
    const ok = await confirmar({
      titulo: `Excluir "${i.descricao || 'item'}" do pedido?`,
      mensagem: 'O item e as opções dele saem do pedido ao salvar a cotação. Fica registrado no histórico (quem pediu vê).',
      confirmar: 'Excluir',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (ok) setP((x) => ({ ...x, itens: x.itens.filter((y) => y.id !== i.id), cotacoes: x.cotacoes.filter((c) => c.itemId !== i.id) }));
  };
  // Achado 20: com opção em todo item, salvar já põe o pedido na aprovação — o botão diz isso e pede confirmação
  const vaiParaAprovacao = cotacaoPronta({ ...pedido, itens: p.itens, cotacoes: p.cotacoes, cotacaoReaberta: false });
  const semOpcao = p.itens.filter((i) => !p.cotacoes.some((c) => c.itemId === i.id)).length;
  const salvar = async () => {
    if (p.itens.some((i) => !i.descricao.trim())) return setErro('Descreva cada item.');
    // 23/12: licença nova precisa da cobrança (mensal, anual ou pagamento único)
    const semCobranca = p.itens.find((i) => i.tipo === 'licenca' && !i.licencaId && !i.licencaCobranca);
    if (semCobranca) return setErro(`Escolha a cobrança de "${semCobranca.descricao}" (mensal, anual ou pagamento único).`);
    // Opção com preço em branco: confirma antes (antes ia para a aprovação como R$ 0,00)
    const zeradas = p.cotacoes.filter((c) => c.itemId && !(c.valor > 0));
    if (
      zeradas.length &&
      !(await confirmar({
        titulo: 'Opção sem preço',
        mensagem: `${zeradas.length === 1 ? 'Uma opção está' : `${zeradas.length} opções estão`} sem preço. A opção fica sem preço na aprovação. Salvar assim mesmo?`,
        confirmar: 'Salvar sem preço',
        cancelar: 'Informar o preço',
      }))
    )
      return;
    if (
      vaiParaAprovacao &&
      !(await confirmar({
        titulo: `Enviar ${pedido.codigo} para aprovação?`,
        mensagem: `Todos os itens têm opção de compra: ao salvar, a cotação fica pronta e o pedido passa para a aprovação (${pedido.gestorNome ? `gestor ${pedido.gestorNome}, ` : ''}Compras ou admin da T.I.). Ainda dá para ajustar enquanto ninguém aprovar.`,
        confirmar: 'Enviar para aprovação',
        cancelar: 'Continuar editando',
      }))
    )
      return;
    setSalvando(true);
    // Salvar a cotação fecha a reabertura da devolução para ajuste
    const r = await salvarPedido({ ...pedido, itens: p.itens, cotacoes: p.cotacoes, cotacaoReaberta: false }, false);
    // A etapa "Aguardando aprovação" ganha data e quem (evento no histórico)
    const e2 = !r.erro && vaiParaAprovacao ? await concluirCotacao(pedido.id) : null;
    setSalvando(false);
    setErro(r.erro || (e2 ? `Cotação salva, mas o histórico não registrou a conclusão: ${e2}` : ''));
    if (!r.erro && !e2) onConcluir?.();
  };

  return (
    <section className="cartao space-y-3 p-4" aria-label="Cotação">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="secao-titulo">Cotação ({p.itens.length} {p.itens.length === 1 ? 'item' : 'itens'})</h3>
        <p className="texto-aux">Cole o link do produto (ou use «Adicionar opção sem link») para incluir uma opção de preço; recomendar uma é opcional.</p>
      </div>
      <ItensDoPedido pedido={p} setP={setP} simples={false} id={id} anexar={anexar} enviandoArquivo={enviandoArquivo} onExcluir={excluirItem} novoItem={novoItem} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="ml-auto" />
        {alterado ? (
          <button type="button" disabled={salvando} onClick={() => setP(pedido)} className="btn btn-sm btn-secundario">
            <Undo2 /> Descartar
          </button>
        ) : (
          onConcluir && (
            <button type="button" onClick={onConcluir} className="btn btn-sm btn-secundario">
              <X /> Fechar edição
            </button>
          )
        )}
        {/* Devolvido para ajuste: salvar (mesmo sem mudança) confirma a cotação e a devolve para a aprovação */}
        <button type="button" disabled={salvando || (!alterado && !pedido.cotacaoReaberta)} onClick={salvar} className="btn btn-sm btn-primario">
          <Save /> {salvando ? 'Salvando…' : vaiParaAprovacao ? 'Salvar e enviar para aprovação' : 'Salvar cotação'}
        </button>
      </div>
      {!vaiParaAprovacao && semOpcao > 0 && (alterado || pedido.cotacaoReaberta) && (
        <p className="texto-aux text-right">
          {semOpcao === 1 ? 'Falta opção em 1 item' : `Falta opção em ${semOpcao} itens`}: ao salvar, o pedido continua em cotação (não vai para a aprovação).
        </p>
      )}
      {pedido.cotacaoReaberta && !alterado && (
        <p className="texto-aux text-right">Devolvido para ajuste: ajuste as opções ou salve como está para liberar a nova aprovação.</p>
      )}
      {erro && (
        <p role="alert" className="erro">
          {erro}
        </p>
      )}
    </section>
  );
};
