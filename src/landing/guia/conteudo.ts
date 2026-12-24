/**
 * Mini Manual do Nexus: guia rápido (site, /guia) e manual por perfil (PDF, /manual).
 * Os nomes das telas seguem o menu do sistema (utils/navegacao.ts).
 */

// Introdução (venda) --------------------------------------------------------------
export const VENDA = {
  titulo: 'Saiba onde está cada equipamento, licença e acesso da sua empresa.',
  texto:
    'O Nexus liga a T.I., o RH, Compras e cada colaborador no mesmo sistema: inventário, licenças, contratos, chamados e o ciclo da pessoa na empresa, do pedido de compra à devolução do notebook, com o custo de cada passo.',
};

/** Antes e depois: a dor do dia a dia e o que muda com o Nexus */
export const ANTES_DEPOIS: { antes: string; depois: string }[] = [
  { antes: 'Planilha de inventário desatualizada e notebook que ninguém sabe com quem está.', depois: 'Cada equipamento com QR Code, responsável e histórico de quem já usou.' },
  { antes: 'Termo de responsabilidade em papel, sem assinatura ou perdido na gaveta.', depois: 'Termo gerado na entrega e assinado pela própria pessoa no sistema.' },
  { antes: 'Novo colaborador chega e o computador e o e-mail não estão prontos.', depois: 'O RH abre a admissão e a T.I. recebe um checklist com prazo.' },
  { antes: 'Pessoa desligada com acesso ativo e equipamento que não voltou.', depois: 'O desligamento recolhe cada item, registra a condição e encerra os acessos.' },
  { antes: 'Licença paga para quem já saiu e renovação que pega de surpresa.', depois: 'Assentos em uso e livres à vista, com aviso antes de vencer.' },
  { antes: 'Fim do ano sem saber quanto a T.I. custou nem quanto vai custar.', depois: 'Gasto, orçamento por setor, projeção e valor do inventário prontos.' },
];

export const PARA_QUEM: { titulo: string; texto: string }[] = [
  { titulo: 'T.I. interna', texto: 'Da equipe de uma pessoa só ao time que atende centenas de colaboradores.' },
  { titulo: 'Prestadora de serviços de T.I.', texto: 'Várias empresas na mesma conta, cada uma com seus dados separados.' },
  { titulo: 'RH e financeiro', texto: 'O RH acompanha admissões e desligamentos; o financeiro recebe os números prontos.' },
];

// Módulos (com exemplos do dia a dia) ----------------------------------------------
export const MODULOS: { titulo: string; texto: string; exemplos: string[] }[] = [
  {
    titulo: 'Equipamentos e termos',
    texto: 'Inventário com QR Code, entrega e devolução com termo de responsabilidade assinado.',
    exemplos: [
      'Aponte a câmera para a etiqueta e veja com quem está o notebook, a garantia e os chamados dele.',
      'Entregue um monitor e o termo já sai com patrimônio e condição de cada item.',
      'Faça o inventário físico e veja na hora o que não foi encontrado.',
    ],
  },
  {
    titulo: 'Monitoramento e acesso remoto',
    texto: 'Veja quais máquinas estão ligadas, receba alertas com regras para não virar ruído e acesse a máquina sem sair do Nexus.',
    exemplos: [
      'Lista de máquinas online e offline; na empresa principal, as de todas as empresas da conta.',
      'Alertas de máquina fora do ar, disco cheio e memória alta; o alerta grave abre um chamado sozinho e fecha quando normaliza.',
      'Acesso remoto, terminal e arquivos direto da ficha da máquina, com comandos rápidos.',
    ],
  },
  {
    titulo: 'Chamados',
    texto: 'Pedidos de suporte com prazo, passo a passo do atendimento e conversa com quem abriu.',
    exemplos: [
      'O colaborador abre o chamado escolhendo o equipamento com problema.',
      'O prazo corre em horário comercial, com aviso quando atrasa.',
      'Ao resolver, a causa e a solução ficam no histórico do equipamento.',
    ],
  },
  {
    titulo: 'Admissão e desligamento',
    texto: 'O RH abre o processo; a T.I. segue o checklist de acessos, equipamentos e termo.',
    exemplos: [
      'Admissão: contas, notebook, linha e softwares em passos com responsável e data.',
      'Desligamento: recolhe os itens, registra avarias e gera o recibo de devolução.',
      'No fim, um resumo do processo pronto para imprimir e arquivar.',
    ],
  },
  {
    titulo: 'Softwares e linhas',
    texto: 'Licenças, assinaturas e linhas telefônicas: quem usa, quanto custa e quando vence.',
    exemplos: [
      'Importe os usuários do Microsoft 365 ou do Google Workspace.',
      'Veja quantos assentos estão livres antes de comprar mais.',
      'Saiba o custo mensal de cada software e de cada pessoa.',
    ],
  },
  {
    titulo: 'Compras',
    texto: 'Pedido, cotação, aprovação, compra com nota fiscal e recebimento, tudo registrado.',
    exemplos: [
      'Qualquer pessoa pede um item; a T.I. cota e o gestor aprova.',
      'Compras registra a compra com a nota fiscal.',
      'No recebimento o equipamento já entra no inventário e pode ir direto para a pessoa.',
    ],
  },
  {
    titulo: 'Custos da T.I.',
    texto: 'Contratos geram as faturas, orçamento do ano, projeção e valor do inventário.',
    exemplos: [
      'Internet, telefonia e suporte geram as faturas do mês sozinhos.',
      'Orçamento por setor, comparado com o que já foi gasto.',
      'Valor do inventário, adquiridos e baixados no ano, para a contabilidade.',
    ],
  },
];

