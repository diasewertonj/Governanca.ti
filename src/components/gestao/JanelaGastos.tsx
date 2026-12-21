/**
 * Seção 48 · Janela comum com os gastos de um recorte (linha do orçamento, mês do gráfico,
 * fatia da rosca, célula de Despesas por mês). Cada gasto tem link para a origem.
 * Antes ficava só no Planejamento (JanelaRecorte).
 */
import React from 'react';
import { ListTree } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { FichaAberta } from '../../utils/fichas.ts';
import { brl } from '../../utils/financeiro.ts';
import { nomeContrato } from '../../utils/contratos.ts';
import type { Lancamento } from '../../utils/gestaoFinanceira.ts';
import { LinkFicha } from './pecas.tsx';
import { Janela } from '../ui/Janela.tsx';
import { plural } from '../../utils/formatters.ts';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ROTULO_SITUACAO: Record<Lancamento['situacao'], string> = { realizado: 'Realizado', a_pagar: 'A pagar', comprometido: 'Comprometido' };
const SELO_SITUACAO: Record<Lancamento['situacao'], string> = { realizado: 'selo-ok', a_pagar: 'selo-atencao', comprometido: 'selo-neutro' };

/** Texto e ficha de onde veio um lançamento do livro (fatura de contrato, licença, pedido, equipamento ou avulsa) */
export function useOrigemDoLancamento() {
  const { faturas, contratos, licenses, assets, fornecedores } = useApp();
  const { pedidos } = useCompras();
  return (l: Lancamento): { texto: string; ficha?: FichaAberta } => {
    const o = l.origem || {};
    if (o.contrato) {
      const c = contratos.find((x) => x.id === o.contrato);
      return c ? { texto: nomeContrato(c), ficha: { tipo: 'contrato', id: c.id } } : { texto: 'Contrato' };
    }
    if (o.licenca) {
      const s = licenses.find((x) => x.id === o.licenca);
      const nome = s?.nome || 'Software';
      return {
        texto: o.adicional ? `${nome} (adicional${o.motivoAdicional ? `: ${o.motivoAdicional}` : ''})` : nome,
        ficha: s ? { tipo: 'software', id: s.id } : undefined,
      };
    }
    if (o.pedido) {
      const p = pedidos.find((x) => x.id === o.pedido);
      return p ? { texto: `${p.codigo} · ${p.titulo}`, ficha: { tipo: 'pedido', id: p.id } } : { texto: 'Pedido de compra' };
    }
    if (o.ativo) {
      const a = assets.find((x) => x.id === o.ativo);
      return a ? { texto: `${a.tag} · ${a.nome}`, ficha: { tipo: 'ativo', id: a.id } } : { texto: 'Equipamento' };
    }
    const f = o.fatura ? faturas.find((x) => x.id === o.fatura) : undefined;
    const forn = f?.fornecedorId ? fornecedores.find((x) => x.id === f.fornecedorId) : undefined;
    return { texto: f?.descricao || forn?.nome || 'Gasto avulso', ficha: forn ? { tipo: 'fornecedor', id: forn.id } : undefined };
  };
}

export const JanelaGastos: React.FC<{
  titulo: string;
  subtitulo?: string;
  lancamentos: Lancamento[];
  ano: number;
  /** Texto quando não há gasto no recorte */
  vazio?: string;
  rodape?: React.ReactNode;
  onFechar: () => void;
}> = ({ titulo, subtitulo, lancamentos, ano, vazio, rodape, onFechar }) => {
  const origemDe = useOrigemDoLancamento();
  const lista = [...lancamentos].sort((a, b) => b.mes - a.mes || b.valor - a.valor);
  const total = lista.reduce((s, l) => s + l.valor, 0);
  return (
    <Janela
      tamanho="m"
      titulo={titulo}
      subtitulo={subtitulo ?? `${ano} · ${plural(lista.length, 'gasto')} · ${brl(total)}`}
      icone={<ListTree className="ico" />}
      onFechar={onFechar}
    >
      <div className="space-y-2">
        {lista.length === 0 ? (
          <p className="texto-aux">{vazio || `Nenhum gasto lançado neste recorte em ${ano}.`}</p>
        ) : (
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Competência</th>
                <th>Origem</th>
                <th>Situação</th>
                <th className="num">Valor</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((l, i) => {
                const o = origemDe(l);
                return (
                  <tr key={(l.origem?.fatura || l.origem?.pedido || l.origem?.ativo || '') + i}>
                    <td data-label="Competência" className="num">{MESES[l.mes]}/{String(ano).slice(2)}</td>
                    <td data-label="Origem"><LinkFicha ficha={o.ficha}>{o.texto}</LinkFicha></td>
                    <td data-label="Situação"><span className={`selo ${SELO_SITUACAO[l.situacao]}`}>{ROTULO_SITUACAO[l.situacao]}</span></td>
                    <td data-label="Valor" className="num">{brl(l.valor)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {rodape}
      </div>
    </Janela>
  );
};
