// =============================================================================
// Fase 7 · Navegação: fonte única dos nomes das telas e dos menus por perfil.
// Menu lateral, cabeçalho e permissões usam estes nomes (um nome por tela,
// em português, igual no menu e no título).
// =============================================================================
import type { UserRole } from '../types/index.ts';

export type Vista =
  | 'dashboard'
  | 'assets'
  | 'softwares'
  | 'linhas'
  | 'fornecedores'
  | 'contratos'
  // Gastos e notas fiscais: sem item próprio; abre de dentro da Visão financeira (admin e Compras)
  | 'financeiro'
  | 'collaborators'
  | 'servicedesk'
  // 14/12: monitoramento (MeshCentral) com tela própria, só para a T.I.
  | 'monitoramento'
  // 07/12: relatório de chamados (todas as empresas em que o login é da T.I.)
  | 'relatorio_chamados'
  | 'rh_processes'
  | 'lembretes'
  | 'settings'
  | 'my_assets'
  | 'my_tickets'
  | 'pedidos_compra'
  // Lote 3 (item 1): Imobilizado, equipamentos de T.I. para a contabilidade, valor do
  // inventário e relatório contábil numa tela só, em 3 abas (Inventário / Valor contábil /
  // Relatório para contabilidade). Os nomes antigos caem na aba correspondente (VISTA_ANTIGA).
  | 'patrimonio-contabil'
  // Custos da T.I. em 2 itens: Visão financeira (Saúde financeira + Planejamento + gastos) e Relatórios
  | 'visao-financeira'
  | 'relatorios'
  | 'custos_area'
  // Seção 31: implantação. Seção 64: saiu do menu (boas-vindas + cartão no Início); o nome antigo abre o Início
  | 'implantacao'
  // 13.2: empresas da conta (seção 64: aba de Minha conta; o nome antigo continua abrindo)
  | 'empresas'
  // Administração enxuta: papéis, setores, empresas da conta e equipe numa tela só
  | 'pessoas_acessos'
  // 13.4: painel da plataforma (só o dono)
  | 'plataforma'
  // 13.5: assinatura por assento (só o responsável pela conta)
  | 'assinatura'
  // Material de apoio: passo a passo e documentação editáveis pelo autor e pela T.I.
  | 'materiais';

/** Título da tela (cabeçalho e aba do navegador) */
export const TITULO_VISTA: Record<Vista, string> = {
  dashboard: 'Início',
  assets: 'Equipamentos',
  softwares: 'Softwares e licenças',
  linhas: 'Linhas telefônicas',
  fornecedores: 'Fornecedores',
  contratos: 'Contratos',
  financeiro: 'Gastos e notas fiscais',
  collaborators: 'Colaboradores',
  servicedesk: 'Chamados',
  monitoramento: 'Monitoramento',
  relatorio_chamados: 'Relatório de chamados',
  rh_processes: 'Admissões e desligamentos',
  lembretes: 'Lembretes',
  settings: 'Empresa e configurações',
  my_assets: 'Meu perfil',
  my_tickets: 'Meus chamados',
  pedidos_compra: 'Pedidos de compra',
  'patrimonio-contabil': 'Patrimônio e contábil',
  'visao-financeira': 'Visão financeira',
  relatorios: 'Relatórios',
  custos_area: 'Custos do meu setor',
  implantacao: 'Implantação',
  empresas: 'Minha conta',
  pessoas_acessos: 'Pessoas e acessos',
  plataforma: 'Plataforma',
  assinatura: 'Minha conta',
  materiais: 'Material de apoio',
};

export type Contador = 'alertas' | 'chamados' | 'lembretes' | 'meus_chamados' | 'termos_para_assinar' | 'vencimentos' | 'processos' | 'pedidos';

export type Icone =
  | 'inicio'
  | 'chamados'
  | 'monitoramento'
  | 'lembretes'
  | 'colaboradores'
  | 'admissoes'
  | 'ativos'
  | 'fornecedores'
  | 'softwares'
  | 'linhas'
  | 'contratos'
  | 'meus_equipamentos'
  | 'meus_chamados'
  | 'configuracoes'
  | 'compras'
  | 'imobilizado'
  | 'contabil'
  | 'orcamento'
  | 'visao_financeira'
  | 'relatorios'
  | 'implantacao'
  | 'empresas'
  | 'acessos'
  | 'plataforma'
  | 'assinatura'
  | 'materiais';

