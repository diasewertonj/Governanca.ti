// =============================================================================
// Fase 6 · Processos guiados de onboarding e offboarding (regras puras)
// -----------------------------------------------------------------------------
// - Onboarding: o checklist nasce do CATÁLOGO (itens sugeridos) + pedidos do RH.
//   Nada é obrigatório: a T.I. tira ou acrescenta o que quiser antes de salvar.
// - Offboarding: o checklist nasce do INVENTÁRIO REAL da pessoa (contas e grupos
//   concedidos, acessórios, ativos em posse e licenças), agrupado por plataforma:
//   bloqueio imediato, Microsoft 365 e Google Workspace (e-mail e arquivos antes
//   de encerrar a conta e liberar a licença), demais contas, equipamentos e o
//   recibo de devolução. Assim nada fica esquecido — nem fora de ordem.
// O título do item é o NOME do recurso ("Microsoft 365", "Fone de ouvido"); a
// ação ("Criar conta", "Entregar"...) vem do tipo.
// =============================================================================
import type {
  Asset,
  CatalogoItem,
  ColaboradorRecurso,
  DestinoRecurso,
  ItemTermo,
  ModeloDocumento,
  OffboardingData,
  ProcessoItem,
  ProcessoItemRascunho,
  SoftwareLicense,
  Ticket,
  TipoItemProcesso,
} from '../types/index.ts';
import { licencaDaConta } from './admissao.ts';
import { licencaAtiva } from './licencas.ts';

/** Catálogo inicial (o mesmo semeado pela migração; usado no modo demonstração) */
export const CATALOGO_PADRAO: CatalogoItem[] = [
  { id: 'cat-m365', tipo: 'conta', nome: 'Microsoft 365', sugeridoOnboarding: true, ativo: true, ordem: 1 },
  { id: 'cat-google', tipo: 'conta', nome: 'Google Workspace', sugeridoOnboarding: true, ativo: true, ordem: 2 },
  { id: 'cat-slack', tipo: 'conta', nome: 'Slack', sugeridoOnboarding: true, ativo: true, ordem: 3 },
  { id: 'cat-notebook', tipo: 'equipamento', nome: 'Notebook', sugeridoOnboarding: true, ativo: true, ordem: 1 },
  { id: 'cat-monitor', tipo: 'equipamento', nome: 'Monitor extra', sugeridoOnboarding: false, ativo: true, ordem: 2 },
  // Fone, teclado e mouse têm patrimônio (escolhidos pela tag); kit = duas peças num passo
  { id: 'cat-fone', tipo: 'equipamento', nome: 'Fone de ouvido', sugeridoOnboarding: true, ativo: true, ordem: 3 },
  { id: 'cat-teclado', tipo: 'equipamento', nome: 'Teclado', sugeridoOnboarding: false, ativo: true, ordem: 4 },
  { id: 'cat-mouse', tipo: 'equipamento', nome: 'Mouse', sugeridoOnboarding: false, ativo: true, ordem: 5 },
  { id: 'cat-kit', tipo: 'equipamento', nome: 'Kit teclado e mouse', descricao: 'Teclado e mouse com números de patrimônio próprios', sugeridoOnboarding: false, ativo: true, ordem: 6 },
  // Fonte do notebook vai junto com o notebook (sem número próprio): desativada
  { id: 'cat-fonte', tipo: 'acessorio', nome: 'Fonte do notebook', sugeridoOnboarding: true, ativo: false, ordem: 1 },
  { id: 'cat-suporte', tipo: 'acessorio', nome: 'Suporte para notebook', sugeridoOnboarding: true, ativo: true, ordem: 2 },
];

/** Verbo de cada tipo de passo (o título traz o nome do recurso) */
export const ACAO_DO_TIPO: Record<TipoItemProcesso, string> = {
  cadastro: 'Cadastrar colaborador',
  conta: 'Criar conta',
  grupo_email: 'Incluir no grupo de e-mail',
  equipamento: 'Entregar equipamento',
  acessorio: 'Entregar acessório',
  licenca: 'Alocar licença',
  termo: 'Termo assinado',
  acesso_nexus: 'Acesso ao Nexus',
  encerrar_recurso: 'Encerrar acesso',
  devolver_equipamento: 'Recolher equipamento',
  liberar_licenca: 'Liberar licença',
  entregar_linha: 'Entregar linha',
  liberar_linha: 'Devolver ou cancelar linha',
  dados_drive: 'Dados do Drive',
  email: 'Caixa de e-mail',
  tarefa: 'Tarefa',
};

export type Etapa =
  | 'Cadastro'
  | 'Bloqueio imediato'
  | 'Microsoft 365'
  | 'Google Workspace'
  | 'Contas e acessos'
  | 'Equipamentos'
  | 'Fechamento';
export const ORDEM_ETAPAS: Etapa[] = [
  'Cadastro',
  'Bloqueio imediato',
  'Microsoft 365',
  'Google Workspace',
  'Contas e acessos',
  'Equipamentos',
  'Fechamento',
];

/** Plataforma de um passo, pelo nome do recurso/licença ("Microsoft 365 E5" → microsoft) */
export type Plataforma = 'microsoft' | 'google' | 'outra';

