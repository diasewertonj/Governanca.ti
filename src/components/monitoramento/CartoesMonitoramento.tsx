/**
 * 14/12 · Início da T.I.: 3 cartões do monitoramento (online, alertas abertos, sem ficha). Cada um abre
 * o Monitoramento já filtrado. Só aparecem com o conector configurado (ou na demonstração); na empresa
 * principal somam todas as empresas da conta (o mesmo retrato da tela Monitoramento).
 */
import React from 'react';
import { CircleAlert, FilePlus2, MonitorCheck, type LucideIcon } from 'lucide-react';
import { useMonitoramento } from '../../hooks/useMonitoramento.ts';
import { comAba } from '../../utils/navegacao.ts';
import { dispositivosAtivos, ROTULO_ESCOPO_MONITOR, numerosMonitoramento } from '../../utils/monitoramento.ts';

export const CartoesMonitoramento: React.FC<{ onNavigate: (vista: string) => void }> = ({ onNavigate }) => {
  const { painelConta: p } = useMonitoramento();
  if (!p) return null;
  const configurado = p.config.temChave || (p.empresas ?? []).some((e) => e.temChave) || dispositivosAtivos(p.dispositivos).length > 0;
  if (!configurado) return null;
  const n = numerosMonitoramento(p);
  const cartoes: { rotulo: string; valor: string; detalhe: string; icone: LucideIcon; cor: string; aba: string }[] = [
    { rotulo: 'Online agora', valor: `${n.online}/${n.total}`, detalhe: 'máquinas com agente', icone: MonitorCheck, cor: '#059669', aba: 'online' },
    {
      rotulo: 'Alertas abertos',
      valor: String(n.abertos),
      detalhe: `${n.criticos ? `${n.criticos} crítico${n.criticos > 1 ? 's' : ''}` : 'nenhum crítico'} · ${ROTULO_ESCOPO_MONITOR.conta_inteira}`,
      icone: CircleAlert,
      cor: n.criticos ? '#dc2626' : n.abertos ? '#d97706' : '#64748b',
      aba: 'alertas',
    },
    { rotulo: 'Sem ficha', valor: String(n.semFicha), detalhe: n.semFicha ? 'máquinas novas para cadastrar' : 'todas cadastradas', icone: FilePlus2, cor: n.semFicha ? '#2563eb' : '#64748b', aba: 'semficha' },
  ];
  return (
    <nav aria-label="Monitoramento" className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
      {cartoes.map((c) => (
        <button
          key={c.rotulo}
          type="button"
          onClick={() => onNavigate(comAba('monitoramento', c.aba))}
          className="cartao flex min-w-0 items-center gap-2.5 p-2.5 text-left transition hover:border-blue-300 hover:shadow-md sm:p-3"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: c.cor }} aria-hidden="true">
            <c.icone className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block texto-aux leading-tight">{c.rotulo}</span>
            <span className="block text-base font-semibold leading-tight sm:text-lg" style={{ color: 'var(--cor-texto-forte)' }}>
              {c.valor}
            </span>
            <span className="block truncate texto-aux">{c.detalhe}</span>
          </span>
        </button>
      ))}
    </nav>
  );
};
