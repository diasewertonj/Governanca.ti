/**
 * 13.2 · Administração › Minha conta › Empresas (só o responsável pela conta): as empresas atendidas pela conta.
 * Nova empresa (nome, CNPJ com busca, logo), editar, desativar ou reativar, e entrar nela.
 * A nova nasce com setores padrão e com catálogo, prazos e textos dos termos da empresa atual;
 * quem criou entra como administrador.
 */
import React, { useEffect, useState } from 'react';
import { Building2, LogIn, Pencil, Plus, Power, UserPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { Carregando, Vazio } from '../ui/Tela.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CampoCep, CampoCnpj } from '../ui/Campos.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { correcaoDoCnpj, mensagemCorrecaoCnpj } from '../../utils/correcaoCnpj.ts';
import { logoParaDataUrl } from '../../utils/logoArquivo.ts';
import { formatarCep } from '../../utils/mascaras.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { arvoreEmpresas } from '../../utils/empresas.ts';
import type { DadosCep, DadosCnpj } from '../../services/consultas.ts';
import {
  concederAcessoDb,
  criarEmpresaDb,
  definirSituacaoEmpresaDb,
  editarEmpresaDb,
  listarEmpresasConta,
  type EmpresaDaConta,
  type NovaEmpresa,
} from '../../services/empresasDb.ts';

const Logo: React.FC<{ url?: string; nome: string }> = ({ url, nome }) => {
  const [falhou, setFalhou] = useState(false);
  if (url && !falhou)
    return <img src={url} alt="" onError={() => setFalhou(true)} className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain" referrerPolicy="no-referrer" />;
  const iniciais =
    nome
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || 'E';
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 font-semibold text-white" aria-hidden="true">
      {iniciais}
    </span>
  );
};

