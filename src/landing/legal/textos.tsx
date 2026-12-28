/**
 * Seção 47 · Textos legais: Termos de uso (contrato SaaS), Política de privacidade e Acordo de
 * tratamento de dados (anexo dos termos). Os dados do fornecedor vêm de Plataforma › Fornecedor;
 * enquanto vazios aparecem como "[a definir]". Mudou o texto? Suba VERSAO_TERMOS em publico.ts.
 * Rascunho para revisão de um advogado antes da venda.
 */
import React from 'react';
import type { Fornecedor } from '../publico.ts';

export type DocLegal = 'termos' | 'privacidade' | 'dpa';

export interface Secao {
  titulo: string;
  corpo: React.ReactNode[];
}

const A_DEFINIR = '[a definir]';
export const campo = (v: string | null | undefined) => (v && v.trim() ? v.trim() : A_DEFINIR);

const L: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a href={href} className="font-semibold text-blue-700 hover:underline dark:text-blue-400">
    {children}
  </a>
);

export const TITULOS: Record<DocLegal, string> = {
  termos: 'Termos de uso',
  privacidade: 'Política de privacidade',
  dpa: 'Acordo de tratamento de dados',
};

export function secoes(doc: DocLegal, f: Fornecedor | null): Secao[] {
  const razao = campo(f?.razao_social);
  const nome = f?.nome_fantasia?.trim() || 'Nexus';
  const cnpj = campo(f?.cnpj);
  const end = campo(f?.endereco);
  const suporte = campo(f?.suporte_email);
  const dpo = campo(f?.encarregado_email);
  const dpoNome = campo(f?.encarregado_nome);
  const foro = campo(f?.foro);
  const quem = `${razao}, CNPJ ${cnpj}, com sede em ${end} ("${nome}" ou "nós")`;

  if (doc === 'termos')
    return [
      {
        titulo: '1. Quem somos e aceite',
        corpo: [
          `Estes Termos de uso regem a contratação e o uso do ${nome}, sistema online de governança de T.I. e RH oferecido por ${quem}.`,
          'Ao marcar "Li e aceito" no cadastro do teste grátis ou ao pedir a assinatura, a pessoa declara ter poderes para contratar em nome da empresa cliente ("Cliente"), que fica vinculada a estes termos, à Política de privacidade e ao Acordo de tratamento de dados (anexo). Guardamos a versão aceita, a data e a hora.',
        ],
      },
      {
        titulo: '2. Objeto',
        corpo: [
          `Licença de uso, não exclusiva e intransferível, do ${nome} na modalidade software como serviço (SaaS), pela internet, durante a vigência da assinatura. Não há instalação nem entrega de código.`,
        ],
      },
      {
        titulo: '3. Conta, usuários e responsabilidades do Cliente',
        corpo: [
          'O Cliente indica um responsável pela conta, que cria os usuários, define os perfis de acesso e responde pelo uso feito com os logins da empresa. Senhas são pessoais e não devem ser compartilhadas.',
          'O Cliente é responsável pelos dados que cadastra, pela base legal para tratá-los (inclusive dados de colaboradores) e por usar o sistema de acordo com a lei. É proibido usar o sistema para atividade ilícita, tentar acessar dados de outros clientes, sobrecarregar ou copiar o sistema.',
        ],
      },
      {
        titulo: '4. Teste grátis',
        corpo: [
          'O teste dura 14 dias, sem cartão e sem cobrança. No fim do teste os dados ficam guardados e o sistema fica só para leitura até a assinatura. Contas de teste sem assinatura podem ser excluídas depois de 90 dias do fim do teste, com aviso por e-mail.',
        ],
      },
      {
        titulo: '5. Preço por pessoa e reajuste',
        corpo: [
          'O valor mensal é o número de pessoas gerenciadas (colaboradores cadastrados e não desligados, sem contar externos, somando todas as empresas da conta) vezes o preço por pessoa do plano, respeitando o mínimo de pessoas do plano, menos descontos combinados.',
          'O preço por pessoa e o mínimo ficam travados na conta no momento da assinatura. Mudanças na tabela de preços valem só para novas assinaturas. Um reajuste da conta já assinada, quando houver, é comunicado com pelo menos 30 dias de antecedência e pode ser recusado com o cancelamento sem multa.',
          'Mudar de plano aplica o preço vigente do plano novo a partir do período seguinte.',
        ],
      },
      {
        titulo: '6. Pagamento e atraso',
        corpo: [
          'O pagamento é feito por período (pix, boleto, cartão ou transferência) e a conta fica ativa até a data paga.',
          'Com o pagamento atrasado: de 1 a 7 dias o sistema funciona normalmente, com aviso; de 8 a 29 dias fica só para leitura; com 30 dias ou mais a conta é suspensa, sem acesso, com os dados guardados. Ao regularizar, o acesso volta como antes.',
        ],
      },
      {
        titulo: '7. Cancelamento e devolução dos dados',
        corpo: [
          'O Cliente pode cancelar a qualquer momento em Administração › Minha conta, sem multa. O acesso vale até o fim do período já pago; não há devolução proporcional de período pago, salvo acordo.',
          'Antes e até 90 dias depois do cancelamento, o Cliente pode exportar todos os dados (arquivo com JSON e CSV por tabela) ou pedir a exportação ao suporte. Passados 90 dias, os dados são excluídos de forma definitiva, inclusive das cópias de segurança no ciclo normal delas, salvo guarda exigida por lei.',
          'Podemos suspender ou encerrar a conta em caso de uso proibido ou atraso, nos prazos acima.',
        ],
      },
      {
        titulo: '8. Disponibilidade e suporte',
        corpo: [
          'Fazemos o possível para manter o sistema disponível e avisamos manutenções programadas com antecedência. Nesta fase não oferecemos acordo de nível de serviço (SLA) com disponibilidade garantida ou multa por indisponibilidade.',
          `Suporte pelo e-mail ${suporte}, em horário comercial (prioritário no plano Profissional).`,
        ],
      },
      {
        titulo: '9. Limitação de responsabilidade',
        corpo: [
          'O sistema é uma ferramenta de controle: decisões tomadas com base nele são do Cliente. Não respondemos por lucros cessantes, perda de oportunidade ou danos indiretos, nem por falhas causadas pelo Cliente, por terceiros ou por força maior.',
          'Nossa responsabilidade total, em qualquer caso, fica limitada ao valor pago pelo Cliente nos 12 meses anteriores ao fato, exceto em caso de dolo ou quando a lei não permitir a limitação.',
        ],
      },
      {
        titulo: '10. Propriedade',
        corpo: [
          `O ${nome}, sua marca, código, telas e documentação são nossos. Os dados cadastrados pelo Cliente são do Cliente. Podemos usar números agregados e anônimos de uso para melhorar o serviço.`,
        ],
      },
      {
        titulo: '11. Dados pessoais',
        corpo: [
          <>
            Sobre os dados que o Cliente cadastra, o Cliente é controlador e nós somos operador, nos termos do <L href="/dpa">Acordo de tratamento de dados</L>, que faz parte
            destes termos. Sobre os dados do site e da conta, somos controlador, conforme a <L href="/privacidade">Política de privacidade</L>.
          </>,
        ],
      },
      {
        titulo: '12. Mudanças nos termos',
        corpo: [
          'Podemos atualizar estes termos. A nova versão é publicada nesta página com a data de vigência e avisada por e-mail ao responsável com 30 dias de antecedência quando mudar direitos ou obrigações. Continuar usando depois disso vale como aceite; quem não concordar pode cancelar sem multa.',
        ],
      },
      {
        titulo: '13. Lei e foro',
        corpo: [`Estes termos seguem a lei brasileira. Fica eleito o foro de ${foro} para resolver qualquer questão, salvo regra legal diferente.`],
      },
    ];

  if (doc === 'privacidade')
    return [
      {
        titulo: '1. Quem trata os dados',
        corpo: [
          `${quem} é controlador dos dados pessoais coletados no site e na criação e gestão das contas dos clientes.`,
          <>
            Os dados que as empresas clientes cadastram no sistema (colaboradores, equipamentos, chamados etc.) são controlados por elas; nesse caso somos operador e seguimos o{' '}
            <L href="/dpa">Acordo de tratamento de dados</L>. Pedidos dos titulares sobre esses dados devem ir primeiro à empresa onde a pessoa trabalha; se chegarem a nós,
            encaminhamos a ela.
          </>,
        ],
      },
      {
        titulo: '2. Dados que coletamos',
        corpo: [
          'Formulário "Quero conhecer": nome, empresa, e-mail, telefone e a mensagem.',
          'Cadastro do teste grátis: nome, e-mail de trabalho, empresa, CNPJ e telefone (opcionais), a versão dos termos aceita com data e hora, e resumos irreversíveis (hash) do endereço IP e do e-mail, usados só para limitar cadastros em série (o registro das tentativas de cadastro guarda só esses resumos).',
          'Uso da conta: e-mail de login, data do último acesso, registros técnicos de acesso (logs) do servidor e da hospedagem, pedidos de assinatura e cancelamento e pagamentos registrados.',
        ],
      },
      {
        titulo: '3. Para que usamos e com qual base legal',
        corpo: [
          'Responder o contato e apresentar o sistema: procedimentos preliminares a contrato, a pedido do titular (LGPD, art. 7º, V).',
          'Criar e manter a conta, dar suporte, cobrar e avisar sobre teste, pagamento e mudanças: execução de contrato (art. 7º, V).',
          'Segurança, prevenção a fraude e cadastros em série, guarda de registros de acesso: legítimo interesse (art. 7º, IX) e obrigação legal (Marco Civil da Internet, art. 15).',
          'Notas fiscais e registros contábeis: obrigação legal (art. 7º, II).',
          'Não vendemos dados, não fazemos publicidade direcionada e não usamos os dados dos clientes para treinar sistemas de terceiros.',
        ],
      },
      {
        titulo: '4. Com quem compartilhamos',
        corpo: [
          'Suboperadores de infraestrutura: Supabase (banco de dados, login e funções de servidor) e Vercel (hospedagem do site e do sistema). O site também carrega a fonte de letras do Google Fonts, que recebe o endereço IP do navegador ao baixar a fonte.',
          'Envio de e-mails do sistema (convite, senha e avisos) por meio do provedor de e-mail configurado no Supabase.',
          'Autoridades, quando houver ordem judicial ou obrigação legal.',
        ],
      },
      {
        titulo: '5. Transferência internacional',
        corpo: [
          'Supabase, Vercel e Google podem processar dados fora do Brasil (por exemplo, nos Estados Unidos). Essas transferências se apoiam nas cláusulas contratuais dos próprios fornecedores e nas hipóteses do art. 33 da LGPD, com as garantias de segurança descritas abaixo.',
        ],
      },
      {
        titulo: '6. Por quanto tempo guardamos',
        corpo: [
          'Contatos do site: até 2 anos depois do último contato. Registro das tentativas de cadastro do teste grátis: 2 dias. Contas de teste sem assinatura: até 90 dias depois do fim do teste. Contas canceladas: 90 dias depois do cancelamento, depois excluídas. Registros de acesso: 6 meses (Marco Civil). Dados fiscais e de pagamento: 5 anos, pela lei.',
        ],
      },
      {
        titulo: '7. Seus direitos e como exercer',
        corpo: [
          'Você pode pedir confirmação de tratamento, acesso, correção, anonimização, bloqueio ou eliminação de dados desnecessários, portabilidade, informação sobre compartilhamentos, revogação de consentimento e revisão de decisões automatizadas (LGPD, art. 18).',
          `Peça pelo e-mail do encarregado (${dpo}). Respondemos em até 15 dias. Usuários do sistema também consultam e baixam os próprios dados em "Meus dados (LGPD)", dentro de Meu perfil. Você também pode reclamar à ANPD (gov.br/anpd).`,
        ],
      },
      {
        titulo: '8. Encarregado (DPO)',
        corpo: [`${dpoNome} · ${dpo}`],
      },
      {
        titulo: '9. Cookies e armazenamento no navegador',
        corpo: [
          'Não usamos cookies de publicidade, rastreamento ou análise de audiência. O site e o sistema guardam no navegador (armazenamento local) só o necessário para funcionar: a sessão de login, o tema claro ou escuro, a empresa escolhida, os menus recolhidos e as notificações já vistas. Por serem estritamente necessários, não pedem consentimento; apagar os dados do navegador desfaz essas escolhas e encerra a sessão.',
        ],
      },
      {
        titulo: '10. Segurança',
        corpo: [
          'Conexão criptografada (HTTPS), senhas guardadas pelo serviço de login com resumo seguro, isolamento dos dados de cada empresa no próprio banco (segurança por linha), perfis de acesso por função, cópias de segurança do banco e registro das ações administrativas. Em caso de incidente com risco relevante, avisamos os clientes afetados e a ANPD nos prazos da lei.',
        ],
      },
      {
        titulo: '11. Mudanças nesta política',
        corpo: ['Publicamos cada nova versão nesta página, com a data de vigência, e avisamos os responsáveis pelas contas quando a mudança for relevante.'],
      },
    ];

  return [
    {
      titulo: '1. Partes e papéis',
      corpo: [
        `Este acordo é anexo dos Termos de uso. O Cliente é o controlador dos dados pessoais que cadastra no sistema; ${quem} é o operador, que trata esses dados só para prestar o serviço contratado.`,
      ],
    },
    {
      titulo: '2. Dados e titulares',
      corpo: [
        'Titulares: colaboradores, ex-colaboradores, prestadores, contatos de fornecedores e usuários do Cliente. Dados: identificação e contato, cargo, setor, matrícula, datas de admissão e desligamento, equipamentos, linhas e licenças entregues, chamados, termos de responsabilidade e documentos anexados pelo Cliente.',
        'O sistema não foi feito para dados sensíveis (saúde, biometria etc.). Se o Cliente os incluir, assume a base legal para isso.',
      ],
    },
    {
      titulo: '3. Instruções do Cliente',
      corpo: [
        'Tratamos os dados só conforme estes termos e as configurações e ações feitas pelo Cliente no sistema, que valem como instruções documentadas. Não usamos os dados para finalidade própria. Se uma instrução nos parecer contrária à lei, avisamos o Cliente.',
      ],
    },
    {
      titulo: '4. Confidencialidade e segurança',
      corpo: [
        'Quem da nossa equipe acessa dados de clientes o faz só para suporte ou correção, com dever de sigilo. Mantemos as medidas de segurança da Política de privacidade (criptografia em trânsito, isolamento por empresa, perfis de acesso, cópias de segurança e registro de ações).',
      ],
    },
    {
      titulo: '5. Suboperadores',
      corpo: [
        'O Cliente autoriza o uso de Supabase (banco de dados, login e funções de servidor) e Vercel (hospedagem), que podem tratar dados fora do Brasil. Avisamos com 30 dias de antecedência a inclusão ou troca de suboperador; o Cliente pode se opor e cancelar sem multa. Respondemos pelos suboperadores perante o Cliente nos limites dos Termos de uso.',
      ],
    },
    {
      titulo: '6. Direitos dos titulares',
      corpo: [
        'O sistema permite ao Cliente consultar, corrigir, exportar e excluir os dados. Pedidos de titulares que chegarem a nós são repassados ao Cliente em até 5 dias úteis; ajudamos no que depender de nós.',
      ],
    },
    {
      titulo: '7. Incidentes',
      corpo: [
        'Em caso de incidente de segurança com dados do Cliente, avisamos o responsável pela conta em até 48 horas depois de confirmado, com o que se sabe: dados e titulares afetados, medidas tomadas e contato para acompanhar. A comunicação à ANPD e aos titulares cabe ao Cliente, com o nosso apoio.',
      ],
    },
    {
      titulo: '8. Fim do contrato',
      corpo: [
        'Depois do cancelamento, os dados ficam guardados por 90 dias para exportação e então são excluídos, inclusive das cópias de segurança no ciclo normal delas, salvo guarda exigida por lei. A pedido, confirmamos a exclusão por escrito.',
      ],
    },
    {
      titulo: '9. Auditoria',
      corpo: [
        'Fornecemos ao Cliente, a pedido e uma vez por ano, as informações necessárias para demonstrar o cumprimento deste acordo. Inspeções presenciais dependem de acordo prévio sobre data, escopo e custos.',
      ],
    },
    {
      titulo: '10. Contato',
      corpo: [`Encarregado: ${dpoNome} · ${dpo}. Suporte: ${suporte}.`],
    },
  ];
}
