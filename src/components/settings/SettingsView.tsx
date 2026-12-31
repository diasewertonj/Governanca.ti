import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { ModeloDocumento, PadraoEmail } from '../../types/index.ts';
import { dominioDe } from '../../utils/emailEmpresa.ts';
import { logoParaDataUrl } from '../../utils/logoArquivo.ts';
import { BarraAlteracoes } from '../comum/BarraAlteracoes.tsx';
import { CatalogoSettings } from './CatalogoSettings.tsx';
import { PrazosSettings } from './PrazosSettings.tsx';
import { PatrimonioSettings } from './PatrimonioSettings.tsx';
import { SetoresSettings } from './SetoresSettings.tsx';
import { ComecarUsoReal } from './ComecarUsoReal.tsx';
import { comAba, pedirNavegacao, reabrirBoasVindas } from '../../utils/navegacao.ts';
import { correcaoDoCnpj, mensagemCorrecaoCnpj } from '../../utils/correcaoCnpj.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { UnidadesLista } from '../fornecedores/UnidadesLista.tsx';
import { NavLateral, type GrupoNav } from '../ui/Abas.tsx';
import { CabecalhoTela } from '../ui/Tela.tsx';
import { DOC_DEVOLUCAO_PADRAO, DOC_ENTREGA_PADRAO } from '../../utils/processos.ts';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { CampoCep, CampoCnpj, CampoMascara } from '../ui/Campos.tsx';
import { formatarCep } from '../../utils/mascaras.ts';
import type { DadosCep, DadosCnpj } from '../../services/consultas.ts';
import {
  CheckCircle2,
  AlertTriangle,
  ChevronUp,
  Pencil,
  Building2,
  MapPin,
  FileSignature,
  ListChecks,
  Timer,
  Mail,
  Image as ImageIcon,
  FileText,
  Tag,
  Network,
  RotateCcw,
  Sparkles,
  type LucideIcon,
  Activity,
} from 'lucide-react';
import { COR_ASSUNTO, TituloSecao } from '../ui/CartaoInfo.tsx';

// Ícone e cor de cada seção (bolha no título, mesmo padrão das fichas)
const ICONE_SECAO: Record<string, [LucideIcon, string]> = {
  'Identificação jurídica': [Building2, COR_ASSUNTO.fornecedor],
  Endereço: [MapPin, COR_ASSUNTO.local],
  'Contatos da T.I.': [Mail, COR_ASSUNTO.prazo],
  Logo: [ImageIcon, COR_ASSUNTO.pessoa],
  'Termo de entrega': [FileSignature, COR_ASSUNTO.licenca],
  'Recibo de devolução': [FileText, COR_ASSUNTO.equipamento],
  Unidades: [MapPin, COR_ASSUNTO.local],
};



const ROTULO_CAMPO_EMPRESA = {
  razaoSocial: 'razão social',
  nomeFantasia: 'nome fantasia',
  cnpj: 'CNPJ',
  endereco: 'endereço',
  cidadeUF: 'cidade/UF',
  cep: 'CEP',
  emailTI: 'e-mail da TI',
  telefoneTI: 'telefone da TI',
  textoTermoEntrega: 'texto do termo de entrega',
  textoTermoDevolucao: 'texto do termo de devolução',
} as const;