/** Nova empresa ou edição: nome, CNPJ (a busca preenche razão social e endereço) e logo */
const FormEmpresa: React.FC<{ empresa: EmpresaDaConta | null; onFechar: () => void; onSalvo: (id: string, nova: boolean) => void }> = ({
  empresa,
  onFechar,
  onSalvo,
}) => {
  const [dados, setDados] = useState<NovaEmpresa>({ nome: empresa?.nome || '', cnpj: empresa?.cnpj || '', logoUrl: empresa?.logoUrl || '' });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const logoEnviado = !!dados.logoUrl?.startsWith('data:image/');
  const logoInvalido = !!dados.logoUrl && !logoEnviado && !/^https:\/\//i.test(dados.logoUrl);
  const mudar = (parcial: Partial<NovaEmpresa>) => setDados((d) => ({ ...d, ...parcial }));

  // Lote 2: razão social já preenchida e diferente só troca com confirmação;
  // endereço/CEP/cidade preenchem só o que estiver vazio (não sobrescreve)
  const achouCnpj = async (d: DadosCnpj) => {
    const correcao = correcaoDoCnpj({ razaoSocial: dados.razaoSocial }, d);
    let razaoSocial = correcao.razaoSocial || dados.razaoSocial;
    if (correcao.confirmar && (await confirmar(mensagemCorrecaoCnpj(correcao.confirmar)))) {
      razaoSocial = correcao.confirmar.nova;
    }
    setDados((v) => ({
      ...v,
      nome: v.nome.trim() ? v.nome : d.nomeFantasia || d.razaoSocial,
      razaoSocial,
      endereco: v.endereco?.trim() ? v.endereco : d.endereco,
      cep: v.cep?.trim() ? v.cep : d.cep ? formatarCep(d.cep) : undefined,
      cidadeUF: v.cidadeUF?.trim() ? v.cidadeUF : [d.cidade, d.uf].filter(Boolean).join(' - ') || undefined,
    }));
  };

  const achouCep = (d: DadosCep) =>
    setDados((v) => ({
      ...v,
      endereco: v.endereco?.trim() ? v.endereco : [d.endereco, d.bairro].filter(Boolean).join(' - ') || undefined,
      cidadeUF: v.cidadeUF?.trim() ? v.cidadeUF : [d.cidade, d.uf].filter(Boolean).join(' - ') || undefined,
    }));

  const enviarLogo = async (arquivo?: File) => {
    if (!arquivo) return;
    setErro('');
    try {
      mudar({ logoUrl: await logoParaDataUrl(arquivo) });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dados.nome.trim()) return setErro('Informe o nome da empresa.');
    if (logoInvalido) return setErro('O link do logo precisa começar com https://');
    setSalvando(true);
    setErro('');
    try {
      if (empresa) {
        await editarEmpresaDb(empresa.id, dados);
        onSalvo(empresa.id, false);
      } else {
        onSalvo(await criarEmpresaDb(dados), true);
      }
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
    }
  };

  return (
    <Janela
      titulo={empresa ? `Editar ${empresa.nome}` : 'Nova empresa'}
      subtitulo={empresa ? 'Os demais dados ficam em Empresa e configurações, dentro da empresa' : 'Nasce com setores padrão e com o catálogo, os prazos e os termos da empresa atual'}
      icone={<Building2 />}
      onFechar={onFechar}
      rodape={
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onFechar} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="submit" form="form-empresa" disabled={salvando} className="btn btn-primario">
            {salvando ? 'Salvando…' : empresa ? 'Salvar' : 'Criar empresa'}
          </button>
        </div>
      }
    >
      <form id="form-empresa" onSubmit={salvar} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="empresa-cnpj" className="rotulo">
              CNPJ
            </label>
            <CampoCnpj id="empresa-cnpj" value={dados.cnpj || ''} onChange={(v) => mudar({ cnpj: v })} onAchado={achouCnpj} />
            <p className="ajuda">"Buscar" preenche o nome, a razão social e o endereço.</p>
          </div>
          <div>
            <label htmlFor="empresa-nome" className="rotulo">
              Nome da empresa
            </label>
            <input id="empresa-nome" required value={dados.nome} onChange={(e) => mudar({ nome: e.target.value })} className="campo" />
            {dados.razaoSocial && <p className="ajuda">Razão social: {dados.razaoSocial}</p>}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="empresa-cep" className="rotulo">
              CEP
            </label>
            <CampoCep id="empresa-cep" value={dados.cep || ''} onChange={(v) => mudar({ cep: v })} onAchado={achouCep} />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="empresa-endereco" className="rotulo">
              Endereço (rua, número, complemento, bairro)
            </label>
            <input id="empresa-endereco" value={dados.endereco || ''} onChange={(e) => mudar({ endereco: e.target.value })} className="campo" />
          </div>
          <div>
            <label htmlFor="empresa-cidade" className="rotulo">
              Cidade / UF
            </label>
            <input id="empresa-cidade" value={dados.cidadeUF || ''} onChange={(e) => mudar({ cidadeUF: e.target.value })} className="campo" />
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Logo url={logoInvalido ? undefined : dados.logoUrl} nome={dados.nome || 'Empresa'} />
          <div className="min-w-[14rem] flex-1">
            <label htmlFor="empresa-logo-arquivo" className="rotulo">
              Logo (PNG, JPG, WEBP ou SVG)
            </label>
            <input
              id="empresa-logo-arquivo"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => {
                void enviarLogo(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="campo"
            />
          </div>
          {logoEnviado ? (
            <button type="button" onClick={() => mudar({ logoUrl: '' })} className="btn btn-sm btn-discreto">
              Remover logo
            </button>
          ) : (
            <div className="min-w-[14rem] flex-1">
              <label htmlFor="empresa-logo" className="rotulo">
                ou um link https
              </label>
              <input
                id="empresa-logo"
                type="url"
                value={dados.logoUrl || ''}
                onChange={(e) => mudar({ logoUrl: e.target.value })}
                placeholder="https://www.cliente.com.br/logo.png"
                aria-invalid={logoInvalido}
                className="campo"
              />
            </div>
          )}
        </div>
        {erro && <p className="erro">{erro}</p>}
      </form>
    </Janela>
  );
};

/** Seção 64: aba Empresas de Minha conta (só o responsável pela conta) */
export const EmpresasDaConta: React.FC = () => {
  const { trocarEmpresa, recarregarEmpresas, currentUser } = useApp();
  const [lista, setLista] = useState<EmpresaDaConta[] | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState<{ texto: string; entrarEm?: EmpresaDaConta } | null>(null);
  const [editando, setEditando] = useState<EmpresaDaConta | 'nova' | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = async () => {
    try {
      const l = await listarEmpresasConta();
      setLista(l);
      setErro('');
      return l;
    } catch (err) {
      setErro(mensagemDeErro(err));
      setLista([]);
      return [];
    }
  };

  useEffect(() => {
    let vivo = true;
    listarEmpresasConta().then(
      (l) => vivo && setLista(l),
      (err: unknown) => {
        if (!vivo) return;
        setErro(mensagemDeErro(err));
        setLista([]);
      }
    );
    return () => {
      vivo = false;
    };
  }, []);

  const depoisDeMudar = async () => {
    const [l] = await Promise.all([carregar(), recarregarEmpresas()]);
    return l;
  };

  const salvo = async (id: string, nova: boolean) => {
    setEditando(null);
    const l = await depoisDeMudar();
    const e = l.find((x) => x.id === id);
    setAviso({ texto: nova ? `${e?.nome || 'Empresa'} criada. Você já é Administrador da T.I. nela.` : 'Empresa salva.', entrarEm: nova ? e : undefined });
  };

  const acao = async (id: string, fn: () => Promise<unknown>, texto: string) => {
    setOcupado(id);
    setErro('');
    try {
      await fn();
      await depoisDeMudar();
      setAviso({ texto });
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setOcupado(null);
    }
  };

  const mudarSituacao = async (e: EmpresaDaConta) => {
    if (e.ativa) {
      const ok = await confirmar({
        titulo: `Desativar ${e.nome}`,
        mensagem: 'Ninguém entra nesta empresa enquanto ela estiver desativada. Os dados ficam guardados e ela pode ser reativada depois.',
        confirmar: 'Desativar',
        cancelar: 'Voltar',
        perigo: true,
      });
      if (!ok) return;
    }
    void acao(e.id, () => definirSituacaoEmpresaDb(e.id, !e.ativa), e.ativa ? `${e.nome} desativada.` : `${e.nome} reativada.`);
  };

  // Lote 2: dar acesso a si mesmo amplia o acesso — confirma antes de salvar
  const darAcessoAMim = async (e: EmpresaDaConta) => {
    if (!currentUser) return;
    const ok = await confirmar({
      titulo: 'Ampliar acesso',
      mensagem: `Você passa a acessar ${e.nome} como Administrador da T.I. Fica registrado quem mudou.`,
      confirmar: 'Dar acesso a mim',
      cancelar: 'Voltar',
    });
    if (ok) void acao(e.id, () => concederAcessoDb(currentUser.id, e.id, 'ti_admin'), `Você agora acessa ${e.nome} como Administrador da T.I.`);
  };

  const entrar = (e: EmpresaDaConta) => {
    setOcupado(e.id);
    void trocarEmpresa(e.id).then((ok) => !ok && setOcupado(null));
  };

  const ativas = (lista || []).filter((e) => e.ativa).length;
  // 07/12 (modelo A): a principal no topo; as gerenciadas abaixo, recuadas
  const arvore = arvoreEmpresas(lista || []);
  const ordenada = arvore.principal ? [arvore.principal, ...arvore.gerenciadas] : lista || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="texto-aux">
          {lista
            ? `${ativas} ${ativas === 1 ? 'empresa ativa' : 'empresas ativas'} na conta. Cada uma tem os próprios dados, pessoas e configurações.`
            : 'Empresas atendidas pela conta'}
        </p>
        <button type="button" onClick={() => setEditando('nova')} className="btn btn-primario">
          <Plus />
          Nova empresa
        </button>
      </div>
      {aviso && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
          <span className="flex-1">{aviso.texto}</span>
          {aviso.entrarEm && (
            <button type="button" onClick={() => entrar(aviso.entrarEm!)} className="btn btn-sm btn-primario">
              <LogIn />
              Entrar em {aviso.entrarEm.nome}
            </button>
          )}
          <button type="button" onClick={() => setAviso(null)} className="btn btn-sm btn-discreto">
            Ocultar
          </button>
        </div>
      )}
      {erro && <p className="erro">{erro}</p>}

      {!lista ? (
        <Carregando linhas={3} />
      ) : lista.length === 0 ? (
        <Vazio titulo="Nenhuma empresa" icone={<Building2 className="ico-lg" />}>
          Crie a primeira empresa atendida pela conta.
        </Vazio>
      ) : (
        // 21/12: em 1280×720 a coluna Ações saía da caixa (overflow: clip) e Desativar não era clicável:
        // as ações quebram linha e, se ainda faltar espaço, a própria caixa rola na horizontal
        <div className="cartao-tabela overflow-x-auto">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Empresa</th>
                {/* 22/12: de 768 a 1279 px o CNPJ vai para baixo do nome e "Logins" some: as Ações cabem na tela */}
                <th className="md:max-xl:hidden">CNPJ</th>
                <th className="num">Pessoas</th>
                <th className="num md:max-xl:hidden">Logins com acesso</th>
                <th>Situação</th>
                <th className="num">Ações</th>
              </tr>
            </thead>
            <tbody>
              {ordenada.map((e) => (
                <React.Fragment key={e.id}>
                {arvore.principal && e === arvore.gerenciadas[0] && (
                  <tr aria-hidden="true">
                    <td colSpan={6} className="texto-aux bg-slate-50 py-1.5">
                      Gerenciadas por {arvore.principal.nome}
                    </td>
                  </tr>
                )}
                <tr className={e.ativa ? 'cursor-pointer' : 'cursor-pointer opacity-70'} onClick={() => setEditando(e)}>
                  <td data-label="Empresa">
                    <span className={`flex items-center gap-3 ${arvore.principal && !e.principal ? 'ml-3 border-l-2 border-slate-200 pl-3' : ''}`}>
                      <Logo url={e.logoUrl} nome={e.nome} />
                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-semibold text-slate-900">{e.nome}</span>
                          {arvore.principal && (
                            <span className={`selo shrink-0 ${e.principal ? 'selo-info' : 'selo-neutro'}`}>{e.principal ? 'Principal' : 'Gerenciada'}</span>
                          )}
                        </span>
                        {e.razaoSocial && e.razaoSocial !== e.nome && <span className="texto-aux block truncate">{e.razaoSocial}</span>}
                        <span className="texto-aux hidden md:max-xl:block">
                          {e.cnpj || 'Sem CNPJ'} · {e.acessos} {e.acessos === 1 ? 'login' : 'logins'}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td data-label="CNPJ" className="whitespace-nowrap md:max-xl:hidden">
                    {e.cnpj || <span className="texto-aux">Sem CNPJ</span>}
                  </td>
                  <td data-label="Pessoas" className="num">
                    {e.pessoas}
                  </td>
                  <td data-label="Logins com acesso" className="num md:max-xl:hidden">
                    {e.acessos}
                  </td>
                  <td data-label="Situação" className="whitespace-nowrap">
                    <span className={`selo ${e.ativa ? 'selo-ok' : 'selo-neutro'}`}>{e.ativa ? 'Ativa' : 'Desativada'}</span>
                    {e.atual && <span className="selo selo-info ml-1">Em uso agora</span>}
                  </td>
                  <td data-label="Ações" className="num" onClick={(ev) => ev.stopPropagation()}>
                    <span className="inline-flex flex-wrap justify-end gap-1">
                      {e.ativa && !e.atual && e.tenhoAcesso && (
                        <button type="button" onClick={() => entrar(e)} disabled={!!ocupado} className="btn btn-sm btn-secundario">
                          <LogIn />
                          Entrar
                        </button>
                      )}
                      {e.ativa && !e.tenhoAcesso && currentUser && (
                        <button type="button" onClick={() => void darAcessoAMim(e)} disabled={!!ocupado} className="btn btn-sm btn-secundario">
                          <UserPlus />
                          <span className="md:max-xl:sr-only">Dar acesso a mim</span>
                        </button>
                      )}
                      <button type="button" onClick={() => setEditando(e)} disabled={!!ocupado} className="btn btn-sm btn-discreto" title={`Editar ${e.nome}`}>
                        <Pencil />
                        <span className="sr-only">Editar</span>
                      </button>
                      {/* A principal é a conta: não se desativa */}
                      {!e.atual && !e.principal && (
                        <button
                          type="button"
                          onClick={() => void mudarSituacao(e)}
                          disabled={!!ocupado}
                          className="btn btn-sm btn-discreto"
                          title={e.ativa ? `Desativar ${e.nome}` : `Reativar ${e.nome}`}
                        >
                          <Power />
                          <span className="md:max-xl:sr-only">{e.ativa ? 'Desativar' : 'Reativar'}</span>
                        </button>
                      )}
                    </span>
                  </td>
                </tr>
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <FormEmpresa empresa={editando === 'nova' ? null : editando} onFechar={() => setEditando(null)} onSalvo={(id, nova) => void salvo(id, nova)} />
      )}
    </div>
  );
};
