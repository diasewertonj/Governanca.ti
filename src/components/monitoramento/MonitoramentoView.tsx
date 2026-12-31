/**
 * 14/12 · Menu Monitoramento (Modelo B, com a lista de máquinas no centro).
 * 4 números no topo (cada um filtra a lista), abas Máquinas / Alertas / Por local e o detalhe da
 * máquina em janela ficha padrão (Lote 3, item 4d: a lista fica com a largura total, sem painel
 * lateral espremendo a tabela). Na empresa principal a lista traz as máquinas de todas as
 * empresas da conta, com filtro por empresa; ações sobre máquina de outra empresa pedem "Abrir na empresa X".
 * As configurações (endereço, chave, regras) ficam escondidas no botão Configurar (só ti_admin).
 */
import React, { useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  ArchiveRestore,
  BellOff,
  Building2,
  CircleAlert,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FilePlus2,
  FolderOpen,
  Link2,
  Monitor,
  MonitorCheck,
  PlugZap,
  Settings,
  SquareTerminal,
  Ticket as IconeChamado,
  Unlink,
  UserX,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useMonitoramento } from '../../hooks/useMonitoramento.ts';
import { useLocais } from '../../hooks/useImobilizado.ts';
import { isSupabaseConfigured } from '../../services/supabase.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { avisar, confirmar } from '../ui/dialogo.tsx';
import { Abas } from '../ui/Abas.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Busca, CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { NewAssetModal } from '../assets/NewAssetModal.tsx';
import { BarraUso } from './BarraUso.tsx';
import { AbasMaquina } from './AbasMaquina.tsx';
import { baixarCsv, baixarExcel, paraCsv, paraExcelAbas } from '../../utils/financeiro.ts';
import { celulasCsv, htmlRelatorioLista, imprimirHtml, nomeArquivo, resumoLista, tabelaLista, usuarioCurto, type InfoMaquina } from '../../utils/exportarMonitor.ts';
import { JanelaSilenciar } from './JanelaSilenciar.tsx';
import { MonitoramentoSettings, PENDENCIA_MONITORAMENTO } from './MonitoramentoSettings.tsx';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import {
  alertasVisiveis,
  atualizacaoAtrasada,
  bateriaFraca,
  dispositivoArquivado,
  dispositivosArquivados,
  dispositivosAtivos,
  podeArquivar,
  soCurto,
  resumoAtualizacoes,
  ROTULO_BITLOCKER,
  ROTULO_TIPO_CONTA,
  ROTULO_VINCULO,
  SELO_BITLOCKER,
  SELO_VINCULO,
  semBitlocker,
  dadosDaMaquina,
  equipamentoDoDispositivo,
  linkMesh,
  dadosMeshDe,
  numerosMonitoramento,
  ordenarAlertas,
  ordenarMaquinas,
  porLocal,
  ROTULO_GRAVIDADE,
  ROTULO_VIGILANCIA,
  rotuloEvento,
  detalheEvento,
  SELO_GRAVIDADE,
  semContatoHa,
  tempoRelativo,
  usoAtual,
  type AlertaMonitor,
  type DispositivoMonitor,
  type ModoRemoto,
} from '../../utils/monitoramento.ts';

type Aba = 'maquinas' | 'alertas' | 'locais';
type Filtro = 'todos' | 'online' | 'offline' | 'semficha' | 'silenciados' | 'semcontato' | 'sembitlocker' | 'atualizacao' | 'bateria' | 'arquivados';
const FILTROS: [Filtro, string][] = [
  ['todos', 'Todos'],
  ['online', 'Online'],
  ['offline', 'Offline'],
  ['semficha', 'Sem ficha'],
  ['silenciados', 'Silenciados'],
  ['sembitlocker', 'Sem BitLocker'],
  ['atualizacao', 'Atualização atrasada'],
  ['bateria', 'Bateria fraca'],
];
type FiltroAlerta = 'abertos' | 'silenciados' | 'informativos';
const demo = !isSupabaseConfigured;

/** Pedido da tela (Início e links): "monitoramento#semficha", "#alertas", "#configurar"... */
function deAbaInicial(a?: string): { aba: Aba; filtro: Filtro; configurar: boolean } {
  if (a === 'alertas') return { aba: 'alertas', filtro: 'todos', configurar: false };
  if (a === 'locais') return { aba: 'locais', filtro: 'todos', configurar: false };
  if (a === 'configurar') return { aba: 'maquinas', filtro: 'todos', configurar: true };
  const filtro = FILTROS.some(([f]) => f === a) || a === 'semcontato' ? (a as Filtro) : 'todos';
  return { aba: 'maquinas', filtro, configurar: false };
}

