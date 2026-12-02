/**
 * Fase 13.4 · Plataforma (só o dono): visão geral, contas (lista e ficha), planos e contatos do site.
 * O dono vê números e o cadastro das contas, nunca os dados internos dos clientes. Tudo passa por
 * funções do banco que conferem plataforma_admins.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, AtSign, Ban, Building2, CalendarPlus, Copy, Globe, KeyRound, LogOut, Mail, Pencil, Plus, Power, ShieldCheck, UserPlus } from 'lucide-react';
import { CabecalhoTela, Busca, Carregando, Vazio } from '../ui/Tela.tsx';
import { Abas } from '../ui/Abas.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CampoCnpj, CampoMoeda } from '../ui/Campos.tsx';
import { confirmar, pedirTexto } from '../ui/dialogo.tsx';
import { ContatosSite, type ContatoSite } from '../settings/ContatosSite.tsx';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters.ts';
import {
  ROTULO_ORIGEM,
  ROTULO_SITUACAO,
  SELO_SITUACAO,
  contasParecidas,
  definirAdminContaPlataforma,
  dominioSugerido,
  empresasDoLoginPlataforma,
  operarLoginAdmin,
  sairDaEmpresa,
  textoEvento,
  type ContaParecida,
  type OrigemComercial,
  criarAdminConta,
  criarConta,
  criarEmpresaConta,
  criarLoginAdmin,
  definirSituacaoConta,
  fichaConta,
  listarContas,
  listarPlanos,
  mudarPlano,
  prorrogarTeste,
  resumoPlataforma,
  salvarConta,
  salvarPlano,
  usoDoLimite,
  type ContaPlataforma,
  type FichaConta as Ficha,
  type NovaConta,
  type Plano,
  type ResumoPlataforma,
  type SituacaoConta,
} from '../../services/plataformaDb.ts';

type Aba = 'geral' | 'contas' | 'planos' | 'contatos';
type Filtro = 'todas' | SituacaoConta;

const SeloSituacao: React.FC<{ s: SituacaoConta; ate?: string | null }> = ({ s, ate }) => (
  <span className={`selo ${SELO_SITUACAO[s] || 'selo-neutro'}`}>
    {ROTULO_SITUACAO[s] || s}
    {(s === 'teste' || s === 'teste_vencido') && ate ? ` · até ${formatDate(ate)}` : ''}
  </span>
);

/** Senha provisória do administrador do cliente: aparece uma vez para repassar */
const SenhaGerada: React.FC<{ email: string; senha: string; onFechar: () => void }> = ({ email, senha, onFechar }) => (
  <div role="status" className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
    <p className="font-semibold">Login pronto para {email}</p>
    <p>
      Senha provisória: <code className="rounded bg-white px-2 py-0.5 font-mono">{senha}</code>{' '}
      <button type="button" onClick={() => void navigator.clipboard?.writeText(senha)} className="btn btn-sm btn-discreto">
        <Copy /> Copiar
      </button>
    </p>
    <p className="texto-aux">A senha não fica guardada. No primeiro acesso a pessoa troca por uma dela.</p>
    <button type="button" onClick={onFechar} className="btn btn-sm btn-secundario">
      Ocultar
    </button>
  </div>
);

