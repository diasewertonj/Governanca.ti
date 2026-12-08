/**
 * Administração › Pessoas e acessos: a equipe do sistema (08/12: só perfis acima de Colaborador,
 * prestadores e o dono; o perfil também muda na ficha da pessoa).
 * Junta os usuários do sistema (papel, Criar acesso, nova senha provisória e acesso a outras
 * empresas), os setores e, para o responsável pela conta, as empresas da conta e a equipe.
 * Papéis e situação dos setores ficam em rascunho até "Salvar alterações".
 */
import React, { useEffect, useState } from 'react';
import { Building2, Copy, Headset, KeyRound, MapPin, Plus, ShieldCheck, ShoppingCart, Trash2, User, Users, type LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { Employee, UserRole } from '../../types/index.ts';
import { ehColaboradorDaEmpresa } from '../../types/index.ts';
import { DESCRICAO_PAPEL, NIVEL_DONO, NIVEL_PAPEL, PAPEIS, RESPONSAVEL_CONTA, ROTULO_PAPEL, papeisQueDou } from '../../utils/papeis.ts';
import { usuariosDaEmpresa, type UsuarioDaEmpresa } from '../../services/empresasDb.ts';
import { BarraAlteracoes } from '../comum/BarraAlteracoes.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { Abas } from '../ui/Abas.tsx';
import { Busca, CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { Janela } from '../ui/Janela.tsx';
import { AcessoOutrasEmpresas } from './AcessoOutrasEmpresas.tsx';
import { EmpresasDaConta } from './EmpresasView.tsx';
import { EquipeAcessos } from './EquipeAcessos.tsx';
import { Numero } from '../gestao/pecas.tsx';
import { COR_ASSUNTO, assuntoDe } from '../ui/CartaoInfo.tsx';

const COR_ASSUNTO_TECNICO = assuntoDe('Técnico').cor;

type Aba = 'usuarios' | 'setores' | 'empresas' | 'equipe';
type Filtro = 'todos' | 'com_login' | 'sem_login';

/** 07/12: ícone e cor (do assunto) por perfil nos cartões do topo */
const COR_PAPEL: Record<UserRole, string> = {
  ti_admin: COR_ASSUNTO_TECNICO,
  ti_suporte: COR_ASSUNTO_TECNICO,
  rh: COR_ASSUNTO.pessoa,
  compras: COR_ASSUNTO.pedido,
  colaborador: COR_ASSUNTO.pessoa,
};
const ICONE_PAPEL: Record<UserRole, LucideIcon> = {
  ti_admin: ShieldCheck,
  ti_suporte: Headset,
  rh: Users,
  compras: ShoppingCart,
  colaborador: User,
};

const papelAtual = (emp: Employee): UserRole => emp.role || 'colaborador';

export const PessoasAcessosView: React.FC<{ abaInicial?: string }> = ({ abaInicial }) => {
  const {
    currentRole,
    souAdminDaConta,
    employees,
    departments,
    addDepartment,
    updateDepartment,
    deleteDepartment,
    updateEmployeeRole,
    acessoNexus,
    abrirFicha,
    empresas,
  } = useApp();
  const ehAdmin = currentRole === 'ti_admin';
  // 08/12: marcas (dono, prestador, várias empresas) e o que dá para fazer com cada pessoa (regra do banco)
  const meuNivel = souAdminDaConta ? NIVEL_DONO : NIVEL_PAPEL[currentRole] || 1;
  const [marcas, setMarcas] = useState<Record<string, UsuarioDaEmpresa>>({});
  const chaveEquipe = employees.map((e) => `${e.id}:${e.role}:${e.temLogin ? 1 : 0}:${e.status}`).join('|');
  useEffect(() => {
    let vivo = true;
    void usuariosDaEmpresa().then((m) => vivo && setMarcas(m));
    return () => {
      vivo = false;
    };
  }, [chaveEquipe]);

  // Usuários e setores: Administrador da T.I.; empresas e equipe: responsável pela conta
  const abasVisiveis: { id: Aba; rotulo: string }[] = [
    ...(ehAdmin
      ? [
          { id: 'usuarios' as const, rotulo: 'Acesso e perfis' },
          { id: 'setores' as const, rotulo: 'Setores' },
        ]
      : []),
    ...(souAdminDaConta
      ? [
          { id: 'empresas' as const, rotulo: 'Empresas da conta' },
          { id: 'equipe' as const, rotulo: 'Responsáveis pela conta' },
        ]
      : []),
  ];
  const [aba, setAba] = useState<Aba>(() => abasVisiveis.find((a) => a.id === abaInicial)?.id || abasVisiveis[0]?.id || 'usuarios');
  const abaAtiva = abasVisiveis.some((a) => a.id === aba) ? aba : abasVisiveis[0]?.id;

  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [acessoDe, setAcessoDe] = useState<Employee | null>(null);
  const [novoMembro, setNovoMembro] = useState('');
  const [novoPerfil, setNovoPerfil] = useState<UserRole>('ti_suporte');
  // Login novo de alguém da T.I. numa conta com várias empresas: já pergunta quais ele também atende
  const [aposCriar, setAposCriar] = useState(false);
  const [gerandoPara, setGerandoPara] = useState<string | null>(null);
  const [senha, setSenha] = useState<{ nome: string; email: string; senha: string } | { erro: string } | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);

  // Rascunho (Fase 5): nada grava até "Salvar alterações"
  const [papeisPendentes, setPapeisPendentes] = useState<Record<string, UserRole>>({});
  const [setoresPendentes, setSetoresPendentes] = useState<Record<string, boolean>>({});
  const itensPendentes: string[] = [
    ...Object.entries(papeisPendentes).flatMap(([id, papel]) => {
      const emp = employees.find((e) => e.id === id);
      return emp ? [`Perfil de acesso de ${emp.nome}: ${ROTULO_PAPEL[papelAtual(emp)]} → ${ROTULO_PAPEL[papel]}`] : [];
    }),
    ...Object.entries(setoresPendentes).flatMap(([id, ativo]) => {
      const dep = departments.find((d) => d.id === id);
      return dep ? [`Setor ${dep.nome}: ${ativo ? 'reativar' : 'inativar'}`] : [];
    }),
  ];
  useRegistrarPendencias('pessoas_acessos', itensPendentes);

  const avisar = (texto: string, erro = false) => {
    setAviso({ texto, erro });
    if (!erro) setTimeout(() => setAviso(null), 3000);
  };

  const descartar = () => {
    setPapeisPendentes({});
    setSetoresPendentes({});
  };

  const salvar = async () => {
    const viramAdmin = Object.entries(papeisPendentes)
      .filter(([id, papel]) => {
        const emp = employees.find((e) => e.id === id);
        return papel === 'ti_admin' && emp && papelAtual(emp) !== 'ti_admin';
      })
      .map(([id]) => employees.find((e) => e.id === id)?.nome);
    if (
      viramAdmin.length > 0 &&
      !(await confirmar({
        titulo: 'Acesso total',
        mensagem: `${viramAdmin.join(', ')} passa a ser ${ROTULO_PAPEL.ti_admin}: muda papéis, setores e configurações e anonimiza dados pessoais.`,
        confirmar: 'Dar acesso total',
        cancelar: 'Voltar',
      }))
    )
      return;
    Object.entries(papeisPendentes).forEach(([id, papel]) => updateEmployeeRole(id, papel));
    Object.entries(setoresPendentes).forEach(([id, ativo]) => updateDepartment(id, { ativo }));
    descartar();
    avisar('Alterações salvas.');
  };

  const alterarPapel = (emp: Employee, novo: UserRole) =>
    setPapeisPendentes((p) => {
      const resto = { ...p };
      if (novo === papelAtual(emp)) delete resto[emp.id];
      else resto[emp.id] = novo;
      return resto;
    });

  // "Criar acesso" (sem login) ou "Nova senha provisória" (já tem login): a senha aparece só agora
  const criarOuRedefinir = async (emp: Employee) => {
    const criar = !emp.temLogin;
    const ok = await confirmar({
      titulo: criar ? `Criar acesso para ${emp.nome}` : `Nova senha provisória para ${emp.nome}`,
      mensagem: criar
        ? `O login é o e-mail do cadastro (${emp.email}). A senha provisória aparece na tela uma vez só; no primeiro login o sistema pede uma senha nova.`
        : 'A senha atual deixa de valer. A senha provisória aparece na tela uma vez só.',
      confirmar: criar ? 'Criar acesso' : 'Gerar senha',
      cancelar: 'Voltar',
    });
    if (!ok) return;
    setGerandoPara(emp.id);
    setSenha(null);
    let r = await acessoNexus(emp.id, criar ? 'criar' : 'redefinir');
    if ('erro' in r && !criar && /ainda não tem acesso/i.test(r.erro)) r = await acessoNexus(emp.id, 'criar');
    setGerandoPara(null);
    setSenha('erro' in r ? { erro: r.erro } : { nome: emp.nome, ...r });
    const papel = papeisPendentes[emp.id] ?? papelAtual(emp);
    if (criar && !('erro' in r) && souAdminDaConta && empresas.length > 1 && (papel === 'ti_admin' || papel === 'ti_suporte')) {
      setAposCriar(true);
      setAcessoDe(emp);
    }
  };

  // ---------------- Setores ----------------
  const [novoSetor, setNovoSetor] = useState({ nome: '', codigo: '', descricao: '' });
  const adicionarSetor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoSetor.nome.trim() || !novoSetor.codigo.trim()) return;
    addDepartment({ nome: novoSetor.nome.trim(), codigo: novoSetor.codigo.trim().toUpperCase(), descricao: novoSetor.descricao.trim(), ativo: true });
    setNovoSetor({ nome: '', codigo: '', descricao: '' });
    avisar('Setor cadastrado.');
  };
  const excluirSetor = async (depId: string) => {
    const dep = departments.find((d) => d.id === depId);
    const vinculados = employees.filter((e) => e.setorId === depId).length;
    if (vinculados === 0 && !(await confirmar(`Excluir o setor "${dep?.nome}"?\n\nO setor sai das listas. Não dá para desfazer: para só tirar das listas, inative em vez de excluir.`))) return;
    setSetoresPendentes((p) => {
      const resto = { ...p };
      delete resto[depId];
      return resto;
    });
    const r = deleteDepartment(depId);
    if (!r.success) avisar(r.message || 'Não foi possível excluir o setor.', true);
    else avisar('Setor excluído.');
  };
  const alternarSetor = (depId: string, ativoExibido: boolean) => {
    const original = departments.find((d) => d.id === depId)?.ativo;
    setSetoresPendentes((p) => {
      const resto = { ...p };
      if (!ativoExibido === original) delete resto[depId];
      else resto[depId] = !ativoExibido;
      return resto;
    });
  };

  const termo = busca.trim().toLowerCase();
  // 08/12: aqui só a equipe do sistema (perfil acima de Colaborador, prestadores e o dono);
  // os demais funcionários ficam em Colaboradores e o acesso deles muda na ficha
  const daEquipe = (e: Employee) =>
    papelAtual(e) !== 'colaborador' || !ehColaboradorDaEmpresa(e) || !!marcas[e.id]?.ehDono || !!papeisPendentes[e.id];
  const usuarios = employees
    .filter((e) => e.status !== 'desligado')
    .filter(daEquipe)
    .filter((e) => {
      if (filtro === 'com_login' && !e.temLogin) return false;
      if (filtro === 'sem_login' && e.temLogin) return false;
      return !termo || [e.nome, e.email, e.matricula || '', e.cargo || ''].some((v) => v.toLowerCase().includes(termo));
    });

  if (!abaAtiva) {
    return (
      <div className="space-y-4">
        <CabecalhoTela titulo="Pessoas e acessos" />
        <Vazio titulo="Sem acesso a esta tela">Pessoas e acessos é do {ROTULO_PAPEL.ti_admin} e do {RESPONSAVEL_CONTA.toLowerCase()}.</Vazio>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Pessoas e acessos"
        subtitulo={
          abaAtiva === 'usuarios'
            ? 'A equipe do sistema: T.I., RH, Compras, prestadores e o dono da conta. O perfil define o que cada um vê e faz.'
            : abaAtiva === 'setores'
              ? 'Setores usados no cadastro de pessoas, nos custos por setor e nos relatórios'
              : abaAtiva === 'empresas'
                ? 'Empresas atendidas pela conta: criar, editar, desativar e entrar'
                : 'A equipe técnica e as empresas em que cada um atua. Clique na pessoa para abrir a ficha.'
        }
        abas={abasVisiveis.length > 1 ? <Abas rotulo="Pessoas e acessos" ativa={abaAtiva} onMudar={setAba} itens={abasVisiveis} /> : undefined}
        filtros={
          abaAtiva === 'usuarios' ? (
            <>
              <Busca id="acessos-busca" valor={busca} onMudar={setBusca} placeholder="Buscar por nome, e-mail, matrícula ou cargo..." />
              <select value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)} aria-label="Filtrar usuários" className="campo campo-sm">
                <option value="todos">Todas as pessoas ativas</option>
                <option value="com_login">Com login</option>
                <option value="sem_login">Sem login</option>
              </select>
            </>
          ) : undefined
        }
      />

      {aviso && (
        <p role={aviso.erro ? 'alert' : 'status'} className={aviso.erro ? 'erro' : 'rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800'}>
          {aviso.texto}
        </p>
      )}

      {abaAtiva === 'usuarios' && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {PAPEIS.filter((p) => p !== 'colaborador').map((p) => {
              const qtd = employees.filter((e) => e.status !== 'desligado' && papelAtual(e) === p).length;
              // 07/12: mesmo cartão com ícone das outras telas (um ícone por perfil)
              return (
                <Numero
                  key={p}
                  rotulo={ROTULO_PAPEL[p]}
                  valor={`${qtd} ${qtd === 1 ? 'pessoa' : 'pessoas'}`}
                  detalhe={DESCRICAO_PAPEL[p]}
                  icone={ICONE_PAPEL[p]}
                  cor={COR_PAPEL[p]}
                  onAbrir={() => {
                    setFiltro('todos');
                    setBusca('');
                  }}
                />
              );
            })}
          </div>

          {/* 08/12: dar um perfil do sistema a um funcionário (fica pendente até Salvar alterações) */}
          <div className="cartao flex flex-wrap items-end gap-3 p-3">
            <div className="min-w-[14rem] flex-1">
              <label htmlFor="equipe-pessoa" className="rotulo">Adicionar à equipe do sistema</label>
              <select id="equipe-pessoa" value={novoMembro} onChange={(e) => setNovoMembro(e.target.value)} className="campo campo-sm">
                <option value="">Escolha um colaborador da empresa</option>
                {employees
                  .filter((e) => e.status !== 'desligado' && !daEquipe(e))
                  .sort((a, b) => a.nome.localeCompare(b.nome))
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nome}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="equipe-perfil" className="rotulo">Perfil</label>
              <select id="equipe-perfil" value={novoPerfil} onChange={(e) => setNovoPerfil(e.target.value as UserRole)} className="campo campo-sm">
                {papeisQueDou(meuNivel)
                  .filter((p) => p !== 'colaborador')
                  .map((p) => (
                    <option key={p} value={p}>
                      {ROTULO_PAPEL[p]}
                    </option>
                  ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!novoMembro}
              onClick={() => {
                const emp = employees.find((e) => e.id === novoMembro);
                if (emp) alterarPapel(emp, novoPerfil);
                setNovoMembro('');
              }}
              className="btn btn-sm btn-secundario"
            >
              <Plus /> Adicionar
            </button>
            <p className="ajuda w-full">Os demais funcionários ficam em Colaboradores; o acesso de cada um também se muda na ficha da pessoa.</p>
          </div>

          {senha && (
            <div
              role="status"
              className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 ${'erro' in senha ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}
            >
              {'erro' in senha ? (
                <span>{senha.erro}</span>
              ) : (
                <>
                  <span>
                    {senha.nome} · login <span className="font-mono">{senha.email}</span> · senha provisória (aparece só agora):
                  </span>
                  <code className="rounded-md border border-emerald-300 bg-white px-2 py-0.5 font-mono tracking-wider select-all">{senha.senha}</code>
                  <button type="button" onClick={() => navigator.clipboard?.writeText(senha.senha)} className="btn btn-sm btn-secundario">
                    <Copy />
                    Copiar
                  </button>
                </>
              )}
              <button type="button" onClick={() => setSenha(null)} className="btn btn-sm btn-discreto ml-auto">
                Ocultar
              </button>
            </div>
          )}

          <div className="cartao-tabela">
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Pessoa</th>
                  <th>Setor / cargo</th>
                  <th>Acesso ao Nexus</th>
                  <th className="num">Perfil de acesso</th>
                  {souAdminDaConta && <th className="num">Outras empresas</th>}
                </tr>
              </thead>
              <tbody>
                {usuarios.length === 0 ? (
                  <tr>
                    <td colSpan={souAdminDaConta ? 5 : 4}>
                      <Vazio
                        titulo="Nenhuma pessoa encontrada"
                        acao={
                          <button type="button" onClick={() => { setBusca(''); setFiltro('todos'); }} className="btn btn-sm btn-secundario">
                            Limpar filtros
                          </button>
                        }
                      >
                        Nenhuma pessoa ativa com os filtros aplicados.
                      </Vazio>
                    </td>
                  </tr>
                ) : (
                  usuarios.map((emp) => {
                    const atual = papelAtual(emp);
                    const pendente = papeisPendentes[emp.id];
                    const marca = marcas[emp.id];
                    // Sem a regra do banco carregada, a tela segue o perfil (o banco barra o resto)
                    const podeAlterar = marca ? marca.podeAlterar : NIVEL_PAPEL[atual] < meuNivel;
                    const travaSenha = emp.temLogin ? marca?.motivoSenha : undefined;
                    return (
                      <tr key={emp.id} className={pendente ? 'bg-amber-50' : ''}>
                        <td data-label="Pessoa">
                          <button type="button" onClick={() => abrirFicha({ tipo: 'colaborador', id: emp.id })} className="link text-left" title={`Abrir a ficha de ${emp.nome}`}>
                            <span className="block font-semibold">{emp.nome}</span>
                          </button>
                          <span className="texto-aux block break-all">{emp.email}</span>
                          <span className="mt-1 flex flex-wrap gap-1">
                            {marca?.ehDono && <span className="selo selo-info">Dono da conta</span>}
                            {!ehColaboradorDaEmpresa(emp) && (
                              <span className="selo selo-neutro">{marca?.origem ? `Prestador · ${marca.origem}` : 'Usuário externo'}</span>
                            )}
                            {(marca?.empresas ?? 0) > 1 && <span className="selo selo-neutro">Entra em {marca?.empresas} empresas</span>}
                          </span>
                        </td>
                        <td data-label="Setor / cargo">
                          <span className="block text-slate-800">{emp.cargo || 'Sem cargo'}</span>
                          <span className="texto-aux">{departments.find((d) => d.id === emp.setorId)?.nome || 'Sem setor'}</span>
                        </td>
                        <td data-label="Acesso ao Nexus" className="whitespace-nowrap">
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <span className={`selo ${emp.temLogin ? 'selo-ok' : 'selo-neutro'}`}>{emp.temLogin ? 'Tem login' : 'Sem login'}</span>
                            {travaSenha ? (
                              <span className="texto-aux max-w-[16rem] whitespace-normal">{travaSenha}</span>
                            ) : (
                              <button type="button" onClick={() => void criarOuRedefinir(emp)} disabled={!!gerandoPara} className="btn btn-sm btn-secundario">
                                <KeyRound />
                                {gerandoPara === emp.id ? 'Gerando…' : emp.temLogin ? 'Nova senha provisória' : 'Criar acesso'}
                              </button>
                            )}
                          </span>
                        </td>
                        <td data-label="Perfil de acesso" className="num whitespace-nowrap">
                          <select
                            value={pendente ?? atual}
                            onChange={(e) => alterarPapel(emp, e.target.value as UserRole)}
                            aria-label={`Perfil de acesso de ${emp.nome}`}
                            disabled={!podeAlterar}
                            title={podeAlterar ? undefined : 'Só quem está acima desta pessoa muda o perfil dela'}
                            className="campo campo-sm"
                          >
                            {papeisQueDou(meuNivel, atual).map((p) => (
                              <option key={p} value={p}>
                                {ROTULO_PAPEL[p]}
                              </option>
                            ))}
                          </select>
                        </td>
                        {souAdminDaConta && (
                          <td data-label="Outras empresas" className="num whitespace-nowrap">
                            {emp.temLogin ? (
                              <button type="button" onClick={() => {
                                setAposCriar(false);
                                setAcessoDe(emp);
                              }} className="btn btn-sm btn-secundario">
                                <Building2 />
                                Acesso a empresas
                              </button>
                            ) : (
                              <span className="texto-aux">Disponível depois de criar o acesso</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {abaAtiva === 'setores' && (
        <>
          {/* 07/12: resumo com ícone, como nas outras telas */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Numero rotulo="Setores ativos" valor={String(departments.filter((d) => d.ativo).length)} detalhe="Aparecem no cadastro de pessoas" icone={MapPin} />
            <Numero rotulo="Setores inativos" valor={String(departments.filter((d) => !d.ativo).length)} detalhe="Fora das listas; histórico mantido" icone={MapPin} />
            <Numero
              rotulo="Pessoas sem setor"
              valor={String(employees.filter((e) => e.status !== 'desligado' && !e.setorId).length)}
              detalhe="Ativas, sem setor no cadastro"
              tom={employees.some((e) => e.status !== 'desligado' && !e.setorId) ? 'atencao' : undefined}
            />
          </div>
          <form onSubmit={adicionarSetor} className="cartao p-4">
            <h3 className="secao-titulo mb-3">Novo setor</h3>
            <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-4 xl:grid-cols-6">
              <div className="md:col-span-2">
                <label htmlFor="setor-nome" className="rotulo">Nome do setor *</label>
                <input id="setor-nome" required value={novoSetor.nome} onChange={(e) => setNovoSetor({ ...novoSetor, nome: e.target.value })} placeholder="Ex: Operações e logística" className="campo" />
              </div>
              <div>
                <label htmlFor="setor-codigo" className="rotulo">Sigla *</label>
                <input id="setor-codigo" required maxLength={5} value={novoSetor.codigo} onChange={(e) => setNovoSetor({ ...novoSetor, codigo: e.target.value })} placeholder="Ex: OPR" className="campo font-mono" />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="setor-desc" className="rotulo">Finalidade</label>
                <input id="setor-desc" value={novoSetor.descricao} onChange={(e) => setNovoSetor({ ...novoSetor, descricao: e.target.value })} placeholder="Ex: Centro de distribuição e fretes" className="campo" />
              </div>
              <button type="submit" className="btn btn-primario">
                <Plus />
                Adicionar setor
              </button>
            </div>
          </form>

          <div className="cartao-tabela">
            <div className="border-b border-slate-100 p-4">
              <h3 className="secao-titulo">Setores cadastrados ({departments.length})</h3>
              <p className="ajuda">Setor com pessoas vinculadas não pode ser excluído, só inativado</p>
            </div>
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Sigla</th>
                  <th>Setor</th>
                  <th>Finalidade</th>
                  <th className="num">Pessoas</th>
                  <th>Situação</th>
                  <th className="col-acoes">Ações</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((dep) => {
                  const vinculados = employees.filter((e) => e.setorId === dep.id).length;
                  const ativoExibido = setoresPendentes[dep.id] ?? dep.ativo;
                  return (
                    <tr key={dep.id}>
                      <td data-label="Sigla" className="font-mono font-semibold text-slate-900">{dep.codigo}</td>
                      <td data-label="Setor" className="font-semibold text-slate-900">{dep.nome}</td>
                      <td data-label="Finalidade" className="text-slate-500">{dep.descricao || 'Sem descrição'}</td>
                      <td data-label="Pessoas" className="num">{vinculados}</td>
                      <td data-label="Situação">
                        <button
                          type="button"
                          onClick={() => alternarSetor(dep.id, ativoExibido)}
                          title="Ativar ou inativar (salvo pela barra de alterações)"
                          className={`selo cursor-pointer ${ativoExibido ? 'selo-ok' : 'selo-neutro'} ${dep.id in setoresPendentes ? 'ring-2 ring-amber-400' : ''}`}
                        >
                          {ativoExibido ? 'Ativo' : 'Inativo'}
                          {dep.id in setoresPendentes && ' (não salvo)'}
                        </button>
                      </td>
                      <td data-label="Ações" className="col-acoes">
                        <span className="acoes-linha">
                          <button
                            type="button"
                            onClick={() => void excluirSetor(dep.id)}
                            title={vinculados > 0 ? 'Tem pessoas vinculadas: inative em vez de excluir' : 'Excluir setor'}
                            aria-label={`Excluir setor ${dep.nome}`}
                            className={`btn-icone btn-icone-perigo ${vinculados > 0 ? 'opacity-40' : ''}`}
                          >
                            <Trash2 />
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {abaAtiva === 'empresas' && <EmpresasDaConta />}
      {abaAtiva === 'equipe' && <EquipeAcessos />}

      {acessoDe && (
        <Janela
          titulo={aposCriar ? `Quais empresas ${acessoDe.nome} também atende?` : `Acesso a empresas · ${acessoDe.nome}`}
          subtitulo={
            aposCriar
              ? 'Login criado. Escolha as outras empresas da conta e o perfil em cada uma; dá para mudar depois em "Acesso a empresas". A senha provisória continua na tela ao fechar.'
              : 'Empresas da conta em que a pessoa entra com o mesmo login'
          }
          icone={<Building2 />}
          onFechar={() => setAcessoDe(null)}
        >
          <AcessoOutrasEmpresas colaboradorId={acessoDe.id} nome={acessoDe.nome} semTitulo />
          {aposCriar && (
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => setAcessoDe(null)} className="btn btn-sm btn-secundario">
                Concluir
              </button>
            </div>
          )}
        </Janela>
      )}

      <BarraAlteracoes itens={itensPendentes} onCancelar={descartar} onSalvar={salvar} />
    </div>
  );
};