// Fase 7: abas com nomes do glossário (a chave interna não muda)
// Administração enxuta: setores e usuários foram para Pessoas e acessos. Limpeza (04/12):
// campos dos ativos, custos e conexão saíram (regras fixas). Seção 64: setores voltaram para cá
// (depois de Unidades) e "Restaurar dados de exemplo" fica em Sistema, só na demonstração
type Aba = 'empresa' | 'documentos' | 'unidades' | 'setores' | 'patrimonio' | 'catalogo' | 'prazos' | 'monitoramento' | 'demonstracao';
const ABAS: Aba[] = ['empresa', 'documentos', 'unidades', 'setores', 'patrimonio', 'catalogo', 'prazos', 'demonstracao'];
const GRUPOS_BASE: GrupoNav<Aba>[] = [
  {
    titulo: 'Empresa',
    itens: [
      { id: 'empresa', rotulo: 'Dados e logo', icone: <Building2 className="ico" aria-hidden="true" /> },
      { id: 'unidades', rotulo: 'Unidades', icone: <MapPin className="ico" aria-hidden="true" /> },
      { id: 'setores', rotulo: 'Setores', icone: <Network className="ico" aria-hidden="true" /> },
      { id: 'documentos', rotulo: 'Documentos e termos', icone: <FileSignature className="ico" aria-hidden="true" /> },
      { id: 'patrimonio', rotulo: 'Patrimônio (tag)', icone: <Tag className="ico" aria-hidden="true" /> },
    ],
  },
  {
    titulo: 'Processos',
    itens: [
      { id: 'catalogo', rotulo: 'Catálogo de admissão', icone: <ListChecks className="ico" aria-hidden="true" /> },
      { id: 'prazos', rotulo: 'Prazos de atendimento', icone: <Timer className="ico" aria-hidden="true" /> },
      { id: 'monitoramento', rotulo: 'Monitoramento', icone: <Activity className="ico" aria-hidden="true" /> },
    ],
  },
];
const GRUPO_DEMO: GrupoNav<Aba> = {
  titulo: 'Sistema',
  itens: [{ id: 'demonstracao', rotulo: 'Dados da demonstração', icone: <RotateCcw className="ico" aria-hidden="true" /> }],
};

