import React, { useState } from 'react';
import type { CondicaoTermo, ItemTermo, ResponsibilityTerm } from '../../types/index.ts';
import { erroCancelarTermo, erroConferenciaTermo } from '../../utils/termos.ts';

const campo = 'campo';

interface Props {
  tipo: 'entrega' | 'devolucao';
  /** Linhas sugeridas; a condição de cada uma é escolhida aqui (nada vem marcado) */
  linhasIniciais: ItemTermo[];
  nomePessoa?: string;
  /** Termo válido que será substituído (pede o motivo) */
  termoAnterior?: ResponsibilityTerm;
  gravando: boolean;
  /** Gera o termo; devolve a mensagem de erro, ou null se deu certo */
  onConfirmar: (linhas: ItemTermo[], motivoSubstituicao: string) => Promise<string | null>;
  onVoltar: () => void;
}

/**
 * Lote 1 (1.12): conferência item a item antes de gerar o termo — condição
 * (bom/avaria) e situação de cada linha, e a confirmação de quem conferiu.
 */
export const ConferenciaTermo: React.FC<Props> = ({
  tipo,
  linhasIniciais,
  nomePessoa,
  termoAnterior,
  gravando,
  onConfirmar,
  onVoltar,
}) => {
  const [linhas, setLinhas] = useState<ItemTermo[]>(linhasIniciais);
  const [conferido, setConferido] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const mudar = (i: number, mudanca: Partial<ItemTermo>) =>
    setLinhas((atual) => atual.map((l, j) => (j === i ? { ...l, ...mudanca } : l)));

  const confirmar = async () => {
    const problema = erroConferenciaTermo(linhas, conferido);
    if (problema) return setErro(problema);
    if (termoAnterior && erroCancelarTermo(motivo)) {
      return setErro(`Explique por que o termo ${termoAnterior.codigo} está sendo substituído.`);
    }
    const semDescricao = linhas.find((l) => l.condicao === 'avaria' && !l.observacao?.trim());
    if (semDescricao) return setErro(`Descreva a avaria de ${semDescricao.descricao}.`);
    setErro(null);
    const falha = await onConfirmar(linhas, motivo.trim());
    if (falha) setErro(falha);
  };

  const feito = tipo === 'entrega' ? 'entregue' : 'devolvido';
  // Devolução: a condição registrada no passo do checklist (que já mexeu no inventário) não muda aqui
  const travada = (i: number) => tipo === 'devolucao' && !!linhasIniciais[i]?.condicao;

  return (
    <div className="cartao p-3 space-y-2">
      <p className="font-semibold text-slate-800">
        Confira cada item{nomePessoa ? ` com ${nomePessoa}` : ''} antes de gerar
      </p>
      <ul className="divide-y divide-slate-100">
        {linhas.map((l, i) => (
          <li key={`${l.descricao}-${i}`} className="py-2 grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2 items-center">
            <span>
              <span className="font-semibold text-slate-900">{l.descricao}</span>{' '}
              <span className="text-slate-500">{l.patrimonio}</span>
            </span>
            <select
              aria-label={`Condição de ${l.descricao}`}
              title={travada(i) ? 'Registrada no passo de devolução' : undefined}
              disabled={travada(i)}
              className={`${campo} disabled:bg-slate-100`}
              value={l.condicao || ''}
              onChange={(e) => mudar(i, { condicao: (e.target.value || undefined) as CondicaoTermo | undefined })}
            >
              <option value="">Condição…</option>
              {/* 22/12: na entrega, equipamento novo (sem uso) tem condição própria */}
              {tipo === 'entrega' && <option value="novo">Novo (sem uso)</option>}
              <option value="bom">Bom (usado, funcionando)</option>
              <option value="avaria">Com avaria (descrever)</option>
            </select>
            <select
              aria-label={`Situação de ${l.descricao}`}
              disabled={travada(i)}
              className={`${campo} disabled:bg-slate-100`}
              value={l.situacao}
              onChange={(e) => mudar(i, { situacao: e.target.value as ItemTermo['situacao'] })}
            >
              <option value={feito}>{tipo === 'entrega' ? 'Entregue' : 'Devolvido'}</option>
              <option value="pendente">Pendente</option>
              <option value="na">Não se aplica</option>
            </select>
            {l.condicao === 'avaria' && !travada(i) && (
              <input
                aria-label={`Avaria de ${l.descricao}`}
                className={`${campo} sm:col-span-3`}
                placeholder="Descreva a avaria"
                value={l.observacao || ''}
                onChange={(e) => mudar(i, { observacao: e.target.value })}
              />
            )}
          </li>
        ))}
      </ul>
      {termoAnterior && (
        <div>
          <label className="rotulo" htmlFor="conferencia-motivo">
            Por que substituir o termo {termoAnterior.codigo}? *
          </label>
          <input
            id="conferencia-motivo"
            className={campo}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ex.: patrimônio errado; faltou o carregador"
          />
          <p className="ajuda">O termo atual fica no histórico como substituído e perde a validade.</p>
        </div>
      )}
      {erro && (
        <p role="alert" className="erro">
          {erro}
        </p>
      )}
      {/* Check junto do botão: confirma a conferência no mesmo gesto de gerar */}
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
        <label className="mr-auto flex cursor-pointer items-center gap-2 sm:mr-0">
          <input type="checkbox" checked={conferido} onChange={(e) => setConferido(e.target.checked)} />
          <span>Conferi os itens, a condição e a situação de cada um.</span>
        </label>
        <button
          type="button"
          disabled={gravando}
          onClick={onVoltar}
          className="btn btn-secundario btn-sm"
        >
          Voltar
        </button>
        <button
          type="button"
          disabled={gravando}
          onClick={confirmar}
          className="btn btn-primario btn-sm"
        >
          {gravando
            ? 'Gerando…'
            : termoAnterior
              ? `Gerar ${tipo === 'entrega' ? 'novo termo' : 'novo recibo'} e substituir`
              : tipo === 'entrega'
                ? 'Gerar termo'
                : 'Gerar recibo'}
        </button>
      </div>
    </div>
  );
};
