/**
 * Mini Manual do Nexus: guia rápido (site, /guia) e manual por perfil (PDF, /manual).
 * Os nomes das telas seguem o menu do sistema (utils/navegacao.ts).
 */

export const MODULOS: { titulo: string; texto: string }[] = [
  { titulo: 'Equipamentos e termos', texto: 'Inventário com QR Code, entrega e devolução com termo de responsabilidade assinado.' },
  { titulo: 'Chamados', texto: 'Pedidos de suporte com prazo, passo a passo do atendimento e conversa com quem abriu.' },
  { titulo: 'Admissão e desligamento', texto: 'O RH abre o processo; a T.I. segue o checklist de acessos, equipamentos e termo.' },
  { titulo: 'Softwares e linhas', texto: 'Licenças, assinaturas e linhas telefônicas: quem usa, quanto custa e quando vence.' },
  { titulo: 'Compras', texto: 'Pedido, cotação, aprovação, compra com nota fiscal e recebimento, tudo registrado.' },
  { titulo: 'Custos da T.I.', texto: 'Contratos geram as faturas, orçamento do ano, projeção e valor do inventário.' },
];

export const PRIMEIROS_PASSOS: { titulo: string; texto: string }[] = [
  { titulo: 'Crie a conta', texto: 'Em "Teste grátis", no site. Quem cria a conta é o responsável por ela e entra como administrador da T.I.' },
  { titulo: 'Cadastre a empresa e os setores', texto: 'Empresa e configurações › Dados e logo; depois Pessoas e acessos › Setores.' },
  { titulo: 'Dê acesso à equipe', texto: 'Pessoas e acessos › Acesso e perfis: crie o acesso de T.I., RH e Compras.' },
  { titulo: 'Cadastre o que a T.I. paga', texto: 'Fornecedores, softwares (dá para importar do Microsoft 365 ou Google) e contratos: com eles as faturas são geradas sozinhas.' },
  { titulo: 'Entregue os equipamentos com termo', texto: 'Na ficha do colaborador: Entregar equipamento e gerar o termo. A pessoa assina em Meus equipamentos.' },
];

export const DIA_A_DIA: string[] = [
  'O Início mostra o que precisa de atenção: vencimentos, termos sem assinatura e prazos.',
  'O sino avisa novidades: chamado novo, resposta, termo para assinar, pedido esperando por você.',
  'A tela Implantação acompanha o que falta cadastrar, passo a passo.',
];

export interface SecaoPerfil {
  id: string;
  perfil: string;
  resumo: string;
  menu: string[];
  primeiros: string[];
  rotinas: { titulo: string; passos: string[] }[];
}