export const SettingsView: React.FC<{ abaInicial?: string }> = ({ abaInicial }) => {
  const { settings, updateSettings, isSupabaseConnected, currentRole, souAdminDaConta } = useApp();
  // Seção 64: sem banco, restaurar os dados de exemplo; com banco, só o responsável pela conta vê Iniciar uso real
  const mostraDemo = !isSupabaseConnected || (currentRole === 'ti_admin' && souAdminDaConta);
  const GRUPOS = mostraDemo ? [...GRUPOS_BASE, GRUPO_DEMO] : GRUPOS_BASE;
  const abasValidas = ABAS.filter((a) => a !== 'demonstracao' || mostraDemo);

  const [activeTab, setActiveTab] = useState<Aba>(() => (abasValidas.includes(abaInicial as Aba) ? (abaInicial as Aba) : 'empresa'));
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Estados dos Dados Institucionais
  const [razaoSocial, setRazaoSocial] = useState(settings.razaoSocial);
  const [nomeFantasia, setNomeFantasia] = useState(settings.nomeFantasia);
  const [cnpj, setCnpj] = useState(settings.cnpj);
  const [endereco, setEndereco] = useState(settings.endereco);
  const [cidadeUF, setCidadeUF] = useState(settings.cidadeUF);
  const [cep, setCep] = useState(settings.cep);
  const [emailTI, setEmailTI] = useState(settings.emailTI);
  const [telefoneTI, setTelefoneTI] = useState(settings.telefoneTI);
  // Seção 29: site, domínios de e-mail e padrão do endereço (sugestão no cadastro de pessoas)
  const [site, setSite] = useState(settings.site || '');
  const [dominiosTexto, setDominiosTexto] = useState((settings.dominiosEmail || []).join(', '));
  const [padraoEmail, setPadraoEmail] = useState<PadraoEmail>(settings.padraoEmail || 'nome.sobrenome');
  const dominiosLista = dominiosTexto.split(/[,;\s]+/).map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
  const emailEmpresaAlterado =
    site.trim() !== (settings.site || '') || dominiosLista.join(',') !== (settings.dominiosEmail || []).join(',') || padraoEmail !== (settings.padraoEmail || 'nome.sobrenome');
  const dominioSugerido = dominioDe(site) || dominioDe(emailTI);
  const [textoTermoEntrega, setTextoTermoEntrega] = useState(settings.textoTermoEntrega);
  const [textoTermoDevolucao, setTextoTermoDevolucao] = useState(settings.textoTermoDevolucao);
  // Seção 21: o texto legal fica recolhido; o campo grande só aparece ao editar
  const [textoEditando, setTextoEditando] = useState<string[]>([]);
  // Fase 6: documentos controlados da Qualidade (código, versão, referência ao POP)
  const docEntregaSalvo = settings.docEntrega || DOC_ENTREGA_PADRAO;
  const docDevolucaoSalvo = settings.docDevolucao || DOC_DEVOLUCAO_PADRAO;
  const [docEntrega, setDocEntrega] = useState<ModeloDocumento>(docEntregaSalvo);
  const [docDevolucao, setDocDevolucao] = useState<ModeloDocumento>(docDevolucaoSalvo);
  const docsAlterados =
    JSON.stringify(docEntrega) !== JSON.stringify(docEntregaSalvo) ||
    JSON.stringify(docDevolucao) !== JSON.stringify(docDevolucaoSalvo);
  // Fase 7: logo da empresa (link https)
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const logoAlterado = logoUrl.trim() !== (settings.logoUrl || '');
  const logoEnviado = logoUrl.startsWith('data:image/');
  const logoInvalido = logoUrl.trim() !== '' && !logoEnviado && !/^https:\/\//i.test(logoUrl.trim());
  const [erroLogo, setErroLogo] = useState('');
  // Seção 29: logo por arquivo — reduzido no navegador e guardado na própria configuração
  // (aparece na tela de login, que é pública, e não sai na virada "Iniciar uso real")
  const enviarLogo = async (arquivo?: File) => {
    if (!arquivo) return;
    setErroLogo('');
    try {
      setLogoUrl(await logoParaDataUrl(arquivo));
    } catch (e) {
      setErroLogo(e instanceof Error ? e.message : String(e));
    }
  };
  // 9.3 + Lote 2: CNPJ/CEP achados preenchem os campos vazios; razão social
  // diferente da achada só troca com confirmação (utils/correcaoCnpj.ts)
  const cidadeUfDe = (cidade?: string, uf?: string) => [cidade, uf].filter(Boolean).join(' - ');
  const preencherDoCnpj = async (d: DadosCnpj) => {
    const correcao = correcaoDoCnpj({ razaoSocial, nomeFantasia }, d);
    if (correcao.razaoSocial) setRazaoSocial(correcao.razaoSocial);
    if (correcao.nomeFantasia) setNomeFantasia(correcao.nomeFantasia);
    if (correcao.confirmar && (await confirmar(mensagemCorrecaoCnpj(correcao.confirmar)))) {
      setRazaoSocial(correcao.confirmar.nova);
    }
    setEndereco((v) => (v.trim() ? v : d.endereco || ''));
    setCep((v) => (v.trim() ? v : d.cep ? formatarCep(d.cep) : ''));
    setCidadeUF((v) => (v.trim() ? v : cidadeUfDe(d.cidade, d.uf)));
  };
  const preencherDoCep = (d: DadosCep) => {
    setEndereco((v) => (v.trim() ? v : [d.endereco, d.bairro].filter(Boolean).join(' - ')));
    setCidadeUF((v) => (v.trim() ? v : cidadeUfDe(d.cidade, d.uf)));
  };

  // ---------------------------------------------------------------------------
  // Fase 5: dados da empresa ficam em rascunho (papéis e setores: Pessoas e acessos).
  // Nada é gravado até "Salvar alterações"; "Cancelar" volta tudo ao original.
  // ---------------------------------------------------------------------------
  const empresaRascunho = {
    razaoSocial,
    nomeFantasia,
    cnpj,
    endereco,
    cidadeUF,
    cep,
    emailTI,
    telefoneTI,
    textoTermoEntrega,
    textoTermoDevolucao,
  };
  const camposEmpresaAlterados = (Object.keys(empresaRascunho) as (keyof typeof empresaRascunho)[]).filter(
    (k) => empresaRascunho[k] !== settings[k]
  );

  const itensPendentes: string[] = [
    ...(camposEmpresaAlterados.length > 0
      ? [`Dados da empresa: ${camposEmpresaAlterados.map((k) => ROTULO_CAMPO_EMPRESA[k]).join(', ')}`]
      : []),
    ...(docsAlterados ? ['Documentos da Qualidade (código/versão dos termos)'] : []),
    ...(logoAlterado ? ['Logo da empresa'] : []),
    ...(emailEmpresaAlterado ? ['Site, domínios e padrão do e-mail'] : []),
  ];
  useRegistrarPendencias('configuracoes', itensPendentes);

  const descartarTudo = () => {
    setRazaoSocial(settings.razaoSocial);
    setNomeFantasia(settings.nomeFantasia);
    setCnpj(settings.cnpj);
    setEndereco(settings.endereco);
    setCidadeUF(settings.cidadeUF);
    setCep(settings.cep);
    setEmailTI(settings.emailTI);
    setTelefoneTI(settings.telefoneTI);
    setSite(settings.site || '');
    setDominiosTexto((settings.dominiosEmail || []).join(', '));
    setPadraoEmail(settings.padraoEmail || 'nome.sobrenome');
    setTextoTermoEntrega(settings.textoTermoEntrega);
    setTextoTermoDevolucao(settings.textoTermoDevolucao);
    setDocEntrega(docEntregaSalvo);
    setDocDevolucao(docDevolucaoSalvo);
    setLogoUrl(settings.logoUrl || '');
  };

  const salvarTudo = async () => {
    // Valida antes de gravar qualquer coisa (nada fica salvo pela metade)
    if (logoInvalido) {
      setActiveTab('empresa');
      setErrorMsg('O logo precisa ser um link que começa com https://');
      return;
    }
    // Campo obrigatório que já estava preenchido não pode ser gravado vazio (a barra não passa pelo formulário)
    const apagados = camposEmpresaAlterados.filter(
      (k) => k !== 'textoTermoEntrega' && k !== 'textoTermoDevolucao' && !!settings[k]?.trim() && !empresaRascunho[k].trim()
    );
    if (apagados.length > 0) {
      setActiveTab('empresa');
      setErrorMsg(`Preencha antes de salvar: ${apagados.map((k) => ROTULO_CAMPO_EMPRESA[k]).join(', ')}.`);
      // O aviso fica no topo; a barra de salvar, no fim da tela
      setTimeout(() => document.getElementById('config-erro')?.scrollIntoView({ block: 'center' }));
      return;
    }
    setErrorMsg(null);
    if (camposEmpresaAlterados.length > 0 || docsAlterados || logoAlterado || emailEmpresaAlterado) {
      const gravou = await updateSettings({
        ...empresaRascunho,
        docEntrega,
        docDevolucao,
        logoUrl: logoUrl.trim() || undefined,
        site: site.trim() || undefined,
        dominiosEmail: dominiosLista,
        padraoEmail,
        // 13.4b: salvar as Configurações confirma o domínio sugerido pelo e-mail de quem assinou
        ...(settings.dominiosConfirmados === false ? { dominiosConfirmados: true } : {}),
      });
      if (!gravou) return;
    }
    setSuccessMsg('Alterações salvas.');
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleSaveCompanySettings = (e: React.FormEvent) => {
    e.preventDefault();
    salvarTudo();
  };

  const secao = (titulo: string, descricao?: string) => (
    <div className="mb-3">
      <TituloSecao icone={ICONE_SECAO[titulo]?.[0] || FileText} cor={ICONE_SECAO[titulo]?.[1]}>
        {titulo}
      </TituloSecao>
      {descricao && <p className="ajuda mt-1">{descricao}</p>}
    </div>
  );

  return (
    <div className="space-y-4">
      <CabecalhoTela titulo="Empresa e configurações" subtitulo="Edite os campos de qualquer seção: a barra Salvar alterações aparece embaixo assim que houver mudança. Nada grava sozinho." />

      {successMsg && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800">
          <CheckCircle2 className="ico text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div id="config-erro" role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertTriangle className="ico text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
        <NavLateral rotulo="Seções das configurações" grupos={GRUPOS} ativa={activeTab} onMudar={setActiveTab} />

        <div className="min-w-0 space-y-4">
          {/* DADOS DA EMPRESA E DOCUMENTOS E TERMOS */}
          {(activeTab === 'empresa' || activeTab === 'documentos') && (
            <form onSubmit={handleSaveCompanySettings} className="space-y-4">
              {activeTab === 'empresa' && (
                <>
                  <div className="cartao p-3 sm:p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      {secao('Identificação jurídica', 'Aparece no cabeçalho dos termos e nas etiquetas')}
                      {isSupabaseConnected && (
                        <button type="button" onClick={reabrirBoasVindas} className="btn btn-sm btn-discreto">
                          <Sparkles /> Rever boas-vindas
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-4">
                      <div className="md:col-span-2 xl:col-span-2">
                        <label htmlFor="emp-razao" className="rotulo">Razão social</label>
                        <input id="emp-razao" type="text" required value={razaoSocial} onChange={(e) => setRazaoSocial(e.target.value)} className="campo" />
                      </div>
                      <div className="xl:col-span-2">
                        <label htmlFor="emp-fantasia" className="rotulo">Nome fantasia</label>
                        <input id="emp-fantasia" type="text" required value={nomeFantasia} onChange={(e) => setNomeFantasia(e.target.value)} className="campo" />
                      </div>
                      <div className="md:col-span-2 xl:col-span-2">
                        <label htmlFor="emp-cnpj" className="rotulo">CNPJ</label>
                        <CampoCnpj id="emp-cnpj" required value={cnpj} onChange={setCnpj} onAchado={preencherDoCnpj} />
                        <p className="ajuda">"Buscar" preenche razão social, nome fantasia, endereço, CEP e cidade/UF que estiverem vazios.</p>
                      </div>
                    </div>
                  </div>

                  <div className="cartao p-3 sm:p-4">
                    {secao('Endereço')}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-4">
                      <div className="md:col-span-3 xl:col-span-2">
                        <label htmlFor="emp-endereco" className="rotulo">Endereço completo</label>
                        <input id="emp-endereco" type="text" required value={endereco} onChange={(e) => setEndereco(e.target.value)} className="campo" />
                      </div>
                      <div className="md:col-span-2 xl:col-span-1">
                        <label htmlFor="emp-cep" className="rotulo">CEP</label>
                        <CampoCep id="emp-cep" required value={cep} onChange={setCep} onAchado={preencherDoCep} />
                      </div>
                      <div>
                        <label htmlFor="emp-cidade" className="rotulo">Cidade / UF</label>
                        <input id="emp-cidade" type="text" required value={cidadeUF} onChange={(e) => setCidadeUF(e.target.value)} className="campo" />
                      </div>
                    </div>
                  </div>

                  <div className="cartao p-3 sm:p-4">
                    {secao('Contatos da T.I.')}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-4">
                      <div className="md:col-span-2">
                        <label htmlFor="emp-email" className="rotulo">E-mail do suporte de TI</label>
                        <input id="emp-email" type="email" required value={emailTI} onChange={(e) => setEmailTI(e.target.value)} className="campo" />
                      </div>
                      <div>
                        <label htmlFor="emp-telefone" className="rotulo">Telefone / ramal de TI</label>
                        <CampoMascara id="emp-telefone" tipo="telefone" required value={telefoneTI} onChange={setTelefoneTI} />
                      </div>
                    </div>
                    {/* Seção 29: site, domínios e padrão do e-mail — sugerem o e-mail no cadastro de pessoas */}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-4">
                      <div>
                        <label htmlFor="emp-site" className="rotulo">Site</label>
                        <input id="emp-site" value={site} onChange={(e) => setSite(e.target.value)} placeholder="www.suaempresa.com.br" className="campo" />
                      </div>
                      <div className="md:col-span-2">
                        <label htmlFor="emp-dominios" className="rotulo">Domínios de e-mail</label>
                        <input
                          id="emp-dominios"
                          value={dominiosTexto}
                          onChange={(e) => setDominiosTexto(e.target.value)}
                          placeholder="suaempresa.com.br, suaempresa.com"
                          className="campo"
                        />
                        <p className="texto-aux mt-1">Login novo só com e-mail destes domínios.</p>
                        {padraoEmail !== 'nenhum' && !dominiosLista.length && dominioSugerido && (
                          <button type="button" onClick={() => setDominiosTexto(dominioSugerido)} className="link mt-1 text-sm">
                            Usar {dominioSugerido}
                          </button>
                        )}
                        <p className="ajuda">Separe por vírgula. O primeiro é o usado na sugestão de e-mail.</p>
                        {settings.dominiosConfirmados === false && dominiosLista.length > 0 && (
                          <p role="status" className="mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm text-amber-900">
                            Sugerido pelo e-mail de quem assinou. Confira e corrija se precisar.
                            <button
                              type="button"
                              onClick={() => updateSettings({ ...settings, site: site.trim() || undefined, dominiosEmail: dominiosLista, padraoEmail, dominiosConfirmados: true })}
                              className="btn btn-sm btn-secundario"
                            >
                              Confirmar {dominiosLista.join(', ')}
                            </button>
                          </p>
                        )}
                      </div>
                      <div>
                        <label htmlFor="emp-padrao-email" className="rotulo">Padrão do e-mail da empresa</label>
                        <select id="emp-padrao-email" value={padraoEmail} onChange={(e) => setPadraoEmail(e.target.value as PadraoEmail)} className="campo">
                          <option value="nome.sobrenome">Sim: nome.sobrenome</option>
                          <option value="nome.inicial">Sim: nome + inicial do sobrenome</option>
                          <option value="nome">Sim: só o primeiro nome</option>
                          <option value="nenhum">Não (e-mails pessoais): não sugerir</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Fase 7: logo — aparece no cabeçalho do sistema. Seção 29: arquivo ou link https */}
                  <div className="cartao p-3 sm:p-4">
                    {secao('Logo', 'Aparece no cabeçalho do sistema e na tela de entrada')}
                    <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-3 xl:grid-cols-4">
                      <div className="md:col-span-2 xl:col-span-2 space-y-2">
                        <div>
                          <label htmlFor="emp-logo-arquivo" className="rotulo">Enviar arquivo (PNG, JPG, WEBP ou SVG)</label>
                          <input
                            id="emp-logo-arquivo"
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml"
                            onChange={(e) => {
                              void enviarLogo(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                            className="campo"
                          />
                          {erroLogo && <p className="erro">{erroLogo}</p>}
                        </div>
                        {logoEnviado ? (
                          <p className="ajuda">
                            Logo enviado por arquivo.{' '}
                            <button type="button" onClick={() => setLogoUrl('')} className="link">
                              Remover
                            </button>
                          </p>
                        ) : (
                          <div>
                            <label htmlFor="emp-logo" className="rotulo">ou um link https</label>
                            <input
                              id="emp-logo"
                              type="url"
                              value={logoUrl}
                              onChange={(e) => setLogoUrl(e.target.value)}
                              placeholder="https://www.suaempresa.com.br/logo.png"
                              aria-invalid={logoInvalido}
                              className="campo"
                            />
                            {logoInvalido && <p className="erro">Use um link que começa com https://</p>}
                          </div>
                        )}
                      </div>
                      {logoUrl.trim() && !logoInvalido && (
                        <img
                          src={logoUrl.trim()}
                          alt="Prévia do logo"
                          className="h-12 w-auto max-w-[12rem] rounded-lg border border-slate-200 bg-white object-contain p-1"
                          referrerPolicy="no-referrer"
                        />
                      )}
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'documentos' && (
                <>
                  {/* Fase 6: documentos controlados (Qualidade) com o texto legal de cada um */}
                  <p className="texto-aux">
                    Código, versão e referência aparecem no cabeçalho dos termos. Mantenha igual ao documento aprovado
                    pela sua empresa (código, versão e referência).
                  </p>
                  {(
                    [
                      ['Termo de entrega', docEntrega, setDocEntrega, 'Texto legal do termo de entrega', textoTermoEntrega, setTextoTermoEntrega],
                      ['Recibo de devolução', docDevolucao, setDocDevolucao, 'Texto legal do termo de devolução e baixa patrimonial', textoTermoDevolucao, setTextoTermoDevolucao],
                    ] as const
                  ).map(([nome, doc, setDoc, rotuloTexto, texto, setTexto]) => (
                    <div key={nome} className="cartao p-3 sm:p-4">
                      {secao(nome)}
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-4">
                        {(
                          [
                            ['codigo', 'Código', ''],
                            ['versao', 'Versão', ''],
                            ['referencia', 'Referência', ''],
                            ['titulo', 'Título', 'md:col-span-3 xl:col-span-4'],
                          ] as const
                        ).map(([chave, rotulo, cols]) => (
                          <div key={chave} className={cols}>
                            <label htmlFor={`doc-${nome}-${chave}`} className="rotulo">{rotulo}</label>
                            <input id={`doc-${nome}-${chave}`} value={doc[chave]} onChange={(e) => setDoc({ ...doc, [chave]: e.target.value })} className="campo" />
                          </div>
                        ))}
                        <div className="md:col-span-3 xl:col-span-4">
                          {textoEditando.includes(nome) ? (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label htmlFor={`doc-${nome}-texto`} className="rotulo">{rotuloTexto}</label>
                                <button
                                  type="button"
                                  onClick={() => setTextoEditando(textoEditando.filter((x) => x !== nome))}
                                  aria-controls={`doc-${nome}-texto`}
                                  aria-expanded="true"
                                  className="btn btn-sm btn-discreto"
                                >
                                  <ChevronUp /> Recolher
                                </button>
                              </div>
                              <textarea id={`doc-${nome}-texto`} rows={10} value={texto} onChange={(e) => setTexto(e.target.value)} className="campo leading-relaxed" />
                            </>
                          ) : (
                            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-t border-slate-100 pt-3">
                              <div className="min-w-0 flex-1">
                                <p className="rotulo">{rotuloTexto}</p>
                                <p className="texto-aux line-clamp-2 whitespace-pre-line">{texto.trim() || 'Sem texto: o termo sai só com os dados do documento.'}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setTextoEditando([...textoEditando, nome])}
                                aria-expanded="false"
                                className="btn btn-sm btn-secundario"
                              >
                                <Pencil /> Editar texto
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* 9.5: regra fixa (antes configurável): computadores, celulares e monitores exigem termo */}
                  <p className="ajuda px-1">
                    Exigem termo de responsabilidade: computadores, celulares e monitores. Entregar ou devolver um deles fora de uma admissão ou desligamento
                    mostra "Termo desatualizado" na ficha da pessoa e no Precisa de atenção. Acessórios (mouse, cabo) não geram pendência.
                  </p>
                </>
              )}
            </form>
          )}

          {/* UNIDADES */}
          {activeTab === 'unidades' && (
            <div className="space-y-3">
              {secao('Unidades', 'Locais da empresa (matriz, filiais) usados em equipamentos, contratos e fornecedores')}
              <UnidadesLista />
            </div>
          )}

          {activeTab === 'catalogo' && <CatalogoSettings />}
          {activeTab === 'prazos' && <PrazosSettings />}
        {/* 14/12: as configurações do monitoramento ficam no próprio menu Monitoramento (botão Configurar) */}
        {activeTab === 'monitoramento' && (
          <section className="cartao space-y-3 p-4">
            <h3 className="secao-titulo">Monitoramento</h3>
            <p className="texto-aux">Endereço do MeshCentral, chave do conector e regras dos alertas ficam no menu Monitoramento.</p>
            <button type="button" className="btn btn-primario" onClick={() => pedirNavegacao(comAba('monitoramento', 'configurar'))}>
              <Activity className="ico" aria-hidden="true" /> Abrir Monitoramento › Configurar
            </button>
          </section>
        )}
          {activeTab === 'patrimonio' && <PatrimonioSettings />}
          {activeTab === 'setores' && <SetoresSettings />}
          {activeTab === 'demonstracao' && mostraDemo && <ComecarUsoReal />}

        </div>
      </div>

      {/* Fase 5: papéis, setores e dados da empresa só são gravados aqui */}
      <BarraAlteracoes itens={itensPendentes} onCancelar={descartarTudo} onSalvar={salvarTudo} />
    </div>
  );
};