export interface ItemMenu {
  vista: Vista;
  rotulo: string;
  icone: Icone;
  contador?: Contador;
}

export interface GrupoMenu {
  titulo?: string;
  itens: ItemMenu[];
}

const item = (vista: Vista, icone: Icone, contador?: Contador, rotulo = TITULO_VISTA[vista]): ItemMenu => ({
  vista,
  rotulo,
  icone,
  contador,
});

const MINHA_AREA: GrupoMenu = {
  titulo: 'Minha área',
  itens: [
    item('my_assets', 'meus_equipamentos', 'termos_para_assinar'),
    item('my_tickets', 'meus_chamados', 'meus_chamados'),
  ],
};

/** O que muda o menu além do papel (Fase 11: gestor pede compra) */
export interface OpcoesMenu {
  pedeCompra?: boolean;
  /** Seção 17 (decisão 10): colaborador com equipe vê os custos da área dele */
  gestor?: boolean;
  /** 13.2: o responsável pela conta vê Administração › Pessoas e acessos (empresas da conta e equipe) */
  adminConta?: boolean;
  /** 13.4: dono da plataforma vê o item Plataforma (contas, planos e contatos do site) */
  plataforma?: boolean;
  /**
   * 22/12 (pedido do dono): fora da T.I., o grupo Conhecimento só aparece com material
   * que a pessoa vê. false = confirmado que não há; undefined = não se sabe (mostra).
   */
  temMaterial?: boolean;
}

/** 13.4: o painel da plataforma fica no fim do menu, em grupo próprio */
const comPlataforma = (grupos: GrupoMenu[], opcoes: OpcoesMenu): GrupoMenu[] =>
  opcoes.plataforma ? [...grupos, { titulo: 'Plataforma', itens: [item('plataforma', 'plataforma')] }] : grupos;

/** Menu de cada perfil (a proteção real continua no banco, por RLS) */
export function menuDoPapel(papel: UserRole, opcoes: OpcoesMenu = {}): GrupoMenu[] {
  return comPlataforma(menuDoPerfil(papel, opcoes), opcoes);
}

/**
 * Lote 3 (item 1): quem cuida do patrimônio fora da T.I. (Compras e o dono da conta)
 * abre uma tela só, Patrimônio e contábil, com os recortes em abas.
 */
const INVENTARIO_CONTABIL: GrupoMenu = {
  titulo: 'Inventário',
  itens: [item('patrimonio-contabil', 'contabil')],
};

/** Material de apoio (passo a passo e documentação) */
const CONHECIMENTO: GrupoMenu = { titulo: 'Conhecimento', itens: [item('materiais', 'materiais')] };

/** Perfis fora da T.I.: Conhecimento por último e só com material visível (a T.I. cria, vê sempre) */
export const conhecimentoSoComMaterial = (papel: UserRole): boolean => papel === 'colaborador' || papel === 'compras' || papel === 'rh';
const conhecimentoNoFim = (opcoes: OpcoesMenu): GrupoMenu[] => (opcoes.temMaterial === false ? [] : [CONHECIMENTO]);