export function plataformaDoNome(nome?: string): Plataforma {
  const n = normalizar(nome || '');
  if (/microsoft|office 365|onedrive|outlook|exchange|sharepoint|teams/.test(n)) return 'microsoft';
  if (/google|gmail|meu drive|google drive|workspace/.test(n)) return 'google';
  return 'outra';
}

type ItemEtapa = Pick<ProcessoItem, 'tipo' | 'titulo' | 'recursoId' | 'licencaId'>;

/** Plataforma do passo: título, recurso vinculado ou licença vinculada */
export function plataformaDoItem(
  item: ItemEtapa,
  recursos: { id: string; nome?: string }[] = [],
  licencas: Pick<SoftwareLicense, 'id' | 'nome'>[] = []
): Plataforma {
  const doTitulo = plataformaDoNome(item.titulo);
  if (doTitulo !== 'outra') return doTitulo;
  const recurso = recursos.find((r) => r.id === item.recursoId);
  const doRecurso = plataformaDoNome(recurso?.nome);
  if (doRecurso !== 'outra') return doRecurso;
  const licenca = licencas.find((l) => l.id === item.licencaId);
  return plataformaDoNome(licenca?.nome);
}

/**
 * Em que etapa o passo aparece na tela. Conta, e-mail, arquivos, grupos e
 * licença da mesma plataforma ficam juntos (Microsoft 365 / Google Workspace),
 * na ordem segura: dados antes de encerrar a conta e liberar a licença.
 */
export function etapaDoItem(
  item: ItemEtapa,
  recursos: { id: string; tipo?: ColaboradorRecurso['tipo']; nome?: string }[] = [],
  licencas: Pick<SoftwareLicense, 'id' | 'nome'>[] = []
): Etapa {
  switch (item.tipo) {
    case 'cadastro':
      return 'Cadastro';
    case 'equipamento':
    case 'acessorio':
    case 'devolver_equipamento':
      return 'Equipamentos';
    case 'encerrar_recurso':
      if (recursos.find((r) => r.id === item.recursoId)?.tipo === 'acessorio') return 'Equipamentos';
      break;
    case 'tarefa':
      // Passo gerado na abertura do desligamento (ver montarOffboarding)
      if (normalizar(item.titulo).startsWith('bloquear acessos')) return 'Bloqueio imediato';
      return 'Fechamento';
    case 'acesso_nexus':
    case 'entregar_linha':
    case 'liberar_linha':
      return 'Contas e acessos';
    default:
      break;
  }
  const plataforma = plataformaDoItem(item, recursos, licencas);
  if (plataforma === 'microsoft') return 'Microsoft 365';
  if (plataforma === 'google') return 'Google Workspace';
  return 'Contas e acessos';
}

/** Ordem dos passos dentro da etapa: dados primeiro, licença por último */
const PRIORIDADE_TIPO: Partial<Record<TipoItemProcesso, number>> = {
  cadastro: 0,
  email: 1,
  dados_drive: 2,
  grupo_email: 3,
  conta: 4,
  licenca: 5,
  encerrar_recurso: 6,
  liberar_licenca: 7,
  acesso_nexus: 8,
  entregar_linha: 9,
  liberar_linha: 10,
  equipamento: 11,
  acessorio: 12,
  devolver_equipamento: 13,
  tarefa: 14,
};

export function prioridadeDoItem(item: Pick<ProcessoItem, 'tipo'>): number {
  return PRIORIDADE_TIPO[item.tipo] ?? 99;
}

/**
 * Dependência do desligamento: não encerrar a conta nem liberar a licença de
 * uma plataforma enquanto o destino do e-mail/arquivos dela estiver pendente
 * (depois da exclusão, redirecionar e transferir deixam de ser possíveis).
 * Devolve a explicação para a tela, ou null quando pode registrar.
 */
export function bloqueioDoEncerramento(
  item: Pick<ProcessoItem, 'id' | 'tipo' | 'titulo' | 'recursoId' | 'licencaId'>,
  itens: Pick<ProcessoItem, 'id' | 'tipo' | 'titulo' | 'status' | 'recursoId' | 'licencaId' | 'lembreteEm'>[],
  recursos: { id: string; nome?: string }[] = [],
  licencas: Pick<SoftwareLicense, 'id' | 'nome'>[] = []
): string | null {
  if (item.tipo !== 'liberar_licenca' && item.tipo !== 'encerrar_recurso') return null;
  const plataforma = plataformaDoItem(item, recursos, licencas);
  if (plataforma === 'outra') return null;
  // Passo de dados AGENDADO continua travando: agendar só adia a decisão do
  // destino (o lembrete aparece na data); encerrar/liberar esperam o destino
  // resolvido (feito ou não se aplica). O resto do checklist segue normal.
  const pendentes = itens.filter(
    (i) =>
      i.id !== item.id &&
      i.status === 'pendente' &&
      (i.tipo === 'email' || i.tipo === 'dados_drive') &&
      plataformaDoItem(i, recursos, licencas) === plataforma
  );
  if (!pendentes.length) return null;
  const nome = plataforma === 'microsoft' ? 'Microsoft 365' : 'Google Workspace';
  // Diz exatamente quais passos faltam (mesmo texto da trava do banco)
  const faltam = pendentes.map((i) => `"${i.titulo}"`).join(' e ');
  const acao = item.tipo === 'liberar_licenca' ? 'liberar a licença' : 'encerrar a conta';
  const explicacao = `Antes de ${acao} do ${nome}, resolva ${faltam}: marque como feito ou "não se aplica" (agendar não libera). Depois do encerramento não dá mais para redirecionar nem transferir.`;
  const agendadoPara = pendentes
    .map((i) => i.lembreteEm)
    .filter((d): d is string => !!d)
    .sort()[0];
  return agendadoPara ? `${AGUARDANDO_DESTINO} (agendado para ${diaMes(agendadoPara)}). ${explicacao}` : explicacao;
}

