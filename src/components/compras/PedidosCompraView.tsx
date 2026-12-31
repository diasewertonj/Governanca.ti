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
import { SELO_STATUS_PEDIDO, rotuloStatusPedido, cotacaoPronta, esperaPorMim, periodoDoPedido, proximoPasso, totaisPorPeriodo, valorDoPedido, veValorNaLista } from '../../utils/compras.ts';

const emCotacao = (p: PedidoCompra) => p.status === 'em_cotacao' || p.status === 'aguardando';
import { normalizar } from '../../utils/processos.ts';
import { diaLocal, formatDate, plural } from '../../utils/formatters.ts';
import { Busca, CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { ATALHOS_PASSADO, dentroDoPeriodo, usePeriodo } from '../ui/FiltroPeriodo.tsx';
import { FormPedido, pedidoVazio } from './FormPedido.tsx';

type Filtro = 'andamento' | 'aguardando' | 'cotacao' | 'meus' | 'encerrados' | 'todos';
const EM_ANDAMENTO: StatusPedido[] = ['rascunho', 'em_cotacao', 'aguardando', 'aprovado', 'comprado', 'recusado'];

export const PedidosCompraView: React.FC<{ abas?: React.ReactNode; abaInicial?: string }> = ({ abas, abaInicial }) => {
  const { currentRole, employees, currentUser, abrirFicha } = useApp();
  const { pedidos, podePedirCompra, equipeCompras } = useCompras();
  // T.I. e Compras veem valores e usam o formulário completo
  const isTI = equipeCompras;
  // Início › Pedidos para mim abre já em "Esperando por mim"
  const [filtro, setFiltro] = useState<Filtro>(abaInicial === 'meus' ? 'meus' : 'andamento');
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState<PedidoCompra | null>(null);
  // Período: pela data do pedido (padrão) ou da aprovação final
  const { periodo, seletor } = usePeriodo('todos', ['todos', ...ATALHOS_PASSADO]);
  const [dataBase, setDataBase] = useState<'pedido' | 'aprovacao'>('pedido');

  const termo = normalizar(busca.trim());
  // Revisão de usabilidade: o RH vê na lista só os pedidos que ele mesmo fez
  const base = currentRole === 'rh' ? pedidos.filter((p) => p.solicitanteId === currentUser?.id) : pedidos;
  const lista = base
    .filter((p) => dentroDoPeriodo(diaLocal(dataBase === 'pedido' ? p.criadoEm : p.aprovadoEm), periodo))
    .filter((p) =>
      filtro === 'meus'
        ? esperaPorMim(p, currentRole, currentUser?.id)
        : filtro === 'cotacao'
          ? emCotacao(p) && !cotacaoPronta(p)
          : filtro === 'todos' ? true : filtro === 'encerrados' ? !EM_ANDAMENTO.includes(p.status) : filtro === 'aguardando' ? emCotacao(p) && cotacaoPronta(p) : EM_ANDAMENTO.includes(p.status)
    )
    .filter((p) => !termo || normalizar(`${p.codigo} ${p.titulo} ${p.area} ${p.itens.map((i) => i.descricao).join(' ')}`).includes(termo));
  const nome = (id?: string, reserva?: string) => employees.find((e) => e.id === id)?.nome || reserva || '—';
  // Achado 22/12: o gestor vê a coluna Valor (dos pedidos da equipe dele)
  const comValor = isTI || pedidos.some((p) => veValorNaLista(p, false, currentUser?.id));
  // 23/12: não soma mensal com anual: gasto único, /mês e /ano separados
  const totalLista = isTI ? totaisPorPeriodo(lista.filter((p) => p.status !== 'cancelado' && p.status !== 'recusado')) : { unico: 0, mensal: 0, anual: 0 };
  const partesTotal = [
    totalLista.unico > 0 || (!totalLista.mensal && !totalLista.anual) ? brl(totalLista.unico) : '',
    totalLista.mensal > 0 ? `+ ${brl(totalLista.mensal)}/mês` : '',
    totalLista.anual > 0 ? `+ ${brl(totalLista.anual)}/ano` : '',
  ].filter(Boolean);

  const exportar = () =>
    baixarCsv(
      'pedidos-de-compra.csv',
      paraCsv(
        ['Código', 'Pedido', 'Situação', 'Categoria', 'Setor', 'Pedido por', 'Criado em', 'Aprovado em', ...(isTI ? ['Valor (R$)'] : [])],
        lista.map((p) => [p.codigo, p.titulo, rotuloStatusPedido(p), ROTULO_CATEGORIA[p.categoria], p.area, nome(p.solicitanteId, p.solicitanteNome), diaLocal(p.criadoEm), diaLocal(p.aprovadoEm), ...(isTI ? [valorDoPedido(p)] : [])])
      )
    );

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo={abas ? 'Financeiro' : 'Pedidos de compra'}
        subtitulo={
          isTI
            ? 'Cotação (T.I.; no "Outros", Compras) → aprovação registrada (admin da T.I., Compras ou o gestor) → compra com NF (gera a fatura) → recebimento'
            : 'Peça o que precisa e acompanhe aqui: a T.I. cota, a aprovação é do seu gestor, de Compras ou do admin da T.I., e Compras compra.'
        }
        acoes={
          <>
            <button type="button" onClick={exportar} disabled={!lista.length} className="btn btn-secundario">
              <Download /> Exportar CSV
            </button>
            {podePedirCompra && (
              <button type="button" onClick={() => setNovo(pedidoVazio({ colaboradorDestinoId: currentUser?.id }))} className="btn btn-primario">
                <Plus /> Novo pedido de compra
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
              <option value="cotacao">Montando a cotação</option>
              <option value="aguardando">Cotação pronta (aguardando aprovação)</option>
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
                Total na lista: <span className="num font-semibold text-slate-900">{partesTotal.join(' ').replace(/^\+ /, '')}</span>
              </span>
            )}
          </>
        }
      />
      {lista.length === 0 ? (
        <Vazio
          acao={
            base.length === 0 ? (
              podePedirCompra && (
                <button type="button" onClick={() => setNovo(pedidoVazio({ colaboradorDestinoId: currentUser?.id }))} className="btn btn-primario">
                  <Plus /> Fazer o primeiro pedido
                </button>
              )
            ) : (
              <button type="button" onClick={() => { setFiltro('todos'); setBusca(''); }} className="btn btn-secundario">
                Ver todos os pedidos
              </button>
            )
          }
        >
          {base.length === 0 ? (podePedirCompra ? 'Nenhum pedido de compra ainda. Peça aqui o que você precisa.' : 'Nenhum pedido de compra ainda.') : 'Nenhum pedido com estes filtros.'}
        </Vazio>
      ) : (
        <div className="cartao-tabela">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Situação</th>
                <th>Setor · quem pediu</th>
                {comValor && <th className="num">Valor</th>}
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
                      {plural(p.itens.length, 'item', 'itens')} · <span className="num">{formatDate(p.criadoEm)}</span>
                      {p.necessarioEm && (
                        <>
                          {' '}
                          · precisa até <span className="num">{formatDate(p.necessarioEm)}</span>
                        </>
                      )}
                    </span>
                  </td>
                  <td data-label="Situação">
                    <span className={`selo ${p.cotacaoReaberta || (emCotacao(p) && cotacaoPronta(p)) ? 'selo-atencao' : SELO_STATUS_PEDIDO[p.status]}`}>{rotuloStatusPedido(p)}</span>
                    {esperaPorMim(p, currentRole, currentUser?.id) && <span className="selo selo-atencao ml-1">sua vez</span>}
                    {proximoPasso(p, currentUser?.id) && <span className="block text-slate-500">{proximoPasso(p, currentUser?.id)}</span>}
                  </td>
                  <td data-label="Setor · quem pediu">
                    {p.area || 'Sem setor'}
                    <span className="block text-slate-500">{nome(p.solicitanteId, p.solicitanteNome)}</span>
                  </td>
                  {comValor && (
                    <td data-label="Valor" className="num">
                      {!veValorNaLista(p, isTI, currentUser?.id) ? (
                        <span className="texto-aux">—</span>
                      ) : valorDoPedido(p) > 0 ? (
                        <>
                          {brl(valorDoPedido(p))}
                          {periodoDoPedido(p) === 'mensal' ? '/mês' : periodoDoPedido(p) === 'anual' ? '/ano' : ''}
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