// Como os setores se conectam --------------------------------------------------------
export type Setor = 'RH' | 'T.I.' | 'Compras' | 'Gestor' | 'Colaborador';
export interface Ligacao {
  titulo: string;
  resultado: string;
  etapas: { setor: Setor; acao: string }[];
}

export const LIGACOES: Ligacao[] = [
  {
    titulo: 'Admissão',
    resultado: 'A pessoa chega no primeiro dia com tudo pronto e o termo assinado.',
    etapas: [
      { setor: 'RH', acao: 'Abre a admissão com o cargo, o setor e a data de início.' },
      { setor: 'T.I.', acao: 'Recebe o checklist: cria as contas e separa o equipamento.' },
      { setor: 'Compras', acao: 'Se faltar equipamento, compra; no recebimento ele já vai para a pessoa.' },
      { setor: 'T.I.', acao: 'Entrega e gera o termo de responsabilidade.' },
      { setor: 'Colaborador', acao: 'Confere os itens e assina em Meu perfil.' },
    ],
  },
  {
    titulo: 'Desligamento',
    resultado: 'Nada fica perdido e nenhum acesso fica aberto.',
    etapas: [
      { setor: 'RH', acao: 'Abre o desligamento com o último dia de trabalho.' },
      { setor: 'T.I.', acao: 'Recolhe cada item e registra a condição; avaria abre manutenção.' },
      { setor: 'T.I.', acao: 'Encerra ou transfere as contas e gera o recibo de devolução.' },
      { setor: 'RH', acao: 'Vê o processo concluído e o recibo no histórico da pessoa.' },
    ],
  },
  {
    titulo: 'Compra',
    resultado: 'Cada compra tem aprovação, nota fiscal e destino registrados.',
    etapas: [
      { setor: 'Colaborador', acao: 'Pede o item e explica para que precisa.' },
      { setor: 'T.I.', acao: 'Cota com os fornecedores quando é item de T.I.' },
      { setor: 'Gestor', acao: 'Aprova o pedido da sua equipe, já vendo os valores.' },
      { setor: 'Compras', acao: 'Ou registra a aprovação; depois compra com a nota fiscal.' },
      { setor: 'T.I.', acao: 'Recebe: o item entra no inventário, pronto para entregar a quem pediu.' },
    ],
  },
  {
    titulo: 'Chamado',
    resultado: 'Atendimento com prazo e histórico em cada equipamento.',
    etapas: [
      { setor: 'Colaborador', acao: 'Abre o chamado e escolhe o equipamento com problema.' },
      { setor: 'T.I.', acao: 'Assume, conversa com a pessoa e anota o passo a passo.' },
      { setor: 'T.I.', acao: 'Resolve com a causa e a solução; se for defeito, registra a manutenção.' },
      { setor: 'Colaborador', acao: 'É avisado e avalia o atendimento.' },
    ],
  },
  {
    titulo: 'Custos',
    resultado: 'O financeiro recebe os números sem pedir planilha à T.I.',
    etapas: [
      { setor: 'T.I.', acao: 'Cadastra contratos, licenças e linhas com o valor mensal.' },
      { setor: 'Compras', acao: 'Registra a nota fiscal de cada compra e confere as faturas do mês.' },
      { setor: 'Gestor', acao: 'Acompanha os custos do seu setor.' },
      { setor: 'T.I.', acao: 'Vê o orçamento, a projeção do ano e exporta os relatórios.' },
    ],
  },
];