function menuDoPerfil(papel: UserRole, opcoes: OpcoesMenu): GrupoMenu[] {
  // Fase 11: o gestor (colaborador com equipe) pede compra pela Minha área
  if (papel === 'colaborador') {
    const itens = [...MINHA_AREA.itens];
    if (opcoes.pedeCompra !== false) itens.push(item('pedidos_compra', 'compras', 'pedidos'));
    if (opcoes.gestor) itens.push(item('custos_area', 'orcamento'));
    // Lote 2: material publicado alcança o colaborador conforme a audiência
    // 22/12 (pedido do dono): fora da T.I., Conhecimento fica por último, e só com material
    return [{ ...MINHA_AREA, itens }, ...(opcoes.adminConta ? [INVENTARIO_CONTABIL] : []), ...conhecimentoNoFim(opcoes)];
  }

  // Seção 13 + 17 (decisão 1): Compras paga todas as faturas, confirma recebimentos,
  // acompanha o orçamento e a projeção (totais) e tira os relatórios
  if (papel === 'compras') {
    return [
      { itens: [item('pedidos_compra', 'compras', 'pedidos')] },
      { itens: [item('fornecedores', 'fornecedores')] },
      INVENTARIO_CONTABIL,
      // Custos da T.I. em 2 itens (a tela filtra por papel: Compras vê planejamento e gastos)
      { titulo: 'Custos da T.I.', itens: [item('visao-financeira', 'visao_financeira'), item('relatorios', 'relatorios')] },
      MINHA_AREA,
      ...conhecimentoNoFim(opcoes),
    ];
  }

  if (papel === 'rh') {
    return [
      { itens: [item('dashboard', 'inicio')] },
      // Os chamados do RH ficam em Minha área › Meus chamados; processos têm tela própria
      {
        titulo: 'Pessoas',
        itens: [item('rh_processes', 'admissoes', 'processos'), item('collaborators', 'colaboradores'), item('pedidos_compra', 'compras', 'pedidos')],
      },
      ...(opcoes.adminConta ? [INVENTARIO_CONTABIL] : []),
      MINHA_AREA,
      ...conhecimentoNoFim(opcoes),
    ];
  }

  const grupos: GrupoMenu[] = [
    // Início traz o Precisa de atenção (vencimentos, termos a assinar): o contador fica aqui
    { itens: [item('dashboard', 'inicio', 'vencimentos')] },
    // 14/12: Monitoramento (MeshCentral) logo abaixo de Chamados; o contador são os alertas abertos
    {
      titulo: 'Atendimento',
      itens: [
        item('servicedesk', 'chamados', 'chamados'),
        item('monitoramento', 'monitoramento', 'alertas'),
        item('lembretes', 'lembretes', 'lembretes'),
        item('relatorio_chamados', 'relatorios'),
      ],
    },
    // Material de apoio: passo a passo e documentação (autor e T.I. editam)
    CONHECIMENTO,
    { titulo: 'Pessoas', itens: [item('collaborators', 'colaboradores'), item('rh_processes', 'admissoes', 'processos')] },
    // Seção 6: inventário separado de fornecedores/contratos; Financeiro centraliza as despesas
    // 09/12: o Inventário físico saiu; o dono da conta também cuida do Imobilizado e vê o relatório contábil
    {
      titulo: 'Inventário',
      itens: [
        item('assets', 'ativos'),
        item('softwares', 'softwares'),
        item('linhas', 'linhas'),
        ...(opcoes.adminConta ? [item('patrimonio-contabil', 'contabil')] : []),
      ],
    },
    {
      titulo: 'Fornecedores e contratos',
      itens: [item('fornecedores', 'fornecedores'), item('contratos', 'contratos')],
    },
    // Seção 15: pedidos de compra com item próprio (não é mais aba do Financeiro)
    { titulo: 'Compras', itens: [item('pedidos_compra', 'compras', 'pedidos')] },
    // T.I./admin: sem Minha área — Meu perfil fica no menu da conta; os próprios chamados, em Chamados
  ];
  // Pente fino (30/11): Financeiro e Gestão de T.I. só para o admin; o suporte fica com o operacional
  if (papel === 'ti_admin')
    grupos.push(
      // Custos da T.I. em 2 itens: Visão financeira funde Saúde financeira e Planejamento
      // e é de onde abrem Gastos e notas fiscais; Relatórios é o hub que aponta para a fonte (Lote 3, item 2)
      {
        titulo: 'Custos da T.I.',
        itens: [item('visao-financeira', 'visao_financeira'), item('relatorios', 'relatorios')],
      }
    );
  // Administração enxuta: cada função num lugar só. O papel só muda em Pessoas e acessos;
  // o responsável pela conta com outro papel nesta empresa vê só Pessoas e acessos (empresas e equipe)
  // 13.5: Minha conta (assinatura e empresas da conta) só para o responsável pela conta
  // Seção 64: Implantação saiu do menu (boas-vindas no 1º acesso + cartão no Início)
  const assinatura = opcoes.adminConta ? [item('assinatura', 'assinatura')] : [];
  if (papel === 'ti_admin')
    grupos.push({
      titulo: 'Administração',
      itens: [item('settings', 'configuracoes'), item('pessoas_acessos', 'acessos'), ...assinatura],
    });
  else if (opcoes.adminConta) grupos.push({ titulo: 'Administração', itens: [item('pessoas_acessos', 'acessos'), ...assinatura] });
  return grupos;
}

/** Telas que abrem como aba de outro item do menu (seção 23): a tela → o item que fica marcado */
export const VISTA_NO_MENU: Partial<Record<Vista, Vista>> = { financeiro: 'visao-financeira', empresas: 'assinatura' };