// ---------------------------------------------------------------------------------------------
// Nova conta
// ---------------------------------------------------------------------------------------------
const FormNovaConta: React.FC<{ planos: Plano[]; contato?: ContatoSite | null; onFechar: () => void; onCriada: (conta: string) => void }> = ({
  planos,
  contato,
  onFechar,
  onCriada,
}) => {
  const aVenda = planos.filter((p) => p.ativo);
  const [d, setD] = useState<NovaConta>({
    nome: contato?.empresa || '',
    empresa: contato?.empresa || '',
    plano: aVenda[0]?.id || 'essencial',
    teste: true,
    dias: 14,
    responsavel: contato?.nome || '',
    email: contato?.email || '',
    telefone: contato?.telefone || '',
    contatoId: contato?.id,
  });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [senha, setSenha] = useState<{ email: string; senha: string; conta: string } | null>(null);
  const [senhas, setSenhas] = useState<{ email: string; senha: string }[]>([]);
  const [extras, setExtras] = useState<{ nome: string; email: string }[]>([]);
  const [parecidas, setParecidas] = useState<ContaParecida[]>([]);
  const mudar = (p: Partial<NovaConta>) => setD((v) => ({ ...v, ...p }));
  const conferirParecidas = () => {
    if (!dominioSugerido(d.email) && (d.cnpj || '').replace(/\D/g, '').length !== 14) return setParecidas([]);
    contasParecidas(d.email || '', d.cnpj).then(setParecidas, () => setParecidas([]));
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.nome.trim()) return setErro('Informe o nome da conta.');
    if (!!d.email?.trim() !== !!d.responsavel?.trim()) return setErro('Para criar o administrador, informe o nome e o e-mail dele.');
    setSalvando(true);
    setErro('');
    try {
      const r = await criarConta(d);
      const geradas: { email: string; senha: string }[] = [];
      const pendentes: string[] = [];
      const ids = [r.colaborador_id];
      for (const x of extras.filter((x) => x.nome.trim() && x.email.trim())) {
        try {
          ids.push(await criarAdminConta(r.empresa_id, x.nome, x.email));
        } catch (err) {
          pendentes.push(`${x.email}: ${mensagemDeErro(err)}`);
        }
      }
      for (const id of ids.filter((i): i is string => !!i)) {
        try {
          const login = await criarLoginAdmin(id);
          if (login.senha) geradas.push({ email: login.email, senha: login.senha });
        } catch (err) {
          pendentes.push(mensagemDeErro(err));
        }
      }
      setSalvando(false);
      if (!geradas.length && !pendentes.length) return onCriada(r.conta_id);
      setSenhas(geradas);
      if (pendentes.length) setErro(`Conta criada. Ficou pendente: ${pendentes.join(' · ')} Resolva pela ficha da conta.`);
      setSenha({ email: geradas[0]?.email || '', senha: geradas[0]?.senha || '', conta: r.conta_id });
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
    }
  };

  return (
    <Janela
      titulo={contato ? `Converter ${contato.nome} em conta` : 'Nova conta'}
      subtitulo="Cria a conta, a primeira empresa (com setores e catálogo padrão) e o administrador do cliente"
      icone={<Building2 />}
      onFechar={() => (senha ? onCriada(senha.conta) : onFechar())}
      rodape={
        <div className="ml-auto flex gap-2">
          {senha ? (
            <button type="button" onClick={() => onCriada(senha.conta)} className="btn btn-primario">
              Abrir a ficha da conta
            </button>
          ) : (
            <>
              <button type="button" onClick={onFechar} className="btn btn-secundario">
                Cancelar
              </button>
              <button type="submit" form="form-nova-conta" disabled={salvando} className="btn btn-primario">
                {salvando ? 'Criando…' : 'Criar conta'}
              </button>
            </>
          )}
        </div>
      }
    >
      {senha ? (
        <div className="space-y-3">
          {senhas.map((s) => (
            <SenhaGerada key={s.email} email={s.email} senha={s.senha} onFechar={() => setSenhas((l) => l.filter((x) => x.email !== s.email))} />
          ))}
          {erro && <p className="erro">{erro}</p>}
        </div>
      ) : (
        <form id="form-nova-conta" onSubmit={salvar} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="nc-cnpj" className="rotulo">
                CNPJ
              </label>
              <CampoCnpj
                id="nc-cnpj"
                value={d.cnpj || ''}
                onChange={(v) => mudar({ cnpj: v })}
                onBlur={conferirParecidas}
                onAchado={(x) => setD((v) => ({ ...v, nome: v.nome || x.nomeFantasia || x.razaoSocial, empresa: v.empresa || x.nomeFantasia || x.razaoSocial }))}
              />
            </div>
            <div>
              <label htmlFor="nc-nome" className="rotulo">
                Nome da conta (quem assina) *
              </label>
              <input id="nc-nome" required value={d.nome} onChange={(e) => mudar({ nome: e.target.value })} className="campo" />
            </div>
            <div>
              <label htmlFor="nc-empresa" className="rotulo">
                Primeira empresa
              </label>
              <input id="nc-empresa" value={d.empresa || ''} onChange={(e) => mudar({ empresa: e.target.value })} placeholder="Igual ao nome da conta" className="campo" />
            </div>
            <div>
              <label htmlFor="nc-plano" className="rotulo">
                Plano
              </label>
              <select id="nc-plano" value={d.plano} onChange={(e) => mudar({ plano: e.target.value })} className="campo">
                {aVenda.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome} — {formatCurrency(p.preco_mensal)}/mês
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-3">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={d.teste} onChange={(e) => mudar({ teste: e.target.checked })} /> Começa em teste grátis
              </label>
              {d.teste && (
                <label className="inline-flex items-center gap-2">
                  <input type="number" min={1} max={365} value={d.dias} onChange={(e) => mudar({ dias: Number(e.target.value) || 14 })} className="campo w-20" /> dias
                </label>
              )}
            </div>
          </div>
          <fieldset className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <legend className="secao-titulo mb-2">Administrador do cliente (recebe login com senha provisória)</legend>
            <div>
              <label htmlFor="nc-resp" className="rotulo">
                Nome
              </label>
              <input id="nc-resp" value={d.responsavel || ''} onChange={(e) => mudar({ responsavel: e.target.value })} className="campo" />
            </div>
            <div>
              <label htmlFor="nc-email" className="rotulo">
                E-mail
              </label>
              <input id="nc-email" type="email" value={d.email || ''} onChange={(e) => mudar({ email: e.target.value })} onBlur={conferirParecidas} className="campo" />
              {dominioSugerido(d.email) && <p className="ajuda">Domínio da empresa: {dominioSugerido(d.email)} (o cliente confirma nas Configurações)</p>}
            </div>
            <div>
              <label htmlFor="nc-tel" className="rotulo">
                Telefone
              </label>
              <input id="nc-tel" value={d.telefone || ''} onChange={(e) => mudar({ telefone: e.target.value })} placeholder="(11) 98765-0000" className="campo" />
            </div>
          </fieldset>
          {extras.map((x, i) => (
            <div key={i} className="grid grid-cols-1 items-end gap-3 md:grid-cols-3">
              <input aria-label={`Nome do administrador ${i + 2}`} placeholder="Nome de outro administrador" value={x.nome} onChange={(e) => setExtras((l) => l.map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)))} className="campo" />
              <input aria-label={`E-mail do administrador ${i + 2}`} type="email" placeholder="E-mail" value={x.email} onChange={(e) => setExtras((l) => l.map((y, j) => (j === i ? { ...y, email: e.target.value } : y)))} className="campo" />
              <button type="button" onClick={() => setExtras((l) => l.filter((_, j) => j !== i))} className="btn btn-sm btn-discreto">
                Tirar
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setExtras((l) => [...l, { nome: '', email: '' }])} className="btn btn-sm btn-secundario">
            <UserPlus /> Mais um administrador
          </button>
          <fieldset className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <legend className="secao-titulo mb-2">Contato financeiro e origem</legend>
            <input aria-label="Contato financeiro: nome" placeholder="Nome (financeiro)" value={d.financeiroNome || ''} onChange={(e) => mudar({ financeiroNome: e.target.value })} className="campo" />
            <input aria-label="Contato financeiro: e-mail" type="email" placeholder="E-mail (financeiro)" value={d.financeiroEmail || ''} onChange={(e) => mudar({ financeiroEmail: e.target.value })} className="campo" />
            <input aria-label="Contato financeiro: telefone" placeholder="Telefone (financeiro)" value={d.financeiroTelefone || ''} onChange={(e) => mudar({ financeiroTelefone: e.target.value })} className="campo" />
            <select aria-label="Origem comercial" value={d.origemComercial || ''} onChange={(e) => mudar({ origemComercial: e.target.value as OrigemComercial | '' })} className="campo">
              <option value="">Origem: não informada</option>
              {(Object.keys(ROTULO_ORIGEM) as OrigemComercial[]).map((o) => (
                <option key={o} value={o}>
                  Origem: {ROTULO_ORIGEM[o]}
                </option>
              ))}
            </select>
          </fieldset>
          {parecidas.length > 0 && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              <AlertTriangle className="ico-sm mt-0.5 shrink-0" />
              <span>A mesma empresa parece já ter conta: {parecidas.map((p) => `${p.nome} (${p.motivo})`).join(', ')}. Confira antes de criar outra.</span>
            </p>
          )}
          {erro && <p className="erro">{erro}</p>}
        </form>
      )}
    </Janela>
  );
};