export const PRIMEIROS_PASSOS: { titulo: string; texto: string }[] = [
  { titulo: 'Crie a conta', texto: 'Em "Teste grátis", no site. Quem cria a conta é o responsável por ela e entra como administrador da T.I. As boas-vindas do primeiro acesso guiam os passos seguintes; pular não perde nada — elas voltam no próximo acesso.' },
  { titulo: 'Confira a empresa, os setores e a tag', texto: 'Empresa e configurações › Dados e logo (a busca do CNPJ corrige a razão social, com a sua confirmação); depois Setores e Patrimônio (tag). A empresa já nasce com setores padrão.' },
  { titulo: 'Importe ou cadastre as pessoas', texto: 'Colaboradores › Importar planilha (CSV ou Excel, com modelo para baixar e prévia antes de gravar) ou Novo colaborador, um a um.' },
  { titulo: 'Dê perfil e acesso à equipe', texto: 'Pessoas e acessos › Acesso e perfis: escolha o perfil de T.I., RH e Compras e use "Criar acesso" para cada um entrar (e-mail de um domínio da empresa, quando configurado). A senha provisória vale 72 horas e é trocada no primeiro acesso; venceu, a T.I. gera outra. Para entrar com o Google pela primeira vez, o acesso também precisa ter sido criado antes, com o mesmo e-mail.' },
  { titulo: 'Importe ou cadastre os equipamentos', texto: 'Equipamentos › Importar planilha (CSV ou Excel, com modelo e prévia; duplicado pula e é listado) ou Novo equipamento. Depois imprima as etiquetas com QR Code, uma ou em lote.' },
  { titulo: 'Cadastre o que a T.I. paga', texto: 'Fornecedores, softwares (dá para importar do Microsoft 365 ou Google) e contratos: com eles as faturas são geradas sozinhas.' },
  { titulo: 'Entregue os equipamentos com termo', texto: 'Na ficha do colaborador: Entregar equipamento e gerar o termo. A pessoa assina em Meu perfil.' },
];

