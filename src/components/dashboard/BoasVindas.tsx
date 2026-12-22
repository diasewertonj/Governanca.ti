/**
 * Seção 64 · Boas-vindas no 1º acesso (só para o Administrador da T.I.).
 * 4 passos na ordem lógica: Empresa · Setores e patrimônio · Pessoas e equipe ·
 * Começar (setor antes de pessoa; pessoa antes de perfil/login; tag antes de
 * equipamento). Cada "Próximo" grava o passo; "Pular este passo" avança sem
 * gravar. 22/12: "Pular por agora", fechar e Concluir gravam a data em
 * configuracoes_empresa.boas_vindas_em (antes pular não gravava e a janela
 * voltava a cada acesso).
 * Na demonstração (sem banco) não aparece.
 * "Rever boas-vindas" (Empresa e configurações › Dados e logo) reabre pelo evento EVENTO_BOAS_VINDAS.
 */
import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Home, Laptop, Sparkles, Tag, Upload, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { UserRole } from '../../types/index.ts';
import { CampoCnpj } from '../ui/Campos.tsx';
import { Janela } from '../ui/Janela.tsx';
import type { DadosCnpj } from '../../services/consultas.ts';
import { logoParaDataUrl } from '../../utils/logoArquivo.ts';
import { exemploTag } from '../../utils/patrimonio.ts';
import { EVENTO_BOAS_VINDAS } from '../../utils/navegacao.ts';
import { DESCRICAO_PAPEL, NIVEL_DONO, NIVEL_PAPEL, ROTULO_PAPEL, ampliaAcesso, papeisQueDou } from '../../utils/papeis.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { SETORES_PADRAO, setorJaExiste } from '../../utils/setores.ts';
import { correcaoDoCnpj, mensagemCorrecaoCnpj } from '../../utils/correcaoCnpj.ts';
import { pessoasDaBase } from '../../utils/pessoas.ts';
import { comAba } from '../../utils/navegacao.ts';

/** Setores sugeridos no passo 2: os mesmos semeados na criação da empresa (utils/setores.ts) */
const SETORES_SUGERIDOS = SETORES_PADRAO;

const PASSOS = [
  { titulo: 'Empresa', icone: Building2 },
  { titulo: 'Setores e patrimônio', icone: Tag },
  { titulo: 'Pessoas e equipe', icone: Users },
  { titulo: 'Começar', icone: Sparkles },
];

const PERFIS_DA_EQUIPE: UserRole[] = ['ti_admin', 'ti_suporte', 'rh', 'compras'];

