import React, { useRef, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { IconeDado } from '../ui/iconesDado.ts';
import { CATALOGO_LICENCAS } from '../../data/catalogoLicencas.ts';
import type { CategoriaDespesa, Contrato, FormaCobranca, FormaPagamento, Moeda, SoftwareLicense } from '../../types/index.ts';
import { Key, AlertCircle, Plus } from 'lucide-react';
import { Janela } from '../ui/Janela.tsx';
import { Abas } from '../ui/Abas.tsx';
import { RodapeEtapas } from '../ui/RodapeEtapas.tsx';
import { FornecedorFormModal } from '../fornecedores/FornecedorFormModal.tsx';
import { ContratoFormModal } from '../fornecedores/ContratoFormModal.tsx';
import { contratoVigente, nomeContrato } from '../../utils/contratos.ts';
import { formatDate, isoLocal } from '../../utils/formatters.ts';
import { erroLicenca } from '../../utils/licencas.ts';
import {
  ROTULO_CATEGORIA,
  ROTULO_FORMA_COBRANCA,
  ROTULO_FORMA_PAGAMENTO,
  formaCobrancaDe,
  nomesParecidos,
} from '../../utils/financeiro.ts';
import { avisar, confirmar } from '../ui/dialogo.tsx';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { PAGA_PELO_CONTRATO, concluirContratoNaHora } from '../../utils/licencaValores.ts';
import { enviarAnexoLicencaDb, idsFaturasDaLicencaDb, mensagemDeErro, validarArquivo } from '../../services/supabaseDb.ts';
import { CampoMoeda, CampoSugestoes } from '../ui/Campos.tsx';
import { FABRICANTES } from '../../utils/especificacoes.ts';

interface SoftwareFormModalProps {
  onClose: () => void;
  softwareToEdit?: SoftwareLicense | null;
  /** Seção 28: cadastro novo já com o fornecedor (atalho da ficha do fornecedor) */
  fornecedorInicial?: string;
  /** Atalho da admissão: devolve a licença criada para pré-selecionar no passo */
  onSalvo?: (licenca: SoftwareLicense) => void;
}

const CAMPO = 'campo';
const ROTULO = 'rotulo';
const TITULO = 'secao-titulo';
const ICONE_ROTULO = 'mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400';

type Escolha = FormaCobranca | 'novo_contrato';
// Duas etapas: o que é (com responsável e acesso) e como é pago
type AbaSoft = 'ident' | 'pagto';
const ABAS_SOFT: AbaSoft[] = ['ident', 'pagto'];

/**
 * Seção 6 · Cadastro de software/assinatura com fonte única do custo.
 * Identificação (aviso de nome repetido) → fabricante e fornecedor (quem cobra;
 * "comprado direto do fabricante") → "Como é pago?" (sem custo / cobrança própria /
 * contrato existente / criar contrato agora, já preenchido) → assentos → área.
 * Só fecha depois de o banco confirmar.
 */
export const SoftwareFormModal: React.FC<SoftwareFormModalProps> = ({ onClose, softwareToEdit, fornecedorInicial, onSalvo }) => {
  const {
    cadastrarLicenca,
    editarLicenca,
    editarContrato,
    cancelarFaturasDoCadastro,
    setSelectedSoftwareIdFor360,
    setSoftwareToEdit,
    fornecedores,
    contratos,
    licenses,
    departments,
    currentRole,
    employees,
  } = useApp();

  const isEditing = Boolean(softwareToEdit);
  const emUso = softwareToEdit?.colaboradoresIds.length || 0;
  // Contrato que hoje cobre a licença (qualquer tipo vigente com ela nos itens)
  const contratoAtual = softwareToEdit
    ? contratos.find((c) => contratoVigente(c) && c.itens.some((i) => i.licencaId === softwareToEdit.id))
    : undefined;

  const [nome, setNome] = useState(softwareToEdit?.nome || '');
  const [fabricante, setFabricante] = useState(softwareToEdit?.fabricante || '');
  const [compradoDireto, setCompradoDireto] = useState(!!softwareToEdit?.compradoDireto);
  const [chaveContrato, setChaveContrato] = useState(softwareToEdit?.chaveContrato || '');
  const [categoria, setCategoria] = useState<CategoriaDespesa>(softwareToEdit?.categoriaDespesa || 'software');
  const [fornecedorId, setFornecedorId] = useState(softwareToEdit?.fornecedorId || fornecedorInicial || '');
  const [novoFornecedor, setNovoFornecedor] = useState<string | null>(null); // nome sugerido
  const opcoesFornecedor = fornecedores.filter((f) => f.ativo || f.id === fornecedorId);
  const fornecedorLegado = !softwareToEdit?.fornecedorId ? softwareToEdit?.fornecedor : undefined;

  const [escolha, setEscolha] = useState<Escolha>(() => (softwareToEdit ? formaCobrancaDe(softwareToEdit, contratos) : 'propria'));
  const [contratoId, setContratoId] = useState(contratoAtual?.id || '');

  const [assentosTotais, setAssentosTotais] = useState<number>(softwareToEdit?.assentosTotais || 1);
  // Vazio (undefined) = ainda não informado; no cadastro novo começa vazio
  const [valorMensal, setValorMensal] = useState<number | undefined>(softwareToEdit ? (softwareToEdit.valorMensal ?? 0) : undefined);
  // Seção 26: dia do vencimento das faturas automáticas
  const [tipoCobranca, setTipoCobranca] = useState<'mensal' | 'anual'>(softwareToEdit?.tipoCobranca || 'mensal');
  const renovacaoInicial = softwareToEdit?.dataRenovacao || '';
  // Cadastro novo: renovação sugerida (hoje + 1 mês ou + 1 ano, pela periodicidade) e o dia do
  // vencimento acompanha o dia da renovação; ambos seguem a sugestão até a pessoa editar
  const [renovacaoManual, setDataRenovacao] = useState<string | null>(softwareToEdit ? renovacaoInicial : null);
  const [diaManual, setDiaVencimento] = useState<string | null>(softwareToEdit ? String(softwareToEdit.diaVencimento ?? 10) : null);
  const pg = softwareToEdit?.pagamento;
  const brlFmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  // Preço: por assento (total = assentos × valor do assento) ou valor fechado do plano
  const [porAssento, setPorAssento] = useState(!!pg?.precoPorAssento);
  const [valorAssento, setValorAssento] = useState<number | undefined>(pg?.valorAssento ?? undefined);
  // Por assento: dá para digitar o valor de cada assento OU o total da fatura (o assento sai da divisão)
  const [informarTotal, setInformarTotal] = useState(false);
  const nAssentos = Number(assentosTotais) || 0;
  const valorAssentoFinal =
    porAssento && informarTotal ? (valorMensal !== undefined && nAssentos > 0 ? Math.round((valorMensal / nAssentos) * 100) / 100 : undefined) : valorAssento;
  const valorTotal = porAssento
    ? informarTotal
      ? valorMensal
      : valorAssento === undefined
        ? undefined
        : Math.round(valorAssento * nAssentos * 100) / 100
    : valorMensal;
  const [moeda, setMoeda] = useState<Moeda>(pg?.moeda || 'BRL');
  const [valorMoeda, setValorMoeda] = useState<number | undefined>(pg?.valorMoeda ?? undefined);
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento | ''>(pg?.formaPagamento || '');
  const [cartaoFinal, setCartaoFinal] = useState(pg?.cartaoFinal || '');
  const [titular, setTitular] = useState(pg?.titular || '');
  const [renovacaoAutomatica, setRenovacaoAutomatica] = useState(pg?.renovacaoAutomatica ?? true);
  // Aviso de cancelamento: com renovação automática, sugere 30 dias (cadastro novo)
  const [avisoManual, setAvisoDias] = useState<string | null>(
    softwareToEdit ? (pg?.avisoCancelamentoDias != null ? String(pg.avisoCancelamentoDias) : '') : null
  );
  const avisoDias = avisoManual ?? (renovacaoAutomatica ? '30' : '');
  const [centroCusto, setCentroCusto] = useState(softwareToEdit?.centroCusto || '');
  const [jaCriada, setJaCriada] = useState('');
  // Responsável interno: quem recebe o aviso de renovação
  const [responsavelId, setResponsavelId] = useState(softwareToEdit?.responsavelId || '');
  const [tipoLicenciamento, setTipoLicenciamento] = useState<NonNullable<SoftwareLicense['tipoLicenciamento']>>(softwareToEdit?.tipoLicenciamento || 'assento');
  const [arquivoAnexo, setArquivoAnexo] = useState<File | null>(null);
  const [urlPainel, setUrlPainel] = useState(softwareToEdit?.urlPainel || '');
  const [observacoes, setObservacoes] = useState(softwareToEdit?.observacoes || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aba, setAba] = useState<AbaSoft>('ident');
  const [abasComErro, setAbasComErro] = useState<AbaSoft[]>([]);
  const [salvando, setSalvando] = useState(false);
  // Seção 28: modelo do catálogo; o fornecedor vem se já existir um com o nome do fabricante
  const usarModelo = (id: string) => {
    const m = CATALOGO_LICENCAS.find((x) => x.id === id);
    if (!m) return;
    setNome(m.nome);
    setFabricante(m.fabricante);
    setCategoria(m.categoria);
    setTipoCobranca(m.cobranca);
    const forn = fornecedores.find((f) => f.ativo && f.nome.toLowerCase().includes(m.fabricante.toLowerCase()));
    if (forn && !fornecedorId)
      void confirmar({
        titulo: `Já existe o fornecedor “${forn.nome}”`,
        mensagem: 'Usar esse cadastro como fornecedor desta licença?',
        confirmar: 'Usar esse fornecedor',
        cancelar: 'Não usar',
      }).then((ok) => ok && setFornecedorId(forn.id));
  };
  // Fabricante primeiro: os planos do catálogo dele aparecem na licença (texto livre continua valendo)
  const igualTxt = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const sugestoesFabricante = [...new Set([...CATALOGO_LICENCAS.map((m) => m.fabricante), ...FABRICANTES.software])];
  const planosDoFabricante = CATALOGO_LICENCAS.filter((m) => !fabricante.trim() || igualTxt(m.fabricante, fabricante));
  const modeloDoNome = CATALOGO_LICENCAS.find((m) => igualTxt(m.nome, nome));
  const mudarNome = (v: string) => {
    setNome(v);
    // Escolheu um plano do catálogo: preenche fabricante, categoria, cobrança e fornecedor (cadastro novo)
    const m = CATALOGO_LICENCAS.find((x) => igualTxt(x.nome, v));
    if (m && !isEditing) usarModelo(m.id);
  };
  // Trocar a periodicidade refaz as datas (próxima renovação e dia do vencimento); dá para ajustar depois
  const mudarPeriodicidade = (v: 'mensal' | 'anual') => {
    setTipoCobranca(v);
    setDataRenovacao(isEditing ? renovacaoSugerida(v) : null);
    setDiaVencimento(isEditing ? String(Number(renovacaoSugerida(v).slice(8, 10))) : null);
  };
  // Hoje + 1 mês (mensal) ou + 1 ano (anual)
  function renovacaoSugerida(ciclo: 'mensal' | 'anual'): string {
    const d = new Date();
    if (ciclo === 'anual') d.setFullYear(d.getFullYear() + 1);
    else d.setMonth(d.getMonth() + 1);
    return isoLocal(d);
  }
  // "Criar contrato agora": depois de gravar a licença, abre o contrato já preenchido
  const [contratoRascunho, setContratoRascunho] = useState<Partial<Contrato> | null>(null);
  const [licencaGravada, setLicencaGravada] = useState<{ licenca: SoftwareLicense; provisoria: boolean; faturasAntes: string[] } | null>(null);
  const itensDoContrato = useRef<Contrato['itens'] | null>(null);
  // Depois de um await, a função de editar precisa enxergar a licença recém-gravada
  const editarRef = useRef(editarLicenca);
  editarRef.current = editarLicenca;

  // Fechar com algo digitado pergunta antes de descartar
  const valores = JSON.stringify([nome, fabricante, compradoDireto, chaveContrato, categoria, fornecedorId, escolha, contratoId, assentosTotais,
    valorMensal, tipoCobranca, renovacaoManual, diaManual, porAssento, valorAssento, moeda, valorMoeda, formaPagamento, cartaoFinal, titular,
    renovacaoAutomatica, avisoManual, centroCusto, responsavelId, tipoLicenciamento, urlPainel, observacoes]);
  const [valoresIniciais] = useState(valores);
  const itensPendentes =
    !contratoRascunho && (valores !== valoresIniciais || arquivoAnexo)
      ? [softwareToEdit ? `Edição de ${softwareToEdit.nome} não salva` : 'Software novo não cadastrado']
      : [];
  useRegistrarPendencias(softwareToEdit ? `software:${softwareToEdit.id}` : 'novo-software', itensPendentes);
  const seDescartar = (depois: () => void) => {
    if (!salvando) void confirmarDescarte(itensPendentes).then((ok) => ok && depois());
  };
  const fechar = () => seDescartar(onClose);

  const parecidos = nomesParecidos(nome, licenses, softwareToEdit?.id);
  const contratosDoFornecedor = contratos.filter(
    (c) => c.status !== 'encerrado' && (!fornecedorId || c.fornecedorId === fornecedorId) && (!c.fim || c.fim >= isoLocal(new Date()))
  );
  const semCusto = escolha === 'sem_custo';
  const propria = escolha === 'propria';
  const comValor = propria || escolha === 'novo_contrato';
  const dataRenovacao = renovacaoManual ?? (propria ? renovacaoSugerida(tipoCobranca) : '');
  // Dia do vencimento = dia da renovação (em mês mais curto, o banco usa o último dia)
  const diaVencimento = diaManual ?? (dataRenovacao ? String(Number(dataRenovacao.slice(8, 10)) || 10) : '10');
  // Fornecedor pelo fabricante: liga ao cadastro parecido ou oferece cadastrar
  const fornecedorDoFabricante = !fornecedorId && fabricante.trim() ? nomesParecidos(fabricante, fornecedores.filter((f) => f.ativo))[0] : undefined;

  // "Comprado direto do fabricante": o fabricante é quem cobra
  const marcarDireto = (marcado: boolean) => {
    setCompradoDireto(marcado);
    if (!marcado || !fabricante.trim()) return;
    const achado = nomesParecidos(fabricante, fornecedores.filter((f) => f.ativo))[0];
    if (achado)
      void confirmar({
        titulo: `Já existe o fornecedor “${achado.nome}”`,
        mensagem: 'Usar esse cadastro como fornecedor desta licença?',
        confirmar: 'Usar esse fornecedor',
        cancelar: 'Não usar',
      }).then((ok) => ok && setFornecedorId(achado.id));
    else setNovoFornecedor(fabricante.trim());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    // Mostra o erro e leva à primeira etapa com problema
    const falha = (msg: string, etapa: AbaSoft) => {
      setErrorMsg(msg);
      setAbasComErro([etapa]);
      setAba(etapa);
    };
    const problema = erroLicenca(
      {
        nome,
        fornecedorId,
        assentosTotais: Number(assentosTotais),
        emUso,
        dataRenovacao,
        renovacaoMudou: dataRenovacao !== renovacaoInicial,
        pagaPorContrato: !propria,
        semCusto,
      },
      isoLocal(new Date())
    );
    if (problema) return falha(problema, /nome/.test(problema) ? 'ident' : 'pagto');
    if (escolha === 'contrato' && !contratoId) return falha('Escolha o contrato que paga este software (ou "Criar contrato agora").', 'pagto');
    if (formaPagamento === 'cartao' && cartaoFinal && !/^\d{4}$/.test(cartaoFinal)) return falha('Do cartão, informe só os 4 últimos dígitos.', 'pagto');
    if (urlPainel.trim() && !/^https?:\/\/\S+$/i.test(urlPainel.trim())) return falha('O endereço do painel deve começar com http:// ou https://.', 'ident');
    if ((propria || escolha === 'novo_contrato') && (valorTotal === undefined || valorTotal < 0)) return falha(porAssento ? 'Informe o valor por assento (R$).' : 'Informe o valor (R$).', 'pagto');
    // Fornecedor da licença diferente do fornecedor do contrato escolhido
    const contratoEscolhido = contratos.find((c) => c.id === contratoId);
    if (escolha === 'contrato' && contratoEscolhido && fornecedorId && contratoEscolhido.fornecedorId !== fornecedorId) {
      const ok = (await confirmar('O contrato escolhido é de outro fornecedor. Usar o fornecedor do contrato neste software?'));
      if (!ok) return;
      setFornecedorId(contratoEscolhido.fornecedorId);
    }
    // Deixou de ser pago por contrato: tira a licença dos contratos de licenciamento vigentes (faturas antigas ficam)
    const sairDeContratos =
      escolha !== 'contrato' && escolha !== 'novo_contrato' && softwareToEdit
        ? contratos.filter((c) => contratoVigente(c) && c.tipo === 'licenciamento' && c.itens.some((i) => i.licencaId === softwareToEdit.id))
        : [];
    if (
      sairDeContratos.length &&
      !(await confirmar({
        titulo: `Tirar o software do contrato ${sairDeContratos.map(nomeContrato).join(', ')}?`,
        mensagem:
          'Ao salvar, ele deixa de constar nos itens do contrato; as faturas já lançadas continuam lá.\n\nDá para desfazer: edite o software de novo e escolha "Por um contrato existente".',
        confirmar: 'Tirar do contrato',
        cancelar: 'Voltar',
      }))
    )
      return;
    setErrorMsg(null);
    setAbasComErro([]);

    const fornecedorFinal = escolha === 'contrato' && contratoEscolhido ? contratoEscolhido.fornecedorId : fornecedorId;
    // "Criar contrato agora": até o contrato ser salvo, o valor fica na própria licença (senão se perde
    // ao fechar a janela do contrato). Quem já era pago por contrato continua assim.
    const provisoria = escolha === 'novo_contrato' && !(softwareToEdit && formaCobrancaDe(softwareToEdit, contratos) === 'contrato');
    const comCusto = propria || provisoria;
    const dados = {
      nome: nome.trim(),
      fornecedor: fornecedores.find((f) => f.id === fornecedorFinal)?.nome || '',
      fornecedorId: fornecedorFinal || undefined,
      fabricante: fabricante.trim() || undefined,
      compradoDireto,
      chaveContrato: chaveContrato.trim(),
      assentosTotais: Number(assentosTotais),
      formaCobranca: (provisoria ? 'propria' : escolha === 'novo_contrato' ? 'contrato' : escolha) as FormaCobranca,
      // Fora da cobrança própria, custo e renovação vêm do contrato (ou não existem): guarda zerado
      valorMensal: comCusto ? Number(valorTotal) || 0 : 0,
      tipoCobranca: comCusto ? tipoCobranca : ('mensal' as const),
      diaVencimento: Math.min(31, Math.max(1, Number(diaVencimento) || 10)),
      dataRenovacao: provisoria ? dataRenovacao || renovacaoSugerida(tipoCobranca) : propria || semCusto ? dataRenovacao : '',
      pagamento: comCusto
        ? {
            moeda,
            valorMoeda: moeda !== 'BRL' ? valorMoeda : undefined,
            formaPagamento: formaPagamento || undefined,
            cartaoFinal: formaPagamento === 'cartao' ? cartaoFinal || undefined : undefined,
            titular: titular.trim() || undefined,
            renovacaoAutomatica,
            avisoCancelamentoDias: avisoDias === '' ? undefined : Number(avisoDias),
            // Preço por assento: o total segue o número de assentos (ajuste na ficha recalcula)
            precoPorAssento: porAssento || undefined,
            valorAssento: porAssento ? valorAssentoFinal : undefined,
          }
        : undefined,
      categoriaDespesa: categoria,
      centroCusto: centroCusto.trim() || undefined,
      responsavelId: responsavelId || undefined,
      tipoLicenciamento,
      anexoCaminho: softwareToEdit?.anexoCaminho,
      anexoNome: softwareToEdit?.anexoNome,
      urlPainel: urlPainel.trim() || undefined,
      observacoes: observacoes.trim() || undefined,
    };

    setSalvando(true);
    // Faturas que já existiam: só as que nascerem até o contrato ser salvo podem ser canceladas
    let faturasAntes: string[] = [];
    if (provisoria && softwareToEdit) {
      try {
        faturasAntes = await idsFaturasDaLicencaDb(softwareToEdit.id);
      } catch (err) {
        setSalvando(false);
        return setErrorMsg(`Não foi possível salvar: ${mensagemDeErro(err)}`);
      }
    }
    // Já cadastrado numa tentativa que falhou depois (contrato ou anexo): continua no mesmo, sem criar outro
    let licencaId = softwareToEdit?.id || jaCriada;
    if (licencaId) {
      const falha = await editarLicenca(licencaId, dados);
      if (falha) {
        setSalvando(false);
        return setErrorMsg(`Não foi possível salvar: ${falha}`);
      }
    } else {
      const { item, erro } = await cadastrarLicenca({ ...dados, colaboradoresIds: [] });
      if (!item) {
        setSalvando(false);
        return setErrorMsg(`Não foi possível cadastrar: ${erro || 'erro desconhecido'}`);
      }
      licencaId = item.id;
      setJaCriada(item.id);
    }

    // Liga ao contrato escolhido / tira dos antigos
    for (const c of sairDeContratos) {
      const falha = await editarContrato(c.id, { itens: c.itens.filter((i) => i.licencaId !== licencaId) });
      if (falha) {
        setSalvando(false);
        return setErrorMsg(`Software salvo, mas não saiu do contrato anterior: ${falha}`);
      }
    }
    if (escolha === 'contrato' && contratoEscolhido && !contratoEscolhido.itens.some((i) => i.licencaId === licencaId)) {
      const falha = await editarContrato(contratoEscolhido.id, { itens: [...contratoEscolhido.itens, { licencaId }] });
      if (falha) {
        setSalvando(false);
        return setErrorMsg(`Software salvo, mas não foi incluído no contrato: ${falha}`);
      }
    }
    // Anexo do cadastro (contrato/NF): sobe depois de gravar, com a licença já tendo id
    if (arquivoAnexo) {
      try {
        const caminho = await enviarAnexoLicencaDb(licencaId, arquivoAnexo);
        const falha = await editarRef.current(licencaId, { anexoCaminho: caminho, anexoNome: arquivoAnexo.name });
        if (falha) throw new Error(falha);
      } catch (err) {
        setSalvando(false);
        return setErrorMsg(`Software salvo, mas o anexo não subiu: ${mensagemDeErro(err)}`);
      }
    }
    setSalvando(false);
    const gravada: SoftwareLicense = { ...dados, id: licencaId, assentosAlocados: emUso, colaboradoresIds: softwareToEdit?.colaboradoresIds || [] };

    if (escolha === 'novo_contrato') {
      // Vale também nos processos (onSalvo): o contrato abre antes de devolver a licença
      setLicencaGravada({ licenca: gravada, provisoria, faturasAntes });
      setContratoRascunho({
        fornecedorId: fornecedorFinal,
        tipo: 'licenciamento',
        descricao: nome.trim(),
        itens: [{ licencaId }],
        valor: Number(valorTotal) || 0,
        periodicidade: tipoCobranca,
        inicio: isoLocal(new Date()),
        fim: dataRenovacao || undefined,
        categoriaDespesa: categoria,
        centroCusto: centroCusto.trim() || undefined,
      });
      return;
    }
    concluir(gravada);
  };

  function concluir(licenca: SoftwareLicense) {
    if (onSalvo && !isEditing) {
      onSalvo(licenca);
      onClose();
      return;
    }
    onClose();
    setSelectedSoftwareIdFor360(licenca.id);
  }

  // Só o contrato salvo, com esta licença nos itens, tira o custo dela
  const depoisDoContrato = async () => {
    if (!licencaGravada) return onClose();
    let { licenca } = licencaGravada;
    const { id } = licenca;
    const r = await concluirContratoNaHora({
      provisoria: licencaGravada.provisoria,
      licencaId: id,
      itens: itensDoContrato.current,
      passarAoContrato: () => editarRef.current(id, PAGA_PELO_CONTRATO),
      cancelarFaturas: () => cancelarFaturasDoCadastro(id, licencaGravada.faturasAntes),
    });
    const comoPassar = 'Para passar ao contrato, edite o software e escolha "Por um contrato existente".';
    const ficou = 'O software ficou com cobrança própria e o valor informado.';
    if (r === 'contrato') licenca = { ...licenca, ...PAGA_PELO_CONTRATO };
    else if (r === 'nao_salvo') await avisar({ titulo: 'Contrato não salvo', mensagem: `${ficou} Para passar ao contrato, edite o software.` });
    else if (r === 'sem_o_software') await avisar({ titulo: 'O contrato foi salvo sem este software', mensagem: `${ficou} ${comoPassar}` });
    else if (r !== 'sem_mudanca' && r.falha === 'software') await avisar({ titulo: 'O contrato foi salvo, mas o software continua com cobrança própria', mensagem: `${r.mensagem}\n\n${comoPassar}` });
    else if (r !== 'sem_mudanca') {
      licenca = { ...licenca, ...PAGA_PELO_CONTRATO };
      await avisar({ titulo: 'Confira as faturas deste software', mensagem: `${r.mensagem}\n\nO software passou ao contrato, mas a fatura própria deste mês pode ter ficado em aberto: cancele-a para não contar em dobro.` });
    }
    concluir(licenca);
  };

  if (contratoRascunho) {
    return (
      <ContratoFormModal
        contrato={null}
        inicial={contratoRascunho}
        onSalvo={(itens) => {
          itensDoContrato.current = itens;
        }}
        onClose={() => void depoisDoContrato()}
      />
    );
  }
  const painel = (id: AbaSoft) => (aba === id ? 'space-y-4' : 'hidden');

  return (
    <>
      <Janela
        tamanho="g"
        icone={<Key className="ico" />}
        titulo={isEditing ? `Editar ${softwareToEdit?.nome}` : 'Novo software / assinatura'}
        subtitulo="Identificação, acesso, cobrança e assentos"
        onFechar={fechar}
        faixa={
          <Abas
            rotulo="Etapas do cadastro"
            ativa={aba}
            onMudar={setAba}
            itens={ABAS_SOFT.map((id) => ({
              id,
              rotulo: id === 'ident' ? 'Identificação' : 'Cobrança e assentos',
              icone: abasComErro.includes(id) ? <span role="img" aria-label="com erro" className="h-2 w-2 rounded-full bg-red-600" /> : undefined,
            }))}
          />
        }
        rodape={
          <RodapeEtapas
            etapas={ABAS_SOFT}
            atual={aba}
            onMudar={setAba}
            editando={isEditing}
            salvando={salvando}
            formId="form-software"
            rotuloFinal={escolha === 'novo_contrato' ? 'Cadastrar e criar contrato' : isEditing ? 'Salvar alterações' : 'Cadastrar'}
            onCancelar={fechar}
          />
        }
      >
        <form id="form-software" noValidate onSubmit={handleSubmit} onChange={() => { setAbasComErro([]); setErrorMsg(null); }} className="space-y-4">
          {errorMsg && (
            <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
              <AlertCircle className="ico text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Etapa 1 · Identificação */}
          <div className={painel('ident')}>
            <div className="cartao space-y-2 p-4">
              <h3 className={TITULO}>Identificação</h3>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                {/* Fabricante primeiro; a licença sugere os planos dele (ou aceita digitar) */}
                <div>
                  <label htmlFor="licenca-fabricante" className={ROTULO}><IconeDado rotulo="Fabricante" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Fabricante (opcional)</label>
                  <CampoSugestoes id="licenca-fabricante" value={fabricante} onChange={setFabricante} sugestoes={sugestoesFabricante} placeholder="Quem faz o software (opcional)" className={CAMPO} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="licenca-nome" className={ROTULO}><IconeDado rotulo="Licença / plano *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Licença / plano *</label>
                  <CampoSugestoes
                    id="licenca-nome"
                    required
                    value={nome}
                    onChange={mudarNome}
                    sugestoes={planosDoFabricante.map((m) => m.nome)}
                    placeholder={planosDoFabricante[0] ? `Ex.: ${planosDoFabricante[0].nome}` : 'Ex.: Figma Professional, ChatGPT Team'}
                    className={CAMPO}
                  />
                  {modeloDoNome ? (
                    <p className="ajuda">
                      {modeloDoNome.descricao}. Categoria e cobrança preenchidas; assentos, valor e renovação são seus.
                    </p>
                  ) : (
                    !isEditing && <p className="ajuda">Escolha um plano da lista ou digite o nome, se não estiver nela.</p>
                  )}
                  {parecidos.length > 0 && (
                    <div className="mt-1 space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                      <p>Já existe parecido:</p>
                      {parecidos.map((l) => (
                        <p key={l.id} className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{l.nome}</span>
                          {l.status === 'inativa' && <span>(inativo — reative em vez de criar outro)</span>}
                          <button
                            type="button"
                            onClick={() =>
                              seDescartar(() => {
                                setSoftwareToEdit(null);
                                onClose();
                                setSelectedSoftwareIdFor360(l.id);
                              })
                            }
                            className="link"
                          >
                            Abrir
                          </button>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="licenca-categoria" className={ROTULO}><IconeDado rotulo="Categoria" className={ICONE_ROTULO} />Categoria</label>
                  <select id="licenca-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaDespesa)} className={CAMPO}>
                    {(['software', 'ia', 'nuvem', 'servicos', 'outros'] as CategoriaDespesa[]).map((c) => (
                      <option key={c} value={c}>{ROTULO_CATEGORIA[c]}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Antes era a 3ª aba: setor que paga, onde administra e observações */}
            <div className="cartao space-y-2 p-4">
              <h3 className={TITULO}>Acesso e observações</h3>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor="licenca-cc" className={ROTULO}><IconeDado rotulo="Setor" className={ICONE_ROTULO} />Setor que paga</label>
                  <CampoSugestoes id="licenca-cc" value={centroCusto} onChange={setCentroCusto} sugestoes={departments.map((d) => d.nome)} placeholder="Custo geral de T.I., se vazio" className={CAMPO} />
                </div>
                <div className="lg:col-span-2">
                  <label htmlFor="licenca-painel" className={ROTULO}><IconeDado rotulo="Painel de administração (URL)" className={ICONE_ROTULO} />Painel de administração (URL)</label>
                  <input id="licenca-painel" type="url" value={urlPainel} onChange={(e) => setUrlPainel(e.target.value)} placeholder="https://admin.microsoft.com" className={CAMPO} />
                </div>
                <div>
                  <label htmlFor="licenca-chave" className={ROTULO}><IconeDado rotulo="Chave / ID da assinatura" className={ICONE_ROTULO} />Chave / ID da assinatura</label>
                  <input id="licenca-chave" type="text" value={chaveContrato} onChange={(e) => setChaveContrato(e.target.value)} placeholder="Opcional" className={`${CAMPO} font-mono`} />
                </div>
                <div>
                  <label htmlFor="licenca-responsavel" className={ROTULO}><IconeDado rotulo="Responsável" className={ICONE_ROTULO} />Responsável interno</label>
                  <select id="licenca-responsavel" value={responsavelId} onChange={(e) => setResponsavelId(e.target.value)} className={CAMPO}>
                    <option value="">T.I. (padrão)</option>
                    {employees.filter((e) => e.status !== 'desligado').map((e) => (
                      <option key={e.id} value={e.id}>{e.nome}</option>
                    ))}
                  </select>
                  <p className="ajuda">Quem recebe o aviso de renovação.</p>
                </div>
                <div>
                  <label htmlFor="licenca-tipo-lic" className={ROTULO}><IconeDado rotulo="Tipo de licenciamento" className={ICONE_ROTULO} />Tipo de licenciamento</label>
                  <select id="licenca-tipo-lic" value={tipoLicenciamento} onChange={(e) => setTipoLicenciamento(e.target.value as typeof tipoLicenciamento)} className={CAMPO}>
                    <option value="assento">Por assento (pessoa)</option>
                    <option value="dispositivo">Por dispositivo</option>
                    <option value="ilimitada">Ilimitada</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="licenca-anexo" className={ROTULO}><IconeDado rotulo="Anexo" className={ICONE_ROTULO} />Anexo (contrato ou NF)</label>
                  <input
                    id="licenca-anexo"
                    type="file"
                    className={CAMPO}
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      const erro = f ? validarArquivo(f) : null;
                      if (erro) setErrorMsg(erro);
                      setArquivoAnexo(erro ? null : f);
                    }}
                  />
                  <p className="ajuda">{softwareToEdit?.anexoNome ? `Atual: ${softwareToEdit.anexoNome}. Escolher outro substitui.` : 'Opcional; sobe ao salvar.'}</p>
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label htmlFor="licenca-obs" className={ROTULO}><IconeDado rotulo="Observações" className={ICONE_ROTULO} />Observações</label>
                  <textarea id="licenca-obs" rows={2} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} className={`${CAMPO} p-3`} />
                </div>
              </div>
            </div>
          </div>
          {/* Etapa 2 · Quem cobra e como é pago */}
          <div className={painel('pagto')}>
            <div className="cartao space-y-2 p-4">
              <h3 className={TITULO}>Fornecedor</h3>
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input type="checkbox" checked={compradoDireto} onChange={(e) => marcarDireto(e.target.checked)} disabled={!fabricante.trim()} />
                Comprado direto do fabricante {fabricante.trim() ? `(${fabricante.trim()})` : '(preencha o fabricante)'}
              </label>
              <div>
                <label htmlFor="licenca-fornecedor" className={ROTULO}><IconeDado rotulo="Fornecedor" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Fornecedor{semCusto ? '(opcional)' : '*'}</label>
                <div className="flex gap-2">
                  <select id="licenca-fornecedor" value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} className={CAMPO}>
                    <option value="">Escolha…</option>
                    {opcoesFornecedor.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome}
                        {f.ativo ? '' : ' (inativo)'}
                      </option>
                    ))}
                  </select>
                  <button type="button" onClick={() => setNovoFornecedor(compradoDireto ? fabricante.trim() : '')} className="btn btn-secundario shrink-0">
                    <Plus /> Novo
                  </button>
                </div>
                {!fornecedorId && fabricante.trim() ? (
                  <p className="ajuda">
                    {fornecedorDoFabricante ? (
                      <button type="button" className="link" onClick={() => setFornecedorId(fornecedorDoFabricante.id)}>
                        Usar {fornecedorDoFabricante.nome} (mesmo nome do fabricante)
                      </button>
                    ) : (
                      <button type="button" className="link" onClick={() => setNovoFornecedor(fabricante.trim())}>
                        Cadastrar {fabricante.trim()} como fornecedor
                      </button>
                    )}{' '}
                    ou escolha a revenda que cobra.
                  </p>
                ) : (
                  <p className="ajuda">Quem emite a cobrança: a revenda ou o próprio fabricante.</p>
                )}
                {fornecedorLegado && !fornecedorId && (
                  <p className="mt-1 text-amber-800">Registro antigo: "{fornecedorLegado}" (texto). Escolha o fornecedor do cadastro.</p>
                )}
              </div>
            </div>

            <div className="cartao space-y-3 p-4">
              <h3 className={TITULO}>Cobrança</h3>
              {/* Ordem de preenchimento, em linhas de 4 colunas: 1) como é pago 2) quanto 3) quando 4) como se paga */}
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="licenca-forma" className={ROTULO}><IconeDado rotulo="Forma de cobrança *" className={ICONE_ROTULO} />Forma de cobrança *</label>
                  <select id="licenca-forma" value={escolha} onChange={(e) => setEscolha(e.target.value as Escolha)} className={CAMPO}>
                    {(['propria', 'contrato', 'novo_contrato', 'sem_custo'] as Escolha[]).map((op) => (
                      <option key={op} value={op}>
                        {op === 'novo_contrato' ? 'Criar contrato agora' : op === 'contrato' ? 'Por um contrato existente' : ROTULO_FORMA_COBRANCA[op]}
                      </option>
                    ))}
                  </select>
                  <p className="ajuda">
                    {escolha === 'sem_custo' && 'Gratuito: sem valor nem faturas.'}
                    {escolha === 'propria' && 'Cobrança própria: valor, renovação e faturas ficam no próprio software.'}
                    {escolha === 'contrato' && 'Faturado no contrato: o valor mora no contrato (não soma duas vezes); aqui ficam só os assentos.'}
                    {escolha === 'novo_contrato' && 'Ao salvar, abre o contrato já preenchido. Até o contrato ser salvo, o valor fica no próprio software.'}
                  </p>
                </div>
                {escolha === 'contrato' && (
                  <div className="sm:col-span-2">
                    <label htmlFor="licenca-contrato" className={ROTULO}><IconeDado rotulo="Contrato *" className={ICONE_ROTULO} />Contrato *</label>
                    <select id="licenca-contrato" value={contratoId} onChange={(e) => setContratoId(e.target.value)} className={CAMPO}>
                      <option value="">Escolha…</option>
                      {contratosDoFornecedor.map((c) => (
                        <option key={c.id} value={c.id}>
                          {nomeContrato(c)}
                          {c.fim ? ` (até ${formatDate(c.fim)})` : ''}
                        </option>
                      ))}
                    </select>
                    {fornecedorId && contratosDoFornecedor.length === 0 && <p className="ajuda">Nenhum contrato vigente deste fornecedor. Use "Criar contrato agora".</p>}
                  </div>
                )}
              </div>

              {/* 2) Quanto: periodicidade → assentos → tipo de preço → valor (o valor depende dos três) */}
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                {comValor && (
                  <div>
                    <label htmlFor="licenca-cobranca" className={ROTULO}><IconeDado rotulo="Periodicidade" className={ICONE_ROTULO} />Periodicidade</label>
                    <select id="licenca-cobranca" value={tipoCobranca} onChange={(e) => mudarPeriodicidade(e.target.value as 'mensal' | 'anual')} className={CAMPO}>
                      <option value="mensal">Mensal</option>
                      <option value="anual">Anual</option>
                    </select>
                  </div>
                )}
                <div>
                  <label htmlFor="licenca-assentos" className={ROTULO}><IconeDado rotulo="Total de assentos *" className={ICONE_ROTULO} />Total de assentos *</label>
                  {isEditing ? (
                    <>
                      <input id="licenca-assentos" type="number" value={assentosTotais} readOnly aria-readonly="true" className={`${CAMPO} bg-slate-50 font-mono font-semibold`} />
                      <p className="ajuda">{emUso} em uso. Para mudar, use "Ajustar total de assentos" na ficha.</p>
                    </>
                  ) : (
                    <>
                      <input id="licenca-assentos" type="number" min={Math.max(1, emUso)} required value={assentosTotais} onChange={(e) => setAssentosTotais(Number(e.target.value))} className={`${CAMPO} font-mono font-semibold`} />
                      <p className="ajuda">Quantas pessoas podem usar.</p>
                    </>
                  )}
                </div>
                {comValor && (
                  <div>
                    <label htmlFor="licenca-preco" className={ROTULO}><IconeDado rotulo="Preço" className={ICONE_ROTULO} />Preço</label>
                    <select
                      id="licenca-preco"
                      value={porAssento ? 'assento' : 'fechado'}
                      onChange={(e) => {
                        const novo = e.target.value === 'assento';
                        // Troca preservando o total: fechado → por assento divide; por assento → fechado mantém o total
                        if (novo && valorMensal !== undefined && Number(assentosTotais) > 0) setValorAssento(Math.round((valorMensal / Number(assentosTotais)) * 100) / 100);
                        if (!novo && valorTotal !== undefined) setValorMensal(valorTotal);
                        setInformarTotal(false);
                        setPorAssento(novo);
                      }}
                      className={CAMPO}
                    >
                      <option value="fechado">Valor fechado (total do plano)</option>
                      <option value="assento">Por assento</option>
                    </select>
                  </div>
                )}
                {comValor && (
                  <div>
                    {/* O seletor fica na linha do rótulo: o campo de valor alinha com os vizinhos */}
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="licenca-valor" className={` whitespace-nowrap`}>
                        <IconeDado rotulo="Valor" className={ICONE_ROTULO} />
                        Valor/{tipoCobranca === 'anual' ? 'ano' : 'mês'} *
                      </label>
                      {porAssento && (
                        <span className="mb-1 inline-flex shrink-0 rounded-md bg-slate-100 p-0.5 text-xs leading-4" role="group" aria-label="O que digitar">
                          {[
                            { v: false, r: 'Assento' },
                            { v: true, r: 'Total' },
                          ].map((o) => (
                            <button
                              key={o.r}
                              type="button"
                              aria-pressed={informarTotal === o.v}
                              onClick={() => {
                                if (o.v === informarTotal) return;
                                // Troca preservando a conta: o que estava calculado vira o valor digitado
                                if (o.v) setValorMensal(valorTotal);
                                else setValorAssento(valorAssentoFinal);
                                setInformarTotal(o.v);
                              }}
                              className={`rounded px-1.5 py-px font-medium ${informarTotal === o.v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                            >
                              {o.r}
                            </button>
                          ))}
                        </span>
                      )}
                    </div>
                    {porAssento && !informarTotal ? (
                      <CampoMoeda key="assento" id="licenca-valor" required valor={valorAssento} onMudar={setValorAssento} className={CAMPO} />
                    ) : (
                      <CampoMoeda key="total" id="licenca-valor" required valor={valorMensal} onMudar={setValorMensal} className={CAMPO} />
                    )}
                    {porAssento && valorTotal !== undefined && (
                      <p className="ajuda">
                        {informarTotal ? (
                          <>
                            Total: ÷ {nAssentos} = <strong>{brlFmt(valorAssentoFinal || 0)}</strong> por assento
                            {valorAssentoFinal !== undefined && Math.round(valorAssentoFinal * nAssentos * 100) / 100 !== valorTotal ? ' (arredondado)' : ''}
                          </>
                        ) : (
                          <>
                            Por assento: × {nAssentos} = <strong>{brlFmt(valorTotal)}</strong> no total
                          </>
                        )}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 3) Quando: datas e renovação */}
              {comValor && (
                <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label htmlFor="licenca-renovacao" className={ROTULO}>
                      <IconeDado rotulo="Data" className={ICONE_ROTULO} />
                      {escolha === 'novo_contrato' ? 'Fim do contrato' : 'Próxima renovação *'}
                    </label>
                    <input id="licenca-renovacao" type="date" required={propria} value={dataRenovacao} onChange={(e) => setDataRenovacao(e.target.value)} className={CAMPO} />
                    {dataRenovacao && dataRenovacao < isoLocal(new Date()) && (
                      <p className="ajuda text-amber-800">Data no passado: a licença entra como vencida, para regularizar/renovar.</p>
                    )}
                  </div>
                  {propria && (
                    <>
                      <div>
                        <label htmlFor="licenca-dia-venc" className={ROTULO}><IconeDado rotulo="Dia do vencimento" className={ICONE_ROTULO} />Dia do vencimento</label>
                        <input id="licenca-dia-venc" type="number" min={1} max={31} value={diaVencimento} onChange={(e) => setDiaVencimento(e.target.value)} className={CAMPO} />
                      </div>
                      <div>
                        <label htmlFor="licenca-renova" className={ROTULO}><IconeDado rotulo="Renovação" className={ICONE_ROTULO} />Renovação</label>
                        <select id="licenca-renova" value={renovacaoAutomatica ? 'auto' : 'manual'} onChange={(e) => setRenovacaoAutomatica(e.target.value === 'auto')} className={CAMPO}>
                          <option value="auto">Automática (renova sozinha)</option>
                          <option value="manual">Manual (precisa renovar)</option>
                        </select>
                      </div>
                      {renovacaoAutomatica && (
                        <div>
                          <label htmlFor="licenca-aviso" className={ROTULO}><IconeDado rotulo="Avisar para cancelar" className={ICONE_ROTULO} />Avisar para cancelar (dias antes)</label>
                          <input id="licenca-aviso" type="number" min={0} value={avisoDias} onChange={(e) => setAvisoDias(e.target.value)} placeholder="Ex.: 30" className={CAMPO} />
                        </div>
                      )}
                      <p className="ajuda !mt-0 sm:col-span-2 lg:col-span-4">
                        {renovacaoManual === null ? 'Datas preenchidas pela periodicidade (ajuste se precisar). ' : ''}A fatura é gerada sozinha 30 dias antes de cada vencimento.
                      </p>
                    </>
                  )}
                </div>
              )}

              {/* 4) Como se paga */}
              {propria && (
                <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label htmlFor="licenca-moeda" className={ROTULO}><IconeDado rotulo="Moeda" className={ICONE_ROTULO} />Moeda</label>
                    <select id="licenca-moeda" value={moeda} onChange={(e) => setMoeda(e.target.value as Moeda)} className={CAMPO}>
                      <option value="BRL">Real (R$)</option>
                      <option value="USD">Dólar (US$)</option>
                      <option value="EUR">Euro (€)</option>
                    </select>
                  </div>
                  {moeda !== 'BRL' && (
                    <div>
                      <label htmlFor="licenca-vmoeda" className={ROTULO}><IconeDado rotulo="Moeda" className={ICONE_ROTULO} />Valor em {moeda}</label>
                      <CampoMoeda id="licenca-vmoeda" simbolo={moeda === 'USD' ? 'US$' : moeda === 'EUR' ? '€' : 'R$'} valor={valorMoeda} onMudar={setValorMoeda} className={CAMPO} />
                    </div>
                  )}
                  <div>
                    <label htmlFor="licenca-pgto" className={ROTULO}><IconeDado rotulo="Forma de pagamento" className={ICONE_ROTULO} />Forma de pagamento</label>
                    <select id="licenca-pgto" value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value as FormaPagamento | '')} className={CAMPO}>
                      <option value="">Não informada</option>
                      {Object.entries(ROTULO_FORMA_PAGAMENTO).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </div>
                  {/* Seção 17 (decisão 2): o suporte não vê cartão nem titular */}
                  {formaPagamento === 'cartao' && currentRole !== 'ti_suporte' && (
                    <div>
                      <label htmlFor="licenca-cartao" className={ROTULO}><IconeDado rotulo="Cartão (4 últimos dígitos)" className={ICONE_ROTULO} />Cartão (4 últimos dígitos)</label>
                      <input id="licenca-cartao" inputMode="numeric" maxLength={4} value={cartaoFinal} onChange={(e) => setCartaoFinal(e.target.value.replace(/\D/g, ''))} className={`${CAMPO} font-mono`} />
                    </div>
                  )}
                  {formaPagamento && currentRole !== 'ti_suporte' && (
                    <div>
                      <label htmlFor="licenca-titular" className={ROTULO}><IconeDado rotulo="Titular do pagamento" className={ICONE_ROTULO} />Titular do pagamento</label>
                      <input id="licenca-titular" value={titular} onChange={(e) => setTitular(e.target.value)} placeholder="Opcional" className={CAMPO} />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

        </form>
      </Janela>

      {novoFornecedor !== null && (
        <FornecedorFormModal nomeInicial={novoFornecedor || undefined} onClose={() => setNovoFornecedor(null)} onSalvo={(f) => setFornecedorId(f.id)} />
      )}
    </>
  );
};
