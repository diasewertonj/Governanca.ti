/**
 * Administração › Pessoas e acessos: a equipe do sistema (08/12: só perfis acima de Colaborador,
 * prestadores e o dono; o perfil também muda na ficha da pessoa).
 * Uma tela só (seção 64): os usuários do sistema (papel, Criar acesso, nova senha provisória e
 * acesso a outras empresas) e, para o responsável pela conta, "Tornar responsável pela conta"
 * em cada pessoa. Setores foram para Empresa e configurações; empresas da conta, para Minha conta.
 * Papéis ficam em rascunho até "Salvar alterações".
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Copy, Headset, KeyRound, Plus, ShieldCheck, ShieldOff, ShoppingCart, User, Users, type LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { Employee, UserRole } from '../../types/index.ts';
import { ehColaboradorDaEmpresa } from '../../types/index.ts';
import { DESCRICAO_PAPEL, NIVEL_DONO, NIVEL_PAPEL, PAPEIS, RESPONSAVEL_CONTA, ROTULO_PAPEL, ampliaAcesso, nomeCurtoEmpresa, papeisQueDou } from '../../utils/papeis.ts';
import { definirAdminContaDb, equipeDaConta, usuariosDaEmpresa, type UsuarioDaEmpresa } from '../../services/empresasDb.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import type { AcessosDaPessoaNaConta } from '../../utils/equipe.ts';
import { BarraAlteracoes } from '../comum/BarraAlteracoes.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { Busca, CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { Janela } from '../ui/Janela.tsx';
import { PermissoesPorEmpresa } from './PermissoesPorEmpresa.tsx';
import { Numero } from '../gestao/pecas.tsx';
import { AvisoSemDominio } from '../ui/AvisoSemDominio.tsx';
import { COR_ASSUNTO, assuntoDe } from '../ui/CartaoInfo.tsx';

const COR_ASSUNTO_TECNICO = assuntoDe('Técnico').cor;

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

export const PessoasAcessosView: React.FC = () => {
  const { currentRole, souAdminDaConta, currentUser, employees, departments, updateEmployeeRole, acessoNexus, abrirFicha, empresas, pilhaFichas } = useApp();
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

  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  // Seção 64: responsáveis pela conta viram uma ação por pessoa (só o responsável vê e usa)
  const [equipeConta, setEquipeConta] = useState<Map<string, AcessosDaPessoaNaConta> | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const fichaAberta = pilhaFichas.length > 0;
  const lerEquipe = useCallback(
    () =>
      equipeDaConta().then(
        (m) => ({ m, erro: '' }),
        (err: unknown) => ({ m: new Map<string, AcessosDaPessoaNaConta>(), erro: mensagemDeErro(err) })
      ),
    []
  );
  useEffect(() => {
    if (!souAdminDaConta || fichaAberta) return;
    let vivo = true;
    void lerEquipe().then((r) => {
      if (!vivo) return;
      setEquipeConta(r.m);
      if (r.erro) setAviso({ texto: r.erro, erro: true });
    });
    return () => {
      vivo = false;
    };
  }, [souAdminDaConta, fichaAberta, lerEquipe, chaveEquipe]);

  const podeVer = ehAdmin || souAdminDaConta;
  // 09/12: as permissões por empresa só são dadas na empresa principal, pelo responsável pela conta
  const darPermissoes = souAdminDaConta && !!empresas.find((e) => e.atual)?.principal;

  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [acessoDe, setAcessoDe] = useState<Employee | null>(null);
  const [novoMembro, setNovoMembro] = useState('');
  const [novoPerfil, setNovoPerfil] = useState<UserRole>('ti_suporte');
  // Login novo de alguém da T.I. numa conta com várias empresas: já pergunta quais ele também atende
  const [aposCriar, setAposCriar] = useState(false);
  const [gerandoPara, setGerandoPara] = useState<string | null>(null);
  const [senha, setSenha] = useState<{ nome: string; email: string; senha: string } | { erro: string } | null>(null);

  // Rascunho (Fase 5): nada grava até "Salvar alterações"
  const [papeisPendentes, setPapeisPendentes] = useState<Record<string, UserRole>>({});
  const itensPendentes: string[] = Object.entries(papeisPendentes).flatMap(([id, papel]) => {
    const emp = employees.find((e) => e.id === id);
    return emp ? [`Perfil de acesso de ${emp.nome}: ${ROTULO_PAPEL[papelAtual(emp)]} → ${ROTULO_PAPEL[papel]}`] : [];
  });
  useRegistrarPendencias('pessoas_acessos', itensPendentes);

  const avisar = (texto: string, erro = false) => {
    setAviso({ texto, erro });
    if (!erro) setTimeout(() => setAviso(null), 3000);
  };

  const descartar = () => setPapeisPendentes({});

  // Mesmas regras da antiga aba "Responsáveis pela conta" (o banco confere login e perfil)
  // Lote 2: confirmação só quando amplia (tornar responsável); tirar é redução
  // e salva direto no clique explícito, com registro de quem mudou no banco.
  const mudarResponsavel = async (e: Employee, admin: boolean) => {
    if (
      admin &&
      !(await confirmar({
        titulo: `Tornar ${e.nome} ${RESPONSAVEL_CONTA.toLowerCase()}`,
        mensagem: 'A pessoa passa a ver Minha conta: assinatura, empresas da conta (cria, edita e desativa), acesso de outras pessoas às empresas e os responsáveis.',
        confirmar: 'Tornar responsável',
        cancelar: 'Voltar',
      }))
    )
      return;
    setOcupado(e.id);
    try {
      await definirAdminContaDb(e.id, admin);
      const r = await lerEquipe();
      setEquipeConta(r.m);
      avisar(admin ? `${e.nome} agora é ${RESPONSAVEL_CONTA.toLowerCase()}.` : `${e.nome} saiu dos responsáveis pela conta.`);
    } catch (err) {
      avisar(mensagemDeErro(err), true);
    } finally {
      setOcupado(null);
    }
  };

  // Lote 2: confirmação só quando alguma mudança AMPLIA o acesso (hierarquia em
  // utils/papeis.ts; lateral RH ↔ Compras também amplia). Só reduções: salva
  // direto. Cancelar a confirmação não salva nada e mantém o rascunho.
  const salvar = async () => {
    const ampliacoes = Object.entries(papeisPendentes).flatMap(([id, papel]) => {
      const emp = employees.find((e) => e.id === id);
      return emp && ampliaAcesso(papelAtual(emp), papel)
        ? [`${emp.nome}: ${ROTULO_PAPEL[papelAtual(emp)]} → ${ROTULO_PAPEL[papel]} (${DESCRICAO_PAPEL[papel]})`]
        : [];
    });
    if (
      ampliacoes.length > 0 &&
      !(await confirmar({
        titulo: 'Ampliar acesso',
        mensagem: `Estas mudanças ampliam o acesso:\n${ampliacoes.join('\n')}\n\nFica registrado quem mudou.`,
        confirmar: 'Salvar e ampliar',
        cancelar: 'Voltar',
      }))
    )
      return;
    const gravou = await Promise.all(Object.entries(papeisPendentes).map(([id, papel]) => updateEmployeeRole(id, papel)));
    descartar();
    if (gravou.every(Boolean)) avisar('Alterações salvas.');
    else avisar('Nem todas as alterações foram salvas. Confira os perfis e tente de novo.', true);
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
    if (criar && !('erro' in r) && darPermissoes && empresas.length > 1 && (papel === 'ti_admin' || papel === 'ti_suporte')) {
      setAposCriar(true);
      setAcessoDe(emp);
    }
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

  if (!podeVer) {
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
        subtitulo="Quem usa o sistema e o que cada um faz."
        filtros={
          <>
            <Busca id="acessos-busca" valor={busca} onMudar={setBusca} placeholder="Buscar por nome, e-mail, matrícula ou cargo..." />
            <select value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)} aria-label="Filtrar usuários" className="campo campo-sm">
              <option value="todos">Todas as pessoas ativas</option>
              <option value="com_login">Com login</option>
              <option value="sem_login">Sem login</option>
            </select>
          </>
        }
      />
      <AvisoSemDominio />

      {aviso && (
        <p role={aviso.erro ? 'alert' : 'status'} className={aviso.erro ? 'erro' : 'rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800'}>
          {aviso.texto}
        </p>
      )}

      {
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
              <select id="equipe-pessoa" title="Os demais funcionários ficam em Colaboradores" value={novoMembro} onChange={(e) => setNovoMembro(e.target.value)} className="campo campo-sm">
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
                  {souAdminDaConta && <th className="num">Empresas e conta</th>}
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
                    // Seção 64: o login pode vir pelo vínculo com outra empresa (a ficha daqui não tem auth_user_id)
                    const temLogin = !!emp.temLogin || (marca?.empresas ?? 0) > 0;
                    const loginDeFora = temLogin && !emp.temLogin;
                    const souEu = emp.id === currentUser?.id || (!!currentUser?.email && emp.email?.toLowerCase() === currentUser.email.toLowerCase());
                    // Sem a regra do banco carregada, a tela segue o perfil (o banco barra o resto)
                    const podeAlterar = !souEu && (marca ? marca.podeAlterar : NIVEL_PAPEL[atual] < meuNivel);
                    const travaSenha = temLogin ? marca?.motivoSenha : undefined;
                    const responsavel = !!equipeConta?.get(emp.id)?.adminConta;
                    const origemCurta = nomeCurtoEmpresa(marca?.origem);
                    // 09/12: quem vem de outra empresa da conta tem o perfil definido por ela (trava no banco)
                    const definidoFora = loginDeFora && !ehColaboradorDaEmpresa(emp);
                    const setor = departments.find((d) => d.id === emp.setorId)?.nome;
                    return (
                      <tr key={emp.id} className={pendente ? 'bg-amber-50' : ''}>
                        <td data-label="Pessoa">
                          <button type="button" onClick={() => abrirFicha({ tipo: 'colaborador', id: emp.id })} className="link text-left" title={`Abrir a ficha de ${emp.nome}`}>
                            <span className="block font-semibold">{emp.nome}</span>
                          </button>
                          <span className="texto-aux block break-all">{emp.email}</span>
                          <span className="mt-1 flex flex-wrap gap-1">
                            {souEu && <span className="selo selo-info">Você</span>}
                            {marca?.ehDono && <span className="selo selo-info">Dono</span>}
                            {responsavel && !marca?.ehDono && <span className="selo selo-ok" title={RESPONSAVEL_CONTA}>Responsável</span>}
                            {!ehColaboradorDaEmpresa(emp) && (
                              <span className="selo selo-neutro" title={marca?.origem}>{origemCurta ? `Prestador · ${origemCurta}` : 'Externo'}</span>
                            )}
                            {(marca?.empresas ?? 0) > 1 && <span className="selo selo-neutro" title={`Entra em ${marca?.empresas} empresas da conta`}>{marca?.empresas} empresas</span>}
                          </span>
                        </td>
                        <td data-label="Setor / cargo" title={[emp.cargo, setor].filter(Boolean).join(' · ') || undefined}>
                          <span className="block max-w-[12rem] truncate text-slate-800">{emp.cargo || '—'}</span>
                          <span className="texto-aux block max-w-[12rem] truncate">{setor || '—'}</span>
                        </td>
                        <td data-label="Acesso ao Nexus" className="whitespace-nowrap">
                          <span className="inline-flex flex-wrap items-center gap-2">
                            {loginDeFora ? (
                              <span className="selo selo-ok" title={marca?.motivoSenha || marca?.origem}>
                                {origemCurta ? `Login da ${origemCurta}` : 'Login de outra empresa'}
                              </span>
                            ) : (
                              <span className={`selo ${temLogin ? 'selo-ok' : 'selo-neutro'}`}>{temLogin ? 'Tem login' : 'Sem login'}</span>
                            )}
                            {souEu ? (
                              <span className="selo selo-neutro" title="Troque a sua senha em Meu perfil">Pelo Meu perfil</span>
                            ) : loginDeFora ? null : travaSenha ? (
                              <span className="selo selo-neutro" title={travaSenha}>Só pelo Esqueci a senha</span>
                            ) : (
                              <button type="button" onClick={() => void criarOuRedefinir(emp)} disabled={!!gerandoPara} className="btn btn-sm btn-secundario">
                                <KeyRound />
                                {gerandoPara === emp.id ? 'Gerando…' : temLogin ? 'Nova senha' : 'Criar acesso'}
                              </button>
                            )}
                          </span>
                        </td>
                        <td data-label="Perfil de acesso" className="num whitespace-nowrap">
                          {souEu ? (
                            <span className="text-slate-800" title="O seu próprio perfil não muda por aqui">{ROTULO_PAPEL[atual]}</span>
                          ) : definidoFora ? (
                            <span className="inline-flex flex-col items-end">
                              <span className="text-slate-800">{ROTULO_PAPEL[atual]}</span>
                              <span className="texto-aux" title={marca?.origem}>Definido pela {origemCurta || 'empresa principal'}</span>
                            </span>
                          ) : (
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
                          )}
                        </td>
                        {souAdminDaConta && (
                          <td data-label="Empresas e conta" className="num">
                            {temLogin || darPermissoes ? (
                              <span className="inline-flex flex-col items-end gap-1">
                                {darPermissoes && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAposCriar(false);
                                      setAcessoDe(emp);
                                    }}
                                    className="btn btn-sm btn-secundario whitespace-nowrap"
                                  >
                                    <Building2 />
                                    Permissões
                                  </button>
                                )}
                                {souEu || !temLogin ? null : responsavel ? (
                                  <button
                                    type="button"
                                    onClick={() => void mudarResponsavel(emp, false)}
                                    disabled={!!ocupado}
                                    className="btn btn-sm btn-discreto whitespace-nowrap"
                                  >
                                    <ShieldOff />
                                    {ocupado === emp.id ? 'Salvando…' : 'Tirar responsável'}
                                  </button>
                                ) : atual === 'ti_admin' ? (
                                  <button
                                    type="button"
                                    onClick={() => void mudarResponsavel(emp, true)}
                                    title={`Tornar ${emp.nome} ${RESPONSAVEL_CONTA.toLowerCase()}: vê Minha conta (assinatura e empresas) e escolhe os responsáveis`}
                                    disabled={!!ocupado}
                                    className="btn btn-sm btn-discreto whitespace-nowrap"
                                  >
                                    <ShieldCheck />
                                    {ocupado === emp.id ? 'Salvando…' : 'Tornar responsável'}
                                  </button>
                                ) : null}
                              </span>
                            ) : (
                              <span className="texto-aux" title="Disponível depois de criar o acesso">—</span>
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
      }

      {acessoDe && (
        <Janela
          titulo={aposCriar ? `Quais empresas ${acessoDe.nome} também atende?` : `Permissões por empresa · ${acessoDe.nome}`}
          subtitulo={aposCriar ? 'Login criado. Escolha a permissão em cada empresa.' : 'Mesmo login em todas as empresas da conta'}
          icone={<Building2 />}
          onFechar={() => setAcessoDe(null)}
        >
          <PermissoesPorEmpresa colaboradorId={acessoDe.id} nome={acessoDe.nome} ehDono={!!marcas[acessoDe.id]?.ehDono} />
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