export const BoasVindas: React.FC<{ onNavigate: (v: string) => void }> = ({ onNavigate }) => {
  const { settings, updateSettings, isSupabaseConnected, currentRole, souAdminDaConta, currentUser, departments, addDepartment, employees, updateEmployeeRole } =
    useApp();
  const [fechada, setFechada] = useState(false);
  const [reaberta, setReaberta] = useState(false);
  const [passo, setPasso] = useState(0);

  // Rever boas-vindas: reabre do começo, mesmo já vista
  useEffect(() => {
    const abrir = () => {
      setPasso(0);
      setReaberta(true);
    };
    window.addEventListener(EVENTO_BOAS_VINDAS, abrir);
    return () => window.removeEventListener(EVENTO_BOAS_VINDAS, abrir);
  }, []);

  // Passo 1: dados da empresa
  const [razaoSocial, setRazaoSocial] = useState(settings.razaoSocial || '');
  const [nomeFantasia, setNomeFantasia] = useState(settings.nomeFantasia || '');
  const [cnpj, setCnpj] = useState(settings.cnpj || '');
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [erroLogo, setErroLogo] = useState('');
  // Passo 2: tag e setores
  const [prefixo, setPrefixo] = useState(settings.padraoTag?.prefixo || '');
  const [digitos, setDigitos] = useState(String(settings.padraoTag?.digitos || 4));
  // Lote 1: o código é a identidade do setor; casa só por ele (nome parecido não duplica nem esconde)
  const existe = (s: { codigo: string }) => setorJaExiste(departments, s.codigo);
  const [setoresMarcados, setSetoresMarcados] = useState<string[]>([]);
  // Passo 3: perfis escolhidos (gravados no "Próximo")
  const [perfis, setPerfis] = useState<Record<string, UserRole>>({});

  // Ao (re)abrir, o formulário parte do que está salvo
  const [base, setBase] = useState('');
  const chaveBase = `${reaberta}:${settings.razaoSocial}:${settings.cnpj}:${settings.padraoTag?.prefixo}`;
  if (base !== chaveBase) {
    setBase(chaveBase);
    setRazaoSocial(settings.razaoSocial || '');
    setNomeFantasia(settings.nomeFantasia || '');
    setCnpj(settings.cnpj || '');
    setLogoUrl(settings.logoUrl || '');
    setPrefixo(settings.padraoTag?.prefixo || '');
    setDigitos(String(settings.padraoTag?.digitos || 4));
  }

  // Só o Administrador da T.I. (quem grava as configurações); null = ainda não vista; ausente = sem SQL
  const ehAdmin = currentRole === 'ti_admin';
  const primeiraVez = isSupabaseConnected && ehAdmin && settings.boasVindasEm === null && !fechada;
  if (!ehAdmin || !isSupabaseConnected || !(primeiraVez || reaberta)) return null;

  // 22/12 (achado do teste como usuário): "Pular por agora" e fechar também gravam a data —
  // antes a janela voltava a cada acesso. Para ver de novo: "Rever boas-vindas" (Empresa e configurações)
  const encerrar = (concluir = false) => {
    setFechada(true);
    setReaberta(false);
    setPasso(0);
    if (concluir && settings.boasVindasEm !== undefined) updateSettings({ boasVindasEm: new Date().toISOString() });
    // Pular/fechar: grava em silêncio (conta só leitura recusa sem mostrar erro)
    else if (settings.boasVindasEm === null) updateSettings({ boasVindasEm: new Date().toISOString() }, { silencioso: true });
  };
  const pularPorAgora = () => encerrar();

  // Busca de CNPJ: vazio preenche; razão social diferente só troca com confirmação
  const preencherDoCnpj = async (d: DadosCnpj) => {
    const correcao = correcaoDoCnpj({ razaoSocial, nomeFantasia }, d);
    if (correcao.razaoSocial) setRazaoSocial(correcao.razaoSocial);
    if (correcao.nomeFantasia) setNomeFantasia(correcao.nomeFantasia);
    if (correcao.confirmar && (await confirmar(mensagemCorrecaoCnpj(correcao.confirmar)))) {
      setRazaoSocial(correcao.confirmar.nova);
    }
  };
  const enviarLogo = async (arquivo?: File) => {
    if (!arquivo) return;
    setErroLogo('');
    try {
      setLogoUrl(await logoParaDataUrl(arquivo));
    } catch (e) {
      setErroLogo(e instanceof Error ? e.message : String(e));
    }
  };

  const dig = Math.min(8, Math.max(1, Math.round(Number(digitos) || 4)));
  const meuNivel = souAdminDaConta ? NIVEL_DONO : NIVEL_PAPEL[currentRole] || 1;
  // Base oficial (ativas, sem externo/perfil de outra empresa), sem o próprio
  // administrador — ele aparece na lista como "Você", para o passo não nascer vazio
  const equipe = pessoasDaBase(employees)
    .filter((e) => e.id !== currentUser?.id)
    .sort((a, b) => a.nome.localeCompare(b.nome));

  /** Grava o passo atual (só o que mudou) */
  const gravarPasso = () => {
    if (passo === 0) {
      const mudou =
        razaoSocial.trim() !== (settings.razaoSocial || '') ||
        nomeFantasia.trim() !== (settings.nomeFantasia || '') ||
        cnpj.trim() !== (settings.cnpj || '') ||
        logoUrl.trim() !== (settings.logoUrl || '');
      if (mudou)
        updateSettings({ razaoSocial: razaoSocial.trim(), nomeFantasia: nomeFantasia.trim(), cnpj: cnpj.trim(), logoUrl: logoUrl.trim() || undefined });
    }
    if (passo === 1) {
      const p = prefixo.trim().toUpperCase();
      if (p && (p !== settings.padraoTag?.prefixo || dig !== settings.padraoTag?.digitos))
        updateSettings({ padraoTag: { prefixo: p, digitos: dig, porTipo: settings.padraoTag?.porTipo } });
      SETORES_SUGERIDOS.filter((s) => setoresMarcados.includes(s.codigo) && !existe(s)).forEach((s) => addDepartment({ ...s, ativo: true }));
      setSetoresMarcados([]);
    }
    if (passo === 2) {
      Object.entries(perfis).forEach(([id, papel]) => {
        const emp = employees.find((e) => e.id === id);
        if (emp && (emp.role || 'colaborador') !== papel) updateEmployeeRole(id, papel);
      });
      setPerfis({});
    }
  };

  // Lote 2: o passo da equipe grava no "Próximo" (salvar explícito); se alguma
  // escolha amplia o acesso, confirma antes. Cancelar fica no passo, sem gravar.
  const proximo = async () => {
    if (passo === 2) {
      const ampliacoes = Object.entries(perfis).flatMap(([id, papel]) => {
        const emp = employees.find((e) => e.id === id);
        const atual = emp?.role || 'colaborador';
        return emp && ampliaAcesso(atual, papel)
          ? [`${emp.nome}: ${ROTULO_PAPEL[atual]} → ${ROTULO_PAPEL[papel]} (${DESCRICAO_PAPEL[papel]})`]
          : [];
      });
      if (
        ampliacoes.length > 0 &&
        !(await confirmar({
          titulo: 'Ampliar acesso',
          mensagem: `Estas escolhas ampliam o acesso:\n${ampliacoes.join('\n')}\n\nFica registrado quem mudou.`,
          confirmar: 'Salvar e ampliar',
          cancelar: 'Voltar',
        }))
      )
        return;
    }
    gravarPasso();
    setPasso((p) => Math.min(p + 1, PASSOS.length - 1));
  };
  const irPara = (vista: string) => {
    encerrar(true);
    onNavigate(vista);
  };

  const logoInvalido = logoUrl.trim() !== '' && !logoUrl.startsWith('data:image/') && !/^https:\/\//i.test(logoUrl.trim());
  const ultimo = passo === PASSOS.length - 1;

  return (
    <Janela
      titulo="Boas-vindas ao Nexus"
      subtitulo={`Passo ${passo + 1} de ${PASSOS.length}: ${PASSOS[passo].titulo}. Dá para mudar tudo depois em Empresa e configurações e em Pessoas e acessos.`}
      icone={<Sparkles />}
      tamanho="m"
      onFechar={pularPorAgora}
      rodape={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={pularPorAgora} className="btn btn-sm btn-discreto">
            Pular por agora
          </button>
          <span className="flex flex-wrap gap-2">
            {passo > 0 && (
              <button type="button" onClick={() => setPasso((p) => p - 1)} className="btn btn-sm btn-secundario">
                Voltar
              </button>
            )}
            {!ultimo && (
              <button type="button" onClick={() => setPasso((p) => p + 1)} className="btn btn-sm btn-secundario">
                Pular este passo
              </button>
            )}
            {ultimo ? (
              <button type="button" onClick={() => encerrar(true)} className="btn btn-sm btn-primario">
                <CheckCircle2 /> Concluir
              </button>
            ) : (
              <button type="button" onClick={() => void proximo()} disabled={passo === 0 && logoInvalido} className="btn btn-sm btn-primario">
                Próximo
              </button>
            )}
          </span>
        </div>
      }
    >
      {/* Andamento dos passos */}
      <ol aria-label="Passos das boas-vindas" className="mb-4 flex flex-wrap gap-2 text-sm">
        {PASSOS.map((p, i) => {
          const Icone = p.icone;
          return (
            <li
              key={p.titulo}
              aria-current={i === passo ? 'step' : undefined}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 ${
                i === passo ? 'bg-slate-800 font-semibold text-white' : i < passo ? 'bg-slate-100 text-slate-600' : 'bg-slate-50 text-slate-500'
              }`}
            >
              <Icone className="h-3.5 w-3.5" aria-hidden="true" />
              {i + 1}. {p.titulo}
            </li>
          );
        })}
      </ol>

      {passo === 0 && (
        <div className="space-y-3">
          <p className="texto-aux">Os dados aparecem no cabeçalho dos termos, nas etiquetas e na tela de entrada.</p>
          <div>
            <label htmlFor="bv-cnpj" className="rotulo">CNPJ</label>
            <CampoCnpj id="bv-cnpj" value={cnpj} onChange={setCnpj} onAchado={preencherDoCnpj} />
            <p className="ajuda">"Buscar" preenche o que estiver vazio e, se a razão social achada for diferente da atual, pergunta antes de corrigir.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="bv-razao" className="rotulo">Razão social</label>
              <input id="bv-razao" value={razaoSocial} onChange={(e) => setRazaoSocial(e.target.value)} className="campo" />
            </div>
            <div>
              <label htmlFor="bv-fantasia" className="rotulo">Nome fantasia</label>
              <input id="bv-fantasia" value={nomeFantasia} onChange={(e) => setNomeFantasia(e.target.value)} className="campo" />
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[14rem] flex-1">
              <label htmlFor="bv-logo" className="rotulo">Logo (opcional: PNG, JPG, WEBP ou SVG)</label>
              <input
                id="bv-logo"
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
            {logoUrl.trim() && !logoInvalido && (
              <span className="flex items-center gap-2">
                <img src={logoUrl.trim()} alt="Prévia do logo" className="h-10 w-auto max-w-[10rem] rounded-lg border border-slate-200 bg-white object-contain p-1" referrerPolicy="no-referrer" />
                <button type="button" onClick={() => setLogoUrl('')} className="link text-sm">
                  Remover
                </button>
              </span>
            )}
          </div>
        </div>
      )}

      {passo === 1 && (
        <div className="space-y-4">
          <div>
            <h3 className="secao-titulo">Setores</h3>
            <p className="ajuda">Marque os que a empresa tem. Os que já existem ficam de fora; outros setores, em Empresa e configurações › Setores.</p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SETORES_SUGERIDOS.map((s) => {
                const ja = existe(s);
                return (
                  <label key={s.codigo} className={`flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm ${ja ? 'text-slate-500' : ''}`}>
                    <input
                      type="checkbox"
                      checked={ja || setoresMarcados.includes(s.codigo)}
                      disabled={ja}
                      onChange={(e) =>
                        setSetoresMarcados((m) => (e.target.checked ? [...m, s.codigo] : m.filter((c) => c !== s.codigo)))
                      }
                    />
                    <span className="flex-1">{s.nome}</span>
                    {ja && <span className="selo selo-neutro">Já existe</span>}
                  </label>
                );
              })}
            </div>
          </div>
          <div>
            <h3 className="secao-titulo">Tag de patrimônio</h3>
            <p className="ajuda">A etiqueta sugerida no cadastro de equipamentos. Séries por tipo ficam em Empresa e configurações › Patrimônio (tag).</p>
            <div className="mt-2 grid max-w-md grid-cols-2 gap-3">
              <div>
                <label htmlFor="bv-prefixo" className="rotulo">Prefixo</label>
                <input id="bv-prefixo" value={prefixo} onChange={(e) => setPrefixo(e.target.value.toUpperCase())} placeholder="PAT-" className="campo font-mono" />
              </div>
              <div>
                <label htmlFor="bv-digitos" className="rotulo">Dígitos do número</label>
                <input id="bv-digitos" type="number" min={1} max={8} value={digitos} onChange={(e) => setDigitos(e.target.value)} className="campo" />
              </div>
            </div>
            {prefixo.trim() && <p className="texto-aux mt-1">Exemplo: <span className="font-mono">{exemploTag({ prefixo: prefixo.trim(), digitos: dig })}</span></p>}
          </div>
        </div>
      )}

      {passo === 2 && (
        <div className="space-y-3">
          <p className="texto-aux">
            Primeiro as pessoas, depois o perfil de quem trabalha com você no Nexus. Já tem a lista em planilha? Importe
            todo mundo de uma vez; o perfil e o login ("Criar acesso", em Pessoas e acessos) vêm depois — a equipe só
            fica pronta com perfil e login criados.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => irPara(comAba('collaborators', 'importar'))} className="btn btn-sm btn-secundario">
              <Upload /> Importar colaboradores da planilha
            </button>
            <button type="button" onClick={() => irPara('collaborators')} className="btn btn-sm btn-secundario">
              <Users /> Cadastrar em Colaboradores
            </button>
          </div>
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {currentUser && (
              <li className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2">
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-900">{currentUser.nome} (você)</span>
                  <span className="texto-aux block">{currentUser.cargo || currentUser.email}</span>
                </span>
                <span className="selo selo-info">{ROTULO_PAPEL.ti_admin}</span>
              </li>
            )}
            {equipe.map((e) => {
              const atual = e.role || 'colaborador';
              const opcoes = papeisQueDou(meuNivel, atual).filter((p) => p === 'colaborador' || PERFIS_DA_EQUIPE.includes(p));
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-900">{e.nome}</span>
                    <span className="texto-aux block">{e.cargo || e.email}</span>
                    <span className={`selo mt-1 ${e.temLogin ? 'selo-ok' : 'selo-neutro'}`}>{e.temLogin ? 'Tem login' : 'Sem login ainda'}</span>
                  </span>
                  <select
                    aria-label={`Perfil de ${e.nome}`}
                    value={perfis[e.id] ?? atual}
                    disabled={NIVEL_PAPEL[atual] >= meuNivel}
                    onChange={(ev) => setPerfis((p) => ({ ...p, [e.id]: ev.target.value as UserRole }))}
                    className="campo campo-sm w-auto"
                  >
                    {opcoes.map((p) => (
                      <option key={p} value={p}>
                        {ROTULO_PAPEL[p]}
                      </option>
                    ))}
                  </select>
                </li>
              );
            })}
          </ul>
          {equipe.length === 0 && (
            <p className="ajuda">Por enquanto só você. Importe ou cadastre as pessoas e volte aqui pelo "Rever boas-vindas" — ou dê os perfis em Pessoas e acessos.</p>
          )}
          <p className="ajuda">{ROTULO_PAPEL.ti_admin} tem acesso total; {ROTULO_PAPEL.ti_suporte} atende chamados e cuida do inventário; RH abre admissões e desligamentos; Compras cuida dos pedidos.</p>
        </div>
      )}

      {passo === 3 && (
        <div className="space-y-3">
          <p className="texto-aux">Pronto para começar. O cartão "Configuração inicial" no Início mostra o que ainda falta.</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => irPara(comAba('collaborators', 'importar'))} className="btn btn-secundario justify-start">
              <Upload /> Importar colaboradores
            </button>
            <button type="button" onClick={() => irPara(comAba('assets', 'importar'))} className="btn btn-secundario justify-start">
              <Upload /> Importar equipamentos
            </button>
            <button type="button" onClick={() => irPara('collaborators')} className="btn btn-secundario justify-start">
              <Users /> Cadastrar colaboradores
            </button>
            <button type="button" onClick={() => irPara('assets')} className="btn btn-secundario justify-start">
              <Laptop /> Cadastrar equipamentos
            </button>
            <button type="button" onClick={() => irPara('dashboard')} className="btn btn-secundario justify-start">
              <Home /> Ir para o Início
            </button>
          </div>
        </div>
      )}
    </Janela>
  );
};
