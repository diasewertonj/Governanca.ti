// Funcionalidades em zigue-zague (modelo A): imagem de um lado, checklist do outro.
// Prints tirados do modo demonstração (dados fictícios) em public/landing/.
import React from 'react';
import { CheckCircle2, Circle, MonitorCheck, ShoppingCart, UserPlus } from 'lucide-react';

type Bloco = { rotulo: string; titulo: string; itens: string[]; imagem?: string; alt?: string; ilustracao?: React.ReactNode };

const base = import.meta.env.BASE_URL;

function IlustracaoAdmissao() {
  const passos: [string, boolean][] = [
    ['Cadastrar colaborador', true],
    ['Criar e-mail e Microsoft 365', true],
    ['Entregar notebook PAT-1042', true],
    ['Entregar monitor e kit teclado + mouse', true],
    ['Termo de responsabilidade', false],
  ];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-300"><UserPlus className="h-5 w-5" /></span>
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">Admissão · Juliana Prado</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">Pedida pelo RH · início em 08/12</p>
        </div>
      </div>
      <div className="mt-4 h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 w-4/5 rounded-full bg-gradient-to-r from-blue-600 to-teal-500" /></div>
      <ul className="mt-5 space-y-3">
        {passos.map(([p, ok]) => (
          <li key={p} className="flex items-center gap-3 text-sm">
            {ok ? <CheckCircle2 className="h-5 w-5 text-teal-500" /> : <Circle className="h-5 w-5 text-slate-300 dark:text-slate-600" />}
            <span className={ok ? 'text-slate-500 line-through dark:text-slate-400' : 'font-medium text-slate-900 dark:text-white'}>{p}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function IlustracaoCompra() {
  const etapas = ['Pedido', 'Cotação', 'Aprovação', 'Compra', 'Recebido'];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-300"><ShoppingCart className="h-5 w-5" /></span>
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">PC-2026-014 · 3 monitores 27"</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">Comercial · R$ 3.870,00</p>
        </div>
      </div>
      <ol className="mt-6 grid grid-cols-5 gap-2">
        {etapas.map((e, i) => (
          <li key={e} className="text-center">
            <span className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${i < 4 ? 'bg-gradient-to-br from-blue-600 to-teal-500 text-white' : 'border-2 border-teal-500 text-teal-600 dark:text-teal-300'}`}>{i + 1}</span>
            <span className="mt-2 block text-xs text-slate-600 dark:text-slate-400">{e}</span>
          </li>
        ))}
      </ol>
      <div className="mt-6 rounded-xl bg-teal-50 p-3 text-sm text-teal-800 dark:bg-teal-500/10 dark:text-teal-200">Recebido: 3 monitores entraram no inventário (PAT-1201 a PAT-1203).</div>
    </div>
  );
}

function IlustracaoMonitor() {
  const maquinas: [string, string, boolean][] = [
    ['NOTE-COM-014', 'Online · disco 41%', true],
    ['NOTE-FIN-002', 'Online · memória 58%', true],
    ['SRV-ARQUIVOS', 'Offline há 12 min', false],
  ];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-300"><MonitorCheck className="h-5 w-5" /></span>
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">Monitoramento</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">2 de 3 máquinas online · 1 alerta aberto</p>
        </div>
      </div>
      <ul className="mt-5 space-y-3">
        {maquinas.map(([nome, estado, ok]) => (
          <li key={nome} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2 text-sm dark:border-slate-800">
            <span className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
              <span className={`h-2.5 w-2.5 rounded-full ${ok ? 'bg-teal-500' : 'bg-red-500'}`} /> {nome}
            </span>
            <span className="text-slate-500 dark:text-slate-400">{estado}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 rounded-xl bg-teal-50 p-3 text-sm text-teal-800 dark:bg-teal-500/10 dark:text-teal-200">Alerta crítico: o chamado foi aberto sozinho e fecha quando a máquina voltar.</div>
    </div>
  );
}

const BLOCOS: Bloco[] = [
  { rotulo: 'Monitoramento', titulo: 'Máquinas sob controle e acesso remoto integrado', ilustracao: <IlustracaoMonitor />, itens: ['Veja quais máquinas estão online ou offline', 'Alertas com regras para não virar ruído: reinício, férias e queda geral são tratados', 'Alerta grave abre o chamado sozinho e fecha quando normaliza', 'Acesso remoto, terminal e arquivos sem sair do Nexus (requer servidor próprio da sua T.I.)'] },
  { rotulo: 'Chamados', titulo: 'Atendimento com prazo à vista', imagem: 'chamados.jpg', alt: 'Ficha de um chamado com solicitante, técnico, prazo e item', itens: ['Solicitante, técnico, prazo e equipamento no topo', 'Conversa com o colaborador e notas internas separadas', 'Prazo em horário comercial, com aviso de atraso', 'Relatório do chamado e avaliação do atendimento'] },
  { rotulo: 'Equipamentos', titulo: 'Quem está com o quê, sempre', imagem: 'equipamentos.jpg', alt: 'Lista de equipamentos com patrimônio e responsável', itens: ['Patrimônio com QR Code e histórico de custódia', 'Garantia, compra e nota fiscal em um lugar', 'Chamados e manutenções de cada item', 'Termo de responsabilidade gerado na entrega'] },
  { rotulo: 'Admissão e desligamento', titulo: 'Do RH à T.I., passo a passo', ilustracao: <IlustracaoAdmissao />, itens: ['O RH pede, a T.I. recebe um checklist pronto', 'Contas, equipamentos e termo em cada passo', 'Desligamento recolhe tudo e bloqueia o acesso', 'Cada passo fica registrado com data e responsável'] },
  { rotulo: 'Pedidos de compra', titulo: 'Da solicitação ao inventário', ilustracao: <IlustracaoCompra />, itens: ['Qualquer pessoa pede; a T.I. cota', 'O gestor aprova e Compras registra com a nota fiscal', 'No recebimento o item já entra no inventário', 'Conversa do pedido ao vivo entre T.I. e Compras'] },
  { rotulo: 'Softwares e licenças', titulo: 'Nenhum assento pago à toa', imagem: 'softwares.jpg', alt: 'Softwares com assentos em uso e livres', itens: ['Assentos em uso e livres de cada licença', 'Aviso antes da renovação', 'Importação do Microsoft 365 e do Google Workspace', 'Custo mensal por software e do que está com cada pessoa'] },
  { rotulo: 'Custos da T.I.', titulo: 'Os números que o financeiro pede', imagem: 'custos.jpg', alt: 'Visão geral dos custos da T.I. no ano', itens: ['Gasto do ano com notas fiscais', 'Projeção do ano atual e do seguinte', 'Orçamento por setor', 'Exportações para planilha'] },
  { rotulo: 'Valor do inventário', titulo: 'Pronto para a contabilidade', imagem: 'valor-inventario.jpg', alt: 'Valor do inventário com adquiridos e baixados no ano', itens: ['Valor total do que a T.I. tem', 'Adquiridos e baixados no ano', 'Separação entre imobilizado e despesa', 'Exportação para enviar à contabilidade'] },
];

const EXTRAS = ['Várias empresas na mesma conta', 'Perfis de acesso por função', 'Notificações em tempo real', 'Modo escuro', 'Funciona no celular', 'LGPD: "Meus dados" para cada pessoa'];

export function Funcionalidades() {
  return (
    <section id="funcionalidades" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20">
      <div className="revelar">
        <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">Veja o Nexus por dentro</h2>
        <p className="mt-3 max-w-2xl text-lg text-slate-600 dark:text-slate-400">Telas e fluxos do sistema, com dados de exemplo.</p>
      </div>
      <div className="mt-14 space-y-20">
        {BLOCOS.map((b, i) => (
          <div key={b.rotulo} className="revelar grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
            <div className={i % 2 ? 'lg:order-2' : ''}>
              {b.imagem ? (
                <img src={`${base}landing/${b.imagem}`} alt={b.alt} loading="lazy" className="w-full rounded-2xl border border-slate-200 shadow-xl dark:border-slate-800" />
              ) : (
                b.ilustracao
              )}
            </div>
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-400">{b.rotulo}</p>
              <h3 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{b.titulo}</h3>
              <ul className="mt-5 space-y-3">
                {b.itens.map((x) => (
                  <li key={x} className="flex items-start gap-2 text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-500" /> {x}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>
      <ul className="revelar mt-20 flex flex-wrap justify-center gap-3">
        {EXTRAS.map((x) => (
          <li key={x} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <CheckCircle2 className="h-4 w-4 text-teal-500" /> {x}
          </li>
        ))}
      </ul>
    </section>
  );
}