export const AGUARDANDO_DESTINO = 'Aguardando o destino dos dados';

/** "2026-12-20" → "20/12" */
function diaMes(data: string): string {
  const [, m, d] = data.slice(0, 10).split('-');
  return d && m ? `${d}/${m}` : data;
}

/**
 * Situação do desligamento enquanto algum encerramento de conta/licença espera
 * o destino do e-mail/arquivos: o processo segue (equipamentos, recibo etc.),
 * mas fica "aguardando o destino dos dados". Devolve a data agendada mais
 * próxima (quando houver) ou null quando nada está esperando.
 */
export function aguardandoDestinoDados(
  itens: Pick<ProcessoItem, 'id' | 'tipo' | 'titulo' | 'status' | 'recursoId' | 'licencaId' | 'lembreteEm'>[],
  recursos: { id: string; nome?: string }[] = [],
  licencas: Pick<SoftwareLicense, 'id' | 'nome'>[] = []
): { agendadoPara?: string } | null {
  const esperando = itens.some((i) => i.status === 'pendente' && bloqueioDoEncerramento(i, itens, recursos, licencas));
  if (!esperando) return null;
  const agendadoPara = itens
    .filter((i) => i.status === 'pendente' && (i.tipo === 'email' || i.tipo === 'dados_drive') && i.lembreteEm)
    .map((i) => i.lembreteEm as string)
    .sort()[0];
  return agendadoPara ? { agendadoPara } : {};
}

