import { avisar, confirmarMovimento } from '../ui/dialogo.tsx';
import { IconeDado } from '../ui/iconesDado.ts';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { formatCurrency, formatDate, formatChaveNFe } from '../../utils/formatters.ts';
import { CHAVE, CHAVE_CONSERVACAO, CHAVE_FIM_LOCACAO, CHAVE_LOCADORA, CHAVE_PATRIMONIO_ANTIGO, CHAVE_PROPRIEDADE, ROTULO_CHAVE, SISTEMAS_OPERACIONAIS, ehSmartphone, ehTablet, resumoEspecificacoes } from '../../utils/especificacoes.ts';
import { linkNotaDrive, numeroFiscal } from '../../utils/ativoFiscal.ts';
import { avisoSegundoAtivo, classeDoAtivo, exigeTermo, temProcessoAberto } from '../../utils/inventario.ts';
import { aplicarMascara } from '../../utils/mascaras.ts';
import { CampoSugestoes } from '../ui/Campos.tsx';
import { contratosQueCobrem, garantiaEfetiva, nomeContrato } from '../../utils/contratos.ts';
import {
  Plus,
  QrCode,
  FileText,
  Wrench,
  Pencil,
  ShieldCheck,
  Copy,
  Check,
  ArrowRightLeft,
  Lock,
  Archive,
  Package,
  ChevronRight,
  Building2,
  MapPin,
} from 'lucide-react';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { juntarSemRepetir, ondeFica, rotuloSituacao } from '../../utils/usoGeral.ts';
import { rotuloCategoria } from '../../utils/categoriasAtivo.ts';
import { iconeDoAtivo } from '../ui/iconeEquipamento.ts';
import { NewAssetModal } from './NewAssetModal.tsx';
import { AnexosAtivo } from './AnexosAtivo.tsx';
import { DepreciacaoAtivo } from './DepreciacaoAtivo.tsx';
import { BotaoContaDoAtivo } from '../financeiro/FaturasSecao.tsx';
import { LembreteGarantia } from './LembreteGarantia.tsx';
import { ManutencoesAtivo } from './ManutencoesAtivo.tsx';
import { FormManutencao } from './FormManutencao.tsx';
import { FormBaixa } from './FormBaixa.tsx';
import { BaixaPatrimonial } from './BaixaPatrimonial.tsx';
import { ROTULO_DESTINO_BAIXA, ROTULO_MOTIVO_BAIXA, baixaVigente, motivoSemBaixa, podeEnviarParaManutencao, statusAoMudarCustodia } from '../../utils/cicloVida.ts';
import { contarAtendimentoAberto, eventosDoAtivo, filtrarEventosDoAtivo, type FiltroHistoricoAtivo } from '../../utils/historicoAtivo.ts';
import { chamadosDoAtivo } from '../../utils/vinculos.ts';
import { ChamadosVinculados } from '../servicedesk/ChamadosVinculados.tsx';
import { ContratoPorId } from '../financeiro/FinanceiroViews.tsx';
import { Janela, Dado } from '../ui/Janela.tsx';
import { Abas, type ItemAba } from '../ui/Abas.tsx';
import { CartaoInfo, GradeInfo } from '../ui/CartaoInfo.tsx';
import type { AssetStatus } from '../../types/index.ts';
import { MonitoramentoAtivo } from '../monitoramento/MonitoramentoAtivo.tsx';
import { ArtigosVinculados } from '../materiais/ArtigosVinculados.tsx';

interface Asset360ModalProps {
  assetId: string;
  /** Fase 9: aberta pelo chamado já com "Enviar para manutenção" ligado a ele */
  manutencaoDoChamado?: string;
  /** Seção 28: abre a entrega já com esta pessoa escolhida (atalho da ficha da pessoa) */
  entregarPara?: string;
  onClose: () => void;
}

type AbaAtivo = 'resumo' | 'custodia' | 'atendimento' | 'documentos';

const SITUACAO: Record<AssetStatus, { rotulo: string; selo: string }> = {
  disponivel: { rotulo: 'Disponível em estoque', selo: 'selo-ok' },
  em_uso: { rotulo: 'Em uso', selo: 'selo-info' },
  manutencao: { rotulo: 'Em manutenção', selo: 'selo-atencao' },
  descartado: { rotulo: 'Baixado', selo: 'selo-neutro' },
};

/** Texto do botão some no celular (fica só o ícone, com o nome no title/aria-label) */
const Rotulo: React.FC<{ texto: string }> = ({ texto }) => <span className="hidden sm:inline">{texto}</span>;