/**
 * Nomes antigos de tela (links e cliques de telas ainda não migradas): caem no lugar
 * equivalente de hoje, sem virar rota própria. A aba pedida no nome antigo é descartada.
 */
export const VISTA_ANTIGA: Record<string, string> = {
  painel_executivo: 'visao-financeira#saude',
  orcamento: 'visao-financeira#planejamento',
  projecao: 'visao-financeira#projecao',
  recebimentos: 'financeiro',
  // Lote 3 (item 2): a aba Despesas por mês saiu de Relatórios (recalculava os
  // gastos); o nome antigo cai na fonte, Gastos e notas fiscais.
  despesas: 'financeiro',
  patrimonio: 'patrimonio-contabil#valor-contabil',
  terms: 'collaborators',
  // Lote 3 (item 1): as telas do patrimônio viraram abas de Patrimônio e contábil
  imobilizado: 'patrimonio-contabil#inventario',
  conferencia: 'patrimonio-contabil#inventario',
  contabil_ti: 'patrimonio-contabil#inventario',
  'imobilizado-inventario': 'patrimonio-contabil#valor-contabil',
  relatorio_contabil: 'patrimonio-contabil#relatorio-contabilidade',
};

/** Abas de Patrimônio e contábil (Lote 3, item 1) */
export type AbaPatrimonio = 'inventario' | 'valor-contabil' | 'relatorio-contabilidade';
export const ABAS_PATRIMONIO: AbaPatrimonio[] = ['inventario', 'valor-contabil', 'relatorio-contabilidade'];

/**
 * Recortes de Patrimônio e contábil que cada perfil vê: Compras e o dono da
 * conta (qualquer papel) veem os quatro. A T.I. dona da conta entra nos
 * quatro também — ela já via os mesmos equipamentos e valores em Valor
 * contábil e no Relatório, e sem o recorte de T.I. a aba Inventário mostrava
 * só o imobilizado manual, parecendo que os equipamentos sumiram (a função
 * ativos_contabeis() já permitia ti_admin/ti_suporte; era só o front barrando).
 */
export function recortesPatrimonio(papel: UserRole, opcoes: OpcoesMenu = {}) {
  const base = papel === 'compras' || !!opcoes.adminConta;
  return {
    /** ImobilizadoView: móveis, máquinas e equipamentos que não são de T.I. */
    imobilizado: base,
    /** ContabilTiView: equipamentos de T.I. só para consulta contábil */
    equipamentosTi: base,
    /** ValorInventarioView: valor investido, adquiridos e baixados no ano */
    valorInventario: base,
    /** RelatorioContabilView: relatório do período para a contabilidade */
    relatorio: base,
  };
}

/**
 * Lote 3 (item 2): Relatórios é um hub enxuto que aponta para a fonte, sem
 * recalcular. A aba inicial é o hub (cartões-resumo com o número da fonte
 * única e link para a tela dona); as abas que restam são as análises e as
 * exportações oficiais que só existem aqui (custo por pessoa, desperdício,
 * custo por setor e exportações/rateio). A antiga aba Despesas por mês saiu:
 * link antigo para ela cai no hub, e o nome antigo "despesas" cai na fonte
 * (Gastos e notas fiscais, em VISTA_ANTIGA).
 */
export type AbaRelatorios = 'hub' | 'pessoas' | 'desperdicio' | 'areas' | 'exportacoes';
export const ABAS_RELATORIOS: AbaRelatorios[] = ['hub', 'pessoas', 'desperdicio', 'areas', 'exportacoes'];

/** Aba de Relatórios que abre para o pedido recebido, sem abrir recorte de outro perfil */
export function resolverAbaRelatorios(abaInicial: string | undefined, papel: UserRole): AbaRelatorios {
  // Compras sempre viu só as exportações; as análises são do administrador
  const permitidas: AbaRelatorios[] = papel === 'ti_admin' ? ABAS_RELATORIOS : ['hub', 'exportacoes'];
  return permitidas.includes(abaInicial as AbaRelatorios) ? (abaInicial as AbaRelatorios) : 'hub';
}

export type CartaoRelatorios = 'custos' | 'chamados' | 'pessoas' | 'patrimonio' | 'exportacoes';

