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
  | 'despesas'
  | 'financeiro'
  | 'collaborators'
  | 'servicedesk'
  // 14/12: monitoramento (MeshCentral) com tela própria, só para a T.I.
  | 'monitoramento'
  // 07/12: relatório de chamados (todas as empresas em que o login é da T.I.)
  | 'relatorio_chamados'
  | 'rh_processes'
  | 'terms'
  | 'lembretes'
  | 'settings'
  | 'my_assets'
  | 'my_tickets'
  | 'pedidos_compra'
  // 09/12: Imobilizado (no lugar do Inventário físico), equipamentos de T.I. para a contabilidade e relatório contábil
  | 'imobilizado'
  | 'contabil_ti'
  | 'relatorio_contabil'
  // Seção 17: Financeiro e Gestão de T.I.
  | 'recebimentos'
  | 'painel_executivo'
  | 'orcamento'
  | 'projecao'
  | 'patrimonio'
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
  despesas: 'Custos do período',
  // Seção 27: Contas a pagar e Recebimentos num item só, com duas abas
  financeiro: 'Gastos e notas fiscais',
  collaborators: 'Colaboradores',
  servicedesk: 'Chamados',
  monitoramento: 'Monitoramento',
  relatorio_chamados: 'Relatório de chamados',
  rh_processes: 'Admissões e desligamentos',
  terms: 'Termos',
  lembretes: 'Lembretes',
  settings: 'Empresa e configurações',
  my_assets: 'Meu perfil',
  my_tickets: 'Meus chamados',
  pedidos_compra: 'Pedidos de compra',
  imobilizado: 'Imobilizado',
  contabil_ti: 'Equipamentos de T.I.',
  relatorio_contabil: 'Relatório contábil',
  recebimentos: 'Gastos e notas fiscais',
  painel_executivo: 'Saúde financeira',
  orcamento: 'Planejamento',
  projecao: 'Planejamento',
  patrimonio: 'Valor do inventário',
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
  | 'termos'
  | 'ativos'
  | 'fornecedores'
  | 'softwares'
  | 'linhas'
  | 'contratos'
  | 'vencimentos'
  | 'contas_pagar'
  | 'despesas'
  | 'conciliar'
  | 'meus_equipamentos'
  | 'meus_chamados'
  | 'configuracoes'
  | 'compras'
  | 'imobilizado'
  | 'contabil'
  | 'recebimentos'
  | 'painel'
  | 'orcamento'
  | 'projecao'
  | 'patrimonio'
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
}

/** 13.4: o painel da plataforma fica no fim do menu, em grupo próprio */
const comPlataforma = (grupos: GrupoMenu[], opcoes: OpcoesMenu): GrupoMenu[] =>
  opcoes.plataforma ? [...grupos, { titulo: 'Plataforma', itens: [item('plataforma', 'plataforma')] }] : grupos;

/** Menu de cada perfil (a proteção real continua no banco, por RLS) */
export function menuDoPapel(papel: UserRole, opcoes: OpcoesMenu = {}): GrupoMenu[] {
  return comPlataforma(menuDoPerfil(papel, opcoes), opcoes);
}

/**
 * 09/12: Inventário de quem cuida do patrimônio fora da T.I. (Compras e o dono da conta):
 * equipamentos de T.I. só para consulta contábil, Imobilizado e relatório contábil
 */
const INVENTARIO_CONTABIL: GrupoMenu = {
  titulo: 'Inventário',
  itens: [item('contabil_ti', 'ativos'), item('imobilizado', 'imobilizado'), item('relatorio_contabil', 'contabil')],
};

function menuDoPerfil(papel: UserRole, opcoes: OpcoesMenu): GrupoMenu[] {
  // Fase 11: o gestor (colaborador com equipe) pede compra pela Minha área
  if (papel === 'colaborador') {
    const itens = [...MINHA_AREA.itens];
    if (opcoes.pedeCompra !== false) itens.push(item('pedidos_compra', 'compras', 'pedidos'));
    if (opcoes.gestor) itens.push(item('custos_area', 'orcamento'));
    return [{ ...MINHA_AREA, itens }, ...(opcoes.adminConta ? [INVENTARIO_CONTABIL] : [])];
  }

  // Seção 13 + 17 (decisão 1): Compras paga todas as faturas, confirma recebimentos,
  // acompanha o orçamento e a projeção (totais) e tira os relatórios
  if (papel === 'compras') {
    return [
      { itens: [item('pedidos_compra', 'compras', 'pedidos')] },
      { itens: [item('fornecedores', 'fornecedores')] },
      INVENTARIO_CONTABIL,
      // Seção 42: Compras só consulta os custos (gastos, orçamento e exportações)
      { titulo: 'Custos da T.I.', itens: [item('financeiro', 'contas_pagar'), item('orcamento', 'orcamento'), item('relatorios', 'relatorios')] },
      MINHA_AREA,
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
    { titulo: 'Conhecimento', itens: [item('materiais', 'materiais')] },
    { titulo: 'Pessoas', itens: [item('collaborators', 'colaboradores'), item('rh_processes', 'admissoes', 'processos')] },
    // Seção 6: inventário separado de fornecedores/contratos; Financeiro centraliza as despesas
    // 09/12: o Inventário físico saiu; o dono da conta também cuida do Imobilizado e vê o relatório contábil
    {
      titulo: 'Inventário',
      itens: [
        item('assets', 'ativos'),
        item('softwares', 'softwares'),
        item('linhas', 'linhas'),
        ...(opcoes.adminConta ? [item('imobilizado', 'imobilizado'), item('relatorio_contabil', 'contabil')] : []),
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
      // Seção 42: Custos da T.I. num grupo só (o Nexus não controla pagamento)
      {
        titulo: 'Custos da T.I.',
        itens: [
          // Seção 48: 3 itens. Gastos e notas abrem pelos números da Saúde financeira;
          // o Valor do inventário virou aba de Relatórios
          item('painel_executivo', 'painel'),
          item('orcamento', 'orcamento'),
          item('relatorios', 'relatorios'),
        ],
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
export const VISTA_NO_MENU: Partial<Record<Vista, Vista>> = { projecao: 'orcamento', recebimentos: 'financeiro', empresas: 'assinatura' };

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
