/**
 * Seção 47 · Perguntas frequentes (accordion com <details>, sem script). Os prazos do fim do
 * teste, do atraso e do cancelamento seguem a seção 44 (assinatura por assento).
 */
import React from 'react';
import { ChevronDown } from 'lucide-react';

const link = 'font-semibold text-blue-700 hover:underline dark:text-blue-400';

export const PERGUNTAS: { p: string; r: React.ReactNode }[] = [
  {
    p: 'O que é o Nexus',
    r: 'Um sistema online para a T.I. e o RH trabalharem com a mesma informação: pessoas, equipamentos, licenças, contratos, chamados e custos ligados numa ficha só. Cada pessoa, equipamento e licença no lugar certo.',
  },
  {
    p: 'O Nexus monitora as máquinas e faz acesso remoto',
    r: 'Sim. Um agente instalado nas máquinas mostra quais estão ligadas, avisa de queda, disco cheio ou memória alta, com regras para não virar ruído (reinício, férias e queda geral são tratados), e permite o acesso remoto sem sair do Nexus. O alerta grave abre um chamado sozinho. O acesso remoto integrado precisa de um servidor próprio, que fica com a sua T.I.',
  },
  {
    p: 'Para quem é',
    r: 'Para empresas com T.I. própria (de 10 a algumas centenas de pessoas), para grupos e holdings com várias empresas e para prestadoras de serviço de T.I. (suporte terceirizado, outsourcing e consultorias) que cuidam de vários clientes. RH e Compras usam o mesmo sistema, cada perfil vendo só o que precisa.',
  },
  {
    p: 'Como funciona o teste grátis',
    r: 'Você cria a conta com nome, e-mail de trabalho e empresa, define a senha pelo link que chega no e-mail e usa o sistema completo por 14 dias, com os seus dados. Não pedimos cartão e você não precisa falar com vendedor para começar.',
  },
  {
    p: 'O que acontece no fim do teste',
    r: 'Nada é apagado. O sistema fica só para leitura até a assinatura: você consulta e exporta tudo, mas não grava nada novo. Ao assinar, tudo volta a funcionar com os mesmos dados.',
  },
  {
    p: 'Como é a cobrança por pessoa',
    r: 'O valor do mês é o número de pessoas gerenciadas vezes o preço por pessoa do plano, respeitando o mínimo de pessoas do plano. O pagamento vale por período (pix, boleto, cartão ou transferência). Quem já assina mantém o preço contratado: reajustes valem para novas assinaturas.',
  },
  {
    p: 'Quem conta como pessoa',
    r: 'Cada colaborador cadastrado e não desligado, com ou sem login, somando todas as empresas da conta. Desligados e externos (prestadores avulsos) não contam, e a mesma pessoa com acesso a outra empresa da conta conta uma vez só.',
  },
  {
    p: 'Posso cancelar quando quiser',
    r: 'Sim. O responsável pela conta pede o cancelamento em Administração › Minha conta. Não há multa: o acesso vale até o fim do período já pago.',
  },
  {
    p: 'O que acontece com meus dados se eu cancelar ou atrasar',
    r: (
      <>
        Com o pagamento atrasado, o sistema grava normalmente por até 7 dias; de 8 a 29 dias fica só para leitura; com 30 dias ou mais a conta é suspensa (sem acesso, dados
        guardados). Depois do cancelamento os dados ficam guardados por 90 dias, período em que você pode pedir a exportação, e então são excluídos de forma definitiva. Antes
        de cancelar, o responsável exporta tudo em Minha conta (um arquivo com JSON e um CSV por tabela).
      </>
    ),
  },
  {
    p: 'É seguro? Onde ficam os dados',
    r: 'Os dados ficam em nuvem, com conexão criptografada e isolamento por empresa no próprio banco: um cliente nunca vê os dados de outro. Cada pessoa entra com login próprio e vê só o que o perfil permite, e o responsável pela conta pode exportar os dados quando quiser. O tratamento segue a LGPD, como está no Acordo de tratamento de dados.',
  },
  {
    p: 'E a LGPD',
    r: (
      <>
        Os dados que você cadastra no sistema são da sua empresa: ela é a controladora e o Nexus é o operador, que só trata os dados para prestar o serviço. Isso está no{' '}
        <a href="/dpa" className={link}>
          Acordo de tratamento de dados
        </a>
        . Os direitos dos titulares e o contato do encarregado estão na{' '}
        <a href="/privacidade" className={link}>
          Política de privacidade
        </a>
        .
      </>
    ),
  },
  {
    p: 'Como é o suporte',
    r: 'No Essencial, por e-mail, em horário comercial. No Profissional, o suporte é prioritário: os chamados entram à frente na fila de atendimento. A implantação assistida ajuda no começo, importando licenças, equipamentos e pessoas com você.',
  },
  {
    p: 'Posso ter várias empresas na mesma conta',
    r: 'Sim, no plano Profissional: grupos e prestadoras cuidam de várias empresas com um só login, trocando de empresa no topo da tela. O Essencial é para uma empresa.',
  },
];

export const Faq: React.FC = () => (
  <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
    {PERGUNTAS.map((q) => (
      <details key={q.p} className="group px-5 py-1 sm:px-6">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold text-slate-900 dark:text-white [&::-webkit-details-marker]:hidden">
          {q.p}
          <ChevronDown className="h-5 w-5 shrink-0 text-slate-400 transition group-open:rotate-180" />
        </summary>
        <div className="pb-5 leading-relaxed text-slate-600 dark:text-slate-300">{q.r}</div>
      </details>
    ))}
  </div>
);
