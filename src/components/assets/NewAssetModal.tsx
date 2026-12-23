import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { IconeDado } from '../ui/iconesDado.ts';
import { COR_ASSUNTO, TituloSecao } from '../ui/CartaoInfo.tsx';
import type { Asset } from '../../types/index.ts';
import { Building2, Copy, Package, Plus, Laptop, Cpu, User, Receipt, Link2 } from 'lucide-react';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Abas } from '../ui/Abas.tsx';
import { RodapeEtapas } from '../ui/RodapeEtapas.tsx';
import { CampoMascara, CampoMoeda, CampoSugestoes } from '../ui/Campos.tsx';
import { ComboLocal } from '../imobilizado/ComboLocal.tsx';
import { itemComCodigo, normalizarCodigo } from '../../utils/escanear.ts';
import { useLocais } from '../../hooks/useImobilizado.ts';
import { confirmarMovimento } from '../ui/dialogo.tsx';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { TIPOS_ARQUIVO_ACEITOS, validarArquivo } from '../../services/supabaseDb.ts';
import { isoLocal } from '../../utils/formatters.ts';
import { erroDuplicadoAtivo, padraoValido, proximaTag, proximasTagsDoTipo, tagsPeloPadrao } from '../../utils/patrimonio.ts';
import { tipoDoNome } from '../../utils/itemPedido.ts';
import { MASCARAS, aplicarMascara, soDigitos } from '../../utils/mascaras.ts';
import { erroCnpjFornecedor, linkNotaDrive, numeroFiscal } from '../../utils/ativoFiscal.ts';
import {
  CHAVE,
  CHAVE_CONSERVACAO,
  CHAVE_FIM_LOCACAO,
  CHAVE_LOCADORA,
  CHAVE_PATRIMONIO_ANTIGO,
  CHAVE_PROPRIEDADE,
  PROPRIEDADES,
  ESTADOS_CONSERVACAO,
  CPU_FABRICANTES,
  CPU_LINHAS,
  DICA_CPU_MODELO,
  DISCO_CAPACIDADES,
  DISCO_TIPOS,
  MEMORIA_TAMANHOS,
  MEMORIA_TIPOS,
  SISTEMAS_OPERACIONAIS,
  TIPOS_EQUIPAMENTO,
  ehSmartphone,
  ehTablet,
  ehTipoKit,
  fabricanteDaLinha,
  fabricantesDaCategoria,
  garantiaSugerida,
  serieOpcional,
  temNomeMaquina,
  soSugerido,
  gravarEspecificacoes,
  lerEspecificacoes,
  nomeSugerido,
  type Especificacoes,
} from '../../utils/especificacoes.ts';
import { avisoSegundoAtivo, classeDoAtivo, exigeTermo } from '../../utils/inventario.ts';
import { tagsDoKit, tagsEmSequencia, type NumeracaoKit } from '../../utils/perifericos.ts';
import { FornecedorFormModal } from '../fornecedores/FornecedorFormModal.tsx';
import { CAMPOS_POR_CHAVE, CATEGORIAS_ATIVO, camposDoTipo, gruposDeTipos, infoCategoria, normalizarCategoria, rotuloCategoria, temMacDoTipo, type CategoriaEquipamento } from '../../utils/categoriasAtivo.ts';
import { CampoTecnicoForm } from './CampoTecnicoForm.tsx';

interface NewAssetModalProps {
  onClose: () => void;
  /** Fase 8: quando informado, o formulário edita este ativo (a custódia muda só por "Transferir") */
  ativo?: Asset;
  /** Seção 9: pré-preenche um cadastro novo (ex.: cadastro rápido no checklist) */
  inicial?: Partial<Asset>;
  /** Seção 9.3: "Duplicar" — mesmo lote; limpa o que é único (patrimônio, série, Service Tag, IMEI, MAC, BitLocker, custódia) */
  duplicarDe?: Asset;
  /** Se vier, é chamado com o ativo criado no lugar de abrir a ficha */
  onCriado?: (a: Asset) => void;
  /** Cadastro em sequência ou kit: recebe todos os ativos criados (na ordem das tags) */
  onCriadosVarios?: (lista: Asset[]) => void;
  /** Abre já no modo "Kit teclado + mouse" (passo de kit no checklist) */
  loteInicial?: ModoLote;
  /** Cadastro a partir do passo do checklist: "Entregar para" mostra a pessoa do processo; a entrega (custódia e termo) é registrada pelo passo */
  entregaNoPasso?: string;
}

/** Um ativo, vários iguais com tags em sequência, ou kit teclado + mouse (duas peças, tags seguidas) */
type ModoLote = 'um' | 'varios' | 'kit';
// 08/12: como numerar o kit (a última escolha fica lembrada neste navegador)
const CHAVE_NUMERACAO_KIT = 'nexus.numeracaoKit';
const OPCOES_KIT: [NumeracaoKit, string, string][] = [
  ['um', 'Um só', 'o kit é 1 ativo'],
  ['mesmo', 'Mesmo número', 'peças com -T e -M'],
  ['pecas', 'Um por peça', 'tags seguidas'],
];
const numeracaoKitSalva = (): NumeracaoKit => {
  try {
    const v = localStorage.getItem(CHAVE_NUMERACAO_KIT);
    return v === 'um' || v === 'mesmo' ? v : 'pecas';
  } catch {
    return 'pecas';
  }
};
const MAX_LOTE = 50;

/** Campos técnicos do tipo que já estão no ativo (para editar) */
const tecnicosDe = (cf: Record<string, string>) => Object.fromEntries(Object.entries(cf).filter(([k]) => CAMPOS_POR_CHAVE[k]));

const LOCAL_PADRAO = 'Estoque de T.I.';

type AbaAtivo = 'ident' | 'tecnico' | 'custodia' | 'fiscal';
const ABAS_ATIVO: [AbaAtivo, string][] = [
  ['ident', 'Identificação'],
  ['tecnico', 'Técnico'],
  ['custodia', 'Com quem / onde'],
  ['fiscal', 'Fiscal e garantia'],
];

/** Duplicar: mantém o que é do lote e limpa o que é único de cada aparelho */
function copiaDoLote(a: Asset): Partial<Asset> {
  const cf = { ...(a.customFields || {}) };
  for (const k of [CHAVE.serviceTag, CHAVE.imei, CHAVE.mac, CHAVE.nomeMaquina, CHAVE_PATRIMONIO_ANTIGO]) delete cf[k];
  return {
    nome: a.nome,
    categoria: a.categoria,
    marca: a.marca,
    modelo: a.modelo,
    customFields: cf,
    sistemaOperacional: a.sistemaOperacional,
    fornecedorId: a.fornecedorId,
    fiscal: a.fiscal ? { ...a.fiscal } : undefined,
    setorId: a.setorId,
    // Em uso, a localização é "Em posse de…": não serve para o novo, que entra no estoque
    localizacaoFisica: a.custodianteId ? undefined : a.localizacaoFisica,
    // 07/12: o do mesmo lote de uso geral (ex.: outra TV) também é de uso geral, na mesma unidade
    usoGeral: a.usoGeral || undefined,
    unidadeId: a.unidadeId,
    localId: a.localId,
    observacoes: a.observacoes,
  };
}

/** Opções do select com o valor atual (lido de dado antigo) quando ele não está na lista */
const comAtual = (lista: string[], atual?: string) => (atual && !lista.includes(atual) ? [atual, ...lista] : lista);

