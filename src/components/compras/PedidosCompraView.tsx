/**
 * Fase 11 · Pedidos de compra.
 * T.I.: aba do Financeiro, com valores e todas as ações. RH e gestor: tela própria
 * (menu Pessoas / Minha área), pedem compra e acompanham a situação, sem valores.
 */
import React, { useState } from 'react';
import { ChevronRight, Download, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useCompras } from '../../context/ComprasContext.tsx';
import type { PedidoCompra, StatusPedido } from '../../types/index.ts';
import { ROTULO_CATEGORIA, baixarCsv, brl, paraCsv } from '../../utils/financeiro.ts';
import { ROTULO_STATUS_PEDIDO, SELO_STATUS_PEDIDO, esperaPorMim, proximoPasso, valorDoPedido } from '../../utils/compras.ts';
import { normalizar } from '../../utils/processos.ts';
import { formatDate } from '../../utils/formatters.ts';
import { Busca, CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { ATALHOS_PASSADO, dentroDoPeriodo, usePeriodo } from '../ui/FiltroPeriodo.tsx';
import { FormPedido, pedidoVazio } from './FormPedido.tsx';

type Filtro = 'andamento' | 'aguardando' | 'cotacao' | 'meus' | 'encerrados' | 'todos';
const EM_ANDAMENTO: StatusPedido[] = ['rascunho', 'em_cotacao', 'aguardando', 'aprovado', 'comprado', 'recusado'];

export const PedidosCompraView: React.FC<{ abas?: React.ReactNode }> = ({ abas }) => {
  const { currentRole, employees, currentUser, abrirFicha } = useApp();
  const { pedidos, podePedirCompra, equipeCompras } = useCompras();
  // T.I. e Compras veem valores e usam o formulário completo
  const isTI = equipeCompras;
  const ehCompras = currentRole === 'compras';
  const [filtro, setFiltro] = useState<Filtro>('andamento');
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState<PedidoCompra | null>(null);
  // Período: pela data do pedido (padrão) ou da aprovação final
  const { periodo, seletor } = usePeriodo('todos', ['todos', ...ATALHOS_PASSADO]);
  const [dataBase, setDataBase] = useState<'pedido' | 'aprovacao'>('pedido');

  const termo = normalizar(busca.trim());
  // Revisão de usabilidade: o RH vê na lista só os pedidos que ele mesmo fez
  const base = currentRole === 'rh' ? pedidos.filter((p) => p.solicitanteId === currentUser?.id) : pedidos;
  const esperandoMinhaAprovacao = base.filter((p) => p.status === 'aguardando' && esperaPorMim(p, currentRole, currentUser?.id));
  const lista = base
    .filter((p) => dentroDoPeriodo(dataBase === 'pedido' ? p.criadoEm : p.aprovadoEm, periodo))
    .filter((p) =>
      filtro === 'meus'
        ? esperaPorMim(p, currentRole, currentUser?.id)
        : filtro === 'cotacao'
          ? p.status === 'em_cotacao'
          : filtro === 'todos' ? true : filtro === 'encerrados' ? !EM_ANDAMENTO.includes(p.status) : filtro === 'aguardando' ? p.status === 'aguardando' : EM_ANDAMENTO.includes(p.status)
    )
    .filter((p) => !termo || normalizar(`${p.codigo} ${p.titulo} ${p.area} ${p.itens.map((i) => i.descricao).join(' ')}`).includes(termo));
  const nome = (id?: string, reserva?: string) => employees.find((e) => e.id === id)?.nome || reserva || '—';
  const totalLista = isTI ? lista.filter((p) => p.status !== 'cancelado' && p.status !== 'recusado').reduce((s, p) => s + valorDoPedido(p), 0) : 0;

  const exportar = () =>
    baixarCsv(
      'pedidos-de-compra.csv',
      paraCsv(
        ['Código', 'Pedido', 'Situação', 'Categoria', 'Setor', 'Pedido por', 'Criado em', 'Aprovado em', ...(isTI ? ['Valor (R$)'] : [])],
        lista.map((p) => [p.codigo, p.titulo, ROTULO_STATUS_PEDIDO[p.status], ROTULO_CATEGORIA[p.categoria], p.area, nome(p.solicitanteId, p.solicitanteNome), p.criadoEm.slice(0, 10), p.aprovadoEm?.slice(0, 10) || '', ...(isTI ? [valorDoPedido(p)] : [])])
      )
    );

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo={abas ? 'Financeiro' : 'Pedidos de compra'}
        subtitulo={
          isTI
            ? 'Cotação (T.I.) → aprovação (gestor ou Compras) → compra com NF (gera a fatura) → recebimento (entra no inventário)'
            : 'Peça o que precisa e acompanhe aqui: a T.I. cota, o seu gestor ou Compras aprova e Compras compra. Os valores ficam com a T.I. e Compras.'
        }
        acoes={
          <>
            <button type="button" onClick={exportar} className="btn btn-secundario">
              <Download /> Exportar CSV
            </button>
            {podePedirCompra && (
              <button type="button" onClick={() => setNovo(pedidoVazio({ colaboradorDestinoId: currentUser?.id }))} className="btn btn-primario">
                <Plus /> {isTI && !ehCompras ? 'Novo pedido' : 'Pedir compra'}
              </button>
            )}
          </>
        }
        abas={abas}
        filtros={
          <>
            <Busca id="pedidos-busca" valor={busca} onMudar={setBusca} placeholder="Buscar por código, pedido ou item" />
            <select aria-label="Situação" value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)} className="campo campo-sm">
              <option value="andamento">Em andamento</option>
              <option value="aguardando">Aguardando aprovação</option>
              <option value="cotacao">Em cotação (T.I.)</option>
              <option value="meus">Esperando por mim</option>
              <option value="encerrados">Recebidos e cancelados</option>
              <option value="todos">Todos</option>
            </select>
            {seletor}
            {periodo && (
              <select aria-label="Data usada no período" value={dataBase} onChange={(e) => setDataBase(e.target.value as typeof dataBase)} className="campo campo-sm">
                <option value="pedido">pela data do pedido</option>
                <option value="aprovacao">pela data da aprovação</option>
              </select>
            )}
            {isTI && (
              <span className="ml-auto texto-aux">
                Total na lista: <span className="num font-semibold text-slate-900">{brl(totalLista)}</span>
              </span>
            )}
          </>
        }
      />
      {esperandoMinhaAprovacao.length > 0 && filtro !== 'meus' && (
        <section className="cartao space-y-2 border-amber-300 bg-amber-50/60 p-4" aria-label="Esperando sua aprovação">
          <h3 className="secao-titulo">Esperando sua aprovação ({esperandoMinhaAprovacao.length})</h3>
          <ul className="space-y-1">
            {esperandoMinhaAprovacao.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => abrirFicha({ tipo: 'pedido', id: p.id })} className="text-left hover:text-blue-700">
                  <span className="mr-2 font-mono texto-aux">{p.codigo}</span>
                  <span className="font-semibold">{p.titulo}</span>
                  <span className="texto-aux"> · {nome(p.solicitanteId, p.solicitanteNome)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {lista.length === 0 ? (
        <Vazio>
          {base.length === 0 ? (podePedirCompra ? 'Nenhum pedido de compra ainda. Use "Pedir compra" para pedir o que precisa.' : 'Nenhum pedido de compra ainda.') : 'Nenhum pedido com estes filtros.'}
        </Vazio>
      ) : (
        <div className="cartao-tabela">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Situação</th>
                <th>Setor · quem pediu</th>
                {isTI && <th className="num">Valor</th>}
                <th className="col-acoes">
                  <span className="sr-only">Abrir</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                // Seção 21: a linha inteira abre a ficha (o botão do título cobre a linha); no máximo 2 linhas de texto
                <tr key={p.id} className="relative hover:bg-slate-50/70">
                  <td data-label="Pedido" className="min-w-0">
                    <span className="block">
                      <span className="mr-2 font-mono texto-aux">{p.codigo}</span>
                      <button
                        type="button"
                        onClick={() => abrirFicha({ tipo: 'pedido', id: p.id })}
                        className="text-left font-semibold text-slate-900 after:absolute after:inset-0 after:content-[''] hover:text-blue-700"
                      >
                        {p.titulo}
                      </button>
                    </span>
                    <span className="texto-aux block">
                      <span className="num">{p.itens.length}</span> {p.itens.length === 1 ? 'item' : 'itens'} · <span className="num">{formatDate(p.criadoEm.slice(0, 10))}</span>
                      {p.necessarioEm && (
                        <>
                          {' '}
                          · precisa até <span className="num">{formatDate(p.necessarioEm)}</span>
                        </>
                      )}
                    </span>
                  </td>
                  <td data-label="Situação">
                    <span className={`selo ${SELO_STATUS_PEDIDO[p.status]}`}>{ROTULO_STATUS_PEDIDO[p.status]}</span>
                    {esperaPorMim(p, currentRole, currentUser?.id) && <span className="selo selo-atencao ml-1">sua vez</span>}
                    {proximoPasso(p) && <span className="block text-slate-500">{proximoPasso(p)}</span>}
                  </td>
                  <td data-label="Setor · quem pediu">
                    {p.area || 'Sem setor'}
                    <span className="block text-slate-500">{nome(p.solicitanteId, p.solicitanteNome)}</span>
                  </td>
                  {isTI && (
                    <td data-label="Valor" className="num">
                      {valorDoPedido(p) > 0 ? (
                        <>
                          {brl(valorDoPedido(p))}
                          {p.valorFinal == null && !p.cotacoes.some((c) => c.vencedora) && <span className="texto-aux"> estimado</span>}
                        </>
                      ) : (
                        <span className="texto-aux">A cotar</span>
                      )}
                    </td>
                  )}
                  <td className="col-acoes">
                    <ChevronRight className="ico text-slate-400" aria-hidden="true" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {novo && <FormPedido inicial={novo} simples={!isTI} onClose={() => setNovo(null)} onSalvo={(p) => abrirFicha({ tipo: 'pedido', id: p.id })} />}
    </div>
  );
};
