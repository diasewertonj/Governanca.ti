import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { formatDate, formatCurrency } from '../../utils/formatters.ts';
import { garantiaEfetiva } from '../../utils/contratos.ts';
import { licencaAtiva, seloRenovacao } from '../../utils/licencas.ts';
import { isoLocal } from '../../utils/formatters.ts';
import { imprimirTabela } from '../../utils/imprimirTabela.ts';
import { assentosOciosos, fonteCustoLicenca, ROTULO_FORMA_COBRANCA } from '../../utils/financeiro.ts';
import { totaisEquipamentos } from '../../utils/exportarInventario.ts';
import { ROTULO_AQUISICOES_RECENTES, textoForaDoValorAtual } from '../../utils/patrimonio.ts';
import { ExportarInventario } from './ExportarInventario.tsx';
import { ImportarLicencas } from './ImportarLicencas.tsx';
import { ImportarCadastros } from '../importacao/ImportarCadastros.tsx';
import { QrCodeLabelsModal } from './QrCodeLabelModal.tsx';
import { ATALHOS_FUTURO, dentroDoPeriodo, usePeriodo } from '../ui/FiltroPeriodo.tsx';
import type { Asset, Contrato, SoftwareLicense } from '../../types/index.ts';
import { EstoqueAcessorios } from './EstoqueAcessorios.tsx';
import { Building2, Copy, Download, Printer, LayoutGrid, List, MapPin, Upload, Key, Pencil, Plus, QrCode, ShieldAlert, ShieldCheck, User, Wrench, Archive, Laptop, X } from 'lucide-react';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { ROTULO_CONTAGEM_EQUIPAMENTOS, agruparAtivos, agruparPorLocal, contagemEquipamentos, grupoPorLocal, ondeFica, rotuloSituacao } from '../../utils/usoGeral.ts';
import { Numero } from '../gestao/pecas.tsx';
import { COR_ASSUNTO } from '../ui/CartaoInfo.tsx';
import { NewAssetModal } from './NewAssetModal.tsx';
import { MenuAcoes } from '../ui/MenuAcoes.tsx';
import { FormBaixa } from './FormBaixa.tsx';
import { avisar } from '../ui/dialogo.tsx';
import { motivoSemBaixa } from '../../utils/cicloVida.ts';
import { CHAVE } from '../../utils/especificacoes.ts';
import { soDigitos } from '../../utils/mascaras.ts';
import { Abas } from '../ui/Abas.tsx';
import { Busca, CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { MarcadorEquipamento } from '../ui/iconeEquipamento.ts';
import { CATEGORIAS_ATIVO, normalizarCategoria, type CategoriaEquipamento } from '../../utils/categoriasAtivo.ts';

/** Seção 6: Inventário › Hardware (equipamentos e acessórios) ou Softwares e licenças */
const origemCurta = (lic: SoftwareLicense, contratos: Contrato[]) => {
  const f = fonteCustoLicenca(lic, contratos);
  return f.forma === 'contrato' && f.contrato ? `pelo contrato ${f.contrato.numero || f.contrato.descricao}` : ROTULO_FORMA_COBRANCA[f.forma];
};

const SELO_STATUS_ATIVO: Record<string, string> = {
  em_uso: 'selo-info',
  disponivel: 'selo-ok',
  descartado: 'selo-neutro',
  manutencao: 'selo-atencao',
};

type Categoria = 'todos' | CategoriaEquipamento | 'acessorios_tab';

// 07/12 (modelo A): uma aba por categoria; "com pessoa / uso geral" e "por local / lista" viram filtros de qualquer aba
// Rótulos curtos e abas que quebram linha: nenhuma fica escondida
const ABAS_HARDWARE: { id: Categoria; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' },
  ...CATEGORIAS_ATIVO.map((c) => ({ id: c.id, rotulo: c.curto })),
  { id: 'acessorios_tab', rotulo: 'Acessórios em estoque' },
];
const infoAba = (id: Categoria) => CATEGORIAS_ATIVO.find((c) => c.id === id);

// 07/12 (mix A+B): em qualquer aba, lista ou cartões por setor, pessoa ou local
type Visao = 'lista' | 'setor' | 'pessoa' | 'local';
const VISOES = [
  ['lista', 'Lista', List],
  ['setor', 'Por setor', Building2],
  ['pessoa', 'Por pessoa', User],
  ['local', 'Por local', MapPin],
] as const;
const ICONE_VISAO = { setor: Building2, pessoa: User, local: MapPin, lista: LayoutGrid } as const;
const COR_VISAO = { setor: COR_ASSUNTO.fornecedor, pessoa: COR_ASSUNTO.pessoa, local: COR_ASSUNTO.local, lista: COR_ASSUNTO.equipamento } as const;

export const AssetsView: React.FC<{ modo?: 'hardware' | 'softwares'; abaInicial?: string }> = ({ modo = 'hardware', abaInicial }) => {
  const {
    assets,
    licenses,
    employees,
    setSelectedAssetIdFor360,
    setSelectedSoftwareIdFor360,
    setSoftwareModalOpen,
    setSoftwareToEdit,
    setSelectedEmployeeIdFor360,
    setSelectedAssetForQrCode,
    currentRole,
    contratos,
    fornecedores,
    settings,
    departments,
  } = useApp();

  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const softwares = modo === 'softwares';

  const [categoryFilter, setCategoryFilter] = useState<Categoria>('todos');
  const [statusFilter, setStatusFilter] = useState<string>('ativos');
  // 07/12: com pessoa x uso geral e visão por local ou lista, em qualquer aba
  const [vinculoFilter, setVinculoFilter] = useState<'todos' | 'pessoa' | 'uso_geral'>('todos');
  const [visao, setVisao] = useState<Visao>('lista');
  // Clique no título de um cartão: a lista mostra só aquele setor, pessoa ou local
  const [grupoSel, setGrupoSel] = useState<{ visao: Visao; chave: string; titulo: string } | null>(null);
  const { unidades, estoque } = useRecursos();
  const [garantiaFilter, setGarantiaFilter] = useState<string>('todas');
  const [searchTerm, setSearchTerm] = useState('');
  const [showNewAssetModal, setShowNewAssetModal] = useState(false);
  const [duplicarDe, setDuplicarDe] = useState<Asset | null>(null);
  const [baixaDe, setBaixaDe] = useState<Asset | null>(null);
  const [novoAcessorio, setNovoAcessorio] = useState(false);
  const [mostrarDesativados, setMostrarDesativados] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [importando, setImportando] = useState(false);
  // Lote 2: importar equipamentos (onboarding abre direto) e etiquetas QR em lote
  const [importandoEquipamentos, setImportandoEquipamentos] = useState(abaInicial === 'importar');
  const [etiquetas, setEtiquetas] = useState<Asset[] | null>(null);
  // Softwares: filtro pela data de renovação (mês, ano ou de/até)
  const { periodo: periodoRenovacao, seletor: seletorRenovacao } = usePeriodo('todos', ['todos', ...ATALHOS_FUTURO]);

  const acessorios = !softwares && categoryFilter === 'acessorios_tab';
  // Rede, salas e impressão: a aba abre por local e com os números do uso geral
  const abaCat = softwares ? undefined : infoAba(categoryFilter);
  const abaUsoGeral = Boolean(abaCat?.usoGeral);
  const mudarAba = (id: Categoria) => {
    setCategoryFilter(id);
    setVisao(infoAba(id)?.usoGeral ? 'local' : 'lista');
    setGrupoSel(null);
  };
  // De qual cartão o equipamento faz parte em cada visão
  const grupoDaVisao = (v: Visao, a: Asset): { chave: string; titulo: string; sub?: string } => {
    if (v === 'setor') {
      const s = departments.find((d) => d.id === a.setorId);
      return { chave: s?.id || '-', titulo: s?.nome || 'Sem setor' };
    }
    if (v === 'pessoa') {
      const p = employees.find((e) => e.id === a.custodianteId);
      if (p) return { chave: p.id, titulo: p.nome, sub: p.cargo };
      if (a.usoGeral) return { chave: 'uso-geral', titulo: 'Uso geral (salas, rack, recepção)' };
      return a.status === 'disponivel'
        ? { chave: 'estoque', titulo: 'Estoque de T.I.', sub: 'Prontos para entregar' }
        : { chave: 'sem-pessoa', titulo: 'Sem pessoa' };
    }
    return grupoPorLocal(a, unidades);
  };
  const termo = searchTerm.toLowerCase();
  const termoDigitos = soDigitos(searchTerm);

  // Filtro de ativos
  const filteredAssets = assets.filter((asset) => {
    // Software não é equipamento: fora da lista e da contagem (a mesma base do Imobilizado/inventário)
    if (!softwares && normalizarCategoria(asset.categoria) === 'software') return false;
    const matchesCategory = categoryFilter === 'todos' || normalizarCategoria(asset.categoria) === categoryFilter;
    const matchesVinculo = vinculoFilter === 'todos' || (vinculoFilter === 'uso_geral') === Boolean(asset.usoGeral);
    const matchesGrupo = !grupoSel || grupoDaVisao(grupoSel.visao, asset).chave === grupoSel.chave;
    const matchesStatus = statusFilter === 'ativos' ? asset.status !== 'descartado' : asset.status === statusFilter;
    // Fase 8: garantia efetiva (fábrica ou contrato de suporte/garantia estendida, a maior)
    const matchesGarantia = garantiaFilter === 'todas' || garantiaEfetiva(asset, contratos).status === garantiaFilter;
    // Seção 9.3: Service Tag e IMEI (com ou sem traços) também entram na busca
    const serviceTag = (asset.customFields?.[CHAVE.serviceTag] || '').toLowerCase();
    const imei = soDigitos(asset.customFields?.[CHAVE.imei]);
    const matchesSearch =
      asset.nome.toLowerCase().includes(termo) ||
      asset.tag.toLowerCase().includes(termo) ||
      asset.marca.toLowerCase().includes(termo) ||
      asset.serialNumber.toLowerCase().includes(termo) ||
      (asset.codigoEtiqueta || '').toLowerCase().includes(termo) ||
      ondeFica(asset, unidades).toLowerCase().includes(termo) ||
      (termo.length >= 3 && (employees.find((e) => e.id === asset.custodianteId)?.nome || '').toLowerCase().includes(termo)) ||
      (serviceTag !== '' && serviceTag.includes(termo)) ||
      (asset.customFields?.[CHAVE.nomeMaquina] || '').toLowerCase().includes(termo) ||
      (imei !== '' && termoDigitos.length >= 4 && imei.includes(termoDigitos)) ||
      (asset.fiscal?.numeroNF && asset.fiscal.numeroNF.includes(searchTerm));

    return matchesGrupo && matchesCategory && matchesVinculo && matchesStatus && matchesGarantia && matchesSearch;
  });

  const licencasFiltradas = licenses
    .filter((l) => !termo || `${l.nome} ${fornecedores.find((f) => f.id === l.fornecedorId)?.nome || l.fornecedor || ''} ${l.chaveContrato || ''}`.toLowerCase().includes(termo))
    .filter((l) => !periodoRenovacao || dentroDoPeriodo(fonteCustoLicenca(l, contratos).renovacao, periodoRenovacao));

  // Faixa de custo total da lista (com os filtros aplicados) — valores só para a T.I.
  const totEquip = totaisEquipamentos(filteredAssets, settings.vidaUtil);
  const ativasDaLista = licencasFiltradas.filter(licencaAtiva);
  const mensalSoftwares = ativasDaLista.reduce((s, l) => s + fonteCustoLicenca(l, contratos, undefined, licenses).mensalDaLicenca, 0);
  const ociosoMensal = assentosOciosos(ativasDaLista, contratos).reduce((s, x) => s + x.custoMensal, 0);

  const getCustodian = (colabId?: string) => employees.find((e) => e.id === colabId);

  // 07/12: números da aba (sem os baixados), grupos por local e contador de cada categoria
  const vigentes = assets.filter((a) => a.status !== 'descartado' && normalizarCategoria(a.categoria) !== 'software');
  const vigentesDaAba = vigentes.filter((a) => normalizarCategoria(a.categoria) === categoryFilter);
  const grupos = visao === 'lista' ? [] : agruparAtivos(filteredAssets, (a) => grupoDaVisao(visao, a));
  const vigentesNum = categoryFilter === 'todos' ? vigentes : vigentesDaAba;
  // Totais dos cartões pela contagem única, sobre a base completa da aba (sem software,
  // com baixados): é a mesma conta do Imobilizado e do inventário — antes a lista passava
  // só os vigentes e baixados/total histórico zeravam aqui.
  const baseContagem = assets.filter((a) => normalizarCategoria(a.categoria) !== 'software' && (categoryFilter === 'todos' || categoryFilter === 'acessorios_tab' || normalizarCategoria(a.categoria) === categoryFilter));
  const contagem = contagemEquipamentos(baseContagem);
  const contagemAba = contagemEquipamentos(assets.filter((a) => normalizarCategoria(a.categoria) === categoryFilter));
  const garantiaVencendo = vigentesNum.filter((a) => garantiaEfetiva(a, contratos).status === 'expirando').length;
  const abasHardware = ABAS_HARDWARE.map((a) => {
    if (a.id === 'todos') return { ...a, contador: contagemEquipamentos(assets.filter((x) => normalizarCategoria(x.categoria) !== 'software')).vigentes };
    if (a.id === 'acessorios_tab') return { ...a, contador: estoque.filter((i) => i.ativo).length };
    return { ...a, contador: vigentes.filter((x) => normalizarCategoria(x.categoria) === a.id).length };
  });

  const novaLicenca = () => {
    setSoftwareToEdit(null);
    setSoftwareModalOpen(true);
  };

  const acaoPrincipal = !isTI ? null : softwares ? (
    <>
      {/* Seção 28: importar do Microsoft 365 (CSV) e do Google Workspace (texto colado) */}
      <button type="button" onClick={() => setImportando(true)} className="btn btn-secundario">
        <Upload /> Importar do Microsoft 365 / Google
      </button>
      <button type="button" onClick={novaLicenca} className="btn btn-primario min-w-[11.75rem]">
        <Plus /> Novo software
      </button>
    </>
  ) : acessorios ? (
    <button type="button" onClick={() => setNovoAcessorio(true)} className="btn btn-primario min-w-[11.75rem]">
      <Plus /> Novo acessório
    </button>
  ) : (
    <>
      <button type="button" onClick={() => setImportandoEquipamentos(true)} className="btn btn-secundario">
        <Upload /> Importar planilha
      </button>
      <button
        type="button"
        disabled={!filteredAssets.length}
        title="Etiquetas QR dos equipamentos da lista atual (respeita busca e filtros)"
        onClick={() => setEtiquetas(filteredAssets)}
        className="btn btn-secundario"
      >
        <QrCode /> Etiquetas QR ({filteredAssets.length})
      </button>
      <button type="button" onClick={() => setShowNewAssetModal(true)} className="btn btn-primario min-w-[11.75rem]">
        <Plus /> Novo equipamento
      </button>
    </>
  );

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo={softwares ? 'Softwares e licenças' : 'Equipamentos'}
        subtitulo={
          softwares
            ? 'Assentos contratados, alocação e liberação de colaboradores e faturamento'
            : 'Equipamentos com patrimônio, garantias, especificações técnicas e acessórios em estoque'
        }
        acoes={
          <>
            {softwares && (
              <button
                type="button"
                className="btn btn-secundario"
                onClick={() =>
                  imprimirTabela(
                    'Softwares e licenças',
                    settings.nomeFantasia || settings.razaoSocial || 'Nexus',
                    ['Software', 'Fornecedor', 'Assentos', 'Em uso', 'Livres', 'Renovação', 'Custo/mês', 'Cobrança'],
                    licencasFiltradas.map((l) => {
                      const f = fonteCustoLicenca(l, contratos, undefined, licenses);
                      return [
                        l.nome,
                        fornecedores.find((x) => x.id === l.fornecedorId)?.nome || l.fornecedor || '',
                        l.assentosTotais,
                        l.assentosAlocados,
                        Math.max(0, l.assentosTotais - l.assentosAlocados),
                        f.renovacao ? formatDate(f.renovacao) : '',
                        formatCurrency(f.mensalDaLicenca),
                        origemCurta(l, contratos),
                      ];
                    })
                  )
                }
              >
                <Printer /> Imprimir
              </button>
            )}
            <button type="button" onClick={() => setExportando(true)} className="btn btn-secundario">
              <Download /> Exportar inventário
            </button>
            {acaoPrincipal}
          </>
        }
        abas={
          softwares ? undefined : (
            <Abas rotulo="Categorias de equipamento" itens={abasHardware} ativa={categoryFilter} onMudar={mudarAba} className="abas-quebra" />
          )
        }
        filtros={
          softwares ? (
            <>
              <Busca id="inventario-busca" valor={searchTerm} onMudar={setSearchTerm} placeholder="Buscar software, fornecedor ou contrato..." />
              <span className="texto-aux">Renovação:</span>
              {seletorRenovacao}
            </>
          ) : acessorios ? (
            <>
              <Busca id="inventario-busca" valor={searchTerm} onMudar={setSearchTerm} placeholder="Buscar acessório, marca ou local..." />
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input type="checkbox" checked={mostrarDesativados} onChange={(e) => setMostrarDesativados(e.target.checked)} />
                Mostrar desativados
              </label>
            </>
          ) : (
            <>
              <Busca id="inventario-busca" valor={searchTerm} onMudar={setSearchTerm} placeholder="Buscar patrimônio, modelo, série, Service Tag, IMEI ou NF..." />
              <select value={vinculoFilter} onChange={(e) => setVinculoFilter(e.target.value as typeof vinculoFilter)} aria-label="Filtrar por com quem fica" className="campo campo-sm">
                <option value="todos">Todos: pessoa, estoque e uso geral</option>
                <option value="pessoa">Só com pessoa / estoque</option>
                <option value="uso_geral">Só uso geral (local)</option>
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filtrar por status" className="campo campo-sm">
                <option value="ativos">Todos (exceto baixados)</option>
                <option value="em_uso">{abaUsoGeral ? 'Em operação' : 'Em uso (alocado / em operação)'}</option>
                <option value="disponivel">Em estoque</option>
                <option value="manutencao">Em manutenção</option>
                <option value="descartado">Baixados</option>
              </select>
              <select value={garantiaFilter} onChange={(e) => setGarantiaFilter(e.target.value)} aria-label="Filtrar por garantia" className="campo campo-sm">
                <option value="todas">Garantia: todas</option>
                <option value="expirando">Vencendo</option>
                <option value="expirada">Vencida</option>
                <option value="sem_data">Sem data</option>
              </select>
              {grupoSel && (
                <button type="button" onClick={() => setGrupoSel(null)} className="btn btn-sm btn-secundario" title="Mostrar todos de novo">
                  {grupoSel.titulo} <X className="ico-sm" aria-hidden="true" />
                </button>
              )}
              {(
                <span className="inline-flex overflow-hidden rounded-lg border border-slate-200" role="group" aria-label="Como mostrar">
                  {VISOES.map(([id, rotulo, Icone]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={visao === id}
                      onClick={() => setVisao(id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-sm ${visao === id ? 'bg-blue-50 font-semibold text-blue-800' : 'text-slate-600 hover:bg-slate-50'}`}
                    >
                      <Icone className="ico-sm" aria-hidden="true" />
                      <span className="aba-rotulo" data-rotulo={rotulo}>{rotulo}</span>
                    </button>
                  ))}
                </span>
              )}
            </>
          )
        }
      />

      {isTI && !acessorios && (
        <p className="faixa-totais texto-aux flex flex-wrap gap-x-4 gap-y-1" aria-label="Totais da lista">
          {softwares ? (
            <>
              <span>
                <span className="num font-semibold text-slate-900">{ativasDaLista.length}</span> {ativasDaLista.length === 1 ? 'software ativo' : 'softwares ativos'}
              </span>
              <span>
                Custo mensal <span className="num font-semibold text-slate-900">{formatCurrency(mensalSoftwares)}</span>
              </span>
              <span>
                Custo anual <span className="num font-semibold text-slate-900">{formatCurrency(mensalSoftwares * 12)}</span>
              </span>
              {ociosoMensal > 0 && (
                <span>
                  Assentos sem uso <span className="num font-semibold text-amber-800">{formatCurrency(ociosoMensal)}/mês</span>
                </span>
              )}
              {periodoRenovacao && <span>Renovam em {formatDate(periodoRenovacao.de)} a {formatDate(periodoRenovacao.ate)}</span>}
              <span title="Quem não usa há 30+ dias só aparece depois de importar a lista de usuários do Microsoft 365/Google (CSV ou colagem, sem conectar a conta)">
                Uso real por pessoa: importe do Microsoft 365/Google
              </span>
            </>
          ) : (
            <>
              <span>
                <span className="num font-semibold text-slate-900">{totEquip.qtd}</span> {totEquip.qtd === 1 ? 'equipamento na lista (com os filtros)' : 'equipamentos na lista (com os filtros)'}
              </span>
              <span>
                Custo de compra <span className="num font-semibold text-slate-900">{formatCurrency(totEquip.custo)}</span>
              </span>
              <span>
                Valor atual (depreciado) <span className="num font-semibold text-slate-900">{formatCurrency(totEquip.atual)}</span>
              </span>
              {totEquip.aquisicoesRecentes && <span>{ROTULO_AQUISICOES_RECENTES}</span>}
              {totEquip.semDados > 0 && <span className="text-amber-800">{textoForaDoValorAtual(totEquip.semValor, totEquip.semData, 'fora do valor atual')}</span>}
            </>
          )}
        </p>
      )}

      {/* 07/12: computadores, celulares, periféricos e todos — números clicáveis (filtram a lista) */}
      {!softwares && !acessorios && !abaCat?.usoGeral && (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Numero
            rotulo={abaCat?.rotulo || ROTULO_CONTAGEM_EQUIPAMENTOS.vigentes}
            valor={String(contagem.vigentes)}
            icone={Laptop}
            cor={COR_ASSUNTO.equipamento}
            detalhe={`${contagem.baixados} baixados · ${contagem.cadastrados} no total histórico`}
            onAbrir={() => { setStatusFilter('ativos'); setGarantiaFilter('todas'); setSearchTerm(''); setVinculoFilter('todos'); setGrupoSel(null); }}
          />
          <Numero
            rotulo={ROTULO_CONTAGEM_EQUIPAMENTOS.emUso}
            valor={String(contagem.emUso)}
            icone={User}
            cor={COR_ASSUNTO.pessoa}
            detalhe="Com uma pessoa ou em operação"
            onAbrir={() => { setStatusFilter('em_uso'); setVisao('pessoa'); }}
          />
          <Numero
            rotulo={ROTULO_CONTAGEM_EQUIPAMENTOS.disponiveis}
            valor={String(contagem.disponiveis)}
            icone={Archive}
            cor={COR_ASSUNTO.equipamento}
            detalhe="Prontos para entregar"
            onAbrir={() => { setStatusFilter('disponivel'); setVisao('lista'); }}
          />
          <Numero
            rotulo="Garantia vencendo"
            valor={String(garantiaVencendo)}
            icone={ShieldAlert}
            tom={garantiaVencendo > 0 ? 'atencao' : undefined}
            detalhe="Vencendo em até 30 dias"
            onAbrir={() => { setGarantiaFilter('expirando'); setStatusFilter('ativos'); setVisao('lista'); }}
          />
        </div>
      )}

      {/* 07/12: rede, salas e impressão — números clicáveis (filtram a lista) */}
      {abaCat?.usoGeral && (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Numero
            rotulo={abaCat.rotulo}
            valor={String(contagemAba.vigentes)}
            icone={Building2}
            cor={COR_ASSUNTO.equipamento}
            detalhe={`${abaCat.exemplos} · ${contagemAba.baixados} baixados · ${contagemAba.cadastrados} no total histórico`}
            onAbrir={() => { setStatusFilter('ativos'); setSearchTerm(''); setVinculoFilter('todos'); }}
          />
          <Numero
            rotulo="Locais"
            valor={String(agruparPorLocal(vigentesDaAba, unidades).length)}
            icone={MapPin}
            cor={COR_ASSUNTO.local}
            detalhe="Salas, racks e recepções"
            onAbrir={() => { setVisao('local'); setStatusFilter('ativos'); }}
          />
          <Numero
            rotulo={ROTULO_CONTAGEM_EQUIPAMENTOS.emManutencao}
            valor={String(contagemAba.emManutencao)}
            icone={Wrench}
            tom={vigentesDaAba.some((a) => a.status === 'manutencao') ? 'atencao' : undefined}
            detalhe="Fora de operação agora"
            onAbrir={() => { setVisao('lista'); setStatusFilter('manutencao'); }}
          />
          <Numero
            rotulo={ROTULO_CONTAGEM_EQUIPAMENTOS.disponiveis}
            valor={String(contagemAba.disponiveis)}
            icone={Archive}
            cor={COR_ASSUNTO.equipamento}
            detalhe="Prontos para instalar"
            onAbrir={() => { setVisao('lista'); setStatusFilter('disponivel'); }}
          />
        </div>
      )}

      {importando && <ImportarLicencas onFechar={() => setImportando(false)} />}

      {importandoEquipamentos && (
        <ImportarCadastros
          tipo="equipamentos"
          onFechar={() => setImportandoEquipamentos(false)}
          onEtiquetas={(lista) => {
            setImportandoEquipamentos(false);
            setEtiquetas(lista);
          }}
        />
      )}
      {etiquetas && <QrCodeLabelsModal assets={etiquetas} onClose={() => setEtiquetas(null)} />}

      {exportando && (
        <ExportarInventario
          equipamentosDaTela={filteredAssets}
          tipoInicial={softwares ? 'softwares' : acessorios ? 'acessorios' : 'equipamentos'}
          onFechar={() => setExportando(false)}
        />
      )}

      {acessorios ? (
        <EstoqueAcessorios busca={searchTerm} mostrarInativos={mostrarDesativados} novoAberto={novoAcessorio} onFecharNovo={() => setNovoAcessorio(false)} />
      ) : softwares ? (
        licencasFiltradas.length === 0 ? (
          <Vazio titulo="Nenhuma licença encontrada">Confira a busca ou cadastre um software novo.</Vazio>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {/* Lote 1 (L3): inativas no fim, apagadas e marcadas */}
            {[...licencasFiltradas]
              .sort((a, b) => Number(!licencaAtiva(a)) - Number(!licencaAtiva(b)))
              .map((lic) => {
                const perc = Math.round((lic.assentosAlocados / lic.assentosTotais) * 100);
                const freeCount = Math.max(0, lic.assentosTotais - lic.assentosAlocados);
                const renovacao = fonteCustoLicenca(lic, contratos, undefined, licenses).renovacao;
                const selo = licencaAtiva(lic) ? seloRenovacao(renovacao, isoLocal(new Date())) : null;
                return (
                  /* Seção 19: cartão compacto — a lista de pessoas fica na ficha (aba Pessoas e assentos), que aguenta centenas */
                  <div key={lic.id} className={`cartao relative flex flex-col gap-3 p-3 transition-colors hover:border-blue-300 ${licencaAtiva(lic) ? '' : 'opacity-60'}`}>
                    <div className="flex items-start gap-3">
                      <span className="janela-icone" aria-hidden="true">
                        <Key className="ico" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setSelectedSoftwareIdFor360(lic.id)}
                          className="line-clamp-2 block max-w-full break-words text-left font-semibold text-slate-900 after:absolute after:inset-0 after:content-[''] hover:text-blue-700"
                        >
                          {lic.nome}
                        </button>
                        <p className="texto-aux truncate">{fornecedores.find((f) => f.id === lic.fornecedorId)?.nome || lic.fornecedor}</p>
                        {renovacao && <p className="texto-aux">Renova em {formatDate(renovacao)}</p>}
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="num block font-semibold text-slate-900">
                          {(() => {
                            const fonte = fonteCustoLicenca(lic, contratos, undefined, licenses);
                            if (fonte.forma === 'sem_custo') return 'Sem custo';
                            if (fonte.semContratoVigente) return 'Sem contrato';
                            return `${formatCurrency(fonte.mensalDaLicenca)}/mês`;
                          })()}
                        </span>
                        <span className="texto-aux block">{origemCurta(lic, contratos)}</span>
                      </div>
                    </div>

                    {/* Ocupação: barra fina e a conta em uma linha */}
                    <div className="space-y-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                        <div
                          className={`h-full rounded-full ${perc >= 100 ? 'bg-red-600' : perc >= 85 ? 'bg-amber-500' : 'bg-blue-600'}`}
                          style={{ width: `${Math.min(100, perc)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="texto-aux">
                          <span className="num font-semibold text-slate-900">
                            {lic.assentosAlocados} de {lic.assentosTotais}
                          </span>{' '}
                          assentos em uso
                          {freeCount > 0 && <> · {freeCount} {freeCount === 1 ? 'livre' : 'livres'}</>}
                        </span>
                        <span className="relative z-10 flex items-center gap-1">
                          {!licencaAtiva(lic) && <span className="selo selo-neutro">Inativa</span>}
                          {freeCount === 0 && licencaAtiva(lic) && <span className="selo selo-problema">Esgotado</span>}
                          {selo && <span className={`selo ${selo.classe}`}>{selo.texto}</span>}
                          {isTI && (
                            <button
                              type="button"
                              onClick={() => {
                                setSoftwareToEdit(lic);
                                setSoftwareModalOpen(true);
                              }}
                              title="Editar"
                              aria-label={`Editar ${lic.nome}`}
                              className="btn-icone"
                            >
                              <Pencil />
                            </button>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        )
      ) : visao !== 'lista' ? (
        /* 07/12: um cartão por local (sala, rack, recepção); cada item abre a ficha */
        grupos.length === 0 ? (
          <Vazio
            titulo="Nenhum equipamento com os filtros aplicados"
            acao={
              isTI ? (
                <button type="button" onClick={() => setShowNewAssetModal(true)} className="btn btn-sm btn-primario">
                  <Plus /> Novo equipamento
                </button>
              ) : undefined
            }
          >
            {abaCat ? `Cadastre ${abaCat.exemplos} e indique o local (sala, rack, recepção).` : 'Confira a busca e os filtros.'}
          </Vazio>
        ) : (
          /* 23/12: colunas (alvenaria) em vez de grade — um cartão longo, como o "Uso geral",
             esticava a linha inteira e deixava vazio nos vizinhos */
          <div className="columns-1 gap-3 md:columns-2 xl:columns-3">
            {grupos.map((g) => (
              <section key={g.chave} className="cartao mb-3 space-y-2 break-inside-avoid p-3" aria-label={`Local ${g.local}`}>
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: COR_VISAO[visao] }} aria-hidden="true">
                    {React.createElement(ICONE_VISAO[visao], { className: 'h-4 w-4' })}
                  </span>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => { setGrupoSel({ visao, chave: g.chave, titulo: g.local }); setVisao('lista'); }}
                      title="Ver só estes na lista"
                      className="block max-w-full break-words text-left font-semibold text-slate-900 hover:text-blue-700"
                    >
                      {g.local}
                    </button>
                    <p className="texto-aux break-words">
                      {[g.unidade, `${g.itens.length} ${g.itens.length === 1 ? 'equipamento' : 'equipamentos'}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {g.emManutencao > 0 && <span className="selo selo-atencao shrink-0">{g.emManutencao} em manutenção</span>}
                </div>
                <ul className="divide-y divide-slate-100">
                  {g.itens.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedAssetIdFor360(a.id)}
                        className="flex w-full items-center gap-2.5 rounded-md px-1 py-1.5 text-left hover:bg-slate-50"
                      >
                        <MarcadorEquipamento nome={a.nome} categoria={a.categoria} />
                        {/* 23/12: nome inteiro, quebrando linha (o "…" cortava o modelo do notebook) */}
                        <span className="min-w-0 flex-1">
                          <span className="block break-words font-medium text-slate-900">{a.nome}</span>
                          <span className="texto-aux"><span className="font-mono">{a.tag}</span>{visao !== 'pessoa' && getCustodian(a.custodianteId) ? ` · ${getCustodian(a.custodianteId)?.nome}` : ''}</span>
                        </span>
                        {/* Por pessoa, "Em uso" se repetia em todas as linhas e tomava a largura do nome: só o que foge disso */}
                        {!(visao === 'pessoa' && a.status === 'em_uso') && (
                          <span className={`selo ${SELO_STATUS_ATIVO[a.status] || 'selo-neutro'} shrink-0`}>{rotuloSituacao(a)}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )
      ) : (
        /* Tabela de ativos físicos (hardware, periféricos, telefonia) */
        <div className="cartao-tabela">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Patrimônio</th>
                <th>Equipamento / modelo</th>
                <th className="hidden xl:table-cell">Número de série</th>
                <th>Com quem / onde</th>
                <th>Situação</th>
                <th className="hidden xl:table-cell">Garantia</th>
                <th className="col-acoes">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssets.length > 0 ? (
                filteredAssets.map((asset) => {
                  const custodian = getCustodian(asset.custodianteId);
                  const warranty = garantiaEfetiva(asset, contratos);

                  return (
                    <tr key={asset.id} className="hover:bg-slate-50/70">
                      <td data-label="Patrimônio" className="font-mono font-semibold text-blue-700">
                        {asset.tag}
                        {asset.customFields?.[CHAVE.nomeMaquina] && asset.customFields[CHAVE.nomeMaquina] !== asset.tag && (
                          <span className="block text-xs font-normal text-slate-500" title="Nome da máquina">
                            {asset.customFields[CHAVE.nomeMaquina]}
                          </span>
                        )}
                      </td>
                      <td data-label="Equipamento / modelo">
                        <div className="flex items-center gap-2.5">
                          <MarcadorEquipamento nome={asset.nome} categoria={asset.categoria} />
                          <div className="min-w-0">
                            <button type="button" onClick={() => setSelectedAssetIdFor360(asset.id)} className="font-semibold text-slate-900 hover:text-blue-700 text-left block">
                              {asset.nome}
                            </button>
                            <span className="texto-aux">
                              {asset.marca} {asset.modelo}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td data-label="Número de série" className="hidden xl:table-cell font-mono text-slate-600">
                        {/* Fase 11: recebido de pedido sem série informada */}
                        {asset.serialNumber.startsWith('A-PREENCHER') ? (
                          <span className="selo selo-atencao font-sans">a preencher</span>
                        ) : (
                          asset.serialNumber?.trim() || <span className="font-sans text-slate-400" title="Número de série não informado">—</span>
                        )}
                      </td>

                      {/* Custodiante com link contextual 360° */}
                      <td data-label="Com quem / onde">
                        {asset.usoGeral ? (
                          <span className="flex items-center gap-1 text-slate-700" title="Uso geral">
                            <MapPin className="ico-sm text-slate-400" aria-hidden="true" />
                            <span>{ondeFica(asset, unidades) || 'Uso geral'}</span>
                          </span>
                        ) : custodian ? (
                          <button type="button" onClick={() => setSelectedEmployeeIdFor360(custodian.id)} className="link flex items-center gap-1">
                            <User className="ico-sm" />
                            <span>{custodian.nome}</span>
                          </button>
                        ) : (
                          // 21/12: no estoque, diz ONDE está guardado ("Disponível · Sala da T.I. — armário 1")
                          <span className="text-slate-500">
                            {asset.status === 'descartado'
                              ? 'Baixado (fora do estoque)'
                              : ondeFica(asset, unidades)
                                ? `${asset.status === 'disponivel' ? 'Disponível' : rotuloSituacao(asset)} · ${ondeFica(asset, unidades)}`
                                : 'Disponível em estoque'}
                          </span>
                        )}
                      </td>

                      <td data-label="Situação">
                        <span className={`selo ${SELO_STATUS_ATIVO[asset.status] || 'selo-neutro'}`}>
                          {/* Fase 8: o status "descartado" é a baixa patrimonial (como na ficha e no filtro) */}
                          {rotuloSituacao(asset)}
                        </span>
                      </td>

                      {/* Garantia */}
                      <td data-label="Garantia" className="hidden xl:table-cell">
                        {warranty.status === 'valida' && (
                          <span className="selo selo-ok">
                            <ShieldCheck />
                            {formatDate(warranty.fim)}
                          </span>
                        )}
                        {warranty.status === 'expirando' && (
                          <span className="selo selo-atencao">
                            <ShieldAlert />
                            Expira em breve
                          </span>
                        )}
                        {warranty.status === 'expirada' && <span className="selo selo-neutro">Expirada</span>}
                        {warranty.status === 'sem_data' && <span className="text-slate-500">Sem data</span>}
                      </td>

                      {/* Ações */}
                      <td data-label="Ações" className="col-acoes">
                        <span className="acoes-linha">
                          <button type="button" onClick={() => setSelectedAssetIdFor360(asset.id)} className="btn btn-sm btn-secundario">
                            Ficha
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedAssetForQrCode(asset)}
                            title="Imprimir etiqueta com QR Code"
                            aria-label={`Imprimir etiqueta com QR Code de ${asset.tag}`}
                            className="btn-icone"
                          >
                            <QrCode />
                          </button>
                          <MenuAcoes
                            rotulo={`Mais ações de ${asset.tag}`}
                            acoes={[
                              {
                                rotulo: 'Duplicar (mesmo lote)',
                                icone: <Copy />,
                                onClick: () => setDuplicarDe(asset),
                                oculto: !isTI || asset.status === 'descartado',
                              },
                              // 22/12 (achado 8): "Dar baixa" também no ⋯ da lista; quem não pode recebe o motivo
                              {
                                rotulo: 'Dar baixa',
                                icone: <Archive />,
                                perigo: true,
                                onClick: () => {
                                  const motivo = motivoSemBaixa(currentRole);
                                  if (motivo) void avisar({ titulo: `Dar baixa em ${asset.tag}`, mensagem: motivo });
                                  else setBaixaDe(asset);
                                },
                                oculto: !isTI || asset.status === 'descartado',
                              },
                            ]}
                          />
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7}>
                    <Vazio
                      titulo="Nenhum equipamento encontrado"
                      acao={
                        <button type="button" onClick={() => { setCategoryFilter('todos'); setVinculoFilter('todos'); setStatusFilter('ativos'); setGarantiaFilter('todas'); setSearchTerm(''); }} className="btn btn-sm btn-secundario">
                          Limpar filtros
                        </button>
                      }
                    >
                      Nenhum equipamento com os filtros aplicados.
                    </Vazio>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Na aba de uma categoria o cadastro já vem nela (rede, salas e impressão já como uso geral) */}
      {showNewAssetModal && (
        <NewAssetModal inicial={abaCat ? { categoria: abaCat.id, usoGeral: abaCat.usoGeral || undefined } : undefined} onClose={() => setShowNewAssetModal(false)} />
      )}
      {duplicarDe && <NewAssetModal duplicarDe={duplicarDe} onClose={() => setDuplicarDe(null)} />}
      {baixaDe && <FormBaixa asset={baixaDe} onClose={() => setBaixaDe(null)} />}
    </div>
  );
};