export const NewAssetModal: React.FC<NewAssetModalProps> = ({ onClose, ativo, inicial, duplicarDe, onCriado, onCriadosVarios, loteInicial, entregaNoPasso }) => {
  const {
    assets,
    departments,
    employees,
    fornecedores,
    cadastrarAtivo,
    editarAtivo,
    anexarArquivoAtivo,
    settings,
    setSelectedAssetIdFor360,
  } = useApp();

  // De onde vêm os valores iniciais: o ativo em edição, a cópia do lote ou o pré-preenchimento
  const [origem] = useState<Partial<Asset>>(() => ativo ?? (duplicarDe ? copiaDoLote(duplicarDe) : inicial ?? {}));
  const fiscalAtual = origem.fiscal;
  const cfOrigem = origem.customFields || {};

  const [erroSalvar, setErroSalvar] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [aba, setAba] = useState<AbaAtivo>('ident');
  // Depois de tentar Continuar/Salvar com campo obrigatório faltando, o banner
  // e os pontos nas abas são derivados dos campos atuais (faltasAtuais): somem
  // sozinhos ao corrigir, sem banner obsoleto. Clicar numa aba não valida nada.
  const [mostrarFaltas, setMostrarFaltas] = useState(false);
  // 17/12: patrimônio/série duplicados destacam o próprio campo em vermelho
  const [dupTag, setDupTag] = useState(false);
  const [dupSerie, setDupSerie] = useState(false);

  // Lote 1: próxima tag = maior número já usado + 1 (não repete tag existente)
  // 08/12: com padrão da empresa, a tag segue a série do tipo até a pessoa editar
  const [tagManual, setTag] = useState<string | null>(() => origem.tag ?? null);
  const [tagAntiga] = useState(() => proximaTag(assets));
  const [categoria, setCategoria] = useState<CategoriaEquipamento | 'software'>(normalizarCategoria(origem.categoria ?? (loteInicial === 'kit' ? 'periferico' : 'hardware')));
  const [marca, setMarca] = useState(origem.marca ?? '');
  const [modelo, setModelo] = useState(origem.modelo ?? '');
  const [serialNumber, setSerialNumber] = useState(origem.serialNumber ?? '');
  // Seção 9.3: Service Tag, IMEI e MAC ficam em customFields
  const [serviceTag, setServiceTag] = useState(cfOrigem[CHAVE.serviceTag] ?? '');
  const [imei, setImei] = useState(() => aplicarMascara('imei', cfOrigem[CHAVE.imei] ?? ''));
  const [mac, setMac] = useState(() => aplicarMascara('mac', cfOrigem[CHAVE.mac] ?? ''));
  const [localizacaoFisica, setLocalizacaoFisica] = useState(origem.localizacaoFisica ?? (origem.usoGeral ? '' : LOCAL_PADRAO));
  // Setor padrão: o da T.I. (pelo nome) ou o primeiro cadastrado
  const [setorId, setSetorId] = useState(
    () => origem.setorId ?? (departments.find((d) => /^(t\.?\s?i\.?|tecnologia)/i.test(d.nome.trim()))?.id || departments[0]?.id || '')
  );
  const [custodianteId, setCustodianteId] = useState(origem.custodianteId ?? '');
  // 07/12: uso geral (sala, rack, recepção): fica num local, nunca com uma pessoa
  const { unidades } = useRecursos();
  const [usoGeral, setUsoGeral] = useState(Boolean(origem.usoGeral));
  const [unidadeId, setUnidadeId] = useState(origem.unidadeId ?? '');
  // 09/12: o local do uso geral vem da lista de locais da empresa (a mesma do Imobilizado)
  const locaisApi = useLocais();
  const [localId, setLocalId] = useState(origem.localId ?? '');
  // 23/12: código impresso por gráfica (o leitor já preenche ao "Cadastrar novo com este código")
  const [codigoEtiqueta, setCodigoEtiqueta] = useState(origem.codigoEtiqueta ?? '');
  const [dupCodigo, setDupCodigo] = useState(false);
  // Uso geral novo: em operação (instalado) ou guardado (reserva)
  const [guardado, setGuardado] = useState(false);
  const mudarUsoGeral = (sim: boolean) => {
    setUsoGeral(sim);
    if (sim) {
      setCustodianteId('');
      if (localizacaoFisica.trim() === LOCAL_PADRAO) setLocalizacaoFisica('');
    } else if (!localizacaoFisica.trim()) setLocalizacaoFisica(LOCAL_PADRAO);
  };
  // Na edição, quem está com uma pessoa precisa voltar ao estoque antes de virar uso geral
  const travaUsoGeral = Boolean(ativo?.custodianteId);

  // Especificações estruturadas (as partes ficam em customFields)
  const [especInicial] = useState<Especificacoes>(() => lerEspecificacoes(cfOrigem));
  // Vindo do passo de kit do checklist: já abre como periférico "Kit teclado + mouse"
  const [espec, setEspec] = useState<Especificacoes>(() =>
    !ativo && loteInicial === 'kit' && !especInicial.tipo ? { ...especInicial, tipo: 'Kit teclado + mouse' } : especInicial
  );

  // Quantidade (só cadastro novo): mais de uma = tags em sequência; o kit (pelo Tipo) gera
  // teclado + mouse por unidade. Em lote tudo entra no estoque.
  const [qtdLote, setQtdLote] = useState('1');
  const [seriesLote, setSeriesLote] = useState<string[]>([]);
  const qtd = Math.min(MAX_LOTE, Math.max(1, Math.round(Number(qtdLote) || 1)));
  const modoLote: ModoLote = ativo ? 'um' : ehTipoKit(espec.tipo || '') ? 'kit' : qtd > 1 ? 'varios' : 'um';
  const emLote = modoLote !== 'um';
  const padraoTag = padraoValido(settings.padraoTag) ? settings.padraoTag : null;
  // 22/12 (achado 9): sem padrão configurado, a sugestão segue a série do TIPO (fone e desktop não
  // herdam o prefixo dos notebooks); sem tipo escolhido, a regra antiga (maior tag + 1)
  const tag =
    tagManual ??
    (padraoTag
      ? tagsPeloPadrao(assets, padraoTag, espec.tipo || '', 1)[0]
      : espec.tipo
        ? proximasTagsDoTipo(assets.map((a) => ({ tag: a.tag, tipo: a.customFields?.[CHAVE.tipo] || tipoDoNome(a.nome, a.categoria) })), 1, espec.tipo)[0]
        : tagAntiga);
  const [numeracaoKit, setNumeracaoKitEstado] = useState<NumeracaoKit>(numeracaoKitSalva);
  const setNumeracaoKit = (v: NumeracaoKit) => {
    setNumeracaoKitEstado(v);
    try {
      localStorage.setItem(CHAVE_NUMERACAO_KIT, v);
    } catch {
      /* sem armazenamento: vale só nesta tela */
    }
  };
  const pecasKit = modoLote === 'kit' ? tagsDoKit(tag.trim(), qtd, numeracaoKit) : null;
  const tagsLote = !emLote ? null : modoLote === 'kit' ? pecasKit?.map((p) => p.tag) ?? null : tagsEmSequencia(tag.trim(), qtd);
  const mudarEspec = (k: keyof Especificacoes, v: string) => setEspec((e) => ({ ...e, [k]: v || undefined }));
  // Linha digitada sem fabricante ("Core i7", "M3"): o fabricante vem junto
  const mudarLinhaCpu = (v: string) =>
    setEspec((e) => ({ ...e, cpuLinha: v || undefined, cpuFabricante: e.cpuFabricante || fabricanteDaLinha(v) || undefined }));
  const mudarCpuFabricante = (v: string) =>
    setEspec((e) => {
      const linhas = CPU_LINHAS[v];
      const manterLinha = !linhas || !e.cpuLinha || linhas.includes(e.cpuLinha);
      return { ...e, cpuFabricante: v || undefined, cpuLinha: manterLinha ? e.cpuLinha : undefined };
    });

  // Nome sugerido: acompanha tipo, marca, modelo e especificações enquanto a pessoa não editar
  const sugestao = nomeSugerido({ tipo: espec.tipo, marca, modelo, espec: categoria === 'hardware' ? espec : undefined });
  const [nomeManual, setNomeManual] = useState(origem.nome ?? '');
  const [nomeEditado, setNomeEditado] = useState(() => {
    const n = (origem.nome ?? '').trim();
    const sugerido = nomeSugerido({
      tipo: especInicial.tipo,
      marca: origem.marca,
      modelo: origem.modelo,
      espec: (origem.categoria ?? 'hardware') === 'hardware' ? especInicial : undefined,
    });
    return n !== '' && n !== sugerido;
  });
  const nome = nomeEditado ? nomeManual : sugestao;

  // 08/12: nome da máquina (computador e servidor): amarrado à tag até a pessoa escolher outro
  const comNomeMaquina = temNomeMaquina(categoria, espec.tipo, nome);
  const [nomeMaquinaLivre, setNomeMaquinaLivre] = useState(() => Boolean(cfOrigem[CHAVE.nomeMaquina] && cfOrigem[CHAVE.nomeMaquina] !== origem.tag));
  const [nomeMaquinaTexto, setNomeMaquinaTexto] = useState(cfOrigem[CHAVE.nomeMaquina] ?? '');
  const nomeMaquina = nomeMaquinaLivre && !emLote ? nomeMaquinaTexto : tag.trim();

  // Dados fiscais
  const [numeroNF, setNumeroNF] = useState(fiscalAtual?.numeroNF ?? '');
  const [chaveNfe, setChaveNfe] = useState(() => aplicarMascara('chave_nfe', fiscalAtual?.chaveAcesso44 ?? ''));
  const [valorCompra, setValorCompra] = useState<number | undefined>(fiscalAtual?.valorCompra || undefined);
  // Fase 8: fornecedor do cadastro; o texto antigo fica (e aparece) enquanto não houver vínculo
  const [fornecedorId, setFornecedorId] = useState(origem.fornecedorId ?? '');
  const [fornecedor] = useState(fiscalAtual?.fornecedor ?? '');
  const [novoFornecedor, setNovoFornecedor] = useState(false);
  const opcoesFornecedor = fornecedores.filter((f) => f.ativo || f.id === fornecedorId);
  // 22/12 (achado 5): cadastro novo começa SEM data de compra — não inventa "hoje"; vazio fica
  // vazio (a depreciação e o relatório contábil tratam como "sem data", fora da soma)
  const [dataAquisicao, setDataAquisicao] = useState(() => fiscalAtual?.dataAquisicao ?? '');
  // Garantia: com data de compra informada, sugere aquisição + 12 meses (acompanha até ser editada); sem data, vazia
  const [garantiaManual, setDataGarantia] = useState<string | null>(fiscalAtual?.dataGarantia ?? (ativo ? '' : null));
  const dataGarantia = garantiaManual ?? garantiaSugerida(dataAquisicao);
  const [suporteContato, setSuporteContato] = useState(fiscalAtual?.suporteContato ?? '');
  // 17/12: dados da nota vindos da planilha da ONKOS
  const [serieNF, setSerieNF] = useState(fiscalAtual?.serieNF ?? '');
  const [dataEmissaoNF, setDataEmissaoNF] = useState((fiscalAtual?.dataEmissaoNF ?? '').slice(0, 10));
  const [cnpjFornecedor, setCnpjFornecedor] = useState(() => aplicarMascara('cnpj', fiscalAtual?.cnpjFornecedor ?? ''));
  const [ipi, setIpi] = useState<number | undefined>(numeroFiscal(fiscalAtual?.ipi));
  const linkNfDrive = linkNotaDrive(fiscalAtual?.arquivoNFDrive);
  // 17/12: propriedade (próprio/alugado/comodato) — locação não é patrimônio da empresa
  const [propriedade, setPropriedade] = useState(cfOrigem[CHAVE_PROPRIEDADE] || 'Próprio');
  const [locadora, setLocadora] = useState(cfOrigem[CHAVE_LOCADORA] ?? '');
  const [fimLocacao, setFimLocacao] = useState((cfOrigem[CHAVE_FIM_LOCACAO] ?? '').slice(0, 10));
  const [conservacao, setConservacao] = useState(cfOrigem[CHAVE_CONSERVACAO] ?? '');
  const [patrimonioAntigo, setPatrimonioAntigo] = useState(cfOrigem[CHAVE_PATRIMONIO_ANTIGO] ?? '');

  // Segurança e SO: sugerido pela categoria, tipo e marca (Apple → macOS, servidor → Windows Server,
  // celular → Android/iOS) enquanto a pessoa não escolher outro
  const [soManual, setSistemaOperacional] = useState<string | null>(
    ativo ? ativo.sistemaOperacional ?? '' : origem.sistemaOperacional ?? null
  );
  const sistemaOperacional = soManual ?? soSugerido(categoria, espec.tipo, marca);
  const [bitlockerKey, setBitlockerKey] = useState(origem.bitlockerKey ?? '');

  // Campos personalizados (os estruturados acima não aparecem de novo aqui)
  // Limpeza (04/12): sem campos configuráveis; valores antigos são mantidos ao salvar
  const [customFields] = useState<Record<string, string>>(() => ({ ...cfOrigem }));

  // Fase 8: observações e nota fiscal (o arquivo só sobe ao salvar)
  const [observacoes, setObservacoes] = useState(origem.observacoes ?? '');
  const [notaFiscal, setNotaFiscal] = useState<File | null>(null);
  const [erroArquivo, setErroArquivo] = useState('');

  const tipos = categoria === 'software' ? [] : TIPOS_EQUIPAMENTO[categoria];
  // Periférico simples (mouse, teclado, kit, fone, webcam): a tag identifica; série opcional
  const tipoAtual = espec.tipo || '';
  // Celular: IMEI, memória, armazenamento e sistema; roteador/switch/telefone IP não têm IMEI
  const smartphone = ehSmartphone(categoria, tipoAtual);
  const tablet = ehTablet(categoria, tipoAtual);
  const temImei = smartphone || tablet || (categoria === 'telefonia' && !!imei);
  // 07/12: MAC só em quem vai para a rede (computador, celular, switch, impressora de rede...)
  const temMac = temMacDoTipo(categoria, tipoAtual) || !!mac.trim();
  const temSo = categoria === 'hardware' || smartphone;
  // Campos técnicos do tipo (switch: portas, PoE, IP; projetor: lumens, resolução...)
  const camposTipo = camposDoTipo(categoria, tipoAtual);
  const [tecnicos, setTecnicos] = useState<Record<string, string>>(() => tecnicosDe(cfOrigem));
  const mudarTecnico = (k: string, v: string) => setTecnicos((x) => ({ ...x, [k]: v }));
  const semSerieObrig = serieOpcional(categoria, tipoAtual);
  // Sugestões que aprendem com o inventário: marcas e modelos já cadastrados do mesmo tipo
  const mesmoTipo = (a: Asset) =>
    normalizarCategoria(a.categoria) === categoria && (!tipoAtual || (a.customFields?.[CHAVE.tipo] || a.nome).toLowerCase().includes(tipoAtual.toLowerCase().split(' ')[0]));
  const marcasUsadas = assets.filter(mesmoTipo).map((a) => a.marca.trim()).filter(Boolean);
  // 07/12: só fabricantes do tipo (switch → marcas de rede) e as já usadas nesse mesmo tipo
  const sugestoesMarca = [...new Set([...fabricantesDaCategoria(categoria, tipoAtual), ...marcasUsadas])];
  const modelosUsados = [
    ...new Set(
      assets
        .filter((a) => mesmoTipo(a) && marca.trim() && a.marca.trim().toLowerCase() === marca.trim().toLowerCase())
        .map((a) => a.modelo.trim())
        .filter(Boolean)
    ),
  ];
  // Tipo em lista; "Outro" abre um campo para digitar (o kit sai do próprio tipo)
  const [tipoOutro, setTipoOutro] = useState(() => !!espec.tipo && !tipos.includes(espec.tipo));
  const mudarTipo = (v: string) => {
    if (v === '__outro') {
      setTipoOutro(true);
      return mudarEspec('tipo', '');
    }
    setTipoOutro(false);
    mudarEspec('tipo', v === 'Outro' ? '' : v);
  };
  // Trocar a categoria limpa o tipo de outra categoria; no cadastro novo, rede/salas/impressão já vêm como uso geral
  const mudarCategoria = (c: CategoriaEquipamento | 'software') => {
    setCategoria(c);
    if (espec.tipo && !(c === 'software' ? [] : TIPOS_EQUIPAMENTO[c]).includes(espec.tipo)) {
      setTipoOutro(false);
      mudarEspec('tipo', '');
    }
    if (!ativo && c !== 'software') mudarUsoGeral(Boolean(infoCategoria(c)?.usoGeral));
  };
  // Mesmo marca e modelo de um ativo anterior: oferece fornecedor, valor e prazo de garantia dele
  const ultimoIgual = (() => {
    if (ativo || !marca.trim() || !modelo.trim()) return undefined;
    const igual = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase();
    const a = assets
      .filter((x) => igual(x.marca, marca) && igual(x.modelo, modelo) && (x.fornecedorId || x.fiscal?.valorCompra))
      .sort((x, y) => (y.fiscal?.dataAquisicao || '').localeCompare(x.fiscal?.dataAquisicao || ''))[0];
    if (!a) return undefined;
    const ini = a.fiscal?.dataAquisicao;
    const fim = a.fiscal?.dataGarantia;
    const meses =
      ini && fim ? Math.round((new Date(`${fim}T00:00:00`).getTime() - new Date(`${ini}T00:00:00`).getTime()) / (1000 * 60 * 60 * 24 * 30.44)) : 0;
    const jaIgual = fornecedorId === (a.fornecedorId || '') && valorCompra === (a.fiscal?.valorCompra || undefined);
    if (jaIgual) return undefined;
    return { a, meses: meses > 0 ? meses : 0, valor: a.fiscal?.valorCompra || 0, fornecedorNome: fornecedores.find((f) => f.id === a.fornecedorId)?.nome };
  })();
  const usarUltimoIgual = () => {
    if (!ultimoIgual) return;
    if (ultimoIgual.a.fornecedorId) setFornecedorId(ultimoIgual.a.fornecedorId);
    if (ultimoIgual.valor) setValorCompra(ultimoIgual.valor);
    if (ultimoIgual.meses) setDataGarantia(garantiaSugerida(dataAquisicao, ultimoIgual.meses));
  };
  const brlCurto = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  // Técnico só aparece quando há o que preencher (computador, celular ou um tipo com campos)
  const temTecnico = categoria === 'hardware' || smartphone || camposTipo.length > 0;
  const linhasCpu = CPU_LINHAS[espec.cpuFabricante || ''] || Object.values(CPU_LINHAS).flat();

  // Campos obrigatórios que faltam agora, por etapa (fonte única do Continuar,
  // do Salvar, do banner e dos pontos nas abas). Tipo só é exigido no cadastro
  // novo (era a regra do Continuar); na edição, ativo antigo sem tipo salva.
  const faltandoIdent: string[] = [];
  if (!categoria) faltandoIdent.push('categoria');
  if (!ativo && tipos.length > 0 && !tipoAtual.trim()) faltandoIdent.push('tipo');
  if (!marca.trim()) faltandoIdent.push('marca');
  if (modoLote !== 'kit' && !nome.trim()) faltandoIdent.push('nome');
  if (!tag.trim()) faltandoIdent.push('patrimônio');
  if (comNomeMaquina && !nomeMaquina.trim()) faltandoIdent.push('nome da máquina');
  if (!emLote && !semSerieObrig && !serialNumber.trim()) faltandoIdent.push('número de série');
  const erroCnpjAtual = erroCnpjFornecedor(cnpjFornecedor, fiscalAtual?.cnpjFornecedor);
  const faltasAtuais: { aba: AbaAtivo; texto: string }[] = [
    ...(faltandoIdent.length ? [{ aba: 'ident' as const, texto: `Identificação: ${faltandoIdent.join(', ')}` }] : []),
    ...(usoGeral && !localizacaoFisica.trim()
      ? [{ aba: 'custodia' as const, texto: 'Com quem / onde: local do equipamento de uso geral' }]
      : []),
    ...(erroCnpjAtual ? [{ aba: 'fiscal' as const, texto: `Fiscal e garantia: CNPJ do fornecedor: ${erroCnpjAtual}` }] : []),
  ];
  const abasComErro: AbaAtivo[] = mostrarFaltas
    ? faltasAtuais.map((f) => f.aba)
    : dupTag || dupSerie || dupCodigo
      ? ['ident']
      : [];

  // Aviso ao fechar com alterações não salvas
  const valores = JSON.stringify([tag, nome, categoria, marca, modelo, serialNumber, serviceTag, nomeMaquina, imei, mac, espec,
    localizacaoFisica, localId, setorId, custodianteId, usoGeral, unidadeId, guardado, tecnicos, numeroNF, chaveNfe, valorCompra, fornecedorId, fornecedor, dataAquisicao,
    dataGarantia, suporteContato, sistemaOperacional, bitlockerKey, customFields, observacoes,
    serieNF, dataEmissaoNF, cnpjFornecedor, ipi, conservacao, patrimonioAntigo, propriedade, locadora, fimLocacao, codigoEtiqueta]);
  const [valoresIniciais] = useState(valores);
  const itensPendentes =
    valores !== valoresIniciais || notaFiscal
      ? [ativo ? `Edição do ativo ${ativo.tag} não salva` : 'Ativo novo não cadastrado']
      : [];
  useRegistrarPendencias(ativo ? `ativo:${ativo.id}` : 'novo-ativo', itensPendentes);

  const fechar = () => {
    void confirmarDescarte(itensPendentes).then((ok) => ok && onClose());
  };

  const escolherNotaFiscal = (arquivo: File | undefined) => {
    if (!arquivo) return;
    const erro = validarArquivo(arquivo);
    setErroArquivo(erro || '');
    setNotaFiscal(erro ? null : arquivo);
  };

  /** customFields final: campos genéricos + Service Tag/IMEI/MAC + especificações */
  const montarCustomFields = (): Record<string, string> => {
    let cf: Record<string, string> = { ...customFields };
    const por = (chave: string, valor: string) => {
      if (valor.trim()) cf[chave] = valor.trim();
      else delete cf[chave];
    };
    por(CHAVE.serviceTag, serviceTag);
    por(CHAVE_PROPRIEDADE, propriedade);
    por(CHAVE_LOCADORA, propriedade === 'Próprio' ? '' : locadora);
    por(CHAVE_FIM_LOCACAO, propriedade === 'Próprio' ? '' : fimLocacao);
    por(CHAVE_CONSERVACAO, conservacao);
    // Em lote, cada unidade tem a sua etiqueta antiga: não replica
    por(CHAVE_PATRIMONIO_ANTIGO, emLote ? '' : patrimonioAntigo);
    por(CHAVE.nomeMaquina, comNomeMaquina ? nomeMaquina : '');
    // IMEI: só os dígitos quando a máscara entendeu; texto diferente fica como foi digitado
    if (temImei) por(CHAVE.imei, MASCARAS.imei.aceita.test(imei) ? soDigitos(imei) : imei);
    if (temMac) por(CHAVE.mac, mac);
    if (categoria === 'hardware' || smartphone) {
      // Sem mexer nas especificações, o texto antigo (ex.: "Intel Core i7 (10 cores…)") fica como estava
      if (JSON.stringify(espec) !== JSON.stringify(especInicial)) cf = gravarEspecificacoes(cf, espec);
    } else {
      por(CHAVE.tipo, espec.tipo || '');
    }
    // Só os campos do tipo escolhido (os de outro tipo, já gravados, ficam como estavam)
    for (const c of camposTipo) por(c.chave, tecnicos[c.chave] || '');
    return Object.fromEntries(Object.entries(cf).filter(([, v]) => v && v.trim()));
  };

  // Série gravada: só a digitada. Periférico simples sem série fica vazio de
  // verdade (não inventa 'S/N-<tag>'); o banco aceita série vazia/nula.
  const serieDe = (_t: string, s: string) => s.trim();

  // Lote 1: só fecha depois do banco confirmar; se recusar, o erro aparece aqui e nada se perde
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    // Cadastro novo só salva na última etapa: Enter num campo de etapa anterior
    // avança (validando) em vez de enviar o formulário e pular a etapa fiscal.
    // Na edição, salvar de qualquer etapa é o comportamento esperado.
    if (!ativo && aba !== 'fiscal') {
      const ordem = ABAS_ATIVO.map(([id]) => id).filter((id) => id !== 'tecnico' || temTecnico);
      if (validarEtapa(aba)) setAba(ordem[ordem.indexOf(aba) + 1] || 'fiscal');
      return;
    }
    // Campos obrigatórios por etapa (etapas ocultas não bloqueiam o envio do navegador).
    // O banner é derivado de faltasAtuais: corrigir o campo apaga o aviso na hora.
    if (faltasAtuais.length) {
      setMostrarFaltas(true);
      setErroSalvar(null);
      setAba(faltasAtuais[0].aba);
      return;
    }
    if (emLote) {
      if (custodianteId) {
        setAba('custodia');
        return setErroSalvar('No cadastro em sequência ou de kit, tudo entra no estoque: deixe o responsável em branco e entregue depois.');
      }
      if (!tagsLote) {
        setAba('ident');
        return setErroSalvar('Para cadastrar em sequência, a tag inicial precisa terminar em número (ex.: #0101).');
      }
      const series = tagsLote.map((t, i) => serieDe(t, seriesLote[i] || ''));
      if (!semSerieObrig && series.some((s) => !s)) {
        setAba('ident');
        return setErroSalvar('Informe o número de série de cada unidade.');
      }
      const seriesPreenchidas = series.filter(Boolean);
      if (new Set(seriesPreenchidas.map((s) => s.toUpperCase())).size !== seriesPreenchidas.length) {
        setAba('ident');
        return setErroSalvar('Há números de série repetidos na lista.');
      }
      for (let i = 0; i < tagsLote.length; i++) {
        const dup = erroDuplicadoAtivo(assets, tagsLote[i], series[i]);
        if (dup) {
          setAba('ident');
          return setErroSalvar(`${tagsLote[i]}: ${dup}`);
        }
      }
    }
    const duplicado = erroDuplicadoAtivo(
      assets,
      !ativo || tag.trim() !== ativo.tag ? tag : '',
      !ativo || serialNumber.trim() !== ativo.serialNumber ? serialNumber : '',
      ativo?.id
    );
    if (duplicado) {
      setAba('ident');
      setDupTag(/patrimônio/.test(duplicado));
      setDupSerie(/série/.test(duplicado));
      return setErroSalvar(duplicado);
    }
    // 23/12: código da etiqueta único (o banco confere também o imobilizado)
    const outroCodigo = emLote ? undefined : itemComCodigo(codigoEtiqueta, assets, [], ativo ? { tipo: 'ativo', id: ativo.id } : undefined);
    if (outroCodigo) {
      setAba('ident');
      setDupCodigo(true);
      return setErroSalvar(`Este código de etiqueta já está em outro equipamento (${outroCodigo.tag}).`);
    }
    setDupTag(false);
    setDupSerie(false);
    setDupCodigo(false);
    // Vazio limpa o código que existia; sem código e sem antes, nem vai ao banco
    const codigoFinal = emLote ? undefined : normalizarCodigo(codigoEtiqueta) || (ativo?.codigoEtiqueta ? '' : undefined);
    setErroSalvar(null);
    setMostrarFaltas(false);

    const cfFinal = montarCustomFields();
    const fiscal = {
      ...(fiscalAtual || {}),
      numeroNF: numeroNF.trim(),
      // Seção 9.3: a chave da NF-e é gravada só com os dígitos
      chaveAcesso44: soDigitos(chaveNfe),
      valorCompra: valorCompra ?? 0,
      // Com vínculo, o texto passa a ser o nome do cadastro; sem vínculo, fica o legado
      fornecedor: fornecedores.find((f) => f.id === fornecedorId)?.nome || fornecedor.trim(),
      dataAquisicao,
      dataGarantia,
      suporteContato: suporteContato.trim(),
      serieNF: serieNF.trim() || undefined,
      dataEmissaoNF: dataEmissaoNF || undefined,
      cnpjFornecedor: cnpjFornecedor.trim() || undefined,
      ipi,
    };

    // 07/12: campos do uso geral só vão ao banco quando usados (antes da migration as colunas não existem)
    const camposUsoGeral = {
      usoGeral: usoGeral || ativo?.usoGeral !== undefined ? usoGeral : undefined,
      unidadeId: unidadeId || (ativo?.unidadeId ? '' : undefined),
      // Fora do uso geral o local da lista sai (o texto do estoque fica em localizacaoFisica)
      localId: usoGeral && localId ? localId : ativo?.localId ? '' : undefined,
    };
    const statusUsoGeral = guardado ? 'disponivel' : 'em_uso';

    if (ativo) {
      // Mudou para uso geral: passa a "em operação"; voltou para pessoa: fica no estoque (exceto manutenção/baixa)
      const mudouTipo = usoGeral !== Boolean(ativo.usoGeral) && (ativo.status === 'em_uso' || ativo.status === 'disponivel');
      setSalvando(true);
      const falha = await editarAtivo(ativo.id, {
        ...camposUsoGeral,
        ...(mudouTipo ? { status: usoGeral ? ('em_uso' as const) : ('disponivel' as const) } : {}),
        tag: tag.trim(),
        nome: nome.trim(),
        categoria,
        marca: marca.trim(),
        modelo: modelo.trim(),
        serialNumber: serieDe(tag, serialNumber),
        localizacaoFisica: ativo.custodianteId ? ativo.localizacaoFisica : localizacaoFisica.trim() || LOCAL_PADRAO,
        setorId,
        sistemaOperacional: temSo ? sistemaOperacional.trim() || undefined : undefined,
        bitlockerKey: categoria === 'hardware' && !tablet && bitlockerKey.trim() ? bitlockerKey.trim() : undefined,
        fiscal,
        customFields: cfFinal,
        observacoes: observacoes.trim() || undefined,
        fornecedorId: fornecedorId || undefined,
        codigoEtiqueta: codigoFinal,
      });
      setSalvando(false);
      if (falha) return setErroSalvar(`Não foi possível salvar: ${falha}`);
      if (notaFiscal) void anexarArquivoAtivo(ativo.id, notaFiscal, 'nota_fiscal');
      onClose();
      return;
    }

    const today = isoLocal(new Date());

    // Cadastro em sequência ou kit: tudo no estoque, mesmo modelo, nota e valor; tag e série por unidade
    if (emLote && tagsLote) {
      setSalvando(true);
      const criados: Asset[] = [];
      for (let i = 0; i < tagsLote.length; i++) {
        const peca = pecasKit?.[i];
        const nomeUnidade = peca ? [peca.peca, marca.trim(), modelo.trim()].filter(Boolean).join(' ') : nome.trim();
        const { item: criado, erro } = await cadastrarAtivo({
          tag: tagsLote[i],
          nome: nomeUnidade,
          categoria,
          marca: marca.trim(),
          modelo: modelo.trim(),
          serialNumber: serieDe(tagsLote[i], seriesLote[i] || ''),
          localizacaoFisica: localizacaoFisica.trim() || LOCAL_PADRAO,
          setorId,
          ...camposUsoGeral,
          status: usoGeral ? statusUsoGeral : 'disponivel',
          fiscal,
          // Computador em sequência: o nome da máquina de cada unidade é a própria tag
          customFields: comNomeMaquina ? { ...cfFinal, [CHAVE.nomeMaquina]: tagsLote[i] } : cfFinal,
          observacoes: [observacoes.trim(), peca?.par ? `Kit com ${peca.peca === 'Teclado' ? ` e ${peca.par}` : ` e ${tagsLote[i]}`}` : ''].filter(Boolean).join(' — ') || undefined,
          fornecedorId: fornecedorId || undefined,
          historicoCustodia: [],
          historicoManutencao: [],
        });
        if (!criado) {
          setSalvando(false);
          return setErroSalvar(
            `${criados.length ? `Cadastrados ${criados.map((a) => a.tag).join(', ')}; ` : ''}não foi possível cadastrar ${tagsLote[i]}: ${erro || 'erro desconhecido'}`
          );
        }
        if (notaFiscal) void anexarArquivoAtivo(criado.id, notaFiscal, 'nota_fiscal');
        criados.push(criado);
      }
      setSalvando(false);
      onClose();
      if (onCriadosVarios) onCriadosVarios(criados);
      else if (onCriado) onCriado(criados[0]);
      return;
    }

    const custodian = employees.find((emp) => emp.id === custodianteId);
    const isEmUso = Boolean(custodian);

    // Seção 9.1/9.6: entregar já no cadastro passa pela confirmação do movimento
    let observacaoEntrega = 'Alocação inicial no cadastro do ativo';
    if (custodian) {
      const provisorio = { id: '', tag: tag.trim(), categoria, nome: nome.trim(), customFields: cfFinal };
      const aviso = avisoSegundoAtivo(provisorio, custodian.id, assets);
      const classe = classeDoAtivo(provisorio);
      const resposta = await confirmarMovimento({
        titulo: 'Cadastrar e entregar o equipamento',
        item: `${tag.trim()} · ${nome.trim()}`,
        de: 'Estoque (cadastro novo)',
        para: custodian.nome,
        efeitos: [
          'O equipamento é cadastrado com a situação "Em uso".',
          `A entrega para ${custodian.nome} fica registrada hoje no histórico de custódia.`,
        ],
        foraDoNexus: [
          `Entregar o equipamento a ${custodian.nome}.`,
          ...(classe === 'computador' ? ['Criar o usuário da pessoa no computador e incluir no MDM, se for o caso.'] : []),
          ...(classe === 'celular' ? ['Configurar a conta da pessoa no aparelho e incluir no MDM, se for o caso.'] : []),
        ],
        termo: exigeTermo(provisorio, settings.termoExige)
          ? `O termo de ${custodian.nome} ficará desatualizado até gerar o termo atualizado na ficha da pessoa (não bloqueia).`
          : 'Este item não exige termo.',
        justificativa: aviso ? { aviso } : undefined,
        desfazer: 'Dá para desfazer pela ficha do equipamento (Transferir custódia → devolver ao estoque).',
        confirmar: 'Cadastrar e entregar',
      });
      if (!resposta) return;
      if (resposta.justificativa) observacaoEntrega = `Alocação inicial no cadastro do ativo — justificativa: ${resposta.justificativa}`;
    }

    setSalvando(true);
    const { item: created, erro: falhaCadastro } = await cadastrarAtivo({
      tag: tag.trim(),
      nome: nome.trim(),
      categoria,
      marca: marca.trim(),
      modelo: modelo.trim(),
      serialNumber: serieDe(tag, serialNumber),
      localizacaoFisica: custodian ? `Home Office / Em posse de ${custodian.nome}` : localizacaoFisica.trim() || LOCAL_PADRAO,
      setorId,
      custodianteId: custodian?.id,
      ...camposUsoGeral,
      codigoEtiqueta: codigoFinal,
      status: usoGeral ? statusUsoGeral : isEmUso ? 'em_uso' : 'disponivel',
      dataEntregaAtual: isEmUso ? today : undefined,
      sistemaOperacional: temSo ? sistemaOperacional.trim() || undefined : undefined,
      bitlockerKey: categoria === 'hardware' && !tablet && bitlockerKey.trim() ? bitlockerKey.trim() : undefined,
      fiscal,
      customFields: cfFinal,
      observacoes: observacoes.trim() || undefined,
      fornecedorId: fornecedorId || undefined,
      historicoCustodia: custodian
        ? [
            {
              id: `cust-${tag.trim()}-${today}`,
              colaboradorId: custodian.id,
              colaboradorNome: custodian.nome,
              dataEntrega: today,
              observacoes: observacaoEntrega,
            },
          ]
        : [],
      historicoManutencao: [],
    });
    setSalvando(false);
    if (!created) return setErroSalvar(`Não foi possível cadastrar: ${falhaCadastro || 'erro desconhecido'}`);
    if (notaFiscal) void anexarArquivoAtivo(created.id, notaFiscal, 'nota_fiscal');

    onClose();
    if (onCriado) onCriado(created);
    else setSelectedAssetIdFor360(created.id);
  };

  // Continuar (ou Enter) valida só a etapa atual; clicar numa aba não valida
  // nada e não bloqueia a navegação — a validação completa é no Salvar.
  const validarEtapa = (atual: AbaAtivo): boolean => {
    if (faltasAtuais.some((f) => f.aba === atual)) {
      setMostrarFaltas(true);
      setErroSalvar(null);
      return false;
    }
    return true;
  };
  const painel = (id: AbaAtivo) => (aba === id ? 'space-y-3' : 'hidden');
  /* Lote 3 (item 3): 4 colunas desde tela média (md, o mesmo ponto da aba
     Técnico) — com o corte em 900px, janela entre 768 e 899px mostrava só o
     Técnico em 4 colunas e Identificação/Fiscal em 2; a janela continua g */
  const grade = 'grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4';
  const gradeTecnica = 'grid grid-cols-2 gap-3 md:grid-cols-4';
  const nfOriginal = duplicarDe?.anexos?.some((a) => a.categoria === 'nota_fiscal');

  return (
    <>
      <Janela
        tamanho="g"
        icone={duplicarDe ? <Copy className="ico" /> : <Package className="ico" />}
        titulo={ativo ? `Editar ativo ${ativo.tag}` : duplicarDe ? `Duplicar ativo ${duplicarDe.tag} (mesmo lote)` : 'Novo ativo patrimonial de T.I.'}
        subtitulo={
          ativo
            ? 'Corrija os dados do ativo. A custódia muda pelo botão "Transferir" da ficha.'
            : duplicarDe
              ? 'Mesmo modelo, especificações e compra. Preencha o que é único: série, Service Tag, IMEI.'
              : 'Patrimônio, dados fiscais e histórico de quem usa'
        }
        onFechar={fechar}
        faixa={
          <Abas
            rotulo="Etapas do cadastro"
            ativa={aba}
            onMudar={setAba}
            itens={ABAS_ATIVO.filter(([id]) => id !== 'tecnico' || temTecnico).map(([id, rotulo]) => ({
              id,
              rotulo,
              icone: abasComErro.includes(id) ? <span role="img" aria-label="com erro" className="h-2 w-2 rounded-full bg-red-600" /> : undefined,
            }))}
          />
        }
        rodape={
          <RodapeEtapas
            etapas={ABAS_ATIVO.map(([id]) => id).filter((id) => id !== 'tecnico' || temTecnico)}
            atual={aba}
            onMudar={setAba}
            editando={!!ativo}
            salvando={salvando}
            formId="form-ativo"
            rotuloFinal={ativo ? 'Salvar alterações' : emLote ? `Cadastrar ${tagsLote?.length || ''} ativos` : 'Cadastrar ativo'}
            onCancelar={fechar}
            onContinuar={validarEtapa}
          />
        }
      >
        {/* Mexer em qualquer campo apaga o erro da tentativa anterior (duplicado,
            lote, banco): ele não fica obsoleto na tela; Salvar revalida tudo */}
        <form
          id="form-ativo"
          noValidate
          onSubmit={handleSubmit}
          onChange={() => {
            if (erroSalvar) setErroSalvar(null);
          }}
          className="space-y-4"
        >
          {mostrarFaltas && faltasAtuais.length > 0 && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
              Preencha os campos obrigatórios (*) das etapas marcadas: {faltasAtuais.map((f) => f.texto).join('; ')}.
            </p>
          )}
          {erroSalvar && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
              {erroSalvar}
            </p>
          )}

          {/* Etapa 1 · Identificação */}
          <div className={painel('ident')}>
            <div className="cartao space-y-3 p-4">
              <TituloSecao icone={Laptop} cor={COR_ASSUNTO.equipamento}>Identificação</TituloSecao>
              {duplicarDe && (
                <p className="ajuda">
                  Copiado de {duplicarDe.tag}. O patrimônio sugerido é o próximo livre; número de série, Service Tag, IMEI, MAC, BitLocker e quem está
                  com ele ficam em branco.
                </p>
              )}
              <div className={grade}>
                <div>
                  <label htmlFor="ativo-categoria" className="rotulo"><IconeDado rotulo="Categoria" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Categoria *</label>
                  <select id="ativo-categoria" value={categoria} onChange={(e) => mudarCategoria(e.target.value as CategoriaEquipamento | 'software')} className="campo">
                    {CATEGORIAS_ATIVO.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.rotulo} ({c.exemplos})
                      </option>
                    ))}
                    {categoria === 'software' && <option value="software">Software / licença contratada</option>}
                  </select>
                  {categoria === 'periferico' && (
                    <p className="ajuda">Item com série e custódia individual é patrimônio aqui; fungível/de reposição vai para Acessórios (estoque por quantidade).</p>
                  )}
                </div>
                {tipos.length > 0 && (
                  <div>
                    <label htmlFor="ativo-tipo" className="rotulo"><IconeDado rotulo="Tipo" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Tipo *</label>
                    <select
                      id="ativo-tipo"
                      value={tipoOutro ? '__outro' : tipos.includes(espec.tipo || '') ? espec.tipo : ''}
                      onChange={(e) => mudarTipo(e.target.value)}
                      className="campo"
                    >
                      <option value="">Escolha…</option>
                      {gruposDeTipos(categoria).map((g) =>
                        g.grupo ? (
                          <optgroup key={g.grupo} label={g.grupo}>
                            {g.tipos.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </optgroup>
                        ) : (
                          g.tipos
                            .filter((t) => t !== 'Outro')
                            .map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))
                        )
                      )}
                      <option value="__outro">Outro (digitar)</option>
                    </select>
                    {tipoOutro && (
                      <input
                        aria-label="Qual tipo"
                        value={espec.tipo || ''}
                        onChange={(e) => mudarEspec('tipo', e.target.value)}
                        placeholder="Ex.: Leitor de código de barras"
                        className="campo mt-1"
                        autoFocus
                      />
                    )}
                  </div>
                )}
                <div>
                  <label htmlFor="ativo-marca" className="rotulo"><IconeDado rotulo="Marca / fabricante *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Marca / fabricante *</label>
                  <CampoSugestoes
                    id="ativo-marca"
                    value={marca}
                    onChange={setMarca}
                    sugestoes={sugestoesMarca}
                    placeholder={`Ex.: ${fabricantesDaCategoria(categoria, tipoAtual).slice(0, 3).join(', ')}`}
                  />
                </div>
                <div>
                  <label htmlFor="ativo-modelo" className="rotulo"><IconeDado rotulo="Modelo" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Modelo</label>
                  <CampoSugestoes
                    id="ativo-modelo"
                    value={modelo}
                    onChange={setModelo}
                    sugestoes={modelosUsados}
                    placeholder={modelosUsados[0] ? `Ex.: ${modelosUsados[0]}` : categoria === 'periferico' ? 'Ex.: MK120, M90' : categoria === 'hardware' ? 'Ex.: Latitude 5430' : 'Modelo do fabricante (como na etiqueta)'}
                  />
                  {modelosUsados.length > 0 && <p className="ajuda">Modelos já cadastrados desta marca aparecem ao digitar.</p>}
                </div>
                <div className="sm:col-span-2 md:col-span-3">
                  <label htmlFor="ativo-nome" className="rotulo"><IconeDado rotulo="Nome / descrição *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Nome / descrição *</label>
                  <input
                    id="ativo-nome"
                    type="text"
                    value={nome}
                    onChange={(e) => {
                      setNomeManual(e.target.value);
                      setNomeEditado(true);
                    }}
                    placeholder="Preenchido sozinho com tipo, marca, modelo e especificações"
                    className="campo"
                  />
                  {nomeEditado && sugestao && sugestao !== nomeManual.trim() ? (
                    <button type="button" onClick={() => setNomeEditado(false)} className="link mt-1 block text-left break-words">
                      Usar sugestão: {sugestao}
                    </button>
                  ) : (
                    !nomeEditado && <p className="ajuda">Sugerido automaticamente; edite se quiser.</p>
                  )}
                </div>
                <div>
                  <label htmlFor="ativo-tag" className="rotulo"><IconeDado rotulo="Patrimônio" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />{emLote ? 'Tag inicial *' : 'Patrimônio (tag) *'}</label>
                  <input id="ativo-tag" type="text" value={tag} aria-invalid={dupTag || undefined} onChange={(e) => { setTag(e.target.value); setDupTag(false); }} className={`campo font-mono font-semibold ${dupTag ? 'campo-invalido' : ''}`} />
                  {padraoTag && tagManual === null && !ativo && <p className="ajuda">Pelo padrão da empresa (Configurações › Patrimônio).</p>}
                </div>
                {comNomeMaquina && !emLote && (
                  <div>
                    <label htmlFor="ativo-maquina" className="rotulo"><IconeDado rotulo="Nome da máquina" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Nome da máquina *</label>
                    {nomeMaquinaLivre ? (
                      <input
                        id="ativo-maquina"
                        type="text"
                        value={nomeMaquinaTexto}
                        onChange={(e) => setNomeMaquinaTexto(e.target.value.toUpperCase())}
                        placeholder="Ex.: ACME-NB-0024"
                        className="campo font-mono"
                      />
                    ) : (
                      <div className="relative">
                        <input id="ativo-maquina" type="text" value={tag} readOnly aria-describedby="ativo-maquina-ajuda" className="campo bg-slate-50 pr-8 font-mono text-slate-600" />
                        <Link2 className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600" aria-hidden="true" />
                      </div>
                    )}
                    <p id="ativo-maquina-ajuda" className="ajuda">
                      {nomeMaquinaLivre ? 'Nome próprio da máquina. ' : 'Amarrado à tag: muda junto com ela. '}
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          if (!nomeMaquinaLivre && !nomeMaquinaTexto.trim()) setNomeMaquinaTexto(tag.trim());
                          setNomeMaquinaLivre(!nomeMaquinaLivre);
                        }}
                      >
                        {nomeMaquinaLivre ? 'Amarrar à tag' : 'Usar outro nome'}
                      </button>
                    </p>
                  </div>
                )}
                {!emLote && (
                  <div>
                    <label htmlFor="ativo-serie" className="rotulo"><IconeDado rotulo="Número de série" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Número de série{semSerieObrig ? ' (opcional)' : ' *'}</label>
                    <input id="ativo-serie" type="text" value={serialNumber} aria-invalid={dupSerie || undefined} onChange={(e) => { setSerialNumber(e.target.value); setDupSerie(false); }} placeholder={semSerieObrig ? 'A tag de patrimônio já identifica' : 'Ex.: CN084920M12'} className={`campo font-mono ${dupSerie ? 'campo-invalido' : ''}`} />
                  </div>
                )}
                {!emLote && (
                  <div>
                    <label htmlFor="ativo-codigo-etiqueta" className="rotulo"><IconeDado rotulo="Código da etiqueta" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Código da etiqueta</label>
                    <input id="ativo-codigo-etiqueta" type="text" value={codigoEtiqueta} maxLength={120} autoComplete="off" aria-invalid={dupCodigo || undefined} onChange={(e) => { setCodigoEtiqueta(e.target.value); setDupCodigo(false); }} className={`campo font-mono ${dupCodigo ? 'campo-invalido' : ''}`} />
                    <p className="ajuda">Código impresso por gráfica, se houver</p>
                  </div>
                )}
                {/* 17/12: estado de conservação e patrimônio antigo (vieram da planilha da ONKOS) */}
                <div>
                  <label htmlFor="ativo-conservacao" className="rotulo"><IconeDado rotulo="Estado de conservação" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Estado de conservação</label>
                  <select id="ativo-conservacao" value={conservacao} onChange={(e) => setConservacao(e.target.value)} className="campo">
                    <option value="">Não informado</option>
                    {comAtual([...ESTADOS_CONSERVACAO], conservacao).map((e) => (
                      <option key={e} value={e}>{e}</option>
                    ))}
                  </select>
                </div>
                {!emLote && (
                  <div>
                    <label htmlFor="ativo-patrimonio-antigo" className="rotulo"><IconeDado rotulo="Patrimônio antigo" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Patrimônio antigo</label>
                    <input id="ativo-patrimonio-antigo" type="text" value={patrimonioAntigo} onChange={(e) => setPatrimonioAntigo(e.target.value)} placeholder="Número da etiqueta anterior, se houver" className="campo font-mono" />
                  </div>
                )}
                {!ativo && (
                  <div>
                    <label htmlFor="ativo-qtd" className="rotulo"><IconeDado rotulo="Quantidade" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />{modoLote === 'kit' ? 'Quantidade de kits' : 'Quantidade'}</label>
                    <input id="ativo-qtd" type="number" min={1} max={MAX_LOTE} value={qtdLote} onChange={(e) => setQtdLote(e.target.value)} className="campo" />
                    <p className="ajuda min-h-[1.25em]">Cada unidade ganha uma tag.</p>
                  </div>
                )}
                {emLote && (
                  <div className="col-span-full rounded-lg border border-slate-200 p-3">
                    {emLote && (
                      <>
                        {modoLote === 'kit' && (
                          <fieldset>
                            <legend className="rotulo"><IconeDado rotulo="Patrimônio do kit" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Patrimônio do kit</legend>
                            <div className="grid grid-cols-3 gap-2">
                              {OPCOES_KIT.map(([v, titulo, sub]) => (
                                <button
                                  key={v}
                                  type="button"
                                  aria-pressed={numeracaoKit === v}
                                  onClick={() => setNumeracaoKit(v)}
                                  className={`rounded-lg border px-2.5 py-1.5 text-left text-sm ${numeracaoKit === v ? 'border-blue-600 bg-blue-50 text-blue-900' : 'border-slate-200 hover:bg-slate-50'}`}
                                >
                                  <strong className="block">{titulo}</strong>
                                  <span className="texto-aux">{sub}</span>
                                </button>
                              ))}
                            </div>
                          </fieldset>
                        )}
                        <p className="ajuda mt-2">
                          {modoLote === 'kit'
                            ? numeracaoKit === 'um'
                              ? 'Cada kit vira um ativo só, com um patrimônio. Mesma marca, modelo, nota e valor.'
                              : numeracaoKit === 'mesmo'
                                ? 'Teclado e mouse ganham o mesmo número com -T e -M. Cada peça vira um ativo.'
                                : 'Duas peças com tags seguidas, mesma marca, modelo, nota e valor. Cada uma vira um ativo com seu número.'
                            : 'Mesmo nome, marca, modelo, nota e valor; a tag segue em sequência a partir da tag inicial.'}{' '}
                          Tudo entra no estoque (disponível).
                        </p>
                        {tagsLote ? (
                          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {tagsLote.map((t, i) => (
                              <div key={i} className="flex items-center gap-2">
                                <span className="w-36 shrink-0 truncate text-sm">
                                  <strong className="font-mono">{t}</strong>
                                  {pecasKit?.[i] ? ` · ${pecasKit[i].peca === 'Kit teclado + mouse' ? 'Kit' : pecasKit[i].peca}` : ''}
                                </span>
                                <input
                                  aria-label={`Número de série de ${t}`}
                                  value={seriesLote[i] || ''}
                                  onChange={(e) =>
                                    setSeriesLote((s) => {
                                      const n = [...s];
                                      n[i] = e.target.value;
                                      return n;
                                    })
                                  }
                                  placeholder={semSerieObrig ? 'Série (opcional)' : 'Número de série *'}
                                  className="campo campo-sm font-mono"
                                />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="erro mt-2">A tag inicial precisa terminar em número (ex.: #0101) para gerar a sequência.</p>
                        )}
                      </>
                    )}
                  </div>
                )}
                {(!semSerieObrig || serviceTag) && (
                  <div>
                    <label htmlFor="ativo-service-tag" className="rotulo"><IconeDado rotulo="Service Tag / código expresso (opcional)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Service Tag / código expresso (opcional)</label>
                    <input id="ativo-service-tag" type="text" value={serviceTag} onChange={(e) => setServiceTag(e.target.value.toUpperCase())} placeholder="Ex.: 7HQK2M3" className="campo font-mono" />
                  </div>
                )}
                {temImei && (
                  <div>
                    <label htmlFor="ativo-imei" className="rotulo"><IconeDado rotulo="IMEI" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />IMEI</label>
                    <CampoMascara id="ativo-imei" tipo="imei" value={imei} onChange={setImei} />
                  </div>
                )}
                {temMac && (
                  <div>
                    <label htmlFor="ativo-mac" className="rotulo"><IconeDado rotulo="Endereço MAC" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Endereço MAC</label>
                    <CampoMascara id="ativo-mac" tipo="mac" value={mac} onChange={setMac} />
                  </div>
                )}
                {/* Fase 8: observações visíveis a quem vê o ativo */}
                <div className="sm:col-span-2 md:col-span-4">
                  <label htmlFor="ativo-observacoes" className="rotulo"><IconeDado rotulo="Observações" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Observações</label>
                  <textarea
                    id="ativo-observacoes"
                    rows={2}
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    placeholder="Ex.: tecla Enter com folga; acompanha carregador original."
                    className="campo"
                  />
                  <p className="ajuda">Visível para quem vê o ativo, inclusive o colaborador que está com ele.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Etapa 2 · Técnico */}
          <div className={painel('tecnico')}>
            <div className="cartao space-y-3 p-4">
              <TituloSecao icone={Cpu}>Especificações técnicas ({tipoAtual || rotuloCategoria(categoria)})</TituloSecao>
              {categoria === 'hardware' && !tablet && (
                <>
                  <div className={gradeTecnica}>
                    <div>
                      <label htmlFor="ativo-mem" className="rotulo"><IconeDado rotulo="Memória (GB)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Memória (GB)</label>
                      <CampoSugestoes
                        id="ativo-mem"
                        inputMode="numeric"
                        value={espec.memoriaGb || ''}
                        onChange={(v) => mudarEspec('memoriaGb', v.replace(/[^\d.,]/g, ''))}
                        sugestoes={MEMORIA_TAMANHOS}
                        placeholder="Ex.: 16"
                      />
                    </div>
                    <div>
                      <label htmlFor="ativo-mem-tipo" className="rotulo"><IconeDado rotulo="Tipo de memória" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Tipo de memória</label>
                      <select id="ativo-mem-tipo" value={espec.memoriaTipo || ''} onChange={(e) => mudarEspec('memoriaTipo', e.target.value)} className="campo">
                        <option value="">Não informado</option>
                        {comAtual(MEMORIA_TIPOS, espec.memoriaTipo).map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ativo-disco-tipo" className="rotulo"><IconeDado rotulo="Armazenamento" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Armazenamento</label>
                      <select id="ativo-disco-tipo" value={espec.discoTipo || ''} onChange={(e) => mudarEspec('discoTipo', e.target.value)} className="campo">
                        <option value="">Não informado</option>
                        {comAtual(DISCO_TIPOS, espec.discoTipo).map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ativo-disco-cap" className="rotulo"><IconeDado rotulo="Capacidade" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Capacidade</label>
                      <CampoSugestoes id="ativo-disco-cap" value={espec.discoCapacidade || ''} onChange={(v) => mudarEspec('discoCapacidade', v)} sugestoes={DISCO_CAPACIDADES} placeholder="Ex.: 512 GB" />
                    </div>
                    <div>
                      <label htmlFor="ativo-cpu-fab" className="rotulo"><IconeDado rotulo="Processador" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Processador</label>
                      <CampoSugestoes id="ativo-cpu-fab" value={espec.cpuFabricante || ''} onChange={mudarCpuFabricante} sugestoes={CPU_FABRICANTES} placeholder="Ex.: Intel" />
                    </div>
                    <div>
                      <label htmlFor="ativo-cpu-linha" className="rotulo"><IconeDado rotulo="Linha" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Linha</label>
                      <CampoSugestoes id="ativo-cpu-linha" value={espec.cpuLinha || ''} onChange={mudarLinhaCpu} sugestoes={linhasCpu} placeholder={`Ex.: ${linhasCpu[0] || 'Core i7'}`} />
                    </div>
                    <div className="col-span-2 md:col-span-1">
                      <label htmlFor="ativo-cpu-modelo" className="rotulo"><IconeDado rotulo="Modelo / geração" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Modelo / geração</label>
                      <input
                        id="ativo-cpu-modelo"
                        type="text"
                        value={espec.cpuModelo || ''}
                        onChange={(e) => mudarEspec('cpuModelo', e.target.value)}
                        placeholder={DICA_CPU_MODELO[espec.cpuFabricante || ''] || 'Ex.: 1265U'}
                        className="campo"
                      />
                    </div>
                    <div className="col-span-2 md:col-span-1">
                      <label htmlFor="ativo-so" className="rotulo"><IconeDado rotulo="Sistema operacional" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Sistema operacional</label>
                      <CampoSugestoes id="ativo-so" value={sistemaOperacional} onChange={setSistemaOperacional} sugestoes={SISTEMAS_OPERACIONAIS} placeholder="Ex.: Windows 11 Pro 64-bit" />
                    </div>
                    <div className="col-span-2 md:col-span-4">
                      <label htmlFor="ativo-bitlocker" className="rotulo"><IconeDado rotulo="Chave BitLocker / FileVault (opcional)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Chave BitLocker / FileVault (opcional)</label>
                      <input id="ativo-bitlocker" type="text" value={bitlockerKey} onChange={(e) => setBitlockerKey(e.target.value)} placeholder="Ex.: 419204-183029-482019-582019-..." className="campo font-mono" />
                      <p className="ajuda">Para desbloquear o disco criptografado numa emergência.</p>
                    </div>
                  </div>
                  <p className="ajuda">Sugestões ao digitar; qualquer outro valor é aceito. O nome do equipamento acompanha estes dados enquanto não for editado.</p>
                </>
              )}
              {tablet && (
                <div className={gradeTecnica}>
                  <div className="col-span-2">
                    <label htmlFor="ativo-tablet-so" className="rotulo"><IconeDado rotulo="Sistema" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Sistema</label>
                    <CampoSugestoes id="ativo-tablet-so" value={sistemaOperacional} onChange={setSistemaOperacional} sugestoes={['Android', 'iPadOS']} placeholder="Android ou iPadOS" />
                  </div>
                </div>
              )}
              {smartphone && (
                <div className={gradeTecnica}>
                  <div>
                    <label htmlFor="ativo-cel-mem" className="rotulo"><IconeDado rotulo="Memória (GB)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Memória (GB)</label>
                    <CampoSugestoes
                      id="ativo-cel-mem"
                      inputMode="numeric"
                      value={espec.memoriaGb || ''}
                      onChange={(v) => mudarEspec('memoriaGb', v.replace(/[^\d.,]/g, ''))}
                      sugestoes={['4', '6', '8', '12', '16']}
                      placeholder="Ex.: 8"
                    />
                  </div>
                  <div>
                    <label htmlFor="ativo-cel-disco" className="rotulo"><IconeDado rotulo="Armazenamento" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Armazenamento</label>
                    <CampoSugestoes
                      id="ativo-cel-disco"
                      value={espec.discoCapacidade || ''}
                      onChange={(v) => mudarEspec('discoCapacidade', v)}
                      sugestoes={['64 GB', '128 GB', '256 GB', '512 GB', '1 TB']}
                      placeholder="Ex.: 128 GB"
                    />
                  </div>
                  <div className="col-span-2">
                    <label htmlFor="ativo-cel-so" className="rotulo"><IconeDado rotulo="Sistema" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Sistema</label>
                    <CampoSugestoes id="ativo-cel-so" value={sistemaOperacional} onChange={setSistemaOperacional} sugestoes={['Android', 'iOS']} placeholder="Android ou iOS" />
                  </div>
                </div>
              )}
              {camposTipo.length > 0 && (
                <>
                  <div className={gradeTecnica}>
                    {camposTipo.map((c) => (
                      <CampoTecnicoForm key={c.chave} campo={c} valor={tecnicos[c.chave] || ''} onMudar={(v) => mudarTecnico(c.chave, v)} />
                    ))}
                  </div>
                  <p className="ajuda">Só os dados que importam para {tipoAtual.toLowerCase()}. Sugestões ao digitar; qualquer outro valor é aceito.</p>
                </>
              )}
              {categoria !== 'hardware' && !smartphone && camposTipo.length === 0 && (
                <p className="texto-aux">Escolha o tipo na identificação para ver as especificações dele.</p>
              )}
            </div>
          </div>

          {/* Etapa 3 · Custódia */}
          <div className={painel('custodia')}>
            <div className="cartao space-y-3 p-4">
              <TituloSecao icone={usoGeral ? Building2 : User} cor={COR_ASSUNTO.pessoa}>{usoGeral ? 'Onde fica' : 'Custódia e alocação'}</TituloSecao>
              {/* 07/12: equipamento de pessoa ou de uso geral (sala de reunião, rack, recepção) */}
              <fieldset className="space-y-1.5">
                <legend className="rotulo"><IconeDado rotulo="Fica com" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Fica com</legend>
                <div className="flex flex-wrap gap-2" role="radiogroup">
                  <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 ${!usoGeral ? 'border-blue-400 bg-blue-50' : 'border-slate-200'}`}>
                    <input type="radio" name="ativo-fica-com" checked={!usoGeral} onChange={() => mudarUsoGeral(false)} />
                    <User className="ico-sm text-slate-500" aria-hidden="true" />
                    Uma pessoa
                  </label>
                  <label
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${usoGeral ? 'border-blue-400 bg-blue-50' : 'border-slate-200'} ${travaUsoGeral ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                  >
                    <input type="radio" name="ativo-fica-com" checked={usoGeral} disabled={travaUsoGeral} onChange={() => mudarUsoGeral(true)} />
                    <Building2 className="ico-sm text-slate-500" aria-hidden="true" />
                    Uso geral (sala, rack, recepção)
                  </label>
                </div>
                <p className="ajuda">
                  {travaUsoGeral
                    ? 'Está com uma pessoa: devolva ao estoque (Transferir custódia) para torná-lo de uso geral.'
                    : usoGeral
                      ? 'Impressora, projetor, TV, caixa de som, switch, roteador: fica num local e todos podem abrir chamado dele.'
                      : 'Notebook, celular, monitor: entregue a uma pessoa, com termo e histórico de custódia.'}
                </p>
              </fieldset>
              <div className={grade}>
                {usoGeral && (
                  <>
                    <div className="sm:col-span-2">
                      {/* 09/12: local da lista da empresa (busca ou "+ Criar"); a unidade vem do local */}
                      <ComboLocal
                        id="ativo-local-uso"
                        rotulo="Local"
                        obrigatorio
                        valor={localId}
                        onMudar={(l) => {
                          setLocalId(l?.id || '');
                          setLocalizacaoFisica(l?.nome || '');
                          setUnidadeId(l?.unidadeId || '');
                        }}
                        locais={locaisApi.locais}
                        unidades={locaisApi.unidades.length ? locaisApi.unidades : unidades.filter((u) => u.ativo).map((u) => ({ id: u.id, nome: u.nome }))}
                        onCriar={locaisApi.criar}
                        unidadePadrao={unidadeId}
                      />
                      {!localId && localizacaoFisica.trim() && <p className="ajuda">Local atual: {localizacaoFisica}. Escolha na lista para ligar ao local.</p>}
                    </div>
                    {!ativo && (
                      <div>
                        <label htmlFor="ativo-situacao-uso" className="rotulo"><IconeDado rotulo="Situação" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Situação</label>
                        <select id="ativo-situacao-uso" value={guardado ? 'guardado' : 'operacao'} onChange={(e) => setGuardado(e.target.value === 'guardado')} className="campo">
                          <option value="operacao">Em operação (instalado)</option>
                          <option value="guardado">Em estoque</option>
                        </select>
                      </div>
                    )}
                  </>
                )}
                {!ativo && !usoGeral && entregaNoPasso && (
                  <div className="sm:col-span-2">
                    <span className="rotulo">Entregar para</span>
                    <p className="campo bg-slate-50">{entregaNoPasso}</p>
                    <p className="ajuda">Entra no estoque já escolhido no passo; a entrega (custódia e termo) é registrada ao clicar em "Registrar" no checklist.</p>
                  </div>
                )}
                {!ativo && !usoGeral && !entregaNoPasso && (
                  <div className="sm:col-span-2">
                    <label htmlFor="ativo-alocacao" className="rotulo"><IconeDado rotulo="Entregar para (opcional)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Entregar para (opcional)</label>
                    <select id="ativo-alocacao" value={custodianteId} onChange={(e) => setCustodianteId(e.target.value)} className="campo">
                      <option value="">Manter disponível no estoque de T.I.</option>
                      <optgroup label="Entregar a um colaborador">
                        {employees
                          .filter((emp) => emp.status === 'ativo')
                          .map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.nome} ({emp.cargo})
                            </option>
                          ))}
                      </optgroup>
                    </select>
                    {custodianteId && <p className="ajuda">Ao cadastrar, você confirma a entrega (de → para, termo e o que falta fazer).</p>}
                  </div>
                )}
                <div>
                  <label htmlFor="ativo-setor" className="rotulo"><IconeDado rotulo="Setor" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Setor</label>
                  <select id="ativo-setor" value={setorId} onChange={(e) => setSetorId(e.target.value)} className="campo">
                    {departments
                      .filter((d) => d.ativo || d.id === setorId)
                      .map((dep) => (
                        <option key={dep.id} value={dep.id}>
                          {dep.nome} ({dep.codigo})
                        </option>
                      ))}
                  </select>
                </div>
                {/* Fase 4: o campo existia no estado, mas não havia como preenchê-lo */}
                {!custodianteId && !usoGeral && (
                  <div className="sm:col-span-2">
                    <label htmlFor="ativo-localizacao" className="rotulo"><IconeDado rotulo="Localização física no estoque" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Localização física no estoque</label>
                    <input id="ativo-localizacao" type="text" value={localizacaoFisica} onChange={(e) => setLocalizacaoFisica(e.target.value)} placeholder={LOCAL_PADRAO} className="campo" />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Etapa 4 · Fiscal e garantia */}
          <div className={painel('fiscal')}>
            <div className="cartao space-y-3 p-4">
              <TituloSecao icone={Receipt} cor={COR_ASSUNTO.gasto}>Dados fiscais e garantia</TituloSecao>
              {!ativo && (!numeroNF.trim() || valorCompra === undefined) && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
                  Sem nota/valor informados: o que ficar em branco é gravado em branco (sem data de compra, sem garantia e sem valor), e o
                  equipamento fica fora do valor do patrimônio e da depreciação até completar. Preencha o que tiver.
                </p>
              )}
              {ultimoIgual && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
                  <span>
                    Último {ultimoIgual.a.marca} {ultimoIgual.a.modelo} ({ultimoIgual.a.tag}):{' '}
                    {[ultimoIgual.fornecedorNome, ultimoIgual.valor ? brlCurto(ultimoIgual.valor) : '', ultimoIgual.meses ? `garantia de ${ultimoIgual.meses} meses` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <button type="button" onClick={usarUltimoIgual} className="btn btn-sm btn-secundario">
                    Usar estes dados
                  </button>
                </div>
              )}
              {/* Lote 3: Fiscal pareada — valor/aquisição/garantia/IPI; fornecedor/suporte span2; CNPJ/chave span2; arquivo span2 */}
              <div className={grade}>
                <div>
                  <label htmlFor="ativo-propriedade" className="rotulo"><IconeDado rotulo="Propriedade" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Propriedade</label>
                  <select id="ativo-propriedade" value={propriedade} onChange={(e) => setPropriedade(e.target.value)} className="campo">
                    {comAtual([...PROPRIEDADES], propriedade).map((pr) => (
                      <option key={pr} value={pr}>{pr}</option>
                    ))}
                  </select>
                  {propriedade !== 'Próprio' && <p className="ajuda">Locação/comodato: o bem não é patrimônio da empresa.</p>}
                </div>
                {propriedade !== 'Próprio' && (
                  <>
                    <div>
                      <label htmlFor="ativo-locadora" className="rotulo"><IconeDado rotulo="Locadora / empresa" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Locadora / empresa</label>
                      <input id="ativo-locadora" type="text" value={locadora} onChange={(e) => setLocadora(e.target.value)} placeholder="Ex.: Simpress" className="campo" />
                    </div>
                    <div>
                      <label htmlFor="ativo-fim-locacao" className="rotulo"><IconeDado rotulo="Fim do contrato" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Fim do contrato</label>
                      <input id="ativo-fim-locacao" type="date" value={fimLocacao} onChange={(e) => setFimLocacao(e.target.value)} className="campo" />
                    </div>
                  </>
                )}
                <div>
                  <label htmlFor="ativo-nf" className="rotulo"><IconeDado rotulo="Número da nota fiscal (NF-e)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Número da nota fiscal (NF-e)</label>
                  <input id="ativo-nf" type="text" value={numeroNF} onChange={(e) => setNumeroNF(e.target.value)} placeholder="Ex.: 004821" className="campo" />
                  {linkNfDrive && (
                    <p className="ajuda">
                      <a href={linkNfDrive} target="_blank" rel="noopener noreferrer" className="link">Ver nota fiscal</a> (Google Drive)
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="ativo-nf-serie" className="rotulo"><IconeDado rotulo="Série da NF" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Série da NF</label>
                  <input id="ativo-nf-serie" type="text" value={serieNF} onChange={(e) => setSerieNF(e.target.value)} placeholder="Ex.: 1" className="campo" />
                </div>
                <div>
                  <label htmlFor="ativo-nf-emissao" className="rotulo"><IconeDado rotulo="Data de emissão da NF" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Data de emissão da NF</label>
                  <input id="ativo-nf-emissao" type="date" value={dataEmissaoNF} onChange={(e) => setDataEmissaoNF(e.target.value)} className="campo" />
                </div>
                <div>
                  <label htmlFor="ativo-valor" className="rotulo"><IconeDado rotulo="Valor de compra" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Valor de compra</label>
                  <CampoMoeda id="ativo-valor" valor={valorCompra} onMudar={setValorCompra} />
                </div>
                <div>
                  <label htmlFor="ativo-aquisicao" className="rotulo"><IconeDado rotulo="Data de aquisição" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Data de aquisição</label>
                  <input id="ativo-aquisicao" type="date" value={dataAquisicao} onChange={(e) => setDataAquisicao(e.target.value)} className="campo" />
                  {!ativo && !fiscalAtual?.dataAquisicao && <p className="ajuda min-h-[1.25em]">Data da nota fiscal. Em branco se não souber.</p>}
                </div>
                <div>
                  <label htmlFor="ativo-garantia" className="rotulo"><IconeDado rotulo="Fim da garantia" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Fim da garantia</label>
                  <input id="ativo-garantia" type="date" value={dataGarantia} onChange={(e) => setDataGarantia(e.target.value)} className="campo" />
                  {garantiaManual === null && dataGarantia && <p className="ajuda min-h-[1.25em]">Sugerida: aquisição + 12 meses. Ajuste se for diferente.</p>}
                </div>
                <div>
                  <label htmlFor="ativo-ipi" className="rotulo"><IconeDado rotulo="IPI" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />IPI</label>
                  <CampoMoeda id="ativo-ipi" valor={ipi} onMudar={setIpi} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="ativo-fornecedor" className="rotulo"><IconeDado rotulo="Fornecedor" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Fornecedor</label>
                  {/* Lote 1 (L1): fornecedor só do cadastro, com "+ Novo" na hora */}
                  <div className="flex gap-2">
                    <select id="ativo-fornecedor" value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} className="campo">
                      <option value="">Não informado</option>
                      {opcoesFornecedor.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.nome}
                          {f.ativo ? '' : ' (inativo)'}
                        </option>
                      ))}
                    </select>
                    <button type="button" onClick={() => setNovoFornecedor(true)} className="btn btn-secundario shrink-0">
                      <Plus /> Novo fornecedor
                    </button>
                  </div>
                  {!fornecedorId && fornecedor && (
                    <p className="mt-1 text-amber-800">
                      Registro antigo: "{fornecedor}" (texto). Escolha o fornecedor do cadastro para vincular.
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="ativo-suporte" className="rotulo"><IconeDado rotulo="Contato de suporte do fabricante" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Contato de suporte do fabricante</label>
                  <input id="ativo-suporte" type="text" value={suporteContato} onChange={(e) => setSuporteContato(e.target.value)} placeholder="Ex.: 0800 970 3355 (Dell ProSupport 24x7)" className="campo" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="ativo-cnpj-fornecedor" className="rotulo"><IconeDado rotulo="CNPJ do fornecedor (emitente da NF)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />CNPJ do fornecedor (emitente da NF)</label>
                  <CampoMascara id="ativo-cnpj-fornecedor" tipo="cnpj" value={cnpjFornecedor} onChange={setCnpjFornecedor} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="ativo-chave-nfe" className="rotulo"><IconeDado rotulo="Chave de acesso NF-e (44 dígitos)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Chave de acesso NF-e (44 dígitos)</label>
                  <CampoMascara id="ativo-chave-nfe" tipo="chave_nfe" value={chaveNfe} onChange={setChaveNfe} />
                </div>
                {/* Fase 8: arquivo da NF (PDF ou foto), enviado só ao salvar */}
                <div className="sm:col-span-2 md:col-span-4">
                  <label htmlFor="ativo-nf-arquivo" className="rotulo"><IconeDado rotulo="Arquivo da nota fiscal (PDF ou foto)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Arquivo da nota fiscal (PDF ou foto)</label>
                  <input id="ativo-nf-arquivo" type="file" accept={TIPOS_ARQUIVO_ACEITOS.join(',')} onChange={(e) => escolherNotaFiscal(e.target.files?.[0])} className="campo" />
                  {erroArquivo ? (
                    <p className="erro" role="alert">{erroArquivo}</p>
                  ) : (
                    <p className="ajuda">
                      {ativo?.anexos?.some((a) => a.categoria === 'nota_fiscal')
                        ? 'Este ativo já tem nota fiscal anexada; um novo arquivo fica junto dos anteriores.'
                        : nfOriginal
                          ? `O arquivo da nota de ${duplicarDe?.tag} não é copiado; anexe aqui se quiser a nota também neste ativo.`
                          : 'Até 10 MB. O arquivo fica no armazenamento privado e só a T.I. abre.'}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </form>
      </Janela>

      {novoFornecedor && <FornecedorFormModal onClose={() => setNovoFornecedor(false)} onSalvo={(f) => setFornecedorId(f.id)} />}
    </>
  );
};