/**
 * Cartões do hub que cada perfil vê: exatamente quem já podia ver aquele
 * recorte/fonte (custos = quem abre Gastos e notas fiscais; chamados = quem
 * abre o relatório de chamados; custo por pessoa = análise do administrador;
 * patrimônio = quem abre Patrimônio e contábil; exportações = quem entra em
 * Relatórios, como antes).
 */
export function cartoesRelatorios(papel: UserRole, opcoes: OpcoesMenu = {}): CartaoRelatorios[] {
  const vistas = vistasDoPapel(papel, opcoes);
  if (!vistas.includes('relatorios')) return [];
  const cartoes: CartaoRelatorios[] = [];
  if (vistas.includes('financeiro')) cartoes.push('custos');
  if (vistas.includes('relatorio_chamados')) cartoes.push('chamados');
  if (papel === 'ti_admin') cartoes.push('pessoas');
  if (vistas.includes('patrimonio-contabil')) cartoes.push('patrimonio');
  cartoes.push('exportacoes');
  return cartoes;
}

/**
 * Exportar continua na tela de origem (decisão do Lote 1): o cartão de
 * exportações só aponta para as origens que o perfil já abre. O patrimônio
 * exporta em Patrimônio e contábil; quem não abre essa tela (administrador
 * sem ser o dono da conta) exporta o inventário em Equipamentos.
 */
export function linksExportacaoRelatorios(
  papel: UserRole,
  opcoes: OpcoesMenu = {}
): { id: 'colaboradores' | 'contratos' | 'patrimonio' | 'equipamentos'; vista: Vista; rotulo: string }[] {
  const vistas = vistasDoPapel(papel, opcoes);
  if (!vistas.includes('relatorios')) return [];
  const links: ReturnType<typeof linksExportacaoRelatorios> = [];
  if (vistas.includes('collaborators')) links.push({ id: 'colaboradores', vista: 'collaborators', rotulo: 'Colaboradores' });
  if (vistas.includes('contratos')) links.push({ id: 'contratos', vista: 'contratos', rotulo: 'Contratos' });
  if (vistas.includes('patrimonio-contabil')) links.push({ id: 'patrimonio', vista: 'patrimonio-contabil', rotulo: 'Patrimônio e contábil' });
  else if (vistas.includes('assets')) links.push({ id: 'equipamentos', vista: 'assets', rotulo: 'Equipamentos (inventário)' });
  return links;
}

/** Pedido de navegação já traduzido dos nomes antigos ("orcamento" → "visao-financeira#planejamento") */
export const normalizarPedido = (pedido: string): string => VISTA_ANTIGA[pedido.split('#')[0]] || pedido;

/** Abre uma tela já numa aba: "settings#financeiro" (a aba é da própria tela) */
export const comAba = (vista: Vista, aba: string) => `${vista}#${aba}`;
/** Fichas e janelas (fora do menu) pedem para abrir uma tela; o App fecha as fichas e navega */
export const EVENTO_NAVEGAR = 'nexus:navegar';
export const pedirNavegacao = (pedido: string) => window.dispatchEvent(new CustomEvent<string>(EVENTO_NAVEGAR, { detail: pedido }));
/** Seção 64: "Rever boas-vindas" (Empresa e configurações) reabre a janela do 1º acesso */
export const EVENTO_BOAS_VINDAS = 'nexus:boas-vindas';
export const reabrirBoasVindas = () => window.dispatchEvent(new Event(EVENTO_BOAS_VINDAS));
export const separarAba =(pedido: string): { vista: string; aba?: string } => {
  const [vista, aba] = pedido.split('#');
  return { vista, aba: aba || undefined };
};

/** Item do menu que fica marcado para a tela atual */
export const itemDoMenu = (vista: string): string => VISTA_NO_MENU[vista as Vista] || vista;

/** Telas que o perfil pode abrir (as que aparecem no menu dele) */
export function vistasDoPapel(papel: UserRole, opcoes: OpcoesMenu = {}): Vista[] {
  const doMenu = menuDoPapel(papel, opcoes).flatMap((g) => g.itens.map((i) => i.vista));
  // Telas que são aba de um item do menu valem para quem tem o item
  const abas = (Object.keys(VISTA_NO_MENU) as Vista[]).filter((v) => doMenu.includes(VISTA_NO_MENU[v] as Vista));
  const todas = [...doMenu, ...abas];
  // Meu perfil abre pelo menu da conta (cabeçalho) para quem não tem Minha área no menu
  return todas.includes('my_assets') ? todas : [...todas, 'my_assets'];
}