export const Asset360Modal: React.FC<Asset360ModalProps> = ({ assetId, manutencaoDoChamado, entregarPara, onClose }) => {
  const {
    assets,
    employees,
    departments,
    tickets,
    setSelectedEmployeeIdFor360,
    setSelectedAssetForQrCode,
    setSelectedTermForPrint,
    terms,
    transferAssetCustody,
    updateAsset,
    currentUser,
    currentRole,
    contratos,
    fornecedores,
    settings,
    setSelectedTicketIdForDetail,
  } = useApp();

  const [aba, setAba] = useState<AbaAtivo>(manutencaoDoChamado ? 'atendimento' : entregarPara ? 'custodia' : 'resumo');
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedBitlocker, setCopiedBitlocker] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(Boolean(entregarPara));
  const [selectedNewUser, setSelectedNewUser] = useState<string>(entregarPara || '');
  const [motivoDevolucao, setMotivoDevolucao] = useState('');
  const [isEditingSecurity, setIsEditingSecurity] = useState(false);
  const [editando, setEditando] = useState(false);
  const [duplicando, setDuplicando] = useState(false);
  const [enviandoManutencao, setEnviandoManutencao] = useState(Boolean(manutencaoDoChamado));
  const [dandoBaixa, setDandoBaixa] = useState(false);
  const [contratoAberto, setContratoAberto] = useState<string | null>(null);
  const [tempSO, setTempSO] = useState('');
  const [tempBitlocker, setTempBitlocker] = useState('');
  const [filtroHistorico, setFiltroHistorico] = useState<FiltroHistoricoAtivo>('tudo');

  const { unidades, linhas } = useRecursos();
  const asset = assets.find((a) => a.id === assetId);

  if (!asset) return null;

  const currentCustodian = employees.find((e) => e.id === asset.custodianteId);
  const department = departments.find((d) => d.id === asset.setorId);
  // Fase 8: a garantia considera os contratos de suporte/garantia estendida que cobrem o ativo
  const warranty = garantiaEfetiva(asset, contratos);
  const contratosCobertura = contratosQueCobrem(asset.id, contratos);
  const nomeFornecedor = fornecedores.find((f) => f.id === asset.fornecedorId)?.nome || asset.fiscal?.fornecedor;
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const descartado = asset.status === 'descartado';
  // 07/12: no uso geral, "em uso" é "em operação" e "disponível" é "guardado"
  const situacao = asset.usoGeral ? { ...SITUACAO[asset.status], rotulo: rotuloSituacao(asset) } : SITUACAO[asset.status];
  const usoGeral = Boolean(asset.usoGeral);
  const localCompleto = ondeFica(asset, unidades);
  const baixa = baixaVigente(asset);
  const chamados = chamadosDoAtivo(tickets, asset.id);
  const termoPendente = terms.find(
    (t) => t.ativoIds?.includes(asset.id) && t.statusAssinatura !== 'assinado' && !t.canceladoEm && (!t.formaAssinatura || t.formaAssinatura === 'pendente')
  );
  const handleCopyKey = () => {
    if (asset.fiscal?.chaveAcesso44) {
      navigator.clipboard.writeText(asset.fiscal.chaveAcesso44);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    }
  };

  const handleCopyBitlocker = () => {
    if (asset.bitlockerKey) {
      navigator.clipboard.writeText(asset.bitlockerKey);
      setCopiedBitlocker(true);
      setTimeout(() => setCopiedBitlocker(false), 2000);
    }
  };

  const handleSaveSecurity = () => {
    updateAsset(asset.id, {
      sistemaOperacional: tempSO.trim() || undefined,
      bitlockerKey: tempBitlocker.trim() || undefined,
    });
    setIsEditingSecurity(false);
  };

  // AUDITORIA RBAC: colaborador comum não abre o cadastro de outros colaboradores
  const podeVerPessoa = (empId: string) => !(currentRole === 'colaborador' && empId !== currentUser?.id);

  const handleOpenCustodian = (empId: string) => {
    if (!podeVerPessoa(empId)) {
      void avisar('Acesso restrito: Colaboradores não têm permissão para acessar o cadastro de outros colaboradores.');
      return;
    }
    // Fase 9: abre por cima; fechar a ficha da pessoa volta para este equipamento
    setSelectedEmployeeIdFor360(empId);
  };

  const pessoa = (id: string, nome: string) =>
    podeVerPessoa(id) ? (
      <button type="button" onClick={() => handleOpenCustodian(id)} className="link text-left">
        {nome}
      </button>
    ) : (
      <span className="font-semibold text-slate-900">{nome}</span>
    );

  // Seção 9.1: quem está com o equipamento tem admissão/desligamento em andamento? (o certo é pelo checklist)
  const processoDoCustodiante = currentCustodian
    ? tickets.find((t) => temProcessoAberto(currentCustodian.id, [t]))
    : undefined;
  const textoProcesso =
    currentCustodian && processoDoCustodiante
      ? processoDoCustodiante.tipo === 'offboarding'
        ? `${currentCustodian.nome} tem desligamento em andamento: o certo é registrar a devolução no checklist do desligamento.`
        : `${currentCustodian.nome} tem admissão em andamento: o certo é registrar a entrega no checklist da admissão.`
      : '';

  // Seção 9.1/9.6: nada muda de mãos sem o resumo "de → para", o termo e o que falta fazer fora do Nexus
  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNewUser) return;
    const newId = selectedNewUser === 'estoque' ? null : selectedNewUser;
    const novo = newId ? employees.find((x) => x.id === newId) : undefined;
    const atual = currentCustodian;
    const motivo = motivoDevolucao.trim();
    if (atual && !motivo) return;
    const nomeNovo = novo?.nome || 'a pessoa escolhida';
    const classe = classeDoAtivo(asset);
    const aviso = newId ? avisoSegundoAtivo(asset, newId, assets) : null;
    const status = statusAoMudarCustodia(asset, newId);
    const envolvidos = [atual?.nome, newId ? nomeNovo : undefined].filter((x): x is string => Boolean(x));
    const termo = !exigeTermo(asset, settings.termoExige)
      ? 'Este item não exige termo.'
      : envolvidos.length > 1
        ? `Os termos de ${envolvidos[0]} e de ${envolvidos[1]} ficarão desatualizados: gere o termo atualizado na ficha de cada pessoa (não bloqueia).`
        : `O termo de ${envolvidos[0] || 'a pessoa'} ficará desatualizado: gere o termo atualizado na ficha da pessoa (não bloqueia).`;

    const resposta = await confirmarMovimento({
      titulo: newId ? (atual ? 'Transferir custódia' : 'Entregar equipamento') : 'Devolver ao estoque',
      item: `${asset.tag} · ${asset.nome}`,
      de: atual?.nome || 'Estoque de T.I.',
      para: newId ? nomeNovo : 'Estoque de T.I. (devolução)',
      efeitos: [
        ...(atual ? [`A custódia de ${atual.nome} é fechada hoje com o motivo "${motivo}".`] : []),
        ...(newId ? [`A entrega para ${nomeNovo} fica registrada hoje no histórico de custódia.`] : []),
        status === 'manutencao'
          ? 'A situação continua "Em manutenção" até a manutenção ser concluída.'
          : status === 'em_uso'
            ? 'A situação passa a "Em uso".'
            : 'A situação passa a "Disponível em estoque".',
        ...(textoProcesso ? [textoProcesso] : []),
      ],
      foraDoNexus: [
        ...(atual ? [`Recolher o equipamento com ${atual.nome}.`] : []),
        ...(atual ? [`Fazer backup dos dados de ${atual.nome} e limpar o equipamento antes de ${newId ? `entregar a ${nomeNovo}` : 'guardar no estoque'}.`] : []),
        ...(newId ? [`Entregar o equipamento a ${nomeNovo}.`] : []),
        ...(classe === 'computador' ? ['Trocar o usuário do computador e atualizar o MDM, se for o caso.'] : []),
        ...(classe === 'celular' ? ['Trocar a conta do aparelho e atualizar o MDM, se for o caso.'] : []),
      ],
      termo,
      justificativa: aviso ? { aviso } : undefined,
      desfazer: 'Dá para desfazer transferindo de volta; o histórico guarda as duas movimentações.',
      confirmar: newId ? (atual ? 'Transferir' : 'Entregar') : 'Registrar devolução',
    });
    if (!resposta) return;
    transferAssetCustody(asset.id, newId, atual ? motivo : undefined, resposta.justificativa);
    setShowTransferModal(false);
    setSelectedNewUser('');
    setMotivoDevolucao('');
  };

  const handleViewTerm = (termoId?: string) => {
    if (!termoId) return;
    const term = terms.find((t) => t.id === termoId);
    if (term) setSelectedTermForPrint(term);
  };

  const abrirTransferencia = () => {
    setAba('custodia');
    setShowTransferModal(true);
  };

  const abas: ItemAba<AbaAtivo>[] = [
    { id: 'resumo', rotulo: 'Resumo' },
    { id: 'custodia', rotulo: usoGeral ? 'Local e histórico' : 'Custódia e histórico' },
    {
      id: 'atendimento',
      rotulo: 'Atendimento',
      contador: contarAtendimentoAberto(chamados, asset.historicoManutencao || [], isTI),
    },
    // Documentos (arquivos) são da T.I.; a compra e o tempo de troca ficam no Resumo
    ...(isTI ? [{ id: 'documentos' as const, rotulo: 'Documentos', contador: (asset.anexos || []).length }] : []),
  ];
  const novoChamado = () => {
    window.dispatchEvent(new CustomEvent('nexus:novo-chamado', { detail: { ativoId: asset.id } }));
    onClose();
  };
  // Selo da garantia: "em garantia até MM/AAAA" ou "garantia vencida"
  const fimGarantia = warranty.fim || asset.fiscal?.dataGarantia;
  const textoGarantia =
    warranty.status === 'expirada'
      ? 'garantia vencida'
      : fimGarantia && (warranty.status === 'valida' || warranty.status === 'expirando')
        ? `em garantia até ${formatDate(fimGarantia).slice(3)}`
        : warranty.label;
  const abaAtual = abas.some((a) => a.id === aba) ? aba : 'resumo';
  // Painéis ficam montados (escondidos): o que está em digitação não se perde ao trocar de aba
  const painel = (id: AbaAtivo) => (abaAtual === id ? 'space-y-4' : 'hidden');
  const eventos = eventosDoAtivo(asset, nomeFornecedor);
  const eventosFiltrados = filtrarEventosDoAtivo(eventos, filtroHistorico);
  // 17/12: o cabeçalho já identifica (tag, nome, situação, marca/modelo, tipo, série);
  // "Identificação e estado" guarda só o que não está nele, e some quando não há nada
  const tipoEquipamento = asset.customFields?.[CHAVE.tipo] || '';
  const serviceTag = asset.customFields?.[CHAVE.serviceTag] || '';
  const nomeMaquina = asset.customFields?.[CHAVE.nomeMaquina] || '';
  const conservacao = asset.customFields?.[CHAVE_CONSERVACAO] || '';
  const patrimonioAntigo = asset.customFields?.[CHAVE_PATRIMONIO_ANTIGO] || '';
  const mac = asset.customFields?.[CHAVE.mac] || '';
  const linkNfDrive = linkNotaDrive(asset.fiscal?.arquivoNFDrive);
  const ipi = numeroFiscal(asset.fiscal?.ipi);
  const imei = asset.customFields?.[CHAVE.imei] ? aplicarMascara('imei', asset.customFields[CHAVE.imei]) : '';
  const propriedade = asset.customFields?.[CHAVE_PROPRIEDADE] || '';
  const locadora = asset.customFields?.[CHAVE_LOCADORA] || '';
  const fimLocacao = asset.customFields?.[CHAVE_FIM_LOCACAO] || '';
  const tablet = ehTablet(asset.categoria, tipoEquipamento);
  const smartphone = ehSmartphone(asset.categoria, tipoEquipamento);
  // Linha telefônica vinculada ao aparelho (módulo de linhas): número, operadora e plano na ficha
  const linhaVinculada = linhas.find((l) => l.ativoId === asset.id && l.status !== 'cancelada');
  const operadoraLinha = linhaVinculada?.contratoId
    ? fornecedores.find((f) => f.id === contratos.find((c) => c.id === linhaVinculada.contratoId)?.fornecedorId)?.nome
    : undefined;
  const temIdentificacao = Boolean(nomeMaquina || serviceTag || imei || mac || conservacao || patrimonioAntigo || linhaVinculada || asset.codigoEtiqueta);
  // Tipo vai no subtítulo do cabeçalho e o MAC é identificador: nenhum dos dois repete nas especificações
  const especificacoes = resumoEspecificacoes(asset.customFields, settings.camposPersonalizados).filter(
    (i) =>
      i.rotulo !== 'Tipo' &&
      i.rotulo !== ROTULO_CHAVE[CHAVE.serviceTag] &&
      i.rotulo !== ROTULO_CHAVE[CHAVE.imei] &&
      i.rotulo !== ROTULO_CHAVE[CHAVE.mac]
  );
  const temEspecificacoes = asset.categoria === 'hardware' || smartphone || especificacoes.length > 0;
  // Coluna sem nenhuma seção não reserva metade da largura (mouse simples: só Compra à esquerda)
  const temColunaDireita = temEspecificacoes || Boolean(asset.observacoes);
  const duasColunas = temColunaDireita; // a esquerda sempre tem a Compra

  return (
    <>
      <Janela
        tamanho="ficha"
        /* 22/12: ícone do tipo (notebook, monitor, fone…), da fonte única ui/iconeEquipamento */
        icone={React.createElement(iconeDoAtivo(asset), { className: 'ico' })}
        rotuloCaminho={`${asset.tag} · ${asset.nome}`}
        titulo={
          <span className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 font-mono text-blue-700">{asset.tag}</span>
            <span className="truncate">{asset.nome}</span>
            <span className={`selo ${situacao.selo} shrink-0`}>{situacao.rotulo}</span>
          </span>
        }
        subtitulo={
          <>
            {[asset.marca, asset.modelo].filter(Boolean).join(' ')}
            {' · '}
            {/* 22/12: rótulo com acento ("Periférico"), não o código da categoria */}
            <span>{tipoEquipamento || rotuloCategoria(asset.categoria)}</span>
            {' · S/N '}
            {/* 22/12: série em branco não deixa "S/N" solto */}
            {asset.serialNumber?.trim() ? <span className="font-mono">{asset.serialNumber}</span> : <span className="italic">não informado</span>}
          </>
        }
        onFechar={onClose}
        acoes={
          <>
            {isTI && !descartado && (
              <button type="button" title="Editar" aria-label="Editar" onClick={() => setEditando(true)} className="btn btn-sm btn-secundario">
                <Pencil />
                <Rotulo texto="Editar" />
              </button>
            )}
            {isTI && !descartado && (
              <button
                type="button"
                title="Duplicar (cadastrar outro do mesmo lote)"
                aria-label="Duplicar"
                onClick={() => setDuplicando(true)}
                className="btn btn-sm btn-secundario"
              >
                <Copy />
                <Rotulo texto="Duplicar" />
              </button>
            )}
            {isTI && !descartado && !usoGeral && (
              <button
                type="button"
                title="Transferir custódia"
                aria-label="Transferir custódia"
                onClick={abrirTransferencia}
                className="btn btn-sm btn-secundario"
              >
                <ArrowRightLeft />
                <Rotulo texto="Transferir custódia" />
              </button>
            )}
            {isTI && podeEnviarParaManutencao(asset) && (
              <button
                type="button"
                title={asset.status === 'manutencao' ? 'Registrar manutenção' : 'Enviar para manutenção'}
                aria-label={asset.status === 'manutencao' ? 'Registrar manutenção' : 'Enviar para manutenção'}
                onClick={() => setEnviandoManutencao(true)}
                className="btn btn-sm btn-secundario"
              >
                <Wrench aria-hidden="true" />
                <Rotulo texto={asset.status === 'manutencao' ? 'Registrar manutenção' : 'Enviar para manutenção'} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedAssetForQrCode(asset)}
              title="Gerar etiqueta física com QR Code"
              aria-label="Gerar etiqueta física com QR Code"
              className="btn btn-sm btn-secundario"
            >
              <QrCode />
              <Rotulo texto="Etiqueta QR" />
            </button>
            {/* 22/12 (achado 8): a T.I. vê "Dar baixa"; quem não pode recebe o motivo (o banco também recusa) */}
            {isTI && !descartado && (
              <button
                type="button"
                title={motivoSemBaixa(currentRole) || 'Dar baixa'}
                aria-label="Dar baixa"
                onClick={() => {
                  const motivo = motivoSemBaixa(currentRole);
                  if (motivo) void avisar({ titulo: 'Dar baixa', mensagem: motivo });
                  else setDandoBaixa(true);
                }}
                className="btn btn-sm btn-perigo"
              >
                <Archive aria-hidden="true" />
                <Rotulo texto="Dar baixa" />
              </button>
            )}
          </>
        }
        faixa={<Abas<AbaAtivo> rotulo="Seções da ficha do equipamento" itens={abas} ativa={abaAtual} onMudar={setAba} />}
      >
        {/* ---------------- Resumo ---------------- */}
        <div role="tabpanel" aria-label="Resumo" className={painel('resumo')}>
          {isTI && baixa && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">
              <span>
                Baixa patrimonial em {formatDate(baixa.dataBaixa)}: {ROTULO_MOTIVO_BAIXA[baixa.motivo]}.
              </span>
              <button type="button" onClick={() => setAba('custodia')} className="btn btn-sm btn-secundario">
                Ver baixa
                <ChevronRight />
              </button>
            </div>
          )}

          {/* Seção 50: o principal em cartões (mesmo padrão do topo do chamado) */}
          <GradeInfo className="items-start">
            {usoGeral ? (
              <CartaoInfo rotulo="Uso geral" icone={Building2}>
                De uso de todos
                <span className="block texto-aux font-normal">{department ? `Setor ${department.nome}` : 'Não fica com uma pessoa'}</span>
              </CartaoInfo>
            ) : (
              <CartaoInfo rotulo="Com quem está" icone={currentCustodian ? undefined : Package}>
                {currentCustodian ? pessoa(currentCustodian.id, currentCustodian.nome) : descartado ? 'Baixado (fora do estoque)' : 'Em estoque'}
                {currentCustodian?.cargo && <span className="block texto-aux font-normal">{currentCustodian.cargo}</span>}
              </CartaoInfo>
            )}
            {/* Reteste 23/12: baixado não está no "Estoque de T.I.": o cartão diz para onde foi */}
            {descartado && !usoGeral ? (
              <CartaoInfo rotulo="Destino da baixa">
                {baixa ? ROTULO_DESTINO_BAIXA[baixa.destino] : 'Fora da empresa'}
                {baixa?.destinatario && <span className="block texto-aux font-normal">{baixa.destinatario}</span>}
              </CartaoInfo>
            ) : (
              <CartaoInfo rotulo="Local" icone={usoGeral ? MapPin : undefined}>
                {(usoGeral ? localCompleto : juntarSemRepetir([department?.nome, ...localCompleto.split(' · ')])) || 'Sem local informado'}
              </CartaoInfo>
            )}
            <CartaoInfo rotulo="Garantia até" tom={warranty.status === 'expirada' ? 'problema' : warranty.status === 'expirando' ? 'atencao' : undefined}>
              {warranty.fim || asset.fiscal?.dataGarantia ? formatDate(warranty.fim || asset.fiscal?.dataGarantia) : 'Sem garantia informada'}
              <span className="block texto-aux font-normal">{textoGarantia}</span>
            </CartaoInfo>
            {isTI && <CartaoInfo rotulo="Valor de compra">{asset.fiscal?.valorCompra ? formatCurrency(asset.fiscal.valorCompra) : '—'}</CartaoInfo>}
          </GradeInfo>

          {/* 14/12: monitoramento (MeshCentral) — só a T.I. e só se o equipamento tiver agente */}
          {isTI && <MonitoramentoAtivo asset={asset} />}

          {/* Lote 2: artigos de apoio que citam este equipamento (some se não houver) */}
          <ArtigosVinculados tipo="equipamento" alvoId={asset.id} />

          {/* 17/12: duas colunas de seções — usa a largura da ficha sem compactar o conteúdo */}
          <div className={`grid items-start gap-4 ${duasColunas ? 'lg:grid-cols-[1.15fr_1fr]' : 'lg:grid-cols-1'}`}>
            <div className="space-y-4">
            {temIdentificacao && (
            <section className="cartao space-y-3 p-4">
              <h3 className="secao-titulo">Identificação e estado</h3>
              <dl className={`grid grid-cols-2 gap-3 ${duasColunas ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
                {nomeMaquina && (
                  <Dado rotulo="Nome da máquina">
                    <span className="font-mono break-all">{nomeMaquina}</span>
                  </Dado>
                )}
                {serviceTag && (
                  <Dado rotulo="Service Tag / código expresso">
                    <span className="font-mono break-all">{serviceTag}</span>
                  </Dado>
                )}
                {imei && (
                  <Dado rotulo="IMEI">
                    <span className="font-mono break-all">{imei}</span>
                  </Dado>
                )}
                {mac && (
                  <Dado rotulo="Endereço MAC">
                    <span className="font-mono break-all">{mac}</span>
                  </Dado>
                )}
                {linhaVinculada && (
                  <Dado rotulo="Linha telefônica">
                    <span className="font-mono">{linhaVinculada.numero}</span>
                    <span className="block texto-aux font-normal">
                      {[operadoraLinha, linhaVinculada.plano, linhaVinculada.franquia, linhaVinculada.status === 'suspensa' ? 'suspensa' : ''].filter(Boolean).join(' · ')}
                    </span>
                  </Dado>
                )}
                {conservacao && <Dado rotulo="Estado de conservação">{conservacao}</Dado>}
                {patrimonioAntigo && (
                  <Dado rotulo="Patrimônio antigo">
                    <span className="font-mono break-all">{patrimonioAntigo}</span>
                  </Dado>
                )}
                {asset.codigoEtiqueta && (
                  <Dado rotulo="Código da etiqueta">
                    <span className="font-mono break-all">{asset.codigoEtiqueta}</span>
                  </Dado>
                )}
              </dl>
            </section>
            )}
            {/* Compra: garantia e valor ficam só nos cartões do topo; tempo de troca mora aqui */}
            <section className="cartao space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="secao-titulo">Compra</h3>
                {(warranty.status === 'expirando' || warranty.status === 'expirada') && !descartado && <LembreteGarantia asset={asset} />}
            </div>
              <dl className={`grid grid-cols-2 gap-3 ${duasColunas ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
                {propriedade && propriedade !== 'Próprio' && (
                  <Dado rotulo="Propriedade">
                    <span className="selo selo-atencao">{propriedade}</span>
                    <span className="block texto-aux font-normal">
                      {[locadora, fimLocacao ? `contrato até ${formatDate(fimLocacao)}` : '', 'não é patrimônio da empresa'].filter(Boolean).join(' · ')}
                    </span>
                  </Dado>
                )}
                {isTI && (
                  <Dado rotulo="Nota fiscal">
                    {/* Reteste 23/12: "S/N" parecia número de série; sem nota, diz que não há */}
                    {asset.fiscal?.numeroNF ? `Nº ${asset.fiscal.numeroNF}` : 'Sem nota fiscal'}
                    {asset.fiscal?.serieNF ? ` · série ${asset.fiscal.serieNF}` : ''}
                    {linkNfDrive && (
                      <>
                        {' · '}
                        <a href={linkNfDrive} target="_blank" rel="noopener noreferrer" className="link">
                          Ver NF no Drive
                        </a>
                      </>
                    )}
                  </Dado>
                )}
                <Dado rotulo="Fornecedor">{nomeFornecedor || '—'}</Dado>
                {isTI && asset.fiscal?.cnpjFornecedor && (
                  <Dado rotulo="CNPJ do fornecedor">
                    <span className="font-mono">{aplicarMascara('cnpj', asset.fiscal.cnpjFornecedor)}</span>
                  </Dado>
                )}
                <Dado rotulo="Data de compra">{formatDate(asset.fiscal?.dataAquisicao)}</Dado>
                {isTI && asset.fiscal?.dataEmissaoNF && <Dado rotulo="Emissão da NF">{formatDate(asset.fiscal.dataEmissaoNF)}</Dado>}
                {isTI && ipi !== undefined && <Dado rotulo="IPI">{formatCurrency(ipi)}</Dado>}
                {asset.fiscal?.suporteContato && <Dado rotulo="Suporte do fabricante">{asset.fiscal.suporteContato}</Dado>}
              </dl>
              {asset.fiscal?.chaveAcesso44 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <dl className="min-w-0 flex-1">
                    <Dado rotulo="Chave de acesso NF-e (44 dígitos)">
                      <span className="font-mono tracking-tight break-all">{formatChaveNFe(asset.fiscal.chaveAcesso44)}</span>
                    </Dado>
                  </dl>
                  <button type="button" onClick={handleCopyKey} className="btn btn-sm btn-secundario shrink-0">
                    {copiedKey ? <Check /> : <Copy />}
                    {copiedKey ? 'Copiado' : 'Copiar chave'}
                  </button>
              </div>
              )}
              {contratosCobertura.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <p className="min-w-0 text-slate-800">
                    <ShieldCheck className="ico-sm mr-1 inline text-emerald-700" aria-hidden="true" />
                    Contrato de suporte {nomeContrato(c)} até {formatDate(c.fim)}
                    <span className="block text-xs text-slate-500">
                      {[fornecedores.find((f) => f.id === c.fornecedorId)?.nome, c.sla && `SLA ${c.sla}`, c.contatoSuporte].filter(Boolean).join(' · ')}
                    </span>
                  </p>
                  {isTI && (
                    <button type="button" onClick={() => setContratoAberto(c.id)} className="btn btn-sm btn-secundario">
                      Abrir contrato
                    </button>
                  )}
              </div>
              ))}
              {/* Tempo de troca (antes na aba Documentos): só a T.I., como era lá */}
              {isTI && <DepreciacaoAtivo asset={asset} podeEditar={!descartado} />}
              {/* Custos da T.I.: gasto do equipamento (conta lançada ou lançar) */}
              {isTI && !descartado && (
                <div className="flex justify-end border-t border-slate-100 pt-3">
                  <BotaoContaDoAtivo ativo={asset} compacto />
              </div>
              )}
            </section>

            </div>
            {temColunaDireita && (
            <div className="space-y-4">
            {/* Especificações técnicas: SO/BitLocker (hardware) + atributos personalizados */}
            {temEspecificacoes && (
              <section className="cartao space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="secao-titulo">Especificações técnicas</h3>
                  {asset.categoria === 'hardware' && isTI && !descartado && !isEditingSecurity && (
                    <button
                      type="button"
                      onClick={() => {
                        // 22/12 (reteste): sem SO cadastrado o campo abre vazio (nada inventado)
                        setTempSO(asset.sistemaOperacional || '');
                        setTempBitlocker(asset.bitlockerKey || '');
                        setIsEditingSecurity(true);
                      }}
                      className="btn btn-sm btn-secundario"
                    >
                      <Pencil />
                      {tablet ? 'Editar SO' : 'Editar SO / BitLocker'}
                    </button>
                  )}
              </div>

                {asset.categoria === 'hardware' &&
                  (isEditingSecurity ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <label htmlFor={`so-${asset.id}`} className="rotulo">
                            <IconeDado rotulo="Sistema operacional" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Sistema operacional
                          </label>
                          <CampoSugestoes id={`so-${asset.id}`} value={tempSO} onChange={setTempSO} sugestoes={SISTEMAS_OPERACIONAIS} placeholder="Ex.: Windows 11 Pro 64-bit" />
                      </div>
                        {!tablet && (
                        <div>
                          <label htmlFor={`bitlocker-${asset.id}`} className="rotulo">
                            <IconeDado rotulo="Chave BitLocker" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Chave de recuperação BitLocker (48 dígitos)
                          </label>
                          <input
                            id={`bitlocker-${asset.id}`}
                            type="text"
                            value={tempBitlocker}
                            onChange={(e) => setTempBitlocker(e.target.value)}
                            placeholder="Ex: 419204-183029-482019-582019-..."
                            className="campo font-mono"
                          />
                        </div>
                        )}
                      </div>
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setIsEditingSecurity(false)} className="btn btn-sm btn-secundario">
                          Cancelar
                        </button>
                        <button type="button" onClick={handleSaveSecurity} className="btn btn-sm btn-primario">
                          Salvar segurança
                        </button>
                    </div>
                  </div>
                  ) : (
                    <dl className="grid grid-cols-2 gap-3">
                      <Dado rotulo="Sistema operacional" className="col-span-2">
                        {asset.sistemaOperacional || <span className="font-normal text-slate-500">Não informado</span>}
                      </Dado>
                      {!tablet && (
                      <Dado rotulo="Chave de recuperação BitLocker" className="col-span-2">
                        {isTI ? (
                          asset.bitlockerKey ? (
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-mono tracking-wider break-all select-all">{asset.bitlockerKey}</span>
                              <button type="button" onClick={handleCopyBitlocker} className="btn btn-sm btn-secundario">
                                {copiedBitlocker ? <Check /> : <Copy />}
                                {copiedBitlocker ? 'Chave copiada' : 'Copiar chave'}
                              </button>
                            </span>
                          ) : (
                            <span className="font-normal text-slate-500">Nenhuma chave de recuperação BitLocker registrada para este equipamento.</span>
                          )
                        ) : (
                          <span className="flex items-center gap-2 font-normal text-slate-500">
                            <Lock className="ico-sm" aria-hidden="true" />
                            Chave confidencial de criptografia de disco (acesso restrito à equipe de TI).
                          </span>
                        )}
                      </Dado>
                      )}
                    </dl>
                  ))}

                {(especificacoes.length > 0 || smartphone) && (
                  <dl className={`grid grid-cols-2 gap-3 ${asset.categoria === 'hardware' ? 'border-t border-slate-100 pt-3' : ''}`}>
                    {smartphone && asset.sistemaOperacional && <Dado rotulo="Sistema operacional">{asset.sistemaOperacional}</Dado>}
                    {especificacoes.map((i, n) => (
                      <Dado key={`${n}-${i.rotulo}`} rotulo={i.rotulo}>
                        <span className="break-words">{i.valor}</span>
                      </Dado>
                    ))}
                  </dl>
                )}
              </section>
            )}

            {asset.observacoes && (
              <section className="cartao space-y-2 p-4">
                <h3 className="secao-titulo">Observações</h3>
                <p className="break-words whitespace-pre-wrap text-slate-700">{asset.observacoes}</p>
              </section>
            )}
            </div>
            )}
          </div>
        </div>

        {/* ---------------- Custódia ---------------- */}
        <div role="tabpanel" aria-label="Custódia" className={painel('custodia')}>
          <section className="cartao space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="secao-titulo">{usoGeral ? 'Onde fica' : 'Com quem está'}</h3>
              {/* Transferir custódia fica só no topo da ficha (sem repetir aqui) */}
            </div>
            {termoPendente && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                <span>Termo {termoPendente.codigo} aguardando assinatura de {termoPendente.colaboradorNome}.</span>
                <button type="button" onClick={() => setSelectedTermForPrint(termoPendente)} className="btn btn-sm btn-secundario">
                  <FileText /> Abrir o termo
                </button>
              </div>
            )}
            {usoGeral ? (
              <dl className="grid grid-cols-2 gap-3">
                <Dado rotulo="Local">{asset.localizacaoFisica || '—'}</Dado>
                <Dado rotulo="Unidade">{unidades.find((u) => u.id === asset.unidadeId)?.nome || '—'}</Dado>
                <p className="texto-aux col-span-2">
                  Equipamento de uso geral: não fica com uma pessoa. Para mudar o local, use Editar.
                </p>
              </dl>
            ) : currentCustodian ? (
              <dl className="grid grid-cols-2 gap-3">
                <Dado rotulo="Pessoa">{pessoa(currentCustodian.id, currentCustodian.nome)}</Dado>
                <Dado rotulo="Em posse desde">{formatDate(asset.dataEntregaAtual)}</Dado>
              </dl>
            ) : descartado ? (
              // 22/12 (achado 4): baixado não está no estoque nem pode ser entregue
              <p className="texto-aux">
                Equipamento baixado{baixa ? ` em ${formatDate(baixa.dataBaixa)} (${ROTULO_MOTIVO_BAIXA[baixa.motivo]})` : ''}: fora do estoque, não pode ser
                entregue nem emprestado. Para voltar a usar, o administrador estorna a baixa.
              </p>
            ) : (
              <p className="texto-aux">
                Nenhum colaborador alocado no momento. O item está no estoque e pronto para empréstimo.
              </p>
            )}

            {/* Transferência / devolução de custódia 1:1 */}
            {showTransferModal && !usoGeral && (
              <form onSubmit={handleExecuteTransfer} className="space-y-3 border-t border-slate-100 pt-3">
                <h4 className="font-semibold text-slate-900">{currentCustodian ? 'Transferir ou devolver o equipamento' : 'Entregar equipamento'}</h4>
                {textoProcesso && processoDoCustodiante && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                    <span>{textoProcesso}</span>
                    <button type="button" onClick={() => setSelectedTicketIdForDetail(processoDoCustodiante.id)} className="btn btn-sm btn-secundario">
                      Abrir o processo
                      <ChevronRight />
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label htmlFor={`destino-${asset.id}`} className="rotulo">
                      <IconeDado rotulo="Destino" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Novo destino do equipamento *
                    </label>
                    <select
                      id={`destino-${asset.id}`}
                      value={selectedNewUser}
                      onChange={(e) => setSelectedNewUser(e.target.value)}
                      required
                      className="campo"
                    >
                      <option value="">{currentCustodian ? 'Selecione um colaborador ou o estoque...' : 'Selecione um colaborador...'}</option>
                      {currentCustodian && <option value="estoque">Devolver para o estoque de T.I.</option>}
                      <optgroup label="Colaboradores ativos">
                        {employees
                          .filter((e) => e.status === 'ativo' && e.id !== asset.custodianteId)
                          .map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.nome} ({emp.cargo})
                            </option>
                          ))}
                      </optgroup>
                    </select>
                  </div>
                  {currentCustodian && (
                    <div>
                      <label htmlFor={`motivo-${asset.id}`} className="rotulo">
                        <IconeDado rotulo="Motivo" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Motivo da devolução por {currentCustodian.nome} *
                      </label>
                      <input
                        id={`motivo-${asset.id}`}
                        type="text"
                        value={motivoDevolucao}
                        onChange={(e) => setMotivoDevolucao(e.target.value)}
                        placeholder="Ex.: substituição, upgrade ou desligamento..."
                        required
                        className="campo"
                      />
                    </div>
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowTransferModal(false)} className="btn btn-sm btn-secundario">
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-sm btn-primario">
                    Continuar
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Baixa patrimonial vigente e estornadas (só TI) */}
          {isTI && <BaixaPatrimonial asset={asset} />}

          {/* Histórico único: linha do tempo cronológica com filtro por grupo */}
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="secao-titulo">Linha do tempo</h3>
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar o histórico">
                {(
                  [
                    ['tudo', 'Tudo'],
                    ['custodia', 'Custódia'],
                    ['manutencao', 'Manutenção'],
                    ['baixa', 'Baixa'],
                  ] as [FiltroHistoricoAtivo, string][]
                ).map(([id, rotulo]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filtroHistorico === id}
                    onClick={() => setFiltroHistorico(id)}
                    className={`btn btn-sm ${filtroHistorico === id ? 'btn-primario' : 'btn-secundario'}`}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
            </div>
            {eventosFiltrados.length === 0 ? (
              <p className="cartao px-4 py-3 texto-aux">
                {eventos.length === 0 ? 'Nenhum evento registrado.' : 'Nenhum evento neste filtro.'}
              </p>
            ) : (
              <ol className="cartao divide-y divide-slate-100">
                {eventosFiltrados.map((ev) => (
                  <li key={ev.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3">
                    <span className="w-20 shrink-0 font-mono text-slate-500">{formatDate(ev.data)}</span>
                    <span className={`selo ${ev.selo} shrink-0`}>{ev.rotulo}</span>
                    <span className="min-w-0 flex-1 break-words text-slate-800">
                      {ev.texto}
                      {ev.detalhe && (
                        <span className="block text-slate-500">
                          {ev.rotuloDetalhe || 'Motivo'}: {ev.detalhe}
                        </span>
                      )}
                      {/* 22/12 (achado 7): quem registrou */}
                      {ev.por && <span className="block texto-aux">por {employees.find((e) => e.id === ev.por)?.nome || 'usuário removido'}</span>}
                    </span>
                    {ev.termoId && (
                      <button type="button" onClick={() => handleViewTerm(ev.termoId)} className="btn btn-sm btn-secundario shrink-0">
                        <FileText />
                        Ver termo
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* ---------------- Atendimento: chamados e manutenções, cada um no seu bloco ---------------- */}
        <div role="tabpanel" aria-label="Atendimento" className={painel('atendimento')}>
          <div className={isTI ? 'grid items-start gap-4 lg:grid-cols-2' : undefined}>
          {/* Fase 9: chamados ligados a este equipamento (cada perfil vê os que o banco libera) */}
          <ChamadosVinculados
            chamados={chamados}
            vazio="Nenhum chamado ligado a este equipamento."
            acao={
              !descartado && (
                <button type="button" onClick={novoChamado} className="btn btn-sm btn-secundario">
                  <Plus aria-hidden="true" />
                  Novo chamado
                </button>
              )
            }
          />

          {/* Manutenções: só a T.I. (o colaborador vê só o status) */}
          {isTI && (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="secao-titulo">
                  Manutenções <span className="font-normal text-slate-500">({(asset.historicoManutencao || []).length})</span>
                </h3>
                {!descartado && podeEnviarParaManutencao(asset) && (
                  <button type="button" onClick={() => setEnviandoManutencao(true)} className="btn btn-sm btn-secundario">
                    <Plus aria-hidden="true" />
                    Nova manutenção
                  </button>
                )}
              </div>
              <ManutencoesAtivo asset={asset} podeEditar={!descartado} />
            </section>
          )}
          </div>
        </div>

        {/* ---------------- Documentos: só arquivos (tempo de troca foi para o Resumo) ---------------- */}
        <div role="tabpanel" aria-label="Documentos" className={painel('documentos')}>
          {isTI && <AnexosAtivo asset={asset} podeEditar={!descartado} />}
        </div>

      </Janela>
      {/* Fora da janela da ficha: o fundo desfocado (backdrop-filter) prenderia a janela nova na
          rolagem da ficha, e no celular ela abriria fora da tela */}
      {editando && <NewAssetModal ativo={asset} onClose={() => setEditando(false)} />}
      {duplicando && <NewAssetModal duplicarDe={asset} onClose={() => setDuplicando(false)} />}
      {enviandoManutencao && isTI && podeEnviarParaManutencao(asset) && (
        <FormManutencao asset={asset} modo="abrir" chamadoInicial={manutencaoDoChamado} onClose={() => setEnviandoManutencao(false)} />
      )}
      {dandoBaixa && (
        <FormBaixa
          asset={asset}
          onClose={() => setDandoBaixa(false)}
          // 23/12: baixa travada pela custódia → mesma devolução da ficha, já com "estoque" escolhido
          onRegistrarDevolucao={
            usoGeral
              ? undefined
              : () => {
                  setDandoBaixa(false);
                  setSelectedNewUser('estoque');
                  abrirTransferencia();
                }
          }
        />
      )}
      {contratoAberto && <ContratoPorId id={contratoAberto} onClose={() => setContratoAberto(null)} />}
    </>
  );
};
