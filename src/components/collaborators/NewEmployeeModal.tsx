import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { IconeDado } from '../ui/iconesDado.ts';
import { COR_ASSUNTO, TituloSecao } from '../ui/CartaoInfo.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import type { Employee, EmployeeStatus, TipoVinculo, UserRole } from '../../types/index.ts';
import { ehColaboradorDaEmpresa } from '../../types/index.ts';
import { emailDaEmpresa, sugerirEmail } from '../../utils/emailEmpresa.ts';
import { UserPlus, UserCog, User, Briefcase } from 'lucide-react';
import { Janela } from '../ui/Janela.tsx';
import { CampoPessoa } from '../ui/CampoPessoa.tsx';
import { confirmar, confirmarComVolta } from '../ui/dialogo.tsx';
import { CampoMascara } from '../ui/Campos.tsx';
import { isoLocal } from '../../utils/formatters.ts';
import { validarNovoSetor } from '../../utils/setores.ts';
import { cargoCanonico, cargosExistentes } from '../../utils/cargos.ts';

/** Fase 10: dados que já vêm preenchidos (ex.: do chamado de admissão) */
export interface DadosIniciaisColaborador {
  nome?: string;
  email?: string;
  cargo?: string;
  setorId?: string;
  gestorId?: string;
  dataAdmissao?: string;
  /** Papel de acesso (só o admin de T.I. passa algo além de colaborador) */
  papel?: UserRole;
}

/** Matrícula provisória do usuário externo (o banco exige uma) */
const matriculaExterna = () => `EXT-${Date.now().toString().slice(-6)}`;

interface NewEmployeeModalProps {
  onClose: () => void;
  inicial?: DadosIniciaisColaborador;
  /** Chamado depois que o banco confirma o cadastro; sem ele, abre a ficha da pessoa */
  onCriado?: (colaboradorId: string) => void | Promise<void>;
  /** Editar dados de quem já está cadastrado (mesmo formulário) */
  colaborador?: Employee;
}