export const PERFIS: SecaoPerfil[] = [
  {
    id: 'ti',
    perfil: 'T.I.',
    resumo: 'Cuida do atendimento, do inventário e dos custos. O administrador vê tudo; o suporte fica com o operacional (sem Custos da T.I. e Administração).',
    menu: [
      'Início: o que precisa de atenção',
      'Atendimento: Chamados e Lembretes',
      'Pessoas: Colaboradores, Admissões e desligamentos',
      'Inventário: Equipamentos, Softwares e licenças, Linhas telefônicas, Inventário físico',
      'Fornecedores e contratos; Compras',
      'Custos da T.I. (administrador): Saúde financeira, Planejamento, Relatórios',
      'Administração (administrador): Empresa e configurações, Pessoas e acessos, Implantação',
    ],
    primeiros: [
      'Siga a tela Implantação, na ordem: empresa, setores, premissas financeiras, usuários, fornecedores, softwares, contratos, linhas, colaboradores e equipamentos.',
      'Imprima as etiquetas com QR Code dos equipamentos (na ficha do equipamento).',
      'Abra um chamado de teste e acompanhe do começo ao fim.',
    ],
    rotinas: [
      {
        titulo: 'Atender um chamado',
        passos: [
          'Em Chamados, abra o chamado e use Assumir.',
          'Registre o que fez na aba Passo a passo (só a T.I. vê) e responda na aba de conversa.',
          'Resolva informando a causa e a solução; a pessoa pode avaliar o atendimento.',
        ],
      },
      {
        titulo: 'Admissão e desligamento',
        passos: [
          'O RH abre o processo; ele aparece em Admissões e desligamentos.',
          'Siga o checklist: acessos, equipamentos, linha e softwares.',
          'Na admissão, gere o termo de entrega; no desligamento, recolha os itens e gere o recibo de devolução.',
        ],
      },
      {
        titulo: 'Compras e recebimento',
        passos: [
          'Cote os itens do pedido; depois das aprovações, Compras compra com a nota fiscal.',
          'Ao chegar, receba o item: ele entra no inventário e, se tiver destino, vai para a pessoa.',
        ],
      },
    ],
  },
  {
    id: 'rh',
    perfil: 'RH',
    resumo: 'Abre e acompanha admissões e desligamentos e mantém o cadastro das pessoas.',
    menu: [
      'Início: processos em andamento e pendências',
      'Pessoas: Admissões e desligamentos, Colaboradores, Pedidos de compra',
      'Minha área: Meus equipamentos e Meus chamados',
    ],
    primeiros: [
      'Confira os setores e o cadastro dos colaboradores.',
      'Abra a primeira admissão para ver o caminho completo com a T.I.',
    ],
    rotinas: [
      {
        titulo: 'Abrir uma admissão',
        passos: [
          'Em Admissões e desligamentos, abra o processo com os dados da pessoa, o setor e a data de início.',
          'Combine os detalhes com a T.I. na conversa do próprio processo.',
          'Acompanhe o andamento e o resumo final, que pode ser impresso.',
        ],
      },
      {
        titulo: 'Abrir um desligamento',
        passos: [
          'Informe a data de saída; a T.I. recolhe os equipamentos e remove os acessos.',
          'O recibo de devolução fica no histórico da pessoa.',
        ],
      },
    ],
  },
  {
    id: 'compras',
    perfil: 'Compras',
    resumo: 'Aprova e faz as compras, registra as notas fiscais e consulta os custos da T.I.',
    menu: [
      'Pedidos de compra',
      'Fornecedores',
      'Custos da T.I. (consulta): Gastos e notas fiscais, Planejamento, Relatórios',
      'Minha área: Meus equipamentos e Meus chamados',
    ],
    primeiros: ['Confira os fornecedores cadastrados.', 'Veja os pedidos que esperam por você (o número aparece no menu).'],
    rotinas: [
      {
        titulo: 'Do pedido à compra',
        passos: [
          'Quem precisa abre o pedido; a T.I. cota quando é item de T.I.',
          'O gestor de quem pediu aprova (quando houver) e Compras aprova.',
          'Registre a compra com a nota fiscal; a T.I. confirma o recebimento.',
        ],
      },
    ],
  },
  {
    id: 'colaborador',
    perfil: 'Colaborador',
    resumo: 'Vê os próprios equipamentos, assina os termos e pede ajuda à T.I.',
    menu: [
      'Meus equipamentos: o que está com você e os termos para assinar',
      'Meus chamados: abrir e acompanhar pedidos de suporte',
      'Pedidos de compra: pedir um item',
      'Custos do meu setor: só para quem é gestor de equipe',
    ],
    primeiros: ['Entre com o acesso recebido e troque a senha provisória.', 'Confira os seus equipamentos e assine o termo, se houver.'],
    rotinas: [
      {
        titulo: 'Pedir ajuda',
        passos: ['Use Abrir chamado, descreva o problema e, se for o caso, escolha o equipamento.', 'Acompanhe as respostas em Meus chamados; o sino avisa quando a T.I. responde.'],
      },
      {
        titulo: 'Assinar ou contestar um termo',
        passos: ['Em Meus equipamentos, confira os itens do termo.', 'Assine se estiver tudo certo, ou conteste explicando o que está diferente.'],
      },
    ],
  },
];