export const DIA_A_DIA: string[] = [
  'O Início mostra o que precisa de atenção: vencimentos, termos sem assinatura e prazos.',
  'O sino avisa novidades: chamado novo, resposta, termo para assinar, pedido esperando por você.',
  'No primeiro acesso, as boas-vindas ajudam a configurar a empresa; no Início, o cartão Configuração inicial mostra o que falta.',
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
      'Atendimento: Chamados, Monitoramento, Lembretes e Relatório de chamados',
      'Conhecimento: Material de apoio',
      'Pessoas: Colaboradores, Admissões e desligamentos',
      'Inventário: Equipamentos, Softwares e licenças, Linhas telefônicas (Imobilizado e relatório contábil, para o responsável pela conta)',
      'Fornecedores e contratos; Compras',
      'Custos da T.I. (administrador): Visão financeira (saúde, planejamento e gastos), Relatórios',
      'Administração (administrador): Empresa e configurações, Pessoas e acessos e, para o responsável pela conta, Minha conta',
    ],
    primeiros: [
      'Siga as boas-vindas (empresa, setores e tag, pessoas e equipe) e depois o cartão Configuração inicial do Início, que mostra só o que falta.',
      'Importe colaboradores e equipamentos da planilha (CSV ou Excel) ou cadastre um a um; duplicado pula e é listado, nada é sobrescrito.',
      'Imprima as etiquetas com QR Code dos equipamentos: uma, na ficha do equipamento, ou em lote, em Equipamentos › Etiquetas QR.',
      'Abra um chamado de teste e acompanhe do começo ao fim.',
    ],
    rotinas: [
      {
        titulo: 'Escanear etiqueta',
        passos: [
          'Toque no ícone de escanear na busca do topo e aponte a câmera para o QR ou o código de barras (ou use Digitar o código). Leitor USB: clique na busca, leia a etiqueta e pronto.',
          'Achou: Abrir ficha. Etiqueta de gráfica que o Nexus não conhece: Vincular a um equipamento ou Cadastrar novo com este código.',
        ],
      },
      {
        titulo: 'Atender um chamado',
        passos: [
          'Em Chamados, abra o chamado e use Assumir.',
          'Registre o que fez na aba Passo a passo (só a T.I. vê) e responda na aba de conversa.',
          'Resolva informando a causa e a solução; a pessoa pode avaliar o atendimento.',
        ],
      },
      {
        titulo: 'Ligar o monitoramento e instalar o agente',
        passos: [
          'O acesso remoto usa o MeshCentral, uma ferramenta de acesso remoto que roda num servidor da sua T.I.; o Nexus é a tela por cima dele.',
          'O administrador abre Monitoramento › Configurar (engrenagem), informa o endereço do servidor, gera a chave do conector e, se quiser, cola o link de instalação do agente (no servidor, no grupo da empresa, em Adicionar agente).',
          'Com o link salvo, o botão Baixar agente, no topo do Monitoramento, abre o instalador. Instale nas máquinas: elas aparecem na lista sozinhas.',
          'Em cada máquina, use Criar equipamento para gerar a ficha com os dados detectados, ou vincule a uma ficha existente.',
          'Os alertas seguem regras ajustáveis em Configurar; queda geral vira um alerta só, e as férias do RH não geram alarme.',
        ],
      },
      {
        titulo: 'Ver hardware, segurança e programas de uma máquina',
        passos: [
          'No Monitoramento, clique na máquina: o topo mostra nome, situação, fabricante, modelo, série e sistema; as abas trazem Hardware, Segurança (BitLocker e antivírus), Usuários, Programas, Atualizações e Bateria.',
          'Em Usuários, veja quem está logado agora e os últimos acessos, com o tipo da conta (Entra ID, domínio ou local) e se a pessoa é o responsável da ficha.',
          'Use os filtros Sem BitLocker, Atualização atrasada e Bateria fraca na lista; os alertas abrem sozinhos, com folga para não oscilar. O limite da bateria fica em Configurar.',
          'O botão Exportar gera o PDF da ficha completa, o Excel (uma planilha por aba) ou o CSV; na lista, Exportar respeita os filtros da tela. Máquinas novas só mostram as abas depois que o conector atualizado enviar os dados.',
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
      'Minha área: Meu perfil e Meus chamados',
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
      'Custos da T.I. (consulta): Visão financeira (planejamento e gastos), Relatórios',
      'Minha área: Meu perfil e Meus chamados',
    ],
    primeiros: ['Confira os fornecedores cadastrados.', 'Veja os pedidos que esperam por você (o número aparece no menu).'],
    rotinas: [
      {
        titulo: 'Do pedido à compra',
        passos: [
          'Quem precisa abre o pedido; a T.I. cota quando é item de T.I.',
          'A aprovação é do gestor de quem pediu, de Compras ou do admin da T.I. (uma basta).',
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
      'Meu perfil: seus dados, o que está com você e os termos para assinar',
      'Meus chamados: abrir e acompanhar pedidos de suporte',
      'Pedidos de compra: pedir um item',
      'Custos do meu setor: só para quem é gestor de equipe',
    ],
    primeiros: ['Entre com o acesso que a T.I. criou e troque a senha provisória em até 72 horas. Pelo Google, só depois de a T.I. criar o acesso com o mesmo e-mail.', 'Confira os seus equipamentos e assine o termo, se houver.'],
    rotinas: [
      {
        titulo: 'Pedir ajuda',
        passos: ['Use Abrir chamado, descreva o problema e, se for o caso, escolha o equipamento.', 'Acompanhe as respostas em Meus chamados; o sino avisa quando a T.I. responde.'],
      },
      {
        titulo: 'Assinar ou contestar um termo',
        passos: ['Em Meu perfil, confira os itens do termo.', 'Assine se estiver tudo certo, ou conteste explicando o que está diferente.'],
      },
    ],
  },
];