const Numero: React.FC<{
  rotulo: string;
  valor: React.ReactNode;
  sub?: string;
  tom?: 'problema' | 'atencao';
  icone: React.ReactNode;
  ativo?: boolean;
  onClick: () => void;
}> = ({ rotulo, valor, sub, tom, icone, ativo, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={ativo}
    className={`flex min-w-0 items-center gap-3 rounded-xl border px-4 py-3 text-left transition hover:shadow-md ${ativo ? 'ring-2 ring-blue-500' : ''}`}
    style={{ background: tom ? `var(--${tom}-fundo)` : 'var(--cor-superficie)', borderColor: tom ? `var(--${tom}-borda)` : 'var(--cor-borda)' }}
  >
    <span className="text-slate-500" aria-hidden="true">
      {icone}
    </span>
    <span className="min-w-0">
      <span className="texto-aux block">{rotulo}</span>
      <span className="block text-xl font-semibold text-slate-900">{valor}</span>
      {sub && <span className="texto-aux block truncate">{sub}</span>}
    </span>
  </button>
);

const Ponto: React.FC<{ online: boolean | null }> = ({ online }) => (
  <span
    className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${online ? 'bg-emerald-500' : online === false ? 'bg-red-500' : 'bg-slate-300'}`}
    aria-label={online ? 'Online' : online === false ? 'Offline' : 'Sem leitura'}
    role="img"
  />
);

export const MonitoramentoView: React.FC<{ abaInicial?: string }> = ({ abaInicial }) => {
  const { assets, employees, departments, currentRole, setSelectedAssetIdFor360, setSelectedTicketIdForDetail, trocarEmpresa } = useApp();
  const { painelConta: painel, erro, virarChamado, fecharAlerta, silenciar, removerSilencio, vincular, passarFicha, vincularFichaNova, arquivar } = useMonitoramento();
  const { locais } = useLocais();
  const inicio = deAbaInicial(abaInicial);
  const [aba, setAba] = useState<Aba>(inicio.aba);
  const [filtro, setFiltro] = useState<Filtro>(inicio.filtro);
  const [filtroAlerta, setFiltroAlerta] = useState<FiltroAlerta>('abertos');
  const [busca, setBusca] = useState('');
  const [empresa, setEmpresa] = useState('todas');
  const [local, setLocal] = useState<string | null>(null);
  const [selDisp, setSelDisp] = useState<string | null>(null);
  const [selAlerta, setSelAlerta] = useState<string | null>(null);
  const [configurando, setConfigurando] = useState(inicio.configurar && currentRole === 'ti_admin');
  const [configAlterada, setConfigAlterada] = useState(false);
  const [criando, setCriando] = useState<DispositivoMonitor | null>(null);
  const [silenciando, setSilenciando] = useState<{ alvo: string; f: (ate: Date, motivo: string) => Promise<unknown> } | null>(null);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [trocando, setTrocando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [menuLista, setMenuLista] = useState(false);
  const admin = currentRole === 'ti_admin';

  const empresaAtual = painel?.empresaAtual;
  const empresas = useMemo(() => painel?.empresas ?? [], [painel]);
  const variasEmpresas = empresas.length > 1;
  const nomeEmpresa = (id?: string) => empresas.find((e) => e.id === id)?.nome || 'outra empresa';
  const daAtiva = (x: { empresaId?: string }) => !x.empresaId || !empresaAtual || x.empresaId === empresaAtual;
  const nomeLocal = (id?: string) => locais.find((l) => l.id === id)?.nome;

  // Visível: empresa escolhida no filtro (Todas = a conta inteira, só na principal)
  const naEmpresa = <T extends { empresaId?: string }>(l: T[]) => (empresa === 'todas' ? l : l.filter((x) => (x.empresaId || empresaAtual) === empresa));
  const todosDispositivos = useMemo(() => (painel ? naEmpresa(painel.dispositivos) : []), [painel, empresa]); // eslint-disable-line react-hooks/exhaustive-deps
  // Contadores e lista padrão: só máquinas ativas; arquivado só aparece no filtro "Arquivados"
  const dispositivos = useMemo(() => dispositivosAtivos(todosDispositivos), [todosDispositivos]);
  const arquivados = useMemo(() => dispositivosArquivados(todosDispositivos), [todosDispositivos]);
  const alertas = useMemo(() => (painel ? alertasVisiveis(naEmpresa(painel.alertas), painel.dispositivos) : []), [painel, empresa]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!painel) {
    return erro ? <p className="erro cartao p-4">{erro}</p> : <div className="cartao p-6 texto-aux">Carregando o monitoramento…</div>;
  }

  // Dados da ficha: do banco (vale para outra empresa) ou, na empresa ativa, do que já está carregado
  const info = (d: DispositivoMonitor) => {
    const ativo = daAtiva(d) ? assets.find((a) => a.id === d.ativoId) : undefined;
    return {
      ativo,
      tag: d.ativoTag || ativo?.tag,
      nomeAtivo: d.ativoNome || ativo?.nome,
      pessoa: d.pessoa || employees.find((e) => e.id === ativo?.custodianteId)?.nome,
      setor: d.setor || departments.find((x) => x.id === ativo?.setorId)?.nome,
      local: d.localNome || nomeLocal(ativo?.localId) || ativo?.localizacaoFisica,
    };
  };
  const silencioDe = (d?: DispositivoMonitor, a?: AlertaMonitor) =>
    painel.silencios.find((s) => (d && s.dispositivoId === d.id) || (a?.dispositivoId && s.dispositivoId === a.dispositivoId) || (a?.localId && s.localId === a.localId));
  const alertasDe = (d: DispositivoMonitor) => ordenarAlertas(alertas.filter((a) => a.dispositivoId === d.id && a.status !== 'fechado' && a.tipo !== 'sem_ficha'));
  const config = painel.config;
  const n = numerosMonitoramento({ dispositivos, alertas, config });

  const executar = async (id: string, f: () => Promise<unknown>) => {
    setOcupado(id);
    try {
      await f();
    } catch (e) {
      await avisar({ titulo: 'Não foi possível', mensagem: mensagemDeErro(e) });
    } finally {
      setOcupado(null);
    }
  };
  const abrirNaEmpresa = (empresaId?: string) => {
    if (!empresaId) return;
    if (demo) return void avisar({ titulo: 'Demonstração', mensagem: `Com o banco ligado, isto troca para ${nomeEmpresa(empresaId)} e abre o Monitoramento de lá.` });
    void trocarEmpresa(empresaId);
  };
  const outraEmpresa = (empresaId?: string) => (
    <button type="button" onClick={() => abrirNaEmpresa(empresaId)} className="btn btn-sm btn-secundario">
      <Building2 /> Abrir em {nomeEmpresa(empresaId)}
    </button>
  );
  const arquivarRegistro = async (d: DispositivoMonitor, arquivarRegistro: boolean) => {
    const ok = await confirmar({
      titulo: arquivarRegistro ? 'Arquivar este registro?' : 'Desarquivar este registro?',
      mensagem: arquivarRegistro
        ? `${d.nome} é um registro sem ficha (órfão, ex.: agente reinstalado). Ele sai da lista, dos contadores e dos alertas; o histórico fica guardado e dá para desarquivar no filtro "Arquivados". Se a máquina voltar a responder, o registro volta sozinho.`
        : `${d.nome} volta para a lista, os contadores e os alertas do monitoramento.`,
      confirmar: arquivarRegistro ? 'Arquivar' : 'Desarquivar',
    });
    if (ok) void executar(d.id, () => arquivar(d.id, arquivarRegistro));
  };
  const meshDe = (d: DispositivoMonitor) => empresas.find((e) => e.id === d.empresaId)?.meshUrl || config.meshUrl;
  const remoto = (d: DispositivoMonitor, modo: ModoRemoto) => {
    const url = linkMesh(meshDe(d), d.nodeId, modo, window.location.href, dadosMeshDe(d, { pessoa: info(d).pessoa, setor: info(d).setor, local: info(d).local }));
    if (!url) return void avisar({ titulo: 'MeshCentral sem endereço', mensagem: 'O administrador informa o endereço em Monitoramento › Configurar.' });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // --- Máquinas ------------------------------------------------------------------------------------
  const termo = busca.trim().toLowerCase();
  const maquinas = ordenarMaquinas(
    (filtro === 'arquivados' ? arquivados : dispositivos).filter((d) => {
      const i = info(d);
      if (local !== null && (i.local || 'Sem local') !== local) return false;
      if (filtro === 'online' && !d.online) return false;
      if (filtro === 'offline' && d.online !== false) return false;
      if (filtro === 'semficha' && d.ativoId) return false;
      if (filtro === 'silenciados' && !silencioDe(d)) return false;
      if (filtro === 'semcontato' && !semContatoHa(d, config.semContatoDias)) return false;
      if (filtro === 'sembitlocker' && !semBitlocker(d)) return false;
      if (filtro === 'atualizacao' && !atualizacaoAtrasada(d, config.windowsDias)) return false;
      if (filtro === 'bateria' && !bateriaFraca(d, config.bateriaMinPct)) return false;
      if (!termo) return true;
      return [d.nome, d.hostname, d.ip, d.so, i.tag, i.nomeAtivo, i.pessoa, i.setor, i.local, d.serie, d.usuarioAtual, d.usuarioColaborador, nomeEmpresa(d.empresaId)]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(termo));
    })
  );
  const contagem = (f: Filtro) =>
    f === 'arquivados' ? arquivados.length : f === 'todos' ? dispositivos.length : f === 'online' ? n.online : f === 'offline' ? dispositivos.filter((d) => d.online === false).length : f === 'semficha' ? n.semFicha : f === 'sembitlocker' ? dispositivos.filter(semBitlocker).length : f === 'atualizacao' ? dispositivos.filter((d) => atualizacaoAtrasada(d, config.windowsDias)).length : f === 'bateria' ? dispositivos.filter((d) => bateriaFraca(d, config.bateriaMinPct)).length : dispositivos.filter((d) => silencioDe(d)).length;
  const disp = painel.dispositivos.find((d) => d.id === selDisp) || null;

  // Exportar a lista com os filtros que estão na tela (Excel e CSV) ou como relatório (PDF)
  const infoExportar = (d: DispositivoMonitor): InfoMaquina => {
    const i = info(d);
    return { empresa: nomeEmpresa(d.empresaId), tag: i.tag, nomeAtivo: i.nomeAtivo, pessoa: i.pessoa, setor: i.setor, local: i.local };
  };
  const exportarLista = (formato: 'pdf' | 'excel' | 'csv') => {
    setMenuLista(false);
    const tabela = tabelaLista(maquinas, infoExportar, config, variasEmpresas);
    const nome = nomeArquivo('maquinas');
    if (formato === 'excel') return baixarExcel(`${nome}.xls`, paraExcelAbas([tabela]));
    if (formato === 'csv') return baixarCsv(`${nome}.csv`, paraCsv(tabela.cabecalho, celulasCsv(tabela.linhas) as (string | number | undefined)[][]));
    const filtros = [
      filtro !== 'todos' && (FILTROS.find(([f]) => f === filtro)?.[1] || (filtro === 'semcontato' ? `Sem contato +${config.semContatoDias} dias` : '')),
      local !== null && `Local: ${local}`,
      empresa !== 'todas' && `Empresa: ${nomeEmpresa(empresa)}`,
      termo && `Busca: ${busca.trim()}`,
    ]
      .filter(Boolean)
      .join(' · ');
    if (!imprimirHtml(htmlRelatorioLista(resumoLista(maquinas, config), tabela, 'Máquinas monitoradas', filtros)))
      void avisar({ titulo: 'Janela bloqueada', mensagem: 'Permita janelas deste site para gerar o PDF.' });
  };

  const candidatos = assets
    .filter((a) => !dispositivosAtivos(painel.dispositivos).some((d) => d.ativoId === a.id) && a.status !== 'descartado' && ['hardware', 'rede', 'impressao', 'audiovisual'].includes(a.categoria))
    .sort((a, b) => a.tag.localeCompare(b.tag));

  // Corrigir ligação errada (ti_admin): trocar de equipamento, desvincular ou passar a ficha da máquina gêmea
  const soAdminDecide = <p className="texto-aux">Só o administrador da T.I. decide qual máquina fica com a ficha</p>;
  const escolherEquipamento = (d: DispositivoMonitor, rotulo: string) => candidatos.length === 0 ? (
    <span className="texto-aux">Nenhum equipamento livre: cadastre em Inventário ou desvincule a outra máquina</span>
  ) : (
    <select value={escolha[d.id] || ''} onChange={(e) => setEscolha({ ...escolha, [d.id]: e.target.value })} className="campo campo-sm w-auto min-w-0 max-w-[14rem]" aria-label={`${rotulo} para ${d.nome}`}>
      <option value="">{rotulo}…</option>
      {candidatos.map((a) => (
        <option key={a.id} value={a.id}>
          {a.tag} · {a.nome}
        </option>
      ))}
    </select>
  );
  const trocarFicha = async (d: DispositivoMonitor) => {
    const novo = candidatos.find((a) => a.id === escolha[d.id]);
    if (!novo) return;
    const ok = await confirmar({
      titulo: 'Trocar o equipamento?',
      mensagem: `${d.nome} sai de ${info(d).tag || 'sua ficha atual'} e passa para ${novo.tag} · ${novo.nome}. Os alertas e os chamados abertos do monitoramento acompanham.`,
      confirmar: 'Trocar',
    });
    if (!ok) return;
    void executar(d.id, async () => {
      await vincular(d.id, novo.id);
      setTrocando(null);
      setEscolha((e) => ({ ...e, [d.id]: '' }));
    });
  };
  const desvincular = async (d: DispositivoMonitor) => {
    const ok = await confirmar({
      titulo: 'Desvincular a máquina?',
      mensagem: `${d.nome} fica sem ficha e ${info(d).tag || 'o equipamento'} volta a poder ser ligado a outra máquina. O Nexus não liga sozinho de novo.`,
      confirmar: 'Desvincular',
    });
    if (ok) void executar(d.id, () => vincular(d.id, null));
  };
  const receberFicha = async (a: AlertaMonitor, d: DispositivoMonitor) => {
    const ok = await confirmar({
      titulo: 'Passar a ficha para esta máquina?',
      mensagem: `${a.detalhe || ''} Confirmando, a ficha passa para ${d.nome} e a outra máquina fica sem ficha.`,
      confirmar: 'Passar a ficha',
    });
    if (ok) void executar(d.id, () => passarFicha(d.id));
  };

  const criarComDados = (d: DispositivoMonitor) => setCriando(d);
  const aoCriar = async (d: DispositivoMonitor, ativoId: string) => {
    try {
      await vincularFichaNova(d.id, ativoId);
    } catch (e) {
      await avisar({
        titulo: 'Equipamento cadastrado, sem vínculo',
        mensagem: `${mensagemDeErro(e)}. O vínculo é feito sozinho no próximo envio do conector (pelo nome da máquina).`,
      });
    }
    setSelectedAssetIdFor360(ativoId);
  };

  const linhaTempo = (lista: typeof painel.eventos) =>
    lista.length > 0 ? (
      <ol className="space-y-1 border-l border-slate-200 pl-3">
        {lista.slice(0, 10).map((e) => (
          <li key={e.id} className="text-sm">
            <span className="texto-aux mr-2">{new Date(e.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
            <span className={e.ignorado ? 'text-slate-500' : 'text-slate-800'}>
              {rotuloEvento(e.tipo)}
              {e.detalhe && <span className="texto-aux"> · {detalheEvento(e.detalhe)}</span>}
            </span>
          </li>
        ))}
      </ol>
    ) : (
      <p className="texto-aux">Sem eventos nos últimos 7 dias.</p>
    );

  // Lote 3 (4d): o detalhe abre na janela ficha padrão (1280), com as abas
  // inteiras; a lista atrás fica com a largura total. Fechar volta à lista.
  const janelaMaquina = (d: DispositivoMonitor) => {
    const i = info(d);
    const minha = daAtiva(d);
    const silencio = silencioDe(d);
    const dados = dadosDaMaquina(d);
    const abertos = alertasDe(d);
    const repetido = painel.alertas.find((a) => a.dispositivoId === d.id && a.tipo === 'nome_repetido' && a.status !== 'fechado');
    return (
      <Janela
        tamanho="ficha"
        icone={<Monitor className="ico" />}
        titulo={
          <span className="flex items-center gap-2">
            <Ponto online={d.online} /> <span className="truncate">{d.nome}</span>
          </span>
        }
        rotuloCaminho={d.nome}
        subtitulo={[i.tag && `${i.tag} · ${i.nomeAtivo}`, variasEmpresas && nomeEmpresa(d.empresaId), i.pessoa, i.local, ROTULO_VIGILANCIA[d.vigilancia]].filter(Boolean).join(' · ') || undefined}
        onFechar={() => setSelDisp(null)}
      >
        {/* Situação e ações da máquina */}
        <div className="space-y-2">
          <p className="texto-aux">{[d.fabricante, d.modelo, d.serie && `série ${d.serie}`, d.so].filter(Boolean).join(' · ')}</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`selo ${d.online ? 'selo-ok' : d.online === false ? 'selo-problema' : 'selo-neutro'}`}>
              {d.online ? 'Online' : d.online === false ? 'Offline' : 'Sem leitura'}
            </span>
            <span className="texto-aux">
              {d.online ? `atualizado ${tempoRelativo(d.ultimoContato)}` : d.online === false ? `desde ${tempoRelativo(d.offlineDesde || d.ultimoContato)}` : ''}
            </span>
            {silencio && <span className="selo selo-neutro">Silenciado até {new Date(silencio.ate).toLocaleDateString('pt-BR')}</span>}
            {dispositivoArquivado(d) && (
              <span className="selo selo-neutro">Arquivado em {new Date(d.arquivadoEm!).toLocaleDateString('pt-BR')}</span>
            )}
            {minha && !dispositivoArquivado(d) && (
              <span className="ml-auto">
                {silencio ? (
                  <button type="button" disabled={ocupado === d.id} onClick={() => executar(d.id, () => removerSilencio(silencio.id))} className="btn btn-sm btn-discreto">
                    Reativar alertas
                  </button>
                ) : (
                  <button type="button" onClick={() => setSilenciando({ alvo: d.nome, f: (ate, m) => silenciar({ dispositivoId: d.id }, ate, m) })} className="btn btn-sm btn-discreto">
                    <BellOff /> Silenciar
                  </button>
                )}
              </span>
            )}
          </div>
          {abertos.map((a) => (
            <p key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className={`selo ${SELO_GRAVIDADE[a.gravidade]}`}>{ROTULO_GRAVIDADE[a.gravidade]}</span>
              <button type="button" className="link text-left" onClick={() => (setSelDisp(null), setAba('alertas'), setSelAlerta(a.id), setFiltroAlerta(a.status === 'silenciado' ? 'silenciados' : a.gravidade === 'info' ? 'informativos' : 'abertos'))}>
                {a.titulo}
              </button>
            </p>
          ))}
        </div>

        {/* Acesso pelo MeshCentral (só abre a tela de lá; vale para qualquer empresa da conta) */}
        <div className="grid max-w-lg grid-cols-3 gap-2">
          {(
            [
              ['desktop', <Monitor key="i" />, 'Acesso remoto'],
              ['terminal', <SquareTerminal key="i" />, 'Terminal'],
              ['arquivos', <FolderOpen key="i" />, 'Arquivos'],
            ] as const
          ).map(([modo, icone, rotulo]) => (
            <button key={modo} type="button" onClick={() => remoto(d, modo)} className="btn btn-secundario flex-col gap-1 py-2 text-xs">
              {icone}
              {rotulo}
            </button>
          ))}
        </div>

        {/* Dados da máquina em abas por assunto (Hardware, Segurança, Usuários, Programas, Atualizações, Bateria) */}
        <AbasMaquina
          d={d}
          info={{ empresa: variasEmpresas ? nomeEmpresa(d.empresaId) : undefined, tag: i.tag, nomeAtivo: i.nomeAtivo, pessoa: i.pessoa, setor: i.setor, local: i.local }}
          config={config}
          uso={
            usoAtual(d) ? (
              <div className="grid max-w-2xl grid-cols-2 gap-x-4 gap-y-3 text-sm">
                {usoAtual(d)?.ramPct != null && (
                  <div>
                    <p className="texto-aux mb-1 text-xs">Memória em uso</p>
                    <BarraUso pct={usoAtual(d)!.ramPct!} rotulo="Uso da memória" abre={config.memAbrePct} fecha={config.memFechaPct} />
                  </div>
                )}
                {usoAtual(d)?.cpuPct != null && (
                  <div>
                    <p className="texto-aux mb-1 text-xs">CPU em uso</p>
                    <BarraUso pct={usoAtual(d)!.cpuPct!} rotulo="Uso da CPU" abre={101} fecha={101} />
                  </div>
                )}
              </div>
            ) : undefined
          }
        />
        {/* Ficha: abrir, criar com os dados do agente ou vincular a uma existente */}
        <div className="space-y-2 border-t border-slate-100 pt-3">
          {!minha ? (
            outraEmpresa(d.empresaId)
          ) : dispositivoArquivado(d) ? (
            <button type="button" disabled={ocupado === d.id} onClick={() => void arquivarRegistro(d, false)} className="btn btn-sm btn-secundario">
              <ArchiveRestore /> Desarquivar registro
            </button>
          ) : d.ativoId ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setSelectedAssetIdFor360(d.ativoId!)} className="btn btn-sm btn-primario">
                <Monitor /> Abrir ficha completa
              </button>
              {admin &&
                (trocando === d.id ? (
                  <>
                    {escolherEquipamento(d, 'Novo equipamento')}
                    <button type="button" disabled={!escolha[d.id] || ocupado === d.id} onClick={() => void trocarFicha(d)} className="btn btn-sm btn-secundario">
                      <Link2 /> Trocar
                    </button>
                    <button type="button" onClick={() => setTrocando(null)} className="btn btn-sm btn-discreto">
                      Cancelar
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => setTrocando(d.id)} className="btn btn-sm btn-secundario">
                      <Link2 /> Trocar equipamento
                    </button>
                    <button type="button" disabled={ocupado === d.id} onClick={() => void desvincular(d)} className="btn btn-sm btn-discreto">
                      <Unlink /> Desvincular
                    </button>
                  </>
                ))}
            </div>
          ) : (
            <>
              <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                Sem ficha no Nexus
                <span className={`selo ${dados.completos ? 'selo-ok' : 'selo-atencao'}`} title={dados.faltam.length ? `Falta: ${dados.faltam.join(', ')}` : undefined}>
                  {dados.completos ? 'Dados completos' : 'Dados parciais'}
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {repetido ? (
                  admin ? (
                    <button type="button" disabled={ocupado === d.id} onClick={() => void receberFicha(repetido, d)} className="btn btn-sm btn-primario">
                      <Link2 /> Passar a ficha para esta máquina
                    </button>
                  ) : (
                    soAdminDecide
                  )
                ) : (
                  <button type="button" onClick={() => criarComDados(d)} className="btn btn-sm btn-primario">
                    <FilePlus2 /> Criar equipamento com esses dados
                  </button>
                )}
                <button type="button" disabled={ocupado === d.id} onClick={() => void arquivarRegistro(d, true)} className="btn btn-sm btn-secundario" title="Registro órfão (ex.: agente reinstalado): sai da lista, dos contadores e dos alertas; o histórico fica">
                  <Archive /> Arquivar registro
                </button>
                {admin && (
                  <>
                    <span className="texto-aux text-xs">ou</span>
                    {escolherEquipamento(d, 'Vincular a um existente')}
                    <button
                      type="button"
                      disabled={!escolha[d.id] || ocupado === d.id}
                      onClick={() => executar(d.id, () => vincular(d.id, escolha[d.id]))}
                      className="btn btn-sm btn-secundario"
                    >
                      <Link2 /> Vincular
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        <div className="border-t border-slate-100 pt-3">
          <p className="rotulo">Linha do tempo</p>
          {linhaTempo(painel.eventos.filter((e) => e.dispositivoId === d.id))}
        </div>
      </Janela>
    );
  };

  const abaMaquinas = (
    <div className="cartao min-w-0">
        <div className="barra-filtros flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar máquinas">
            {FILTROS.map(([f, r]) => (
              <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)} className={`btn btn-sm ${filtro === f ? 'btn-primario' : 'btn-secundario'}`}>
                {r} <span className="num opacity-75">{contagem(f)}</span>
              </button>
            ))}
            {arquivados.length > 0 && (
              <button type="button" aria-pressed={filtro === 'arquivados'} onClick={() => setFiltro(filtro === 'arquivados' ? 'todos' : 'arquivados')} className={`btn btn-sm ${filtro === 'arquivados' ? 'btn-primario' : 'btn-secundario'}`}>
                Arquivados <span className="num opacity-75">{arquivados.length}</span>
              </button>
            )}
            {filtro === 'semcontato' && (
              <button type="button" aria-pressed onClick={() => setFiltro('todos')} className="btn btn-sm btn-primario">
                Sem contato +{config.semContatoDias} dias <X />
              </button>
            )}
            {local !== null && (
              <button type="button" aria-pressed onClick={() => setLocal(null)} className="btn btn-sm btn-primario">
                {local} <X />
              </button>
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="relative">
              <button type="button" disabled={maquinas.length === 0} onClick={() => setMenuLista(!menuLista)} aria-expanded={menuLista} className="btn btn-sm btn-secundario">
                <Download /> Exportar
              </button>
              {menuLista && (
                <div className="absolute right-0 z-10 mt-1 w-44 rounded-lg border bg-white p-1 shadow-lg" style={{ borderColor: 'var(--cor-borda)' }}>
                  <button type="button" onClick={() => exportarLista('pdf')} className="btn btn-sm btn-discreto w-full justify-start">
                    <FileText /> PDF (relatório)
                  </button>
                  <button type="button" onClick={() => exportarLista('excel')} className="btn btn-sm btn-discreto w-full justify-start">
                    <FileSpreadsheet /> Excel
                  </button>
                  <button type="button" onClick={() => exportarLista('csv')} className="btn btn-sm btn-discreto w-full justify-start">
                    <Download /> CSV
                  </button>
                </div>
              )}
            </div>
            <Busca valor={busca} onMudar={setBusca} placeholder="Buscar máquina, pessoa, IP, série…" id="busca-maquinas" />
          </div>
        </div>
        {maquinas.length === 0 ? (
          <Vazio titulo="Nenhuma máquina com esses filtros" acao={<button type="button" className="btn btn-sm btn-secundario" onClick={() => (setFiltro('todos'), setBusca(''), setLocal(null))}>Limpar filtros</button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="texto-aux border-b border-slate-100 text-left">
                  <th className="px-3 py-2 font-medium">Máquina</th>
                  {variasEmpresas && <th className="px-3 py-2 font-medium">Empresa</th>}
                  <th className="px-3 py-2 font-medium">Local</th>
                  <th className="px-3 py-2 font-medium">Pessoa / setor</th>
                  <th className="px-3 py-2 font-medium">Sistema</th>
                  <th className="px-3 py-2 font-medium">Usuário</th>
                  <th className="px-3 py-2 font-medium">BitLocker</th>
                  <th className="px-3 py-2 font-medium">Atualizações</th>
                  <th className="px-3 py-2 font-medium">Bateria</th>
                  <th className="px-3 py-2 font-medium">Último contato</th>
                  <th className="px-3 py-2 font-medium">Situação</th>
                  <th className="px-3 py-2 font-medium"><span className="sr-only">Abrir</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {maquinas.map((d) => {
                  const i = info(d);
                  const al = alertasDe(d)[0];
                  const dados = !d.ativoId ? dadosDaMaquina(d) : null;
                  return (
                    <tr key={d.id} onClick={() => setSelDisp(d.id)} className={`cursor-pointer hover:bg-slate-50 ${selDisp === d.id ? 'bg-blue-50' : ''}`}>
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-2">
                          <Ponto online={d.online} />
                          <button type="button" className="link text-left font-medium" title="Abrir a ficha da máquina" onClick={(e) => (e.stopPropagation(), setSelDisp(d.id))}>
                            {d.nome}
                          </button>
                        </span>
                        {i.tag && <span className="texto-aux block pl-[1.125rem]">{i.tag} · {i.nomeAtivo}</span>}
                      </td>
                      {variasEmpresas && <td className="px-3 py-2">{nomeEmpresa(d.empresaId)}</td>}
                      <td className="px-3 py-2">{i.local || '—'}</td>
                      <td className="px-3 py-2">{[i.pessoa, i.setor].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="px-3 py-2" title={d.so || undefined}>
                        {soCurto(d.so) || '—'}
                        {usoAtual(d) && (
                          <span className="texto-aux block text-xs" title="Uso atual lido pelo agente">
                            {[usoAtual(d)?.ramPct != null && `RAM ${Math.round(usoAtual(d)!.ramPct!)}%`, usoAtual(d)?.cpuPct != null && `CPU ${Math.round(usoAtual(d)!.cpuPct!)}%`].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {d.usuarioAtual ? (
                          <>
                            <span className="block font-medium text-slate-900" title={d.usuarioAtual}>{usuarioCurto(d.usuarioAtual)}</span>
                            <span className="flex flex-wrap gap-1">
                              {d.usuarioTipo && <span className="selo selo-neutro">{ROTULO_TIPO_CONTA[d.usuarioTipo]}</span>}
                              {d.usuarioVinculo && <span className={`selo ${SELO_VINCULO[d.usuarioVinculo]}`} title={d.usuarioColaborador}>{ROTULO_VINCULO[d.usuarioVinculo]}</span>}
                            </span>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2">{d.bitlockerEstado ? <span className={`selo ${SELO_BITLOCKER[d.bitlockerEstado]}`}>{ROTULO_BITLOCKER[d.bitlockerEstado]}</span> : '—'}</td>
                      <td className="px-3 py-2">
                        {resumoAtualizacoes(d, config.windowsDias).texto ? (
                          <span className={resumoAtualizacoes(d, config.windowsDias).atrasada ? 'font-medium text-amber-700' : ''}>{resumoAtualizacoes(d, config.windowsDias).texto}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {d.bateriaSaudePct != null ? (
                          <span className={`selo ${bateriaFraca(d, config.bateriaMinPct) ? 'selo-atencao' : 'selo-ok'}`} title="Saúde da bateria">{Math.round(d.bateriaSaudePct)}%</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{d.online ? 'agora' : tempoRelativo(d.ultimoContato)}</td>
                      <td className="px-3 py-2">
                        <span className="flex flex-wrap gap-1">
                          {al && <span className={`selo ${SELO_GRAVIDADE[al.gravidade]}`} title={al.titulo}>{al.status === 'silenciado' ? 'Silenciado' : ROTULO_GRAVIDADE[al.gravidade]}</span>}
                          {dados && (
                            <span className={`selo ${dados.completos ? 'selo-ok' : 'selo-atencao'}`} title={dados.faltam.length ? `Falta: ${dados.faltam.join(', ')}` : undefined}>
                              Sem ficha · {dados.completos ? 'dados completos' : 'parciais'}
                            </span>
                          )}
                          {!al && !dados && d.responsavelAusente && d.online === false && <span className="selo selo-neutro">Responsável ausente</span>}
                          {!al && !dados && !(d.responsavelAusente && d.online === false) && <span className="texto-aux">OK</span>}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" className="btn btn-sm btn-secundario whitespace-nowrap" onClick={(e) => (e.stopPropagation(), setSelDisp(d.id))}>
                          Abrir ficha
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );

  // --- Alertas -------------------------------------------------------------------------------------
  const listaAlertas = ordenarAlertas(
    alertas.filter((a) =>
      filtroAlerta === 'abertos' ? a.status === 'aberto' && a.gravidade !== 'info' : filtroAlerta === 'silenciados' ? a.status === 'silenciado' : a.status === 'aberto' && a.gravidade === 'info'
    )
  );
  const alerta = listaAlertas.find((a) => a.id === selAlerta) || listaAlertas[0];
  const dispDe = (a: AlertaMonitor) => painel.dispositivos.find((d) => d.id === a.dispositivoId);
  const qtdAlertas = (f: FiltroAlerta) =>
    alertas.filter((a) => (f === 'abertos' ? a.status === 'aberto' && a.gravidade !== 'info' : f === 'silenciados' ? a.status === 'silenciado' : a.status === 'aberto' && a.gravidade === 'info')).length;

  const detalheAlerta = (a: AlertaMonitor) => {
    const d = dispDe(a);
    const minha = daAtiva(a);
    const silencio = silencioDe(undefined, a);
    const i = d ? info(d) : null;
    const eventos = painel.eventos.filter((e) => (a.dispositivoId && e.dispositivoId === a.dispositivoId) || (a.localId && e.localId === a.localId));
    return (
      <aside className="cartao space-y-3 p-4" aria-label={`Detalhe do alerta ${a.titulo}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="font-semibold text-slate-900">{a.titulo}</h3>
          <span className={`selo ${SELO_GRAVIDADE[a.gravidade]}`}>{ROTULO_GRAVIDADE[a.gravidade]}</span>
        </div>
        <p className="texto-aux">
          {[a.detalhe, i?.local || a.localNome, variasEmpresas && nomeEmpresa(a.empresaId), `aberto ${tempoRelativo(a.abertoEm)}`, a.ocorrencias > 1 && `${a.ocorrencias} ocorrências`]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {!minha ? (
            outraEmpresa(a.empresaId)
          ) : (
            <>
              {a.chamadoId ? (
                <button type="button" onClick={() => setSelectedTicketIdForDetail(a.chamadoId!)} className="btn btn-sm btn-primario">
                  <IconeChamado /> Abrir chamado
                </button>
              ) : (
                a.gravidade !== 'info' && (
                  <button
                    type="button"
                    disabled={ocupado === a.id}
                    onClick={() =>
                      executar(a.id, async () => {
                        const id = await virarChamado(a);
                        if (id) setSelectedTicketIdForDetail(id);
                      })
                    }
                    className="btn btn-sm btn-primario"
                  >
                    <IconeChamado /> Virar chamado
                  </button>
                )
              )}
              {a.tipo !== 'sem_ficha' &&
                (silencio ? (
                  <button type="button" disabled={ocupado === a.id} onClick={() => executar(a.id, () => removerSilencio(silencio.id))} className="btn btn-sm btn-secundario">
                    Reativar
                  </button>
                ) : (
                  <button type="button" onClick={() => setSilenciando({ alvo: a.titulo, f: (ate, m) => silenciar({ alertaId: a.id }, ate, m) })} className="btn btn-sm btn-secundario">
                    <BellOff /> Silenciar
                  </button>
                ))}
              <button
                type="button"
                disabled={ocupado === a.id}
                onClick={async () => {
                  if (await confirmar({ titulo: 'Fechar o alerta?', mensagem: 'Se o problema continuar, ele só volta numa próxima ocorrência.', confirmar: 'Fechar' }))
                    void executar(a.id, () => fecharAlerta(a.id));
                }}
                className="btn btn-sm btn-secundario"
              >
                <X /> Fechar
              </button>
              {d?.ativoId ? (
                <button type="button" onClick={() => setSelectedAssetIdFor360(d.ativoId!)} className="btn btn-sm btn-primario">
                  <Monitor /> Abrir ficha completa
                </button>
              ) : (
                d && (
                  <>
                    {/* Nome repetido: criar outra ficha duplicaria o equipamento; o caminho é passar a que existe */}
                    {a.tipo === 'nome_repetido' ? (
                      admin ? (
                        <button type="button" disabled={ocupado === d.id} onClick={() => void receberFicha(a, d)} className="btn btn-sm btn-primario">
                          <Link2 /> Passar a ficha para esta máquina
                        </button>
                      ) : (
                        soAdminDecide
                      )
                    ) : (
                      <button type="button" onClick={() => criarComDados(d)} className={`btn btn-sm ${dadosDaMaquina(d).completos ? 'btn-primario' : 'btn-secundario'}`}>
                        <FilePlus2 /> Criar equipamento
                      </button>
                    )}
                    {podeArquivar(d) && (
                      <button type="button" disabled={ocupado === d.id} onClick={() => void arquivarRegistro(d, true)} className="btn btn-sm btn-secundario" title="Registro órfão: sai da lista, dos contadores e dos alertas; o histórico fica">
                        <Archive /> Arquivar registro
                      </button>
                    )}
                  </>
                )
              )}
            </>
          )}
          {d && (
            <button type="button" onClick={() => (setAba('maquinas'), setSelDisp(d.id))} className="btn btn-sm btn-discreto">
              Ver máquina
            </button>
          )}
        </div>
        <div>
          <p className="rotulo">Linha do tempo</p>
          {linhaTempo(eventos)}
        </div>
      </aside>
    );
  };

  const abaAlertas = (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar alertas">
        {(
          [
            ['abertos', 'Abertos'],
            ['silenciados', 'Silenciados'],
            ['informativos', 'Informativos'],
          ] as [FiltroAlerta, string][]
        ).map(([f, r]) => (
          <button key={f} type="button" aria-pressed={filtroAlerta === f} onClick={() => (setFiltroAlerta(f), setSelAlerta(null))} className={`btn btn-sm ${filtroAlerta === f ? 'btn-primario' : 'btn-secundario'}`}>
            {r} <span className="num opacity-75">{qtdAlertas(f)}</span>
          </button>
        ))}
      </div>
      {listaAlertas.length === 0 ? (
        <div className="cartao">
          <Vazio titulo={filtroAlerta === 'abertos' ? 'Nenhum alerta aberto' : 'Nada aqui'} icone={<MonitorCheck className="ico-lg" />}>
            {filtroAlerta === 'abertos' ? 'Tudo em ordem. Reinícios e quedas curtas ficam só na linha do tempo.' : undefined}
          </Vazio>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] [&>*]:min-w-0">
          <ul className="cartao divide-y divide-slate-100" aria-label="Alertas">
            {listaAlertas.map((a) => {
              const d = dispDe(a);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setSelAlerta(a.id)}
                    aria-current={alerta?.id === a.id}
                    className={`block w-full px-4 py-3 text-left hover:bg-slate-50 ${alerta?.id === a.id ? 'bg-blue-50' : ''}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-semibold text-slate-900">{d?.nome || a.localNome || a.titulo}</span>
                      <span className={`selo ${SELO_GRAVIDADE[a.gravidade]}`}>{ROTULO_GRAVIDADE[a.gravidade]}</span>
                    </span>
                    <span className="texto-aux block truncate">
                      {[a.detalhe || a.titulo, variasEmpresas && nomeEmpresa(a.empresaId), tempoRelativo(a.abertoEm)].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {alerta && detalheAlerta(alerta)}
        </div>
      )}
    </div>
  );

  // --- Por local -----------------------------------------------------------------------------------
  const locaisTabela = porLocal({ dispositivos: dispositivos.map((d) => ({ ...d, localNome: info(d).local })), alertas });
  const abaLocais = (
    <div className="cartao overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="texto-aux border-b border-slate-100 text-left">
            <th className="px-3 py-2 font-medium">Local</th>
            {variasEmpresas && <th className="px-3 py-2 font-medium">Empresa</th>}
            <th className="px-3 py-2 font-medium">Online</th>
            <th className="px-3 py-2 font-medium">Offline</th>
            <th className="px-3 py-2 font-medium">Situação</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {locaisTabela.map((l) => (
            <tr key={`${l.empresaId}|${l.nome}`} className="cursor-pointer hover:bg-slate-50" onClick={() => (setLocal(l.nome), setFiltro('todos'), setAba('maquinas'))}>
              <td className="px-3 py-2">
                <button type="button" className="link text-left" onClick={(e) => (e.stopPropagation(), setLocal(l.nome), setFiltro('todos'), setAba('maquinas'))}>
                  {l.nome}
                </button>
              </td>
              {variasEmpresas && <td className="px-3 py-2">{nomeEmpresa(l.empresaId)}</td>}
              <td className="num px-3 py-2">{l.online}</td>
              <td className="num px-3 py-2">{l.offline}</td>
              <td className="px-3 py-2">
                <span className={`selo ${l.queda ? 'selo-atencao' : l.offline && !l.online ? 'selo-neutro' : 'selo-ok'}`}>{l.queda ? 'Queda geral' : l.offline && !l.online ? 'Tudo offline' : 'Normal'}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const semMaquinas = painel.dispositivos.length === 0; // arquivado também é máquina conhecida: a tela abre no filtro Arquivados
  /** Botão "Baixar agente": com link abre o instalador; sem link, o administrador vai para a configuração */
  const baixarAgente = (estilo: 'btn-primario' | 'btn-secundario') =>
    config.agenteLink ? (
      <a href={config.agenteLink} target="_blank" rel="noreferrer noopener" className={`btn btn-sm ${estilo}`}>
        <Download /> Baixar agente
      </a>
    ) : admin ? (
      <button type="button" className={`btn btn-sm ${estilo}`} onClick={() => setConfigurando(true)} title="Informe o link de instalação em Configurar">
        <Download /> Baixar agente
      </button>
    ) : null;
  const temConector = config.temChave || empresas.some((e) => e.temChave);

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Monitoramento"
        subtitulo={
          config.ultimoRecebimento
            ? `Conector enviou ${tempoRelativo(config.ultimoRecebimento)}${painel.principal && variasEmpresas ? ` · ${empresas.length} empresas da conta` : ''}`
            : temConector
              ? 'Aguardando o primeiro envio do conector'
              : 'Conector ainda não ligado'
        }
        acoes={
          <>
            {variasEmpresas && (
              <select value={empresa} onChange={(e) => (setEmpresa(e.target.value), setSelDisp(null), setSelAlerta(null))} className="campo campo-sm w-auto" aria-label="Filtrar por empresa">
                <option value="todas">Todas as empresas</option>
                {empresas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            )}
            {baixarAgente('btn-secundario')}
            {config.meshUrl && (
              <a href={config.meshUrl} target="_blank" rel="noreferrer noopener" className="btn btn-sm btn-secundario">
                <ExternalLink /> MeshCentral
              </a>
            )}
            {admin && (
              <button type="button" onClick={() => setConfigurando(true)} className="btn btn-sm btn-discreto" aria-label="Configurar o monitoramento" title="Configurar">
                <Settings />
              </button>
            )}
          </>
        }
        abas={
          !semMaquinas && (
            <Abas
              rotulo="Monitoramento"
              ativa={aba}
              onMudar={setAba}
              itens={[
                { id: 'maquinas', rotulo: 'Máquinas', contador: dispositivos.length },
                { id: 'alertas', rotulo: 'Alertas', contador: n.abertos },
                { id: 'locais', rotulo: 'Por local' },
              ]}
            />
          )
        }
      />

      {semMaquinas ? (
        <div className="cartao">
          <Vazio
            titulo={temConector ? 'Nenhuma máquina enviada ainda' : 'Monitoramento não ligado'}
            icone={<PlugZap className="ico-lg" />}
            acao={
              <span className="flex flex-wrap justify-center gap-2">
                {baixarAgente('btn-primario')}
                {admin && (
                  <button type="button" className="btn btn-sm btn-secundario" onClick={() => setConfigurando(true)}>
                    <Settings /> Configurar
                  </button>
                )}
              </span>
            }
          >
            {temConector
              ? 'Instale o agente do MeshCentral nas máquinas: elas aparecem aqui sozinhas.'
              : admin
                ? 'Gere a chave do conector e ligue o conector ao lado do MeshCentral.'
                : 'O administrador da T.I. liga o conector em Monitoramento › Configurar.'}
          </Vazio>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Numero
              rotulo="Online agora"
              valor={`${n.online}/${n.total}`}
              icone={<MonitorCheck />}
              ativo={aba === 'maquinas' && filtro === 'online'}
              onClick={() => (setAba('maquinas'), setFiltro(filtro === 'online' ? 'todos' : 'online'))}
            />
            <Numero
              rotulo="Alertas abertos"
              valor={n.abertos}
              sub={n.criticos ? `${n.criticos} crítico${n.criticos > 1 ? 's' : ''}` : 'nenhum crítico'}
              tom={n.criticos ? 'problema' : n.abertos ? 'atencao' : undefined}
              icone={<CircleAlert />}
              ativo={aba === 'alertas'}
              onClick={() => (setAba('alertas'), setFiltroAlerta('abertos'))}
            />
            <Numero
              rotulo={`Sem contato +${config.semContatoDias} dias`}
              valor={n.semContato}
              sub={n.semContatoIgnorados ? `${n.semContatoIgnorados} ignorado${n.semContatoIgnorados > 1 ? 's' : ''} (férias)` : undefined}
              icone={<UserX />}
              ativo={aba === 'maquinas' && filtro === 'semcontato'}
              onClick={() => (setAba('maquinas'), setFiltro(filtro === 'semcontato' ? 'todos' : 'semcontato'))}
            />
            <Numero
              rotulo="Sem ficha"
              valor={n.semFicha}
              sub={n.semFicha ? 'criar ou vincular' : undefined}
              tom={n.semFicha ? 'atencao' : undefined}
              icone={<Activity />}
              ativo={aba === 'maquinas' && filtro === 'semficha'}
              onClick={() => (setAba('maquinas'), setFiltro(filtro === 'semficha' ? 'todos' : 'semficha'))}
            />
          </div>
          {aba === 'maquinas' && abaMaquinas}
          {aba === 'alertas' && abaAlertas}
          {aba === 'locais' && abaLocais}
        </>
      )}

      {disp && janelaMaquina(disp)}
      {configurando && (
        <Janela tamanho="g" icone={<Settings className="ico" />} titulo="Configurar o monitoramento" subtitulo="Conector do MeshCentral e regras dos alertas" onFechar={() => void confirmarDescarte(configAlterada ? [PENDENCIA_MONITORAMENTO] : []).then((ok) => ok && setConfigurando(false))}>
          <MonitoramentoSettings onAlterado={setConfigAlterada} />
        </Janela>
      )}
      {criando && (
        <NewAssetModal
          inicial={equipamentoDoDispositivo(criando)}
          onClose={() => setCriando(null)}
          onCriado={(a) => {
            const d = criando;
            setCriando(null);
            void aoCriar(d, a.id);
          }}
        />
      )}
      {silenciando && <JanelaSilenciar alvo={silenciando.alvo} onSilenciar={silenciando.f} onFechar={() => setSilenciando(null)} />}
    </div>
  );
};