// ---------------------------------------------------------------------------------------------
// Ficha da conta
// ---------------------------------------------------------------------------------------------
const Uso: React.FC<{ rotulo: string; uso: number; limite: number | null }> = ({ rotulo, uso, limite }) => {
  const pct = limite ? Math.min(100, Math.round((uso / limite) * 100)) : 0;
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span>{rotulo}</span>
        <span className="num font-semibold">{usoDoLimite(uso, limite)}</span>
      </div>
      {limite != null && (
        <div className="mt-1 h-2 rounded-full bg-slate-200" aria-hidden="true">
          <div className={`h-2 rounded-full ${pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-blue-600'}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
};

const FichaDaConta: React.FC<{ contaId: string; planos: Plano[]; onFechar: () => void; onMudou: () => void }> = ({ contaId, planos, onFechar, onMudou }) => {
  const [f, setF] = useState<Ficha | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [cad, setCad] = useState({
    nome: '',
    responsavel: '',
    email: '',
    telefone: '',
    cnpj: '',
    anotacoes: '',
    dominio: '',
    financeiroNome: '',
    financeiroEmail: '',
    financeiroTelefone: '',
    origemComercial: '',
  });
  const [plano, setPlano] = useState('');
  const [senha, setSenha] = useState<{ email: string; senha: string } | null>(null);
  const [novoAdmin, setNovoAdmin] = useState<{ empresa: string; nome: string; email: string } | null>(null);

  const aplicar = (x: Ficha) => {
    setF(x);
      setCad({
        nome: x.nome,
        responsavel: x.responsavel || '',
        email: x.email || '',
        telefone: x.telefone || '',
        cnpj: x.cnpj || '',
        anotacoes: x.anotacoes || '',
        dominio: x.dominio || '',
        financeiroNome: x.financeiro_nome || '',
        financeiroEmail: x.financeiro_email || '',
        financeiroTelefone: x.financeiro_telefone || '',
        origemComercial: x.origem_comercial || '',
      });
    setPlano(x.plano);
  };
  const ler = async () => aplicar(await fichaConta(contaId));
  useEffect(() => {
    let vivo = true;
    fichaConta(contaId).then(
      (x) => vivo && aplicar(x),
      (err: unknown) => vivo && setErro(mensagemDeErro(err))
    );
    return () => {
      vivo = false;
    };
  }, [contaId]);

  const fazer = async (fn: () => Promise<unknown>, texto: string) => {
    setOcupado(true);
    setErro('');
    setAviso('');
    try {
      await fn();
      await ler();
      onMudou();
      setAviso(texto);
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setOcupado(false);
    }
  };

  const suspenderOuCancelar = async (situacao: 'suspensa' | 'cancelada') => {
    const motivo = await pedirTexto({
      titulo: situacao === 'suspensa' ? `Suspender ${f?.nome}` : `Cancelar ${f?.nome}`,
      mensagem:
        situacao === 'suspensa'
          ? 'Ninguém da conta entra enquanto ela estiver suspensa. Os dados ficam guardados e a conta pode ser reativada.'
          : 'A conta deixa de ser usada. Os dados ficam guardados (a exclusão definitiva é outra etapa).',
      rotulo: 'Motivo (aparece para os usuários do cliente)',
      minimo: 3,
      confirmar: situacao === 'suspensa' ? 'Suspender' : 'Cancelar conta',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (motivo) void fazer(() => definirSituacaoConta(contaId, situacao, motivo), situacao === 'suspensa' ? 'Conta suspensa.' : 'Conta cancelada.');
  };

  const ativar = async () => {
    if (!f) return;
    const ok = await confirmar({
      titulo: f.situacao === 'teste' ? `Ativar ${f.nome}` : `Reativar ${f.nome}`,
      mensagem: f.situacao === 'teste' ? 'O teste termina e a conta passa a ativa (assinante).' : 'Os usuários da conta voltam a entrar e gravar.',
      confirmar: f.situacao === 'teste' ? 'Ativar' : 'Reativar',
      cancelar: 'Voltar',
    });
    if (ok) void fazer(() => definirSituacaoConta(contaId, 'ativa'), 'Conta ativa.');
  };

  const novaEmpresa = async () => {
    const nome = await pedirTexto({ titulo: `Nova empresa em ${f?.nome}`, rotulo: 'Nome da empresa', minimo: 2, confirmar: 'Criar empresa', cancelar: 'Voltar' });
    if (nome) void fazer(() => criarEmpresaConta(contaId, nome), `${nome} criada.`);
  };

  const gerarLogin = (colaboradorId: string) =>
    void fazer(async () => {
      const r = await criarLoginAdmin(colaboradorId);
      if (r.senha) setSenha({ email: r.email, senha: r.senha });
    }, 'Login do administrador pronto.');

  type Admin = Ficha['administradores'][number];
  const enviarLink = async (a: Admin) => {
    const ok = await confirmar({ titulo: `Enviar link de senha para ${a.email}`, mensagem: 'A pessoa recebe um e-mail para definir uma senha nova. A senha atual continua valendo até ela trocar.', confirmar: 'Enviar link', cancelar: 'Voltar' });
    if (ok) void fazer(() => operarLoginAdmin(a.colaborador_id, 'link'), `Link enviado para ${a.email}.`);
  };
  const bloquear = async (a: Admin) => {
    if (a.bloqueado) return void fazer(() => operarLoginAdmin(a.colaborador_id, 'desbloquear'), `${a.nome} pode entrar de novo.`);
    const ok = await confirmar({ titulo: `Bloquear o login de ${a.nome}`, mensagem: 'A pessoa não entra mais até ser desbloqueada. Nada é apagado.', confirmar: 'Bloquear', cancelar: 'Voltar', perigo: true });
    if (ok) void fazer(() => operarLoginAdmin(a.colaborador_id, 'bloquear'), `Login de ${a.nome} bloqueado.`);
  };
  const trocarEmail = async (a: Admin) => {
    const novo = await pedirTexto({ titulo: `Trocar o e-mail de ${a.nome}`, mensagem: `Hoje: ${a.email}. O login passa a ser o e-mail novo.`, rotulo: 'E-mail novo', minimo: 5, confirmar: 'Trocar e-mail', cancelar: 'Voltar' });
    if (novo) void fazer(() => operarLoginAdmin(a.colaborador_id, 'email', novo), 'E-mail trocado.');
  };
  const administraConta = (a: Admin) =>
    void fazer(() => definirAdminContaPlataforma(a.colaborador_id, !a.admin_conta), a.admin_conta ? `${a.nome} não administra mais a conta.` : `${a.nome} agora administra a conta.`);

  const salvarNovoAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoAdmin) return;
    void fazer(async () => {
      const id = await criarAdminConta(novoAdmin.empresa, novoAdmin.nome, novoAdmin.email);
      setNovoAdmin(null);
      const r = await criarLoginAdmin(id);
      if (r.senha) setSenha({ email: r.email, senha: r.senha });
    }, 'Administrador criado.');
  };

  const interna = f?.origem === 'interno';
  return (
    <Janela titulo={f ? f.nome : 'Conta'} subtitulo={f ? <SeloSituacao s={f.situacao_efetiva} ate={f.teste_ate} /> : undefined} icone={<Building2 />} tamanho="ficha" onFechar={onFechar}>
      {!f ? (
        erro ? <p className="erro">{erro}</p> : <Carregando linhas={4} />
      ) : (
        <div className="space-y-5">
          {aviso && (
            <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
              {aviso}
            </p>
          )}
          {erro && <p className="erro">{erro}</p>}
          {senha && <SenhaGerada email={senha.email} senha={senha.senha} onFechar={() => setSenha(null)} />}
          {f.motivo && (f.situacao === 'suspensa' || f.situacao === 'cancelada') && <p className="texto-aux">Motivo: {f.motivo}</p>}
          {f.parecidas.length > 0 && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              <AlertTriangle className="ico-sm mt-0.5 shrink-0" />
              <span>Possível conta repetida da mesma empresa: {f.parecidas.map((p) => `${p.nome} (${p.motivo})`).join(', ')}.</span>
            </p>
          )}

          {/* Situação */}
          {!interna && (
            <section className="cartao space-y-2 p-4">
              <h3 className="secao-titulo">Situação</h3>
              <div className="flex flex-wrap gap-2">
                {f.situacao === 'teste' &&
                  [7, 14, 30].map((dias) => (
                    <button key={dias} type="button" disabled={ocupado} onClick={() => void fazer(() => prorrogarTeste(contaId, dias), `Teste prorrogado por ${dias} dias.`)} className="btn btn-sm btn-secundario">
                      <CalendarPlus /> Prorrogar {dias} dias
                    </button>
                  ))}
                {f.situacao !== 'ativa' && (
                  <button type="button" disabled={ocupado} onClick={() => void ativar()} className="btn btn-sm btn-primario">
                    <Power /> {f.situacao === 'teste' ? 'Ativar (assinou)' : 'Reativar'}
                  </button>
                )}
                {f.situacao !== 'suspensa' && f.situacao !== 'cancelada' && (
                  <button type="button" disabled={ocupado} onClick={() => void suspenderOuCancelar('suspensa')} className="btn btn-sm btn-perigo">
                    Suspender
                  </button>
                )}
                {f.situacao !== 'cancelada' && (
                  <button type="button" disabled={ocupado} onClick={() => void suspenderOuCancelar('cancelada')} className="btn btn-sm btn-discreto">
                    Cancelar conta
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Plano e uso */}
          <section className="cartao space-y-3 p-4">
            <h3 className="secao-titulo">Plano e uso</h3>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label htmlFor="fc-plano" className="rotulo">
                  Plano
                </label>
                <select id="fc-plano" value={plano} onChange={(e) => setPlano(e.target.value)} disabled={interna} className="campo">
                  {planos
                    .filter((p) => p.ativo || p.id === f.plano)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome} — {formatCurrency(p.preco_mensal)}/mês
                      </option>
                    ))}
                </select>
              </div>
              {plano !== f.plano && (
                <button type="button" disabled={ocupado} onClick={() => void fazer(() => mudarPlano(contaId, plano), 'Plano alterado.')} className="btn btn-primario">
                  Mudar plano
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <Uso rotulo="Empresas ativas" uso={f.uso_empresas} limite={f.limite_empresas} />
              <Uso rotulo="Usuários com login" uso={f.uso_usuarios} limite={f.limite_usuarios} />
              <Uso rotulo="Ativos" uso={f.uso_ativos} limite={f.limite_ativos} />
            </div>
          </section>

          {/* Empresas */}
          <section className="cartao space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="secao-titulo">Empresas</h3>
              <button type="button" disabled={ocupado} onClick={() => void novaEmpresa()} className="btn btn-sm btn-secundario">
                <Plus /> Nova empresa
              </button>
            </div>
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Empresa</th>
                  <th className="num">Usuários</th>
                  <th className="num">Ativos</th>
                  <th>Criada em</th>
                </tr>
              </thead>
              <tbody>
                {f.empresas.map((e) => (
                  <tr key={e.id} className={e.situacao === 'ativa' ? undefined : 'opacity-60'}>
                    <td data-label="Empresa">
                      {e.nome} {e.situacao !== 'ativa' && <span className="selo selo-neutro ml-1">Desativada</span>}
                    </td>
                    <td data-label="Usuários" className="num">
                      {e.usuarios}
                    </td>
                    <td data-label="Ativos" className="num">
                      {e.ativos}
                    </td>
                    <td data-label="Criada em">{formatDate(e.criada_em)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Administradores */}
          <section className="cartao space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="secao-titulo">Administradores do cliente</h3>
              {!novoAdmin && (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => setNovoAdmin({ empresa: f.empresas.find((e) => e.situacao === 'ativa')?.id || '', nome: '', email: '' })}
                  className="btn btn-sm btn-secundario"
                >
                  <UserPlus /> Novo administrador
                </button>
              )}
            </div>
            {novoAdmin && (
              <form onSubmit={salvarNovoAdmin} className="grid grid-cols-1 items-end gap-2 md:grid-cols-4">
                <select aria-label="Empresa" value={novoAdmin.empresa} onChange={(e) => setNovoAdmin({ ...novoAdmin, empresa: e.target.value })} className="campo">
                  {f.empresas
                    .filter((e) => e.situacao === 'ativa')
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nome}
                      </option>
                    ))}
                </select>
                <input aria-label="Nome" required placeholder="Nome" value={novoAdmin.nome} onChange={(e) => setNovoAdmin({ ...novoAdmin, nome: e.target.value })} className="campo" />
                <input aria-label="E-mail" required type="email" placeholder="E-mail" value={novoAdmin.email} onChange={(e) => setNovoAdmin({ ...novoAdmin, email: e.target.value })} className="campo" />
                <span className="flex gap-2">
                  <button type="submit" disabled={ocupado} className="btn btn-primario">
                    Criar com login
                  </button>
                  <button type="button" onClick={() => setNovoAdmin(null)} className="btn btn-discreto">
                    Cancelar
                  </button>
                </span>
              </form>
            )}
            {f.administradores.length === 0 ? (
              <p className="texto-aux">Nenhum Administrador da T.I. ainda. Use "Novo administrador" para criar o login do cliente.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {f.administradores.map((a) => (
                  <li key={a.colaborador_id} className="space-y-2 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{a.nome}</span>
                      <span className="texto-aux">{a.email}</span>
                      {a.admin_conta && <span className="selo selo-info">Administra a conta</span>}
                      {a.bloqueado && <span className="selo selo-problema">Login bloqueado</span>}
                    </div>
                    <p className="texto-aux">
                      {a.empresa_nome} · {a.tem_login ? (a.ultimo_acesso ? `último acesso ${formatDateTime(a.ultimo_acesso)}` : 'ainda não entrou') : 'sem login'}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      <button type="button" disabled={ocupado} onClick={() => gerarLogin(a.colaborador_id)} className="btn btn-sm btn-secundario">
                        <KeyRound /> {a.tem_login ? 'Nova senha provisória' : 'Criar acesso'}
                      </button>
                      {a.tem_login && (
                        <>
                          <button type="button" disabled={ocupado} onClick={() => void enviarLink(a)} className="btn btn-sm btn-discreto">
                            <Mail /> Enviar link de senha
                          </button>
                          <button type="button" disabled={ocupado} onClick={() => void bloquear(a)} className="btn btn-sm btn-discreto">
                            {a.bloqueado ? <ShieldCheck /> : <Ban />} {a.bloqueado ? 'Desbloquear' : 'Bloquear'}
                          </button>
                          <button type="button" disabled={ocupado} onClick={() => administraConta(a)} className="btn btn-sm btn-discreto">
                            <ShieldCheck /> {a.admin_conta ? 'Tirar da administração da conta' : 'Administrar a conta'}
                          </button>
                        </>
                      )}
                      <button type="button" disabled={ocupado} onClick={() => void trocarEmail(a)} className="btn btn-sm btn-discreto">
                        <AtSign /> Trocar e-mail
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="texto-aux">Aqui ficam só os Administradores da T.I. de cada empresa; os demais usuários quem cuida é o próprio cliente, em Pessoas e acessos.</p>
          </section>

          {/* Histórico */}
          <section className="cartao space-y-2 p-4">
            <h3 className="secao-titulo">Histórico da conta</h3>
            {f.eventos.length === 0 ? (
              <p className="texto-aux">Sem registros ainda.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {f.eventos.map((ev, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-2 py-1.5">
                    <span>{textoEvento(ev.acao, ev.detalhe)}</span>
                    <span className="texto-aux">
                      {formatDateTime(ev.criado_em)} · {ev.por_email || 'sistema'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Cadastro */}
          <form
            className="cartao space-y-3 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void fazer(() => salvarConta(contaId, cad), 'Cadastro salvo.');
            }}
          >
            <h3 className="secao-titulo">Cadastro da conta</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(
                [
                  ['nome', 'Nome da conta'],
                  ['responsavel', 'Responsável'],
                  ['email', 'E-mail'],
                  ['telefone', 'Telefone'],
                  ['cnpj', 'CNPJ'],
                  ['dominio', 'Domínio da empresa'],
                  ['financeiroNome', 'Contato financeiro'],
                  ['financeiroEmail', 'E-mail do financeiro'],
                  ['financeiroTelefone', 'Telefone do financeiro'],
                ] as const
              ).map(([k, r]) => (
                <div key={k}>
                  <label htmlFor={`fc-${k}`} className="rotulo">
                    {r}
                  </label>
                  <input id={`fc-${k}`} value={cad[k]} onChange={(e) => setCad({ ...cad, [k]: e.target.value })} required={k === 'nome'} className="campo" />
                </div>
              ))}
              <div>
                <label htmlFor="fc-origem" className="rotulo">
                  Origem comercial
                </label>
                <select id="fc-origem" value={cad.origemComercial} onChange={(e) => setCad({ ...cad, origemComercial: e.target.value })} className="campo">
                  <option value="">Não informada</option>
                  {(Object.keys(ROTULO_ORIGEM) as OrigemComercial[]).map((o) => (
                    <option key={o} value={o}>
                      {ROTULO_ORIGEM[o]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="fc-anot" className="rotulo">
                  Anotações internas (só a plataforma vê)
                </label>
                <textarea id="fc-anot" rows={3} value={cad.anotacoes} onChange={(e) => setCad({ ...cad, anotacoes: e.target.value })} className="campo" />
              </div>
            </div>
            <p className="texto-aux">
              Criada em {formatDate(f.criada_em)} · origem: {f.origem === 'site' ? 'cadastro pelo site' : f.origem === 'interno' ? 'conta da plataforma' : 'painel'}
            </p>
            <button type="submit" disabled={ocupado} className="btn btn-primario">
              <Pencil /> Salvar cadastro
            </button>
          </form>
        </div>
      )}
    </Janela>
  );
};

// ---------------------------------------------------------------------------------------------
// Planos
// ---------------------------------------------------------------------------------------------
const FormPlano: React.FC<{ plano: Plano | null; onFechar: () => void; onSalvo: () => void }> = ({ plano, onFechar, onSalvo }) => {
  const [p, setP] = useState({
    nome: plano?.nome || '',
    preco_mensal: plano?.preco_mensal ?? 0,
    limite_empresas: plano?.limite_empresas ?? null,
    limite_usuarios: plano?.limite_usuarios ?? null,
    limite_ativos: plano?.limite_ativos ?? null,
    ativo: plano?.ativo ?? true,
  });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const limite = (k: 'limite_empresas' | 'limite_usuarios' | 'limite_ativos', rotulo: string) => (
    <div>
      <label htmlFor={`pl-${k}`} className="rotulo">
        {rotulo}
      </label>
      <input
        id={`pl-${k}`}
        type="number"
        min={1}
        value={p[k] ?? ''}
        placeholder="Ilimitado"
        onChange={(e) => setP({ ...p, [k]: e.target.value ? Math.max(1, Number(e.target.value)) : null })}
        className="campo"
      />
    </div>
  );
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    try {
      await salvarPlano({ ...p, id: plano?.id });
      onSalvo();
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
    }
  };
  return (
    <Janela
      titulo={plano ? `Plano ${plano.nome}` : 'Novo plano'}
      subtitulo="Limite vazio = ilimitado. Contas que passam do limite são barradas pelo banco."
      icone={<Globe />}
      onFechar={onFechar}
      rodape={
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onFechar} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="submit" form="form-plano" disabled={salvando} className="btn btn-primario">
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      }
    >
      <form id="form-plano" onSubmit={salvar} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="pl-nome" className="rotulo">
            Nome
          </label>
          <input id="pl-nome" required value={p.nome} onChange={(e) => setP({ ...p, nome: e.target.value })} className="campo" />
        </div>
        <div>
          <label htmlFor="pl-preco" className="rotulo">
            Preço mensal
          </label>
          <CampoMoeda id="pl-preco" valor={p.preco_mensal} onMudar={(v) => setP({ ...p, preco_mensal: v ?? 0 })} />
        </div>
        {limite('limite_empresas', 'Empresas')}
        {limite('limite_usuarios', 'Usuários com login')}
        {limite('limite_ativos', 'Ativos')}
        <label className="inline-flex items-center gap-2 self-end">
          <input type="checkbox" checked={p.ativo} onChange={(e) => setP({ ...p, ativo: e.target.checked })} /> À venda para contas novas
        </label>
        {erro && <p className="erro md:col-span-2">{erro}</p>}
      </form>
    </Janela>
  );
};

// ---------------------------------------------------------------------------------------------
// Tela
// ---------------------------------------------------------------------------------------------
export const PlataformaView: React.FC = () => {
  const [aba, setAba] = useState<Aba>('geral');
  const [resumo, setResumo] = useState<ResumoPlataforma | null>(null);
  const [contas, setContas] = useState<ContaPlataforma[] | null>(null);
  const [planos, setPlanos] = useState<Plano[]>([]);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [nova, setNova] = useState<{ contato?: ContatoSite | null } | null>(null);
  const [editandoPlano, setEditandoPlano] = useState<Plano | 'novo' | null>(null);
  const [versaoContatos, setVersaoContatos] = useState(0);
  // 13.4b: o login da plataforma não deve operar empresas; enquanto operar, o painel avisa
  const [operadas, setOperadas] = useState<Awaited<ReturnType<typeof empresasDoLoginPlataforma>>>([]);
  useEffect(() => {
    let vivo = true;
    empresasDoLoginPlataforma().then((l) => vivo && setOperadas(l));
    return () => {
      vivo = false;
    };
  }, []);
  const sair = async (e: (typeof operadas)[number]) => {
    const ok = await confirmar({
      titulo: `Tirar este login de ${e.empresa_nome}`,
      mensagem:
        'O login da plataforma deixa de operar esta empresa: o cadastro de colaborador fica (com o histórico), sem login. A administração da conta passa para o outro Administrador da T.I. Depois disso, este login vê só o painel.',
      confirmar: 'Tirar o login',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (!ok) return;
    try {
      await sairDaEmpresa(e.empresa_id);
      window.location.reload();
    } catch (err) {
      setErro(mensagemDeErro(err));
    }
  };
  const buscar = () => Promise.all([resumoPlataforma(), listarContas(), listarPlanos()]);
  const aplicar = ([r, c, p]: Awaited<ReturnType<typeof buscar>>) => {
    setResumo(r);
    setContas(c);
    setPlanos(p);
    setErro('');
  };
  const falhou = (err: unknown) => {
    setErro(/PGRST202|plataforma_resumo|planos/i.test(mensagemDeErro(err)) ? 'Rode o SQL da 13.4 (painel da plataforma) para ver o painel.' : mensagemDeErro(err));
    setContas((c) => c || []);
  };
  const carregar = () => buscar().then(aplicar, falhou);
  useEffect(() => {
    let vivo = true;
    Promise.all([resumoPlataforma(), listarContas(), listarPlanos()]).then(
      (x) => vivo && aplicar(x),
      (err: unknown) => vivo && falhou(err)
    );
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verContas = (f: Filtro) => {
    setFiltro(f);
    setAba('contas');
  };

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (contas || []).filter(
      (c) => (filtro === 'todas' || c.situacao === filtro) && (!t || [c.nome, c.responsavel, c.email, c.id].some((x) => x?.toLowerCase().includes(t)))
    );
  }, [contas, filtro, busca]);

  const numero = (rotulo: string, valor: number, acao: () => void, tom = '') => (
    <button type="button" onClick={acao} className={`cartao p-4 text-left transition hover:border-blue-300 hover:shadow ${tom}`}>
      <span className="texto-aux block">{rotulo}</span>
      <span className="num text-2xl font-bold text-slate-900">{valor.toLocaleString('pt-BR')}</span>
    </button>
  );

  const clientes = (contas || []).filter((c) => c.origem !== 'interno').length;
  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Plataforma"
        subtitulo="Contas dos clientes, planos e contatos do site. Aqui aparecem só números e o cadastro de cada conta, nunca os dados internos dos clientes."
        acoes={
          aba === 'planos' ? (
            <button type="button" onClick={() => setEditandoPlano('novo')} className="btn btn-primario">
              <Plus /> Novo plano
            </button>
          ) : (
            <button type="button" onClick={() => setNova({})} className="btn btn-primario">
              <Plus /> Nova conta
            </button>
          )
        }
      />
      <Abas
        rotulo="Plataforma"
        ativa={aba}
        onMudar={setAba}
        itens={[
          { id: 'geral', rotulo: 'Visão geral' },
          { id: 'contas', rotulo: 'Contas', contador: clientes },
          { id: 'planos', rotulo: 'Planos' },
          { id: 'contatos', rotulo: 'Contatos do site', contador: resumo?.contatos_pendentes },
        ]}
      />
      {erro && <p className="erro">{erro}</p>}
      {operadas.map((e) => (
        <div key={e.empresa_id} role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          <AlertTriangle className="ico-sm shrink-0" />
          <span className="flex-1">
            Este login também opera {e.empresa_nome}. O login da plataforma deve ficar só no painel.
            {!e.outro_admin && ' Antes de tirá-lo, promova outra pessoa a Administrador da T.I. dessa empresa e crie o acesso dela.'}
          </span>
          <button type="button" disabled={!e.outro_admin} onClick={() => void sair(e)} className="btn btn-sm btn-secundario">
            <LogOut /> Tirar este login de {e.empresa_nome}
          </button>
        </div>
      ))}

      {aba === 'geral' &&
        (!resumo ? (
          !erro && <Carregando linhas={3} />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {numero('Em teste', resumo.contas_teste, () => verContas('teste'))}
              {numero('Teste vencido', resumo.contas_teste_vencido, () => verContas('teste_vencido'), resumo.contas_teste_vencido ? 'border-amber-300' : '')}
              {numero('Ativas (assinantes)', resumo.contas_ativas, () => verContas('ativa'))}
              {numero('Suspensas', resumo.contas_suspensas, () => verContas('suspensa'), resumo.contas_suspensas ? 'border-red-300' : '')}
              {numero('Empresas ativas', resumo.empresas, () => verContas('todas'))}
              {numero('Usuários com login', resumo.usuarios, () => verContas('todas'))}
              {numero('Ativos cadastrados', resumo.ativos, () => verContas('todas'))}
              {numero('Contatos sem atendimento', resumo.contatos_pendentes, () => setAba('contatos'), resumo.contatos_pendentes ? 'border-blue-300' : '')}
            </div>
            <p className="texto-aux">
              Receita mensal prevista das contas ativas: <strong className="text-slate-900">{formatCurrency(resumo.receita_mensal)}</strong> (pelo preço atual de cada plano).
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <section className="cartao p-4">
                <h3 className="secao-titulo">Testes que vencem em 7 dias</h3>
                {resumo.vencendo.length === 0 ? (
                  <p className="texto-aux mt-2">Nenhum teste vence nos próximos 7 dias.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100">
                    {resumo.vencendo.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => setAberta(c.id)} className="flex w-full justify-between py-2 text-left hover:text-blue-700">
                          <span>{c.nome}</span>
                          <span className="texto-aux">até {formatDate(c.teste_ate)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="cartao p-4">
                <h3 className="secao-titulo">Últimos cadastros</h3>
                {resumo.ultimos_cadastros.length === 0 ? (
                  <p className="texto-aux mt-2">Nenhuma conta de cliente ainda. Use "Nova conta" ou aguarde o cadastro pelo site.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100">
                    {resumo.ultimos_cadastros.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => setAberta(c.id)} className="flex w-full items-center justify-between gap-2 py-2 text-left hover:text-blue-700">
                          <span>
                            {c.nome} <span className="texto-aux">· {c.origem === 'site' ? 'pelo site' : 'pelo painel'}</span>
                          </span>
                          <SeloSituacao s={c.situacao} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        ))}

      {aba === 'contas' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Busca valor={busca} onMudar={setBusca} placeholder="Buscar por conta, responsável ou e-mail" />
            <select aria-label="Situação" value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)} className="campo w-auto">
              <option value="todas">Todas as situações</option>
              {(Object.keys(ROTULO_SITUACAO) as SituacaoConta[]).map((s) => (
                <option key={s} value={s}>
                  {ROTULO_SITUACAO[s]}
                </option>
              ))}
            </select>
          </div>
          {!contas ? (
            <Carregando linhas={4} />
          ) : visiveis.length === 0 ? (
            <Vazio titulo="Nenhuma conta" icone={<Building2 className="ico-lg" />}>
              {filtro === 'todas' && !busca ? 'Crie a primeira conta com "Nova conta".' : 'Nenhuma conta com este filtro.'}
            </Vazio>
          ) : (
            <div className="cartao-tabela">
              <table className="tabela tabela-cartoes">
                <thead>
                  <tr>
                    <th>Conta</th>
                    <th>Plano</th>
                    <th>Situação</th>
                    <th className="num">Empresas</th>
                    <th className="num">Usuários</th>
                    <th className="num">Ativos</th>
                    <th>Criada em</th>
                    <th>Último acesso</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((c) => (
                    <tr key={c.id} className="cursor-pointer" onClick={() => setAberta(c.id)}>
                      <td data-label="Conta">
                        <span className="block font-semibold text-slate-900">
                          {c.nome}
                          {c.parecidas > 0 && <span className="selo selo-atencao ml-1" title="Outra conta com o mesmo domínio ou CNPJ">Possível repetida</span>}
                        </span>
                        <span className="texto-aux block">{[c.responsavel, c.email].filter(Boolean).join(' · ') || (c.origem === 'interno' ? 'Conta da plataforma' : '')}</span>
                      </td>
                      <td data-label="Plano">{c.plano_nome || c.plano}</td>
                      <td data-label="Situação" className="whitespace-nowrap">
                        <SeloSituacao s={c.situacao} ate={c.teste_ate} />
                      </td>
                      <td data-label="Empresas" className="num whitespace-nowrap">
                        {usoDoLimite(c.empresas, c.limite_empresas)}
                      </td>
                      <td data-label="Usuários" className="num whitespace-nowrap">
                        {usoDoLimite(c.usuarios, c.limite_usuarios)}
                      </td>
                      <td data-label="Ativos" className="num whitespace-nowrap">
                        {usoDoLimite(c.ativos, c.limite_ativos)}
                      </td>
                      <td data-label="Criada em">{formatDate(c.criada_em)}</td>
                      <td data-label="Último acesso">{c.ultimo_acesso ? formatDateTime(c.ultimo_acesso) : <span className="texto-aux">Nunca</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {aba === 'planos' && (
        <div className="cartao-tabela">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Plano</th>
                <th className="num">Preço mensal</th>
                <th className="num">Empresas</th>
                <th className="num">Usuários com login</th>
                <th className="num">Ativos</th>
                <th className="num">Contas</th>
                <th>Venda</th>
              </tr>
            </thead>
            <tbody>
              {planos.map((p) => {
                const lim = (n: number | null) => (n == null ? 'Ilimitado' : n.toLocaleString('pt-BR'));
                const interno = p.id === 'interno';
                return (
                  <tr key={p.id} className={interno ? 'opacity-60' : 'cursor-pointer'} onClick={() => !interno && setEditandoPlano(p)}>
                    <td data-label="Plano" className="font-semibold text-slate-900">
                      {p.nome}
                    </td>
                    <td data-label="Preço mensal" className="num">
                      {interno ? '—' : p.preco_mensal ? formatCurrency(p.preco_mensal) : <span className="selo selo-atencao">Defina o preço</span>}
                    </td>
                    <td data-label="Empresas" className="num">
                      {lim(p.limite_empresas)}
                    </td>
                    <td data-label="Usuários com login" className="num">
                      {lim(p.limite_usuarios)}
                    </td>
                    <td data-label="Ativos" className="num">
                      {lim(p.limite_ativos)}
                    </td>
                    <td data-label="Contas" className="num" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="link" onClick={() => { setBusca(''); setFiltro('todas'); setAba('contas'); }}>
                        {(contas || []).filter((c) => c.plano === p.id).length}
                      </button>
                    </td>
                    <td data-label="Venda">{interno ? 'Conta da plataforma' : p.ativo ? <span className="selo selo-ok">À venda</span> : <span className="selo selo-neutro">Fora de venda</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {aba === 'contatos' && <ContatosSite versao={versaoContatos} onConverter={(c) => setNova({ contato: c })} />}

      {nova && (
        <FormNovaConta
          planos={planos}
          contato={nova.contato}
          onFechar={() => setNova(null)}
          onCriada={(conta) => {
            setNova(null);
            setVersaoContatos((v) => v + 1);
            void carregar();
            setAberta(conta);
          }}
        />
      )}
      {aberta && <FichaDaConta contaId={aberta} planos={planos} onFechar={() => setAberta(null)} onMudou={() => void carregar()} />}
      {editandoPlano && (
        <FormPlano
          plano={editandoPlano === 'novo' ? null : editandoPlano}
          onFechar={() => setEditandoPlano(null)}
          onSalvo={() => {
            setEditandoPlano(null);
            void carregar();
          }}
        />
      )}
    </div>
  );
};