/** Compara nomes sem acento/caixa ("Fone de Ouvido" = "fone de ouvido") */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const novaChave = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `k${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

function item(
  tipo: TipoItemProcesso,
  titulo: string,
  extra: Partial<Omit<ProcessoItemRascunho, 'tipo' | 'titulo' | 'chave'>> = {}
): ProcessoItemRascunho {
  return { chave: novaChave(), tipo, titulo, sugeridoPor: 'sistema', ...extra };
}

// -----------------------------------------------------------------------------
// Onboarding
// -----------------------------------------------------------------------------
export function montarOnboarding(
  ticket: Pick<Ticket, 'onboarding'>,
  catalogo: CatalogoItem[],
  licencas: Pick<SoftwareLicense, 'id' | 'nome' | 'status'>[] = []
): ProcessoItemRascunho[] {
  // Licença inativa não recebe assento: não vira passo de licença nem liga na conta
  const licencasAtivas = licencas.filter(licencaAtiva);
  const ob = ticket.onboarding;
  const ativos = catalogo.filter((c) => c.ativo).sort((a, b) => a.ordem - b.ordem);
  const pedidosRh = [...(ob?.acessosSoftwares || []), ...(ob?.perifericos || [])];
  const pedidosNorm = new Set(pedidosRh.map(normalizar));
  const atendidos = new Set<string>();
  // Pedido feito pelo formulário novo: vale exatamente o que foi marcado —
  // inclusive nada (selecaoDefinida). Sem a marca, só dá para inferir pelo nome
  // de algum item do catálogo no pedido; pedido antigo (nomes livres) ganha os
  // sugeridos. Sem isso, desmarcar tudo remontava o kit sugerido inteiro.
  const rhUsouCatalogo = ob?.selecaoDefinida === true || ativos.some((c) => pedidosNorm.has(normalizar(c.nome)));

  const itens: ProcessoItemRascunho[] = [
    item('cadastro', ob?.nomeColaborador || 'Novo colaborador', {
      detalhe: ob ? [ob.cargo, ob.emailColaborador].filter(Boolean).join(' · ') : undefined,
    }),
  ];

  // Do catálogo: o que é sugerido para todos + o que o RH pediu pelo nome
  const doCatalogo = (tipo: CatalogoItem['tipo'], tipoItem: TipoItemProcesso) => {
    for (const c of ativos.filter((x) => x.tipo === tipo)) {
      const pedido = pedidosNorm.has(normalizar(c.nome));
      if (pedido) atendidos.add(normalizar(c.nome));
      // Seção 9.2: o RH descreveu o computador ("precisa de dois monitores", "notebook 32 GB"):
      // o equipamento sugerido entra mesmo que não tenha sido marcado no kit.
      // No formulário novo (selecaoDefinida), quem manda é o toggle: observação
      // preenchida não remonta equipamento desmarcado.
      const descreveuComputador =
        tipo === 'equipamento' && c.sugeridoOnboarding && ob?.selecaoDefinida !== true && !!ob?.tipoComputador?.trim();
      if (!pedido && !descreveuComputador && !(c.sugeridoOnboarding && !rhUsouCatalogo)) continue;
      itens.push(
        item(tipoItem, c.nome, {
          catalogoId: c.id,
          sugeridoPor: pedido ? 'rh' : 'sistema',
          detalhe:
            tipo === 'equipamento' && c.sugeridoOnboarding && ob?.tipoComputador
              ? `Pedido do RH: ${ob.tipoComputador}`
              : c.descricao,
        })
      );
    }
  };

  doCatalogo('conta', 'conta');

  // Softwares pedidos pelo RH que não estão no catálogo: licença (se existir) ou conta
  for (const nome of ob?.acessosSoftwares || []) {
    const n = normalizar(nome);
    if (atendidos.has(n)) continue;
    atendidos.add(n);
    const lic = licencasAtivas.find((l) => normalizar(l.nome) === n);
    // Seção 51: licença de uma plataforma que já tem o passo "Criar conta" (ex.: Microsoft 365 E5
    // com a conta Microsoft 365) vira um passo só — a conta já guarda qual licença ocupa
    const contaDaPlataforma = lic
      ? itens.find((i) => i.tipo === 'conta' && !i.licencaId && (normalizar(lic.nome) === normalizar(i.titulo) || normalizar(lic.nome).startsWith(`${normalizar(i.titulo)} `)))
      : undefined;
    if (lic && contaDaPlataforma) {
      contaDaPlataforma.licencaId = lic.id;
      contaDaPlataforma.sugeridoPor = 'rh';
      continue;
    }
    itens.push(
      lic
        ? item('licenca', lic.nome, { licencaId: lic.id, sugeridoPor: 'rh' })
        : item('conta', nome, { sugeridoPor: 'rh' })
    );
  }

  // Conta marcada no formulário (Microsoft 365, Google Workspace, Slack...) já nasce
  // ligada à licença real correspondente, quando ela existe e é inequívoca: o passo
  // guarda o licencaId e, ao registrar, ocupa o assento. Com mais de um plano da
  // mesma plataforma (E3 e E5), quem decide é a seleção de licenças do RH (acima)
  // ou a T.I. no próprio passo — aqui não se chuta plano.
  for (const passoConta of itens.filter((i) => i.tipo === 'conta' && !i.licencaId)) {
    const lic = licencaDaConta(passoConta.titulo, licencasAtivas);
    if (lic) passoConta.licencaId = lic.id;
  }

  for (const grupo of ob?.gruposEmail || []) {
    if (grupo.trim()) itens.push(item('grupo_email', grupo.trim(), { identificador: grupo.trim(), sugeridoPor: 'rh' }));
  }

  itens.push(item('acesso_nexus', 'Login no Nexus (senha provisória)'));

  doCatalogo('equipamento', 'equipamento');
  doCatalogo('acessorio', 'acessorio');

  // Periféricos pedidos pelo RH fora do catálogo: acessório livre. Celular é equipamento
  // (com patrimônio) e, junto com "linha" ou "chip", gera o passo de entregar a linha.
  let pediuLinha = false;
  for (const nome of ob?.perifericos || []) {
    const n = normalizar(nome);
    const aparelho = /celular|smartphone/.test(n);
    const linha = aparelho || /linha|chip/.test(n);
    pediuLinha ||= linha;
    if (atendidos.has(n)) continue;
    atendidos.add(n);
    if (aparelho) itens.push(item('equipamento', nome, { sugeridoPor: 'rh' }));
    else if (!linha) itens.push(item('acessorio', nome, { sugeridoPor: 'rh' }));
  }
  // Celular descrito no campo do equipamento: o aparelho vira passo próprio (além do computador)
  const celularNoPedido = /celular|smartphone/.test(normalizar(ob?.tipoComputador || ''));
  if (celularNoPedido && !itens.some((i) => i.tipo === 'equipamento' && /celular|smartphone/.test(normalizar(i.titulo)))) {
    itens.push(item('equipamento', 'Celular corporativo', { sugeridoPor: 'rh', detalhe: `Pedido do RH: ${ob?.tipoComputador}` }));
  }
  if (pediuLinha || celularNoPedido || /linha|chip/.test(normalizar(ob?.tipoComputador || ''))) {
    itens.push(item('entregar_linha', 'Entregar linha de celular', { sugeridoPor: 'rh' }));
  }

  for (const t of ativos.filter((x) => x.tipo === 'tarefa' && x.sugeridoOnboarding)) {
    itens.push(item('tarefa', t.nome, { catalogoId: t.id, detalhe: t.descricao }));
  }

  return itens;
}

// -----------------------------------------------------------------------------
// Offboarding
// -----------------------------------------------------------------------------
export function montarOffboarding(
  ticket: Pick<Ticket, 'offboarding' | 'colaboradorId'>,
  inventario: {
    recursos: ColaboradorRecurso[];
    ativos: Pick<Asset, 'id' | 'nome' | 'tag' | 'custodianteId'>[];
    licencas: Pick<SoftwareLicense, 'id' | 'nome' | 'colaboradoresIds'>[];
    /** Seção 6: linhas da pessoa viram o passo Devolver ou cancelar linha */
    linhas?: { id: string; numero: string; colaboradorId?: string; status: string }[];
  },
  nomeDe: (id?: string) => string | undefined = () => undefined
): ProcessoItemRascunho[] {
  const colab = ticket.colaboradorId || ticket.offboarding?.colaboradorId;
  const off = ticket.offboarding;
  const itens: ProcessoItemRascunho[] = [];
  if (!colab) return itens;

  const ativosRec = inventario.recursos.filter((r) => r.colaboradorId === colab && r.status === 'ativo');
  const contas = ativosRec.filter((x) => x.tipo !== 'acessorio');
  const licencasDaPessoa = inventario.licencas.filter((x) => x.colaboradoresIds.includes(colab));

  // 1) Bloqueio imediato: cortar a entrada sem excluir nada. O login do Nexus
  //    só cai na conclusão do processo — antes disso a pessoa ainda precisa
  //    entrar para assinar o recibo de devolução.
  itens.push(
    item('tarefa', 'Bloquear acessos', {
      detalhe:
        'Bloquear a entrada no painel de administração do Microsoft 365 e do Google Workspace (sem excluir contas nem liberar licenças ainda) e confirmar aqui: o Nexus não bloqueia sozinho. O login do Nexus é bloqueado na conclusão, depois do recibo assinado.',
    })
  );

  // 2) Por plataforma (Microsoft, depois Google): destino do e-mail e dos
  //    arquivos, encerramento da conta e, por último, liberação da licença.
  //    Passo de dados só nasce para a plataforma que a pessoa realmente tem e,
  //    havendo pedido do RH, só quando ele pediu transferência/redirecionamento
  //    (desmarcado = decisão já tomada, sem passo pendente para "outro destino").
  const plataformas: { id: Plataforma; nome: string; caixa: string; arquivos: string }[] = [
    { id: 'microsoft', nome: 'Microsoft 365', caixa: 'Caixa de e-mail (Microsoft 365)', arquivos: 'Arquivos do OneDrive' },
    { id: 'google', nome: 'Google Workspace', caixa: 'Caixa de e-mail (Google Workspace)', arquivos: 'Arquivos do Google Drive' },
  ];
  const temPlataforma = (plataforma: Plataforma) =>
    contas.some((r) => plataformaDoNome(r.nome) === plataforma) ||
    licencasDaPessoa.some((l) => plataformaDoNome(l.nome) === plataforma);

  for (const plataforma of plataformas) {
    if (!temPlataforma(plataforma.id)) continue;
    if (!off || off.redirecionarEmail) {
      const destino = off?.redirecionarEmail ? nomeDe(off.redirecionarEmailParaId) : undefined;
      itens.push(
        item('email', plataforma.caixa, {
          sugeridoPor: destino ? 'rh' : 'sistema',
          detalhe: destino
            ? `RH sugere dar acesso/importar para ${destino}`
            : 'Definir o destino da caixa (encaminhar, resposta automática, caixa compartilhada ou arquivar)',
        })
      );
    }
    if (!off || off.transferirDrive) {
      const destino = off?.transferirDrive ? nomeDe(off.transferirDriveParaId) : undefined;
      itens.push(
        item('dados_drive', plataforma.arquivos, {
          sugeridoPor: destino ? 'rh' : 'sistema',
          detalhe: destino ? `RH sugere transferir para ${destino}` : 'Definir quem recebe os arquivos',
        })
      );
    }
    for (const r of contas.filter((x) => plataformaDoNome(x.nome) === plataforma.id)) {
      itens.push(item('encerrar_recurso', r.nome, { recursoId: r.id, detalhe: r.identificador, catalogoId: r.catalogoId }));
    }
    for (const l of licencasDaPessoa.filter((x) => plataformaDoNome(x.nome) === plataforma.id)) {
      itens.push(item('liberar_licenca', l.nome, { licencaId: l.id }));
    }
  }

  // Pedido do RH sem plataforma identificada no inventário: o destino pedido
  // não se perde, entra como passo genérico em Contas e acessos.
  const algumaPlataforma = plataformas.some((p) => temPlataforma(p.id));
  if (!algumaPlataforma && off?.redirecionarEmail) {
    const destino = nomeDe(off.redirecionarEmailParaId);
    itens.push(
      item('email', 'Caixa de e-mail', {
        sugeridoPor: 'rh',
        detalhe: destino ? `RH sugere dar acesso/importar para ${destino}` : 'Liberar acesso ao gestor ou importar a caixa',
      })
    );
  }
  if (!algumaPlataforma && off?.transferirDrive) {
    const destino = nomeDe(off.transferirDriveParaId);
    itens.push(
      // Sem plataforma no inventário: título neutro (não "Meu Drive", que é do Google)
      item('dados_drive', 'Arquivos da pessoa (nuvem)', {
        sugeridoPor: 'rh',
        detalhe: destino ? `RH sugere transferir para ${destino}` : 'Definir quem recebe os arquivos',
      })
    );
  }

  // 3) Demais contas, licenças e linhas
  for (const r of contas.filter((x) => plataformaDoNome(x.nome) === 'outra')) {
    itens.push(item('encerrar_recurso', r.nome, { recursoId: r.id, detalhe: r.identificador, catalogoId: r.catalogoId }));
  }
  for (const l of licencasDaPessoa.filter((x) => plataformaDoNome(x.nome) === 'outra')) {
    itens.push(item('liberar_licenca', l.nome, { licencaId: l.id }));
  }
  for (const ln of (inventario.linhas || []).filter((x) => x.colaboradorId === colab && x.status !== 'cancelada')) {
    itens.push(item('liberar_linha', `Linha ${ln.numero}`, { linhaId: ln.id, identificador: ln.numero }));
  }

  // 4) Equipamentos e acessórios (trilha física, em paralelo à digital)
  for (const a of inventario.ativos.filter((x) => x.custodianteId === colab)) {
    itens.push(item('devolver_equipamento', a.nome, { ativoId: a.id, identificador: a.tag }));
  }
  for (const r of ativosRec.filter((x) => x.tipo === 'acessorio')) {
    itens.push(item('encerrar_recurso', r.nome, { recursoId: r.id, catalogoId: r.catalogoId }));
  }

  return itens;
}

// -----------------------------------------------------------------------------
// Andamento
// -----------------------------------------------------------------------------
export interface Progresso {
  total: number;
  feitos: number;
  naoSeAplica: number;
  pendentes: number;
  percentual: number;
  /** Só o termo pode ficar pendente na conclusão (vira lembrete) */
  podeConcluir: boolean;
  termoPendente: boolean;
}

export function progresso(todos: Pick<ProcessoItem, 'tipo' | 'status'>[]): Progresso {
  // O termo saiu dos passos (faixa própria no fim do checklist); itens "termo" de
  // processos antigos não contam no andamento, só avisam que o termo ficou pendente.
  const itens = todos.filter((i) => i.tipo !== 'termo');
  const total = itens.length;
  const feitos = itens.filter((i) => i.status === 'feito').length;
  const naoSeAplica = itens.filter((i) => i.status === 'nao_se_aplica').length;
  const pendentes = total - feitos - naoSeAplica;
  return {
    total,
    feitos,
    naoSeAplica,
    pendentes,
    percentual: total ? Math.round(((feitos + naoSeAplica) / total) * 100) : 0,
    podeConcluir: total > 0 && pendentes === 0,
    termoPendente: todos.some((i) => i.tipo === 'termo' && i.status === 'pendente'),
  };
}

/**
 * Termo/recibo obrigatório para concluir: houve equipamento ou acessório
 * entregue (admissão) ou recolhido (desligamento). Sem isso, concluir sem
 * gerar o documento deixaria a movimentação sem prova — a dispensa de
 * assinatura registrada no próprio termo é a exceção explícita.
 */
export function termoObrigatorio(
  tipo: 'entrega' | 'devolucao',
  itens: Pick<ProcessoItem, 'tipo' | 'status' | 'recursoId'>[],
  recursos: Pick<ColaboradorRecurso, 'id' | 'tipo'>[] = []
): boolean {
  if (tipo === 'entrega') return itens.some((i) => (i.tipo === 'equipamento' || i.tipo === 'acessorio') && i.status === 'feito');
  return itens.some(
    (i) =>
      i.status === 'feito' &&
      (i.tipo === 'devolver_equipamento' ||
        (i.tipo === 'encerrar_recurso' && recursos.find((r) => r.id === i.recursoId)?.tipo === 'acessorio'))
  );
}

/** Passos que não mexem no inventário e podem voltar para "pendente" */
const DESTINO_TEXTO: Record<DestinoRecurso, string> = {
  suspender: 'suspensa',
  excluir: 'excluída',
  manter: 'mantida ativa',
  transferir: 'transferida',
  outro: 'outro destino',
  redirecionar: 'e-mails encaminhados',
  resposta_automatica: 'resposta automática',
  compartilhada: 'caixa compartilhada',
  arquivar: 'arquivada (cópia exportada)',
};

/** Rótulo do destino na tela (o mesmo para conta, caixa e arquivos) */
export const ROTULO_DESTINO: Record<DestinoRecurso, string> = {
  suspender: 'Suspender',
  excluir: 'Excluir',
  manter: 'Manter ativa',
  transferir: 'Transferir para outra pessoa',
  outro: 'Outro (descrever)',
  redirecionar: 'Encaminhar os e-mails para outra pessoa',
  resposta_automatica: 'Resposta automática (avisa quem escrever)',
  compartilhada: 'Converter em caixa compartilhada',
  arquivar: 'Arquivar (exportar uma cópia)',
};

/**
 * 22/12 (achado 16): destinos que fazem sentido em cada passo (o banco recusa os outros).
 * Caixa de e-mail: encaminhar, compartilhada, resposta automática... ("suspender" não serve);
 * arquivos: transferir, arquivar ou excluir; conta: suspender, excluir, manter ou transferir.
 */
export function destinosDoPasso(tipo: TipoItemProcesso): DestinoRecurso[] {
  if (tipo === 'email') return ['redirecionar', 'compartilhada', 'resposta_automatica', 'transferir', 'arquivar', 'excluir', 'outro'];
  if (tipo === 'dados_drive') return ['transferir', 'arquivar', 'excluir', 'outro'];
  return ['suspender', 'excluir', 'manter', 'transferir', 'outro'];
}

/** Destinos que precisam de quem recebe (o banco também exige) */
export const destinoPedePessoa = (d: DestinoRecurso | '') => d === 'transferir' || d === 'redirecionar' || d === 'compartilhada';

/** 22/12: quem o RH sugeriu para receber a caixa de e-mail ou os arquivos (só sugestão) */
export function sugestaoDoRh(item: Pick<ProcessoItem, 'tipo'>, off?: Pick<OffboardingData, 'redirecionarEmail' | 'redirecionarEmailParaId' | 'transferirDrive' | 'transferirDriveParaId'>): string | undefined {
  if (!off) return undefined;
  if (item.tipo === 'dados_drive' && off.transferirDrive) return off.transferirDriveParaId || undefined;
  if (item.tipo === 'email' && off.redirecionarEmail) return off.redirecionarEmailParaId || undefined;
  return undefined;
}

/** Verbo do destino real, para "T.I. transferiu para Clara" */
export const VERBO_DESTINO: Partial<Record<DestinoRecurso, string>> = {
  transferir: 'transferiu para',
  redirecionar: 'encaminhou para',
  compartilhada: 'deu acesso a',
};

/**
 * 22/12: passo feito com OUTRA pessoa que não a sugerida pelo RH
 * ("RH sugeriu Gustavo · T.I. transferiu para Clara"). Nulo quando seguiu a sugestão.
 */
export function destinoTrocado(
  item: Pick<ProcessoItem, 'tipo' | 'status' | 'destino' | 'destinoColaboradorId'>,
  off?: Parameters<typeof sugestaoDoRh>[1]
): { sugeridoId: string; realId: string; verbo: string } | null {
  const sugerido = sugestaoDoRh(item, off);
  if (item.status !== 'feito' || !sugerido || !item.destinoColaboradorId || item.destinoColaboradorId === sugerido) return null;
  return { sugeridoId: sugerido, realId: item.destinoColaboradorId, verbo: (item.destino && VERBO_DESTINO[item.destino]) || 'passou para' };
}

export interface RecebidoNaSaida {
  itemId: string;
  chamadoId: string;
  /** Quem saiu */
  deId?: string;
  /** "Recebeu os arquivos do Google Drive" (o "de Olga, em dd/mm" a tela completa) */
  texto: string;
  em?: string;
}

/**
 * 22/12 · regra do dono: "somente fica no 360 quem de fato foi transferido".
 * O que a pessoa recebeu de quem saiu, pelo destino REAL registrado pela T.I.
 * (quem foi só sugerido pelo RH não ganha nada na própria ficha).
 */
export function recebidosNaSaida(
  pessoaId: string,
  itens: Pick<ProcessoItem, 'id' | 'chamadoId' | 'tipo' | 'titulo' | 'status' | 'destino' | 'destinoColaboradorId' | 'concluidoEm'>[],
  chamados: Pick<Ticket, 'id' | 'tipo' | 'colaboradorId' | 'offboarding'>[]
): RecebidoNaSaida[] {
  const minusculo = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  return itens
    .filter((i) => i.status === 'feito' && i.destinoColaboradorId === pessoaId && !!i.destino && destinoPedePessoa(i.destino))
    .filter((i) => i.tipo === 'dados_drive' || i.tipo === 'email' || i.tipo === 'encerrar_recurso')
    .map((i) => {
      const chamado = chamados.find((c) => c.id === i.chamadoId);
      const texto =
        i.tipo === 'dados_drive'
          ? `Recebeu os ${minusculo(i.titulo)}`
          : i.tipo === 'email'
            ? i.destino === 'redirecionar'
              ? 'Recebe os e-mails encaminhados'
              : i.destino === 'compartilhada'
                ? 'Tem acesso à caixa de e-mail (compartilhada)'
                : 'Recebeu a caixa de e-mail'
            : `Recebeu a conta ${i.titulo}`;
      return { itemId: i.id, chamadoId: i.chamadoId, deId: chamado?.colaboradorId || chamado?.offboarding?.colaboradorId, texto, em: i.concluidoEm };
    })
    .sort((a, b) => (b.em || '').localeCompare(a.em || ''));
}

/**
 * O que foi registrado no passo, em texto curto (tela do checklist e relatório):
 * equipamento com tag e nome, licença pelo nome, linha pelo número, destino e condição.
 */
export function detalheDoPasso(
  i: ProcessoItem,
  ctx: { assets?: Pick<Asset, 'id' | 'tag' | 'nome'>[]; licenses?: Pick<SoftwareLicense, 'id' | 'nome'>[]; nomeDe?: (id?: string) => string }
): string[] {
  if (i.status === 'pendente') return [];
  const ativo = i.ativoId ? ctx.assets?.find((a) => a.id === i.ativoId) : undefined;
  const licenca = i.licencaId ? ctx.licenses?.find((l) => l.id === i.licencaId) : undefined;
  const partes: (string | undefined)[] = [];
  if (i.status === 'feito') {
    const extras = (i.ativosExtras || []).map((id) => ctx.assets?.find((a) => a.id === id)).filter((a): a is NonNullable<typeof a> => !!a);
    if (ativo && (i.tipo === 'equipamento' || i.tipo === 'devolver_equipamento'))
      partes.push([ativo, ...extras].map((a) => `${a.tag} · ${a.nome}`).join(' + '));
    else if (i.tipo === 'entregar_linha' && i.identificador) partes.push(`Linha ${i.identificador}`);
    else partes.push(i.identificador);
    if (licenca && (i.tipo === 'licenca' || i.tipo === 'liberar_licenca' || i.tipo === 'conta')) partes.push(`Licença ${licenca.nome}`);
    // Um texto só, em minúsculas: "Destino: transferida para Ana Souza"
    const para = i.destinoColaboradorId && ctx.nomeDe ? ctx.nomeDe(i.destinoColaboradorId) : undefined;
    const paraTexto = para && para !== '—' ? ` para ${para}` : '';
    if (i.destino) partes.push(`Destino: ${DESTINO_TEXTO[i.destino] || i.destino}${paraTexto}`);
    else if (paraTexto) partes.push(`Destino:${paraTexto}`);
    if (i.condicao) partes.push(`Condição: ${i.condicao === 'bom' ? 'bom estado' : 'com avaria'}`);
  }
  return partes.filter((p): p is string => !!p && p !== '—');
}

export function podeReabrir(item: Pick<ProcessoItem, 'tipo' | 'status'>): boolean {
  if (item.status === 'pendente') return false;
  if (item.status === 'nao_se_aplica') return true;
  return ['dados_drive', 'email', 'tarefa', 'termo', 'acesso_nexus'].includes(item.tipo);
}

// -----------------------------------------------------------------------------
// Linhas do termo (modelo RG.TI.001/002 da Qualidade)
// -----------------------------------------------------------------------------
export const SEM_TOMBO = 'S/ nº de tombo';

/** Documento controlado padrão (editável em Configurações > Empresa) */
export const DOC_ENTREGA_PADRAO: ModeloDocumento = {
  codigo: 'RG.TI.001',
  versao: '01',
  referencia: 'POP.TI.013',
  titulo: 'Termo de Responsabilidade e Entrega de Equipamentos',
};
export const DOC_DEVOLUCAO_PADRAO: ModeloDocumento = {
  codigo: 'RG.TI.002',
  versao: '02',
  referencia: 'POP.TI.013',
  titulo: 'Recibo de Devolução de Equipamento para o Setor de T.I.',
};

export function itensDoTermo(
  tipo: 'entrega' | 'devolucao',
  itens: ProcessoItem[],
  ativos: Pick<Asset, 'id' | 'nome' | 'tag' | 'serialNumber' | 'marca' | 'modelo'>[],
  recursos: Pick<ColaboradorRecurso, 'id' | 'tipo'>[] = []
): ItemTermo[] {
  const ativo = (id?: string) => ativos.find((a) => a.id === id);
  const patrimonio = (a?: { tag: string; serialNumber: string }) =>
    a ? [a.tag, a.serialNumber].filter(Boolean).join(' / ') : SEM_TOMBO;
  const marcaModelo = (a?: { marca: string; modelo: string }) =>
    a ? [a.marca, a.modelo].filter(Boolean).join(' ') || undefined : undefined;

  if (tipo === 'entrega') {
    return itens
      .filter((i) => (i.tipo === 'equipamento' || i.tipo === 'acessorio') && i.status === 'feito')
      .flatMap((i) => {
        // Kit (teclado + mouse): uma linha por peça, cada uma com seu patrimônio
        const ids = i.tipo === 'equipamento' ? [i.ativoId, ...(i.ativosExtras || [])] : [i.ativoId];
        return ids.map((id, n) => {
          const a = ativo(id);
          return {
            descricao: a?.nome || i.titulo,
            patrimonio: i.tipo === 'equipamento' ? patrimonio(a) : SEM_TOMBO,
            // Seção 9.2: acessório por quantidade mostra o item do estoque ("Mouse USB × 2")
            marcaModelo: i.tipo === 'acessorio' ? i.identificador || undefined : marcaModelo(a),
            // Lote 1: a condição é conferida item a item antes de gerar (nada marcado de antemão)
            condicao: undefined,
            situacao: 'entregue',
            observacao: n === 0 ? i.observacao : undefined,
            ativoId: a?.id,
          } satisfies ItemTermo;
        });
      });
  }

  const ehAcessorio = (i: ProcessoItem) =>
    i.tipo === 'encerrar_recurso' && recursos.find((r) => r.id === i.recursoId)?.tipo === 'acessorio';
  return itens
    .filter((i) => i.tipo === 'devolver_equipamento' || ehAcessorio(i))
    .map((i) => {
      const a = ativo(i.ativoId);
      return {
        descricao: a?.nome || i.titulo,
        patrimonio: i.tipo === 'devolver_equipamento' ? patrimonio(a) : SEM_TOMBO,
        marcaModelo: marcaModelo(a),
        condicao: i.condicao,
        situacao: i.status === 'feito' ? 'devolvido' : i.status === 'nao_se_aplica' ? 'na' : 'pendente',
        observacao: i.observacao,
        ativoId: a?.id,
      } satisfies ItemTermo;
    });
}