export const NewEmployeeModal: React.FC<NewEmployeeModalProps> = ({ onClose, inicial, onCriado, colaborador }) => {
  const { employees, departments, cadastrarColaborador, salvarColaborador, cadastrarSetor, setSelectedEmployeeIdFor360, currentRole, settings, empresas } = useApp();
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const editando = !!colaborador;
  // E-mail é a identidade da pessoa. Quem já tem login não troca o e-mail aqui
  // (derrubaria o acesso); sem login, a T.I. corrige. Perfis de gestão: só o admin.
  const temLogin = !!colaborador?.temLogin;
  const podeMudarEmail =
    !editando || (!temLogin && (currentRole === 'ti_admin' || (colaborador.role || 'colaborador') === 'colaborador'));
  // Desligado só volta a ativo pelo administrador de T.I.
  const desligado = colaborador?.status === 'desligado';
  const podeReativar = !desligado || currentRole === 'ti_admin';

  const nextMatricula = `NX-${1000 + employees.length + 1}`;

  const [nome, setNome] = useState(colaborador?.nome ?? inicial?.nome ?? '');
  const [email, setEmail] = useState(colaborador?.email ?? inicial?.email ?? '');
  // Cadastro novo: campo vazio com a próxima matrícula no placeholder e na dica
  // ("deixe em branco para usar a próxima"); o envio usa nextMatricula se ficar vazio
  const [matricula, setMatricula] = useState(colaborador?.matricula ?? '');
  const [cargo, setCargo] = useState(colaborador?.cargo ?? inicial?.cargo ?? '');
  // Sem setor pré-escolhido: quem cadastra escolhe (o primeiro da lista induzia a erro)
  const [setorId, setSetorId] = useState(colaborador?.setorId || inicial?.setorId || '');
  const [gestorId, setGestorId] = useState(colaborador?.gestorId ?? inicial?.gestorId ?? '');
  const [status, setStatus] = useState<EmployeeStatus>(colaborador?.status ?? 'ativo');
  const [dataAdmissao, setDataAdmissao] = useState(
    colaborador?.dataAdmissao || inicial?.dataAdmissao || isoLocal(new Date())
  );
  const [telefone, setTelefone] = useState(colaborador?.telefone ?? '');
  // Seção 29: tipo de pessoa e e-mail sugerido pelo domínio da empresa
  const [tipo, setTipo] = useState<TipoVinculo>(colaborador?.tipoVinculo ?? 'colaborador');
  const externo = tipo === 'externo';
  const podeEscolherTipo = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const dominios = settings.dominiosEmail || [];
  const [emailTocado, setEmailTocado] = useState(editando || !!inicial?.email);
  const usados = employees.filter((x) => x.id !== colaborador?.id).map((x) => x.email);
  const mudarNome = (v: string) => {
    setNome(v);
    if (!emailTocado && !externo && settings.padraoEmail !== 'nenhum') setEmail(sugerirEmail(v, settings.padraoEmail, dominios[0], usados));
  };
  const emailSugeridoRepetido = !emailTocado && !!email && usados.some((u) => u.toLowerCase() === email.replace(/\d+@/, '@').toLowerCase());
  const emailMudou = editando && email.trim().toLowerCase() !== colaborador.email;

  // Gestor de férias continua escolhível (e visível, se já é o gestor)
  const gestores = employees.filter((e) => e.status !== 'desligado' && e.id !== colaborador?.id && ehColaboradorDaEmpresa(e));
  // Lote 2 · criar sem sair: cargo sugere os que já existem (fonte única é o
  // cargo das pessoas); setor novo só quem já pode criar setor (ti_admin, RLS)
  const cargos = cargosExistentes(employees);
  const [novoSetor, setNovoSetor] = useState<{ nome: string; codigo: string; descricao: string } | null>(null);
  const [erroSetor, setErroSetor] = useState<string | null>(null);
  const [criandoSetor, setCriandoSetor] = useState(false);
  const criarSetor = async () => {
    if (!novoSetor || criandoSetor) return;
    const v = validarNovoSetor(departments, novoSetor.nome, novoSetor.codigo);
    if (!v.ok) {
      // Duplicado/homônimo não cria: se o existente está ativo, já seleciona ele
      if (v.existente?.ativo) setSetorId(v.existente.id);
      return setErroSetor(v.erro);
    }
    setErroSetor(null);
    setCriandoSetor(true);
    const { item, erro: falha } = await cadastrarSetor({ nome: v.nome, codigo: v.codigo, descricao: novoSetor.descricao.trim(), ativo: true });
    setCriandoSetor(false);
    if (!item) return setErroSetor(falha || 'Não foi possível cadastrar o setor.');
    setSetorId(item.id);
    setNovoSetor(null);
  };

  // Esc, X ou Cancelar com o formulário mexido perguntam antes
  const atual = JSON.stringify([nome, email, matricula, cargo, setorId, gestorId, status, dataAdmissao, telefone, tipo, novoSetor?.nome.trim() || '']);
  const [valoresIniciais] = useState(atual);
  const rascunho = atual !== valoresIniciais ? [colaborador ? `Edição de ${colaborador.nome} não salva` : 'Colaborador novo não cadastrado'] : [];
  useRegistrarPendencias(`colaborador:${colaborador?.id ?? 'novo'}`, rascunho);
  const fechar = () => {
    if (!salvando) void confirmarDescarte(rascunho).then((ok) => ok && onClose());
  };

  // Edição: grava só o que mudou e só fecha depois do banco confirmar
  const salvarEdicao = async (tipoFinal: TipoVinculo = tipo) => {
    if (!colaborador) return;
    const novo = {
      nome: nome.trim(),
      email: email.trim().toLowerCase(),
      tipoVinculo: tipoFinal,
      cargo: tipoFinal === 'externo' ? cargo.trim() || 'Usuário externo' : cargoCanonico(cargo, cargos),
      // Externo não tem setor nem líder (os campos ficam escondidos)
      setorId: tipoFinal === 'externo' ? '' : setorId,
      gestorId: tipoFinal === 'externo' ? undefined : gestorId || undefined,
      status,
      dataAdmissao,
      telefone: telefone.trim() || undefined,
    };
    const mudou = (Object.keys(novo) as (keyof typeof novo)[]).filter((k) => (novo[k] || undefined) !== (colaborador[k] || undefined));
    if (mudou.length === 0) return onClose();
    if (
      desligado &&
      status !== 'desligado' &&
      !(await confirmar(
        `Reativar ${colaborador.nome}?\n\nA pessoa volta a aparecer como ativa. Se tinha login, o acesso ao sistema volta a funcionar.`
      ))
    ) {
      return;
    }
    setErro(null);
    setSalvando(true);
    const falha = await salvarColaborador(colaborador.id, Object.fromEntries(mudou.map((k) => [k, novo[k]])));
    setSalvando(false);
    if (falha) return setErro(`Não foi possível salvar: ${falha}`);
    onClose();
  };

  // Seção 29: e-mail fora do domínio num colaborador → pergunta se é usuário externo (não bloqueia)
  // null = Escape/voltar: não cadastra nada, a pessoa corrige o e-mail
  const conferirDominio = async (): Promise<TipoVinculo | null> => {
    if (externo || emailDaEmpresa(email, dominios) !== false) return tipo;
    if (editando && !emailMudou && colaborador?.tipoVinculo === tipo) return tipo;
    const externoAgora = await confirmarComVolta({
      titulo: 'E-mail fora do domínio da empresa',
      mensagem: `${email.trim()} não é de ${dominios.join(' ou ')}. É alguém de fora que só acessa o sistema (consultor, prestadora, administrador externo)? Usuário externo não entra na contagem de colaboradores nem nas listas de entrega.`,
      confirmar: 'Marcar como usuário externo',
      cancelar: 'É colaborador mesmo',
    });
    if (externoAgora === null) return null;
    if (externoAgora) setTipo('externo');
    return externoAgora ? 'externo' : 'colaborador';
  };

  // Espera o banco confirmar: quem chamou (ex.: o checklist) usa o id logo em seguida
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim() || !email.trim() || (!externo && !cargo.trim()) || salvando) return;
    const tipoFinal = podeEscolherTipo ? await conferirDominio() : tipo;
    if (tipoFinal === null) return; // Escape no diálogo de domínio: voltar sem cadastrar
    if (editando) return salvarEdicao(tipoFinal);
    setErro(null);
    setSalvando(true);
    const ehExterno = tipoFinal === 'externo';
    const { colaborador, erro: falha } = await cadastrarColaborador({
      nome: nome.trim(),
      email: email.trim().toLowerCase(),
      // Matrícula opcional (empresa que não usa fica com a sugerida). Externo não mostra matrícula,
      // setor, líder nem admissão; o banco exige matrícula e cargo: vão valores padrão
      matricula: ehExterno ? matriculaExterna() : matricula.trim() || nextMatricula,
      cargo: ehExterno ? cargo.trim() || 'Usuário externo' : cargoCanonico(cargo, cargos),
      setorId: ehExterno ? '' : setorId,
      gestorId: ehExterno ? undefined : gestorId || undefined,
      // Toda pessoa nova entra ativa
      status: 'ativo',
      dataAdmissao: ehExterno ? isoLocal(new Date()) : dataAdmissao,
      telefone: telefone.trim(),
      tipoVinculo: tipoFinal,
      ...(inicial?.papel ? { role: inicial.papel } : {}),
    });
    setSalvando(false);
    if (!colaborador) return setErro(falha || 'Não foi possível cadastrar.');

    onClose();
    if (onCriado) await onCriado(colaborador.id);
    else setSelectedEmployeeIdFor360(colaborador.id);
  };

  // Status só na edição: toda pessoa nova entra ativa
  const campoStatus = (
    <>
      <label htmlFor="colab-status" className="rotulo"><IconeDado rotulo="Status" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Status</label>
      <select id="colab-status" value={status} disabled={!podeReativar} onChange={(e) => setStatus(e.target.value as EmployeeStatus)} className="campo">
        <option value="ativo">{desligado ? 'Ativo (reativar)' : 'Ativo'}</option>
        <option value="ferias">Férias</option>
        {/* Na edição, desligar é pelo processo de desligamento (recolhe equipamentos e acessos) */}
        {desligado && <option value="desligado">Desligado</option>}
      </select>
      {!podeReativar && <p className="ajuda">Só o administrador de T.I. reativa uma pessoa desligada.</p>}
    </>
  );

  // Em portal e acima das outras janelas: abre por cima do chamado sem ficar presa nele
  return createPortal(
    <Janela
      tamanho="m"
      icone={<UserPlus className="ico" />}
      titulo={editando ? `Editar dados de ${colaborador.nome}` : 'Novo colaborador'}
      onFechar={fechar}
      rodape={
        <>
          <button type="button" onClick={fechar} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="submit" form="form-colaborador" disabled={salvando} className="btn btn-primario">
            {editando
              ? salvando
                ? 'Salvando…'
                : 'Salvar alterações'
              : salvando
                ? 'Cadastrando…'
                : onCriado
                  ? 'Cadastrar e concluir o passo'
                  : 'Cadastrar colaborador'}
          </button>
        </>
      }
    >
      <form id="form-colaborador" onSubmit={handleSubmit} className="space-y-4">
        {/* Seção 29: colaborador da empresa ou usuário externo (só a T.I. escolhe) */}
        {podeEscolherTipo && (
          <fieldset className="cartao space-y-2 p-4">
            <legend className="secao-titulo flex items-center gap-2"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white" style={{ background: '#64748b' }} aria-hidden="true"><UserCog className="h-4 w-4" /></span>Tipo de pessoa</legend>
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input type="radio" name="colab-tipo" checked={!externo} onChange={() => setTipo('colaborador')} />
                Colaborador da empresa
              </label>
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input type="radio" name="colab-tipo" checked={externo} onChange={() => setTipo('externo')} />
                Usuário externo (só acessa o sistema)
              </label>
            </div>
            {externo && (
              <p className="ajuda">
                Administrador de fora, consultor, técnico da prestadora, contador. Não entra na contagem de colaboradores, nas listas de entrega nem na admissão.
              </p>
            )}
            {/* 13.2: quem trabalha em outra empresa da conta já tem cadastro lá */}
            {externo && !editando && empresas.length > 1 && (
              <p className="ajuda">
                Técnico de outra empresa da conta não se cadastra aqui: use "Acesso a outras empresas" na ficha da pessoa.
              </p>
            )}
          </fieldset>
        )}
        <div className="cartao space-y-2 p-4">
          <TituloSecao icone={User} cor={COR_ASSUNTO.pessoa}>Identificação e contato</TituloSecao>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <label htmlFor="colab-nome" className="rotulo"><IconeDado rotulo="Nome completo *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Nome completo *</label>
              <input id="colab-nome" type="text" required value={nome} onChange={(e) => mudarNome(e.target.value)} placeholder="Ex: Amanda Silva Castro" className="campo" />
            </div>
            {externo ? (
              <div>
                <label htmlFor="colab-cargo" className="rotulo"><IconeDado rotulo="Empresa / função" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Empresa / função</label>
                <input id="colab-cargo" type="text" value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Ex: Contador — Escritório X" className="campo" />
              </div>
            ) : (
              <div>
                <label htmlFor="colab-matricula" className="rotulo"><IconeDado rotulo="Matrícula (opcional)" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Matrícula (opcional)</label>
                <input id="colab-matricula" type="text" value={matricula} disabled={editando} onChange={(e) => setMatricula(e.target.value)} placeholder={nextMatricula} className="campo font-mono" />
                {!editando && <p className="ajuda">Deixe em branco para usar a próxima ({nextMatricula}).</p>}
              </div>
            )}
            <div className="md:col-span-2">
              <label htmlFor="colab-email" className="rotulo">{externo ? 'E-mail *' : 'E-mail corporativo *'}</label>
              <input
                id="colab-email"
                type="email"
                required
                value={email}
                disabled={!podeMudarEmail}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setEmailTocado(true);
                }}
                placeholder={dominios[0] && !externo ? `nome@${dominios[0]}` : 'nome@empresa.com.br'}
                className="campo"
              />
              {!emailTocado && email && !externo && (
                <p className="ajuda">Sugerido pelo padrão da empresa{emailSugeridoRepetido ? ' (o endereço comum já existe: número acrescentado)' : ''}. Pode editar.</p>
              )}
              {editando && temLogin && (
                <p className="ajuda">Esta pessoa já tem login. Para trocar o e-mail de quem já tem login, use "Trocar login" — em breve.</p>
              )}
              {editando && !temLogin && !podeMudarEmail && <p className="ajuda">Só o administrador de T.I. altera o e-mail de perfis de gestão.</p>}
              {emailMudou && (
                <p className="mt-1 text-amber-800">Confira o novo e-mail: ele será usado quando a pessoa receber o acesso ao sistema.</p>
              )}
            </div>
            <div>
              <label htmlFor="colab-telefone" className="rotulo"><IconeDado rotulo="Telefone / ramal" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Telefone / ramal</label>
              <CampoMascara id="colab-telefone" tipo="telefone" value={telefone} onChange={setTelefone} placeholder="(11) 98765-0000" />
            </div>
            {/* Externo na edição: só a situação (setor, líder e admissão não se aplicam) */}
            {externo && editando && <div className="md:col-span-3">{campoStatus}</div>}
          </div>
        </div>

        {/* Entradas dinâmicas estritas (setor e gestor); usuário externo não tem vínculo */}
        {!externo && (
          <div className="cartao space-y-2 p-4">
            <TituloSecao icone={Briefcase}>Vínculo e situação</TituloSecao>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label htmlFor="colab-cargo" className="rotulo"><IconeDado rotulo="Cargo / função *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Cargo / função *</label>
                <input id="colab-cargo" type="text" required value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Ex: Engenheiro(a) de Software" className="campo" list="colab-cargos" />
                <datalist id="colab-cargos">
                  {cargos.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <p className="ajuda">Escolha um cargo que já existe ou digite um novo: ele passa a existir ao salvar a pessoa.</p>
              </div>
              <div>
                <label htmlFor="colab-setor" className="rotulo"><IconeDado rotulo="Setor *" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Setor *</label>
                <select id="colab-setor" value={setorId} onChange={(e) => setSetorId(e.target.value)} required className="campo">
                  <option value="" disabled>
                    Escolha o setor
                  </option>
                  {departments
                    .filter((d) => d.ativo || d.id === setorId)
                    .map((dep) => (
                      <option key={dep.id} value={dep.id}>
                        {dep.nome} ({dep.codigo})
                      </option>
                    ))}
                </select>
                {currentRole === 'ti_admin' && !novoSetor && (
                  <button type="button" onClick={() => { setNovoSetor({ nome: '', codigo: '', descricao: '' }); setErroSetor(null); }} className="link mt-1 text-sm">
                    + Novo setor
                  </button>
                )}
              </div>
              {novoSetor && (
                <div className="md:col-span-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="secao-titulo">Novo setor</p>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <div>
                      <label htmlFor="colab-setor-nome" className="rotulo">Nome do setor *</label>
                      <input id="colab-setor-nome" value={novoSetor.nome} onChange={(e) => setNovoSetor({ ...novoSetor, nome: e.target.value })} placeholder="Ex: Qualidade" className="campo" />
                    </div>
                    <div>
                      <label htmlFor="colab-setor-codigo" className="rotulo">Sigla *</label>
                      <input id="colab-setor-codigo" value={novoSetor.codigo} maxLength={5} onChange={(e) => setNovoSetor({ ...novoSetor, codigo: e.target.value })} placeholder="Ex: QUA" className="campo font-mono" />
                    </div>
                    <div>
                      <label htmlFor="colab-setor-desc" className="rotulo">Finalidade</label>
                      <input id="colab-setor-desc" value={novoSetor.descricao} onChange={(e) => setNovoSetor({ ...novoSetor, descricao: e.target.value })} placeholder="Opcional" className="campo" />
                    </div>
                  </div>
                  {erroSetor && <p role="alert" className="erro">{erroSetor}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => void criarSetor()} disabled={criandoSetor} className="btn btn-sm btn-primario">
                      {criandoSetor ? 'Criando…' : 'Criar setor e selecionar'}
                    </button>
                    <button type="button" onClick={() => setNovoSetor(null)} disabled={criandoSetor} className="btn btn-sm btn-secundario">
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
              {/* Cadastro novo sem o status (entra ativo): o líder ocupa a linha com a admissão */}
              <div className={editando ? '' : 'md:col-span-2'}>
                <label htmlFor="colab-gestor" className="rotulo"><IconeDado rotulo="Gestor" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Gestor</label>
                <CampoPessoa id="colab-gestor" value={gestorId} onChange={setGestorId} pessoas={gestores} vazio="Sem gestor (diretoria)" />
              </div>
              {editando && <div>{campoStatus}</div>}
              <div>
                <label htmlFor="colab-admissao" className="rotulo"><IconeDado rotulo="Data de admissão" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Data de admissão</label>
                <input id="colab-admissao" type="date" value={dataAdmissao} onChange={(e) => setDataAdmissao(e.target.value)} className="campo" />
              </div>
            </div>
          </div>
        )}

        {erro && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">
            {erro}
          </p>
        )}
      </form>
    </Janela>,
    document.body
  );
};
